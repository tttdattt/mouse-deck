import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL } from '../constants/links';
import { WebSiteHeader } from './WebSiteHeader';
import { GripGuideDiagram, HandMeasureDiagram, HandWidthDiagram } from './FinderGuideDiagrams';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import {
  DeviceSpecsModal,
  formatObjectiveSizeClass,
  formatShapeSize,
} from './HardwareSpecsView';
import {
  ColorPresetItem,
  ModelEditionPreset,
  MouseDimensionsMm,
  SupportedDeviceCatalogItem,
} from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import {
  DeviceEditionItem,
  catalogItemToSupportedDevice,
  expandDevicesWithEditions,
  extractConnectivityModes,
  normalizeColorPresetsList,
  normalizeEditions,
} from '../utils/expandDevices';
import {
  ChargingPref,
  ConnectivityOption,
  DEFAULT_REFERENCE_ADJUSTMENTS,
  FinderAnswers,
  FinderDeviceItem,
  FinderMode,
  GripStyle,
  HandSize,
  HandWidth,
  PalmContactPref,
  PollingPref,
  ReferenceLengthDir,
  ReferencePalmDir,
  ReferenceWeightDir,
  ReferenceWidthDir,
  ScoredCandidate,
  ShapePref,
  SideButtonPref,
  UseCasePref,
  WeightPref,
  buildRecommendationCopy,
  buildSubRecommendations,
  classifyShellKind,
  classifySwitchType,
  evaluateFinderMatches,
  hasAnyReferenceAdjustment,
} from '../utils/mouseFinderEngine';
import {
  AimStylePref,
  CandidateGroup,
  ClickFeelPref,
  ConnectivityMatchMode,
  ExtendedFinderAnswers,
  ExtendedFinderQuestionId,
  LiftFrequencyPref,
  QUESTION_ROLE_MAP,
  ReferencePainPoint,
  ShellHolesPref,
  ShellMaterialPref,
  buildGroupedResultCandidates,
  createInitialExtendedAnswers,
  getExtendedActiveQuestions,
  isWiredOnlyConnectivity,
  toEngineAnswers,
} from '../utils/mouseFinderFlow';

export interface MouseFinderPageProps {
  mode?: 'web' | 'app';
  onBack?: () => void;
  onBackToHome?: () => void;
  onOpenDevices?: () => void;
  onOpenCompare?: (deviceIds?: string[]) => void;
  onEnterDemo?: () => void;
  onOpenAbout?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
  appCatalogItems?: SupportedDeviceCatalogItem[];
  colorPresetsMap?: Record<string, ColorPresetItem[]>;
  editionPresetsMap?: Record<string, ModelEditionPreset[] | DeviceEditionItem[]>;
}

type AlignMode = 'center' | 'rear' | 'front';
type TintColorId = 'orange' | 'cyan' | 'lime' | 'rose' | 'violet';
type TintId = 'natural' | TintColorId;
type ResultEraFilter = 'all' | 'recent' | 'classic';
type ResultShellFilter = 'all' | 'solid' | 'perforated' | 'magnesium';
type ResultSwitchFilter = 'all' | 'optical' | 'mechanical';
type ClawSubtypePref = 'rear' | 'middle' | 'fingertip_leaning' | 'none';
type ExtendedSideButtonPref =
  | 'none'
  | 'one_plus'
  | 'exact_two'
  | 'two_plus'
  | 'three_plus'
  | 'any';
type ExtendedReleasePref = 'prefer_new' | 'prefer_classic' | 'any';

interface CompareSlot {
  deviceId: string;
  visible: boolean;
  opacity: number; // 0.15 - 1.0
  useTint: boolean;
  tint: TintColorId;
}

const TINT_COLOR_PRESETS: Array<{ id: TintColorId; hex: string; filter: string }> = [
  {
    id: 'orange',
    hex: '#FF5500',
    filter:
      'grayscale(1) sepia(1) saturate(4.5) hue-rotate(-22deg) brightness(1.02) drop-shadow(0 0 1.4px rgba(255,85,0,0.9))',
  },
  {
    id: 'cyan',
    hex: '#38BDF8',
    filter:
      'grayscale(1) sepia(1) saturate(4) hue-rotate(165deg) brightness(1.08) drop-shadow(0 0 1.4px rgba(56,189,248,0.9))',
  },
  {
    id: 'lime',
    hex: '#A3E635',
    filter:
      'grayscale(1) sepia(1) saturate(3.8) hue-rotate(42deg) brightness(1.06) drop-shadow(0 0 1.4px rgba(163,230,53,0.9))',
  },
  {
    id: 'rose',
    hex: '#F43F5E',
    filter:
      'grayscale(1) sepia(1) saturate(4.2) hue-rotate(305deg) brightness(1.04) drop-shadow(0 0 1.4px rgba(244,63,94,0.9))',
  },
  {
    id: 'violet',
    hex: '#C084FC',
    filter:
      'grayscale(1) sepia(1) saturate(3.8) hue-rotate(235deg) brightness(1.06) drop-shadow(0 0 1.4px rgba(192,132,252,0.9))',
  },
];

const TINT_PRESETS: Array<{ id: TintId; hex: string; filter: string }> = [
  { id: 'natural', hex: '#E4E4E7', filter: 'none' },
  ...TINT_COLOR_PRESETS,
];

const DEFAULT_SLOT_TINTS: TintColorId[] = ['orange', 'cyan', 'lime'];
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DEVICES_API_URL = '/api/devices';
const CANDIDATES_PER_PAGE = 4;
const MAX_FOLDED_SIBLINGS_PER_GROUP = 4;
const MAX_COMPARE_SLOTS = 3;

function limitFoldedSiblingsForUi(groups: CandidateGroup[]): CandidateGroup[] {
  const capped: CandidateGroup[] = [];
  const overflow: CandidateGroup[] = [];

  for (const group of groups) {
    if (group.siblings.length <= MAX_FOLDED_SIBLINGS_PER_GROUP) {
      capped.push(group);
    } else {
      capped.push({
        ...group,
        siblings: group.siblings.slice(0, MAX_FOLDED_SIBLINGS_PER_GROUP),
      });
      for (const extra of group.siblings.slice(MAX_FOLDED_SIBLINGS_PER_GROUP)) {
        overflow.push({
          primary: extra.candidate,
          siblings: [],
          roleTag: null,
        });
      }
    }
  }

  return overflow.length > 0 ? [...capped, ...overflow] : capped;
}
// Every MOUSE DECK top-down transparent image uses 1 mm = 3.2 px on a 512x512 canvas.
// 3.2 / 512 = 0.00625 => 0.625% of canvas height per 1 mm.
const CANVAS_PX = 512;
const PX_PER_MM = 3.2;
const PCT_PER_MM = (PX_PER_MM / CANVAS_PX) * 100;

const FINDER_MODES_ORDER: FinderMode[] = ['quick', 'normal', 'deep'];

function encodeFinderStateToParam(
  finderMode: FinderMode,
  answers: ExtendedFinderAnswers
): string | null {
  try {
    const initial = createInitialExtendedAnswers();
    const diff: Record<string, unknown> = {};
    for (const key of Object.keys(answers) as Array<keyof ExtendedFinderAnswers>) {
      if (JSON.stringify(answers[key]) !== JSON.stringify(initial[key])) {
        diff[key] = answers[key];
      }
    }
    const payload = JSON.stringify({ m: finderMode, d: diff });
    const bytes = new TextEncoder().encode(payload);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return null;
  }
}

function decodeFinderStateFromSearch(search: string): {
  mode: FinderMode;
  answers: ExtendedFinderAnswers;
  openResults: boolean;
} | null {
  try {
    const params = new URLSearchParams(search);
    if (params.get('res') !== '1') return null;
    const raw = params.get('s');
    const base = createInitialExtendedAnswers();
    if (!raw) {
      return { mode: 'normal', answers: base, openResults: true };
    }
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const binary = atob(normalized + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      m?: unknown;
      d?: Partial<ExtendedFinderAnswers>;
    };
    const mode: FinderMode =
      parsed.m === 'quick' || parsed.m === 'normal' || parsed.m === 'deep'
        ? parsed.m
        : 'normal';
    const merged: ExtendedFinderAnswers = {
      ...base,
      ...(parsed.d && typeof parsed.d === 'object' ? parsed.d : {}),
      referenceAdjust: {
        ...DEFAULT_REFERENCE_ADJUSTMENTS,
        ...(parsed.d?.referenceAdjust && typeof parsed.d.referenceAdjust === 'object'
          ? parsed.d.referenceAdjust
          : {}),
      },
      connectivityModes: Array.isArray(parsed.d?.connectivityModes)
        ? parsed.d.connectivityModes
        : base.connectivityModes,
      referencePainPoints: Array.isArray(parsed.d?.referencePainPoints)
        ? parsed.d.referencePainPoints
        : base.referencePainPoints,
    };
    return { mode, answers: merged, openResults: true };
  } catch {
    return null;
  }
}

function asTrimmedString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function asDimensionsMm(val: unknown): MouseDimensionsMm | null {
  if (!val || typeof val !== 'object') return null;
  const obj = val as Record<string, unknown>;
  const length = asFiniteNumber(obj.length);
  const width = asFiniteNumber(obj.width);
  const height = asFiniteNumber(obj.height);
  if (
    length === null ||
    width === null ||
    height === null ||
    length <= 0 ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { length, width, height };
}

function asStringArray(val: unknown): string[] | null {
  if (!Array.isArray(val)) return null;
  const items = val
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return items.length > 0 ? items : null;
}

function normalizeDeviceItem(raw: unknown): FinderDeviceItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const displayName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';
  const brand = typeof obj.brand === 'string' ? obj.brand.trim() : '';
  if (!id || !displayName) return null;

  return {
    id,
    displayName,
    brand: brand || 'Other',
    imageUrl: asTrimmedString(obj.imageUrl),
    sensor: asTrimmedString(obj.sensor),
    maxIps: asFiniteNumber(obj.maxIps),
    maxAccelG: asFiniteNumber(obj.maxAccelG),
    mcu: asTrimmedString(obj.mcu),
    mainSwitch: asTrimmedString(obj.mainSwitch),
    encoder: asTrimmedString(obj.encoder),
    weightGrams: asFiniteNumber(obj.weightGrams),
    weightLabel: asTrimmedString(obj.weightLabel),
    dimensionsMm: asDimensionsMm(obj.dimensionsMm),
    shape: asTrimmedString(obj.shape),
    sizeClass: asTrimmedString(obj.sizeClass),
    shellMaterial: asTrimmedString(obj.shellMaterial),
    coating: asTrimmedString(obj.coating),
    feet: asTrimmedString(obj.feet),
    buttonCount: asFiniteNumber(obj.buttonCount),
    connectivity: asStringArray(obj.connectivity),
    supportsBluetooth:
      typeof obj.supportsBluetooth === 'boolean' ? obj.supportsBluetooth : null,
    bluetoothVersion: asTrimmedString(obj.bluetoothVersion),
    minDpi: asFiniteNumber(obj.minDpi),
    maxDpi: asFiniteNumber(obj.maxDpi) ?? 0,
    dpiStep: asFiniteNumber(obj.dpiStep),
    maxPollingHzWireless: asFiniteNumber(obj.maxPollingHzWireless) ?? 0,
    maxPollingHzWired: asFiniteNumber(obj.maxPollingHzWired),
    batteryCapacityMah: asFiniteNumber(obj.batteryCapacityMah),
    officialMaxHours1000Hz: asFiniteNumber(obj.officialMaxHours1000Hz),
    includedDongle: asTrimmedString(obj.includedDongle),
    releaseYear: asFiniteNumber(obj.releaseYear),
    bmsCalibrationTier: asTrimmedString(obj.bmsCalibrationTier) ?? undefined,
    variations: normalizeColorPresetsList(obj.variations),
    editions: normalizeEditions(obj.editions),
    supportLevel: asTrimmedString(obj.supportLevel),
  };
}

function parseDevicesPayload(raw: unknown): FinderDeviceItem[] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid devices response');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.devices)) {
    throw new Error('Missing devices array');
  }
  return obj.devices
    .map(normalizeDeviceItem)
    .filter((item): item is FinderDeviceItem => item !== null);
}

function formatHzCompact(hz: number | null | undefined): string {
  if (typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return '—';
  if (hz >= 1000 && hz % 1000 === 0) return `${hz / 1000}K`;
  if (hz >= 1000) return `${Number((hz / 1000).toFixed(1))}K`;
  return `${Math.round(hz)}Hz`;
}

function formatPollingSummary(dev: FinderDeviceItem, lang: Language): string {
  const w = dev.maxPollingHzWireless;
  const c = dev.maxPollingHzWired;
  const wirelessLabel = lang === 'ja' ? '無線' : 'Wireless';
  const wiredLabel = lang === 'ja' ? '有線' : 'Wired';
  const parts: string[] = [];
  if (typeof w === 'number' && Number.isFinite(w) && w > 0) {
    parts.push(`${wirelessLabel} ${formatHzCompact(w)}`);
  }
  if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
    parts.push(`${wiredLabel} ${formatHzCompact(c)}`);
  }
  return parts.length > 0 ? parts.join(' / ') : '—';
}

function hasLeadingBrand(brand: string | null | undefined, displayName: string): boolean {
  const b = brand?.trim().toLowerCase() ?? '';
  const n = displayName.trim().toLowerCase();
  if (!b || !n) return false;
  return n === b || n.startsWith(`${b} `) || n.startsWith(`${b}-`) || n.startsWith(`${b}/`);
}

function formatBrandAndModel(brand: string | null | undefined, displayName: string): string {
  const b = brand?.trim() ?? '';
  if (!b || hasLeadingBrand(b, displayName)) return displayName;
  return `${b} ${displayName}`;
}

function formatDimensionsWithClass(dev: FinderDeviceItem, lang: Language): string {
  const dims = dev.dimensionsMm;
  const sizeLabel = formatObjectiveSizeClass(dims, dev.sizeClass, lang, { shortEn: true });
  if (dims) {
    const dimText = `${dims.length} × ${dims.width} × ${dims.height} mm`;
    if (sizeLabel) {
      return lang === 'ja' ? `${sizeLabel}（${dimText}）` : `${sizeLabel} (${dimText})`;
    }
    return dimText;
  }
  return sizeLabel ?? '—';
}

function formatDimensionsOnly(dev: FinderDeviceItem): string {
  const dims = dev.dimensionsMm;
  if (!dims) return '—';
  return `${dims.length} × ${dims.width} × ${dims.height} mm`;
}

function formatConnectivitySummary(dev: FinderDeviceItem, lang: Language): string {
  const modes = extractConnectivityModes(dev);
  if (modes.length === 0) return '—';
  return modes
    .map((m) => {
      if (m === 'wireless') return lang === 'ja' ? '2.4GHz 無線' : '2.4GHz Wireless';
      if (m === 'bluetooth') return 'Bluetooth';
      return lang === 'ja' ? '有線' : 'Wired';
    })
    .join(' / ');
}

function formatDeltaMm(
  val: number | null | undefined,
  base: number | null | undefined,
  lang: Language
): string {
  if (
    typeof val !== 'number' ||
    !Number.isFinite(val) ||
    typeof base !== 'number' ||
    !Number.isFinite(base)
  ) {
    return '—';
  }
  const diff = Number((val - base).toFixed(1));
  if (Math.abs(diff) < 0.05) return lang === 'ja' ? '同じ' : 'Same';
  return `${diff > 0 ? '+' : ''}${diff} mm`;
}

function formatDeltaGrams(
  val: number | null | undefined,
  base: number | null | undefined,
  lang: Language
): string {
  if (
    typeof val !== 'number' ||
    !Number.isFinite(val) ||
    typeof base !== 'number' ||
    !Number.isFinite(base)
  ) {
    return '—';
  }
  const diff = Number((val - base).toFixed(1));
  if (Math.abs(diff) < 0.05) return lang === 'ja' ? '同じ' : 'Same';
  return `${diff > 0 ? '+' : ''}${diff} g`;
}

function buildRecommendationBullets(
  candidate: ScoredCandidate,
  answers: FinderAnswers,
  referenceDevice: FinderDeviceItem | null,
  lang: Language,
  fallbackPositive: string
): string[] {
  const dev = candidate.device;
  const bullets: string[] = [];
  const dims = dev.dimensionsMm;
  const weight = typeof dev.weightGrams === 'number' && Number.isFinite(dev.weightGrams) && dev.weightGrams > 0
    ? Math.round(dev.weightGrams)
    : null;
  const sizeLabel = formatObjectiveSizeClass(dims, dev.sizeClass, lang, { shortEn: true });
  const shapeSize = formatShapeSize(dev.shape, dev.sizeClass, lang, dims);
  const modes = extractConnectivityModes(dev);

  // 1. Reference mouse delta (if reference mouse selected)
  if (referenceDevice && referenceDevice.id !== dev.id) {
    const refWeight =
      typeof referenceDevice.weightGrams === 'number' && referenceDevice.weightGrams > 0
        ? Math.round(referenceDevice.weightGrams)
        : null;
    if (weight !== null && refWeight !== null) {
      const diffW = weight - refWeight;
      if (diffW <= -2) {
        bullets.push(
          lang === 'ja'
            ? `今のマウスより ${Math.abs(diffW)}g 軽量（${weight}g）`
            : `${Math.abs(diffW)}g lighter than your current mouse (${weight}g)`
        );
      } else if (diffW >= 2 && answers.referenceAdjust.weight === 'heavier') {
        bullets.push(
          lang === 'ja'
            ? `今のマウスより ${diffW}g 重めで安定感あり（${weight}g）`
            : `${diffW}g heavier for added stability (${weight}g)`
        );
      } else if (Math.abs(diffW) <= 3) {
        bullets.push(
          lang === 'ja'
            ? `今のマウスとほぼ同じ重量感（${weight}g）`
            : `Similar weight to your current mouse (${weight}g)`
        );
      }
    }

    if (dims && referenceDevice.dimensionsMm) {
      const dLen = Number((dims.length - referenceDevice.dimensionsMm.length).toFixed(1));
      if (answers.referenceAdjust.length === 'shorter' && dLen <= -1.2) {
        bullets.push(
          lang === 'ja'
            ? `全長が約 ${Math.abs(dLen)}mm 短く取り回しやすい`
            : `About ${Math.abs(dLen)} mm shorter for easier handling`
        );
      } else if (answers.referenceAdjust.length === 'longer' && dLen >= 1.2) {
        bullets.push(
          lang === 'ja'
            ? `全長が約 ${dLen}mm 長くゆとりのある握り心地`
            : `About ${dLen} mm longer for fuller support`
        );
      } else if (Math.abs(dLen) <= 2.5) {
        bullets.push(
          lang === 'ja'
            ? `今のマウスに近い全長 ${dims.length}mm で乗り換えやすい`
            : `Close to your current length (${dims.length} mm) for an easy switch`
        );
      }
    }
  }

  // 2. Grip / shape / size fit
  const gripText =
    answers.grip === 'palm'
      ? lang === 'ja'
        ? 'かぶせ持ち'
        : 'palm grip'
      : answers.grip === 'claw'
        ? lang === 'ja'
          ? 'つかみ持ち'
          : 'claw grip'
        : answers.grip === 'fingertip'
          ? lang === 'ja'
            ? 'つまみ持ち'
            : 'fingertip grip'
          : null;

  if (gripText && shapeSize) {
    bullets.push(
      lang === 'ja'
        ? `${gripText}に合う${shapeSize}シェイプ`
        : `${shapeSize} shape suited for ${gripText}`
    );
  } else if (shapeSize) {
    bullets.push(
      lang === 'ja'
        ? `${shapeSize}の扱いやすい形状`
        : `Balanced ${shapeSize} shape`
    );
  } else if (sizeLabel && dims) {
    bullets.push(
      lang === 'ja'
        ? `${sizeLabel}サイズ（全長 ${dims.length}mm）`
        : `${sizeLabel} size (${dims.length} mm length)`
    );
  }

  // 3. Polling rate / weight / connectivity highlight
  const maxWireless = dev.maxPollingHzWireless ?? 0;
  const maxWired = dev.maxPollingHzWired ?? 0;
  if (
    (answers.polling === '8000' || answers.polling === '4000') &&
    (maxWireless >= 4000 || maxWired >= 4000)
  ) {
    const pollingLabel = formatPollingSummary(dev, lang);
    bullets.push(
      lang === 'ja'
        ? `希望の高速ポーリング対応（${pollingLabel}）`
        : `Meets your polling target (${pollingLabel})`
    );
  } else if (maxWireless >= 8000 || maxWired >= 8000) {
    const pollingLabel = formatPollingSummary(dev, lang);
    bullets.push(
      lang === 'ja' ? `高ポーリング対応（${pollingLabel}）` : `High polling support (${pollingLabel})`
    );
  } else if (answers.connectivityModes.includes('bluetooth') && modes.includes('bluetooth')) {
    bullets.push(
      modes.includes('wireless')
        ? lang === 'ja'
          ? 'Bluetooth と 2.4GHz 無線の両対応'
          : 'Supports both Bluetooth and 2.4GHz wireless'
        : lang === 'ja'
          ? 'Bluetooth 接続に対応'
          : 'Supports Bluetooth connectivity'
    );
  } else if (weight !== null && bullets.length < 3) {
    if (weight <= 55) {
      bullets.push(
        lang === 'ja'
          ? `${weight}g の軽量ボディで素早く動かせる`
          : `Lightweight ${weight}g build for quick flicks`
      );
    } else if (weight <= 68) {
      bullets.push(
        lang === 'ja'
          ? `${weight}g で軽さと安定感のバランスが良好`
          : `Balanced ${weight}g weight for speed and control`
      );
    } else {
      bullets.push(
        lang === 'ja'
          ? `${weight}g の安定した操作感`
          : `Stable ${weight}g feel`
      );
    }
  }

  if (bullets.length < 2 && modes.length > 0) {
    const connText = formatConnectivitySummary(dev, lang);
    bullets.push(lang === 'ja' ? `${connText}に対応` : `${connText} connectivity`);
  }

  const deduped = Array.from(new Set(bullets.filter((b) => b.trim().length > 0))).slice(0, 3);
  return deduped.length > 0 ? deduped : [fallbackPositive];
}

function getTintPreset(id: TintId) {
  return TINT_PRESETS.find((t) => t.id === id) ?? TINT_PRESETS[0];
}

/**
 * Selects 2–3 real top-down catalog mice with contrasting physical lengths so the
 * MOUSE FINDER mode-selection visual displays authentic 1 mm = 3.2 px overlays
 * using real product photography instead of hand-drawn SVG curves.
 */
function pickLandingPreviewDevices(devices: FinderDeviceItem[]): FinderDeviceItem[] {
  const eligible = devices.filter(
    (d) =>
      Boolean(d.imageUrl) &&
      Boolean(d.dimensionsMm) &&
      (d.dimensionsMm?.length ?? 0) >= 95 &&
      (d.dimensionsMm?.length ?? 0) <= 138
  );
  if (eligible.length === 0) return [];

  const picked: FinderDeviceItem[] = [];
  const usedIds = new Set<string>();

  const tryPickByKeywords = (patterns: string[]) => {
    for (const pat of patterns) {
      const found = eligible.find(
        (d) =>
          !usedIds.has(d.id) &&
          `${d.brand} ${d.displayName}`.toLowerCase().includes(pat)
      );
      if (found) {
        usedIds.add(found.id);
        picked.push(found);
        return true;
      }
    }
    return false;
  };

  // Prefer iconic, immediately recognizable mainstream flagships across Large / Medium / Compact
  tryPickByKeywords(['viper v3 pro', 'deathadder v3 pro', 'zowie ec2']);
  tryPickByKeywords(['g pro x superlight 2', 'superlight 2', 'maya x', 'vaxee xe']);
  tryPickByKeywords(['x2 crazylight', 'op1 8k', 'op1w', 'hitscan hyperlight', 'sora v2', 'maya']);

  if (picked.length < 3) {
    const byLength = [...eligible]
      .filter((d) => !usedIds.has(d.id))
      .sort((a, b) => (b.dimensionsMm?.length ?? 0) - (a.dimensionsMm?.length ?? 0));

    const indices =
      byLength.length >= 3
        ? [0, Math.floor(byLength.length / 2), byLength.length - 1]
        : byLength.map((_, idx) => idx);

    for (const idx of indices) {
      if (picked.length >= 3) break;
      const cand = byLength[idx];
      if (cand && !usedIds.has(cand.id)) {
        usedIds.add(cand.id);
        picked.push(cand);
      }
    }
  }

  // Sort largest -> smallest so the largest silhouette sits at back and compact sits cleanly in front
  return picked.sort(
    (a, b) => (b.dimensionsMm?.length ?? 0) - (a.dimensionsMm?.length ?? 0)
  );
}

export const MouseFinderPage: React.FC<MouseFinderPageProps> = ({
  mode = 'web',
  onBack,
  onBackToHome,
  onOpenDevices,
  onOpenCompare,
  onEnterDemo,
  onOpenAbout,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
  appCatalogItems,
  colorPresetsMap: externalColorPresetsMap,
  editionPresetsMap: externalEditionPresetsMap,
}) => {
  const { lang, t } = useI18n();
  const isAppMode = mode === 'app';

  // Dataset loading (identical between Web /api/devices and App catalog)
  const [webDevices, setWebDevices] = useState<FinderDeviceItem[]>([]);
  const [webStatus, setWebStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [fetchNonce, setFetchNonce] = useState<number>(0);

  const [loadedColorPresets, setLoadedColorPresets] = useState<
    Record<string, ColorPresetItem[]>
  >({});
  const [loadedEditionPresets, setLoadedEditionPresets] = useState<
    Record<string, ModelEditionPreset[] | DeviceEditionItem[]>
  >({});
  const [appPresetsLoaded, setAppPresetsLoaded] = useState<boolean>(
    Boolean(externalColorPresetsMap && externalEditionPresetsMap)
  );
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isAppMode) return;
    if (externalColorPresetsMap && externalEditionPresetsMap) {
      setAppPresetsLoaded(true);
      return;
    }
    let cancelled = false;
    void Promise.all([
      externalColorPresetsMap
        ? Promise.resolve(externalColorPresetsMap)
        : mouseApi.loadColorPresets().catch((): Record<string, ColorPresetItem[]> => ({})),
      externalEditionPresetsMap
        ? Promise.resolve(externalEditionPresetsMap)
        : mouseApi.loadEditionPresets().catch((): Record<string, ModelEditionPreset[]> => ({})),
    ])
      .then(([colorsMap, editionsMap]) => {
        if (cancelled) return;
        if (!externalColorPresetsMap && colorsMap && typeof colorsMap === 'object') {
          setLoadedColorPresets(colorsMap);
        }
        if (!externalEditionPresetsMap && editionsMap && typeof editionsMap === 'object') {
          setLoadedEditionPresets(editionsMap);
        }
      })
      .finally(() => {
        if (!cancelled) setAppPresetsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAppMode, externalColorPresetsMap, externalEditionPresetsMap]);

  useEffect(() => {
    if (isAppMode) return;
    const controller = new AbortController();
    setWebStatus('loading');

    const loadDevices = async () => {
      try {
        const res = await fetch(DEVICES_API_URL, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: unknown = await res.json();
        const parsed = parseDevicesPayload(json);
        if (!mountedRef.current) return;
        setWebDevices(expandDevicesWithEditions(parsed) as FinderDeviceItem[]);
        setWebStatus('ready');
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!mountedRef.current) return;
        setWebStatus('error');
      }
    };

    void loadDevices();
    return () => controller.abort();
  }, [isAppMode, fetchNonce]);

  const effectiveColorPresetsMap = externalColorPresetsMap ?? loadedColorPresets;
  const effectiveEditionPresetsMap = externalEditionPresetsMap ?? loadedEditionPresets;

  const appDevices = useMemo<FinderDeviceItem[]>(() => {
    if (!isAppMode) return [];
    const rawItems = Array.isArray(appCatalogItems) ? appCatalogItems : [];
    const converted: FinderDeviceItem[] = rawItems.map((item) => {
      const base = catalogItemToSupportedDevice(
        item,
        effectiveColorPresetsMap,
        effectiveEditionPresetsMap
      );
      const rawSupportLevel = (item as SupportedDeviceCatalogItem & { supportLevel?: unknown })
        .supportLevel;
      const specSupportLevel = (item.spec as { supportLevel?: unknown } | null | undefined)
        ?.supportLevel;
      return {
        ...base,
        supportLevel: asTrimmedString(rawSupportLevel) ?? asTrimmedString(specSupportLevel),
      };
    });
    return expandDevicesWithEditions(converted) as FinderDeviceItem[];
  }, [isAppMode, appCatalogItems, effectiveColorPresetsMap, effectiveEditionPresetsMap]);

  const devices = isAppMode ? appDevices : webDevices;
  const status: 'loading' | 'ready' | 'error' = isAppMode
    ? appPresetsLoaded
      ? 'ready'
      : 'loading'
    : webStatus;

  const deviceById = useMemo(() => {
    const map = new Map<string, FinderDeviceItem>();
    for (const dev of devices) {
      map.set(dev.id, dev);
    }
    return map;
  }, [devices]);

  const landingPreviewDevices = useMemo(
    () => pickLandingPreviewDevices(devices),
    [devices]
  );

  // Restore shared diagnosis URL if present (?res=1&s=...)
  const restoredFromUrl = useMemo(
    () =>
      !isAppMode && typeof window !== 'undefined'
        ? decodeFinderStateFromSearch(window.location.search)
        : null,
    // Intentionally read initial URL query once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // 3-phase flow: landing (mode selection) -> dynamic questions -> results
  const [phase, setPhase] = useState<'landing' | 'questions' | 'results'>(
    restoredFromUrl?.openResults ? 'results' : 'landing'
  );
  const [finderMode, setFinderMode] = useState<FinderMode>(restoredFromUrl?.mode ?? 'normal');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<ExtendedFinderAnswers>(
    () => restoredFromUrl?.answers ?? createInitialExtendedAnswers()
  );
  const [refMouseQuery, setRefMouseQuery] = useState<string>('');
  const [isSingleEditMode, setIsSingleEditMode] = useState<boolean>(false);
  const [isAdjustDetailsOpen, setIsAdjustDetailsOpen] = useState<boolean>(false);
  const [clawSubtype, setClawSubtype] = useState<ClawSubtypePref>('none');
  const [sideButtonChoice, setSideButtonChoice] = useState<ExtendedSideButtonPref>('any');
  const [releasePrefChoice, setReleasePrefChoice] = useState<ExtendedReleasePref>('any');

  // Sync diagnosis result state to URL query in Web mode
  useEffect(() => {
    if (isAppMode || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (phase === 'results') {
      url.searchParams.set('res', '1');
      const encoded = encodeFinderStateToParam(finderMode, answers);
      if (encoded) {
        url.searchParams.set('s', encoded);
      } else {
        url.searchParams.delete('s');
      }
    } else {
      url.searchParams.delete('res');
      url.searchParams.delete('s');
    }
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [isAppMode, phase, finderMode, answers]);

  const activeQuestions = useMemo(
    () => getExtendedActiveQuestions(finderMode, answers),
    [finderMode, answers]
  );
  const totalSteps = activeQuestions.length;
  const lastStepIndex = Math.max(0, totalSteps - 1);
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const currentQuestionId: ExtendedFinderQuestionId =
    activeQuestions[safeStepIndex] ?? 'referenceMouse';
  const currentQuestionRole = QUESTION_ROLE_MAP[currentQuestionId];

  // Result display mode, result-screen optional filters (Brand / Era / Shell / Switch) & pagination
  const [resultMode, setResultMode] = useState<'best' | 'compare'>('best');
  const [candidatePage, setCandidatePage] = useState<number>(0);
  const [resultBrandFilter, setResultBrandFilter] = useState<string>('all');
  const [resultEraFilter, setResultEraFilter] = useState<ResultEraFilter>('all');
  const [resultShellFilter, setResultShellFilter] = useState<ResultShellFilter>('all');
  const [resultSwitchFilter, setResultSwitchFilter] = useState<ResultSwitchFilter>('all');
  const [isConditionsOpen, setIsConditionsOpen] = useState<boolean>(false);
  const [isQuestionPickerOpen, setIsQuestionPickerOpen] = useState<boolean>(false);
  const [expandedSiblingIds, setExpandedSiblingIds] = useState<Record<string, boolean>>({});

  // Real-scale overlay comparison state (index 0 is always frontmost layer & diff baseline)
  const [compareSlots, setCompareSlots] = useState<CompareSlot[]>([]);
  const [alignMode, setAlignMode] = useState<AlignMode>('center');
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [pickerQuery, setPickerQuery] = useState<string>('');

  // Shared DeviceSpecsModal, Polling Rate explainer modal & broken image tracking
  const [selectedSpecsDevice, setSelectedSpecsDevice] = useState<FinderDeviceItem | null>(null);
  const [isPollingHelpOpen, setIsPollingHelpOpen] = useState<boolean>(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isPollingHelpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPollingHelpOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPollingHelpOpen]);

  const referenceMouseDevice = useMemo(
    () => (answers.referenceMouseId ? deviceById.get(answers.referenceMouseId) ?? null : null),
    [answers.referenceMouseId, deviceById]
  );

  const engineAnswers = useMemo(() => toEngineAnswers(answers), [answers]);

  const evaluation = useMemo(
    () => evaluateFinderMatches(devices, engineAnswers),
    [devices, engineAnswers]
  );

  const candidatesBeforeBrandFilter = useMemo(() => {
    const useOrConnectivity =
      answers.connectivityMatchMode === 'any' && answers.connectivityModes.length >= 2;

    return evaluation.candidates.filter((c) => {
      if (useOrConnectivity) {
        const devModes = extractConnectivityModes(c.device);
        const matchesAny = answers.connectivityModes.some((req) => {
          if (req === 'wireless_24g') return devModes.includes('wireless');
          if (req === 'bluetooth') return devModes.includes('bluetooth');
          return devModes.includes('wired');
        });
        if (!matchesAny) return false;
      }
      if (sideButtonChoice === 'one_plus') {
        if (typeof c.device.buttonCount === 'number' && c.device.buttonCount < 4) return false;
      } else if (sideButtonChoice === 'exact_two') {
        if (
          typeof c.device.buttonCount === 'number' &&
          (c.device.buttonCount < 5 || c.device.buttonCount > 6)
        ) {
          return false;
        }
      }
      if (resultEraFilter === 'recent') {
        if ((c.device.releaseYear ?? 0) < 2025) return false;
      } else if (resultEraFilter === 'classic') {
        if (c.device.releaseYear && c.device.releaseYear >= 2025) return false;
      }
      if (resultShellFilter !== 'all') {
        const shell = classifyShellKind(c.device);
        if (resultShellFilter === 'solid' && !shell.isSolid) return false;
        if (resultShellFilter === 'perforated' && !shell.isPerforated) return false;
        if (resultShellFilter === 'magnesium' && !shell.isMagnesium) return false;
      }
      if (resultSwitchFilter !== 'all') {
        const sw = classifySwitchType(c.device);
        if (sw !== resultSwitchFilter) return false;
      }
      return true;
    });
  }, [
    evaluation.candidates,
    answers.connectivityMatchMode,
    answers.connectivityModes,
    sideButtonChoice,
    resultEraFilter,
    resultShellFilter,
    resultSwitchFilter,
  ]);

  const resultAvailableBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of candidatesBeforeBrandFilter) {
      const b = c.device.brand.trim();
      if (!b) continue;
      counts.set(b, (counts.get(b) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count > 0)
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  }, [candidatesBeforeBrandFilter]);

  useEffect(() => {
    if (resultBrandFilter === 'all') return;
    const stillAvailable = resultAvailableBrands.some(
      (b) => b.brand.toLowerCase() === resultBrandFilter.toLowerCase()
    );
    if (!stillAvailable) {
      setResultBrandFilter('all');
      setCandidatePage(0);
    }
  }, [resultBrandFilter, resultAvailableBrands]);

  const filteredCandidates = useMemo(() => {
    if (resultBrandFilter === 'all') return candidatesBeforeBrandFilter;
    const target = resultBrandFilter.toLowerCase();
    return candidatesBeforeBrandFilter.filter(
      (c) => c.device.brand.trim().toLowerCase() === target
    );
  }, [candidatesBeforeBrandFilter, resultBrandFilter]);

  const groupedCandidates = useMemo<CandidateGroup[]>(
    () =>
      limitFoldedSiblingsForUi(
        buildGroupedResultCandidates(filteredCandidates, {
          lang,
          allowBrandDiversity: resultBrandFilter === 'all',
        })
      ),
    [filteredCandidates, lang, resultBrandFilter]
  );

  const hasActiveResultFilters =
    resultBrandFilter !== 'all' ||
    resultEraFilter !== 'all' ||
    resultShellFilter !== 'all' ||
    resultSwitchFilter !== 'all';

  const resetAllResultFilters = useCallback(() => {
    setResultBrandFilter('all');
    setResultEraFilter('all');
    setResultShellFilter('all');
    setResultSwitchFilter('all');
    setCandidatePage(0);
    setExpandedSiblingIds({});
  }, []);

  const totalPages = Math.max(1, Math.ceil(groupedCandidates.length / CANDIDATES_PER_PAGE));
  const safePage = candidatePage % totalPages;

  const pageGroups = useMemo<CandidateGroup[]>(() => {
    const start = safePage * CANDIDATES_PER_PAGE;
    return groupedCandidates.slice(start, start + CANDIDATES_PER_PAGE);
  }, [groupedCandidates, safePage]);

  const pageCandidates = useMemo<ScoredCandidate[]>(
    () => pageGroups.map((g) => g.primary),
    [pageGroups]
  );

  const primaryGroup = pageGroups[0] ?? null;
  const primaryCandidate = primaryGroup?.primary ?? null;

  const subRecommendations = useMemo(() => {
    const excluded = new Set<string>();
    for (const g of pageGroups) {
      excluded.add(g.primary.device.id);
      for (const s of g.siblings) {
        excluded.add(s.candidate.device.id);
      }
    }
    return buildSubRecommendations(devices, primaryCandidate, excluded, filteredCandidates);
  }, [devices, primaryCandidate, pageGroups, filteredCandidates]);

  const seedCompareSlotsFromCandidates = useCallback(
    (list: ScoredCandidate[], refId?: string | null) => {
      const primary = list[0];
      if (!primary) {
        setCompareSlots([]);
        return;
      }
      if (refId && refId !== primary.device.id && deviceById.has(refId)) {
        setCompareSlots([
          {
            deviceId: primary.device.id,
            visible: true,
            opacity: 0.92,
            useTint: false,
            tint: 'orange',
          },
          {
            deviceId: refId,
            visible: true,
            opacity: 0.7,
            useTint: true,
            tint: 'cyan',
          },
        ]);
        return;
      }
      const initial: CompareSlot[] = list.slice(0, 2).map((c, idx) => ({
        deviceId: c.device.id,
        visible: true,
        opacity: idx === 0 ? 0.92 : 0.7,
        useTint: idx !== 0,
        tint: DEFAULT_SLOT_TINTS[idx] ?? 'orange',
      }));
      setCompareSlots(initial);
    },
    [deviceById]
  );

  const handleSelectMode = useCallback((nextMode: FinderMode) => {
    setFinderMode(nextMode);
    setAnswers(createInitialExtendedAnswers());
    setStepIndex(0);
    setIsSingleEditMode(false);
    setIsAdjustDetailsOpen(false);
    setClawSubtype('none');
    setSideButtonChoice('any');
    setReleasePrefChoice('any');
    setIsConditionsOpen(false);
    setIsQuestionPickerOpen(false);
    setExpandedSiblingIds({});
    setCandidatePage(0);
    setRefMouseQuery('');
    setResultBrandFilter('all');
    setResultEraFilter('all');
    setResultShellFilter('all');
    setResultSwitchFilter('all');
    setResultMode('best');
    setCompareSlots([]);
    setPhase('questions');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEnterResults = useCallback(
    (targetMode?: 'best' | 'compare', overrideAnswers?: ExtendedFinderAnswers) => {
      setIsSingleEditMode(false);
      setIsConditionsOpen(false);
      setIsQuestionPickerOpen(false);
      setExpandedSiblingIds({});
      setCandidatePage(0);
      setResultBrandFilter('all');
      setResultEraFilter('all');
      setResultShellFilter('all');
      setResultSwitchFilter('all');
      setPhase('results');
      if (targetMode) setResultMode(targetMode);
      const effectiveAnswers = overrideAnswers ?? answers;
      const sourceCandidates = overrideAnswers
        ? evaluateFinderMatches(devices, toEngineAnswers(overrideAnswers)).candidates
        : evaluation.candidates;
      const grouped = limitFoldedSiblingsForUi(
        buildGroupedResultCandidates(sourceCandidates, {
          lang,
          allowBrandDiversity: true,
        })
      );
      const topInitial = grouped.slice(0, CANDIDATES_PER_PAGE).map((g) => g.primary);
      seedCompareSlotsFromCandidates(topInitial, effectiveAnswers.referenceMouseId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [answers, devices, evaluation.candidates, lang, seedCompareSlotsFromCandidates]
  );

  const handleMoreCandidates = useCallback(() => {
    const nextPage = (safePage + 1) % totalPages;
    setCandidatePage(nextPage);
    setExpandedSiblingIds({});
    const start = nextPage * CANDIDATES_PER_PAGE;
    const nextSlice = groupedCandidates
      .slice(start, start + CANDIDATES_PER_PAGE)
      .map((g) => g.primary);
    seedCompareSlotsFromCandidates(nextSlice, answers.referenceMouseId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [
    safePage,
    totalPages,
    groupedCandidates,
    answers.referenceMouseId,
    seedCompareSlotsFromCandidates,
  ]);

  const handleEditConditions = useCallback(
    (jumpQuestionId?: ExtendedFinderQuestionId) => {
      setIsSingleEditMode(false);
      setIsConditionsOpen(false);
      setIsQuestionPickerOpen(false);
      if (jumpQuestionId) {
        const idxInCurrent = activeQuestions.indexOf(jumpQuestionId);
        if (idxInCurrent >= 0) {
          setStepIndex(idxInCurrent);
        } else {
          setFinderMode('deep');
          const deepQuestions = getExtendedActiveQuestions('deep', answers);
          const idxInDeep = deepQuestions.indexOf(jumpQuestionId);
          setStepIndex(idxInDeep >= 0 ? idxInDeep : 0);
        }
      }
      setPhase('questions');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeQuestions, answers]
  );

  const handleEditSingleQuestion = useCallback(
    (jumpQuestionId: ExtendedFinderQuestionId) => {
      setIsSingleEditMode(true);
      setIsConditionsOpen(false);
      setIsQuestionPickerOpen(false);
      const idxInCurrent = activeQuestions.indexOf(jumpQuestionId);
      if (idxInCurrent >= 0) {
        setStepIndex(idxInCurrent);
      } else {
        setFinderMode('deep');
        const deepQuestions = getExtendedActiveQuestions('deep', answers);
        const idxInDeep = deepQuestions.indexOf(jumpQuestionId);
        setStepIndex(idxInDeep >= 0 ? idxInDeep : 0);
      }
      setPhase('questions');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeQuestions, answers]
  );

  const handleApplySingleEdit = useCallback(() => {
    setIsSingleEditMode(false);
    handleEnterResults();
  }, [handleEnterResults]);

  const handleRestart = useCallback(() => {
    setAnswers(createInitialExtendedAnswers());
    setStepIndex(0);
    setIsSingleEditMode(false);
    setIsAdjustDetailsOpen(false);
    setClawSubtype('none');
    setSideButtonChoice('any');
    setReleasePrefChoice('any');
    setIsConditionsOpen(false);
    setIsQuestionPickerOpen(false);
    setExpandedSiblingIds({});
    setCandidatePage(0);
    setRefMouseQuery('');
    setResultBrandFilter('all');
    setResultEraFilter('all');
    setResultShellFilter('all');
    setResultSwitchFilter('all');
    setResultMode('best');
    setCompareSlots([]);
    setPhase('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleConnectivity = useCallback((opt: ConnectivityOption) => {
    setAnswers((prev) => {
      const cur = prev.connectivityModes;
      const exists = cur.includes(opt);
      const nextModes = exists ? cur.filter((v) => v !== opt) : [...cur, opt];
      return { ...prev, connectivityModes: nextModes };
    });
  }, []);

  const handleTogglePainPoint = useCallback((point: ReferencePainPoint) => {
    setAnswers((prev) => {
      const exists = prev.referencePainPoints.includes(point);
      const nextPoints = exists
        ? prev.referencePainPoints.filter((p) => p !== point)
        : [...prev.referencePainPoints, point];
      return {
        ...prev,
        referencePainPoints: nextPoints,
      };
    });
  }, []);

  const handleAdvanceWithAnswers = useCallback(
    (nextAnswers: ExtendedFinderAnswers) => {
      setAnswers(nextAnswers);
      if (isSingleEditMode) return;
      const nextActive = getExtendedActiveQuestions(finderMode, nextAnswers);
      const nextIdx = safeStepIndex + 1;
      if (nextIdx >= nextActive.length) {
        handleEnterResults(undefined, nextAnswers);
      } else {
        setStepIndex(nextIdx);
      }
    },
    [finderMode, handleEnterResults, isSingleEditMode, safeStepIndex]
  );

  const handleToggleCompareDevice = useCallback(
    (deviceId: string, openCompareTab = false) => {
      setCompareSlots((prev) => {
        const exists = prev.some((s) => s.deviceId === deviceId);
        if (exists) {
          if (openCompareTab) {
            return prev;
          }
          return prev.filter((s) => s.deviceId !== deviceId);
        }
        if (prev.length >= MAX_COMPARE_SLOTS) {
          if (openCompareTab) {
            return [
              ...prev.slice(0, MAX_COMPARE_SLOTS - 1),
              {
                deviceId,
                visible: true,
                opacity: 0.72,
                useTint: true,
                tint: DEFAULT_SLOT_TINTS[MAX_COMPARE_SLOTS - 1] ?? 'lime',
              },
            ];
          }
          return prev;
        }
        const usedTints = new Set(prev.map((s) => s.tint));
        const nextTint: TintColorId =
          DEFAULT_SLOT_TINTS.find((tint) => !usedTints.has(tint)) ??
          TINT_COLOR_PRESETS.find((p) => !usedTints.has(p.id))?.id ??
          'cyan';
        return [
          ...prev,
          {
            deviceId,
            visible: true,
            opacity: prev.length === 0 ? 0.92 : 0.7,
            useTint: prev.length !== 0,
            tint: nextTint,
          },
        ];
      });
      if (openCompareTab) {
        setResultMode('compare');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    []
  );

  useEffect(() => {
    if (
      phase === 'results' &&
      resultMode === 'compare' &&
      compareSlots.length === 0 &&
      pageCandidates.length > 0
    ) {
      seedCompareSlotsFromCandidates(pageCandidates, answers.referenceMouseId);
    }
  }, [
    phase,
    resultMode,
    compareSlots.length,
    pageCandidates,
    answers.referenceMouseId,
    seedCompareSlotsFromCandidates,
  ]);

  // Top card (index 0) is ALWAYS the diff baseline & frontmost layer
  const activeReferenceId = compareSlots[0]?.deviceId ?? null;
  const referenceDevice = activeReferenceId ? deviceById.get(activeReferenceId) ?? null : null;

  const refMouseSuggestions = useMemo(() => {
    const q = refMouseQuery.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return devices
      .filter((dev) => {
        const hay = `${dev.brand} ${dev.displayName} ${dev.sensor ?? ''} ${dev.id}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 8);
  }, [devices, refMouseQuery]);

  const pickerResults = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const list = devices.filter((dev) => {
      if (tokens.length === 0) return true;
      const hay = `${dev.brand} ${dev.displayName} ${dev.sensor ?? ''} ${dev.id}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    });
    return list.slice(0, 48);
  }, [devices, pickerQuery]);

  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const handleLinkNav = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, handler?: () => void) => {
      if (!handler) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      handler();
    },
    []
  );

  const mf = t.mouseFinder;

  // Compact active criteria summary chips for Results screen (click to jump directly to question)
  const activeSummaryChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; questionId: ExtendedFinderQuestionId }> = [];

    if (referenceMouseDevice) {
      chips.push({
        key: 'referenceMouse',
        label: referenceMouseDevice.displayName,
        questionId: 'referenceMouse',
      });

      const adj = answers.referenceAdjust;
      const parts: string[] = [];
      if (hasAnyReferenceAdjustment(adj)) {
        if (adj.length === 'shorter' && adj.width === 'narrower') {
          parts.push(mf.questions.referenceAdjust.size.smaller);
        } else if (adj.length === 'longer' && adj.width === 'wider') {
          parts.push(mf.questions.referenceAdjust.size.larger);
        } else {
          if (adj.length === 'shorter') parts.push(mf.questions.referenceAdjust.length.shorter);
          else if (adj.length === 'longer') parts.push(mf.questions.referenceAdjust.length.longer);
          if (adj.width === 'narrower') parts.push(mf.questions.referenceAdjust.width.narrower);
          else if (adj.width === 'wider') parts.push(mf.questions.referenceAdjust.width.wider);
        }
        if (adj.weight === 'lighter') parts.push(mf.questions.referenceAdjust.weight.lighter);
        else if (adj.weight === 'heavier') parts.push(mf.questions.referenceAdjust.weight.heavier);
        if (adj.palmContact === 'less') parts.push(mf.questions.referenceAdjust.palmContact.less);
        else if (adj.palmContact === 'more')
          parts.push(mf.questions.referenceAdjust.palmContact.more);
      }
      for (const pp of answers.referencePainPoints) {
        parts.push(mf.questions.referenceAdjust.painPoints[pp]);
      }

      if (parts.length > 0) {
        chips.push({
          key: 'referenceAdjust',
          label: parts.length <= 2 ? parts.join(' / ') : `${parts[0]} +${parts.length - 1}`,
          questionId: 'referenceAdjust',
        });
      }
    }

    if (answers.useCase !== 'any') {
      const map: Record<Exclude<UseCasePref, 'any'>, string> = {
        fps_tps: mf.questions.useCase.fpsTps,
        mmo_moba: mf.questions.useCase.mmoMoba,
        all_round: mf.questions.useCase.allRound,
        work_portable: mf.questions.useCase.workPortable,
      };
      chips.push({ key: 'useCase', label: map[answers.useCase], questionId: 'useCase' });
    }
    if (answers.grip !== 'any') {
      const map: Record<Exclude<GripStyle, 'any'>, string> = {
        palm: mf.questions.grip.palmShort,
        claw: mf.questions.grip.clawShort,
        fingertip: mf.questions.grip.fingertipShort,
      };
      const clawSubMap: Record<Exclude<ClawSubtypePref, 'none'>, string> = {
        rear: mf.questions.grip.clawSubtypes.rear,
        middle: mf.questions.grip.clawSubtypes.middle,
        fingertip_leaning: mf.questions.grip.clawSubtypes.fingertipLeaning,
      };
      const gripLabel =
        answers.grip === 'claw' && clawSubtype !== 'none'
          ? `${map.claw}（${clawSubMap[clawSubtype]}）`
          : map[answers.grip];
      chips.push({ key: 'grip', label: gripLabel, questionId: 'grip' });
    }
    if (answers.aimStyle !== 'any' || answers.liftFrequency !== 'any') {
      const moveParts: string[] = [];
      if (answers.aimStyle === 'wrist') moveParts.push(mf.questions.movementStyle.aimWrist);
      else if (answers.aimStyle === 'arm') moveParts.push(mf.questions.movementStyle.aimArm);
      else if (answers.aimStyle === 'mixed') moveParts.push(mf.questions.movementStyle.aimMixed);
      if (answers.liftFrequency === 'often') moveParts.push(mf.questions.movementStyle.liftOften);
      else if (answers.liftFrequency === 'sometimes')
        moveParts.push(mf.questions.movementStyle.liftSometimes);
      else if (answers.liftFrequency === 'rarely')
        moveParts.push(mf.questions.movementStyle.liftRarely);
      chips.push({
        key: 'movementStyle',
        label: moveParts.join(' · '),
        questionId: 'movementStyle',
      });
    }
    if (answers.handSize !== 'any') {
      const map: Record<Exclude<HandSize, 'any'>, string> = {
        small: mf.questions.handSize.small,
        medium: mf.questions.handSize.medium,
        large: mf.questions.handSize.large,
      };
      chips.push({ key: 'handSize', label: map[answers.handSize], questionId: 'handSize' });
    }
    if (answers.connectivityModes.length > 0) {
      const map: Record<ConnectivityOption, string> = {
        wireless_24g: mf.questions.connectivity.wireless24g,
        bluetooth: mf.questions.connectivity.bluetooth,
        wired: mf.questions.connectivity.wired,
      };
      const sep = answers.connectivityMatchMode === 'any' ? ' / ' : ' + ';
      chips.push({
        key: 'connectivity',
        label: answers.connectivityModes.map((m) => map[m]).join(sep),
        questionId: 'connectivity',
      });
    }
    if (answers.leftHanded) {
      chips.push({
        key: 'leftHanded',
        label: mf.questions.shape.leftHandedCheckbox,
        questionId: 'connectivity',
      });
    }
    if (answers.shape !== 'any') {
      chips.push({
        key: 'shape',
        label:
          answers.shape === 'symmetrical'
            ? mf.questions.shape.symmetrical
            : answers.leftHanded
              ? mf.questions.shape.ergonomicLeft
              : mf.questions.shape.ergonomicRight,
        questionId: 'shape',
      });
    }
    const skipWeightQ = Boolean(referenceMouseDevice);
    if (!skipWeightQ && answers.weight !== 'any') {
      const map: Record<Exclude<WeightPref, 'any'>, string> = {
        ultralight: mf.questions.weight.ultralight,
        light: mf.questions.weight.light,
        medium: mf.questions.weight.medium,
        heavy: mf.questions.weight.heavy,
      };
      chips.push({ key: 'weight', label: map[answers.weight], questionId: 'weight' });
    }
    if (sideButtonChoice !== 'any') {
      const map: Record<Exclude<ExtendedSideButtonPref, 'any'>, string> = {
        none: mf.questions.sideButtons.none,
        one_plus: mf.questions.sideButtons.onePlus,
        exact_two: mf.questions.sideButtons.exactTwo,
        two_plus: mf.questions.sideButtons.two,
        three_plus: mf.questions.sideButtons.threePlus,
      };
      chips.push({
        key: 'sideButtons',
        label: map[sideButtonChoice],
        questionId: 'sideButtons',
      });
    }
    if (!isWiredOnlyConnectivity(answers) && answers.charging !== 'any') {
      chips.push({
        key: 'charging',
        label:
          answers.charging === 'long_battery'
            ? mf.questions.charging.longBattery
            : mf.questions.charging.lightweightOverBattery,
        questionId: 'charging',
      });
    }
    if (answers.shellHoles !== 'any' || answers.shellMaterial !== 'any') {
      const shellParts: string[] = [];
      if (answers.shellHoles === 'solid') shellParts.push(mf.questions.shellPreference.holesSolid);
      else if (answers.shellHoles === 'perforated_ok')
        shellParts.push(mf.questions.shellPreference.holesPerforatedOk);
      if (answers.shellMaterial === 'resin')
        shellParts.push(mf.questions.shellPreference.materialResin);
      else if (answers.shellMaterial === 'metal_carbon')
        shellParts.push(mf.questions.shellPreference.materialMetalCarbon);
      chips.push({
        key: 'shellPreference',
        label: shellParts.length === 1 ? shellParts[0] : `${shellParts[0]} +1`,
        questionId: 'shellPreference',
      });
    }
    if (answers.handWidth !== 'any') {
      const map: Record<Exclude<HandWidth, 'any'>, string> = {
        narrow: `${mf.questions.handWidth.title}: ${mf.questions.handWidth.narrow}`,
        medium: `${mf.questions.handWidth.title}: ${mf.questions.handWidth.medium}`,
        wide: `${mf.questions.handWidth.title}: ${mf.questions.handWidth.wide}`,
      };
      chips.push({ key: 'handWidth', label: map[answers.handWidth], questionId: 'handWidth' });
    }
    if (!referenceMouseDevice && answers.palmContact !== 'any') {
      const map: Record<Exclude<PalmContactPref, 'any'>, string> = {
        full: mf.questions.palmContact.full,
        balanced: mf.questions.palmContact.balanced,
        minimal: mf.questions.palmContact.minimal,
      };
      chips.push({
        key: 'palmContact',
        label: map[answers.palmContact],
        questionId: 'palmContact',
      });
    }
    if (answers.polling !== 'any') {
      const map: Record<Exclude<PollingPref, 'any'>, string> = {
        '8000': mf.questions.polling.hz8000,
        '4000': mf.questions.polling.hz4000,
        '1000': mf.questions.polling.hz1000,
      };
      chips.push({ key: 'polling', label: map[answers.polling], questionId: 'polling' });
    }
    if (answers.clickFeel !== 'any') {
      chips.push({
        key: 'clickFeel',
        label:
          answers.clickFeel === 'light_fast'
            ? mf.questions.clickFeel.lightFast
            : mf.questions.clickFeel.crispFirm,
        questionId: 'clickFeel',
      });
    }
    if (releasePrefChoice !== 'any') {
      chips.push({
        key: 'releaseFreshness',
        label:
          releasePrefChoice === 'prefer_classic'
            ? mf.questions.releaseFreshness.preferClassic
            : mf.questions.releaseFreshness.preferNew,
        questionId: 'releaseFreshness',
      });
    }

    return chips;
  }, [answers, clawSubtype, mf, referenceMouseDevice, releasePrefChoice, sideButtonChoice]);

  // Single-select auto-advance question definitions driven by dynamic activeQuestions
  const currentSingleQuestion = useMemo(() => {
    switch (currentQuestionId) {
      case 'useCase':
        return {
          id: 'useCase' as const,
          title: mf.questions.useCase.title,
          hint: mf.questions.useCase.hint,
          value: answers.useCase,
          options: [
            { value: 'fps_tps' as UseCasePref, label: mf.questions.useCase.fpsTps },
            { value: 'work_portable' as UseCasePref, label: mf.questions.useCase.workPortable },
            { value: 'all_round' as UseCasePref, label: mf.questions.useCase.allRound },
            { value: 'mmo_moba' as UseCasePref, label: mf.questions.useCase.mmoMoba },
          ],
          neutralOption: { value: 'any' as UseCasePref, label: mf.questions.useCase.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, useCase: val as UseCasePref }),
        };
      case 'grip':
        return {
          id: 'grip' as const,
          title: mf.questions.grip.title,
          hint: null as string | null,
          value: answers.grip,
          options: [
            { value: 'palm' as GripStyle, label: mf.questions.grip.palm },
            { value: 'claw' as GripStyle, label: mf.questions.grip.claw },
            { value: 'fingertip' as GripStyle, label: mf.questions.grip.fingertip },
          ],
          neutralOption: { value: 'any' as GripStyle, label: mf.questions.grip.any },
          onSelect: (val: string) => {
            const nextGrip = val as GripStyle;
            if (nextGrip === 'claw') {
              setAnswers((prev) => ({ ...prev, grip: 'claw' }));
              return;
            }
            setClawSubtype('none');
            handleAdvanceWithAnswers({ ...answers, grip: nextGrip });
          },
        };
      case 'handSize':
        return {
          id: 'handSize' as const,
          title: mf.questions.handSize.title,
          hint: mf.questions.handSize.measureHint,
          value: answers.handSize,
          options: [
            { value: 'small' as HandSize, label: mf.questions.handSize.small },
            { value: 'medium' as HandSize, label: mf.questions.handSize.medium },
            { value: 'large' as HandSize, label: mf.questions.handSize.large },
          ],
          neutralOption: { value: 'any' as HandSize, label: mf.questions.handSize.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, handSize: val as HandSize }),
        };
      case 'shape':
        return {
          id: 'shape' as const,
          title: mf.questions.shape.title,
          hint: null as string | null,
          value: answers.shape,
          options: [
            { value: 'symmetrical' as ShapePref, label: mf.questions.shape.symmetrical },
            {
              value: 'ergonomic' as ShapePref,
              label: answers.leftHanded
                ? mf.questions.shape.ergonomicLeft
                : mf.questions.shape.ergonomicRight,
            },
          ],
          neutralOption: { value: 'any' as ShapePref, label: mf.questions.shape.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, shape: val as ShapePref }),
        };
      case 'weight':
        return {
          id: 'weight' as const,
          title: mf.questions.weight.title,
          hint: null as string | null,
          value: answers.weight,
          options: [
            { value: 'ultralight' as WeightPref, label: mf.questions.weight.ultralight },
            { value: 'light' as WeightPref, label: mf.questions.weight.light },
            { value: 'medium' as WeightPref, label: mf.questions.weight.medium },
            { value: 'heavy' as WeightPref, label: mf.questions.weight.heavy },
          ],
          neutralOption: { value: 'any' as WeightPref, label: mf.questions.weight.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, weight: val as WeightPref }),
        };
      case 'sideButtons':
        return {
          id: 'sideButtons' as const,
          title: mf.questions.sideButtons.title,
          hint: mf.questions.sideButtons.hint,
          value: sideButtonChoice,
          options: [
            { value: 'none' as ExtendedSideButtonPref, label: mf.questions.sideButtons.none },
            {
              value: 'one_plus' as ExtendedSideButtonPref,
              label: mf.questions.sideButtons.onePlus,
            },
            {
              value: 'exact_two' as ExtendedSideButtonPref,
              label: mf.questions.sideButtons.exactTwo,
            },
            { value: 'two_plus' as ExtendedSideButtonPref, label: mf.questions.sideButtons.two },
            {
              value: 'three_plus' as ExtendedSideButtonPref,
              label: mf.questions.sideButtons.threePlus,
            },
          ],
          neutralOption: {
            value: 'any' as ExtendedSideButtonPref,
            label: mf.questions.sideButtons.any,
          },
          onSelect: (val: string) => {
            const nextChoice = val as ExtendedSideButtonPref;
            setSideButtonChoice(nextChoice);
            const mappedEngineSideButtons: SideButtonPref =
              nextChoice === 'none'
                ? 'none'
                : nextChoice === 'three_plus'
                  ? 'three_plus'
                  : nextChoice === 'exact_two' || nextChoice === 'two_plus'
                    ? 'two'
                    : 'any';
            handleAdvanceWithAnswers({ ...answers, sideButtons: mappedEngineSideButtons });
          },
        };
      case 'charging':
        return {
          id: 'charging' as const,
          title: mf.questions.charging.title,
          hint: null as string | null,
          value: answers.charging,
          options: [
            {
              value: 'lightweight_over_battery' as ChargingPref,
              label: mf.questions.charging.lightweightOverBattery,
            },
            { value: 'long_battery' as ChargingPref, label: mf.questions.charging.longBattery },
          ],
          neutralOption: { value: 'any' as ChargingPref, label: mf.questions.charging.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, charging: val as ChargingPref }),
        };
      case 'handWidth':
        return {
          id: 'handWidth' as const,
          title: mf.questions.handWidth.title,
          hint: mf.questions.handWidth.measureHint,
          value: answers.handWidth,
          options: [
            { value: 'narrow' as HandWidth, label: mf.questions.handWidth.narrow },
            { value: 'medium' as HandWidth, label: mf.questions.handWidth.medium },
            { value: 'wide' as HandWidth, label: mf.questions.handWidth.wide },
          ],
          neutralOption: { value: 'any' as HandWidth, label: mf.questions.handWidth.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, handWidth: val as HandWidth }),
        };
      case 'palmContact':
        return {
          id: 'palmContact' as const,
          title: mf.questions.palmContact.title,
          hint: null as string | null,
          value: answers.palmContact,
          options: [
            { value: 'full' as PalmContactPref, label: mf.questions.palmContact.full },
            { value: 'balanced' as PalmContactPref, label: mf.questions.palmContact.balanced },
            { value: 'minimal' as PalmContactPref, label: mf.questions.palmContact.minimal },
          ],
          neutralOption: { value: 'any' as PalmContactPref, label: mf.questions.palmContact.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, palmContact: val as PalmContactPref }),
        };
      case 'polling':
        return {
          id: 'polling' as const,
          title: mf.questions.polling.title,
          hint: mf.questions.polling.hint,
          value: answers.polling === '1000' ? 'any' : answers.polling,
          options: [
            { value: 'any' as PollingPref, label: mf.questions.polling.hz1000 },
            { value: '4000' as PollingPref, label: mf.questions.polling.hz4000 },
            { value: '8000' as PollingPref, label: mf.questions.polling.hz8000 },
          ],
          neutralOption: null as { value: string; label: string } | null,
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, polling: val as PollingPref }),
        };
      case 'clickFeel':
        return {
          id: 'clickFeel' as const,
          title: mf.questions.clickFeel.title,
          hint: null as string | null,
          value: answers.clickFeel,
          options: [
            { value: 'light_fast' as ClickFeelPref, label: mf.questions.clickFeel.lightFast },
            { value: 'crisp_firm' as ClickFeelPref, label: mf.questions.clickFeel.crispFirm },
          ],
          neutralOption: { value: 'any' as ClickFeelPref, label: mf.questions.clickFeel.any },
          onSelect: (val: string) =>
            handleAdvanceWithAnswers({ ...answers, clickFeel: val as ClickFeelPref }),
        };
      case 'releaseFreshness':
        return {
          id: 'releaseFreshness' as const,
          title: mf.questions.releaseFreshness.title,
          hint: null as string | null,
          value: releasePrefChoice,
          options: [
            {
              value: 'prefer_new' as ExtendedReleasePref,
              label: mf.questions.releaseFreshness.preferNew,
            },
            {
              value: 'prefer_classic' as ExtendedReleasePref,
              label: mf.questions.releaseFreshness.preferClassic,
            },
          ],
          neutralOption: {
            value: 'any' as ExtendedReleasePref,
            label: mf.questions.releaseFreshness.any,
          },
          onSelect: (val: string) => {
            const nextPref = val as ExtendedReleasePref;
            setReleasePrefChoice(nextPref);
            handleAdvanceWithAnswers({
              ...answers,
              releaseFreshness: nextPref === 'prefer_new' ? 'prefer_new' : 'any',
            });
          },
        };
      case 'referenceMouse':
      case 'referenceAdjust':
      case 'movementStyle':
      case 'connectivity':
      case 'shellPreference':
      default:
        return null;
    }
  }, [currentQuestionId, answers, mf, handleAdvanceWithAnswers, sideButtonChoice, releasePrefChoice]);

  // Alignment datum Y coordinate in 512x512 SVG viewBox
  const refLengthMm = referenceDevice?.dimensionsMm?.length ?? 122;
  const alignmentDatumY = useMemo(() => {
    if (alignMode === 'center') return CANVAS_PX / 2;
    if (alignMode === 'rear') return CANVAS_PX / 2 + (refLengthMm / 2) * PX_PER_MM;
    return CANVAS_PX / 2 - (refLengthMm / 2) * PX_PER_MM;
  }, [alignMode, refLengthMm]);

  const landingLegendTints: Array<{ tint: TintId; opacity: number; labelHex: string }> = [
    { tint: 'cyan', opacity: 0.55, labelHex: '#38BDF8' },
    { tint: 'orange', opacity: 0.62, labelHex: '#FF5500' },
    { tint: 'natural', opacity: 0.94, labelHex: '#E4E4E7' },
  ];

  return (
    <div
      data-testid={isAppMode ? 'app-mouse-finder-page' : 'web-mouse-finder-page'}
      className="min-h-screen w-full bg-[#0B0B0D] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Unified Sticky Top Bar (App & Web consistent) */}
      {isAppMode ? (
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#0B0B0D]/95 backdrop-blur-sm">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              data-testid="app-finder-back-btn"
              onClick={() => onBack?.()}
              className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{mf.backToDevices}</span>
            </button>
          </div>
        </header>
      ) : (
        <WebSiteHeader
          activePage="finder"
          onBackToHome={onBackToHome}
          onOpenDevices={onOpenDevices ?? onBack}
          onOpenCompare={() => onOpenCompare?.()}
          onEnterDemo={onEnterDemo}
          onOpenAbout={onOpenAbout}
          onSelectLang={onSelectLang}
          onlineCount={onlineCount}
          offlineCount={offlineCount}
        />
      )}

      <main className="flex-1 w-full">
        {/* Page Hero Header (Unified across Web & App; no orange kicker, no boxed count) */}
        <section
          className={`w-full px-5 sm:px-8 lg:px-10 xl:px-12 ${
            isAppMode ? 'pt-7 lg:pt-9 pb-6' : 'pt-10 lg:pt-14 pb-7'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-[-0.025em] leading-[1.12] text-[#F4F4F6]">
                {mf.title}
              </h1>
              <p className="mt-2.5 text-[13px] sm:text-sm text-[#A1A1AA] leading-relaxed max-w-2xl [word-break:auto-phrase]">
                {mf.subtitle}
              </p>
            </div>

            {status === 'ready' && devices.length > 0 && (
              <div className="text-xs font-medium text-[#A1A1AA] tabular-nums shrink-0 self-start md:self-auto">
                {mf.results.totalAnalyzed(devices.length)}
              </div>
            )}
          </div>
        </section>

        {/* Main Workspace */}
        <section className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pb-16">
          <AnimatePresence mode="wait" initial={false}>
            {status === 'loading' ? (
              <motion.div
                key="finder-phase-loading"
                data-testid="finder-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="bg-[#141417] px-6 py-16 text-center"
              >
                <div className="inline-block w-6 h-6 border-2 border-[#FF5500]/30 border-t-[#FF5500] animate-spin" />
                <p className="mt-4 text-xs font-medium text-[#A1A1AA]">{mf.loadingText}</p>
              </motion.div>
            ) : status === 'error' ? (
              <motion.div
                key="finder-phase-error"
                data-testid="finder-error"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="bg-[#141417] px-6 py-14 text-center"
              >
                <h2 className="text-base font-semibold text-[#F4F4F6]">{mf.errorTitle}</h2>
                <p className="mt-1.5 text-xs sm:text-sm text-[#A1A1AA] [word-break:auto-phrase]">
                  {mf.errorDescription}
                </p>
                <button
                  type="button"
                  onClick={() => setFetchNonce((n) => n + 1)}
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{mf.retryBtn}</span>
                </button>
              </motion.div>
            ) : phase === 'landing' ? (
              /* ========================= MODE SELECTION LANDING PHASE ========================= */
              <motion.div
                key="finder-phase-landing"
                data-testid="finder-landing-phase"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
              >
                {/* Left: 3 Mode Selection Cards + Direct Compare Link */}
                <div className="lg:col-span-6 space-y-5">
                  <h2 className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[#F4F4F6]">
                    {mf.landing.modesHeading}
                  </h2>

                  <div className="space-y-2.5">
                    {FINDER_MODES_ORDER.map((modeKey) => {
                      const meta = mf.landing.modes[modeKey];
                      const isRecommended = modeKey === 'normal';
                      return (
                        <button
                          key={modeKey}
                          type="button"
                          data-testid={`finder-mode-card-${modeKey}`}
                          onClick={() => handleSelectMode(modeKey)}
                          className={`group w-full text-left p-5 sm:p-6 transition-[background-color,transform] duration-150 active:scale-[0.995] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                            isRecommended
                              ? 'bg-[#17171B] hover:bg-[#1C1C22]'
                              : 'bg-[#141417] hover:bg-[#19191E]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-baseline gap-3 min-w-0">
                              <span className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[#F4F4F6] group-hover:text-white">
                                {meta.title}
                              </span>
                              <span className="text-xs font-semibold tabular-nums text-[#FF5500]">
                                {meta.countLabel}
                              </span>
                            </div>
                            <ArrowRight
                              className="w-4 h-4 text-[#71717A] group-hover:text-[#FF5500] group-hover:translate-x-0.5 transition-[color,transform] duration-150 shrink-0"
                              strokeWidth={1.85}
                            />
                          </div>
                          <p className="mt-2 text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                            {meta.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Borderless text link to jump straight into standalone real-scale compare */}
                  <div className="pt-1">
                    <button
                      type="button"
                      data-testid="finder-landing-open-compare"
                      onClick={() => {
                        if (onOpenCompare) {
                          onOpenCompare();
                        } else {
                          handleEnterResults('compare');
                        }
                      }}
                      className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#FF5500] underline decoration-white/25 hover:decoration-[#FF5500] underline-offset-4 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{mf.landing.openCompareDirectly}</span>
                    </button>
                  </div>
                </div>

                {/* Right: True-Scale Overlay Visual Using Real Catalog Mouse Photos */}
                <div className="lg:col-span-6 bg-[#141417] overflow-hidden">
                  <div className="p-5 sm:p-6 bg-[#0E0E11]">
                    <div
                      data-testid="finder-landing-realscale-visual"
                      className="relative w-full max-w-[420px] mx-auto aspect-square bg-[#0D0D10] overflow-hidden select-none"
                    >
                      {/* Precision 10mm / 5mm CAD grid */}
                      <svg
                        viewBox="0 0 512 512"
                        className="pointer-events-none absolute inset-0 w-full h-full"
                        aria-hidden="true"
                      >
                        <defs>
                          <pattern
                            id="finder-landing-grid-5mm"
                            width="16"
                            height="16"
                            patternUnits="userSpaceOnUse"
                          >
                            <path
                              d="M 16 0 L 0 0 0 16"
                              fill="none"
                              stroke="rgba(255,255,255,0.032)"
                              strokeWidth="1"
                            />
                          </pattern>
                          <pattern
                            id="finder-landing-grid-10mm"
                            width="32"
                            height="32"
                            patternUnits="userSpaceOnUse"
                          >
                            <rect width="32" height="32" fill="url(#finder-landing-grid-5mm)" />
                            <path
                              d="M 32 0 L 0 0 0 32"
                              fill="none"
                              stroke="rgba(255,255,255,0.075)"
                              strokeWidth="1"
                            />
                          </pattern>
                        </defs>
                        <rect width="512" height="512" fill="url(#finder-landing-grid-10mm)" />
                        <line
                          x1="256"
                          y1="0"
                          x2="256"
                          y2="512"
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                        <line
                          x1="0"
                          y1="256"
                          x2="512"
                          y2="256"
                          stroke="rgba(255,85,0,0.55)"
                          strokeWidth="1.2"
                          strokeDasharray="6 4"
                        />
                      </svg>

                      {/* Real top-down mouse images at true scale */}
                      {landingPreviewDevices.map((dev, idx) => {
                        const layerStyle =
                          landingLegendTints[
                            landingPreviewDevices.length === 2
                              ? idx === 0
                                ? 1
                                : 2
                              : idx
                          ] ?? landingLegendTints[2];
                        const preset = getTintPreset(layerStyle.tint);
                        const imgFailed = failedImages[dev.id];

                        return (
                          <div
                            key={dev.id}
                            className="pointer-events-none absolute inset-0 flex items-center justify-center"
                            style={{
                              opacity: layerStyle.opacity,
                              zIndex: 10 + idx,
                            }}
                          >
                            {dev.imageUrl && !imgFailed ? (
                              <img
                                src={dev.imageUrl}
                                alt={dev.displayName}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [dev.id]: true }))
                                }
                                style={{ filter: preset.filter }}
                                className="w-full h-full object-contain"
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Unboxed Caption & Real Model Legend */}
                  <div className="px-5 sm:px-6 py-4 border-t border-white/[0.06] space-y-2.5">
                    <p className="text-xs text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                      {mf.landing.visualCaption}
                    </p>
                    {landingPreviewDevices.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {landingPreviewDevices.map((dev, idx) => {
                          const layerStyle =
                            landingLegendTints[
                              landingPreviewDevices.length === 2
                                ? idx === 0
                                  ? 1
                                  : 2
                                : idx
                            ] ?? landingLegendTints[2];
                          return (
                            <div
                              key={dev.id}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D4D8] tabular-nums"
                            >
                              <span
                                className="w-2 h-2 shrink-0"
                                style={{ backgroundColor: layerStyle.labelHex }}
                                aria-hidden="true"
                              />
                              <span className="font-medium truncate max-w-[180px]">
                                {dev.displayName}
                              </span>
                              {dev.dimensionsMm && (
                                <span className="text-[#8E8E96]">
                                  {dev.dimensionsMm.length} mm
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ) : phase === 'questions' ? (
              /* ========================= QUESTIONNAIRE PHASE (DYNAMIC CONTRADICTION-FREE STEPS) ========================= */
              <motion.div
                key="finder-phase-questions"
                data-testid="finder-questions-phase"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="max-w-[820px] mx-auto space-y-5"
              >
                {/* Unboxed Progress Header + Mode Switch + Skip to Results */}
                <div className="pb-4 border-b border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-semibold tracking-[0.06em] text-[#FF5500] tabular-nums">
                        {mf.stepCounter(safeStepIndex + 1, totalSteps)}
                      </span>
                      <span className="text-xs font-medium text-[#D4D4D8]">
                        {mf.roles[currentQuestionRole]}
                      </span>
                      <span className="text-xs font-medium text-[#8E8E96]">
                        {mf.landing.modes[finderMode].title}
                      </span>
                      <button
                        type="button"
                        data-testid="finder-change-mode-btn"
                        onClick={() => setPhase('landing')}
                        className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] underline decoration-white/25 hover:decoration-white/60 underline-offset-4 transition-colors cursor-pointer"
                      >
                        {mf.changeMode}
                      </button>
                    </div>

                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        data-testid="finder-skip-to-results"
                        onClick={() => handleEnterResults()}
                        className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] underline decoration-[#FF5500]/65 underline-offset-4 transition-colors cursor-pointer"
                      >
                        {mf.skipToResults}
                      </button>
                    </div>
                  </div>

                  {/* Clickable Dynamic-Segment Progress Track */}
                  <div
                    className="grid gap-1"
                    style={{
                      gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))`,
                    }}
                  >
                    {activeQuestions.map((qId, idx) => {
                      const isCurrent = idx === safeStepIndex;
                      const isCompleted = idx < safeStepIndex;
                      return (
                        <button
                          key={qId}
                          type="button"
                          aria-label={mf.stepCounter(idx + 1, totalSteps)}
                          onClick={() => setStepIndex(idx)}
                          className={`h-1.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                            isCurrent
                              ? 'bg-[#FF5500]'
                              : isCompleted
                                ? 'bg-[#FF5500]/45 hover:bg-[#FF5500]/75'
                                : 'bg-white/[0.1] hover:bg-white/20'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Active Question Card */}
                <div className="bg-[#141417] overflow-hidden">
                  <div className="p-6 sm:p-8">
                    <AnimatePresence mode="wait" initial={false}>
                      {currentSingleQuestion ? (
                        <motion.div
                          key={currentSingleQuestion.id}
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-5"
                        >
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                              <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                                {currentSingleQuestion.title}
                              </h2>
                              {currentSingleQuestion.id === 'polling' && (
                                <button
                                  type="button"
                                  data-testid="finder-polling-help-trigger"
                                  onClick={() => setIsPollingHelpOpen(true)}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] underline decoration-white/25 hover:decoration-[#FF5500] underline-offset-4 transition-colors cursor-pointer"
                                >
                                  <HelpCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                                  <span>{mf.questions.polling.learnMoreLink}</span>
                                </button>
                              )}
                            </div>

                            {currentSingleQuestion.id === 'grip' && (
                              <GripGuideDiagram
                                selectedGrip={answers.grip}
                                labels={{
                                  palm: mf.questions.grip.palmShort,
                                  claw: mf.questions.grip.clawShort,
                                  fingertip: mf.questions.grip.fingertipShort,
                                }}
                                onSelect={(g) => currentSingleQuestion.onSelect(g)}
                              />
                            )}

                            {currentSingleQuestion.id === 'handSize' ? (
                              <HandMeasureDiagram
                                tipLabel={mf.questions.handSize.tipLabel}
                                wristLabel={mf.questions.handSize.wristLabel}
                                hintText={mf.questions.handSize.measureHint}
                                subHintText={mf.questions.handSize.rulerFallbackHint}
                              />
                            ) : currentSingleQuestion.id === 'handWidth' ? (
                              <HandWidthDiagram
                                hintText={mf.questions.handWidth.measureHint}
                                subHintText={mf.questions.handWidth.measureSubHint}
                              />
                            ) : (
                              currentSingleQuestion.hint && (
                                <p className="text-xs font-medium text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                                  {currentSingleQuestion.hint}
                                </p>
                              )
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {currentSingleQuestion.options.map((opt) => {
                              const selected = currentSingleQuestion.value === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  data-testid={`finder-opt-${currentSingleQuestion.id}-${opt.value}`}
                                  aria-pressed={selected}
                                  onClick={() => currentSingleQuestion.onSelect(opt.value)}
                                  className={`group text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-[background-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                    selected
                                      ? 'bg-[#FF5500]/[0.14]'
                                      : 'bg-[#0E0E11] hover:bg-[#1A1A1F]'
                                  }`}
                                >
                                  <span
                                    className={`text-sm font-medium leading-snug [word-break:auto-phrase] ${
                                      selected
                                        ? 'text-[#FF5500] font-semibold'
                                        : 'text-[#F4F4F6] group-hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </span>
                                  <span
                                    className={`w-4 h-4 flex items-center justify-center shrink-0 transition-colors ${
                                      selected
                                        ? 'bg-[#FF5500] text-[#0B0B0D]'
                                        : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
                                    }`}
                                  >
                                    {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <AnimatePresence initial={false}>
                            {currentSingleQuestion.id === 'grip' && answers.grip === 'claw' && (
                              <motion.div
                                key="claw-subtypes"
                                data-testid="finder-claw-subtypes"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                                className="overflow-hidden"
                              >
                                <div className="pt-1 grid grid-cols-2 sm:grid-cols-4 gap-2">
                                  {(
                                    [
                                      {
                                        value: 'rear' as ClawSubtypePref,
                                        label: mf.questions.grip.clawSubtypes.rear,
                                      },
                                      {
                                        value: 'middle' as ClawSubtypePref,
                                        label: mf.questions.grip.clawSubtypes.middle,
                                      },
                                      {
                                        value: 'fingertip_leaning' as ClawSubtypePref,
                                        label: mf.questions.grip.clawSubtypes.fingertipLeaning,
                                      },
                                      {
                                        value: 'none' as ClawSubtypePref,
                                        label: mf.questions.grip.clawSubtypes.none,
                                      },
                                    ]
                                  ).map((sub) => {
                                    const active = clawSubtype === sub.value;
                                    return (
                                      <button
                                        key={sub.value}
                                        type="button"
                                        data-testid={`finder-opt-claw-sub-${sub.value}`}
                                        aria-pressed={active}
                                        onClick={() => {
                                          setClawSubtype(sub.value);
                                          handleAdvanceWithAnswers({ ...answers, grip: 'claw' });
                                        }}
                                        className={`px-3 py-2 text-xs font-medium text-center transition-colors cursor-pointer ${
                                          active
                                            ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                            : 'bg-[#0E0E11] text-[#A1A1AA] hover:bg-[#1A1A1F] hover:text-[#F4F4F6]'
                                        }`}
                                      >
                                        {sub.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>

                          {currentSingleQuestion.neutralOption && (
                            <div className="pt-1">
                              <button
                                type="button"
                                data-testid={`finder-opt-${currentSingleQuestion.id}-${currentSingleQuestion.neutralOption.value}`}
                                aria-pressed={
                                  currentSingleQuestion.value ===
                                  currentSingleQuestion.neutralOption.value
                                }
                                onClick={() =>
                                  currentSingleQuestion.onSelect(
                                    currentSingleQuestion.neutralOption!.value
                                  )
                                }
                                className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                  currentSingleQuestion.value ===
                                  currentSingleQuestion.neutralOption.value
                                    ? 'bg-white/[0.06] text-[#F4F4F6]'
                                    : 'bg-[#0E0E11] hover:bg-[#1A1A1F] text-[#A1A1AA] hover:text-[#E4E4E7]'
                                }`}
                              >
                                <span className="text-xs sm:text-[13px] font-medium [word-break:auto-phrase]">
                                  {currentSingleQuestion.neutralOption.label}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                        </motion.div>
                      ) : currentQuestionId === 'referenceMouse' ? (
                        /* Q1: Current or Previously Used Mouse Selector + Prominent 1-Tap Skip */
                        <motion.div
                          key="step-reference-mouse"
                          data-testid="finder-step-reference-mouse"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-5"
                        >
                          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                            {mf.questions.referenceMouse.title}
                          </h2>

                          {referenceMouseDevice ? (
                            <div
                              data-testid="finder-selected-reference-mouse"
                              className="space-y-3"
                            >
                              <div className="flex items-center justify-between gap-3 px-4 py-3.5 bg-[#0E0E11]">
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <div className="w-11 h-11 bg-[#141417] flex items-center justify-center shrink-0">
                                    {referenceMouseDevice.imageUrl &&
                                    !failedImages[referenceMouseDevice.id] ? (
                                      <img
                                        src={referenceMouseDevice.imageUrl}
                                        alt={referenceMouseDevice.displayName}
                                        referrerPolicy="no-referrer"
                                        draggable={false}
                                        className="w-9 h-9 object-contain"
                                      />
                                    ) : (
                                      <TopDownMouseSilhouette online={true} size="compact" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-[#F4F4F6] truncate">
                                      {referenceMouseDevice.displayName}
                                    </div>
                                    <div className="mt-0.5 text-xs text-[#A1A1AA] tabular-nums truncate">
                                      {[
                                        !hasLeadingBrand(
                                          referenceMouseDevice.brand,
                                          referenceMouseDevice.displayName
                                        )
                                          ? referenceMouseDevice.brand
                                          : null,
                                        referenceMouseDevice.dimensionsMm
                                          ? `${referenceMouseDevice.dimensionsMm.length}×${referenceMouseDevice.dimensionsMm.width}×${referenceMouseDevice.dimensionsMm.height} mm`
                                          : null,
                                        referenceMouseDevice.weightGrams
                                          ? `${referenceMouseDevice.weightGrams} g`
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  data-testid="finder-clear-reference-mouse"
                                  onClick={() => {
                                    setAnswers((prev) => ({
                                      ...prev,
                                      referenceMouseId: null,
                                      referenceAdjust: { ...DEFAULT_REFERENCE_ADJUSTMENTS },
                                      referencePainPoints: [],
                                    }));
                                    setRefMouseQuery('');
                                  }}
                                  className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {mf.questions.referenceMouse.clearMouse}
                                </button>
                              </div>
                              <p className="text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                                {mf.questions.referenceMouse.selectedHint}
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="relative">
                                <Search
                                  className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                  strokeWidth={1.75}
                                />
                                <input
                                  type="text"
                                  data-testid="finder-reference-mouse-input"
                                  value={refMouseQuery}
                                  onChange={(e) => setRefMouseQuery(e.target.value)}
                                  placeholder={mf.questions.referenceMouse.searchPlaceholder(
                                    devices.length
                                  )}
                                  className="w-full h-11 pl-10 pr-9 bg-[#0E0E11] border-b border-white/[0.16] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none transition-colors"
                                />
                                {refMouseQuery && (
                                  <button
                                    type="button"
                                    onClick={() => setRefMouseQuery('')}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-white cursor-pointer"
                                    aria-label="Clear"
                                  >
                                    <X className="w-4 h-4" strokeWidth={1.75} />
                                  </button>
                                )}
                              </div>

                              {refMouseQuery.trim().length > 0 && (
                                <div className="bg-[#0E0E11] divide-y divide-white/[0.06] max-h-60 overflow-y-auto subtle-scrollbar">
                                  {refMouseSuggestions.length > 0 ? (
                                    refMouseSuggestions.map((dev) => (
                                      <button
                                        key={dev.id}
                                        type="button"
                                        data-testid={`finder-ref-suggestion-${dev.id}`}
                                        onClick={() => {
                                          setAnswers((prev) => ({
                                            ...prev,
                                            referenceMouseId: dev.id,
                                            referenceAdjust: { ...DEFAULT_REFERENCE_ADJUSTMENTS },
                                            referencePainPoints: [],
                                          }));
                                          setRefMouseQuery('');
                                        }}
                                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                                      >
                                        <div className="flex items-center gap-3 min-w-0">
                                          <div className="w-8 h-8 bg-[#141417] flex items-center justify-center shrink-0">
                                            {dev.imageUrl && !failedImages[dev.id] ? (
                                              <img
                                                src={dev.imageUrl}
                                                alt={dev.displayName}
                                                referrerPolicy="no-referrer"
                                                draggable={false}
                                                className="w-7 h-7 object-contain"
                                              />
                                            ) : (
                                              <TopDownMouseSilhouette online={true} size="compact" />
                                            )}
                                          </div>
                                          <div className="min-w-0">
                                            <div className="text-xs sm:text-sm font-semibold text-[#F4F4F6] truncate">
                                              {dev.displayName}
                                            </div>
                                            <div className="text-[11px] text-[#8E8E96] tabular-nums truncate">
                                              {[
                                                !hasLeadingBrand(dev.brand, dev.displayName)
                                                  ? dev.brand
                                                  : null,
                                                dev.dimensionsMm
                                                  ? `${dev.dimensionsMm.length}×${dev.dimensionsMm.width} mm`
                                                  : null,
                                                dev.weightGrams ? `${dev.weightGrams} g` : null,
                                              ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                            </div>
                                          </div>
                                        </div>
                                        <Plus
                                          className="w-4 h-4 text-[#FF5500] shrink-0"
                                          strokeWidth={2}
                                        />
                                      </button>
                                    ))
                                  ) : (
                                    <div className="px-3.5 py-3.5 text-xs text-[#8E8E96]">
                                      {mf.questions.referenceMouse.noMatch}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Prominent 1-Tap Skip Button for First-Time Buyers */}
                          <div className="pt-2">
                            <button
                              type="button"
                              data-testid="finder-ref-mouse-skip"
                              onClick={() => {
                                const nextAnswers: ExtendedFinderAnswers = {
                                  ...answers,
                                  referenceMouseId: null,
                                  referenceAdjust: { ...DEFAULT_REFERENCE_ADJUSTMENTS },
                                  referencePainPoints: [],
                                };
                                setAnswers(nextAnswers);
                                setRefMouseQuery('');
                                if (!isSingleEditMode) {
                                  setStepIndex(1);
                                }
                              }}
                              className="w-full px-4 py-3.5 bg-[#0E0E11] hover:bg-[#1A1A1F] text-left flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer"
                            >
                              <span className="text-sm font-medium text-[#E4E4E7] [word-break:auto-phrase]">
                                {mf.questions.referenceMouse.skipBtn}
                              </span>
                              <ArrowRight
                                className="w-4 h-4 text-[#A1A1AA] shrink-0"
                                strokeWidth={1.75}
                              />
                            </button>
                          </div>
                        </motion.div>
                      ) : currentQuestionId === 'referenceAdjust' ? (
                        /* Q2: Simple Size & Weight First, Optional Fine Details & Pain Points Folded */
                        (() => {
                          const { length, width, palmContact } = answers.referenceAdjust;
                          const unifiedSize: 'smaller' | 'same' | 'larger' | 'custom' =
                            length === 'shorter' && width === 'narrower'
                              ? 'smaller'
                              : length === 'longer' && width === 'wider'
                                ? 'larger'
                                : length === 'same' && width === 'same'
                                  ? 'same'
                                  : 'custom';
                          const extraDetailCount =
                            answers.referencePainPoints.length +
                            (palmContact !== 'same' ? 1 : 0) +
                            (unifiedSize === 'custom' ? 1 : 0);

                          return (
                            <motion.div
                              key="step-reference-adjust"
                              data-testid="finder-step-reference-adjust"
                              initial={{ opacity: 0, x: 10 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: -10 }}
                              transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                              className="space-y-5"
                            >
                              <div className="space-y-1.5">
                                <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                                  {mf.questions.referenceAdjust.title}
                                </h2>
                                <p className="text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                                  {mf.questions.referenceAdjust.subtitle}
                                </p>
                                {referenceMouseDevice && (
                                  <p className="text-xs font-medium text-[#D4D4D8] tabular-nums pt-1">
                                    {formatBrandAndModel(
                                      referenceMouseDevice.brand,
                                      referenceMouseDevice.displayName
                                    )}
                                    {referenceMouseDevice.dimensionsMm
                                      ? ` (${referenceMouseDevice.dimensionsMm.length} × ${referenceMouseDevice.dimensionsMm.width} × ${referenceMouseDevice.dimensionsMm.height} mm`
                                      : ''}
                                    {referenceMouseDevice.weightGrams
                                      ? referenceMouseDevice.dimensionsMm
                                        ? ` · ${referenceMouseDevice.weightGrams} g)`
                                        : ` (${referenceMouseDevice.weightGrams} g)`
                                      : referenceMouseDevice.dimensionsMm
                                        ? ')'
                                        : ''}
                                  </p>
                                )}
                              </div>

                              {/* Primary 2 Simple Axes: Size & Weight */}
                              <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
                                {/* Row 1: Unified Size */}
                                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                  <span className="text-xs sm:text-[13px] font-semibold text-[#E4E4E7] shrink-0">
                                    {mf.questions.referenceAdjust.size.label}
                                  </span>
                                  <div className="grid grid-cols-3 gap-1.5 sm:w-[400px]">
                                    {(
                                      [
                                        {
                                          value: 'smaller' as const,
                                          label: mf.questions.referenceAdjust.size.smaller,
                                          length: 'shorter' as ReferenceLengthDir,
                                          width: 'narrower' as ReferenceWidthDir,
                                        },
                                        {
                                          value: 'same' as const,
                                          label: mf.questions.referenceAdjust.size.same,
                                          length: 'same' as ReferenceLengthDir,
                                          width: 'same' as ReferenceWidthDir,
                                        },
                                        {
                                          value: 'larger' as const,
                                          label: mf.questions.referenceAdjust.size.larger,
                                          length: 'longer' as ReferenceLengthDir,
                                          width: 'wider' as ReferenceWidthDir,
                                        },
                                      ]
                                    ).map((opt) => {
                                      const active = unifiedSize === opt.value;
                                      return (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          data-testid={`finder-adj-size-${opt.value}`}
                                          aria-pressed={active}
                                          onClick={() =>
                                            setAnswers((prev) => ({
                                              ...prev,
                                              referenceAdjust: {
                                                ...prev.referenceAdjust,
                                                length: opt.length,
                                                width: opt.width,
                                              },
                                            }))
                                          }
                                          className={`px-2.5 py-2.5 text-xs font-medium text-center transition-colors cursor-pointer ${
                                            active
                                              ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                              : 'bg-[#0E0E11] text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Row 2: Weight */}
                                <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                  <span className="text-xs sm:text-[13px] font-semibold text-[#E4E4E7] shrink-0">
                                    {mf.questions.referenceAdjust.weight.label}
                                  </span>
                                  <div className="grid grid-cols-3 gap-1.5 sm:w-[400px]">
                                    {(
                                      [
                                        {
                                          value: 'lighter' as ReferenceWeightDir,
                                          label: mf.questions.referenceAdjust.weight.lighter,
                                        },
                                        {
                                          value: 'same' as ReferenceWeightDir,
                                          label: mf.questions.referenceAdjust.weight.same,
                                        },
                                        {
                                          value: 'heavier' as ReferenceWeightDir,
                                          label: mf.questions.referenceAdjust.weight.heavier,
                                        },
                                      ]
                                    ).map((opt) => {
                                      const active = answers.referenceAdjust.weight === opt.value;
                                      return (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          data-testid={`finder-adj-weight-${opt.value}`}
                                          aria-pressed={active}
                                          onClick={() =>
                                            setAnswers((prev) => ({
                                              ...prev,
                                              referenceAdjust: {
                                                ...prev.referenceAdjust,
                                                weight: opt.value,
                                              },
                                            }))
                                          }
                                          className={`px-2.5 py-2.5 text-xs font-medium text-center transition-colors cursor-pointer ${
                                            active
                                              ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                              : 'bg-[#0E0E11] text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>

                              {/* Optional Collapsible Section: Fine Shape & Pain Points */}
                              <div className="space-y-3">
                                <button
                                  type="button"
                                  data-testid="finder-adj-details-toggle"
                                  aria-expanded={isAdjustDetailsOpen}
                                  onClick={() => setIsAdjustDetailsOpen((prev) => !prev)}
                                  className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                                >
                                  <span>{mf.questions.referenceAdjust.moreDetailsToggle}</span>
                                  {extraDetailCount > 0 && (
                                    <span className="text-xs font-semibold text-[#FF5500] tabular-nums">
                                      ({extraDetailCount})
                                    </span>
                                  )}
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                      isAdjustDetailsOpen ? 'rotate-180' : ''
                                    }`}
                                    strokeWidth={1.75}
                                  />
                                </button>

                                <AnimatePresence initial={false}>
                                  {isAdjustDetailsOpen && (
                                    <motion.div
                                      key="reference-adjust-details"
                                      initial={{ opacity: 0, height: 0 }}
                                      animate={{ opacity: 1, height: 'auto' }}
                                      exit={{ opacity: 0, height: 0 }}
                                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                      className="overflow-hidden"
                                    >
                                      <div className="bg-[#101013] px-4 py-4 space-y-5">
                                        {/* Fine Shape Axes: Length, Width, Palm Support */}
                                        <div className="space-y-1">
                                          <h3 className="text-xs font-semibold text-[#D4D4D8] pb-1">
                                            {mf.questions.referenceAdjust.fineShapeHeading}
                                          </h3>
                                          <div className="divide-y divide-white/[0.06]">
                                            {/* Length */}
                                            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                              <span className="text-xs font-medium text-[#A1A1AA] shrink-0">
                                                {mf.questions.referenceAdjust.length.label}
                                              </span>
                                              <div className="grid grid-cols-3 gap-1.5 sm:w-[340px]">
                                                {(
                                                  [
                                                    {
                                                      value: 'shorter' as ReferenceLengthDir,
                                                      label: mf.questions.referenceAdjust.length.shorter,
                                                    },
                                                    {
                                                      value: 'same' as ReferenceLengthDir,
                                                      label: mf.questions.referenceAdjust.length.same,
                                                    },
                                                    {
                                                      value: 'longer' as ReferenceLengthDir,
                                                      label: mf.questions.referenceAdjust.length.longer,
                                                    },
                                                  ]
                                                ).map((opt) => {
                                                  const active = length === opt.value;
                                                  return (
                                                    <button
                                                      key={opt.value}
                                                      type="button"
                                                      data-testid={`finder-adj-length-${opt.value}`}
                                                      aria-pressed={active}
                                                      onClick={() =>
                                                        setAnswers((prev) => ({
                                                          ...prev,
                                                          referenceAdjust: {
                                                            ...prev.referenceAdjust,
                                                            length: opt.value,
                                                          },
                                                        }))
                                                      }
                                                      className={`px-2 py-2 text-xs font-medium text-center transition-colors cursor-pointer ${
                                                        active
                                                          ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                                          : 'bg-[#0B0B0D] text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                                      }`}
                                                    >
                                                      {opt.label}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>

                                            {/* Width */}
                                            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                              <span className="text-xs font-medium text-[#A1A1AA] shrink-0">
                                                {mf.questions.referenceAdjust.width.label}
                                              </span>
                                              <div className="grid grid-cols-3 gap-1.5 sm:w-[340px]">
                                                {(
                                                  [
                                                    {
                                                      value: 'narrower' as ReferenceWidthDir,
                                                      label: mf.questions.referenceAdjust.width.narrower,
                                                    },
                                                    {
                                                      value: 'same' as ReferenceWidthDir,
                                                      label: mf.questions.referenceAdjust.width.same,
                                                    },
                                                    {
                                                      value: 'wider' as ReferenceWidthDir,
                                                      label: mf.questions.referenceAdjust.width.wider,
                                                    },
                                                  ]
                                                ).map((opt) => {
                                                  const active = width === opt.value;
                                                  return (
                                                    <button
                                                      key={opt.value}
                                                      type="button"
                                                      data-testid={`finder-adj-width-${opt.value}`}
                                                      aria-pressed={active}
                                                      onClick={() =>
                                                        setAnswers((prev) => ({
                                                          ...prev,
                                                          referenceAdjust: {
                                                            ...prev.referenceAdjust,
                                                            width: opt.value,
                                                          },
                                                        }))
                                                      }
                                                      className={`px-2 py-2 text-xs font-medium text-center transition-colors cursor-pointer ${
                                                        active
                                                          ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                                          : 'bg-[#0B0B0D] text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                                      }`}
                                                    >
                                                      {opt.label}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>

                                            {/* Palm Support */}
                                            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                              <span className="text-xs font-medium text-[#A1A1AA] shrink-0">
                                                {mf.questions.referenceAdjust.palmContact.label}
                                              </span>
                                              <div className="grid grid-cols-3 gap-1.5 sm:w-[340px]">
                                                {(
                                                  [
                                                    {
                                                      value: 'less' as ReferencePalmDir,
                                                      label: mf.questions.referenceAdjust.palmContact.less,
                                                    },
                                                    {
                                                      value: 'same' as ReferencePalmDir,
                                                      label: mf.questions.referenceAdjust.palmContact.same,
                                                    },
                                                    {
                                                      value: 'more' as ReferencePalmDir,
                                                      label: mf.questions.referenceAdjust.palmContact.more,
                                                    },
                                                  ]
                                                ).map((opt) => {
                                                  const active = palmContact === opt.value;
                                                  return (
                                                    <button
                                                      key={opt.value}
                                                      type="button"
                                                      data-testid={`finder-adj-palm-${opt.value}`}
                                                      aria-pressed={active}
                                                      onClick={() =>
                                                        setAnswers((prev) => ({
                                                          ...prev,
                                                          referenceAdjust: {
                                                            ...prev.referenceAdjust,
                                                            palmContact: opt.value,
                                                          },
                                                        }))
                                                      }
                                                      className={`px-2 py-2 text-xs font-medium text-center transition-colors cursor-pointer ${
                                                        active
                                                          ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                                          : 'bg-[#0B0B0D] text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                                      }`}
                                                    >
                                                      {opt.label}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          </div>
                                        </div>

                                        {/* Pain Points Multi-Select */}
                                        <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                                          <h3 className="text-xs font-semibold text-[#D4D4D8]">
                                            {mf.questions.referenceAdjust.painPointsHeading}
                                          </h3>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                            {(
                                              [
                                                'pinky_cramp',
                                                'slippery',
                                                'click_too_heavy',
                                                'click_too_light',
                                                'side_button_misclick',
                                                'side_button_hard_to_press',
                                                'palm_fatigue',
                                              ] as ReferencePainPoint[]
                                            ).map((point) => {
                                              const active = answers.referencePainPoints.includes(point);
                                              return (
                                                <button
                                                  key={point}
                                                  type="button"
                                                  data-testid={`finder-pain-${point}`}
                                                  aria-pressed={active}
                                                  onClick={() => handleTogglePainPoint(point)}
                                                  className={`group text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                                    active
                                                      ? 'bg-[#FF5500]/[0.14] text-[#FF5500]'
                                                      : 'bg-[#0B0B0D] hover:bg-white/[0.05] text-[#D4D4D8] hover:text-white'
                                                  }`}
                                                >
                                                  <span className="text-xs font-medium leading-snug [word-break:auto-phrase]">
                                                    {mf.questions.referenceAdjust.painPoints[point]}
                                                  </span>
                                                  <span
                                                    className={`w-3.5 h-3.5 flex items-center justify-center shrink-0 transition-colors ${
                                                      active
                                                        ? 'bg-[#FF5500] text-[#0B0B0D]'
                                                        : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
                                                    }`}
                                                  >
                                                    {active && (
                                                      <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                                                    )}
                                                  </span>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      </div>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>
                            </motion.div>
                          );
                        })()
                      ) : currentQuestionId === 'movementStyle' ? (
                        /* Movement Style + Independent Lift Frequency (Non-Exclusive) */
                        <motion.div
                          key="step-movement-style"
                          data-testid="finder-step-movement-style"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-5"
                        >
                          <div className="space-y-1.5">
                            <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                              {mf.questions.movementStyle.title}
                            </h2>
                            <p className="text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                              {mf.questions.movementStyle.hint}
                            </p>
                          </div>

                          {/* Sub-section A: Aiming Motion */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#D4D4D8]">
                              {mf.questions.movementStyle.aimHeading}
                            </div>
                            <div className="grid grid-cols-1 gap-2">
                              {(
                                [
                                  {
                                    value: 'wrist' as AimStylePref,
                                    label: mf.questions.movementStyle.aimWrist,
                                  },
                                  {
                                    value: 'arm' as AimStylePref,
                                    label: mf.questions.movementStyle.aimArm,
                                  },
                                  {
                                    value: 'mixed' as AimStylePref,
                                    label: mf.questions.movementStyle.aimMixed,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.aimStyle === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-aim-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        aimStyle: prev.aimStyle === opt.value ? 'any' : opt.value,
                                      }))
                                    }
                                    className={`group text-left px-4 py-3 flex items-center justify-between gap-3 transition-[background-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? 'bg-[#FF5500]/[0.14]'
                                        : 'bg-[#0E0E11] hover:bg-[#1A1A1F]'
                                    }`}
                                  >
                                    <span
                                      className={`text-sm font-medium leading-snug [word-break:auto-phrase] ${
                                        selected
                                          ? 'text-[#FF5500] font-semibold'
                                          : 'text-[#F4F4F6] group-hover:text-white'
                                      }`}
                                    >
                                      {opt.label}
                                    </span>
                                    <span
                                      className={`w-4 h-4 flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? 'bg-[#FF5500] text-[#0B0B0D]'
                                          : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Sub-section B: Lift & Reposition Frequency (Independent of Wrist/Arm) */}
                          <div className="pt-4 border-t border-white/[0.06] space-y-2.5">
                            <div className="text-xs font-semibold text-[#D4D4D8]">
                              {mf.questions.movementStyle.liftHeading}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {(
                                [
                                  {
                                    value: 'often' as LiftFrequencyPref,
                                    label: mf.questions.movementStyle.liftOften,
                                  },
                                  {
                                    value: 'sometimes' as LiftFrequencyPref,
                                    label: mf.questions.movementStyle.liftSometimes,
                                  },
                                  {
                                    value: 'rarely' as LiftFrequencyPref,
                                    label: mf.questions.movementStyle.liftRarely,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.liftFrequency === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-lift-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        liftFrequency:
                                          prev.liftFrequency === opt.value ? 'any' : opt.value,
                                      }))
                                    }
                                    className={`px-3.5 py-2.5 text-xs sm:text-[13px] font-medium text-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? 'bg-[#FF5500]/[0.16] text-[#FF5500] font-semibold'
                                        : 'bg-[#0E0E11] text-[#D4D4D8] hover:bg-[#1A1A1F] hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="pt-1">
                            <button
                              type="button"
                              data-testid="finder-opt-movement-skip"
                              onClick={() =>
                                handleAdvanceWithAnswers({
                                  ...answers,
                                  aimStyle: 'any',
                                  liftFrequency: 'any',
                                })
                              }
                              className="w-full px-4 py-3 bg-[#0E0E11] hover:bg-[#1A1A1F] text-[#A1A1AA] hover:text-[#E4E4E7] text-left flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer"
                            >
                              <span className="text-xs sm:text-[13px] font-medium">
                                {mf.questions.movementStyle.any}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                            </button>
                          </div>
                        </motion.div>
                      ) : currentQuestionId === 'connectivity' ? (
                        /* Gate: Official Connectivity Options + Explicit AND/OR + Left-Handed Operation */
                        <motion.div
                          key="step-connectivity"
                          data-testid="finder-step-connectivity"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-5"
                        >
                          <div className="space-y-1.5">
                            <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                              {mf.questions.connectivity.title}
                            </h2>
                            <p className="text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                              {mf.questions.connectivity.hint}
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {(
                              [
                                {
                                  value: 'wireless_24g' as const,
                                  label: mf.questions.connectivity.wireless24g,
                                },
                                {
                                  value: 'bluetooth' as const,
                                  label: mf.questions.connectivity.bluetooth,
                                },
                                {
                                  value: 'wired' as const,
                                  label: mf.questions.connectivity.wired,
                                },
                              ]
                            ).map((opt) => {
                              const selected = answers.connectivityModes.includes(opt.value);
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  data-testid={`finder-opt-connectivity-${opt.value}`}
                                  aria-pressed={selected}
                                  onClick={() => handleToggleConnectivity(opt.value)}
                                  className={`group text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-[background-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                    selected
                                      ? 'bg-[#FF5500]/[0.14]'
                                      : 'bg-[#0E0E11] hover:bg-[#1A1A1F]'
                                  }`}
                                >
                                  <span
                                    className={`text-sm font-medium leading-snug [word-break:auto-phrase] ${
                                      selected
                                        ? 'text-[#FF5500] font-semibold'
                                        : 'text-[#F4F4F6] group-hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </span>
                                  <span
                                    className={`w-4 h-4 flex items-center justify-center shrink-0 transition-colors ${
                                      selected
                                        ? 'bg-[#FF5500] text-[#0B0B0D]'
                                        : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
                                    }`}
                                  >
                                    {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Explicit AND / OR Match Mode (shown smoothly when 2+ modes are selected) */}
                          <AnimatePresence initial={false}>
                            {answers.connectivityModes.length >= 2 && (
                              <motion.div
                                key="connectivity-match-mode"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                className="overflow-hidden"
                              >
                                <div className="pt-2 space-y-2">
                                  <div className="text-xs font-medium text-[#A1A1AA]">
                                    {mf.questions.connectivity.matchModeLabel}
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {(
                                      [
                                        {
                                          value: 'all' as ConnectivityMatchMode,
                                          label: mf.questions.connectivity.matchAll,
                                        },
                                        {
                                          value: 'any' as ConnectivityMatchMode,
                                          label: mf.questions.connectivity.matchAny,
                                        },
                                      ]
                                    ).map((mOpt) => {
                                      const active = answers.connectivityMatchMode === mOpt.value;
                                      return (
                                        <button
                                          key={mOpt.value}
                                          type="button"
                                          data-testid={`finder-connectivity-mode-${mOpt.value}`}
                                          aria-pressed={active}
                                          onClick={() =>
                                            setAnswers((prev) => ({
                                              ...prev,
                                              connectivityMatchMode: mOpt.value,
                                            }))
                                          }
                                          className={`px-3.5 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                                            active
                                              ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                              : 'bg-[#0E0E11] text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                          }`}
                                        >
                                          {mOpt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>

                          {/* Quiet Left-Handed Operation Checkbox (Always reachable even when shape is skipped) */}
                          <div className="pt-1">
                            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                data-testid="finder-left-handed-checkbox"
                                checked={answers.leftHanded}
                                onChange={(e) =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    leftHanded: e.target.checked,
                                  }))
                                }
                                className="w-4 h-4 accent-[#FF5500] cursor-pointer"
                              />
                              <span className="text-xs sm:text-[13px] font-medium text-[#D4D4D8]">
                                {mf.questions.shape.leftHandedCheckbox}
                              </span>
                            </label>
                          </div>

                          {/* Separate Neutral Skip for Connectivity */}
                          <div className="pt-1">
                            <button
                              type="button"
                              data-testid="finder-opt-connectivity-any"
                              onClick={() =>
                                handleAdvanceWithAnswers({
                                  ...answers,
                                  connectivityModes: [],
                                })
                              }
                              className="w-full px-4 py-3 bg-[#0E0E11] hover:bg-[#1A1A1F] text-[#A1A1AA] hover:text-[#E4E4E7] text-left flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer"
                            >
                              <span className="text-xs sm:text-[13px] font-medium">
                                {mf.questions.connectivity.any}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                            </button>
                          </div>
                        </motion.div>
                      ) : (
                        /* Preference: Shell Holes vs Body Material (Kept Clearly Separate) */
                        <motion.div
                          key="step-shell-preference"
                          data-testid="finder-step-shell-preference"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-5"
                        >
                          <div className="space-y-1.5">
                            <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                              {mf.questions.shellPreference.title}
                            </h2>
                            <p className="text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                              {mf.questions.shellPreference.hint}
                            </p>
                          </div>

                          {/* Row A: Shell Holes (Appearance / Maintenance) */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#D4D4D8]">
                              {mf.questions.shellPreference.holesHeading}
                            </div>
                            <div className="grid grid-cols-1 gap-2">
                              {(
                                [
                                  {
                                    value: 'solid' as ShellHolesPref,
                                    label: mf.questions.shellPreference.holesSolid,
                                  },
                                  {
                                    value: 'perforated_ok' as ShellHolesPref,
                                    label: mf.questions.shellPreference.holesPerforatedOk,
                                  },
                                  {
                                    value: 'any' as ShellHolesPref,
                                    label: mf.questions.shellPreference.either,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.shellHoles === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-holes-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        shellHoles: opt.value,
                                      }))
                                    }
                                    className={`group text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? opt.value === 'any'
                                          ? 'bg-white/[0.07] text-[#F4F4F6]'
                                          : 'bg-[#FF5500]/[0.14] text-[#FF5500]'
                                        : 'bg-[#0E0E11] hover:bg-[#1A1A1F] text-[#D4D4D8] hover:text-white'
                                    }`}
                                  >
                                    <span className="text-xs sm:text-sm font-medium leading-snug [word-break:auto-phrase]">
                                      {opt.label}
                                    </span>
                                    <span
                                      className={`w-4 h-4 flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? opt.value === 'any'
                                            ? 'bg-white/25 text-[#0B0B0D]'
                                            : 'bg-[#FF5500] text-[#0B0B0D]'
                                          : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Row B: Body Material (Feel / Rigidity) */}
                          <div className="pt-4 border-t border-white/[0.06] space-y-2.5">
                            <div className="text-xs font-semibold text-[#D4D4D8]">
                              {mf.questions.shellPreference.materialHeading}
                            </div>
                            <div className="grid grid-cols-1 gap-2">
                              {(
                                [
                                  {
                                    value: 'resin' as ShellMaterialPref,
                                    label: mf.questions.shellPreference.materialResin,
                                  },
                                  {
                                    value: 'metal_carbon' as ShellMaterialPref,
                                    label: mf.questions.shellPreference.materialMetalCarbon,
                                  },
                                  {
                                    value: 'any' as ShellMaterialPref,
                                    label: mf.questions.shellPreference.either,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.shellMaterial === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-material-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        shellMaterial: opt.value,
                                      }))
                                    }
                                    className={`group text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? opt.value === 'any'
                                          ? 'bg-white/[0.07] text-[#F4F4F6]'
                                          : 'bg-[#FF5500]/[0.14] text-[#FF5500]'
                                        : 'bg-[#0E0E11] hover:bg-[#1A1A1F] text-[#D4D4D8] hover:text-white'
                                    }`}
                                  >
                                    <span className="text-xs sm:text-sm font-medium leading-snug [word-break:auto-phrase]">
                                      {opt.label}
                                    </span>
                                    <span
                                      className={`w-4 h-4 flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? opt.value === 'any'
                                            ? 'bg-white/25 text-[#0B0B0D]'
                                            : 'bg-[#FF5500] text-[#0B0B0D]'
                                          : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="pt-1">
                            <button
                              type="button"
                              data-testid="finder-opt-shell-skip"
                              onClick={() =>
                                handleAdvanceWithAnswers({
                                  ...answers,
                                  shellHoles: 'any',
                                  shellMaterial: 'any',
                                })
                              }
                              className="w-full px-4 py-3 bg-[#0E0E11] hover:bg-[#1A1A1F] text-[#A1A1AA] hover:text-[#E4E4E7] text-left flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer"
                            >
                              <span className="text-xs sm:text-[13px] font-medium">
                                {mf.questions.shellPreference.skipBoth}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.75} />
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Compact Footer Navigation */}
                    <div className="mt-7 pt-5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        data-testid="finder-prev-step"
                        disabled={safeStepIndex === 0}
                        onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                        className="inline-flex items-center gap-1.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{mf.prevStep}</span>
                      </button>

                      {isSingleEditMode ? (
                        <div className="flex items-center gap-2.5">
                          {safeStepIndex < lastStepIndex && (
                            <button
                              type="button"
                              data-testid="finder-next-step"
                              onClick={() => setStepIndex(safeStepIndex + 1)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white/[0.07] hover:bg-white/[0.13] text-[#F4F4F6] text-xs sm:text-[13px] font-medium active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                            >
                              <span>{mf.nextStep}</span>
                              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid="finder-single-edit-update"
                            onClick={handleApplySingleEdit}
                            className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={2.25} />
                            <span>{mf.results.singleEditUpdateBtn}</span>
                          </button>
                        </div>
                      ) : (
                        (currentQuestionId === 'referenceMouse' ||
                          currentQuestionId === 'referenceAdjust' ||
                          (currentQuestionId === 'grip' && answers.grip === 'claw') ||
                          currentQuestionId === 'movementStyle' ||
                          currentQuestionId === 'connectivity' ||
                          currentQuestionId === 'shellPreference') &&
                        (safeStepIndex >= lastStepIndex ? (
                          <button
                            type="button"
                            data-testid="finder-show-results"
                            onClick={() => handleEnterResults()}
                            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" strokeWidth={2} />
                            <span>{mf.showResults}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="finder-next-step"
                            onClick={() => setStepIndex(safeStepIndex + 1)}
                            className="inline-flex items-center gap-2 px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                          >
                            <span>
                              {currentQuestionId === 'referenceMouse' && !referenceMouseDevice
                                ? mf.skipStep
                                : mf.nextStep}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            ) : (
              /* ========================= RESULTS & COMPARE PHASE ========================= */
              <motion.div
                key="finder-phase-results"
                data-testid="finder-results-phase"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="space-y-8"
              >
                {/* Unboxed Top Controls Bar: Borderless Underline Tabs + Quick Criteria Summary */}
                <div className="pb-5 border-b border-white/[0.08] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    {/* 2 Result Display Modes (Borderless Underline Tabs with Sliding Orange Bar) */}
                    <div
                      role="tablist"
                      className="inline-flex items-center gap-7 self-start"
                    >
                      <button
                        type="button"
                        role="tab"
                        data-testid="finder-mode-best"
                        aria-selected={resultMode === 'best'}
                        onClick={() => setResultMode('best')}
                        className={`relative inline-flex items-center gap-2 pb-2.5 text-[13px] sm:text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none ${
                          resultMode === 'best'
                            ? 'text-[#F4F4F6]'
                            : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        <Target
                          className={`w-4 h-4 ${
                            resultMode === 'best' ? 'text-[#FF5500]' : ''
                          }`}
                          strokeWidth={1.85}
                        />
                        <span>{mf.results.modeBestMatch}</span>
                        {resultMode === 'best' && (
                          <motion.span
                            layoutId="finder-result-tab-underline"
                            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF5500]"
                          />
                        )}
                      </button>

                      <button
                        type="button"
                        role="tab"
                        data-testid="finder-mode-compare"
                        aria-selected={resultMode === 'compare'}
                        onClick={() => setResultMode('compare')}
                        className={`relative inline-flex items-center gap-2 pb-2.5 text-[13px] sm:text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none ${
                          resultMode === 'compare'
                            ? 'text-[#F4F4F6]'
                            : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        <Layers
                          className={`w-4 h-4 ${
                            resultMode === 'compare' ? 'text-[#FF5500]' : ''
                          }`}
                          strokeWidth={1.85}
                        />
                        <span>{mf.results.modeCompare}</span>
                        {resultMode === 'compare' && (
                          <motion.span
                            layoutId="finder-result-tab-underline"
                            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF5500]"
                          />
                        )}
                      </button>
                    </div>

                    {/* Page Indicator & Borderless Actions */}
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pb-1">
                      <span className="text-[13px] font-medium tabular-nums text-[#8E8E96]">
                        {mf.results.pageIndicator(safePage + 1, totalPages)}
                      </span>
                      <button
                        type="button"
                        data-testid="finder-action-more"
                        onClick={handleMoreCandidates}
                        className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#FF5500]/12 hover:bg-[#FF5500]/22 text-[#FF5500] text-[13px] font-semibold transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                        <span>{mf.results.actionMoreCandidates}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="finder-action-edit"
                        onClick={() => handleEditConditions()}
                        className="inline-flex items-center gap-2 px-1 py-2 text-[13px] font-medium text-[#D4D4D8] hover:text-white transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                        <span>{mf.results.actionEditConditions}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="finder-action-restart"
                        onClick={handleRestart}
                        className="inline-flex items-center gap-2 px-1 py-2 text-[13px] font-medium text-[#8E8E96] hover:text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
                        <span>{mf.results.actionRestart}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quiet Results-Screen Optional Filters: Brand, Release Era, Shell, Switch & Folded Current Criteria */}
                  <div
                    data-testid="finder-result-filters"
                    className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-2.5"
                  >
                    {/* 1. Brand */}
                    <label className="inline-flex items-center gap-2 text-xs">
                      <span className="font-medium text-[#8E8E96]">
                        {mf.results.filters.brandLabel}:
                      </span>
                      <select
                        data-testid="finder-result-brand-select"
                        value={resultBrandFilter}
                        onChange={(e) => {
                          setResultBrandFilter(e.target.value);
                          setCandidatePage(0);
                        }}
                        className="bg-[#141417] border-b border-white/[0.18] focus:border-[#FF5500] px-1.5 py-1 text-xs font-medium text-[#F4F4F6] focus:outline-none cursor-pointer"
                      >
                        <option value="all" className="bg-[#141417] text-[#F4F4F6]">
                          {mf.results.filters.brandAll}
                        </option>
                        {resultAvailableBrands.map(({ brand, count }) => (
                          <option
                            key={brand}
                            value={brand}
                            className="bg-[#141417] text-[#F4F4F6]"
                          >
                            {brand} ({count})
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* 2. Release Era */}
                    <div className="inline-flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-[#8E8E96]">
                        {mf.results.filters.eraLabel}:
                      </span>
                      <div className="inline-flex items-center gap-1">
                        {(
                          [
                            { id: 'all' as ResultEraFilter, label: mf.results.filters.eraAll },
                            {
                              id: 'recent' as ResultEraFilter,
                              label: mf.results.filters.eraRecent,
                            },
                            {
                              id: 'classic' as ResultEraFilter,
                              label: mf.results.filters.eraClassic,
                            },
                          ]
                        ).map((eraOpt) => {
                          const active = resultEraFilter === eraOpt.id;
                          return (
                            <button
                              key={eraOpt.id}
                              type="button"
                              data-testid={`finder-result-era-${eraOpt.id}`}
                              aria-pressed={active}
                              onClick={() => {
                                setResultEraFilter(eraOpt.id);
                                setCandidatePage(0);
                              }}
                              className={`px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04]'
                              }`}
                            >
                              {eraOpt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 3. Shell / Material */}
                    <label className="inline-flex items-center gap-2 text-xs">
                      <span className="font-medium text-[#8E8E96]">
                        {mf.results.filters.shellLabel}:
                      </span>
                      <select
                        data-testid="finder-result-shell-select"
                        value={resultShellFilter}
                        onChange={(e) => {
                          setResultShellFilter(e.target.value as ResultShellFilter);
                          setCandidatePage(0);
                        }}
                        className="bg-[#141417] border-b border-white/[0.18] focus:border-[#FF5500] px-1.5 py-1 text-xs font-medium text-[#F4F4F6] focus:outline-none cursor-pointer"
                      >
                        <option value="all" className="bg-[#141417] text-[#F4F4F6]">
                          {mf.results.filters.shellAll}
                        </option>
                        <option value="solid" className="bg-[#141417] text-[#F4F4F6]">
                          {mf.results.filters.shellSolid}
                        </option>
                        <option value="perforated" className="bg-[#141417] text-[#F4F4F6]">
                          {mf.results.filters.shellPerforated}
                        </option>
                        <option value="magnesium" className="bg-[#141417] text-[#F4F4F6]">
                          {mf.results.filters.shellMagnesium}
                        </option>
                      </select>
                    </label>

                    {/* 4. Switch Type */}
                    <div className="inline-flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-medium text-[#8E8E96]">
                        {mf.results.filters.switchLabel}:
                      </span>
                      <div className="inline-flex items-center gap-1">
                        {(
                          [
                            {
                              id: 'all' as ResultSwitchFilter,
                              label: mf.results.filters.switchAll,
                            },
                            {
                              id: 'optical' as ResultSwitchFilter,
                              label: mf.results.filters.switchOptical,
                            },
                            {
                              id: 'mechanical' as ResultSwitchFilter,
                              label: mf.results.filters.switchMechanical,
                            },
                          ]
                        ).map((swOpt) => {
                          const active = resultSwitchFilter === swOpt.id;
                          return (
                            <button
                              key={swOpt.id}
                              type="button"
                              data-testid={`finder-result-switch-${swOpt.id}`}
                              aria-pressed={active}
                              onClick={() => {
                                setResultSwitchFilter(swOpt.id);
                                setCandidatePage(0);
                              }}
                              className={`px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04]'
                              }`}
                            >
                              {swOpt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 5. Folded Current Criteria Toggle (Collapsed by default) */}
                    <button
                      type="button"
                      data-testid="finder-toggle-conditions"
                      aria-expanded={isConditionsOpen}
                      onClick={() => setIsConditionsOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        isConditionsOpen
                          ? 'text-[#FF5500]'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <span>{mf.results.quickSummaryLabel}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isConditionsOpen ? 'rotate-180' : ''
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>

                    {hasActiveResultFilters && (
                      <div className="inline-flex items-center gap-3 ml-auto">
                        <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                          {mf.matchingCount(filteredCandidates.length)}
                        </span>
                        <button
                          type="button"
                          data-testid="finder-result-filters-clear"
                          onClick={resetAllResultFilters}
                          className="text-xs font-medium text-[#FF5500] hover:underline underline-offset-4 cursor-pointer"
                        >
                          {mf.results.filters.clearFilters}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Smoothly Collapsible Current Criteria + Redo Specific Question Drawer */}
                  <AnimatePresence initial={false}>
                    {isConditionsOpen && (
                      <motion.div
                        key="finder-conditions-drawer"
                        data-testid="finder-conditions-drawer"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="overflow-hidden"
                      >
                        <div className="pt-3 border-t border-white/[0.06] space-y-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {activeSummaryChips.length > 0 ? (
                              activeSummaryChips.map((chip) => (
                                <button
                                  key={chip.key}
                                  type="button"
                                  data-testid={`finder-condition-chip-${chip.key}`}
                                  onClick={() => handleEditSingleQuestion(chip.questionId)}
                                  className="px-2.5 py-1 bg-white/[0.05] hover:bg-white/[0.1] text-xs text-[#D4D4D8] hover:text-[#FF5500] transition-colors cursor-pointer"
                                >
                                  {chip.label}
                                </button>
                              ))
                            ) : (
                              <span className="text-xs text-[#8E8E96]">
                                {mf.results.noConditionsSelected}
                              </span>
                            )}
                          </div>

                          <div className="space-y-2">
                            <button
                              type="button"
                              data-testid="finder-redo-specific-toggle"
                              aria-expanded={isQuestionPickerOpen}
                              onClick={() => setIsQuestionPickerOpen((prev) => !prev)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                            >
                              <span>{mf.results.redoSpecificQuestion}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isQuestionPickerOpen ? 'rotate-180' : ''
                                }`}
                                strokeWidth={1.75}
                              />
                            </button>

                            <AnimatePresence initial={false}>
                              {isQuestionPickerOpen && (
                                <motion.div
                                  key="finder-specific-question-list"
                                  data-testid="finder-specific-question-list"
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                  className="overflow-hidden"
                                >
                                  <div className="pt-1 flex flex-wrap items-center gap-1.5">
                                    {activeQuestions.map((qId, idx) => (
                                      <button
                                        key={qId}
                                        type="button"
                                        data-testid={`finder-redo-q-${qId}`}
                                        onClick={() => handleEditSingleQuestion(qId)}
                                        className="px-2.5 py-1 bg-[#141417] hover:bg-[#1C1C22] text-xs text-[#D4D4D8] hover:text-[#FF5500] transition-colors cursor-pointer tabular-nums"
                                      >
                                        {idx + 1}. {mf.results.questionShortLabels[qId]}
                                      </button>
                                    ))}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Result Mode Switcher Transition (Best Match <-> Compare) */}
                <AnimatePresence mode="wait" initial={false}>
                  {filteredCandidates.length === 0 ? (
                    <motion.div
                      key="finder-filtered-empty"
                      data-testid="finder-filtered-empty"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      className="bg-[#141417] px-6 py-12 text-center space-y-4"
                    >
                      <p className="text-sm font-medium text-[#D4D4D8] [word-break:auto-phrase]">
                        {mf.results.filters.filteredEmptyTitle}
                      </p>
                      <button
                        type="button"
                        onClick={resetAllResultFilters}
                        className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {mf.results.filters.filteredEmptyAction}
                      </button>
                    </motion.div>
                  ) : resultMode === 'best' && primaryCandidate ? (
                    <motion.div
                      key={`best-${primaryCandidate.device.id}`}
                      data-testid="finder-best-match-card"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="bg-[#141417] overflow-hidden"
                    >
                      <div className="grid grid-cols-1 lg:grid-cols-12">
                        {/* Left Visual Stage */}
                        <div className="lg:col-span-5 relative bg-[#0E0E11] border-b lg:border-b-0 lg:border-r border-white/[0.06] p-6 sm:p-8 flex flex-col items-center justify-center min-h-[340px] sm:min-h-[400px]">
                          <div
                            className="pointer-events-none absolute inset-0 opacity-[0.06]"
                            style={{
                              backgroundImage:
                                'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
                              backgroundSize: '32px 32px',
                            }}
                            aria-hidden="true"
                          />

                          <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 z-10">
                            <span className="px-2.5 py-1 bg-[#FF5500] text-white text-[11px] font-bold tracking-[0.08em] shrink-0">
                              {safePage === 0
                                ? mf.results.topPickBadge
                                : mf.results.candidateRank(safePage * CANDIDATES_PER_PAGE + 1)}
                            </span>

                            {primaryCandidate.score !== null ? (
                              <div
                                data-testid="finder-best-match-score"
                                className="flex items-baseline gap-1.5 shrink-0"
                              >
                                <span className="text-[11px] font-medium text-[#A1A1AA]">
                                  {mf.results.matchScoreLabel}
                                </span>
                                <span className="text-lg font-bold tabular-nums text-[#FF5500]">
                                  {primaryCandidate.score}%
                                </span>
                              </div>
                            ) : (
                              <span
                                data-testid="finder-score-insufficient-hint"
                                className="text-[11px] font-medium text-[#8E8E96] text-right whitespace-nowrap shrink-0"
                              >
                                {mf.results.matchScoreInsufficientHint}
                              </span>
                            )}
                          </div>

                      <div
                        onClick={() => setSelectedSpecsDevice(primaryCandidate.device)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedSpecsDevice(primaryCandidate.device);
                          }
                        }}
                        className="relative z-10 w-[260px] h-[260px] sm:w-[300px] sm:h-[300px] flex items-center justify-center cursor-pointer group"
                      >
                        {primaryCandidate.device.imageUrl &&
                        !failedImages[primaryCandidate.device.id] ? (
                          <img
                            src={primaryCandidate.device.imageUrl}
                            alt={primaryCandidate.device.displayName}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            onError={() =>
                              setFailedImages((prev) => ({
                                ...prev,
                                [primaryCandidate.device.id]: true,
                              }))
                            }
                            className="w-full h-full object-contain drop-shadow-[0_22px_28px_rgba(0,0,0,0.7)] transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <TopDownMouseSilhouette online={true} size="normal" />
                        )}
                      </div>
                    </div>

                    {/* Right Specs & Reason Details */}
                    <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                      <div className="space-y-5">
                        <div>
                          {!hasLeadingBrand(
                            primaryCandidate.device.brand,
                            primaryCandidate.device.displayName
                          ) && (
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {primaryCandidate.device.brand}
                            </div>
                          )}
                          <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#F4F4F6] leading-tight">
                            {primaryCandidate.device.displayName}
                          </h2>
                        </div>

                        {/* Structured Match Reason Bullets & Unmet/Caveat Trade-Off Note */}
                        {(() => {
                          const copy = buildRecommendationCopy(
                            primaryCandidate,
                            engineAnswers,
                            referenceMouseDevice,
                            lang
                          );
                          const bullets = buildRecommendationBullets(
                            primaryCandidate,
                            engineAnswers,
                            referenceMouseDevice,
                            lang,
                            copy.positive
                          );
                          return (
                            <div data-testid="finder-best-match-reason" className="space-y-2.5">
                              <div className="space-y-1.5">
                                <div className="text-[11px] font-semibold text-[#8E8E96]">
                                  {lang === 'ja' ? 'おすすめ理由' : 'Why it fits'}
                                </div>
                                <ul className="space-y-1.5">
                                  {bullets.map((bullet, idx) => (
                                    <li
                                      key={idx}
                                      className="flex items-start gap-2 text-xs sm:text-[13px] text-[#E4E4E7] leading-relaxed [word-break:auto-phrase]"
                                    >
                                      <Check
                                        className="w-3.5 h-3.5 text-[#22C55E] mt-0.5 shrink-0"
                                        strokeWidth={2.2}
                                        aria-hidden="true"
                                      />
                                      <span>{bullet}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                              {copy.caveat && (
                                <div
                                  data-testid="finder-best-match-caveat"
                                  className="flex items-start gap-2 pt-1.5 border-t border-white/[0.06]"
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-1.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="text-[11px] font-semibold text-[#F59E0B]/90">
                                      {lang === 'ja' ? '条件との違い・注意点' : 'Trade-off / Note'}
                                    </div>
                                    <p className="text-xs text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                                      {copy.caveat}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Structured Key Specs Grid */}
                        <dl className="grid grid-cols-2 sm:grid-cols-2 gap-x-6 gap-y-3.5 pt-2 border-t border-white/[0.08]">
                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specWeight}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {primaryCandidate.device.weightLabel ??
                                (primaryCandidate.device.weightGrams
                                  ? `${primaryCandidate.device.weightGrams} g`
                                  : '—')}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specShapeSize}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold text-[#F4F4F6]">
                              {formatShapeSize(
                                primaryCandidate.device.shape,
                                primaryCandidate.device.sizeClass,
                                lang,
                                primaryCandidate.device.dimensionsMm
                              ) ?? '—'}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specDimensions}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {formatDimensionsOnly(primaryCandidate.device)}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specPolling}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {formatPollingSummary(primaryCandidate.device, lang)}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specSensor}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold tabular-nums text-[#F4F4F6] truncate">
                              {primaryCandidate.device.sensor ?? '—'}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specConnectivity}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#F4F4F6]">
                              {formatConnectivitySummary(primaryCandidate.device, lang)}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specReleaseYear}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {primaryCandidate.device.releaseYear ?? '—'}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                              {mf.results.specBattery}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {primaryCandidate.device.officialMaxHours1000Hz
                                ? `${primaryCandidate.device.officialMaxHours1000Hz}h`
                                : primaryCandidate.device.batteryCapacityMah
                                  ? `${primaryCandidate.device.batteryCapacityMah} mAh`
                                  : '—'}
                            </dd>
                          </div>
                        </dl>

                        {/* Collapsible Near-Duplicate / Sibling Variants for Primary Pick */}
                        {primaryGroup && primaryGroup.siblings.length > 0 && (() => {
                          const isExpanded = Boolean(expandedSiblingIds[primaryCandidate.device.id]);
                          return (
                            <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                              <button
                                type="button"
                                data-testid={`finder-best-siblings-toggle-${primaryCandidate.device.id}`}
                                aria-expanded={isExpanded}
                                onClick={() =>
                                  setExpandedSiblingIds((prev) => ({
                                    ...prev,
                                    [primaryCandidate.device.id]: !prev[primaryCandidate.device.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                              >
                                <span>
                                  {isExpanded
                                    ? mf.results.siblingsToggleHide
                                    : mf.results.siblingsToggleShow(primaryGroup.siblings.length)}
                                </span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                  strokeWidth={1.75}
                                />
                              </button>

                              <AnimatePresence initial={false}>
                                {isExpanded && (
                                  <motion.div
                                    key="best-siblings-list"
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                    className="overflow-hidden"
                                  >
                                    <div className="divide-y divide-white/[0.06] bg-[#0E0E11] px-3.5 py-1">
                                      {primaryGroup.siblings.map((sib) => {
                                        const sibInCompare = compareSlots.some(
                                          (s) => s.deviceId === sib.candidate.device.id
                                        );
                                        return (
                                          <div
                                            key={sib.candidate.device.id}
                                            className="py-2 flex items-center justify-between gap-3"
                                          >
                                            <div className="min-w-0">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setSelectedSpecsDevice(sib.candidate.device)
                                                }
                                                className="text-left text-xs font-semibold text-[#F4F4F6] hover:text-[#FF5500] truncate block max-w-full transition-colors cursor-pointer"
                                              >
                                                {sib.candidate.device.displayName}
                                              </button>
                                              {sib.diffParts.length > 0 && (
                                                <div className="text-[11px] text-[#8E8E96] tabular-nums">
                                                  {sib.diffParts.join(' · ')}
                                                </div>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-2.5 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleToggleCompareDevice(
                                                    sib.candidate.device.id,
                                                    true
                                                  )
                                                }
                                                className="text-[11px] font-medium text-[#D4D4D8] hover:text-[#FF5500] transition-colors cursor-pointer whitespace-nowrap"
                                              >
                                                {sibInCompare
                                                  ? mf.results.inCompareBadge
                                                  : mf.results.addToCompareBtn}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setSelectedSpecsDevice(sib.candidate.device)
                                                }
                                                className="text-[11px] text-[#8E8E96] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                              >
                                                {mf.results.specsShortBtn}
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Primary Card CTAs */}
                      <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          data-testid="finder-best-view-specs"
                          onClick={() => setSelectedSpecsDevice(primaryCandidate.device)}
                          className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer"
                        >
                          {mf.results.viewSpecsBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="finder-best-open-compare"
                          onClick={() =>
                            handleToggleCompareDevice(primaryCandidate.device.id, true)
                          }
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/[0.06] hover:bg-white/[0.11] text-xs sm:text-[13px] font-medium text-[#F4F4F6] hover:text-white transition-colors cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>{mf.results.modeCompare}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                    </motion.div>
                  ) : resultMode === 'compare' ? (
                    /* ========== MODE 2: MULTI-CANDIDATE + REAL-SCALE OVERLAY STUDIO ========== */
                    <motion.div
                      key="finder-mode-compare-panel"
                      data-testid="finder-compare-section"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="space-y-6"
                    >
                      {/* Real-Scale Silhouette Overlay Studio */}
                      <div className="bg-[#141417] overflow-hidden">
                        {/* Overlay Header & Borderless Alignment Controls */}
                        <div className="px-5 sm:px-6 py-4 border-b border-white/[0.06] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <h2 className="text-sm sm:text-base font-bold text-[#F4F4F6]">
                            {mf.results.compareTitle}
                          </h2>

                          {/* Quiet Borderless Alignment Controls */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="text-xs font-medium text-[#8E8E96]">
                              {mf.results.alignLabel}:
                            </span>
                            <div className="inline-flex items-center gap-1">
                              {(
                                [
                                  { id: 'center' as AlignMode, label: mf.results.alignCenter },
                                  { id: 'rear' as AlignMode, label: mf.results.alignRear },
                                  { id: 'front' as AlignMode, label: mf.results.alignFront },
                                ]
                              ).map((a) => (
                                <button
                                  key={a.id}
                                  type="button"
                                  data-testid={`finder-align-${a.id}`}
                                  aria-pressed={alignMode === a.id}
                                  onClick={() => setAlignMode(a.id)}
                                  className={`px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                    alignMode === a.id
                                      ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                      : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04]'
                                  }`}
                                >
                                  {a.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Overlay Canvas + Drag-and-Drop Per-Mouse Layer Controls */}
                        <div className="grid grid-cols-1 lg:grid-cols-12">
                          {/* Left: Flush True-Scale Square Canvas (No Nested Border) */}
                          <div className="lg:col-span-6 p-5 sm:p-6 bg-[#0B0B0D] border-b lg:border-b-0 lg:border-r border-white/[0.06] flex flex-col items-center justify-center">
                            <div
                              data-testid="finder-overlay-stage"
                              className="relative w-full max-w-[430px] aspect-square bg-[#0D0D10] overflow-hidden select-none"
                            >
                              <svg
                                viewBox="0 0 512 512"
                                className="pointer-events-none absolute inset-0 w-full h-full"
                                aria-hidden="true"
                              >
                                <defs>
                                  <pattern
                                    id="finder-grid-5mm"
                                    width="16"
                                    height="16"
                                    patternUnits="userSpaceOnUse"
                                  >
                                    <path
                                      d="M 16 0 L 0 0 0 16"
                                      fill="none"
                                      stroke="rgba(255,255,255,0.035)"
                                      strokeWidth="1"
                                    />
                                  </pattern>
                                  <pattern
                                    id="finder-grid-10mm"
                                    width="32"
                                    height="32"
                                    patternUnits="userSpaceOnUse"
                                  >
                                    <rect width="32" height="32" fill="url(#finder-grid-5mm)" />
                                    <path
                                      d="M 32 0 L 0 0 0 32"
                                      fill="none"
                                      stroke="rgba(255,255,255,0.08)"
                                      strokeWidth="1"
                                    />
                                  </pattern>
                                </defs>
                                <rect width="512" height="512" fill="url(#finder-grid-10mm)" />

                                <line
                                  x1="256"
                                  y1="0"
                                  x2="256"
                                  y2="512"
                                  stroke="rgba(255,255,255,0.14)"
                                  strokeWidth="1"
                                  strokeDasharray="4 4"
                                />

                                <line
                                  x1="0"
                                  y1={alignmentDatumY}
                                  x2="512"
                                  y2={alignmentDatumY}
                                  stroke="rgba(255,85,0,0.65)"
                                  strokeWidth="1.25"
                                  strokeDasharray="6 4"
                                />
                              </svg>

                              {/* Overlaid True-Scale Transparent Mouse Images (Index 0 = Frontmost) */}
                              <AnimatePresence initial={false}>
                                {compareSlots.map((slot, idx) => {
                                  if (!slot.visible) return null;
                                  const dev = deviceById.get(slot.deviceId);
                                  if (!dev) return null;
                                  const devLen = dev.dimensionsMm?.length ?? refLengthMm;
                                  let translateYPct = 0;
                                  if (alignMode === 'rear') {
                                    translateYPct = ((refLengthMm - devLen) / 2) * PCT_PER_MM;
                                  } else if (alignMode === 'front') {
                                    translateYPct = -((refLengthMm - devLen) / 2) * PCT_PER_MM;
                                  }
                                  const tintPreset = getTintPreset(slot.tint);
                                  const imgFailed = failedImages[dev.id];

                                  return (
                                    <motion.div
                                      key={slot.deviceId}
                                      data-testid={`finder-overlay-layer-${slot.deviceId}`}
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: slot.opacity }}
                                      exit={{ opacity: 0 }}
                                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                      className="pointer-events-none absolute inset-0 flex items-center justify-center transition-transform duration-200 ease-out"
                                      style={{
                                        transform: `translateY(${translateYPct}%)`,
                                        zIndex: 20 - idx,
                                      }}
                                    >
                                      {dev.imageUrl && !imgFailed ? (
                                        <img
                                          src={dev.imageUrl}
                                          alt={dev.displayName}
                                          referrerPolicy="no-referrer"
                                          draggable={false}
                                          onError={() =>
                                            setFailedImages((prev) => ({
                                              ...prev,
                                              [dev.id]: true,
                                            }))
                                          }
                                          style={{
                                            filter: slot.useTint ? tintPreset.filter : 'none',
                                          }}
                                          className="w-full h-full object-contain transition-[filter] duration-150"
                                        />
                                      ) : (
                                        <TopDownMouseSilhouette
                                          online={true}
                                          size="normal"
                                          tintHex={slot.useTint ? tintPreset.hex : undefined}
                                        />
                                      )}
                                    </motion.div>
                                  );
                                })}
                              </AnimatePresence>
                            </div>
                          </div>

                          {/* Right: Borderless Drag-and-Drop Layer List + Per-Slot Appearance & Delta */}
                          <div className="lg:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-4">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold tabular-nums text-[#A1A1AA]">
                                  {mf.results.compareCount(compareSlots.length, MAX_COMPARE_SLOTS)}
                                </span>
                                <button
                                  type="button"
                                  data-testid="finder-open-model-picker"
                                  disabled={compareSlots.length >= MAX_COMPARE_SLOTS}
                                  onClick={() => {
                                    setPickerQuery('');
                                    setIsPickerOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF5500] hover:text-[#ff7029] hover:underline underline-offset-4 disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                                  <span>{mf.results.addAnyModelBtn}</span>
                                </button>
                              </div>

                              {compareSlots.length > 1 && (
                                <p className="text-[11px] text-[#8E8E96] [word-break:auto-phrase]">
                                  {mf.results.dragToReorderHint}
                                </p>
                              )}

                              {compareSlots.length === 0 ? (
                                <div className="border-t border-white/[0.06] px-2 py-8 text-center text-xs text-[#8E8E96]">
                                  {mf.results.compareSelectHint}
                                </div>
                              ) : (
                                <Reorder.Group
                                  axis="y"
                                  values={compareSlots}
                                  onReorder={setCompareSlots}
                                  className="divide-y divide-white/[0.06] border-t border-white/[0.06]"
                                >
                                  <AnimatePresence initial={false}>
                                    {compareSlots.map((slot, idx) => {
                                      const dev = deviceById.get(slot.deviceId);
                                      if (!dev) return null;
                                      const isBase = idx === 0;
                                      const opacityPct = Math.round(slot.opacity * 100);
                                      const sliderFillPct = ((opacityPct - 15) / (100 - 15)) * 100;

                                      return (
                                        <Reorder.Item
                                          key={slot.deviceId}
                                          value={slot}
                                          data-testid={`finder-compare-slot-${slot.deviceId}`}
                                          layout
                                          initial={{ opacity: 0, y: 6 }}
                                          animate={{ opacity: 1, y: 0 }}
                                          exit={{ opacity: 0, y: -6 }}
                                          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                                          whileDrag={{
                                            scale: 1.01,
                                            backgroundColor: '#1A1A1F',
                                            boxShadow: '0 14px 30px rgba(0,0,0,0.48)',
                                            zIndex: 30,
                                          }}
                                          className={`group/slot relative py-4 px-2 space-y-2.5 transition-colors select-none cursor-grab active:cursor-grabbing ${
                                            isBase
                                              ? 'bg-white/[0.02]'
                                              : 'hover:bg-white/[0.015]'
                                          }`}
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-start gap-2 min-w-0">
                                              <span
                                                title={mf.results.dragHandleAria}
                                                aria-hidden="true"
                                                className="mt-1 text-[#71717A] group-hover/slot:text-[#A1A1AA] transition-colors shrink-0"
                                              >
                                                <GripVertical className="w-3.5 h-3.5" strokeWidth={1.75} />
                                              </span>
                                              <span
                                                data-testid={`finder-slot-index-${slot.deviceId}`}
                                                className={`mt-1 w-3.5 text-xs font-bold tabular-nums shrink-0 ${
                                                  isBase ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                                                }`}
                                              >
                                                {idx + 1}
                                              </span>
                                              <div className="min-w-0">
                                                {(!hasLeadingBrand(dev.brand, dev.displayName) || isBase) && (
                                                  <div className="flex items-center gap-2 text-[11px] font-medium text-[#8E8E96]">
                                                    {!hasLeadingBrand(dev.brand, dev.displayName) && (
                                                      <span className="truncate">{dev.brand}</span>
                                                    )}
                                                    {isBase && (
                                                      <span className="text-[#FF5500] font-semibold whitespace-nowrap">
                                                        {mf.results.baselineTag}
                                                      </span>
                                                    )}
                                                  </div>
                                                )}
                                                <button
                                                  type="button"
                                                  onPointerDown={(e) => e.stopPropagation()}
                                                  onClick={() => setSelectedSpecsDevice(dev)}
                                                  className="mt-0.5 block text-left text-base sm:text-[17px] font-bold tracking-[-0.015em] leading-snug text-[#F4F4F6] hover:text-[#FF5500] transition-colors truncate max-w-full cursor-pointer"
                                                  title={dev.displayName}
                                                >
                                                  {dev.displayName}
                                                </button>
                                              </div>
                                            </div>

                                            <div
                                              className="flex items-center gap-1 shrink-0"
                                              onPointerDown={(e) => e.stopPropagation()}
                                            >
                                              <button
                                                type="button"
                                                aria-label={
                                                  slot.visible
                                                    ? mf.results.hideLayerAria
                                                    : mf.results.showLayerAria
                                                }
                                                onClick={() =>
                                                  setCompareSlots((prev) =>
                                                    prev.map((s) =>
                                                      s.deviceId === slot.deviceId
                                                        ? { ...s, visible: !s.visible }
                                                        : s
                                                    )
                                                  )
                                                }
                                                className="p-1 text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                                              >
                                                {slot.visible ? (
                                                  <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                ) : (
                                                  <EyeOff className="w-3.5 h-3.5 opacity-50" strokeWidth={1.75} />
                                                )}
                                              </button>

                                              {compareSlots.length > 1 && (
                                                <button
                                                  type="button"
                                                  aria-label={mf.results.removeFromCompareAria}
                                                  onClick={() => handleToggleCompareDevice(slot.deviceId)}
                                                  className="p-1 text-[#8E8E96] hover:text-[#F43F5E] transition-colors cursor-pointer"
                                                >
                                                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                </button>
                                              )}
                                            </div>
                                          </div>

                                          {/* Per-Slot Appearance Mode (Original / Tint) + Opacity Slider */}
                                          <div
                                            onPointerDown={(e) => e.stopPropagation()}
                                            className="pl-6 flex flex-wrap items-center justify-between gap-3"
                                          >
                                            <div className="inline-flex items-center gap-0.5 bg-white/[0.04] p-0.5">
                                              <button
                                                type="button"
                                                data-testid={`finder-slot-original-${slot.deviceId}`}
                                                aria-pressed={!slot.useTint}
                                                onClick={() =>
                                                  setCompareSlots((prev) =>
                                                    prev.map((s) =>
                                                      s.deviceId === slot.deviceId
                                                        ? { ...s, useTint: false }
                                                        : s
                                                    )
                                                  )
                                                }
                                                className={`px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                                  !slot.useTint
                                                    ? 'bg-white/[0.12] text-[#F4F4F6] font-semibold'
                                                    : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                                                }`}
                                              >
                                                {mf.results.appearanceOriginal}
                                              </button>
                                              <button
                                                type="button"
                                                data-testid={`finder-slot-tint-${slot.deviceId}`}
                                                aria-pressed={slot.useTint}
                                                onClick={() =>
                                                  setCompareSlots((prev) =>
                                                    prev.map((s) =>
                                                      s.deviceId === slot.deviceId
                                                        ? { ...s, useTint: true }
                                                        : s
                                                    )
                                                  )
                                                }
                                                className={`px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                                  slot.useTint
                                                    ? 'bg-[#FF5500]/18 text-[#FF5500] font-semibold'
                                                    : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                                                }`}
                                              >
                                                {mf.results.appearanceTint}
                                              </button>
                                            </div>

                                            <div className="flex items-center gap-2.5 min-w-[138px] flex-1 max-w-[205px]">
                                              <span className="text-[11px] font-medium text-[#8E8E96] shrink-0">
                                                {mf.results.opacityLabel}
                                              </span>
                                              <input
                                                type="range"
                                                min={15}
                                                max={100}
                                                step={5}
                                                value={opacityPct}
                                                aria-label={mf.results.opacityLabel}
                                                onChange={(e) => {
                                                  const nextOpacity = Number(e.target.value) / 100;
                                                  setCompareSlots((prev) =>
                                                    prev.map((s) =>
                                                      s.deviceId === slot.deviceId
                                                        ? { ...s, opacity: nextOpacity }
                                                        : s
                                                    )
                                                  );
                                                }}
                                                style={{
                                                  background: `linear-gradient(to right, #FF5500 0%, #FF5500 ${sliderFillPct}%, rgba(255,255,255,0.14) ${sliderFillPct}%, rgba(255,255,255,0.14) 100%)`,
                                                }}
                                                className="minimal-opacity-slider w-full"
                                              />
                                              <span className="text-[11px] font-semibold tabular-nums text-[#E4E4E7] w-8 text-right shrink-0">
                                                {opacityPct}%
                                              </span>
                                            </div>
                                          </div>

                                          {/* Smoothly Expandable Tint Swatch Row (Visible ONLY when Tint is selected) */}
                                          <AnimatePresence initial={false}>
                                            {slot.useTint && (
                                              <motion.div
                                                key="tint-swatch-drawer"
                                                data-testid={`finder-slot-swatches-${slot.deviceId}`}
                                                initial={{ opacity: 0, height: 0 }}
                                                animate={{ opacity: 1, height: 'auto' }}
                                                exit={{ opacity: 0, height: 0 }}
                                                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                                                onPointerDown={(e) => e.stopPropagation()}
                                                className="overflow-hidden"
                                              >
                                                <div className="pl-6 pt-0.5 flex items-center gap-2">
                                                  <span className="text-[11px] font-medium text-[#8E8E96]">
                                                    {mf.results.tintLabel}
                                                  </span>
                                                  <div className="flex items-center gap-1.5">
                                                    {TINT_COLOR_PRESETS.map((preset) => {
                                                      const active = slot.tint === preset.id;
                                                      return (
                                                        <button
                                                          key={preset.id}
                                                          type="button"
                                                          aria-label={preset.id}
                                                          aria-pressed={active}
                                                          onClick={() =>
                                                            setCompareSlots((prev) =>
                                                              prev.map((s) =>
                                                                s.deviceId === slot.deviceId
                                                                  ? {
                                                                      ...s,
                                                                      tint: preset.id,
                                                                      useTint: true,
                                                                    }
                                                                  : s
                                                              )
                                                            )
                                                          }
                                                          className={`w-4 h-4 transition-transform cursor-pointer ${
                                                            active
                                                              ? 'ring-1 ring-white ring-offset-1 ring-offset-[#141417] scale-110'
                                                              : 'opacity-70 hover:opacity-100'
                                                          }`}
                                                          style={{ backgroundColor: preset.hex }}
                                                        />
                                                      );
                                                    })}
                                                  </div>
                                                </div>
                                              </motion.div>
                                            )}
                                          </AnimatePresence>

                                          {/* Physical Delta Readout vs Top Baseline Card (2nd+ cards include actual value) */}
                                          {referenceDevice && (
                                            <div className="pl-6 pt-1 grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2 text-xs tabular-nums">
                                              <div>
                                                <div className="text-[11px] font-medium text-[#8E8E96]">
                                                  {mf.results.diffLength}
                                                </div>
                                                <div
                                                  className={
                                                    isBase
                                                      ? 'font-semibold text-[#A1A1AA]'
                                                      : 'font-semibold text-[#F4F4F6]'
                                                  }
                                                >
                                                  {isBase ? (
                                                    dev.dimensionsMm ? (
                                                      `${dev.dimensionsMm.length} mm`
                                                    ) : (
                                                      '—'
                                                    )
                                                  ) : (
                                                    <>
                                                      <span className="whitespace-nowrap">
                                                        {formatDeltaMm(
                                                          dev.dimensionsMm?.length,
                                                          referenceDevice.dimensionsMm?.length,
                                                          lang
                                                        )}
                                                      </span>
                                                      {dev.dimensionsMm && (
                                                        <span className="ml-1 text-[11px] font-normal text-[#8E8E96] whitespace-nowrap">
                                                          ({dev.dimensionsMm.length} mm)
                                                        </span>
                                                      )}
                                                    </>
                                                  )}
                                                </div>
                                              </div>
                                              <div>
                                                <div className="text-[11px] font-medium text-[#8E8E96]">
                                                  {mf.results.diffWidth}
                                                </div>
                                                <div
                                                  className={
                                                    isBase
                                                      ? 'font-semibold text-[#A1A1AA]'
                                                      : 'font-semibold text-[#F4F4F6]'
                                                  }
                                                >
                                                  {isBase ? (
                                                    dev.dimensionsMm ? (
                                                      `${dev.dimensionsMm.width} mm`
                                                    ) : (
                                                      '—'
                                                    )
                                                  ) : (
                                                    <>
                                                      <span className="whitespace-nowrap">
                                                        {formatDeltaMm(
                                                          dev.dimensionsMm?.width,
                                                          referenceDevice.dimensionsMm?.width,
                                                          lang
                                                        )}
                                                      </span>
                                                      {dev.dimensionsMm && (
                                                        <span className="ml-1 text-[11px] font-normal text-[#8E8E96] whitespace-nowrap">
                                                          ({dev.dimensionsMm.width} mm)
                                                        </span>
                                                      )}
                                                    </>
                                                  )}
                                                </div>
                                              </div>
                                              <div>
                                                <div className="text-[11px] font-medium text-[#8E8E96]">
                                                  {mf.results.diffHeight}
                                                </div>
                                                <div
                                                  className={
                                                    isBase
                                                      ? 'font-semibold text-[#A1A1AA]'
                                                      : 'font-semibold text-[#F4F4F6]'
                                                  }
                                                >
                                                  {isBase ? (
                                                    dev.dimensionsMm ? (
                                                      `${dev.dimensionsMm.height} mm`
                                                    ) : (
                                                      '—'
                                                    )
                                                  ) : (
                                                    <>
                                                      <span className="whitespace-nowrap">
                                                        {formatDeltaMm(
                                                          dev.dimensionsMm?.height,
                                                          referenceDevice.dimensionsMm?.height,
                                                          lang
                                                        )}
                                                      </span>
                                                      {dev.dimensionsMm && (
                                                        <span className="ml-1 text-[11px] font-normal text-[#8E8E96] whitespace-nowrap">
                                                          ({dev.dimensionsMm.height} mm)
                                                        </span>
                                                      )}
                                                    </>
                                                  )}
                                                </div>
                                              </div>
                                              <div>
                                                <div className="text-[11px] font-medium text-[#8E8E96]">
                                                  {mf.results.diffWeight}
                                                </div>
                                                <div
                                                  className={
                                                    isBase
                                                      ? 'font-semibold text-[#A1A1AA]'
                                                      : 'font-semibold text-[#F4F4F6]'
                                                  }
                                                >
                                                  {isBase ? (
                                                    dev.weightGrams ? (
                                                      `${dev.weightGrams} g`
                                                    ) : (
                                                      '—'
                                                    )
                                                  ) : (
                                                    <>
                                                      <span className="whitespace-nowrap">
                                                        {formatDeltaGrams(
                                                          dev.weightGrams,
                                                          referenceDevice.weightGrams,
                                                          lang
                                                        )}
                                                      </span>
                                                      {dev.weightGrams && (
                                                        <span className="ml-1 text-[11px] font-normal text-[#8E8E96] whitespace-nowrap">
                                                          ({dev.weightGrams} g)
                                                        </span>
                                                      )}
                                                    </>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                        </Reorder.Item>
                                      );
                                    })}
                                  </AnimatePresence>
                                </Reorder.Group>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Multi-Candidate Side-by-Side Comparison Grid with Smooth Page Transition */}
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={`candidates-page-${safePage}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3"
                        >
                          {pageGroups.map((group, idx) => {
                            const cand = group.primary;
                            const rank = safePage * CANDIDATES_PER_PAGE + idx + 1;
                            const inCompare = compareSlots.some((s) => s.deviceId === cand.device.id);
                            const canAddMore = compareSlots.length < MAX_COMPARE_SLOTS;
                            const isSiblingsOpen = Boolean(expandedSiblingIds[cand.device.id]);
                            const roleLabel =
                              safePage === 0 && group.roleTag
                                ? mf.results.roleLabels[group.roleTag]
                                : null;

                            return (
                              <article
                                key={cand.device.id}
                                data-testid={`finder-candidate-card-${cand.device.id}`}
                                className={`flex flex-col justify-between transition-colors ${
                                  inCompare
                                    ? 'bg-[#18181D]'
                                    : 'bg-[#141417] hover:bg-[#18181C]'
                                }`}
                              >
                                <div>
                                  <div className="px-4 pt-3.5 flex items-baseline justify-between gap-2">
                                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                      <span className="text-[11px] font-semibold text-[#A1A1AA] whitespace-nowrap">
                                        {mf.results.candidateRank(rank)}
                                      </span>
                                      {roleLabel && (
                                        <span className="text-[11px] font-medium text-[#8E8E96] truncate">
                                          · {roleLabel}
                                        </span>
                                      )}
                                    </div>
                                    {cand.score !== null && (
                                      <span className="text-xs font-bold tabular-nums text-[#FF5500] shrink-0">
                                        {cand.score}%
                                      </span>
                                    )}
                                  </div>

                                  <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setSelectedSpecsDevice(cand.device)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSelectedSpecsDevice(cand.device);
                                      }
                                    }}
                                    className="h-44 px-4 flex items-center justify-center cursor-pointer group"
                                  >
                                    {cand.device.imageUrl && !failedImages[cand.device.id] ? (
                                      <img
                                        src={cand.device.imageUrl}
                                        alt={cand.device.displayName}
                                        referrerPolicy="no-referrer"
                                        draggable={false}
                                        onError={() =>
                                          setFailedImages((prev) => ({
                                            ...prev,
                                            [cand.device.id]: true,
                                          }))
                                        }
                                        className="relative z-10 w-36 h-36 object-contain drop-shadow-[0_14px_18px_rgba(0,0,0,0.65)] transition-transform duration-150 group-hover:-translate-y-1"
                                      />
                                    ) : (
                                      <TopDownMouseSilhouette online={true} size="compact" />
                                    )}
                                  </div>

                                  <div className="px-4 pb-4 space-y-3">
                                    <div>
                                      {!hasLeadingBrand(
                                        cand.device.brand,
                                        cand.device.displayName
                                      ) && (
                                        <div className="text-[11px] font-medium text-[#8E8E96]">
                                          {cand.device.brand}
                                        </div>
                                      )}
                                      <h3
                                        title={cand.device.displayName}
                                        className="mt-0.5 text-[15px] sm:text-base font-bold tracking-[-0.015em] leading-snug text-[#F4F4F6] line-clamp-2"
                                      >
                                        {cand.device.displayName}
                                      </h3>
                                    </div>

                                    <dl className="space-y-1.5 text-xs border-t border-white/[0.06] pt-2.5">
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                          {mf.results.specWeight}
                                        </dt>
                                        <dd className="font-semibold tabular-nums text-[#F4F4F6]">
                                          {cand.device.weightGrams
                                            ? `${cand.device.weightGrams} g`
                                            : '—'}
                                        </dd>
                                      </div>
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                          {mf.results.specDimensions}
                                        </dt>
                                        <dd className="font-semibold tabular-nums text-[#F4F4F6] truncate">
                                          {cand.device.dimensionsMm
                                            ? `${cand.device.dimensionsMm.length}×${cand.device.dimensionsMm.width}×${cand.device.dimensionsMm.height}`
                                            : '—'}
                                        </dd>
                                      </div>
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                          {mf.results.specShapeSize}
                                        </dt>
                                        <dd className="font-semibold text-[#F4F4F6] truncate">
                                          {formatShapeSize(
                                            cand.device.shape,
                                            cand.device.sizeClass,
                                            lang,
                                            cand.device.dimensionsMm
                                          ) ?? '—'}
                                        </dd>
                                      </div>
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                          {mf.results.specPolling}
                                        </dt>
                                        <dd className="font-semibold tabular-nums text-[#F4F4F6]">
                                          {formatPollingSummary(cand.device, lang)}
                                        </dd>
                                      </div>
                                    </dl>

                                    {/* Concise Per-Candidate Reason Bullets & Trade-off */}
                                    {(() => {
                                      const candCopy = buildRecommendationCopy(
                                        cand,
                                        engineAnswers,
                                        referenceMouseDevice,
                                        lang
                                      );
                                      const candBullets = buildRecommendationBullets(
                                        cand,
                                        engineAnswers,
                                        referenceMouseDevice,
                                        lang,
                                        candCopy.positive
                                      );
                                      return (
                                        <div className="pt-2 border-t border-white/[0.06] space-y-1.5 text-[11px] leading-relaxed">
                                          <ul className="space-y-1">
                                            {candBullets.map((b, bIdx) => (
                                              <li
                                                key={bIdx}
                                                className="flex items-start gap-1.5 text-[#D4D4D8] [word-break:auto-phrase]"
                                              >
                                                <span
                                                  aria-hidden="true"
                                                  className="mt-1.5 w-1 h-1 rounded-full bg-[#22C55E] shrink-0"
                                                />
                                                <span>{b}</span>
                                              </li>
                                            ))}
                                          </ul>
                                          {candCopy.caveat && (
                                            <p className="text-[#F59E0B]/85 line-clamp-2 [word-break:auto-phrase]">
                                              {candCopy.caveat}
                                            </p>
                                          )}
                                        </div>
                                      );
                                    })()}

                                    {/* Collapsible Near-Duplicate / Sibling Variants */}
                                    {group.siblings.length > 0 && (
                                      <div className="pt-2 border-t border-white/[0.06] space-y-2">
                                        <button
                                          type="button"
                                          data-testid={`finder-card-siblings-toggle-${cand.device.id}`}
                                          aria-expanded={isSiblingsOpen}
                                          onClick={() =>
                                            setExpandedSiblingIds((prev) => ({
                                              ...prev,
                                              [cand.device.id]: !prev[cand.device.id],
                                            }))
                                          }
                                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                                        >
                                          <span>
                                            {isSiblingsOpen
                                              ? mf.results.siblingsToggleHide
                                              : mf.results.siblingsToggleShow(
                                                  group.siblings.length
                                                )}
                                          </span>
                                          <ChevronDown
                                            className={`w-3 h-3 transition-transform duration-200 ${
                                              isSiblingsOpen ? 'rotate-180' : ''
                                            }`}
                                            strokeWidth={1.75}
                                          />
                                        </button>

                                        <AnimatePresence initial={false}>
                                          {isSiblingsOpen && (
                                            <motion.div
                                              key={`siblings-${cand.device.id}`}
                                              initial={{ opacity: 0, height: 0 }}
                                              animate={{ opacity: 1, height: 'auto' }}
                                              exit={{ opacity: 0, height: 0 }}
                                              transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                                              className="overflow-hidden"
                                            >
                                              <div className="divide-y divide-white/[0.06] bg-[#0E0E11] px-2.5 py-1">
                                                {group.siblings.map((sib) => {
                                                  const sibInCompare = compareSlots.some(
                                                    (s) => s.deviceId === sib.candidate.device.id
                                                  );
                                                  return (
                                                    <div
                                                      key={sib.candidate.device.id}
                                                      className="py-1.5 space-y-1"
                                                    >
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setSelectedSpecsDevice(
                                                            sib.candidate.device
                                                          )
                                                        }
                                                        className="text-left text-[11px] font-semibold text-[#F4F4F6] hover:text-[#FF5500] truncate block w-full transition-colors cursor-pointer"
                                                      >
                                                        {sib.candidate.device.displayName}
                                                      </button>
                                                      <div className="flex items-center justify-between gap-2 text-[10px]">
                                                        <span className="text-[#8E8E96] tabular-nums truncate">
                                                          {sib.diffParts.length > 0
                                                            ? sib.diffParts.join(' · ')
                                                            : sib.candidate.device.weightGrams
                                                              ? `${sib.candidate.device.weightGrams} g`
                                                              : '—'}
                                                        </span>
                                                        <button
                                                          type="button"
                                                          disabled={!sibInCompare && !canAddMore}
                                                          onClick={() =>
                                                            handleToggleCompareDevice(
                                                              sib.candidate.device.id
                                                            )
                                                          }
                                                          className="text-[#D4D4D8] hover:text-[#FF5500] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                                        >
                                                          {sibInCompare
                                                            ? mf.results.inCompareBadge
                                                            : mf.results.addToCompareBtn}
                                                        </button>
                                                      </div>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </motion.div>
                                          )}
                                        </AnimatePresence>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="px-4 py-3 border-t border-white/[0.06] bg-[#101013] flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={!inCompare && !canAddMore}
                                    onClick={() => handleToggleCompareDevice(cand.device.id)}
                                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                      inCompare
                                        ? 'bg-[#FF5500]/16 text-[#FF5500]'
                                        : 'bg-white/[0.06] hover:bg-white/[0.11] text-[#E4E4E7] hover:text-white'
                                    }`}
                                  >
                                    {inCompare ? (
                                      <>
                                        <Check className="w-3 h-3" strokeWidth={2.5} />
                                        <span>{mf.results.inCompareBadge}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="w-3 h-3" strokeWidth={2} />
                                        <span>{mf.results.addToCompareBtn}</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setSelectedSpecsDevice(cand.device)}
                                    className="px-2.5 py-1.5 text-[11px] font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    {mf.results.specsShortBtn}
                                  </button>
                                </div>
                              </article>
                            );
                          })}
                        </motion.div>
                      </AnimatePresence>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                {/* ======================= SUB-RECOMMENDATIONS SECTION ======================= */}
                {subRecommendations.length > 0 && (
                  <div
                    data-testid="finder-sub-recommendations"
                    className="pt-4 border-t border-white/[0.06] space-y-4"
                  >
                    <h2 className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[#F4F4F6]">
                      {mf.results.subSectionTitle}
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {subRecommendations.map((sub) => (
                        <article
                          key={sub.device.id}
                          data-testid={`finder-sub-card-${sub.device.id}`}
                          className="bg-[#141417] hover:bg-[#18181C] p-4 flex items-center gap-4 transition-colors"
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedSpecsDevice(sub.device)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedSpecsDevice(sub.device);
                              }
                            }}
                            className="w-20 h-20 bg-[#0D0D10] flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {sub.device.imageUrl && !failedImages[sub.device.id] ? (
                              <img
                                src={sub.device.imageUrl}
                                alt={sub.device.displayName}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                onError={() =>
                                  setFailedImages((prev) => ({
                                    ...prev,
                                    [sub.device.id]: true,
                                  }))
                                }
                                className="relative z-10 w-16 h-16 object-contain"
                              />
                            ) : (
                              <TopDownMouseSilhouette online={true} size="compact" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <span className="inline-block text-[11px] font-medium text-[#8E8E96]">
                              {mf.results.subAngleLabels[sub.angle]}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedSpecsDevice(sub.device)}
                              className="block text-left text-[15px] font-bold tracking-[-0.015em] leading-snug text-[#F4F4F6] hover:text-[#FF5500] truncate max-w-full transition-colors cursor-pointer"
                              title={sub.device.displayName}
                            >
                              {sub.device.displayName}
                            </button>
                            <div className="text-xs font-medium text-[#A1A1AA] tabular-nums truncate">
                              {[
                                !hasLeadingBrand(sub.device.brand, sub.device.displayName)
                                  ? sub.device.brand
                                  : null,
                                sub.device.weightGrams ? `${sub.device.weightGrams} g` : '—',
                                formatObjectiveSizeClass(
                                  sub.device.dimensionsMm,
                                  sub.device.sizeClass,
                                  lang,
                                  { shortEn: true }
                                ) ?? '—',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                            <div className="pt-1 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleCompareDevice(sub.device.id, true)}
                                className="text-[11px] font-medium text-[#D4D4D8] hover:text-[#FF5500] underline decoration-[#FF5500]/60 underline-offset-4 transition-colors cursor-pointer"
                              >
                                {mf.results.addToCompareBtn}
                              </button>
                              <span className="text-white/20 text-[10px]">/</span>
                              <button
                                type="button"
                                onClick={() => setSelectedSpecsDevice(sub.device)}
                                className="text-[11px] text-[#8E8E96] hover:text-white transition-colors cursor-pointer"
                              >
                                {mf.results.specsShortBtn}
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>

      {/* Web-Only Footer */}
      {!isAppMode && (
        <footer className="w-full border-t border-white/[0.08] bg-[#0B0B0D] mt-auto">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A1A1AA]">
            <div className="font-medium tabular-nums">© {new Date().getFullYear()} MOUSE DECK</div>
            <div className="flex flex-wrap items-center gap-5">
              <a
                href={aboutHref}
                onClick={(e) => handleLinkNav(e, onOpenAbout)}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerAbout}
              </a>
              <a
                href={contactHref}
                onClick={(e) => handleLinkNav(e, onOpenContact)}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerContact}
              </a>
              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="finder-footer-discord-link"
                className="hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
              >
                {t.webLanding.footerDiscord}
              </a>
              <a
                href={termsHref}
                onClick={(e) => handleLinkNav(e, onOpenTerms)}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerTerms}
              </a>
              <a
                href={privacyHref}
                onClick={(e) => handleLinkNav(e, onOpenPrivacy)}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerPrivacy}
              </a>
            </div>
          </div>
        </footer>
      )}

      {/* Searchable "Add Any Model" Overlay Picker Modal */}
      <AnimatePresence>
        {isPickerOpen && (
          <motion.div
            key="finder-model-picker-backdrop"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => setIsPickerOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="finder-model-picker-modal"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[540px] max-h-[80vh] flex flex-col bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#F4F4F6]">
                  {mf.results.addAnyModelBtn}
                </h3>
                <button
                  type="button"
                  aria-label={t.common.close}
                  onClick={() => setIsPickerOpen(false)}
                  className="p-1 text-[#8E8E96] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 border-b border-white/[0.06]">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    autoFocus
                    data-testid="finder-picker-search"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder={mf.results.addAnyModelPlaceholder(devices.length)}
                    className="w-full h-9 pl-9 pr-3 bg-[#0B0B0D] border-b border-white/[0.14] focus:border-[#FF5500] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto subtle-scrollbar divide-y divide-white/[0.06]">
                {pickerResults.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-[#8E8E96]">
                    {mf.results.addAnyModelEmpty}
                  </div>
                ) : (
                  pickerResults.map((dev) => {
                    const alreadyIn = compareSlots.some((s) => s.deviceId === dev.id);
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        disabled={alreadyIn}
                        onClick={() => {
                          handleToggleCompareDevice(dev.id);
                          setIsPickerOpen(false);
                        }}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 bg-[#0B0B0D] flex items-center justify-center shrink-0">
                            {dev.imageUrl && !failedImages[dev.id] ? (
                              <img
                                src={dev.imageUrl}
                                alt={dev.displayName}
                                referrerPolicy="no-referrer"
                                className="relative z-10 w-8 h-8 object-contain"
                              />
                            ) : (
                              <TopDownMouseSilhouette online={true} size="compact" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                              {dev.displayName}
                            </div>
                            <div className="text-[11px] font-medium text-[#A1A1AA] tabular-nums truncate">
                              {[
                                !hasLeadingBrand(dev.brand, dev.displayName) ? dev.brand : null,
                                formatDimensionsWithClass(dev, lang),
                                dev.weightGrams ? `${dev.weightGrams} g` : '—',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>
                        </div>

                        <span className="text-xs font-semibold text-[#FF5500] shrink-0">
                          {alreadyIn ? mf.results.inCompareBadge : `+ ${mf.results.addToCompareBtn}`}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Polling Rate Explainer Modal */}
      <AnimatePresence>
        {isPollingHelpOpen && (
          <motion.div
            key="finder-polling-help-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finder-polling-help-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setIsPollingHelpOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="finder-polling-help-modal"
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
                <h3
                  id="finder-polling-help-title"
                  className="text-sm sm:text-base font-bold text-[#F4F4F6] [word-break:auto-phrase]"
                >
                  {mf.questions.polling.modalTitle}
                </h3>
                <button
                  type="button"
                  data-testid="finder-polling-help-close"
                  aria-label={t.common.close}
                  onClick={() => setIsPollingHelpOpen(false)}
                  className="p-1 text-[#8E8E96] hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <dl className="px-5 py-2 divide-y divide-white/[0.07]">
                <div className="py-3.5 space-y-1">
                  <dt className="text-xs font-semibold text-[#FF5500]">
                    {mf.questions.polling.overviewHeading}
                  </dt>
                  <dd className="text-xs sm:text-[13px] text-[#E4E4E7] leading-relaxed tabular-nums [word-break:auto-phrase]">
                    {mf.questions.polling.overviewBody}
                  </dd>
                </div>

                <div className="py-3.5 space-y-1">
                  <dt className="text-xs font-semibold text-[#F4F4F6]">
                    {mf.questions.polling.benefitHeading}
                  </dt>
                  <dd className="text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed tabular-nums [word-break:auto-phrase]">
                    {mf.questions.polling.benefitBody}
                  </dd>
                </div>

                <div className="py-3.5 space-y-1">
                  <dt className="text-xs font-semibold text-[#F4F4F6]">
                    {mf.questions.polling.cautionHeading}
                  </dt>
                  <dd className="text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed tabular-nums [word-break:auto-phrase]">
                    {mf.questions.polling.cautionBody}
                  </dd>
                </div>

                <div className="py-3.5 space-y-1">
                  <dt className="text-xs font-semibold text-[#F4F4F6]">
                    {mf.questions.polling.guideHeading}
                  </dt>
                  <dd className="text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed tabular-nums [word-break:auto-phrase]">
                    {mf.questions.polling.guideBody}
                  </dd>
                </div>
              </dl>

              <div className="px-5 py-3.5 border-t border-white/[0.08] flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsPollingHelpOpen(false)}
                  className="px-4 py-1.5 bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {t.common.close}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Hardware Specs Modal */}
      <DeviceSpecsModal
        open={Boolean(selectedSpecsDevice)}
        displayName={selectedSpecsDevice?.displayName ?? ''}
        brand={selectedSpecsDevice?.brand}
        imageUrl={selectedSpecsDevice?.imageUrl}
        spec={selectedSpecsDevice}
        editions={selectedSpecsDevice?.editions}
        variations={selectedSpecsDevice?.variations}
        shareUrl={
          !isAppMode && selectedSpecsDevice && typeof window !== 'undefined'
            ? `${window.location.origin}/${lang === 'ja' ? 'jp' : 'en'}/compare?models=${encodeURIComponent(
                selectedSpecsDevice.id
              )}`
            : null
        }
        onClose={() => setSelectedSpecsDevice(null)}
      />
    </div>
  );
};
