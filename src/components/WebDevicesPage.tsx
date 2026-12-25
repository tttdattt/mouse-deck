import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowUpDown, Check, ChevronDown, Layers, Plus, Shuffle, SlidersHorizontal, X } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL } from '../constants/links';
import { WebSiteHeader } from './WebSiteHeader';
import {
  ColorPresetItem,
  ModelEditionPreset,
  MouseDimensionsMm,
  SupportedDeviceCatalogItem,
} from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import {
  DeviceSpecsModal,
  ObjectiveSizeKey,
  findMatchingEditionAndColor,
  findMatchingVariationId,
  formatShapeSize,
  getObjectiveSizeKey,
} from './HardwareSpecsView';
import { DualRangeSlider } from './DualRangeSlider';
import {
  ConnectivityFilterKey,
  DeviceEditionItem,
  SupportedDeviceItem,
  catalogItemToSupportedDevice,
  expandDevicesWithEditions,
  extractConnectivityModes,
  normalizeColorPresetsList,
  normalizeEditions,
} from '../utils/expandDevices';
import { getBrandLogoPath, getBrandLogoScale, toBrandSlug } from '../utils/brandLogos';

export type { SupportedDeviceItem } from '../utils/expandDevices';

export interface WebDevicesPageProps {
  mode?: 'web' | 'app';
  selectedBrandSlug?: string | null;
  onSelectBrandSlug?: (slug: string | null, options?: { replace?: boolean }) => void;
  onBackToHome?: () => void;
  onBack?: () => void;
  onOpenFinder?: () => void;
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

interface DrawerFilterState {
  wirelessPollingHz: number[];
  wiredPollingHz: number[];
  sensors: string[];
  mainSwitches: string[];
  connectivity: ConnectivityFilterKey[];
  dpiRange: [number, number] | null;
  batteryRange: [number, number] | null;
  yearRange: [number, number] | null;
}

type DeviceSortOption =
  | 'recommended'
  | 'release_desc'
  | 'release_asc'
  | 'weight_asc'
  | 'weight_desc'
  | 'name_asc';

const DEFAULT_SORT_OPTION: DeviceSortOption = 'release_desc';

const VALID_SORT_OPTIONS = new Set<DeviceSortOption>([
  'recommended',
  'release_desc',
  'release_asc',
  'weight_asc',
  'weight_desc',
  'name_asc',
]);

const VIEW_PREFS_STORAGE_KEY = 'mousedeck.devices.viewPrefs.v1';
const RECOMMEND_SEED_SESSION_KEY = 'mousedeck.devices.recommendSeed.v1';
const MAX_VIEW_PREF_ENTRIES = 24;

const EMPTY_DRAWER_FILTERS: DrawerFilterState = {
  wirelessPollingHz: [],
  wiredPollingHz: [],
  sensors: [],
  mainSwitches: [],
  connectivity: [],
  dpiRange: null,
  batteryRange: null,
  yearRange: null,
};

interface RangeBounds {
  min: number;
  max: number;
  step: number;
}

interface FilterMetadata {
  wirelessPollingOptions: number[];
  wiredPollingOptions: number[];
  sensorOptions: string[];
  mainSwitchOptions: string[];
  connectivityOptions: ConnectivityFilterKey[];
  dpiBounds: RangeBounds | null;
  batteryBounds: RangeBounds | null;
  yearBounds: RangeBounds | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const COLLAPSED_FACET_OPTION_LIMIT = 8;
const BRAND_MARQUEE_PX_PER_SEC = 34;
const BRAND_MARQUEE_RESUME_MS = 30_000;
const BRAND_DRAG_THRESHOLD_PX = 5;
const DEVICES_API_URL = '/api/devices';

function wrapMarqueePosition(pos: number, cycleWidth: number): number {
  if (cycleWidth <= 0) return 0;
  let wrapped = pos % cycleWidth;
  if (wrapped < 0) wrapped += cycleWidth;
  return wrapped;
}

const MAX_COMPARE_TRAY_ITEMS = 4;

function getSupportedFeatureLabels(
  dev: SupportedDeviceItem,
  lang: Language
): string[] {
  const modes = extractConnectivityModes(dev);
  const hasWireless =
    modes.some((m) => m === 'wireless' || m === 'bluetooth') ||
    (typeof dev.maxPollingHzWireless === 'number' && dev.maxPollingHzWireless > 0);
  if (lang === 'ja') {
    return hasWireless
      ? ['DPI', 'ボタン', 'マクロ', 'バッテリー推定']
      : ['DPI', 'ボタン', 'マクロ'];
  }
  return hasWireless
    ? ['DPI', 'Buttons', 'Macro', 'Battery Est.']
    : ['DPI', 'Buttons', 'Macro'];
}

function formatHzCompact(hz: number | null | undefined): string {
  if (typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return '—';
  if (hz >= 1000 && hz % 1000 === 0) {
    return `${hz / 1000}K`;
  }
  if (hz >= 1000) {
    return `${Number((hz / 1000).toFixed(1))}K`;
  }
  return `${Math.round(hz)}Hz`;
}

function formatPollingPair(wireless: number, wired?: number | null): string {
  const wStr = formatHzCompact(wireless);
  const cStr = formatHzCompact(wired);
  return `${wStr} / ${cStr}`;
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

function normalizeDeviceItem(raw: unknown): SupportedDeviceItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  const displayName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';
  const brand = typeof obj.brand === 'string' ? obj.brand.trim() : '';
  if (!id || !displayName) return null;

  const maxDpi = asFiniteNumber(obj.maxDpi) ?? 0;
  const maxPollingHzWireless = asFiniteNumber(obj.maxPollingHzWireless) ?? 0;
  const bmsCalibrationTier = asTrimmedString(obj.bmsCalibrationTier) ?? undefined;
  const supportsBluetooth =
    typeof obj.supportsBluetooth === 'boolean' ? obj.supportsBluetooth : null;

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
    supportsBluetooth,
    bluetoothVersion: asTrimmedString(obj.bluetoothVersion),
    minDpi: asFiniteNumber(obj.minDpi),
    maxDpi,
    dpiStep: asFiniteNumber(obj.dpiStep),
    maxPollingHzWireless,
    maxPollingHzWired: asFiniteNumber(obj.maxPollingHzWired),
    batteryCapacityMah: asFiniteNumber(obj.batteryCapacityMah),
    officialMaxHours1000Hz: asFiniteNumber(obj.officialMaxHours1000Hz),
    includedDongle: asTrimmedString(obj.includedDongle),
    releaseYear: asFiniteNumber(obj.releaseYear),
    bmsCalibrationTier,
    variations: normalizeColorPresetsList(obj.variations),
    editions: normalizeEditions(obj.editions),
  };
}

function parseDevicesPayload(raw: unknown): SupportedDeviceItem[] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid devices response');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.devices)) {
    throw new Error('Missing devices array');
  }
  return obj.devices
    .map(normalizeDeviceItem)
    .filter((item): item is SupportedDeviceItem => item !== null);
}

function computeFilterMetadata(devices: SupportedDeviceItem[]): FilterMetadata {
  const wirelessSet = new Set<number>();
  const wiredSet = new Set<number>();
  const sensorCounts = new Map<string, number>();
  const switchCounts = new Map<string, number>();
  const connectivitySet = new Set<ConnectivityFilterKey>();

  let minDpi = Number.POSITIVE_INFINITY;
  let maxDpi = Number.NEGATIVE_INFINITY;
  let minBattery = Number.POSITIVE_INFINITY;
  let maxBattery = Number.NEGATIVE_INFINITY;
  let minYear = Number.POSITIVE_INFINITY;
  let maxYear = Number.NEGATIVE_INFINITY;

  for (const dev of devices) {
    if (
      typeof dev.maxPollingHzWireless === 'number' &&
      Number.isFinite(dev.maxPollingHzWireless) &&
      dev.maxPollingHzWireless > 0
    ) {
      wirelessSet.add(dev.maxPollingHzWireless);
    }
    if (
      typeof dev.maxPollingHzWired === 'number' &&
      Number.isFinite(dev.maxPollingHzWired) &&
      dev.maxPollingHzWired > 0
    ) {
      wiredSet.add(dev.maxPollingHzWired);
    }
    if (dev.sensor && dev.sensor.trim()) {
      const key = dev.sensor.trim();
      sensorCounts.set(key, (sensorCounts.get(key) ?? 0) + 1);
    }
    if (dev.mainSwitch && dev.mainSwitch.trim()) {
      const key = dev.mainSwitch.trim();
      switchCounts.set(key, (switchCounts.get(key) ?? 0) + 1);
    }
    for (const mode of extractConnectivityModes(dev)) {
      connectivitySet.add(mode);
    }
    if (typeof dev.maxDpi === 'number' && Number.isFinite(dev.maxDpi) && dev.maxDpi > 0) {
      if (dev.maxDpi < minDpi) minDpi = dev.maxDpi;
      if (dev.maxDpi > maxDpi) maxDpi = dev.maxDpi;
    }
    if (
      typeof dev.batteryCapacityMah === 'number' &&
      Number.isFinite(dev.batteryCapacityMah) &&
      dev.batteryCapacityMah > 0
    ) {
      if (dev.batteryCapacityMah < minBattery) minBattery = dev.batteryCapacityMah;
      if (dev.batteryCapacityMah > maxBattery) maxBattery = dev.batteryCapacityMah;
    }
    if (
      typeof dev.releaseYear === 'number' &&
      Number.isFinite(dev.releaseYear) &&
      dev.releaseYear > 1990
    ) {
      if (dev.releaseYear < minYear) minYear = dev.releaseYear;
      if (dev.releaseYear > maxYear) maxYear = dev.releaseYear;
    }
  }

  const connectivityOrder: ConnectivityFilterKey[] = ['wired', 'wireless', 'bluetooth'];
  const connectivityOptions = connectivityOrder.filter((k) => connectivitySet.has(k));

  const dpiBounds: RangeBounds | null =
    Number.isFinite(minDpi) && Number.isFinite(maxDpi)
      ? {
          min: minDpi,
          max: maxDpi,
          step: maxDpi - minDpi >= 2000 ? 1000 : maxDpi - minDpi >= 500 ? 100 : 50,
        }
      : null;

  const batteryBounds: RangeBounds | null =
    Number.isFinite(minBattery) && Number.isFinite(maxBattery)
      ? {
          min: minBattery,
          max: maxBattery,
          step: maxBattery - minBattery >= 100 ? 10 : 5,
        }
      : null;

  const yearBounds: RangeBounds | null =
    Number.isFinite(minYear) && Number.isFinite(maxYear)
      ? { min: minYear, max: maxYear, step: 1 }
      : null;

  const sortByCountDescThenName = (counts: Map<string, number>): string[] =>
    Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);

  return {
    wirelessPollingOptions: Array.from(wirelessSet).sort((a, b) => a - b),
    wiredPollingOptions: Array.from(wiredSet).sort((a, b) => a - b),
    sensorOptions: sortByCountDescThenName(sensorCounts),
    mainSwitchOptions: sortByCountDescThenName(switchCounts),
    connectivityOptions,
    dpiBounds,
    batteryBounds,
    yearBounds,
  };
}

function isRangeActive(
  range: [number, number] | null,
  bounds: RangeBounds | null
): range is [number, number] {
  if (!range || !bounds || bounds.max <= bounds.min) return false;
  return range[0] > bounds.min || range[1] < bounds.max;
}

function normalizeRange(
  next: [number, number],
  bounds: RangeBounds | null
): [number, number] | null {
  if (!bounds || bounds.max <= bounds.min) return null;
  if (next[0] <= bounds.min && next[1] >= bounds.max) return null;
  return next;
}

function countActiveDrawerFilters(filters: DrawerFilterState, meta: FilterMetadata): number {
  let count = 0;
  count += filters.wirelessPollingHz.length;
  count += filters.wiredPollingHz.length;
  count += filters.sensors.length;
  count += filters.mainSwitches.length;
  count += filters.connectivity.length;
  if (isRangeActive(filters.dpiRange, meta.dpiBounds)) count += 1;
  if (isRangeActive(filters.batteryRange, meta.batteryBounds)) count += 1;
  if (isRangeActive(filters.yearRange, meta.yearBounds)) count += 1;
  return count;
}

function filterDevicesList(
  devices: SupportedDeviceItem[],
  searchQuery: string,
  selectedBrand: string | null,
  drawerFilters: DrawerFilterState,
  meta: FilterMetadata
): SupportedDeviceItem[] {
  const tokens = searchQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const dpiActive = isRangeActive(drawerFilters.dpiRange, meta.dpiBounds);
  const batteryActive = isRangeActive(drawerFilters.batteryRange, meta.batteryBounds);
  const yearActive = isRangeActive(drawerFilters.yearRange, meta.yearBounds);

  return devices.filter((dev) => {
    if (selectedBrand && dev.brand !== selectedBrand) return false;

    if (
      drawerFilters.wirelessPollingHz.length > 0 &&
      !drawerFilters.wirelessPollingHz.includes(dev.maxPollingHzWireless)
    ) {
      return false;
    }

    if (
      drawerFilters.wiredPollingHz.length > 0 &&
      (dev.maxPollingHzWired == null ||
        !drawerFilters.wiredPollingHz.includes(dev.maxPollingHzWired))
    ) {
      return false;
    }

    if (
      drawerFilters.sensors.length > 0 &&
      (!dev.sensor || !drawerFilters.sensors.includes(dev.sensor.trim()))
    ) {
      return false;
    }

    if (
      drawerFilters.mainSwitches.length > 0 &&
      (!dev.mainSwitch || !drawerFilters.mainSwitches.includes(dev.mainSwitch.trim()))
    ) {
      return false;
    }

    if (drawerFilters.connectivity.length > 0) {
      const modes = extractConnectivityModes(dev);
      const matchesAny = drawerFilters.connectivity.some((req) => modes.includes(req));
      if (!matchesAny) return false;
    }

    if (dpiActive && drawerFilters.dpiRange) {
      if (
        typeof dev.maxDpi !== 'number' ||
        !Number.isFinite(dev.maxDpi) ||
        dev.maxDpi < drawerFilters.dpiRange[0] ||
        dev.maxDpi > drawerFilters.dpiRange[1]
      ) {
        return false;
      }
    }

    if (batteryActive && drawerFilters.batteryRange) {
      if (
        typeof dev.batteryCapacityMah !== 'number' ||
        !Number.isFinite(dev.batteryCapacityMah) ||
        dev.batteryCapacityMah < drawerFilters.batteryRange[0] ||
        dev.batteryCapacityMah > drawerFilters.batteryRange[1]
      ) {
        return false;
      }
    }

    if (yearActive && drawerFilters.yearRange) {
      if (
        typeof dev.releaseYear !== 'number' ||
        !Number.isFinite(dev.releaseYear) ||
        dev.releaseYear < drawerFilters.yearRange[0] ||
        dev.releaseYear > drawerFilters.yearRange[1]
      ) {
        return false;
      }
    }

    if (tokens.length > 0) {
      const editionText = (dev.editions ?? [])
        .map((ed) => {
          const colorText = ed.colors
            .map((c) => `${c.label} ${c.officialName ?? ''}`)
            .join(' ');
          return `${ed.label} ${ed.officialName ?? ''} ${colorText}`;
        })
        .join(' ');
      const variationText = (dev.variations ?? [])
        .map((v) => `${v.label} ${v.officialName ?? ''}`)
        .join(' ');
      const haystack = `${dev.displayName} ${dev.brand} ${dev.sensor ?? ''} ${dev.mainSwitch ?? ''} ${dev.id} ${editionText} ${variationText}`.toLowerCase();
      for (const token of tokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });
}

function toggleArrayValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function finiteReleaseYear(dev: SupportedDeviceItem): number | null {
  return typeof dev.releaseYear === 'number' && Number.isFinite(dev.releaseYear)
    ? dev.releaseYear
    : null;
}

function finiteWeightGrams(dev: SupportedDeviceItem): number | null {
  return typeof dev.weightGrams === 'number' &&
    Number.isFinite(dev.weightGrams) &&
    dev.weightGrams > 0
    ? dev.weightGrams
    : null;
}

function compareReleaseDescThenName(a: SupportedDeviceItem, b: SupportedDeviceItem): number {
  const aYear = finiteReleaseYear(a);
  const bYear = finiteReleaseYear(b);
  if (aYear !== null && bYear !== null && aYear !== bYear) {
    return bYear - aYear;
  }
  if (aYear === null && bYear !== null) return 1;
  if (aYear !== null && bYear === null) return -1;
  return a.displayName.localeCompare(b.displayName);
}

type WeightBracket = 'ultralight' | 'light' | 'mid' | 'heavy';

interface DeviceViewPrefEntry {
  brand: string;
  shape: string | null;
  sizeKey: ObjectiveSizeKey | null;
  weightBracket: WeightBracket | null;
  connectivity: ConnectivityFilterKey[];
  ts: number;
}

function normalizeShapePreferenceKey(shape: string | null | undefined): string | null {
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
  return key;
}

function getWeightBracket(weightGrams: number | null | undefined): WeightBracket | null {
  if (typeof weightGrams !== 'number' || !Number.isFinite(weightGrams) || weightGrams <= 0) {
    return null;
  }
  if (weightGrams < 48) return 'ultralight';
  if (weightGrams < 60) return 'light';
  if (weightGrams < 75) return 'mid';
  return 'heavy';
}

function loadViewPreferences(): DeviceViewPrefEntry[] {
  try {
    const raw = window.localStorage.getItem(VIEW_PREFS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const entries: DeviceViewPrefEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const brand = typeof obj.brand === 'string' ? obj.brand.trim() : '';
      if (!brand) continue;
      const shape = typeof obj.shape === 'string' ? obj.shape : null;
      const sizeKey =
        obj.sizeKey === 'xs' || obj.sizeKey === 's' || obj.sizeKey === 'm' || obj.sizeKey === 'l'
          ? obj.sizeKey
          : null;
      const weightBracket =
        obj.weightBracket === 'ultralight' ||
        obj.weightBracket === 'light' ||
        obj.weightBracket === 'mid' ||
        obj.weightBracket === 'heavy'
          ? obj.weightBracket
          : null;
      const connectivity = Array.isArray(obj.connectivity)
        ? obj.connectivity.filter(
            (c): c is ConnectivityFilterKey =>
              c === 'wired' || c === 'wireless' || c === 'bluetooth'
          )
        : [];
      const ts = typeof obj.ts === 'number' && Number.isFinite(obj.ts) ? obj.ts : 0;
      entries.push({ brand, shape, sizeKey, weightBracket, connectivity, ts });
    }
    return entries.slice(0, MAX_VIEW_PREF_ENTRIES);
  } catch {
    return [];
  }
}

function recordDeviceViewPreference(dev: SupportedDeviceItem): void {
  try {
    const entry: DeviceViewPrefEntry = {
      brand: dev.brand.trim(),
      shape: normalizeShapePreferenceKey(dev.shape),
      sizeKey: getObjectiveSizeKey(dev.dimensionsMm, dev.sizeClass),
      weightBracket: getWeightBracket(dev.weightGrams),
      connectivity: extractConnectivityModes(dev),
      ts: Date.now(),
    };
    const existing = loadViewPreferences();
    const next = [entry, ...existing].slice(0, MAX_VIEW_PREF_ENTRIES);
    window.localStorage.setItem(VIEW_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function generateRandomSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] || 1;
  }
  return Math.max(1, Math.floor(Math.random() * 0xffffffff) >>> 0);
}

function getInitialSessionSeed(): number {
  try {
    const saved = window.sessionStorage.getItem(RECOMMEND_SEED_SESSION_KEY);
    if (saved) {
      const parsed = Number.parseInt(saved, 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed >>> 0;
    }
    const created = generateRandomSeed();
    window.sessionStorage.setItem(RECOMMEND_SEED_SESSION_KEY, String(created));
    return created;
  } catch {
    return generateRandomSeed();
  }
}

function saveSessionSeed(seed: number): void {
  try {
    window.sessionStorage.setItem(RECOMMEND_SEED_SESSION_KEY, String(seed >>> 0));
  } catch {
    // Ignore sessionStorage restrictions
  }
}

function seededUnitFloat(seed: number, key: string): number {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // Mulberry32 finalizer
  h = (h + 0x6d2b79f5) >>> 0;
  let t = Math.imul(h ^ (h >>> 15), 1 | h);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function extractDeviceFamilyKey(dev: SupportedDeviceItem): string {
  const brandNorm = dev.brand.trim().toLowerCase();
  const stripped = dev.displayName
    .trim()
    .toLowerCase()
    .replace(brandNorm, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  const words = stripped.split(/\s+/).filter(Boolean);
  const familyToken = words.slice(0, 2).join(' ') || dev.id.toLowerCase();
  return `${brandNorm}:${familyToken}`;
}

function sortRecommendedDevices(
  devices: SupportedDeviceItem[],
  seed: number,
  viewPrefs: DeviceViewPrefEntry[]
): SupportedDeviceItem[] {
  if (devices.length <= 1) return [...devices];

  let maxYear = 0;
  for (const dev of devices) {
    const yr = finiteReleaseYear(dev);
    if (yr !== null && yr > maxYear) maxYear = yr;
  }
  if (maxYear <= 0) maxYear = new Date().getFullYear();

  // Aggregate recency-decayed browsing preference affinities
  const brandWeights = new Map<string, number>();
  const shapeWeights = new Map<string, number>();
  const sizeWeights = new Map<ObjectiveSizeKey, number>();
  const weightWeights = new Map<WeightBracket, number>();
  const connWeights = new Map<ConnectivityFilterKey, number>();
  let totalWeight = 0;

  viewPrefs.forEach((entry, idx) => {
    const decay = Math.pow(0.88, idx);
    totalWeight += decay;
    if (entry.brand) {
      const bKey = entry.brand.toLowerCase();
      brandWeights.set(bKey, (brandWeights.get(bKey) ?? 0) + decay);
    }
    if (entry.shape) {
      shapeWeights.set(entry.shape, (shapeWeights.get(entry.shape) ?? 0) + decay);
    }
    if (entry.sizeKey) {
      sizeWeights.set(entry.sizeKey, (sizeWeights.get(entry.sizeKey) ?? 0) + decay);
    }
    if (entry.weightBracket) {
      weightWeights.set(
        entry.weightBracket,
        (weightWeights.get(entry.weightBracket) ?? 0) + decay
      );
    }
    for (const c of entry.connectivity) {
      connWeights.set(c, (connWeights.get(c) ?? 0) + decay);
    }
  });

  const prefConfidence = totalWeight > 0 ? Math.min(1, viewPrefs.length / 4) : 0;

  interface ScoredDevice {
    dev: SupportedDeviceItem;
    baseScore: number;
    brandKey: string;
    familyKey: string;
  }

  const scored: ScoredDevice[] = devices.map((dev) => {
    // 1. Balanced recency (recent flagships compete evenly; older models gently taper)
    const yr = finiteReleaseYear(dev);
    let recencyScore = 2;
    if (yr !== null) {
      const age = Math.max(0, maxYear - yr);
      if (age === 0) recencyScore = 22;
      else if (age === 1) recencyScore = 20;
      else if (age === 2) recencyScore = 14;
      else if (age === 3) recencyScore = 8;
      else recencyScore = Math.max(2, 6 - age);
    }

    // 2. Staple / flagship presence (editions, colorways, modern wireless spec)
    const editionCount = dev.editions?.length ?? 0;
    const colorCount = dev.editions
      ? dev.editions.reduce((acc, ed) => acc + ed.colors.length, 0)
      : (dev.variations?.length ?? 0);
    const richnessScore = Math.min(
      14,
      Math.max(0, editionCount - 1) * 4 + Math.min(8, colorCount * 1.4)
    );
    const pollingSignal =
      dev.maxPollingHzWireless >= 4000 ? 6 : dev.maxPollingHzWireless >= 1000 ? 3 : 0;
    const hardwareSignal = dev.sensor ? 2 : 0;

    // 3. Personalized preference boost (from localStorage view history)
    let prefBoost = 0;
    if (totalWeight > 0 && prefConfidence > 0) {
      const bKey = dev.brand.trim().toLowerCase();
      const sKey = normalizeShapePreferenceKey(dev.shape);
      const szKey = getObjectiveSizeKey(dev.dimensionsMm, dev.sizeClass);
      const wKey = getWeightBracket(dev.weightGrams);
      const cModes = extractConnectivityModes(dev);

      if (bKey) {
        prefBoost += ((brandWeights.get(bKey) ?? 0) / totalWeight) * 10;
      }
      if (sKey) {
        prefBoost += ((shapeWeights.get(sKey) ?? 0) / totalWeight) * 14;
      }
      if (szKey) {
        prefBoost += ((sizeWeights.get(szKey) ?? 0) / totalWeight) * 12;
      }
      if (wKey) {
        prefBoost += ((weightWeights.get(wKey) ?? 0) / totalWeight) * 10;
      }
      if (cModes.length > 0) {
        let bestConnRatio = 0;
        for (const mode of cModes) {
          const ratio = (connWeights.get(mode) ?? 0) / totalWeight;
          if (ratio > bestConnRatio) bestConnRatio = ratio;
        }
        prefBoost += bestConnRatio * 6;
      }
      prefBoost *= prefConfidence;
    }

    // 4. Session-stable seeded exploration jitter
    const jitter = seededUnitFloat(seed, dev.id) * 18;

    return {
      dev,
      baseScore: recencyScore + richnessScore + pollingSignal + hardwareSignal + prefBoost + jitter,
      brandKey: dev.brand.trim().toLowerCase(),
      familyKey: extractDeviceFamilyKey(dev),
    };
  });

  // Initial sort by base score descending
  scored.sort(
    (a, b) => b.baseScore - a.baseScore || a.dev.displayName.localeCompare(b.dev.displayName)
  );

  // Greedy diversity / anti-clumping pass so identical brands or model families don't cluster
  const remaining = [...scored];
  const result: SupportedDeviceItem[] = [];
  const recentBrands: string[] = [];
  const recentFamilies: string[] = [];
  const WINDOW = 12;

  while (remaining.length > 0) {
    const limit = Math.min(WINDOW, remaining.length);
    let bestIdx = 0;
    let bestEffective = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < limit; i += 1) {
      const cand = remaining[i];
      let penalty = 0;
      const n = recentBrands.length;

      if (n >= 1 && recentBrands[n - 1] === cand.brandKey) {
        penalty += 26;
      } else if (n >= 2 && recentBrands[n - 2] === cand.brandKey) {
        penalty += 12;
      }

      // Limit brand saturation across recent 5 cards
      let recentBrandCount = 0;
      for (let j = Math.max(0, n - 5); j < n; j += 1) {
        if (recentBrands[j] === cand.brandKey) recentBrandCount += 1;
      }
      if (recentBrandCount >= 2) {
        penalty += 10 * (recentBrandCount - 1);
      }

      // Avoid placing same model family close together
      for (let j = Math.max(0, recentFamilies.length - 3); j < recentFamilies.length; j += 1) {
        if (recentFamilies[j] === cand.familyKey) {
          penalty += 22;
          break;
        }
      }

      const effective = cand.baseScore - penalty;
      if (effective > bestEffective) {
        bestEffective = effective;
        bestIdx = i;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    result.push(picked.dev);
    recentBrands.push(picked.brandKey);
    recentFamilies.push(picked.familyKey);
  }

  return result;
}

function parseNumberListParam(params: URLSearchParams, key: string): number[] {
  const rawValues = params.getAll(key);
  const set = new Set<number>();
  for (const raw of rawValues) {
    for (const part of raw.split(',')) {
      const n = Number(part.trim());
      if (Number.isFinite(n) && n > 0) set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function parseStringListParam(params: URLSearchParams, key: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of params.getAll(key)) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

function parseConnectivityListParam(params: URLSearchParams, key: string): ConnectivityFilterKey[] {
  const seen = new Set<ConnectivityFilterKey>();
  const out: ConnectivityFilterKey[] = [];
  for (const raw of params.getAll(key)) {
    for (const part of raw.split(',')) {
      const tok = part.trim().toLowerCase();
      if (
        (tok === 'wired' || tok === 'wireless' || tok === 'bluetooth') &&
        !seen.has(tok)
      ) {
        seen.add(tok);
        out.push(tok);
      }
    }
  }
  return out;
}

function parseRangeParam(params: URLSearchParams, key: string): [number, number] | null {
  const raw = params.get(key);
  if (!raw) return null;
  const match = raw.trim().match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const lo = Number(match[1]);
  const hi = Number(match[2]);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  return lo <= hi ? [lo, hi] : [hi, lo];
}

function parseDevicesUrlSearch(search: string): {
  searchQuery: string;
  filters: DrawerFilterState;
  sortBy: DeviceSortOption;
  modelId: string | null;
} {
  const params = new URLSearchParams(search);
  const searchQuery = params.get('q') ?? '';
  const rawSort = params.get('sort') as DeviceSortOption | null;
  const sortBy: DeviceSortOption =
    rawSort && VALID_SORT_OPTIONS.has(rawSort) ? rawSort : DEFAULT_SORT_OPTION;
  const rawModel = params.get('model')?.trim() ?? '';
  const modelId = rawModel.length > 0 ? rawModel : null;

  const filters: DrawerFilterState = {
    wirelessPollingHz: parseNumberListParam(params, 'w_hz'),
    wiredPollingHz: parseNumberListParam(params, 'c_hz'),
    sensors: parseStringListParam(params, 'sensor'),
    mainSwitches: parseStringListParam(params, 'sw'),
    connectivity: parseConnectivityListParam(params, 'conn'),
    dpiRange: parseRangeParam(params, 'dpi'),
    batteryRange: parseRangeParam(params, 'bat'),
    yearRange: parseRangeParam(params, 'yr'),
  };

  return { searchQuery, filters, sortBy, modelId };
}

function serializeDevicesUrlSearch(
  searchQuery: string,
  filters: DrawerFilterState,
  sortBy: DeviceSortOption,
  meta: FilterMetadata,
  selectedModelId?: string | null
): string {
  const params = new URLSearchParams();

  const trimmedQ = searchQuery.trim();
  if (trimmedQ) {
    params.set('q', trimmedQ);
  }
  if (filters.wirelessPollingHz.length > 0) {
    params.set(
      'w_hz',
      [...filters.wirelessPollingHz].sort((a, b) => a - b).join(',')
    );
  }
  if (filters.wiredPollingHz.length > 0) {
    params.set(
      'c_hz',
      [...filters.wiredPollingHz].sort((a, b) => a - b).join(',')
    );
  }
  for (const s of filters.sensors) {
    params.append('sensor', s);
  }
  for (const sw of filters.mainSwitches) {
    params.append('sw', sw);
  }
  if (filters.connectivity.length > 0) {
    params.set('conn', filters.connectivity.join(','));
  }
  if (isRangeActive(filters.dpiRange, meta.dpiBounds)) {
    params.set('dpi', `${filters.dpiRange[0]}-${filters.dpiRange[1]}`);
  }
  if (isRangeActive(filters.batteryRange, meta.batteryBounds)) {
    params.set('bat', `${filters.batteryRange[0]}-${filters.batteryRange[1]}`);
  }
  if (isRangeActive(filters.yearRange, meta.yearBounds)) {
    params.set('yr', `${filters.yearRange[0]}-${filters.yearRange[1]}`);
  }
  if (sortBy !== DEFAULT_SORT_OPTION) {
    params.set('sort', sortBy);
  }
  const trimmedModel = selectedModelId?.trim();
  if (trimmedModel) {
    params.set('model', trimmedModel);
  }

  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function computeSearchRelevance(dev: SupportedDeviceItem, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;
  const tokens = q.split(/\s+/).filter(Boolean);

  const name = dev.displayName.trim().toLowerCase();
  const brand = dev.brand.trim().toLowerCase();
  const idLower = dev.id.trim().toLowerCase();
  const fullName = brand && !name.startsWith(brand) ? `${brand} ${name}` : name;
  const strippedName = brand && name.startsWith(brand) ? name.slice(brand.length).trim() : name;

  // Tier 1: Exact match on model name, brand+model, stripped name, or device ID
  if (name === q || strippedName === q || fullName === q || idLower === q) {
    return 100;
  }

  // Tier 2: Prefix match on model name or brand+model
  if (name.startsWith(q) || strippedName.startsWith(q) || fullName.startsWith(q)) {
    return 86;
  }

  // Tier 3: Contiguous phrase match inside model name (higher if on a word boundary)
  if (name.includes(q) || strippedName.includes(q) || fullName.includes(q)) {
    const boundaryRe = new RegExp(`(^|[\\s\\-_/(])${escapeRegExp(q)}($|[\\s\\-_/)])`);
    if (boundaryRe.test(name) || boundaryRe.test(strippedName) || boundaryRe.test(fullName)) {
      return 78;
    }
    return 70;
  }

  // Tier 4: All query tokens appear in model name / brand+model
  if (tokens.length > 0 && tokens.every((tok) => fullName.includes(tok))) {
    let bonus = 0;
    for (const tok of tokens) {
      const tokenBoundaryRe = new RegExp(`(^|[\\s\\-_/(])${escapeRegExp(tok)}($|[\\s\\-_/)])`);
      if (tokenBoundaryRe.test(name) || tokenBoundaryRe.test(strippedName)) {
        bonus += 3;
      } else if (name.includes(tok)) {
        bonus += 1;
      }
    }
    return 54 + Math.min(12, bonus);
  }

  // Tier 5: Edition or variation official name / label match
  const editionTexts: string[] = [];
  if (dev.editions) {
    for (const ed of dev.editions) {
      if (ed.label) editionTexts.push(ed.label.toLowerCase());
      if (ed.officialName) editionTexts.push(ed.officialName.toLowerCase());
      for (const c of ed.colors) {
        if (c.label) editionTexts.push(c.label.toLowerCase());
        if (c.officialName) editionTexts.push(c.officialName.toLowerCase());
      }
    }
  }
  if (dev.variations) {
    for (const v of dev.variations) {
      if (v.label) editionTexts.push(v.label.toLowerCase());
      if (v.officialName) editionTexts.push(v.officialName.toLowerCase());
    }
  }
  const editionHay = editionTexts.join(' ');
  if (editionHay && (editionHay.includes(q) || tokens.every((tok) => editionHay.includes(tok)))) {
    return 36;
  }

  // Tier 6: Brand-only match
  if (brand && (brand.includes(q) || tokens.every((tok) => brand.includes(tok)))) {
    return 24;
  }

  // Tier 7: Sensor / switch / other metadata match
  return 10;
}

function sortDevicesList(
  devices: SupportedDeviceItem[],
  sortBy: DeviceSortOption,
  recommendSeed: number,
  viewPrefs: DeviceViewPrefEntry[]
): SupportedDeviceItem[] {
  if (sortBy === 'recommended') {
    return sortRecommendedDevices(devices, recommendSeed, viewPrefs);
  }
  const copy = [...devices];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'release_desc':
        return compareReleaseDescThenName(a, b);
      case 'release_asc': {
        const aYear = finiteReleaseYear(a);
        const bYear = finiteReleaseYear(b);
        if (aYear !== null && bYear !== null && aYear !== bYear) {
          return aYear - bYear;
        }
        if (aYear === null && bYear !== null) return 1;
        if (aYear !== null && bYear === null) return -1;
        return a.displayName.localeCompare(b.displayName);
      }
      case 'weight_asc': {
        const aW = finiteWeightGrams(a);
        const bW = finiteWeightGrams(b);
        if (aW !== null && bW !== null && aW !== bW) {
          return aW - bW;
        }
        if (aW === null && bW !== null) return 1;
        if (aW !== null && bW === null) return -1;
        return compareReleaseDescThenName(a, b);
      }
      case 'weight_desc': {
        const aW = finiteWeightGrams(a);
        const bW = finiteWeightGrams(b);
        if (aW !== null && bW !== null && aW !== bW) {
          return bW - aW;
        }
        if (aW === null && bW !== null) return 1;
        if (aW !== null && bW === null) return -1;
        return compareReleaseDescThenName(a, b);
      }
      case 'name_asc':
        return a.displayName.localeCompare(b.displayName);
    }
  });
  return copy;
}

export const WebDevicesPage: React.FC<WebDevicesPageProps> = ({
  mode = 'web',
  onBackToHome,
  onBack,
  onOpenFinder,
  onOpenCompare,
  onEnterDemo,
  onOpenAbout,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  selectedBrandSlug = null,
  onSelectBrandSlug,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
  appCatalogItems,
  colorPresetsMap: externalColorPresetsMap,
  editionPresetsMap: externalEditionPresetsMap,
}) => {
  const { lang, t } = useI18n();
  const isAppMode = mode === 'app';

  const initialUrlState = useMemo(
    () =>
      !isAppMode && typeof window !== 'undefined'
        ? parseDevicesUrlSearch(window.location.search)
        : {
            searchQuery: '',
            filters: EMPTY_DRAWER_FILTERS,
            sortBy: DEFAULT_SORT_OPTION,
            modelId: null as string | null,
          },
    // Intentionally read initial URL query once at mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [webDevices, setWebDevices] = useState<SupportedDeviceItem[]>([]);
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

  const [searchQuery, setSearchQuery] = useState<string>(initialUrlState.searchQuery);
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<DeviceSortOption>(initialUrlState.sortBy);
  const [appliedFilters, setAppliedFilters] = useState<DrawerFilterState>(initialUrlState.filters);
  const [draftFilters, setDraftFilters] = useState<DrawerFilterState>(initialUrlState.filters);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState<boolean>(false);
  const [isSensorsExpanded, setIsSensorsExpanded] = useState<boolean>(false);
  const [isSwitchesExpanded, setIsSwitchesExpanded] = useState<boolean>(false);
  const [pinnedSensors, setPinnedSensors] = useState<string[]>([]);
  const [pinnedSwitches, setPinnedSwitches] = useState<string[]>([]);

  // Session-stable seed & preference snapshot for recommended sort (modal open/close never reshuffles)
  const [recommendSeed, setRecommendSeed] = useState<number>(() => getInitialSessionSeed());
  const [recommendPrefs, setRecommendPrefs] = useState<DeviceViewPrefEntry[]>(() =>
    loadViewPreferences()
  );
  const [shuffleSpinCount, setShuffleSpinCount] = useState<number>(0);

  const [selectedSpecsModal, setSelectedSpecsModal] = useState<{
    device: SupportedDeviceItem;
    initialEditionId: string | null;
    initialVariationId: string | null;
  } | null>(null);
  const [pendingUrlModelId, setPendingUrlModelId] = useState<string | null>(
    () => initialUrlState.modelId
  );
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [failedBrandLogos, setFailedBrandLogos] = useState<Record<string, boolean>>({});
  const [canScrollBrands, setCanScrollBrands] = useState<boolean>(false);
  const [isDraggingBrands, setIsDraggingBrands] = useState<boolean>(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const mountedRef = useRef<boolean>(true);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const brandScrollRef = useRef<HTMLDivElement | null>(null);
  const brandMarqueePrimarySetRef = useRef<HTMLDivElement | null>(null);
  const brandScrollPosRef = useRef<number>(0);
  const brandMarqueePausedRef = useRef<boolean>(false);
  const brandMarqueeResumeTimerRef = useRef<number | null>(null);
  const brandProgrammaticScrollRef = useRef<boolean>(false);
  const brandDragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    lastX: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    lastX: 0,
    moved: false,
  });
  const brandTouchDragRef = useRef<{
    active: boolean;
    startX: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    moved: false,
  });
  const suppressBrandClickRef = useRef<boolean>(false);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [isSpecCompareModalOpen, setIsSpecCompareModalOpen] = useState<boolean>(false);

  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load color & edition presets when in app mode and no external maps were provided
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

  // Fetch /api/devices when in web mode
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
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: unknown = await res.json();
        const parsed = parseDevicesPayload(json);
        if (!mountedRef.current) return;
        setWebDevices(expandDevicesWithEditions(parsed));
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

  const appDevices = useMemo(() => {
    if (!isAppMode) return [];
    const rawItems = Array.isArray(appCatalogItems) ? appCatalogItems : [];
    const converted = rawItems.map((item) =>
      catalogItemToSupportedDevice(item, effectiveColorPresetsMap, effectiveEditionPresetsMap)
    );
    return expandDevicesWithEditions(converted);
  }, [isAppMode, appCatalogItems, effectiveColorPresetsMap, effectiveEditionPresetsMap]);

  const devices = isAppMode ? appDevices : webDevices;
  const status: 'loading' | 'ready' | 'error' = isAppMode
    ? appPresetsLoaded
      ? 'ready'
      : 'loading'
    : webStatus;

  const filterMeta = useMemo(() => computeFilterMetadata(devices), [devices]);

  // Dynamically extract unique brands and counts from expanded dataset (never hardcoded)
  const brandStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const dev of devices) {
      const key = dev.brand.trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  }, [devices]);

  const handleSelectBrand = useCallback(
    (nextBrand: string | null) => {
      setSelectedBrand(nextBrand);
      if (!isAppMode && onSelectBrandSlug) {
        const nextSlug = nextBrand ? toBrandSlug(nextBrand) || null : null;
        onSelectBrandSlug(nextSlug);
      }
    },
    [isAppMode, onSelectBrandSlug]
  );

  // App mode: clear selectedBrand if catalog changes and no longer includes it
  useEffect(() => {
    if (!isAppMode) return;
    if (selectedBrand && !brandStats.some((b) => b.brand === selectedBrand)) {
      setSelectedBrand(null);
    }
  }, [isAppMode, brandStats, selectedBrand]);

  // Web mode: sync URL brand slug -> selected brand once devices finish loading
  useEffect(() => {
    if (isAppMode || status !== 'ready') return;

    const normalizedTarget = selectedBrandSlug ? toBrandSlug(selectedBrandSlug) : '';
    if (!normalizedTarget) {
      setSelectedBrand((prev) => (prev === null ? prev : null));
      return;
    }

    const matched = brandStats.find((b) => toBrandSlug(b.brand) === normalizedTarget);
    if (matched) {
      setSelectedBrand((prev) => (prev === matched.brand ? prev : matched.brand));
      return;
    }

    // Unknown brand slug after dataset loaded: fall back to All and normalize URL with replaceState
    setSelectedBrand((prev) => (prev === null ? prev : null));
    if (brandStats.length > 0 && onSelectBrandSlug) {
      onSelectBrandSlug(null, { replace: true });
    }
  }, [isAppMode, status, selectedBrandSlug, brandStats, onSelectBrandSlug]);

  // Web mode: restore search, filters, sort, and shared ?model= on browser Back / Forward (popstate)
  useEffect(() => {
    if (isAppMode) return;
    const handlePopState = () => {
      const parsed = parseDevicesUrlSearch(window.location.search);
      setSearchQuery(parsed.searchQuery);
      setAppliedFilters(parsed.filters);
      setDraftFilters(parsed.filters);
      setSortBy(parsed.sortBy);
      if (parsed.modelId) {
        setPendingUrlModelId(parsed.modelId);
      } else {
        setPendingUrlModelId(null);
        setSelectedSpecsModal(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isAppMode]);

  // Web mode: resolve ?model=<deviceId> deep-link once devices finish loading
  useEffect(() => {
    if (isAppMode || status !== 'ready' || !pendingUrlModelId) return;
    const targetLower = pendingUrlModelId.toLowerCase();
    const matched =
      devices.find((d) => d.id === pendingUrlModelId) ??
      devices.find((d) => d.id.toLowerCase() === targetLower);
    if (matched) {
      setSelectedSpecsModal({
        device: matched,
        initialEditionId: null,
        initialVariationId: null,
      });
    }
    setPendingUrlModelId(null);
  }, [isAppMode, status, devices, pendingUrlModelId]);

  // Web mode: sync active search, drawer filters, sort, and open modal ?model= -> URL query params via replaceState
  useEffect(() => {
    if (isAppMode || status !== 'ready' || pendingUrlModelId !== null) return;
    const nextSearch = serializeDevicesUrlSearch(
      searchQuery,
      appliedFilters,
      sortBy,
      filterMeta,
      selectedSpecsModal?.device.id ?? null
    );
    if (window.location.search !== nextSearch) {
      const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  }, [
    isAppMode,
    status,
    pendingUrlModelId,
    searchQuery,
    appliedFilters,
    sortBy,
    filterMeta,
    selectedSpecsModal,
  ]);

  // Track prefers-reduced-motion so auto-scroll is disabled when reduced motion is requested
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setPrefersReducedMotion(mq.matches);
    handleChange();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  const clearBrandResumeTimer = useCallback(() => {
    if (brandMarqueeResumeTimerRef.current !== null) {
      window.clearTimeout(brandMarqueeResumeTimerRef.current);
      brandMarqueeResumeTimerRef.current = null;
    }
  }, []);

  const pauseBrandMarquee = useCallback(() => {
    brandMarqueePausedRef.current = true;
    clearBrandResumeTimer();
  }, [clearBrandResumeTimer]);

  const scheduleBrandMarqueeResume = useCallback(() => {
    clearBrandResumeTimer();
    brandMarqueeResumeTimerRef.current = window.setTimeout(() => {
      brandMarqueeResumeTimerRef.current = null;
      const el = brandScrollRef.current;
      const cycleWidth = brandMarqueePrimarySetRef.current?.offsetWidth ?? 0;
      if (el) {
        brandScrollPosRef.current =
          cycleWidth > 0 ? wrapMarqueePosition(el.scrollLeft, cycleWidth) : el.scrollLeft;
      }
      brandMarqueePausedRef.current = false;
    }, BRAND_MARQUEE_RESUME_MS);
  }, [clearBrandResumeTimer]);

  useEffect(() => () => clearBrandResumeTimer(), [clearBrandResumeTimer]);

  // Observe whether the primary brand set overflows the horizontal strip
  useEffect(() => {
    const el = brandScrollRef.current;
    const primarySet = brandMarqueePrimarySetRef.current;
    if (!el || !primarySet) {
      setCanScrollBrands(false);
      return;
    }
    const updateScrollable = () => {
      setCanScrollBrands(primarySet.offsetWidth > el.clientWidth + 1);
    };
    updateScrollable();

    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollable) : null;
    ro?.observe(el);
    ro?.observe(primarySet);
    window.addEventListener('resize', updateScrollable);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollable);
    };
  }, [brandStats, status]);

  // Constant-speed right-to-left seamless infinite marquee via requestAnimationFrame
  useEffect(() => {
    if (status !== 'ready' || !canScrollBrands || prefersReducedMotion) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(Math.max(0, now - lastTime), 64);
      lastTime = now;

      const el = brandScrollRef.current;
      const primarySet = brandMarqueePrimarySetRef.current;
      if (el && primarySet && !brandMarqueePausedRef.current) {
        const cycleWidth = primarySet.offsetWidth;
        if (cycleWidth > 0) {
          const nextPos = wrapMarqueePosition(
            brandScrollPosRef.current + (dtMs / 1000) * BRAND_MARQUEE_PX_PER_SEC,
            cycleWidth
          );
          brandScrollPosRef.current = nextPos;
          brandProgrammaticScrollRef.current = true;
          el.scrollLeft = nextPos;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [status, canScrollBrands, prefersReducedMotion]);

  const handleBrandPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = brandScrollRef.current;
    if (!el) return;
    suppressBrandClickRef.current = false;
    brandDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      moved: false,
    };
  }, []);

  const handleBrandPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = brandDragRef.current;
      if (!drag.active) return;
      const el = brandScrollRef.current;
      if (!el) return;
      const totalDeltaX = e.clientX - drag.startX;
      if (!drag.moved && Math.abs(totalDeltaX) >= BRAND_DRAG_THRESHOLD_PX) {
        drag.moved = true;
        suppressBrandClickRef.current = true;
        setIsDraggingBrands(true);
        pauseBrandMarquee();
        brandScrollPosRef.current = el.scrollLeft;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unavailable
        }
      }
      if (drag.moved) {
        const stepDx = e.clientX - drag.lastX;
        drag.lastX = e.clientX;
        const cycleWidth = brandMarqueePrimarySetRef.current?.offsetWidth ?? 0;
        const rawNext = brandScrollPosRef.current - stepDx;
        const nextPos =
          canScrollBrands && cycleWidth > 0
            ? wrapMarqueePosition(rawNext, cycleWidth)
            : Math.max(0, rawNext);
        brandScrollPosRef.current = nextPos;
        brandProgrammaticScrollRef.current = true;
        el.scrollLeft = nextPos;
      }
    },
    [canScrollBrands, pauseBrandMarquee]
  );

  const finishBrandDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = brandDragRef.current;
      if (!drag.active) return;
      const wasMoved = drag.moved;
      const capturedId = drag.pointerId;
      drag.active = false;
      drag.pointerId = null;
      drag.moved = false;
      if (wasMoved) {
        setIsDraggingBrands(false);
        const el = brandScrollRef.current;
        if (el && capturedId !== null) {
          try {
            if (el.hasPointerCapture(capturedId)) {
              el.releasePointerCapture(capturedId);
            }
          } catch {
            // Ignore release errors
          }
        }
        scheduleBrandMarqueeResume();
        // Clear click suppression after the trailing click event fires
        window.setTimeout(() => {
          suppressBrandClickRef.current = false;
        }, 0);
      }
    },
    [scheduleBrandMarqueeResume]
  );

  const handleBrandTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    brandTouchDragRef.current = {
      active: true,
      startX: touch.clientX,
      moved: false,
    };
  }, []);

  const handleBrandTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const touchDrag = brandTouchDragRef.current;
      const touch = e.touches[0];
      if (!touchDrag.active || !touch) return;
      if (!touchDrag.moved && Math.abs(touch.clientX - touchDrag.startX) >= BRAND_DRAG_THRESHOLD_PX) {
        touchDrag.moved = true;
        pauseBrandMarquee();
      }
    },
    [pauseBrandMarquee]
  );

  const finishBrandTouch = useCallback(() => {
    const touchDrag = brandTouchDragRef.current;
    if (!touchDrag.active) return;
    const wasMoved = touchDrag.moved;
    touchDrag.active = false;
    touchDrag.moved = false;
    if (wasMoved) {
      scheduleBrandMarqueeResume();
    }
  }, [scheduleBrandMarqueeResume]);

  // Non-passive horizontal wheel listener for seamless bidirectional wrapping without passive warnings
  useEffect(() => {
    const el = brandScrollRef.current;
    if (!el || status !== 'ready' || !canScrollBrands) return;

    const handleWheel = (e: WheelEvent) => {
      const hasHorizontalDelta = Math.abs(e.deltaX) > 0 || (e.shiftKey && Math.abs(e.deltaY) > 0);
      if (!hasHorizontalDelta) return;
      const cycleWidth = brandMarqueePrimarySetRef.current?.offsetWidth ?? 0;
      if (cycleWidth <= 0) return;

      e.preventDefault();
      pauseBrandMarquee();
      const delta = Math.abs(e.deltaX) > 0 ? e.deltaX : e.deltaY;
      const nextPos = wrapMarqueePosition(el.scrollLeft + delta, cycleWidth);
      brandScrollPosRef.current = nextPos;
      brandProgrammaticScrollRef.current = true;
      el.scrollLeft = nextPos;
      scheduleBrandMarqueeResume();
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [status, canScrollBrands, pauseBrandMarquee, scheduleBrandMarqueeResume]);

  const handleBrandNativeScroll = useCallback(() => {
    const el = brandScrollRef.current;
    if (!el) return;

    if (brandProgrammaticScrollRef.current) {
      brandProgrammaticScrollRef.current = false;
      if (Math.abs(el.scrollLeft - brandScrollPosRef.current) <= 2) {
        return;
      }
    }

    const cycleWidth = brandMarqueePrimarySetRef.current?.offsetWidth ?? 0;
    const prevPos = brandScrollPosRef.current;
    let nextPos = el.scrollLeft;

    if (canScrollBrands && cycleWidth > 0) {
      if (nextPos >= cycleWidth) {
        nextPos = wrapMarqueePosition(nextPos, cycleWidth);
        brandProgrammaticScrollRef.current = true;
        el.scrollLeft = nextPos;
      } else if (nextPos <= 1 && prevPos > nextPos) {
        nextPos = wrapMarqueePosition(nextPos + cycleWidth - 1, cycleWidth);
        brandProgrammaticScrollRef.current = true;
        el.scrollLeft = nextPos;
      }
    }

    brandScrollPosRef.current = nextPos;
    pauseBrandMarquee();
    if (!brandDragRef.current.moved && !brandTouchDragRef.current.moved) {
      scheduleBrandMarqueeResume();
    }
  }, [canScrollBrands, pauseBrandMarquee, scheduleBrandMarqueeResume]);

  // Close filter drawer on Escape & lock background scroll when open
  useEffect(() => {
    if (!isFilterDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFilterDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFilterDrawerOpen]);

  const compareDevices = useMemo(() => {
    if (compareIds.length === 0) return [];
    const byId = new Map<string, SupportedDeviceItem>();
    for (const d of devices) {
      byId.set(d.id, d);
    }
    return compareIds
      .map((id) => byId.get(id))
      .filter((d): d is SupportedDeviceItem => Boolean(d));
  }, [compareIds, devices]);

  const handleToggleCompareId = useCallback((deviceId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(deviceId)) {
        return prev.filter((id) => id !== deviceId);
      }
      if (prev.length >= MAX_COMPARE_TRAY_ITEMS) {
        return prev;
      }
      return [...prev, deviceId];
    });
  }, []);

  useEffect(() => {
    if (!isSpecCompareModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSpecCompareModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSpecCompareModalOpen]);

  const handleAboutLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenAbout) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenAbout();
    },
    [onOpenAbout]
  );

  const handleContactLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenContact) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenContact();
    },
    [onOpenContact]
  );

  const handleTermsLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenTerms) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenTerms();
    },
    [onOpenTerms]
  );

  const handlePrivacyLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenPrivacy) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenPrivacy();
    },
    [onOpenPrivacy]
  );

  const handleRetry = useCallback(() => {
    setFetchNonce((n) => n + 1);
  }, []);

  const handleOpenDrawer = useCallback(() => {
    setDraftFilters(appliedFilters);
    setIsSensorsExpanded(false);
    setIsSwitchesExpanded(false);
    setPinnedSensors(appliedFilters.sensors);
    setPinnedSwitches(appliedFilters.mainSwitches);
    setIsFilterDrawerOpen(true);
  }, [appliedFilters]);

  const handleApplyDrawer = useCallback(() => {
    setAppliedFilters(draftFilters);
    setIsFilterDrawerOpen(false);
  }, [draftFilters]);

  const handleResetDraft = useCallback(() => {
    setDraftFilters(EMPTY_DRAWER_FILTERS);
    setPinnedSensors([]);
    setPinnedSwitches([]);
  }, []);

  const handleClearDrawerFilters = useCallback(() => {
    setAppliedFilters(EMPTY_DRAWER_FILTERS);
    setDraftFilters(EMPTY_DRAWER_FILTERS);
  }, []);

  const handleResetAllFilters = useCallback(() => {
    setSearchQuery('');
    handleSelectBrand(null);
    setAppliedFilters(EMPTY_DRAWER_FILTERS);
    setDraftFilters(EMPTY_DRAWER_FILTERS);
  }, [handleSelectBrand]);

  const activeDrawerFilterCount = useMemo(
    () => countActiveDrawerFilters(appliedFilters, filterMeta),
    [appliedFilters, filterMeta]
  );

  const draftActiveCount = useMemo(
    () => countActiveDrawerFilters(draftFilters, filterMeta),
    [draftFilters, filterMeta]
  );

  const hasActiveFilters =
    searchQuery.trim().length > 0 || selectedBrand !== null || activeDrawerFilterCount > 0;

  const filteredDevices = useMemo(() => {
    const matched = filterDevicesList(
      devices,
      searchQuery,
      selectedBrand,
      appliedFilters,
      filterMeta
    );
    const sorted = sortDevicesList(matched, sortBy, recommendSeed, recommendPrefs);
    const trimmedQ = searchQuery.trim();
    if (!trimmedQ) return sorted;

    // Relevance-first ranking when searching; ties preserve the active sortBy order
    const scores = new Map<string, number>();
    for (const dev of sorted) {
      scores.set(dev.id, computeSearchRelevance(dev, trimmedQ));
    }
    return [...sorted].sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
  }, [
    devices,
    searchQuery,
    selectedBrand,
    appliedFilters,
    filterMeta,
    sortBy,
    recommendSeed,
    recommendPrefs,
  ]);

  const handleReshuffleRecommended = useCallback(() => {
    setRecommendSeed((prev) => {
      let next = generateRandomSeed();
      if (next === prev) {
        next = ((prev + 0x9e3779b9) >>> 0) || 1;
      }
      saveSessionSeed(next);
      return next;
    });
    setRecommendPrefs(loadViewPreferences());
    setShuffleSpinCount((c) => c + 1);
  }, []);

  const draftMatchCount = useMemo(
    () =>
      isFilterDrawerOpen
        ? filterDevicesList(devices, searchQuery, selectedBrand, draftFilters, filterMeta).length
        : filteredDevices.length,
    [
      isFilterDrawerOpen,
      devices,
      searchQuery,
      selectedBrand,
      draftFilters,
      filterMeta,
      filteredDevices.length,
    ]
  );

  // Per-option match counts inside filter drawer (for zero-result prevention UX)
  const draftFacetCounts = useMemo(() => {
    const wirelessPolling = new Map<number, number>();
    const wiredPolling = new Map<number, number>();
    const sensors = new Map<string, number>();
    const mainSwitches = new Map<string, number>();
    const connectivity = new Map<ConnectivityFilterKey, number>();

    if (!isFilterDrawerOpen) {
      return { wirelessPolling, wiredPolling, sensors, mainSwitches, connectivity };
    }

    const poolForWireless = filterDevicesList(
      devices,
      searchQuery,
      selectedBrand,
      { ...draftFilters, wirelessPollingHz: [] },
      filterMeta
    );
    for (const dev of poolForWireless) {
      if (
        typeof dev.maxPollingHzWireless === 'number' &&
        Number.isFinite(dev.maxPollingHzWireless) &&
        dev.maxPollingHzWireless > 0
      ) {
        wirelessPolling.set(
          dev.maxPollingHzWireless,
          (wirelessPolling.get(dev.maxPollingHzWireless) ?? 0) + 1
        );
      }
    }

    const poolForWired = filterDevicesList(
      devices,
      searchQuery,
      selectedBrand,
      { ...draftFilters, wiredPollingHz: [] },
      filterMeta
    );
    for (const dev of poolForWired) {
      if (
        typeof dev.maxPollingHzWired === 'number' &&
        Number.isFinite(dev.maxPollingHzWired) &&
        dev.maxPollingHzWired > 0
      ) {
        wiredPolling.set(
          dev.maxPollingHzWired,
          (wiredPolling.get(dev.maxPollingHzWired) ?? 0) + 1
        );
      }
    }

    const poolForSensors = filterDevicesList(
      devices,
      searchQuery,
      selectedBrand,
      { ...draftFilters, sensors: [] },
      filterMeta
    );
    for (const dev of poolForSensors) {
      const key = dev.sensor?.trim();
      if (key) {
        sensors.set(key, (sensors.get(key) ?? 0) + 1);
      }
    }

    const poolForSwitches = filterDevicesList(
      devices,
      searchQuery,
      selectedBrand,
      { ...draftFilters, mainSwitches: [] },
      filterMeta
    );
    for (const dev of poolForSwitches) {
      const key = dev.mainSwitch?.trim();
      if (key) {
        mainSwitches.set(key, (mainSwitches.get(key) ?? 0) + 1);
      }
    }

    const poolForConnectivity = filterDevicesList(
      devices,
      searchQuery,
      selectedBrand,
      { ...draftFilters, connectivity: [] },
      filterMeta
    );
    for (const dev of poolForConnectivity) {
      for (const mode of extractConnectivityModes(dev)) {
        connectivity.set(mode, (connectivity.get(mode) ?? 0) + 1);
      }
    }

    return { wirelessPolling, wiredPolling, sensors, mainSwitches, connectivity };
  }, [isFilterDrawerOpen, devices, searchQuery, selectedBrand, draftFilters, filterMeta]);

  const connectivityLabel = useCallback(
    (key: ConnectivityFilterKey): string => {
      if (key === 'wired') return t.webDevices.connectivityWired;
      if (key === 'wireless') return t.webDevices.connectivityWireless;
      return t.webDevices.connectivityBluetooth;
    },
    [
      t.webDevices.connectivityWired,
      t.webDevices.connectivityWireless,
      t.webDevices.connectivityBluetooth,
    ]
  );

  // Build removable active filter chips for display beneath the search bar
  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];

    for (const hz of appliedFilters.wirelessPollingHz) {
      chips.push({
        key: `w-hz-${hz}`,
        label: `${t.webDevices.filterPollingWireless} ${formatHzCompact(hz)}`,
        onRemove: () =>
          setAppliedFilters((prev) => ({
            ...prev,
            wirelessPollingHz: prev.wirelessPollingHz.filter((v) => v !== hz),
          })),
      });
    }

    for (const hz of appliedFilters.wiredPollingHz) {
      chips.push({
        key: `c-hz-${hz}`,
        label: `${t.webDevices.filterPollingWired} ${formatHzCompact(hz)}`,
        onRemove: () =>
          setAppliedFilters((prev) => ({
            ...prev,
            wiredPollingHz: prev.wiredPollingHz.filter((v) => v !== hz),
          })),
      });
    }

    for (const sensor of appliedFilters.sensors) {
      chips.push({
        key: `sensor-${sensor}`,
        label: sensor,
        onRemove: () =>
          setAppliedFilters((prev) => ({
            ...prev,
            sensors: prev.sensors.filter((v) => v !== sensor),
          })),
      });
    }

    for (const sw of appliedFilters.mainSwitches) {
      chips.push({
        key: `switch-${sw}`,
        label: sw,
        onRemove: () =>
          setAppliedFilters((prev) => ({
            ...prev,
            mainSwitches: prev.mainSwitches.filter((v) => v !== sw),
          })),
      });
    }

    for (const conn of appliedFilters.connectivity) {
      chips.push({
        key: `conn-${conn}`,
        label: connectivityLabel(conn),
        onRemove: () =>
          setAppliedFilters((prev) => ({
            ...prev,
            connectivity: prev.connectivity.filter((v) => v !== conn),
          })),
      });
    }

    if (isRangeActive(appliedFilters.dpiRange, filterMeta.dpiBounds)) {
      const [lo, hi] = appliedFilters.dpiRange;
      chips.push({
        key: 'dpi-range',
        label: `DPI: ${lo.toLocaleString('en-US')}–${hi.toLocaleString('en-US')}`,
        onRemove: () => setAppliedFilters((prev) => ({ ...prev, dpiRange: null })),
      });
    }

    if (isRangeActive(appliedFilters.batteryRange, filterMeta.batteryBounds)) {
      const [lo, hi] = appliedFilters.batteryRange;
      chips.push({
        key: 'battery-range',
        label: `${lo}–${hi} mAh`,
        onRemove: () => setAppliedFilters((prev) => ({ ...prev, batteryRange: null })),
      });
    }

    if (isRangeActive(appliedFilters.yearRange, filterMeta.yearBounds)) {
      const [lo, hi] = appliedFilters.yearRange;
      chips.push({
        key: 'year-range',
        label: `${t.webDevices.filterReleaseYearTitle}: ${lo}–${hi}`,
        onRemove: () => setAppliedFilters((prev) => ({ ...prev, yearRange: null })),
      });
    }

    return chips;
  }, [
    appliedFilters,
    filterMeta,
    connectivityLabel,
    t.webDevices.filterPollingWireless,
    t.webDevices.filterPollingWired,
    t.webDevices.filterReleaseYearTitle,
  ]);

  const handleOpenDeviceSpecs = useCallback(
    (dev: SupportedDeviceItem) => {
      // Silently record lightweight browsing preferences without reshuffling current session order
      recordDeviceViewPreference(dev);

      const baseHaystack = `${dev.displayName} ${dev.brand} ${dev.sensor ?? ''} ${dev.id}`;
      if (dev.editions && dev.editions.length > 0) {
        const matched = findMatchingEditionAndColor(searchQuery, dev.editions, baseHaystack);
        setSelectedSpecsModal({
          device: dev,
          initialEditionId: matched.editionId,
          initialVariationId: matched.colorId,
        });
        return;
      }
      const initialVariationId = findMatchingVariationId(
        searchQuery,
        dev.variations,
        baseHaystack
      );
      setSelectedSpecsModal({
        device: dev,
        initialEditionId: null,
        initialVariationId,
      });
    },
    [searchQuery]
  );

  const hasAnyDrawerFilterOptions =
    filterMeta.wirelessPollingOptions.length > 0 ||
    filterMeta.wiredPollingOptions.length > 0 ||
    filterMeta.sensorOptions.length > 0 ||
    filterMeta.mainSwitchOptions.length > 0 ||
    filterMeta.connectivityOptions.length > 0 ||
    Boolean(filterMeta.dpiBounds && filterMeta.dpiBounds.max > filterMeta.dpiBounds.min) ||
    Boolean(
      filterMeta.batteryBounds && filterMeta.batteryBounds.max > filterMeta.batteryBounds.min
    ) ||
    Boolean(filterMeta.yearBounds && filterMeta.yearBounds.max > filterMeta.yearBounds.min);

  return (
    <div
      data-testid={isAppMode ? 'app-devices-page' : 'web-devices-page'}
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Top Bar */}
      {isAppMode ? (
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
          <div className="w-full px-5 sm:px-6 lg:px-8 xl:px-10 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              data-testid="app-devices-back-btn"
              onClick={() => onBack?.()}
              className="inline-flex items-center gap-2 px-3 py-1.5 border border-white/[0.12] hover:border-[#FF5500] text-xs sm:text-[13px] font-medium text-[#E4E4E7] hover:text-[#FF5500] active:scale-[0.97] transition-[border-color,color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t.webDevices.backToCollection}</span>
            </button>

            <div className="flex items-center gap-4">
              {onOpenCompare && (
                <button
                  type="button"
                  onClick={() => onOpenCompare(compareIds.length > 0 ? compareIds : undefined)}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{lang === 'ja' ? '実寸比較' : 'Compare'}</span>
                </button>
              )}
              {onOpenFinder && (
                <button
                  type="button"
                  onClick={() => onOpenFinder()}
                  className="text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  MOUSE FINDER
                </button>
              )}
            </div>
          </div>
        </header>
      ) : (
        <WebSiteHeader
          activePage="devices"
          fullWidth
          onBackToHome={onBackToHome}
          onOpenFinder={onOpenFinder}
          onOpenCompare={() => onOpenCompare?.(compareIds.length > 0 ? compareIds : undefined)}
          onEnterDemo={onEnterDemo}
          onOpenAbout={onOpenAbout}
          onSelectLang={onSelectLang}
          onlineCount={onlineCount}
          offlineCount={offlineCount}
        />
      )}

      <main className={`flex-1 w-full ${compareDevices.length > 0 ? 'pb-24' : ''}`}>
        {/* Page Title & Summary */}
        <section
          className={`w-full px-5 sm:px-6 lg:px-8 xl:px-10 ${
            isAppMode ? 'pt-7 lg:pt-9 pb-5' : 'pt-10 lg:pt-14 pb-7'
          }`}
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="w-full flex flex-col lg:flex-row lg:items-end justify-between gap-4"
          >
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.12] text-[#F4F4F6]">
                {t.webDevices.title}
              </h1>
              <p className="mt-3 text-[13px] sm:text-sm text-[#A1A1AA] leading-relaxed">
                {t.webDevices.subtitle}{' '}
                <button
                  type="button"
                  data-testid="devices-finder-link"
                  onClick={() => onOpenFinder?.()}
                  className="inline font-medium text-[#F4F4F6] hover:text-[#FF5500] underline decoration-[#FF5500] decoration-[1.5px] underline-offset-4 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {t.webDevices.finderLink}
                </button>
              </p>
            </div>

            {onOpenCompare && (
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  data-testid="devices-open-compare-shortcut"
                  onClick={() => onOpenCompare(compareIds.length > 0 ? compareIds : undefined)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 border border-white/[0.12] hover:border-[#FF5500] text-xs font-medium text-[#E4E4E7] hover:text-[#FF5500] transition-[border-color,color] duration-150 whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>
                    {lang === 'ja' ? '実寸比較ページを開く' : 'Open True-Scale Compare'}
                  </span>
                </button>
              </div>
            )}
          </motion.div>
        </section>

        {/* Search & Filter Controls (Unboxed, Quiet Bottom Divider) */}
        <section className="w-full px-5 sm:px-6 lg:px-8 xl:px-10 pb-6">
          <div
            className={`border-b border-white/[0.08] ${
              status === 'ready' && brandStats.length > 0 ? '' : 'pb-5'
            }`}
          >
            <div
              className={`space-y-4 ${
                status === 'ready' && brandStats.length > 0 ? 'pb-4' : ''
              }`}
            >
              {/* Search Box + Filter Drawer Trigger Button */}
              <div className="flex items-center gap-3">
              {/* Keyword Search */}
              <div className="relative flex-1 min-w-0">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
                >
                  <circle cx="7" cy="7" r="4.8" stroke="currentColor" strokeWidth="1.4" />
                  <path
                    d="M10.7 10.7L14 14"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="square"
                  />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  data-testid="devices-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.webDevices.searchPlaceholder}
                  className="w-full h-10 pl-10 pr-9 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#71717A] transition-colors duration-150 focus:outline-none"
                />
                <AnimatePresence>
                  {searchQuery.length > 0 && (
                    <motion.button
                      key="search-clear"
                      type="button"
                      data-testid="devices-search-clear"
                      aria-label={t.webDevices.searchClearAria}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer focus-visible:outline-none"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* Filter Drawer Trigger */}
              {status === 'ready' && hasAnyDrawerFilterOptions && (
                <button
                  type="button"
                  data-testid="devices-open-filter-drawer-btn"
                  aria-expanded={isFilterDrawerOpen}
                  aria-controls="devices-filter-drawer"
                  onClick={handleOpenDrawer}
                  className={`inline-flex items-center gap-2 h-10 px-3.5 sm:px-4 text-xs sm:text-[13px] font-medium border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                    activeDrawerFilterCount > 0
                      ? 'border-[#FF5500]/75 bg-[#FF5500]/14 text-[#FF5500]'
                      : 'border-white/[0.12] bg-[#111113] text-[#E4E4E7] hover:text-white hover:border-white/30'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{t.webDevices.filterButton}</span>
                  {activeDrawerFilterCount > 0 && (
                    <span
                      data-testid="devices-filter-count-badge"
                      className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-[#FF5500] text-[#111113] tabular-nums text-[11px] font-bold"
                    >
                      {activeDrawerFilterCount}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Active Filter Chips Row (shown beneath search bar when any drawer filter is applied) */}
            <AnimatePresence initial={false}>
              {activeFilterChips.length > 0 && (
                <motion.div
                  key="active-filter-chips"
                  data-testid="devices-active-filter-chips"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="flex flex-wrap items-center gap-2 pt-0.5"
                >
                  {activeFilterChips.map((chip) => (
                    <span
                      key={chip.key}
                      data-testid={`active-filter-chip-${chip.key}`}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 border border-[#FF5500]/45 bg-[#FF5500]/10 text-xs font-medium tabular-nums text-[#F4F4F6]"
                    >
                      <span>{chip.label}</span>
                      <button
                        type="button"
                        aria-label={t.webDevices.removeFilterAria(chip.label)}
                        onClick={chip.onRemove}
                        className="p-0.5 text-[#FF5500] hover:text-white transition-colors cursor-pointer focus-visible:outline-none"
                      >
                        <X className="w-3 h-3" strokeWidth={2} />
                      </button>
                    </span>
                  ))}

                  <button
                    type="button"
                    data-testid="devices-clear-all-chips-btn"
                    onClick={handleClearDrawerFilters}
                    className="ml-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] underline underline-offset-4 transition-colors duration-150 cursor-pointer focus-visible:outline-none"
                  >
                    {t.webDevices.clearAllFilters}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
            </div>

            {/* Dynamic Brand Filter Row: Fixed All + Thin Divider + Drag-Scroll Wordmarks + Right-Edge Selected Full Logo */}
            {status === 'ready' && brandStats.length > 0 && (
              <div className="border-t border-white/[0.06] flex items-center gap-2.5 min-w-0 h-[56px] sm:h-[64px]">
                {/* Fixed Left Controls: Label + All Button + Thin Vertical Divider */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-medium text-[#A1A1AA] uppercase tracking-[0.06em] mr-0.5 select-none">
                    {t.webDevices.brandFilterLabel}
                  </span>

                  <button
                    type="button"
                    data-testid="devices-brand-filter-all"
                    aria-pressed={selectedBrand === null}
                    onClick={() => handleSelectBrand(null)}
                    className={`inline-flex items-center justify-center h-[28px] px-2.5 text-[11px] leading-none border-b-2 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                      selectedBrand === null
                        ? 'border-[#FF5500] bg-white/[0.08] text-[#F4F4F6]'
                        : 'border-transparent text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="font-sans font-medium">{t.webDevices.brandAll}</span>
                  </button>

                  <span
                    className="h-4 w-px bg-white/[0.10] shrink-0 ml-0.5"
                    aria-hidden="true"
                  />
                </div>

                {/* Horizontally Scrollable Infinite Marquee Brand Wordmark Strip + Right-Edge Full Logo Overlay */}
                <div className="relative flex-1 min-w-0 h-full flex items-center">
                  {/* Subtle Left Fade Mask */}
                  {canScrollBrands && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 inset-y-0 w-6 z-[5] bg-gradient-to-r from-[#0B0B0D] to-transparent"
                    />
                  )}

                  {/* Subtle Right Fade Mask (when right-edge selected full logo overlay is not shown) */}
                  {canScrollBrands && !selectedBrand && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute right-0 inset-y-0 w-8 z-[5] bg-gradient-to-l from-[#0B0B0D] to-transparent"
                    />
                  )}

                  <div
                    ref={brandScrollRef}
                    data-testid="devices-brand-scroll-strip"
                    onPointerDown={handleBrandPointerDown}
                    onPointerMove={handleBrandPointerMove}
                    onPointerUp={finishBrandDrag}
                    onPointerCancel={finishBrandDrag}
                    onPointerLeave={(e) => {
                      if (!brandDragRef.current.moved) {
                        finishBrandDrag(e);
                      }
                    }}
                    onTouchStart={handleBrandTouchStart}
                    onTouchMove={handleBrandTouchMove}
                    onTouchEnd={finishBrandTouch}
                    onTouchCancel={finishBrandTouch}
                    onScroll={handleBrandNativeScroll}
                    onClickCapture={(e) => {
                      if (suppressBrandClickRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        suppressBrandClickRef.current = false;
                      }
                    }}
                    className={`flex items-center overflow-x-auto flex-nowrap w-full py-0.5 select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                      isDraggingBrands
                        ? 'cursor-grabbing'
                        : canScrollBrands
                          ? 'cursor-grab'
                          : ''
                    }`}
                  >
                    {(() => {
                      const renderBrandButton = (brand: string, isDuplicate: boolean) => {
                        const active = selectedBrand === brand;
                        const wordmarkSrc = getBrandLogoPath(brand, 'wordmark');
                        const showWordmark =
                          Boolean(wordmarkSrc) && !failedBrandLogos[wordmarkSrc!];
                        const wordmarkScale = getBrandLogoScale(brand, 'wordmark');
                        const wordmarkHeightPx = Math.min(22, Math.round(14 * wordmarkScale));

                        return (
                          <button
                            key={isDuplicate ? `dup-${brand}` : brand}
                            type="button"
                            tabIndex={isDuplicate ? -1 : undefined}
                            data-testid={
                              isDuplicate
                                ? `devices-brand-filter-dup-${brand}`
                                : `devices-brand-filter-${brand}`
                            }
                            aria-label={brand}
                            aria-pressed={active}
                            onClick={() => {
                              if (suppressBrandClickRef.current) return;
                              handleSelectBrand(selectedBrand === brand ? null : brand);
                            }}
                            className={`group/brand inline-flex items-center justify-center h-8 px-3 text-xs font-medium border-b-2 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                              isDraggingBrands ? 'cursor-grabbing' : 'cursor-pointer'
                            } ${
                              active
                                ? 'border-[#FF5500] bg-[#FF5500]/12 text-[#FF5500]'
                                : 'border-transparent text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.05]'
                            }`}
                          >
                            {showWordmark && wordmarkSrc ? (
                              <img
                                src={wordmarkSrc}
                                alt={brand}
                                draggable={false}
                                style={{ height: `${wordmarkHeightPx}px`, maxHeight: '22px' }}
                                onError={() =>
                                  setFailedBrandLogos((prev) => ({
                                    ...prev,
                                    [wordmarkSrc]: true,
                                  }))
                                }
                                className={`w-auto max-w-[136px] object-contain pointer-events-none select-none transition-opacity duration-150 ${
                                  active
                                    ? 'opacity-100'
                                    : 'opacity-65 group-hover/brand:opacity-95'
                                }`}
                              />
                            ) : (
                              <span>{brand}</span>
                            )}
                          </button>
                        );
                      };

                      return (
                        <>
                          <div
                            ref={brandMarqueePrimarySetRef}
                            className="flex items-center gap-2 pr-2 shrink-0"
                          >
                            {brandStats.map(({ brand }) => renderBrandButton(brand, false))}
                          </div>
                          {canScrollBrands && (
                            <div
                              aria-hidden="true"
                              className="flex items-center gap-2 pr-2 shrink-0"
                            >
                              {brandStats.map(({ brand }) => renderBrandButton(brand, true))}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  {/* Right-Edge Selected Brand Full Logo Overlay with Leftward Fade Gradient */}
                  <AnimatePresence mode="wait" initial={false}>
                    {selectedBrand && (() => {
                      const fullLogoSrc = getBrandLogoPath(selectedBrand, 'full');
                      const showFullLogo =
                        Boolean(fullLogoSrc) && !failedBrandLogos[fullLogoSrc!];
                      const fullScale = getBrandLogoScale(selectedBrand, 'full');
                      const fullHeightPx = Math.min(54, Math.round(54 * fullScale));

                      return (
                        <motion.div
                          key={selectedBrand}
                          data-testid="devices-selected-brand-logo"
                          initial={{ opacity: 0, x: 6 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 6 }}
                          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                          className="pointer-events-none absolute right-0 inset-y-0 z-10 flex items-stretch select-none"
                        >
                          <div
                            aria-hidden="true"
                            className="w-8 sm:w-14 md:w-16 bg-gradient-to-l from-[#0B0B0D] via-[#0B0B0D]/80 to-transparent shrink-0"
                          />
                          <div className="h-full py-[3px] sm:py-1 pl-1.5 pr-1 sm:pl-2.5 sm:pr-1.5 bg-[#0B0B0D] flex items-center justify-end shrink-0">
                            {showFullLogo && fullLogoSrc ? (
                              <img
                                src={fullLogoSrc}
                                alt={selectedBrand}
                                draggable={false}
                                style={{ height: `${fullHeightPx}px` }}
                                onError={() =>
                                  setFailedBrandLogos((prev) => ({
                                    ...prev,
                                    [fullLogoSrc]: true,
                                  }))
                                }
                                className="max-h-full w-auto max-w-[128px] sm:max-w-[220px] md:max-w-[240px] object-contain object-right opacity-95 select-none"
                              />
                            ) : (
                              <span className="text-xs sm:text-[13px] font-semibold tracking-[0.12em] uppercase text-[#D4D4D8] whitespace-nowrap max-w-[128px] sm:max-w-[220px] truncate">
                                {selectedBrand}
                              </span>
                            )}
                          </div>
                        </motion.div>
                      );
                    })()}
                  </AnimatePresence>
                </div>
              </div>
            )}
          </div>

          {/* Result Count, Reset & Sort Bar */}
          {status === 'ready' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  data-testid="devices-result-count"
                  className="font-medium tabular-nums text-[#A1A1AA] whitespace-nowrap"
                >
                  {t.webDevices.showingCount(filteredDevices.length)}
                </div>

                <AnimatePresence>
                  {hasActiveFilters && (
                    <motion.button
                      key="reset-filters-inline"
                      type="button"
                      data-testid="devices-reset-filters-inline"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                      onClick={handleResetAllFilters}
                      className="text-xs font-medium text-[#FF5500] hover:text-[#ff7029] transition-colors duration-150 cursor-pointer focus-visible:outline-none underline underline-offset-4 whitespace-nowrap"
                    >
                      {t.webDevices.resetFilters}
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* Compact Sort Selector + Optional Recommended Reshuffle Button */}
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <div className="relative inline-flex items-center bg-[#141417] border border-white/[0.12] hover:border-white/25 focus-within:border-[#FF5500] transition-colors duration-150 shrink-0">
                  <ArrowUpDown
                    className="w-3.5 h-3.5 text-[#8E8E96] absolute left-2.5 pointer-events-none shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <select
                    data-testid="devices-sort-select"
                    aria-label={t.webDevices.sortLabel}
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as DeviceSortOption)}
                    className="appearance-none bg-transparent pl-8 pr-7 h-8 text-xs font-medium text-[#E4E4E7] focus:outline-none cursor-pointer"
                  >
                    <option value="recommended" className="bg-[#141417] text-[#F4F4F6]">
                      {t.webDevices.sortRecommended}
                    </option>
                    <option value="release_desc" className="bg-[#141417] text-[#F4F4F6]">
                      {t.webDevices.sortReleaseDesc}
                    </option>
                    <option value="release_asc" className="bg-[#141417] text-[#F4F4F6]">
                      {t.webDevices.sortReleaseAsc}
                    </option>
                    <option value="weight_asc" className="bg-[#141417] text-[#F4F4F6]">
                      {t.webDevices.sortWeightAsc}
                    </option>
                    <option value="weight_desc" className="bg-[#141417] text-[#F4F4F6]">
                      {t.webDevices.sortWeightDesc}
                    </option>
                    <option value="name_asc" className="bg-[#141417] text-[#F4F4F6]">
                      {t.webDevices.sortNameAsc}
                    </option>
                  </select>
                  <ChevronDown
                    className="w-3.5 h-3.5 text-[#8E8E96] absolute right-2 pointer-events-none shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>

                <AnimatePresence initial={false}>
                  {sortBy === 'recommended' && (
                    <motion.button
                      key="devices-sort-shuffle"
                      type="button"
                      data-testid="devices-sort-shuffle-btn"
                      title={t.webDevices.shuffleRecommendedAria}
                      aria-label={t.webDevices.shuffleRecommendedAria}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      onClick={handleReshuffleRecommended}
                      className="inline-flex items-center justify-center w-8 h-8 bg-[#141417] border border-white/[0.12] hover:border-[#FF5500]/75 text-[#8E8E96] hover:text-[#FF5500] active:scale-[0.95] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                    >
                      <motion.span
                        key={shuffleSpinCount}
                        initial={shuffleSpinCount > 0 ? { rotate: -180 } : false}
                        animate={{ rotate: 0 }}
                        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                        className="inline-flex items-center justify-center"
                      >
                        <Shuffle className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </motion.span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </section>

        {/* Main Directory Content (Loading / Error / Empty / Grid) */}
        <section className="w-full px-5 sm:px-6 lg:px-8 xl:px-10 pb-14">
          <AnimatePresence mode="wait" initial={false}>
            {status === 'loading' ? (
              <motion.div
                key="devices-loading"
                data-testid="devices-loading-skeleton"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                aria-busy="true"
                aria-label={t.webDevices.loadingText}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="relative min-h-[396px] sm:min-h-[412px] bg-[#0D0D10] border border-white/[0.08] flex flex-col justify-end overflow-hidden animate-pulse"
                    >
                      <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                        <div className="w-[248px] h-[248px] sm:w-[264px] sm:h-[264px] flex items-center justify-center">
                          <div className="w-24 h-40 rounded-full bg-white/[0.035]" />
                        </div>
                      </div>
                      <div className="relative z-10 px-5 pb-5 space-y-3.5">
                        <div className="h-5 w-48 bg-white/[0.1]" />
                        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-14 bg-white/[0.06]" />
                            <div className="h-3.5 w-20 bg-white/[0.09]" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-16 bg-white/[0.06]" />
                            <div className="h-3.5 w-24 bg-white/[0.09]" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-24 bg-white/[0.06]" />
                            <div className="h-3.5 w-16 bg-white/[0.09]" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-14 bg-white/[0.06]" />
                            <div className="h-3.5 w-20 bg-white/[0.09]" />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            ) : status === 'error' ? (
              <motion.div
                key="devices-error"
                data-testid="devices-error-state"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="border border-white/[0.1] bg-[#18181B]/70 px-6 py-12 text-center"
              >
                <div className="mx-auto w-9 h-9 border border-[#FF5500]/45 bg-[#FF5500]/10 text-[#FF5500] flex items-center justify-center">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M8 2.2L14 13H2L8 2.2Z"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeLinejoin="miter"
                    />
                    <path
                      d="M8 6.2V9.2M8 10.9V11.4"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="square"
                    />
                  </svg>
                </div>
                <h2 className="mt-4 text-base font-semibold text-[#F4F4F6]">
                  {t.webDevices.errorTitle}
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-[#A1A1AA]">
                  {t.webDevices.errorDescription}
                </p>
                <button
                  type="button"
                  data-testid="devices-retry-btn"
                  onClick={handleRetry}
                  className="mt-5 inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs sm:text-sm font-semibold transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
                >
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M13.2 8A5.2 5.2 0 1 1 11.4 4.1M13.2 2.5V5.3H10.4"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="square"
                    />
                  </svg>
                  <span>{t.webDevices.retryBtn}</span>
                </button>
              </motion.div>
            ) : filteredDevices.length === 0 ? (
              <motion.div
                key="devices-empty"
                data-testid="devices-empty-state"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="border border-white/[0.08] bg-[#18181B]/50 px-6 py-14 text-center"
              >
                <h2 className="text-base font-semibold text-[#F4F4F6]">
                  {devices.length === 0
                    ? t.webDevices.emptyDatasetTitle
                    : t.webDevices.emptyTitle}
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-[#8E8E96]">
                  {devices.length === 0
                    ? t.webDevices.emptyDatasetDescription
                    : t.webDevices.emptyDescription}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    data-testid="devices-reset-filters-empty"
                    onClick={handleResetAllFilters}
                    className="mt-5 inline-flex items-center justify-center px-4 py-2 border border-white/[0.16] hover:border-white/35 hover:bg-white/[0.04] text-xs font-medium text-[#F4F4F6] transition-[border-color,background-color,transform] duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none"
                  >
                    {t.webDevices.resetFilters}
                  </button>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="devices-grid"
                data-testid="devices-grid"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3"
              >
                {filteredDevices.map((dev, index) => {
                  const pollingPair = formatPollingPair(
                    dev.maxPollingHzWireless,
                    dev.maxPollingHzWired
                  );
                  const shapeSizeText =
                    formatShapeSize(dev.shape, dev.sizeClass, lang, dev.dimensionsMm) ?? '—';
                  const imageKey = `${dev.id}:${dev.imageUrl ?? ''}`;
                  const showImage = Boolean(dev.imageUrl) && !failedImages[imageKey];
                  const isInCompare = compareIds.includes(dev.id);
                  const compareLimitReached =
                    !isInCompare && compareIds.length >= MAX_COMPARE_TRAY_ITEMS;
                  const isWeightSort = sortBy === 'weight_asc' || sortBy === 'weight_desc';
                  const isReleaseSort = sortBy === 'release_desc' || sortBy === 'release_asc';
                  const weightLabel =
                    typeof dev.weightGrams === 'number' && Number.isFinite(dev.weightGrams)
                      ? `${Math.round(dev.weightGrams)}g`
                      : null;
                  const releaseYearLabel =
                    typeof dev.releaseYear === 'number' && Number.isFinite(dev.releaseYear)
                      ? lang === 'ja'
                        ? `${dev.releaseYear}年`
                        : `${dev.releaseYear}`
                      : null;
                  const supportedFeatures = getSupportedFeatureLabels(dev, lang);

                  return (
                    <motion.article
                      key={dev.id}
                      data-testid={`device-card-${dev.id}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenDeviceSpecs(dev)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenDeviceSpecs(dev);
                        }
                      }}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.18,
                        delay: Math.min(index * 0.015, 0.2),
                        ease: EASE_OUT_EXPO,
                      }}
                      className={`group relative min-h-[404px] sm:min-h-[418px] bg-[#0D0D10] border transition-[border-color,transform] duration-150 active:scale-[0.995] flex flex-col justify-end overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                        isInCompare
                          ? 'border-[#FF5500]/75'
                          : 'border-white/[0.08] hover:border-[#FF5500]/65'
                      }`}
                    >
                      {/* Top Overlay Row: Sort-Axis Spec Emphasis (Left) & Compare Toggle (Right) */}
                      <div className="absolute top-3 inset-x-3.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
                        <div className="min-w-0">
                          {isWeightSort && weightLabel ? (
                            <span className="text-xs font-semibold tabular-nums text-[#FF5500] [text-shadow:0_1px_6px_rgba(13,13,16,0.95)]">
                              {weightLabel}
                            </span>
                          ) : isReleaseSort && releaseYearLabel ? (
                            <span className="text-xs font-semibold tabular-nums text-[#FF5500] [text-shadow:0_1px_6px_rgba(13,13,16,0.95)]">
                              {releaseYearLabel}
                            </span>
                          ) : weightLabel ? (
                            <span className="text-[11px] font-medium tabular-nums text-[#8E8E96] [text-shadow:0_1px_6px_rgba(13,13,16,0.95)]">
                              {weightLabel}
                            </span>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          data-testid={`device-compare-toggle-${dev.id}`}
                          aria-pressed={isInCompare}
                          disabled={compareLimitReached}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleCompareId(dev.id);
                          }}
                          className={`pointer-events-auto inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none ${
                            isInCompare
                              ? 'bg-[#FF5500] text-white'
                              : compareLimitReached
                                ? 'bg-[#141417]/80 text-[#52525B] cursor-not-allowed'
                                : 'bg-[#141417]/80 text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-[#1E1E24]'
                          }`}
                        >
                          {isInCompare ? (
                            <Check className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                          ) : (
                            <Plus className="w-3 h-3 shrink-0" strokeWidth={2} />
                          )}
                          <span>
                            {isInCompare
                              ? lang === 'ja'
                                ? '比較中'
                                : 'Added'
                              : lang === 'ja'
                                ? '比較'
                                : 'Compare'}
                          </span>
                        </button>
                      </div>

                      {/* Fixed-Scale Mouse Photo Stage (identical dimensions across all tiles for 1cm = 32px visual comparison) */}
                      <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                        <div className="w-[236px] h-[236px] sm:w-[248px] sm:h-[248px] flex items-center justify-center shrink-0">
                          {showImage && dev.imageUrl ? (
                            <img
                              src={dev.imageUrl}
                              alt={dev.displayName}
                              referrerPolicy="no-referrer"
                              draggable={false}
                              onError={() =>
                                setFailedImages((prev) => ({
                                  ...prev,
                                  [imageKey]: true,
                                }))
                              }
                              className="w-full h-full object-contain transition-transform duration-200 ease-out group-hover:-translate-y-1.5 drop-shadow-[0_18px_22px_rgba(0,0,0,0.65)]"
                            />
                          ) : (
                            <TopDownMouseSilhouette online={true} size="normal" />
                          )}
                        </div>
                      </div>

                      {/* Transparent Foreground Overlay (Model Name + 4 Specs + Supported Features + Variations) */}
                      <div className="relative z-10 mt-auto pt-[196px] sm:pt-[206px]">
                        <div className="bg-gradient-to-t from-[#0D0D10] via-[#0D0D10]/82 via-74% to-transparent px-4 sm:px-5 pt-7 pb-4 space-y-2.5">
                          <h2
                            title={dev.displayName}
                            className="text-[15px] font-semibold tracking-[-0.015em] text-[#F4F4F6] group-hover:text-white leading-snug break-words [text-wrap:balance] [text-shadow:0_1px_10px_rgba(13,13,16,0.9)] transition-colors duration-150"
                          >
                            {dev.displayName}
                          </h2>

                          <dl className="grid grid-cols-2 gap-x-3.5 gap-y-2 [text-shadow:0_1px_8px_rgba(13,13,16,0.9)]">
                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                {isWeightSort
                                  ? lang === 'ja'
                                    ? '重量'
                                    : 'Weight'
                                  : isReleaseSort
                                    ? lang === 'ja'
                                      ? '発売年'
                                      : 'Release'
                                    : t.webDevices.specBrand}
                              </dt>
                              <dd
                                title={
                                  isWeightSort
                                    ? weightLabel ?? '—'
                                    : isReleaseSort
                                      ? releaseYearLabel ?? '—'
                                      : dev.brand
                                }
                                className={`mt-0.5 text-xs font-semibold truncate tabular-nums ${
                                  isWeightSort || isReleaseSort
                                    ? 'text-[#FF5500]'
                                    : 'text-[#F4F4F6]'
                                }`}
                              >
                                {isWeightSort
                                  ? weightLabel ?? '—'
                                  : isReleaseSort
                                    ? releaseYearLabel ?? '—'
                                    : dev.brand || '—'}
                              </dd>
                            </div>

                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                {t.webDevices.specShapeSize}
                              </dt>
                              <dd
                                title={shapeSizeText}
                                className="mt-0.5 text-xs font-semibold text-[#F4F4F6] truncate"
                              >
                                {shapeSizeText}
                              </dd>
                            </div>

                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                {t.webDevices.specPolling}
                              </dt>
                              <dd className="mt-0.5 text-xs font-semibold tabular-nums text-[#F4F4F6] truncate">
                                {pollingPair}
                              </dd>
                            </div>

                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
                                {t.webDevices.specSensor}
                              </dt>
                              <dd
                                title={dev.sensor ?? undefined}
                                className="mt-0.5 text-xs font-semibold tabular-nums text-[#F4F4F6] truncate"
                              >
                                {dev.sensor ?? '—'}
                              </dd>
                            </div>
                          </dl>

                          {/* Supported Feature Matrix (Quiet, Borderless, Zero Pills) */}
                          <p
                            className="pt-0.5 text-[11px] text-[#71717A] leading-snug truncate"
                            title={supportedFeatures.join(' · ')}
                          >
                            {supportedFeatures.join(' · ')}
                          </p>

                          {(() => {
                            const editions = dev.editions ?? [];
                            const standardEdition =
                              editions.find((ed) => !ed.isCollab) ?? editions[0];
                            const standardColors = standardEdition?.colors ?? dev.variations ?? [];
                            const extraEditionCount = Math.max(0, editions.length - 1);
                            const hasMultipleColors = standardColors.length >= 2;
                            const hasMultipleEditions = editions.length >= 2;

                            if (!hasMultipleColors && !hasMultipleEditions) return null;

                            const swatchColors = hasMultipleColors
                              ? standardColors.slice(0, 5)
                              : editions
                                  .map((ed) => ed.colors[0])
                                  .filter((c): c is ColorPresetItem => Boolean(c))
                                  .slice(0, 5);

                            return (
                              <div className="pt-0.5 flex items-center gap-2 min-w-0">
                                {swatchColors.length > 0 && (
                                  <div
                                    className="flex items-center -space-x-0.5 shrink-0"
                                    aria-hidden="true"
                                  >
                                    {swatchColors.map((v) => (
                                      <span
                                        key={v.id}
                                        className="w-2.5 h-2.5 rounded-full border border-[#0D0D10] ring-1 ring-white/25"
                                        style={{ backgroundColor: v.colorHex || '#52525B' }}
                                      />
                                    ))}
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 min-w-0 font-medium tabular-nums text-[11px] truncate">
                                  {hasMultipleColors && (
                                    <span className="text-[#A1A1AA] shrink-0">
                                      {t.webDevices.colorsCount(standardColors.length)}
                                    </span>
                                  )}
                                  {hasMultipleColors && hasMultipleEditions && (
                                    <span className="text-white/25 shrink-0" aria-hidden="true">
                                      ·
                                    </span>
                                  )}
                                  {hasMultipleEditions && (
                                    <span className="text-[#D4D4D8] truncate">
                                      {hasMultipleColors
                                        ? t.webDevices.extraEditionsCount(extraEditionCount)
                                        : t.webDevices.editionsCount(editions.length)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>

      {/* Quiet Footer (Web mode only) */}
      {!isAppMode && (
        <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
          <div className="w-full px-5 sm:px-6 lg:px-8 xl:px-10 py-8 flex flex-col sm:flex-row sm:items-center justify-end gap-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  data-testid="devices-footer-request-hint"
                  className="text-xs text-[#71717A]"
                >
                  {t.webDevices.footerRequestHint}
                </span>
                <a
                  href={contactHref}
                  data-testid="devices-footer-contact-link"
                  onClick={handleContactLinkClick}
                  className="text-[#D4D4D8] hover:text-[#FF5500] underline decoration-white/25 underline-offset-4 hover:decoration-[#FF5500] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {t.webLanding.footerContact}
                </a>
              </span>

              <a
                href={aboutHref}
                data-testid="devices-footer-about-link"
                aria-label={t.webLanding.footerAboutLinkAria}
                onClick={handleAboutLinkClick}
                className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {t.webLanding.footerAboutLinkLabel}
              </a>

              <a
                href={DISCORD_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="devices-footer-discord-link"
                className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {t.webLanding.footerDiscord}
              </a>

              <a
                href={termsHref}
                data-testid="devices-footer-terms-link"
                onClick={handleTermsLinkClick}
                className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {t.webLanding.footerTerms}
              </a>

              <a
                href={privacyHref}
                data-testid="devices-footer-privacy-link"
                onClick={handlePrivacyLinkClick}
                className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {t.webLanding.footerPrivacy}
              </a>
            </div>
          </div>
        </footer>
      )}

      {/* Slide-in Right Filter Drawer */}
      <AnimatePresence>
        {isFilterDrawerOpen && (
          <motion.div
            key="devices-filter-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="devices-filter-drawer-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={() => setIsFilterDrawerOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[1px]"
          >
            <motion.aside
              id="devices-filter-drawer"
              data-testid="devices-filter-drawer"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] h-full bg-[#161619] border-l border-white/[0.12] flex flex-col shadow-2xl"
            >
              {/* Accent Top Hairline */}
              <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

              {/* Drawer Header */}
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SlidersHorizontal
                    className="w-4 h-4 text-[#FF5500] shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h2
                    id="devices-filter-drawer-title"
                    className="text-sm font-semibold tracking-tight text-[#F4F4F6] truncate"
                  >
                    {t.webDevices.filterDrawerTitle}
                  </h2>
                  {draftActiveCount > 0 && (
                    <span className="px-1.5 py-0.5 bg-[#FF5500]/15 border border-[#FF5500]/45 tabular-nums text-[11px] font-semibold text-[#FF5500]">
                      {draftActiveCount}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="devices-filter-drawer-close"
                  aria-label={t.webDevices.filterDrawerCloseAria}
                  onClick={() => setIsFilterDrawerOpen(false)}
                  className="p-1.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Scrollable Filter Sections */}
              <div className="flex-1 overflow-y-auto subtle-scrollbar divide-y divide-white/[0.08]">
                {/* 1. Max Polling Rate (Wireless & Wired separate) */}
                {(filterMeta.wirelessPollingOptions.length > 0 ||
                  filterMeta.wiredPollingOptions.length > 0) && (
                  <div className="px-6 py-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                      {t.webDevices.filterPollingTitle}
                    </h3>

                    {filterMeta.wirelessPollingOptions.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-[#A1A1AA]">
                          {t.webDevices.filterPollingWireless}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {filterMeta.wirelessPollingOptions.map((hz) => {
                            const active = draftFilters.wirelessPollingHz.includes(hz);
                            const count = draftFacetCounts.wirelessPolling.get(hz) ?? 0;
                            const disabledZero = !active && count === 0;
                            return (
                              <button
                                key={`w-${hz}`}
                                type="button"
                                data-testid={`filter-wireless-hz-${hz}`}
                                aria-pressed={active}
                                disabled={disabledZero}
                                onClick={() =>
                                  setDraftFilters((prev) => ({
                                    ...prev,
                                    wirelessPollingHz: toggleArrayValue(
                                      prev.wirelessPollingHz,
                                      hz
                                    ),
                                  }))
                                }
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium tabular-nums border transition-[background-color,border-color,color,opacity,transform] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                  active
                                    ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold active:scale-[0.97] cursor-pointer'
                                    : disabledZero
                                      ? 'border-white/[0.05] bg-[#0D0D10] text-[#52525B] opacity-40 cursor-not-allowed'
                                      : 'border-white/[0.1] bg-[#111113] text-[#D4D4D8] hover:border-white/25 hover:text-white active:scale-[0.97] cursor-pointer'
                                }`}
                              >
                                <span>{formatHzCompact(hz)}</span>
                                <span
                                  className={`text-[11px] tabular-nums ${
                                    active
                                      ? 'text-[#FF5500]/85'
                                      : disabledZero
                                        ? 'text-[#52525B]'
                                        : 'text-[#A1A1AA]'
                                  }`}
                                >
                                  {count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {filterMeta.wiredPollingOptions.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-[#A1A1AA]">
                          {t.webDevices.filterPollingWired}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {filterMeta.wiredPollingOptions.map((hz) => {
                            const active = draftFilters.wiredPollingHz.includes(hz);
                            const count = draftFacetCounts.wiredPolling.get(hz) ?? 0;
                            const disabledZero = !active && count === 0;
                            return (
                              <button
                                key={`c-${hz}`}
                                type="button"
                                data-testid={`filter-wired-hz-${hz}`}
                                aria-pressed={active}
                                disabled={disabledZero}
                                onClick={() =>
                                  setDraftFilters((prev) => ({
                                    ...prev,
                                    wiredPollingHz: toggleArrayValue(prev.wiredPollingHz, hz),
                                  }))
                                }
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium tabular-nums border transition-[background-color,border-color,color,opacity,transform] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                  active
                                    ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold active:scale-[0.97] cursor-pointer'
                                    : disabledZero
                                      ? 'border-white/[0.05] bg-[#0D0D10] text-[#52525B] opacity-40 cursor-not-allowed'
                                      : 'border-white/[0.1] bg-[#111113] text-[#D4D4D8] hover:border-white/25 hover:text-white active:scale-[0.97] cursor-pointer'
                                }`}
                              >
                                <span>{formatHzCompact(hz)}</span>
                                <span
                                  className={`text-[11px] tabular-nums ${
                                    active
                                      ? 'text-[#FF5500]/85'
                                      : disabledZero
                                        ? 'text-[#52525B]'
                                        : 'text-[#A1A1AA]'
                                  }`}
                                >
                                  {count}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Sensor */}
                {filterMeta.sensorOptions.length > 0 &&
                  (() => {
                    const sortedSensors = [...filterMeta.sensorOptions].sort((a, b) => {
                      const diff =
                        (draftFacetCounts.sensors.get(b) ?? 0) -
                        (draftFacetCounts.sensors.get(a) ?? 0);
                      if (diff !== 0) return diff;
                      return (
                        filterMeta.sensorOptions.indexOf(a) -
                        filterMeta.sensorOptions.indexOf(b)
                      );
                    });
                    const topSensors = sortedSensors.slice(0, COLLAPSED_FACET_OPTION_LIMIT);
                    const topSet = new Set(topSensors);
                    const pinnedSet = new Set(pinnedSensors);
                    const pinnedExtraSensors = sortedSensors.filter(
                      (s) => !topSet.has(s) && pinnedSet.has(s)
                    );
                    const visibleSensors = [...topSensors, ...pinnedExtraSensors];
                    const visibleSet = new Set(visibleSensors);
                    const overflowSensors = sortedSensors.filter((s) => !visibleSet.has(s));

                    const renderSensorOption = (sensor: string) => {
                      const active = draftFilters.sensors.includes(sensor);
                      const count = draftFacetCounts.sensors.get(sensor) ?? 0;
                      const disabledZero = !active && count === 0;
                      return (
                        <button
                          key={sensor}
                          type="button"
                          data-testid={`filter-sensor-${sensor}`}
                          aria-pressed={active}
                          disabled={disabledZero}
                          onClick={() =>
                            setDraftFilters((prev) => ({
                              ...prev,
                              sensors: toggleArrayValue(prev.sensors, sensor),
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-[background-color,border-color,color,opacity,transform] duration-150 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                            active
                              ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold active:scale-[0.97] cursor-pointer'
                              : disabledZero
                                ? 'border-white/[0.05] bg-[#0D0D10] text-[#52525B] opacity-40 cursor-not-allowed'
                                : 'border-white/[0.1] bg-[#111113] text-[#D4D4D8] hover:border-white/25 hover:text-white active:scale-[0.97] cursor-pointer'
                          }`}
                        >
                          <span>{sensor}</span>
                          <span
                            className={`text-[11px] tabular-nums ${
                              active
                                ? 'text-[#FF5500]/85'
                                : disabledZero
                                  ? 'text-[#52525B]'
                                  : 'text-[#A1A1AA]'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    };

                    return (
                      <div className="px-6 py-5 space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                          {t.webDevices.filterSensorTitle}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {visibleSensors.map(renderSensorOption)}
                        </div>
                        {overflowSensors.length > 0 && (
                          <div>
                            <AnimatePresence initial={false}>
                              {isSensorsExpanded && (
                                <motion.div
                                  key="filter-sensors-overflow"
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                                  className="overflow-hidden"
                                >
                                  <div className="pt-2 flex flex-wrap gap-2">
                                    {overflowSensors.map(renderSensorOption)}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                            <button
                              type="button"
                              data-testid="filter-sensors-toggle"
                              aria-expanded={isSensorsExpanded}
                              onClick={() => {
                                if (isSensorsExpanded) {
                                  setPinnedSensors(draftFilters.sensors);
                                  setIsSensorsExpanded(false);
                                } else {
                                  setIsSensorsExpanded(true);
                                }
                              }}
                              className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                            >
                              <span>
                                {isSensorsExpanded
                                  ? t.webDevices.filterShowLess
                                  : t.webDevices.filterShowAll(overflowSensors.length)}
                              </span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isSensorsExpanded ? 'rotate-180' : ''
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* 3. Main Switch */}
                {filterMeta.mainSwitchOptions.length > 0 &&
                  (() => {
                    const sortedSwitches = [...filterMeta.mainSwitchOptions].sort((a, b) => {
                      const diff =
                        (draftFacetCounts.mainSwitches.get(b) ?? 0) -
                        (draftFacetCounts.mainSwitches.get(a) ?? 0);
                      if (diff !== 0) return diff;
                      return (
                        filterMeta.mainSwitchOptions.indexOf(a) -
                        filterMeta.mainSwitchOptions.indexOf(b)
                      );
                    });
                    const topSwitches = sortedSwitches.slice(0, COLLAPSED_FACET_OPTION_LIMIT);
                    const topSet = new Set(topSwitches);
                    const pinnedSet = new Set(pinnedSwitches);
                    const pinnedExtraSwitches = sortedSwitches.filter(
                      (sw) => !topSet.has(sw) && pinnedSet.has(sw)
                    );
                    const visibleSwitches = [...topSwitches, ...pinnedExtraSwitches];
                    const visibleSet = new Set(visibleSwitches);
                    const overflowSwitches = sortedSwitches.filter((sw) => !visibleSet.has(sw));

                    const renderSwitchOption = (sw: string) => {
                      const active = draftFilters.mainSwitches.includes(sw);
                      const count = draftFacetCounts.mainSwitches.get(sw) ?? 0;
                      const disabledZero = !active && count === 0;
                      return (
                        <button
                          key={sw}
                          type="button"
                          data-testid={`filter-switch-${sw}`}
                          aria-pressed={active}
                          disabled={disabledZero}
                          onClick={() =>
                            setDraftFilters((prev) => ({
                              ...prev,
                              mainSwitches: toggleArrayValue(prev.mainSwitches, sw),
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-[background-color,border-color,color,opacity,transform] duration-150 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                            active
                              ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold active:scale-[0.97] cursor-pointer'
                              : disabledZero
                                ? 'border-white/[0.05] bg-[#0D0D10] text-[#52525B] opacity-40 cursor-not-allowed'
                                : 'border-white/[0.1] bg-[#111113] text-[#D4D4D8] hover:border-white/25 hover:text-white active:scale-[0.97] cursor-pointer'
                          }`}
                        >
                          <span>{sw}</span>
                          <span
                            className={`text-[11px] tabular-nums ${
                              active
                                ? 'text-[#FF5500]/85'
                                : disabledZero
                                  ? 'text-[#52525B]'
                                  : 'text-[#A1A1AA]'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    };

                    return (
                      <div className="px-6 py-5 space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                          {t.webDevices.filterMainSwitchTitle}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {visibleSwitches.map(renderSwitchOption)}
                        </div>
                        {overflowSwitches.length > 0 && (
                          <div>
                            <AnimatePresence initial={false}>
                              {isSwitchesExpanded && (
                                <motion.div
                                  key="filter-switches-overflow"
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                                  className="overflow-hidden"
                                >
                                  <div className="pt-2 flex flex-wrap gap-2">
                                    {overflowSwitches.map(renderSwitchOption)}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                            <button
                              type="button"
                              data-testid="filter-switches-toggle"
                              aria-expanded={isSwitchesExpanded}
                              onClick={() => {
                                if (isSwitchesExpanded) {
                                  setPinnedSwitches(draftFilters.mainSwitches);
                                  setIsSwitchesExpanded(false);
                                } else {
                                  setIsSwitchesExpanded(true);
                                }
                              }}
                              className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                            >
                              <span>
                                {isSwitchesExpanded
                                  ? t.webDevices.filterShowLess
                                  : t.webDevices.filterShowAll(overflowSwitches.length)}
                              </span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isSwitchesExpanded ? 'rotate-180' : ''
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {/* 4. Connectivity */}
                {filterMeta.connectivityOptions.length > 0 && (
                  <div className="px-6 py-5 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                      {t.webDevices.filterConnectivityTitle}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {filterMeta.connectivityOptions.map((conn) => {
                        const active = draftFilters.connectivity.includes(conn);
                        const count = draftFacetCounts.connectivity.get(conn) ?? 0;
                        const disabledZero = !active && count === 0;
                        return (
                          <button
                            key={conn}
                            type="button"
                            data-testid={`filter-connectivity-${conn}`}
                            aria-pressed={active}
                            disabled={disabledZero}
                            onClick={() =>
                              setDraftFilters((prev) => ({
                                ...prev,
                                connectivity: toggleArrayValue(prev.connectivity, conn),
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-[background-color,border-color,color,opacity,transform] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                              active
                                ? 'border-[#FF5500] bg-[#FF5500]/16 text-[#FF5500] font-semibold active:scale-[0.97] cursor-pointer'
                                : disabledZero
                                  ? 'border-white/[0.05] bg-[#0D0D10] text-[#52525B] opacity-40 cursor-not-allowed'
                                  : 'border-white/[0.1] bg-[#111113] text-[#D4D4D8] hover:border-white/25 hover:text-white active:scale-[0.97] cursor-pointer'
                            }`}
                          >
                            <span>{connectivityLabel(conn)}</span>
                            <span
                              className={`text-[11px] tabular-nums ${
                                active
                                  ? 'text-[#FF5500]/85'
                                  : disabledZero
                                    ? 'text-[#52525B]'
                                    : 'text-[#A1A1AA]'
                              }`}
                            >
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. Max DPI (Dual Range Slider) */}
                {filterMeta.dpiBounds && filterMeta.dpiBounds.max > filterMeta.dpiBounds.min && (
                  <div className="px-6 py-5 space-y-3.5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                      {t.webDevices.filterMaxDpiTitle}
                    </h3>
                    <DualRangeSlider
                      min={filterMeta.dpiBounds.min}
                      max={filterMeta.dpiBounds.max}
                      step={filterMeta.dpiBounds.step}
                      value={
                        draftFilters.dpiRange ?? [
                          filterMeta.dpiBounds.min,
                          filterMeta.dpiBounds.max,
                        ]
                      }
                      onChange={(next) =>
                        setDraftFilters((prev) => ({
                          ...prev,
                          dpiRange: normalizeRange(next, filterMeta.dpiBounds),
                        }))
                      }
                      formatValue={(v) => `${v.toLocaleString('en-US')} DPI`}
                      minAriaLabel={t.webDevices.rangeMinAria(t.webDevices.filterMaxDpiTitle)}
                      maxAriaLabel={t.webDevices.rangeMaxAria(t.webDevices.filterMaxDpiTitle)}
                      testIdPrefix="filter-dpi"
                    />
                  </div>
                )}

                {/* 6. Battery Capacity (mAh) (Dual Range Slider) */}
                {filterMeta.batteryBounds &&
                  filterMeta.batteryBounds.max > filterMeta.batteryBounds.min && (
                    <div className="px-6 py-5 space-y-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                        {t.webDevices.filterBatteryTitle}
                      </h3>
                      <DualRangeSlider
                        min={filterMeta.batteryBounds.min}
                        max={filterMeta.batteryBounds.max}
                        step={filterMeta.batteryBounds.step}
                        value={
                          draftFilters.batteryRange ?? [
                            filterMeta.batteryBounds.min,
                            filterMeta.batteryBounds.max,
                          ]
                        }
                        onChange={(next) =>
                          setDraftFilters((prev) => ({
                            ...prev,
                            batteryRange: normalizeRange(next, filterMeta.batteryBounds),
                          }))
                        }
                        formatValue={(v) => `${v} mAh`}
                        minAriaLabel={t.webDevices.rangeMinAria(t.webDevices.filterBatteryTitle)}
                        maxAriaLabel={t.webDevices.rangeMaxAria(t.webDevices.filterBatteryTitle)}
                        testIdPrefix="filter-battery"
                      />
                    </div>
                  )}

                {/* 7. Release Year (Dual Range Slider) */}
                {filterMeta.yearBounds &&
                  filterMeta.yearBounds.max > filterMeta.yearBounds.min && (
                    <div className="px-6 py-5 space-y-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                        {t.webDevices.filterReleaseYearTitle}
                      </h3>
                      <DualRangeSlider
                        min={filterMeta.yearBounds.min}
                        max={filterMeta.yearBounds.max}
                        step={1}
                        value={
                          draftFilters.yearRange ?? [
                            filterMeta.yearBounds.min,
                            filterMeta.yearBounds.max,
                          ]
                        }
                        onChange={(next) =>
                          setDraftFilters((prev) => ({
                            ...prev,
                            yearRange: normalizeRange(next, filterMeta.yearBounds),
                          }))
                        }
                        formatValue={(v) => String(v)}
                        minAriaLabel={t.webDevices.rangeMinAria(
                          t.webDevices.filterReleaseYearTitle
                        )}
                        maxAriaLabel={t.webDevices.rangeMaxAria(
                          t.webDevices.filterReleaseYearTitle
                        )}
                        testIdPrefix="filter-year"
                      />
                    </div>
                  )}
              </div>

              {/* Sticky Drawer Footer */}
              <div className="px-6 py-4 border-t border-white/[0.08] bg-[#131316] flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  data-testid="devices-filter-drawer-reset"
                  disabled={draftActiveCount === 0}
                  onClick={handleResetDraft}
                  className="px-3.5 py-2.5 border border-white/[0.12] hover:border-white/30 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                >
                  {t.webDevices.filterDrawerReset}
                </button>

                <button
                  type="button"
                  data-testid="devices-filter-drawer-apply"
                  onClick={handleApplyDrawer}
                  className="flex-1 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold tabular-nums active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
                >
                  {t.webDevices.filterDrawerApply(draftMatchCount)}
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sticky 2-4 Model Comparison Tray */}
      <AnimatePresence>
        {compareDevices.length > 0 && (
          <motion.div
            key="devices-compare-tray"
            data-testid="devices-compare-tray"
            initial={{ y: 72, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 72, opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="fixed bottom-0 inset-x-0 z-30 border-t border-white/[0.12] bg-[#141417]/95 backdrop-blur-md"
          >
            <div className="w-full px-5 sm:px-6 lg:px-8 xl:px-10 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
                <span className="text-xs font-semibold tabular-nums text-[#A1A1AA] whitespace-nowrap shrink-0">
                  {lang === 'ja'
                    ? `比較トレイ (${compareDevices.length}/${MAX_COMPARE_TRAY_ITEMS})`
                    : `Compare (${compareDevices.length}/${MAX_COMPARE_TRAY_ITEMS})`}
                </span>

                <div className="flex items-center gap-2 min-w-0">
                  {compareDevices.map((dev) => (
                    <div
                      key={dev.id}
                      className="inline-flex items-center gap-2 pl-2 pr-1.5 py-1 bg-[#1D1D22] border border-white/[0.1] shrink-0"
                    >
                      {dev.imageUrl && !failedImages[`${dev.id}:${dev.imageUrl}`] && (
                        <img
                          src={dev.imageUrl}
                          alt=""
                          className="w-5 h-5 object-contain shrink-0"
                          referrerPolicy="no-referrer"
                          draggable={false}
                        />
                      )}
                      <span className="text-xs font-medium text-[#F4F4F6] max-w-[140px] truncate">
                        {dev.displayName}
                      </span>
                      <button
                        type="button"
                        aria-label={lang === 'ja' ? `${dev.displayName} を比較から外す` : `Remove ${dev.displayName}`}
                        onClick={() => handleToggleCompareId(dev.id)}
                        className="p-0.5 text-[#71717A] hover:text-[#F4F4F6] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="px-2.5 py-1.5 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {lang === 'ja' ? 'クリア' : 'Clear'}
                </button>

                <button
                  type="button"
                  data-testid="devices-open-spec-diff-btn"
                  disabled={compareDevices.length < 2}
                  onClick={() => setIsSpecCompareModalOpen(true)}
                  className="px-3.5 py-2 border border-white/[0.14] hover:border-white/35 text-xs font-medium text-[#F4F4F6] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {lang === 'ja' ? 'スペック比較表' : 'Spec Table'}
                </button>

                {onOpenCompare && (
                  <button
                    type="button"
                    data-testid="devices-jump-compare-btn"
                    onClick={() => onOpenCompare(compareIds)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />
                    <span>{lang === 'ja' ? '実寸比較で重ねる' : 'Open in Compare'}</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline Side-by-Side Spec Comparison Modal (2-4 models) */}
      <AnimatePresence>
        {isSpecCompareModalOpen && compareDevices.length >= 2 && (
          <motion.div
            key="devices-spec-compare-modal"
            data-testid="devices-spec-compare-modal"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setIsSpecCompareModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-5xl max-h-[88vh] bg-[#141417] border border-white/[0.12] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <div>
                  <h2 className="text-base font-semibold text-[#F4F4F6]">
                    {lang === 'ja' ? 'スペック比較' : 'Specification Comparison'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#8E8E96]">
                    {lang === 'ja'
                      ? '選択したモデルの主要スペックを並べて確認できます。'
                      : 'Compare key hardware specs side by side.'}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  {onOpenCompare && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSpecCompareModalOpen(false);
                        onOpenCompare(compareIds);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Layers className="w-3.5 h-3.5" strokeWidth={1.9} />
                      <span>{lang === 'ja' ? '実寸比較で重ねる' : 'Open in Compare'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={lang === 'ja' ? '閉じる' : 'Close'}
                    onClick={() => setIsSpecCompareModalOpen(false)}
                    className="p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-auto p-6">
                {(() => {
                  const minWeight = Math.min(
                    ...compareDevices
                      .map((d) => d.weightGrams)
                      .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
                  );
                  const maxWirelessHz = Math.max(
                    ...compareDevices.map((d) => d.maxPollingHzWireless || 0)
                  );
                  return (
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-white/[0.08]">
                          <th className="py-3 pr-4 text-xs font-medium text-[#71717A] w-32 sm:w-40 align-bottom">
                            {lang === 'ja' ? '項目' : 'Spec'}
                          </th>
                          {compareDevices.map((dev) => (
                            <th key={dev.id} className="py-3 px-3 align-bottom min-w-[160px]">
                              <div className="flex flex-col items-center text-center gap-2">
                                <div className="w-24 h-24 flex items-center justify-center">
                                  {dev.imageUrl && !failedImages[`${dev.id}:${dev.imageUrl}`] ? (
                                    <img
                                      src={dev.imageUrl}
                                      alt={dev.displayName}
                                      className="w-full h-full object-contain"
                                      referrerPolicy="no-referrer"
                                      draggable={false}
                                    />
                                  ) : (
                                    <TopDownMouseSilhouette online={true} size="normal" />
                                  )}
                                </div>
                                <div className="text-xs font-semibold text-[#F4F4F6] leading-snug">
                                  {dev.displayName}
                                </div>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-xs">
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {t.webDevices.specBrand}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center text-[#E4E4E7]">
                              {dev.brand || '—'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {lang === 'ja' ? '重量' : 'Weight'}
                          </th>
                          {compareDevices.map((dev) => {
                            const isLightest =
                              typeof dev.weightGrams === 'number' &&
                              Number.isFinite(minWeight) &&
                              dev.weightGrams === minWeight;
                            return (
                              <td
                                key={dev.id}
                                className={`py-2.5 px-3 text-center tabular-nums font-semibold ${
                                  isLightest ? 'text-[#FF5500]' : 'text-[#E4E4E7]'
                                }`}
                              >
                                {typeof dev.weightGrams === 'number'
                                  ? `${Math.round(dev.weightGrams)}g`
                                  : '—'}
                              </td>
                            );
                          })}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {lang === 'ja' ? 'サイズ (L×W×H)' : 'Dimensions'}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center tabular-nums text-[#E4E4E7]">
                              {dev.dimensionsMm
                                ? `${dev.dimensionsMm.length} × ${dev.dimensionsMm.width} × ${dev.dimensionsMm.height} mm`
                                : '—'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {t.webDevices.specShapeSize}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center text-[#E4E4E7]">
                              {formatShapeSize(dev.shape, dev.sizeClass, lang, dev.dimensionsMm) ?? '—'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {t.webDevices.specPolling}
                          </th>
                          {compareDevices.map((dev) => (
                            <td
                              key={dev.id}
                              className={`py-2.5 px-3 text-center tabular-nums font-medium ${
                                dev.maxPollingHzWireless === maxWirelessHz && maxWirelessHz > 0
                                  ? 'text-[#FF5500]'
                                  : 'text-[#E4E4E7]'
                              }`}
                            >
                              {formatPollingPair(dev.maxPollingHzWireless, dev.maxPollingHzWired)}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {t.webDevices.specSensor}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center text-[#E4E4E7]">
                              {dev.sensor ?? '—'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {lang === 'ja' ? 'メインスイッチ' : 'Main Switch'}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center text-[#E4E4E7]">
                              {dev.mainSwitch ?? '—'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {lang === 'ja' ? '対応機能' : 'Supported Features'}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center text-[#A1A1AA]">
                              {getSupportedFeatureLabels(dev, lang).join(' · ')}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <th className="py-2.5 pr-4 font-medium text-[#8E8E96]">
                            {lang === 'ja' ? '発売年' : 'Release Year'}
                          </th>
                          {compareDevices.map((dev) => (
                            <td key={dev.id} className="py-2.5 px-3 text-center tabular-nums text-[#E4E4E7]">
                              {dev.releaseYear ?? '—'}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  );
                })()}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Hardware Specs Modal */}
      <DeviceSpecsModal
        open={Boolean(selectedSpecsModal)}
        displayName={selectedSpecsModal?.device.displayName ?? ''}
        brand={selectedSpecsModal?.device.brand}
        imageUrl={selectedSpecsModal?.device.imageUrl}
        spec={selectedSpecsModal?.device}
        editions={selectedSpecsModal?.device.editions}
        variations={selectedSpecsModal?.device.variations}
        initialEditionId={selectedSpecsModal?.initialEditionId}
        initialVariationId={selectedSpecsModal?.initialVariationId}
        shareUrl={
          !isAppMode && selectedSpecsModal && typeof window !== 'undefined'
            ? `${window.location.origin}/${lang === 'ja' ? 'jp' : 'en'}/devices?model=${encodeURIComponent(
                selectedSpecsModal.device.id
              )}`
            : null
        }
        onClose={() => setSelectedSpecsModal(null)}
      />
    </div>
  );
};
