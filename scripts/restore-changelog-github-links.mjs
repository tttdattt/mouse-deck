#!/usr/bin/env node
/**
 * Restore D1 `announcements.link_url` for all `changelog-v*` entries back to their
 * corresponding GitHub Release tag URL (`https://github.com/tttdattt/mouse-deck/releases/tag/vX.Y.Z`).
 *
 * Usage:
 *   node scripts/restore-changelog-github-links.mjs          # dry-run SQL preview
 *   node scripts/restore-changelog-github-links.mjs --apply  # execute on remote D1
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mouseDeckRoot = path.resolve(__dirname, '..');
const apply = process.argv.includes('--apply');

const GITHUB_RELEASE_PREFIX = 'https://github.com/tttdattt/mouse-deck/releases/tag/';
const sql =
  `UPDATE announcements SET link_url = '${GITHUB_RELEASE_PREFIX}' || substr(id, 11) WHERE id LIKE 'changelog-v%' AND (link_url IS NULL OR link_url != '${GITHUB_RELEASE_PREFIX}' || substr(id, 11));`;

if (!apply) {
  console.log('[dry-run] Would execute on mouse-deck-telemetry-db:');
  console.log(sql);
  console.log('Run with --apply during approved release/deploy.');
  process.exit(0);
}

const tmpSql = path.join(os.tmpdir(), `md-restore-links-${Date.now()}.sql`);
fs.writeFileSync(tmpSql, sql + '\n', 'utf8');
try {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'mouse-deck-telemetry-db', '--remote', '--file', tmpSql],
    { cwd: mouseDeckRoot, encoding: 'utf8', shell: process.platform === 'win32' }
  );
  console.log(out);
} finally {
  fs.rmSync(tmpSql, { force: true });
}
