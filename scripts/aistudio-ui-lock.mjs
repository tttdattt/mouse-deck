#!/usr/bin/env node
/**
 * 3-Layer Physical UI Hard Lock for MOUSE DECK & Admin UI files.
 *
 * Only genuine AI Studio ZIP imports via `--import-zip` are allowed to update
 * protected frontend UI files. Direct edits by agents or scripts are blocked
 * by:
 *   1. `.agents/hooks/ui-lock-guard.mjs` (PreToolUse deny)
 *   2. Windows Read-Only attribute (+R / 0o444)
 *   3. `verify-release.mjs` SHA-256 manifest verification (`--verify`)
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mouseDeckRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(mouseDeckRoot, '..');
const manifestPath = path.join(workspaceRoot, '.agents', 'ui-lock-manifest.json');
const isWin = process.platform === 'win32';

const SELF_LOCK_REL_PATHS = [
  '.agents/hooks.json',
  '.agents/hooks/ui-lock-guard.mjs',
  '.agents/ui-lock-manifest.json',
  'mouse-deck/scripts/aistudio-ui-lock.mjs',
];

const UI_ROOT_CANDIDATES = [
  { id: 'mouse-deck', relRoot: 'mouse-deck' },
  { id: 'admin-root', relRoot: 'データ管理サイト' },
  { id: 'admin-subdir', relRoot: 'データ管理サイト/mouse-deck-telemetry-admin' },
];

const PROTECTED_UI_SINGLE_FILES = [
  'src/App.tsx',
  'src/index.css',
  'src/main.tsx',
  'index.html',
];

const PROTECTED_UI_DIRS = [
  'src/components',
  'src/i18n',
];

const ADMIN_RELOCATE_ENTRIES = [
  'src',
  'worker',
  'public',
  'node_modules',
  'dist',
  '.wrangler',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'wrangler.jsonc',
  'index.html',
  'metadata.json',
  '.env.example',
  '.gitignore',
  'google-drive-sync.gs',
  'デプロイ情報_Cloudflare.md',
];

function toPosixRel(absPath) {
  return path.relative(workspaceRoot, absPath).split(path.sep).join('/');
}

function normalizeLfBuffer(buf) {
  // Byte-level CRLF -> LF normalization (safe for any encoding)
  const out = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) continue;
    out.push(buf[i]);
  }
  return Buffer.from(out);
}

function computeHashes(buf) {
  const rawSha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const lfSha256 = crypto.createHash('sha256').update(normalizeLfBuffer(buf)).digest('hex');
  return { rawSha256, lfSha256, size: buf.length };
}

function isReadOnly(filePath) {
  try {
    const st = fs.statSync(filePath);
    return (st.mode & 0o200) === 0;
  } catch {
    return false;
  }
}

function setReadOnly(filePath, readOnly) {
  if (!fs.existsSync(filePath)) return;
  if (isWin) {
    try {
      execFileSync('attrib', [readOnly ? '+R' : '-R', filePath], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      // Fallback to chmodSync below
    }
  }
  try {
    fs.chmodSync(filePath, readOnly ? 0o444 : 0o666);
  } catch {
    // Best-effort if running under restricted ACL
  }
}

function walkFilesRecursive(dirPath, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFilesRecursive(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function collectProtectedUiFiles() {
  const seen = new Set();
  const files = [];

  for (const rootInfo of UI_ROOT_CANDIDATES) {
    const absRoot = path.join(workspaceRoot, ...rootInfo.relRoot.split('/'));
    if (!fs.existsSync(absRoot)) continue;

    for (const relFile of PROTECTED_UI_SINGLE_FILES) {
      const full = path.join(absRoot, ...relFile.split('/'));
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        const posix = toPosixRel(full);
        if (!seen.has(posix)) {
          seen.add(posix);
          files.push({ relPath: posix, absPath: full, group: rootInfo.id });
        }
      }
    }

    for (const relDir of PROTECTED_UI_DIRS) {
      const fullDir = path.join(absRoot, ...relDir.split('/'));
      for (const full of walkFilesRecursive(fullDir)) {
        const posix = toPosixRel(full);
        if (!seen.has(posix)) {
          seen.add(posix);
          files.push({ relPath: posix, absPath: full, group: rootInfo.id });
        }
      }
    }
  }

  files.sort((a, b) => a.relPath.localeCompare(b.relPath, 'en'));
  return files;
}

function buildManifest(existingMeta = null) {
  const files = collectProtectedUiFiles();
  const entries = {};
  for (const f of files) {
    const buf = fs.readFileSync(f.absPath);
    entries[f.relPath] = {
      ...computeHashes(buf),
      group: f.group,
    };
  }
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    lastImport: existingMeta?.lastImport ?? null,
    fileCount: files.length,
    files: entries,
  };
}

function writeManifestLocked(manifest) {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  if (fs.existsSync(manifestPath)) setReadOnly(manifestPath, false);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  setReadOnly(manifestPath, true);
}

function readManifest() {
  if (!fs.existsSync(manifestPath)) {
    console.error(`❌ [ui-hard-lock] Manifest missing: ${manifestPath}`);
    console.error('   Run --init-baseline once (only during initial setup).');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function cmdLockSelf() {
  let locked = 0;
  for (const rel of SELF_LOCK_REL_PATHS) {
    const full = path.join(workspaceRoot, ...rel.split('/'));
    if (fs.existsSync(full)) {
      setReadOnly(full, true);
      locked++;
    }
  }
  console.log(`✅ [ui-hard-lock] Locked ${locked}/${SELF_LOCK_REL_PATHS.length} lock-infrastructure file(s) as Read-Only.`);
}

function cmdInitBaseline() {
  const forceInit = process.argv.includes('--force-init');
  if (fs.existsSync(manifestPath) && !forceInit) {
    console.error('❌ [ui-hard-lock] Manifest already exists. Refusing to overwrite baseline without --force-init.');
    process.exit(1);
  }

  const manifest = buildManifest({
    lastImport: {
      source: 'baseline-init',
      at: new Date().toISOString(),
    },
  });
  for (const relPath of Object.keys(manifest.files)) {
    setReadOnly(path.join(workspaceRoot, ...relPath.split('/')), true);
  }
  writeManifestLocked(manifest);

  const counts = {};
  for (const meta of Object.values(manifest.files)) {
    counts[meta.group] = (counts[meta.group] || 0) + 1;
  }
  console.log(`✅ [ui-hard-lock] Baseline initialized & locked: ${manifest.fileCount} UI files`);
  for (const [grp, cnt] of Object.entries(counts)) {
    console.log(`   - ${grp}: ${cnt} files`);
  }
}

function cmdStatus() {
  if (!fs.existsSync(manifestPath)) {
    console.log('⚠️  [ui-hard-lock] Not initialized (.agents/ui-lock-manifest.json missing)');
    process.exit(1);
  }
  const manifest = readManifest();
  const currentFiles = collectProtectedUiFiles();
  const currentSet = new Set(currentFiles.map((f) => f.relPath));
  const manifestEntries = manifest.files || {};

  let okCount = 0;
  let roCount = 0;
  let tampered = 0;
  let missing = 0;
  let added = 0;

  for (const [relPath, expected] of Object.entries(manifestEntries)) {
    const absPath = path.join(workspaceRoot, ...relPath.split('/'));
    if (!fs.existsSync(absPath)) {
      missing++;
      continue;
    }
    const { lfSha256 } = computeHashes(fs.readFileSync(absPath));
    if (lfSha256 === expected.lfSha256) okCount++;
    else tampered++;
    if (isReadOnly(absPath)) roCount++;
  }
  for (const rel of currentSet) {
    if (!manifestEntries[rel]) added++;
  }

  let selfRo = 0;
  let selfPresent = 0;
  for (const rel of SELF_LOCK_REL_PATHS) {
    const full = path.join(workspaceRoot, ...rel.split('/'));
    if (fs.existsSync(full)) {
      selfPresent++;
      if (isReadOnly(full)) selfRo++;
    }
  }

  console.log(`[ui-hard-lock] Status (manifest updated: ${manifest.updatedAt})`);
  console.log(`  UI files tracked : ${Object.keys(manifestEntries).length}`);
  console.log(`  Hash matched     : ${okCount}`);
  console.log(`  Read-Only (+R)   : ${roCount}/${Object.keys(manifestEntries).length}`);
  console.log(`  Tampered         : ${tampered}`);
  console.log(`  Missing          : ${missing}`);
  console.log(`  Unauthorized new : ${added}`);
  console.log(`  Lock infra (+R)  : ${selfRo}/${selfPresent}`);
}

function cmdVerify() {
  const manifest = readManifest();
  const manifestEntries = manifest.files || {};
  const currentFiles = collectProtectedUiFiles();
  const currentMap = new Map(currentFiles.map((f) => [f.relPath, f.absPath]));

  const errors = [];
  const warnings = [];

  for (const [relPath, expected] of Object.entries(manifestEntries)) {
    const absPath = currentMap.get(relPath) ?? path.join(workspaceRoot, ...relPath.split('/'));
    if (!fs.existsSync(absPath)) {
      errors.push(`[ui-direct-edit-tamper] Missing protected UI file: ${relPath}`);
      continue;
    }
    const { lfSha256 } = computeHashes(fs.readFileSync(absPath));
    if (lfSha256 !== expected.lfSha256) {
      errors.push(
        `[ui-direct-edit-tamper] Hash mismatch on ${relPath} (expected ${expected.lfSha256.slice(0, 12)}, got ${lfSha256.slice(0, 12)})`
      );
    }
    if (!isReadOnly(absPath)) {
      warnings.push(`[ui-readonly-missing] Read-Only attribute removed on ${relPath}`);
    }
  }

  for (const [relPath] of currentMap.entries()) {
    if (!Object.prototype.hasOwnProperty.call(manifestEntries, relPath)) {
      errors.push(`[ui-direct-edit-tamper] Unauthorized new UI file not in AI Studio manifest: ${relPath}`);
    }
  }

  for (const rel of SELF_LOCK_REL_PATHS) {
    const full = path.join(workspaceRoot, ...rel.split('/'));
    if (fs.existsSync(full) && !isReadOnly(full)) {
      warnings.push(`[ui-lock-infra-writable] Read-Only missing on lock file: ${rel}`);
    }
  }

  if (warnings.length > 0) {
    for (const w of warnings) console.warn(`⚠️  ${w}`);
  }

  if (errors.length > 0) {
    console.error(`❌ [ui-hard-lock] Direct UI modification detected outside AI Studio ZIP import (${errors.length} issue(s)):`);
    for (const e of errors.slice(0, 25)) console.error(`   - ${e}`);
    if (errors.length > 25) console.error(`   ... and ${errors.length - 25} more`);
    process.exit(1);
  }

  console.log(`✅ [ui-hard-lock] Verified ${Object.keys(manifestEntries).length} protected UI files match AI Studio manifest${warnings.length ? ` (${warnings.length} Read-Only warning(s))` : ''}`);
}

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

function isLocallyProtectedFromOverwrite(posixEntry) {
  const lower = posixEntry.toLowerCase();
  const rootBlockedExact = new Set([
    'wrangler.jsonc',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    '.gitignore',
    'readme.md',
    'bun.lock',
    'metadata.json',
    '.env.example',
    'src/utils/brandlogos.ts',
    'src/utils/asseturl.ts',
  ]);
  if (rootBlockedExact.has(lower)) return true;

  const blockedPrefixes = [
    'src/services/',
    'specs/',
    'public/mouse-images/',
    'public/brand-logos/',
    'public/og/',
    'public/screenshots/',
    'public/assets/aistudio/',
    '.aistudio/',
    'worker/',
  ];
  if (blockedPrefixes.some((p) => lower.startsWith(p))) return true;
  if (/\.test\.(ts|tsx|js|jsx|mjs)$/i.test(lower)) return true;
  return false;
}

function isCoreUiEntry(posixEntry) {
  if (PROTECTED_UI_SINGLE_FILES.includes(posixEntry)) return true;
  return PROTECTED_UI_DIRS.some((d) => posixEntry.startsWith(`${d}/`));
}

function cmdImportZip() {
  const zipArg = getArgValue('--import-zip');
  const target = getArgValue('--target');
  const syncDeletedComponents = process.argv.includes('--sync-deleted-components');

  if (!zipArg || !target || !['mouse-deck', 'admin'].includes(target)) {
    console.error('Usage: node scripts/aistudio-ui-lock.mjs --import-zip <zipPath> --target <mouse-deck|admin> [--sync-deleted-components]');
    process.exit(1);
  }

  const zipPath = path.resolve(zipArg);
  if (!fs.existsSync(zipPath) || !zipPath.toLowerCase().endsWith('.zip')) {
    console.error(`❌ [ui-hard-lock] Invalid ZIP path: ${zipPath}`);
    process.exit(1);
  }

  const destRoot =
    target === 'mouse-deck'
      ? path.join(workspaceRoot, 'mouse-deck')
      : path.join(workspaceRoot, 'データ管理サイト', 'mouse-deck-telemetry-admin');

  if (target === 'admin') {
    const legacyAdminSrc = path.join(workspaceRoot, 'データ管理サイト', 'src');
    if (fs.existsSync(legacyAdminSrc) && !fs.existsSync(destRoot)) {
      console.error('❌ [ui-hard-lock] Admin project still lives directly under データ管理サイト/. Run --relocate-admin-subdir first.');
      process.exit(1);
    }
    fs.mkdirSync(destRoot, { recursive: true });
  }

  // Validate AI Studio ZIP structure and extract safe files via Python zipfile
  const pyListScript = `
import json, sys, zipfile
zp = sys.argv[1]
with zipfile.ZipFile(zp, 'r') as z:
    names = [e.filename.replace('\\\\', '/') for e in z.infolist() if not e.is_dir()]
print(json.dumps(names, ensure_ascii=False))
`;
  const namesRaw = execFileSync('python', ['-c', pyListScript, zipPath], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const entryNames = JSON.parse(namesRaw);
  const entrySet = new Set(entryNames);

  const requiredMarkers = ['metadata.json', 'package.json', 'src/App.tsx'];
  const missingMarkers = requiredMarkers.filter((m) => !entrySet.has(m));
  if (missingMarkers.length > 0) {
    console.error(`❌ [ui-hard-lock] Refusing ZIP: missing AI Studio marker file(s): ${missingMarkers.join(', ')}`);
    process.exit(1);
  }

  const toExtract = [];
  for (const name of entryNames) {
    if (name.includes('..') || path.isAbsolute(name)) continue;
    if (isLocallyProtectedFromOverwrite(name)) continue;

    if (isCoreUiEntry(name)) {
      toExtract.push({ entry: name, reason: 'ui' });
      continue;
    }

    // Allow brand-new frontend-only helper files (e.g. src/context/*, src/utils/unreadNotification.ts)
    if (/^src\/(context|utils|constants|types|hooks)\//.test(name)) {
      const targetPath = path.join(destRoot, ...name.split('/'));
      if (!fs.existsSync(targetPath)) {
        toExtract.push({ entry: name, reason: 'new-frontend' });
      }
    }
  }

  // Temporarily unlock files being overwritten
  for (const item of toExtract) {
    const absDest = path.join(destRoot, ...item.entry.split('/'));
    if (fs.existsSync(absDest)) setReadOnly(absDest, false);
  }

  // Extract selected entries losslessly via Python zipfile
  const pyExtractScript = `
import json, os, sys, zipfile
zp, dest = sys.argv[1], sys.argv[2]
entries = json.loads(sys.stdin.read())
with zipfile.ZipFile(zp, 'r') as z:
    for name in entries:
        out_path = os.path.join(dest, *name.split('/'))
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, 'wb') as f:
            f.write(z.read(name))
print(len(entries))
`;
  const extractedCount = execFileSync('python', ['-c', pyExtractScript, zipPath, destRoot], {
    input: JSON.stringify(toExtract.map((x) => x.entry)),
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  }).trim();

  const deletedFiles = [];
  if (syncDeletedComponents) {
    const compDir = path.join(destRoot, 'src', 'components');
    for (const full of walkFilesRecursive(compDir)) {
      const relFromDest = path.relative(destRoot, full).split(path.sep).join('/');
      if (!entrySet.has(relFromDest)) {
        setReadOnly(full, false);
        fs.unlinkSync(full);
        deletedFiles.push(relFromDest);
      }
    }
  }

  // Re-lock all protected UI files and update manifest
  const prevManifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
  const newManifest = buildManifest({
    lastImport: {
      source: path.basename(zipPath),
      target,
      extractedCount: Number(extractedCount),
      deletedCount: deletedFiles.length,
      at: new Date().toISOString(),
    },
  });
  for (const relPath of Object.keys(newManifest.files)) {
    setReadOnly(path.join(workspaceRoot, ...relPath.split('/')), true);
  }
  writeManifestLocked(newManifest);

  console.log(`✅ [ui-hard-lock] Imported ${extractedCount} file(s) from ${path.basename(zipPath)} -> ${target}`);
  if (deletedFiles.length > 0) {
    console.log(`   Deleted removed components: ${deletedFiles.join(', ')}`);
  }
  console.log(`   Manifest updated & re-locked (${newManifest.fileCount} UI files Read-Only).`);
}

function cmdRelocateAdminSubdir() {
  const adminRoot = path.join(workspaceRoot, 'データ管理サイト');
  const subDir = path.join(adminRoot, 'mouse-deck-telemetry-admin');
  if (!fs.existsSync(adminRoot)) {
    console.error('❌ [ui-hard-lock] データ管理サイト directory not found.');
    process.exit(1);
  }
  fs.mkdirSync(subDir, { recursive: true });

  const moved = [];
  for (const name of ADMIN_RELOCATE_ENTRIES) {
    const src = path.join(adminRoot, name);
    const dst = path.join(subDir, name);
    if (!fs.existsSync(src)) continue;
    if (fs.existsSync(dst)) {
      console.error(`❌ [ui-hard-lock] Target already exists, aborting relocation: ${dst}`);
      process.exit(1);
    }
    fs.renameSync(src, dst);
    moved.push(name);
  }

  const prevManifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
  const newManifest = buildManifest({
    lastImport: {
      ...(prevManifest?.lastImport ?? {}),
      relocatedAdminSubdirAt: new Date().toISOString(),
    },
  });
  for (const relPath of Object.keys(newManifest.files)) {
    setReadOnly(path.join(workspaceRoot, ...relPath.split('/')), true);
  }
  writeManifestLocked(newManifest);

  console.log(`✅ [ui-hard-lock] Relocated ${moved.length} item(s) into データ管理サイト/mouse-deck-telemetry-admin/`);
  console.log(`   Manifest refreshed & re-locked (${newManifest.fileCount} UI files).`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--init-baseline')) return cmdInitBaseline();
  if (args.includes('--verify')) return cmdVerify();
  if (args.includes('--status')) return cmdStatus();
  if (args.includes('--lock-self')) return cmdLockSelf();
  if (args.includes('--import-zip')) return cmdImportZip();
  if (args.includes('--relocate-admin-subdir')) return cmdRelocateAdminSubdir();

  console.error('Usage: node scripts/aistudio-ui-lock.mjs <--status|--verify|--init-baseline|--lock-self|--import-zip <path> --target <mouse-deck|admin>|--relocate-admin-subdir>');
  process.exit(1);
}

main();
