import {
  ConnectivityFilterKey,
  SupportedDeviceItem,
  extractConnectivityModes,
} from './expandDevices';
import { ObjectiveSizeKey, getObjectiveSizeKey } from '../components/HardwareSpecsView';

export type GripStyle = 'palm' | 'claw' | 'fingertip' | 'any';
export type HandSize = 'small' | 'medium' | 'large' | 'any';
export type ShapePref = 'symmetrical' | 'ergonomic' | 'any';
export type WeightPref = 'ultralight' | 'light' | 'standard' | 'any';
export type ConnectivityPref = 'wireless_24g' | 'bluetooth_needed' | 'wired_ok' | 'any';
export type EraPref = 'recent' | 'all_eras';

export type PollingPref = 'any' | '8000' | '4000' | '1000';
export type ShellPref = 'any' | 'solid' | 'perforated' | 'magnesium';
export type BatteryPref = 'any' | 'long';

export interface FinderAnswers {
  grip: GripStyle;
  handSize: HandSize;
  shape: ShapePref;
  weight: WeightPref;
  connectivity: ConnectivityPref;
  era: EraPref;
  sizeClasses: ObjectiveSizeKey[];
  minPolling: PollingPref;
  shell: ShellPref;
  batteryPriority: BatteryPref;
  preferredBrands: string[];
}

export const DEFAULT_FINDER_ANSWERS: FinderAnswers = {
  grip: 'any',
  handSize: 'any',
  shape: 'any',
  weight: 'any',
  connectivity: 'any',
  era: 'recent',
  sizeClasses: [],
  minPolling: 'any',
  shell: 'any',
  batteryPriority: 'any',
  preferredBrands: [],
};

export type MatchReasonTagKey =
  | 'grip_fit'
  | 'size_fit'
  | 'shape_fit'
  | 'weight_fit'
  | 'connectivity_fit'
  | 'recent_model'
  | 'flagship_polling'
  | 'shell_fit'
  | 'long_battery'
  | 'brand_match';

export type RelaxedConstraintKey =
  | 'brands'
  | 'shell'
  | 'battery'
  | 'minPolling'
  | 'sizeClasses'
  | 'weight'
  | 'connectivity'
  | 'shape';

export interface ScoredCandidate {
  device: SupportedDeviceItem;
  score: number;
  rawScore: number;
  reasonKeys: MatchReasonTagKey[];
  sizeKey: ObjectiveSizeKey | null;
}

export interface FinderEvaluationResult {
  candidates: ScoredCandidate[];
  strictMatchCount: number;
  relaxedConstraints: RelaxedConstraintKey[];
}

export type SubRecommendationAngle = 'alt_brand' | 'alt_lighter' | 'alt_size' | 'alt_pick';

export interface SubRecommendationItem {
  device: SupportedDeviceItem;
  angle: SubRecommendationAngle;
  sizeKey: ObjectiveSizeKey | null;
}

export function countActiveAdvancedOptions(answers: FinderAnswers): number {
  let count = 0;
  if (answers.sizeClasses.length > 0) count += 1;
  if (answers.minPolling !== 'any') count += 1;
  if (answers.shell !== 'any') count += 1;
  if (answers.batteryPriority !== 'any') count += 1;
  if (answers.preferredBrands.length > 0) count += 1;
  return count;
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
    name.includes('magnesium');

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

function finitePos(val: number | null | undefined): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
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
  if (pref === 'light') return w >= 46 && w <= 60;
  return w >= 61;
}

function matchesConnectivityPref(dev: SupportedDeviceItem, pref: ConnectivityPref): boolean {
  if (pref === 'any') return true;
  const modes: ConnectivityFilterKey[] = extractConnectivityModes(dev);
  if (pref === 'wireless_24g') {
    return modes.includes('wireless') || (dev.maxPollingHzWireless ?? 0) > 0;
  }
  if (pref === 'bluetooth_needed') {
    return modes.includes('bluetooth') || dev.supportsBluetooth === true;
  }
  // wired_ok: any device that supports wired (including wired-only or dual-mode USB-C)
  return modes.includes('wired') || (dev.maxPollingHzWired ?? 0) > 0 || modes.length === 0;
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

function getIdealLengthBounds(grip: GripStyle, handSize: HandSize): [number, number] | null {
  if (grip === 'any' && handSize === 'any') return null;

  if (grip === 'palm') {
    if (handSize === 'small') return [116, 122];
    if (handSize === 'medium') return [121, 128];
    if (handSize === 'large') return [126, 134];
    return [120, 129];
  }
  if (grip === 'claw') {
    if (handSize === 'small') return [113, 120];
    if (handSize === 'medium') return [118, 125];
    if (handSize === 'large') return [123, 129];
    return [117, 125];
  }
  if (grip === 'fingertip') {
    if (handSize === 'small') return [98, 114];
    if (handSize === 'medium') return [106, 118];
    if (handSize === 'large') return [113, 121];
    return [102, 118];
  }
  // grip === 'any', handSize specified
  if (handSize === 'small') return [108, 118.9];
  if (handSize === 'medium') return [119, 125.9];
  return [126, 136];
}

function filterByActiveConstraints(
  devices: SupportedDeviceItem[],
  answers: FinderAnswers,
  relaxed: Set<RelaxedConstraintKey>
): SupportedDeviceItem[] {
  const brandSet = new Set(answers.preferredBrands.map((b) => b.trim().toLowerCase()));
  const minPollingNum = answers.minPolling === 'any' ? 0 : Number(answers.minPolling);

  return devices.filter((dev) => {
    if (!relaxed.has('shape') && !matchesShapePref(dev, answers.shape)) {
      return false;
    }
    if (!relaxed.has('connectivity') && !matchesConnectivityPref(dev, answers.connectivity)) {
      return false;
    }
    if (!relaxed.has('weight') && !matchesWeightRange(dev, answers.weight)) {
      return false;
    }
    if (!relaxed.has('sizeClasses') && answers.sizeClasses.length > 0) {
      const sz = getObjectiveSizeKey(dev.dimensionsMm, dev.sizeClass);
      if (!sz || !answers.sizeClasses.includes(sz)) return false;
    }
    if (!relaxed.has('minPolling') && minPollingNum > 0) {
      if (getMaxPolling(dev) < minPollingNum) return false;
    }
    if (!relaxed.has('shell') && !matchesShellPref(dev, answers.shell)) {
      return false;
    }
    if (!relaxed.has('battery') && answers.batteryPriority === 'long') {
      if (!isLongBatteryDevice(dev)) return false;
    }
    if (!relaxed.has('brands') && brandSet.size > 0) {
      if (!brandSet.has(dev.brand.trim().toLowerCase())) return false;
    }
    return true;
  });
}

function hasConstraintConfigured(answers: FinderAnswers, key: RelaxedConstraintKey): boolean {
  switch (key) {
    case 'brands':
      return answers.preferredBrands.length > 0;
    case 'shell':
      return answers.shell !== 'any';
    case 'battery':
      return answers.batteryPriority === 'long';
    case 'minPolling':
      return answers.minPolling !== 'any';
    case 'sizeClasses':
      return answers.sizeClasses.length > 0;
    case 'weight':
      return answers.weight !== 'any';
    case 'connectivity':
      return answers.connectivity !== 'any';
    case 'shape':
      return answers.shape !== 'any';
  }
}

const RELAXATION_ORDER: RelaxedConstraintKey[] = [
  'battery',
  'shell',
  'minPolling',
  'brands',
  'sizeClasses',
  'weight',
  'connectivity',
  'shape',
];

function scoreDevice(
  dev: SupportedDeviceItem,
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

  // 1. Grip + Hand Size biomechanical fit (up to 32 pts)
  const idealBounds = getIdealLengthBounds(answers.grip, answers.handSize);
  if (idealBounds) {
    maxPossible += 32;
    let fitPts = 12;
    if (len !== null) {
      const [lo, hi] = idealBounds;
      if (len >= lo && len <= hi) {
        fitPts = 24;
      } else {
        const dist = len < lo ? lo - len : len - hi;
        fitPts = Math.max(0, 24 - dist * 2.4);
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
      fitPts = sizeKey === targetSize ? 20 : 10;
    }

    // Height & specialized shape synergy for grip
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

    const cappedFit = Math.min(32, fitPts);
    raw += cappedFit;
    if (cappedFit >= 23) {
      if (answers.grip !== 'any') reasons.push({ key: 'grip_fit', weight: cappedFit });
      if (answers.handSize !== 'any') reasons.push({ key: 'size_fit', weight: cappedFit - 1 });
    }
  } else {
    maxPossible += 10;
    raw += len !== null ? 8 : 5;
  }

  // 2. Shape preference (up to 18 pts)
  if (answers.shape !== 'any') {
    maxPossible += 18;
    if (matchesShapePref(dev, answers.shape)) {
      raw += 18;
      reasons.push({ key: 'shape_fit', weight: 18 });
    }
  }

  // 3. Weight preference (up to 18 pts)
  if (answers.weight !== 'any') {
    maxPossible += 18;
    if (matchesWeightRange(dev, answers.weight)) {
      raw += 18;
      reasons.push({ key: 'weight_fit', weight: 18 });
    } else if (weight !== null) {
      const dist =
        answers.weight === 'ultralight'
          ? Math.max(0, weight - 45)
          : answers.weight === 'light'
            ? weight < 46
              ? 46 - weight
              : Math.max(0, weight - 60)
            : Math.max(0, 61 - weight);
      raw += Math.max(0, 14 - dist * 1.4);
    }
  } else {
    maxPossible += 6;
    if (weight !== null && weight <= 65) raw += 6;
    else if (weight !== null) raw += 4;
  }

  // 4. Connectivity (up to 14 pts)
  if (answers.connectivity !== 'any') {
    maxPossible += 14;
    if (matchesConnectivityPref(dev, answers.connectivity)) {
      raw += 14;
      reasons.push({ key: 'connectivity_fit', weight: 14 });
    }
  } else {
    maxPossible += 4;
    if (extractConnectivityModes(dev).includes('wireless')) raw += 4;
    else raw += 2;
  }

  // 5. Era & flagship quality (up to 14 pts)
  maxPossible += 14;
  const yr = finitePos(dev.releaseYear);
  const editionCount = dev.editions?.length ?? 0;
  const colorCount = dev.editions
    ? dev.editions.reduce((sum, ed) => sum + ed.colors.length, 0)
    : (dev.variations?.length ?? 0);
  const stapleSignal = Math.min(6, Math.max(0, editionCount - 1) * 2 + Math.min(4, colorCount * 0.7));

  if (answers.era === 'recent') {
    let eraPts = 3;
    if (yr !== null) {
      const age = Math.max(0, maxYear - yr);
      if (age === 0) eraPts = 11;
      else if (age === 1) eraPts = 10;
      else if (age === 2) eraPts = 7;
      else if (age === 3) eraPts = 4;
    }
    raw += Math.min(14, eraPts + stapleSignal * 0.5);
    if (yr !== null && yr >= maxYear - 1) {
      reasons.push({ key: 'recent_model', weight: 11 });
    }
  } else {
    const baseEra = yr !== null && yr >= maxYear - 3 ? 8 : 7;
    raw += Math.min(14, baseEra + stapleSignal);
  }

  // 6. Advanced Options
  if (answers.sizeClasses.length > 0) {
    maxPossible += 14;
    if (sizeKey && answers.sizeClasses.includes(sizeKey)) {
      raw += 14;
      reasons.push({ key: 'size_fit', weight: 16 });
    }
  }

  if (answers.minPolling !== 'any') {
    maxPossible += 10;
    const reqHz = Number(answers.minPolling);
    if (maxPoll >= reqHz) {
      raw += 10;
      reasons.push({ key: 'flagship_polling', weight: 12 });
    }
  } else if (maxPoll >= 4000) {
    maxPossible += 4;
    raw += 4;
    reasons.push({ key: 'flagship_polling', weight: 7 });
  } else {
    maxPossible += 4;
    raw += maxPoll >= 1000 ? 2 : 0;
  }

  if (answers.shell !== 'any') {
    maxPossible += 10;
    if (matchesShellPref(dev, answers.shell)) {
      raw += 10;
      reasons.push({ key: 'shell_fit', weight: 13 });
    }
  }

  if (answers.batteryPriority === 'long') {
    maxPossible += 10;
    if (isLongBatteryDevice(dev)) {
      raw += 10;
      reasons.push({ key: 'long_battery', weight: 13 });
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

  // Slight tie-breaker for rich spec completeness + real photo availability
  const completeness =
    (dev.imageUrl ? 1.5 : 0) +
    (dev.dimensionsMm ? 1.0 : 0) +
    (dev.weightGrams ? 0.8 : 0) +
    (dev.sensor ? 0.5 : 0);

  const ratio = maxPossible > 0 ? Math.min(1, raw / maxPossible) : 0.75;
  const normalizedScore = Math.max(52, Math.min(99, Math.round(54 + ratio * 45)));

  // Deduplicate reason tags and keep top 3–4 strongest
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
  };
}

/**
 * Evaluates all catalog devices against user answers, applying graceful constraint
 * relaxation when strict matches equal 0, and gentle brand diversity across top picks.
 */
export function evaluateFinderMatches(
  devices: SupportedDeviceItem[],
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

  // Light diversity re-ordering so consecutive top picks showcase distinct brands where scores are close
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
  allDevices: SupportedDeviceItem[],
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

  // Angle 1: Similar shape & length from a different brand
  const altBrand = availablePool
    .filter((d) => {
      if (d.brand.trim().toLowerCase() === baseBrand) return false;
      if (baseShape && normalizeCanonicalShape(d.shape) !== baseShape) return false;
      const dLen = finitePos(d.dimensionsMm?.length);
      if (baseLen !== null && dLen !== null && Math.abs(dLen - baseLen) > 4.5) return false;
      return Boolean(d.imageUrl);
    })
    .sort((a, b) => {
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
        const aLenDiff =
          baseLen !== null && finitePos(a.dimensionsMm?.length) !== null
            ? Math.abs((a.dimensionsMm?.length ?? baseLen) - baseLen)
            : 6;
        const bLenDiff =
          baseLen !== null && finitePos(b.dimensionsMm?.length) !== null
            ? Math.abs((b.dimensionsMm?.length ?? baseLen) - baseLen)
            : 6;
        return (
          aLenDiff - bLenDiff ||
          (a.weightGrams ?? 999) - (b.weightGrams ?? 999)
        );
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
      .sort((a, b) => (b.releaseYear ?? 0) - (a.releaseYear ?? 0))[0];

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
