#!/usr/bin/env node
/**
 * Thin wrapper forwarding to the unified Device Integrity Engine.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const engine = path.join(__dirname, 'device-integrity-engine.mjs');
const res = spawnSync(process.execPath, [engine, '--check', ...process.argv.slice(2)], {
  stdio: 'inherit',
});
process.exit(res.status ?? 1);
