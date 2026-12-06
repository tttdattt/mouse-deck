import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPostUpdateTransition,
  extractLocalizedReleaseNotes,
  LAST_SEEN_VERSION_STORAGE_KEY,
  markUpdateNoticeSeen,
} from './releaseNotes.ts';

const BILINGUAL_SAMPLE = `## MOUSE DECK v1.7.1

### Highlights
- **Improved telemetry**: Better battery predictions across models.
- Added basic non-personal diagnostics.

---

### 主な変更点（日本語）
- **匿名データの改善**: 機種ごとのバッテリー予測精度を高めました。
- ランダムな匿名 ID と基本情報を統計に反映できます。

### Download
- Download MOUSE-DECK-v1.7.1-win-x64.exe below.
`;

test('extractLocalizedReleaseNotes extracts Japanese section for ja', () => {
  const ja = extractLocalizedReleaseNotes(BILINGUAL_SAMPLE, 'ja');
  assert.match(ja, /匿名データの改善/);
  assert.doesNotMatch(ja, /Improved telemetry/);
  assert.doesNotMatch(ja, /Download MOUSE-DECK/);
  assert.ok(ja.includes('• 匿名データの改善:'));
});

test('extractLocalizedReleaseNotes extracts English section for en', () => {
  const en = extractLocalizedReleaseNotes(BILINGUAL_SAMPLE, 'en');
  assert.match(en, /Improved telemetry/);
  assert.doesNotMatch(en, /匿名データの改善/);
  assert.doesNotMatch(en, /Download MOUSE-DECK/);
});

test('detectPostUpdateTransition ignores fresh install and same version, detects upgrade', () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  // Fresh install -> stores current version, returns null
  assert.equal(detectPostUpdateTransition('1.7.0', store), null);
  assert.equal(map.get(LAST_SEEN_VERSION_STORAGE_KEY), '1.7.0');

  // Same version -> returns null
  assert.equal(detectPostUpdateTransition('v1.7.0', store), null);

  // Upgraded -> returns transition
  const transition = detectPostUpdateTransition('1.7.1', store);
  assert.deepEqual(transition, { previousVersion: '1.7.0', currentVersion: '1.7.1' });

  // After marking seen -> returns null
  markUpdateNoticeSeen('1.7.1', store);
  assert.equal(detectPostUpdateTransition('1.7.1', store), null);
});

test('detectPostUpdateTransition handles legacy upgrade when onboarding was already completed', () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  const transition = detectPostUpdateTransition('v1.7.2', store, {
    treatMissingAsLegacyUpdate: true,
  });
  assert.deepEqual(transition, { previousVersion: '', currentVersion: '1.7.2' });

  markUpdateNoticeSeen('1.7.2', store);
  assert.equal(
    detectPostUpdateTransition('1.7.2', store, { treatMissingAsLegacyUpdate: true }),
    null,
  );
});
