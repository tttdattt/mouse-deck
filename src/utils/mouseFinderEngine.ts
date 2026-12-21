import {
  ConnectivityFilterKey,
  SupportedDeviceItem,
  extractConnectivityModes,
} from './expandDevices';
import { ObjectiveSizeKey, getObjectiveSizeKey } from '../components/HardwareSpecsView';

export type FinderDeviceItem = SupportedDeviceItem & {
  supportLevel?: string | null;
};

export type UseCasePref =
  | 'fps_competitive'
  | 'all_round'
  | 'mmo_work'
  | 'office_portable'
  | 'any';
export type PerformanceTierPref = 'flagship' | 'high_end' | 'any';
export type GripStyle = 'palm' | 'claw' | 'fingertip' | 'any';
export type HandSize = 'small' | 'medium' | 'large' | 'any';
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
export type ShellPref = 'solid' | 'perforated' | 'magnesium' | 'any';
export type EraPref = 'recent' | 'all_eras';
export type SupportPref = 'all' | 'full_hid_only';

export type SensorTier = 'flagship' | 'high_end' | 'entry';

export interface FinderAnswers {
  useCase: UseCasePref;
  performanceTier: PerformanceTierPref;
  grip: GripStyle;
  handSize: HandSize;
  shape: ShapePref;
  weight: WeightPref;
  connectivity: ConnectivityPref;
  minPolling: PollingPref;
  switchType: SwitchTypePref;
  buttonPref: ButtonPref;
  shell: ShellPref;
  preferredBrands: string[];
  sizeClasses: ObjectiveSizeKey[];
  era: EraPref;
  supportPref: SupportPref;
}

export const DEFAULT_FINDER_ANSWERS: FinderAnswers = {
  useCase: 'any',
  performanceTier: 'any',
  grip: 'any',
  handSize: 'any',
  shape: 'any',
  weight: 'any',
  connectivity: 'any',
  minPolling: 'any',
  switchType: 'any',
  buttonPref: 'any',
  shell: 'any',
  preferredBrands: [],
  sizeClasses: [],
  era: 'recent',
  supportPref: 'all',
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
  | 'shell_fit'
  | 'long_battery'
  | 'recent_model'
  | 'brand_match';

export type RelaxedConstraintKey =
  | 'brands'
  | 'supportPref'
  | 'shell'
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
  score: number;
  rawScore: number;
  reasonKeys: MatchReasonTagKey[];
  sizeKey: ObjectiveSizeKey | null;
  sensorTier: SensorTier;
}

export interface FinderEvaluationResult {
  candidates: ScoredCandidate[];
  strictMatchCount: number;
  relaxedConstraints: RelaxedConstraintKey[];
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

/**
 * Classifies a mouse sensor into hardware performance tiers:
 * - 'flagship': PAW3950, XS-1, HERO 2, Focus Pro, 35K/36K/45K, AimPoint Pro, or maxIps >= 750
 * - 'high_end': PAW3395, PAW3399, Focus+, HERO 25K, BAMF 2, or maxIps >= 600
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
    key === 'エルゴノミクス' ||
    key === 'エルゴ' ||
    key === '非対称' ||
    key === '右手用'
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
  if (pref === 'light') return w >= 46 && w <= 55;
  if (pref === 'medium') return w >= 56 && w <= 65;
  return w >= 66;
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
  // wired_ok: wired-capable or wired-only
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
  // standard_5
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
 * official hand-size standard (measured from tip of middle finger to first wrist crease):
 * - S ('small'):  15–17.5 cm (<= 17.5 cm)
 * - M ('medium'): 17.5–19 cm
 * - L ('large'):  19 cm+
 */
export function getIdealLengthBounds(
  grip: GripStyle,
  handSize: HandSize
): [number, number] | null {
  if (grip === 'any' && handSize === 'any') return null;

  if (grip === 'palm') {
    if (handSize === 'small') return [115, 121]; // S: <= 17.5 cm
    if (handSize === 'medium') return [121, 127.5]; // M: 17.5–19 cm
    if (handSize === 'large') return [126.5, 135]; // L: 19 cm+
    return [120, 129];
  }
  if (grip === 'claw') {
    if (handSize === 'small') return [112, 119]; // S: <= 17.5 cm
    if (handSize === 'medium') return [118, 125]; // M: 17.5–19 cm
    if (handSize === 'large') return [123, 130]; // L: 19 cm+
    return [117, 125];
  }
  if (grip === 'fingertip') {
    if (handSize === 'small') return [96, 113]; // S: <= 17.5 cm
    if (handSize === 'medium') return [106, 118]; // M: 17.5–19 cm
    if (handSize === 'large') return [113, 122]; // L: 19 cm+
    return [102, 118];
  }

  // grip === 'any', handSize specified
  if (handSize === 'small') return [106, 118.9]; // S: <= 17.5 cm
  if (handSize === 'medium') return [119, 125.9]; // M: 17.5–19 cm
  return [126, 136]; // L: 19 cm+
}

function filterByActiveConstraints(
  devices: FinderDeviceItem[],
  answers: FinderAnswers,
  relaxed: Set<RelaxedConstraintKey>
): FinderDeviceItem[] {
  const brandSet = new Set(answers.preferredBrands.map((b) => b.trim().toLowerCase()));
  const minPollingNum = answers.minPolling === 'any' ? 0 : Number(answers.minPolling);

  return devices.filter((dev) => {
    // Performance tier hard filter
    if (!relaxed.has('performanceTier')) {
      const tier = classifySensorTier(dev);
      if (answers.performanceTier === 'flagship') {
        if (relaxed.has('performanceTierFlagship')) {
          if (tier === 'entry') return false;
        } else if (tier !== 'flagship') {
          return false;
        }
      } else if (answers.performanceTier === 'high_end') {
        if (tier === 'entry') return false;
      }
    }

    if (!relaxed.has('shape') && !matchesShapePref(dev, answers.shape)) {
      return false;
    }
    if (!relaxed.has('connectivity') && !matchesConnectivityPref(dev, answers.connectivity)) {
      return false;
    }
    if (!relaxed.has('weight') && !matchesWeightRange(dev, answers.weight)) {
      return false;
    }
    if (!relaxed.has('minPolling') && minPollingNum > 0) {
      if (getMaxPolling(dev) < minPollingNum) return false;
    }
    if (!relaxed.has('switchType') && !matchesSwitchPref(dev, answers.switchType)) {
      return false;
    }
    if (!relaxed.has('buttonPref') && !matchesButtonPref(dev, answers.buttonPref)) {
      return false;
    }
    if (!relaxed.has('shell') && !matchesShellPref(dev, answers.shell)) {
      return false;
    }
    if (!relaxed.has('sizeClasses') && answers.sizeClasses.length > 0) {
      const sz = getObjectiveSizeKey(dev.dimensionsMm, dev.sizeClass);
      if (!sz || !answers.sizeClasses.includes(sz)) return false;
    }
    if (!relaxed.has('brands') && brandSet.size > 0) {
      if (!brandSet.has(dev.brand.trim().toLowerCase())) return false;
    }
    if (!relaxed.has('supportPref') && !matchesSupportPref(dev, answers.supportPref)) {
      return false;
    }

    return true;
  });
}

function hasConstraintConfigured(answers: FinderAnswers, key: RelaxedConstraintKey): boolean {
  switch (key) {
    case 'brands':
      return answers.preferredBrands.length > 0;
    case 'supportPref':
      return answers.supportPref === 'full_hid_only';
    case 'shell':
      return answers.shell !== 'any';
    case 'switchType':
      return answers.switchType !== 'any';
    case 'minPolling':
      return answers.minPolling !== 'any';
    case 'sizeClasses':
      return answers.sizeClasses.length > 0;
    case 'buttonPref':
      return answers.buttonPref !== 'any';
    case 'performanceTierFlagship':
      return answers.performanceTier === 'flagship';
    case 'weight':
      return answers.weight !== 'any';
    case 'connectivity':
      return answers.connectivity !== 'any';
    case 'performanceTier':
      return answers.performanceTier !== 'any';
    case 'shape':
      return answers.shape !== 'any';
  }
}

const RELAXATION_ORDER: RelaxedConstraintKey[] = [
  'brands',
  'supportPref',
  'shell',
  'switchType',
  'minPolling',
  'sizeClasses',
  'buttonPref',
  'performanceTierFlagship',
  'weight',
  'connectivity',
  'performanceTier',
  'shape',
];

function scoreDevice(
  dev: FinderDeviceItem,
  answers: FinderAnswers,
  maxYear: number
): ScoredCandidate {
  let raw = 0;
  let maxPossible = 0;
  const reasons: Array<{ key: MatchReasonTagKey; weight: number }> = [];

  const sizeKey = getObjectiveSizeKey(dev.dimensionsMm, dev.sizeClass);
  const len = finitePos(dev.dimensionsMm?.length);
  const height = finitePos(dev.dimensionsMm?.height);
  const weight = finitePos(dev.weightGrams);
  const canonicalShape = normalizeCanonicalShape(dev.shape);
  const maxPoll = getMaxPolling(dev);
  const sensorTier = classifySensorTier(dev);
  const modes = extractConnectivityModes(dev);
  const buttonCount = finitePos(dev.buttonCount);
  const dongle8k = hasIncluded8kDongle(dev);
  const shellKind = classifyShellKind(dev);
  const longBattery = isLongBatteryDevice(dev);

  // 1. Sensor Performance Tier & Flagship Hardware (up to 24 pts)
  if (answers.performanceTier === 'flagship') {
    maxPossible += 24;
    if (sensorTier === 'flagship') {
      raw += 16;
      reasons.push({ key: 'flagship_sensor', weight: 22 });
    } else if (sensorTier === 'high_end') {
      raw += 9;
    } else {
      raw -= 8;
    }
    if (maxPoll >= 8000) {
      raw += 5;
      reasons.push({ key: 'flagship_polling', weight: 16 });
    } else if (maxPoll >= 4000) {
      raw += 2.5;
    }
    if (dongle8k) {
      raw += 3;
    }
  } else if (answers.performanceTier === 'high_end') {
    maxPossible += 18;
    if (sensorTier === 'flagship') {
      raw += 18;
      reasons.push({ key: 'flagship_sensor', weight: 18 });
    } else if (sensorTier === 'high_end') {
      raw += 15;
    } else {
      raw -= 6;
    }
  } else {
    maxPossible += 8;
    if (sensorTier === 'flagship') {
      raw += 8;
      reasons.push({ key: 'flagship_sensor', weight: 10 });
    } else if (sensorTier === 'high_end') {
      raw += 6;
    } else {
      raw += 2;
    }
  }

  // 2. Use Case Alignment (up to 20 pts)
  if (answers.useCase !== 'any') {
    maxPossible += 20;
    let ucPts = 0;

    if (answers.useCase === 'fps_competitive') {
      if (weight !== null && weight <= 52) ucPts += 6;
      else if (weight !== null && weight <= 62) ucPts += 4;
      else if (weight !== null && weight >= 80) ucPts -= 5;

      if (matchesButtonPref(dev, 'standard_5')) ucPts += 3;
      else if (buttonCount !== null && buttonCount >= 8) ucPts -= 4;

      if (maxPoll >= 8000) ucPts += 5;
      else if (maxPoll >= 4000) ucPts += 4;
      else if (maxPoll >= 1000) ucPts += 1.5;

      if (sensorTier === 'flagship') ucPts += 6;
      else if (sensorTier === 'high_end') ucPts += 4.5;
      else ucPts -= 16; // Keep entry sensors far away from competitive FPS top picks

      if (modes.includes('wireless') || (dev.maxPollingHzWireless ?? 0) > 0) {
        ucPts += 2;
      }
    } else if (answers.useCase === 'mmo_work') {
      if (buttonCount !== null && buttonCount >= 8) ucPts += 16;
      else if (buttonCount !== null && buttonCount >= 6) ucPts += 13;
      else ucPts += 2;

      if (modes.includes('bluetooth') || dev.supportsBluetooth) ucPts += 2;
      if (longBattery) ucPts += 2;
    } else if (answers.useCase === 'office_portable') {
      if (modes.includes('bluetooth') || dev.supportsBluetooth) ucPts += 10;
      if (shellKind.isSolid) ucPts += 4;
      if (longBattery) ucPts += 4;
      if (len !== null && len <= 122) ucPts += 2;
    } else if (answers.useCase === 'all_round') {
      const yr = finitePos(dev.releaseYear);
      if (yr !== null && yr >= maxYear - 2) ucPts += 6;
      if (weight !== null && weight >= 45 && weight <= 72) ucPts += 6;
      if (longBattery) ucPts += 4;
      if (sensorTier !== 'entry') ucPts += 4;
    }

    const clampedUc = Math.max(-12, Math.min(20, ucPts));
    raw += clampedUc;
    if (clampedUc >= 13) {
      reasons.push({ key: 'use_case_fit', weight: clampedUc + 2 });
    }
  }

  // 3. Grip + Hand Size Biomechanical Fit (up to 30 pts)
  const idealBounds = getIdealLengthBounds(answers.grip, answers.handSize);
  if (idealBounds) {
    maxPossible += 30;
    let fitPts = 11;
    if (len !== null) {
      const [lo, hi] = idealBounds;
      if (len >= lo && len <= hi) {
        fitPts = 22;
      } else {
        const dist = len < lo ? lo - len : len - hi;
        fitPts = Math.max(0, 22 - dist * 2.3);
      }
    } else if (sizeKey) {
      const targetSize: ObjectiveSizeKey =
        answers.handSize === 'small'
          ? 's'
          : answers.handSize === 'large'
            ? 'l'
            : answers.grip === 'fingertip'
              ? 'xs'
              : 'm';
      fitPts = sizeKey === targetSize ? 19 : 9;
    }

    if (answers.grip === 'palm') {
      if (height !== null && height >= 39.5) fitPts += 8;
      else if (height !== null && height >= 37.5) fitPts += 4;
      if (canonicalShape === 'ergonomic') fitPts += 3;
    } else if (answers.grip === 'claw') {
      if (height !== null && height >= 36.5 && height <= 41.5) fitPts += 8;
      else if (height !== null) fitPts += 4;
    } else if (answers.grip === 'fingertip') {
      if (canonicalShape === 'fingertip') fitPts += 10;
      else if (height !== null && height <= 37.5) fitPts += 8;
      else if (height !== null && height <= 39) fitPts += 4;
      if (weight !== null && weight <= 50) fitPts += 3;
    } else {
      fitPts += 6;
    }

    const cappedFit = Math.min(30, fitPts);
    raw += cappedFit;
    if (cappedFit >= 21) {
      if (answers.grip !== 'any') reasons.push({ key: 'grip_fit', weight: cappedFit });
      if (answers.handSize !== 'any') reasons.push({ key: 'size_fit', weight: cappedFit - 1 });
    }
  } else {
    maxPossible += 8;
    raw += len !== null ? 6.5 : 4;
  }

  // 4. Shape Preference (up to 16 pts)
  if (answers.shape !== 'any') {
    maxPossible += 16;
    if (matchesShapePref(dev, answers.shape)) {
      raw += 16;
      reasons.push({ key: 'shape_fit', weight: 17 });
    }
  }

  // 5. Weight Preference (up to 16 pts)
  if (answers.weight !== 'any') {
    maxPossible += 16;
    if (matchesWeightRange(dev, answers.weight)) {
      raw += 16;
      reasons.push({ key: 'weight_fit', weight: 17 });
    } else if (weight !== null) {
      const dist =
        answers.weight === 'ultralight'
          ? Math.max(0, weight - 45)
          : answers.weight === 'light'
            ? weight < 46
              ? 46 - weight
              : Math.max(0, weight - 55)
            : answers.weight === 'medium'
              ? weight < 56
                ? 56 - weight
                : Math.max(0, weight - 65)
              : Math.max(0, 66 - weight);
      raw += Math.max(0, 12 - dist * 1.4);
    }
  } else {
    maxPossible += 5;
    if (weight !== null && weight <= 65) raw += 5;
    else if (weight !== null) raw += 3;
  }

  // 6. Connectivity & Battery (up to 14 pts)
  if (answers.connectivity !== 'any') {
    maxPossible += 14;
    if (matchesConnectivityPref(dev, answers.connectivity)) {
      raw += 14;
      reasons.push({
        key: answers.connectivity === 'wireless_long_battery' ? 'long_battery' : 'connectivity_fit',
        weight: 15,
      });
    } else if (answers.connectivity === 'wireless_long_battery' && modes.includes('wireless')) {
      raw += 6;
    }
  } else {
    maxPossible += 4;
    raw += modes.includes('wireless') ? 4 : 2;
  }

  // 7. Polling Rate (up to 14 pts — extra bonus for 8K dongle included)
  if (answers.minPolling !== 'any') {
    maxPossible += 14;
    const reqHz = Number(answers.minPolling);
    if (maxPoll >= reqHz) {
      raw += 11;
      if (answers.minPolling === '8000' && dongle8k) {
        raw += 3;
      } else if (answers.minPolling !== '8000') {
        raw += 2;
      }
      reasons.push({ key: 'flagship_polling', weight: 15 });
    }
  } else {
    maxPossible += 4;
    if (maxPoll >= 8000) raw += 4;
    else if (maxPoll >= 4000) raw += 3;
    else if (maxPoll >= 1000) raw += 1.5;
  }

  // 8. Switch Type (up to 10 pts)
  if (answers.switchType !== 'any') {
    maxPossible += 10;
    if (matchesSwitchPref(dev, answers.switchType)) {
      raw += 10;
      reasons.push({ key: 'switch_fit', weight: 14 });
    }
  }

  // 9. Button Count (up to 12 pts)
  if (answers.buttonPref !== 'any') {
    maxPossible += 12;
    if (matchesButtonPref(dev, answers.buttonPref)) {
      raw += 12;
      reasons.push({ key: 'button_fit', weight: 14 });
    }
  }

  // 10. Shell Material (up to 10 pts)
  if (answers.shell !== 'any') {
    maxPossible += 10;
    if (matchesShellPref(dev, answers.shell)) {
      raw += 10;
      reasons.push({ key: 'shell_fit', weight: 13 });
    }
  }

  // 11. Step 12 Optional Refinements (Size Classes, Brands, Era)
  if (answers.sizeClasses.length > 0) {
    maxPossible += 12;
    if (sizeKey && answers.sizeClasses.includes(sizeKey)) {
      raw += 12;
      reasons.push({ key: 'size_fit', weight: 16 });
    }
  }

  if (answers.preferredBrands.length > 0) {
    maxPossible += 12;
    const bLower = dev.brand.trim().toLowerCase();
    if (answers.preferredBrands.some((b) => b.trim().toLowerCase() === bLower)) {
      raw += 12;
      reasons.push({ key: 'brand_match', weight: 15 });
    }
  }

  // Era + tightly capped stapleSignal (max 2 pts so colorful entry mice never beat flagships)
  maxPossible += 12;
  const yr = finitePos(dev.releaseYear);
  const editionCount = dev.editions?.length ?? 0;
  const colorCount = dev.editions
    ? dev.editions.reduce((sum, ed) => sum + ed.colors.length, 0)
    : (dev.variations?.length ?? 0);
  const stapleSignal = Math.min(
    2,
    Math.max(0, editionCount - 1) * 0.6 + Math.min(1.4, colorCount * 0.25)
  );

  if (answers.era === 'recent') {
    let eraPts = 2;
    if (yr !== null) {
      const age = Math.max(0, maxYear - yr);
      if (age === 0) eraPts = 10;
      else if (age === 1) eraPts = 9;
      else if (age === 2) eraPts = 6.5;
      else if (age === 3) eraPts = 3.5;
    }
    raw += Math.min(12, eraPts + stapleSignal);
    if (yr !== null && yr >= maxYear - 1) {
      reasons.push({ key: 'recent_model', weight: 10 });
    }
  } else {
    const baseEra = yr !== null && yr >= maxYear - 3 ? 8 : 7;
    raw += Math.min(12, baseEra + stapleSignal);
  }

  // Subtle completeness tie-breaker
  const completeness =
    (dev.imageUrl ? 1.0 : 0) +
    (dev.dimensionsMm ? 0.8 : 0) +
    (dev.weightGrams ? 0.6 : 0) +
    (dev.sensor ? 0.4 : 0);

  const ratio = maxPossible > 0 ? Math.max(0, Math.min(1, raw / maxPossible)) : 0.75;
  const normalizedScore = Math.max(52, Math.min(99, Math.round(54 + ratio * 45)));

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

  return {
    device: dev,
    score: normalizedScore,
    rawScore: raw + completeness,
    reasonKeys,
    sizeKey,
    sensorTier,
  };
}

/**
 * Evaluates all catalog devices against the 12-step Finder answers with
 * sensor-tier gating, graceful priority relaxation when strict matches = 0,
 * and gentle brand diversity across top picks.
 */
export function evaluateFinderMatches(
  devices: FinderDeviceItem[],
  answers: FinderAnswers
): FinderEvaluationResult {
  if (devices.length === 0) {
    return { candidates: [], strictMatchCount: 0, relaxedConstraints: [] };
  }

  let maxYear = 0;
  for (const dev of devices) {
    const yr = finitePos(dev.releaseYear);
    if (yr !== null && yr > maxYear) maxYear = yr;
  }
  if (maxYear <= 0) maxYear = new Date().getFullYear();

  const relaxedSet = new Set<RelaxedConstraintKey>();
  const relaxedOrder: RelaxedConstraintKey[] = [];

  let matchedPool = filterByActiveConstraints(devices, answers, relaxedSet);
  const strictMatchCount = matchedPool.length;

  if (matchedPool.length === 0) {
    for (const key of RELAXATION_ORDER) {
      if (!hasConstraintConfigured(answers, key)) continue;
      relaxedSet.add(key);
      relaxedOrder.push(key);
      matchedPool = filterByActiveConstraints(devices, answers, relaxedSet);
      if (matchedPool.length > 0) break;
    }
    if (matchedPool.length === 0) {
      matchedPool = devices;
    }
  }

  const scored = matchedPool.map((dev) => scoreDevice(dev, answers, maxYear));
  scored.sort(
    (a, b) =>
      b.rawScore - a.rawScore ||
      b.score - a.score ||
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
        penalty += 3.5;
      } else if (n >= 2 && recentBrands[n - 2] === bKey) {
        penalty += 1.5;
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

  return {
    candidates: diversified,
    strictMatchCount,
    relaxedConstraints: relaxedOrder,
  };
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
