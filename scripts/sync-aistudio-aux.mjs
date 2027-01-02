#!/usr/bin/env node
/**
 * AI Studio [AUX] Reverse-Sync & Drift Gate.
 *
 * Tracks LF-normalized SHA-256 hashes of frontend helper files ([AUX]:
 * src/constants, src/context, src/types, src/utils, src/hooks; excluding *.test.*)
 * between the local workspace and AI Studio projects.
 *
 * Whenever local [AUX] files drift from AI Studio, `--export` writes ready-to-upload
 * copies into `<workspaceRoot>/AIStudio同期用/<target>/<relPath>` along with a
 * Japanese checklist (`同期手順_対象ファイル一覧.md`).
 *
 * `--gate` (invoked by `feature-wiring-gate.mjs` / `verify:release`) blocks releases
 * if any [AUX] file contains a static `@tauri-apps/*` import or has unexported drift.
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mouseDeckRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(mouseDeckRoot, '..');
const adminRoot = path.join(workspaceRoot, 'データ管理サイト', 'mouse-deck-telemetry-admin');
const statePath = path.join(__dirname, '.aistudio-aux-state.json');
const exportBaseDir = path.join(workspaceRoot, 'AIStudio同期用');
const exportGuidePath = path.join(exportBaseDir, '同期手順_対象ファイル一覧.md');

const TARGET_ROOTS = {
  'mouse-deck': mouseDeckRoot,
  admin: adminRoot,
};

const AUX_DIRS = [
  'src/constants',
  'src/context',
  'src/types',
  'src/utils',
  'src/hooks',
];

const TEST_FILE_RE = /\.test\.(ts|tsx|js|jsx|mjs)$/i;
const UNSYNCED_SENTINEL = 'UNSYNCED_IN_AISTUDIO';
const KNOWN_INITIAL_UNSYNCED_MOUSE_DECK = new Set([
  'src/context/AccountContext.tsx',
  'src/types/mouse.ts',
  'src/utils/assetUrl.ts',
  'src/utils/brandLogos.ts',
  'src/utils/diagnostics.ts',
  'src/utils/expandDevices.ts',
  'src/utils/mouseFinderEngine.ts',
  'src/utils/mouseFinderFlow.ts',
  'src/utils/releaseNotes.ts',
]);

function normLf(buf) {
  const out = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) continue;
    out.push(buf[i]);
  }
  return Buffer.from(out);
}

function sha256Lf(buf) {
  return crypto.createHash('sha256').update(normLf(buf)).digest('hex');
}

function sha256LfFile(filePath) {
  return sha256Lf(fs.readFileSync(filePath));
}

function isAuxPath(posixRel) {
  if (TEST_FILE_RE.test(posixRel)) return false;
  return AUX_DIRS.some((d) => posixRel.startsWith(`${d}/`));
}

function walkAuxFiles(rootDir) {
  const results = [];
  for (const dirRel of AUX_DIRS) {
    const absDir = path.join(rootDir, ...dirRel.split('/'));
    if (!fs.existsSync(absDir)) continue;
    const stack = [absDir];
    while (stack.length > 0) {
      const current = stack.pop();
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          const rel = path.relative(rootDir, full).split(path.sep).join('/');
          if (isAuxPath(rel)) results.push({ rel, full });
        }
      }
    }
  }
  results.sort((a, b) => a.rel.localeCompare(b.rel, 'en'));
  return results;
}

function createEmptyState() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    targets: {
      'mouse-deck': { aiStudioHashes: {}, exportedHashes: {} },
      admin: { aiStudioHashes: {}, exportedHashes: {} },
    },
  };
}

function loadState() {
  if (!fs.existsSync(statePath)) return null;
  const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  for (const target of Object.keys(TARGET_ROOTS)) {
    if (!raw.targets) raw.targets = {};
    if (!raw.targets[target]) raw.targets[target] = { aiStudioHashes: {}, exportedHashes: {} };
    if (!raw.targets[target].aiStudioHashes) raw.targets[target].aiStudioHashes = {};
    if (!raw.targets[target].exportedHashes) raw.targets[target].exportedHashes = {};
  }
  return raw;
}

function saveState(state) {
  state.updatedAt = new Date().toISOString();
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

function computeDrift(state, target) {
  const rootDir = TARGET_ROOTS[target];
  const localFiles = walkAuxFiles(rootDir);
  const aiHashes = state.targets[target]?.aiStudioHashes ?? {};
  const exportedHashes = state.targets[target]?.exportedHashes ?? {};
  const drifted = [];
  const synced = [];

  for (const f of localFiles) {
    const localHash = sha256LfFile(f.full);
    const aiHash = aiHashes[f.rel];
    const reason =
      aiHash === undefined
        ? 'missing_in_aistudio'
        : aiHash === null || aiHash === UNSYNCED_SENTINEL
          ? 'unsynced'
          : aiHash !== localHash
            ? 'hash_mismatch'
            : null;
    if (reason) {
      drifted.push({
        rel: f.rel,
        full: f.full,
        localHash,
        aiHash: aiHash ?? null,
        exportedHash: exportedHashes[f.rel] ?? null,
        reason,
      });
    } else {
      synced.push({ rel: f.rel, localHash });
    }
  }
  return { localFiles, drifted, synced };
}

function clearDirectoryContents(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath)) {
    fs.rmSync(path.join(dirPath, entry), { recursive: true, force: true });
  }
}

function hasStaticTauriImport(fileContent) {
  // Block static ES imports referencing @tauri-apps/* (dynamic import() inside runtime check is allowed)
  return /^\s*import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]@tauri-apps\//m.test(fileContent);
}

function formatReasonJa(reason) {
  if (reason === 'missing_in_aistudio') return 'AI Studio 側に未存在（新規追加）';
  if (reason === 'unsynced') return '未同期（前回 ZIP と差分あり）';
  return '内容差分あり（ローカル更新済み）';
}

function writeExportGuide(summaryByTarget) {
  const lines = [
    '# AI Studio 同期手順・対象ファイル一覧',
    '',
    `最終書き出し日時: ${new Date().toISOString()}`,
    '',
    'このフォルダには、ローカルと AI Studio 側でズレているフロント補助ファイル（`[AUX]`：`src/constants`, `src/context`, `src/types`, `src/utils`, `src/hooks` ※テスト除く）が元のディレクトリ階層そのまま書き出されています。',
    '',
    '## 反映手順',
    '1. 下の対象ターゲットごとに、対応する Google AI Studio プロジェクトを開く。',
    '2. `AIStudio同期用\\<ターゲット>\\src\\...` のファイルを、AI Studio 側の同じパスへドラッグ＆ドロップ（または同パスで新規作成・貼り付け）して上書き保存する。',
    '3. 全ファイルの反映が終わったら、チャットで「AI Studio への同期終わった」と伝える（または以下を実行）。',
    '   - 本体のみ反映時: `node mouse-deck/scripts/sync-aistudio-aux.mjs --mark-synced --target mouse-deck`',
    '   - 管理サイトのみ反映時: `node mouse-deck/scripts/sync-aistudio-aux.mjs --mark-synced --target admin`',
    '   - 両方反映時: `node mouse-deck/scripts/sync-aistudio-aux.mjs --mark-synced --target all`',
    '',
  ];

  for (const target of Object.keys(TARGET_ROOTS)) {
    const items = summaryByTarget[target] ?? [];
    const label = target === 'mouse-deck' ? 'MOUSE DECK 本体 (`mouse-deck`)' : '管理サイト (`admin`)';
    lines.push(`## ${label} — ${items.length} 件`);
    if (items.length === 0) {
      lines.push('- ズレなし（同期不要）');
    } else {
      for (const item of items) {
        lines.push(`- \`${item.rel}\` — ${formatReasonJa(item.reason)}`);
      }
    }
    lines.push('');
  }

  fs.mkdirSync(exportBaseDir, { recursive: true });
  fs.writeFileSync(exportGuidePath, lines.join('\n'), 'utf8');
}

function cmdInitCurrentDrift() {
  const state = createEmptyState();

  for (const target of Object.keys(TARGET_ROOTS)) {
    const files = walkAuxFiles(TARGET_ROOTS[target]);
    for (const f of files) {
      if (target === 'mouse-deck' && KNOWN_INITIAL_UNSYNCED_MOUSE_DECK.has(f.rel)) {
        state.targets[target].aiStudioHashes[f.rel] = UNSYNCED_SENTINEL;
      } else {
        state.targets[target].aiStudioHashes[f.rel] = sha256LfFile(f.full);
      }
    }
  }

  saveState(state);
  console.log(`✅ [sync-aistudio-aux] Initialized ${statePath}`);
  cmdStatus();
}

function cmdRecordFromZip() {
  const zipArg = getArgValue('--record-from-zip');
  const target = getArgValue('--target');
  if (!zipArg || !target || !TARGET_ROOTS[target]) {
    console.error('Usage: node scripts/sync-aistudio-aux.mjs --record-from-zip <zipPath> --target <mouse-deck|admin>');
    process.exit(1);
  }
  const zipPath = path.resolve(zipArg);
  if (!fs.existsSync(zipPath)) {
    console.error(`❌ [sync-aistudio-aux] ZIP not found: ${zipPath}`);
    process.exit(1);
  }

  const pyScript = `
import hashlib, json, sys, zipfile
zp = sys.argv[1]
aux_dirs = json.loads(sys.argv[2])
out = {}
with zipfile.ZipFile(zp, 'r') as z:
    for info in z.infolist():
        if info.is_dir():
            continue
        p = info.filename.replace('\\\\', '/')
        if not any(p.startswith(d + '/') for d in aux_dirs):
            continue
        lower = p.lower()
        if any(lower.endswith(suf) for suf in ('.test.ts', '.test.tsx', '.test.js', '.test.jsx', '.test.mjs')):
            continue
        raw = z.read(info.filename).replace(b'\\r\\n', b'\\n')
        out[p] = hashlib.sha256(raw).hexdigest()
print(json.dumps(out, ensure_ascii=False))
`;
  const raw = execFileSync('python', ['-c', pyScript, zipPath, JSON.stringify(AUX_DIRS)], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const recorded = JSON.parse(raw);

  const state = loadState() ?? createEmptyState();
  state.targets[target].aiStudioHashes = recorded;
  saveState(state);

  const { drifted } = computeDrift(state, target);
  console.log(
    `✅ [sync-aistudio-aux] Recorded ${Object.keys(recorded).length} [AUX] hash(es) from ${path.basename(zipPath)} [${target}] (drifted vs local: ${drifted.length})`
  );
}

function cmdStatus() {
  const state = loadState();
  if (!state) {
    console.error(`❌ [sync-aistudio-aux] State file missing: ${statePath}`);
    process.exit(1);
  }
  console.log(`[sync-aistudio-aux] Status (updated: ${state.updatedAt})`);
  for (const target of Object.keys(TARGET_ROOTS)) {
    const { localFiles, drifted, synced } = computeDrift(state, target);
    console.log(`  [${target}] total=${localFiles.length}, synced=${synced.length}, drifted=${drifted.length}`);
    for (const d of drifted) {
      const exportedPath = path.join(exportBaseDir, target, ...d.rel.split('/'));
      const exportedOk =
        fs.existsSync(exportedPath) &&
        state.targets[target].exportedHashes[d.rel] === d.localHash &&
        sha256LfFile(exportedPath) === d.localHash;
      console.log(
        `    - ${d.rel} (${d.reason}) [export: ${exportedOk ? 'READY' : 'MISSING/STALE'}]`
      );
    }
  }
}

function cmdExport() {
  const state = loadState();
  if (!state) {
    console.error(`❌ [sync-aistudio-aux] State file missing: ${statePath}. Run --init-current-drift first.`);
    process.exit(1);
  }
  const summaryByTarget = {};
  let totalExported = 0;

  for (const target of Object.keys(TARGET_ROOTS)) {
    const { drifted } = computeDrift(state, target);
    const targetExportDir = path.join(exportBaseDir, target);
    clearDirectoryContents(targetExportDir);
    const nextExported = {};

    for (const d of drifted) {
      const dst = path.join(targetExportDir, ...d.rel.split('/'));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(d.full, dst);
      nextExported[d.rel] = d.localHash;
      totalExported++;
    }

    if (drifted.length === 0 && fs.existsSync(targetExportDir)) {
      fs.rmSync(targetExportDir, { recursive: true, force: true });
    }
    state.targets[target].exportedHashes = nextExported;
    summaryByTarget[target] = drifted;
  }

  saveState(state);
  writeExportGuide(summaryByTarget);

  console.log(`✅ [sync-aistudio-aux] Exported ${totalExported} drifted [AUX] file(s) to ${exportBaseDir}`);
  for (const target of Object.keys(TARGET_ROOTS)) {
    const items = summaryByTarget[target];
    console.log(`  [${target}] ${items.length} file(s)`);
    for (const d of items) {
      console.log(`    -> ${path.join('AIStudio同期用', target, ...d.rel.split('/'))} (${d.reason})`);
    }
  }
  console.log(`  Guide: ${exportGuidePath}`);
}

function cmdMarkSynced() {
  const targetArg = getArgValue('--target') || 'all';
  const targets =
    targetArg === 'all' ? Object.keys(TARGET_ROOTS) : TARGET_ROOTS[targetArg] ? [targetArg] : null;
  if (!targets) {
    console.error('Usage: node scripts/sync-aistudio-aux.mjs --mark-synced [--target <mouse-deck|admin|all>]');
    process.exit(1);
  }
  const state = loadState() ?? createEmptyState();
  for (const target of targets) {
    const files = walkAuxFiles(TARGET_ROOTS[target]);
    const nextHashes = {};
    for (const f of files) {
      nextHashes[f.rel] = sha256LfFile(f.full);
    }
    state.targets[target].aiStudioHashes = nextHashes;
    state.targets[target].exportedHashes = {};
    const targetExportDir = path.join(exportBaseDir, target);
    if (fs.existsSync(targetExportDir)) {
      fs.rmSync(targetExportDir, { recursive: true, force: true });
    }
    console.log(`✅ [sync-aistudio-aux] Marked ${files.length} [AUX] file(s) as synced for [${target}]`);
  }
  saveState(state);

  const summaryByTarget = {};
  for (const target of Object.keys(TARGET_ROOTS)) {
    summaryByTarget[target] = computeDrift(state, target).drifted;
  }
  writeExportGuide(summaryByTarget);
}

function cmdGate() {
  const errors = [];

  // 1. Check no static @tauri-apps/* imports in any [AUX] file across both targets
  for (const target of Object.keys(TARGET_ROOTS)) {
    for (const f of walkAuxFiles(TARGET_ROOTS[target])) {
      const content = fs.readFileSync(f.full, 'utf8');
      if (hasStaticTauriImport(content)) {
        errors.push(`[aistudio-aux-tauri-static-import] ${target}/${f.rel} contains a static @tauri-apps/ import`);
      }
    }
  }

  // 2. Check all drifted [AUX] files are exported with matching LF SHA-256
  const state = loadState();
  if (!state) {
    errors.push(`[aistudio-aux-state-missing] Missing ${path.relative(workspaceRoot, statePath)}`);
  } else {
    for (const target of Object.keys(TARGET_ROOTS)) {
      const { drifted } = computeDrift(state, target);
      for (const d of drifted) {
        const dst = path.join(exportBaseDir, target, ...d.rel.split('/'));
        const recordedExportHash = state.targets[target].exportedHashes[d.rel];
        if (!fs.existsSync(dst)) {
          errors.push(
            `[aistudio-aux-unexported-drift] ${target}/${d.rel} (${d.reason}) is not exported to AIStudio同期用/${target}/${d.rel}`
          );
          continue;
        }
        const exportedFileHash = sha256LfFile(dst);
        if (recordedExportHash !== d.localHash || exportedFileHash !== d.localHash) {
          errors.push(
            `[aistudio-aux-unexported-drift] ${target}/${d.rel} export is stale in AIStudio同期用/${target}/${d.rel} (run: node scripts/sync-aistudio-aux.mjs --export)`
          );
        }
      }
    }
  }

  if (errors.length > 0) {
    console.error(`❌ [sync-aistudio-aux] Gate failed (${errors.length} issue(s)):`);
    for (const e of errors) console.error(`   - ${e}`);
    process.exit(1);
  }

  let totalDrifted = 0;
  for (const target of Object.keys(TARGET_ROOTS)) {
    totalDrifted += computeDrift(state, target).drifted.length;
  }
  console.log(
    `✅ [sync-aistudio-aux] Gate passed (no static @tauri-apps imports; ${totalDrifted} pending drift file(s) exported & up-to-date in AIStudio同期用/)`
  );
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--init-current-drift')) return cmdInitCurrentDrift();
  if (args.includes('--record-from-zip')) return cmdRecordFromZip();
  if (args.includes('--status')) return cmdStatus();
  if (args.includes('--export')) return cmdExport();
  if (args.includes('--mark-synced')) return cmdMarkSynced();
  if (args.includes('--gate')) return cmdGate();

  console.error(
    'Usage: node scripts/sync-aistudio-aux.mjs <--init-current-drift|--record-from-zip <zip> --target <mouse-deck|admin>|--status|--export|--mark-synced [--target <mouse-deck|admin|all>]|--gate>'
  );
  process.exit(1);
}

main();
