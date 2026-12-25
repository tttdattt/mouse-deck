import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Search,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL } from '../constants/links';
import { WebSiteHeader } from './WebSiteHeader';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import { formatShapeSize } from './HardwareSpecsView';
import { mouseApi } from '../services/mouseApi';
import {
  ColorPresetItem,
  ModelEditionPreset,
  SupportedDeviceCatalogItem,
} from '../types/mouse';
import {
  DeviceEditionItem,
  SupportedDeviceItem,
  catalogItemToSupportedDevice,
  expandDevicesWithEditions,
  extractConnectivityModes,
  normalizeFlatPresetsMap,
} from '../utils/expandDevices';

export interface WebComparePageProps {
  mode?: 'web' | 'app';
  initialModelIds?: string[];
  onBackToHome?: () => void;
  onBack?: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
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

interface CompareSlot {
  uid: string;
  deviceId: string;
  editionId: string | null;
  colorId: string | null;
  visible: boolean;
  renderMode: 'original' | 'tint';
  tintColor: string;
  opacity: number;
}

interface TrueScaleCalibration {
  cssPxPerMm: number;
  mode: 'auto' | 'manual_iphone' | 'manual_mouse';
  resolutionW: number;
  resolutionH: number;
  diagonalInches: number;
  dpr: number;
  referenceLabel?: string;
  updatedAt: number;
}

const MAX_COMPARE_SLOTS = 6;
const QUICK_PICK_COUNT = 6;
const DEVICES_API_URL = '/api/devices';
const TRUE_SCALE_STORAGE_KEY = 'mouse_deck_true_scale_calibration_v1';

// Every MOUSE DECK top-down transparent PNG is rendered at exact 1 mm = 3.2 px on 512x512 (= 160mm x 160mm).
const CANVAS_MM = 160;
const STAGE_WIDTH_MM = 108;
const STAGE_HEIGHT_MM = 152;
const PCT_PER_MM = (3.2 / 512) * 100; // 0.625% per mm
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const SLOT_TINT_PRESETS: Array<{ hex: string; nameJa: string; nameEn: string }> = [
  { hex: '#FF5500', nameJa: 'オレンジ', nameEn: 'Orange' },
  { hex: '#38BDF8', nameJa: 'シアン', nameEn: 'Cyan' },
  { hex: '#A855F7', nameJa: 'パープル', nameEn: 'Purple' },
  { hex: '#22C55E', nameJa: 'グリーン', nameEn: 'Green' },
  { hex: '#FACC15', nameJa: 'イエロー', nameEn: 'Yellow' },
  { hex: '#F43F5E', nameJa: 'ローズ', nameEn: 'Rose' },
];

const RESOLUTION_PRESETS: Array<{ label: string; w: number; h: number }> = [
  { label: 'FHD (1920 × 1080)', w: 1920, h: 1080 },
  { label: 'WQHD (2560 × 1440)', w: 2560, h: 1440 },
  { label: '4K (3840 × 2160)', w: 3840, h: 2160 },
  { label: 'WQXGA (2560 × 1600)', w: 2560, h: 1600 },
  { label: 'UWQHD (3440 × 1440)', w: 3440, h: 1440 },
];

const INCH_PRESETS: number[] = [13.3, 14, 15.6, 16, 24, 24.5, 27, 32, 34];

const IPHONE_CALIBRATION_MODELS: Array<{
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}> = [
  { id: 'iphone16', label: 'iPhone 16 / 15', widthMm: 71.6, heightMm: 147.6 },
  { id: 'iphone16pro', label: 'iPhone 16 Pro', widthMm: 71.5, heightMm: 149.6 },
  { id: 'iphone16promax', label: 'iPhone 16 Pro Max', widthMm: 77.6, heightMm: 163.0 },
  { id: 'iphone15pro', label: 'iPhone 15 Pro', widthMm: 70.6, heightMm: 146.6 },
  { id: 'iphonese3', label: 'iPhone SE (2nd/3rd)', widthMm: 67.3, heightMm: 138.4 },
];

// Recognizable mainstream flagship mouse patterns for quick-add candidates
const FLAGSHIP_QUICK_PATTERNS: RegExp[] = [
  /viper\s*v3\s*pro/i,
  /g\s*pro\s*x\s*superlight\s*2(?!\s*dex)/i,
  /superlight\s*2\s*dex/i,
  /deathadder\s*v3\s*pro/i,
  /maya\s*x/i,
  /x2\s*(?:v2|v3|crazylight)/i,
  /op1\s*8k|op1we/i,
  /ec2[-\s]*(?:cw|dw)/i,
  /beast\s*x/i,
  /sora\s*v2/i,
  /ultralightx|ulx/i,
  /vaxee\s*xe|np-01s/i,
  /scyrox\s*v8/i,
  /hitscan\s*hyperlight/i,
  /xm2/i,
  /atlantis/i,
  /g305|g304/i,
  /viper\s*mini/i,
];

function computeCssPxPerMm(resW: number, resH: number, diagonalInches: number, dpr: number): number {
  if (resW <= 0 || resH <= 0 || diagonalInches <= 0 || dpr <= 0) return 3.78;
  const physicalPpi = Math.hypot(resW, resH) / diagonalInches;
  const cssPxPerMm = physicalPpi / (25.4 * dpr);
  return Math.max(1.2, Math.min(12, cssPxPerMm));
}

function loadSavedCalibration(): TrueScaleCalibration | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TRUE_SCALE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrueScaleCalibration>;
    if (
      typeof parsed.cssPxPerMm === 'number' &&
      Number.isFinite(parsed.cssPxPerMm) &&
      parsed.cssPxPerMm >= 1.2 &&
      parsed.cssPxPerMm <= 12
    ) {
      return {
        cssPxPerMm: parsed.cssPxPerMm,
        mode:
          parsed.mode === 'manual_iphone' || parsed.mode === 'manual_mouse'
            ? parsed.mode
            : 'auto',
        resolutionW: typeof parsed.resolutionW === 'number' ? parsed.resolutionW : 2560,
        resolutionH: typeof parsed.resolutionH === 'number' ? parsed.resolutionH : 1440,
        diagonalInches: typeof parsed.diagonalInches === 'number' ? parsed.diagonalInches : 27,
        dpr: typeof parsed.dpr === 'number' ? parsed.dpr : window.devicePixelRatio || 1,
        referenceLabel: parsed.referenceLabel,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveCalibration(cal: TrueScaleCalibration): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TRUE_SCALE_STORAGE_KEY, JSON.stringify(cal));
  } catch {
    // ignore storage quota errors
  }
}

function parseModelsFromUrlSearch(search: string): string[] {
  const params = new URLSearchParams(search);
  const raw = params.get('models');
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_COMPARE_SLOTS);
}

function getSlotDefaultImage(dev: SupportedDeviceItem): {
  editionId: string | null;
  colorId: string | null;
} {
  const editions = dev.editions ?? [];
  if (editions.length > 0) {
    const std = editions.find((ed) => !ed.isCollab) ?? editions[0];
    return {
      editionId: std.id,
      colorId: std.colors[0]?.id ?? null,
    };
  }
  const variations = dev.variations ?? [];
  if (variations.length > 0) {
    return {
      editionId: null,
      colorId: variations[0].id,
    };
  }
  return { editionId: null, colorId: null };
}

function resolveSlotImageUrl(dev: SupportedDeviceItem, slot: CompareSlot): string | null {
  const editions = dev.editions ?? [];
  if (editions.length > 0) {
    const activeEd = editions.find((ed) => ed.id === slot.editionId) ?? editions[0];
    const activeColor =
      activeEd.colors.find((c) => c.id === slot.colorId) ?? activeEd.colors[0];
    if (activeColor?.imageUrl) return activeColor.imageUrl;
  }
  const variations = dev.variations ?? [];
  if (variations.length > 0 && slot.colorId) {
    const activeVar = variations.find((v) => v.id === slot.colorId);
    if (activeVar?.imageUrl) return activeVar.imageUrl;
  }
  return dev.imageUrl ?? null;
}

function pickRandomFlagships(
  devices: SupportedDeviceItem[],
  excludeIds: Set<string>,
  count: number
): SupportedDeviceItem[] {
  const withImage = devices.filter(
    (d) => Boolean(d.imageUrl) && Boolean(d.dimensionsMm?.length) && !excludeIds.has(d.id)
  );
  const pool = withImage.length >= count ? withImage : devices.filter((d) => !excludeIds.has(d.id));

  const flagshipMatches: SupportedDeviceItem[] = [];
  const usedBrands = new Set<string>();
  const matchedIds = new Set<string>();

  for (const rx of FLAGSHIP_QUICK_PATTERNS) {
    const match = pool.find(
      (d) => !matchedIds.has(d.id) && rx.test(`${d.brand} ${d.displayName}`)
    );
    if (match) {
      flagshipMatches.push(match);
      matchedIds.add(match.id);
    }
  }

  // Shuffle flagship pool (Fisher-Yates)
  const shuffled = [...flagshipMatches];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const picked: SupportedDeviceItem[] = [];
  for (const d of shuffled) {
    if (picked.length >= count) break;
    if (!usedBrands.has(d.brand) || shuffled.length <= count) {
      picked.push(d);
      usedBrands.add(d.brand);
    }
  }
  for (const d of shuffled) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.id === d.id)) {
      picked.push(d);
    }
  }
  if (picked.length < count) {
    const fallback = pool.filter((d) => !picked.some((p) => p.id === d.id));
    for (let i = fallback.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [fallback[i], fallback[j]] = [fallback[j], fallback[i]];
    }
    picked.push(...fallback.slice(0, count - picked.length));
  }
  return picked;
}

function formatHzCompact(hz: number | null | undefined): string {
  if (typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return '—';
  if (hz >= 1000 && hz % 1000 === 0) return `${hz / 1000}K`;
  if (hz >= 1000) return `${Number((hz / 1000).toFixed(1))}K`;
  return `${Math.round(hz)}Hz`;
}

function hasLeadingBrand(brand: string | null | undefined, displayName: string): boolean {
  const b = brand?.trim().toLowerCase() ?? '';
  const n = displayName.trim().toLowerCase();
  if (!b || !n) return false;
  return n === b || n.startsWith(`${b} `) || n.startsWith(`${b}-`) || n.startsWith(`${b}/`);
}

function formatDeltaMmAxis(val: number | null | undefined, base: number | null | undefined): string | null {
  if (typeof val !== 'number' || typeof base !== 'number') return null;
  const diff = Number((val - base).toFixed(1));
  if (Math.abs(diff) < 0.05) return '0';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

function formatDeltaG(
  val: number | null | undefined,
  base: number | null | undefined,
  lang: Language
): string | null {
  if (typeof val !== 'number' || typeof base !== 'number') return null;
  const diff = Math.round(val - base);
  if (diff === 0) return lang === 'ja' ? '同じ' : 'Same';
  return diff > 0 ? `+${diff}g` : `${diff}g`;
}

function resolveSlotEditionColorLabel(dev: SupportedDeviceItem, slot: CompareSlot): string {
  const editions = dev.editions ?? [];
  if (editions.length > 0) {
    const activeEd = editions.find((ed) => ed.id === slot.editionId) ?? editions[0];
    const activeCol =
      activeEd.colors.find((c) => c.id === slot.colorId) ?? activeEd.colors[0] ?? null;
    if (activeEd.isCollab) {
      if (activeEd.colors.length >= 2 && activeCol) {
        return `${activeEd.label} / ${activeCol.label}`;
      }
      return activeEd.label;
    }
    if (activeCol) {
      if (editions.length >= 2) {
        return `${activeEd.label} / ${activeCol.label}`;
      }
      return activeCol.label;
    }
    return activeEd.label;
  }
  const variations = dev.variations ?? [];
  if (variations.length > 0) {
    const activeVar = variations.find((v) => v.id === slot.colorId) ?? variations[0];
    if (activeVar?.label) return activeVar.label;
  }
  return '—';
}

function formatCompareConnectivity(dev: SupportedDeviceItem, lang: Language): string {
  const modes = extractConnectivityModes(dev);
  const btVer = dev.bluetoothVersion?.trim();
  const labels = modes.map((m) =>
    m === 'wireless'
      ? lang === 'ja'
        ? '2.4GHz 無線'
        : '2.4GHz Wireless'
      : m === 'bluetooth'
        ? btVer
          ? `Bluetooth ${btVer}`
          : 'Bluetooth'
        : lang === 'ja'
          ? '有線'
          : 'Wired'
  );
  return labels.length > 0 ? labels.join(' / ') : '—';
}

function formatCompareDimensionsDelta(
  dev: SupportedDeviceItem,
  base: SupportedDeviceItem | null,
  lang: Language
): string | null {
  if (!dev.dimensionsMm || !base?.dimensionsMm) return null;
  const dL = formatDeltaMmAxis(dev.dimensionsMm.length, base.dimensionsMm.length);
  const dW = formatDeltaMmAxis(dev.dimensionsMm.width, base.dimensionsMm.width);
  const dH = formatDeltaMmAxis(dev.dimensionsMm.height, base.dimensionsMm.height);
  if (!dL || !dW || !dH) return null;
  if (dL === '0' && dW === '0' && dH === '0') {
    return lang === 'ja' ? '同じ' : 'Same';
  }
  return `${dL} / ${dW} / ${dH} mm`;
}

interface ActiveLayerDrag {
  uid: string;
  pointerId: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  x: number;
  y: number;
}

export const WebComparePage: React.FC<WebComparePageProps> = ({
  mode = 'web',
  initialModelIds,
  onBackToHome,
  onBack,
  onOpenDevices,
  onOpenFinder,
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

  const [webDevices, setWebDevices] = useState<SupportedDeviceItem[]>([]);
  const [webStatus, setWebStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadedColorPresets, setLoadedColorPresets] = useState<Record<string, ColorPresetItem[]>>({});
  const [loadedEditionPresets, setLoadedEditionPresets] = useState<
    Record<string, ModelEditionPreset[] | DeviceEditionItem[]>
  >({});

  // Compare Stage State
  const [slots, setSlots] = useState<CompareSlot[]>([]);
  const [alignMode, setAlignMode] = useState<AlignMode>('center');
  const [quickSeed, setQuickSeed] = useState<number>(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeLayerDrag, setActiveLayerDrag] = useState<ActiveLayerDrag | null>(null);
  const activeLayerDragRef = useRef<ActiveLayerDrag | null>(null);
  activeLayerDragRef.current = activeLayerDrag;
  const pendingLayerDragRef = useRef<{
    uid: string;
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null>(null);
  const layerCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const lastLayerSwapAtRef = useRef<number>(0);
  const initializedFromParamsRef = useRef<boolean>(false);

  // Add Model Search Modal
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [pickerQuery, setPickerQuery] = useState<string>('');
  const [pickerBrand, setPickerBrand] = useState<string>('ALL');
  const pickerInputRef = useRef<HTMLInputElement | null>(null);

  // 1:1 True-Size Calibration State
  const [calibration, setCalibration] = useState<TrueScaleCalibration | null>(() =>
    loadSavedCalibration()
  );
  const [isCalModalOpen, setIsCalModalOpen] = useState<boolean>(false);
  const [calTab, setCalTab] = useState<'auto' | 'manual'>('auto');
  const [manualSubMode, setManualSubMode] = useState<'iphone' | 'mouse'>('iphone');
  const [selectedIphoneId, setSelectedIphoneId] = useState<string>('iphone16');
  const [manualMouseId, setManualMouseId] = useState<string>('');
  const [manualMouseQuery, setManualMouseQuery] = useState<string>('');

  const detectedDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const detectedResW =
    typeof window !== 'undefined' ? Math.round(window.screen.width * detectedDpr) : 2560;
  const detectedResH =
    typeof window !== 'undefined' ? Math.round(window.screen.height * detectedDpr) : 1440;

  const [draftResW, setDraftResW] = useState<number>(() => calibration?.resolutionW ?? detectedResW);
  const [draftResH, setDraftResH] = useState<number>(() => calibration?.resolutionH ?? detectedResH);
  const [draftInches, setDraftInches] = useState<number>(() => calibration?.diagonalInches ?? 27);
  const [draftManualPxPerMm, setDraftManualPxPerMm] = useState<number>(
    () =>
      calibration?.cssPxPerMm ??
      computeCssPxPerMm(detectedResW, detectedResH, 27, detectedDpr)
  );

  // Fetch web catalog or app presets
  useEffect(() => {
    if (isAppMode) {
      let active = true;
      if (!externalColorPresetsMap || !externalEditionPresetsMap) {
        Promise.all([
          mouseApi.loadColorPresets().catch(() => ({})),
          mouseApi.loadEditionPresets().catch(() => ({})),
        ]).then(([colors, editions]) => {
          if (!active) return;
          setLoadedColorPresets(normalizeFlatPresetsMap(colors as Record<string, unknown>));
          setLoadedEditionPresets(
            editions as Record<string, ModelEditionPreset[] | DeviceEditionItem[]>
          );
        });
      }
      return () => {
        active = false;
      };
    }

    let cancelled = false;
    setWebStatus('loading');
    const loadWebDevices = async () => {
      try {
        const res = await fetch(DEVICES_API_URL, { headers: { Accept: 'application/json' } });
        let data: unknown = null;
        if (res.ok) {
          data = await res.json();
        } else {
          const fb = await fetch('/devices-fallback.json');
          if (fb.ok) data = await fb.json();
        }
        const rawList = Array.isArray(data)
          ? data
          : data && typeof data === 'object' && Array.isArray((data as { devices?: unknown }).devices)
            ? (data as { devices: SupportedDeviceItem[] }).devices
            : [];
        if (!cancelled) {
          setWebDevices(expandDevicesWithEditions(rawList as SupportedDeviceItem[]));
          setWebStatus('ready');
        }
      } catch {
        try {
          const fb = await fetch('/devices-fallback.json');
          if (fb.ok) {
            const data = await fb.json();
            const rawList = Array.isArray(data)
              ? data
              : Array.isArray(data?.devices)
                ? data.devices
                : [];
            if (!cancelled) {
              setWebDevices(expandDevicesWithEditions(rawList as SupportedDeviceItem[]));
              setWebStatus('ready');
              return;
            }
          }
        } catch {
          // ignore
        }
        if (!cancelled) setWebStatus('error');
      }
    };
    loadWebDevices();
    return () => {
      cancelled = true;
    };
  }, [isAppMode, externalColorPresetsMap, externalEditionPresetsMap]);

  const devices: SupportedDeviceItem[] = useMemo(() => {
    if (isAppMode) {
      const colorMap = externalColorPresetsMap ?? loadedColorPresets;
      const editionMap = externalEditionPresetsMap ?? loadedEditionPresets;
      return expandDevicesWithEditions(
        (appCatalogItems ?? []).map((item) =>
          catalogItemToSupportedDevice(item, colorMap, editionMap)
        )
      );
    }
    return webDevices;
  }, [
    isAppMode,
    appCatalogItems,
    externalColorPresetsMap,
    loadedColorPresets,
    externalEditionPresetsMap,
    loadedEditionPresets,
    webDevices,
  ]);

  const devicesById = useMemo(() => {
    const map = new Map<string, SupportedDeviceItem>();
    for (const d of devices) {
      map.set(d.id, d);
    }
    return map;
  }, [devices]);

  const status = isAppMode ? 'ready' : webStatus;

  const createSlotForDevice = useCallback(
    (dev: SupportedDeviceItem, indexForColor: number): CompareSlot => {
      const defaults = getSlotDefaultImage(dev);
      const preset = SLOT_TINT_PRESETS[indexForColor % SLOT_TINT_PRESETS.length];
      return {
        uid: `${dev.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        deviceId: dev.id,
        editionId: defaults.editionId,
        colorId: defaults.colorId,
        visible: true,
        renderMode: 'original',
        tintColor: preset.hex,
        opacity: 0.9,
      };
    },
    []
  );

  // Initialize from ?models= URL param or initialModelIds ONLY (otherwise empty start!)
  useEffect(() => {
    if (initializedFromParamsRef.current || devices.length === 0) return;
    initializedFromParamsRef.current = true;

    const requestedIds =
      initialModelIds && initialModelIds.length > 0
        ? initialModelIds
        : !isAppMode && typeof window !== 'undefined'
          ? parseModelsFromUrlSearch(window.location.search)
          : [];

    if (requestedIds.length > 0) {
      const resolved: CompareSlot[] = [];
      const seen = new Set<string>();
      for (const rawId of requestedIds) {
        if (resolved.length >= MAX_COMPARE_SLOTS) break;
        const dev = devicesById.get(rawId);
        if (dev && !seen.has(dev.id)) {
          seen.add(dev.id);
          resolved.push(createSlotForDevice(dev, resolved.length));
        }
      }
      if (resolved.length > 0) {
        setSlots(resolved);
      }
    }
  }, [devices, devicesById, initialModelIds, isAppMode, createSlotForDevice]);

  // Keep ?models= synced in Web URL
  useEffect(() => {
    if (isAppMode || typeof window === 'undefined' || !initializedFromParamsRef.current) return;
    const url = new URL(window.location.href);
    if (slots.length > 0) {
      url.searchParams.set(
        'models',
        slots.map((s) => s.deviceId).join(',')
      );
    } else {
      url.searchParams.delete('models');
    }
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [slots, isAppMode]);

  const selectedDeviceIds = useMemo(() => new Set(slots.map((s) => s.deviceId)), [slots]);

  // Quick-add recognizable flagship candidates
  const quickCandidates = useMemo(() => {
    if (devices.length === 0) return [];
    // quickSeed triggers re-shuffle intentionally
    void quickSeed;
    return pickRandomFlagships(devices, selectedDeviceIds, QUICK_PICK_COUNT);
  }, [devices, selectedDeviceIds, quickSeed]);

  const handleAddDevice = useCallback(
    (deviceId: string) => {
      const dev = devicesById.get(deviceId);
      if (!dev) return;
      setSlots((prev) => {
        if (prev.length >= MAX_COMPARE_SLOTS) return prev;
        if (prev.some((s) => s.deviceId === deviceId)) return prev;
        const usedColors = new Set(prev.map((s) => s.tintColor));
        const nextColorIdx = SLOT_TINT_PRESETS.findIndex((p) => !usedColors.has(p.hex));
        const slot = createSlotForDevice(dev, nextColorIdx >= 0 ? nextColorIdx : prev.length);
        return [...prev, slot];
      });
    },
    [devicesById, createSlotForDevice]
  );

  const handleRemoveSlot = useCallback((uid: string) => {
    setSlots((prev) => prev.filter((s) => s.uid !== uid));
  }, []);

  const handleUpdateSlot = useCallback((uid: string, patch: Partial<CompareSlot>) => {
    setSlots((prev) => prev.map((s) => (s.uid === uid ? { ...s, ...patch } : s)));
  }, []);

  const handleReorderSlot = useCallback((fromUid: string, toUid: string) => {
    if (fromUid === toUid) return;
    setSlots((prev) => {
      const fromIdx = prev.findIndex((s) => s.uid === fromUid);
      const toIdx = prev.findIndex((s) => s.uid === toUid);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleLayerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, uid: string) => {
      if (slots.length < 2) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, button, select, textarea, a, label')) return;

      const cardEl = layerCardRefs.current.get(uid);
      if (!cardEl) return;
      const rect = cardEl.getBoundingClientRect();

      pendingLayerDragRef.current = {
        uid,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        width: rect.width,
        height: rect.height,
      };
    },
    [slots.length]
  );

  // Smooth real-time pointer drag-and-drop across the 3x2 layers grid
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const active = activeLayerDragRef.current;
      const pending = pendingLayerDragRef.current;

      if (!active) {
        if (!pending || pending.pointerId !== e.pointerId) return;
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist < 5) return;

        const nextActive: ActiveLayerDrag = {
          uid: pending.uid,
          pointerId: pending.pointerId,
          offsetX: pending.offsetX,
          offsetY: pending.offsetY,
          width: pending.width,
          height: pending.height,
          x: e.clientX - pending.offsetX,
          y: e.clientY - pending.offsetY,
        };
        pendingLayerDragRef.current = null;
        activeLayerDragRef.current = nextActive;
        setActiveLayerDrag(nextActive);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
        return;
      }

      if (active.pointerId !== e.pointerId) return;

      const nextX = e.clientX - active.offsetX;
      const nextY = e.clientY - active.offsetY;
      setActiveLayerDrag((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));

      const now = performance.now();
      if (now - lastLayerSwapAtRef.current < 110) return;

      let hoveredUid: string | null = null;
      for (const [candidateUid, el] of layerCardRefs.current.entries()) {
        if (candidateUid === active.uid) continue;
        const rect = el.getBoundingClientRect();
        if (
          e.clientX >= rect.left + 4 &&
          e.clientX <= rect.right - 4 &&
          e.clientY >= rect.top + 4 &&
          e.clientY <= rect.bottom - 4
        ) {
          hoveredUid = candidateUid;
          break;
        }
      }

      if (hoveredUid) {
        lastLayerSwapAtRef.current = now;
        handleReorderSlot(active.uid, hoveredUid);
      }
    };

    const finishDrag = (e: PointerEvent) => {
      if (pendingLayerDragRef.current?.pointerId === e.pointerId) {
        pendingLayerDragRef.current = null;
      }
      if (activeLayerDragRef.current?.pointerId === e.pointerId) {
        activeLayerDragRef.current = null;
        setActiveLayerDrag(null);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [handleReorderSlot]);

  const autoComputedPxPerMm = useMemo(
    () => computeCssPxPerMm(draftResW, draftResH, draftInches, detectedDpr),
    [draftResW, draftResH, draftInches, detectedDpr]
  );

  const handleApplyAutoCalibration = useCallback(() => {
    const next: TrueScaleCalibration = {
      cssPxPerMm: autoComputedPxPerMm,
      mode: 'auto',
      resolutionW: draftResW,
      resolutionH: draftResH,
      diagonalInches: draftInches,
      dpr: detectedDpr,
      referenceLabel: `${draftInches}" · ${draftResW}×${draftResH}`,
      updatedAt: Date.now(),
    };
    setCalibration(next);
    setDraftManualPxPerMm(next.cssPxPerMm);
    saveCalibration(next);
    setIsCalModalOpen(false);
  }, [autoComputedPxPerMm, draftResW, draftResH, draftInches, detectedDpr]);

  const handleApplyManualCalibration = useCallback(() => {
    const label =
      manualSubMode === 'iphone'
        ? IPHONE_CALIBRATION_MODELS.find((m) => m.id === selectedIphoneId)?.label ?? 'iPhone'
        : devicesById.get(manualMouseId)?.displayName ?? (lang === 'ja' ? '手持ちマウス' : 'My Mouse');
    const next: TrueScaleCalibration = {
      cssPxPerMm: draftManualPxPerMm,
      mode: manualSubMode === 'iphone' ? 'manual_iphone' : 'manual_mouse',
      resolutionW: draftResW,
      resolutionH: draftResH,
      diagonalInches: draftInches,
      dpr: detectedDpr,
      referenceLabel: label,
      updatedAt: Date.now(),
    };
    setCalibration(next);
    saveCalibration(next);
    setIsCalModalOpen(false);
  }, [
    manualSubMode,
    selectedIphoneId,
    manualMouseId,
    devicesById,
    lang,
    draftManualPxPerMm,
    draftResW,
    draftResH,
    draftInches,
    detectedDpr,
  ]);

  // Modal keyboard escape
  useEffect(() => {
    if (!isPickerOpen && !isCalModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPickerOpen(false);
        setIsCalModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPickerOpen, isCalModalOpen]);

  useEffect(() => {
    if (isPickerOpen) {
      window.setTimeout(() => pickerInputRef.current?.focus(), 60);
    }
  }, [isPickerOpen]);

  // Picker filtering
  const pickerBrands = useMemo(() => {
    const set = new Set<string>();
    for (const d of devices) {
      if (d.brand) set.add(d.brand);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [devices]);

  const filteredPickerDevices = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return devices
      .filter((d) => {
        if (pickerBrand !== 'ALL' && d.brand !== pickerBrand) return false;
        if (!q) return true;
        return (
          d.displayName.toLowerCase().includes(q) ||
          d.brand.toLowerCase().includes(q) ||
          (d.sensor ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 80);
  }, [devices, pickerBrand, pickerQuery]);

  const manualMouseCandidates = useMemo(() => {
    const q = manualMouseQuery.trim().toLowerCase();
    const withDims = devices.filter((d) => Boolean(d.imageUrl) && Boolean(d.dimensionsMm?.length));
    if (!q) return withDims.slice(0, 24);
    return withDims
      .filter(
        (d) =>
          d.displayName.toLowerCase().includes(q) || d.brand.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [devices, manualMouseQuery]);

  const activeManualMouse = useMemo(() => {
    if (manualMouseId && devicesById.has(manualMouseId)) {
      return devicesById.get(manualMouseId) ?? null;
    }
    if (slots.length > 0) {
      return devicesById.get(slots[0].deviceId) ?? null;
    }
    return quickCandidates[0] ?? devices[0] ?? null;
  }, [manualMouseId, devicesById, slots, quickCandidates, devices]);

  // Resolved slots with device objects
  const resolvedSlots = useMemo(
    () =>
      slots
        .map((slot) => {
          const device = devicesById.get(slot.deviceId);
          if (!device) return null;
          return { slot, device };
        })
        .filter((x): x is { slot: CompareSlot; device: SupportedDeviceItem } => Boolean(x)),
    [slots, devicesById]
  );

  // Reference length for front/rear alignment (baseline = slot 0 or max length of visible slots)
  const refLengthMm = useMemo(() => {
    const visibleLengths = resolvedSlots
      .filter((x) => x.slot.visible && typeof x.device.dimensionsMm?.length === 'number')
      .map((x) => x.device.dimensionsMm!.length);
    if (visibleLengths.length === 0) return 120;
    return Math.max(...visibleLengths);
  }, [resolvedSlots]);

  const baselineDevice = resolvedSlots[0]?.device ?? null;
  const effectiveCssPxPerMm =
    calibration?.cssPxPerMm ??
    computeCssPxPerMm(detectedResW, detectedResH, draftInches, detectedDpr);
  const trueScaleCanvasPx = Math.round(CANVAS_MM * effectiveCssPxPerMm);
  const stageWidthPx = Math.round(STAGE_WIDTH_MM * effectiveCssPxPerMm);
  const stageHeightPx = Math.round(STAGE_HEIGHT_MM * effectiveCssPxPerMm);
  const gridStepPx = 10 * effectiveCssPxPerMm;

  const specRows = useMemo(() => {
    const hs = t.hardwareSpecs;
    return [
      {
        key: 'brand',
        label: hs.brand,
        mono: false,
        getValue: (dev: SupportedDeviceItem) => dev.brand || '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'editionColor',
        label: lang === 'ja' ? 'エディション・カラー' : 'Edition / Color',
        mono: false,
        getValue: (dev: SupportedDeviceItem, slot: CompareSlot) =>
          resolveSlotEditionColorLabel(dev, slot),
        getDelta: () => null as string | null,
      },
      {
        key: 'shapeSize',
        label: hs.shapeSize,
        mono: false,
        getValue: (dev: SupportedDeviceItem) =>
          formatShapeSize(dev.shape, dev.sizeClass, lang, dev.dimensionsMm) ?? '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'weight',
        label: hs.weight,
        mono: true,
        getValue: (dev: SupportedDeviceItem) =>
          dev.weightLabel?.trim() ||
          (typeof dev.weightGrams === 'number' && dev.weightGrams > 0
            ? `${Math.round(dev.weightGrams)} g`
            : '—'),
        getDelta: (dev: SupportedDeviceItem, idx: number) =>
          idx > 0 ? formatDeltaG(dev.weightGrams, baselineDevice?.weightGrams, lang) : null,
      },
      {
        key: 'dimensions',
        label: hs.dimensions,
        mono: true,
        getValue: (dev: SupportedDeviceItem) =>
          dev.dimensionsMm
            ? `${dev.dimensionsMm.length} × ${dev.dimensionsMm.width} × ${dev.dimensionsMm.height} mm`
            : '—',
        getDelta: (dev: SupportedDeviceItem, idx: number) =>
          idx > 0 ? formatCompareDimensionsDelta(dev, baselineDevice, lang) : null,
      },
      {
        key: 'sensor',
        label: hs.sensor,
        mono: true,
        getValue: (dev: SupportedDeviceItem) => dev.sensor?.trim() || '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'mainSwitchButtons',
        label: lang === 'ja' ? 'メインスイッチ・ボタン数' : 'Main Switch / Buttons',
        mono: false,
        getValue: (dev: SupportedDeviceItem) => {
          const parts: string[] = [];
          if (dev.mainSwitch?.trim()) parts.push(dev.mainSwitch.trim());
          if (typeof dev.buttonCount === 'number' && dev.buttonCount > 0) {
            parts.push(hs.buttonCountValue(dev.buttonCount));
          }
          return parts.length > 0 ? parts.join(' / ') : '—';
        },
        getDelta: () => null as string | null,
      },
      {
        key: 'connectivity',
        label: hs.connectivity,
        mono: false,
        getValue: (dev: SupportedDeviceItem) => formatCompareConnectivity(dev, lang),
        getDelta: () => null as string | null,
      },
      {
        key: 'maxPolling',
        label: hs.maxPolling,
        mono: true,
        getValue: (dev: SupportedDeviceItem) => {
          const parts: string[] = [];
          if (typeof dev.maxPollingHzWireless === 'number' && dev.maxPollingHzWireless > 0) {
            parts.push(`${hs.wirelessShort} ${formatHzCompact(dev.maxPollingHzWireless)}`);
          }
          if (typeof dev.maxPollingHzWired === 'number' && dev.maxPollingHzWired > 0) {
            parts.push(`${hs.wiredShort} ${formatHzCompact(dev.maxPollingHzWired)}`);
          }
          return parts.length > 0 ? parts.join(' / ') : '—';
        },
        getDelta: () => null as string | null,
      },
      {
        key: 'dpiRange',
        label: hs.dpiRange,
        mono: true,
        getValue: (dev: SupportedDeviceItem) => {
          if (typeof dev.maxDpi !== 'number' || dev.maxDpi <= 0) return '—';
          const minDpi =
            typeof dev.minDpi === 'number' && dev.minDpi > 0 ? dev.minDpi : 50;
          const rangeStr = `${minDpi.toLocaleString('en-US')}–${dev.maxDpi.toLocaleString('en-US')} DPI`;
          if (typeof dev.dpiStep === 'number' && dev.dpiStep > 0) {
            return `${rangeStr} (${hs.dpiStepSuffix(dev.dpiStep)})`;
          }
          return rangeStr;
        },
        getDelta: () => null as string | null,
      },
      {
        key: 'shellMaterial',
        label: hs.shellMaterial,
        mono: false,
        getValue: (dev: SupportedDeviceItem) => dev.shellMaterial?.trim() || '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'feet',
        label: hs.feet,
        mono: false,
        getValue: (dev: SupportedDeviceItem) => dev.feet?.trim() || '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'batteryCapacity',
        label: hs.batteryCapacity,
        mono: true,
        getValue: (dev: SupportedDeviceItem) =>
          typeof dev.batteryCapacityMah === 'number' && dev.batteryCapacityMah > 0
            ? `${dev.batteryCapacityMah.toLocaleString('en-US')} mAh`
            : '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'officialRuntime',
        label: hs.officialRuntime,
        mono: true,
        getValue: (dev: SupportedDeviceItem) =>
          typeof dev.officialMaxHours1000Hz === 'number' && dev.officialMaxHours1000Hz > 0
            ? hs.officialHoursValue(dev.officialMaxHours1000Hz)
            : '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'includedDongle',
        label: hs.includedDongle,
        mono: false,
        getValue: (dev: SupportedDeviceItem) => dev.includedDongle?.trim() || '—',
        getDelta: () => null as string | null,
      },
      {
        key: 'releaseYear',
        label: hs.releaseYear,
        mono: true,
        getValue: (dev: SupportedDeviceItem) =>
          typeof dev.releaseYear === 'number' && dev.releaseYear > 0
            ? String(Math.round(dev.releaseYear))
            : '—',
        getDelta: () => null as string | null,
      },
    ];
  }, [lang, t.hardwareSpecs, baselineDevice]);

  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  return (
    <div
      data-testid="web-compare-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Top Bar */}
      {isAppMode ? (
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onBack?.()}
              className="inline-flex items-center gap-2 px-3 py-1.5 border border-white/[0.12] hover:border-[#FF5500] text-xs sm:text-[13px] font-medium text-[#E4E4E7] hover:text-[#FF5500] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{lang === 'ja' ? '戻る' : 'Back'}</span>
            </button>
          </div>
        </header>
      ) : (
        <WebSiteHeader
          activePage="compare"
          fullWidth
          onBackToHome={onBackToHome}
          onOpenDevices={onOpenDevices}
          onOpenFinder={onOpenFinder}
          onEnterDemo={onEnterDemo}
          onOpenAbout={onOpenAbout}
          onSelectLang={onSelectLang}
          onlineCount={onlineCount}
          offlineCount={offlineCount}
        />
      )}

      <main className="flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-8 lg:py-10 space-y-8">
        {/* Page Heading + Action Strip */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
              {lang === 'ja' ? 'マウス比較' : 'Mouse Compare'}
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-[#A1A1AA] max-w-2xl leading-relaxed">
              {lang === 'ja'
                ? '最大 6 台のマウスを並べて、実寸サイズ・形状・スペックを比較できます。'
                : 'Compare up to 6 mice side by side — true-scale size, shape, and full specs.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 shrink-0">
            {/* Alignment Controls (plain text toggle directly left of Display Settings) */}
            <div
              className="inline-flex items-center gap-3.5"
              role="group"
              aria-label={lang === 'ja' ? '揃え位置' : 'Alignment'}
            >
              {(
                [
                  { id: 'center', ja: '中心揃え', en: 'Center' },
                  { id: 'rear', ja: '後端揃え', en: 'Rear' },
                  { id: 'front', ja: '前端揃え', en: 'Front' },
                ] as const
              ).map((item) => {
                const active = alignMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`compare-align-${item.id}`}
                    onClick={() => setAlignMode(item.id)}
                    className={`pb-0.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border-b ${
                      active
                        ? 'border-[#FF5500] text-[#F4F4F6]'
                        : 'border-transparent text-[#8E8E96] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {lang === 'ja' ? item.ja : item.en}
                  </button>
                );
              })}
            </div>

            <span aria-hidden="true" className="hidden sm:inline-block h-3.5 w-px bg-white/[0.12]" />

            {/* Borderless Display Settings Text Button */}
            <button
              type="button"
              data-testid="compare-open-calibration-btn"
              onClick={() => {
                setCalTab('auto');
                setIsCalModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 py-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{lang === 'ja' ? '画面設定' : 'Display Settings'}</span>
            </button>

            <button
              type="button"
              data-testid="compare-add-model-btn"
              disabled={slots.length >= MAX_COMPARE_SLOTS}
              onClick={() => {
                setPickerQuery('');
                setPickerBrand('ALL');
                setIsPickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              <span>
                {lang === 'ja'
                  ? `モデルを追加 (${slots.length}/${MAX_COMPARE_SLOTS})`
                  : `Add Model (${slots.length}/${MAX_COMPARE_SLOTS})`}
              </span>
            </button>
          </div>
        </section>

        {/* Main Upper Workspace: Top-Left Slimmed Image Canvas + Top-Right Full Spec Comparison */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Top-Left: Slimmed True-Scale Image Canvas (~42% width on desktop) */}
          <div className="xl:col-span-5">
            <div className="relative w-full min-h-[420px] sm:min-h-[480px] bg-[#0B0B0D] border border-white/[0.08] overflow-auto flex items-center justify-center px-3 py-5 sm:px-4 sm:py-6">
              {resolvedSlots.length === 0 ? (
                /* Empty Start State with Recognizable Quick-Add Flagships */
                <div
                  data-testid="compare-empty-stage"
                  className="w-full py-6 px-2 sm:px-3 flex flex-col items-center text-center"
                >
                  <h2 className="text-base sm:text-lg font-semibold text-[#F4F4F6]">
                    {lang === 'ja'
                      ? '比較するマウスを選んでスタート'
                      : 'Select mice to compare'}
                  </h2>
                  <p className="mt-1.5 text-xs text-[#8E8E96] max-w-md leading-relaxed [word-break:auto-phrase]">
                    {lang === 'ja' ? (
                      <>
                        下の人気モデルからワンクリックで追加するか、
                        <br className="hidden sm:inline" />
                        右上の<span className="whitespace-nowrap">「モデルを追加」</span>から最大 6 台まで並べられます。
                      </>
                    ) : (
                      'Add popular models below with one click, or use Add Model above to compare up to 6 mice.'
                    )}
                  </p>

                  {status === 'ready' && quickCandidates.length > 0 && (
                    <div className="mt-6 w-full space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#8E8E96]">
                        <span>
                          {lang === 'ja' ? 'クイック候補（クリックで追加）' : 'Quick picks (click to add)'}
                        </span>
                        <button
                          type="button"
                          data-testid="compare-shuffle-quick-btn"
                          onClick={() => setQuickSeed((s) => s + 1)}
                          className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                        >
                          <Shuffle className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>{lang === 'ja' ? '候補を入れ替え' : 'Shuffle'}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                        {quickCandidates.map((dev) => (
                          <button
                            key={dev.id}
                            type="button"
                            data-testid={`compare-quick-add-${dev.id}`}
                            onClick={() => handleAddDevice(dev.id)}
                            className="group p-2.5 bg-[#141417] hover:bg-[#1B1B20] border border-white/[0.08] hover:border-[#FF5500]/70 transition-colors flex items-center gap-2.5 cursor-pointer text-left"
                          >
                            <div className="w-9 h-9 shrink-0 flex items-center justify-center">
                              {dev.imageUrl && !failedImages[dev.id] ? (
                                <img
                                  src={dev.imageUrl}
                                  alt=""
                                  className="w-full h-full object-contain"
                                  referrerPolicy="no-referrer"
                                  draggable={false}
                                  onError={() =>
                                    setFailedImages((prev) => ({ ...prev, [dev.id]: true }))
                                  }
                                />
                              ) : (
                                <TopDownMouseSilhouette online={true} size="normal" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[#F4F4F6] group-hover:text-white truncate">
                                {dev.displayName}
                              </div>
                              <div className="text-[11px] text-[#8E8E96] tabular-nums truncate">
                                {[
                                  !hasLeadingBrand(dev.brand, dev.displayName) ? dev.brand : null,
                                  dev.dimensionsMm ? `${dev.dimensionsMm.length}mm` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Active Slimmed True-Scale Overlay Canvas (auto-detected / saved true-size scale) */
                <div className="flex flex-col items-center justify-center">
                  <div
                    data-testid="compare-overlay-canvas"
                    className="relative shrink-0 select-none overflow-hidden"
                    style={{
                      width: `${stageWidthPx}px`,
                      height: `${stageHeightPx}px`,
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)',
                      backgroundSize: `${gridStepPx}px ${gridStepPx}px`,
                      backgroundPosition: 'center center',
                    }}
                  >
                    {/* Center crosshair */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.12]"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/[0.12]"
                    />

                    {/* Centered 160mm x 160mm 1:1 coordinate frame */}
                    <div
                      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                      style={{
                        width: `${trueScaleCanvasPx}px`,
                        height: `${trueScaleCanvasPx}px`,
                      }}
                    >
                      {/* Render from bottom layer to top layer so slot index 0 is ALWAYS frontmost */}
                      {[...resolvedSlots].reverse().map(({ slot, device }) => {
                        if (!slot.visible) return null;
                        const imgUrl = resolveSlotImageUrl(device, slot);
                        const devLen = device.dimensionsMm?.length ?? refLengthMm;
                        let translateYPct = 0;
                        if (alignMode === 'rear') {
                          translateYPct = ((refLengthMm - devLen) / 2) * PCT_PER_MM;
                        } else if (alignMode === 'front') {
                          translateYPct = -((refLengthMm - devLen) / 2) * PCT_PER_MM;
                        }

                        return (
                          <div
                            key={slot.uid}
                            className="pointer-events-none absolute inset-0 flex items-center justify-center transition-transform duration-200 ease-out"
                            style={{
                              transform: `translateY(${translateYPct}%)`,
                              opacity: slot.opacity,
                            }}
                          >
                            {imgUrl ? (
                              slot.renderMode === 'tint' ? (
                                <div
                                  aria-label={device.displayName}
                                  className="w-full h-full"
                                  style={{
                                    backgroundColor: slot.tintColor,
                                    WebkitMaskImage: `url(${imgUrl})`,
                                    maskImage: `url(${imgUrl})`,
                                    WebkitMaskSize: 'contain',
                                    maskSize: 'contain',
                                    WebkitMaskRepeat: 'no-repeat',
                                    maskRepeat: 'no-repeat',
                                    WebkitMaskPosition: 'center',
                                    maskPosition: 'center',
                                  }}
                                />
                              ) : (
                                <img
                                  src={imgUrl}
                                  alt={device.displayName}
                                  referrerPolicy="no-referrer"
                                  draggable={false}
                                  className="w-full h-full object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,0.55)]"
                                />
                              )
                            ) : (
                              <TopDownMouseSilhouette online={true} size="normal" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Top-Right: Full Spec Comparison Area (~58% width on desktop) */}
          <div data-testid="compare-specs-panel" className="xl:col-span-7 min-w-0">
            {resolvedSlots.length === 0 ? (
              <div className="pt-2 space-y-2 text-xs text-[#8E8E96] leading-relaxed">
                <h2 className="text-sm font-semibold text-[#A1A1AA]">
                  {lang === 'ja' ? '詳細スペック比較' : 'Specification Comparison'}
                </h2>
                <p className="max-w-lg [word-break:auto-phrase]">
                  {lang === 'ja'
                    ? 'マウスを 1 台選ぶと詳細スペックを確認でき、2 台以上追加すると重量・寸法の差分を含めて横並びで比較できます。'
                    : 'Select 1 mouse to view full specifications, or add 2 to 6 mice to compare specs, weights, and dimensions side by side.'}
                </p>
              </div>
            ) : resolvedSlots.length === 1 ? (
              /* Single-Model Full Spec Sheet (no unnecessary Baseline label or deltas) */
              (() => {
                const { slot, device } = resolvedSlots[0];
                return (
                  <div className="space-y-4">
                    <div className="space-y-0.5">
                      {!hasLeadingBrand(device.brand, device.displayName) && (
                        <div className="text-xs font-medium text-[#8E8E96]">{device.brand}</div>
                      )}
                      <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#F4F4F6] leading-snug">
                        {device.displayName}
                      </h2>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 border-t border-white/[0.08]">
                      {specRows.map((row) => {
                        const value = row.getValue(device, slot);
                        return (
                          <div
                            key={row.key}
                            className="flex items-baseline justify-between gap-4 py-2.5 border-b border-white/[0.06]"
                          >
                            <dt className="text-xs font-medium text-[#8E8E96] whitespace-nowrap shrink-0">
                              {row.label}
                            </dt>
                            <dd
                              title={value}
                              className={`text-right text-xs text-[#F4F4F6] min-w-0 break-words ${
                                row.mono ? 'font-semibold tabular-nums' : 'font-medium'
                              }`}
                            >
                              {value}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                );
              })()
            ) : (
              /* Multi-Model Side-by-Side Full Spec Comparison Table (2–6 mice) */
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="text-sm font-semibold text-[#F4F4F6]">
                    {lang === 'ja' ? 'スペック比較' : 'Specifications'}
                  </h2>
                  <p className="text-xs text-[#71717A]">
                    {lang === 'ja'
                      ? '括弧内は 1 との差分'
                      : 'Deltas relative to #1'}
                  </p>
                </div>

                <div className="overflow-x-auto subtle-scrollbar">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.1]">
                        <th className="sticky left-0 z-10 bg-[#111113] py-2.5 pr-4 font-medium text-[#71717A] whitespace-nowrap w-32 sm:w-40">
                          {lang === 'ja' ? '項目' : 'Spec'}
                        </th>
                        {resolvedSlots.map(({ slot, device }, idx) => (
                          <th
                            key={slot.uid}
                            className="py-2.5 px-3 font-semibold text-[#F4F4F6] min-w-[148px] align-bottom"
                          >
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span className="text-sm font-bold tabular-nums text-[#71717A] shrink-0">
                                {idx + 1}
                              </span>
                              <span className="truncate" title={device.displayName}>
                                {device.displayName}
                              </span>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {specRows.map((row) => (
                        <tr key={row.key}>
                          <th className="sticky left-0 z-10 bg-[#111113] py-2.5 pr-4 font-medium text-[#8E8E96] whitespace-nowrap align-top">
                            {row.label}
                          </th>
                          {resolvedSlots.map(({ slot, device }, idx) => {
                            const value = row.getValue(device, slot);
                            const delta = row.getDelta(device, idx);
                            return (
                              <td
                                key={slot.uid}
                                className={`py-2.5 px-3 text-[#E4E4E7] align-top ${
                                  row.mono ? 'tabular-nums' : ''
                                }`}
                              >
                                <div className="leading-snug">{value}</div>
                                {delta && (
                                  <div className="mt-0.5 text-[11px] tabular-nums text-[#8E8E96]">
                                    ({delta})
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Bottom Full-Width Comparison Layers Grid (3 cols x 2 rows, up to 6 models) */}
        <section className="pt-6 border-t border-white/[0.08] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 className="text-xs font-semibold text-[#A1A1AA] tracking-wide">
                {lang === 'ja'
                  ? `比較レイヤー (${resolvedSlots.length}/${MAX_COMPARE_SLOTS})`
                  : `Layers (${resolvedSlots.length}/${MAX_COMPARE_SLOTS})`}
              </h2>
              {resolvedSlots.length >= 2 && (
                <span className="text-xs text-[#71717A]">
                  {lang === 'ja'
                    ? 'ドラッグで重なり順を変更（1 が最前面）'
                    : 'Drag to reorder stacking (1 is frontmost)'}
                </span>
              )}
            </div>

            {resolvedSlots.length > 0 && (
              <button
                type="button"
                onClick={() => setSlots([])}
                className="text-xs text-[#71717A] hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                {lang === 'ja' ? 'すべてクリア' : 'Clear all'}
              </button>
            )}
          </div>

          {resolvedSlots.length === 0 ? (
            <p className="text-xs text-[#71717A] leading-relaxed">
              {lang === 'ja'
                ? 'モデルを追加すると、ドラッグでの重なり順変更・実像／シルエット切替・濃さ・エディション／カラー選択ができます。'
                : 'Add models to drag-reorder stacking, switch photo/tint mode, adjust strength, and pick editions or colors.'}
            </p>
          ) : (
            <div
              data-testid="compare-layers-grid"
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-7 gap-y-6"
            >
              {slots.map((slot, idx) => {
                const dev = devicesById.get(slot.deviceId);
                if (!dev) return null;
                const editions = dev.editions ?? [];
                const activeEdition =
                  editions.find((ed) => ed.id === slot.editionId) ?? editions[0] ?? null;
                const activeColors = activeEdition?.colors ?? dev.variations ?? [];
                const hasEditions = editions.length >= 2;
                const hasColors = activeColors.length >= 2;
                const isBeingDragged = activeLayerDrag?.uid === slot.uid;
                const subtitleText = [
                  !hasLeadingBrand(dev.brand, dev.displayName) ? dev.brand : null,
                  dev.dimensionsMm
                    ? `${dev.dimensionsMm.length} × ${dev.dimensionsMm.width} × ${dev.dimensionsMm.height} mm`
                    : null,
                  typeof dev.weightGrams === 'number' && dev.weightGrams > 0
                    ? `${Math.round(dev.weightGrams)}g`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <motion.div
                    key={slot.uid}
                    layout
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                    ref={(el) => {
                      if (el) {
                        layerCardRefs.current.set(slot.uid, el);
                      } else {
                        layerCardRefs.current.delete(slot.uid);
                      }
                    }}
                    data-testid={`compare-layer-${dev.id}`}
                    onPointerDown={(e) => handleLayerPointerDown(e, slot.uid)}
                    className={`relative select-none touch-none ${
                      slots.length >= 2 ? 'cursor-grab active:cursor-grabbing' : ''
                    }`}
                  >
                    {isBeingDragged ? (
                      /* Quiet Live Destination Slot Placeholder (matches grabbed card height) */
                      <div
                        style={{
                          minHeight: `${Math.max(96, Math.round(activeLayerDrag.height))}px`,
                        }}
                        className="w-full h-full border border-dashed border-[#FF5500]/45 bg-[#FF5500]/[0.03] px-3.5 py-3 flex items-start justify-between"
                      >
                        <span className="text-xl sm:text-2xl font-bold tabular-nums leading-none text-[#FF5500]/55">
                          {idx + 1}
                        </span>
                        <span className="text-[11px] font-medium text-[#71717A] truncate max-w-[70%]">
                          {dev.displayName}
                        </span>
                      </div>
                    ) : (
                      <div className="border-t border-white/[0.1] pt-3.5 pb-1 space-y-3">
                        {/* Row 1: Drag handle + Large Index Number + Model Name + Visibility + Remove */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div
                              className="flex items-center gap-1 pt-0.5 text-[#52525B] hover:text-[#A1A1AA] shrink-0"
                              title={lang === 'ja' ? 'ドラッグで重なり順を変更' : 'Drag to reorder'}
                            >
                              <GripVertical className="w-4 h-4 shrink-0" />
                              <span className="text-xl sm:text-2xl font-bold tabular-nums leading-none text-[#71717A] w-5 text-center">
                                {idx + 1}
                              </span>
                            </div>

                            <div className="min-w-0">
                              <div
                                className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[#F4F4F6] leading-snug truncate"
                                title={dev.displayName}
                              >
                                {dev.displayName}
                              </div>
                              {subtitleText && (
                                <div className="mt-0.5 text-xs text-[#8E8E96] tabular-nums truncate">
                                  {subtitleText}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            <button
                              type="button"
                              aria-label={slot.visible ? 'Hide layer' : 'Show layer'}
                              onClick={() => handleUpdateSlot(slot.uid, { visible: !slot.visible })}
                              className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                            >
                              {slot.visible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-[#52525B]" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={lang === 'ja' ? '削除' : 'Remove'}
                              onClick={() => handleRemoveSlot(slot.uid)}
                              className="p-1 text-[#71717A] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Row 2: Borderless Photo/Tint Toggle + Slim Strength Slider */}
                        <div className="flex items-center justify-between gap-4">
                          <div className="inline-flex items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateSlot(slot.uid, { renderMode: 'original' })}
                              className={`pb-0.5 text-xs transition-colors cursor-pointer border-b ${
                                slot.renderMode === 'original'
                                  ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                  : 'border-transparent text-[#71717A] hover:text-[#D4D4D8] font-medium'
                              }`}
                            >
                              {lang === 'ja' ? '実像' : 'Photo'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateSlot(slot.uid, { renderMode: 'tint' })}
                              className={`pb-0.5 text-xs transition-colors cursor-pointer border-b ${
                                slot.renderMode === 'tint'
                                  ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                  : 'border-transparent text-[#71717A] hover:text-[#D4D4D8] font-medium'
                              }`}
                            >
                              {lang === 'ja' ? 'シルエット' : 'Tint'}
                            </button>
                          </div>

                          <div className="flex items-center gap-2.5 flex-1 min-w-0">
                            <input
                              type="range"
                              min={15}
                              max={100}
                              step={5}
                              value={Math.round(slot.opacity * 100)}
                              aria-label={lang === 'ja' ? '濃さ' : 'Strength'}
                              onChange={(e) =>
                                handleUpdateSlot(slot.uid, {
                                  opacity: Number(e.target.value) / 100,
                                })
                              }
                              className="w-full accent-[#FF5500] cursor-pointer h-1"
                            />
                            <span className="text-xs tabular-nums text-[#8E8E96] w-9 text-right shrink-0">
                              {Math.round(slot.opacity * 100)}%
                            </span>
                          </div>
                        </div>

                        {/* Row 3a: Minimal Borderless Edition & Color Switcher (Original mode) */}
                        {slot.renderMode === 'original' && (hasEditions || hasColors) && (
                          <div className="pt-1.5 space-y-2">
                            {hasEditions && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                {editions.map((ed) => {
                                  const active = (activeEdition?.id ?? '') === ed.id;
                                  return (
                                    <button
                                      key={ed.id}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateSlot(slot.uid, {
                                          editionId: ed.id,
                                          colorId: ed.colors[0]?.id ?? null,
                                        })
                                      }
                                      className={`text-xs transition-colors cursor-pointer ${
                                        active
                                          ? 'text-[#FF5500] font-semibold'
                                          : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                                      }`}
                                    >
                                      {ed.label}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {hasColors && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                {activeColors.map((col) => {
                                  const active =
                                    (slot.colorId ?? activeColors[0]?.id) === col.id;
                                  return (
                                    <button
                                      key={col.id}
                                      type="button"
                                      title={col.label}
                                      aria-label={col.label}
                                      onClick={() =>
                                        handleUpdateSlot(slot.uid, { colorId: col.id })
                                      }
                                      className={`inline-flex items-center gap-1.5 text-xs transition-colors cursor-pointer ${
                                        active
                                          ? 'text-[#F4F4F6] font-medium'
                                          : 'text-[#71717A] hover:text-[#D4D4D8]'
                                      }`}
                                    >
                                      <span
                                        className={`w-2.5 h-2.5 rounded-full shrink-0 border border-[#0B0B0D] ${
                                          active
                                            ? 'ring-2 ring-[#FF5500]'
                                            : 'ring-1 ring-white/25'
                                        }`}
                                        style={{ backgroundColor: col.colorHex || '#52525B' }}
                                      />
                                      <span className="max-w-[110px] truncate">{col.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Row 3b: Minimal Tint Color Picker (Tint mode) */}
                        {slot.renderMode === 'tint' && (
                          <div className="pt-1.5 flex items-center gap-2.5">
                            <span className="text-xs text-[#71717A]">
                              {lang === 'ja' ? '色:' : 'Color:'}
                            </span>
                            {SLOT_TINT_PRESETS.map((preset) => {
                              const active = slot.tintColor === preset.hex;
                              return (
                                <button
                                  key={preset.hex}
                                  type="button"
                                  title={lang === 'ja' ? preset.nameJa : preset.nameEn}
                                  onClick={() =>
                                    handleUpdateSlot(slot.uid, { tintColor: preset.hex })
                                  }
                                  className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                                    active
                                      ? 'ring-2 ring-white scale-110'
                                      : 'opacity-70 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: preset.hex }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Smooth Floating Dragged Layer Preview Overlay */}
          {activeLayerDrag && (() => {
            const dragIdx = slots.findIndex((s) => s.uid === activeLayerDrag.uid);
            const dragSlot = dragIdx >= 0 ? slots[dragIdx] : null;
            const dragDev = dragSlot ? devicesById.get(dragSlot.deviceId) : null;
            if (!dragSlot || !dragDev) return null;
            const dragSubtitle = [
              !hasLeadingBrand(dragDev.brand, dragDev.displayName) ? dragDev.brand : null,
              dragDev.dimensionsMm
                ? `${dragDev.dimensionsMm.length} × ${dragDev.dimensionsMm.width} × ${dragDev.dimensionsMm.height} mm`
                : null,
              typeof dragDev.weightGrams === 'number' && dragDev.weightGrams > 0
                ? `${Math.round(dragDev.weightGrams)}g`
                : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <div
                aria-hidden="true"
                style={{
                  left: `${activeLayerDrag.x}px`,
                  top: `${activeLayerDrag.y}px`,
                  width: `${activeLayerDrag.width}px`,
                }}
                className="fixed z-50 pointer-events-none select-none bg-[#18181C]/95 backdrop-blur-sm border border-[#FF5500]/65 px-3.5 py-3 shadow-[0_20px_48px_rgba(0,0,0,0.72)] scale-[1.02] space-y-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="flex items-center gap-1 pt-0.5 text-[#FF5500] shrink-0">
                    <GripVertical className="w-4 h-4 shrink-0" />
                    <span className="text-xl sm:text-2xl font-bold tabular-nums leading-none w-5 text-center">
                      {dragIdx + 1}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-base sm:text-lg font-bold tracking-[-0.015em] text-[#F4F4F6] leading-snug truncate">
                      {dragDev.displayName}
                    </div>
                    {dragSubtitle && (
                      <div className="mt-0.5 text-xs text-[#A1A1AA] tabular-nums truncate">
                        {dragSubtitle}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 text-xs text-[#A1A1AA]">
                  <span>
                    {dragSlot.renderMode === 'original'
                      ? lang === 'ja'
                        ? '実像'
                        : 'Photo'
                      : lang === 'ja'
                        ? 'シルエット'
                        : 'Tint'}
                  </span>
                  <span className="tabular-nums">{Math.round(dragSlot.opacity * 100)}%</span>
                </div>
              </div>
            );
          })()}
        </section>
      </main>

      {/* Quiet Web Footer */}
      {!isAppMode && (
        <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
          <div className="w-full px-5 sm:px-6 lg:px-8 xl:px-10 py-8 flex flex-wrap items-center justify-end gap-x-6 gap-y-2 text-xs">
            <a
              href={aboutHref}
              onClick={(e) => {
                if (!onOpenAbout || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenAbout();
              }}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
            >
              {t.webLanding.footerAboutLinkLabel}
            </a>
            <a
              href={contactHref}
              onClick={(e) => {
                if (!onOpenContact || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenContact();
              }}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
            >
              {t.webLanding.footerContact}
            </a>
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
            >
              {t.webLanding.footerDiscord}
            </a>
            <a
              href={termsHref}
              onClick={(e) => {
                if (!onOpenTerms || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenTerms();
              }}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
            >
              {t.webLanding.footerTerms}
            </a>
            <a
              href={privacyHref}
              onClick={(e) => {
                if (!onOpenPrivacy || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenPrivacy();
              }}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors whitespace-nowrap"
            >
              {t.webLanding.footerPrivacy}
            </a>
          </div>
        </footer>
      )}

      {/* Model Search Picker Modal */}
      <AnimatePresence>
        {isPickerOpen && (
          <motion.div
            key="compare-picker-modal"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setIsPickerOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[84vh] bg-[#141417] border border-white/[0.12] flex flex-col overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[#F4F4F6]">
                  {lang === 'ja'
                    ? `比較するマウスを追加 (${slots.length}/${MAX_COMPARE_SLOTS})`
                    : `Add mouse to compare (${slots.length}/${MAX_COMPARE_SLOTS})`}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(false)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-white/[0.08] flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={pickerInputRef}
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder={
                      lang === 'ja'
                        ? 'モデル名・メーカー・センサーで検索...'
                        : 'Search model, brand, sensor...'
                    }
                    className="w-full pl-9 pr-3 py-2 bg-[#0F0F12] border border-white/[0.1] focus:border-[#FF5500] focus:outline-none text-xs text-[#F4F4F6] placeholder:text-[#71717A]"
                  />
                </div>
                <select
                  value={pickerBrand}
                  onChange={(e) => setPickerBrand(e.target.value)}
                  aria-label={lang === 'ja' ? 'メーカー絞り込み' : 'Filter brand'}
                  className="px-3 py-2 bg-[#0F0F12] border border-white/[0.1] focus:border-[#FF5500] focus:outline-none text-xs text-[#F4F4F6] cursor-pointer"
                >
                  <option value="ALL">
                    {lang === 'ja' ? 'すべてのメーカー' : 'All brands'}
                  </option>
                  {pickerBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredPickerDevices.map((dev) => {
                  const alreadyAdded = selectedDeviceIds.has(dev.id);
                  const isFull = slots.length >= MAX_COMPARE_SLOTS;
                  return (
                    <button
                      key={dev.id}
                      type="button"
                      disabled={alreadyAdded || isFull}
                      onClick={() => {
                        handleAddDevice(dev.id);
                        if (slots.length + 1 >= MAX_COMPARE_SLOTS) {
                          setIsPickerOpen(false);
                        }
                      }}
                      className={`p-2.5 border text-left flex items-center gap-3 transition-colors ${
                        alreadyAdded
                          ? 'border-[#FF5500]/45 bg-[#FF5500]/10 cursor-default'
                          : isFull
                            ? 'border-white/[0.06] opacity-40 cursor-not-allowed'
                            : 'border-white/[0.08] bg-[#18181C] hover:border-[#FF5500] cursor-pointer'
                      }`}
                    >
                      <div className="w-11 h-11 shrink-0 flex items-center justify-center">
                        {dev.imageUrl && !failedImages[dev.id] ? (
                          <img
                            src={dev.imageUrl}
                            alt=""
                            className="w-full h-full object-contain"
                            referrerPolicy="no-referrer"
                            draggable={false}
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [dev.id]: true }))
                            }
                          />
                        ) : (
                          <TopDownMouseSilhouette online={true} size="normal" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                          {dev.displayName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#8E8E96] tabular-nums truncate">
                          {[
                            !hasLeadingBrand(dev.brand, dev.displayName) ? dev.brand : null,
                            dev.dimensionsMm
                              ? `${dev.dimensionsMm.length}×${dev.dimensionsMm.width}mm`
                              : null,
                            typeof dev.weightGrams === 'number'
                              ? `${Math.round(dev.weightGrams)}g`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      <div className="shrink-0 text-[11px] font-medium">
                        {alreadyAdded ? (
                          <span className="text-[#FF5500]">{lang === 'ja' ? '追加済' : 'Added'}</span>
                        ) : (
                          <Plus className="w-4 h-4 text-[#A1A1AA]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1:1 True-Size Calibration Wizard Modal */}
      <AnimatePresence>
        {isCalModalOpen && (
          <motion.div
            key="compare-calibration-modal"
            data-testid="compare-calibration-modal"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setIsCalModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] bg-[#141417] border border-white/[0.12] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[#F4F4F6]">
                    {lang === 'ja' ? '画面設定' : 'Display Settings'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#8E8E96]">
                    {lang === 'ja'
                      ? 'モニター解像度とインチ数から実寸倍率を計算して保存します。'
                      : 'Calculates and saves display scale from your resolution, diagonal inches, and OS scaling.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCalModalOpen(false)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Primary Auto vs Quiet Secondary Manual Tab */}
              <div className="px-6 pt-4 flex items-center justify-between gap-4 border-b border-white/[0.08]">
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    data-testid="calibration-tab-auto"
                    onClick={() => setCalTab('auto')}
                    className={`pb-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                      calTab === 'auto'
                        ? 'border-[#FF5500] text-[#F4F4F6]'
                        : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {lang === 'ja' ? '解像度・インチから自動計算（推奨）' : 'Auto from Resolution & Size'}
                  </button>
                  <button
                    type="button"
                    data-testid="calibration-tab-manual"
                    onClick={() => setCalTab('manual')}
                    className={`pb-3 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                      calTab === 'manual'
                        ? 'border-[#FF5500] text-[#F4F4F6]'
                        : 'border-transparent text-[#71717A] hover:text-[#A1A1AA]'
                    }`}
                  >
                    {lang === 'ja' ? '実物を当てて手動調整' : 'Manual visual fine-tune'}
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {calTab === 'auto' ? (
                  <>
                    {/* Resolution Presets + Custom */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#D4D4D8]">
                        {lang === 'ja' ? 'モニター解像度 (物理解像度)' : 'Monitor Resolution (Physical)'}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {RESOLUTION_PRESETS.map((res) => {
                          const active = draftResW === res.w && draftResH === res.h;
                          return (
                            <button
                              key={res.label}
                              type="button"
                              onClick={() => {
                                setDraftResW(res.w);
                                setDraftResH(res.h);
                              }}
                              className={`px-2.5 py-1.5 text-xs tabular-nums border transition-colors cursor-pointer ${
                                active
                                  ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6] font-medium'
                                  : 'border-white/[0.08] bg-[#1A1A1F] text-[#A1A1AA] hover:text-[#F4F4F6]'
                              }`}
                            >
                              {res.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          min={640}
                          max={7680}
                          value={draftResW}
                          onChange={(e) => setDraftResW(Math.max(640, Number(e.target.value) || 1920))}
                          aria-label="Width px"
                          className="w-24 px-2.5 py-1.5 bg-[#0F0F12] border border-white/[0.1] text-xs tabular-nums text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                        />
                        <span className="text-xs text-[#71717A]">×</span>
                        <input
                          type="number"
                          min={480}
                          max={4320}
                          value={draftResH}
                          onChange={(e) => setDraftResH(Math.max(480, Number(e.target.value) || 1080))}
                          aria-label="Height px"
                          className="w-24 px-2.5 py-1.5 bg-[#0F0F12] border border-white/[0.1] text-xs tabular-nums text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                        />
                        <span className="text-[11px] text-[#71717A] tabular-nums">
                          (DPR: {Number(detectedDpr.toFixed(2))}x)
                        </span>
                      </div>
                    </div>

                    {/* Diagonal Inches Presets + Custom */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#D4D4D8]">
                        {lang === 'ja' ? '画面サイズ（対角インチ）' : 'Display Size (Diagonal Inches)'}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {INCH_PRESETS.map((inch) => {
                          const active = Math.abs(draftInches - inch) < 0.05;
                          return (
                            <button
                              key={inch}
                              type="button"
                              onClick={() => setDraftInches(inch)}
                              className={`px-2.5 py-1.5 text-xs tabular-nums border transition-colors cursor-pointer ${
                                active
                                  ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6] font-medium'
                                  : 'border-white/[0.08] bg-[#1A1A1F] text-[#A1A1AA] hover:text-[#F4F4F6]'
                              }`}
                            >
                              {inch}&quot;
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          min={10}
                          max={65}
                          step={0.1}
                          value={draftInches}
                          onChange={(e) =>
                            setDraftInches(Math.max(10, Math.min(65, Number(e.target.value) || 27)))
                          }
                          aria-label="Diagonal inches"
                          className="w-24 px-2.5 py-1.5 bg-[#0F0F12] border border-white/[0.1] text-xs tabular-nums text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                        />
                        <span className="text-xs text-[#8E8E96]">
                          {lang === 'ja' ? 'インチ' : 'inches'}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  /* Quiet Secondary Manual Calibration: iPhone or Current Mouse */
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setManualSubMode('iphone')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                          manualSubMode === 'iphone'
                            ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6] font-medium'
                            : 'border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>{lang === 'ja' ? 'iPhone を当てて合わせる' : 'Match with iPhone'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualSubMode('mouse')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                          manualSubMode === 'mouse'
                            ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6] font-medium'
                            : 'border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>{lang === 'ja' ? '手持ちマウスで合わせる' : 'Match with your mouse'}</span>
                      </button>
                    </div>

                    {manualSubMode === 'iphone' ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                          {IPHONE_CALIBRATION_MODELS.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setSelectedIphoneId(m.id)}
                              className={`px-2.5 py-1 text-[11px] border transition-colors cursor-pointer ${
                                selectedIphoneId === m.id
                                  ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10 font-medium'
                                  : 'border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F6]'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>

                        {(() => {
                          const phone =
                            IPHONE_CALIBRATION_MODELS.find((m) => m.id === selectedIphoneId) ??
                            IPHONE_CALIBRATION_MODELS[0];
                          return (
                            <div className="p-4 bg-[#0B0B0D] border border-white/[0.06] overflow-auto flex justify-center">
                              <div
                                className="border-2 border-[#FF5500] rounded-[18px] flex flex-col items-center justify-center text-center shrink-0 transition-[width,height] duration-75"
                                style={{
                                  width: `${Math.round(phone.widthMm * draftManualPxPerMm)}px`,
                                  height: `${Math.round(phone.heightMm * draftManualPxPerMm)}px`,
                                }}
                              >
                                <span className="text-xs font-semibold text-[#F4F4F6]">
                                  {phone.label}
                                </span>
                                <span className="mt-1 text-[11px] text-[#8E8E96] tabular-nums">
                                  {phone.widthMm} × {phone.heightMm} mm
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <input
                          type="text"
                          value={manualMouseQuery}
                          onChange={(e) => setManualMouseQuery(e.target.value)}
                          placeholder={
                            lang === 'ja'
                              ? '手持ちのマウスを検索...'
                              : 'Search your current mouse...'
                          }
                          className="w-full px-3 py-1.5 bg-[#0F0F12] border border-white/[0.1] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:border-[#FF5500] focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {manualMouseCandidates.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => setManualMouseId(d.id)}
                              className={`px-2 py-1 text-[11px] border transition-colors cursor-pointer ${
                                activeManualMouse?.id === d.id
                                  ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10 font-medium'
                                  : 'border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F6]'
                              }`}
                            >
                              {d.displayName}
                            </button>
                          ))}
                        </div>

                        {activeManualMouse && (
                          <div className="p-4 bg-[#0B0B0D] border border-white/[0.06] overflow-auto flex justify-center">
                            <div
                              className="relative flex items-center justify-center shrink-0"
                              style={{
                                width: `${Math.round(CANVAS_MM * draftManualPxPerMm)}px`,
                                height: `${Math.round(CANVAS_MM * draftManualPxPerMm)}px`,
                              }}
                            >
                              {activeManualMouse.imageUrl ? (
                                <img
                                  src={activeManualMouse.imageUrl}
                                  alt={activeManualMouse.displayName}
                                  referrerPolicy="no-referrer"
                                  draggable={false}
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <TopDownMouseSilhouette online={true} size="normal" />
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Fine Calibration Slider */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#A1A1AA]">
                          {lang === 'ja'
                            ? '画面に実物を当てて枠と一致するよう調整'
                            : 'Hold device to screen and slide until edges match'}
                        </span>
                        <span className="tabular-nums font-medium text-[#F4F4F6]">
                          {draftManualPxPerMm.toFixed(2)} px/mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1.8}
                        max={8.0}
                        step={0.02}
                        value={draftManualPxPerMm}
                        onChange={(e) => setDraftManualPxPerMm(Number(e.target.value))}
                        className="w-full accent-[#FF5500] cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-white/[0.08] bg-[#111113] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCalModalOpen(false)}
                  className="px-4 py-2 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  {lang === 'ja' ? 'キャンセル' : 'Cancel'}
                </button>
                <button
                  type="button"
                  data-testid="calibration-save-btn"
                  onClick={
                    calTab === 'auto'
                      ? handleApplyAutoCalibration
                      : handleApplyManualCalibration
                  }
                  className="px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {lang === 'ja' ? '保存' : 'Save'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
