import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Language, useI18n } from '../i18n';
import { ColorPresetItem, MouseDimensionsMm } from '../types/mouse';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import { DeviceSpecsModal, findMatchingVariationId } from './HardwareSpecsView';

export interface SupportedDeviceItem {
  id: string;
  displayName: string;
  brand: string;
  imageUrl?: string | null;
  sensor?: string | null;
  maxIps?: number | null;
  maxAccelG?: number | null;
  mcu?: string | null;
  mainSwitch?: string | null;
  encoder?: string | null;
  weightGrams?: number | null;
  weightLabel?: string | null;
  dimensionsMm?: MouseDimensionsMm | null;
  shape?: string | null;
  sizeClass?: string | null;
  shellMaterial?: string | null;
  coating?: string | null;
  feet?: string | null;
  buttonCount?: number | null;
  connectivity?: string[] | null;
  supportsBluetooth?: boolean | null;
  bluetoothVersion?: string | null;
  minDpi?: number | null;
  maxDpi: number;
  dpiStep?: number | null;
  maxPollingHzWireless: number;
  maxPollingHzWired?: number | null;
  batteryCapacityMah?: number | null;
  officialMaxHours1000Hz?: number | null;
  includedDongle?: string | null;
  releaseYear?: number | null;
  bmsCalibrationTier?: 'empirical' | 'spec_baseline' | string;
  variations?: ColorPresetItem[];
}

export interface WebDevicesPageProps {
  onBackToHome: () => void;
  onSelectLang?: (nextLang: Language) => void;
}

type FeatureFilterKey = 'has8k' | 'dual8k' | 'empirical';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DEVICES_API_URL = '/api/devices';
const DOWNLOAD_LATEST_URL = '/api/download/latest';
const DEVELOPER_X_URL = 'https://x.com/3koN0u9a';
const DEVELOPER_X_HANDLE = '@3koN0u9a';
const DEVELOPER_DISCORD_ID = 'dr.3ko_';
const GITHUB_REPO_URL = 'https://github.com/tttdattt/mouse-deck';

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

function formatHzCompact(hz: number | null | undefined): string {
  if (typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return '—';
  if (hz >= 1000 && hz % 1000 === 0) {
    return `${hz / 1000}K`;
  }
  if (hz >= 1000) {
    return `${(hz / 1000).toFixed(1)}K`;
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

function asVariations(val: unknown): ColorPresetItem[] | undefined {
  if (!Array.isArray(val)) return undefined;
  const items: ColorPresetItem[] = [];
  for (const entry of val) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = asTrimmedString(obj.id);
    const label = asTrimmedString(obj.label);
    const imageUrl = asTrimmedString(obj.imageUrl);
    if (!id || !label || !imageUrl) continue;
    const colorHex = asTrimmedString(obj.colorHex) ?? '#52525B';
    const autoDetected = typeof obj.autoDetected === 'boolean' ? obj.autoDetected : undefined;
    const officialName = asTrimmedString(obj.officialName);
    items.push({
      id,
      label,
      colorHex,
      imageUrl,
      ...(autoDetected !== undefined ? { autoDetected } : {}),
      ...(officialName ? { officialName } : {}),
    });
  }
  return items.length > 0 ? items : undefined;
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
    variations: asVariations(obj.variations),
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

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const WebDevicesPage: React.FC<WebDevicesPageProps> = ({
  onBackToHome,
  onSelectLang,
}) => {
  const { lang, setLang, t } = useI18n();
  const [devices, setDevices] = useState<SupportedDeviceItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [fetchNonce, setFetchNonce] = useState<number>(0);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const [featureFilters, setFeatureFilters] = useState<Record<FeatureFilterKey, boolean>>({
    has8k: false,
    dual8k: false,
    empirical: false,
  });

  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const [selectedSpecsModal, setSelectedSpecsModal] = useState<{
    device: SupportedDeviceItem;
    initialVariationId: string | null;
  } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const discordTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const homeHref = lang === 'ja' ? '/jp' : '/en';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (discordTimerRef.current !== null) {
        window.clearTimeout(discordTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');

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
        setDevices(parsed);
        setStatus('ready');
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (!mountedRef.current) return;
        setStatus('error');
      }
    };

    void loadDevices();
    return () => controller.abort();
  }, [fetchNonce]);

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

  const handleHomeLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onBackToHome();
    },
    [onBackToHome]
  );

  const handleRetry = useCallback(() => {
    setFetchNonce((n) => n + 1);
  }, []);

  const handleToggleFeature = useCallback((key: FeatureFilterKey) => {
    setFeatureFilters((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedBrand(null);
    setFeatureFilters({
      has8k: false,
      dual8k: false,
      empirical: false,
    });
  }, []);

  const handleCopyDiscord = useCallback(async () => {
    const ok = await copyTextToClipboard(DEVELOPER_DISCORD_ID);
    if (!ok || !mountedRef.current) return;
    setCopiedDiscord(true);
    if (discordTimerRef.current !== null) {
      window.clearTimeout(discordTimerRef.current);
    }
    discordTimerRef.current = window.setTimeout(() => {
      discordTimerRef.current = null;
      if (mountedRef.current) setCopiedDiscord(false);
    }, 2200);
  }, []);

  // Dynamically extract unique brands and counts from API response (never hardcoded)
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

  // Clear selectedBrand automatically if refreshed dataset no longer contains it
  useEffect(() => {
    if (selectedBrand && !brandStats.some((b) => b.brand === selectedBrand)) {
      setSelectedBrand(null);
    }
  }, [brandStats, selectedBrand]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedBrand !== null ||
    featureFilters.has8k ||
    featureFilters.dual8k ||
    featureFilters.empirical;

  const filteredDevices = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return devices.filter((dev) => {
      if (selectedBrand && dev.brand !== selectedBrand) return false;

      const wirelessHz = dev.maxPollingHzWireless;
      const wiredHz = dev.maxPollingHzWired ?? 0;

      if (featureFilters.has8k && wirelessHz < 8000 && wiredHz < 8000) {
        return false;
      }
      if (featureFilters.dual8k && (wirelessHz < 8000 || wiredHz < 8000)) {
        return false;
      }
      if (featureFilters.empirical && dev.bmsCalibrationTier !== 'empirical') {
        return false;
      }

      if (tokens.length > 0) {
        const variationText = (dev.variations ?? [])
          .map((v) => `${v.label} ${v.officialName ?? ''}`)
          .join(' ');
        const haystack = `${dev.displayName} ${dev.brand} ${dev.sensor ?? ''} ${dev.id} ${variationText}`.toLowerCase();
        for (const token of tokens) {
          if (!haystack.includes(token)) return false;
        }
      }

      return true;
    });
  }, [devices, searchQuery, selectedBrand, featureFilters]);

  const handleOpenDeviceSpecs = useCallback(
    (dev: SupportedDeviceItem) => {
      const baseHaystack = `${dev.displayName} ${dev.brand} ${dev.sensor ?? ''} ${dev.id}`;
      const initialVariationId = findMatchingVariationId(
        searchQuery,
        dev.variations,
        baseHaystack
      );
      setSelectedSpecsModal({ device: dev, initialVariationId });
    },
    [searchQuery]
  );

  const featureToggleOptions: Array<{ key: FeatureFilterKey; label: string }> = useMemo(
    () => [
      { key: 'has8k', label: t.webDevices.filter8k },
      { key: 'dual8k', label: t.webDevices.filterDual8k },
      { key: 'empirical', label: t.webDevices.filterEmpirical },
    ],
    [t.webDevices.filter8k, t.webDevices.filterDual8k, t.webDevices.filterEmpirical]
  );

  return (
    <div
      data-testid="web-devices-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <a
            href={homeHref}
            data-testid="devices-brand-home-link"
            onClick={handleHomeLinkClick}
            className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
          >
            <span className="w-2 h-2 bg-[#FF5500] shrink-0" aria-hidden="true" />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-[#F4F4F6] hover:text-white uppercase transition-colors duration-150">
              MOUSE DECK
            </span>
          </a>

          <div className="flex items-center gap-4 sm:gap-5 shrink-0">
            <a
              href={homeHref}
              data-testid="devices-back-home-link"
              onClick={handleHomeLinkClick}
              className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M13 8H3.5M3.5 8L7.5 4M3.5 8L7.5 12"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="square"
                />
              </svg>
              <span>{t.webDevices.backToHome}</span>
            </a>

            <div
              role="group"
              aria-label={t.webLanding.langSwitchAria}
              className="inline-flex items-center border border-white/[0.08] bg-[#18181B] p-0.5 shrink-0"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleChangeLang(opt.value)}
                    className={`relative px-2.5 py-1 text-[11px] font-mono tracking-wide transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                      active ? 'text-[#F4F4F6]' : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="devices-lang-active"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 bg-white/[0.08]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Page Title & Summary */}
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pt-12 lg:pt-16 pb-8">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="max-w-[780px]"
          >
            <div className="font-mono text-[11px] tracking-[0.2em] text-[#FF5500] uppercase">
              {t.webDevices.kicker}
            </div>
            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.12] text-[#F4F4F6]">
              {t.webDevices.title}
            </h1>
            <p className="mt-3 text-sm text-[#A1A1AA] max-w-[64ch] leading-relaxed">
              {t.webDevices.subtitle}
            </p>
          </motion.div>
        </section>

        {/* Search & Filter Controls */}
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pb-6">
          <div className="border border-white/[0.08] bg-[#18181B]/60 p-4 sm:p-5 space-y-4">
            {/* Search Box + Feature Filters Row */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-3.5">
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
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <path
                          d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="square"
                        />
                      </svg>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* Feature Toggles */}
              <div
                role="group"
                aria-label={t.webDevices.featureFilterLabel}
                className="flex flex-wrap items-center gap-2 shrink-0"
              >
                <span className="font-mono text-[11px] text-[#71717A] uppercase tracking-[0.08em] mr-1 hidden sm:inline">
                  {t.webDevices.featureFilterLabel}
                </span>
                {featureToggleOptions.map((opt) => {
                  const active = featureFilters[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={`devices-feature-filter-${opt.key}`}
                      aria-pressed={active}
                      onClick={() => handleToggleFeature(opt.key)}
                      className={`inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                        active
                          ? 'border-[#FF5500]/75 bg-[#FF5500]/14 text-[#FF5500]'
                          : 'border-white/[0.1] bg-[#111113] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 border flex items-center justify-center transition-colors duration-150 ${
                          active
                            ? 'border-[#FF5500] bg-[#FF5500] text-white'
                            : 'border-white/25 bg-transparent text-transparent'
                        }`}
                      >
                        <svg width="9" height="9" viewBox="0 0 10 10" fill="none">
                          <path
                            d="M2 5.2L4.2 7.4L8.2 2.8"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="square"
                          />
                        </svg>
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Brand Filter Row (Populated strictly from API data) */}
            {status === 'ready' && brandStats.length > 0 && (
              <div className="pt-3.5 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-[#71717A] uppercase tracking-[0.08em] mr-1">
                  {t.webDevices.brandFilterLabel}
                </span>

                <button
                  type="button"
                  data-testid="devices-brand-filter-all"
                  aria-pressed={selectedBrand === null}
                  onClick={() => setSelectedBrand(null)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono tabular-nums border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                    selectedBrand === null
                      ? 'border-white/40 bg-white/[0.1] text-[#F4F4F6]'
                      : 'border-white/[0.08] bg-[#111113] text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/20'
                  }`}
                >
                  <span className="font-sans font-medium">{t.webDevices.brandAll}</span>
                  <span className="text-[11px] opacity-75">({devices.length})</span>
                </button>

                {brandStats.map(({ brand, count }) => {
                  const active = selectedBrand === brand;
                  return (
                    <button
                      key={brand}
                      type="button"
                      data-testid={`devices-brand-filter-${brand}`}
                      aria-pressed={active}
                      onClick={() => setSelectedBrand((prev) => (prev === brand ? null : brand))}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono tabular-nums border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                        active
                          ? 'border-[#FF5500]/75 bg-[#FF5500]/14 text-[#FF5500]'
                          : 'border-white/[0.08] bg-[#111113] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/20'
                      }`}
                    >
                      <span>{brand}</span>
                      <span className="text-[11px] opacity-70">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Result Count & Reset Bar */}
          {status === 'ready' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div
                data-testid="devices-result-count"
                className="font-mono tabular-nums text-[#A1A1AA]"
              >
                {t.webDevices.showingCount(filteredDevices.length, devices.length)}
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
                    onClick={handleResetFilters}
                    className="text-xs font-medium text-[#FF5500] hover:text-[#ff7029] transition-colors duration-150 cursor-pointer focus-visible:outline-none underline underline-offset-4"
                  >
                    {t.webDevices.resetFilters}
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          )}
        </section>

        {/* Main Directory Content (Loading / Error / Empty / Grid) */}
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pb-14">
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
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="bg-[#111113] border border-white/[0.08] overflow-hidden animate-pulse"
                    >
                      <div className="h-40 w-full bg-[#0D0D10] border-b border-white/[0.06]" />
                      <div className="p-5 space-y-5">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="h-3 w-20 bg-white/[0.08]" />
                            <div className="h-4 w-24 bg-white/[0.06]" />
                          </div>
                          <div className="h-5 w-44 bg-white/[0.1]" />
                        </div>
                        <div className="pt-3.5 border-t border-white/[0.06] grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-14 bg-white/[0.06]" />
                            <div className="h-3.5 w-20 bg-white/[0.09]" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-14 bg-white/[0.06]" />
                            <div className="h-3.5 w-16 bg-white/[0.09]" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-20 bg-white/[0.06]" />
                            <div className="h-3.5 w-16 bg-white/[0.09]" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="h-2.5 w-16 bg-white/[0.06]" />
                            <div className="h-3.5 w-16 bg-white/[0.09]" />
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
                    onClick={handleResetFilters}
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
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
              >
                {filteredDevices.map((dev, index) => {
                  const isEmpirical = dev.bmsCalibrationTier === 'empirical';
                  const pollingPair = formatPollingPair(
                    dev.maxPollingHzWireless,
                    dev.maxPollingHzWired
                  );
                  const imageKey = `${dev.id}:${dev.imageUrl ?? ''}`;
                  const showImage = Boolean(dev.imageUrl) && !failedImages[imageKey];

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
                        delay: Math.min(index * 0.02, 0.24),
                        ease: EASE_OUT_EXPO,
                      }}
                      className="group bg-[#111113] hover:bg-[#151518] border border-white/[0.08] hover:border-[#FF5500]/65 transition-[background-color,border-color,transform] duration-150 active:scale-[0.995] flex flex-col justify-between overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                    >
                      {/* Official Mouse Photo Stage */}
                      <div className="h-40 w-full bg-[#0D0D10] border-b border-white/[0.06] flex items-center justify-center p-4">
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
                            className="max-h-full max-w-full object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1"
                          />
                        ) : (
                          <TopDownMouseSilhouette online={true} size="compact" />
                        )}
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-[#A1A1AA] uppercase truncate">
                              {dev.brand}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-mono whitespace-nowrap shrink-0 border ${
                                isEmpirical
                                  ? 'border-[#FF5500]/45 bg-[#FF5500]/10 text-[#FF5500]'
                                  : 'border-white/[0.1] bg-white/[0.02] text-[#8E8E96]'
                              }`}
                            >
                              {isEmpirical
                                ? t.webDevices.tierEmpirical
                                : t.webDevices.tierSpecBaseline}
                            </span>
                          </div>

                          <h2
                            title={dev.displayName}
                            className="mt-2.5 text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] group-hover:text-white leading-snug truncate transition-colors"
                          >
                            {dev.displayName}
                          </h2>
                        </div>

                        <div className="space-y-3.5">
                          <dl className="pt-3.5 border-t border-white/[0.06] grid grid-cols-2 gap-x-4 gap-y-2.5 font-mono tabular-nums">
                            <div className="min-w-0">
                              <dt className="text-[10px] text-[#71717A] uppercase tracking-[0.06em]">
                                {t.webDevices.specSensor}
                              </dt>
                              <dd className="mt-0.5 text-xs text-[#E4E4E7] truncate">
                                {dev.sensor ?? '—'}
                              </dd>
                            </div>

                            <div className="min-w-0">
                              <dt className="text-[10px] text-[#71717A] uppercase tracking-[0.06em]">
                                {t.webDevices.specMaxDpi}
                              </dt>
                              <dd className="mt-0.5 text-xs text-[#E4E4E7]">
                                {dev.maxDpi > 0 ? dev.maxDpi.toLocaleString() : '—'}
                              </dd>
                            </div>

                            <div className="min-w-0">
                              <dt className="text-[10px] text-[#71717A] uppercase tracking-[0.06em]">
                                {t.webDevices.specPolling}
                              </dt>
                              <dd className="mt-0.5 text-xs text-[#E4E4E7]">{pollingPair}</dd>
                            </div>

                            <div className="min-w-0">
                              <dt className="text-[10px] text-[#71717A] uppercase tracking-[0.06em]">
                                {t.webDevices.specBattery}
                              </dt>
                              <dd className="mt-0.5 text-xs text-[#E4E4E7]">
                                {dev.batteryCapacityMah ? `${dev.batteryCapacityMah} mAh` : '—'}
                              </dd>
                            </div>
                          </dl>

                          <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                            {dev.variations && dev.variations.length >= 2 ? (
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="flex items-center -space-x-0.5 shrink-0" aria-hidden="true">
                                  {dev.variations.slice(0, 5).map((v) => (
                                    <span
                                      key={v.id}
                                      className="w-2.5 h-2.5 rounded-full border border-[#111113] ring-1 ring-white/20"
                                      style={{ backgroundColor: v.colorHex || '#52525B' }}
                                    />
                                  ))}
                                </div>
                                <span className="font-mono tabular-nums text-[11px] text-[#71717A] truncate">
                                  {t.webDevices.variationsCount(dev.variations.length)}
                                </span>
                              </div>
                            ) : (
                              <span />
                            )}

                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#8E8E96] group-hover:text-[#FF5500] shrink-0 transition-colors">
                              <span>{t.webDevices.viewSpecs}</span>
                              <span aria-hidden="true">→</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Bottom Support Request & Download Strip */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-12 lg:py-14">
            <div className="border border-white/[0.08] bg-[#18181B]/70 p-6 lg:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-[#F4F4F6]">
                  {t.webDevices.requestHeading}
                </h2>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] max-w-[65ch] leading-relaxed">
                  {t.webDevices.requestBody}
                </p>

                <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono">
                  <a
                    href={DEVELOPER_X_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150"
                  >
                    <span className="text-[#71717A]">{t.webLanding.footerX}:</span>
                    <span className="text-[#F4F4F6] hover:text-[#FF5500]">
                      {DEVELOPER_X_HANDLE}
                    </span>
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 12 12"
                      fill="none"
                      aria-hidden="true"
                      className="shrink-0 opacity-75"
                    >
                      <path
                        d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinecap="square"
                      />
                    </svg>
                  </a>

                  <div className="inline-flex items-center gap-2">
                    <span className="text-[#71717A]">{t.webLanding.footerDiscord}:</span>
                    <span className="text-[#F4F4F6]">{DEVELOPER_DISCORD_ID}</span>
                    <button
                      type="button"
                      data-testid="devices-copy-discord-btn"
                      aria-label={t.webLanding.copyDiscordAria}
                      onClick={() => void handleCopyDiscord()}
                      className={`px-2 py-0.5 border text-[11px] transition-colors duration-150 active:scale-[0.96] cursor-pointer focus-visible:outline-none ${
                        copiedDiscord
                          ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10'
                          : 'border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
                      }`}
                    >
                      {copiedDiscord ? t.webLanding.copiedBtn : t.webLanding.copyBtn}
                    </button>
                  </div>
                </div>
              </div>

              <a
                href={DOWNLOAD_LATEST_URL}
                data-testid="devices-download-cta"
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 self-start lg:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    d="M8 2.2V10.5M8 10.5L4.8 7.3M8 10.5L11.2 7.3M2.5 13.3H13.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="square"
                  />
                </svg>
                <span>{t.webDevices.downloadWindowsBtn}</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.18em] text-[#F4F4F6] uppercase">
            <span className="w-1.5 h-1.5 bg-[#FF5500]" aria-hidden="true" />
            <span>MOUSE DECK</span>
          </div>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150"
          >
            <span>{t.webLanding.footerGithub}</span>
            <svg
              width="10"
              height="10"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden="true"
              className="shrink-0 opacity-75"
            >
              <path
                d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="square"
              />
            </svg>
          </a>
        </div>
      </footer>

      {/* Shared Hardware Specs Modal */}
      <DeviceSpecsModal
        open={Boolean(selectedSpecsModal)}
        displayName={selectedSpecsModal?.device.displayName ?? ''}
        brand={selectedSpecsModal?.device.brand}
        imageUrl={selectedSpecsModal?.device.imageUrl}
        spec={selectedSpecsModal?.device}
        variations={selectedSpecsModal?.device.variations}
        initialVariationId={selectedSpecsModal?.initialVariationId}
        onClose={() => setSelectedSpecsModal(null)}
      />
    </div>
  );
};
