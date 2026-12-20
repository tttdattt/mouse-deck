import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAGNOSTICS_MAX_LENGTH,
  buildAppDiagnostics,
  buildAppDiagnosticsWithHidSnapshot,
  formatHexId,
  formatHidDiagnosticEntry,
  formatHidDiagnosticSnapshot,
  type HidDiagnosticEntry,
  type HidDiagnosticSnapshot,
} from './diagnostics';
import { getHidDiagnosticSnapshot } from '../services/mouseApi';
import type { DeviceSettings, MouseTelemetry } from '../types/mouse';

const SAMPLE_TELEMETRY = {
  connected: true,
  dongleConnected: true,
  wiredConnected: false,
  deviceName: 'LAMZU MAYA 8K',
  deviceKind: 'lamzu-maya',
  connectionMode: '2.4GHz',
  vid: 0x3554,
  pid: 0xf5d5,
  batteryPercent: 80,
  isCharging: false,
  pollingRateHz: 1000,
  dpi: 800,
  activeProfile: 1,
} as unknown as MouseTelemetry;

const SAMPLE_SETTINGS = {
  anonId: 'anon-test-id-1234',
} as unknown as DeviceSettings;

const SAMPLE_SNAPSHOT: HidDiagnosticSnapshot = {
  schemaVersion: 1,
  os: 'windows',
  arch: 'x86_64',
  totalHidInterfaces: 18,
  mouseInterfaceCount: 2,
  entries: [
    {
      vid: '0x3554',
      pid: '0xF5D5',
      usagePage: '0xFF00',
      usage: '0x0001',
      interfaceNumber: 1,
      busType: 'USB',
      manufacturerString: 'LAMZU',
      productString: 'LAMZU MAYA 8K Dongle',
      matchedSpecId: 'lamzu-maya',
      supportLevel: 'full_hid',
      connectionMode: '2.4GHz',
    },
    {
      vid: '0xBEEF',
      pid: '0x0042',
      usagePage: '0x0001',
      usage: '0x0002',
      interfaceNumber: 0,
      busType: 'USB',
      productString: 'Unknown Gaming Mouse',
      matchedSpecId: null,
      supportLevel: null,
      connectionMode: null,
    },
  ],
};

test('formatHexId formats valid numbers and falls back to N/A', () => {
  assert.equal(formatHexId(0x3554), '0x3554');
  assert.equal(formatHexId(0x0042), '0x0042');
  assert.equal(formatHexId(0), 'N/A');
  assert.equal(formatHexId(undefined), 'N/A');
  assert.equal(formatHexId(Number.NaN), 'N/A');
});

test('buildAppDiagnostics remains backward-compatible without HID snapshot', () => {
  const report = buildAppDiagnostics(SAMPLE_TELEMETRY, SAMPLE_SETTINGS);
  assert.ok(report.startsWith('MOUSE DECK Diagnostics | App: '));
  assert.ok(report.includes('User ID: anon-test-id-1234'));
  assert.ok(report.includes('Device: LAMZU MAYA 8K'));
  assert.ok(report.includes('Kind: lamzu-maya'));
  assert.ok(report.includes('Mode: 2.4GHz'));
  assert.ok(report.includes('VID: 0x3554 | PID: 0xF5D5'));
  assert.equal(report.includes('HID Snapshot'), false);
});

test('buildAppDiagnostics formats and appends anonymous HID snapshot when provided', () => {
  const report = buildAppDiagnostics(SAMPLE_TELEMETRY, SAMPLE_SETTINGS, SAMPLE_SNAPSHOT);
  const lines = report.split('\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[0].includes('VID: 0x3554 | PID: 0xF5D5'));
  assert.equal(lines[1], 'HID Snapshot (v1, windows/x86_64, mouse_if: 2/18):');
  assert.equal(
    lines[2],
    '- 0x3554:0xF5D5 | UP:0xFF00 U:0x0001 IF:1 | USB | LAMZU / LAMZU MAYA 8K Dongle | spec:lamzu-maya (full_hid, 2.4GHz)'
  );
  assert.equal(
    lines[3],
    '- 0xBEEF:0x0042 | UP:0x0001 U:0x0002 IF:0 | USB | Unknown Gaming Mouse | spec:unmatched'
  );
});

test('formatHidDiagnosticSnapshot handles empty entries and enforces maxLength truncation', () => {
  const emptyText = formatHidDiagnosticSnapshot({
    schemaVersion: 1,
    os: 'windows',
    arch: 'x86_64',
    totalHidInterfaces: 5,
    mouseInterfaceCount: 0,
    entries: [],
  });
  assert.ok(emptyText.includes('(no mouse-relevant HID interfaces detected)'));

  const manyEntries: HidDiagnosticEntry[] = Array.from({ length: 80 }, (_, idx) => ({
    vid: '0x3554',
    pid: `0x${(0xf500 + idx).toString(16).toUpperCase().padStart(4, '0')}`,
    usagePage: '0xFF00',
    usage: '0x0001',
    interfaceNumber: idx,
    busType: 'USB',
    manufacturerString: 'LAMZU',
    productString: `LAMZU Test Interface #${idx}`,
    matchedSpecId: 'lamzu-maya',
    supportLevel: 'full_hid',
    connectionMode: '2.4GHz',
  }));
  const largeReport = buildAppDiagnostics(SAMPLE_TELEMETRY, SAMPLE_SETTINGS, {
    schemaVersion: 1,
    os: 'windows',
    arch: 'x86_64',
    totalHidInterfaces: 120,
    mouseInterfaceCount: manyEntries.length,
    entries: manyEntries,
  });
  assert.ok(
    largeReport.length <= DIAGNOSTICS_MAX_LENGTH,
    `expected report length <= ${DIAGNOSTICS_MAX_LENGTH}, got ${largeReport.length}`
  );
  assert.ok(largeReport.includes('more interfaces truncated)'));
});

test('formatHidDiagnosticEntry handles unmatched Bluetooth entries cleanly', () => {
  const formatted = formatHidDiagnosticEntry({
    vid: '0x0000',
    pid: '0x0000',
    usagePage: '0x0001',
    usage: '0x0002',
    interfaceNumber: -1,
    busType: 'Bluetooth',
    productString: 'Generic BT Mouse',
    matchedSpecId: null,
    supportLevel: null,
    connectionMode: 'Bluetooth',
  });
  assert.equal(
    formatted,
    '- 0x0000:0x0000 | UP:0x0001 U:0x0002 IF:-1 | Bluetooth | Generic BT Mouse | spec:unmatched (Bluetooth)'
  );
});

test('buildAppDiagnosticsWithHidSnapshot gracefully falls back on null or rejected fetch', async () => {
  const withSnap = await buildAppDiagnosticsWithHidSnapshot(
    SAMPLE_TELEMETRY,
    SAMPLE_SETTINGS,
    async () => SAMPLE_SNAPSHOT
  );
  assert.ok(withSnap.includes('HID Snapshot (v1, windows/x86_64, mouse_if: 2/18):'));

  const withError = await buildAppDiagnosticsWithHidSnapshot(
    SAMPLE_TELEMETRY,
    SAMPLE_SETTINGS,
    async () => {
      throw new Error('IPC unavailable');
    }
  );
  assert.equal(withError, buildAppDiagnostics(SAMPLE_TELEMETRY, SAMPLE_SETTINGS));

  // In non-Tauri / web demo runtime, getHidDiagnosticSnapshot safely returns null
  const webSnap = await getHidDiagnosticSnapshot();
  assert.equal(webSnap, null);
});
