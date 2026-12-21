import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  GripVertical,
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
import { BrandLockup } from './BrandLockup';
import { GripGuideDiagram, HandMeasureDiagram } from './FinderGuideDiagrams';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import {
  DeviceSpecsModal,
  ObjectiveSizeKey,
  formatObjectiveSizeClass,
  formatObjectiveSizeKey,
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
  ButtonPref,
  CoatingPref,
  ConnectivityPref,
  DEFAULT_FINDER_ANSWERS,
  FINDER_MODE_QUESTIONS,
  FinderAnswers,
  FinderDeviceItem,
  FinderMode,
  FinderQuestionId,
  GripStyle,
  HandSize,
  HandednessPref,
  HeightPref,
  LiftFrequencyPref,
  MovementStylePref,
  PerformanceTierPref,
  PollingPref,
  ReferenceChangePref,
  ScoredCandidate,
  ShapePref,
  ShellPref,
  SupportPref,
  SwitchTypePref,
  UseCasePref,
  WeightPref,
  WidthPref,
  buildRecommendationSentence,
  buildSubRecommendations,
  evaluateFinderMatches,
} from '../utils/mouseFinderEngine';

export interface MouseFinderPageProps {
  mode?: 'web' | 'app';
  onBack?: () => void;
  onBackToHome?: () => void;
  onOpenAbout?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  appCatalogItems?: SupportedDeviceCatalogItem[];
  colorPresetsMap?: Record<string, ColorPresetItem[]>;
  editionPresetsMap?: Record<string, ModelEditionPreset[] | DeviceEditionItem[]>;
}

type AlignMode = 'center' | 'rear' | 'front';
type TintColorId = 'orange' | 'cyan' | 'lime' | 'rose' | 'violet';
type TintId = 'natural' | TintColorId;
type ResultEraFilter = 'all' | 'recent' | 'classic';

const REFERENCE_CHANGE_OPTIONS_ORDER: ReferenceChangePref[] = [
  'lighter',
  'heavier_stable',
  'smaller',
  'larger',
  'more_palm_contact',
  'less_palm_contact',
  'longer_fingers',
  'more_finger_room',
  'side_button_issue',
  'keep_similar',
];

const REFERENCE_CHANGE_OPPOSITES: Partial<Record<ReferenceChangePref, ReferenceChangePref>> = {
  lighter: 'heavier_stable',
  heavier_stable: 'lighter',
  smaller: 'larger',
  larger: 'smaller',
  more_palm_contact: 'less_palm_contact',
  less_palm_contact: 'more_palm_contact',
};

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
const MAX_COMPARE_SLOTS = 3;
// Every MOUSE DECK top-down transparent image uses 1 mm = 3.2 px on a 512x512 canvas.
// 3.2 / 512 = 0.00625 => 0.625% of canvas height per 1 mm.
const CANVAS_PX = 512;
const PX_PER_MM = 3.2;
const PCT_PER_MM = (PX_PER_MM / CANVAS_PX) * 100;

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

const FINDER_MODES_ORDER: FinderMode[] = ['quick', 'normal', 'deep'];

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

function formatPollingSummary(dev: FinderDeviceItem): string {
  const w = dev.maxPollingHzWireless;
  const c = dev.maxPollingHzWired;
  if (w > 0 && c && c > 0) return `${formatHzCompact(w)} / ${formatHzCompact(c)}`;
  if (w > 0) return formatHzCompact(w);
  if (c && c > 0) return formatHzCompact(c);
  return '—';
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

function formatDeltaMm(val: number | null | undefined, base: number | null | undefined): string {
  if (
    typeof val !== 'number' ||
    !Number.isFinite(val) ||
    typeof base !== 'number' ||
    !Number.isFinite(base)
  ) {
    return '—';
  }
  const diff = Number((val - base).toFixed(1));
  if (Math.abs(diff) < 0.05) return '±0 mm';
  return `${diff > 0 ? '+' : ''}${diff} mm`;
}

function formatDeltaGrams(val: number | null | undefined, base: number | null | undefined): string {
  if (
    typeof val !== 'number' ||
    !Number.isFinite(val) ||
    typeof base !== 'number' ||
    !Number.isFinite(base)
  ) {
    return '—';
  }
  const diff = Number((val - base).toFixed(1));
  if (Math.abs(diff) < 0.05) return '±0 g';
  return `${diff > 0 ? '+' : ''}${diff} g`;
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

  // Prefer iconic contrasting models across Large / Medium / Compact
  tryPickByKeywords(['viper v3 pro', 'deathadder v3 pro', 'g pro x superlight 2']);
  tryPickByKeywords(['maya x', 'superlight 2', 'op1w', 'sora v2', 'wlmouse beast x']);
  tryPickByKeywords(['crazylight', 'maya', 'hitscan hyperlight', 'op1', 'x2h mini']);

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
  onOpenAbout,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  appCatalogItems,
  colorPresetsMap: externalColorPresetsMap,
  editionPresetsMap: externalEditionPresetsMap,
}) => {
  const { lang, setLang, t } = useI18n();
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

  // 3-phase flow: landing (mode selection) -> questions (6 / 12 / 17 steps) -> results
  const [phase, setPhase] = useState<'landing' | 'questions' | 'results'>('landing');
  const [finderMode, setFinderMode] = useState<FinderMode>('normal');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<FinderAnswers>(DEFAULT_FINDER_ANSWERS);
  const [refMouseQuery, setRefMouseQuery] = useState<string>('');

  const activeQuestions = FINDER_MODE_QUESTIONS[finderMode];
  const totalSteps = activeQuestions.length;
  const lastStepIndex = Math.max(0, totalSteps - 1);
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const currentQuestionId: FinderQuestionId = activeQuestions[safeStepIndex] ?? 'useCase';

  // Result display mode, result-screen Brand/Era filters & pagination
  const [resultMode, setResultMode] = useState<'best' | 'compare'>('best');
  const [candidatePage, setCandidatePage] = useState<number>(0);
  const [resultBrandFilter, setResultBrandFilter] = useState<string>('all');
  const [resultEraFilter, setResultEraFilter] = useState<ResultEraFilter>('all');

  // Real-scale overlay comparison state (index 0 is always frontmost layer & diff baseline)
  const [compareSlots, setCompareSlots] = useState<CompareSlot[]>([]);
  const [alignMode, setAlignMode] = useState<AlignMode>('center');
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [pickerQuery, setPickerQuery] = useState<string>('');

  // Shared DeviceSpecsModal & broken image tracking
  const [selectedSpecsDevice, setSelectedSpecsDevice] = useState<FinderDeviceItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const referenceMouseDevice = useMemo(
    () => (answers.referenceMouseId ? deviceById.get(answers.referenceMouseId) ?? null : null),
    [answers.referenceMouseId, deviceById]
  );

  const evaluation = useMemo(
    () => evaluateFinderMatches(devices, answers),
    [devices, answers]
  );

  const resultAvailableBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of evaluation.candidates) {
      const b = c.device.brand.trim();
      if (!b) continue;
      counts.set(b, (counts.get(b) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  }, [evaluation.candidates]);

  const filteredCandidates = useMemo(() => {
    return evaluation.candidates.filter((c) => {
      if (
        resultBrandFilter !== 'all' &&
        c.device.brand.trim().toLowerCase() !== resultBrandFilter.toLowerCase()
      ) {
        return false;
      }
      if (resultEraFilter === 'recent') {
        if ((c.device.releaseYear ?? 0) < 2025) return false;
      } else if (resultEraFilter === 'classic') {
        if (c.device.releaseYear && c.device.releaseYear >= 2025) return false;
      }
      return true;
    });
  }, [evaluation.candidates, resultBrandFilter, resultEraFilter]);

  const hasActiveResultFilters = resultBrandFilter !== 'all' || resultEraFilter !== 'all';

  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / CANDIDATES_PER_PAGE));
  const safePage = candidatePage % totalPages;

  const pageCandidates = useMemo<ScoredCandidate[]>(() => {
    const start = safePage * CANDIDATES_PER_PAGE;
    return filteredCandidates.slice(start, start + CANDIDATES_PER_PAGE);
  }, [filteredCandidates, safePage]);

  const primaryCandidate = pageCandidates[0] ?? null;

  const subRecommendations = useMemo(() => {
    const excluded = new Set(pageCandidates.map((c) => c.device.id));
    return buildSubRecommendations(devices, primaryCandidate, excluded, filteredCandidates);
  }, [devices, primaryCandidate, pageCandidates, filteredCandidates]);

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
    setAnswers(DEFAULT_FINDER_ANSWERS);
    setStepIndex(0);
    setCandidatePage(0);
    setRefMouseQuery('');
    setResultBrandFilter('all');
    setResultEraFilter('all');
    setResultMode('best');
    setCompareSlots([]);
    setPhase('questions');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEnterResults = useCallback(
    (targetMode?: 'best' | 'compare', overrideAnswers?: FinderAnswers) => {
      setCandidatePage(0);
      setResultBrandFilter('all');
      setResultEraFilter('all');
      setPhase('results');
      if (targetMode) setResultMode(targetMode);
      const effectiveAnswers = overrideAnswers ?? answers;
      const sourceCandidates = overrideAnswers
        ? evaluateFinderMatches(devices, overrideAnswers).candidates
        : evaluation.candidates;
      const topInitial = sourceCandidates.slice(0, CANDIDATES_PER_PAGE);
      seedCompareSlotsFromCandidates(topInitial, effectiveAnswers.referenceMouseId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [answers, devices, evaluation.candidates, seedCompareSlotsFromCandidates]
  );

  const handleMoreCandidates = useCallback(() => {
    const nextPage = (safePage + 1) % totalPages;
    setCandidatePage(nextPage);
    const start = nextPage * CANDIDATES_PER_PAGE;
    const nextSlice = filteredCandidates.slice(start, start + CANDIDATES_PER_PAGE);
    seedCompareSlotsFromCandidates(nextSlice, answers.referenceMouseId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [
    safePage,
    totalPages,
    filteredCandidates,
    answers.referenceMouseId,
    seedCompareSlotsFromCandidates,
  ]);

  const handleEditConditions = useCallback(
    (jumpQuestionId?: FinderQuestionId) => {
      if (jumpQuestionId) {
        const idxInCurrent = FINDER_MODE_QUESTIONS[finderMode].indexOf(jumpQuestionId);
        if (idxInCurrent >= 0) {
          setStepIndex(idxInCurrent);
        } else {
          setFinderMode('deep');
          const idxInDeep = FINDER_MODE_QUESTIONS.deep.indexOf(jumpQuestionId);
          setStepIndex(idxInDeep >= 0 ? idxInDeep : 0);
        }
      }
      setPhase('questions');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [finderMode]
  );

  const handleRestart = useCallback(() => {
    setAnswers(DEFAULT_FINDER_ANSWERS);
    setStepIndex(0);
    setCandidatePage(0);
    setRefMouseQuery('');
    setResultBrandFilter('all');
    setResultEraFilter('all');
    setResultMode('best');
    setCompareSlots([]);
    setPhase('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleReferenceChange = useCallback((pref: ReferenceChangePref) => {
    setAnswers((prev) => {
      const current = prev.referenceChanges;
      const exists = current.includes(pref);
      if (pref === 'keep_similar') {
        return {
          ...prev,
          referenceChanges: exists ? [] : ['keep_similar'],
        };
      }
      const opposite = REFERENCE_CHANGE_OPPOSITES[pref];
      const cleaned = current.filter((item) => item !== 'keep_similar' && item !== opposite);
      const next = exists ? cleaned.filter((item) => item !== pref) : [...cleaned, pref];
      return {
        ...prev,
        referenceChanges: next,
      };
    });
  }, []);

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
      .slice(0, 6);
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

  const homeHref = lang === 'ja' ? '/jp' : '/en';
  const devicesHref = lang === 'ja' ? '/jp/devices' : '/en/devices';
  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const handleChangeLang = useCallback(
    (nextLang: Language) => {
      if (onSelectLang) {
        onSelectLang(nextLang);
      } else {
        setLang(nextLang);
      }
    },
    [onSelectLang, setLang]
  );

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
    const chips: Array<{ key: string; label: string; questionId: FinderQuestionId }> = [];

    if (answers.useCase !== 'any') {
      const map: Record<Exclude<UseCasePref, 'any'>, string> = {
        fps_competitive: mf.questions.useCase.fpsCompetitive,
        all_round: mf.questions.useCase.allRound,
        mmo_work: mf.questions.useCase.mmoWork,
        office_portable: mf.questions.useCase.officePortable,
      };
      chips.push({ key: 'useCase', label: map[answers.useCase], questionId: 'useCase' });
    }
    if (answers.grip !== 'any') {
      const map: Record<Exclude<GripStyle, 'any'>, string> = {
        palm: mf.questions.grip.palm,
        claw: mf.questions.grip.claw,
        fingertip: mf.questions.grip.fingertip,
        hybrid: mf.questions.grip.hybrid,
      };
      chips.push({ key: 'grip', label: map[answers.grip], questionId: 'grip' });
    }
    if (answers.handSize !== 'any') {
      const map: Record<Exclude<HandSize, 'any'>, string> = {
        small: mf.questions.handSize.small,
        medium: mf.questions.handSize.medium,
        large: mf.questions.handSize.large,
      };
      chips.push({ key: 'handSize', label: map[answers.handSize], questionId: 'handSize' });
    }
    if (answers.movementStyle !== 'any') {
      const map: Record<Exclude<MovementStylePref, 'any'>, string> = {
        arm: mf.questions.movement.arm,
        wrist: mf.questions.movement.wrist,
        fingertip_micro: mf.questions.movement.fingertipMicro,
      };
      chips.push({
        key: 'movementStyle',
        label: map[answers.movementStyle],
        questionId: 'movement',
      });
    }
    if (answers.liftFrequency !== 'any') {
      const map: Record<Exclude<LiftFrequencyPref, 'any'>, string> = {
        high: `${mf.questions.movement.liftLabel.split('（')[0]}: ${mf.questions.movement.liftHigh}`,
        medium: `${mf.questions.movement.liftLabel.split('（')[0]}: ${mf.questions.movement.liftMedium}`,
        low: `${mf.questions.movement.liftLabel.split('（')[0]}: ${mf.questions.movement.liftLow}`,
      };
      chips.push({
        key: 'liftFrequency',
        label:
          lang === 'ja'
            ? `持ち上げ: ${
                answers.liftFrequency === 'high'
                  ? mf.questions.movement.liftHigh
                  : answers.liftFrequency === 'medium'
                    ? mf.questions.movement.liftMedium
                    : mf.questions.movement.liftLow
              }`
            : map[answers.liftFrequency],
        questionId: 'movement',
      });
    }
    if (answers.handedness !== 'any') {
      chips.push({
        key: 'handedness',
        label:
          answers.handedness === 'left'
            ? mf.questions.shape.handLeft
            : mf.questions.shape.handRight,
        questionId: 'shape',
      });
    }
    if (answers.shape !== 'any') {
      chips.push({
        key: 'shape',
        label:
          answers.shape === 'symmetrical'
            ? mf.questions.shape.symmetrical
            : mf.questions.shape.ergonomic,
        questionId: 'shape',
      });
    }
    if (answers.weight !== 'any') {
      const map: Record<Exclude<WeightPref, 'any'>, string> = {
        ultralight: mf.questions.weight.ultralight,
        light: mf.questions.weight.light,
        medium: mf.questions.weight.medium,
        heavy: mf.questions.weight.heavy,
      };
      chips.push({ key: 'weight', label: map[answers.weight], questionId: 'weight' });
    }
    if (answers.performanceTier !== 'any') {
      chips.push({
        key: 'performanceTier',
        label:
          answers.performanceTier === 'flagship'
            ? mf.questions.performanceTier.flagship
            : mf.questions.performanceTier.highEnd,
        questionId: 'performanceTier',
      });
    }
    if (answers.connectivity !== 'any') {
      const map: Record<Exclude<ConnectivityPref, 'any'>, string> = {
        wireless_24g: mf.questions.connectivity.wireless24g,
        wireless_long_battery: mf.questions.connectivity.wirelessLongBattery,
        bluetooth_needed: mf.questions.connectivity.bluetoothNeeded,
        wired_ok: mf.questions.connectivity.wiredOk,
      };
      chips.push({
        key: 'connectivity',
        label: map[answers.connectivity],
        questionId: 'connectivity',
      });
    }
    if (answers.minPolling !== 'any') {
      const map: Record<Exclude<PollingPref, 'any'>, string> = {
        '8000': mf.questions.polling.hz8000,
        '4000': mf.questions.polling.hz4000,
        '1000': mf.questions.polling.hz1000,
      };
      chips.push({ key: 'polling', label: map[answers.minPolling], questionId: 'minPolling' });
    }
    if (answers.switchType !== 'any') {
      chips.push({
        key: 'switchType',
        label:
          answers.switchType === 'optical'
            ? mf.questions.switchType.optical
            : mf.questions.switchType.mechanical,
        questionId: 'switchType',
      });
    }
    if (answers.buttonPref !== 'any') {
      chips.push({
        key: 'buttonPref',
        label:
          answers.buttonPref === 'standard_5'
            ? mf.questions.buttonPref.standard5
            : mf.questions.buttonPref.multi6plus,
        questionId: 'buttonPref',
      });
    }
    if (answers.heightPref !== 'any') {
      const map: Record<Exclude<HeightPref, 'any'>, string> = {
        high: mf.questions.heightPref.high,
        medium: mf.questions.heightPref.medium,
        low: mf.questions.heightPref.low,
      };
      chips.push({ key: 'heightPref', label: map[answers.heightPref], questionId: 'heightPref' });
    }
    if (answers.widthPref !== 'any') {
      const map: Record<Exclude<WidthPref, 'any'>, string> = {
        narrow: mf.questions.widthPref.narrow,
        medium: mf.questions.widthPref.medium,
        wide: mf.questions.widthPref.wide,
      };
      chips.push({ key: 'widthPref', label: map[answers.widthPref], questionId: 'widthPref' });
    }
    if (answers.shell !== 'any') {
      const map: Record<Exclude<ShellPref, 'any'>, string> = {
        solid: mf.questions.shell.solid,
        perforated: mf.questions.shell.perforated,
        magnesium: mf.questions.shell.magnesium,
      };
      chips.push({ key: 'shell', label: map[answers.shell], questionId: 'shell' });
    }
    if (answers.coatingPref !== 'any') {
      const map: Record<Exclude<CoatingPref, 'any'>, string> = {
        grippy_matte: mf.questions.coatingPref.grippyMatte,
        dry_matte: mf.questions.coatingPref.dryMatte,
        glossy: mf.questions.coatingPref.glossy,
      };
      chips.push({
        key: 'coatingPref',
        label: map[answers.coatingPref],
        questionId: 'coatingPref',
      });
    }
    if (referenceMouseDevice) {
      chips.push({
        key: 'referenceMouse',
        label: referenceMouseDevice.displayName,
        questionId: 'referenceChange',
      });
    }
    if (answers.referenceChanges.length > 0) {
      const firstLabel = mf.questions.referenceChange.options[answers.referenceChanges[0]];
      chips.push({
        key: 'referenceChanges',
        label:
          answers.referenceChanges.length === 1
            ? firstLabel
            : `${firstLabel} +${answers.referenceChanges.length - 1}`,
        questionId: 'referenceChange',
      });
    }
    if (answers.sizeClasses.length > 0) {
      chips.push({
        key: 'sizeClasses',
        label: answers.sizeClasses
          .map((sz) => formatObjectiveSizeKey(sz, lang, { shortEn: true }))
          .join(' / '),
        questionId: 'extra',
      });
    }
    if (answers.supportPref === 'full_hid_only') {
      chips.push({
        key: 'supportPref',
        label: mf.questions.extra.supportFullHidOnly,
        questionId: 'extra',
      });
    }

    return chips;
  }, [answers, mf, lang, referenceMouseDevice]);

  // Single-select question definitions driven by active mode & currentQuestionId
  const currentSingleQuestion = useMemo(() => {
    const commitAndAdvance = (nextAnswers: FinderAnswers) => {
      setAnswers(nextAnswers);
      if (safeStepIndex >= lastStepIndex) {
        handleEnterResults(undefined, nextAnswers);
      } else {
        setStepIndex(safeStepIndex + 1);
      }
    };

    switch (currentQuestionId) {
      case 'useCase':
        return {
          id: 'useCase',
          title: mf.questions.useCase.title,
          hint: null as string | null,
          value: answers.useCase,
          options: [
            { value: 'fps_competitive' as UseCasePref, label: mf.questions.useCase.fpsCompetitive },
            { value: 'all_round' as UseCasePref, label: mf.questions.useCase.allRound },
            { value: 'mmo_work' as UseCasePref, label: mf.questions.useCase.mmoWork },
            { value: 'office_portable' as UseCasePref, label: mf.questions.useCase.officePortable },
            { value: 'any' as UseCasePref, label: mf.questions.useCase.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, useCase: val as UseCasePref }),
        };
      case 'grip':
        return {
          id: 'grip',
          title: mf.questions.grip.title,
          hint: null as string | null,
          value: answers.grip,
          options: [
            { value: 'palm' as GripStyle, label: mf.questions.grip.palm },
            { value: 'claw' as GripStyle, label: mf.questions.grip.claw },
            { value: 'fingertip' as GripStyle, label: mf.questions.grip.fingertip },
            { value: 'hybrid' as GripStyle, label: mf.questions.grip.hybrid },
            { value: 'any' as GripStyle, label: mf.questions.grip.any },
          ],
          onSelect: (val: string) => commitAndAdvance({ ...answers, grip: val as GripStyle }),
        };
      case 'handSize':
        return {
          id: 'handSize',
          title: mf.questions.handSize.title,
          hint: mf.questions.handSize.measureHint,
          value: answers.handSize,
          options: [
            { value: 'small' as HandSize, label: mf.questions.handSize.small },
            { value: 'medium' as HandSize, label: mf.questions.handSize.medium },
            { value: 'large' as HandSize, label: mf.questions.handSize.large },
            { value: 'any' as HandSize, label: mf.questions.handSize.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, handSize: val as HandSize }),
        };
      case 'weight':
        return {
          id: 'weight',
          title: mf.questions.weight.title,
          hint: null as string | null,
          value: answers.weight,
          options: [
            { value: 'ultralight' as WeightPref, label: mf.questions.weight.ultralight },
            { value: 'light' as WeightPref, label: mf.questions.weight.light },
            { value: 'medium' as WeightPref, label: mf.questions.weight.medium },
            { value: 'heavy' as WeightPref, label: mf.questions.weight.heavy },
            { value: 'any' as WeightPref, label: mf.questions.weight.any },
          ],
          onSelect: (val: string) => commitAndAdvance({ ...answers, weight: val as WeightPref }),
        };
      case 'performanceTier':
        return {
          id: 'performanceTier',
          title: mf.questions.performanceTier.title,
          hint: null as string | null,
          value: answers.performanceTier,
          options: [
            { value: 'flagship' as PerformanceTierPref, label: mf.questions.performanceTier.flagship },
            { value: 'high_end' as PerformanceTierPref, label: mf.questions.performanceTier.highEnd },
            { value: 'any' as PerformanceTierPref, label: mf.questions.performanceTier.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, performanceTier: val as PerformanceTierPref }),
        };
      case 'connectivity':
        return {
          id: 'connectivity',
          title: mf.questions.connectivity.title,
          hint: null as string | null,
          value: answers.connectivity,
          options: [
            { value: 'wireless_24g' as ConnectivityPref, label: mf.questions.connectivity.wireless24g },
            {
              value: 'wireless_long_battery' as ConnectivityPref,
              label: mf.questions.connectivity.wirelessLongBattery,
            },
            {
              value: 'bluetooth_needed' as ConnectivityPref,
              label: mf.questions.connectivity.bluetoothNeeded,
            },
            { value: 'wired_ok' as ConnectivityPref, label: mf.questions.connectivity.wiredOk },
            { value: 'any' as ConnectivityPref, label: mf.questions.connectivity.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, connectivity: val as ConnectivityPref }),
        };
      case 'minPolling':
        return {
          id: 'polling',
          title: mf.questions.polling.title,
          hint: null as string | null,
          value: answers.minPolling,
          options: [
            { value: '8000' as PollingPref, label: mf.questions.polling.hz8000 },
            { value: '4000' as PollingPref, label: mf.questions.polling.hz4000 },
            { value: '1000' as PollingPref, label: mf.questions.polling.hz1000 },
            { value: 'any' as PollingPref, label: mf.questions.polling.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, minPolling: val as PollingPref }),
        };
      case 'switchType':
        return {
          id: 'switchType',
          title: mf.questions.switchType.title,
          hint: null as string | null,
          value: answers.switchType,
          options: [
            { value: 'optical' as SwitchTypePref, label: mf.questions.switchType.optical },
            { value: 'mechanical' as SwitchTypePref, label: mf.questions.switchType.mechanical },
            { value: 'any' as SwitchTypePref, label: mf.questions.switchType.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, switchType: val as SwitchTypePref }),
        };
      case 'buttonPref':
        return {
          id: 'buttonPref',
          title: mf.questions.buttonPref.title,
          hint: null as string | null,
          value: answers.buttonPref,
          options: [
            { value: 'standard_5' as ButtonPref, label: mf.questions.buttonPref.standard5 },
            { value: 'multi_6plus' as ButtonPref, label: mf.questions.buttonPref.multi6plus },
            { value: 'any' as ButtonPref, label: mf.questions.buttonPref.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, buttonPref: val as ButtonPref }),
        };
      case 'heightPref':
        return {
          id: 'heightPref',
          title: mf.questions.heightPref.title,
          hint: null as string | null,
          value: answers.heightPref,
          options: [
            { value: 'high' as HeightPref, label: mf.questions.heightPref.high },
            { value: 'medium' as HeightPref, label: mf.questions.heightPref.medium },
            { value: 'low' as HeightPref, label: mf.questions.heightPref.low },
            { value: 'any' as HeightPref, label: mf.questions.heightPref.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, heightPref: val as HeightPref }),
        };
      case 'widthPref':
        return {
          id: 'widthPref',
          title: mf.questions.widthPref.title,
          hint: null as string | null,
          value: answers.widthPref,
          options: [
            { value: 'narrow' as WidthPref, label: mf.questions.widthPref.narrow },
            { value: 'medium' as WidthPref, label: mf.questions.widthPref.medium },
            { value: 'wide' as WidthPref, label: mf.questions.widthPref.wide },
            { value: 'any' as WidthPref, label: mf.questions.widthPref.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, widthPref: val as WidthPref }),
        };
      case 'shell':
        return {
          id: 'shell',
          title: mf.questions.shell.title,
          hint: null as string | null,
          value: answers.shell,
          options: [
            { value: 'solid' as ShellPref, label: mf.questions.shell.solid },
            { value: 'perforated' as ShellPref, label: mf.questions.shell.perforated },
            { value: 'magnesium' as ShellPref, label: mf.questions.shell.magnesium },
            { value: 'any' as ShellPref, label: mf.questions.shell.any },
          ],
          onSelect: (val: string) => commitAndAdvance({ ...answers, shell: val as ShellPref }),
        };
      case 'coatingPref':
        return {
          id: 'coatingPref',
          title: mf.questions.coatingPref.title,
          hint: null as string | null,
          value: answers.coatingPref,
          options: [
            { value: 'grippy_matte' as CoatingPref, label: mf.questions.coatingPref.grippyMatte },
            { value: 'dry_matte' as CoatingPref, label: mf.questions.coatingPref.dryMatte },
            { value: 'glossy' as CoatingPref, label: mf.questions.coatingPref.glossy },
            { value: 'any' as CoatingPref, label: mf.questions.coatingPref.any },
          ],
          onSelect: (val: string) =>
            commitAndAdvance({ ...answers, coatingPref: val as CoatingPref }),
        };
      case 'movement':
      case 'shape':
      case 'referenceChange':
      case 'extra':
      default:
        return null;
    }
  }, [currentQuestionId, safeStepIndex, lastStepIndex, answers, mf, handleEnterResults]);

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
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#0B0B0D]/95 backdrop-blur-sm">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          {isAppMode ? (
            <button
              type="button"
              data-testid="app-finder-back-btn"
              onClick={() => onBack?.()}
              className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{mf.backToDevices}</span>
            </button>
          ) : (
            <a
              href={homeHref}
              data-testid="finder-brand-home-link"
              onClick={(e) => handleLinkNav(e, onBackToHome)}
              className="inline-flex items-center select-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
            >
              <BrandLockup size="md" />
            </a>
          )}

          {!isAppMode && (
            <div className="flex items-center gap-4 sm:gap-5 shrink-0">
              <a
                href={devicesHref}
                data-testid="finder-back-devices-link"
                onClick={(e) => handleLinkNav(e, onBack)}
                className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                <span>{mf.backToDevices}</span>
              </a>

              <div
                role="group"
                aria-label={t.webLanding.langSwitchAria}
                className="inline-flex items-center gap-1.5 text-xs tracking-wide shrink-0"
              >
                {LANG_OPTIONS.map((opt, idx) => {
                  const active = lang === opt.value;
                  return (
                    <React.Fragment key={opt.value}>
                      {idx > 0 && (
                        <span className="text-white/25 select-none" aria-hidden="true">
                          /
                        </span>
                      )}
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChangeLang(opt.value)}
                        className={`px-0.5 py-0.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                          active
                            ? 'text-[#F4F4F6] font-semibold'
                            : 'text-[#A1A1AA] font-medium hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Page Hero Header (Unified across Web & App; no orange kicker, no boxed count) */}
        <section
          className={`w-full max-w-[1360px] mx-auto px-6 lg:px-10 ${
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
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pb-16">
          <AnimatePresence mode="wait" initial={false}>
            {status === 'loading' ? (
              <motion.div
                key="finder-phase-loading"
                data-testid="finder-loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="border border-white/[0.08] bg-[#141417] px-6 py-16 text-center"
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
                className="border border-white/[0.1] bg-[#141417] px-6 py-14 text-center"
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

                  <div className="space-y-3">
                    {FINDER_MODES_ORDER.map((modeKey) => {
                      const meta = mf.landing.modes[modeKey];
                      const isRecommended = modeKey === 'normal';
                      return (
                        <button
                          key={modeKey}
                          type="button"
                          data-testid={`finder-mode-card-${modeKey}`}
                          onClick={() => handleSelectMode(modeKey)}
                          className={`group w-full text-left border bg-[#141417] p-5 sm:p-6 transition-[border-color,background-color,transform] duration-150 active:scale-[0.995] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            isRecommended
                              ? 'border-[#FF5500]/45 hover:border-[#FF5500] hover:bg-[#17171B]'
                              : 'border-white/[0.09] hover:border-[#FF5500]/75 hover:bg-[#17171B]'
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

                  {/* Borderless text link to jump straight into real-scale shape compare */}
                  <div className="pt-1">
                    <button
                      type="button"
                      data-testid="finder-landing-open-compare"
                      onClick={() => handleEnterResults('compare')}
                      className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#FF5500] underline decoration-white/25 hover:decoration-[#FF5500] underline-offset-4 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{mf.landing.openCompareDirectly}</span>
                    </button>
                  </div>
                </div>

                {/* Right: True-Scale Overlay Visual Using Real Catalog Mouse Photos */}
                <div className="lg:col-span-6 border border-white/[0.08] bg-[#141417] overflow-hidden">
                  <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
                  <div className="p-5 sm:p-6 bg-[#0B0B0D]">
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

                      <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2">
                        <span
                          className="inline-block h-[2px] bg-[#FF5500]"
                          style={{ width: '20px' }}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                          {mf.landing.visualScaleText}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Unboxed Caption & Real Model Legend */}
                  <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] space-y-2.5">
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
              /* ========================= QUESTIONNAIRE PHASE (5 / 10 / 16 STEPS) ========================= */
              <motion.div
                key="finder-phase-questions"
                data-testid="finder-questions-phase"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="max-w-[820px] mx-auto space-y-5"
              >
                {/* Unboxed Progress Header + Real-time Match Count + Mode Switch + Skip */}
                <div className="pb-4 border-b border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-semibold tracking-[0.06em] text-[#FF5500] tabular-nums">
                        {mf.stepCounter(safeStepIndex + 1, totalSteps)}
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
                      <span
                        data-testid="finder-live-match-count"
                        className="text-xs font-semibold tabular-nums text-[#E4E4E7]"
                      >
                        {mf.matchingCount(evaluation.strictMatchCount)}
                      </span>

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
                <div className="border border-white/[0.08] bg-[#141417] overflow-hidden">
                  <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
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
                            <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                              {currentSingleQuestion.title}
                            </h2>

                            {currentSingleQuestion.id === 'grip' && (
                              <GripGuideDiagram
                                selectedGrip={answers.grip}
                                labels={{
                                  palm: mf.questions.grip.palm,
                                  claw: mf.questions.grip.claw,
                                  fingertip: mf.questions.grip.fingertip,
                                }}
                                onSelect={(g) => currentSingleQuestion.onSelect(g)}
                              />
                            )}

                            {currentSingleQuestion.id === 'handSize' ? (
                              <HandMeasureDiagram
                                tipLabel={mf.questions.handSize.tipLabel}
                                wristLabel={mf.questions.handSize.wristLabel}
                                hintText={mf.questions.handSize.measureHint}
                              />
                            ) : (
                              currentSingleQuestion.hint && (
                                <p className="text-xs font-medium text-[#A1A1AA] [word-break:auto-phrase]">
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
                                  className={`group text-left px-4 py-3.5 border flex items-center justify-between gap-3 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                    selected
                                      ? 'border-[#FF5500] bg-[#FF5500]/[0.12]'
                                      : 'border-white/[0.09] bg-[#0E0E11] hover:border-[#FF5500]/55 hover:bg-[#121216]'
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
                                    className={`w-4 h-4 border flex items-center justify-center shrink-0 transition-colors ${
                                      selected
                                        ? 'border-[#FF5500] bg-[#FF5500] text-[#0B0B0D]'
                                        : 'border-white/20 bg-transparent group-hover:border-white/40'
                                    }`}
                                  >
                                    {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      ) : currentQuestionId === 'movement' ? (
                        /* Movement Style + Lift Frequency Step */
                        <motion.div
                          key="step-movement"
                          data-testid="finder-step-movement"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-6"
                        >
                          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                            {mf.questions.movement.title}
                          </h2>

                          {/* Part 1: Primary Movement Style */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.movement.styleLabel}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {(
                                [
                                  {
                                    value: 'arm' as MovementStylePref,
                                    label: mf.questions.movement.arm,
                                  },
                                  {
                                    value: 'wrist' as MovementStylePref,
                                    label: mf.questions.movement.wrist,
                                  },
                                  {
                                    value: 'fingertip_micro' as MovementStylePref,
                                    label: mf.questions.movement.fingertipMicro,
                                  },
                                  {
                                    value: 'any' as MovementStylePref,
                                    label: mf.questions.movement.any,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.movementStyle === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-movement-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        movementStyle: opt.value,
                                      }))
                                    }
                                    className={`group text-left px-4 py-3.5 border flex items-center justify-between gap-3 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? 'border-[#FF5500] bg-[#FF5500]/[0.12]'
                                        : 'border-white/[0.09] bg-[#0E0E11] hover:border-[#FF5500]/55 hover:bg-[#121216]'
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
                                      className={`w-4 h-4 border flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? 'border-[#FF5500] bg-[#FF5500] text-[#0B0B0D]'
                                          : 'border-white/20 bg-transparent group-hover:border-white/40'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Part 2: Mouse Lift Frequency (Optional, borderless quiet selector) */}
                          <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.movement.liftLabel}
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {(
                                [
                                  {
                                    value: 'high' as LiftFrequencyPref,
                                    label: mf.questions.movement.liftHigh,
                                  },
                                  {
                                    value: 'medium' as LiftFrequencyPref,
                                    label: mf.questions.movement.liftMedium,
                                  },
                                  {
                                    value: 'low' as LiftFrequencyPref,
                                    label: mf.questions.movement.liftLow,
                                  },
                                  {
                                    value: 'any' as LiftFrequencyPref,
                                    label: mf.questions.movement.liftAny,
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
                                        liftFrequency: opt.value,
                                      }))
                                    }
                                    className={`px-3 py-2.5 text-xs font-medium text-center transition-colors cursor-pointer ${
                                      selected
                                        ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                        : 'bg-[#0E0E11] text-[#D4D4D8] hover:bg-white/[0.06] hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </motion.div>
                      ) : currentQuestionId === 'shape' ? (
                        /* Handedness + Mouse Shape Step */
                        <motion.div
                          key="step-shape"
                          data-testid="finder-step-shape"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-6"
                        >
                          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                            {mf.questions.shape.title}
                          </h2>

                          {/* Part 1: Dominant Hand */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.shape.handednessLabel}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              {(
                                [
                                  {
                                    value: 'right' as HandednessPref,
                                    label: mf.questions.shape.handRight,
                                  },
                                  {
                                    value: 'left' as HandednessPref,
                                    label: mf.questions.shape.handLeft,
                                  },
                                  {
                                    value: 'any' as HandednessPref,
                                    label: mf.questions.shape.handAny,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.handedness === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-handedness-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        handedness: opt.value,
                                      }))
                                    }
                                    className={`px-3 py-2.5 text-xs sm:text-sm font-medium text-center transition-colors cursor-pointer ${
                                      selected
                                        ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                        : 'bg-[#0E0E11] text-[#D4D4D8] hover:bg-white/[0.06] hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                            {answers.handedness === 'left' && (
                              <p
                                data-testid="finder-left-handed-hint"
                                className="text-xs text-[#FF5500]/90 [word-break:auto-phrase]"
                              >
                                {mf.questions.shape.leftHint}
                              </p>
                            )}
                          </div>

                          {/* Part 2: Shape Preference */}
                          <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.shape.shapeLabel}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {(
                                [
                                  {
                                    value: 'symmetrical' as ShapePref,
                                    label: mf.questions.shape.symmetrical,
                                  },
                                  {
                                    value: 'ergonomic' as ShapePref,
                                    label: mf.questions.shape.ergonomic,
                                  },
                                  {
                                    value: 'any' as ShapePref,
                                    label: mf.questions.shape.any,
                                  },
                                ]
                              ).map((opt) => {
                                const selected = answers.shape === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    data-testid={`finder-opt-shape-${opt.value}`}
                                    aria-pressed={selected}
                                    onClick={() => {
                                      const nextAnswers: FinderAnswers = {
                                        ...answers,
                                        shape: opt.value,
                                      };
                                      setAnswers(nextAnswers);
                                      if (safeStepIndex >= lastStepIndex) {
                                        handleEnterResults(undefined, nextAnswers);
                                      } else {
                                        setStepIndex(safeStepIndex + 1);
                                      }
                                    }}
                                    className={`group text-left px-4 py-3.5 border flex items-center justify-between gap-3 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? 'border-[#FF5500] bg-[#FF5500]/[0.12]'
                                        : 'border-white/[0.09] bg-[#0E0E11] hover:border-[#FF5500]/55 hover:bg-[#121216]'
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
                                      className={`w-4 h-4 border flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? 'border-[#FF5500] bg-[#FF5500] text-[#0B0B0D]'
                                          : 'border-white/20 bg-transparent group-hover:border-white/40'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </motion.div>
                      ) : currentQuestionId === 'referenceChange' ? (
                        /* Multi-Select Reference Mouse & Pain-Point Step (Optional across all modes) */
                        <motion.div
                          key="step-reference-change"
                          data-testid="finder-step-reference-change"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-6"
                        >
                          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                            {mf.questions.referenceChange.title}
                          </h2>

                          {/* Optional Reference / Current Mouse Selector */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.referenceChange.mouseLabel}
                            </div>

                            {referenceMouseDevice ? (
                              <div
                                data-testid="finder-selected-reference-mouse"
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#0E0E11] border-l-2 border-[#FF5500]"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-9 h-9 bg-[#141417] flex items-center justify-center shrink-0">
                                    {referenceMouseDevice.imageUrl &&
                                    !failedImages[referenceMouseDevice.id] ? (
                                      <img
                                        src={referenceMouseDevice.imageUrl}
                                        alt={referenceMouseDevice.displayName}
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
                                      {referenceMouseDevice.displayName}
                                    </div>
                                    <div className="text-[11px] text-[#A1A1AA] tabular-nums truncate">
                                      {referenceMouseDevice.brand}
                                      {referenceMouseDevice.dimensionsMm
                                        ? ` · ${referenceMouseDevice.dimensionsMm.length}×${referenceMouseDevice.dimensionsMm.width}×${referenceMouseDevice.dimensionsMm.height} mm`
                                        : ''}
                                      {referenceMouseDevice.weightGrams
                                        ? ` · ${referenceMouseDevice.weightGrams} g`
                                        : ''}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  data-testid="finder-clear-reference-mouse"
                                  onClick={() => {
                                    setAnswers((prev) => ({ ...prev, referenceMouseId: null }));
                                    setRefMouseQuery('');
                                  }}
                                  className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  {mf.questions.referenceChange.clearMouse}
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="relative">
                                  <Search
                                    className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                                    strokeWidth={1.75}
                                  />
                                  <input
                                    type="text"
                                    data-testid="finder-reference-mouse-input"
                                    value={refMouseQuery}
                                    onChange={(e) => setRefMouseQuery(e.target.value)}
                                    placeholder={mf.questions.referenceChange.searchPlaceholder}
                                    className="w-full h-9 pl-9 pr-8 bg-[#0E0E11] border-b border-white/[0.14] focus:border-[#FF5500] text-xs sm:text-[13px] text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none transition-colors"
                                  />
                                  {refMouseQuery && (
                                    <button
                                      type="button"
                                      onClick={() => setRefMouseQuery('')}
                                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-white cursor-pointer"
                                      aria-label="Clear"
                                    >
                                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    </button>
                                  )}
                                </div>

                                {refMouseQuery.trim().length > 0 && (
                                  <div className="bg-[#0E0E11] divide-y divide-white/[0.06] max-h-52 overflow-y-auto subtle-scrollbar">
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
                                            }));
                                            setRefMouseQuery('');
                                          }}
                                          className="w-full px-3 py-2 flex items-center justify-between gap-3 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
                                        >
                                          <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="w-7 h-7 bg-[#141417] flex items-center justify-center shrink-0">
                                              {dev.imageUrl && !failedImages[dev.id] ? (
                                                <img
                                                  src={dev.imageUrl}
                                                  alt={dev.displayName}
                                                  referrerPolicy="no-referrer"
                                                  draggable={false}
                                                  className="w-6 h-6 object-contain"
                                                />
                                              ) : (
                                                <TopDownMouseSilhouette online={true} size="compact" />
                                              )}
                                            </div>
                                            <div className="min-w-0">
                                              <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                                                {dev.displayName}
                                              </div>
                                              <div className="text-[11px] text-[#8E8E96] tabular-nums truncate">
                                                {dev.brand}
                                                {dev.dimensionsMm
                                                  ? ` · ${dev.dimensionsMm.length}×${dev.dimensionsMm.width} mm`
                                                  : ''}
                                                {dev.weightGrams ? ` · ${dev.weightGrams} g` : ''}
                                              </div>
                                            </div>
                                          </div>
                                          <Plus
                                            className="w-3.5 h-3.5 text-[#FF5500] shrink-0"
                                            strokeWidth={2}
                                          />
                                        </button>
                                      ))
                                    ) : (
                                      <div className="px-3 py-3 text-xs text-[#8E8E96]">
                                        {mf.questions.referenceChange.noMatch}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Multi-Select Pain Points */}
                          <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.referenceChange.changesLabel}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {REFERENCE_CHANGE_OPTIONS_ORDER.map((prefKey) => {
                                const selected = answers.referenceChanges.includes(prefKey);
                                return (
                                  <button
                                    key={prefKey}
                                    type="button"
                                    data-testid={`finder-opt-refchange-${prefKey}`}
                                    aria-pressed={selected}
                                    onClick={() => handleToggleReferenceChange(prefKey)}
                                    className={`group text-left px-3.5 py-3 border flex items-center justify-between gap-3 transition-[background-color,border-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      selected
                                        ? 'border-[#FF5500] bg-[#FF5500]/[0.12]'
                                        : 'border-white/[0.09] bg-[#0E0E11] hover:border-[#FF5500]/55 hover:bg-[#121216]'
                                    }`}
                                  >
                                    <span
                                      className={`text-xs sm:text-[13px] font-medium leading-snug [word-break:auto-phrase] ${
                                        selected
                                          ? 'text-[#FF5500] font-semibold'
                                          : 'text-[#F4F4F6] group-hover:text-white'
                                      }`}
                                    >
                                      {mf.questions.referenceChange.options[prefKey]}
                                    </span>
                                    <span
                                      className={`w-4 h-4 border flex items-center justify-center shrink-0 transition-colors ${
                                        selected
                                          ? 'border-[#FF5500] bg-[#FF5500] text-[#0B0B0D]'
                                          : 'border-white/20 bg-transparent group-hover:border-white/40'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </motion.div>
                      ) : (
                        /* Final Deep Step (Extra Optional Refinements): Size Classes & App Support Mode */
                        <motion.div
                          key="step-extra"
                          data-testid="finder-step-extra"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="space-y-6"
                        >
                          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                            {mf.questions.extra.title}
                          </h2>

                          {/* 1. Objective Size Classes (XS / S / M / L) */}
                          <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.extra.sizeLabel}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  { key: 'xs' as ObjectiveSizeKey, range: '< 112 mm' },
                                  { key: 's' as ObjectiveSizeKey, range: '112–118.9 mm' },
                                  { key: 'm' as ObjectiveSizeKey, range: '119–125.9 mm' },
                                  { key: 'l' as ObjectiveSizeKey, range: '≥ 126 mm' },
                                ]
                              ).map((item) => {
                                const active = answers.sizeClasses.includes(item.key);
                                return (
                                  <button
                                    key={item.key}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                      setAnswers((prev) => ({
                                        ...prev,
                                        sizeClasses: active
                                          ? prev.sizeClasses.filter((v) => v !== item.key)
                                          : [...prev.sizeClasses, item.key],
                                      }))
                                    }
                                    className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                        : 'bg-[#0E0E11] text-[#D4D4D8] hover:bg-white/[0.06] hover:text-white'
                                    }`}
                                  >
                                    <span>{formatObjectiveSizeKey(item.key, lang)}</span>
                                    <span className="text-[11px] font-medium tabular-nums opacity-75">
                                      {item.range}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* 2. MOUSE DECK Support Mode */}
                          <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                            <div className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.extra.supportLabel}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {(
                                [
                                  {
                                    value: 'all' as SupportPref,
                                    label: mf.questions.extra.supportAll,
                                  },
                                  {
                                    value: 'full_hid_only' as SupportPref,
                                    label: mf.questions.extra.supportFullHidOnly,
                                  },
                                ]
                              ).map((opt) => {
                                const active = answers.supportPref === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                      setAnswers((prev) => ({ ...prev, supportPref: opt.value }))
                                    }
                                    className={`px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                        : 'bg-[#0E0E11] text-[#D4D4D8] hover:bg-white/[0.06] hover:text-white'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Compact Footer Navigation */}
                    <div className="mt-7 pt-5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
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

                      {(currentQuestionId === 'movement' || currentQuestionId === 'shape') && (
                        <button
                          type="button"
                          data-testid="finder-next-step"
                          onClick={() => {
                            if (safeStepIndex >= lastStepIndex) {
                              handleEnterResults();
                            } else {
                              setStepIndex(safeStepIndex + 1);
                            }
                          }}
                          className="inline-flex items-center gap-2 px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                        >
                          <span>{mf.nextStep}</span>
                          <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                        </button>
                      )}

                      {currentQuestionId === 'referenceChange' &&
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
                              {answers.referenceMouseId || answers.referenceChanges.length > 0
                                ? mf.nextStep
                                : mf.skipStep}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                          </button>
                        ))}

                      {currentQuestionId === 'extra' && (
                        <button
                          type="button"
                          data-testid="finder-show-results"
                          onClick={() => handleEnterResults()}
                          className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" strokeWidth={2} />
                          <span>{mf.showResults}</span>
                        </button>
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
                      className="inline-flex items-center gap-6 self-start"
                    >
                      <button
                        type="button"
                        role="tab"
                        data-testid="finder-mode-best"
                        aria-selected={resultMode === 'best'}
                        onClick={() => setResultMode('best')}
                        className={`relative inline-flex items-center gap-2 pb-2 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none ${
                          resultMode === 'best'
                            ? 'text-[#F4F4F6]'
                            : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        <Target
                          className={`w-3.5 h-3.5 ${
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
                        className={`relative inline-flex items-center gap-2 pb-2 text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none ${
                          resultMode === 'compare'
                            ? 'text-[#F4F4F6]'
                            : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        <Layers
                          className={`w-3.5 h-3.5 ${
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
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-0.5">
                      <span className="text-xs font-medium tabular-nums text-[#8E8E96]">
                        {mf.results.pageIndicator(safePage + 1, totalPages)}
                      </span>
                      <button
                        type="button"
                        data-testid="finder-action-more"
                        onClick={handleMoreCandidates}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FF5500]/12 hover:bg-[#FF5500]/22 text-[#FF5500] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{mf.results.actionMoreCandidates}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="finder-action-edit"
                        onClick={() => handleEditConditions()}
                        className="inline-flex items-center gap-1.5 py-1.5 text-xs font-medium text-[#D4D4D8] hover:text-white transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{mf.results.actionEditConditions}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="finder-action-restart"
                        onClick={handleRestart}
                        className="inline-flex items-center gap-1.5 py-1.5 text-xs font-medium text-[#8E8E96] hover:text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{mf.results.actionRestart}</span>
                      </button>
                    </div>
                  </div>

                  {/* Active Criteria Quick-Jump Strip (Borderless Subtle Chips) */}
                  {activeSummaryChips.length > 0 && (
                    <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-[#8E8E96] mr-1">
                        {mf.results.quickSummaryLabel}:
                      </span>
                      {activeSummaryChips.map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => handleEditConditions(chip.questionId)}
                          className="px-2.5 py-1 bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#D4D4D8] hover:text-[#FF5500] transition-colors cursor-pointer"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quiet Results-Screen Brand & Release Era Filters (Non-Intrusive, Border-Minimal) */}
                  <div
                    data-testid="finder-result-filters"
                    className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-6 gap-y-2.5"
                  >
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
                              className={`px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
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

                    {hasActiveResultFilters && (
                      <div className="inline-flex items-center gap-3 ml-auto">
                        <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                          {mf.matchingCount(filteredCandidates.length)}
                        </span>
                        <button
                          type="button"
                          data-testid="finder-result-filters-clear"
                          onClick={() => {
                            setResultBrandFilter('all');
                            setResultEraFilter('all');
                            setCandidatePage(0);
                          }}
                          className="text-xs font-medium text-[#FF5500] hover:underline underline-offset-4 cursor-pointer"
                        >
                          {mf.results.filters.clearFilters}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Zero-Result Graceful Fallback Notice */}
                {evaluation.strictMatchCount === 0 && evaluation.relaxedConstraints.length > 0 && (
                  <div
                    data-testid="finder-relaxed-banner"
                    className="border-l-2 border-[#FF5500] bg-[#FF5500]/[0.07] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-3.5"
                  >
                    <AlertTriangle
                      className="w-4 h-4 text-[#FF5500] shrink-0 mt-0.5"
                      strokeWidth={1.85}
                    />
                    <div className="space-y-2 min-w-0">
                      <div className="text-xs sm:text-[13px] font-semibold text-[#F4F4F6]">
                        {mf.results.relaxedBannerTitle}
                      </div>
                      <p className="text-xs text-[#C4C4CC] leading-relaxed [word-break:auto-phrase]">
                        {mf.results.relaxedBannerDesc}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {evaluation.relaxedConstraints.map((key) => (
                          <span
                            key={key}
                            className="px-2 py-0.5 bg-[#0B0B0D]/75 text-xs font-medium text-[#FF5500]"
                          >
                            {mf.results.relaxedConstraintLabels[key]}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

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
                      className="border border-white/[0.08] bg-[#141417] px-6 py-12 text-center space-y-4"
                    >
                      <p className="text-sm font-medium text-[#D4D4D8] [word-break:auto-phrase]">
                        {mf.results.filters.filteredEmptyTitle}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setResultBrandFilter('all');
                          setResultEraFilter('all');
                          setCandidatePage(0);
                        }}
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
                      className="border border-white/[0.1] bg-[#141417] overflow-hidden"
                    >
                      <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
                      <div className="grid grid-cols-1 lg:grid-cols-12">
                        {/* Left Visual Stage */}
                        <div className="lg:col-span-5 relative bg-[#0D0D10] border-b lg:border-b-0 lg:border-r border-white/[0.08] p-6 sm:p-8 flex flex-col items-center justify-center min-h-[340px] sm:min-h-[400px]">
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

                      <div className="relative z-10 mt-2 text-xs font-medium text-[#A1A1AA] tabular-nums">
                        {formatDimensionsWithClass(primaryCandidate.device, lang)}
                      </div>
                    </div>

                    {/* Right Specs & Reason Details */}
                    <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                      <div className="space-y-5">
                        <div>
                          <div className="text-xs font-semibold text-[#A1A1AA]">
                            {primaryCandidate.device.brand}
                          </div>
                          <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#F4F4F6] leading-tight">
                            {primaryCandidate.device.displayName}
                          </h2>
                        </div>

                        {/* Natural 1-Sentence Recommendation Reason */}
                        <p
                          data-testid="finder-best-match-reason"
                          className="border-l-2 border-[#FF5500]/80 pl-3.5 text-xs sm:text-[13px] text-[#E4E4E7] leading-relaxed [word-break:auto-phrase]"
                        >
                          {buildRecommendationSentence(
                            primaryCandidate,
                            answers,
                            referenceMouseDevice,
                            lang
                          )}
                        </p>

                        {/* Structured Key Specs Grid */}
                        <dl className="grid grid-cols-2 sm:grid-cols-2 gap-x-6 gap-y-3.5 pt-2 border-t border-white/[0.08]">
                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA]">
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
                            <dt className="text-xs font-medium text-[#A1A1AA]">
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
                            <dt className="text-xs font-medium text-[#A1A1AA]">
                              {mf.results.specDimensions}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {formatDimensionsWithClass(primaryCandidate.device, lang)}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA]">
                              {mf.results.specPolling}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {formatPollingSummary(primaryCandidate.device)}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA]">
                              {mf.results.specSensor}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold tabular-nums text-[#F4F4F6] truncate">
                              {primaryCandidate.device.sensor ?? '—'}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA]">
                              {mf.results.specConnectivity}
                            </dt>
                            <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#F4F4F6]">
                              {formatConnectivitySummary(primaryCandidate.device, lang)}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA]">
                              {mf.results.specReleaseYear}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                              {primaryCandidate.device.releaseYear ?? '—'}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-xs font-medium text-[#A1A1AA]">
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
                      </div>

                      {/* Primary Card CTAs */}
                      <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center gap-3">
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
                          className="inline-flex items-center gap-2 px-4 py-2.5 border border-white/[0.16] hover:border-[#FF5500] text-xs sm:text-[13px] font-medium text-[#F4F4F6] hover:text-[#FF5500] transition-colors cursor-pointer"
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
                      <div className="border border-white/[0.1] bg-[#141417] overflow-hidden">
                        <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />

                        {/* Overlay Header & Borderless Alignment Controls */}
                        <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                              <h2 className="text-sm sm:text-base font-bold text-[#F4F4F6]">
                                {mf.results.compareTitle}
                              </h2>
                              <span className="text-xs font-medium tabular-nums text-[#8E8E96]">
                                {mf.results.compareScaleBadge}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                              {mf.results.compareHint}
                            </p>
                          </div>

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
                          <div className="lg:col-span-6 p-5 sm:p-6 bg-[#0B0B0D] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col items-center justify-center">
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

                              <div className="pointer-events-none absolute bottom-3 left-3 z-30 flex items-center gap-2">
                                <span
                                  className="inline-block h-[2px] bg-[#FF5500]"
                                  style={{ width: '20px' }}
                                  aria-hidden="true"
                                />
                                <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                                  {mf.results.gridScaleLegend}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Right: Borderless Drag-and-Drop Layer List + Per-Slot Appearance & Delta */}
                          <div className="lg:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-5">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold tabular-nums text-[#A1A1AA]">
                                  {compareSlots.length} / {MAX_COMPARE_SLOTS} MODELS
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
                                <div className="border-t border-white/[0.08] px-2 py-8 text-center text-xs text-[#8E8E96]">
                                  {mf.results.compareSelectHint}
                                </div>
                              ) : (
                                <Reorder.Group
                                  axis="y"
                                  values={compareSlots}
                                  onReorder={setCompareSlots}
                                  className="divide-y divide-white/[0.08] border-t border-white/[0.08]"
                                >
                                  <AnimatePresence initial={false}>
                                    {compareSlots.map((slot, idx) => {
                                      const dev = deviceById.get(slot.deviceId);
                                      if (!dev) return null;
                                      const isBase = idx === 0;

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
                                          className={`group/slot relative py-3.5 pl-3 pr-1 space-y-2.5 border-l-2 transition-colors select-none cursor-grab active:cursor-grabbing ${
                                            isBase
                                              ? 'border-[#FF5500] bg-white/[0.015]'
                                              : 'border-transparent hover:bg-white/[0.015]'
                                          }`}
                                        >
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-start gap-2 min-w-0">
                                              <span
                                                title={mf.results.dragHandleAria}
                                                aria-hidden="true"
                                                className="mt-0.5 text-[#71717A] group-hover/slot:text-[#A1A1AA] transition-colors shrink-0"
                                              >
                                                <GripVertical className="w-3.5 h-3.5" strokeWidth={1.75} />
                                              </span>
                                              <span
                                                data-testid={`finder-slot-index-${slot.deviceId}`}
                                                className={`mt-0.5 w-3.5 text-xs font-bold tabular-nums shrink-0 ${
                                                  isBase ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                                                }`}
                                              >
                                                {idx + 1}
                                              </span>
                                              <div className="min-w-0">
                                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                  <button
                                                    type="button"
                                                    onPointerDown={(e) => e.stopPropagation()}
                                                    onClick={() => setSelectedSpecsDevice(dev)}
                                                    className="text-left text-xs sm:text-[13px] font-semibold text-[#F4F4F6] hover:text-[#FF5500] transition-colors truncate max-w-full cursor-pointer"
                                                    title={dev.displayName}
                                                  >
                                                    {dev.displayName}
                                                  </button>
                                                  {isBase && (
                                                    <span className="text-[11px] font-medium text-[#FF5500] whitespace-nowrap">
                                                      {mf.results.baselineTag}
                                                    </span>
                                                  )}
                                                </div>
                                                <div className="mt-0.5 text-[11px] font-medium text-[#A1A1AA] tabular-nums">
                                                  {dev.brand} · {formatDimensionsWithClass(dev, lang)} ·{' '}
                                                  {dev.weightGrams ? `${dev.weightGrams} g` : '—'}
                                                </div>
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

                                            <div className="flex items-center gap-2 min-w-[130px] flex-1 max-w-[195px]">
                                              <span className="text-[11px] font-medium text-[#8E8E96] shrink-0">
                                                {mf.results.opacityLabel}
                                              </span>
                                              <input
                                                type="range"
                                                min={15}
                                                max={100}
                                                step={5}
                                                value={Math.round(slot.opacity * 100)}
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
                                                className="w-full accent-[#FF5500] cursor-pointer"
                                              />
                                              <span className="text-[11px] font-semibold tabular-nums text-[#E4E4E7] w-8 text-right shrink-0">
                                                {Math.round(slot.opacity * 100)}%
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

                                          {/* Physical Delta Readout vs Top Baseline Card */}
                                          {referenceDevice && (
                                            <div className="pl-6 pt-1 grid grid-cols-4 gap-2 text-xs tabular-nums">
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
                                                  {isBase
                                                    ? dev.dimensionsMm
                                                      ? `${dev.dimensionsMm.length} mm`
                                                      : '—'
                                                    : formatDeltaMm(
                                                        dev.dimensionsMm?.length,
                                                        referenceDevice.dimensionsMm?.length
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
                                                  {isBase
                                                    ? dev.dimensionsMm
                                                      ? `${dev.dimensionsMm.width} mm`
                                                      : '—'
                                                    : formatDeltaMm(
                                                        dev.dimensionsMm?.width,
                                                        referenceDevice.dimensionsMm?.width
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
                                                  {isBase
                                                    ? dev.dimensionsMm
                                                      ? `${dev.dimensionsMm.height} mm`
                                                      : '—'
                                                    : formatDeltaMm(
                                                        dev.dimensionsMm?.height,
                                                        referenceDevice.dimensionsMm?.height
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
                                                  {isBase
                                                    ? dev.weightGrams
                                                      ? `${dev.weightGrams} g`
                                                      : '—'
                                                    : formatDeltaGrams(
                                                        dev.weightGrams,
                                                        referenceDevice.weightGrams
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

                            {compareSlots.length >= MAX_COMPARE_SLOTS && (
                              <p className="text-[11px] text-[#71717A] [word-break:auto-phrase]">
                                {mf.results.compareMaxReached}
                              </p>
                            )}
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
                          {pageCandidates.map((cand, idx) => {
                            const rank = safePage * CANDIDATES_PER_PAGE + idx + 1;
                            const inCompare = compareSlots.some((s) => s.deviceId === cand.device.id);
                            const canAddMore = compareSlots.length < MAX_COMPARE_SLOTS;

                            return (
                              <article
                                key={cand.device.id}
                                data-testid={`finder-candidate-card-${cand.device.id}`}
                                className={`border flex flex-col justify-between bg-[#141417] transition-colors ${
                                  inCompare
                                    ? 'border-[#FF5500]/65'
                                    : 'border-white/[0.08] hover:border-white/25'
                                }`}
                              >
                                <div>
                                  <div className="px-4 pt-3.5 flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-[#A1A1AA]">
                                      {mf.results.candidateRank(rank)}
                                    </span>
                                    {cand.score !== null && (
                                      <span className="text-xs font-bold tabular-nums text-[#FF5500]">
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
                                    <div className="space-y-1.5">
                                      <div>
                                        <div className="text-[11px] font-medium text-[#A1A1AA]">
                                          {cand.device.brand}
                                        </div>
                                        <h3
                                          title={cand.device.displayName}
                                          className="mt-0.5 text-sm font-semibold text-[#F4F4F6] truncate"
                                        >
                                          {cand.device.displayName}
                                        </h3>
                                      </div>
                                      <p className="text-[11px] text-[#A1A1AA] leading-relaxed line-clamp-2 [word-break:auto-phrase]">
                                        {buildRecommendationSentence(
                                          cand,
                                          answers,
                                          referenceMouseDevice,
                                          lang
                                        )}
                                      </p>
                                    </div>

                                    <dl className="space-y-1.5 text-xs border-t border-white/[0.06] pt-2.5">
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA]">
                                          {mf.results.specWeight}
                                        </dt>
                                        <dd className="font-semibold tabular-nums text-[#F4F4F6]">
                                          {cand.device.weightGrams
                                            ? `${cand.device.weightGrams} g`
                                            : '—'}
                                        </dd>
                                      </div>
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA]">
                                          {mf.results.specDimensions}
                                        </dt>
                                        <dd className="font-semibold tabular-nums text-[#F4F4F6] truncate">
                                          {cand.device.dimensionsMm
                                            ? `${cand.device.dimensionsMm.length}×${cand.device.dimensionsMm.width}×${cand.device.dimensionsMm.height}`
                                            : '—'}
                                        </dd>
                                      </div>
                                      <div className="flex items-baseline justify-between gap-2">
                                        <dt className="font-medium text-[#A1A1AA]">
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
                                        <dt className="font-medium text-[#A1A1AA]">
                                          {mf.results.specPolling}
                                        </dt>
                                        <dd className="font-semibold tabular-nums text-[#F4F4F6]">
                                          {formatPollingSummary(cand.device)}
                                        </dd>
                                      </div>
                                    </dl>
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
                                    className="px-2 py-1.5 text-[11px] font-medium text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                                  >
                                    SPEC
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
                    className="pt-4 border-t border-white/[0.08] space-y-4"
                  >
                    <div>
                      <h2 className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[#F4F4F6]">
                        {mf.results.subSectionTitle}
                      </h2>
                      <p className="mt-1 text-xs text-[#8E8E96] [word-break:auto-phrase]">
                        {mf.results.subSectionDesc}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {subRecommendations.map((sub) => (
                        <article
                          key={sub.device.id}
                          data-testid={`finder-sub-card-${sub.device.id}`}
                          className="border border-white/[0.08] hover:border-[#FF5500]/55 bg-[#141417] p-4 flex items-center gap-4 transition-colors"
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
                            <span className="inline-block text-[11px] font-medium text-[#A1A1AA]">
                              {mf.results.subAngleLabels[sub.angle]}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedSpecsDevice(sub.device)}
                              className="block text-left text-sm font-semibold text-[#F4F4F6] hover:text-[#FF5500] truncate max-w-full transition-colors cursor-pointer"
                              title={sub.device.displayName}
                            >
                              {sub.device.displayName}
                            </button>
                            <div className="text-xs font-medium text-[#A1A1AA] tabular-nums truncate">
                              {sub.device.brand} ·{' '}
                              {sub.device.weightGrams ? `${sub.device.weightGrams} g` : '—'} ·{' '}
                              {formatObjectiveSizeClass(
                                sub.device.dimensionsMm,
                                sub.device.sizeClass,
                                lang,
                                { shortEn: true }
                              ) ?? '—'}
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
                                {mf.results.viewSpecsBtn}
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bottom Mandatory Action Bar (Primary CTA + Borderless Secondary Links) */}
                <div className="pt-6 border-t border-white/[0.08] flex flex-wrap items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={handleMoreCandidates}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.85} />
                    <span>{mf.results.actionMoreCandidates}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEditConditions()}
                    className="inline-flex items-center gap-1.5 py-2 text-xs sm:text-[13px] font-medium text-[#D4D4D8] hover:text-white transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{mf.results.actionEditConditions}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="inline-flex items-center gap-1.5 py-2 text-xs sm:text-[13px] font-medium text-[#8E8E96] hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{mf.results.actionRestart}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>

      {/* Web-Only Footer */}
      {!isAppMode && (
        <footer className="w-full border-t border-white/[0.08] bg-[#0B0B0D] mt-auto">
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A1A1AA]">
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
              className="w-full max-w-[540px] max-h-[80vh] flex flex-col bg-[#141417] border border-white/[0.14] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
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

              <div className="p-4 border-b border-white/[0.08]">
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
                    className="w-full h-9 pl-9 pr-3 bg-[#0B0B0D] border border-white/[0.12] focus:border-[#FF5500] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none"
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
                              {dev.brand} · {formatDimensionsWithClass(dev, lang)} ·{' '}
                              {dev.weightGrams ? `${dev.weightGrams} g` : '—'}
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
            ? `${window.location.origin}/${lang === 'ja' ? 'jp' : 'en'}/devices?model=${encodeURIComponent(
                selectedSpecsDevice.id
              )}`
            : null
        }
        onClose={() => setSelectedSpecsDevice(null)}
      />
    </div>
  );
};
