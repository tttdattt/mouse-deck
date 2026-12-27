import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_VERSION,
  normalizeDpiValue,
  applyPerformanceInterlock,
  getPollingRatesForConnection,
  validateMainButtonAssignment,
  applyMacroDelayMode,
  moveMacroEvent,
  getInitialHubState,
  listenTauriEvent,
  mouseApi,
  resolveDeviceKind,
  isWiredOnlySpec,
  isEditionLockedByHardware,
} from './mouseApi';
import {
  autoArrangeOverlayTiles,
  clampOverlayTilePos,
  getDefaultOverlayConfig,
  getEnabledTilesBounds,
  hasAnyEnabledTileOverlap,
  normalizeOverlayConfig,
  resolveOverlayPopoverDirection,
  resolveTileOverlaps,
} from '../utils/overlayLayout';

test('normalizeDpiValue clamps between 50 and 30000 in 50-step increments', () => {
  assert.equal(normalizeDpiValue(20), 50);
  assert.equal(normalizeDpiValue(35000), 30000);
  assert.equal(normalizeDpiValue(824), 800);
  assert.equal(normalizeDpiValue(826), 850);
  assert.equal(normalizeDpiValue(1600), 1600);
});

test('applyPerformanceInterlock disables 20K FPS automatically when HyperMode is OFF', () => {
  const initial = getInitialHubState().profiles[1].performance;
  const hyperOn = applyPerformanceInterlock(initial, { hyperMode: true, fps20k: true });
  assert.equal(hyperOn.hyperMode, true);
  assert.equal(hyperOn.fps20k, true);

  const hyperOff = applyPerformanceInterlock(hyperOn, { hyperMode: false });
  assert.equal(hyperOff.hyperMode, false);
  assert.equal(hyperOff.fps20k, false);
});

test('getPollingRatesForConnection adapts between 2.4GHz 8K and Wired 1K', () => {
  const perf = getInitialHubState().profiles[3].performance;
  const wireless = getPollingRatesForConnection('2.4GHz', perf);
  assert.deepEqual(wireless.options, [500, 1000, 2000, 4000, 8000]);
  assert.equal(wireless.active, 8000);

  const wired = getPollingRatesForConnection('Wired', perf);
  assert.deepEqual(wired.options, [125, 250, 500, 1000]);
  assert.equal(wired.active, 1000);
});

test('validateMainButtonAssignment enforces minimum 1 LeftClick across main 5 buttons', () => {
  const main = getInitialHubState().profiles[1].buttons.main;
  const blocked = validateMainButtonAssignment(main, 'btnLeft', { category: 'Disable' });
  assert.equal(blocked.valid, false);

  const withSecondaryLeft = {
    ...main,
    btnRight: { category: 'Mouse' as const, mouseFunc: 'LeftClick' as const },
  };
  const allowed = validateMainButtonAssignment(withSecondaryLeft, 'btnLeft', { category: 'Disable' });
  assert.equal(allowed.valid, true);
});

test('applyMacroDelayMode supports RecordDelay and CustomDelay (Fixed, Minimum, Individual)', () => {
  const events = getInitialHubState().macros[0].events;
  const moved = moveMacroEvent(events, 1, 'down');
  assert.equal(moved[2].id, 'ev-2');

  const customFixed85 = applyMacroDelayMode(events, 'CustomDelay', 'Fixed', 85);
  const delays = customFixed85.filter((e) => e.type === 'Delay');
  assert.ok(delays.length > 0 && delays.every((d) => d.delayMs === 85));

  const customMin = applyMacroDelayMode(events, 'CustomDelay', 'Minimum', 85);
  assert.equal(customMin.some((e) => e.type === 'Delay'), false);

  // Restoring from Minimum to Individual re-inserts editable delays
  const restoredIndividual = applyMacroDelayMode(customMin, 'CustomDelay', 'Individual', 40);
  assert.equal(restoredIndividual.some((e) => e.type === 'Delay'), true);
});

test('getInitialHubState includes 8K receiver detection flags, Virtual BMS telemetry, taskbar/OSD defaults, and 5 DPI stages', () => {
  const initial = getInitialHubState();
  assert.equal(initial.telemetry.dongleConnected, true);
  assert.equal(initial.telemetry.wiredConnected, true);
  assert.equal(initial.telemetry.virtualBatteryPercent, 84.0);
  assert.equal(initial.telemetry.remainingHours, 19.5);
  assert.equal(initial.telemetry.remainingHoursActive, 13.8);
  assert.equal(initial.telemetry.currentDrawMa, 4.85);
  assert.equal(initial.telemetry.sensorPowerState, 'RUN');
  assert.equal(initial.telemetry.estimatedCapacityMah, 288);
  assert.equal(initial.telemetry.equivalentCycles, 6.4);
  assert.equal(initial.telemetry.bmsConfidence, 'Locked');
  assert.equal(initial.telemetry.todayUsageSeconds, 13500);
  assert.equal(initial.telemetry.todayBatteryDrainPct, 7.2);
  assert.equal(initial.telemetry.estimatedChargeMinutes, 28);
  assert.equal(initial.telemetry.estimatedChargeMinutesToTarget, 0);
  assert.equal(initial.telemetry.chargeStatus, 'Inactive');
  assert.equal(initial.telemetry.chargePauseReason, null);
  assert.equal(initial.telemetry.chargeConfidencePct, 92);
  assert.equal(initial.settings.autoStart, true);
  assert.equal(initial.settings.autoStartMode, 'tray');
  assert.equal(initial.settings.fullBatteryNotify, true);
  assert.equal(initial.settings.chargeTargetEnabled, false);
  assert.equal(initial.settings.chargeTargetPct, 80);
  assert.equal(initial.settings.trayBatteryIcon, true);
  assert.equal(initial.settings.taskbarShowBattery, true);
  assert.equal(initial.settings.taskbarShowDpi, true);
  assert.equal(initial.settings.taskbarShowPolling, true);
  assert.equal(initial.settings.osdEnabled, true);
  assert.equal(initial.profiles[1].stages.length, 5);
  assert.equal(initial.profiles[1].stages[4].x, 6400);
  assert.equal(initial.profiles[1].stages[4].color, '#F43F5E');
});

test('mouseApi.getBmsUsageSnapshot, selectBmsLogDir, and logUserLabel return realistic Virtual BMS v2.25 data', async () => {
  const snap = await mouseApi.getBmsUsageSnapshot();
  assert.ok(snap !== null);
  assert.equal(snap.accuracyPct, 88);
  assert.equal(snap.bands.length, 4);
  assert.equal(snap.bands.filter((b) => b.active).length, 1);

  const newDir = await mouseApi.selectBmsLogDir();
  assert.ok(typeof newDir === 'string' && newDir.length > 0);
  const updatedSnap = await mouseApi.getBmsUsageSnapshot();
  assert.equal(updatedSnap?.logDir, newDir);

  assert.equal(await mouseApi.logUserLabel('ゲーム開始'), true);
  assert.equal(await mouseApi.logUserLabel('   '), false);
});

test('non-Tauri browser fallback supports fetchHubState, fetchTelemetry, and listenTauriEvent no-op', async () => {
  const state = await mouseApi.fetchHubState();
  assert.equal(state.activeProfileId, 1);
  const tel = await mouseApi.fetchTelemetry();
  assert.equal(tel.batteryPercent, 84);
  const unlisten = await listenTauriEvent('telemetry-updated', () => {});
  assert.equal(typeof unlisten, 'function');
  unlisten();
  assert.equal(APP_VERSION, 'v1.15.2');
  await mouseApi.setOverlayBatteryHover(true);
  await mouseApi.setOverlayBatteryHover(false);
});

test('loadColorPresets fetches /mouse-images/color-presets.json before remote fallback', async () => {
  const prevFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requested.push(url);
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          'lamzu-maya': [
            {
              id: 'eid2',
              label: 'REJECT SPECIAL EDITION',
              colorHex: '#d4d3e9',
              imageUrl: '/mouse-images/lamzu-maya-eid2.webp',
            },
          ],
        }),
    } as Response;
  }) as typeof fetch;
  try {
    const presets = await mouseApi.loadColorPresets();
    assert.equal(requested[0], '/mouse-images/color-presets.json');
    assert.equal(presets['lamzu-maya']?.[0]?.label, 'REJECT SPECIAL EDITION');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Tauri runtime routes all mouseApi commands through window.__TAURI_INTERNALS__.invoke', async () => {
  const calls: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
  const mockState = getInitialHubState();
  mockState.telemetry.batteryPercent = 73;

  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    __TAURI_INTERNALS__: {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        calls.push({ cmd, args });
        switch (cmd) {
          case 'get_hub_state':
            return mockState;
          case 'get_telemetry':
            return mockState.telemetry;
          case 'sync_profile_to_device':
            return { ok: true, syncedAt: '12:00:00' };
          case 'sync_macro_slot':
            return { ok: false };
          case 'update_device_settings':
            return true;
          case 'factory_reset_device':
            return mockState;
          case 'get_bms_usage_snapshot':
            return null;
          case 'log_user_label':
            return true;
          case 'select_bms_log_dir':
            return 'C:\\Logs';
          case 'set_overlay_battery_hover':
            return undefined;
          default:
            throw new Error(`Unexpected command: ${cmd}`);
        }
      },
    },
  };

  try {
    const hub = await mouseApi.fetchHubState();
    assert.equal(hub.telemetry.batteryPercent, 73);

    const tel = await mouseApi.fetchTelemetry();
    assert.equal(tel.batteryPercent, 73);

    const profRes = await mouseApi.syncProfileToDevice(mockState.profiles[1]);
    assert.equal(profRes.ok, true);

    const macroRes = await mouseApi.syncMacroSlot(mockState.macros[0]);
    assert.equal(macroRes.ok, false);

    const settingsRes = await mouseApi.updateDeviceSettings(mockState.settings);
    assert.equal(settingsRes.ok, true);

    await mouseApi.factoryResetDevice();
    assert.equal(await mouseApi.getBmsUsageSnapshot(), null);
    assert.equal(await mouseApi.logUserLabel('test'), true);
    assert.equal(await mouseApi.selectBmsLogDir(), 'C:\\Logs');
    await mouseApi.setOverlayBatteryHover(true);

    assert.deepEqual(
      calls.map((c) => c.cmd),
      [
        'get_hub_state',
        'get_telemetry',
        'sync_profile_to_device',
        'sync_macro_slot',
        'update_device_settings',
        'factory_reset_device',
        'get_bms_usage_snapshot',
        'log_user_label',
        'select_bms_log_dir',
        'set_overlay_battery_hover',
      ]
    );
    assert.deepEqual(calls[calls.length - 1].args, { hovered: true });
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('Desktop Overlay defaults, auto-arrange presets, popover directions, and listMonitors work reliably', async () => {
  const initial = getInitialHubState();
  const def = getDefaultOverlayConfig();
  assert.deepEqual(initial.settings.overlay, def);
  assert.equal(def.enabled, false);
  assert.equal(def.locked, true);
  assert.equal(def.anchor, 'top-right');
  assert.equal(def.opacity, 0.88);
  assert.equal(def.scale, 1.0);
  assert.equal(def.bgColor, '#0E0E11');
  assert.equal(def.textColor, '#F4F4F6');
  assert.equal(def.showBorder, true);
  assert.equal(def.frameWidth, 162);
  assert.equal(def.frameHeight, 84);
  assert.equal(def.tiles.length, 6);

  // Auto-arrange row / column / grid-2 shrinks frame tightly to enabled tiles
  const partialTiles = def.tiles.map((t, i) => ({ ...t, enabled: i < 3 }));
  const rowLayout = autoArrangeOverlayTiles(partialTiles, 'row');
  assert.equal(rowLayout.frameHeight, 28);
  assert.equal(rowLayout.frameWidth, 244);

  const colLayout = autoArrangeOverlayTiles(partialTiles, 'column');
  assert.equal(colLayout.frameWidth, 80);
  assert.equal(colLayout.frameHeight, 84);

  const gridLayout = autoArrangeOverlayTiles(partialTiles, 'grid-2');
  assert.equal(gridLayout.frameWidth, 162);
  assert.equal(gridLayout.frameHeight, 56);

  // Real-size clamping allows reaching exact 0px edges for compact tiles
  assert.deepEqual(clampOverlayTilePos(-12, -8, 120, 40, 52, 18), { x: 0, y: 0 });
  assert.deepEqual(clampOverlayTilePos(999, 999, 120, 40, 52, 18), { x: 68, y: 22 });

  // Normalize clamps invalid/out-of-bounds values gracefully and honors 48x24 min frame
  const norm = normalizeOverlayConfig({
    opacity: 0.01,
    scale: 4.5,
    bgColor: 'not-a-color',
    textColor: '#abc',
    frameWidth: 48,
    frameHeight: 24,
  });
  assert.equal(norm.opacity, 0.1);
  assert.equal(norm.scale, 2.0);
  assert.equal(norm.bgColor, '#0E0E11');
  assert.equal(norm.textColor, '#AABBCC');
  assert.equal(norm.frameWidth, 48);
  assert.equal(norm.frameHeight, 24);

  // Edge-aware popover direction never clips screen edges
  assert.deepEqual(resolveOverlayPopoverDirection('top-right', 100, 0), {
    direction: 'bottom',
    align: 'end',
  });
  assert.deepEqual(resolveOverlayPopoverDirection('bottom-left', 0, 100), {
    direction: 'top',
    align: 'start',
  });
  assert.deepEqual(resolveOverlayPopoverDirection('custom', 90, 50), {
    direction: 'left',
    align: 'end',
  });
  assert.deepEqual(resolveOverlayPopoverDirection('custom', 10, 45), {
    direction: 'right',
    align: 'start',
  });

  // Non-Tauri browser preview mock monitors
  const monitors = await mouseApi.listMonitors();
  assert.equal(monitors.length, 2);
  assert.equal(monitors[0].isPrimary, true);
  assert.equal(monitors[1].isPrimary, false);
});

test('Overlay autoArrange overlap prevention, tight bounds, deviceKind resolution, and app update check', async () => {
  const def = getDefaultOverlayConfig();
  assert.equal(def.autoArrange, true);
  assert.equal(def.showBackground, true);
  assert.equal(normalizeOverlayConfig({ autoArrange: false }).autoArrange, false);
  assert.equal(normalizeOverlayConfig({ showBackground: false }).showBackground, false);

  // Overlapping tiles dragged onto same spot get pushed apart with 0 overlap
  const collidingTiles = def.tiles.map((t) =>
    t.id === 'dpi' ? { ...t, x: def.tiles[0].x + 12, y: def.tiles[0].y + 4 } : { ...t }
  );
  assert.equal(hasAnyEnabledTileOverlap(collidingTiles), true);

  const resolved = resolveTileOverlaps(collidingTiles, 360, 180, 'dpi');
  assert.equal(hasAnyEnabledTileOverlap(resolved.tiles), false);
  const dpiTile = resolved.tiles.find((t) => t.id === 'dpi');
  assert.equal(dpiTile?.x, def.tiles[0].x + 12);
  assert.equal(dpiTile?.y, def.tiles[0].y + 4);

  // Tight live bounds wrap ONLY enabled tiles, ignoring empty editor frame margins
  const twoTiles = def.tiles.map((t) => ({
    ...t,
    enabled: t.id === 'battery' || t.id === 'dpi',
    x: t.id === 'battery' ? 40 : t.id === 'dpi' ? 180 : 0,
    y: t.id === 'battery' ? 32 : t.id === 'dpi' ? 32 : 0,
  }));
  const bounds = getEnabledTilesBounds(twoTiles);
  assert.deepEqual(bounds, {
    minX: 40,
    minY: 32,
    width: 180 + 76 - 40, // 216
    height: 24,
  });

  const measuredBounds = getEnabledTilesBounds(twoTiles, {
    battery: { width: 52, height: 18 },
    dpi: { width: 64, height: 18 },
  });
  assert.deepEqual(measuredBounds, {
    minX: 40,
    minY: 32,
    width: 180 + 64 - 40, // 204
    height: 18,
  });

  // Device kind detection (never guesses from deviceName when deviceKind is missing)
  assert.equal(resolveDeviceKind({ deviceName: 'LAMZU MAYA 8K RECEIVER' }), '');
  assert.equal(resolveDeviceKind({ deviceName: 'ATTACK SHARK X11' }), '');
  assert.equal(
    resolveDeviceKind({ deviceKind: 'attack-shark-x11', deviceName: 'Custom' }),
    'attack-shark-x11'
  );

  // App update check returns structured info in preview mode
  const updateInfo = await mouseApi.checkAppUpdate();
  assert.equal(typeof updateInfo.currentVersion, 'string');
  assert.equal(typeof updateInfo.available, 'boolean');
});

test('isWiredOnlySpec detects wired-only models purely from MouseSpec fields', () => {
  assert.equal(
    isWiredOnlySpec({
      id: 'egg-op1-8k',
      displayName: 'Endgame Gear OP1 8k',
      maxDpi: 26000,
      dpiStep: 50,
      wirelessPollingRates: [],
      wiredPollingRates: [1000, 2000, 4000, 8000],
      maxPollingHzWireless: 0,
      supportsHyperMode: false,
      supports20kFps: false,
      supportsLod: true,
      supportsAngleTune: false,
      supportsMotionSync: true,
      supportsBottomDpiSwitch: false,
      connectivity: ['wired'],
      supportsBluetooth: false,
      batteryCapacityMah: 0,
    }),
    true
  );
  assert.equal(
    isWiredOnlySpec({
      id: 'lamzu-maya',
      displayName: 'LAMZU MAYA',
      maxDpi: 30000,
      dpiStep: 50,
      wirelessPollingRates: [1000, 8000],
      wiredPollingRates: [1000],
      maxPollingHzWireless: 8000,
      supportsHyperMode: true,
      supports20kFps: true,
      supportsLod: true,
      supportsAngleTune: true,
      supportsMotionSync: true,
      supportsBottomDpiSwitch: true,
      connectivity: ['wired', 'wireless24g'],
      supportsBluetooth: false,
      batteryCapacityMah: 300,
    }),
    false
  );
});

test('loadEditionPresets parses 2-tier tree and isEditionLockedByHardware locks EID collab', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () => ({
    ok: true,
    text: async () =>
      JSON.stringify({
        'lamzu-maya': {
          editions: [
            {
              id: 'standard',
              label: 'Standard',
              isCollab: false,
              hasColorVariants: true,
              colors: [
                { id: 'eid0', label: 'Cloud Grey', colorHex: '#a1a1aa', imageUrl: '/mouse-images/lamzu-maya.webp' },
                { id: 'eid1', label: 'Black', colorHex: '#18181b', imageUrl: '/mouse-images/lamzu-maya-black.webp' },
              ],
            },
            {
              id: 'reject',
              label: 'REJECT SPECIAL EDITION',
              officialName: 'REJECT x LAMZU MAYA 8K',
              isCollab: true,
              hasColorVariants: false,
              colors: [
                {
                  id: 'eid7',
                  label: 'REJECT SPECIAL EDITION',
                  officialName: 'REJECT x LAMZU MAYA 8K',
                  colorHex: '#60a5fa',
                  imageUrl: '/mouse-images/lamzu-maya-reject.webp',
                },
              ],
            },
          ],
        },
      }),
  })) as unknown as typeof fetch;

  try {
    const editionsMap = await mouseApi.loadEditionPresets();
    const editions = editionsMap['lamzu-maya'] ?? [];
    assert.equal(editions.length, 2);
    assert.equal(editions[0].hasColorVariants, true);
    assert.equal(editions[1].isCollab, true);
    assert.equal(editions[1].hasColorVariants, false);
    assert.equal(isEditionLockedByHardware({ eid: 7 }, editions), true);
    assert.equal(isEditionLockedByHardware({ eid: 0 }, editions), false);
    assert.equal(isEditionLockedByHardware({ eid: null }, editions), false);
  } finally {
    globalThis.fetch = prevFetch;
  }
});




