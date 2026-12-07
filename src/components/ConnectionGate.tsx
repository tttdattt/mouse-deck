import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Image as ImageIcon,
  MoreVertical,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  CollectionDeviceView,
  CollectionSnapshot,
  ColorPresetItem,
  DeviceSettings,
  SupportedDeviceCatalogItem,
} from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { useI18n } from '../i18n';

export const CONFIRMED_DEVICES_STORAGE_KEY = 'mouse_deck_confirmed_devices_v1';

export function getConfirmedDeviceKinds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CONFIRMED_DEVICES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export function saveConfirmedDeviceKinds(kinds: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(kinds.filter((k) => typeof k === 'string' && k.length > 0)));
    window.localStorage.setItem(CONFIRMED_DEVICES_STORAGE_KEY, JSON.stringify(unique));
  } catch {
    // Ignore storage errors
  }
}

export function addConfirmedDeviceKind(deviceKind: string): string[] {
  const existing = getConfirmedDeviceKinds();
  const next = Array.from(new Set([...existing, deviceKind]));
  saveConfirmedDeviceKinds(next);
  return next;
}

export function isDeviceKindConfirmed(deviceKind: string): boolean {
  if (!deviceKind) return false;
  return getConfirmedDeviceKinds().includes(deviceKind);
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface ConnectionGateProps {
  snapshot: CollectionSnapshot;
  settings: DeviceSettings;
  isWebDemo?: boolean;
  onNavigateLanding?: () => void;
  onSelectDevice: (deviceKind: string) => Promise<void>;
  onRescan: () => Promise<void>;
  onSetFavorite: (deviceKind: string | null) => Promise<void>;
  onAddDevice: (deviceKind: string) => Promise<void>;
  onRemoveDevice: (deviceKind: string) => Promise<void>;
  onPickImage: (deviceKind: string) => Promise<void>;
  onClearImage: (deviceKind: string) => Promise<void>;
  onSelectPresetImage?: (
    deviceKind: string,
    eid: number | null | undefined,
    presetImageUrl: string | null
  ) => Promise<void>;
}

/**
 * Precision top-down SVG mouse silhouette fallback when official image is unavailable or offline.
 * Subtle geometric variation by brand so LAMZU, WLMOUSE, and Attack Shark remain recognizable.
 */
const TopDownMouseSilhouette: React.FC<{
  brand?: string;
  deviceKind: string;
  online: boolean;
  compact?: boolean;
}> = ({ brand, deviceKind, online, compact = false }) => {
  const normalized = `${brand ?? ''} ${deviceKind}`.toLowerCase();
  const isWlmouse = normalized.includes('wlmouse') || normalized.includes('beast');
  const isAttackShark = normalized.includes('attack') || normalized.includes('x11');

  return (
    <svg
      viewBox="0 0 120 180"
      fill="none"
      aria-hidden="true"
      className={`${compact ? 'h-24' : 'h-32 sm:h-36'} w-auto select-none transition-transform duration-300 ease-out group-hover:-translate-y-1`}
    >
      {/* Subtle chassis shadow */}
      <ellipse
        cx="60"
        cy="94"
        rx="34"
        ry="68"
        fill={online ? 'rgba(255, 85, 0, 0.04)' : 'rgba(255, 255, 255, 0.02)'}
      />

      {/* Outer top-down mouse shell */}
      {isAttackShark ? (
        <path
          d="M60 16C40 16 28 32 27 56C26 76 29 94 28 114C27 142 39 164 60 164C81 164 93 142 92 114C91 94 94 76 93 56C92 32 80 16 60 16Z"
          fill="#1B1B1F"
          stroke={online ? 'rgba(244, 244, 246, 0.28)' : 'rgba(244, 244, 246, 0.14)'}
          strokeWidth="1.5"
        />
      ) : (
        <path
          d="M60 16C39 16 28 31 28 54C28 74 30 92 29 112C28 141 40 164 60 164C80 164 92 141 91 112C90 92 92 74 92 54C92 31 81 16 60 16Z"
          fill="#1B1B1F"
          stroke={online ? 'rgba(244, 244, 246, 0.28)' : 'rgba(244, 244, 246, 0.14)'}
          strokeWidth="1.5"
        />
      )}

      {/* Left/Right primary button split */}
      <line
        x1="60"
        y1="17"
        x2="60"
        y2="68"
        stroke="rgba(244, 244, 246, 0.18)"
        strokeWidth="1.2"
      />
      <path
        d="M29 68C41 65 79 65 91 68"
        stroke="rgba(244, 244, 246, 0.14)"
        strokeWidth="1.2"
      />

      {/* Scroll wheel */}
      <rect
        x="55.5"
        y="34"
        width="9"
        height="22"
        rx="4"
        fill="#111113"
        stroke={online ? '#FF5500' : 'rgba(244, 244, 246, 0.28)'}
        strokeWidth="1.35"
      />
      <line
        x1="60"
        y1="38"
        x2="60"
        y2="52"
        stroke={online ? '#FF5500' : 'rgba(244, 244, 246, 0.22)'}
        strokeWidth="1"
        strokeDasharray="2 2"
      />

      {/* Left side buttons */}
      <rect x="25.5" y="72" width="2.5" height="14" rx="1" fill="rgba(244, 244, 246, 0.35)" />
      <rect x="25.5" y="90" width="2.5" height="14" rx="1" fill="rgba(244, 244, 246, 0.35)" />

      {/* Brand-distinct palm detail */}
      {isWlmouse ? (
        /* Magnesium skeletal cutout geometry for WLMOUSE Beast X */
        <g stroke="rgba(244, 244, 246, 0.18)" strokeWidth="1.15">
          <path d="M44 96L60 84L76 96L60 108Z" fill="#111113" />
          <path d="M41 118L60 106L79 118L60 132Z" fill="#111113" />
          <path d="M47 140L60 132L73 140L60 150Z" fill="#111113" />
        </g>
      ) : (
        /* Minimal precision ridge & emblem line */
        <>
          <path
            d="M46 124C52 128 68 128 74 124"
            stroke="rgba(244, 244, 246, 0.14)"
            strokeWidth="1.1"
          />
          <circle
            cx="60"
            cy="138"
            r="2.2"
            fill={online ? '#FF5500' : 'rgba(244, 244, 246, 0.2)'}
          />
        </>
      )}
    </svg>
  );
};

function getBatteryDisplayPct(device: CollectionDeviceView): number | null {
  const raw = device.virtualBatteryPercent ?? device.batteryPercent;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function getBatteryBarColor(pct: number | null, online: boolean, isCharging?: boolean): string {
  if (!online || pct === null) return '#3F3F46';
  if (isCharging) return '#FF5500';
  if (pct < 20) return '#EF4444';
  if (pct < 50) return '#F59E0B';
  return '#22C55E';
}

function inferBrand(device: Pick<CollectionDeviceView, 'brand' | 'displayName' | 'deviceKind'>): string {
  if (device.brand && device.brand.trim().length > 0) return device.brand.trim();
  const s = `${device.displayName} ${device.deviceKind}`.toLowerCase();
  if (s.includes('wlmouse') || s.includes('beast')) return 'WLMOUSE';
  if (s.includes('attack') || s.includes('x11')) return 'Attack Shark';
  if (s.includes('lamzu') || s.includes('maya') || s.includes('atlantis')) return 'LAMZU';
  return 'MOUSE';
}

function shouldShowColorPresetPicker(
  device: CollectionDeviceView,
  presets: ColorPresetItem[] | undefined
): boolean {
  if (!presets || presets.length <= 1) return false;
  const isWlmouse =
    device.deviceKind.startsWith('wlmouse-') ||
    (device.brand ?? '').toLowerCase().includes('wlmouse');
  if (isWlmouse) return true;
  // For non-WLMOUSE models (e.g. LAMZU Aurora), hide when hardware EID uniquely identifies the edition
  return device.eid == null;
}

export const ConnectionGate: React.FC<ConnectionGateProps> = ({
  snapshot,
  settings,
  isWebDemo = false,
  onNavigateLanding,
  onSelectDevice,
  onRescan,
  onSetFavorite,
  onAddDevice,
  onRemoveDevice,
  onPickImage,
  onClearImage,
  onSelectPresetImage,
}) => {
  const { lang, setLang, t } = useI18n();

  const [isRescanning, setIsRescanning] = useState(false);
  const [isSelecting, setIsSelecting] = useState(false);
  const [openMenuKind, setOpenMenuKind] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Modals
  const [confirmSwitchDevice, setConfirmSwitchDevice] = useState<CollectionDeviceView | null>(null);
  const [offlineWaitKind, setOfflineWaitKind] = useState<string | null>(null);
  const [confirmRemoveDevice, setConfirmRemoveDevice] = useState<CollectionDeviceView | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [colorPresetDevice, setColorPresetDevice] = useState<CollectionDeviceView | null>(null);
  const [colorPresetsByKind, setColorPresetsByKind] = useState<Record<string, ColorPresetItem[]>>(
    {}
  );
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [applyingPresetUrl, setApplyingPresetUrl] = useState<string | null>(null);

  // Add Device modal filters
  const [catalogBrand, setCatalogBrand] = useState<string>('ALL');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [addingKind, setAddingKind] = useState<string | null>(null);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Load official color / edition presets manifest once
  useEffect(() => {
    let cancelled = false;
    void mouseApi.loadColorPresets().then((map) => {
      if (!cancelled && map) {
        setColorPresetsByKind(map);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const grayOffline = settings.collectionGrayOffline !== false;
  const hideOffline = settings.collectionHideOffline === true;

  const allDevices = snapshot.devices ?? [];
  const onlineCount = useMemo(() => allDevices.filter((d) => d.online).length, [allDevices]);

  const visibleDevices = useMemo(() => {
    const filtered = hideOffline ? allDevices.filter((d) => d.online) : allDevices;
    // Keep favorite first, then online devices, preserving backend order within groups
    return [...filtered].sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return 0;
    });
  }, [allDevices, hideOffline]);

  const offlineWaitDevice = useMemo(
    () => (offlineWaitKind ? allDevices.find((d) => d.deviceKind === offlineWaitKind) ?? null : null),
    [allDevices, offlineWaitKind]
  );

  // Close card menu on outside click or Escape
  useEffect(() => {
    if (!openMenuKind) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuContainerRef.current && target && !menuContainerRef.current.contains(target)) {
        setOpenMenuKind(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuKind(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuKind]);

  // Escape closes active modal
  useEffect(() => {
    if (
      !confirmSwitchDevice &&
      !offlineWaitKind &&
      !confirmRemoveDevice &&
      !showAddModal &&
      !colorPresetDevice
    )
      return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmSwitchDevice(null);
        setOfflineWaitKind(null);
        setConfirmRemoveDevice(null);
        setShowAddModal(false);
        setColorPresetDevice(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmSwitchDevice, offlineWaitKind, confirmRemoveDevice, showAddModal, colorPresetDevice]);

  const handleRescan = async () => {
    if (isRescanning) return;
    setIsRescanning(true);
    try {
      await onRescan();
    } finally {
      setIsRescanning(false);
    }
  };

  const handleCardClick = (device: CollectionDeviceView) => {
    const cardKey = `${device.deviceKind}:${device.eid ?? 'default'}`;
    if (openMenuKind === cardKey) {
      setOpenMenuKind(null);
      return;
    }
    setOpenMenuKind(null);
    if (device.online) {
      setConfirmSwitchDevice(device);
    } else {
      setOfflineWaitKind(device.deviceKind);
    }
  };

  const handleConfirmSwitch = async (deviceKind: string) => {
    if (isSelecting) return;
    setIsSelecting(true);
    try {
      await onSelectDevice(deviceKind);
      setConfirmSwitchDevice(null);
      setOfflineWaitKind(null);
    } finally {
      setIsSelecting(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveDevice) return;
    const targetKind = confirmRemoveDevice.deviceKind;
    setConfirmRemoveDevice(null);
    await onRemoveDevice(targetKind);
  };

  const handleAddFromCatalog = async (deviceKind: string) => {
    setAddingKind(deviceKind);
    try {
      await onAddDevice(deviceKind);
    } finally {
      setAddingKind(null);
    }
  };

  const handleSelectColorPreset = async (
    device: CollectionDeviceView,
    presetImageUrl: string | null
  ) => {
    setApplyingPresetUrl(presetImageUrl ?? '__reset__');
    try {
      if (onSelectPresetImage) {
        await onSelectPresetImage(device.deviceKind, device.eid, presetImageUrl);
      } else {
        await mouseApi.setCollectionDevicePresetImage(
          device.deviceKind,
          device.eid,
          presetImageUrl
        );
      }
      setColorPresetDevice(null);
    } finally {
      setApplyingPresetUrl(null);
    }
  };

  const activePresetList: ColorPresetItem[] = useMemo(() => {
    if (!colorPresetDevice) return [];
    const list = colorPresetsByKind[colorPresetDevice.deviceKind] ?? [];
    const q = presetSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
    );
  }, [colorPresetDevice, colorPresetsByKind, presetSearch]);

  // Catalog filtering
  const catalogItems: SupportedDeviceCatalogItem[] = useMemo(
    () => snapshot.catalog ?? [],
    [snapshot.catalog]
  );

  const catalogBrands = useMemo(() => {
    const unique = Array.from(new Set(catalogItems.map((c) => c.brand).filter(Boolean)));
    return ['ALL', ...unique];
  }, [catalogItems]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (catalogBrand !== 'ALL' && item.brand !== catalogBrand) return false;
      if (q.length > 0) {
        const hay = `${item.displayName} ${item.brand} ${item.sensor ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogItems, catalogBrand, catalogSearch]);

  // Dynamic grid & card density based on count
  const count = visibleDevices.length;
  const isSingleHero = count === 1;
  const isCompactGrid = count >= 6;
  const gridClass = isSingleHero
    ? 'grid-cols-1 max-w-[520px] mx-auto w-full'
    : count === 2
      ? 'grid-cols-1 md:grid-cols-2 max-w-[960px] mx-auto w-full gap-5'
      : count <= 3
        ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 w-full gap-5'
        : count <= 5
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 w-full gap-4'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 w-full gap-4';

  const getStatusDisplay = (device: CollectionDeviceView) => {
    if (!device.online) {
      return {
        label: t.collection.statusOffline,
        dotClass: 'bg-[#52525B]',
        textClass: 'text-[#71717A]',
        charging: false,
      };
    }
    if (device.isCharging) {
      const modeSuffix =
        device.connectionMode === 'Wired'
          ? t.header.connection.wired
          : device.connectionMode === '2.4GHz'
            ? '2.4GHz'
            : null;
      return {
        label: modeSuffix
          ? `${t.collection.statusCharging} · ${modeSuffix}`
          : t.collection.statusCharging,
        dotClass: 'bg-[#FF5500]',
        textClass: 'text-[#FF8547]',
        charging: true,
      };
    }
    return {
      label:
        device.connectionMode === 'Wired'
          ? t.collection.statusOnlineWired
          : t.collection.statusOnlineWireless,
      dotClass: 'bg-[#22C55E]',
      textClass: 'text-[#D4D4D8]',
      charging: false,
    };
  };

  return (
    <div
      data-testid="collection-gate-screen"
      className="min-h-screen bg-[#111113] text-[#F4F4F6] flex flex-col"
    >
      {/* Top Bar */}
      <header className="w-full h-16 px-6 md:px-10 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="inline-block w-2 h-2 bg-[#FF5500]" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold tracking-[0.18em] text-[#F4F4F6] uppercase select-none">
              {t.connectionGate.brand}
            </span>
          </div>

          {allDevices.length > 1 && (
            <>
              <span className="h-4 w-px bg-white/[0.12] hidden sm:inline-block" aria-hidden="true" />

              <span
                data-testid="collection-online-count"
                className="hidden sm:inline-block font-mono tabular-nums text-xs text-[#8E8E96]"
              >
                {t.collection.onlineCount(onlineCount, allDevices.length)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            data-testid="collection-rescan-btn"
            disabled={isRescanning}
            onClick={() => void handleRescan()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/[0.12] hover:border-white/30 hover:text-[#F4F4F6] text-xs font-medium text-[#A1A1AA] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:border-[#FF5500]"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${isRescanning ? 'animate-spin text-[#FF5500]' : ''}`}
              strokeWidth={1.75}
            />
            <span>{isRescanning ? t.collection.rescanningBtn : t.collection.rescanBtn}</span>
          </button>

          {catalogItems.length > 0 && (
            <button
              type="button"
              data-testid="collection-add-device-btn"
              onClick={() => {
                setCatalogBrand('ALL');
                setCatalogSearch('');
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/[0.12] hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#D4D4D8] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.collection.addDeviceBtn}</span>
            </button>
          )}

          {isWebDemo && onNavigateLanding && (
            <button
              type="button"
              onClick={onNavigateLanding}
              className="hidden md:inline-flex items-center px-2.5 py-1.5 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer"
            >
              {t.header.backToSite}
            </button>
          )}

          <div
            role="group"
            aria-label={t.connectionGate.langSwitchAria}
            className="inline-flex items-center border border-white/[0.12] text-[11px] font-mono ml-1"
          >
            {(['en', 'ja'] as const).map((code) => {
              const active = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  aria-pressed={active}
                  className={`px-2 py-1 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                    active
                      ? 'bg-[#FF5500] text-[#111113] font-semibold'
                      : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Subtle Web Demo Strip */}
      {isWebDemo && (
        <div className="w-full px-6 md:px-10 py-2 border-b border-white/[0.06] bg-[#161619] flex items-center justify-between gap-4">
          <span className="text-xs font-mono text-[#A1A1AA]">{t.collection.demoBanner}</span>
        </div>
      )}

      {/* Main Collection Canvas */}
      <main className="flex-1 w-full px-6 md:px-10 py-8 md:py-10 flex flex-col">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#F4F4F6]">
              {t.collection.title}
            </h1>
            <p className="text-sm text-[#8E8E96]">{t.collection.subtitle}</p>
          </div>
        </div>

        {/* Empty State (0 registered devices) */}
        {allDevices.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="flex-1 flex flex-col items-center justify-center py-16 text-center max-w-md mx-auto space-y-6"
          >
            <div className="opacity-70">
              <TopDownMouseSilhouette deviceKind="lamzu-maya" online={false} />
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-[#F4F4F6]">{t.collection.emptyTitle}</h2>
              <p className="text-sm text-[#8E8E96] leading-relaxed">{t.collection.emptySub}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={isRescanning}
                onClick={() => void handleRescan()}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${isRescanning ? 'animate-spin' : ''}`}
                  strokeWidth={2}
                />
                <span>{isRescanning ? t.collection.rescanningBtn : t.collection.rescanBtn}</span>
              </button>
              {catalogItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCatalogBrand('ALL');
                    setCatalogSearch('');
                    setShowAddModal(true);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 border border-white/20 hover:border-white/40 text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,transform] duration-150 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{t.collection.addDeviceBtn}</span>
                </button>
              )}
            </div>
          </motion.div>
        ) : visibleDevices.length === 0 ? (
          /* All registered devices are offline and hidden by settings */
          <motion.div
            data-testid="collection-all-hidden-notice"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="flex-1 flex flex-col items-center justify-center py-20 text-center max-w-md mx-auto space-y-4"
          >
            <p className="text-base font-medium text-[#D4D4D8]">{t.collection.allHiddenNotice}</p>
            <p className="text-xs text-[#8E8E96] leading-relaxed">{t.collection.allHiddenSub}</p>
            <button
              type="button"
              disabled={isRescanning}
              onClick={() => void handleRescan()}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${isRescanning ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>{isRescanning ? t.collection.rescanningBtn : t.collection.rescanBtn}</span>
            </button>
          </motion.div>
        ) : (
          /* Collection Cards Grid */
          <div
            data-testid="collection-device-grid"
            className={`grid ${gridClass} content-start`}
          >
            {visibleDevices.map((device, index) => {
              const brandLabel = inferBrand(device);
              const cardKey = `${device.deviceKind}:${device.eid ?? 'default'}`;
              const status = getStatusDisplay(device);
              const batteryPct = getBatteryDisplayPct(device);
              const barColor = getBatteryBarColor(batteryPct, device.online, device.isCharging);
              const imageSrc = device.customImageDataUrl || device.imageUrl || null;
              const imageKey = `${cardKey}:${imageSrc ?? ''}`;
              const showImage = Boolean(imageSrc) && !failedImages[imageKey];
              const isMenuOpen = openMenuKind === cardKey;
              const applyOfflineMute = !device.online && grayOffline;

              return (
                <motion.div
                  key={cardKey}
                  data-testid={`collection-card-${device.deviceKind}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.22,
                    delay: Math.min(index * 0.035, 0.2),
                    ease: EASE_OUT_EXPO,
                  }}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleCardClick(device)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleCardClick(device);
                    }
                  }}
                  className={`group relative flex flex-col justify-between bg-[#18181B] border transition-[border-color,background-color,opacity,filter,transform] duration-200 cursor-pointer select-none focus-visible:outline-none focus-visible:border-[#FF5500] ${
                    device.online
                      ? 'border-white/[0.09] hover:border-[#FF5500]/75 hover:bg-[#1C1C20]'
                      : 'border-white/[0.06] hover:border-white/20'
                  } ${applyOfflineMute ? 'grayscale opacity-55 hover:opacity-80' : ''}`}
                >
                  {/* Card Top Row: Brand + Favorite + Overflow Menu */}
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      isCompactGrid ? 'px-4 pt-3.5' : 'px-5 pt-4'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase text-[#8E8E96] truncate">
                        {brandLabel}
                      </span>
                      {device.isFavorite && (
                        <Star
                          aria-label={t.collection.favoriteAria}
                          className="w-3.5 h-3.5 shrink-0 text-[#FF5500] fill-[#FF5500]"
                          strokeWidth={1.75}
                        />
                      )}
                      {device.isActive && device.online && (
                        <span className="font-mono text-[10px] tracking-wider uppercase text-[#FF5500]">
                          · {t.collection.activeLabel}
                        </span>
                      )}
                    </div>

                    {/* Top-right ⋮ menu button */}
                    <div
                      className="relative shrink-0"
                      ref={isMenuOpen ? menuContainerRef : undefined}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        data-testid={`collection-menu-btn-${device.deviceKind}`}
                        aria-label={t.collection.menuAria(device.displayName)}
                        aria-expanded={isMenuOpen}
                        aria-haspopup="menu"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuKind((prev) => (prev === cardKey ? null : cardKey));
                        }}
                        className="p-1.5 -mr-1.5 text-[#71717A] hover:text-[#F4F4F6] active:scale-[0.94] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        <MoreVertical className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                      </button>

                      <AnimatePresence>
                        {isMenuOpen && (
                          <motion.div
                            role="menu"
                            data-testid={`collection-menu-${device.deviceKind}`}
                            initial={{ opacity: 0, scale: 0.96, y: -4 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                            style={{ transformOrigin: 'top right' }}
                            className="absolute right-0 top-full mt-1 z-30 w-52 bg-[#141417] border border-white/[0.14] py-1 shadow-2xl"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuKind(null);
                                void onSetFavorite(device.isFavorite ? null : device.deviceKind);
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FF5500] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                            >
                              <Star
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  device.isFavorite ? 'text-[#FF5500] fill-[#FF5500]' : ''
                                }`}
                                strokeWidth={1.75}
                              />
                              <span>
                                {device.isFavorite
                                  ? t.collection.menuUnsetFavorite
                                  : t.collection.menuSetFavorite}
                              </span>
                            </button>

                            {shouldShowColorPresetPicker(
                              device,
                              colorPresetsByKind[device.deviceKind]
                            ) && (
                              <button
                                type="button"
                                role="menuitem"
                                data-testid={`collection-menu-preset-${device.deviceKind}`}
                                onClick={() => {
                                  setOpenMenuKind(null);
                                  setPresetSearch('');
                                  setColorPresetDevice(device);
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FF5500] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                              >
                                <Palette
                                  className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]"
                                  strokeWidth={1.75}
                                />
                                <span>{t.collection.menuChoosePresetColor}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuKind(null);
                                void onPickImage(device.deviceKind);
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={1.75} />
                              <span>{t.collection.menuChangeImage}</span>
                            </button>

                            {(device.customImageDataUrl || device.hasCustomImage) && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuKind(null);
                                  void onClearImage(device.deviceKind);
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F6] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                                <span>{t.collection.menuResetImage}</span>
                              </button>
                            )}

                            <div className="my-1 border-t border-white/[0.08]" />

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuKind(null);
                                setConfirmRemoveDevice(device);
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs text-[#F87171] hover:bg-[#EF4444]/10 flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                              <span>{t.collection.menuRemove}</span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Center Mouse Visual Stage */}
                  <div
                    className={`flex items-center justify-center ${
                      isSingleHero
                        ? 'h-56 sm:h-64 px-8 py-6'
                        : isCompactGrid
                          ? 'h-32 px-4 py-3'
                          : count <= 3
                            ? 'h-48 sm:h-52 px-6 py-5'
                            : 'h-40 sm:h-44 px-5 py-4'
                    }`}
                  >
                    {showImage && imageSrc ? (
                      <img
                        src={imageSrc}
                        alt={device.displayName}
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
                      <TopDownMouseSilhouette
                        brand={brandLabel}
                        deviceKind={device.deviceKind}
                        online={device.online}
                        compact={isCompactGrid}
                      />
                    )}
                  </div>

                  {/* Bottom Telemetry & Identity Footer */}
                  <div className={`${isCompactGrid ? 'px-4 pb-4' : 'px-5 pb-5'} space-y-3`}>
                    <div className="space-y-1">
                      <h2
                        className={`${
                          isCompactGrid ? 'text-base' : 'text-lg'
                        } font-semibold tracking-[-0.02em] text-[#F4F4F6] truncate group-hover:text-white transition-colors`}
                      >
                        {device.displayName}
                      </h2>

                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className={`inline-flex items-center gap-1.5 min-w-0 truncate ${status.textClass}`}>
                          {status.charging ? (
                            <Zap className="w-3 h-3 shrink-0 text-[#FF5500] fill-[#FF5500]" strokeWidth={2} />
                          ) : (
                            <span
                              className={`w-1.5 h-1.5 shrink-0 ${status.dotClass}`}
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{status.label}</span>
                        </span>

                        <span
                          className={`font-mono tabular-nums font-medium shrink-0 ${
                            batteryPct !== null && device.online
                              ? 'text-[#F4F4F6]'
                              : 'text-[#71717A]'
                          }`}
                        >
                          {batteryPct !== null ? `${batteryPct}%` : t.collection.batteryUnknown}
                        </span>
                      </div>
                    </div>

                    {/* Precision Battery Bar */}
                    <div className="w-full h-[2px] bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full transition-[width,background-color] duration-300 ease-out"
                        style={{
                          width: `${batteryPct !== null ? batteryPct : 0}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </main>

      {/* Online Switch Confirmation Modal */}
      <AnimatePresence>
        {confirmSwitchDevice && (
          <motion.div
            key="collection-switch-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-switch-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => !isSelecting && setConfirmSwitchDevice(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-switch-modal"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#FF5500]">
                    {t.collection.switchDialog.kicker}
                  </div>
                  <h3
                    id="collection-switch-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {t.collection.switchDialog.title}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    {t.collection.switchDialog.body(confirmSwitchDevice.displayName)}
                  </p>
                </div>

                <div className="flex items-center justify-between py-2.5 px-3 border border-white/[0.08] bg-[#111113] text-xs font-mono">
                  <span className="text-[#F4F4F6] font-medium truncate">
                    {confirmSwitchDevice.displayName}
                  </span>
                  <span className="tabular-nums text-[#8E8E96] shrink-0 ml-3">
                    {getBatteryDisplayPct(confirmSwitchDevice) !== null
                      ? `${getBatteryDisplayPct(confirmSwitchDevice)}%`
                      : t.collection.batteryUnknown}
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    disabled={isSelecting}
                    onClick={() => setConfirmSwitchDevice(null)}
                    className="px-4 py-2 border border-white/[0.12] hover:border-white/25 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                  >
                    {t.collection.switchDialog.cancel}
                  </button>
                  <button
                    type="button"
                    data-testid="collection-switch-confirm-btn"
                    disabled={isSelecting}
                    onClick={() => void handleConfirmSwitch(confirmSwitchDevice.deviceKind)}
                    className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60"
                  >
                    {t.collection.switchDialog.confirm}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Offline Device Wait Modal */}
      <AnimatePresence>
        {offlineWaitDevice && (
          <motion.div
            key="collection-offline-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-offline-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setOfflineWaitKind(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-offline-modal"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div
                className={`h-[2px] w-full transition-colors duration-200 ${
                  offlineWaitDevice.online ? 'bg-[#22C55E]' : 'bg-white/25'
                }`}
                aria-hidden="true"
              />
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8E8E96]">
                    {t.collection.offlineDialog.kicker}
                  </div>
                  <h3
                    id="collection-offline-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {t.collection.offlineDialog.title(offlineWaitDevice.displayName)}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    {offlineWaitDevice.online
                      ? t.collection.offlineDialog.connectedReady
                      : t.collection.offlineDialog.body}
                  </p>
                </div>

                {!offlineWaitDevice.online && (
                  <div className="flex items-center gap-2.5 py-2.5 px-3 border border-white/[0.08] bg-[#111113] text-xs text-[#8E8E96]">
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin text-[#FF5500]" strokeWidth={1.75} />
                    <span>{t.collection.offlineDialog.waitingHint}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setOfflineWaitKind(null)}
                    className="px-4 py-2 border border-white/[0.12] hover:border-white/25 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                  >
                    {t.collection.offlineDialog.cancel}
                  </button>
                  {offlineWaitDevice.online ? (
                    <button
                      type="button"
                      disabled={isSelecting}
                      onClick={() => void handleConfirmSwitch(offlineWaitDevice.deviceKind)}
                      className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer"
                    >
                      {t.collection.offlineDialog.switchNowBtn}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isRescanning}
                      onClick={() => void handleRescan()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${isRescanning ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span>{t.collection.offlineDialog.rescanBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Remove from Collection Confirmation Modal */}
      <AnimatePresence>
        {confirmRemoveDevice && (
          <motion.div
            key="collection-remove-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-remove-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setConfirmRemoveDevice(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-remove-modal"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#EF4444]" aria-hidden="true" />
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#F87171]">
                    {t.collection.removeDialog.kicker}
                  </div>
                  <h3
                    id="collection-remove-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {t.collection.removeDialog.title}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    {t.collection.removeDialog.body(confirmRemoveDevice.displayName)}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveDevice(null)}
                    className="px-4 py-2 border border-white/[0.12] hover:border-white/25 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                  >
                    {t.collection.removeDialog.cancel}
                  </button>
                  <button
                    type="button"
                    data-testid="collection-remove-confirm-btn"
                    onClick={() => void handleConfirmRemove()}
                    className="px-4 py-2 bg-[#EF4444] hover:bg-[#DC2626] text-xs font-semibold text-white active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer"
                  >
                    {t.collection.removeDialog.confirm}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Device Catalog Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            key="collection-add-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-add-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setShowAddModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-add-modal"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[560px] max-h-[82vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#FF5500]">
                    {t.collection.addDialog.kicker}
                  </div>
                  <h3
                    id="collection-add-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {t.collection.addDialog.title}
                  </h3>
                  <p className="text-xs text-[#8E8E96]">{t.collection.addDialog.subtitle}</p>
                </div>
                <button
                  type="button"
                  aria-label={t.collection.addDialog.close}
                  onClick={() => setShowAddModal(false)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Brand tabs & search */}
              <div className="px-6 py-3.5 border-b border-white/[0.08] space-y-3">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder={t.collection.addDialog.searchPlaceholder}
                    className="w-full pl-9 pr-3 py-2 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none transition-colors"
                  />
                </div>

                <div className="flex items-center gap-5 overflow-x-auto text-xs font-medium">
                  {catalogBrands.map((brand) => {
                    const active = catalogBrand === brand;
                    return (
                      <button
                        key={brand}
                        type="button"
                        onClick={() => setCatalogBrand(brand)}
                        className={`relative py-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                          active ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {brand === 'ALL' ? t.collection.addDialog.allBrands : brand}
                        {active && (
                          <motion.span
                            layoutId="collection-catalog-brand-tab"
                            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                            className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Catalog list */}
              <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] px-6">
                {filteredCatalog.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#8E8E96]">
                    {t.collection.addDialog.noMatches}
                  </div>
                ) : (
                  filteredCatalog.map((item) => {
                    const alreadyAdded =
                      item.inCollection ||
                      allDevices.some((d) => d.deviceKind === item.deviceKind);
                    const isBusy = addingKind === item.deviceKind;
                    return (
                      <div
                        key={item.deviceKind}
                        className="py-3.5 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#8E8E96]">
                              {item.brand}
                            </span>
                            {item.sensor && (
                              <span className="font-mono text-[10px] text-[#71717A]">
                                · {item.sensor}
                              </span>
                            )}
                            {item.maxDpi && (
                              <span className="font-mono tabular-nums text-[10px] text-[#71717A]">
                                · {item.maxDpi.toLocaleString('en-US')} DPI
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-medium text-[#F4F4F6] truncate">
                            {item.displayName}
                          </div>
                        </div>

                        {alreadyAdded ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#71717A] shrink-0">
                            <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2} />
                            <span>{t.collection.addDialog.addedLabel}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAddFromCatalog(item.deviceKind)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t.collection.addDialog.addBtn}</span>
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Official Color / Edition Preset Picker Modal */}
      <AnimatePresence>
        {colorPresetDevice && (
          <motion.div
            key="collection-preset-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-preset-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => !applyingPresetUrl && setColorPresetDevice(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-color-preset-modal"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[680px] max-h-[84vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
              <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#FF5500]">
                      {t.collection.colorPresetDialog.kicker}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-[#71717A]">
                      {t.collection.colorPresetDialog.countLabel(
                        (colorPresetsByKind[colorPresetDevice.deviceKind] ?? []).length
                      )}
                    </span>
                  </div>
                  <h3
                    id="collection-preset-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] truncate"
                  >
                    {t.collection.colorPresetDialog.title(colorPresetDevice.displayName)}
                  </h3>
                  <p className="text-xs text-[#8E8E96]">
                    {t.collection.colorPresetDialog.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t.collection.colorPresetDialog.close}
                  onClick={() => setColorPresetDevice(null)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {(colorPresetsByKind[colorPresetDevice.deviceKind] ?? []).length >= 10 && (
                <div className="px-6 py-3 border-b border-white/[0.08]">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.75}
                    />
                    <input
                      type="text"
                      value={presetSearch}
                      onChange={(e) => setPresetSearch(e.target.value)}
                      placeholder={t.collection.colorPresetDialog.searchPlaceholder}
                      className="w-full pl-9 pr-3 py-2 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-5">
                {activePresetList.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#8E8E96]">
                    {t.collection.colorPresetDialog.noMatches}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {activePresetList.map((preset) => {
                      const currentUrl =
                        colorPresetDevice.presetImageUrl || colorPresetDevice.imageUrl || '';
                      const isSelected = currentUrl === preset.imageUrl;
                      const isApplying = applyingPresetUrl === preset.imageUrl;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={Boolean(applyingPresetUrl)}
                          data-testid={`color-preset-item-${preset.id}`}
                          onClick={() =>
                            void handleSelectColorPreset(colorPresetDevice, preset.imageUrl)
                          }
                          className={`group relative flex flex-col bg-[#111113] border p-2.5 text-left transition-[border-color,background-color,transform] duration-150 cursor-pointer active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            isSelected
                              ? 'border-[#FF5500] bg-[#1C1917]'
                              : 'border-white/[0.08] hover:border-white/30 hover:bg-[#16161A]'
                          }`}
                        >
                          {isSelected && (
                            <span className="absolute top-2 right-2 w-4 h-4 bg-[#FF5500] text-[#111113] flex items-center justify-center">
                              <Check className="w-3 h-3" strokeWidth={2.5} />
                            </span>
                          )}
                          <div className="h-24 w-full flex items-center justify-center p-1.5">
                            <img
                              src={preset.imageUrl}
                              alt={preset.label}
                              loading="lazy"
                              draggable={false}
                              className="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
                            />
                          </div>
                          <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: preset.colorHex || '#71717A' }}
                              aria-hidden="true"
                            />
                            <span
                              title={preset.label}
                              className={`text-[11px] truncate ${
                                isSelected
                                  ? 'text-[#F4F4F6] font-medium'
                                  : 'text-[#A1A1AA] group-hover:text-[#F4F4F6]'
                              }`}
                            >
                              {isApplying ? '...' : preset.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 border-t border-white/[0.08] flex items-center justify-between gap-3 bg-[#141417]">
                <button
                  type="button"
                  disabled={Boolean(applyingPresetUrl) || !colorPresetDevice.presetImageUrl}
                  data-testid="color-preset-reset-btn"
                  onClick={() => void handleSelectColorPreset(colorPresetDevice, null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/[0.12] hover:border-white/30 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{t.collection.colorPresetDialog.resetDefaultBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setColorPresetDevice(null)}
                  className="px-4 py-1.5 border border-white/[0.12] hover:border-white/30 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {t.collection.colorPresetDialog.close}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
