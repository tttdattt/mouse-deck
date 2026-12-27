#!/usr/bin/env node
/**
 * Sync public/mouse-images/* to Cloudflare R2 with immutable caching and content-hash skipping.
 *
 * Prerequisites:
 *   1. Enable R2 in Cloudflare Dashboard and create bucket:
 *      npx wrangler r2 bucket create mouse-deck-assets
 *   2. Run dry-run or live sync:
 *      node scripts/sync-images-to-r2.mjs --dry-run
 *      node scripts/sync-images-to-r2.mjs --bucket mouse-deck-assets
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const imagesDir = path.join(repoRoot, 'public', 'mouse-images');
const stateFile = path.join(repoRoot, '.r2-sync-manifest.json');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const bucketIdx = args.indexOf('--bucket');
const bucket = bucketIdx >= 0 && args[bucketIdx + 1] ? args[bucketIdx + 1] : 'mouse-deck-assets';

const MIME_BY_EXT = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

const prevManifest = fs.existsSync(stateFile)
  ? JSON.parse(fs.readFileSync(stateFile, 'utf8'))
  : {};
const nextManifest = { ...prevManifest };

const files = fs
  .readdirSync(imagesDir)
  .filter((f) => Object.prototype.hasOwnProperty.call(MIME_BY_EXT, path.extname(f).toLowerCase()))
  .sort();

let uploaded = 0;
let skipped = 0;
let totalBytes = 0;

for (const file of files) {
  const abs = path.join(imagesDir, file);
  const buf = fs.readFileSync(abs);
  totalBytes += buf.length;
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const key = `mouse-images/${file}`;

  if (prevManifest[key] === sha256) {
    skipped++;
    continue;
  }

  const ext = path.extname(file).toLowerCase();
  const contentType = MIME_BY_EXT[ext];
  const cacheControl =
    ext === '.json'
      ? 'public, max-age=300, stale-while-revalidate=3600'
      : 'public, max-age=31536000, immutable';

  if (dryRun) {
    uploaded++;
    continue;
  }

  const r2Args = [
    'wrangler',
    'r2',
    'object',
    'put',
    `${bucket}/${key}`,
    '--remote',
    '--file',
    abs,
    '--content-type',
    contentType,
    '--cache-control',
    cacheControl,
  ];
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/d', '/s', '/c', 'npx.cmd', ...r2Args], {
      cwd: repoRoot,
      stdio: 'inherit',
      shell: false,
    });
  } else {
    execFileSync('npx', r2Args, { cwd: repoRoot, stdio: 'inherit', shell: false });
  }
  nextManifest[key] = sha256;
  uploaded++;
}

if (!dryRun && uploaded > 0) {
  fs.writeFileSync(stateFile, JSON.stringify(nextManifest, null, 2), 'utf8');
}

console.log(
  `${dryRun ? '[DRY-RUN] ' : ''}R2 sync (${bucket}): total=${files.length} files (${(
    totalBytes /
    (1024 * 1024)
  ).toFixed(2)} MiB), toUpload=${uploaded}, skipped=${skipped}`
);
