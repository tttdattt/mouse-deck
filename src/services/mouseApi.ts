import {
  BmsUsageSnapshot,
  ButtonAssignment,
  ButtonsConfig,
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
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : 'v1.7.0';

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
  profileCount: 3,
  supportsSoh: true,
  hasChargingDock: false,
};

export const DEFAULT_ATTACK_SHARK_X11_SPEC: MouseSpec = {
  id: 'attack-shark-x11',
  deviceKind: 'attack-shark-x11',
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
  if (/attack\s*shark|\bx11\b/i.test(telemetry.deviceName || '')) {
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
  minDpiInput: number = 50
): number {
  if (!Number.isFinite(raw)) return 800;
  const safeStep = Number.isFinite(dpiStep) && dpiStep >= 1 ? Math.round(dpiStep) : 50;
  const baseMin = Number.isFinite(minDpiInput) && minDpiInput >= 1 ? Math.round(minDpiInput) : 50;
  const minDpi = Math.max(baseMin, safeStep > baseMin ? safeStep : baseMin);
  const safeMax = Number.isFinite(maxDpi) && maxDpi >= minDpi ? maxDpi : 30000;
  const clamped = Math.min(safeMax, Math.max(minDpi, raw));
  const snapped = Math.round(clamped / safeStep) * safeStep;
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
  spec?: Pick<MouseSpec, 'debounceMinMs' | 'debounceMaxMs' | 'debounceStepMs'>
): PerformanceConfig {
  const next: PerformanceConfig = { ...prev, ...patch };
  if (!next.hyperMode) {
    next.fps20k = false;
  }
  const minDb = spec?.debounceMinMs ?? 0;
  const maxDb = spec?.debounceMaxMs ?? 15;
  const stepDb = Math.max(1, spec?.debounceStepMs ?? 1);
  const clampedDb = Math.min(maxDb, Math.max(minDb, Math.round(next.debounceMs)));
  const snappedDb = minDb + Math.round((clampedDb - minDb) / stepDb) * stepDb;
  next.debounceMs = Math.min(maxDb, Math.max(minDb, snappedDb));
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

function ensureFiveStages(stages: DpiStage[] | undefined, fallbackStages: DpiStage[]): DpiStage[] {
  if (!Array.isArray(stages) || stages.length === 0) {
    return fallbackStages;
  }
  if (stages.length >= 5) {
    return stages.slice(0, 5);
  }
  const merged = [...stages];
  for (let i = merged.length; i < 5; i++) {
    merged.push(
      fallbackStages[i] || {
        id: i + 1,
        x: 6400,
        y: 6400,
        color: '#F43F5E',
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
      overlay: getDefaultOverlayConfig(),
    },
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
            const clampedCount = Math.min(5, Math.max(1, rawCount)) as 1 | 2 | 3 | 4 | 5;
            const rawActiveIdx = raw?.activeStageIndex ?? fallback.activeStageIndex;
            return {
              ...fallback,
              ...raw,
              stageCount: clampedCount,
              activeStageIndex: Math.min(clampedCount - 1, Math.max(0, rawActiveIdx)),
              stages: ensureFiveStages(raw?.stages, fallback.stages),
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

  async setAppLanguage(lang: 'en' | 'ja'): Promise<void> {
    if (isTauriRuntime()) {
      try {
        await invoke<void>('set_app_language', { lang });
      } catch {
        // Ignore if backend command is unavailable
      }
    }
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

const DEFAULT_BMS_LOG_DIR = 'C:\\Users\\Public\\AppData\\Local\\LAMZU\\MayaDeck\\logs';
let mockBmsLogDir = DEFAULT_BMS_LOG_DIR;
