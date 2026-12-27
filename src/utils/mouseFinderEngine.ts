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
  | 'referenceMouse'
  | 'referenceAdjust'
  | 'useCase'
  | 'grip'
  | 'handSize'
  | 'connectivity'
  | 'shape'
  | 'weight'
  | 'sideButtons'
  | 'charging'
  | 'handWidth'
  | 'palmContact'
  | 'polling';

export type ReferenceWeightDir = 'lighter' | 'same' | 'heavier';
export type ReferenceLengthDir = 'shorter' | 'same' | 'longer';
export type ReferenceWidthDir = 'narrower' | 'same' | 'wider';
export type ReferencePalmDir = 'less' | 'same' | 'more';
export type ReferenceSideButtonDir = 'fewer_misclicks' | 'better_more' | 'ok';

export interface ReferenceAdjustments {
  weight: ReferenceWeightDir;
  length: ReferenceLengthDir;
  width: ReferenceWidthDir;
  palmContact: ReferencePalmDir;
  sideButtons: ReferenceSideButtonDir;
}

export const DEFAULT_REFERENCE_ADJUSTMENTS: ReferenceAdjustments = {
  weight: 'same',
  length: 'same',
  width: 'same',
  palmContact: 'same',
  sideButtons: 'ok',
};

export type UseCasePref =
  | 'fps_tps'
  | 'mmo_moba'
  | 'all_round'
  | 'work_portable'
  | 'any';

export type GripStyle = 'palm' | 'claw' | 'fingertip' | 'any';
export type HandSize = 'small' | 'medium' | 'large' | 'any';
export type ConnectivityOption = 'wireless_24g' | 'bluetooth' | 'wired';
export type ShapePref = 'symmetrical' | 'ergonomic' | 'any';
export type WeightPref = 'ultralight' | 'light' | 'medium' | 'heavy' | 'any';
export type SideButtonPref = 'none' | 'two' | 'three_plus' | 'any';
export type ChargingPref = 'lightweight_over_battery' | 'long_battery' | 'any';
export type HandWidth = 'narrow' | 'medium' | 'wide' | 'any';
export type PalmContactPref = 'full' | 'balanced' | 'minimal' | 'any';
export type PollingPref = '8000' | '4000' | '1000' | 'any';
export type SensorTier = 'flagship' | 'high_end' | 'entry';

export interface FinderAnswers {
  referenceMouseId: string | null;
  referenceAdjust: ReferenceAdjustments;
  useCase: UseCasePref;
  grip: GripStyle;
  handSize: HandSize;
  /** Empty array represents "こだわらない / Any" */
  connectivityModes: ConnectivityOption[];
  leftHanded: boolean;
  shape: ShapePref;
  weight: WeightPref;
  sideButtons: SideButtonPref;
  charging: ChargingPref;
  handWidth: HandWidth;
  palmContact: PalmContactPref;
  polling: PollingPref;
  /** Extended 3-tier fields (optional for backward compatibility) */
  referencePainPoints?: string[];
  aimStyle?: 'wrist' | 'arm' | 'mixed' | 'any';
  liftFrequency?: 'often' | 'sometimes' | 'rarely' | 'any';
  connectivityMatchMode?: 'all' | 'any';
  shellHoles?: 'solid' | 'perforated_ok' | 'any';
  shellMaterial?: 'resin' | 'metal_carbon' | 'any';
  clickFeel?: 'light_fast' | 'crisp_firm' | 'any';
  releaseFreshness?: 'prefer_new' | 'any';
}

export const DEFAULT_FINDER_ANSWERS: FinderAnswers = {
  referenceMouseId: null,
  referenceAdjust: { ...DEFAULT_REFERENCE_ADJUSTMENTS },
  useCase: 'any',
  grip: 'any',
  handSize: 'any',
  connectivityModes: [],
  leftHanded: false,
  shape: 'any',
  weight: 'any',
  sideButtons: 'any',
  charging: 'any',
  handWidth: 'any',
  palmContact: 'any',
  polling: 'any',
};

export interface ScoredCandidate {
  device: FinderDeviceItem;
  /** Honest match percentage (null when <= 1 preference is answered). */
  score: number | null;
  rawScore: number;
  fitRatio: number;
  specRatio: number;
  sizeKey: ObjectiveSizeKey | null;
  sensorTier: SensorTier;
  gatePenalty?: number;
}

export interface FinderEvaluationResult {
  candidates: ScoredCandidate[];
  answeredCount: number;
}

export interface RecommendationCopy {
  positive: string;
  caveat: string | null;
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

function gaussianProximity(actual: number, target: number, sigma: number): number {
  const diff = (actual - target) / Math.max(0.5, sigma);
  return Math.exp(-0.5 * diff * diff);
}

/**
 * Returns the exact active question sequence for the selected mode and current answers,
 * automatically omitting contradictory or duplicate steps:
 * - Q2 (referenceAdjust): only shown when Q1 selected a reference mouse
 * - Q8 (weight): skipped whenever Q1 selected a reference mouse (weight is already known/handled via Q1+Q2)
 * - Q10 (charging): skipped when user selected wired-only in Q6
 * - Q12 (palmContact): skipped when Q1/Q2 already compared against a reference mouse
 */
export function getActiveQuestions(
  mode: FinderMode,
  answers: FinderAnswers
): FinderQuestionId[] {
  const hasRef = Boolean(answers.referenceMouseId);
  const isWiredOnly =
    answers.connectivityModes.length === 1 && answers.connectivityModes[0] === 'wired';

  // Quick (5 questions without reference mouse, 6 with reference mouse)
  const list: FinderQuestionId[] = ['referenceMouse'];
  if (hasRef) {
    list.push('referenceAdjust');
  }
  list.push('useCase', 'grip', 'handSize', 'connectivity');

  if (mode === 'quick') return list;

  // Normal (+ up to 4 questions without ref, + up to 3 with ref -> max 9 total)
  list.push('shape');
  if (!hasRef) {
    list.push('weight');
  }
  list.push('sideButtons');
  if (!isWiredOnly) {
    list.push('charging');
  }

  if (mode === 'normal') return list;

  // Deep (+ up to 3 questions)
  list.push('handWidth');
  if (!hasRef) {
    list.push('palmContact');
  }
  list.push('polling');

  return list;
}

export function countExplicitRefChanges(adj: ReferenceAdjustments): number {
  let count = 0;
  if (adj.weight !== 'same') count += 1;
  if (adj.length !== 'same') count += 1;
  if (adj.width !== 'same') count += 1;
  if (adj.palmContact !== 'same') count += 1;
  if (adj.sideButtons !== 'ok') count += 1;
  return count;
}

export function hasAnyReferenceAdjustment(adj: ReferenceAdjustments): boolean {
  return countExplicitRefChanges(adj) > 0;
}

/**
 * Counts how many distinct diagnostic preferences the user explicitly answered.
 */
export function countAnsweredConditions(answers: FinderAnswers): number {
  let count = 0;
  if (answers.referenceMouseId) count += 1;
  if (answers.referenceMouseId && hasAnyReferenceAdjustment(answers.referenceAdjust)) count += 1;
  if (answers.useCase !== 'any') count += 1;
  if (answers.grip !== 'any') count += 1;
  if (answers.handSize !== 'any') count += 1;
  if (answers.connectivityModes.length > 0) count += 1;
  if (answers.shape !== 'any' || answers.leftHanded) count += 1;
  if (answers.weight !== 'any' && !answers.referenceMouseId) {
    count += 1;
  }
  if (answers.sideButtons !== 'any') count += 1;
  const isWiredOnly =
    answers.connectivityModes.length === 1 && answers.connectivityModes[0] === 'wired';
  if (answers.charging !== 'any' && !isWiredOnly) count += 1;
  if (answers.handWidth !== 'any') count += 1;
  if (answers.palmContact !== 'any' && !answers.referenceMouseId) count += 1;
  if (answers.polling !== 'any') count += 1;
  if (answers.referencePainPoints && answers.referencePainPoints.length > 0) count += 1;
  if (answers.aimStyle && answers.aimStyle !== 'any') count += 1;
  if (answers.liftFrequency && answers.liftFrequency !== 'any') count += 1;
  if (answers.shellHoles && answers.shellHoles !== 'any') count += 1;
  if (answers.shellMaterial && answers.shellMaterial !== 'any') count += 1;
  if (answers.clickFeel && answers.clickFeel !== 'any') count += 1;
  if (answers.releaseFreshness && answers.releaseFreshness !== 'any') count += 1;
  return count;
}

/**
 * Realistic match percentage ceiling scaled by answered depth so sparse answers never claim 99%.
 */
export function getScoreCapByAnsweredCount(answeredCount: number): number {
  if (answeredCount <= 1) return 0;
  if (answeredCount === 2) return 79;
  if (answeredCount <= 4) return 86;
  if (answeredCount <= 6) return 91;
  if (answeredCount <= 9) return 95;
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

export function explicitlyRequiresSeparate8kDongle(dev: SupportedDeviceItem): boolean {
  const dongle = (dev.includedDongle ?? '').trim().toLowerCase();
  if (!dongle) return false;
  return (
    dongle.includes('別売') ||
    dongle.includes('sold separately') ||
    dongle.includes('not included')
  );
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

function getMaxPolling(dev: SupportedDeviceItem): number {
  return Math.max(dev.maxPollingHzWireless ?? 0, dev.maxPollingHzWired ?? 0);
}

function getConnectivityFlags(dev: SupportedDeviceItem): {
  wireless24g: boolean;
  bluetooth: boolean;
  wired: boolean;
} {
  const modes: ConnectivityFilterKey[] = extractConnectivityModes(dev);
  const wireless24g = modes.includes('wireless') || (dev.maxPollingHzWireless ?? 0) > 0;
  const bluetooth = modes.includes('bluetooth') || dev.supportsBluetooth === true;
  const wired = modes.includes('wired') || (dev.maxPollingHzWired ?? 0) > 0 || !wireless24g;
  return { wireless24g, bluetooth, wired };
}

function isLongBatteryDevice(dev: SupportedDeviceItem): boolean {
  const hrs = finitePos(dev.officialMaxHours1000Hz);
  const mah = finitePos(dev.batteryCapacityMah);
  return (hrs !== null && hrs >= 70) || (mah !== null && mah >= 400);
}

function isMultiButtonMouse(dev: SupportedDeviceItem): boolean {
  const cnt = finitePos(dev.buttonCount);
  if (cnt !== null && cnt >= 6) return true;
  const name = dev.displayName.toLowerCase();
  return (
    name.includes('mmo') ||
    name.includes('naga') ||
    name.includes('scimitar') ||
    name.includes('aerox 9') ||
    name.includes('aerox 5') ||
    name.includes('g502') ||
    name.includes('g604') ||
    name.includes('basilisk') ||
    name.includes('kone xp')
  );
}

/**
 * Computes ideal mouse physical length range (mm) from grip style and hand length:
 * - S ('small'):  < 17.5 cm
 * - M ('medium'): 17.5 cm <= length < 19.0 cm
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

  // grip === 'any', handSize specified
  if (handSize === 'small') return [108, 118.5];
  if (handSize === 'medium') return [119, 125.5];
  return [126, 134];
}

function scoreBoundsContinuous(actual: number, min: number, max: number, sigma: number): number {
  if (actual >= min && actual <= max) return 1.0;
  const dist = actual < min ? min - actual : actual - max;
  return Math.exp(-0.5 * (dist / Math.max(0.5, sigma)) ** 2);
}

/**
 * Scores a directional change request against a reference mouse continuously (0..1):
 * - dir === 'decrease': rewards actual < ref (ideal around -sweetSpot), soft penalty if >= ref
 * - dir === 'increase': rewards actual > ref (ideal around +sweetSpot), soft penalty if <= ref
 * - dir === 'same': Gaussian centered at ref
 */
function scoreDirectionalDelta(
  actual: number,
  ref: number,
  dir: 'decrease' | 'same' | 'increase',
  sweetSpot: number,
  sameSigma: number,
  overSigma: number
): number {
  const delta = actual - ref;
  if (dir === 'same') {
    return gaussianProximity(actual, ref, sameSigma);
  }
  if (dir === 'decrease') {
    if (delta <= -sweetSpot) {
      // Gently taper only if dramatically extreme (more than 2.6x sweetSpot below ref)
      const excess = Math.max(0, -delta - sweetSpot * 2.4);
      return clamp01(1.0 - (excess / (overSigma * 3.5)) * 0.28);
    }
    if (delta < 0) {
      // Smooth ramp from 0.45 at 0 to 1.0 at -sweetSpot
      return 0.45 + 0.55 * clamp01(-delta / sweetSpot);
    }
    // Wrong direction (bigger/heavier than ref): smooth decay from 0.32 down to 0.05
    return Math.max(0.05, 0.32 * Math.exp(-0.5 * (delta / Math.max(0.8, overSigma)) ** 2));
  }
  // dir === 'increase'
  if (delta >= sweetSpot) {
    const excess = Math.max(0, delta - sweetSpot * 2.4);
    return clamp01(1.0 - (excess / (overSigma * 3.5)) * 0.28);
  }
  if (delta > 0) {
    return 0.45 + 0.55 * clamp01(delta / sweetSpot);
  }
  return Math.max(0.05, 0.32 * Math.exp(-0.5 * (-delta / Math.max(0.8, overSigma)) ** 2));
}

function scoreDevice(
  dev: FinderDeviceItem,
  answers: FinderAnswers,
  referenceDevice: FinderDeviceItem | null,
  maxYear: number,
  answeredCount: number
): ScoredCandidate {
  const dims = dev.dimensionsMm;
  const len = finitePos(dims?.length);
  const width = finitePos(dims?.width);
  const height = finitePos(dims?.height);
  const weight = finitePos(dev.weightGrams);
  const canonicalShape = normalizeCanonicalShape(dev.shape);
  const isLhd = isLeftHandedErgoDevice(dev);
  const sensorTier = classifySensorTier(dev);
  const maxPoll = getMaxPolling(dev);
  const sizeKey = getObjectiveSizeKey(dims, dev.sizeClass);
  const conn = getConnectivityFlags(dev);
  const yr = finitePos(dev.releaseYear);
  const btnCount = finitePos(dev.buttonCount);

  // Two balanced pillars: Hand/Ergonomic Fit (60%) + Functional/Spec Fit (40%)
  let fitEarned = 0;
  let fitMax = 0;
  let specEarned = 0;
  let specMax = 0;

  // =========================================================================
  // PILLAR A: HAND, SHAPE & REFERENCE-DELTA ERGONOMIC FIT
  // =========================================================================

  // A1. Reference Mouse Continuous 5-Axis Delta Scoring (Q1 + Q2)
  if (referenceDevice) {
    const adj = answers.referenceAdjust;
    const refLen = finitePos(referenceDevice.dimensionsMm?.length);
    const refWidth = finitePos(referenceDevice.dimensionsMm?.width);
    const refHeight = finitePos(referenceDevice.dimensionsMm?.height);
    const refWeight = finitePos(referenceDevice.weightGrams);
    const refShape = normalizeCanonicalShape(referenceDevice.shape);

    // Weight axis
    if (refWeight !== null) {
      const wWeight = adj.weight === 'same' ? 10 : 20;
      fitMax += wWeight;
      if (weight !== null) {
        const dir =
          adj.weight === 'lighter'
            ? 'decrease'
            : adj.weight === 'heavier'
              ? 'increase'
              : 'same';
        fitEarned += wWeight * scoreDirectionalDelta(weight, refWeight, dir, 7, 8, 9);
      } else {
        fitEarned += wWeight * 0.4;
      }
    }

    // Length axis
    if (refLen !== null) {
      const lWeight = adj.length === 'same' ? 11 : 21;
      fitMax += lWeight;
      if (len !== null) {
        const dir =
          adj.length === 'shorter'
            ? 'decrease'
            : adj.length === 'longer'
              ? 'increase'
              : 'same';
        fitEarned += lWeight * scoreDirectionalDelta(len, refLen, dir, 3.8, 3.5, 4.5);
      } else {
        fitEarned += lWeight * 0.4;
      }
    }

    // Width axis
    if (refWidth !== null) {
      const wiWeight = adj.width === 'same' ? 9 : 18;
      fitMax += wiWeight;
      if (width !== null) {
        const dir =
          adj.width === 'narrower'
            ? 'decrease'
            : adj.width === 'wider'
              ? 'increase'
              : 'same';
        fitEarned += wiWeight * scoreDirectionalDelta(width, refWidth, dir, 2.0, 2.2, 2.8);
      } else {
        fitEarned += wiWeight * 0.4;
      }
    }

    // Palm contact (height / hump proxy) axis
    if (refHeight !== null) {
      const hWeight = adj.palmContact === 'same' ? 9 : 18;
      fitMax += hWeight;
      if (height !== null) {
        const dir =
          adj.palmContact === 'less'
            ? 'decrease'
            : adj.palmContact === 'more'
              ? 'increase'
              : 'same';
        fitEarned += hWeight * scoreDirectionalDelta(height, refHeight, dir, 1.8, 1.8, 2.4);
      } else {
        fitEarned += hWeight * 0.4;
      }
    }

    // Side button axis
    if (adj.sideButtons !== 'ok') {
      const sbWeight = 11;
      specMax += sbWeight;
      if (adj.sideButtons === 'fewer_misclicks') {
        if (!isMultiButtonMouse(dev) && (btnCount === null || btnCount <= 5)) {
          specEarned += sbWeight;
        } else if (btnCount !== null && btnCount === 6) {
          specEarned += sbWeight * 0.55;
        } else {
          specEarned += sbWeight * 0.18;
        }
      } else {
        // better_more
        if (isMultiButtonMouse(dev) || (btnCount !== null && btnCount >= 6)) {
          specEarned += sbWeight;
        } else if (btnCount === 5) {
          specEarned += sbWeight * 0.55;
        } else {
          specEarned += sbWeight * 0.2;
        }
      }
    }

    // Subtle baseline shape continuity if user didn't specify a shape preference and kept most dimensions
    if (answers.shape === 'any' && !answers.leftHanded && refShape && canonicalShape) {
      fitMax += 5;
      fitEarned += canonicalShape === refShape ? 5 : 2.8;
    }
  }

  // A2. Grip & Hand Length Fit (Q4 + Q5)
  const idealLen = getIdealLengthBounds(answers.grip, answers.handSize);
  if (idealLen) {
    // Slightly soften absolute length weight when user explicitly asked Q2 to alter length
    const hasExplicitRefLen = Boolean(
      referenceDevice && answers.referenceAdjust.length !== 'same'
    );
    const lenWeight = hasExplicitRefLen ? 11 : 22;
    fitMax += lenWeight;
    if (len !== null) {
      fitEarned += lenWeight * scoreBoundsContinuous(len, idealLen[0], idealLen[1], 6.5);
    } else {
      fitEarned += lenWeight * 0.45;
    }
  }

  // Grip-specific height & silhouette affinity
  if (answers.grip !== 'any') {
    fitMax += 11;
    let gripScore = 0.55;
    let humpDelta = 0;
    if (answers.grip === 'palm') {
      if (height !== null) {
        gripScore = scoreBoundsContinuous(height, 39.5, 44.5, 3.2);
      }
      if (canonicalShape === 'ergonomic' && !answers.leftHanded) {
        gripScore = Math.min(1, gripScore + 0.15);
      }
      if (dev.humpPosition === 'center' || dev.humpPosition === 'rear') {
        humpDelta = 0.1;
      } else if (dev.humpPosition === 'flat') {
        humpDelta = -0.08;
      }
      if (canonicalShape === 'fingertip') gripScore = 0.1;
    } else if (answers.grip === 'claw') {
      if (height !== null) {
        gripScore = scoreBoundsContinuous(height, 36.8, 40.5, 2.8);
      }
      if (canonicalShape === 'symmetrical') {
        gripScore = Math.min(1, gripScore + 0.12);
      }
      if (dev.humpPosition === 'rear') {
        humpDelta = 0.1;
      } else if (dev.humpPosition === 'center') {
        humpDelta = 0.04;
      } else if (dev.humpPosition === 'flat') {
        humpDelta = -0.06;
      }
      if (canonicalShape === 'fingertip') gripScore = 0.22;
    } else if (answers.grip === 'fingertip') {
      if (canonicalShape === 'fingertip') {
        gripScore = 1.0;
      } else if (height !== null) {
        gripScore = scoreBoundsContinuous(height, 30.0, 37.8, 3.0);
        if (weight !== null && weight <= 52) {
          gripScore = Math.min(1, gripScore + 0.12);
        }
      }
      if (dev.humpPosition === 'flat') {
        humpDelta = 0.1;
      } else if (dev.humpPosition === 'rear') {
        humpDelta = -0.08;
      }
    }
    const baseGrip = Math.min(0.9, clamp01(gripScore) * 0.9);
    fitEarned += 11 * clamp01(baseGrip + humpDelta);
  }

  let gatePenalty = 0;

  // A3. Shape & Left-Handed Operation (Q7)
  if (answers.leftHanded) {
    const lhWeight = 24;
    fitMax += lhWeight;
    if (canonicalShape === 'ergonomic' && !isLhd) {
      gatePenalty += 30;
    }
    if (answers.shape === 'ergonomic') {
      if (isLhd) {
        fitEarned += lhWeight;
      } else if (canonicalShape === 'symmetrical' || canonicalShape === 'fingertip') {
        fitEarned += lhWeight * 0.62;
      } else {
        fitEarned += lhWeight * 0.05;
      }
    } else if (answers.shape === 'symmetrical') {
      if (canonicalShape === 'symmetrical' || canonicalShape === 'fingertip') {
        fitEarned += lhWeight;
      } else if (isLhd) {
        fitEarned += lhWeight * 0.68;
      } else {
        fitEarned += lhWeight * 0.05;
      }
    } else {
      // shape === 'any' with leftHanded checked
      if (canonicalShape === 'symmetrical' || canonicalShape === 'fingertip' || isLhd) {
        fitEarned += lhWeight;
      } else {
        fitEarned += lhWeight * 0.06;
      }
    }
  } else if (answers.shape !== 'any') {
    const shWeight = 18;
    fitMax += shWeight;
    if (answers.shape === 'symmetrical') {
      if (canonicalShape === 'symmetrical' || canonicalShape === 'fingertip') {
        fitEarned += shWeight;
      } else if (canonicalShape === 'ergonomic') {
        fitEarned += shWeight * 0.16;
      } else {
        fitEarned += shWeight * 0.5;
      }
    } else {
      // ergonomic (right-handed default)
      if (canonicalShape === 'ergonomic' && !isLhd) {
        fitEarned += shWeight;
      } else if (isLhd) {
        fitEarned += shWeight * 0.12;
      } else if (canonicalShape === 'symmetrical') {
        fitEarned += shWeight * 0.18;
      } else {
        fitEarned += shWeight * 0.5;
      }
    }
  } else if (isLhd) {
    // When left-handed is NOT checked and shape is 'any', softly avoid pushing rare LHD-only mice to #1
    fitMax += 6;
    fitEarned += 1.5;
  }

  // A4. Weight Preference (Q8 — skipped whenever Q1 selected a reference mouse)
  const skipWeightQ = Boolean(referenceDevice);
  if (!skipWeightQ && answers.weight !== 'any') {
    const wWeight = 18;
    fitMax += wWeight;
    if (weight !== null) {
      let score = 0.5;
      if (answers.weight === 'ultralight') {
        score = scoreBoundsContinuous(weight, 25, 45, 7.5);
      } else if (answers.weight === 'light') {
        score = scoreBoundsContinuous(weight, 46, 58, 7.5);
      } else if (answers.weight === 'medium') {
        score = scoreBoundsContinuous(weight, 59, 75, 9.0);
      } else {
        score = scoreBoundsContinuous(weight, 76, 130, 11.0);
      }
      fitEarned += wWeight * score;
    } else {
      fitEarned += wWeight * 0.4;
    }
  }

  // A5. Hand Width -> Candidate dimensionsMm.width (Q11 — Deep)
  if (answers.handWidth !== 'any') {
    const hwWeight = 16;
    fitMax += hwWeight;
    if (width !== null) {
      let score = 0.5;
      if (answers.handWidth === 'narrow') {
        score = scoreBoundsContinuous(width, 54, 61.8, 2.8);
      } else if (answers.handWidth === 'medium') {
        score = scoreBoundsContinuous(width, 62.0, 65.5, 2.6);
      } else {
        score = scoreBoundsContinuous(width, 65.6, 74.0, 3.0);
      }
      fitEarned += hwWeight * score;
    } else {
      fitEarned += hwWeight * 0.4;
    }
  }

  // A6. Palm Contact Preference -> Candidate dimensionsMm.height (Q12 — Deep, skipped if refMouse selected)
  if (!referenceDevice && answers.palmContact !== 'any') {
    const pcWeight = 15;
    fitMax += pcWeight;
    if (height !== null) {
      let score = 0.5;
      if (answers.palmContact === 'full') {
        score = scoreBoundsContinuous(height, 40.0, 45.0, 2.5);
      } else if (answers.palmContact === 'balanced') {
        score = scoreBoundsContinuous(height, 37.5, 39.9, 2.1);
      } else {
        score = scoreBoundsContinuous(height, 31.0, 37.4, 2.5);
      }
      fitEarned += pcWeight * score;
    } else {
      fitEarned += pcWeight * 0.4;
    }
  }

  // =========================================================================
  // 3-TIER SCORING:
  //   1) GATE (must-have): zero bonus when met; clear penalty when missed
  //   2) FIT (differentiators): reference diff, pain points, aim/lift, grip/size/shape
  //   3) PREFERENCE (tie-breakers): battery vs weight, shell holes/material, click feel, freshness
  // =========================================================================

  // --- FIT: Reference Pain Points (new extended field) ---
  const painPoints = answers.referencePainPoints ?? [];
  if (painPoints.length > 0) {
    const swType = classifySwitchType(dev);
    const shell = classifyShellKind(dev);
    for (const pain of painPoints) {
      if (pain === 'pinky_cramp') {
        fitMax += 8;
        let pts = 0.5;
        if (width !== null) pts = scoreBoundsContinuous(width, 62.5, 68.5, 3.0);
        if (canonicalShape === 'ergonomic' && !answers.leftHanded) pts = Math.min(1, pts + 0.14);
        fitEarned += 8 * clamp01(pts);
      } else if (pain === 'slippery') {
        fitMax += 7;
        const coatingStr = (dev.coating ?? '').toLowerCase();
        const hasCoating = coatingStr.length > 0 && !coatingStr.includes('none');
        let pts = hasCoating ? 0.85 : 0.45;
        if (shell.isSolid) pts = Math.min(1, pts + 0.15);
        fitEarned += 7 * clamp01(pts);
      } else if (pain === 'click_too_heavy') {
        fitMax += 8;
        const pts = swType === 'optical' ? 0.92 : swType === 'mechanical' ? 0.48 : 0.55;
        fitEarned += 8 * pts;
      } else if (pain === 'click_too_light') {
        fitMax += 8;
        const pts = swType === 'mechanical' ? 0.92 : swType === 'optical' ? 0.45 : 0.55;
        fitEarned += 8 * pts;
      } else if (pain === 'side_button_misclick') {
        fitMax += 9;
        const pts =
          !isMultiButtonMouse(dev) && (btnCount === null || btnCount <= 5)
            ? 0.95
            : btnCount === 6
              ? 0.58
              : 0.2;
        fitEarned += 9 * pts;
      } else if (pain === 'side_button_hard_to_press') {
        fitMax += 7;
        let pts = 0.55;
        if (canonicalShape === 'ergonomic' && !answers.leftHanded) pts = 0.85;
        else if (width !== null && width <= 64.5) pts = 0.78;
        fitEarned += 7 * pts;
      } else if (pain === 'palm_fatigue') {
        fitMax += 9;
        let pts = 0.5;
        if (weight !== null) pts = scoreBoundsContinuous(weight, 25, 58, 12);
        if (height !== null) pts = pts * 0.6 + scoreBoundsContinuous(height, 36.0, 41.0, 3.0) * 0.4;
        if (canonicalShape === 'ergonomic' && !answers.leftHanded) pts = Math.min(1, pts + 0.12);
        fitEarned += 9 * clamp01(pts);
      }
    }
  }

  // --- FIT: Aim Style & Lift Frequency (independent axes) ---
  if (answers.aimStyle && answers.aimStyle !== 'any') {
    const aimW = 9;
    fitMax += aimW;
    let pts = 0.55;
    if (answers.aimStyle === 'wrist') {
      const lScore = len !== null ? scoreBoundsContinuous(len, 108, 121, 5.5) : 0.5;
      const wScore = weight !== null ? scoreBoundsContinuous(weight, 25, 56, 11) : 0.5;
      pts = lScore * 0.55 + wScore * 0.45;
    } else if (answers.aimStyle === 'arm') {
      const lScore = len !== null ? scoreBoundsContinuous(len, 121, 132, 5.5) : 0.5;
      const wScore = weight !== null ? scoreBoundsContinuous(weight, 44, 72, 13) : 0.5;
      pts = lScore * 0.55 + wScore * 0.45;
    } else {
      const lScore = len !== null ? scoreBoundsContinuous(len, 118, 126, 6.0) : 0.6;
      pts = lScore;
    }
    fitEarned += aimW * clamp01(pts);
  }

  if (answers.liftFrequency && answers.liftFrequency !== 'any') {
    const liftW = 8;
    fitMax += liftW;
    let pts = 0.55;
    if (answers.liftFrequency === 'often') {
      const wScore = weight !== null ? scoreBoundsContinuous(weight, 25, 52, 10) : 0.5;
      const wdScore = width !== null ? scoreBoundsContinuous(width, 55, 63.5, 3.0) : 0.5;
      pts = wScore * 0.65 + wdScore * 0.35;
    } else if (answers.liftFrequency === 'sometimes') {
      pts = weight !== null ? scoreBoundsContinuous(weight, 40, 68, 12) : 0.6;
    } else {
      pts = weight !== null ? scoreBoundsContinuous(weight, 52, 110, 18) : 0.6;
    }
    fitEarned += liftW * clamp01(pts);
  }

  // --- FIT (Light context): Use Case ---
  if (answers.useCase !== 'any') {
    const ucWeight = 6;
    fitMax += ucWeight;
    let score = 0.5;
    if (answers.useCase === 'fps_tps') {
      let pts = 0;
      pts += sensorTier === 'flagship' ? 0.44 : sensorTier === 'high_end' ? 0.34 : 0.1;
      pts += weight !== null ? 0.34 * scoreBoundsContinuous(weight, 25, 62, 12) : 0.17;
      pts += maxPoll >= 4000 ? 0.22 : maxPoll >= 1000 ? 0.14 : 0.05;
      score = clamp01(pts);
    } else if (answers.useCase === 'mmo_moba') {
      let pts = 0;
      pts += isMultiButtonMouse(dev) ? 0.55 : btnCount === 5 ? 0.25 : 0.12;
      pts += sensorTier !== 'entry' ? 0.25 : 0.15;
      pts += isLongBatteryDevice(dev) || conn.wired ? 0.2 : 0.12;
      score = clamp01(pts);
    } else if (answers.useCase === 'all_round') {
      let pts = 0;
      pts += sensorTier === 'flagship' ? 0.4 : sensorTier === 'high_end' ? 0.38 : 0.2;
      pts += weight !== null ? 0.32 * scoreBoundsContinuous(weight, 44, 72, 14) : 0.2;
      pts += conn.wireless24g ? 0.28 : 0.16;
      score = clamp01(pts);
    } else if (answers.useCase === 'work_portable') {
      let pts = 0;
      pts += conn.bluetooth ? 0.45 : conn.wireless24g ? 0.24 : 0.08;
      pts += isLongBatteryDevice(dev) ? 0.3 : 0.15;
      const shell = classifyShellKind(dev);
      pts += shell.isSolid ? 0.25 : 0.12;
      score = clamp01(pts);
    }
    fitEarned += ucWeight * score;
  }

  // --- GATE 1: Connectivity (zero bonus when met; penalty when missed) ---
  if (answers.connectivityModes.length > 0) {
    const wants24g = answers.connectivityModes.includes('wireless_24g');
    const wantsBt = answers.connectivityModes.includes('bluetooth');
    const wantsWired = answers.connectivityModes.includes('wired');
    const matchMode = answers.connectivityMatchMode ?? 'all';

    let reqs = 0;
    let met = 0;
    if (wants24g) {
      reqs += 1;
      if (conn.wireless24g) met += 1;
    }
    if (wantsBt) {
      reqs += 1;
      if (conn.bluetooth) met += 1;
    }
    if (wantsWired) {
      reqs += 1;
      if (conn.wired) met += 1;
    }

    if (matchMode === 'any') {
      if (reqs > 0 && met === 0) gatePenalty += 28;
    } else {
      const missed = reqs - met;
      if (missed > 0) {
        gatePenalty += missed >= reqs ? 32 : 18 * missed;
      }
    }
  }

  // --- GATE 2: Side Button Count (zero bonus when met; penalty when missed) ---
  if (answers.sideButtons !== 'any') {
    if (answers.sideButtons === 'three_plus') {
      if (!isMultiButtonMouse(dev)) {
        gatePenalty += btnCount === 5 ? 24 : 28;
      }
    } else if (answers.sideButtons === 'two') {
      if (btnCount !== null && (btnCount < 5 || btnCount > 8)) {
        gatePenalty += 18;
      } else if (isMultiButtonMouse(dev)) {
        gatePenalty += 12;
      }
    } else {
      // none
      if (isMultiButtonMouse(dev)) gatePenalty += 22;
      else if (btnCount !== null && btnCount >= 7) gatePenalty += 14;
    }
  }

  // --- GATE 3: Polling Rate minimum threshold (zero bonus when met; penalty when below) ---
  if (answers.polling !== 'any') {
    if (answers.polling === '8000') {
      if (maxPoll < 8000) gatePenalty += maxPoll >= 4000 ? 12 : 24;
    } else if (answers.polling === '4000') {
      if (maxPoll < 4000) gatePenalty += maxPoll >= 2000 ? 10 : 20;
    } else {
      // 1000Hz min: 1K / 2K / 4K / 8K all pass with 0 penalty
      if (maxPoll < 1000) gatePenalty += 18;
    }
  }

  // --- PREFERENCE (light tie-breakers, never override clear fit winner) ---
  let prefDelta = 0;

  const isWiredOnly =
    answers.connectivityModes.length === 1 && answers.connectivityModes[0] === 'wired';
  if (!isWiredOnly && answers.charging !== 'any') {
    if (answers.charging === 'long_battery') {
      const hrs = finitePos(dev.officialMaxHours1000Hz);
      const mah = finitePos(dev.batteryCapacityMah);
      if (hrs !== null) prefDelta += (clamp01((hrs - 35) / 65) - 0.5) * 4.5;
      else if (mah !== null) prefDelta += (clamp01((mah - 220) / 300) - 0.5) * 4.0;
    } else if (weight !== null) {
      prefDelta += (scoreBoundsContinuous(weight, 25, 52, 11) - 0.5) * 4.5;
    }
  }

  const shellKind = classifyShellKind(dev);
  if (answers.shellHoles && answers.shellHoles !== 'any') {
    if (answers.shellHoles === 'solid') {
      prefDelta += shellKind.isSolid ? 2.2 : -2.2;
    } else {
      prefDelta += shellKind.isPerforated ? 1.8 : 0;
    }
  }

  if (answers.shellMaterial && answers.shellMaterial !== 'any') {
    const matStr = (dev.shellMaterial ?? '').toLowerCase();
    const isMetalCarbon =
      matStr.includes('magnesium') ||
      matStr.includes('carbon') ||
      matStr.includes('alloy') ||
      matStr.includes('metal');
    if (answers.shellMaterial === 'metal_carbon') {
      prefDelta += isMetalCarbon ? 2.5 : -0.8;
    } else if (answers.shellMaterial === 'resin') {
      prefDelta += !isMetalCarbon && matStr.length > 0 ? 1.8 : 0;
    }
  }

  if (answers.clickFeel && answers.clickFeel !== 'any') {
    const sw = classifySwitchType(dev);
    if (answers.clickFeel === 'light_fast') {
      prefDelta += sw === 'optical' ? 1.8 : sw === 'mechanical' ? -0.6 : 0;
    } else if (answers.clickFeel === 'crisp_firm') {
      prefDelta += sw === 'mechanical' ? 1.8 : sw === 'optical' ? -0.6 : 0;
    }
  }

  if (answers.releaseFreshness === 'prefer_new' && yr !== null) {
    const age = Math.max(0, maxYear - yr);
    if (age === 0) prefDelta += 2.2;
    else if (age === 1) prefDelta += 1.2;
  }

  const hasFit = fitMax > 0;
  const hasSpec = specMax > 0;
  const fitRatio = hasFit ? clamp01(fitEarned / fitMax) : 0;
  const specRatio = hasSpec ? clamp01(specEarned / specMax) : fitRatio;
  const combinedRatio = hasFit ? fitRatio : 0.65;

  // Cap preference tie-breakers so stacked preferences (lightweight/holes/click/freshness)
  // never override core fit (shape/size/grip/pain points).
  const cappedPrefDelta = Math.max(-4, Math.min(4, prefDelta));

  // Unbiased catalog completeness tie-breaker: zero hidden boost for flagship/8K when user chose 'any'
  const tieBreakQuality = (dev.imageUrl ? 0.3 : 0) + (dev.dimensionsMm ? 0.2 : 0);

  let displayScore: number | null = null;
  if (answeredCount >= 2 && (hasFit || gatePenalty > 0)) {
    let effectiveCap = getScoreCapByAnsweredCount(answeredCount);
    if (referenceDevice) {
      const refChangedAxes = countExplicitRefChanges(answers.referenceAdjust);
      const nonRefAnswered = Math.max(
        0,
        answeredCount - 1 - (refChangedAxes > 0 ? 1 : 0)
      );
      if (refChangedAxes === 0 && painPoints.length === 0) {
        const unchangedCap =
          nonRefAnswered <= 2
            ? 81
            : nonRefAnswered <= 4
              ? 85
              : nonRefAnswered <= 6
                ? 88
                : 90;
        effectiveCap = Math.min(effectiveCap, unchangedCap);
      } else if (refChangedAxes === 1 && nonRefAnswered <= 2) {
        effectiveCap = Math.min(effectiveCap, 88);
      }
    }
    const baseScore = Math.pow(combinedRatio, 1.06) * effectiveCap + cappedPrefDelta * 0.45 - gatePenalty * 0.85;
    displayScore = Math.max(18, Math.min(effectiveCap, Math.round(baseScore)));
  }

  const rawScore = combinedRatio * 100 + cappedPrefDelta - gatePenalty + tieBreakQuality * 0.5;

  return {
    device: dev,
    score: displayScore,
    rawScore,
    fitRatio,
    specRatio,
    sizeKey,
    sensorTier,
    gatePenalty,
  };
}

/**
 * Evaluates all catalog devices using continuous soft scoring, excluding the user's
 * current reference mouse itself (when switching), with light brand diversity and
 * natural rank separation.
 */
export function evaluateFinderMatches(
  devices: FinderDeviceItem[],
  answers: FinderAnswers
): FinderEvaluationResult {
  const answeredCount = countAnsweredConditions(answers);

  if (devices.length === 0) {
    return {
      candidates: [],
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

  const candidatePool =
    referenceDevice && devices.length > 1
      ? devices.filter((d) => d.id !== referenceDevice.id)
      : devices;

  const scored = candidatePool.map((dev) =>
    scoreDevice(dev, answers, referenceDevice, maxYear, answeredCount)
  );
  // True gate filtering: exclude candidates that failed explicit must-have gates
  // (connectivity AND/OR, polling minimum, side buttons, left-handed) whenever at least
  // one candidate passes all gates. Falls back to full pool only if 0 pass.
  const hasExplicitGate =
    answers.connectivityModes.length > 0 ||
    answers.polling !== 'any' ||
    answers.sideButtons !== 'any' ||
    answers.leftHanded;
  const gatePassing = hasExplicitGate
    ? scored.filter((c) => (c.gatePenalty ?? 0) === 0)
    : scored;
  const activeScored = gatePassing.length > 0 ? gatePassing : scored;

  activeScored.sort(
    (a, b) =>
      b.rawScore - a.rawScore ||
      (b.score ?? 0) - (a.score ?? 0) ||
      a.device.displayName.localeCompare(b.device.displayName) ||
      a.device.id.localeCompare(b.device.id)
  );

  // Light brand diversity among closely scored top picks
  const remaining = [...activeScored];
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
        penalty += 4.5;
      } else if (n >= 2 && recentBrands[n - 2] === bKey) {
        penalty += 2.0;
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

  // Gentle rank separation so top candidates never form a flat wall of identical %,
  // and guarantee strictly non-increasing displayed % across the entire list.
  if (answeredCount >= 2 && diversified.length > 1) {
    let prevScore = diversified[0].score;
    for (let i = 1; i < diversified.length; i += 1) {
      const cur = diversified[i];
      if (cur.score === null || prevScore === null) continue;
      if (i < 16 && cur.score >= prevScore) {
        const gap = diversified[i - 1].rawScore - cur.rawScore;
        const drop = gap >= 2.2 ? 2 : 1;
        cur.score = Math.max(18, prevScore - drop);
      } else if (cur.score > prevScore) {
        cur.score = prevScore;
      }
      prevScore = cur.score;
    }
  }

  return {
    candidates: diversified,
    answeredCount,
  };
}

function formatRoundedDelta(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 2) return String(Math.round(abs));
  return String(Number(abs.toFixed(1)));
}

/**
 * Generates a natural positive recommendation sentence PLUS a dynamic 1-sentence
 * trade-off note ONLY when an explicit user preference or Q2 axis is genuinely unmet
 * by the candidate's real hardware specifications.
 */
export function buildRecommendationCopy(
  candidate: ScoredCandidate,
  answers: FinderAnswers,
  referenceDevice: FinderDeviceItem | null,
  lang: 'ja' | 'en'
): RecommendationCopy {
  const dev = candidate.device;
  const len = finitePos(dev.dimensionsMm?.length);
  const width = finitePos(dev.dimensionsMm?.width);
  const height = finitePos(dev.dimensionsMm?.height);
  const weight = finitePos(dev.weightGrams);
  const canonicalShape = normalizeCanonicalShape(dev.shape);
  const isLhd = isLeftHandedErgoDevice(dev);
  const conn = getConnectivityFlags(dev);
  const maxPoll = getMaxPolling(dev);
  const btnCount = finitePos(dev.buttonCount);

  const shapeLabelJa = isLhd
    ? '左手用非対称'
    : canonicalShape === 'ergonomic'
      ? '右手用非対称'
      : canonicalShape === 'fingertip'
        ? 'つまみ持ち特化'
        : '左右対称';

  const shapeLabelEn = isLhd
    ? 'left-handed ergonomic'
    : canonicalShape === 'ergonomic'
      ? 'right-handed ergonomic'
      : canonicalShape === 'fingertip'
        ? 'fingertip-focused'
        : 'symmetrical';

  const gripLabelJa: Record<Exclude<GripStyle, 'any'>, string> = {
    palm: 'かぶせ持ち',
    claw: 'つかみ持ち',
    fingertip: 'つまみ持ち',
  };

  const gripLabelEn: Record<Exclude<GripStyle, 'any'>, string> = {
    palm: 'palm grip',
    claw: 'claw grip',
    fingertip: 'fingertip grip',
  };

  // ---------------- 1. POSITIVE RECOMMENDATION SENTENCE ----------------
  let positive = '';

  if (referenceDevice && referenceDevice.id !== dev.id) {
    const adj = answers.referenceAdjust;
    const refLen = finitePos(referenceDevice.dimensionsMm?.length);
    const refWidth = finitePos(referenceDevice.dimensionsMm?.width);
    const refHeight = finitePos(referenceDevice.dimensionsMm?.height);
    const refWeight = finitePos(referenceDevice.weightGrams);

    const posPartsJa: string[] = [];
    const posPartsEn: string[] = [];

    if (len !== null && refLen !== null) {
      const dLen = len - refLen;
      if (adj.length === 'shorter' && dLen <= -1.2) {
        posPartsJa.push(`全長が約 ${formatRoundedDelta(dLen)}mm 短く`);
        posPartsEn.push(`about ${formatRoundedDelta(dLen)} mm shorter`);
      } else if (adj.length === 'longer' && dLen >= 1.2) {
        posPartsJa.push(`全長が約 ${formatRoundedDelta(dLen)}mm 長く`);
        posPartsEn.push(`about ${formatRoundedDelta(dLen)} mm longer`);
      }
    }

    if (weight !== null && refWeight !== null) {
      const dW = weight - refWeight;
      if (adj.weight === 'lighter' && dW <= -2) {
        posPartsJa.push(`約 ${formatRoundedDelta(dW)}g 軽い`);
        posPartsEn.push(`about ${formatRoundedDelta(dW)}g lighter`);
      } else if (adj.weight === 'heavier' && dW >= 2) {
        posPartsJa.push(`約 ${formatRoundedDelta(dW)}g 重めで安定した`);
        posPartsEn.push(`about ${formatRoundedDelta(dW)}g heavier for stability`);
      }
    }

    if (width !== null && refWidth !== null) {
      const dWidth = width - refWidth;
      if (adj.width === 'narrower' && dWidth <= -0.8) {
        posPartsJa.push(`横幅が約 ${formatRoundedDelta(dWidth)}mm 細い`);
        posPartsEn.push(`about ${formatRoundedDelta(dWidth)} mm narrower`);
      } else if (adj.width === 'wider' && dWidth >= 0.8) {
        posPartsJa.push(`横幅が約 ${formatRoundedDelta(dWidth)}mm 広い`);
        posPartsEn.push(`about ${formatRoundedDelta(dWidth)} mm wider`);
      }
    }

    if (height !== null && refHeight !== null) {
      const dH = height - refHeight;
      if (adj.palmContact === 'more' && dH >= 0.8) {
        posPartsJa.push(`高さが約 ${formatRoundedDelta(dH)}mm あり手のひらに当たりやすい`);
        posPartsEn.push(`about ${formatRoundedDelta(dH)} mm taller for fuller palm contact`);
      } else if (adj.palmContact === 'less' && dH <= -0.8) {
        posPartsJa.push(`高さが約 ${formatRoundedDelta(dH)}mm 低く手のひらが干渉しにくい`);
        posPartsEn.push(`about ${formatRoundedDelta(dH)} mm lower for freer palm clearance`);
      }
    }

    if (posPartsJa.length > 0) {
      if (lang === 'ja') {
        const joined = posPartsJa.slice(0, 2).join('、').replace(/く、/g, 'く');
        positive = `今のマウスより${joined}${shapeLabelJa}モデルです。`;
      } else {
        positive = `About ${posPartsEn.slice(0, 2).join(' and ').replace(/^about /i, '')} than your current mouse in a ${shapeLabelEn} shape.`;
      }
    } else if (!hasAnyReferenceAdjustment(adj)) {
      if (lang === 'ja') {
        const dimSummary =
          len !== null && weight !== null
            ? `（全長 ${len}mm・${weight}g）`
            : len !== null
              ? `（全長 ${len}mm）`
              : '';
        positive = `今のマウスに近いサイズ感${dimSummary}のまま自然に乗り換えやすい${shapeLabelJa}モデルです。`;
      } else {
        const dimSummary =
          len !== null && weight !== null ? ` (${len} mm, ${weight}g)` : '';
        positive = `Keeps a familiar feel close to your current mouse${dimSummary} in a ${shapeLabelEn} shape.`;
      }
    }
  }

  if (!positive) {
    if (lang === 'ja') {
      const leadParts: string[] = [];
      if (answers.leftHanded) {
        leadParts.push(
          isLhd ? '左手専用エルゴ形状の' : '左手で操作しやすい左右対称の'
        );
      } else if (len !== null && answers.handSize !== 'any') {
        const handLabel =
          answers.handSize === 'small'
            ? '小さめの手'
            : answers.handSize === 'large'
              ? '大きめの手'
              : '普通サイズの手';
        leadParts.push(`${handLabel}に収まりやすい全長 ${len}mm の${shapeLabelJa}`);
      } else {
        leadParts.push(
          weight !== null ? `${weight}g の${shapeLabelJa}` : `${shapeLabelJa}`
        );
      }

      const tailParts: string[] = [];
      if (answers.grip !== 'any') {
        tailParts.push(`${gripLabelJa[answers.grip]}になじみやすく`);
      }
      if (answers.useCase === 'fps_tps') {
        tailParts.push(
          weight !== null
            ? `${weight}g の軽快さで素早いエイム操作に向いています`
            : '素早い操作を重視するゲームに向いています'
        );
      } else if (answers.useCase === 'mmo_moba') {
        tailParts.push('多ボタン操作や長時間のプレイに合わせやすい構成です');
      } else if (answers.useCase === 'work_portable') {
        tailParts.push('仕事や持ち運びにも取り回しやすいモデルです');
      } else if (weight !== null) {
        tailParts.push(`${weight}g の扱いやすいバランスで幅広く使えます`);
      } else {
        tailParts.push('クセが少なく幅広い用途に合わせやすい 1 台です');
      }

      const rawLead = leadParts.join('');
      const cleanLead = rawLead.endsWith('の') ? rawLead.slice(0, -1) : rawLead;
      positive = `${cleanLead}モデルで、${tailParts.join('、')}。`.replace(/。。$/, '。');
    } else {
      const enSpecs: string[] = [];
      if (weight !== null) enSpecs.push(`${weight}g`);
      if (len !== null) enSpecs.push(`${len} mm`);
      const specPrefix = enSpecs.length > 0 ? `${enSpecs.join(', ')} ` : '';
      const gripPhrase =
        answers.grip !== 'any'
          ? `for ${gripLabelEn[answers.grip]}`
          : 'with balanced ergonomics';

      if (answers.leftHanded) {
        positive = isLhd
          ? `A ${specPrefix}left-handed ergonomic mouse tailored ${gripPhrase}.`
          : `A ${specPrefix}symmetrical mouse comfortable for left-hand use ${gripPhrase}.`;
      } else if (answers.useCase === 'fps_tps') {
        positive = `A ${specPrefix}${shapeLabelEn} model ${gripPhrase}, built for fast, responsive FPS/TPS control.`;
      } else if (answers.useCase === 'mmo_moba') {
        positive = `A ${specPrefix}${shapeLabelEn} model ${gripPhrase} suited for MMO/MOBA and multi-action play.`;
      } else if (answers.useCase === 'work_portable') {
        positive = `A ${specPrefix}${shapeLabelEn} mouse ${gripPhrase} that transitions smoothly between work and travel.`;
      } else {
        positive = `A well-balanced ${specPrefix}${shapeLabelEn} model ${gripPhrase} for everyday and gaming use.`;
      }
    }
  }

  // ---------------- 2. DYNAMIC DATA-DRIVEN TRADE-OFF CAVEAT ----------------
  // Only emits a caveat when an explicit user request or Q2 axis is genuinely unmet.
  const caveats: Array<{ priority: number; ja: string; en: string }> = [];

  // Connectivity unmet
  if (answers.connectivityModes.includes('bluetooth') && !conn.bluetooth) {
    caveats.push({
      priority: 100,
      ja: '一方、Bluetooth 接続には非対応です。',
      en: 'Note: Bluetooth connectivity is not supported.',
    });
  }
  if (answers.connectivityModes.includes('wireless_24g') && !conn.wireless24g) {
    caveats.push({
      priority: 98,
      ja: '一方、2.4GHz 無線には非対応の有線モデルです。',
      en: 'Note: This is a wired model without 2.4GHz wireless.',
    });
  }
  if (answers.connectivityModes.includes('wired') && !conn.wired) {
    caveats.push({
      priority: 95,
      ja: '一方、有線接続には対応していません。',
      en: 'Note: Wired operation is not supported.',
    });
  }

  // Left-handed / shape mismatch
  if (answers.leftHanded && canonicalShape === 'ergonomic' && !isLhd) {
    caveats.push({
      priority: 96,
      ja: '一方、右手向け非対称形状のため左手で使う際はフィット感にご注意ください。',
      en: 'Note: This uses a right-handed contoured shape, which may feel awkward in the left hand.',
    });
  } else if (answers.leftHanded && answers.shape === 'ergonomic' && !isLhd) {
    caveats.push({
      priority: 82,
      ja: '一方、左手専用非対称ではなく左右対称形状のモデルです。',
      en: 'Note: This is a symmetrical shape rather than a dedicated left-handed ergonomic mold.',
    });
  } else if (!answers.leftHanded && answers.shape === 'symmetrical' && canonicalShape === 'ergonomic') {
    caveats.push({
      priority: 84,
      ja: '一方、左右対称ではなく非対称形状のモデルです。',
      en: 'Note: This features a contoured ergonomic shape rather than a symmetrical one.',
    });
  } else if (
    !answers.leftHanded &&
    answers.shape === 'ergonomic' &&
    canonicalShape &&
    canonicalShape !== 'ergonomic'
  ) {
    caveats.push({
      priority: 84,
      ja: '一方、非対称ではなく左右対称形状のモデルです。',
      en: 'Note: This features a symmetrical shape rather than a right-handed ergonomic one.',
    });
  }

  // Q2 Reference-delta unmet checks
  if (referenceDevice && referenceDevice.id !== dev.id) {
    const adj = answers.referenceAdjust;
    const refLen = finitePos(referenceDevice.dimensionsMm?.length);
    const refWidth = finitePos(referenceDevice.dimensionsMm?.width);
    const refHeight = finitePos(referenceDevice.dimensionsMm?.height);
    const refWeight = finitePos(referenceDevice.weightGrams);

    if (adj.weight === 'lighter' && weight !== null && refWeight !== null) {
      const dW = weight - refWeight;
      if (dW >= 2) {
        caveats.push({
          priority: 88,
          ja: `一方、重さは今のマウスより約 ${formatRoundedDelta(dW)}g 重めです。`,
          en: `Note: It is about ${formatRoundedDelta(dW)}g heavier than your current mouse.`,
        });
      } else if (dW > -1) {
        caveats.push({
          priority: 72,
          ja: '一方、重さは今のマウスとほぼ変わりません。',
          en: 'Note: Its weight is nearly the same as your current mouse.',
        });
      }
    } else if (adj.weight === 'heavier' && weight !== null && refWeight !== null) {
      const dW = weight - refWeight;
      if (dW <= -2) {
        caveats.push({
          priority: 86,
          ja: `一方、重さは今のマウスより約 ${formatRoundedDelta(dW)}g 軽めです。`,
          en: `Note: It is about ${formatRoundedDelta(dW)}g lighter than your current mouse.`,
        });
      }
    }

    if (adj.length === 'shorter' && len !== null && refLen !== null) {
      const dLen = len - refLen;
      if (dLen >= 1.5) {
        caveats.push({
          priority: 87,
          ja: `一方、全長は今のマウスより約 ${formatRoundedDelta(dLen)}mm 長めです。`,
          en: `Note: It is about ${formatRoundedDelta(dLen)} mm longer than your current mouse.`,
        });
      } else if (dLen > -0.8) {
        caveats.push({
          priority: 70,
          ja: '一方、全長は今のマウスとほぼ同じサイズです。',
          en: 'Note: Its length is nearly identical to your current mouse.',
        });
      }
    } else if (adj.length === 'longer' && len !== null && refLen !== null) {
      const dLen = len - refLen;
      if (dLen <= -1.5) {
        caveats.push({
          priority: 87,
          ja: `一方、全長は今のマウスより約 ${formatRoundedDelta(dLen)}mm 短めです。`,
          en: `Note: It is about ${formatRoundedDelta(dLen)} mm shorter than your current mouse.`,
        });
      }
    }

    if (adj.width === 'narrower' && width !== null && refWidth !== null) {
      const dWidth = width - refWidth;
      if (dWidth >= 1.0) {
        caveats.push({
          priority: 85,
          ja: `一方、横幅は今のマウスより約 ${formatRoundedDelta(dWidth)}mm 太めです。`,
          en: `Note: Grip width is about ${formatRoundedDelta(dWidth)} mm wider than your current mouse.`,
        });
      }
    } else if (adj.width === 'wider' && width !== null && refWidth !== null) {
      const dWidth = width - refWidth;
      if (dWidth <= -1.0) {
        caveats.push({
          priority: 85,
          ja: `一方、横幅は今のマウスより約 ${formatRoundedDelta(dWidth)}mm 細めです。`,
          en: `Note: Grip width is about ${formatRoundedDelta(dWidth)} mm narrower than your current mouse.`,
        });
      }
    }

    if (adj.palmContact === 'more' && height !== null && refHeight !== null) {
      const dH = height - refHeight;
      if (dH <= -0.8) {
        caveats.push({
          priority: 86,
          ja: `一方、高さは今のマウスより約 ${formatRoundedDelta(dH)}mm 低く手のひらへの当たりは控えめです。`,
          en: `Note: It sits about ${formatRoundedDelta(dH)} mm lower than your current mouse with lighter palm contact.`,
        });
      } else if (dH < 0.5) {
        caveats.push({
          priority: 68,
          ja: '一方、高さは今のマウスとほぼ同等で手のひらの当たり具合は大きく変わりません。',
          en: 'Note: Height and palm support are very similar to your current mouse.',
        });
      }
    } else if (adj.palmContact === 'less' && height !== null && refHeight !== null) {
      const dH = height - refHeight;
      if (dH >= 0.8) {
        caveats.push({
          priority: 86,
          ja: `一方、高さは今のマウスより約 ${formatRoundedDelta(dH)}mm 高く手のひらに当たりやすい形状です。`,
          en: `Note: It sits about ${formatRoundedDelta(dH)} mm taller than your current mouse with more palm contact.`,
        });
      }
    }

    if (adj.sideButtons === 'better_more' && !isMultiButtonMouse(dev) && btnCount !== null && btnCount <= 5) {
      caveats.push({
        priority: 74,
        ja: '一方、ボタン構成は標準的な 5 ボタン（サイド 2 個）です。',
        en: 'Note: It uses a standard 5-button layout with 2 side buttons.',
      });
    }
  }

  // Q8 Weight preference unmet (when Q8 was not skipped)
  const skipWeightQ = Boolean(referenceDevice);
  if (!skipWeightQ && answers.weight !== 'any' && weight !== null) {
    if (answers.weight === 'ultralight' && weight > 48) {
      caveats.push({
        priority: 78,
        ja: `一方、重量は ${weight}g と超軽量帯（〜45g）よりやや重めです。`,
        en: `Note: At ${weight}g, it is slightly heavier than the ultralight (≤45g) bracket.`,
      });
    } else if (answers.weight === 'light' && weight > 62) {
      caveats.push({
        priority: 76,
        ja: `一方、重量は ${weight}g と軽量帯（46〜58g）よりやや重めです。`,
        en: `Note: At ${weight}g, it sits slightly above the 46–58g lightweight bracket.`,
      });
    } else if (answers.weight === 'heavy' && weight < 71) {
      caveats.push({
        priority: 76,
        ja: `一方、重量は ${weight}g とご希望より軽めの仕上がりです。`,
        en: `Note: At ${weight}g, it is lighter than the heavier 76g+ range you asked for.`,
      });
    }
  }

  // Q9 Side buttons unmet
  if (answers.sideButtons === 'three_plus' && !isMultiButtonMouse(dev)) {
    caveats.push({
      priority: 89,
      ja: '一方、多ボタン仕様ではなく標準的なサイドボタン構成です。',
      en: 'Note: It has a standard side-button layout rather than 3+ extra side buttons.',
    });
  }

  // Q10 Charging / Long battery unmet
  const isWiredOnly =
    answers.connectivityModes.length === 1 && answers.connectivityModes[0] === 'wired';
  if (!isWiredOnly && answers.charging === 'long_battery' && !isLongBatteryDevice(dev)) {
    const hrs = finitePos(dev.officialMaxHours1000Hz);
    if (hrs !== null && hrs < 65) {
      caveats.push({
        priority: 75,
        ja: `一方、公称バッテリー持ちは最大 ${hrs} 時間と標準的です。`,
        en: `Note: Official battery life is rated around ${hrs}h rather than extra-long endurance.`,
      });
    }
  }

  // Q11 Hand Width unmet
  if (answers.handWidth === 'narrow' && width !== null && width > 64.8) {
    caveats.push({
      priority: 73,
      ja: `一方、全幅は ${width}mm とやや太めの握り心地です。`,
      en: `Note: At ${width} mm wide, the grip feels slightly broader than narrow profiles.`,
    });
  } else if (answers.handWidth === 'wide' && width !== null && width < 61.5) {
    caveats.push({
      priority: 73,
      ja: `一方、全幅は ${width}mm と細身の握り心地です。`,
      en: `Note: At ${width} mm wide, the grip feels narrower than wide-hand profiles.`,
    });
  }

  // Q12 Palm Contact unmet (when no reference mouse)
  if (!referenceDevice && height !== null) {
    if (answers.palmContact === 'full' && height < 38.0) {
      caveats.push({
        priority: 74,
        ja: `一方、高さは ${height}mm と控えめで手のひらへの当たりは浅めです。`,
        en: `Note: Its ${height} mm profile sits relatively low with lighter palm fill.`,
      });
    } else if (answers.palmContact === 'minimal' && height > 40.3) {
      caveats.push({
        priority: 74,
        ja: `一方、高さは ${height}mm と高めで手のひらに当たりやすい形状です。`,
        en: `Note: Its ${height} mm hump is taller and makes fuller palm contact.`,
      });
    }
  }

  // Q13 Polling Rate unmet
  if (answers.polling === '8000') {
    if (maxPoll > 0 && maxPoll < 8000) {
      const pollLabel = maxPoll >= 1000 ? `${Math.round(maxPoll / 1000)}K` : `${maxPoll}Hz`;
      caveats.push({
        priority: 80,
        ja: `一方、最大ポーリングレートは ${pollLabel} 対応です。`,
        en: `Note: Maximum polling rate is ${pollLabel} rather than 8K.`,
      });
    } else if (maxPoll >= 8000 && explicitlyRequiresSeparate8kDongle(dev)) {
      caveats.push({
        priority: 71,
        ja: '一方、8K 動作には専用ドングルが別売となります。',
        en: 'Note: 8K wireless polling requires a separately sold dongle.',
      });
    }
  } else if (answers.polling === '4000' && maxPoll > 0 && maxPoll < 4000) {
    const pollLabel = maxPoll >= 1000 ? `${Math.round(maxPoll / 1000)}K` : `${maxPoll}Hz`;
    caveats.push({
      priority: 77,
      ja: `一方、最大ポーリングレートは ${pollLabel} 対応です。`,
      en: `Note: Maximum polling rate is ${pollLabel} rather than 4K+.`,
    });
  }

  caveats.sort((a, b) => b.priority - a.priority);
  const topCaveat = caveats[0] ? (lang === 'ja' ? caveats[0].ja : caveats[0].en) : null;

  return {
    positive,
    caveat: topCaveat,
  };
}

export function buildRecommendationSentence(
  candidate: ScoredCandidate,
  answers: FinderAnswers,
  referenceDevice: FinderDeviceItem | null,
  lang: 'ja' | 'en'
): string {
  const { positive, caveat } = buildRecommendationCopy(
    candidate,
    answers,
    referenceDevice,
    lang
  );
  return caveat ? `${positive} ${caveat}` : positive;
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
      if (!cand.device.imageUrl) continue;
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
