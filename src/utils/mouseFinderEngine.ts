import {
  ConnectivityFilterKey,
  SupportedDeviceItem,
  extractConnectivityModes,
} from './expandDevices';
import { ObjectiveSizeKey, getObjectiveSizeKey } from '../components/HardwareSpecsView';

export type FinderDeviceItem = SupportedDeviceItem & {
  supportLevel?: string | null;
};

export type FinderMode = 'quick' | 'normal' | 'deep';

export type FinderQuestionId =
  | 'useCase'
  | 'grip'
  | 'handSize'
  | 'movement'
  | 'shape'
  | 'weight'
  | 'performanceTier'
  | 'connectivity'
  | 'minPolling'
  | 'switchType'
  | 'buttonPref'
  | 'heightPref'
  | 'widthPref'
  | 'shell'
  | 'coatingPref'
  | 'referenceChange'
  | 'extra';

export const FINDER_MODE_QUESTIONS: Record<FinderMode, readonly FinderQuestionId[]> = {
  quick: ['useCase', 'grip', 'handSize', 'shape', 'weight', 'referenceChange'],
  normal: [
    'useCase',
    'grip',
    'handSize',
    'movement',
    'shape',
    'weight',
    'performanceTier',
    'connectivity',
    'minPolling',
    'switchType',
    'buttonPref',
    'referenceChange',
  ],
  deep: [
    'useCase',
    'grip',
    'handSize',
    'movement',
    'shape',
    'weight',
    'performanceTier',
    'connectivity',
    'minPolling',
    'switchType',
    'buttonPref',
    'heightPref',
    'widthPref',
    'shell',
    'coatingPref',
    'referenceChange',
    'extra',
  ],
};

export type UseCasePref =
  | 'fps_competitive'
  | 'all_round'
  | 'mmo_work'
  | 'office_portable'
  | 'any';
export type PerformanceTierPref = 'flagship' | 'high_end' | 'any';
export type GripStyle = 'palm' | 'claw' | 'fingertip' | 'hybrid' | 'any';
export type HandSize = 'small' | 'medium' | 'large' | 'any';
export type MovementStylePref = 'arm' | 'wrist' | 'fingertip_micro' | 'any';
export type LiftFrequencyPref = 'high' | 'medium' | 'low' | 'any';
export type HandednessPref = 'right' | 'left' | 'any';
export type ShapePref = 'symmetrical' | 'ergonomic' | 'any';
export type WeightPref = 'ultralight' | 'light' | 'medium' | 'heavy' | 'any';
export type ConnectivityPref =
  | 'wireless_24g'
  | 'wireless_long_battery'
  | 'bluetooth_needed'
  | 'wired_ok'
  | 'any';
export type PollingPref = '8000' | '4000' | '1000' | 'any';
export type SwitchTypePref = 'optical' | 'mechanical' | 'any';
export type ButtonPref = 'standard_5' | 'multi_6plus' | 'any';
export type HeightPref = 'high' | 'medium' | 'low' | 'any';
export type WidthPref = 'narrow' | 'medium' | 'wide' | 'any';
export type ShellPref = 'solid' | 'perforated' | 'magnesium' | 'any';
export type CoatingPref = 'grippy_matte' | 'dry_matte' | 'glossy' | 'any';
export type EraPref = 'recent' | 'all_eras' | 'any';
export type SupportPref = 'all' | 'full_hid_only';

export type ReferenceChangePref =
  | 'lighter'
  | 'heavier_stable'
  | 'smaller'
  | 'larger'
  | 'more_palm_contact'
  | 'less_palm_contact'
  | 'longer_fingers'
  | 'more_finger_room'
  | 'side_button_issue'
  | 'keep_similar';

export type SensorTier = 'flagship' | 'high_end' | 'entry';

export interface FinderAnswers {
  useCase: UseCasePref;
  grip: GripStyle;
  handSize: HandSize;
  movementStyle: MovementStylePref;
  liftFrequency: LiftFrequencyPref;
  handedness: HandednessPref;
  shape: ShapePref;
  weight: WeightPref;
  performanceTier: PerformanceTierPref;
  connectivity: ConnectivityPref;
  minPolling: PollingPref;
  switchType: SwitchTypePref;
  buttonPref: ButtonPref;
  heightPref: HeightPref;
  widthPref: WidthPref;
  shell: ShellPref;
  coatingPref: CoatingPref;
  referenceMouseId: string | null;
  referenceChanges: ReferenceChangePref[];
  sizeClasses: ObjectiveSizeKey[];
  supportPref: SupportPref;
  /** Result-screen filters (not counted as diagnosis questions) */
  era: EraPref;
  preferredBrands: string[];
}

export const DEFAULT_FINDER_ANSWERS: FinderAnswers = {
  useCase: 'any',
  grip: 'any',
  handSize: 'any',
  movementStyle: 'any',
  liftFrequency: 'any',
  handedness: 'any',
  shape: 'any',
  weight: 'any',
  performanceTier: 'any',
  connectivity: 'any',
  minPolling: 'any',
  switchType: 'any',
  buttonPref: 'any',
  heightPref: 'any',
  widthPref: 'any',
  shell: 'any',
  coatingPref: 'any',
  referenceMouseId: null,
  referenceChanges: [],
  sizeClasses: [],
  supportPref: 'all',
  era: 'any',
  preferredBrands: [],
};

export type MatchReasonTagKey =
  | 'use_case_fit'
  | 'flagship_sensor'
  | 'grip_fit'
  | 'size_fit'
  | 'shape_fit'
  | 'weight_fit'
  | 'connectivity_fit'
  | 'flagship_polling'
  | 'switch_fit'
  | 'button_fit'
  | 'height_fit'
  | 'width_fit'
  | 'shell_fit'
  | 'coating_fit'
  | 'long_battery'
  | 'recent_model'
  | 'brand_match'
  | 'full_hid_support';

export type RelaxedConstraintKey =
  | 'brands'
  | 'supportPref'
  | 'coatingPref'
  | 'shell'
  | 'widthPref'
  | 'heightPref'
  | 'switchType'
  | 'minPolling'
  | 'sizeClasses'
  | 'buttonPref'
  | 'performanceTierFlagship'
  | 'weight'
  | 'connectivity'
  | 'performanceTier'
  | 'shape';

export interface ScoredCandidate {
  device: FinderDeviceItem;
  /** Honest match percentage (null when <= 1 preference is answered). */
  score: number | null;
  rawScore: number;
  fitRatio: number;
  specRatio: number;
  reasonKeys: MatchReasonTagKey[];
  sizeKey: ObjectiveSizeKey | null;
  sensorTier: SensorTier;
}

export interface FinderEvaluationResult {
  candidates: ScoredCandidate[];
  strictMatchCount: number;
  relaxedConstraints: RelaxedConstraintKey[];
  answeredCount: number;
}

export type SubRecommendationAngle = 'alt_brand' | 'alt_lighter' | 'alt_size' | 'alt_pick';

export interface SubRecommendationItem {
  device: FinderDeviceItem;
  angle: SubRecommendationAngle;
  sizeKey: ObjectiveSizeKey | null;
}

function finitePos(val: number | null | undefined): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Smooth Gaussian-like bell curve around an exact target value.
 * Returns 1.0 at exact match and decays smoothly with distance / sigma.
 */
function gaussianProximity(actual: number, target: number, sigma: number): number {
  const diff = (actual - target) / Math.max(0.5, sigma);
  return Math.exp(-0.5 * diff * diff);
}

/**
 * Counts how many distinct diagnostic preferences the user explicitly answered.
 * Result-screen filters (preferredBrands, era) are excluded so match % reflects hand & spec fit.
 */
export function countAnsweredConditions(answers: FinderAnswers): number {
  let count = 0;
  if (answers.useCase !== 'any') count += 1;
  if (answers.grip !== 'any') count += 1;
  if (answers.handSize !== 'any') count += 1;
  if (answers.movementStyle !== 'any' || answers.liftFrequency !== 'any') count += 1;
  if (answers.handedness !== 'any') count += 1;
  if (answers.shape !== 'any') count += 1;
  if (answers.weight !== 'any') count += 1;
  if (answers.performanceTier !== 'any') count += 1;
  if (answers.connectivity !== 'any') count += 1;
  if (answers.minPolling !== 'any') count += 1;
  if (answers.switchType !== 'any') count += 1;
  if (answers.buttonPref !== 'any') count += 1;
  if (answers.heightPref !== 'any') count += 1;
  if (answers.widthPref !== 'any') count += 1;
  if (answers.shell !== 'any') count += 1;
  if (answers.coatingPref !== 'any') count += 1;
  if (answers.referenceChanges.length > 0 || answers.referenceMouseId) count += 1;
  if (answers.sizeClasses.length > 0) count += 1;
  if (answers.supportPref === 'full_hid_only') count += 1;
  return count;
}

/**
 * Realistic match percentage ceiling scaled by answered depth so sparse answers never claim 99%.
 */
export function getScoreCapByAnsweredCount(answeredCount: number): number {
  if (answeredCount <= 1) return 0;
  if (answeredCount === 2) return 78;
  if (answeredCount <= 4) return 85;
  if (answeredCount <= 7) return 91;
  if (answeredCount <= 11) return 95;
  return 97;
}

/**
 * Classifies a mouse sensor into hardware performance tiers:
 * - 'flagship': PAW3950, 3955, XS-1, HERO 2, Focus Pro, 35K/36K/45K, AimPoint Pro, or maxIps >= 750
 * - 'high_end': PAW3395, PAW3399, Focus+, HERO 25K, BAMF 2, TrueMove Pro/Air, or maxIps >= 600
 * - 'entry': PAW3311 / 3370 / 3360 / 3389 / PMW / older or unspecified sensors
 */
export function classifySensorTier(dev: SupportedDeviceItem): SensorTier {
  const s = (dev.sensor ?? '').trim().toLowerCase();
  const ips = finitePos(dev.maxIps);

  if (
    s.includes('3950') ||
    s.includes('3955') ||
    s.includes('xs-1') ||
    s.includes('xs1') ||
    s.includes('hero 2') ||
    s.includes('hero2') ||
    s.includes('focus pro') ||
    s.includes('35k') ||
    s.includes('36k') ||
    s.includes('45k') ||
    s.includes('aimpoint pro') ||
    (ips !== null && ips >= 750)
  ) {
    return 'flagship';
  }

  if (
    s.includes('3395') ||
    s.includes('3399') ||
    s.includes('focus+') ||
    s.includes('hero 25k') ||
    s.includes('bamf 2') ||
    s.includes('bamf2') ||
    s.includes('truemove pro') ||
    s.includes('truemove air') ||
    (ips !== null && ips >= 600)
  ) {
    return 'high_end';
  }

  return 'entry';
}

export function classifySwitchType(dev: SupportedDeviceItem): 'optical' | 'mechanical' | null {
  const raw = (dev.mainSwitch ?? '').trim();
  if (!raw) return null;
  const sw = raw.toLowerCase();
  if (
    sw.includes('optical') ||
    sw.includes('光学') ||
    sw.includes('raesha') ||
    sw.includes('lightforce') ||
    sw.includes('opto') ||
    sw.includes('prestige om') ||
    sw.includes('magnetic')
  ) {
    return 'optical';
  }
  return 'mechanical';
}

export function hasIncluded8kDongle(dev: SupportedDeviceItem): boolean {
  const dongle = (dev.includedDongle ?? '').trim().toLowerCase();
  if (!dongle) return false;
  if (
    dongle.includes('別売') ||
    dongle.includes('sold separately') ||
    dongle.includes('not included')
  ) {
    return false;
  }
  return dongle.includes('8k') || dongle.includes('8000');
}

export function isLeftHandedErgoDevice(dev: SupportedDeviceItem): boolean {
  const combined = `${dev.id} ${dev.displayName} ${dev.shape ?? ''}`.toLowerCase();
  return (
    combined.includes('lhd') ||
    combined.includes('left-handed') ||
    combined.includes('left handed') ||
    combined.includes('lefthanded') ||
    combined.includes('左手用') ||
    combined.includes('左手専用')
  );
}

export function normalizeCanonicalShape(
  shape: string | null | undefined
): 'symmetrical' | 'ergonomic' | 'fingertip' | null {
  if (typeof shape !== 'string') return null;
  const key = shape.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!key) return null;
  if (
    key === 'symmetrical' ||
    key === 'symmetric' ||
    key === 'ambidextrous' ||
    key === '左右対称' ||
    key === '対称'
  ) {
    return 'symmetrical';
  }
  if (
    key === 'ergonomic' ||
    key === 'ergo' ||
    key === 'asymmetrical' ||
    key === 'asymmetric' ||
    key === 'righthanded' ||
    key === 'lefthanded' ||
    key === 'エルゴノミクス' ||
    key === 'エルゴ' ||
    key === '非対称' ||
    key === '右手用' ||
    key === '左手用'
  ) {
    return 'ergonomic';
  }
  if (key === 'fingertip' || key === 'つまみ持ち専用' || key === 'つまみ持ち') {
    return 'fingertip';
  }
  return null;
}

export function classifyShellKind(
  dev: SupportedDeviceItem
): { isMagnesium: boolean; isPerforated: boolean; isSolid: boolean } {
  const mat = (dev.shellMaterial ?? '').toLowerCase();
  const name = dev.displayName.toLowerCase();
  const combined = `${mat} ${name}`;

  const isMagnesium =
    mat.includes('magnesium') ||
    mat.includes('マグネシウム') ||
    mat.includes('mg ') ||
    mat.includes('mg合金') ||
    mat.includes('carbon') ||
    mat.includes('カーボン') ||
    mat.includes('alloy') ||
    mat.includes('アルミ') ||
    name.includes('magnesium') ||
    name.includes('carbon');

  const isPerforated =
    combined.includes('hole') ||
    combined.includes('honeycomb') ||
    combined.includes('perforated') ||
    combined.includes('cutout') ||
    combined.includes('skeleton') ||
    combined.includes('open') ||
    combined.includes('mesh') ||
    combined.includes('穴') ||
    combined.includes('ハニカム') ||
    combined.includes('スケルトン') ||
    combined.includes('beast x') ||
    combined.includes('stormbreaker') ||
    combined.includes('ultralightx') ||
    combined.includes('starlight');

  const isSolid = !isPerforated && Boolean(mat.length > 0 || !isMagnesium);
  return { isMagnesium, isPerforated, isSolid };
}

export function classifyCoatingKind(
  dev: SupportedDeviceItem
): Exclude<CoatingPref, 'any'> | null {
  const raw = (dev.coating ?? '').trim().toLowerCase();
  if (!raw) return null;

  if (
    raw.includes('gloss') ||
    raw.includes('グロス') ||
    raw.includes('光沢') ||
    raw.includes('鏡面')
  ) {
    return 'glossy';
  }

  if (
    raw.includes('dry') ||
    raw.includes('textured') ||
    raw.includes('rough') ||
    raw.includes('chalk') ||
    raw.includes('pbt') ||
    raw.includes('uncoated') ||
    raw.includes('bare') ||
    raw.includes('sandblast') ||
    raw.includes('anodized') ||
    raw.includes('サラサラ') ||
    raw.includes('ドライ') ||
    raw.includes('ザラ') ||
    raw.includes('梨地') ||
    raw.includes('未塗装') ||
    raw.includes('なし')
  ) {
    return 'dry_matte';
  }

  if (
    raw.includes('rubber') ||
    raw.includes('grip') ||
    raw.includes('soft') ||
    raw.includes('smooth') ||
    raw.includes('velvet') ||
    raw.includes('ice') ||
    raw.includes('silk') ||
    raw.includes('skin') ||
    raw.includes('sticky') ||
    raw.includes('uv') ||
    raw.includes('しっとり') ||
    raw.includes('ラバー') ||
    raw.includes('グリップ') ||
    raw.includes('シルク') ||
    raw.includes('スムース')
  ) {
    return 'grippy_matte';
  }

  if (raw.includes('matte') || raw.includes('マット')) {
    return 'grippy_matte';
  }

  return null;
}

function getMaxPolling(dev: SupportedDeviceItem): number {
  return Math.max(dev.maxPollingHzWireless ?? 0, dev.maxPollingHzWired ?? 0);
}

function isLongBatteryDevice(dev: SupportedDeviceItem): boolean {
  const hrs = finitePos(dev.officialMaxHours1000Hz);
  const mah = finitePos(dev.batteryCapacityMah);
  return (hrs !== null && hrs >= 70) || (mah !== null && mah >= 400);
}

function matchesWeightRange(dev: SupportedDeviceItem, pref: WeightPref): boolean {
  if (pref === 'any') return true;
  const w = finitePos(dev.weightGrams);
  if (w === null) return false;
  if (pref === 'ultralight') return w <= 45;
  if (pref === 'light') return w >= 46 && w <= 58;
  if (pref === 'medium') return w >= 59 && w <= 75;
  return w >= 76;
}

function matchesConnectivityPref(dev: SupportedDeviceItem, pref: ConnectivityPref): boolean {
  if (pref === 'any') return true;
  const modes: ConnectivityFilterKey[] = extractConnectivityModes(dev);
  const isWireless = modes.includes('wireless') || (dev.maxPollingHzWireless ?? 0) > 0;
  if (pref === 'wireless_24g') {
    return isWireless;
  }
  if (pref === 'wireless_long_battery') {
    return isWireless && isLongBatteryDevice(dev);
  }
  if (pref === 'bluetooth_needed') {
    return modes.includes('bluetooth') || dev.supportsBluetooth === true;
  }
  return modes.includes('wired') || (dev.maxPollingHzWired ?? 0) > 0 || !isWireless;
}

function matchesShapePref(dev: SupportedDeviceItem, pref: ShapePref): boolean {
  if (pref === 'any') return true;
  const canonical = normalizeCanonicalShape(dev.shape);
  if (pref === 'symmetrical') {
    return canonical === 'symmetrical' || canonical === 'fingertip';
  }
  return canonical === 'ergonomic';
}

function matchesShellPref(dev: SupportedDeviceItem, pref: ShellPref): boolean {
  if (pref === 'any') return true;
  const kind = classifyShellKind(dev);
  if (pref === 'magnesium') return kind.isMagnesium;
  if (pref === 'perforated') return kind.isPerforated;
  return kind.isSolid;
}

function matchesSwitchPref(dev: SupportedDeviceItem, pref: SwitchTypePref): boolean {
  if (pref === 'any') return true;
  const detected = classifySwitchType(dev);
  return detected === pref;
}

function matchesButtonPref(dev: SupportedDeviceItem, pref: ButtonPref): boolean {
  if (pref === 'any') return true;
  const cnt = finitePos(dev.buttonCount);
  if (pref === 'multi_6plus') {
    return cnt !== null && cnt >= 6;
  }
  if (cnt !== null) return cnt <= 5;
  const name = dev.displayName.toLowerCase();
  const looksMulti =
    name.includes('mmo') ||
    name.includes('naga') ||
    name.includes('scimitar') ||
    name.includes('aerox 9') ||
    name.includes('g502') ||
    name.includes('g604') ||
    name.includes('basilisk');
  return !looksMulti;
}

function matchesSupportPref(dev: FinderDeviceItem, pref: SupportPref): boolean {
  if (pref === 'all') return true;
  return dev.supportLevel !== 'detect_only';
}

/**
 * Computes ideal mouse physical length range (mm) from grip style and MOUSE DECK's
 * non-overlapping hand-size standard (measured from tip of middle finger to first wrist crease):
 * - S ('small'):  <= 17.4 cm
 * - M ('medium'): 17.5–18.9 cm
 * - L ('large'):  >= 19.0 cm
 */
export function getIdealLengthBounds(
  grip: GripStyle,
  handSize: HandSize
): [number, number] | null {
  if (grip === 'any' && handSize === 'any') return null;

  if (grip === 'palm') {
    if (handSize === 'small') return [115, 121];
    if (handSize === 'medium') return [121, 127.5];
    if (handSize === 'large') return [126.5, 134];
    return [120, 129];
  }
  if (grip === 'claw') {
    if (handSize === 'small') return [112, 118.5];
    if (handSize === 'medium') return [118, 124.5];
    if (handSize === 'large') return [123, 129.5];
    return [117, 125];
  }
  if (grip === 'fingertip') {
    if (handSize === 'small') return [98, 112.5];
    if (handSize === 'medium') return [106, 117.5];
    if (handSize === 'large') return [113, 121.5];
    return [102, 117.5];
  }
  if (grip === 'hybrid') {
    if (handSize === 'small') return [113, 119.5];
    if (handSize === 'medium') return [119, 125.5];
    if (handSize === 'large') return [124, 131];
    return [118, 126];
  }

  // grip === 'any', handSize specified
  if (handSize === 'small') return [108, 118.5];
  if (handSize === 'medium') return [119, 125.5];
  return [126, 134];
}

/**
 * Only strictly operational requirements act as hard filters.
 * All physical/ergonomic preferences (shape, weight, height, width, size, reference deltas)
 * are evaluated continuously so candidates are never mechanically zeroed out.
 */
function filterByHardConstraints(
  devices: FinderDeviceItem[],
  answers: FinderAnswers,
  relaxed: Set<RelaxedConstraintKey>
): FinderDeviceItem[] {
  return devices.filter((dev) => {
    if (!relaxed.has('supportPref') && !matchesSupportPref(dev, answers.supportPref)) {
      return false;
    }
    if (
      !relaxed.has('connectivity') &&
      answers.connectivity === 'bluetooth_needed' &&
      !matchesConnectivityPref(dev, 'bluetooth_needed')
    ) {
      return false;
    }
    if (
      !relaxed.has('buttonPref') &&
      answers.buttonPref === 'multi_6plus' &&
      !matchesButtonPref(dev, 'multi_6plus')
    ) {
      return false;
    }
    return true;
  });
}

function hasHardConstraintConfigured(
  answers: FinderAnswers,
  key: RelaxedConstraintKey
): boolean {
  if (key === 'supportPref') return answers.supportPref === 'full_hid_only';
  if (key === 'connectivity') return answers.connectivity === 'bluetooth_needed';
  if (key === 'buttonPref') return answers.buttonPref === 'multi_6plus';
  return false;
}

const HARD_RELAXATION_ORDER: RelaxedConstraintKey[] = [
  'supportPref',
  'buttonPref',
  'connectivity',
];

function scoreDevice(
  dev: FinderDeviceItem,
  answers: FinderAnswers,
  referenceDevice: FinderDeviceItem | null,
  maxYear: number,
  answeredCount: number,
  relaxedCount: number
): ScoredCandidate {
  // Separate Hand/Ergonomic Fit pillar vs Feature/Spec pillar for balanced, continuous scoring
  let fitEarned = 0;
  let fitMax = 0;
  let specEarned = 0;
  let specMax = 0;
  const reasons: Array<{ key: MatchReasonTagKey; weight: number }> = [];

  const sizeKey = getObjectiveSizeKey(dev.dimensionsMm, dev.sizeClass);
  const len = finitePos(dev.dimensionsMm?.length);
  const width = finitePos(dev.dimensionsMm?.width);
  const height = finitePos(dev.dimensionsMm?.height);
  const weight = finitePos(dev.weightGrams);
  const canonicalShape = normalizeCanonicalShape(dev.shape);
  const isLhd = isLeftHandedErgoDevice(dev);
  const maxPoll = getMaxPolling(dev);
  const sensorTier = classifySensorTier(dev);
  const modes = extractConnectivityModes(dev);
  const buttonCount = finitePos(dev.buttonCount);
  const dongle8k = hasIncluded8kDongle(dev);
  const shellKind = classifyShellKind(dev);
  const longBattery = isLongBatteryDevice(dev);
  const yr = finitePos(dev.releaseYear);

  // =========================================================================
  // PILLAR A: HAND & ERGONOMIC FIT (Continuous distance scoring — no flat 100%)
  // =========================================================================

  // A1. Grip + Hand Size + Movement continuous millimeter targets
  const idealBounds = getIdealLengthBounds(answers.grip, answers.handSize);
  if (idealBounds) {
    fitMax += 30;
    let targetLen = (idealBounds[0] + idealBounds[1]) / 2;

    // Gentle movement-style target shifts
    if (answers.movementStyle === 'arm') targetLen += 1.5;
    else if (answers.movementStyle === 'wrist') targetLen -= 2.0;
    else if (answers.movementStyle === 'fingertip_micro') targetLen -= 4.0;

    let lengthPts = 9;
    if (len !== null) {
      // Exact target yields 20 pts; every mm away decays smoothly
      lengthPts = 20 * gaussianProximity(len, targetLen, 5.2);
    } else if (sizeKey) {
      const targetSize: ObjectiveSizeKey =
        answers.handSize === 'small'
          ? 's'
          : answers.handSize === 'large'
            ? 'l'
            : answers.grip === 'fingertip'
              ? 'xs'
              : 'm';
      lengthPts = sizeKey === targetSize ? 15 : 8;
    }

    // Height compatibility for grip style (continuous curve, 10 pts)
    let heightFitPts = 5;
    if (answers.grip === 'palm') {
      const targetH = answers.handSize === 'large' ? 42.5 : answers.handSize === 'small' ? 39.5 : 41.0;
      heightFitPts =
        height !== null ? 9 * gaussianProximity(height, targetH, 2.8) : 4.5;
      if (canonicalShape === 'ergonomic' && answers.handedness !== 'left') {
        heightFitPts = Math.min(10, heightFitPts + 1.0);
      }
    } else if (answers.grip === 'claw') {
      const targetH = answers.handSize === 'large' ? 39.8 : answers.handSize === 'small' ? 37.8 : 38.8;
      heightFitPts = height !== null ? 10 * gaussianProximity(height, targetH, 2.4) : 5;
    } else if (answers.grip === 'fingertip') {
      if (canonicalShape === 'fingertip') {
        heightFitPts = 10;
      } else {
        const targetH = 36.2;
        heightFitPts = height !== null ? 9.5 * gaussianProximity(height, targetH, 2.5) : 4.5;
      }
    } else if (answers.grip === 'hybrid') {
      const targetH = 39.0;
      heightFitPts = height !== null ? 10 * gaussianProximity(height, targetH, 2.5) : 5;
    } else {
      heightFitPts = 6.5;
    }

    const totalGripFit = Math.max(0, Math.min(30, lengthPts + heightFitPts));
    fitEarned += totalGripFit;
    if (totalGripFit >= 21) {
      if (answers.grip !== 'any') reasons.push({ key: 'grip_fit', weight: totalGripFit });
      if (answers.handSize !== 'any') reasons.push({ key: 'size_fit', weight: totalGripFit - 1 });
    }
  }

  // A2. Movement Style & Lift Frequency (16 pts when either answered)
  if (answers.movementStyle !== 'any' || answers.liftFrequency !== 'any') {
    fitMax += 16;
    let movePts = 0;

    if (answers.movementStyle !== 'any') {
      if (answers.movementStyle === 'arm') {
        // Arm aimers benefit from low-to-medium weight and stable balanced length
        const wScore = weight !== null ? gaussianProximity(weight, 52, 14) : 0.55;
        const lScore = len !== null ? gaussianProximity(len, 123, 8) : 0.55;
        movePts += wScore * 5 + lScore * 4;
      } else if (answers.movementStyle === 'wrist') {
        const wScore = weight !== null ? gaussianProximity(weight, 48, 12) : 0.55;
        const lScore = len !== null ? gaussianProximity(len, 118, 6.5) : 0.55;
        movePts += wScore * 4.5 + lScore * 4.5;
      } else if (answers.movementStyle === 'fingertip_micro') {
        const wScore = weight !== null ? gaussianProximity(weight, 40, 11) : 0.5;
        const lScore = len !== null ? gaussianProximity(len, 112, 7.5) : 0.5;
        movePts += wScore * 5 + lScore * 4;
      }
    } else {
      movePts += 5;
    }

    if (answers.liftFrequency !== 'any') {
      if (answers.liftFrequency === 'high') {
        if (weight !== null) {
          movePts += weight <= 45 ? 7 : weight <= 55 ? 5.8 : weight <= 65 ? 3.2 : 0.8;
        } else {
          movePts += 3;
        }
      } else if (answers.liftFrequency === 'medium') {
        if (weight !== null) {
          movePts += 7 * gaussianProximity(weight, 54, 15);
        } else {
          movePts += 4;
        }
      } else if (answers.liftFrequency === 'low') {
        if (weight !== null) {
          movePts += 7 * gaussianProximity(weight, 62, 18);
        } else {
          movePts += 4.5;
        }
      }
    } else {
      movePts += 4.5;
    }

    fitEarned += Math.min(16, movePts);
  }

  // A3. Handedness & Shape Compatibility
  if (answers.handedness !== 'any') {
    fitMax += 18;
    if (answers.handedness === 'left') {
      if (isLhd) {
        fitEarned += 18;
        reasons.push({ key: 'shape_fit', weight: 19 });
      } else if (canonicalShape === 'symmetrical' || canonicalShape === 'fingertip') {
        fitEarned += 16.5;
        reasons.push({ key: 'shape_fit', weight: 17 });
      } else {
        // Right-handed ergo is strongly penalized for left-handed users
        fitEarned += 1;
      }
    } else if (answers.handedness === 'right') {
      if (isLhd) {
        fitEarned += 1;
      } else {
        fitEarned += 17;
      }
    }
  }

  if (answers.shape !== 'any') {
    fitMax += 16;
    if (answers.handedness === 'left' && answers.shape === 'ergonomic') {
      if (isLhd) {
        fitEarned += 16;
        reasons.push({ key: 'shape_fit', weight: 18 });
      } else if (canonicalShape === 'symmetrical') {
        fitEarned += 10;
      } else {
        fitEarned += 2;
      }
    } else if (matchesShapePref(dev, answers.shape)) {
      fitEarned += isLhd && answers.handedness !== 'left' ? 4 : 16;
      reasons.push({ key: 'shape_fit', weight: 17 });
    } else {
      fitEarned += 3.5;
    }
  }

  // A4. Weight Preference (Continuous Gaussian around band center)
  if (answers.weight !== 'any') {
    fitMax += 16;
    const targetWeight =
      answers.weight === 'ultralight'
        ? 41
        : answers.weight === 'light'
          ? 52
          : answers.weight === 'medium'
            ? 66
            : 86;
    const sigmaW =
      answers.weight === 'ultralight'
        ? 7.5
        : answers.weight === 'light'
          ? 8.5
          : answers.weight === 'medium'
            ? 10
            : 14;

    if (weight !== null) {
      const inBand = matchesWeightRange(dev, answers.weight);
      const prox = gaussianProximity(weight, targetWeight, sigmaW);
      const pts = inBand ? 12 + prox * 4 : Math.max(0, prox * 11.5);
      fitEarned += pts;
      if (inBand) {
        reasons.push({ key: 'weight_fit', weight: 16 });
      }
    } else {
      fitEarned += 4;
    }
  }

  // A5. Height Preference (Deep — continuous)
  if (answers.heightPref !== 'any') {
    fitMax += 12;
    const targetH =
      answers.heightPref === 'high' ? 42.0 : answers.heightPref === 'medium' ? 38.7 : 35.8;
    if (height !== null) {
      const pts = 12 * gaussianProximity(height, targetH, 2.3);
      fitEarned += pts;
      if (pts >= 9.2) reasons.push({ key: 'height_fit', weight: 14 });
    } else {
      fitEarned += 3.5;
    }
  }

  // A6. Width Preference (Deep — continuous)
  if (answers.widthPref !== 'any') {
    fitMax += 12;
    const targetW =
      answers.widthPref === 'narrow' ? 59.5 : answers.widthPref === 'medium' ? 63.5 : 67.5;
    if (width !== null) {
      const pts = 12 * gaussianProximity(width, targetW, 2.4);
      fitEarned += pts;
      if (pts >= 9.2) reasons.push({ key: 'width_fit', weight: 14 });
    } else {
      fitEarned += 3.5;
    }
  }

  // A7. Objective Size Class Preference (Extra — soft continuous bonus)
  if (answers.sizeClasses.length > 0) {
    fitMax += 12;
    if (sizeKey && answers.sizeClasses.includes(sizeKey)) {
      fitEarned += 12;
      reasons.push({ key: 'size_fit', weight: 15 });
    } else {
      fitEarned += 2.5;
    }
  }

  // A8. Reference Mouse + Multi-Select Pain Points (Relative Delta Scoring!)
  if (answers.referenceChanges.length > 0 || referenceDevice) {
    const changes = answers.referenceChanges;
    const refLen = finitePos(referenceDevice?.dimensionsMm?.length);
    const refWidth = finitePos(referenceDevice?.dimensionsMm?.width);
    const refHeight = finitePos(referenceDevice?.dimensionsMm?.height);
    const refWeight = finitePos(referenceDevice?.weightGrams);
    const refButtons = finitePos(referenceDevice?.buttonCount);
    const isSameAsRef = Boolean(referenceDevice && dev.id === referenceDevice.id);

    const activeGoals =
      changes.length > 0 ? changes : (['keep_similar'] as ReferenceChangePref[]);

    const perGoalWeight = Math.min(12, Math.max(6, 24 / activeGoals.length));
    fitMax += perGoalWeight * activeGoals.length;

    let goalTotal = 0;
    for (const goal of activeGoals) {
      let gRatio = 0.5;

      switch (goal) {
        case 'lighter': {
          if (weight !== null && refWeight !== null) {
            const delta = refWeight - weight; // positive = lighter than ref
            if (delta >= 12) gRatio = 1.0;
            else if (delta >= 4) gRatio = 0.72 + ((delta - 4) / 8) * 0.28;
            else if (delta > 0) gRatio = 0.52 + (delta / 4) * 0.2;
            else gRatio = Math.max(0.05, 0.35 + delta * 0.03);
          } else if (weight !== null) {
            gRatio = weight <= 46 ? 1.0 : weight <= 55 ? 0.78 : Math.max(0.1, 1 - (weight - 46) / 40);
          }
          break;
        }
        case 'heavier_stable': {
          if (weight !== null && refWeight !== null) {
            const delta = weight - refWeight; // positive = heavier than ref
            if (delta >= 8 && delta <= 28) gRatio = 1.0;
            else if (delta > 28) gRatio = Math.max(0.6, 1 - (delta - 28) / 40);
            else if (delta >= 2) gRatio = 0.65 + ((delta - 2) / 6) * 0.35;
            else gRatio = Math.max(0.08, 0.38 + delta * 0.03);
          } else if (weight !== null) {
            gRatio = gaussianProximity(weight, 72, 16);
          }
          break;
        }
        case 'smaller': {
          if (len !== null && refLen !== null) {
            const dLen = refLen - len; // positive = shorter
            const dWidth = width !== null && refWidth !== null ? refWidth - width : dLen * 0.4;
            const combinedShrink = dLen * 0.7 + dWidth * 0.6;
            if (combinedShrink >= 4 && combinedShrink <= 12) gRatio = 1.0;
            else if (combinedShrink > 12) gRatio = Math.max(0.55, 1 - (combinedShrink - 12) / 14);
            else if (combinedShrink > 0.5) gRatio = 0.55 + (combinedShrink / 4) * 0.45;
            else gRatio = Math.max(0.08, 0.35 + combinedShrink * 0.05);
          } else if (len !== null) {
            gRatio = gaussianProximity(len, 115, 6.5);
          }
          break;
        }
        case 'larger': {
          if (len !== null && refLen !== null) {
            const dLen = len - refLen; // positive = longer
            const dWidth = width !== null && refWidth !== null ? width - refWidth : dLen * 0.4;
            const combinedGrow = dLen * 0.7 + dWidth * 0.6;
            if (combinedGrow >= 4 && combinedGrow <= 12) gRatio = 1.0;
            else if (combinedGrow > 12) gRatio = Math.max(0.6, 1 - (combinedGrow - 12) / 14);
            else if (combinedGrow > 0.5) gRatio = 0.55 + (combinedGrow / 4) * 0.45;
            else gRatio = Math.max(0.08, 0.35 + combinedGrow * 0.05);
          } else if (len !== null) {
            gRatio = gaussianProximity(len, 127, 6.5);
          }
          break;
        }
        case 'more_palm_contact': {
          if (height !== null && refHeight !== null) {
            const dH = height - refHeight;
            if (dH >= 1.5 && dH <= 6) gRatio = 1.0;
            else if (dH > 6) gRatio = 0.8;
            else if (dH > 0) gRatio = 0.62 + (dH / 1.5) * 0.38;
            else gRatio = Math.max(0.1, 0.4 + dH * 0.09);
          } else if (height !== null) {
            gRatio = gaussianProximity(height, 41.5, 2.8);
          }
          break;
        }
        case 'less_palm_contact': {
          if (height !== null && refHeight !== null) {
            const dH = refHeight - height;
            if (dH >= 1.5 && dH <= 6) gRatio = 1.0;
            else if (dH > 6) gRatio = 0.85;
            else if (dH > 0) gRatio = 0.62 + (dH / 1.5) * 0.38;
            else gRatio = Math.max(0.1, 0.4 + dH * 0.09);
          } else if (height !== null) {
            gRatio = gaussianProximity(height, 36.5, 2.6);
          }
          break;
        }
        case 'longer_fingers': {
          // Fingers hang off front -> needs noticeably longer length
          if (len !== null && refLen !== null) {
            const dLen = len - refLen;
            if (dLen >= 3 && dLen <= 11) gRatio = 1.0;
            else if (dLen > 11) gRatio = 0.72;
            else if (dLen > 0.5) gRatio = 0.6 + (dLen / 3) * 0.4;
            else gRatio = Math.max(0.08, 0.35 + dLen * 0.06);
          } else if (len !== null) {
            gRatio = gaussianProximity(len, 127.5, 6);
          }
          break;
        }
        case 'more_finger_room': {
          // Fingers feel cramped -> needs slightly wider grip width or gently longer body
          if (width !== null && refWidth !== null) {
            const dW = width - refWidth;
            const dL = len !== null && refLen !== null ? len - refLen : 0;
            const roomGain = dW * 0.75 + Math.max(0, dL) * 0.3;
            if (roomGain >= 1.8 && roomGain <= 7) gRatio = 1.0;
            else if (roomGain > 7) gRatio = 0.72;
            else if (roomGain > 0.2) gRatio = 0.58 + (roomGain / 1.8) * 0.42;
            else gRatio = Math.max(0.1, 0.36 + roomGain * 0.08);
          } else if (width !== null) {
            gRatio = gaussianProximity(width, 65.5, 2.8);
          }
          break;
        }
        case 'side_button_issue': {
          // Standard clean 5-button layout & slightly different grip width/profile helps reduce misclicks
          const cleanButtons = matchesButtonPref(dev, 'standard_5');
          if (refButtons !== null && refButtons >= 7) {
            gRatio = cleanButtons ? 0.96 : 0.35;
          } else {
            gRatio = cleanButtons ? 0.86 : 0.45;
            if (width !== null && refWidth !== null && Math.abs(width - refWidth) >= 1.2) {
              gRatio = Math.min(1.0, gRatio + 0.12);
            }
          }
          break;
        }
        case 'keep_similar': {
          if (refLen !== null && len !== null) {
            const lSim = gaussianProximity(len, refLen, 3.2);
            const wSim =
              refWidth !== null && width !== null ? gaussianProximity(width, refWidth, 2.2) : 0.75;
            const hSim =
              refHeight !== null && height !== null
                ? gaussianProximity(height, refHeight, 1.8)
                : 0.75;
            gRatio = lSim * 0.45 + wSim * 0.3 + hSim * 0.25;
            if (isSameAsRef) {
              // User wants an *alternative* model with similar size
              gRatio *= 0.45;
            }
          } else {
            gRatio = 0.7;
          }
          break;
        }
      }

      goalTotal += gRatio * perGoalWeight;
    }

    // Penalize exact same mouse when user explicitly asked to change something
    if (isSameAsRef && !activeGoals.includes('keep_similar')) {
      goalTotal *= 0.2;
    }

    fitEarned += goalTotal;
  }

  // =========================================================================
  // PILLAR B: FEATURES & SPECIFICATIONS ALIGNMENT
  // =========================================================================

  // B1. Use Case Alignment (20 pts)
  if (answers.useCase !== 'any') {
    specMax += 20;
    let ucPts = 0;

    if (answers.useCase === 'fps_competitive') {
      if (weight !== null) ucPts += 6 * gaussianProximity(weight, 47, 14);
      if (matchesButtonPref(dev, 'standard_5')) ucPts += 3;
      else if (buttonCount !== null && buttonCount >= 8) ucPts -= 3;

      if (maxPoll >= 8000) ucPts += 4.5;
      else if (maxPoll >= 4000) ucPts += 3.5;
      else if (maxPoll >= 1000) ucPts += 1.5;

      if (sensorTier === 'flagship') ucPts += 5.5;
      else if (sensorTier === 'high_end') ucPts += 4.2;
      else ucPts -= 8;

      if (modes.includes('wireless') || (dev.maxPollingHzWireless ?? 0) > 0) {
        ucPts += 1.5;
      }
    } else if (answers.useCase === 'mmo_work') {
      if (buttonCount !== null && buttonCount >= 8) ucPts += 15;
      else if (buttonCount !== null && buttonCount >= 6) ucPts += 12.5;
      else ucPts += 3;

      if (modes.includes('bluetooth') || dev.supportsBluetooth) ucPts += 2.5;
      if (longBattery) ucPts += 2.5;
    } else if (answers.useCase === 'office_portable') {
      if (modes.includes('bluetooth') || dev.supportsBluetooth) ucPts += 9.5;
      if (shellKind.isSolid) ucPts += 4;
      if (longBattery) ucPts += 4;
      if (len !== null) ucPts += 2.5 * gaussianProximity(len, 116, 8);
    } else if (answers.useCase === 'all_round') {
      if (yr !== null && yr >= maxYear - 2) ucPts += 5.5;
      if (weight !== null) ucPts += 6 * gaussianProximity(weight, 56, 15);
      if (longBattery) ucPts += 4;
      if (sensorTier === 'flagship') ucPts += 4.5;
      else if (sensorTier === 'high_end') ucPts += 3.8;
    }

    const clampedUc = Math.max(0, Math.min(20, ucPts));
    specEarned += clampedUc;
    if (clampedUc >= 13.5) {
      reasons.push({ key: 'use_case_fit', weight: clampedUc + 2 });
    }
  }

  // B2. Sensor Performance Tier (18 pts)
  if (answers.performanceTier === 'flagship') {
    specMax += 18;
    if (sensorTier === 'flagship') {
      specEarned += 13.5;
      reasons.push({ key: 'flagship_sensor', weight: 21 });
    } else if (sensorTier === 'high_end') {
      specEarned += 7.5;
    } else {
      specEarned += 1;
    }
    if (maxPoll >= 8000) {
      specEarned += 2.5;
      reasons.push({ key: 'flagship_polling', weight: 15 });
    } else if (maxPoll >= 4000) {
      specEarned += 1.5;
    }
    if (dongle8k) {
      specEarned += 2;
    }
  } else if (answers.performanceTier === 'high_end') {
    specMax += 16;
    if (sensorTier === 'flagship') {
      specEarned += 16;
      reasons.push({ key: 'flagship_sensor', weight: 17 });
    } else if (sensorTier === 'high_end') {
      specEarned += 14.5;
    } else {
      specEarned += 4;
    }
  }

  // B3. Connectivity & Battery (14 pts)
  if (answers.connectivity !== 'any') {
    specMax += 14;
    if (matchesConnectivityPref(dev, answers.connectivity)) {
      specEarned += 14;
      reasons.push({
        key: answers.connectivity === 'wireless_long_battery' ? 'long_battery' : 'connectivity_fit',
        weight: 15,
      });
    } else if (answers.connectivity === 'wireless_long_battery' && modes.includes('wireless')) {
      specEarned += 6.5;
    } else {
      specEarned += 2;
    }
  }

  // B4. Polling Rate & 8K Dongle Included Priority (14 pts)
  if (answers.minPolling !== 'any') {
    specMax += 14;
    const reqHz = Number(answers.minPolling);
    if (maxPoll >= reqHz) {
      if (answers.minPolling === '8000') {
        specEarned += dongle8k ? 14 : 11.2;
      } else {
        specEarned += 14;
      }
      reasons.push({ key: 'flagship_polling', weight: 15 });
    } else if (answers.minPolling === '8000' && maxPoll >= 4000) {
      specEarned += 7.5;
    } else if (maxPoll >= 1000) {
      specEarned += 3;
    }
  }

  // B5. Switch Type (10 pts)
  if (answers.switchType !== 'any') {
    specMax += 10;
    if (matchesSwitchPref(dev, answers.switchType)) {
      specEarned += 10;
      reasons.push({ key: 'switch_fit', weight: 13 });
    } else {
      specEarned += 2.5;
    }
  }

  // B6. Button Count (12 pts)
  if (answers.buttonPref !== 'any') {
    specMax += 12;
    if (matchesButtonPref(dev, answers.buttonPref)) {
      specEarned += 12;
      reasons.push({ key: 'button_fit', weight: 14 });
    } else {
      specEarned += 2;
    }
  }

  // B7. Shell Material & Design (10 pts — Deep)
  if (answers.shell !== 'any') {
    specMax += 10;
    if (matchesShellPref(dev, answers.shell)) {
      specEarned += 10;
      reasons.push({ key: 'shell_fit', weight: 12 });
    } else {
      specEarned += 2.5;
    }
  }

  // B8. Surface Coating (10 pts — Deep)
  if (answers.coatingPref !== 'any') {
    specMax += 10;
    const coatingKind = classifyCoatingKind(dev);
    if (coatingKind === answers.coatingPref) {
      specEarned += 10;
      reasons.push({ key: 'coating_fit', weight: 12 });
    } else if (coatingKind === null) {
      specEarned += 5;
    } else {
      specEarned += 2.2;
    }
  }

  // B9. App Full Control Support (10 pts — Extra)
  if (answers.supportPref === 'full_hid_only') {
    specMax += 10;
    if (matchesSupportPref(dev, 'full_hid_only')) {
      specEarned += 10;
      reasons.push({ key: 'full_hid_support', weight: 13 });
    }
  }

  // Combine Hand-Fit Pillar (58%) & Feature/Spec Pillar (42%)
  const hasFit = fitMax > 0;
  const hasSpec = specMax > 0;
  const fitRatio = hasFit ? clamp01(fitEarned / fitMax) : 0;
  const specRatio = hasSpec ? clamp01(specEarned / specMax) : 0;

  let combinedRatio = 0;
  if (hasFit && hasSpec) {
    combinedRatio = fitRatio * 0.58 + specRatio * 0.42;
  } else if (hasFit) {
    combinedRatio = fitRatio;
  } else if (hasSpec) {
    combinedRatio = specRatio;
  }

  // Quality & data completeness tie-breaker (ordering precision + subtle realism)
  let tieBreakQuality = 0;
  if (sensorTier === 'flagship') tieBreakQuality += 4.2;
  else if (sensorTier === 'high_end') tieBreakQuality += 2.8;
  else tieBreakQuality += 0.5;

  if (yr !== null) {
    const age = Math.max(0, maxYear - yr);
    if (age === 0) tieBreakQuality += 3.2;
    else if (age === 1) tieBreakQuality += 2.6;
    else if (age === 2) tieBreakQuality += 1.6;
    else if (age === 3) tieBreakQuality += 0.8;
  }

  if (maxPoll >= 8000) tieBreakQuality += 1.4;
  else if (maxPoll >= 4000) tieBreakQuality += 0.9;

  tieBreakQuality +=
    (dev.imageUrl ? 0.9 : 0) +
    (dev.dimensionsMm ? 0.8 : 0) +
    (dev.weightGrams ? 0.5 : 0) +
    (dev.sensor ? 0.3 : 0);

  // Calibrated match percentage: gentle power curve avoids clumping everyone at 99%
  let displayScore: number | null = null;
  if (answeredCount >= 2 && (hasFit || hasSpec)) {
    const cap = getScoreCapByAnsweredCount(answeredCount);
    const shaped = Math.pow(combinedRatio, 1.08);
    const relaxationPenalty = relaxedCount * 6;
    const rawPct = Math.round(shaped * cap) - relaxationPenalty;
    displayScore = Math.max(18, Math.min(cap, rawPct));
  }

  const seenReasons = new Set<MatchReasonTagKey>();
  const reasonKeys = reasons
    .sort((a, b) => b.weight - a.weight)
    .filter((r) => {
      if (seenReasons.has(r.key)) return false;
      seenReasons.add(r.key);
      return true;
    })
    .slice(0, 4)
    .map((r) => r.key);

  const rawScore = combinedRatio * 100 + tieBreakQuality * 0.72;

  return {
    device: dev,
    score: displayScore,
    rawScore,
    fitRatio,
    specRatio,
    reasonKeys,
    sizeKey,
    sensorTier,
  };
}

/**
 * Evaluates all catalog devices against Finder answers using soft continuous distance scoring,
 * two-pillar (Hand Fit + Spec Alignment) balance, graceful relaxation for strict operational
 * constraints only, gentle brand diversity, and clean rank separation (no flat 99% spam).
 */
export function evaluateFinderMatches(
  devices: FinderDeviceItem[],
  answers: FinderAnswers
): FinderEvaluationResult {
  const answeredCount = countAnsweredConditions(answers);

  if (devices.length === 0) {
    return {
      candidates: [],
      strictMatchCount: 0,
      relaxedConstraints: [],
      answeredCount,
    };
  }

  let maxYear = 0;
  for (const dev of devices) {
    const yr = finitePos(dev.releaseYear);
    if (yr !== null && yr > maxYear) maxYear = yr;
  }
  if (maxYear <= 0) maxYear = new Date().getFullYear();

  const referenceDevice = answers.referenceMouseId
    ? devices.find((d) => d.id === answers.referenceMouseId) ?? null
    : null;

  const relaxedSet = new Set<RelaxedConstraintKey>();
  const relaxedOrder: RelaxedConstraintKey[] = [];

  let matchedPool = filterByHardConstraints(devices, answers, relaxedSet);
  const strictMatchCount = matchedPool.length;

  if (matchedPool.length === 0) {
    for (const key of HARD_RELAXATION_ORDER) {
      if (!hasHardConstraintConfigured(answers, key)) continue;
      relaxedSet.add(key);
      relaxedOrder.push(key);
      matchedPool = filterByHardConstraints(devices, answers, relaxedSet);
      if (matchedPool.length > 0) break;
    }
    if (matchedPool.length === 0) {
      matchedPool = devices;
    }
  }

  const relaxedCount = relaxedOrder.length;
  const scored = matchedPool.map((dev) =>
    scoreDevice(dev, answers, referenceDevice, maxYear, answeredCount, relaxedCount)
  );
  scored.sort(
    (a, b) =>
      b.rawScore - a.rawScore ||
      (b.score ?? 0) - (a.score ?? 0) ||
      a.device.displayName.localeCompare(b.device.displayName)
  );

  // Light brand diversity re-ordering among closely scored top picks
  const remaining = [...scored];
  const diversified: ScoredCandidate[] = [];
  const recentBrands: string[] = [];
  const WINDOW = 8;

  while (remaining.length > 0) {
    const limit = Math.min(WINDOW, remaining.length);
    let bestIdx = 0;
    let bestEff = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < limit; i += 1) {
      const cand = remaining[i];
      const bKey = cand.device.brand.trim().toLowerCase();
      let penalty = 0;
      const n = recentBrands.length;
      if (n >= 1 && recentBrands[n - 1] === bKey) {
        penalty += 3.0;
      } else if (n >= 2 && recentBrands[n - 2] === bKey) {
        penalty += 1.2;
      }
      const eff = cand.rawScore - penalty;
      if (eff > bestEff) {
        bestEff = eff;
        bestIdx = i;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    diversified.push(picked);
    recentBrands.push(picked.device.brand.trim().toLowerCase());
  }

  // Gentle rank separation so top picks never display an artificial wall of identical % scores
  if (answeredCount >= 2 && diversified.length > 1) {
    let prevScore = diversified[0].score;
    for (let i = 1; i < Math.min(diversified.length, 16); i += 1) {
      const cur = diversified[i];
      if (cur.score === null || prevScore === null) continue;
      if (cur.score >= prevScore) {
        const gap = diversified[i - 1].rawScore - cur.rawScore;
        const drop = gap >= 2.2 ? 2 : 1;
        cur.score = Math.max(18, prevScore - drop);
      }
      prevScore = cur.score;
    }
  }

  return {
    candidates: diversified,
    strictMatchCount,
    relaxedConstraints: relaxedOrder,
    answeredCount,
  };
}

/**
 * Generates a natural, user-centric 1-sentence recommendation explanation grounded in real
 * hardware specs, reference-mouse deltas, and the user's grip/movement answers.
 */
export function buildRecommendationSentence(
  candidate: ScoredCandidate,
  answers: FinderAnswers,
  referenceDevice: FinderDeviceItem | null,
  lang: 'ja' | 'en'
): string {
  const dev = candidate.device;
  const len = finitePos(dev.dimensionsMm?.length);
  const width = finitePos(dev.dimensionsMm?.width);
  const height = finitePos(dev.dimensionsMm?.height);
  const weight = finitePos(dev.weightGrams);
  const canonicalShape = normalizeCanonicalShape(dev.shape);
  const isLhd = isLeftHandedErgoDevice(dev);

  const shapeLabelJa = isLhd
    ? '左手用エルゴ'
    : canonicalShape === 'ergonomic'
      ? 'エルゴノミクス'
      : canonicalShape === 'fingertip'
        ? 'つまみ持ち特化'
        : '左右対称';

  const shapeLabelEn = isLhd
    ? 'left-handed ergonomic'
    : canonicalShape === 'ergonomic'
      ? 'ergonomic'
      : canonicalShape === 'fingertip'
        ? 'fingertip-focused'
        : 'symmetrical';

  const gripLabelJa: Record<Exclude<GripStyle, 'any'>, string> = {
    palm: 'かぶせ持ち',
    claw: 'つかみ持ち',
    fingertip: 'つまみ持ち',
    hybrid: 'ハイブリッド持ち',
  };

  const gripLabelEn: Record<Exclude<GripStyle, 'any'>, string> = {
    palm: 'palm grip',
    claw: 'claw grip',
    fingertip: 'fingertip grip',
    hybrid: 'hybrid grip',
  };

  // 1. Reference-mouse relative comparison lead-in (highest priority when available)
  if (referenceDevice && referenceDevice.id !== dev.id) {
    const refLen = finitePos(referenceDevice.dimensionsMm?.length);
    const refHeight = finitePos(referenceDevice.dimensionsMm?.height);
    const refWeight = finitePos(referenceDevice.weightGrams);
    const refWidth = finitePos(referenceDevice.dimensionsMm?.width);

    const diffPartsJa: string[] = [];
    const diffPartsEn: string[] = [];

    if (len !== null && refLen !== null) {
      const dLen = Math.round(len - refLen);
      if (dLen <= -2) {
        diffPartsJa.push(`全長が約 ${Math.abs(dLen)}mm 短く`);
        diffPartsEn.push(`about ${Math.abs(dLen)} mm shorter`);
      } else if (dLen >= 2) {
        diffPartsJa.push(`全長が約 ${dLen}mm 長く`);
        diffPartsEn.push(`about ${dLen} mm longer`);
      }
    }

    if (weight !== null && refWeight !== null) {
      const dW = Math.round(weight - refWeight);
      if (dW <= -3) {
        diffPartsJa.push(`約 ${Math.abs(dW)}g 軽い`);
        diffPartsEn.push(`about ${Math.abs(dW)}g lighter`);
      } else if (dW >= 4 && answers.referenceChanges.includes('heavier_stable')) {
        diffPartsJa.push(`約 ${dW}g どっしりした`);
        diffPartsEn.push(`about ${dW}g heavier for stability`);
      }
    }

    if (
      height !== null &&
      refHeight !== null &&
      (answers.referenceChanges.includes('more_palm_contact') ||
        answers.referenceChanges.includes('less_palm_contact'))
    ) {
      const dH = Number((height - refHeight).toFixed(1));
      if (dH >= 1 && answers.referenceChanges.includes('more_palm_contact')) {
        diffPartsJa.push(`高さが ${dH}mm あり手のひらに当たりやすい`);
        diffPartsEn.push(`${dH} mm taller for fuller palm contact`);
      } else if (dH <= -1 && answers.referenceChanges.includes('less_palm_contact')) {
        diffPartsJa.push(`高さが ${Math.abs(dH)}mm 低く手のひらが干渉しにくい`);
        diffPartsEn.push(`${Math.abs(dH)} mm lower for freer palm clearance`);
      }
    }

    if (
      width !== null &&
      refWidth !== null &&
      answers.referenceChanges.includes('more_finger_room') &&
      width - refWidth >= 1
    ) {
      const dWidth = Number((width - refWidth).toFixed(1));
      diffPartsJa.push(`幅に ${dWidth}mm 余裕がある`);
      diffPartsEn.push(`${dWidth} mm wider for extra finger room`);
    }

    if (answers.referenceChanges.includes('keep_similar') && len !== null) {
      if (lang === 'ja') {
        const wtText = weight !== null ? `${weight}g の` : '';
        return `今のマウスに近いサイズ感（全長 ${len}mm）のまま、${wtText}${shapeLabelJa}モデルへ自然に乗り換えられます。`;
      }
      const wtText = weight !== null ? `${weight}g ` : '';
      return `Keeps a familiar ${len} mm footprint close to your current mouse while offering a ${wtText}${shapeLabelEn} feel.`;
    }

    if (diffPartsJa.length > 0) {
      const selectedDiffJa = diffPartsJa.slice(0, 2).join('');
      const selectedDiffEn = diffPartsEn.slice(0, 2).join(' and ');

      if (lang === 'ja') {
        const ending =
          answers.grip !== 'any'
            ? `${gripLabelJa[answers.grip]}に合います。`
            : answers.liftFrequency === 'high'
              ? '持ち上げ動作も軽快にこなせます。'
              : '今の不満を解消しやすい 1 台です。';
        return `今のマウスより${selectedDiffJa}${shapeLabelJa}モデルで、${ending}`;
      }

      const endingEn =
        answers.grip !== 'any'
          ? `well suited for ${gripLabelEn[answers.grip]}.`
          : answers.liftFrequency === 'high'
            ? 'effortless to lift and reposition.'
            : 'directly addressing what you want to improve.';
      return `It is ${selectedDiffEn} than your current mouse in a ${shapeLabelEn} shape, ${endingEn}`;
    }
  }

  // 2. General natural 1-sentence reason grounded in handedness, grip, movement, and specs
  if (lang === 'ja') {
    const leadParts: string[] = [];

    if (answers.handedness === 'left') {
      leadParts.push(
        isLhd ? '左手専用エルゴ形状の' : '左手でも違和感なく握れる左右対称の'
      );
    } else if (len !== null && answers.handSize !== 'any') {
      const handLabel =
        answers.handSize === 'small'
          ? '小さめの手'
          : answers.handSize === 'large'
            ? '大きめの手'
            : '標準サイズの手';
      leadParts.push(`${handLabel}に収まりやすい全長 ${len}mm の${shapeLabelJa}`);
    } else {
      leadParts.push(
        weight !== null ? `${weight}g の${shapeLabelJa}` : `${shapeLabelJa}の`
      );
    }

    const tailParts: string[] = [];
    if (answers.grip !== 'any') {
      tailParts.push(`${gripLabelJa[answers.grip]}になじみやすく`);
    }
    if (answers.movementStyle === 'arm') {
      tailParts.push('腕メインの大きな操作でも安定します');
    } else if (answers.movementStyle === 'wrist') {
      tailParts.push('手首中心の細かいエイムに合わせやすい 1 台です');
    } else if (answers.movementStyle === 'fingertip_micro') {
      tailParts.push('指先での細かな微調整がしやすいバランスです');
    } else if (answers.liftFrequency === 'high' && weight !== null && weight <= 55) {
      tailParts.push(`${weight}g と軽く頻繁な持ち上げでも負担になりにくいモデルです`);
    } else if (answers.useCase === 'fps_competitive') {
      tailParts.push(
        weight !== null
          ? `${weight}g の軽快な操作感で競技 FPS に向いています`
          : '反応速度と操作のキレで競技 FPS に向いています'
      );
    } else if (answers.useCase === 'mmo_work') {
      tailParts.push('多ボタン操作や作業用途でも扱いやすい構成です');
    } else if (answers.useCase === 'office_portable') {
      tailParts.push('普段使いや持ち運びにも取り回しやすいモデルです');
    } else if (weight !== null) {
      tailParts.push(`${weight}g の扱いやすい重量バランスが魅力です`);
    } else {
      tailParts.push('クセが少なく幅広いプレイスタイルに合わせやすい 1 台です');
    }

    const lead = leadParts.join('');
    const connector = lead.endsWith('の') ? 'モデルで、' : 'モデルで、';
    const cleanLead = lead.endsWith('の') ? lead.slice(0, -1) : lead;
    const tail = tailParts.join('、');
    return `${cleanLead}${connector}${tail}。`.replace(/。。$/, '。');
  }

  // English natural 1-sentence reason
  const enSpecs: string[] = [];
  if (weight !== null) enSpecs.push(`${weight}g`);
  if (len !== null) enSpecs.push(`${len} mm`);
  const specPrefix = enSpecs.length > 0 ? `${enSpecs.join(', ')} ` : '';

  if (answers.handedness === 'left') {
    const leftLead = isLhd
      ? `A dedicated ${specPrefix}left-handed ergonomic mouse`
      : `A ${specPrefix}symmetrical mouse comfortable in the left hand`;
    const leftTail =
      answers.grip !== 'any'
        ? `that pairs naturally with ${gripLabelEn[answers.grip]}.`
        : 'built for balanced everyday and gaming control.';
    return `${leftLead} ${leftTail}`;
  }

  const gripPhrase =
    answers.grip !== 'any' ? `for ${gripLabelEn[answers.grip]}` : 'with balanced ergonomics';

  if (answers.movementStyle === 'arm') {
    return `A ${specPrefix}${shapeLabelEn} model ${gripPhrase} that stays steady during wide arm sweeps.`;
  }
  if (answers.movementStyle === 'wrist') {
    return `A nimble ${specPrefix}${shapeLabelEn} model ${gripPhrase}, easy to control with wrist-driven aim.`;
  }
  if (answers.movementStyle === 'fingertip_micro') {
    return `A ${specPrefix}${shapeLabelEn} shape ${gripPhrase} designed for agile fingertip micro-adjustments.`;
  }
  if (answers.liftFrequency === 'high' && weight !== null && weight <= 55) {
    return `A lightweight ${specPrefix}${shapeLabelEn} mouse ${gripPhrase} that stays effortless to lift repeatedly.`;
  }
  if (answers.useCase === 'fps_competitive') {
    return `A ${specPrefix}${shapeLabelEn} mouse ${gripPhrase}, tuned for fast, responsive competitive FPS play.`;
  }
  if (answers.useCase === 'mmo_work') {
    return `A ${specPrefix}${shapeLabelEn} model ${gripPhrase} with practical controls for MMO and daily work.`;
  }
  if (answers.useCase === 'office_portable') {
    return `A clean ${specPrefix}${shapeLabelEn} mouse ${gripPhrase} that transitions smoothly between work and travel.`;
  }

  return `A well-balanced ${specPrefix}${shapeLabelEn} model ${gripPhrase} that fits your preferences cleanly.`;
}

const SIZE_ORDER: ObjectiveSizeKey[] = ['xs', 's', 'm', 'l'];

/**
 * Picks up to 3 alternative recommendations ("You Might Also Like") with distinct angles:
 * 1. Similar shape/length from a different brand
 * 2. Meaningfully lighter alternative
 * 3. One size step up/down with similar shape
 */
export function buildSubRecommendations(
  allDevices: FinderDeviceItem[],
  primaryCandidate: ScoredCandidate | null,
  excludedIds: Set<string>,
  allScored: ScoredCandidate[]
): SubRecommendationItem[] {
  if (!primaryCandidate || allDevices.length === 0) return [];

  const base = primaryCandidate.device;
  const baseBrand = base.brand.trim().toLowerCase();
  const baseShape = normalizeCanonicalShape(base.shape);
  const baseLen = finitePos(base.dimensionsMm?.length);
  const baseWeight = finitePos(base.weightGrams);
  const baseSizeKey = primaryCandidate.sizeKey;

  const pickedIds = new Set<string>(excludedIds);
  pickedIds.add(base.id);
  const results: SubRecommendationItem[] = [];

  const availablePool = allDevices.filter((d) => !pickedIds.has(d.id));

  // Angle 1: Similar shape & length from a different brand (prefer flagship/high_end)
  const altBrand = availablePool
    .filter((d) => {
      if (d.brand.trim().toLowerCase() === baseBrand) return false;
      if (baseShape && normalizeCanonicalShape(d.shape) !== baseShape) return false;
      const dLen = finitePos(d.dimensionsMm?.length);
      if (baseLen !== null && dLen !== null && Math.abs(dLen - baseLen) > 4.5) return false;
      return Boolean(d.imageUrl);
    })
    .sort((a, b) => {
      const aTier = classifySensorTier(a) === 'entry' ? 1 : 0;
      const bTier = classifySensorTier(b) === 'entry' ? 1 : 0;
      if (aTier !== bTier) return aTier - bTier;
      const aDiff =
        baseLen !== null && finitePos(a.dimensionsMm?.length) !== null
          ? Math.abs((a.dimensionsMm?.length ?? baseLen) - baseLen)
          : 5;
      const bDiff =
        baseLen !== null && finitePos(b.dimensionsMm?.length) !== null
          ? Math.abs((b.dimensionsMm?.length ?? baseLen) - baseLen)
          : 5;
      return aDiff - bDiff || (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
    })[0];

  if (altBrand) {
    pickedIds.add(altBrand.id);
    results.push({
      device: altBrand,
      angle: 'alt_brand',
      sizeKey: getObjectiveSizeKey(altBrand.dimensionsMm, altBrand.sizeClass),
    });
  }

  // Angle 2: Meaningfully lighter alternative (same shape if possible)
  if (baseWeight !== null && baseWeight > 36) {
    const altLighter = allDevices
      .filter((d) => {
        if (pickedIds.has(d.id)) return false;
        const w = finitePos(d.weightGrams);
        if (w === null || w > baseWeight - 4) return false;
        if (baseShape && normalizeCanonicalShape(d.shape) !== baseShape) return false;
        return Boolean(d.imageUrl);
      })
      .sort((a, b) => {
        const aTier = classifySensorTier(a) === 'entry' ? 1 : 0;
        const bTier = classifySensorTier(b) === 'entry' ? 1 : 0;
        if (aTier !== bTier) return aTier - bTier;
        const aLenDiff =
          baseLen !== null && finitePos(a.dimensionsMm?.length) !== null
            ? Math.abs((a.dimensionsMm?.length ?? baseLen) - baseLen)
            : 6;
        const bLenDiff =
          baseLen !== null && finitePos(b.dimensionsMm?.length) !== null
            ? Math.abs((b.dimensionsMm?.length ?? baseLen) - baseLen)
            : 6;
        return aLenDiff - bLenDiff || (a.weightGrams ?? 999) - (b.weightGrams ?? 999);
      })[0];

    if (altLighter) {
      pickedIds.add(altLighter.id);
      results.push({
        device: altLighter,
        angle: 'alt_lighter',
        sizeKey: getObjectiveSizeKey(altLighter.dimensionsMm, altLighter.sizeClass),
      });
    }
  }

  // Angle 3: Adjacent size class (one step smaller or larger)
  if (baseSizeKey) {
    const idx = SIZE_ORDER.indexOf(baseSizeKey);
    const neighborSizes = new Set<ObjectiveSizeKey>();
    if (idx > 0) neighborSizes.add(SIZE_ORDER[idx - 1]);
    if (idx < SIZE_ORDER.length - 1) neighborSizes.add(SIZE_ORDER[idx + 1]);

    const altSize = allDevices
      .filter((d) => {
        if (pickedIds.has(d.id)) return false;
        const sz = getObjectiveSizeKey(d.dimensionsMm, d.sizeClass);
        if (!sz || !neighborSizes.has(sz)) return false;
        if (baseShape && normalizeCanonicalShape(d.shape) !== baseShape) return false;
        return Boolean(d.imageUrl);
      })
      .sort((a, b) => {
        const aTier = classifySensorTier(a) === 'entry' ? 1 : 0;
        const bTier = classifySensorTier(b) === 'entry' ? 1 : 0;
        if (aTier !== bTier) return aTier - bTier;
        return (b.releaseYear ?? 0) - (a.releaseYear ?? 0);
      })[0];

    if (altSize) {
      pickedIds.add(altSize.id);
      results.push({
        device: altSize,
        angle: 'alt_size',
        sizeKey: getObjectiveSizeKey(altSize.dimensionsMm, altSize.sizeClass),
      });
    }
  }

  // Fill remaining slots up to 3 from highest-scoring remaining candidates
  if (results.length < 3) {
    for (const cand of allScored) {
      if (results.length >= 3) break;
      if (pickedIds.has(cand.device.id)) continue;
      pickedIds.add(cand.device.id);
      results.push({
        device: cand.device,
        angle: 'alt_pick',
        sizeKey: cand.sizeKey,
      });
    }
  }

  return results;
}
