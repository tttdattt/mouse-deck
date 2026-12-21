import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  Check,
  Eye,
  EyeOff,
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
  EraPref,
  FINDER_MODE_QUESTIONS,
  FinderAnswers,
  FinderDeviceItem,
  FinderMode,
  FinderQuestionId,
  GripStyle,
  HandSize,
  HeightPref,
  PerformanceTierPref,
  PollingPref,
  ScoredCandidate,
  ShapePref,
  ShellPref,
  SupportPref,
  SwitchTypePref,
  UseCasePref,
  WeightPref,
  WidthPref,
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
type TintId = 'natural' | 'orange' | 'cyan' | 'lime' | 'rose' | 'violet';

interface CompareSlot {
  deviceId: string;
  visible: boolean;
  opacity: number; // 0.15 - 1.0
  tint: TintId;
}

const TINT_PRESETS: Array<{ id: TintId; hex: string; filter: string }> = [
  { id: 'natural', hex: '#E4E4E7', filter: 'none' },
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

const DEFAULT_SLOT_TINTS: TintId[] = ['orange', 'cyan', 'lime'];
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DEVICES_API_URL = '/api/devices';
const CANDIDATES_PER_PAGE = 4;
const MAX_COMPARE_SLOTS = 3;
// Every MOUSE DECK top-down transparent image uses 1 mm = 3.2 px on a 512x512 canvas.
// 3.2 / 512 = 0.00625 => 0.625% of canvas height per 1 mm.
const CANVAS_PX = 512;
const PX_PER_MM = 3.2;
const PCT_PER_MM = (PX_PER_MM / CANVAS_PX) * 100;

const DARK_MOUSE_SPOTLIGHT_STYLE: React.CSSProperties = {
  background:
    'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.085) 0%, rgba(255,255,255,0.025) 46%, transparent 72%)',
};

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

  const availableBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const dev of devices) {
      const b = dev.brand.trim();
      if (!b) continue;
      counts.set(b, (counts.get(b) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  }, [devices]);

  const landingPreviewDevices = useMemo(
    () => pickLandingPreviewDevices(devices),
    [devices]
  );

  // 3-phase flow: landing (mode selection) -> questions (5 / 10 / 16 steps) -> results
  const [phase, setPhase] = useState<'landing' | 'questions' | 'results'>('landing');
  const [finderMode, setFinderMode] = useState<FinderMode>('normal');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<FinderAnswers>(DEFAULT_FINDER_ANSWERS);
  const [brandSearch, setBrandSearch] = useState<string>('');

  const activeQuestions = FINDER_MODE_QUESTIONS[finderMode];
  const totalSteps = activeQuestions.length;
  const lastStepIndex = Math.max(0, totalSteps - 1);
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const currentQuestionId: FinderQuestionId = activeQuestions[safeStepIndex] ?? 'useCase';

  // Result display mode & pagination
  const [resultMode, setResultMode] = useState<'best' | 'compare'>('best');
  const [candidatePage, setCandidatePage] = useState<number>(0);

  // Real-scale overlay comparison state
  const [compareSlots, setCompareSlots] = useState<CompareSlot[]>([]);
  const [referenceDeviceId, setReferenceDeviceId] = useState<string | null>(null);
  const [alignMode, setAlignMode] = useState<AlignMode>('center');
  const [showAllOriginal, setShowAllOriginal] = useState<boolean>(false);
  const [frontSlotId, setFrontSlotId] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [pickerQuery, setPickerQuery] = useState<string>('');

  // Shared DeviceSpecsModal & broken image tracking
  const [selectedSpecsDevice, setSelectedSpecsDevice] = useState<FinderDeviceItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const evaluation = useMemo(
    () => evaluateFinderMatches(devices, answers),
    [devices, answers]
  );

  const totalPages = Math.max(1, Math.ceil(evaluation.candidates.length / CANDIDATES_PER_PAGE));
  const safePage = candidatePage % totalPages;

  const pageCandidates = useMemo<ScoredCandidate[]>(() => {
    const start = safePage * CANDIDATES_PER_PAGE;
    return evaluation.candidates.slice(start, start + CANDIDATES_PER_PAGE);
  }, [evaluation.candidates, safePage]);

  const primaryCandidate = pageCandidates[0] ?? null;

  const subRecommendations = useMemo(() => {
    const excluded = new Set(pageCandidates.map((c) => c.device.id));
    return buildSubRecommendations(devices, primaryCandidate, excluded, evaluation.candidates);
  }, [devices, primaryCandidate, pageCandidates, evaluation.candidates]);

  const seedCompareSlotsFromCandidates = useCallback((list: ScoredCandidate[]) => {
    const initial = list.slice(0, 2).map((c, idx) => ({
      deviceId: c.device.id,
      visible: true,
      opacity: idx === 0 ? 0.9 : 0.65,
      tint: DEFAULT_SLOT_TINTS[idx] ?? 'orange',
    }));
    setCompareSlots(initial);
    setReferenceDeviceId(initial[0]?.deviceId ?? null);
    setFrontSlotId(null);
  }, []);

  const handleSelectMode = useCallback((nextMode: FinderMode) => {
    setFinderMode(nextMode);
    setAnswers(DEFAULT_FINDER_ANSWERS);
    setStepIndex(0);
    setCandidatePage(0);
    setBrandSearch('');
    setResultMode('best');
    setCompareSlots([]);
    setReferenceDeviceId(null);
    setFrontSlotId(null);
    setPhase('questions');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEnterResults = useCallback(
    (targetMode?: 'best' | 'compare', overrideAnswers?: FinderAnswers) => {
      setCandidatePage(0);
      setPhase('results');
      if (targetMode) setResultMode(targetMode);
      const sourceCandidates = overrideAnswers
        ? evaluateFinderMatches(devices, overrideAnswers).candidates
        : evaluation.candidates;
      const topInitial = sourceCandidates.slice(0, CANDIDATES_PER_PAGE);
      seedCompareSlotsFromCandidates(topInitial);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [devices, evaluation.candidates, seedCompareSlotsFromCandidates]
  );

  const handleMoreCandidates = useCallback(() => {
    const nextPage = (safePage + 1) % totalPages;
    setCandidatePage(nextPage);
    const start = nextPage * CANDIDATES_PER_PAGE;
    const nextSlice = evaluation.candidates.slice(start, start + CANDIDATES_PER_PAGE);
    seedCompareSlotsFromCandidates(nextSlice);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [safePage, totalPages, evaluation.candidates, seedCompareSlotsFromCandidates]);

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
    setBrandSearch('');
    setResultMode('best');
    setCompareSlots([]);
    setReferenceDeviceId(null);
    setFrontSlotId(null);
    setShowAllOriginal(false);
    setPhase('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleToggleFrontActual = useCallback((deviceId: string) => {
    setFrontSlotId((prev) => {
      const next = prev === deviceId ? null : deviceId;
      if (next === deviceId) {
        setCompareSlots((slots) =>
          slots.map((s) =>
            s.deviceId === deviceId
              ? { ...s, visible: true, opacity: Math.max(s.opacity, 0.95) }
              : s
          )
        );
      }
      return next;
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
          const next = prev.filter((s) => s.deviceId !== deviceId);
          if (referenceDeviceId === deviceId) {
            setReferenceDeviceId(next[0]?.deviceId ?? null);
          }
          if (frontSlotId === deviceId) {
            setFrontSlotId(null);
          }
          return next;
        }
        if (prev.length >= MAX_COMPARE_SLOTS) {
          if (openCompareTab) {
            const removed = prev[MAX_COMPARE_SLOTS - 1];
            if (removed && frontSlotId === removed.deviceId) {
              setFrontSlotId(null);
            }
            return [
              ...prev.slice(0, MAX_COMPARE_SLOTS - 1),
              {
                deviceId,
                visible: true,
                opacity: 0.72,
                tint: DEFAULT_SLOT_TINTS[MAX_COMPARE_SLOTS - 1] ?? 'lime',
              },
            ];
          }
          return prev;
        }
        const usedTints = new Set(prev.map((s) => s.tint));
        const nextTint =
          DEFAULT_SLOT_TINTS.find((tint) => !usedTints.has(tint)) ??
          TINT_PRESETS.find((p) => p.id !== 'natural' && !usedTints.has(p.id))?.id ??
          'cyan';
        const nextSlots: CompareSlot[] = [
          ...prev,
          {
            deviceId,
            visible: true,
            opacity: prev.length === 0 ? 0.9 : 0.7,
            tint: nextTint,
          },
        ];
        if (!referenceDeviceId && nextSlots.length > 0) {
          setReferenceDeviceId(nextSlots[0].deviceId);
        }
        return nextSlots;
      });
      if (openCompareTab) {
        setResultMode('compare');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [referenceDeviceId, frontSlotId]
  );

  useEffect(() => {
    if (
      phase === 'results' &&
      resultMode === 'compare' &&
      compareSlots.length === 0 &&
      pageCandidates.length > 0
    ) {
      seedCompareSlotsFromCandidates(pageCandidates);
    }
  }, [phase, resultMode, compareSlots.length, pageCandidates, seedCompareSlotsFromCandidates]);

  const activeReferenceId = useMemo(() => {
    if (referenceDeviceId && compareSlots.some((s) => s.deviceId === referenceDeviceId)) {
      return referenceDeviceId;
    }
    return compareSlots[0]?.deviceId ?? null;
  }, [referenceDeviceId, compareSlots]);

  const referenceDevice = activeReferenceId ? deviceById.get(activeReferenceId) ?? null : null;

  const filteredBrandsForExtraStep = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    if (!q) return availableBrands;
    return availableBrands.filter((b) => b.brand.toLowerCase().includes(q));
  }, [availableBrands, brandSearch]);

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
    if (answers.era !== 'any') {
      chips.push({
        key: 'era',
        label: answers.era === 'recent' ? mf.questions.era.recent : mf.questions.era.allEras,
        questionId: 'era',
      });
    }
    if (answers.preferredBrands.length > 0) {
      chips.push({
        key: 'brands',
        label:
          answers.preferredBrands.length <= 2
            ? answers.preferredBrands.join(', ')
            : `${answers.preferredBrands[0]} +${answers.preferredBrands.length - 1}`,
        questionId: 'extra',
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
  }, [answers, mf, lang]);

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
      case 'shape':
        return {
          id: 'shape',
          title: mf.questions.shape.title,
          hint: null as string | null,
          value: answers.shape,
          options: [
            { value: 'symmetrical' as ShapePref, label: mf.questions.shape.symmetrical },
            { value: 'ergonomic' as ShapePref, label: mf.questions.shape.ergonomic },
            { value: 'any' as ShapePref, label: mf.questions.shape.any },
          ],
          onSelect: (val: string) => commitAndAdvance({ ...answers, shape: val as ShapePref }),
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
      case 'era':
        return {
          id: 'era',
          title: mf.questions.era.title,
          hint: null as string | null,
          value: answers.era,
          options: [
            { value: 'recent' as EraPref, label: mf.questions.era.recent },
            { value: 'all_eras' as EraPref, label: mf.questions.era.allEras },
            { value: 'any' as EraPref, label: mf.questions.era.any },
          ],
          onSelect: (val: string) => commitAndAdvance({ ...answers, era: val as EraPref }),
        };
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
              <p className="mt-2.5 text-[13px] sm:text-sm text-[#A1A1AA] leading-relaxed max-w-2xl">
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
          {status === 'loading' ? (
            <div
              data-testid="finder-loading"
              className="border border-white/[0.08] bg-[#141417] px-6 py-16 text-center"
            >
              <div className="inline-block w-6 h-6 border-2 border-[#FF5500]/30 border-t-[#FF5500] animate-spin" />
              <p className="mt-4 text-xs font-medium text-[#A1A1AA]">{mf.loadingText}</p>
            </div>
          ) : status === 'error' ? (
            <div
              data-testid="finder-error"
              className="border border-white/[0.1] bg-[#141417] px-6 py-14 text-center"
            >
              <h2 className="text-base font-semibold text-[#F4F4F6]">{mf.errorTitle}</h2>
              <p className="mt-1.5 text-xs sm:text-sm text-[#A1A1AA]">{mf.errorDescription}</p>
              <button
                type="button"
                onClick={() => setFetchNonce((n) => n + 1)}
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{mf.retryBtn}</span>
              </button>
            </div>
          ) : phase === 'landing' ? (
            /* ========================= MODE SELECTION LANDING PHASE ========================= */
            <div
              data-testid="finder-landing-phase"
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
                        <p className="mt-2 text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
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

              {/* Right: Authentic 1 mm = 3.2 px Overlay Visual Using Real Catalog Mouse Photos */}
              <div className="lg:col-span-6 border border-white/[0.08] bg-[#141417] overflow-hidden">
                <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
                <div className="p-5 sm:p-6 bg-[#0B0B0D]">
                  <div
                    data-testid="finder-landing-realscale-visual"
                    className="relative w-full max-w-[420px] mx-auto aspect-square bg-[#0D0D10] border border-white/[0.08] overflow-hidden select-none"
                  >
                    {/* Subtle radial spotlight so dark mice stand out clearly */}
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={DARK_MOUSE_SPOTLIGHT_STYLE}
                      aria-hidden="true"
                    />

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

                    {/* Real top-down mouse images at exact native 1 mm = 3.2 px ratio */}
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
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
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
            </div>
          ) : phase === 'questions' ? (
            /* ========================= QUESTIONNAIRE PHASE (5 / 10 / 16 STEPS) ========================= */
            <div data-testid="finder-questions-phase" className="max-w-[820px] mx-auto space-y-5">
              {/* Progress Bar + Real-time Match Count + Mode Switch + Skip */}
              <div className="border border-white/[0.08] bg-[#141417] p-4 sm:p-5 space-y-3">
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
                        <div>
                          <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6]">
                            {currentSingleQuestion.title}
                          </h2>
                          {currentSingleQuestion.hint && (
                            <p
                              data-testid="finder-handsize-measure-hint"
                              className="mt-1.5 text-xs font-medium text-[#A1A1AA]"
                            >
                              {currentSingleQuestion.hint}
                            </p>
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
                                  className={`text-sm font-medium leading-snug ${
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
                    ) : (
                      /* Final Deep Step (Extra Optional Refinements): Brands, Size Classes, Support Mode */
                      <motion.div
                        key="step-extra"
                        data-testid="finder-step-extra"
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -10 }}
                        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                        className="space-y-6"
                      >
                        <h2 className="text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#F4F4F6]">
                          {mf.questions.extra.title}
                        </h2>

                        {/* 1. Preferred Brands (Multi-select) */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#A1A1AA]">
                              {mf.questions.extra.brandsLabel}
                            </span>
                            {answers.preferredBrands.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAnswers((prev) => ({ ...prev, preferredBrands: [] }))
                                }
                                className="text-xs text-[#FF5500] hover:underline underline-offset-4 cursor-pointer"
                              >
                                {mf.questions.extra.brandsClear} ({answers.preferredBrands.length})
                              </button>
                            )}
                          </div>

                          <div className="relative max-w-xs">
                            <Search
                              className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                              strokeWidth={1.75}
                            />
                            <input
                              type="text"
                              value={brandSearch}
                              onChange={(e) => setBrandSearch(e.target.value)}
                              placeholder={mf.questions.extra.brandsSearchPlaceholder}
                              className="w-full h-8 pl-8 pr-3 bg-[#0E0E11] border border-white/[0.1] focus:border-[#FF5500] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none"
                            />
                          </div>

                          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto subtle-scrollbar pr-1">
                            {filteredBrandsForExtraStep.map(({ brand, count }) => {
                              const active = answers.preferredBrands.includes(brand);
                              return (
                                <button
                                  key={brand}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    setAnswers((prev) => ({
                                      ...prev,
                                      preferredBrands: active
                                        ? prev.preferredBrands.filter((b) => b !== brand)
                                        : [...prev.preferredBrands, brand],
                                    }))
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border transition-colors cursor-pointer ${
                                    active
                                      ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                      : 'border-white/[0.08] bg-[#0E0E11] text-[#D4D4D8] hover:border-white/25'
                                  }`}
                                >
                                  <span>{brand}</span>
                                  <span className="text-[11px] font-medium opacity-70 tabular-nums">
                                    {count}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* 2. Objective Size Classes (XS / S / M / L) */}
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
                                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                                    active
                                      ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                      : 'border-white/[0.1] bg-[#0E0E11] text-[#D4D4D8] hover:border-white/25'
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

                        {/* 3. MOUSE DECK Support Mode */}
                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold text-[#A1A1AA]">
                            {mf.questions.extra.supportLabel}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {(
                              [
                                { value: 'all' as SupportPref, label: mf.questions.extra.supportAll },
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
                                  className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                                    active
                                      ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold'
                                      : 'border-white/[0.1] bg-[#0E0E11] text-[#D4D4D8] hover:border-white/25'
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
                      className="inline-flex items-center gap-2 px-4 py-2 border border-white/[0.12] hover:border-white/30 text-xs font-medium text-[#D4D4D8] hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{mf.prevStep}</span>
                    </button>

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
            </div>
          ) : (
            /* ========================= RESULTS & COMPARE PHASE ========================= */
            <div data-testid="finder-results-phase" className="space-y-8">
              {/* Top Controls Bar: Mode Switcher + Quick Criteria Summary */}
              <div className="border border-white/[0.08] bg-[#141417] p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {/* 2 Result Display Modes */}
                  <div
                    role="tablist"
                    className="inline-flex border border-white/[0.12] bg-[#0B0B0D] p-1 self-start"
                  >
                    <button
                      type="button"
                      role="tab"
                      data-testid="finder-mode-best"
                      aria-selected={resultMode === 'best'}
                      onClick={() => setResultMode('best')}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        resultMode === 'best'
                          ? 'bg-[#FF5500] text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <Target className="w-3.5 h-3.5" strokeWidth={1.85} />
                      <span>{mf.results.modeBestMatch}</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      data-testid="finder-mode-compare"
                      aria-selected={resultMode === 'compare'}
                      onClick={() => setResultMode('compare')}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        resultMode === 'compare'
                          ? 'bg-[#FF5500] text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" strokeWidth={1.85} />
                      <span>{mf.results.modeCompare}</span>
                    </button>
                  </div>

                  {/* Page Indicator & Mandatory Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium tabular-nums text-[#A1A1AA] mr-1">
                      {mf.results.pageIndicator(safePage + 1, totalPages)}
                    </span>
                    <button
                      type="button"
                      data-testid="finder-action-more"
                      onClick={handleMoreCandidates}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#FF5500]/60 bg-[#FF5500]/10 hover:bg-[#FF5500]/20 text-[#FF5500] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{mf.results.actionMoreCandidates}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="finder-action-edit"
                      onClick={() => handleEditConditions()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/[0.12] hover:border-white/30 bg-[#0E0E11] text-[#E4E4E7] hover:text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{mf.results.actionEditConditions}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="finder-action-restart"
                      onClick={handleRestart}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/[0.1] hover:border-white/25 text-[#A1A1AA] hover:text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{mf.results.actionRestart}</span>
                    </button>
                  </div>
                </div>

                {/* Active Criteria Quick-Jump Strip */}
                {activeSummaryChips.length > 0 && (
                  <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-[#A1A1AA] mr-1">
                      {mf.results.quickSummaryLabel}:
                    </span>
                    {activeSummaryChips.map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => handleEditConditions(chip.questionId)}
                        className="px-2 py-0.5 border border-white/[0.09] hover:border-[#FF5500]/60 bg-[#0E0E11] text-[11px] text-[#D4D4D8] hover:text-[#FF5500] transition-colors cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Zero-Result Graceful Fallback Notice */}
              {evaluation.strictMatchCount === 0 && evaluation.relaxedConstraints.length > 0 && (
                <div
                  data-testid="finder-relaxed-banner"
                  className="border border-[#FF5500]/45 bg-[#FF5500]/[0.07] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-3.5"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-[#FF5500] shrink-0 mt-0.5"
                    strokeWidth={1.85}
                  />
                  <div className="space-y-2 min-w-0">
                    <div className="text-xs sm:text-[13px] font-semibold text-[#F4F4F6]">
                      {mf.results.relaxedBannerTitle}
                    </div>
                    <p className="text-xs text-[#C4C4CC] leading-relaxed">
                      {mf.results.relaxedBannerDesc}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {evaluation.relaxedConstraints.map((key) => (
                        <span
                          key={key}
                          className="px-2 py-0.5 border border-[#FF5500]/55 bg-[#0B0B0D]/80 text-xs font-medium text-[#FF5500]"
                        >
                          {mf.results.relaxedConstraintLabels[key]}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ======================= MODE 1: BEST MATCH VIEW ======================= */}
              {resultMode === 'best' && primaryCandidate && (
                <motion.div
                  key={`best-${primaryCandidate.device.id}`}
                  data-testid="finder-best-match-card"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="border border-white/[0.1] bg-[#141417] overflow-hidden"
                >
                  <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
                  <div className="grid grid-cols-1 lg:grid-cols-12">
                    {/* Left Visual Stage with subtle spotlight for dark mice */}
                    <div className="lg:col-span-5 relative bg-[#0D0D10] border-b lg:border-b-0 lg:border-r border-white/[0.08] p-6 sm:p-8 flex flex-col items-center justify-center min-h-[340px] sm:min-h-[400px]">
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={DARK_MOUSE_SPOTLIGHT_STYLE}
                        aria-hidden="true"
                      />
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
                        <span className="px-2.5 py-1 bg-[#FF5500] text-white text-[11px] font-bold tracking-[0.08em]">
                          {safePage === 0
                            ? mf.results.topPickBadge
                            : mf.results.candidateRank(safePage * CANDIDATES_PER_PAGE + 1)}
                        </span>

                        {primaryCandidate.score !== null ? (
                          <div
                            data-testid="finder-best-match-score"
                            className="flex items-baseline gap-1.5"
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
                            className="text-[11px] font-medium text-[#8E8E96] text-right max-w-[200px] leading-snug"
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

                        {/* Reason Tags */}
                        {primaryCandidate.reasonKeys.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {primaryCandidate.reasonKeys.map((rk) => (
                              <span
                                key={rk}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#FF5500]/40 bg-[#FF5500]/[0.08] text-xs font-medium text-[#F4F4F6]"
                              >
                                <Check className="w-3 h-3 text-[#FF5500]" strokeWidth={2.5} />
                                <span>{mf.results.reasonTags[rk]}</span>
                              </span>
                            ))}
                          </div>
                        )}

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
              )}

              {/* ========== MODE 2: MULTI-CANDIDATE + 3.2 px/mm REAL-SCALE OVERLAY ========== */}
              {resultMode === 'compare' && (
                <div data-testid="finder-compare-section" className="space-y-6">
                  {/* Real-Scale Silhouette Overlay Studio */}
                  <div className="border border-white/[0.1] bg-[#141417] overflow-hidden">
                    <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />

                    {/* Overlay Header & Controls */}
                    <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <h2 className="text-sm sm:text-base font-bold text-[#F4F4F6]">
                            {mf.results.compareTitle}
                          </h2>
                          <span className="text-xs font-medium tabular-nums text-[#A1A1AA]">
                            {mf.results.compareScaleBadge}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#A1A1AA]">{mf.results.compareHint}</p>
                      </div>

                      {/* Alignment Mode + Show All Original Toggle */}
                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <button
                          type="button"
                          data-testid="finder-toggle-all-original"
                          aria-pressed={showAllOriginal}
                          onClick={() => setShowAllOriginal((prev) => !prev)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold border transition-colors cursor-pointer ${
                            showAllOriginal
                              ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500]'
                              : 'border-white/[0.12] bg-[#0B0B0D] text-[#A1A1AA] hover:text-white hover:border-white/30'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>{mf.results.showAllOriginal}</span>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-[#A1A1AA]">
                            {mf.results.alignLabel}:
                          </span>
                          <div className="inline-flex border border-white/[0.12] bg-[#0B0B0D] p-0.5">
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
                                className={`px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                                  alignMode === a.id
                                    ? 'bg-[#FF5500] text-white font-semibold'
                                    : 'text-[#A1A1AA] hover:text-white'
                                }`}
                              >
                                {a.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Overlay Canvas + Per-Mouse Layer Controls */}
                    <div className="grid grid-cols-1 lg:grid-cols-12">
                      {/* Left: True 1mm = 3.2px Square Canvas (512x512 coordinate space) */}
                      <div className="lg:col-span-6 p-5 sm:p-6 bg-[#0B0B0D] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col items-center justify-center">
                        <div
                          data-testid="finder-overlay-stage"
                          className="relative w-full max-w-[430px] aspect-square bg-[#0D0D10] border border-white/[0.1] overflow-hidden select-none"
                        >
                          {/* Subtle radial spotlight behind dark mouse photos */}
                          <div
                            className="pointer-events-none absolute inset-0"
                            style={DARK_MOUSE_SPOTLIGHT_STYLE}
                            aria-hidden="true"
                          />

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

                          {/* Overlaid True-Scale Transparent Mouse Images (1mm = 3.2px on 512x512 canvas) */}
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
                            const isFront = frontSlotId === slot.deviceId;
                            const useOriginalAppearance = showAllOriginal || isFront;
                            const tintPreset = getTintPreset(slot.tint);
                            const imgFailed = failedImages[dev.id];

                            return (
                              <div
                                key={slot.deviceId}
                                data-testid={`finder-overlay-layer-${slot.deviceId}`}
                                className="pointer-events-none absolute inset-0 flex items-center justify-center transition-transform duration-200 ease-out"
                                style={{
                                  transform: `translateY(${translateYPct}%)`,
                                  opacity: slot.opacity,
                                  zIndex: isFront ? 25 : 10 + idx,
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
                                      filter: useOriginalAppearance ? 'none' : tintPreset.filter,
                                    }}
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <TopDownMouseSilhouette
                                    online={true}
                                    size="normal"
                                    tintHex={useOriginalAppearance ? undefined : tintPreset.hex}
                                  />
                                )}
                              </div>
                            );
                          })}

                          <div className="pointer-events-none absolute bottom-3 left-3 z-30 flex items-center gap-2">
                            <span
                              className="inline-block h-[2px] bg-[#FF5500]"
                              style={{ width: '20px' }}
                              aria-hidden="true"
                            />
                            <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                              1 grid = 10 mm (3.2 px/mm)
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Layer Controls + Diff Table + Borderless Add Any Model Link */}
                      <div className="lg:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-5">
                        <div className="space-y-3.5">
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

                          {compareSlots.length === 0 ? (
                            <div className="border border-dashed border-white/[0.12] bg-[#0E0E11] px-4 py-8 text-center text-xs text-[#8E8E96]">
                              {mf.results.compareSelectHint}
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {compareSlots.map((slot) => {
                                const dev = deviceById.get(slot.deviceId);
                                if (!dev) return null;
                                const isBase = dev.id === activeReferenceId;
                                const isFront = dev.id === frontSlotId;
                                const tintPreset = getTintPreset(slot.tint);

                                return (
                                  <div
                                    key={slot.deviceId}
                                    data-testid={`finder-compare-slot-${slot.deviceId}`}
                                    className={`border p-3.5 space-y-3 transition-colors ${
                                      isBase
                                        ? 'border-[#FF5500]/55 bg-[#111114]'
                                        : 'border-white/[0.09] bg-[#0E0E11]'
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="flex items-start gap-2.5 min-w-0">
                                        <span
                                          className="mt-1 w-2.5 h-2.5 shrink-0 border border-white/25"
                                          style={{
                                            backgroundColor:
                                              showAllOriginal || isFront
                                                ? '#E4E4E7'
                                                : tintPreset.hex,
                                          }}
                                          aria-hidden="true"
                                        />
                                        <div className="min-w-0">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedSpecsDevice(dev)}
                                            className="text-left text-xs sm:text-[13px] font-semibold text-[#F4F4F6] hover:text-[#FF5500] transition-colors truncate block max-w-full cursor-pointer"
                                            title={dev.displayName}
                                          >
                                            {dev.displayName}
                                          </button>
                                          <div className="mt-0.5 text-[11px] font-medium text-[#A1A1AA] tabular-nums">
                                            {dev.brand} · {formatDimensionsWithClass(dev, lang)} ·{' '}
                                            {dev.weightGrams ? `${dev.weightGrams} g` : '—'}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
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

                                    {/* Layer Role Actions: Bring to Front (Actual) + Diff Baseline */}
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
                                      <button
                                        type="button"
                                        data-testid={`finder-front-slot-${slot.deviceId}`}
                                        aria-pressed={isFront}
                                        onClick={() => handleToggleFrontActual(dev.id)}
                                        className={`inline-flex items-center gap-1 font-medium transition-colors cursor-pointer ${
                                          isFront
                                            ? 'text-[#FF5500] font-semibold'
                                            : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                                        }`}
                                      >
                                        <ArrowUpToLine className="w-3 h-3" strokeWidth={2} />
                                        <span>
                                          {isFront
                                            ? mf.results.frontActualActive
                                            : mf.results.bringToFrontActual}
                                        </span>
                                      </button>

                                      <span className="text-white/15 select-none" aria-hidden="true">
                                        /
                                      </span>

                                      {isBase ? (
                                        <span className="font-semibold text-[#FF5500]">
                                          {mf.results.referenceBadge}
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setReferenceDeviceId(dev.id)}
                                          className="font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                                        >
                                          {mf.results.setAsReference}
                                        </button>
                                      )}
                                    </div>

                                    {/* Tint Swatches + Opacity Slider */}
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] font-medium text-[#A1A1AA] mr-0.5">
                                          {mf.results.tintLabel}
                                        </span>
                                        {TINT_PRESETS.map((preset) => {
                                          const active =
                                            !showAllOriginal && !isFront && slot.tint === preset.id;
                                          return (
                                            <button
                                              key={preset.id}
                                              type="button"
                                              title={
                                                preset.id === 'natural'
                                                  ? mf.results.tintNatural
                                                  : preset.id
                                              }
                                              onClick={() => {
                                                if (showAllOriginal) setShowAllOriginal(false);
                                                if (isFront) setFrontSlotId(null);
                                                setCompareSlots((prev) =>
                                                  prev.map((s) =>
                                                    s.deviceId === slot.deviceId
                                                      ? { ...s, tint: preset.id }
                                                      : s
                                                  )
                                                );
                                              }}
                                              className={`w-4 h-4 border transition-transform cursor-pointer ${
                                                active
                                                  ? 'border-white scale-110'
                                                  : 'border-white/25 opacity-70 hover:opacity-100'
                                              }`}
                                              style={{
                                                background:
                                                  preset.id === 'natural'
                                                    ? 'linear-gradient(135deg, #F4F4F6 50%, #3F3F46 50%)'
                                                    : preset.hex,
                                              }}
                                            />
                                          );
                                        })}
                                      </div>

                                      <div className="flex items-center gap-2 min-w-[140px] flex-1 max-w-[200px]">
                                        <span className="text-[11px] font-medium text-[#A1A1AA] shrink-0">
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
                                        <span className="text-[11px] font-semibold tabular-nums text-[#E4E4E7] w-9 text-right shrink-0">
                                          {Math.round(slot.opacity * 100)}%
                                        </span>
                                      </div>
                                    </div>

                                    {/* Physical Delta Readout vs Diff Baseline */}
                                    {referenceDevice && (
                                      <div className="pt-2.5 border-t border-white/[0.06] grid grid-cols-4 gap-2 text-xs tabular-nums">
                                        <div>
                                          <div className="text-[11px] font-medium text-[#A1A1AA]">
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
                                          <div className="text-[11px] font-medium text-[#A1A1AA]">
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
                                          <div className="text-[11px] font-medium text-[#A1A1AA]">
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
                                          <div className="text-[11px] font-medium text-[#A1A1AA]">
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
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {compareSlots.length >= MAX_COMPARE_SLOTS && (
                          <p className="text-[11px] text-[#71717A]">
                            {mf.results.compareMaxReached}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Multi-Candidate Side-by-Side Comparison Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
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
                              className="relative h-44 px-4 flex items-center justify-center cursor-pointer group overflow-hidden"
                            >
                              <div
                                className="pointer-events-none absolute inset-0"
                                style={DARK_MOUSE_SPOTLIGHT_STYLE}
                                aria-hidden="true"
                              />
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

                              <dl className="space-y-1.5 text-xs border-t border-white/[0.06] pt-2.5">
                                <div className="flex items-baseline justify-between gap-2">
                                  <dt className="font-medium text-[#A1A1AA]">
                                    {mf.results.specWeight}
                                  </dt>
                                  <dd className="font-semibold tabular-nums text-[#F4F4F6]">
                                    {cand.device.weightGrams ? `${cand.device.weightGrams} g` : '—'}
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
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                inCompare
                                  ? 'border-[#FF5500] bg-[#FF5500]/18 text-[#FF5500]'
                                  : 'border-white/[0.12] hover:border-[#FF5500]/60 text-[#E4E4E7] hover:text-white'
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
                              className="px-2.5 py-1.5 border border-white/[0.1] hover:border-white/30 text-[11px] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                            >
                              SPEC
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}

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
                    <p className="mt-1 text-xs text-[#8E8E96]">{mf.results.subSectionDesc}</p>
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
                          className="relative w-20 h-20 bg-[#0D0D10] border border-white/[0.06] flex items-center justify-center shrink-0 cursor-pointer overflow-hidden"
                        >
                          <div
                            className="pointer-events-none absolute inset-0"
                            style={DARK_MOUSE_SPOTLIGHT_STYLE}
                            aria-hidden="true"
                          />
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

              {/* Bottom Mandatory Action Bar */}
              <div className="pt-6 border-t border-white/[0.08] flex flex-wrap items-center justify-center gap-3">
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
                  className="inline-flex items-center gap-2 px-5 py-2.5 border border-white/[0.16] hover:border-white/35 bg-[#141417] text-[#F4F4F6] text-xs sm:text-[13px] font-medium transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{mf.results.actionEditConditions}</span>
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex items-center gap-2 px-5 py-2.5 border border-white/[0.1] hover:border-white/25 text-[#A1A1AA] hover:text-white text-xs sm:text-[13px] font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{mf.results.actionRestart}</span>
                </button>
              </div>
            </div>
          )}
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
                          <div className="relative w-10 h-10 bg-[#0B0B0D] border border-white/[0.06] flex items-center justify-center shrink-0 overflow-hidden">
                            <div
                              className="pointer-events-none absolute inset-0"
                              style={DARK_MOUSE_SPOTLIGHT_STYLE}
                              aria-hidden="true"
                            />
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
