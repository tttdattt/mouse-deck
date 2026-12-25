import {
  DEFAULT_FINDER_ANSWERS,
  DEFAULT_REFERENCE_ADJUSTMENTS,
  FinderAnswers,
  FinderDeviceItem,
  FinderMode,
  FinderQuestionId,
  ScoredCandidate,
  classifyShellKind,
  classifySwitchType,
} from './mouseFinderEngine';
import { extractConnectivityModes } from './expandDevices';

/**
 * 3-tier question role taxonomy:
 * - 'gate': Must-have purchase filters (connectivity, left-handedness, side button count, min polling rate)
 * - 'fit': Core personal fit criteria that differentiate people (reference diff, pain points, grip, movement, hand size, shape, palm support)
 * - 'preference': Tie-breaking trade-off preferences (battery vs weight, shell holes/material, click feel, release freshness)
 */
export type FinderQuestionRole = 'gate' | 'fit' | 'preference';

export type ExtendedFinderQuestionId =
  | FinderQuestionId
  | 'movementStyle'
  | 'shellPreference'
  | 'clickFeel'
  | 'releaseFreshness';

export type ReferencePainPoint =
  | 'pinky_cramp'
  | 'slippery'
  | 'click_too_heavy'
  | 'click_too_light'
  | 'side_button_misclick'
  | 'side_button_hard_to_press'
  | 'palm_fatigue';

export type AimStylePref = 'wrist' | 'arm' | 'mixed' | 'any';
export type LiftFrequencyPref = 'often' | 'sometimes' | 'rarely' | 'any';
export type ConnectivityMatchMode = 'all' | 'any';
export type ShellHolesPref = 'solid' | 'perforated_ok' | 'any';
export type ShellMaterialPref = 'resin' | 'metal_carbon' | 'any';
export type ClickFeelPref = 'light_fast' | 'crisp_firm' | 'any';
export type ReleaseFreshnessPref = 'prefer_new' | 'any';

/**
 * Extended answer container built directly on top of `FinderAnswers` from `mouseFinderEngine.ts`
 * so the existing scoring engine continues to work untouched while exposing structured fields
 * for the upcoming 3-layer scoring update.
 */
export interface ExtendedFinderAnswers extends FinderAnswers {
  /** Optional pain points with the reference mouse (separate from side-button count gate). */
  referencePainPoints: ReferencePainPoint[];
  /** Primary mouse movement style (wrist / arm / mixed). */
  aimStyle: AimStylePref;
  /** Independent lift-and-reposition frequency (compatible with wrist or arm aim). */
  liftFrequency: LiftFrequencyPref;
  /** Multi-select connectivity semantics when 2+ modes are selected: AND ('all') vs OR ('any'). */
  connectivityMatchMode: ConnectivityMatchMode;
  /** Shell appearance preference (solid vs perforated). */
  shellHoles: ShellHolesPref;
  /** Shell material preference (resin vs magnesium/carbon), kept separate from hole design. */
  shellMaterial: ShellMaterialPref;
  /** Subjective click feel preference without hardcoding optical vs mechanical assumptions. */
  clickFeel: ClickFeelPref;
  /** Optional preference for recent releases without penalizing new brands as "non-classic". */
  releaseFreshness: ReleaseFreshnessPref;
}

export const DEFAULT_EXTENDED_FINDER_ANSWERS: ExtendedFinderAnswers = {
  ...DEFAULT_FINDER_ANSWERS,
  referenceAdjust: { ...DEFAULT_REFERENCE_ADJUSTMENTS },
  referencePainPoints: [],
  aimStyle: 'any',
  liftFrequency: 'any',
  connectivityMatchMode: 'all',
  shellHoles: 'any',
  shellMaterial: 'any',
  clickFeel: 'any',
  releaseFreshness: 'any',
};

export function createInitialExtendedAnswers(): ExtendedFinderAnswers {
  return {
    ...DEFAULT_EXTENDED_FINDER_ANSWERS,
    referenceAdjust: { ...DEFAULT_REFERENCE_ADJUSTMENTS },
    connectivityModes: [],
    referencePainPoints: [],
  };
}

export const QUESTION_ROLE_MAP: Record<ExtendedFinderQuestionId, FinderQuestionRole> = {
  referenceMouse: 'fit',
  referenceAdjust: 'fit',
  useCase: 'fit',
  grip: 'fit',
  movementStyle: 'fit',
  handSize: 'fit',
  connectivity: 'gate',
  shape: 'fit',
  weight: 'fit',
  sideButtons: 'gate',
  charging: 'preference',
  shellPreference: 'preference',
  handWidth: 'fit',
  palmContact: 'fit',
  polling: 'gate',
  clickFeel: 'preference',
  releaseFreshness: 'preference',
};

export function isWiredOnlyConnectivity(answers: ExtendedFinderAnswers): boolean {
  return (
    answers.connectivityModes.length === 1 && answers.connectivityModes[0] === 'wired'
  );
}

/**
 * Returns the contradiction-free active question sequence for the selected mode and answers.
 * - Quick (6–7 questions): referenceMouse -> (referenceAdjust) -> useCase -> grip -> movementStyle -> handSize -> connectivity (+leftHanded)
 * - Normal (+4–5 questions): shape -> (weight if no ref) -> sideButtons -> (charging if not wired-only) -> shellPreference
 * - Deep (+4–5 questions): handWidth -> (palmContact if no ref) -> polling -> clickFeel -> releaseFreshness
 */
export function getExtendedActiveQuestions(
  mode: FinderMode,
  answers: ExtendedFinderAnswers
): ExtendedFinderQuestionId[] {
  const hasRef = Boolean(answers.referenceMouseId);
  const wiredOnly = isWiredOnlyConnectivity(answers);

  const list: ExtendedFinderQuestionId[] = ['referenceMouse'];
  if (hasRef) {
    list.push('referenceAdjust');
  }
  list.push('useCase', 'grip', 'movementStyle', 'handSize', 'connectivity');

  if (mode === 'quick') return list;

  list.push('shape');
  if (!hasRef) {
    list.push('weight');
  }
  list.push('sideButtons');
  if (!wiredOnly) {
    list.push('charging');
  }
  list.push('shellPreference');

  if (mode === 'normal') return list;

  list.push('handWidth');
  if (!hasRef) {
    list.push('palmContact');
  }
  list.push('polling', 'clickFeel', 'releaseFreshness');

  return list;
}

/**
 * Maps extended answers back into a clean `FinderAnswers` object for the existing engine,
 * keeping side-button pain points synchronized with `referenceAdjust.sideButtons`.
 */
export function toEngineAnswers(answers: ExtendedFinderAnswers): FinderAnswers {
  const hasMisclick = answers.referencePainPoints.includes('side_button_misclick');
  const hasHardToPress = answers.referencePainPoints.includes('side_button_hard_to_press');
  const syncedSideButtons = hasMisclick
    ? 'fewer_misclicks'
    : hasHardToPress
      ? 'better_more'
      : 'ok';

  return {
    referenceMouseId: answers.referenceMouseId,
    referenceAdjust: {
      ...answers.referenceAdjust,
      sideButtons: syncedSideButtons,
    },
    useCase: answers.useCase,
    grip: answers.grip,
    handSize: answers.handSize,
    connectivityModes: answers.connectivityModes,
    leftHanded: answers.leftHanded,
    shape: answers.shape,
    weight: answers.weight,
    sideButtons: answers.sideButtons,
    charging: answers.charging,
    handWidth: answers.handWidth,
    palmContact: answers.palmContact,
    polling: answers.polling,
    referencePainPoints: answers.referencePainPoints,
    aimStyle: answers.aimStyle,
    liftFrequency: answers.liftFrequency,
    connectivityMatchMode: answers.connectivityMatchMode,
    shellHoles: answers.shellHoles,
    shellMaterial: answers.shellMaterial,
    clickFeel: answers.clickFeel,
    releaseFreshness: answers.releaseFreshness,
  };
}

// ============================================================================
// Results Screen Presentation Helpers: Sibling Folding & Conditional Diversity
// ============================================================================

export type CandidateRoleTag =
  | 'top_match'
  | 'alt_brand'
  | 'lighter_pick'
  | 'steady_pick'
  | 'runner_up';

export interface CandidateSiblingItem {
  candidate: ScoredCandidate;
  diffParts: string[];
}

export interface CandidateGroup {
  primary: ScoredCandidate;
  siblings: CandidateSiblingItem[];
  roleTag: CandidateRoleTag | null;
}

function normalizeShapeBucket(shape: string | null | undefined): 'sym' | 'ergo' | 'other' {
  const s = (shape ?? '').trim().toLowerCase();
  if (!s) return 'other';
  if (s.includes('ergo') || s.includes('asym')) return 'ergo';
  if (s.includes('sym') || s.includes('ambi')) return 'sym';
  return 'other';
}

function normalizeBaseSeriesName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(8k|4k|2k|1k|wireless|wired|pro|ultra|se|edition|lite|carbon|magnesium|dongle)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function areNearIdenticalSiblings(a: FinderDeviceItem, b: FinderDeviceItem): boolean {
  if (a.brand.trim().toLowerCase() !== b.brand.trim().toLowerCase()) return false;

  const shapeA = normalizeShapeBucket(a.shape);
  const shapeB = normalizeShapeBucket(b.shape);
  if (shapeA !== 'other' && shapeB !== 'other' && shapeA !== shapeB) return false;

  const dimA = a.dimensionsMm;
  const dimB = b.dimensionsMm;
  if (dimA && dimB) {
    const dl = Math.abs(dimA.length - dimB.length);
    const dw = Math.abs(dimA.width - dimB.width);
    const dh = Math.abs(dimA.height - dimB.height);
    return dl <= 1.5 && dw <= 1.5 && dh <= 1.5;
  }

  const baseA = normalizeBaseSeriesName(a.displayName);
  const baseB = normalizeBaseSeriesName(b.displayName);
  return baseA.length >= 3 && baseA === baseB;
}

function buildSiblingDiffParts(
  sibling: FinderDeviceItem,
  primary: FinderDeviceItem,
  lang: 'ja' | 'en'
): string[] {
  const parts: string[] = [];

  if (
    typeof sibling.weightGrams === 'number' &&
    typeof primary.weightGrams === 'number' &&
    Math.abs(sibling.weightGrams - primary.weightGrams) >= 2
  ) {
    const diff = Math.round(sibling.weightGrams - primary.weightGrams);
    parts.push(`${diff > 0 ? '+' : ''}${diff} g`);
  }

  const sibPoll = Math.max(sibling.maxPollingHzWireless || 0, sibling.maxPollingHzWired || 0);
  const priPoll = Math.max(primary.maxPollingHzWireless || 0, primary.maxPollingHzWired || 0);
  if (sibPoll > 0 && sibPoll !== priPoll) {
    const hzText = sibPoll >= 1000 ? `${Math.round(sibPoll / 1000)}K` : `${sibPoll}Hz`;
    parts.push(lang === 'ja' ? `最大 ${hzText}` : `${hzText} max`);
  }

  const sibModes = extractConnectivityModes(sibling);
  const priModes = extractConnectivityModes(primary);
  if (sibModes.includes('bluetooth') && !priModes.includes('bluetooth')) {
    parts.push(lang === 'ja' ? 'Bluetooth 対応' : 'Bluetooth');
  } else if (
    sibModes.length === 1 &&
    sibModes[0] === 'wired' &&
    priModes.includes('wireless')
  ) {
    parts.push(lang === 'ja' ? '有線モデル' : 'Wired');
  }

  const sibShell = classifyShellKind(sibling);
  const priShell = classifyShellKind(primary);
  if (sibShell.isMagnesium && !priShell.isMagnesium) {
    parts.push(lang === 'ja' ? '金属・カーボン' : 'Metal / Carbon');
  } else if (sibShell.isPerforated && !priShell.isPerforated) {
    parts.push(lang === 'ja' ? '穴あき' : 'Perforated');
  } else if (sibShell.isSolid && !priShell.isSolid) {
    parts.push(lang === 'ja' ? '穴なし' : 'Solid shell');
  }

  const sibSw = classifySwitchType(sibling);
  const priSw = classifySwitchType(primary);
  if (parts.length < 2 && sibSw !== null && sibSw !== priSw) {
    if (sibSw === 'optical') parts.push(lang === 'ja' ? '光学スイッチ' : 'Optical');
    else if (sibSw === 'mechanical') parts.push(lang === 'ja' ? 'メカニカル' : 'Mechanical');
  }

  if (parts.length === 0 && sibling.releaseYear && sibling.releaseYear !== primary.releaseYear) {
    parts.push(`${sibling.releaseYear}`);
  }

  return parts.slice(0, 2);
}

function getScoreGap(reference: ScoredCandidate, candidate: ScoredCandidate): number {
  if (reference.score !== null && candidate.score !== null) {
    return reference.score - candidate.score;
  }
  return (reference.rawScore - candidate.rawScore) * 100;
}

/**
 * Groups near-identical sibling variants under their highest-scoring representative,
 * then applies conditional top-4 diversity ONLY when score gaps are genuinely close
 * (<= 3 points) so strong natural rankings are never distorted.
 */
export function buildGroupedResultCandidates(
  candidates: ScoredCandidate[],
  options: {
    lang: 'ja' | 'en';
    allowBrandDiversity: boolean;
  }
): CandidateGroup[] {
  const { lang, allowBrandDiversity } = options;
  const groups: CandidateGroup[] = [];

  for (const cand of candidates) {
    const existing = groups.find((g) => areNearIdenticalSiblings(g.primary.device, cand.device));
    if (existing) {
      existing.siblings.push({
        candidate: cand,
        diffParts: buildSiblingDiffParts(cand.device, existing.primary.device, lang),
      });
    } else {
      groups.push({
        primary: cand,
        siblings: [],
        roleTag: null,
      });
    }
  }

  if (groups.length === 0) return groups;

  // Never promote a strictly lower displayed-% candidate ahead of a higher displayed-% one.
  // Role tags only reorder exact displayed-% ties (delta === 0) or label natural order in-place.
  const CLOSE_SCORE_DELTA = 0;
  const result = [...groups];

  // Slot #1 is always the highest-scoring representative
  result[0] = { ...result[0], roleTag: 'top_match' };
  const topDevice = result[0].primary.device;
  const topBrand = topDevice.brand.trim().toLowerCase();

  // Slot #2: Conditional different-brand contender (ONLY if within CLOSE_SCORE_DELTA of natural #2)
  if (result.length >= 2) {
    const naturalSecond = result[1];
    const secondBrand = naturalSecond.primary.device.brand.trim().toLowerCase();

    if (allowBrandDiversity && secondBrand !== topBrand) {
      result[1] = { ...naturalSecond, roleTag: 'alt_brand' };
    } else if (allowBrandDiversity) {
      const closeAltIdx = result.findIndex(
        (g, idx) =>
          idx >= 2 &&
          idx <= 10 &&
          g.primary.device.brand.trim().toLowerCase() !== topBrand &&
          getScoreGap(naturalSecond.primary, g.primary) <= CLOSE_SCORE_DELTA
      );
      if (closeAltIdx >= 2) {
        const [promoted] = result.splice(closeAltIdx, 1);
        result.splice(1, 0, { ...promoted, roleTag: 'alt_brand' });
      } else {
        result[1] = { ...naturalSecond, roleTag: 'runner_up' };
      }
    } else {
      result[1] = { ...naturalSecond, roleTag: 'runner_up' };
    }
  }

  // Slot #3 & #4: Conditional lighter / steadier angle ONLY within CLOSE_SCORE_DELTA
  const topWeight = topDevice.weightGrams ?? null;
  const topLength = topDevice.dimensionsMm?.length ?? null;
  const topBattery = topDevice.officialMaxHours1000Hz ?? null;

  const isLighterAngle = (dev: FinderDeviceItem): boolean => {
    const lighterWeight =
      topWeight !== null &&
      typeof dev.weightGrams === 'number' &&
      dev.weightGrams <= topWeight - 5;
    const shorterLength =
      topLength !== null &&
      dev.dimensionsMm !== null &&
      dev.dimensionsMm !== undefined &&
      dev.dimensionsMm.length <= topLength - 3;
    return lighterWeight || shorterLength;
  };

  const isSteadierAngle = (dev: FinderDeviceItem): boolean => {
    const longerBattery =
      topBattery !== null &&
      typeof dev.officialMaxHours1000Hz === 'number' &&
      dev.officialMaxHours1000Hz >= topBattery + 20;
    const heavierSteady =
      topWeight !== null &&
      typeof dev.weightGrams === 'number' &&
      dev.weightGrams >= topWeight + 5;
    const ergoVsSym =
      normalizeShapeBucket(topDevice.shape) === 'sym' &&
      normalizeShapeBucket(dev.shape) === 'ergo';
    return longerBattery || heavierSteady || ergoVsSym;
  };

  let assignedLighter = false;
  let assignedSteady = false;

  for (const slotIdx of [2, 3]) {
    if (result.length <= slotIdx) break;
    const natural = result[slotIdx];

    if (!assignedLighter && isLighterAngle(natural.primary.device)) {
      result[slotIdx] = { ...natural, roleTag: 'lighter_pick' };
      assignedLighter = true;
      continue;
    }
    if (!assignedSteady && isSteadierAngle(natural.primary.device)) {
      result[slotIdx] = { ...natural, roleTag: 'steady_pick' };
      assignedSteady = true;
      continue;
    }

    if (!assignedLighter) {
      const idx = result.findIndex(
        (g, i) =>
          i > slotIdx &&
          i <= 10 &&
          isLighterAngle(g.primary.device) &&
          getScoreGap(natural.primary, g.primary) <= CLOSE_SCORE_DELTA
      );
      if (idx > slotIdx) {
        const [promoted] = result.splice(idx, 1);
        result.splice(slotIdx, 0, { ...promoted, roleTag: 'lighter_pick' });
        assignedLighter = true;
        continue;
      }
    }

    if (!assignedSteady) {
      const idx = result.findIndex(
        (g, i) =>
          i > slotIdx &&
          i <= 10 &&
          isSteadierAngle(g.primary.device) &&
          getScoreGap(natural.primary, g.primary) <= CLOSE_SCORE_DELTA
      );
      if (idx > slotIdx) {
        const [promoted] = result.splice(idx, 1);
        result.splice(slotIdx, 0, { ...promoted, roleTag: 'steady_pick' });
        assignedSteady = true;
        continue;
      }
    }
  }

  return result;
}
