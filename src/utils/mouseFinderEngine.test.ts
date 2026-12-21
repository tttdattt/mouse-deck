import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_FINDER_ANSWERS,
  classifySensorTier,
  evaluateFinderMatches,
} from './mouseFinderEngine';
import type { SupportedDeviceItem } from './expandDevices';

const fallbackPath = path.resolve(process.cwd(), 'public', 'devices-fallback.json');
const allDevices: SupportedDeviceItem[] = JSON.parse(fs.readFileSync(fallbackPath, 'utf8')).devices;

test('flagship performanceTier excludes entry sensors and surfaces high-end 8K mice', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'fps_competitive',
    performanceTier: 'flagship',
    grip: 'claw',
    handSize: 'medium',
    shape: 'symmetrical',
    weight: 'ultralight',
    connectivity: 'wireless_24g',
    minPolling: '8000',
    switchType: 'optical',
    buttonPref: 'standard_5',
  });

  assert.ok(res.strictMatchCount > 0, 'Expected at least 1 strict flagship FPS match');
  for (const cand of res.candidates.slice(0, 5)) {
    assert.equal(
      classifySensorTier(cand.device),
      'flagship',
      `Expected flagship sensor for ${cand.device.displayName}`
    );
    const maxPoll = Math.max(
      cand.device.maxPollingHzWireless ?? 0,
      cand.device.maxPollingHzWired ?? 0
    );
    assert.ok(maxPoll >= 8000, `Expected >=8000Hz for ${cand.device.displayName}`);
  }
});

test('supportPref full_hid_only excludes pure driverless detect_only models', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    supportPref: 'full_hid_only',
  });

  assert.equal(
    res.strictMatchCount,
    allDevices.filter((d) => d.supportLevel !== 'detect_only').length,
  );
  assert.ok(
    res.candidates.every((c) => c.device.supportLevel !== 'detect_only'),
    'No detect_only devices should remain when full_hid_only is active'
  );
});

test('office_portable with bluetooth_needed and solid shell returns BT solid mice', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'office_portable',
    connectivity: 'bluetooth_needed',
    shell: 'solid',
  });

  assert.ok(res.strictMatchCount > 0);
  for (const cand of res.candidates.slice(0, 5)) {
    assert.equal(cand.device.supportsBluetooth, true);
  }
});

test('mmo_work with multi_6plus prioritizes mice with 6+ buttons', () => {
  const res = evaluateFinderMatches(allDevices, {
    ...DEFAULT_FINDER_ANSWERS,
    useCase: 'mmo_work',
    buttonPref: 'multi_6plus',
  });

  assert.ok(res.strictMatchCount > 0);
  for (const cand of res.candidates.slice(0, 5)) {
    assert.ok((cand.device.buttonCount ?? 0) >= 6);
  }
});

test('classifySensorTier recognizes PAW3955 as flagship and SteelSeries TrueMove Pro/Air as high_end', () => {
  const base = allDevices[0];
  assert.equal(classifySensorTier({ ...base, sensor: 'PixArt PAW3955', maxIps: 750 }), 'flagship');
  assert.equal(classifySensorTier({ ...base, sensor: 'SteelSeries TrueMove Pro', maxIps: 450 }), 'high_end');
  assert.equal(classifySensorTier({ ...base, sensor: 'SteelSeries TrueMove Air', maxIps: 400 }), 'high_end');
});
