export type ConnectionMode = '2.4GHz' | 'Wired' | 'Bluetooth';

export type TabId = 'Home' | 'Buttons' | 'Macro' | 'Battery' | 'Settings';

export type ProfileId = 1 | 2 | 3;

export type SaveStatus = 'saved' | 'saving' | 'error';

export interface DpiStage {
  id: number;
  x: number; // 50..30000, step 50
  y: number; // 50..30000, step 50
  color: string; // Hex color
}

export type WirelessPollingRate = 125 | 250 | 500 | 1000 | 2000 | 4000 | 8000;
export type WiredPollingRate = 125 | 250 | 500 | 1000 | 2000 | 4000 | 8000;
export type PollingRate = WirelessPollingRate | WiredPollingRate;

export type LodValue =
  | '0.7mm'
  | '0.8mm'
  | '0.9mm'
  | '1.0mm'
  | '1mm'
  | '1.1mm'
  | '1.2mm'
  | '1.3mm'
  | '1.4mm'
  | '1.5mm'
  | '1.6mm'
  | '1.7mm'
  | '2mm';

export type SleepTimeValue =
  | '10s'
  | '30s'
  | '1min'
  | '5min'
  | '10min'
  | '15min'
  | '20min'
  | '25min'
  | '30min'
  | 'Off';

export interface PerformanceConfig {
  pollingRateWireless: WirelessPollingRate;
  pollingRateWired: WiredPollingRate;
  lod: LodValue;
  preciseLodMode?: boolean;
  debounceMs: number; // 0..15, step 1
  angleTuneDeg: number; // -30..30, step 1
  sleepTime: SleepTimeValue;
  hyperMode: boolean;
  fps20k: boolean; // Only active when hyperMode is true
  motionSync: boolean;
  angleSnap: boolean;
  rippleControl: boolean;
  buttonCombinations?: boolean;
}

export type MainButtonId = 'btnLeft' | 'btnRight' | 'btnMiddle' | 'btnForward' | 'btnBack';

export type ButtonCategory =
  | 'Mouse'
  | 'XClick'
  | 'Keyboard'
  | 'Media'
  | 'ShortCut'
  | 'DPI'
  | 'Macro'
  | 'Disable';

export type MouseFuncType =
  | 'LeftClick'
  | 'RightClick'
  | 'MiddleClick'
  | 'Forward'
  | 'Back'
  | 'ScrollUp'
  | 'ScrollDown';

export type MediaFuncType =
  | 'PlayPause'
  | 'Stop'
  | 'NextTrack'
  | 'PrevTrack'
  | 'VolumeUp'
  | 'VolumeDown'
  | 'Mute';

export type ShortCutFuncType =
  | 'Calculator'
  | 'MyComputer'
  | 'Browser'
  | 'Mail'
  | 'Search'
  | 'ShowDesktop';

export type DpiOpType = 'DPILoop' | 'DPIUp' | 'DPIDown' | 'DPILock';

export type MacroExecMode = 'Count' | 'Hold' | 'Toggle';

export interface KeyModifiers {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  win: boolean;
}

export interface ButtonAssignment {
  category: ButtonCategory;
  mouseFunc?: MouseFuncType;
  xClickCount?: number; // 1..99
  xClickIntervalMs?: number; // >= 10ms
  keyboardModifiers?: KeyModifiers;
  keyboardKey?: string;
  mediaFunc?: MediaFuncType;
  shortCutFunc?: ShortCutFuncType;
  dpiOp?: DpiOpType;
  dpiLockValue?: number; // 50..30000, step 50
  macroSlotId?: number; // 1..30
  macroExecMode?: MacroExecMode;
  macroRepeatCount?: number; // 1..99
}

export type BottomDpiBtnFunc = 'DPILoop' | 'LOD' | 'PollingRate' | 'GameMode';

export interface ButtonsConfig {
  main: Record<MainButtonId, ButtonAssignment>;
  btnDPI: BottomDpiBtnFunc;
}

export interface ProfileConfig {
  id: ProfileId;
  name: string;
  activeStageIndex: number; // 0..(stageCount-1)
  stageCount: 1 | 2 | 3 | 4 | 5 | 6;
  xyIndependent: boolean;
  stages: DpiStage[];
  performance: PerformanceConfig;
  buttons: ButtonsConfig;
}

export type MacroDelayMode = 'RecordDelay' | 'CustomDelay';

export type CustomDelaySubMode = 'Fixed' | 'Minimum' | 'Individual';

export type MacroEventType = 'Delay' | 'MouseKey' | 'KeyboardKey';

export type KeyActionState = 'Down' | 'Up' | 'Click';

export interface MacroEvent {
  id: string;
  type: MacroEventType;
  delayMs?: number; // Used when type === 'Delay'
  keyOrButton?: string; // e.g., 'LeftClick', 'RightClick', 'A', 'Space', 'F1'
  action?: KeyActionState;
}

export interface MacroSlot {
  slotId: number; // 1..30
  name: string;
  created: boolean;
  delayMode: MacroDelayMode;
  customSubMode: CustomDelaySubMode;
  customFixedDelayMs: number; // arbitrary ms when customSubMode === 'Fixed'
  events: MacroEvent[];
}

export type AutoStartMode = 'normal' | 'tray' | 'minimized';

export type StartupBehavior = 'collection' | 'last_active' | 'favorite';

export type DeviceKind = 'lamzu-maya' | 'attack-shark-x11' | 'wlmouse-beast-x-v2' | (string & {});

export interface MouseDimensionsMm {
  length: number;
  width: number;
  height: number;
}

export interface MouseSpec {
  id: string;
  deviceKind?: string;
  brand?: string | null;
  imageUrl?: string | null;
  displayName: string;
  minDpi?: number | null;
  maxDpi: number;
  dpiStep: number;
  wirelessPollingRates: PollingRate[];
  wiredPollingRates: PollingRate[];
  maxPollingHzWireless: number;
  maxPollingHzWired?: number | null;
  supportsHyperMode: boolean;
  supports20kFps: boolean;
  supportsLod: boolean;
  supportsPreciseLod?: boolean;
  preciseLodOptions?: LodValue[];
  supportsAngleTune: boolean;
  supportsMotionSync: boolean;
  supportsBottomDpiSwitch: boolean;
  bottomDpiMode?: 'hardware' | 'software';
  supportsButtonCombinations?: boolean;
  // MouseSpec v3 / detailed hardware metadata & capability fields
  sensor?: string | null;
  mcu?: string | null;
  maxIps?: number | null;
  maxAccelG?: number | null;
  mainSwitch?: string | null;
  encoder?: string | null;
  weightGrams?: number | null;
  weightLabel?: string | null;
  dimensionsMm?: MouseDimensionsMm | null;
  shape?: string | null;
  sizeClass?: string | null;
  humpPosition?: 'rear' | 'center' | 'flat' | null;
  shellMaterial?: string | null;
  coating?: string | null;
  feet?: string | null;
  buttonCount?: number | null;
  connectivity?: string[] | null;
  supportsBluetooth?: boolean | null;
  bluetoothVersion?: string | null;
  includedDongle?: string | null;
  releaseYear?: number | null;
  batteryCapacityMah?: number | null;
  officialMaxHours1000Hz?: number | null;
  shortDisplayName?: string;
  wirelessReceiverLabel?: string;
  wiredLabel?: string;
  bmsCalibrationTier?: 'empirical' | 'spec_baseline';
  supportLevel?: string;
  hoursByHz?: Record<string, number>;
  typicalFullChargeMinutes?: number;
  onboardMacroSlots?: number;
  supportsOnboardMacros?: boolean;
  supportsSoh?: boolean;
  hasChargingDock?: boolean;
  wirelessOnly?: boolean;
  hotSwapBattery?: boolean;
  maxDpiStages?: number;
  supportsXyIndependent?: boolean;
  lodOptions?: LodValue[];
  debounceMinMs?: number;
  debounceMaxMs?: number;
  debounceStepMs?: number;
  sleepTimeOptions?: SleepTimeValue[];
  supportsRippleControl?: boolean;
  supportsAngleSnap?: boolean;
  assignableCategories?: ButtonCategory[];
  bottomDpiOptions?: BottomDpiBtnFunc[];
  profileCount?: number;
}

export type OverlayTileId =
  | 'battery'
  | 'dpi'
  | 'polling'
  | 'mode'
  | 'profile'
  | 'connection';

export type OverlayAnchor =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'custom';

export interface OverlayTileLayout {
  id: OverlayTileId;
  enabled: boolean;
  x: number; // Frame-relative X coordinate (px)
  y: number; // Frame-relative Y coordinate (px)
}

export interface OverlayConfig {
  enabled: boolean;        // default: false
  locked: boolean;         // default: true (true = click-through, false = interactive)
  autoArrange?: boolean;   // default: true (prevent tile overlaps on drag/resize/toggle)
  monitorIndex: number;    // default: 0
  anchor: OverlayAnchor;   // default: 'top-right'
  posX: number;            // 0..100 (%)
  posY: number;            // 0..100 (%)
  opacity: number;         // 0.1..1.0, default: 0.88
  scale: number;           // 0.6..2.0, default: 1.0
  showBackground?: boolean;// default: true (false = transparent tile background)
  bgColor: string;         // Shared tile background HEX, default: '#0E0E11'
  textColor: string;       // Shared tile text HEX, default: '#F4F4F6'
  showBorder: boolean;     // default: true (uses textColor when enabled)
  frameWidth: number;      // Base frame width (px), default: 280
  frameHeight: number;     // Base frame height (px), default: 124
  tiles: OverlayTileLayout[];
}

export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  isPrimary: boolean;
}

export interface DeviceSettings {
  autoStart: boolean;
  autoStartMode: AutoStartMode; // 'normal' = 通常起動, 'tray' = 裏(トレイ)で起動, 'minimized' = 最小化して起動
  updateNotify?: boolean; // default: true
  supportDesktopNotify?: boolean; // default: true
  lowBatteryNotify: boolean;
  lowBatteryThreshold: number; // 1..99
  fullBatteryNotify: boolean;
  chargeTargetEnabled?: boolean; // 初期値 false
  chargeTargetPct?: number;      // 初期値 80、範囲 50..=99
  trayResidentMode: boolean;
  trayBatteryIcon: boolean;
  taskbarShowBattery: boolean;
  taskbarShowDpi: boolean;
  taskbarShowPolling: boolean;
  taskbarClickThrough?: boolean; // default: false (true = WS_EX_TRANSPARENT click-through)
  osdEnabled: boolean;
  mouseFwVersion: string;
  dongleFwVersion: string;
  telemetryOptIn?: boolean; // default: true
  userId?: string;
  anonId?: string;
  startupBehavior?: StartupBehavior; // default: 'last_active'
  collectionGrayOffline?: boolean; // default: false
  collectionHideOffline?: boolean; // default: false
  collectionGalleryMode?: boolean; // default: false
  language?: 'ja' | 'en';
  overlay?: OverlayConfig;
}

export interface MouseTelemetry {
  deviceKind?: DeviceKind;
  deviceName: string;
  editionLabel?: string | null;
  vid?: number;
  pid?: number;
  connectionMode: ConnectionMode;
  dongleConnected: boolean;
  wiredConnected: boolean;
  bluetoothConnected?: boolean;
  batteryPercent: number;
  isCharging: boolean;
  virtualBatteryPercent?: number | null; // 0.01%分解能の仮想クーロン残量 (例: 84.36)
  remainingHours?: number | null;        // 通常使用での推定残り時間 (時間単位, 例: 18.4)
  remainingHoursActive?: number | null;  // 連続ゲーム操作時の推定残り時間 (例: 12.6)
  currentDrawMa?: number | null;         // リアルタイム推定消費電流 mA (例: 6.24)
  sensorPowerState?: string | null;      // 例: "RUN 8K·20K" | "RUN" | "REST1" | "SLEEP"
  batteryHealthPct?: number | null;      // バッテリー寿命 SOH % (例: 98.4, 未学習時は null)
  batteryHealthStatus?: 'Uncalibrated' | 'Provisional' | 'Calibrated' | null;
  estimatedCapacityMah?: number | null;  // 推定実効容量 mAh (例: 285)
  internalResistanceMohm?: number | null;// 推定内部抵抗 mΩ (例: 205)
  equivalentCycles?: number | null;      // 等価充電サイクル回数 (例: 14.2)
  bmsConfidence?: 'Calibrating' | 'Locked' | 'Low' | null;
  estimatedChargeMinutes?: number | null;         // 満タン 100% までの残り時間・分単位
  estimatedChargeMinutesToTarget?: number | null; // 任意設定した目標%までの残り時間・分単位。到達済みは 0
  chargeStatus?: 'Inactive' | 'Calibrating' | 'Estimating' | 'Finishing' | 'Done' | 'Paused' | null;
  chargePauseReason?: 'Contradiction' | 'NotCharging' | 'Suspended' | 'Stalled' | null;
  chargeConfidencePct?: number | null;
  todayUsageSeconds?: number | null;    // 今日の累計マウス使用時間（秒）
  todayBatteryDrainPct?: number | null; // 今日の放電によるバッテリー消費量（%）
  sharedDongle?: boolean;
  identificationSource?: DongleIdentificationSource | null;
  sharedDongleKey?: string | null;
  sharedDongleCandidates?: SharedDongleCandidate[] | null;
}

export type DongleIdentificationSource =
  | 'hardware_id'
  | 'shared_dongle_server'
  | 'shared_dongle_local'
  | 'shared_dongle_user'
  | 'ambiguous';

export interface SharedDongleCandidate {
  deviceKind: DeviceKind;
  displayName: string;
  brand?: string | null;
  imageUrl?: string | null;
}

export interface AmbiguousDonglePrompt {
  vid: number;
  pid: number;
  dongleKey?: string | null;
  currentDeviceKind?: DeviceKind | null;
  identificationSource?: DongleIdentificationSource | null;
  candidates: SharedDongleCandidate[];
}

export interface DongleCorrectionPayload {
  vid: number;
  pid: number;
  dongleKey?: string | null;
  previousDeviceKind?: DeviceKind | null;
  selectedDeviceKind: DeviceKind;
  identificationSource?: DongleIdentificationSource | null;
  isCorrection: boolean;
}

export interface BmsBandInfo {
  key: string;       // 'LowHzStd' | 'LowHzComp' | 'HighHzStd' | 'HighHzComp'
  label: string;     // 例: '1K 以下 · 通常'
  qEffMah: number;   // 学習済み実効容量 (mAh)
  rho: number;       // 実効パケット率 (0.0..1.0)
  updateCount: number;
  initialized: boolean;
  active: boolean;
}

export interface BmsDailySummary {
  date: string;            // 'YYYY-MM-DD'
  usageSeconds: number;
  batteryDrainPct: number;
}

export type BmsDailyHistoryItem = BmsDailySummary;

export interface BmsEstimateBasis {
  pollingHz: number;
  modeLabel: string;       // 'Standard' | 'Hyper' | '20K FPS'
  officialMaxHours1000hz: number | null;
  expectedHoursAtCurrentHz: number | null;
  activeDutyPct: number;   // 0..100
  calibrationTier: string; // 'empirical' | 'spec_baseline'
}

export interface BmsUsageSnapshot {
  accuracyPct?: number;      // 現在の推定精度 0..100 (%)
  dPred: number;             // 予測稼働率 (0.0..1.0)
  dShort: number;            // 短期稼働率 7分 (0.0..1.0)
  dLong: number;             // 長期稼働率 1時間 (0.0..1.0)
  fSleep: number;            // スリープ比率 (0.0..1.0)
  iEwmaMa: number;           // 平均負荷電流 (mA)
  iKinEwmaMa: number;
  cumPkts: number;           // 累積パケット数
  cumL1Counts: number;       // 累積移動カウント
  cumClicks: number;         // 累積クリック数
  cumScrolls: number;        // 累積ホイール数
  cumActiveSec: number;      // 累積稼働時間 (秒)
  idleGapSec: number;        // 最後の操作からの経過秒
  unplugGuardRemSec: number; // 抜線直後ガード残り秒数
  activeDpi: number;
  cfgHz: number;
  hyperMode: boolean;
  fps20k: boolean;
  logDir: string;
  currentDate: string;       // 'YYYY-MM-DD'
  bands: BmsBandInfo[];
  weeklyHistory?: BmsDailySummary[];
  chargeCycles?: number;
  lastFullChargeAt?: string | null;
  estimateBasis?: BmsEstimateBasis | null;
}

export interface MouseHubState {
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec | null;
  activeProfileId: ProfileId;
  profiles: Record<ProfileId, ProfileConfig>;
  macros: MacroSlot[]; // 30 slots
  settings: DeviceSettings;
}

export interface ColorPresetItem {
  id: string;
  label: string;
  colorHex: string;
  imageUrl: string;
  autoDetected?: boolean;
  officialName?: string;
  eid?: number | null;
}

export interface ModelEditionPreset {
  id: string;
  label: string;
  officialName?: string;
  eid?: number | null;
  isCollab: boolean;
  hasColorVariants: boolean;
  colors: ColorPresetItem[];
}

export interface ModelPresetsTree {
  editions: ModelEditionPreset[];
}

export type AnnouncementCategory = 'upcoming_update' | 'upcoming_device' | 'changelog';

export interface AnnouncementItem {
  id: string;
  category: AnnouncementCategory;
  titleJa: string;
  titleEn: string;
  bodyJa: string;
  bodyEn: string;
  pinned: boolean;
  publishedAt: string;
  updatedAt?: string | null;
  linkUrl?: string | null;
}

export interface CollectionDeviceView {
  deviceKind: DeviceKind;
  eid?: number | null;
  displayName: string;
  brand?: string | null;
  editionLabel?: string | null;
  editionLockedByHardware?: boolean;
  imageUrl?: string | null;
  presetImageUrl?: string | null;
  customImageDataUrl?: string | null;
  hasCustomImage?: boolean;
  online: boolean;
  connectionMode?: ConnectionMode | null;
  bluetoothConnected?: boolean;
  batteryPercent?: number | null;
  virtualBatteryPercent?: number | null;
  isCharging?: boolean;
  isFavorite: boolean;
  isActive: boolean;
  lastSeenAt?: string | null;
  sensor?: string | null;
  maxDpi?: number;
  maxPollingHzWireless?: number;
  spec?: MouseSpec | null;
}

export interface DetectedUnregisteredDevice {
  deviceKind: DeviceKind;
  eid?: number | null;
  displayName: string;
  brand?: string | null;
  editionLabel?: string | null;
  imageUrl?: string | null;
  connectionMode?: ConnectionMode | null;
  wiredConnected?: boolean;
  dongleConnected?: boolean;
  bluetoothConnected?: boolean;
  spec?: MouseSpec | null;
}

export interface SupportedDeviceCatalogItem {
  deviceKind: DeviceKind;
  displayName: string;
  brand: string;
  imageUrl?: string | null;
  sensor?: string | null;
  maxDpi?: number;
  maxPollingHzWireless?: number;
  maxPollingHzWired?: number | null;
  inCollection?: boolean;
  spec?: MouseSpec | null;
}

export interface CollectionSnapshot {
  devices: CollectionDeviceView[];
  activeDeviceKind?: DeviceKind | null;
  favoriteDeviceKind?: DeviceKind | null;
  inCollectionView: boolean;
  catalog?: SupportedDeviceCatalogItem[];
}


