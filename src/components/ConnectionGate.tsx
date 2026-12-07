import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Image as ImageIcon,
  Info,
  MoreVertical,
  Palette,
  Plus,
  Radar,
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
  ConnectionMode,
  DetectedUnregisteredDevice,
  DeviceSettings,
  SupportedDeviceCatalogItem,
} from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { useI18n } from '../i18n';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import {
  DeviceSpecsModal,
  findMatchingVariationId,
  HardwareSpecData,
} from './HardwareSpecsView';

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
  hasUpdateAvailable?: boolean;
  onOpenUpdateModal?: () => void;
  onNavigateLanding?: () => void;
  onSelectDevice: (deviceKind: string) => Promise<void>;
  onRescan?: () => Promise<void>;
  onSetFavorite: (deviceKind: string | null) => Promise<void>;
  onAddDevice?: (deviceKind: string) => Promise<void>;
  onRemoveDevice: (deviceKind: string) => Promise<void>;
  onPickImage: (deviceKind: string) => Promise<void>;
  onClearImage: (deviceKind: string) => Promise<void>;
  onSetPresetImage?: (
    deviceKind: string,
    eid: number | null | undefined,
    presetImageUrl: string | null,
    presetLabel?: string | null
  ) => Promise<void>;
  onScanUnregisteredDevices?: () => Promise<DetectedUnregisteredDevice[]>;
  onRegisterDetectedDevice?: (
    deviceKind: string,
    eid: number | null | undefined,
    presetImageUrl: string | null,
    presetLabel: string | null
  ) => Promise<void>;
}

interface SpecsModalTarget {
  displayName: string;
  brand?: string | null;
  editionLabel?: string | null;
  imageUrl?: string | null;
  spec: HardwareSpecData;
  variations?: ColorPresetItem[];
  initialVariationId?: string | null;
}

type AddWizardView = 'step1' | 'catalog' | 'step2';

function getDeviceCardKey(device: Pick<CollectionDeviceView, 'deviceKind' | 'eid'>): string {
  return `${device.deviceKind}:${device.eid ?? 'default'}`;
}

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

function getBrandLabel(brand?: string | null, fallbackSpecBrand?: string | null): string {
  const primary = brand?.trim();
  if (primary) return primary;
  const secondary = fallbackSpecBrand?.trim();
  if (secondary) return secondary;
  return '';
}

function splitDisplayName(displayName: string): { model: string; edition: string | null } {
  const trimmed = displayName.trim();
  const dashIdx = trimmed.indexOf('—');
  if (dashIdx <= 0) {
    return { model: trimmed, edition: null };
  }
  const model = trimmed.slice(0, dashIdx).trim();
  const edition = trimmed.slice(dashIdx + 1).trim();
  if (!model || !edition) {
    return { model: trimmed, edition: null };
  }
  return { model, edition };
}

/**
 * Show official color / collaboration presets ONLY when:
 * 1) The model has >= 2 presets in color-presets.json, AND
 * 2) Hardware EID does not uniquely lock the edition (device.eid == null).
 */
function canChooseColorPreset(
  device: CollectionDeviceView,
  presetsMap: Record<string, ColorPresetItem[]>
): boolean {
  const presets = presetsMap[device.deviceKind];
  if (!presets || presets.length < 2) return false;
  return device.eid == null;
}

function buildSpecsTargetFromCollectionDevice(
  device: CollectionDeviceView,
  presetsMap: Record<string, ColorPresetItem[]>
): SpecsModalTarget {
  const resolvedImage =
    device.customImageDataUrl ||
    device.presetImageUrl ||
    device.imageUrl ||
    device.spec?.imageUrl ||
    null;
  const resolvedBrand = getBrandLabel(device.brand, device.spec?.brand) || null;
  const specData: HardwareSpecData = {
    ...(device.spec ?? {}),
    brand: resolvedBrand,
    displayName: device.displayName,
    imageUrl: resolvedImage,
    editionLabel: device.editionLabel ?? null,
    sensor: device.spec?.sensor ?? device.sensor ?? null,
    maxDpi: device.spec?.maxDpi ?? device.maxDpi ?? null,
    maxPollingHzWireless:
      device.spec?.maxPollingHzWireless ?? device.maxPollingHzWireless ?? null,
    maxPollingHzWired: device.spec?.maxPollingHzWired ?? null,
    batteryCapacityMah: device.spec?.batteryCapacityMah ?? null,
    supportsBluetooth:
      device.spec?.supportsBluetooth ?? (device.bluetoothConnected ? true : undefined),
  };

  return {
    displayName: device.displayName,
    brand: resolvedBrand,
    editionLabel: device.editionLabel ?? null,
    imageUrl: resolvedImage,
    spec: specData,
    variations: presetsMap[device.deviceKind],
  };
}

function buildSpecsTargetFromCatalogItem(
  item: SupportedDeviceCatalogItem,
  presetsMap: Record<string, ColorPresetItem[]>,
  searchQuery?: string
): SpecsModalTarget {
  const resolvedImage = item.imageUrl || item.spec?.imageUrl || null;
  const resolvedBrand = getBrandLabel(item.brand, item.spec?.brand) || null;
  const variations = presetsMap[item.deviceKind];
  const baseHaystack = `${item.displayName} ${item.brand} ${item.sensor ?? ''} ${item.deviceKind}`;
  const initialVariationId = searchQuery
    ? findMatchingVariationId(searchQuery, variations, baseHaystack)
    : null;
  const specData: HardwareSpecData = {
    ...(item.spec ?? {}),
    brand: resolvedBrand,
    displayName: item.displayName,
    imageUrl: resolvedImage,
    sensor: item.spec?.sensor ?? item.sensor ?? null,
    maxDpi: item.spec?.maxDpi ?? item.maxDpi ?? null,
    maxPollingHzWireless:
      item.spec?.maxPollingHzWireless ?? item.maxPollingHzWireless ?? null,
    maxPollingHzWired: item.spec?.maxPollingHzWired ?? item.maxPollingHzWired ?? null,
    batteryCapacityMah: item.spec?.batteryCapacityMah ?? null,
  };

  return {
    displayName: item.displayName,
    brand: resolvedBrand,
    editionLabel: null,
    imageUrl: resolvedImage,
    spec: specData,
    variations,
    initialVariationId,
  };
}

export const ConnectionGate: React.FC<ConnectionGateProps> = ({
  snapshot,
  settings,
  isWebDemo = false,
  hasUpdateAvailable = false,
  onOpenUpdateModal,
  onNavigateLanding,
  onSelectDevice,
  onSetFavorite,
  onRemoveDevice,
  onPickImage,
  onClearImage,
  onSetPresetImage,
  onScanUnregisteredDevices,
  onRegisterDetectedDevice,
}) => {
  const { lang, setLang, t } = useI18n();

  const [isSelecting, setIsSelecting] = useState(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [failedPresetThumbs, setFailedPresetThumbs] = useState<Record<string, boolean>>({});
  const [colorPresetsMap, setColorPresetsMap] = useState<Record<string, ColorPresetItem[]>>({});

  // Modals
  const [confirmSwitchDevice, setConfirmSwitchDevice] = useState<CollectionDeviceView | null>(null);
  const [offlineWaitKey, setOfflineWaitKey] = useState<string | null>(null);
  const [confirmRemoveDevice, setConfirmRemoveDevice] = useState<CollectionDeviceView | null>(null);
  const [presetPickerDeviceKey, setPresetPickerDeviceKey] = useState<string | null>(null);
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [isApplyingPreset, setIsApplyingPreset] = useState<boolean>(false);
  const [specsModalTarget, setSpecsModalTarget] = useState<SpecsModalTarget | null>(null);

  // 2-Step Add Device Wizard Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [wizardView, setWizardView] = useState<AddWizardView>('step1');
  const [isScanningUnregistered, setIsScanningUnregistered] = useState(false);
  const [hasScannedOnce, setHasScannedOnce] = useState(false);
  const [detectedCandidates, setDetectedCandidates] = useState<DetectedUnregisteredDevice[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<DetectedUnregisteredDevice | null>(
    null
  );
  const [selectedWizardPreset, setSelectedWizardPreset] = useState<ColorPresetItem | null>(null);
  const [wizardPresetSearch, setWizardPresetSearch] = useState<string>('');
  const [isRegistering, setIsRegistering] = useState(false);

  // Read-only Supported Devices Catalog filters (inside wizard)
  const [catalogBrand, setCatalogBrand] = useState<string>('ALL');
  const [catalogSearch, setCatalogSearch] = useState<string>('');

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Load official color/edition presets once on mount
  useEffect(() => {
    let cancelled = false;
    void mouseApi
      .loadColorPresets()
      .then((map) => {
        if (!cancelled && map && typeof map === 'object') {
          setColorPresetsMap(map);
        }
      })
      .catch(() => {
        // Ignore preset fetch errors gracefully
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
    return [...filtered].sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return 0;
    });
  }, [allDevices, hideOffline]);

  const offlineWaitDevice = useMemo(
    () =>
      offlineWaitKey
        ? allDevices.find((d) => getDeviceCardKey(d) === offlineWaitKey) ?? null
        : null,
    [allDevices, offlineWaitKey]
  );

  const presetPickerDevice = useMemo(
    () =>
      presetPickerDeviceKey
        ? allDevices.find((d) => getDeviceCardKey(d) === presetPickerDeviceKey) ?? null
        : null,
    [allDevices, presetPickerDeviceKey]
  );

  const activeDevicePresets = useMemo(() => {
    if (!presetPickerDevice) return [];
    return colorPresetsMap[presetPickerDevice.deviceKind] ?? [];
  }, [presetPickerDevice, colorPresetsMap]);

  const filteredDevicePresets = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    if (!q) return activeDevicePresets;
    return activeDevicePresets.filter((item) =>
      `${item.label} ${item.id}`.toLowerCase().includes(q)
    );
  }, [activeDevicePresets, presetSearch]);

  const wizardCandidatePresets = useMemo(() => {
    if (!selectedCandidate) return [];
    return colorPresetsMap[selectedCandidate.deviceKind] ?? [];
  }, [selectedCandidate, colorPresetsMap]);

  const filteredWizardPresets = useMemo(() => {
    const q = wizardPresetSearch.trim().toLowerCase();
    if (!q) return wizardCandidatePresets;
    return wizardCandidatePresets.filter((item) =>
      `${item.label} ${item.id}`.toLowerCase().includes(q)
    );
  }, [wizardCandidatePresets, wizardPresetSearch]);

  // Close card menu on outside click or Escape
  useEffect(() => {
    if (!openMenuKey) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuContainerRef.current && target && !menuContainerRef.current.contains(target)) {
        setOpenMenuKey(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuKey(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuKey]);

  // Escape closes topmost active modal (specsModalTarget handles its own Escape first)
  useEffect(() => {
    if (
      specsModalTarget ||
      (!confirmSwitchDevice &&
        !offlineWaitKey &&
        !confirmRemoveDevice &&
        !showAddModal &&
        !presetPickerDeviceKey)
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmSwitchDevice(null);
        setOfflineWaitKey(null);
        setConfirmRemoveDevice(null);
        if (!isRegistering) setShowAddModal(false);
        if (!isApplyingPreset) setPresetPickerDeviceKey(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    specsModalTarget,
    confirmSwitchDevice,
    offlineWaitKey,
    confirmRemoveDevice,
    showAddModal,
    presetPickerDeviceKey,
    isRegistering,
    isApplyingPreset,
  ]);

  const openAddWizard = () => {
    setWizardView('step1');
    setHasScannedOnce(false);
    setDetectedCandidates([]);
    setSelectedCandidate(null);
    setSelectedWizardPreset(null);
    setWizardPresetSearch('');
    setCatalogBrand('ALL');
    setCatalogSearch('');
    setShowAddModal(true);
  };

  const handleScanUnregistered = async () => {
    if (isScanningUnregistered) return;
    setIsScanningUnregistered(true);
    try {
      const found = onScanUnregisteredDevices
        ? await onScanUnregisteredDevices()
        : await mouseApi.scanUnregisteredDevices();
      setDetectedCandidates(Array.isArray(found) ? found : []);
      setHasScannedOnce(true);
    } catch {
      setDetectedCandidates([]);
      setHasScannedOnce(true);
    } finally {
      setIsScanningUnregistered(false);
    }
  };

  const handleSelectDetectedCandidate = (candidate: DetectedUnregisteredDevice) => {
    setSelectedCandidate(candidate);
    setWizardPresetSearch('');
    const presets = colorPresetsMap[candidate.deviceKind] ?? [];
    if (candidate.editionLabel) {
      const target = candidate.editionLabel.trim().toLowerCase();
      const matched =
        presets.find((p) => p.label.trim().toLowerCase() === target) ??
        (candidate.imageUrl ? presets.find((p) => p.imageUrl === candidate.imageUrl) : undefined) ??
        null;
      setSelectedWizardPreset(matched);
    } else if (presets.length > 0) {
      const matchedByImg = candidate.imageUrl
        ? presets.find((p) => p.imageUrl === candidate.imageUrl) ?? null
        : null;
      setSelectedWizardPreset(matchedByImg ?? presets[0]);
    } else {
      setSelectedWizardPreset(null);
    }
    setWizardView('step2');
  };

  const handleConfirmRegisterCandidate = async () => {
    if (!selectedCandidate || isRegistering) return;
    setIsRegistering(true);
    try {
      const eid = selectedCandidate.eid ?? null;
      const isAutoDetectedEdition = eid !== null && Boolean(selectedCandidate.editionLabel);
      const presetImageUrl = isAutoDetectedEdition
        ? selectedWizardPreset?.imageUrl ?? null
        : selectedWizardPreset?.imageUrl ?? null;
      const presetLabel = isAutoDetectedEdition
        ? selectedCandidate.editionLabel ?? selectedWizardPreset?.label ?? null
        : selectedWizardPreset?.label ?? null;

      if (onRegisterDetectedDevice) {
        await onRegisterDetectedDevice(
          selectedCandidate.deviceKind,
          eid,
          presetImageUrl,
          presetLabel
        );
      } else {
        await mouseApi.registerDetectedDevice(
          selectedCandidate.deviceKind,
          eid,
          presetImageUrl,
          presetLabel
        );
      }
      setShowAddModal(false);
    } finally {
      setIsRegistering(false);
    }
  };

  const handleCardClick = (device: CollectionDeviceView) => {
    const cardKey = getDeviceCardKey(device);
    if (openMenuKey === cardKey) {
      setOpenMenuKey(null);
      return;
    }
    setOpenMenuKey(null);
    if (device.online) {
      setConfirmSwitchDevice(device);
    } else {
      setOfflineWaitKey(cardKey);
    }
  };

  const handleConfirmSwitch = async (deviceKind: string) => {
    if (isSelecting) return;
    setIsSelecting(true);
    try {
      await onSelectDevice(deviceKind);
      setConfirmSwitchDevice(null);
      setOfflineWaitKey(null);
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

  const handleResetDeviceImage = async (device: CollectionDeviceView) => {
    const hasCustom = Boolean(device.customImageDataUrl || device.hasCustomImage);
    const hasPreset = Boolean(device.presetImageUrl);
    if (hasCustom) {
      await onClearImage(device.deviceKind);
    }
    if (hasPreset) {
      if (onSetPresetImage) {
        await onSetPresetImage(device.deviceKind, device.eid, null, null);
      } else {
        await mouseApi.setCollectionDevicePresetImage(device.deviceKind, device.eid, null, null);
      }
    }
  };

  const handleSelectPresetImage = async (
    device: CollectionDeviceView,
    presetImageUrl: string | null,
    presetLabel: string | null
  ) => {
    if (isApplyingPreset) return;
    setIsApplyingPreset(true);
    try {
      if (onSetPresetImage) {
        await onSetPresetImage(device.deviceKind, device.eid, presetImageUrl, presetLabel);
      } else {
        await mouseApi.setCollectionDevicePresetImage(
          device.deviceKind,
          device.eid,
          presetImageUrl,
          presetLabel
        );
      }
      setPresetPickerDeviceKey(null);
    } finally {
      setIsApplyingPreset(false);
    }
  };

  // Catalog filtering (read-only view inside Add Wizard)
  const catalogItems: SupportedDeviceCatalogItem[] = useMemo(
    () => snapshot.catalog ?? [],
    [snapshot.catalog]
  );

  const catalogBrands = useMemo(() => {
    const unique = Array.from(new Set(catalogItems.map((c) => c.brand).filter(Boolean)));
    return ['ALL', ...unique];
  }, [catalogItems]);

  const filteredCatalog = useMemo(() => {
    const tokens = catalogSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return catalogItems.filter((item) => {
      if (catalogBrand !== 'ALL' && item.brand !== catalogBrand) return false;
      if (tokens.length > 0) {
        const variationText = (colorPresetsMap[item.deviceKind] ?? [])
          .map((v) => `${v.label} ${v.officialName ?? ''}`)
          .join(' ');
        const hay = `${item.displayName} ${item.brand} ${item.sensor ?? ''} ${item.deviceKind} ${variationText}`.toLowerCase();
        for (const token of tokens) {
          if (!hay.includes(token)) return false;
        }
      }
      return true;
    });
  }, [catalogItems, catalogBrand, catalogSearch, colorPresetsMap]);

  // Dynamic portrait-friendly grid & card density based on count
  const count = visibleDevices.length;
  const isSingleHero = count === 1;
  const isCompactGrid = count >= 6;
  const gridClass = isSingleHero
    ? 'grid-cols-1 max-w-[356px] mx-auto w-full'
    : count === 2
      ? 'grid-cols-1 sm:grid-cols-2 max-w-[740px] mx-auto w-full gap-5'
      : count <= 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1120px] mx-auto w-full gap-5'
        : count <= 5
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1120px] mx-auto w-full gap-4'
          : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 w-full gap-4';

  const formatModeShort = (
    mode?: ConnectionMode | null,
    bluetoothConnected?: boolean
  ): string => {
    if (mode === 'Wired') return t.header.connection.wired;
    if (mode === 'Bluetooth' || (!mode && bluetoothConnected)) return t.header.connection.bluetooth;
    if (mode === '2.4GHz') return t.header.connection.wireless;
    return t.header.connection.wireless;
  };

  const getStatusDisplay = (device: CollectionDeviceView) => {
    if (!device.online) {
      return {
        label: t.collection.statusOffline,
        dotClass: 'bg-[#52525B]',
        textClass: 'text-[#71717A]',
        charging: false,
      };
    }
    const isBluetooth =
      device.connectionMode === 'Bluetooth' ||
      (!device.connectionMode && Boolean(device.bluetoothConnected));

    if (device.isCharging) {
      const modeSuffix =
        device.connectionMode === 'Wired'
          ? t.header.connection.wired
          : isBluetooth
            ? t.header.connection.bluetooth
            : device.connectionMode === '2.4GHz'
              ? t.header.connection.wireless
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
          : isBluetooth
            ? t.collection.statusOnlineBluetooth
            : t.collection.statusOnlineWireless,
      dotClass: 'bg-[#22C55E]',
      textClass: 'text-[#D4D4D8]',
      charging: false,
    };
  };

  const wizardStep2AutoDetected =
    selectedCandidate != null &&
    selectedCandidate.eid != null &&
    Boolean(selectedCandidate.editionLabel);

  const wizardStep2PreviewImage =
    selectedWizardPreset?.imageUrl ||
    selectedCandidate?.imageUrl ||
    selectedCandidate?.spec?.imageUrl ||
    null;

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
          <AnimatePresence initial={false}>
            {hasUpdateAvailable && (
              <motion.button
                key="collection-update-available-pill"
                data-testid="collection-update-available-pill"
                type="button"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                onClick={() => onOpenUpdateModal?.()}
                className="inline-flex items-center gap-1.5 bg-[#FF5500]/15 border border-[#FF5500]/40 text-[#FF5500] hover:bg-[#FF5500]/25 text-[11px] font-sans font-medium px-2.5 py-1 rounded-full transition-colors duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#FF5500] shrink-0"
                  aria-hidden="true"
                />
                <span>{t.header.updateAvailable}</span>
              </motion.button>
            )}
          </AnimatePresence>

          <button
            type="button"
            data-testid="collection-add-device-btn"
            onClick={openAddWizard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/[0.14] hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#E4E4E7] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">{t.collection.addDeviceBtn}</span>
          </button>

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
              <TopDownMouseSilhouette online={false} />
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-[#F4F4F6]">{t.collection.emptyTitle}</h2>
              <p className="text-sm text-[#8E8E96] leading-relaxed">{t.collection.emptySub}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                data-testid="collection-empty-add-device-btn"
                onClick={openAddWizard}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>{t.collection.addDeviceBtn}</span>
              </button>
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
              onClick={openAddWizard}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t.collection.addDeviceBtn}</span>
            </button>
          </motion.div>
        ) : (
          /* Collection Cards Grid */
          <div
            data-testid="collection-device-grid"
            className={`grid ${gridClass} content-start`}
          >
            {visibleDevices.map((device, index) => {
              const cardKey = getDeviceCardKey(device);
              const brandLabel = getBrandLabel(device.brand, device.spec?.brand);
              const status = getStatusDisplay(device);
              const batteryPct = getBatteryDisplayPct(device);
              const barColor = getBatteryBarColor(batteryPct, device.online, device.isCharging);
              const imageSrc =
                device.customImageDataUrl ||
                device.presetImageUrl ||
                device.imageUrl ||
                device.spec?.imageUrl ||
                null;
              const imageKey = `${cardKey}:${imageSrc ?? ''}`;
              const showImage = Boolean(imageSrc) && !failedImages[imageKey];
              const isMenuOpen = openMenuKey === cardKey;
              const applyOfflineMute = !device.online && grayOffline;
              const showPresetOption = canChooseColorPreset(device, colorPresetsMap);
              const hasResettableImage = Boolean(
                device.customImageDataUrl || device.hasCustomImage || device.presetImageUrl
              );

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
                  {/* Card Top Row: Brand + Favorite + Info Specs + Overflow Menu */}
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      isCompactGrid ? 'px-4 pt-3.5' : 'px-5 pt-4'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {brandLabel && (
                        <span className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase text-[#8E8E96] truncate">
                          {brandLabel}
                        </span>
                      )}
                      {device.isFavorite && (
                        <Star
                          aria-label={t.collection.favoriteAria}
                          className="w-3.5 h-3.5 shrink-0 text-[#FF5500] fill-[#FF5500]"
                          strokeWidth={1.75}
                        />
                      )}
                      {device.isActive && device.online && (
                        <span className="font-mono text-[10px] tracking-wider uppercase text-[#FF5500] shrink-0">
                          · {t.collection.activeLabel}
                        </span>
                      )}
                    </div>

                    {/* Top-right action: ⋮ menu */}
                    <div className="flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
                      <div
                        className="relative shrink-0"
                        ref={isMenuOpen ? menuContainerRef : undefined}
                      >
                        <button
                          type="button"
                          data-testid={`collection-menu-btn-${device.deviceKind}`}
                          aria-label={t.collection.menuAria(device.displayName)}
                          aria-expanded={isMenuOpen}
                          aria-haspopup="menu"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuKey((prev) => (prev === cardKey ? null : cardKey));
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
                              className="absolute right-0 top-full mt-1 z-30 w-56 bg-[#141417] border border-white/[0.14] py-1 shadow-2xl"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                data-testid={`collection-specs-menu-item-${device.deviceKind}`}
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  setSpecsModalTarget(
                                    buildSpecsTargetFromCollectionDevice(device, colorPresetsMap)
                                  );
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FF5500] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                              >
                                <Info className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={1.75} />
                                <span>{t.collection.menuViewSpecs}</span>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuKey(null);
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

                              {showPresetOption && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  data-testid={`collection-preset-menu-item-${device.deviceKind}`}
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    setPresetSearch('');
                                    setPresetPickerDeviceKey(cardKey);
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#FF5500] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                                >
                                  <Palette className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={1.75} />
                                  <span>{t.collection.menuChooseColorPreset}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  void onPickImage(device.deviceKind);
                                }}
                                className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors duration-150 cursor-pointer"
                              >
                                <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={1.75} />
                                <span>{t.collection.menuChangeImage}</span>
                              </button>

                              {hasResettableImage && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    void handleResetDeviceImage(device);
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
                                  setOpenMenuKey(null);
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
                  </div>

                  {/* Center Mouse Visual Stage */}
                  <div
                    className={`flex items-center justify-center ${
                      isSingleHero
                        ? 'h-64 sm:h-72 px-6 py-6'
                        : isCompactGrid
                          ? 'h-40 sm:h-44 px-4 py-3.5'
                          : count === 2
                            ? 'h-56 sm:h-64 px-5 py-5'
                            : count <= 3
                              ? 'h-52 sm:h-60 px-5 py-5'
                              : 'h-48 sm:h-52 px-4 py-4'
                    }`}
                  >
                    {showImage && imageSrc ? (
                      <img
                        src={imageSrc}
                        alt={device.displayName}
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
                      <TopDownMouseSilhouette
                        online={device.online}
                        size={isSingleHero ? 'hero' : isCompactGrid ? 'compact' : 'normal'}
                      />
                    )}
                  </div>

                  {/* Bottom Telemetry & Identity Footer */}
                  <div className={`${isCompactGrid ? 'px-4 pb-4' : 'px-5 pb-5'} space-y-3`}>
                    <div className="space-y-1.5">
                      {(() => {
                        const { model, edition } = splitDisplayName(device.displayName);
                        return (
                          <h2
                            title={device.displayName}
                            className={`${
                              isCompactGrid ? 'text-base' : 'text-lg'
                            } font-semibold tracking-[-0.02em] leading-snug text-[#F4F4F6] group-hover:text-white transition-colors whitespace-normal break-words`}
                          >
                            <span className="block">{model}</span>
                            {edition && (
                              <span className="block mt-0.5 text-xs font-medium tracking-[-0.005em] text-[#A1A1AA] group-hover:text-[#D4D4D8] transition-colors">
                                {edition}
                              </span>
                            )}
                          </h2>
                        );
                      })()}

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
                  <span
                    title={confirmSwitchDevice.displayName}
                    className="text-[#F4F4F6] font-medium truncate min-w-0"
                  >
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
            onClick={() => setOfflineWaitKey(null)}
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
                    title={offlineWaitDevice.displayName}
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] break-words"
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
                    onClick={() => setOfflineWaitKey(null)}
                    className="px-4 py-2 border border-white/[0.12] hover:border-white/25 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                  >
                    {t.collection.offlineDialog.cancel}
                  </button>
                  {offlineWaitDevice.online && (
                    <button
                      type="button"
                      disabled={isSelecting}
                      onClick={() => void handleConfirmSwitch(offlineWaitDevice.deviceKind)}
                      className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer"
                    >
                      {t.collection.offlineDialog.switchNowBtn}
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

      {/* 2-Step Add Device Wizard Modal (+ Read-Only Supported Devices View) */}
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
            onClick={() => !isRegistering && setShowAddModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-add-modal"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[620px] max-h-[85vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

              {/* Wizard Header */}
              <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
                <div className="space-y-1 min-w-0">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#FF5500]">
                    {wizardView === 'step1'
                      ? t.collection.addWizard.step1Kicker
                      : wizardView === 'step2'
                        ? t.collection.addWizard.step2Kicker
                        : t.collection.addWizard.catalogKicker}
                  </div>
                  <h3
                    id="collection-add-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {wizardView === 'step1'
                      ? t.collection.addWizard.step1Title
                      : wizardView === 'step2'
                        ? t.collection.addWizard.step2Title
                        : t.collection.addWizard.catalogTitle}
                  </h3>
                  {wizardView === 'catalog' && (
                    <p className="text-xs text-[#8E8E96]">{t.collection.addWizard.catalogSubtitle}</p>
                  )}
                  {wizardView === 'step2' && (
                    <p className="text-xs text-[#8E8E96]">{t.collection.addWizard.step2Subtitle}</p>
                  )}
                </div>

                <button
                  type="button"
                  aria-label={t.collection.addDialog.close}
                  onClick={() => !isRegistering && setShowAddModal(false)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Animated Step Content */}
              <AnimatePresence mode="wait" initial={false}>
                {wizardView === 'step1' ? (
                  <motion.div
                    key="wizard-step1"
                    data-testid="add-wizard-step1"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="flex-1 flex flex-col overflow-hidden"
                  >
                    <div className="flex-1 overflow-y-auto subtle-scrollbar px-6 py-7 flex flex-col items-center">
                      {/* Guidance + Primary Detect Action */}
                      <div className="w-full max-w-md text-center space-y-5">
                        <Radar
                          aria-hidden="true"
                          className={`mx-auto w-7 h-7 text-[#FF5500] ${
                            isScanningUnregistered ? 'animate-spin' : ''
                          }`}
                          strokeWidth={1.65}
                        />

                        <div className="space-y-2">
                          <div
                            data-testid="add-wizard-step1-methods"
                            className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs font-mono font-medium text-[#F4F4F6]"
                          >
                            {t.collection.addWizard.step1Methods.map((method, idx) => (
                              <React.Fragment key={method}>
                                {idx > 0 && (
                                  <span className="text-white/25 select-none" aria-hidden="true">
                                    /
                                  </span>
                                )}
                                <span>{method}</span>
                              </React.Fragment>
                            ))}
                          </div>
                          <p className="text-sm text-[#A1A1AA] leading-relaxed">
                            {t.collection.addWizard.step1Guide}
                          </p>
                        </div>

                        <button
                          type="button"
                          data-testid="add-wizard-detect-btn"
                          disabled={isScanningUnregistered}
                          onClick={() => void handleScanUnregistered()}
                          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
                        >
                          <Radar
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isScanningUnregistered ? 'animate-spin' : ''
                            }`}
                            strokeWidth={2}
                          />
                          <span>
                            {isScanningUnregistered
                              ? t.collection.addWizard.detectingBtn
                              : hasScannedOnce
                                ? t.collection.addWizard.rescanHintBtn
                                : t.collection.addWizard.detectBtn}
                          </span>
                        </button>
                      </div>

                      {/* Detected Unregistered Candidates */}
                      <AnimatePresence mode="wait">
                        {hasScannedOnce && !isScanningUnregistered && (
                          <motion.div
                            key={detectedCandidates.length > 0 ? 'found' : 'empty'}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                            className="w-full mt-7 pt-6 border-t border-white/[0.08]"
                          >
                            {detectedCandidates.length === 0 ? (
                              <div
                                data-testid="add-wizard-not-found"
                                className="py-5 px-4 border border-white/[0.08] bg-[#111113] text-center space-y-1.5"
                              >
                                <p className="text-xs font-medium text-[#E4E4E7]">
                                  {t.collection.addWizard.notFoundTitle}
                                </p>
                                <p className="text-xs text-[#8E8E96] leading-relaxed">
                                  {t.collection.addWizard.notFoundSub}
                                </p>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-mono text-[#FF5500]">
                                    {t.collection.addWizard.detectedCount(detectedCandidates.length)}
                                  </span>
                                  <span className="text-[#8E8E96]">
                                    {t.collection.addWizard.selectToContinueHint}
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  {detectedCandidates.map((cand) => {
                                    const candKey = `${cand.deviceKind}:${cand.eid ?? 'default'}`;
                                    const candImg = cand.imageUrl || cand.spec?.imageUrl || null;
                                    const candImgKey = `cand:${candKey}:${candImg ?? ''}`;
                                    const showCandImg =
                                      Boolean(candImg) && !failedImages[candImgKey];
                                    const candBrand = getBrandLabel(
                                      cand.brand,
                                      cand.spec?.brand
                                    );
                                    const modeLabel = formatModeShort(
                                      cand.connectionMode,
                                      cand.bluetoothConnected
                                    );

                                    return (
                                      <button
                                        key={candKey}
                                        type="button"
                                        data-testid={`add-wizard-candidate-${cand.deviceKind}`}
                                        onClick={() => handleSelectDetectedCandidate(cand)}
                                        className="group w-full flex items-center gap-4 p-3.5 bg-[#111113] hover:bg-[#151519] border border-white/[0.09] hover:border-[#FF5500] text-left active:scale-[0.99] transition-[border-color,background-color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                                      >
                                        <div className="w-16 h-16 shrink-0 bg-[#18181B] border border-white/[0.06] flex items-center justify-center p-2">
                                          {showCandImg && candImg ? (
                                            <img
                                              src={candImg}
                                              alt={cand.displayName}
                                              referrerPolicy="no-referrer"
                                              draggable={false}
                                              onError={() =>
                                                setFailedImages((prev) => ({
                                                  ...prev,
                                                  [candImgKey]: true,
                                                }))
                                              }
                                              className="max-h-full max-w-full object-contain"
                                            />
                                          ) : (
                                            <TopDownMouseSilhouette online={true} size="thumb" />
                                          )}
                                        </div>

                                        <div className="flex-1 min-w-0 space-y-1">
                                          {candBrand && (
                                            <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#8E8E96] truncate">
                                              {candBrand}
                                            </div>
                                          )}
                                          <div
                                            title={cand.displayName}
                                            className="text-sm font-semibold text-[#F4F4F6] truncate group-hover:text-white"
                                          >
                                            {cand.displayName}
                                          </div>
                                          <div className="flex items-center gap-2 text-[11px] font-mono text-[#A1A1AA]">
                                            <span className="inline-block w-1.5 h-1.5 bg-[#22C55E] shrink-0" />
                                            <span>{modeLabel}</span>
                                          </div>
                                        </div>

                                        <ChevronRight
                                          className="w-4 h-4 shrink-0 text-[#71717A] group-hover:text-[#FF5500] transition-colors"
                                          strokeWidth={1.75}
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Step 1 Bottom Subtle Text-Only Link */}
                    <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-center shrink-0">
                      <button
                        type="button"
                        data-testid="add-wizard-view-supported-link"
                        onClick={() => {
                          setCatalogBrand('ALL');
                          setCatalogSearch('');
                          setWizardView('catalog');
                        }}
                        className="border-0 bg-transparent p-0 text-xs text-[#8E8E96] hover:text-[#F4F4F6] hover:underline underline-offset-4 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        {t.collection.addWizard.viewSupportedLink}
                      </button>
                    </div>
                  </motion.div>
                ) : wizardView === 'catalog' ? (
                  <motion.div
                    key="wizard-catalog"
                    data-testid="add-wizard-catalog"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="flex-1 flex flex-col overflow-hidden"
                  >
                    {/* Search & Dynamic Brand Tabs */}
                    <div className="px-6 py-3.5 border-b border-white/[0.08] space-y-3 shrink-0">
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

                    {/* Read-only Supported Devices Photo Grid (ZERO "+ Add" buttons) */}
                    <div className="flex-1 overflow-y-auto subtle-scrollbar p-6">
                      {filteredCatalog.length === 0 ? (
                        <div className="py-12 text-center text-xs text-[#8E8E96]">
                          {t.collection.addDialog.noMatches}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {filteredCatalog.map((item) => {
                            const itemImg = item.imageUrl || item.spec?.imageUrl || null;
                            const itemImgKey = `cat:${item.deviceKind}:${itemImg ?? ''}`;
                            const showItemImg = Boolean(itemImg) && !failedImages[itemImgKey];
                            const itemVariations = colorPresetsMap[item.deviceKind] ?? [];

                            return (
                              <button
                                key={item.deviceKind}
                                type="button"
                                data-testid={`add-wizard-catalog-item-${item.deviceKind}`}
                                onClick={() =>
                                  setSpecsModalTarget(
                                    buildSpecsTargetFromCatalogItem(
                                      item,
                                      colorPresetsMap,
                                      catalogSearch
                                    )
                                  )
                                }
                                className="group flex flex-col text-left bg-[#111113] hover:bg-[#151519] border border-white/[0.08] hover:border-white/25 transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                              >
                                <div className="h-32 w-full bg-[#0D0D10] border-b border-white/[0.06] flex items-center justify-center p-3">
                                  {showItemImg && itemImg ? (
                                    <img
                                      src={itemImg}
                                      alt={item.displayName}
                                      referrerPolicy="no-referrer"
                                      draggable={false}
                                      onError={() =>
                                        setFailedImages((prev) => ({
                                          ...prev,
                                          [itemImgKey]: true,
                                        }))
                                      }
                                      className="max-h-full max-w-full object-contain transition-transform duration-200 ease-out group-hover:-translate-y-0.5"
                                    />
                                  ) : (
                                    <TopDownMouseSilhouette online={true} size="thumb" />
                                  )}
                                </div>

                                <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                                  <div className="min-w-0 space-y-1">
                                    <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#8E8E96] truncate">
                                      {item.brand}
                                    </div>
                                    <div
                                      title={item.displayName}
                                      className="text-xs font-semibold text-[#F4F4F6] truncate group-hover:text-white"
                                    >
                                      {item.displayName}
                                    </div>
                                    {itemVariations.length >= 2 && (
                                      <div className="flex items-center gap-1.5 pt-0.5">
                                        <div
                                          className="flex items-center -space-x-0.5 shrink-0"
                                          aria-hidden="true"
                                        >
                                          {itemVariations.slice(0, 5).map((v) => (
                                            <span
                                              key={v.id}
                                              className="w-2 h-2 rounded-full border border-[#111113] ring-1 ring-white/20"
                                              style={{ backgroundColor: v.colorHex || '#52525B' }}
                                            />
                                          ))}
                                        </div>
                                        <span className="font-mono tabular-nums text-[10px] text-[#71717A] truncate">
                                          {t.webDevices.variationsCount(itemVariations.length)}
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px] font-mono">
                                    <span className="text-[#71717A] truncate">
                                      {[
                                        item.sensor,
                                        item.maxDpi
                                          ? `${item.maxDpi.toLocaleString('en-US')} DPI`
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ') || '—'}
                                    </span>
                                    <span className="text-[#A1A1AA] group-hover:text-[#FF5500] shrink-0 transition-colors">
                                      {t.collection.addWizard.catalogViewSpecsHint} →
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Catalog Footer */}
                    <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between shrink-0">
                      <button
                        type="button"
                        data-testid="add-wizard-catalog-back-btn"
                        onClick={() => setWizardView('step1')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-white/[0.14] hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#E4E4E7] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span>{t.collection.addWizard.catalogBackToStep1}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAddModal(false)}
                        className="px-4 py-1.5 border border-white/[0.12] hover:border-white/25 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                      >
                        {t.collection.addDialog.close}
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  /* Step 2: Edition / Color Selection & Registration */
                  <motion.div
                    key="wizard-step2"
                    data-testid="add-wizard-step2"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="flex-1 flex flex-col overflow-hidden"
                  >
                    {selectedCandidate && (
                      <>
                        {/* Selected Candidate Summary Banner */}
                        <div className="px-6 py-4 border-b border-white/[0.08] bg-[#141417] flex items-center gap-4 shrink-0">
                          <div className="w-16 h-16 shrink-0 bg-[#111113] border border-white/[0.08] flex items-center justify-center p-2">
                            {wizardStep2PreviewImage &&
                            !failedImages[`step2:${selectedCandidate.deviceKind}:${wizardStep2PreviewImage}`] ? (
                              <img
                                src={wizardStep2PreviewImage}
                                alt={selectedCandidate.displayName}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                onError={() =>
                                  setFailedImages((prev) => ({
                                    ...prev,
                                    [`step2:${selectedCandidate.deviceKind}:${wizardStep2PreviewImage}`]:
                                      true,
                                  }))
                                }
                                className="max-h-full max-w-full object-contain"
                              />
                            ) : (
                              <TopDownMouseSilhouette
                                online={true}
                                size="thumb"
                                tintHex={selectedWizardPreset?.colorHex}
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            {getBrandLabel(
                              selectedCandidate.brand,
                              selectedCandidate.spec?.brand
                            ) && (
                              <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#8E8E96] truncate">
                                {getBrandLabel(
                                  selectedCandidate.brand,
                                  selectedCandidate.spec?.brand
                                )}
                              </div>
                            )}
                            <div
                              title={selectedCandidate.displayName}
                              className="text-sm font-semibold text-[#F4F4F6] truncate"
                            >
                              {selectedCandidate.displayName}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                              <span className="text-[#A1A1AA]">
                                {formatModeShort(
                                  selectedCandidate.connectionMode,
                                  selectedCandidate.bluetoothConnected
                                )}
                              </span>
                              {wizardStep2AutoDetected && (
                                <span className="px-1.5 py-0.5 border border-[#FF5500]/50 bg-[#FF5500]/10 text-[#FF5500]">
                                  {t.collection.addWizard.step2AutoDetectedBadge}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Search Bar for 10+ presets */}
                        {!wizardStep2AutoDetected && wizardCandidatePresets.length >= 10 && (
                          <div className="px-6 py-3 border-b border-white/[0.08] shrink-0">
                            <div className="relative">
                              <Search
                                className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                                strokeWidth={1.75}
                              />
                              <input
                                type="text"
                                value={wizardPresetSearch}
                                onChange={(e) => setWizardPresetSearch(e.target.value)}
                                placeholder={t.collection.colorPresetDialog.searchPlaceholder}
                                className="w-full pl-9 pr-3 py-2 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-xs text-[#F4F4F6] placeholder:text-[#71717A] focus:outline-none transition-colors"
                              />
                            </div>
                          </div>
                        )}

                        {/* Step 2 Body: Presets Grid or Auto-Detected / Standard Confirmation */}
                        <div className="flex-1 overflow-y-auto subtle-scrollbar p-6">
                          {wizardStep2AutoDetected ? (
                            <div className="py-4 px-4 border border-white/[0.08] bg-[#111113] space-y-1.5">
                              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#FF5500]">
                                {t.collection.addWizard.step2AutoDetectedBadge}
                              </div>
                              <div className="text-sm font-medium text-[#F4F4F6]">
                                {selectedCandidate.editionLabel}
                              </div>
                            </div>
                          ) : wizardCandidatePresets.length === 0 ? (
                            <div className="py-8 text-center text-xs text-[#A1A1AA] leading-relaxed">
                              {t.collection.addWizard.step2StandardModelHint}
                            </div>
                          ) : filteredWizardPresets.length === 0 ? (
                            <div className="py-10 text-center text-xs text-[#8E8E96]">
                              {t.collection.colorPresetDialog.noMatches}
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                              {filteredWizardPresets.map((preset) => {
                                const isSelected = selectedWizardPreset?.id === preset.id;
                                const thumbKey = `wiz:${selectedCandidate.deviceKind}:${preset.id}:${preset.imageUrl}`;
                                const showThumbImg =
                                  Boolean(preset.imageUrl) && !failedPresetThumbs[thumbKey];

                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    disabled={isRegistering}
                                    data-testid={`wizard-preset-option-${preset.id}`}
                                    onClick={() => setSelectedWizardPreset(preset)}
                                    className={`group relative flex flex-col text-left border transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                                      isSelected
                                        ? 'border-[#FF5500] bg-[#FF5500]/[0.07]'
                                        : 'border-white/[0.08] bg-[#141417] hover:border-white/25 hover:bg-[#1A1A1F]'
                                    }`}
                                  >
                                    {isSelected && (
                                      <span
                                        aria-label={t.collection.colorPresetDialog.selectedBadge}
                                        className="absolute top-2 right-2 w-4 h-4 bg-[#FF5500] text-[#111113] flex items-center justify-center"
                                      >
                                        <Check className="w-3 h-3" strokeWidth={2.5} />
                                      </span>
                                    )}

                                    <div className="h-24 w-full flex items-center justify-center p-2.5 bg-[#111113]/65">
                                      {showThumbImg ? (
                                        <img
                                          src={preset.imageUrl}
                                          alt={preset.label}
                                          referrerPolicy="no-referrer"
                                          draggable={false}
                                          onError={() =>
                                            setFailedPresetThumbs((prev) => ({
                                              ...prev,
                                              [thumbKey]: true,
                                            }))
                                          }
                                          className="max-h-full max-w-full object-contain transition-transform duration-200 ease-out group-hover:-translate-y-0.5"
                                        />
                                      ) : (
                                        <TopDownMouseSilhouette
                                          online={true}
                                          size="thumb"
                                          tintHex={preset.colorHex}
                                        />
                                      )}
                                    </div>

                                    <div className="px-3 py-2 flex items-center gap-2 border-t border-white/[0.06]">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                                        style={{ backgroundColor: preset.colorHex }}
                                        aria-hidden="true"
                                      />
                                      <span
                                        title={preset.label}
                                        className={`text-xs font-medium truncate ${
                                          isSelected ? 'text-[#F4F4F6]' : 'text-[#D4D4D8]'
                                        }`}
                                      >
                                        {preset.label}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Step 2 Footer */}
                        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between gap-3 shrink-0">
                          <button
                            type="button"
                            disabled={isRegistering}
                            onClick={() => setWizardView('step1')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/[0.12] hover:border-white/30 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-50"
                          >
                            <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <span>{t.collection.addWizard.step2BackBtn}</span>
                          </button>

                          <button
                            type="button"
                            data-testid="add-wizard-register-btn"
                            disabled={isRegistering}
                            onClick={() => void handleConfirmRegisterCandidate()}
                            className="px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60"
                          >
                            {isRegistering
                              ? t.collection.addWizard.step2RegisteringBtn
                              : t.collection.addWizard.step2RegisterBtn}
                          </button>
                        </div>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Official Color / Collaboration Preset Picker Modal (for existing cards) */}
      <AnimatePresence>
        {presetPickerDevice && (
          <motion.div
            key="collection-color-preset-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collection-color-preset-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => !isApplyingPreset && setPresetPickerDeviceKey(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="collection-color-preset-modal"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[600px] max-h-[84vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

              {/* Header */}
              <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
                <div className="space-y-1 min-w-0">
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#FF5500]">
                    {t.collection.colorPresetDialog.kicker}
                  </div>
                  <h3
                    id="collection-color-preset-title"
                    title={presetPickerDevice.displayName}
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] truncate"
                  >
                    {presetPickerDevice.displayName}
                  </h3>
                  <p className="text-xs text-[#8E8E96]">
                    {t.collection.colorPresetDialog.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t.collection.colorPresetDialog.close}
                  onClick={() => !isApplyingPreset && setPresetPickerDeviceKey(null)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Search bar (shown automatically when 10+ presets exist) */}
              {activeDevicePresets.length >= 10 && (
                <div className="px-6 py-3.5 border-b border-white/[0.08] shrink-0">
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

              {/* Presets Grid */}
              <div className="flex-1 overflow-y-auto subtle-scrollbar p-6">
                {filteredDevicePresets.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#8E8E96]">
                    {t.collection.colorPresetDialog.noMatches}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {filteredDevicePresets.map((preset) => {
                      const isSelected =
                        presetPickerDevice.presetImageUrl === preset.imageUrl ||
                        (!presetPickerDevice.presetImageUrl &&
                          !presetPickerDevice.customImageDataUrl &&
                          !presetPickerDevice.hasCustomImage &&
                          presetPickerDevice.imageUrl === preset.imageUrl);
                      const thumbKey = `${getDeviceCardKey(presetPickerDevice)}:${preset.id}:${preset.imageUrl}`;
                      const showThumbImg =
                        Boolean(preset.imageUrl) && !failedPresetThumbs[thumbKey];

                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={isApplyingPreset}
                          data-testid={`color-preset-option-${preset.id}`}
                          onClick={() =>
                            void handleSelectPresetImage(
                              presetPickerDevice,
                              preset.imageUrl,
                              preset.label
                            )
                          }
                          className={`group relative flex flex-col text-left border transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            isSelected
                              ? 'border-[#FF5500] bg-[#FF5500]/[0.07]'
                              : 'border-white/[0.08] bg-[#141417] hover:border-white/25 hover:bg-[#1A1A1F]'
                          }`}
                        >
                          {isSelected && (
                            <span
                              aria-label={t.collection.colorPresetDialog.selectedBadge}
                              className="absolute top-2 right-2 w-4 h-4 bg-[#FF5500] text-[#111113] flex items-center justify-center"
                            >
                              <Check className="w-3 h-3" strokeWidth={2.5} />
                            </span>
                          )}

                          <div className="h-28 w-full flex items-center justify-center p-3 bg-[#111113]/65">
                            {showThumbImg ? (
                              <img
                                src={preset.imageUrl}
                                alt={preset.label}
                                referrerPolicy="no-referrer"
                                draggable={false}
                                onError={() =>
                                  setFailedPresetThumbs((prev) => ({
                                    ...prev,
                                    [thumbKey]: true,
                                  }))
                                }
                                className="max-h-full max-w-full object-contain transition-transform duration-200 ease-out group-hover:-translate-y-0.5"
                              />
                            ) : (
                              <TopDownMouseSilhouette
                                online={true}
                                size="thumb"
                                tintHex={preset.colorHex}
                              />
                            )}
                          </div>

                          <div className="px-3 py-2.5 flex items-center gap-2 border-t border-white/[0.06]">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                              style={{ backgroundColor: preset.colorHex }}
                              aria-hidden="true"
                            />
                            <span
                              title={preset.label}
                              className={`text-xs font-medium truncate ${
                                isSelected ? 'text-[#F4F4F6]' : 'text-[#D4D4D8]'
                              }`}
                            >
                              {preset.label}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  data-testid="color-preset-reset-btn"
                  disabled={
                    isApplyingPreset ||
                    !(
                      presetPickerDevice.presetImageUrl ||
                      presetPickerDevice.customImageDataUrl ||
                      presetPickerDevice.hasCustomImage
                    )
                  }
                  onClick={() => {
                    if (isApplyingPreset) return;
                    setIsApplyingPreset(true);
                    void handleResetDeviceImage(presetPickerDevice).finally(() => {
                      setIsApplyingPreset(false);
                      setPresetPickerDeviceKey(null);
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/[0.12] hover:border-white/30 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{t.collection.colorPresetDialog.resetToDefault}</span>
                </button>

                <button
                  type="button"
                  disabled={isApplyingPreset}
                  onClick={() => setPresetPickerDeviceKey(null)}
                  className="px-4 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
                >
                  {t.collection.colorPresetDialog.close}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Hardware Specs Modal (stacks above wizard if opened from read-only catalog) */}
      <DeviceSpecsModal
        open={Boolean(specsModalTarget)}
        displayName={specsModalTarget?.displayName ?? ''}
        brand={specsModalTarget?.brand}
        editionLabel={specsModalTarget?.editionLabel}
        imageUrl={specsModalTarget?.imageUrl}
        spec={specsModalTarget?.spec}
        variations={specsModalTarget?.variations}
        initialVariationId={specsModalTarget?.initialVariationId}
        onClose={() => setSpecsModalTarget(null)}
      />
    </div>
  );
};
