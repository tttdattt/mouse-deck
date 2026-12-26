#!/usr/bin/env node
/**
 * Single mandatory pre-release verification gate for MOUSE DECK.
 * Runs all mechanical checks in sequence and fails fast on any error or Rust warning:
 *  1. Device catalog + strict HID whitelist gate (no non-driverless detect_only escape)
 *  2. TypeScript typecheck (tsc --noEmit)
 *  3. Frontend/service unit tests (tsx --test)
 *  4. Rust unit tests in release mode with warnings denied (-D warnings)
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

const steps = [
  {
    name: '1/5 Device Integrity Engine (Catalog + Anti-Faking + HID Evidence)',
    cmd: process.execPath,
    args: ['scripts/device-integrity-engine.mjs', '--check', '--strict-hid'],
    cwd: repoRoot,
  },
  {
    name: '2/5 Image & Cutout Quality Gate',
    cmd: 'python',
    args: ['scripts/validate-images.py', '--all'],
    cwd: repoRoot,
  },
  {
    name: '3/5 TypeScript Typecheck (tsc --noEmit)',
    cmd: npmCmd,
    args: ['run', 'lint'],
    cwd: repoRoot,
  },
  {
    name: '4/5 TypeScript Unit Tests',
    cmd: npxCmd,
    args: [
      'tsx',
      '--test',
      'src/services/mouseApi.test.ts',
      'src/utils/diagnostics.test.ts',
      'src/utils/formatTime.test.ts',
      'src/utils/mouseFinderEngine.test.ts',
      'src/utils/releaseNotes.test.ts',
    ],
    cwd: repoRoot,
  },
  {
    name: '5/5 Rust Unit Tests (--release, warnings denied)',
    cmd: 'cargo',
    args: ['test', '--lib', '--release'],
    cwd: path.join(repoRoot, 'src-tauri'),
    env: { ...process.env, RUSTFLAGS: '-D warnings' },
  },
];

for (const step of steps) {
  console.log(`\n=== ${step.name} ===`);
  const res = spawnSync(step.cmd, step.args, {
    cwd: step.cwd,
    env: step.env || process.env,
    stdio: 'inherit',
    shell: isWin && (step.cmd.endsWith('.cmd') || step.cmd === 'cargo'),
  });
  if (res.status !== 0) {
    console.error(`\n❌ verify:release BLOCKED at: ${step.name}`);
    process.exit(res.status || 1);
  }
}

console.log('\n✅ verify:release ALL GATES PASSED (safe to build & release)');
