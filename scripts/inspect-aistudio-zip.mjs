#!/usr/bin/env node
/**
 * One-command read-only inspector for AI Studio ZIP archives.
 *
 * Compares ALL protected UI files and frontend helper files inside an AI Studio ZIP
 * against the local project in one shot, detects deletions, checks fixed meta tags
 * (e.g., Google Search Console verification tag in index.html), and warns if a newer
 * ZIP exists in the user's Downloads folder.
 *
 * Usage:
 *   node scripts/inspect-aistudio-zip.mjs
 *   node scripts/inspect-aistudio-zip.mjs <zipPath> --target <mouse-deck|admin>
 *   node scripts/inspect-aistudio-zip.mjs --self-test
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mouseDeckRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(mouseDeckRoot, '..');
const adminRoot = path.join(workspaceRoot, 'データ管理サイト', 'mouse-deck-telemetry-admin');

const FIXED_INDEX_TAGS = [
  {
    name: 'google-site-verification',
    needle: 'content="htK31ZQ3Vd65VVIOm89b0USf8PnPBlfKKa2da0fPrkY"',
    fullTag: '<meta name="google-site-verification" content="htK31ZQ3Vd65VVIOm89b0USf8PnPBlfKKa2da0fPrkY" />',
  },
];

const REQUIRED_MARKERS = ['metadata.json', 'package.json', 'src/App.tsx'];

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

function listCandidateZips() {
  const downloadsDir = path.join(os.homedir(), 'Downloads');
  const candidates = [];

  const scanDir = (dir, matcher) => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      if (!matcher(name)) continue;
      const full = path.join(dir, name);
      try {
        const st = fs.statSync(full);
        if (st.isFile()) {
          candidates.push({
            path: full,
            name,
            dir,
            size: st.size,
            mtimeMs: st.mtimeMs,
            mtimeIso: st.mtime.toISOString(),
            inferredTarget: name.toLowerCase().includes('admin') ? 'admin' : 'mouse-deck',
          });
        }
      } catch {
        // ignore unreadable entries
      }
    }
  };

  scanDir(workspaceRoot, (n) => n.toLowerCase().endsWith('.zip'));
  scanDir(path.join(workspaceRoot, 'データ管理サイト'), (n) => n.toLowerCase().endsWith('.zip'));
  scanDir(downloadsDir, (n) => /^mouse-deck.*\.zip$/i.test(n));

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates;
}

function inspectZip(zipPath, target) {
  const destRoot = target === 'admin' ? adminRoot : mouseDeckRoot;
  if (!fs.existsSync(zipPath)) {
    console.error(`❌ ZIP not found: ${zipPath}`);
    return false;
  }

  const pyScript = `
import json, os, sys, zipfile

zp = sys.argv[1]
dest = sys.argv[2]
target = sys.argv[3]
required = json.loads(sys.argv[4])
fixed_tags = json.loads(sys.argv[5])

with zipfile.ZipFile(zp, 'r') as z:
    entries = {}
    for info in z.infolist():
        if info.is_dir():
            continue
        norm = info.filename.replace('\\\\', '/')
        if norm.startswith(('.aistudio/', 'public/assets/aistudio/')):
            continue
        entries[norm] = z.read(norm)

missing_markers = [m for m in required if m not in entries]

def is_inspected_path(p):
    if p in ('index.html', 'src/App.tsx', 'src/index.css', 'src/main.tsx'):
        return True
    if p.startswith(('src/components/', 'src/i18n/', 'src/context/', 'src/types/', 'src/utils/', 'src/constants/', 'src/hooks/')):
        return True
    return False

def is_protected_ui(p):
    return p in ('index.html', 'src/App.tsx', 'src/index.css', 'src/main.tsx') or p.startswith(('src/components/', 'src/i18n/'))

def norm_lf(b):
    return b.replace(b'\\r\\n', b'\\n')

added = []
modified = []
for p in sorted(entries.keys()):
    if not is_inspected_path(p):
        continue
    zb = norm_lf(entries[p])
    lp = os.path.join(dest, *p.split('/'))
    kind = 'UI' if is_protected_ui(p) else 'AUX'
    if not os.path.exists(lp):
        added.append({'path': p, 'kind': kind, 'bytes': len(zb)})
    else:
        with open(lp, 'rb') as fp:
            lb = norm_lf(fp.read())
        if zb != lb:
            modified.append({'path': p, 'kind': kind, 'oldBytes': len(lb), 'newBytes': len(zb), 'delta': len(zb) - len(lb)})

deleted_ui = []
for sub in ('src/components', 'src/i18n'):
    root_dir = os.path.join(dest, *sub.split('/'))
    if not os.path.isdir(root_dir):
        continue
    for r, _, files in os.walk(root_dir):
        for fn in sorted(files):
            full = os.path.join(r, fn)
            rel = os.path.relpath(full, dest).replace('\\\\', '/')
            if rel not in entries:
                deleted_ui.append(rel)

missing_tags = []
if target == 'mouse-deck':
    html_bytes = entries.get('index.html', b'')
    html_text = html_bytes.decode('utf-8', errors='replace')
    for tag in fixed_tags:
        if tag['needle'] not in html_text:
            missing_tags.append(tag)

print(json.dumps({
    'totalFiles': len(entries),
    'missingMarkers': missing_markers,
    'added': added,
    'modified': modified,
    'deletedUi': deleted_ui,
    'missingTags': missing_tags,
}, ensure_ascii=False))
`;

  const raw = execFileSync(
    'python',
    [
      '-c',
      pyScript,
      path.resolve(zipPath),
      destRoot,
      target,
      JSON.stringify(REQUIRED_MARKERS),
      JSON.stringify(FIXED_INDEX_TAGS),
    ],
    { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
  );

  const report = JSON.parse(raw);
  const st = fs.statSync(zipPath);

  console.log(`\n=== ZIP Inspect [${target}] ===`);
  console.log(`Path      : ${path.resolve(zipPath)}`);
  console.log(`Size/Time : ${st.size} bytes | ${st.mtime.toISOString()}`);
  console.log(`Files     : ${report.totalFiles} (excluding .aistudio/)`);

  if (report.missingMarkers.length > 0) {
    console.log(`❌ [MISSING-MARKERS] ${report.missingMarkers.join(', ')}`);
  } else {
    console.log(`✅ Required AI Studio markers present (${REQUIRED_MARKERS.join(', ')})`);
  }

  if (target === 'mouse-deck') {
    if (report.missingTags.length > 0) {
      for (const tag of report.missingTags) {
        console.log(`⚠️  [MISSING-FIXED-TAG] index.html is missing ${tag.name}: ${tag.fullTag}`);
      }
    } else {
      console.log(`✅ Fixed index.html tags present (${FIXED_INDEX_TAGS.map((t) => t.name).join(', ')})`);
    }
  }

  console.log(`\nAdded (${report.added.length}):`);
  for (const item of report.added) {
    console.log(`  + [${item.kind}] ${item.path} (${item.bytes}B)`);
  }

  console.log(`\nModified (${report.modified.length}):`);
  for (const item of report.modified) {
    const sign = item.delta >= 0 ? `+${item.delta}` : `${item.delta}`;
    console.log(`  ~ [${item.kind}] ${item.path}: ${item.oldBytes} -> ${item.newBytes} (${sign}B)`);
  }

  console.log(`\nDeleted from ZIP (${report.deletedUi.length}):`);
  for (const p of report.deletedUi) {
    console.log(`  - [UI] ${p}`);
  }

  const hasIssue = report.missingMarkers.length > 0 || report.missingTags.length > 0;
  return !hasIssue;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    const cands = listCandidateZips();
    console.log(`✅ [inspect-aistudio-zip] OK (workspaceRoot=${workspaceRoot}, detectedZips=${cands.length})`);
    console.log('Usage: node scripts/inspect-aistudio-zip.mjs [zipPath] [--target mouse-deck|admin]');
    process.exit(0);
  }

  const positional = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--target');
  const explicitTarget = getArgValue('--target');
  const candidates = listCandidateZips();

  if (positional.length > 0) {
    const zipPath = path.resolve(positional[0]);
    const target =
      explicitTarget && ['mouse-deck', 'admin'].includes(explicitTarget)
        ? explicitTarget
        : path.basename(zipPath).toLowerCase().includes('admin')
          ? 'admin'
          : 'mouse-deck';

    // Warn if a newer ZIP for the same target exists in Downloads
    const targetStat = fs.existsSync(zipPath) ? fs.statSync(zipPath) : null;
    if (targetStat) {
      const newer = candidates.filter(
        (c) =>
          c.inferredTarget === target &&
          path.resolve(c.path).toLowerCase() !== zipPath.toLowerCase() &&
          c.mtimeMs > targetStat.mtimeMs + 1000
      );
      if (newer.length > 0) {
        console.log(`⚠️  [NEWER-ZIP-FOUND] A newer ${target} ZIP exists: ${newer[0].path} (${newer[0].mtimeIso}, ${newer[0].size}B)`);
      }
    }

    const ok = inspectZip(zipPath, target);
    process.exit(ok ? 0 : 2);
  }

  if (candidates.length === 0) {
    console.log('ℹ️  No AI Studio ZIP files found in workspace or Downloads/mouse-deck*.zip.');
    process.exit(0);
  }

  console.log('Detected ZIP candidates:');
  for (const c of candidates) {
    console.log(`  - [${c.inferredTarget}] ${c.path} (${c.size}B | ${c.mtimeIso})`);
  }

  // Inspect latest candidate per target
  const seenTargets = new Set();
  let allOk = true;
  for (const c of candidates) {
    if (explicitTarget && c.inferredTarget !== explicitTarget) continue;
    if (seenTargets.has(c.inferredTarget)) continue;
    seenTargets.add(c.inferredTarget);
    const ok = inspectZip(c.path, c.inferredTarget);
    if (!ok) allOk = false;
  }

  process.exit(allOk ? 0 : 2);
}

main();
