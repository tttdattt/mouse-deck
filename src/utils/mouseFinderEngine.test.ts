import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_FINDER_ANSWERS,
  DEFAULT_REFERENCE_ADJUSTMENTS,
  classifySensorTier,
  evaluateFinderMatches,
  getActiveQuestions,
} from './mouseFinderEngine';
import { resolveMouseImageUrl } from './assetUrl';
import type { SupportedDeviceItem } from './expandDevices';

const fallbackPath = path.resolve(process.cwd(), 'public', 'devices-fallback.json');
const allDevices: SupportedDeviceItem[] = JSON.parse(fs.readFileSync(fallbackPath, 'utf8')).devices;

test('fps_tps with claw, medium hand, ultralight, wireless_24g, 8000Hz surfaces top-tier 8K mice', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'fps_tps',
    grip: 'claw',
    handSize: 'medium',
    shape: 'symmetrical',
    weight: 'ultralight',
    connectivityModes: ['wireless_24g'],
    polling: '8000',
    sideButtons: 'two',
  });

  assert.ok(res.candidates.length > 0, 'Expected ranked FPS candidates');
  assert.ok(res.answeredCount >= 7);
  for (const cand of res.candidates.slice(0, 5)) {
    assert.ok(typeof cand.score === 'number' && cand.score > 50);
    const maxPoll = Math.max(
      cand.device.maxPollingHzWireless ?? 0,
      cand.device.maxPollingHzWired ?? 0
    );
    assert.ok(maxPoll >= 8000, `Expected >=8000Hz for ${cand.device.displayName}`);
  }
});

test('0 or 1 answered condition hides match percentage (score === null)', () => {
  const zero = evaluateFinderMatches(allDevices, { ...DEFAULT_FINDER_ANSWERS });
  assert.equal(zero.answeredCount, 0);
  assert.equal(zero.candidates[0]?.score, null);

  const one = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'fps_tps',
  });
  assert.equal(one.answeredCount, 1);
  assert.equal(one.candidates[0]?.score, null);
});

test('work_portable with bluetooth required surfaces Bluetooth-capable mice at the top', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'work_portable',
    connectivityModes: ['bluetooth'],
    charging: 'long_battery',
  });

  assert.ok(res.candidates.length > 0);
  for (const cand of res.candidates.slice(0, 5)) {
    assert.equal(cand.device.supportsBluetooth, true);
  }
});

test('mmo_moba with three_plus side buttons prioritizes multi-button mice', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'mmo_moba',
    sideButtons: 'three_plus',
  });

  assert.ok(res.candidates.length > 0);
  for (const cand of res.candidates.slice(0, 5)) {
    assert.ok((cand.device.buttonCount ?? 0) >= 6);
  }
});

test('getActiveQuestions omits duplicate weight/palm steps when reference mouse & adjustments are set', () => {
  const refDev = allDevices.find((d) => d.id === 'logitech-g-pro-x-superlight-2') ?? allDevices[0];
  const answers = {
    ...DEFAULT_FINDER_ANSWERS,
    referenceMouseId: refDev.id,
    referenceAdjust: {
      ...DEFAULT_REFERENCE_ADJUSTMENTS,
      weight: 'lighter' as const,
      length: 'shorter' as const,
    },
    connectivityModes: ['wired' as const],
  };

  const deepQs = getActiveQuestions('deep', answers);
  assert.equal(deepQs[0], 'referenceMouse');
  assert.equal(deepQs[1], 'referenceAdjust');
  assert.ok(!deepQs.includes('weight'), 'Duplicate weight step should be skipped');
  assert.ok(!deepQs.includes('charging'), 'Charging step should be skipped for wired-only');
  assert.ok(!deepQs.includes('palmContact'), 'Duplicate palmContact step should be skipped');
});

test('classifySensorTier recognizes PAW3955 as flagship and SteelSeries TrueMove Pro/Air as high_end', () => {
  const base = allDevices[0];
  assert.equal(classifySensorTier({ ...base, sensor: 'PixArt PAW3955', maxIps: 750 }), 'flagship');
  assert.equal(classifySensorTier({ ...base, sensor: 'SteelSeries TrueMove Pro', maxIps: 450 }), 'high_end');
  assert.equal(classifySensorTier({ ...base, sensor: 'SteelSeries TrueMove Air', maxIps: 400 }), 'high_end');
});

test('optional humpPosition softly boosts matching grip without penalizing unspecified models', () => {
  const base: SupportedDeviceItem = {
    ...(allDevices.find((d) => d.shape === 'Symmetrical' && d.dimensionsMm) ?? allDevices[0]),
    dimensionsMm: { length: 120, width: 62, height: 38 },
    weightGrams: 50,
    shape: 'Symmetrical',
  };
  const rear = { ...base, id: 'test-rear', displayName: 'Test Rear', humpPosition: 'rear' as const };
  const flat = { ...base, id: 'test-flat', displayName: 'Test Flat', humpPosition: 'flat' as const };
  const none = { ...base, id: 'test-none', displayName: 'Test None', humpPosition: null };

  const clawRes = evaluateFinderMatches([rear, flat, none], {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'fps_tps',
    grip: 'claw',
    handSize: 'medium',
  });
  assert.equal(clawRes.candidates[0]?.device.id, 'test-rear');

  const tipRes = evaluateFinderMatches([rear, flat, none], {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'fps_tps',
    grip: 'fingertip',
    handSize: 'medium',
  });
  assert.equal(tipRes.candidates[0]?.device.id, 'test-flat');
});

test('resolveMouseImageUrl rewrites /mouse-images/* only when CDN base is configured', () => {
  assert.equal(resolveMouseImageUrl('/mouse-images/lamzu-maya.webp', ''), '/mouse-images/lamzu-maya.webp');
  assert.equal(
    resolveMouseImageUrl('/mouse-images/lamzu-maya.webp', 'https://assets.mouse-deck.example/'),
    'https://assets.mouse-deck.example/mouse-images/lamzu-maya.webp'
  );
  assert.equal(
    resolveMouseImageUrl('https://cdn.other.test/a.webp', 'https://assets.mouse-deck.example'),
    'https://cdn.other.test/a.webp'
  );
});
