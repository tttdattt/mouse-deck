import test from 'node:test';
import assert from 'node:assert/strict';
import { formatChargeMinutes, formatDurationHms, formatRemainingHours } from './formatTime';

test('formatRemainingHours formats sub-hour durations in minutes', () => {
  assert.equal(formatRemainingHours(0.2, { spaced: true }), '約 12 分');
  assert.equal(formatRemainingHours(0.2, { spaced: false }), '約 12分');
  assert.equal(formatRemainingHours(0.2, { spaced: false, prefix: '~' }), '~12分');
  assert.equal(formatRemainingHours(0.99, { spaced: true }), '約 59 分');
  assert.equal(formatRemainingHours(0, { spaced: true }), '約 0 分');
  assert.equal(formatRemainingHours(0, { spaced: false, prefix: '~' }), '~0分');
});

test('formatRemainingHours handles under 1 minute when positive hours round to 0 mins', () => {
  assert.equal(formatRemainingHours(0.005, { spaced: false }), '1分未満');
  assert.equal(formatRemainingHours(0.005, { spaced: true }), '1 分未満');
  assert.equal(formatRemainingHours(0.005, { spaced: false, prefix: '~' }), '1分未満');
});

test('formatRemainingHours formats 1 hour or more with 1 decimal place', () => {
  assert.equal(formatRemainingHours(0.995, { spaced: true }), '約 1.0 時間');
  assert.equal(formatRemainingHours(1.0, { spaced: true }), '約 1.0 時間');
  assert.equal(formatRemainingHours(1.5, { spaced: true }), '約 1.5 時間');
  assert.equal(formatRemainingHours(1.5, { spaced: false }), '約 1.5時間');
  assert.equal(formatRemainingHours(1.5, { spaced: false, prefix: '~' }), '~1.5時間');
  assert.equal(formatRemainingHours(19.5, { spaced: false }), '約 19.5時間');
  assert.equal(formatRemainingHours(13.8, { spaced: false, prefix: '~' }), '~13.8時間');
});

test('formatRemainingHours supports English output with lang: en', () => {
  assert.equal(formatRemainingHours(7.4, { lang: 'en' }), '~7.4 h');
  assert.equal(formatRemainingHours(0.7, { lang: 'en' }), '~42 min');
  assert.equal(formatRemainingHours(0.005, { lang: 'en' }), '< 1 min');
  assert.equal(formatRemainingHours(0, { lang: 'en' }), '~0 min');
});

test('formatChargeMinutes and formatDurationHms support ja and en', () => {
  assert.equal(formatChargeMinutes(42, 'ja'), '約 42 分');
  assert.equal(formatChargeMinutes(42, 'en'), '~42 min');
  assert.equal(formatChargeMinutes(85, 'ja'), '約 1時間 25分');
  assert.equal(formatChargeMinutes(85, 'en'), '~1h 25m');
  assert.equal(formatDurationHms(8674, 'ja'), '2時間24分34秒');
  assert.equal(formatDurationHms(8674, 'en'), '2h 24m 34s');
});
