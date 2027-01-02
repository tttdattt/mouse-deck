#!/usr/bin/env node
/**
 * Single mandatory pre-release verification gate for MOUSE DECK.
 * Runs all mechanical checks in sequence and fails fast on any error or Rust warning:
 *  1. Device catalog + strict HID whitelist gate (no non-driverless detect_only escape)
 *  2. TypeScript typecheck (tsc --noEmit)
 *  3. Frontend/service unit tests (tsx --test)
 *  4. Rust unit tests in release mode with warnings denied (-D warnings)
 */
import { execSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';
const allowEngineChange =
  process.argv.includes('--allow-engine-change') || process.env.ALLOW_ENGINE_CHANGE === '1';

const PROTECTED_GUARDRAIL_FILES = [
  'scripts/aistudio-ui-lock.mjs',
  'scripts/device-integrity-engine.mjs',
  'scripts/feature-wiring-gate.mjs',
  'scripts/validate-devices.mjs',
  'scripts/validate-images.py',
  'scripts/verify-release.mjs',
  'specs/unverified-shared-dongles.json',
];

console.log('\n=== 0/5 Engine & Unverified-List Tamper Guard ===');
try {
  const dirty = execSync(`git diff HEAD --name-only -- ${PROTECTED_GUARDRAIL_FILES.join(' ')}`, {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (dirty.length > 0 && !allowEngineChange) {
    console.error('❌ [engine-tamper-guard] Protected guardrail file(s) modified without --allow-engine-change:');
    for (const f of dirty) console.error(`   - ${f}`);
    const stat = execSync(`git diff HEAD --stat -- ${dirty.join(' ')}`, { cwd: repoRoot, encoding: 'utf8' });
    console.error(stat.trim());
    process.exit(1);
  }
  console.log(
    dirty.length > 0
      ? `⚠️  --allow-engine-change active for ${dirty.length} modified guardrail file(s)`
      : '✅ No unapproved guardrail modifications'
  );
} catch (err) {
  console.error('❌ [engine-tamper-guard] git diff check failed:', err?.message || err);
  process.exit(1);
}

console.log('\n=== 0.5/5 AI Studio UI Hard-Lock Manifest Guard ===');
{
  const uiLockRes = spawnSync(
    process.execPath,
    ['scripts/aistudio-ui-lock.mjs', '--verify'],
    { cwd: repoRoot, stdio: 'inherit', shell: false }
  );
  if (uiLockRes.status !== 0) {
    console.error('❌ [ui-hard-lock] Direct UI modification detected outside AI Studio ZIP import!');
    process.exit(uiLockRes.status || 1);
  }
}

const steps = [
  {
    name: '1/5 Device Integrity Engine (Catalog + Anti-Faking + HID Evidence)',
    cmd: process.execPath,
    args: ['scripts/device-integrity-engine.mjs', '--check', '--strict-hid'],
    cwd: repoRoot,
  },
  {
    name: '1.5/5 Feature Wiring Anti-Stub Gate',
    cmd: process.execPath,
    args: ['scripts/feature-wiring-gate.mjs'],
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
      'src/services/accountTicketApi.test.ts',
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
  const useCmdExe = isWin && step.cmd.endsWith('.cmd');
  const res = spawnSync(
    useCmdExe ? 'cmd.exe' : step.cmd,
    useCmdExe ? ['/d', '/s', '/c', step.cmd, ...step.args] : step.args,
    {
      cwd: step.cwd,
      env: step.env || process.env,
      stdio: 'inherit',
      shell: false,
    }
  );
  if (res.status !== 0) {
    console.error(`\n❌ verify:release BLOCKED at: ${step.name}`);
    process.exit(res.status || 1);
  }
}

console.log('\n✅ verify:release ALL GATES PASSED (safe to build & release)');
