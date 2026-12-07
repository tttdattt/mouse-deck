import {
  BmsUsageSnapshot,
  ButtonAssignment,
  ButtonsConfig,
  CollectionDeviceView,
  CollectionSnapshot,
  ColorPresetItem,
  ConnectionMode,
  CustomDelaySubMode,
  DeviceKind,
  DeviceSettings,
  DpiStage,
  MacroDelayMode,
  MacroEvent,
  MacroSlot,
  MainButtonId,
  MonitorInfo,
  MouseHubState,
  MouseSpec,
  MouseTelemetry,
  PerformanceConfig,
  PollingRate,
  ProfileConfig,
  ProfileId,
  StartupBehavior,
  SupportedDeviceCatalogItem,
  WiredPollingRate,
  WirelessPollingRate,
} from '../types/mouse';
import { getDefaultOverlayConfig, normalizeOverlayConfig } from '../utils/overlayLayout';

const STORAGE_KEY = 'lamzu_maya_hub_state_v3';

export const STAGE_COLOR_PRESETS = [
  '#FF5500', // Industrial Orange (Signature Accent)
  '#E4E4E7', // Pure Chalk
  '#38BDF8', // Ice Blue
  '#A3E635', // Acid Lime
  '#F43F5E', // Signal Crimson
  '#A855F7', // Ultraviolet
];

export const WIRELESS_POLLING_RATES: WirelessPollingRate[] = [500, 1000, 2000, 4000, 8000];
export const WIRED_POLLING_RATES: WiredPollingRate[] = [125, 250, 500, 1000];

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : 'v1.8.0';

export interface AppUpdateInfo {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes?: string | null;
  error?: string | null;
}

export const DEFAULT_LAMZU_MAYA_SPEC: MouseSpec = {
  id: 'lamzu-maya',
  deviceKind: 'lamzu-maya',
  brand: 'LAMZU',
  displayName: 'LAMZU MAYA',
  shortDisplayName: 'LAMZU MAYA',
  wirelessReceiverLabel: '8K RECEIVER',
  wiredLabel: 'WIRED',
  sensor: 'PAW3395',
  batteryCapacityMah: 250,
  bmsCalibrationTier: 'empirical',
  hoursByHz: { '500': 85, '1000': 80, '2000': 48, '4000': 26, '8000': 17 },
  typicalFullChargeMinutes: 48,
  minDpi: 50,
  maxDpi: 30000,
  dpiStep: 50,
  maxDpiStages: 5,
  supportsXyIndependent: true,
  wirelessPollingRates: [500, 1000, 2000, 4000, 8000],
  wiredPollingRates: [125, 250, 500, 1000],
  maxPollingHzWireless: 8000,
  maxPollingHzWired: 1000,
  supportsHyperMode: true,
  supports20kFps: true,
  supportsLod: true,
  lodOptions: ['0.7mm', '1mm', '2mm'],
  debounceMinMs: 0,
  debounceMaxMs: 15,
  debounceStepMs: 1,
  sleepTimeOptions: ['10s', '30s', '1min', '5min', '10min', '30min'],
  supportsRippleControl: true,
  supportsAngleSnap: true,
  supportsAngleTune: true,
  supportsMotionSync: true,
  supportsBottomDpiSwitch: true,
  bottomDpiMode: 'hardware',
  bottomDpiOptions: ['DPILoop', 'LOD', 'PollingRate', 'GameMode'],
  assignableCategories: ['Mouse', 'XClick', 'Keyboard', 'Media', 'ShortCut', 'DPI', 'Macro', 'Disable'],
  supportsOnboardMacros: true,
  onboardMacroSlots: 30,
  supportsSoh: true,
  profileCount: 3,
  hasChargingDock: false,
};

export const DEFAULT_WLMOUSE_BEAST_X_V2_SPEC: MouseSpec = {
  id: 'wlmouse-beast-x-v2',
  deviceKind: 'wlmouse-beast-x-v2',
  brand: 'WLMOUSE',
  displayName: 'WLMOUSE BEAST X V2',
  shortDisplayName: 'BEAST X V2',
  wirelessReceiverLabel: '8K RECEIVER',
  wiredLabel: 'WIRED',
  sensor: 'PAW3955HS',
  batteryCapacityMah: 300,
  bmsCalibrationTier: 'spec_baseline',
  hoursByHz: { '125': 130, '250': 125, '500': 118, '1000': 110, '2000': 68, '4000': 38, '8000': 22 },
  typicalFullChargeMinutes: 55,
  minDpi: 50,
  maxDpi: 50000,
  dpiStep: 1,
  maxDpiStages: 6,
  wirelessPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000],
  wiredPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000],
  maxPollingHzWireless: 8000,
  maxPollingHzWired: 8000,
  supportsHyperMode: true,
  supports20kFps: true,
  supportsLod: true,
  lodOptions: ['0.7mm', '1mm', '2mm'],
  supportsPreciseLod: true,
  preciseLodOptions: [
    '0.7mm',
    '0.8mm',
    '0.9mm',
    '1mm',
    '1.1mm',
    '1.2mm',
    '1.3mm',
    '1.4mm',
    '1.5mm',
    '1.6mm',
    '1.7mm',
  ],
  debounceMinMs: 0,
  debounceMaxMs: 15,
  debounceStepMs: 1,
  sleepTimeOptions: ['10s', '30s', '1min', '5min', '10min', '30min'],
  supportsAngleTune: true,
  supportsMotionSync: true,
  supportsAngleSnap: true,
  supportsRippleControl: true,
  supportsBottomDpiSwitch: false,
  bottomDpiOptions: [],
  supportsButtonCombinations: true,
  supportsXyIndependent: true,
  assignableCategories: ['Mouse', 'XClick', 'Keyboard', 'Media', 'ShortCut', 'DPI', 'Macro', 'Disable'],
  supportsOnboardMacros: true,
  onboardMacroSlots: 30,
  supportsSoh: true,
  profileCount: 3,
  hasChargingDock: false,
};

export const DEFAULT_ATTACK_SHARK_X11_SPEC: MouseSpec = {
  id: 'attack-shark-x11',
  deviceKind: 'attack-shark-x11',
  brand: 'Attack Shark',
  displayName: 'ATTACK SHARK X11',
  shortDisplayName: 'ATTACK SHARK X11',
  wirelessReceiverLabel: '2.4GHz RECEIVER',
  wiredLabel: 'WIRED',
  sensor: 'PAW3311',
  batteryCapacityMah: 300,
  bmsCalibrationTier: 'spec_baseline',
  hoursByHz: { '125': 65, '250': 65, '500': 65, '1000': 65 },
  typicalFullChargeMinutes: 120,
  minDpi: 50,
  maxDpi: 22000,
  dpiStep: 50,
  maxDpiStages: 5,
  supportsXyIndependent: false,
  wirelessPollingRates: [125, 250, 500, 1000],
  wiredPollingRates: [125, 250, 500, 1000],
  maxPollingHzWireless: 1000,
  maxPollingHzWired: 1000,
  supportsHyperMode: false,
  supports20kFps: false,
  supportsLod: false,
  lodOptions: [],
  debounceMinMs: 4,
  debounceMaxMs: 50,
  debounceStepMs: 2,
  sleepTimeOptions: ['30s', '1min', '5min', '10min', '30min'],
  supportsRippleControl: true,
  supportsAngleSnap: true,
  supportsAngleTune: false,
  supportsMotionSync: false,
  supportsBottomDpiSwitch: true,
  bottomDpiMode: 'software',
  bottomDpiOptions: ['DPILoop', 'PollingRate'],
  assignableCategories: ['Mouse', 'XClick', 'Keyboard', 'Media', 'ShortCut', 'DPI', 'Disable'],
  supportsOnboardMacros: false,
  onboardMacroSlots: 0,
  profileCount: 3,
  supportsSoh: false,
  hasChargingDock: true,
};

export function resolveDeviceKind(
  telemetry?: Pick<MouseTelemetry, 'deviceKind' | 'deviceName'> | null
): DeviceKind {
  if (!telemetry) return 'lamzu-maya';
  if (telemetry.deviceKind && telemetry.deviceKind.trim().length > 0) {
    return telemetry.deviceKind;
  }
  const name = telemetry.deviceName || '';
  if (/wlmouse|beast\s*x/i.test(name)) {
    return 'wlmouse-beast-x-v2';
  }
  if (/attack\s*shark|\bx11\b/i.test(name)) {
    return 'attack-shark-x11';
  }
  return 'lamzu-maya';
}

export function resolveDeviceSpec(
  telemetry?: Pick<MouseTelemetry, 'deviceKind' | 'deviceName'> | null,
  deviceSpec?: MouseSpec | null
): MouseSpec {
  const kind = resolveDeviceKind(telemetry);
  if (deviceSpec) {
    const specId = deviceSpec.deviceKind ?? deviceSpec.id;
    if (!specId || specId === kind) {
      return { ...deviceSpec, id: specId ?? kind, deviceKind: specId ?? kind };
    }
  }
  if (kind === 'wlmouse-beast-x-v2' || kind.startsWith('wlmouse-')) {
    return DEFAULT_WLMOUSE_BEAST_X_V2_SPEC;
  }
  if (kind === 'attack-shark-x11') {
    return DEFAULT_ATTACK_SHARK_X11_SPEC;
  }
  return DEFAULT_LAMZU_MAYA_SPEC;
}

/**
 * Clamps and snaps any numeric DPI input to valid hardware bounds:
 * minDpi..maxDpi (default 50..30000) in dpiStep increments (default 50).
 */
export function normalizeDpiValue(
  raw: number,
  maxDpi: number = 30000,
  dpiStep: number = 50,
  minDpiOverride?: number
): number {
  if (!Number.isFinite(raw)) return 800;
  const safeStep = Number.isFinite(dpiStep) && dpiStep >= 1 ? Math.round(dpiStep) : 50;
  const minDpi =
    typeof minDpiOverride === 'number' && Number.isFinite(minDpiOverride) && minDpiOverride >= 1
      ? Math.round(minDpiOverride)
      : safeStep > 50
        ? safeStep
        : 50;
  const safeMax = Number.isFinite(maxDpi) && maxDpi >= minDpi ? maxDpi : 30000;
  const clamped = Math.min(safeMax, Math.max(minDpi, raw));
  const snapped = Math.round((clamped - minDpi) / safeStep) * safeStep + minDpi;
  return Math.min(safeMax, Math.max(minDpi, snapped));
}

/**
 * Enforces hardware interlock between HyperMode and 20K FPS:
 * - 20K FPS can only be enabled when HyperMode is ON.
 * - Turning HyperMode OFF automatically forces 20K FPS OFF.
 */
export function applyPerformanceInterlock(
  prev: PerformanceConfig,
  patch: Partial<PerformanceConfig>,
  spec?: MouseSpec
): PerformanceConfig {
  const next: PerformanceConfig = { ...prev, ...patch };
  if (spec && !spec.supportsHyperMode) {
    next.hyperMode = false;
    next.fps20k = false;
  } else if (!next.hyperMode || (spec && !spec.supports20kFps)) {
    next.fps20k = false;
  }
  const dbMin = spec?.debounceMinMs ?? 0;
  const dbMax = spec?.debounceMaxMs ?? 15;
  const dbStep = Math.max(1, spec?.debounceStepMs ?? 1);
  const clampedDb = Math.min(dbMax, Math.max(dbMin, Math.round(next.debounceMs)));
  const snappedDb = dbMin + Math.round((clampedDb - dbMin) / dbStep) * dbStep;
  next.debounceMs = Math.min(dbMax, Math.max(dbMin, snappedDb));
  next.angleTuneDeg = Math.min(30, Math.max(-30, Math.round(next.angleTuneDeg)));
  return next;
}

/**
 * Returns the available polling rates and active rate for the current connection mode.
 */
export function getPollingRatesForConnection(
  mode: ConnectionMode,
  perf: PerformanceConfig,
  spec?: Pick<MouseSpec, 'wirelessPollingRates' | 'wiredPollingRates'>
): { options: PollingRate[]; active: PollingRate } {
  if (mode === '2.4GHz') {
    return {
      options:
        spec?.wirelessPollingRates && spec.wirelessPollingRates.length > 0
          ? spec.wirelessPollingRates
          : WIRELESS_POLLING_RATES,
      active: perf.pollingRateWireless,
    };
  }
  return {
    options:
      spec?.wiredPollingRates && spec.wiredPollingRates.length > 0
        ? spec.wiredPollingRates
        : WIRED_POLLING_RATES,
    active: perf.pollingRateWired,
  };
}

/**
 * Hardware safety check: At least ONE of the 5 main buttons must remain assigned to
 * Mouse -> LeftClick at all times.
 */
export function validateMainButtonAssignment(
  currentMain: Record<MainButtonId, ButtonAssignment>,
  targetButton: MainButtonId,
  proposedAssignment: ButtonAssignment
): { valid: boolean; reason?: string } {
  const updated: Record<MainButtonId, ButtonAssignment> = {
    ...currentMain,
    [targetButton]: proposedAssignment,
  };

  const leftClickCount = (Object.keys(updated) as MainButtonId[]).filter((btnId) => {
    const b = updated[btnId];
    return b.category === 'Mouse' && b.mouseFunc === 'LeftClick';
  }).length;

  if (leftClickCount < 1) {
    return {
      valid: false,
      reason: '安全制約：主要5ボタンのうち最低1つは「左クリック」を維持する必要があります。',
    };
  }

  return { valid: true };
}

/**
 * Applies the selected DelayMode + CustomDelaySubMode to a macro's event stream.
 * - RecordDelay / Individual: preserves individual delay events (inserting default delays between consecutive key events if none exist)
 * - CustomDelay + Fixed: sets all Delay events to `fixedMs` (and inserts Delay events between key events if none exist)
 * - CustomDelay + Minimum: removes Delay events (minimum interval)
 */
export function applyMacroDelayMode(
  events: MacroEvent[],
  delayMode: MacroDelayMode,
  customSubMode: CustomDelaySubMode = 'Fixed',
  fixedMs: number = 50
): MacroEvent[] {
  const safeFixed = Math.min(10000, Math.max(1, Math.round(fixedMs || 50)));

  if (delayMode === 'RecordDelay' || customSubMode === 'Individual') {
    // If transitioning from Minimum (where delays were stripped), re-insert delays between key steps
    const hasDelay = events.some((e) => e.type === 'Delay');
    if (!hasDelay && events.length > 1) {
      const rebuilt: MacroEvent[] = [];
      events.forEach((ev, idx) => {
        rebuilt.push(ev);
        if (idx < events.length - 1) {
          rebuilt.push({
            id: `ev-auto-${idx}-${Date.now()}`,
            type: 'Delay',
            delayMs: safeFixed,
          });
        }
      });
      return rebuilt;
    }
    return events;
  }

  if (customSubMode === 'Minimum') {
    return events.filter((e) => e.type !== 'Delay');
  }

  // CustomDelay + Fixed
  const hasDelay = events.some((e) => e.type === 'Delay');
  if (!hasDelay && events.length > 1) {
    const rebuilt: MacroEvent[] = [];
    events.forEach((ev, idx) => {
      rebuilt.push(ev);
      if (idx < events.length - 1) {
        rebuilt.push({
          id: `ev-fixed-${idx}-${Date.now()}`,
          type: 'Delay',
          delayMs: safeFixed,
        });
      }
    });
    return rebuilt;
  }

  return events.map((e) => (e.type === 'Delay' ? { ...e, delayMs: safeFixed } : e));
}

/**
 * Moves a macro event up or down in the sequence.
 */
export function moveMacroEvent(
  events: MacroEvent[],
  index: number,
  direction: 'up' | 'down'
): MacroEvent[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= events.length || targetIndex < 0 || targetIndex >= events.length) {
    return events;
  }
  const copy = [...events];
  const [item] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, item);
  return copy;
}

function createDefaultButtons(): ButtonsConfig {
  return {
    main: {
      btnLeft: { category: 'Mouse', mouseFunc: 'LeftClick' },
      btnRight: { category: 'Mouse', mouseFunc: 'RightClick' },
      btnMiddle: { category: 'Mouse', mouseFunc: 'MiddleClick' },
      btnForward: { category: 'Mouse', mouseFunc: 'Forward' },
      btnBack: { category: 'Mouse', mouseFunc: 'Back' },
    },
    btnDPI: 'DPILoop',
  };
}

function createDefaultStages(primaryDpi: number): DpiStage[] {
  return [
    { id: 1, x: 400, y: 400, color: '#E4E4E7' },
    { id: 2, x: primaryDpi, y: primaryDpi, color: '#FF5500' },
    { id: 3, x: 1600, y: 1600, color: '#38BDF8' },
    { id: 4, x: 3200, y: 3200, color: '#A3E635' },
    { id: 5, x: 6400, y: 6400, color: '#F43F5E' },
  ];
}

function ensureStages(
  stages: DpiStage[] | undefined,
  fallbackStages: DpiStage[],
  minCount: number = 5
): DpiStage[] {
  const targetMin = Math.min(6, Math.max(5, minCount));
  if (!Array.isArray(stages) || stages.length === 0) {
    return fallbackStages;
  }
  const merged = stages.slice(0, 6);
  const extraDefaults: DpiStage[] = [
    { id: 5, x: 6400, y: 6400, color: '#F43F5E' },
    { id: 6, x: 12800, y: 12800, color: '#A855F7' },
  ];
  for (let i = merged.length; i < targetMin; i++) {
    merged.push(
      fallbackStages[i] ||
        extraDefaults[i - 4] || {
          id: i + 1,
          x: 6400,
          y: 6400,
          color: STAGE_COLOR_PRESETS[i % STAGE_COLOR_PRESETS.length],
        }
    );
  }
  return merged;
}

function createDefaultProfile(
  id: ProfileId,
  name: string,
  defaultDpi: number,
  rate: WirelessPollingRate
): ProfileConfig {
  return {
    id,
    name,
    activeStageIndex: 1,
    stageCount: 4,
    xyIndependent: false,
    stages: createDefaultStages(defaultDpi),
    performance: {
      pollingRateWireless: rate,
      pollingRateWired: 1000,
      lod: '1mm',
      debounceMs: 2,
      angleTuneDeg: 0,
      sleepTime: '1min',
      hyperMode: id === 2,
      fps20k: false,
      motionSync: true,
      angleSnap: false,
      rippleControl: false,
    },
    buttons: createDefaultButtons(),
  };
}

function createInitialMacros(): MacroSlot[] {
  return Array.from({ length: 30 }, (_, idx) => {
    const slotId = idx + 1;
    if (slotId === 1) {
      return {
        slotId: 1,
        name: 'ジャンプ投げマクロ',
        created: true,
        delayMode: 'RecordDelay',
        customSubMode: 'Individual',
        customFixedDelayMs: 50,
        events: [
          { id: 'ev-1', type: 'KeyboardKey', keyOrButton: 'Space', action: 'Down' },
          { id: 'ev-2', type: 'Delay', delayMs: 18 },
          { id: 'ev-3', type: 'MouseKey', keyOrButton: 'LeftClick', action: 'Click' },
          { id: 'ev-4', type: 'Delay', delayMs: 24 },
          { id: 'ev-5', type: 'KeyboardKey', keyOrButton: 'Space', action: 'Up' },
        ],
      };
    }
    if (slotId === 2) {
      return {
        slotId: 2,
        name: '高速タップバースト',
        created: true,
        delayMode: 'CustomDelay',
        customSubMode: 'Fixed',
        customFixedDelayMs: 50,
        events: [
          { id: 'ev-201', type: 'MouseKey', keyOrButton: 'LeftClick', action: 'Down' },
          { id: 'ev-202', type: 'Delay', delayMs: 50 },
          { id: 'ev-203', type: 'MouseKey', keyOrButton: 'LeftClick', action: 'Up' },
        ],
      };
    }
    return {
      slotId,
      name: `マクロ ${slotId}`,
      created: false,
      delayMode: 'RecordDelay',
      customSubMode: 'Fixed',
      customFixedDelayMs: 50,
      events: [],
    };
  });
}

export function getInitialHubState(): MouseHubState {
  return {
    telemetry: {
      deviceName: 'LAMZU MAYA 8K RECEIVER',
      connectionMode: '2.4GHz',
      dongleConnected: true,
      wiredConnected: true,
      batteryPercent: 84,
      isCharging: false,
      virtualBatteryPercent: 84.0,
      remainingHours: 19.5,
      remainingHoursActive: 13.8,
      currentDrawMa: 4.85,
      sensorPowerState: 'RUN',
      batteryHealthPct: null,
      batteryHealthStatus: 'Uncalibrated',
      estimatedCapacityMah: 288,
      internalResistanceMohm: 198,
      equivalentCycles: 6.4,
      bmsConfidence: 'Locked',
      estimatedChargeMinutes: 28,
      estimatedChargeMinutesToTarget: 0,
      chargeStatus: 'Inactive',
      chargePauseReason: null,
      chargeConfidencePct: 92,
    },
    activeProfileId: 1,
    profiles: {
      1: createDefaultProfile(1, 'プロファイル 1', 800, 1000),
      2: createDefaultProfile(2, 'プロファイル 2', 1600, 4000),
      3: createDefaultProfile(3, 'プロファイル 3', 3200, 8000),
    },
    macros: createInitialMacros(),
    settings: {
      autoStart: true,
      autoStartMode: 'tray',
      updateNotify: true,
      lowBatteryNotify: true,
      lowBatteryThreshold: 20,
      fullBatteryNotify: true,
      chargeTargetEnabled: false,
      chargeTargetPct: 80,
      trayResidentMode: true,
      trayBatteryIcon: true,
      taskbarShowBattery: true,
      taskbarShowDpi: true,
      taskbarShowPolling: true,
      taskbarClickThrough: false,
      osdEnabled: true,
      mouseFwVersion: 'v1.24.08 (Maya Aurora)',
      dongleFwVersion: 'v1.19.02 (8K ドングル)',
      telemetryOptIn: true,
      startupBehavior: 'collection',
      collectionGrayOffline: true,
      collectionHideOffline: false,
      overlay: getDefaultOverlayConfig(),
    },
  };
}

export function getDemoHubStateForDevice(
  deviceKind: DeviceKind,
  baseSettings?: DeviceSettings
): MouseHubState {
  const base = getInitialHubState();
  const mergedSettings: DeviceSettings = {
    ...base.settings,
    ...(baseSettings ?? {}),
  };

  if (deviceKind === 'wlmouse-beast-x-v2') {
    const createWlmouseStages = (primaryDpi: number): DpiStage[] => [
      { id: 1, x: 400, y: 400, color: '#E4E4E7' },
      { id: 2, x: primaryDpi, y: primaryDpi, color: '#FF5500' },
      { id: 3, x: 1600, y: 1600, color: '#38BDF8' },
      { id: 4, x: 3200, y: 3200, color: '#A3E635' },
      { id: 5, x: 6400, y: 6400, color: '#F43F5E' },
      { id: 6, x: 16000, y: 16000, color: '#A855F7' },
    ];
    const makeProfile = (
      id: ProfileId,
      name: string,
      primaryDpi: number,
      rate: WirelessPollingRate
    ): ProfileConfig => ({
      ...createDefaultProfile(id, name, primaryDpi, rate),
      stageCount: 6,
      stages: createWlmouseStages(primaryDpi),
      performance: {
        pollingRateWireless: rate,
        pollingRateWired: 4000,
        lod: '1.0mm',
        preciseLodMode: true,
        debounceMs: 1,
        angleTuneDeg: 0,
        sleepTime: '5min',
        hyperMode: true,
        fps20k: id === 1,
        motionSync: true,
        angleSnap: false,
        rippleControl: false,
        buttonCombinations: true,
      },
    });
    return {
      ...base,
      deviceSpec: DEFAULT_WLMOUSE_BEAST_X_V2_SPEC,
      telemetry: {
        ...base.telemetry,
        deviceKind: 'wlmouse-beast-x-v2',
        deviceName: 'WLMOUSE BEAST X V2',
        vid: 0x36a7,
        pid: 0xa887,
        connectionMode: 'Wired',
        dongleConnected: true,
        wiredConnected: true,
        batteryPercent: 67,
        isCharging: true,
        virtualBatteryPercent: 67.42,
        remainingHours: 24.2,
        remainingHoursActive: 16.5,
        currentDrawMa: 5.4,
        sensorPowerState: 'RUN 8K·20K',
        batteryHealthPct: 99.1,
        batteryHealthStatus: 'Calibrated',
        estimatedCapacityMah: 297,
        internalResistanceMohm: 184,
        equivalentCycles: 4.1,
        bmsConfidence: 'Locked',
        estimatedChargeMinutes: 36,
        estimatedChargeMinutesToTarget: 14,
        chargeStatus: 'Estimating',
        chargePauseReason: null,
        chargeConfidencePct: 94,
      },
      profiles: {
        1: makeProfile(1, 'プロファイル 1', 800, 4000),
        2: makeProfile(2, 'プロファイル 2', 1600, 8000),
        3: makeProfile(3, 'プロファイル 3', 3200, 2000),
      },
      settings: {
        ...mergedSettings,
        mouseFwVersion: 'v2.04.11 (BEAST X V2)',
        dongleFwVersion: 'v2.01.04 (8K Cat Dongle)',
      },
    };
  }

  if (deviceKind === 'attack-shark-x11') {
    const makeProfile = (
      id: ProfileId,
      name: string,
      primaryDpi: number
    ): ProfileConfig => ({
      ...createDefaultProfile(id, name, primaryDpi, 1000),
      performance: {
        pollingRateWireless: 1000,
        pollingRateWired: 1000,
        lod: '1mm',
        debounceMs: 4,
        angleTuneDeg: 0,
        sleepTime: '5min',
        hyperMode: false,
        fps20k: false,
        motionSync: false,
        angleSnap: false,
        rippleControl: false,
      },
    });
    return {
      ...base,
      deviceSpec: DEFAULT_ATTACK_SHARK_X11_SPEC,
      telemetry: {
        ...base.telemetry,
        deviceKind: 'attack-shark-x11',
        deviceName: 'ATTACK SHARK X11',
        vid: 0x1d57,
        pid: 0xfa60,
        connectionMode: '2.4GHz',
        dongleConnected: true,
        wiredConnected: false,
        batteryPercent: 42,
        isCharging: false,
        virtualBatteryPercent: 42.15,
        remainingHours: 22.8,
        remainingHoursActive: 16.0,
        currentDrawMa: 3.1,
        sensorPowerState: 'RUN',
        batteryHealthPct: null,
        batteryHealthStatus: 'Uncalibrated',
        estimatedCapacityMah: 300,
        internalResistanceMohm: 215,
        equivalentCycles: 2.3,
        bmsConfidence: 'Calibrating',
        estimatedChargeMinutes: null,
        estimatedChargeMinutesToTarget: null,
        chargeStatus: 'Inactive',
        chargePauseReason: null,
        chargeConfidencePct: null,
      },
      profiles: {
        1: makeProfile(1, 'プロファイル 1', 800),
        2: makeProfile(2, 'プロファイル 2', 1600),
        3: makeProfile(3, 'プロファイル 3', 3200),
      },
      settings: {
        ...mergedSettings,
        mouseFwVersion: 'v1.08.00 (X11)',
        dongleFwVersion: 'v1.04.00 (2.4GHz)',
      },
    };
  }

  return {
    ...base,
    deviceSpec: DEFAULT_LAMZU_MAYA_SPEC,
    telemetry: {
      ...base.telemetry,
      deviceKind: 'lamzu-maya',
      deviceName: 'LAMZU MAYA',
      vid: 0x3554,
      pid: 0xf52a,
    },
    settings: mergedSettings,
  };
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: unknown };
    __TAURI__?: { core?: { invoke?: unknown } };
  };
  return (
    typeof w.__TAURI_INTERNALS__?.invoke === 'function' ||
    typeof w.__TAURI__?.core?.invoke === 'function'
  );
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const w = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: (c: string, a?: Record<string, unknown>) => Promise<T> };
    __TAURI__?: { core?: { invoke?: (c: string, a?: Record<string, unknown>) => Promise<T> } };
  };
  const fn = w.__TAURI_INTERNALS__?.invoke ?? w.__TAURI__?.core?.invoke;
  if (!fn) {
    throw new Error(`Tauri runtime is not available for command: ${cmd}`);
  }
  return await fn(cmd, args);
}

export async function listenTauriEvent<T>(
  eventName: string,
  handler: (payload: T) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const { listen } = await import('@tauri-apps/api/event');
  return await listen<T>(eventName, (ev) => handler(ev.payload));
}

/**
 * Tauri / Rust Backend Bridge Layer (`mouseApi.ts`).
 */
export const mouseApi = {
  loadState(): MouseHubState {
    const defaults = getInitialHubState();
    if (typeof window === 'undefined') {
      return defaults;
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<MouseHubState>;
        if (parsed && parsed.macros && parsed.macros[0]?.customSubMode && parsed.profiles) {
          const dongleConnected =
            typeof parsed.telemetry?.dongleConnected === 'boolean'
              ? parsed.telemetry.dongleConnected
              : defaults.telemetry.dongleConnected;
          const wiredConnected =
            typeof parsed.telemetry?.wiredConnected === 'boolean'
              ? parsed.telemetry.wiredConnected
              : defaults.telemetry.wiredConnected;

          const nullableNumOrDefault = (
            val: unknown,
            fallback: number | null | undefined
          ): number | null | undefined =>
            val === null || (typeof val === 'number' && Number.isFinite(val)) ? val : fallback;

          const normalizeProfile = (
            raw: Partial<ProfileConfig> | undefined,
            fallback: ProfileConfig
          ): ProfileConfig => {
            const rawCount = raw?.stageCount ?? fallback.stageCount;
            const clampedCount = Math.min(6, Math.max(1, rawCount)) as 1 | 2 | 3 | 4 | 5 | 6;
            const rawActiveIdx = raw?.activeStageIndex ?? fallback.activeStageIndex;
            return {
              ...fallback,
              ...raw,
              stageCount: clampedCount,
              activeStageIndex: Math.min(clampedCount - 1, Math.max(0, rawActiveIdx)),
              stages: ensureStages(raw?.stages, fallback.stages, Math.max(5, clampedCount)),
            };
          };

          const normalizedProfiles: Record<ProfileId, ProfileConfig> = {
            1: normalizeProfile(parsed.profiles[1], defaults.profiles[1]),
            2: normalizeProfile(parsed.profiles[2], defaults.profiles[2]),
            3: normalizeProfile(parsed.profiles[3], defaults.profiles[3]),
          };

          const boolOrDefault = (val: unknown, fallback: boolean): boolean =>
            typeof val === 'boolean' ? val : fallback;

          const rawConfidence = parsed.telemetry?.bmsConfidence;
          const bmsConfidence =
            rawConfidence === null ||
            rawConfidence === 'Calibrating' ||
            rawConfidence === 'Locked' ||
            rawConfidence === 'Low'
              ? rawConfidence
              : defaults.telemetry.bmsConfidence;

          const rawHealthStatus = parsed.telemetry?.batteryHealthStatus;
          const batteryHealthStatus =
            rawHealthStatus === null ||
            rawHealthStatus === 'Uncalibrated' ||
            rawHealthStatus === 'Provisional' ||
            rawHealthStatus === 'Calibrated'
              ? rawHealthStatus
              : defaults.telemetry.batteryHealthStatus;

          const rawChargeStatus = parsed.telemetry?.chargeStatus;
          const chargeStatus =
            rawChargeStatus === null ||
            rawChargeStatus === 'Inactive' ||
            rawChargeStatus === 'Calibrating' ||
            rawChargeStatus === 'Estimating' ||
            rawChargeStatus === 'Finishing' ||
            rawChargeStatus === 'Done' ||
            rawChargeStatus === 'Paused'
              ? rawChargeStatus
              : defaults.telemetry.chargeStatus;

          const rawPauseReason = parsed.telemetry?.chargePauseReason;
          const chargePauseReason =
            rawPauseReason === null ||
            rawPauseReason === 'Contradiction' ||
            rawPauseReason === 'NotCharging' ||
            rawPauseReason === 'Suspended' ||
            rawPauseReason === 'Stalled'
              ? rawPauseReason
              : defaults.telemetry.chargePauseReason;

          const rawLowThreshold = parsed.settings?.lowBatteryThreshold;
          const lowBatteryThreshold =
            typeof rawLowThreshold === 'number' && Number.isFinite(rawLowThreshold)
              ? Math.min(99, Math.max(1, Math.round(rawLowThreshold)))
              : defaults.settings.lowBatteryThreshold;

          const rawTargetPct = parsed.settings?.chargeTargetPct;
          const chargeTargetPct =
            typeof rawTargetPct === 'number' && Number.isFinite(rawTargetPct)
              ? Math.min(99, Math.max(50, Math.round(rawTargetPct)))
              : (defaults.settings.chargeTargetPct ?? 80);

          const { estimatedMinutesRemaining: _legacyEstMins, ...cleanParsedTelemetry } = (
            parsed.telemetry ?? {}
          ) as Partial<MouseTelemetry> & { estimatedMinutesRemaining?: unknown };
          void _legacyEstMins;

          return {
            ...defaults,
            ...parsed,
            profiles: normalizedProfiles,
            telemetry: {
              ...defaults.telemetry,
              ...cleanParsedTelemetry,
              dongleConnected,
              wiredConnected,
              virtualBatteryPercent: nullableNumOrDefault(
                parsed.telemetry?.virtualBatteryPercent,
                defaults.telemetry.virtualBatteryPercent
              ),
              remainingHours: nullableNumOrDefault(
                parsed.telemetry?.remainingHours,
                defaults.telemetry.remainingHours
              ),
              remainingHoursActive: nullableNumOrDefault(
                parsed.telemetry?.remainingHoursActive,
                defaults.telemetry.remainingHoursActive
              ),
              currentDrawMa: nullableNumOrDefault(
                parsed.telemetry?.currentDrawMa,
                defaults.telemetry.currentDrawMa
              ),
              sensorPowerState:
                parsed.telemetry?.sensorPowerState === null
                  ? null
                  : typeof parsed.telemetry?.sensorPowerState === 'string' &&
                      parsed.telemetry.sensorPowerState.trim().length > 0
                    ? parsed.telemetry.sensorPowerState
                    : defaults.telemetry.sensorPowerState,
              batteryHealthPct: nullableNumOrDefault(
                parsed.telemetry?.batteryHealthPct,
                defaults.telemetry.batteryHealthPct
              ),
              batteryHealthStatus,
              estimatedCapacityMah: nullableNumOrDefault(
                parsed.telemetry?.estimatedCapacityMah,
                defaults.telemetry.estimatedCapacityMah
              ),
              internalResistanceMohm: nullableNumOrDefault(
                parsed.telemetry?.internalResistanceMohm,
                defaults.telemetry.internalResistanceMohm
              ),
              equivalentCycles: nullableNumOrDefault(
                parsed.telemetry?.equivalentCycles,
                defaults.telemetry.equivalentCycles
              ),
              bmsConfidence,
              estimatedChargeMinutes: nullableNumOrDefault(
                parsed.telemetry?.estimatedChargeMinutes,
                defaults.telemetry.estimatedChargeMinutes
              ),
              estimatedChargeMinutesToTarget: nullableNumOrDefault(
                parsed.telemetry?.estimatedChargeMinutesToTarget,
                defaults.telemetry.estimatedChargeMinutesToTarget
              ),
              chargeStatus,
              chargePauseReason,
              chargeConfidencePct: nullableNumOrDefault(
                parsed.telemetry?.chargeConfidencePct,
                defaults.telemetry.chargeConfidencePct
              ),
              deviceName:
                typeof parsed.telemetry?.deviceName === 'string' &&
                parsed.telemetry.deviceName.trim().length > 0
                  ? parsed.telemetry.deviceName
                  : dongleConnected
                    ? 'MOUSE DECK 2.4GHz'
                    : 'MOUSE DECK',
            },
            settings: {
              ...defaults.settings,
              ...parsed.settings,
              autoStart: boolOrDefault(
                parsed.settings?.autoStart,
                defaults.settings.autoStart
              ),
              autoStartMode:
                parsed.settings?.autoStartMode === 'normal' ||
                parsed.settings?.autoStartMode === 'tray' ||
                parsed.settings?.autoStartMode === 'minimized'
                  ? parsed.settings.autoStartMode
                  : defaults.settings.autoStartMode,
              updateNotify: boolOrDefault(
                parsed.settings?.updateNotify,
                defaults.settings.updateNotify ?? true
              ),
              lowBatteryThreshold,
              fullBatteryNotify: boolOrDefault(
                parsed.settings?.fullBatteryNotify,
                defaults.settings.fullBatteryNotify
              ),
              chargeTargetEnabled: boolOrDefault(
                parsed.settings?.chargeTargetEnabled,
                defaults.settings.chargeTargetEnabled ?? false
              ),
              chargeTargetPct,
              trayBatteryIcon: boolOrDefault(
                parsed.settings?.trayBatteryIcon,
                defaults.settings.trayBatteryIcon
              ),
              taskbarShowBattery: boolOrDefault(
                parsed.settings?.taskbarShowBattery,
                defaults.settings.taskbarShowBattery
              ),
              taskbarShowDpi: boolOrDefault(
                parsed.settings?.taskbarShowDpi,
                defaults.settings.taskbarShowDpi
              ),
              taskbarShowPolling: boolOrDefault(
                parsed.settings?.taskbarShowPolling,
                defaults.settings.taskbarShowPolling
              ),
              taskbarClickThrough: boolOrDefault(
                parsed.settings?.taskbarClickThrough,
                defaults.settings.taskbarClickThrough ?? false
              ),
              osdEnabled: boolOrDefault(
                parsed.settings?.osdEnabled,
                defaults.settings.osdEnabled
              ),
              startupBehavior:
                parsed.settings?.startupBehavior === 'collection' ||
                parsed.settings?.startupBehavior === 'last_active' ||
                parsed.settings?.startupBehavior === 'favorite'
                  ? (parsed.settings.startupBehavior as StartupBehavior)
                  : (defaults.settings.startupBehavior ?? 'collection'),
              collectionGrayOffline: boolOrDefault(
                parsed.settings?.collectionGrayOffline,
                defaults.settings.collectionGrayOffline ?? true
              ),
              collectionHideOffline: boolOrDefault(
                parsed.settings?.collectionHideOffline,
                defaults.settings.collectionHideOffline ?? false
              ),
              overlay: normalizeOverlayConfig(parsed.settings?.overlay),
            },
          };
        }
      }
    } catch {
      // Fallback to default state
    }
    return defaults;
  },

  saveState(state: MouseHubState): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  },

  async fetchHubState(): Promise<MouseHubState> {
    if (isTauriRuntime()) {
      return await invoke<MouseHubState>('get_hub_state');
    }
    return this.loadState();
  },

  async fetchTelemetry(): Promise<MouseTelemetry> {
    if (isTauriRuntime()) {
      return await invoke<MouseTelemetry>('get_telemetry');
    }
    return this.loadState().telemetry;
  },

  async syncProfileToDevice(profile: ProfileConfig): Promise<{ ok: boolean; syncedAt: string }> {
    if (isTauriRuntime()) {
      return await invoke<{ ok: boolean; syncedAt: string }>('sync_profile_to_device', {
        profile,
      });
    }
    await new Promise((r) => setTimeout(r, 180));
    void profile;
    return { ok: true, syncedAt: new Date().toLocaleTimeString('ja-JP', { hour12: false }) };
  },

  async syncMacroSlot(slot: MacroSlot): Promise<{ ok: boolean }> {
    if (isTauriRuntime()) {
      const res = await invoke<boolean | { ok: boolean }>('sync_macro_slot', { slot });
      return typeof res === 'boolean' ? { ok: res } : { ok: Boolean(res?.ok) };
    }
    await new Promise((r) => setTimeout(r, 180));
    void slot;
    return { ok: true };
  },

  async updateDeviceSettings(settings: DeviceSettings): Promise<{ ok: boolean }> {
    if (isTauriRuntime()) {
      const res = await invoke<boolean | { ok: boolean }>('update_device_settings', { settings });
      return typeof res === 'boolean' ? { ok: res } : { ok: Boolean(res?.ok) };
    }
    await new Promise((r) => setTimeout(r, 180));
    void settings;
    return { ok: true };
  },

  async startDonglePairing(): Promise<{ paired: boolean; dongleId: string }> {
    await new Promise((r) => setTimeout(r, 950));
    return {
      paired: true,
      dongleId: 'LMZ-8K-AURORA-9F2A',
    };
  },

  async factoryResetDevice(): Promise<MouseHubState> {
    if (isTauriRuntime()) {
      return await invoke<MouseHubState>('factory_reset_device');
    }
    await new Promise((r) => setTimeout(r, 200));
    const fresh = getInitialHubState();
    this.saveState(fresh);
    return fresh;
  },

  async getBmsUsageSnapshot(): Promise<BmsUsageSnapshot | null> {
    if (isTauriRuntime()) {
      return await invoke<BmsUsageSnapshot | null>('get_bms_usage_snapshot');
    }
    await new Promise((r) => setTimeout(r, 60));
    const state = this.loadState();
    const activeProfile = state.profiles[state.activeProfileId];
    const activeStage =
      activeProfile.stages[activeProfile.activeStageIndex] || activeProfile.stages[0];
    const cfgHz =
      state.telemetry.connectionMode === '2.4GHz'
        ? activeProfile.performance.pollingRateWireless
        : activeProfile.performance.pollingRateWired;
    const hyperMode = activeProfile.performance.hyperMode;
    const fps20k = activeProfile.performance.fps20k;

    const isHighHz = cfgHz >= 2000;
    const activeBandKey = isHighHz
      ? hyperMode
        ? 'HighHzComp'
        : 'HighHzStd'
      : hyperMode
        ? 'LowHzComp'
        : 'LowHzStd';

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');

    return {
      accuracyPct: 88,
      dPred: 0.68,
      dShort: 0.74,
      dLong: 0.62,
      fSleep: 0.18,
      iEwmaMa: 5.12,
      iKinEwmaMa: 4.85,
      cumPkts: 1482940,
      cumL1Counts: 3924100,
      cumClicks: 4218,
      cumScrolls: 1184,
      cumActiveSec: 8674, // 2時間24分34秒
      idleGapSec: 0.4,
      unplugGuardRemSec: 0,
      activeDpi: activeStage ? activeStage.x : 800,
      cfgHz,
      hyperMode,
      fps20k,
      logDir: mockBmsLogDir,
      currentDate: `${yyyy}-${mm}-${dd}`,
      bands: [
        {
          key: 'LowHzStd',
          label: '1K 以下 · 通常',
          qEffMah: 291.4,
          rho: 0.892,
          updateCount: 48,
          initialized: true,
          active: activeBandKey === 'LowHzStd',
        },
        {
          key: 'LowHzComp',
          label: '1K 以下 · 競技',
          qEffMah: 288.2,
          rho: 0.941,
          updateCount: 29,
          initialized: true,
          active: activeBandKey === 'LowHzComp',
        },
        {
          key: 'HighHzStd',
          label: '2K〜8K · 通常',
          qEffMah: 284.6,
          rho: 0.815,
          updateCount: 34,
          initialized: true,
          active: activeBandKey === 'HighHzStd',
        },
        {
          key: 'HighHzComp',
          label: '2K〜8K · 競技 / 20K',
          qEffMah: 279.8,
          rho: 0.874,
          updateCount: 62,
          initialized: true,
          active: activeBandKey === 'HighHzComp',
        },
      ],
    };
  },

  async logUserLabel(label: string): Promise<boolean> {
    if (isTauriRuntime()) {
      return await invoke<boolean>('log_user_label', { label });
    }
    await new Promise((r) => setTimeout(r, 120));
    return label.trim().length > 0;
  },

  async selectBmsLogDir(): Promise<string | null> {
    if (isTauriRuntime()) {
      return await invoke<string | null>('select_bms_log_dir');
    }
    await new Promise((r) => setTimeout(r, 120));
    mockBmsLogDir =
      mockBmsLogDir === DEFAULT_BMS_LOG_DIR
        ? 'D:\\LAMZU\\MayaDeck\\CustomLogs'
        : DEFAULT_BMS_LOG_DIR;
    return mockBmsLogDir;
  },

  async resetSohLearningState(): Promise<boolean> {
    if (isTauriRuntime()) {
      return await invoke<boolean>('reset_soh_learning_state');
    }
    await new Promise((r) => setTimeout(r, 120));
    return true;
  },

  async listMonitors(): Promise<MonitorInfo[]> {
    if (isTauriRuntime()) {
      try {
        const monitors = await invoke<MonitorInfo[]>('list_monitors');
        if (Array.isArray(monitors) && monitors.length > 0) {
          return monitors;
        }
      } catch {
        // Fallback to single primary monitor if backend command is unavailable
      }
      return [{ index: 0, name: 'Monitor 1', width: 1920, height: 1080, isPrimary: true }];
    }
    return [
      { index: 0, name: 'Monitor 1', width: 2560, height: 1440, isPrimary: true },
      { index: 1, name: 'Monitor 2', width: 1920, height: 1080, isPrimary: false },
    ];
  },

  async checkAppUpdate(): Promise<AppUpdateInfo> {
    if (isTauriRuntime()) {
      const res = await invoke<AppUpdateInfo>('check_app_update');
      if (res?.error) {
        throw new Error(res.error);
      }
      if (res && typeof res.currentVersion === 'string') {
        return {
          ...res,
          latestVersion: res.latestVersion ?? res.currentVersion,
        };
      }
      throw new Error('Invalid update check response');
    }
    await new Promise((r) => setTimeout(r, 380));
    return {
      available: false,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
    };
  },

  async installAppUpdate(): Promise<{ ok: boolean }> {
    if (isTauriRuntime()) {
      try {
        const res = await invoke<boolean | { ok: boolean }>('install_app_update');
        return typeof res === 'boolean' ? { ok: res } : { ok: Boolean(res?.ok) };
      } catch {
        return { ok: false };
      }
    }
    await new Promise((r) => setTimeout(r, 450));
    return { ok: true };
  },

  async setOverlayBatteryHover(hovered: boolean): Promise<void> {
    if (isTauriRuntime()) {
      try {
        await invoke<void>('set_overlay_battery_hover', { hovered });
      } catch {
        // Ignore when command is not registered
      }
      return;
    }
    void hovered;
  },

  async getCollectionState(): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('get_collection_state');
    }
    return cloneDemoCollectionSnapshot();
  },

  async rescanCollectionDevices(): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('rescan_collection_devices');
    }
    await new Promise((r) => setTimeout(r, 260));
    return cloneDemoCollectionSnapshot();
  },

  async selectCollectionDevice(deviceKind: string): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('select_collection_device', { deviceKind });
    }
    await new Promise((r) => setTimeout(r, 120));
    demoCollectionState.activeDeviceKind = deviceKind;
    demoCollectionState.inCollectionView = false;
    demoCollectionState.devices = demoCollectionState.devices.map((d) => ({
      ...d,
      isActive: d.deviceKind === deviceKind,
    }));
    return cloneDemoCollectionSnapshot();
  },

  async returnToCollection(): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('return_to_collection');
    }
    demoCollectionState.inCollectionView = true;
    return cloneDemoCollectionSnapshot();
  },

  async setFavoriteDevice(deviceKind: string | null): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('set_favorite_device', { deviceKind });
    }
    demoCollectionState.favoriteDeviceKind = deviceKind;
    demoCollectionState.devices = demoCollectionState.devices.map((d) => ({
      ...d,
      isFavorite: deviceKind !== null && d.deviceKind === deviceKind,
    }));
    return cloneDemoCollectionSnapshot();
  },

  async addCollectionDevice(deviceKind: string): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('add_collection_device', { deviceKind });
    }
    const exists = demoCollectionState.devices.some((d) => d.deviceKind === deviceKind);
    if (!exists) {
      const cat = DEMO_DEVICE_CATALOG.find((c) => c.deviceKind === deviceKind);
      if (cat) {
        demoCollectionState.devices = [
          ...demoCollectionState.devices,
          {
            deviceKind: cat.deviceKind,
            displayName: cat.displayName,
            brand: cat.brand,
            imageUrl: cat.imageUrl,
            customImageDataUrl: null,
            online: false,
            connectionMode: null,
            batteryPercent: null,
            virtualBatteryPercent: null,
            isCharging: false,
            isFavorite: false,
            isActive: false,
            sensor: cat.sensor,
            maxDpi: cat.maxDpi,
            maxPollingHzWireless: cat.maxPollingHzWireless,
          },
        ];
      }
    }
    return cloneDemoCollectionSnapshot();
  },

  async removeCollectionDevice(deviceKind: string): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('remove_collection_device', { deviceKind });
    }
    demoCollectionState.devices = demoCollectionState.devices.filter(
      (d) => d.deviceKind !== deviceKind
    );
    if (demoCollectionState.favoriteDeviceKind === deviceKind) {
      demoCollectionState.favoriteDeviceKind = null;
    }
    if (demoCollectionState.activeDeviceKind === deviceKind) {
      demoCollectionState.activeDeviceKind =
        demoCollectionState.devices.find((d) => d.online)?.deviceKind ?? null;
    }
    return cloneDemoCollectionSnapshot();
  },

  async pickCollectionDeviceImage(deviceKind: string): Promise<CollectionSnapshot | null> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot | null>('pick_collection_device_image', {
        deviceKind,
      });
    }
    if (typeof document === 'undefined') return null;
    return await new Promise<CollectionSnapshot | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
      let settled = false;
      const finish = (val: CollectionSnapshot | null) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) {
          finish(null);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : null;
          if (!dataUrl) {
            finish(null);
            return;
          }
          demoCollectionState.devices = demoCollectionState.devices.map((d) =>
            d.deviceKind === deviceKind ? { ...d, customImageDataUrl: dataUrl } : d
          );
          finish(cloneDemoCollectionSnapshot());
        };
        reader.onerror = () => finish(null);
        reader.readAsDataURL(file);
      };
      input.oncancel = () => finish(null);
      input.click();
    });
  },

  async clearCollectionDeviceImage(deviceKind: string): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('clear_collection_device_image', { deviceKind });
    }
    const defaultImg = DEMO_DEVICE_CATALOG.find((c) => c.deviceKind === deviceKind)?.imageUrl;
    demoCollectionState.devices = demoCollectionState.devices.map((d) =>
      d.deviceKind === deviceKind
        ? {
            ...d,
            customImageDataUrl: null,
            presetImageUrl: null,
            hasCustomImage: false,
            imageUrl: defaultImg ?? d.imageUrl,
          }
        : d
    );
    return cloneDemoCollectionSnapshot();
  },

  async setCollectionDevicePresetImage(
    deviceKind: string,
    eid: number | null | undefined,
    presetImageUrl: string | null
  ): Promise<CollectionSnapshot> {
    if (isTauriRuntime()) {
      return await invoke<CollectionSnapshot>('set_collection_device_preset_image', {
        deviceKind,
        eid: eid ?? null,
        presetImageUrl,
      });
    }
    const defaultImg = DEMO_DEVICE_CATALOG.find((c) => c.deviceKind === deviceKind)?.imageUrl;
    demoCollectionState.devices = demoCollectionState.devices.map((d) => {
      const matches =
        d.deviceKind === deviceKind && (eid == null || d.eid == null || d.eid === eid);
      if (!matches) return d;
      return {
        ...d,
        presetImageUrl,
        imageUrl: presetImageUrl ?? defaultImg ?? d.imageUrl,
        hasCustomImage: Boolean(d.customImageDataUrl || presetImageUrl),
      };
    });
    return cloneDemoCollectionSnapshot();
  },

  async loadColorPresets(): Promise<Record<string, ColorPresetItem[]>> {
    if (colorPresetsCache) return colorPresetsCache;
    if (colorPresetsInFlight) return colorPresetsInFlight;

    const REMOTE_PREFIX = 'https://mouse-deck.dr3ko.workers.dev/mouse-images/';
    const urls = isTauriRuntime()
      ? [`${REMOTE_PREFIX}color-presets.json`, '/mouse-images/color-presets.json']
      : ['/mouse-images/color-presets.json'];

    colorPresetsInFlight = (async () => {
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const raw = (await res.json()) as Record<string, ColorPresetItem[]>;
          if (raw && typeof raw === 'object') {
            if (!isTauriRuntime()) {
              // In browser / local preview, use same-origin relative path for official WebPs
              const normalized: Record<string, ColorPresetItem[]> = {};
              for (const [k, list] of Object.entries(raw)) {
                if (!Array.isArray(list)) continue;
                normalized[k] = list.map((item) => ({
                  ...item,
                  imageUrl: item.imageUrl.startsWith(REMOTE_PREFIX)
                    ? `/mouse-images/${item.imageUrl.slice(REMOTE_PREFIX.length)}`
                    : item.imageUrl,
                }));
              }
              colorPresetsCache = normalized;
              return normalized;
            }
            colorPresetsCache = raw;
            return raw;
          }
        } catch {
          // Try next fallback URL
        }
      }
      return {};
    })();

    try {
      return await colorPresetsInFlight;
    } finally {
      colorPresetsInFlight = null;
    }
  },

  async setAppLanguage(lang: 'en' | 'ja'): Promise<void> {
    if (isTauriRuntime()) {
      try {
        await invoke<void>('set_app_language', { lang });
      } catch {
        // Ignore if backend command is unavailable
      }
    }
  },

  async disconnectDevice(): Promise<void> {
    if (isTauriRuntime()) {
      try {
        await invoke<void>('disconnect_device');
      } catch {
        // Ignore when command is not registered
      }
    }
  },

  async openExternalUrl(url: string): Promise<void> {
    if (isTauriRuntime()) {
      try {
        await invoke<void>('open_external_url', { url });
        return;
      } catch {
        // Fall back to window.open below
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },
};

const DEMO_DEVICE_CATALOG: SupportedDeviceCatalogItem[] = [
  {
    deviceKind: 'lamzu-maya',
    displayName: 'LAMZU MAYA',
    brand: 'LAMZU',
    imageUrl: '/mouse-images/lamzu-maya.webp',
    sensor: 'PAW3950',
    maxDpi: 30000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'lamzu-maya-x',
    displayName: 'LAMZU MAYA X',
    brand: 'LAMZU',
    imageUrl: '/mouse-images/lamzu-maya-x.webp',
    sensor: 'PAW3950',
    maxDpi: 30000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'lamzu-atlantis-mini-champion',
    displayName: 'LAMZU ATLANTIS MINI CHAMPION',
    brand: 'LAMZU',
    imageUrl: '/mouse-images/lamzu-atlantis-mini-champion.webp',
    sensor: 'PAW3950',
    maxDpi: 30000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'wlmouse-beast-x-v2',
    displayName: 'WLMOUSE BEAST X V2',
    brand: 'WLMOUSE',
    imageUrl: '/mouse-images/wlmouse-beast-x-v2.webp',
    sensor: 'PAW3955HS',
    maxDpi: 50000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'wlmouse-beast-mini-pro',
    displayName: 'WLMOUSE BEAST X MINI PRO',
    brand: 'WLMOUSE',
    imageUrl: '/mouse-images/wlmouse-beast-mini-pro.webp',
    sensor: 'PAW3950HS',
    maxDpi: 30000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'wlmouse-strider',
    displayName: 'WLMOUSE STRIDER',
    brand: 'WLMOUSE',
    imageUrl: '/mouse-images/wlmouse-strider.webp',
    sensor: 'PAW3950HS',
    maxDpi: 30000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'wlmouse-beast-g',
    displayName: 'WLMOUSE BEAST G',
    brand: 'WLMOUSE',
    imageUrl: '/mouse-images/wlmouse-beast-g.webp',
    sensor: 'PAW3950HS',
    maxDpi: 30000,
    maxPollingHzWireless: 8000,
  },
  {
    deviceKind: 'attack-shark-x11',
    displayName: 'Attack Shark X11',
    brand: 'Attack Shark',
    imageUrl: '/mouse-images/attack-shark-x11.webp',
    sensor: 'PAW3311',
    maxDpi: 22000,
    maxPollingHzWireless: 1000,
  },
];

const demoCollectionState: {
  devices: CollectionDeviceView[];
  activeDeviceKind: DeviceKind | null;
  favoriteDeviceKind: DeviceKind | null;
  inCollectionView: boolean;
} = {
  devices: [
    {
      deviceKind: 'lamzu-maya',
      displayName: 'LAMZU MAYA',
      brand: 'LAMZU',
      imageUrl: '/mouse-images/lamzu-maya.webp',
      customImageDataUrl: null,
      online: true,
      connectionMode: '2.4GHz',
      batteryPercent: 84,
      virtualBatteryPercent: 84.0,
      isCharging: false,
      isFavorite: true,
      isActive: true,
      sensor: 'PAW3950',
      maxDpi: 30000,
      maxPollingHzWireless: 8000,
    },
    {
      deviceKind: 'wlmouse-beast-x-v2',
      displayName: 'WLMOUSE BEAST X V2',
      brand: 'WLMOUSE',
      imageUrl: '/mouse-images/wlmouse-beast-x-v2.webp',
      customImageDataUrl: null,
      online: true,
      connectionMode: 'Wired',
      batteryPercent: 67,
      virtualBatteryPercent: 67.42,
      isCharging: true,
      isFavorite: false,
      isActive: false,
      sensor: 'PAW3955HS',
      maxDpi: 50000,
      maxPollingHzWireless: 8000,
    },
    {
      deviceKind: 'attack-shark-x11',
      displayName: 'Attack Shark X11',
      brand: 'Attack Shark',
      imageUrl: '/mouse-images/attack-shark-x11.webp',
      customImageDataUrl: null,
      online: false,
      connectionMode: null,
      batteryPercent: 42,
      virtualBatteryPercent: 42.15,
      isCharging: false,
      isFavorite: false,
      isActive: false,
      sensor: 'PAW3311',
      maxDpi: 22000,
      maxPollingHzWireless: 1000,
    },
  ],
  activeDeviceKind: 'lamzu-maya',
  favoriteDeviceKind: 'lamzu-maya',
  inCollectionView: true,
};

function cloneDemoCollectionSnapshot(): CollectionSnapshot {
  const registeredKinds = new Set(demoCollectionState.devices.map((d) => d.deviceKind));
  return {
    devices: demoCollectionState.devices.map((d) => ({ ...d })),
    activeDeviceKind: demoCollectionState.activeDeviceKind,
    favoriteDeviceKind: demoCollectionState.favoriteDeviceKind,
    inCollectionView: demoCollectionState.inCollectionView,
    catalog: DEMO_DEVICE_CATALOG.map((item) => ({
      ...item,
      inCollection: registeredKinds.has(item.deviceKind),
    })),
  };
}

const DEFAULT_BMS_LOG_DIR = 'C:\\Users\\Public\\AppData\\Local\\LAMZU\\MayaDeck\\logs';
let mockBmsLogDir = DEFAULT_BMS_LOG_DIR;
let colorPresetsCache: Record<string, ColorPresetItem[]> | null = null;
let colorPresetsInFlight: Promise<Record<string, ColorPresetItem[]>> | null = null;

