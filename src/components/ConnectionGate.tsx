import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  LayoutGrid,
  MoreVertical,
  Palette,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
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
} from '../types/mouse';
import {
  APP_VERSION,
  isWiredOnlySpec,
  mouseApi,
} from '../services/mouseApi';
import { useI18n } from '../i18n';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import { DeviceSpecsModal, HardwareSpecData } from './HardwareSpecsView';
import { BrandLockup } from './BrandLockup';
import { PresenceIndicator } from './PresenceIndicator';
import { getBrandLogoPath, getBrandLogoScale } from '../utils/brandLogos';
import { normalizeFlatPresetsMap } from '../utils/expandDevices';
import {
  HEADER_HOVER_MENU_OPEN_EVENT,
  MENU_HIDE_DELAY_MS,
  MENU_SHOW_DELAY_MS,
  notifyHeaderHoverMenuOpened,
} from '../constants/menuTiming';

const LazyGalleryCard3D = React.lazy(() =>
  import('./GalleryCard3D').then((m) => ({ default: m.GalleryCard3D }))
);

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface ConnectionGateProps {
  snapshot: CollectionSnapshot;
  settings: DeviceSettings;
  isWebDemo?: boolean;
  hasUpdateAvailable?: boolean;
  onOpenUpdateModal?: () => void;
  onOpenSupportedDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenExport?: () => void;
  onNavigateLanding?: () => void;
  onUpdateSettings?: (patch: Partial<DeviceSettings>) => void;
  onSelectDevice: (deviceKind: string) => Promise<void>;
  onRescan?: () => Promise<void>;
  onSetFavorite: (deviceKind: string | null) => Promise<void>;
  onAddDevice?: (deviceKind: string) => Promise<void>;
  onRemoveDevice: (deviceKind: string) => Promise<void>;
  onPickImage?: (deviceKind: string) => Promise<void>;
  onClearImage?: (deviceKind: string) => Promise<void>;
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
  unreadAnnouncementCount?: number;
  onOpenAnnouncements?: () => void;
  onOpenSettings?: () => void;
  onDevAddModels?: (deviceKinds: string[]) => Promise<void>;
  onDevAddAllModels?: () => Promise<void>;
  onDevResetCollection?: () => Promise<void>;
  onlineCount?: number | null;
  offlineCount?: number | null;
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

type AddWizardView = 'step1' | 'step2';

function getDeviceCardKey(device: Pick<CollectionDeviceView, 'deviceKind' | 'eid'>): string {
  return `${device.deviceKind}:${device.eid ?? 'default'}`;
}

function getBatteryDisplayPct(device: CollectionDeviceView): number | null {
  const raw = device.virtualBatteryPercent ?? device.batteryPercent;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function isWiredOnlyDevice(device: CollectionDeviceView): boolean {
  return isWiredOnlySpec(device.spec);
}

function formatPollingShort(hz?: number | null): string | null {
  if (typeof hz !== 'number' || !Number.isFinite(hz) || hz <= 0) return null;
  if (hz >= 1000) {
    const k = hz / 1000;
    return Number.isInteger(k) ? `${k}K` : `${k.toFixed(1)}K`;
  }
  return `${Math.round(hz)}Hz`;
}

function formatWeightSummary(device: CollectionDeviceView): string | null {
  const spec = device.spec;
  if (!spec) return null;
  if (typeof spec.weightGrams === 'number' && Number.isFinite(spec.weightGrams) && spec.weightGrams > 0) {
    return `${spec.weightGrams}g`;
  }
  return null;
}

function getMaxPollingSummary(device: CollectionDeviceView): string | null {
  const wiredOnly = isWiredOnlySpec(device.spec);
  const wiredMax = device.spec?.maxPollingHzWired ?? null;
  const wirelessMax = wiredOnly
    ? null
    : (device.spec?.maxPollingHzWireless ?? device.maxPollingHzWireless ?? null);
  const candidates = [wirelessMax, wiredMax].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  );
  if (candidates.length === 0) return null;
  return formatPollingShort(Math.max(...candidates));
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
 * Show Color / Variation preset picker only when the model has multiple presets
 * and the hardware did not uniquely identify a locked edition.
 */
function canChooseColorPreset(
  device: CollectionDeviceView,
  presetsMap: Record<string, ColorPresetItem[]>
): boolean {
  if (device.editionLockedByHardware === true) return false;
  if (device.eid != null) return false;
  const presets = presetsMap[device.deviceKind];
  if (!presets || presets.length < 2) return false;
  return true;
}

function resolveMatchedPresetForCollectionDevice(
  device: CollectionDeviceView,
  presets: ColorPresetItem[] | undefined
): ColorPresetItem | null {
  if (!Array.isArray(presets) || presets.length === 0) return null;

  if (device.eid != null) {
    const byEid = presets.find(
      (p) =>
        (typeof p.eid === 'number' && p.eid === device.eid) ||
        p.id.trim().toLowerCase() === String(device.eid)
    );
    if (byEid) return byEid;
  }

  const editionCandidates = [
    device.editionLabel?.trim(),
    splitDisplayName(device.displayName).edition?.trim(),
  ].filter((v): v is string => Boolean(v));

  for (const candidate of editionCandidates) {
    const target = candidate.toLowerCase();
    const byEdition = presets.find(
      (p) =>
        p.label.trim().toLowerCase() === target ||
        p.id.trim().toLowerCase() === target ||
        (typeof p.officialName === 'string' && p.officialName.trim().toLowerCase() === target)
    );
    if (byEdition) return byEdition;
  }

  if (device.presetImageUrl) {
    const byPresetImg = presets.find((p) => p.imageUrl === device.presetImageUrl);
    if (byPresetImg) return byPresetImg;
  }

  if (device.imageUrl && (device.eid != null || editionCandidates.length > 0)) {
    const byImg = presets.find((p) => p.imageUrl === device.imageUrl);
    if (byImg) return byImg;
  }

  return null;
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
  const matchedPreset = resolveMatchedPresetForCollectionDevice(
    device,
    presetsMap[device.deviceKind]
  );
  const officialName =
    typeof matchedPreset?.officialName === 'string' && matchedPreset.officialName.trim().length > 0
      ? matchedPreset.officialName.trim()
      : null;
  const resolvedDisplayName = officialName ?? device.displayName;

  const specData: HardwareSpecData = {
    ...(device.spec ?? {}),
    brand: resolvedBrand,
    displayName: resolvedDisplayName,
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
    displayName: resolvedDisplayName,
    brand: resolvedBrand,
    editionLabel: device.editionLabel ?? null,
    imageUrl: resolvedImage,
    spec: specData,
    variations: undefined,
  };
}

export const ConnectionGate: React.FC<ConnectionGateProps> = ({
  snapshot,
  settings,
  isWebDemo = false,
  hasUpdateAvailable = false,
  onOpenUpdateModal,
  onOpenSupportedDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenExport,
  onNavigateLanding,
  onUpdateSettings,
  onSelectDevice,
  onSetFavorite,
  onRemoveDevice,
  onClearImage,
  onSetPresetImage,
  onScanUnregisteredDevices,
  onRegisterDetectedDevice,
  unreadAnnouncementCount = 0,
  onOpenAnnouncements,
  onOpenSettings,
  onDevAddModels,
  onDevAddAllModels,
  onDevResetCollection,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, t } = useI18n();
  const isDevBuild = mouseApi.isDevBuild();

  const [isSelecting, setIsSelecting] = useState(false);
  const [isDevBusy, setIsDevBusy] = useState(false);
  const [devModalOpen, setDevModalOpen] = useState(false);
  const [devSearch, setDevSearch] = useState('');
  const [devBrandFilter, setDevBrandFilter] = useState('all');
  const [devSelectedKinds, setDevSelectedKinds] = useState<string[]>([]);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuOpenRef = useRef(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const toolsOpenTimerRef = useRef<number | null>(null);
  const toolsCloseTimerRef = useRef<number | null>(null);
  const toolsMenuSourceId = 'collection-tools-menu';
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [failedBrandLogos, setFailedBrandLogos] = useState<Record<string, boolean>>({});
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

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Load official color / variation presets once on mount
  useEffect(() => {
    let cancelled = false;
    void mouseApi
      .loadColorPresets()
      .catch((): Record<string, ColorPresetItem[]> => ({}))
      .then((colorsMap) => {
        if (cancelled) return;
        if (colorsMap && typeof colorsMap === 'object') {
          setColorPresetsMap(normalizeFlatPresetsMap(colorsMap as Record<string, unknown>));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const grayOffline = settings.collectionGrayOffline === true;
  const hideOffline = settings.collectionHideOffline === true;
  const galleryMode = settings.collectionGalleryMode === true;

  useEffect(() => {
    if (galleryMode) {
      setOpenMenuKey(null);
    }
  }, [galleryMode]);

  const allDevices = snapshot.devices ?? [];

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
      `${item.label} ${item.officialName ?? ''} ${item.id}`.toLowerCase().includes(q)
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

  const clearToolsOpenTimer = useCallback(() => {
    if (toolsOpenTimerRef.current !== null) {
      window.clearTimeout(toolsOpenTimerRef.current);
      toolsOpenTimerRef.current = null;
    }
  }, []);

  const clearToolsCloseTimer = useCallback(() => {
    if (toolsCloseTimerRef.current !== null) {
      window.clearTimeout(toolsCloseTimerRef.current);
      toolsCloseTimerRef.current = null;
    }
  }, []);

  const clearAllToolsTimers = useCallback(() => {
    clearToolsOpenTimer();
    clearToolsCloseTimer();
  }, [clearToolsOpenTimer, clearToolsCloseTimer]);

  const closeToolsMenuImmediately = useCallback(() => {
    clearAllToolsTimers();
    toolsMenuOpenRef.current = false;
    setToolsMenuOpen(false);
  }, [clearAllToolsTimers]);

  const handleHoverEnterToolsMenu = useCallback(() => {
    clearToolsCloseTimer();
    if (toolsMenuOpenRef.current) {
      clearToolsOpenTimer();
      return;
    }
    if (toolsOpenTimerRef.current !== null) return;
    toolsOpenTimerRef.current = window.setTimeout(() => {
      toolsOpenTimerRef.current = null;
      toolsMenuOpenRef.current = true;
      setToolsMenuOpen(true);
      notifyHeaderHoverMenuOpened(toolsMenuSourceId);
    }, MENU_SHOW_DELAY_MS);
  }, [clearToolsCloseTimer, clearToolsOpenTimer]);

  const handleHoverLeaveToolsMenu = useCallback(() => {
    clearToolsOpenTimer();
    if (!toolsMenuOpenRef.current) return;
    clearToolsCloseTimer();
    toolsCloseTimerRef.current = window.setTimeout(() => {
      toolsCloseTimerRef.current = null;
      toolsMenuOpenRef.current = false;
      setToolsMenuOpen(false);
    }, MENU_HIDE_DELAY_MS);
  }, [clearToolsOpenTimer, clearToolsCloseTimer]);

  useEffect(() => {
    return () => {
      clearAllToolsTimers();
    };
  }, [clearAllToolsTimers]);

  useEffect(() => {
    const handleSiblingMenuOpen = (e: Event) => {
      const sourceId = (e as CustomEvent<{ sourceId?: string }>).detail?.sourceId;
      if (sourceId && sourceId !== toolsMenuSourceId) {
        closeToolsMenuImmediately();
      }
    };
    window.addEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    return () => {
      window.removeEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    };
  }, [closeToolsMenuImmediately]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        !toolsMenuOpenRef.current &&
        toolsOpenTimerRef.current === null &&
        toolsCloseTimerRef.current === null
      ) {
        return;
      }
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        closeToolsMenuImmediately();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        !toolsMenuOpenRef.current &&
        toolsOpenTimerRef.current === null &&
        toolsCloseTimerRef.current === null
      ) {
        return;
      }
      closeToolsMenuImmediately();
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeToolsMenuImmediately]);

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
    if (hasCustom && onClearImage) {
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

  // Dynamic portrait-friendly grid & card density based on count
  const count = visibleDevices.length;
  const isSingleHero = count === 1;
  const isCompactGrid = count >= 6;
  const gridClass = isSingleHero
    ? 'grid-cols-1 max-w-[420px] mx-auto w-full'
    : count === 2
      ? 'grid-cols-1 sm:grid-cols-2 max-w-[820px] mx-auto w-full gap-5'
      : count <= 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1200px] mx-auto w-full gap-5'
        : count <= 5
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-[1200px] mx-auto w-full gap-4'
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

    const wiredOnly = isWiredOnlyDevice(device);
    const isWired = device.connectionMode === 'Wired';
    const isBluetooth =
      device.connectionMode === 'Bluetooth' ||
      (!device.connectionMode && Boolean(device.bluetoothConnected));

    if (wiredOnly) {
      return {
        label: t.collection.statusOnlineWired,
        dotClass: 'bg-[#22C55E]',
        textClass: 'text-[#D4D4D8]',
        charging: false,
      };
    }

    if (device.isCharging) {
      const modeSuffix = isWired
        ? t.collection.statusOnlineWired
        : isBluetooth
          ? t.collection.statusOnlineBluetooth
          : device.connectionMode === '2.4GHz'
            ? t.collection.statusOnlineWireless
            : null;
      return {
        label: modeSuffix
          ? `${t.collection.statusCharging} · ${modeSuffix}`
          : t.collection.statusCharging,
        dotClass: 'bg-[#EAB308]',
        textClass: 'text-[#E5C158]',
        charging: true,
      };
    }

    if (isWired) {
      return {
        label: t.collection.statusOnlineWired,
        dotClass: 'bg-[#EAB308]',
        textClass: 'text-[#D4D4D8]',
        charging: false,
      };
    }

    return {
      label: isBluetooth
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
        <div className="flex items-center gap-3 min-w-0">
          <BrandLockup size="md" />
        </div>

        <div
          data-testid="collection-header-controls"
          className={`flex items-center gap-2 sm:gap-2.5 shrink-0 ${
            galleryMode
              ? 'py-3 -my-3 pl-4 -ml-4 opacity-0 hover:opacity-100 has-[:focus-visible]:opacity-100 transition-opacity duration-200'
              : ''
          }`}
        >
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
                className="inline-flex items-center text-[#FF5500] hover:text-[#ff7029] text-[11px] font-sans font-medium pb-[2px] border-b border-[#FF5500]/75 hover:border-[#FF5500] transition-colors duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                <span>{t.header.updateAvailable}</span>
              </motion.button>
            )}
          </AnimatePresence>

          {isDevBuild && (onDevAddModels || onDevAddAllModels) && (
            <button
              type="button"
              data-testid="collection-dev-add-all-btn"
              disabled={isDevBusy}
              onClick={() => {
                setDevSearch('');
                setDevBrandFilter('all');
                setDevSelectedKinds([]);
                setDevModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 py-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150 cursor-pointer disabled:opacity-50"
            >
              <span>{t.collection.devAddAllModelsBtn}</span>
            </button>
          )}

          {isDevBuild && onDevResetCollection && (
            <button
              type="button"
              data-testid="collection-dev-reset-btn"
              disabled={isDevBusy}
              onClick={() => {
                if (isDevBusy) return;
                setIsDevBusy(true);
                void onDevResetCollection().finally(() => setIsDevBusy(false));
              }}
              className="inline-flex items-center gap-1.5 py-1 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={1.75} />
              <span>{t.collection.devResetBtn}</span>
            </button>
          )}

          {/* Unified Hover + Click Tool Dropdown Menu (Export / Devices / Find a Mouse / Compare Mice) */}
          <div
            ref={toolsMenuRef}
            className="relative mr-1"
            onMouseEnter={handleHoverEnterToolsMenu}
            onMouseLeave={handleHoverLeaveToolsMenu}
          >
            <button
              type="button"
              data-testid="collection-tools-menu-trigger"
              aria-haspopup="menu"
              aria-expanded={toolsMenuOpen}
              onClick={() => {
                clearAllToolsTimers();
                const nextOpen = !toolsMenuOpenRef.current;
                toolsMenuOpenRef.current = nextOpen;
                setToolsMenuOpen(nextOpen);
                if (nextOpen) {
                  notifyHeaderHoverMenuOpened(toolsMenuSourceId);
                }
              }}
              className={`inline-flex items-center gap-1 py-1 text-xs sm:text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                toolsMenuOpen
                  ? 'text-[#F4F4F6]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <span>{lang === 'ja' ? 'メニュー' : 'Menu'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  toolsMenuOpen ? 'rotate-180 text-[#FF5500]' : 'text-[#71717A]'
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence>
              {toolsMenuOpen && (
                <motion.div
                  key="collection-tools-menu-dropdown"
                  role="menu"
                  data-testid="collection-tools-menu-dropdown"
                  initial={{ opacity: 0, pointerEvents: 'none' }}
                  animate={{ opacity: 1, pointerEvents: 'auto' }}
                  exit={{ opacity: 0, pointerEvents: 'none' }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                  onMouseEnter={clearToolsCloseTimer}
                  className="absolute right-0 top-full pt-2 z-40"
                >
                  <div className="min-w-[192px] py-1 flex flex-col gap-0.5 bg-[#141417] border border-white/[0.08] shadow-[0_14px_34px_rgba(0,0,0,0.65)]">
                    {[
                      {
                        id: 'add-device',
                        testId: 'collection-add-device-btn',
                        label: t.collection.addDeviceBtn,
                        disabled: false,
                        onClick: openAddWizard,
                      },
                      onOpenFinder
                        ? {
                            id: 'finder',
                            testId: 'collection-menu-finder',
                            label: lang === 'ja' ? 'マウスを探す' : 'Find a Mouse',
                            disabled: false,
                            onClick: onOpenFinder,
                          }
                        : null,
                      onOpenCompare
                        ? {
                            id: 'compare',
                            testId: 'collection-menu-compare',
                            label: lang === 'ja' ? 'マウスを比較する' : 'Compare Mice',
                            disabled: false,
                            onClick: onOpenCompare,
                          }
                        : null,
                      onOpenSupportedDevices
                        ? {
                            id: 'devices',
                            testId: 'collection-menu-devices',
                            label: t.webLanding.navDevices,
                            disabled: false,
                            onClick: onOpenSupportedDevices,
                          }
                        : null,
                      onOpenExport
                        ? {
                            id: 'export',
                            testId: 'collection-export-btn',
                            label: t.collection.exportBtn,
                            disabled: allDevices.length === 0,
                            onClick: onOpenExport,
                          }
                        : null,
                    ]
                      .filter((item): item is NonNullable<typeof item> => item !== null)
                      .map((item, idx) => (
                        <motion.button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          data-testid={item.testId}
                          disabled={item.disabled}
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{
                            duration: 0.16,
                            delay: idx * 0.025,
                            ease: 'easeOut',
                          }}
                          onClick={() => {
                            closeToolsMenuImmediately();
                            item.onClick();
                          }}
                          className="group/item w-full px-4 py-2 text-left text-xs sm:text-[13px] font-medium text-[#D4D4D8] enabled:hover:text-[#F4F4F6] enabled:hover:bg-white/[0.04] enabled:focus-visible:text-[#F4F4F6] disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none"
                        >
                          <span className="relative inline-block pb-0.5">
                            {item.label}
                            {!item.disabled && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left bg-[#F4F4F6]/80 scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform duration-200 ease-out"
                              />
                            )}
                          </span>
                        </motion.button>
                      ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {onOpenAnnouncements && (
            <button
              type="button"
              data-testid="collection-announcements-btn"
              aria-label={t.announcements.bellAria(unreadAnnouncementCount)}
              onClick={onOpenAnnouncements}
              className="relative inline-flex items-center justify-center p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.96] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <Bell className="w-4 h-4" strokeWidth={1.75} />
              {unreadAnnouncementCount > 0 && (
                <span
                  data-testid="collection-announcements-unread-dot"
                  className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#EF4444] text-white tabular-nums text-[10px] font-bold leading-none inline-flex items-center justify-center"
                >
                  {unreadAnnouncementCount > 99 ? '99+' : unreadAnnouncementCount}
                </span>
              )}
            </button>
          )}

          {onOpenSettings && (
            <button
              type="button"
              data-testid="collection-settings-btn"
              aria-label={lang === 'ja' ? '設定を開く' : 'Open Settings'}
              onClick={onOpenSettings}
              className="relative inline-flex items-center justify-center p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.96] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <Settings className="w-4 h-4" strokeWidth={1.75} />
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
        </div>
      </header>

      {/* Subtle Web Demo Strip */}
      {isWebDemo && (
        <div className="w-full px-6 md:px-10 py-2 border-b border-white/[0.06] bg-[#161619] flex items-center justify-between gap-4">
          <span className="text-xs font-medium text-[#A1A1AA]">{t.collection.demoBanner}</span>
        </div>
      )}

      {/* Main Collection Canvas */}
      <main className="flex-1 w-full px-6 md:px-10 py-8 md:py-10 flex flex-col">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="space-y-1.5">
            <h1 className="flex items-center gap-3 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#F4F4F6]">
              <LayoutGrid
                className="w-6 h-6 sm:w-7 sm:h-7 text-[#FF5500] shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t.collection.title}</span>
            </h1>
            <p
              data-testid="collection-subtitle"
              className={`text-sm text-[#8E8E96] ${
                galleryMode
                  ? 'inline-block py-1 -my-1 pr-6 opacity-0 hover:opacity-100 has-[:focus-visible]:opacity-100 transition-opacity duration-200'
                  : ''
              }`}
            >
              {t.collection.subtitle}
            </p>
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
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 bg-[#27272A] hover:bg-[#323236] rounded-none text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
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
              const wiredOnly = isWiredOnlySpec(device.spec);
              const status = getStatusDisplay(device);
              const batteryPct = wiredOnly ? null : getBatteryDisplayPct(device);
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
              const showFavoriteOption = allDevices.length >= 2;

              const cardElement = (
                  <motion.div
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
                    className={`group relative h-full flex flex-col justify-between bg-[#18181B] border transition-[border-color,background-color,opacity,filter,transform] duration-200 cursor-pointer select-none focus-visible:outline-none ${
                      galleryMode
                        ? 'border-white/[0.08] hover:border-white/80 hover:bg-[#1B1B1F] focus-visible:border-white'
                        : device.online
                          ? 'border-white/[0.09] hover:border-[#FF5500]/75 hover:bg-[#1C1C20] focus-visible:border-[#FF5500]'
                          : 'border-white/[0.06] hover:border-white/20 focus-visible:border-[#FF5500]'
                    } ${applyOfflineMute ? 'grayscale opacity-55 hover:opacity-80' : ''}`}
                  >
                    {/* Card Top Row: Brand (+ Favorite + Active + Overflow Menu when not in Gallery Mode) */}
                    <div
                      className={`flex items-center justify-between gap-2 ${
                        isCompactGrid ? 'px-4 pt-3.5' : 'px-5 pt-4'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {brandLabel && (() => {
                          const fullLogoSrc = galleryMode ? getBrandLogoPath(brandLabel, 'full') : null;
                          const showBrandLogo = Boolean(fullLogoSrc) && !failedBrandLogos[fullLogoSrc!];
                          if (showBrandLogo && fullLogoSrc) {
                            const fullScale = getBrandLogoScale(brandLabel, 'full');
                            const fullHeightPx = Math.min(22, Math.round(16 * fullScale));
                            return (
                              <img
                                src={fullLogoSrc}
                                alt={brandLabel}
                                draggable={false}
                                style={{ height: `${fullHeightPx}px`, maxHeight: '22px' }}
                                onError={() =>
                                  setFailedBrandLogos((prev) => ({
                                    ...prev,
                                    [fullLogoSrc]: true,
                                  }))
                                }
                                className="max-w-[144px] w-auto object-contain opacity-75 group-hover:opacity-95 transition-opacity duration-200 select-none"
                              />
                            );
                          }
                          return (
                            <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#A1A1AA] truncate">
                              {brandLabel}
                            </span>
                          );
                        })()}
                        {!galleryMode && device.isFavorite && (
                          <Star
                            aria-label={t.collection.favoriteAria}
                            className="w-3.5 h-3.5 shrink-0 text-[#FF5500] fill-[#FF5500]"
                            strokeWidth={1.75}
                          />
                        )}
                        {!galleryMode && device.isActive && device.online && (
                          <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#FF5500] shrink-0">
                            · {t.collection.activeLabel}
                          </span>
                        )}
                      </div>

                      {/* Top-right action: ⋮ menu (hidden in Gallery Mode) */}
                      {!galleryMode && (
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
                                  initial={{ opacity: 0, scale: 0.97, y: -4 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.97, y: -4 }}
                                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                                  className="absolute right-0 top-full mt-1.5 z-30 w-52 py-1 flex flex-col gap-0.5 bg-[#141417] border border-white/[0.08] shadow-[0_14px_34px_rgba(0,0,0,0.68)] origin-top-right"
                                >
                                  {[
                                    {
                                      id: 'specs',
                                      testId: `collection-specs-menu-item-${device.deviceKind}`,
                                      danger: false,
                                      icon: <Info className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]" strokeWidth={1.75} />,
                                      label: t.collection.menuViewSpecs,
                                      onClick: () => {
                                        setOpenMenuKey(null);
                                        setSpecsModalTarget(
                                          buildSpecsTargetFromCollectionDevice(device, colorPresetsMap)
                                        );
                                      },
                                    },
                                    ...(showFavoriteOption
                                      ? [
                                          {
                                            id: 'favorite',
                                            testId: undefined,
                                            danger: false,
                                            icon: (
                                              <Star
                                                className={`w-3.5 h-3.5 shrink-0 ${
                                                  device.isFavorite
                                                    ? 'text-[#FF5500] fill-[#FF5500]'
                                                    : 'text-[#A1A1AA]'
                                                }`}
                                                strokeWidth={1.75}
                                              />
                                            ),
                                            label: device.isFavorite
                                              ? t.collection.menuUnsetFavorite
                                              : t.collection.menuSetFavorite,
                                            onClick: () => {
                                              setOpenMenuKey(null);
                                              void onSetFavorite(
                                                device.isFavorite ? null : device.deviceKind
                                              );
                                            },
                                          },
                                        ]
                                      : []),
                                    ...(showPresetOption
                                      ? [
                                          {
                                            id: 'preset',
                                            testId: `collection-preset-menu-item-${device.deviceKind}`,
                                            danger: false,
                                            icon: (
                                              <Palette
                                                className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]"
                                                strokeWidth={1.75}
                                              />
                                            ),
                                            label: t.collection.menuChooseColorPreset,
                                            onClick: () => {
                                              setOpenMenuKey(null);
                                              setPresetSearch('');
                                              setPresetPickerDeviceKey(cardKey);
                                            },
                                          },
                                        ]
                                      : []),
                                    {
                                      id: 'remove',
                                      testId: `collection-remove-menu-item-${device.deviceKind}`,
                                      danger: true,
                                      icon: <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />,
                                      label: lang === 'ja' ? 'マウスを削除する' : 'Remove Mouse',
                                      onClick: () => {
                                        setOpenMenuKey(null);
                                        setConfirmRemoveDevice(device);
                                      },
                                    },
                                  ].map((menuItem, itemIdx) => (
                                    <React.Fragment key={menuItem.id}>
                                      {menuItem.danger && (
                                        <div className="my-1 border-t border-white/[0.06]" />
                                      )}
                                      <motion.button
                                        type="button"
                                        role="menuitem"
                                        data-testid={menuItem.testId}
                                        initial={{ opacity: 0, y: -4 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -4 }}
                                        transition={{
                                          duration: 0.14,
                                          delay: itemIdx * 0.025,
                                          ease: [0.22, 1, 0.36, 1],
                                        }}
                                        onClick={menuItem.onClick}
                                        className={`w-full px-3.5 py-2 text-left text-xs flex items-center gap-2.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                                          menuItem.danger
                                            ? 'text-[#F87171] hover:bg-[#EF4444]/10'
                                            : 'text-[#E4E4E7] hover:bg-white/[0.05] hover:text-[#F4F4F6]'
                                        }`}
                                      >
                                        {menuItem.icon}
                                        <span>{menuItem.label}</span>
                                      </motion.button>
                                    </React.Fragment>
                                  ))}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Center Mouse Visual Stage (Enlarged across all card densities) */}
                    <div
                      className={`flex items-center justify-center ${
                        isSingleHero
                          ? 'h-80 sm:h-[384px] px-3 py-2'
                          : isCompactGrid
                            ? 'h-56 sm:h-64 px-2 py-2'
                            : count === 2
                              ? 'h-72 sm:h-[336px] px-3 py-2'
                              : count <= 3
                                ? 'h-64 sm:h-[304px] px-3 py-2'
                                : 'h-60 sm:h-[272px] px-2.5 py-2'
                      }`}
                    >
                      <div
                        className="w-full h-full flex items-center justify-center will-change-transform"
                        style={
                          galleryMode
                            ? {
                                transform:
                                  'translate3d(var(--gallery-px, 0px), var(--gallery-py, 0px), 24px)',
                              }
                            : undefined
                        }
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
                            className={`max-h-full max-w-full object-contain transition-transform duration-300 ease-out ${
                              galleryMode
                                ? 'drop-shadow-[0_22px_28px_rgba(0,0,0,0.7)]'
                                : 'group-hover:-translate-y-1'
                            }`}
                          />
                        ) : (
                          <TopDownMouseSilhouette
                            online={device.online}
                            size={isSingleHero ? 'hero' : isCompactGrid ? 'compact' : 'normal'}
                          />
                        )}
                      </div>
                    </div>

                    {/* Bottom Telemetry & Identity Footer */}
                    <div className={`${isCompactGrid ? 'px-4 pb-4' : 'px-5 pb-5'} space-y-3`}>
                      <div className="space-y-1.5">
                        {(() => {
                          const { model, edition } = splitDisplayName(device.displayName);
                          const titleSizeClass = galleryMode
                            ? isCompactGrid
                              ? 'text-xl'
                              : 'text-2xl'
                            : isCompactGrid
                              ? 'text-base'
                              : 'text-lg';
                          return (
                            <h2
                              title={device.displayName}
                              className={`${titleSizeClass} font-semibold tracking-[-0.02em] leading-snug text-[#F4F4F6] group-hover:text-white transition-colors whitespace-normal break-words`}
                            >
                              <span className="block">{model}</span>
                              {edition && (
                                <span
                                  className={`block mt-0.5 ${
                                    galleryMode ? 'text-sm' : 'text-xs'
                                  } font-medium tracking-[-0.005em] text-[#A1A1AA] group-hover:text-[#D4D4D8] transition-colors`}
                                >
                                  {edition}
                                </span>
                              )}
                            </h2>
                          );
                        })()}

                        {!galleryMode && (
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className={`inline-flex items-center gap-1.5 min-w-0 truncate ${status.textClass}`}>
                              {status.charging ? (
                                <Zap className="w-3 h-3 shrink-0 text-[#EAB308] fill-[#EAB308]" strokeWidth={2} />
                              ) : (
                                <span
                                  className={`w-1.5 h-1.5 shrink-0 ${status.dotClass}`}
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate">{status.label}</span>
                            </span>

                            {!wiredOnly && (
                              <span
                                className={`tabular-nums font-semibold shrink-0 ${
                                  batteryPct !== null && device.online
                                    ? 'text-[#F4F4F6]'
                                    : 'text-[#A1A1AA]'
                                }`}
                              >
                                {batteryPct !== null ? `${batteryPct}%` : t.collection.batteryUnknown}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Precision Battery Bar (hidden in Gallery Mode and on wired-only models) */}
                      {!galleryMode && !wiredOnly && (
                        <div className="w-full h-[2px] bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full transition-[width,background-color] duration-300 ease-out"
                            style={{
                              width: `${batteryPct !== null ? batteryPct : 0}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </motion.div>
              );

              return galleryMode ? (
                <React.Suspense
                  key={cardKey}
                  fallback={<div className="h-full">{cardElement}</div>}
                >
                  <LazyGalleryCard3D enabled={true}>{cardElement}</LazyGalleryCard3D>
                </React.Suspense>
              ) : (
                <div key={cardKey} className="h-full">
                  {cardElement}
                </div>
              );
            })}
          </div>
        )}

        <div
          data-testid="collection-version-footer"
          className={`mt-auto pt-4 flex items-center justify-end gap-4 select-none ${
            galleryMode
              ? 'opacity-0 hover:opacity-100 has-[:focus-visible]:opacity-100 transition-opacity duration-200'
              : ''
          }`}
        >
          <PresenceIndicator
            onlineCount={onlineCount}
            offlineCount={offlineCount}
            align="right"
            placement="top"
            testId="collection-presence-indicator"
          />
          <span className="tabular-nums text-[11px] font-medium text-[#71717A]">
            MOUSE DECK v{APP_VERSION.replace(/^v/i, '')}
          </span>
        </div>
      </main>

      {/* Bottom-Left Secret Hover Toggle for Gallery Mode */}
      {onUpdateSettings && (
        <div
          className="fixed bottom-2 left-2 z-40 p-2 opacity-0 hover:opacity-100 has-[:focus-visible]:opacity-100 transition-opacity duration-200"
          data-testid="collection-gallery-mode-secret-zone"
        >
          <button
            type="button"
            data-testid="collection-gallery-mode-secret-btn"
            aria-pressed={galleryMode}
            aria-label={t.collection.galleryModeToggleAria}
            onClick={(e) => {
              e.currentTarget.blur();
              onUpdateSettings({ collectionGalleryMode: !galleryMode });
            }}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium border bg-[#141417]/95 shadow-lg transition-[border-color,color,background-color,transform] duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none ${
              galleryMode
                ? 'border-white/50 text-[#F4F4F6] hover:border-white'
                : 'border-white/[0.14] text-[#A1A1AA] hover:border-[#FF5500] hover:text-[#F4F4F6]'
            }`}
          >
            {galleryMode ? (
              <EyeOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            ) : (
              <Eye className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            )}
            <span>{galleryMode ? t.collection.galleryModeOn : t.collection.galleryModeOff}</span>
          </button>
        </div>
      )}

      {/* Rich Online Device Selection Modal */}
      <AnimatePresence>
        {confirmSwitchDevice && (() => {
          const switchBrand = getBrandLabel(
            confirmSwitchDevice.brand,
            confirmSwitchDevice.spec?.brand
          );
          const switchBrandLogo = switchBrand ? getBrandLogoPath(switchBrand, 'full') : null;
          const showSwitchBrandLogo =
            Boolean(switchBrandLogo) && !failedBrandLogos[switchBrandLogo!];
          const switchMatchedPreset = resolveMatchedPresetForCollectionDevice(
            confirmSwitchDevice,
            colorPresetsMap[confirmSwitchDevice.deviceKind]
          );
          const switchOfficialName =
            (typeof switchMatchedPreset?.officialName === 'string' &&
              switchMatchedPreset.officialName.trim()) ||
            confirmSwitchDevice.displayName;
          const switchImageSrc =
            confirmSwitchDevice.customImageDataUrl ||
            confirmSwitchDevice.presetImageUrl ||
            confirmSwitchDevice.imageUrl ||
            confirmSwitchDevice.spec?.imageUrl ||
            null;
          const switchImageKey = `switch:${getDeviceCardKey(confirmSwitchDevice)}:${switchImageSrc ?? ''}`;
          const showSwitchImg = Boolean(switchImageSrc) && !failedImages[switchImageKey];
          const switchWiredOnly = isWiredOnlySpec(confirmSwitchDevice.spec);
          const switchStatus = getStatusDisplay(confirmSwitchDevice);
          const switchBatteryPct = switchWiredOnly
            ? null
            : getBatteryDisplayPct(confirmSwitchDevice);
          const switchBarColor = getBatteryBarColor(
            switchBatteryPct,
            confirmSwitchDevice.online,
            confirmSwitchDevice.isCharging
          );
          const switchSensor =
            confirmSwitchDevice.spec?.sensor || confirmSwitchDevice.sensor || '—';
          const switchWeight = formatWeightSummary(confirmSwitchDevice) || '—';
          const switchPolling = getMaxPollingSummary(confirmSwitchDevice) || '—';

          return (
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
                className="w-full max-w-[460px] bg-[#18181B] border border-white/[0.12] overflow-hidden"
              >
                <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
                <div className="p-6 space-y-5">
                  {/* Top Bar: Kicker + Close */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#FF5500]">
                      {t.collection.switchDialog.kicker}
                    </span>
                    <button
                      type="button"
                      disabled={isSelecting}
                      aria-label={t.collection.switchDialog.cancel}
                      onClick={() => setConfirmSwitchDevice(null)}
                      className="p-1 -mr-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>

                  {/* Mouse Preview Stage */}
                  <div className="h-44 sm:h-48 w-full bg-[#111113] flex items-center justify-center p-4">
                    {showSwitchImg && switchImageSrc ? (
                      <img
                        src={switchImageSrc}
                        alt={switchOfficialName}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [switchImageKey]: true,
                          }))
                        }
                        className="max-h-full max-w-full object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.65)]"
                      />
                    ) : (
                      <TopDownMouseSilhouette online={confirmSwitchDevice.online} size="normal" />
                    )}
                  </div>

                  {/* Brand Logo + Official Model Name */}
                  <div className="space-y-2">
                    {switchBrand && (
                      <div className="flex items-center">
                        {showSwitchBrandLogo && switchBrandLogo ? (
                          <img
                            src={switchBrandLogo}
                            alt={switchBrand}
                            draggable={false}
                            onError={() =>
                              setFailedBrandLogos((prev) => ({
                                ...prev,
                                [switchBrandLogo]: true,
                              }))
                            }
                            className="h-4 max-w-[132px] w-auto object-contain opacity-85 select-none"
                          />
                        ) : (
                          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                            {switchBrand}
                          </span>
                        )}
                      </div>
                    )}
                    <h3
                      id="collection-switch-title"
                      className="text-lg font-semibold tracking-[-0.02em] leading-snug text-[#F4F4F6] whitespace-normal break-words"
                    >
                      {switchOfficialName}
                    </h3>
                  </div>

                  {/* Connection Status + Battery Bar (battery hidden on wired-only models) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className={`inline-flex items-center gap-1.5 ${switchStatus.textClass}`}>
                        {switchStatus.charging ? (
                          <Zap className="w-3.5 h-3.5 shrink-0 text-[#EAB308] fill-[#EAB308]" strokeWidth={2} />
                        ) : (
                          <span className={`w-1.5 h-1.5 shrink-0 ${switchStatus.dotClass}`} aria-hidden="true" />
                        )}
                        <span className="font-medium">{switchStatus.label}</span>
                      </span>

                      {!switchWiredOnly && (
                        <span className="tabular-nums font-semibold text-[#F4F4F6]">
                          {switchBatteryPct !== null
                            ? `${switchBatteryPct}%`
                            : t.collection.batteryUnknown}
                        </span>
                      )}
                    </div>

                    {!switchWiredOnly && (
                      <div className="w-full h-[2px] bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full transition-[width,background-color] duration-300"
                          style={{
                            width: `${switchBatteryPct !== null ? switchBatteryPct : 0}%`,
                            backgroundColor: switchBarColor,
                          }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Key Specs Summary (Flat Typographic Strip) */}
                  <div className="grid grid-cols-3 gap-4 pt-3 border-t border-white/[0.06]">
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] font-medium tracking-[0.03em] text-[#8E8E96] truncate">
                        {t.collection.switchDialog.specSensor}
                      </div>
                      <div
                        title={switchSensor}
                        className="text-xs font-semibold tabular-nums text-[#F4F4F6] truncate"
                      >
                        {switchSensor}
                      </div>
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] font-medium tracking-[0.03em] text-[#8E8E96] truncate">
                        {t.collection.switchDialog.specWeight}
                      </div>
                      <div className="tabular-nums text-xs font-semibold text-[#F4F4F6] truncate">
                        {switchWeight}
                      </div>
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] font-medium tracking-[0.03em] text-[#8E8E96] truncate">
                        {t.collection.switchDialog.specMaxPolling}
                      </div>
                      <div className="tabular-nums text-xs font-semibold text-[#F4F4F6] truncate">
                        {switchPolling}
                      </div>
                    </div>
                  </div>

                  {/* Concise Action Buttons */}
                  <div className="flex items-center justify-end gap-4 pt-3 border-t border-white/[0.08]">
                    <button
                      type="button"
                      disabled={isSelecting}
                      onClick={() => setConfirmSwitchDevice(null)}
                      className="py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer"
                    >
                      {t.collection.switchDialog.cancel}
                    </button>
                    <button
                      type="button"
                      data-testid="collection-switch-confirm-btn"
                      disabled={isSelecting}
                      onClick={() => void handleConfirmSwitch(confirmSwitchDevice.deviceKind)}
                      className="px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60"
                    >
                      {t.collection.switchDialog.confirm}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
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
                  <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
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
                  <div className="flex items-center gap-2.5 py-2.5 px-3 bg-[#111113] text-xs text-[#8E8E96]">
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin text-[#FF5500]" strokeWidth={1.75} />
                    <span>{t.collection.offlineDialog.waitingHint}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-4 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setOfflineWaitKey(null)}
                    className="py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer"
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

      {/* Remove Mouse Confirmation Modal */}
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
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[410px] bg-[#18181B] shadow-[0_24px_60px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              <div className="p-6 space-y-5">
                <div className="space-y-2.5">
                  <h3
                    id="collection-remove-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]"
                  >
                    {lang === 'ja' ? 'マウスを削除しますか？' : 'Remove this mouse?'}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                    {lang === 'ja'
                      ? `「${confirmRemoveDevice.displayName}」をコレクションから削除します。再び接続すると自動で再登録されます。`
                      : `Remove "${confirmRemoveDevice.displayName}" from your collection. Reconnecting it will register it again automatically.`}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-5 pt-4 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveDevice(null)}
                    className="py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer"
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
                  <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#FF5500]">
                    {wizardView === 'step1'
                      ? t.collection.addWizard.step1Kicker
                      : t.collection.addWizard.step2Kicker}
                  </div>
                  <h3
                    id="collection-add-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {wizardView === 'step1'
                      ? t.collection.addWizard.step1Title
                      : t.collection.addWizard.step2Title}
                  </h3>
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
                            className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[#F4F4F6]"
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
                                className="py-5 px-4 bg-[#111113] text-center space-y-1.5"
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
                                  <span className="font-semibold tabular-nums text-[#FF5500]">
                                    {t.collection.addWizard.detectedCount(detectedCandidates.length)}
                                  </span>
                                  <span className="text-[#A1A1AA]">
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
                                        className="group w-full flex items-center gap-4 p-3.5 bg-[#111113] hover:bg-[#1E1E24] text-left active:scale-[0.99] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
                                      >
                                        <div className="w-16 h-16 shrink-0 flex items-center justify-center p-1.5">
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
                                            <div className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#A1A1AA] truncate">
                                              {candBrand}
                                            </div>
                                          )}
                                          <div
                                            title={cand.displayName}
                                            className="text-sm font-semibold text-[#F4F4F6] truncate group-hover:text-white"
                                          >
                                            {cand.displayName}
                                          </div>
                                          <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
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
                    {onOpenSupportedDevices && (
                      <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-center shrink-0">
                        <button
                          type="button"
                          data-testid="add-wizard-view-supported-link"
                          onClick={() => {
                            setShowAddModal(false);
                            onOpenSupportedDevices();
                          }}
                          className="border-0 bg-transparent p-0 text-xs text-[#8E8E96] hover:text-[#F4F4F6] hover:underline underline-offset-4 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                        >
                          {t.collection.addWizard.viewSupportedLink}
                        </button>
                      </div>
                    )}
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
                          <div className="w-16 h-16 shrink-0 bg-[#111113] flex items-center justify-center p-2">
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
                              <div className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#A1A1AA] truncate">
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
                            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                              <span className="text-[#A1A1AA]">
                                {formatModeShort(
                                  selectedCandidate.connectionMode,
                                  selectedCandidate.bluetoothConnected
                                )}
                              </span>
                              {wizardStep2AutoDetected && (
                                <span className="font-semibold text-[#FF5500]">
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
                            <div className="py-4 px-4 bg-[#111113] space-y-1.5">
                              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#FF5500]">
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
                                    className={`group relative flex flex-col text-left transition-[background-color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                                      isSelected
                                        ? 'bg-[#FF5500]/[0.12]'
                                        : 'bg-[#121215] hover:bg-[#1B1B20]'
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

                                    <div className="h-24 w-full flex items-center justify-center p-2.5">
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

                                    <div className="px-3 py-2 flex items-center gap-2">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                                        style={{ backgroundColor: preset.colorHex }}
                                        aria-hidden="true"
                                      />
                                      <span
                                        title={preset.label}
                                        className={`text-xs font-medium truncate ${
                                          isSelected ? 'text-[#FF5500] font-semibold' : 'text-[#D4D4D8]'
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
                            className="inline-flex items-center gap-1.5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer disabled:opacity-50"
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

      {/* Color / Variation Preset Picker Modal (1-Tier, for existing cards) */}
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
              className="w-full max-w-[620px] max-h-[86vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

              {/* Header */}
              <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#FF5500]">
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
                              preset.officialName || preset.label
                            )
                          }
                          className={`group relative flex flex-col text-left transition-[background-color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                            isSelected
                              ? 'bg-[#FF5500]/[0.12]'
                              : 'bg-[#121215] hover:bg-[#1B1B20]'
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

                          <div className="h-28 w-full flex items-center justify-center p-3">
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

                          <div className="px-3 py-2.5 flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                              style={{ backgroundColor: preset.colorHex }}
                              aria-hidden="true"
                            />
                            <span
                              title={preset.label}
                              className={`text-xs font-medium truncate ${
                                isSelected ? 'text-[#FF5500] font-semibold' : 'text-[#D4D4D8]'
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

              <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-start gap-3 shrink-0">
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
                  className="inline-flex items-center gap-1.5 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{t.collection.colorPresetDialog.resetToDefault}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Developer Add Models Modal (Dev Build Only) */}
      <AnimatePresence>
        {isDevBuild && devModalOpen && (() => {
          const registeredKindSet = new Set(snapshot.devices.map((d) => d.deviceKind));
          const catalogItems = snapshot.catalog ?? [];
          const brandSet = new Set<string>();
          for (const item of catalogItems) {
            if (item.brand?.trim()) brandSet.add(item.brand.trim());
          }
          const sortedBrands = Array.from(brandSet).sort((a, b) => a.localeCompare(b));
          const query = devSearch.trim().toLowerCase();
          const filteredCatalog = catalogItems.filter((item) => {
            if (devBrandFilter !== 'all' && (item.brand ?? '').trim() !== devBrandFilter) {
              return false;
            }
            if (!query) return true;
            return (
              item.displayName.toLowerCase().includes(query) ||
              (item.brand ?? '').toLowerCase().includes(query) ||
              item.deviceKind.toLowerCase().includes(query)
            );
          });
          const selectedSet = new Set(devSelectedKinds);
          const selectableVisible = filteredCatalog.filter(
            (item) => !registeredKindSet.has(item.deviceKind)
          );

          const toggleKind = (kind: string) => {
            if (registeredKindSet.has(kind)) return;
            setDevSelectedKinds((prev) =>
              prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]
            );
          };

          const handleAddSelected = async () => {
            if (isDevBusy || devSelectedKinds.length === 0) return;
            setIsDevBusy(true);
            try {
              if (onDevAddModels) {
                await onDevAddModels(devSelectedKinds);
              }
              setDevSelectedKinds([]);
              setDevModalOpen(false);
            } finally {
              setIsDevBusy(false);
            }
          };

          const handleAddAll = async () => {
            if (isDevBusy || !onDevAddAllModels) return;
            setIsDevBusy(true);
            try {
              await onDevAddAllModels();
              setDevSelectedKinds([]);
              setDevModalOpen(false);
            } finally {
              setIsDevBusy(false);
            }
          };

          return (
            <motion.div
              key="dev-add-models-backdrop"
              role="dialog"
              aria-modal="true"
              aria-labelledby="dev-add-models-title"
              data-testid="dev-add-models-modal"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => !isDevBusy && setDevModalOpen(false)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 sm:p-6"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[640px] max-h-[82vh] bg-[#141417] border border-white/[0.1] shadow-[0_28px_72px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden"
              >
                {/* Header: Title + Top-Right × Only */}
                <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                  <div className="min-w-0">
                    <h2
                      id="dev-add-models-title"
                      className="text-base font-semibold tracking-tight text-[#F4F4F6] truncate"
                    >
                      {lang === 'ja' ? '開発者用モデル追加' : 'Add Models (Dev)'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label={t.common.close}
                    disabled={isDevBusy}
                    onClick={() => setDevModalOpen(false)}
                    className="p-1.5 -mr-1.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>

                {/* Search & Brand Filter */}
                <div className="px-6 py-3.5 border-b border-white/[0.08] flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      data-testid="dev-add-models-search"
                      value={devSearch}
                      onChange={(e) => setDevSearch(e.target.value)}
                      placeholder={
                        lang === 'ja'
                          ? 'モデル名・メーカーで検索...'
                          : 'Search model or brand...'
                      }
                      className="w-full h-9 pl-9 pr-3 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] focus:outline-none text-xs text-[#F4F4F6] placeholder:text-[#71717A]"
                    />
                  </div>
                  <select
                    data-testid="dev-add-models-brand"
                    value={devBrandFilter}
                    onChange={(e) => setDevBrandFilter(e.target.value)}
                    aria-label={lang === 'ja' ? 'メーカー絞り込み' : 'Filter by brand'}
                    className="h-9 px-3 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] focus:outline-none text-xs text-[#F4F4F6] cursor-pointer sm:w-44 shrink-0"
                  >
                    <option value="all">
                      {lang === 'ja' ? 'すべてのメーカー' : 'All Brands'}
                    </option>
                    {sortedBrands.map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Selection Status Strip */}
                <div className="px-6 py-2 border-b border-white/[0.06] flex items-center justify-between gap-3 text-[11px] text-[#8E8E96] shrink-0">
                  <span className="tabular-nums">
                    {lang === 'ja'
                      ? `${filteredCatalog.length} 機種表示 ／ 選択中 ${devSelectedKinds.length} 台`
                      : `${filteredCatalog.length} shown · ${devSelectedKinds.length} selected`}
                  </span>
                  <div className="flex items-center gap-3">
                    {selectableVisible.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDevSelectedKinds((prev) =>
                            Array.from(
                              new Set([
                                ...prev,
                                ...selectableVisible.map((item) => item.deviceKind),
                              ])
                            )
                          )
                        }
                        className="text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        {lang === 'ja' ? '表示中を全選択' : 'Select visible'}
                      </button>
                    )}
                    {devSelectedKinds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDevSelectedKinds([])}
                        className="text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        {lang === 'ja' ? '選択解除' : 'Clear'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Catalog Checkbox List */}
                <div className="flex-1 min-h-0 overflow-y-auto subtle-scrollbar divide-y divide-white/[0.06]">
                  {filteredCatalog.length === 0 ? (
                    <div className="py-12 px-6 text-center text-xs text-[#71717A]">
                      {lang === 'ja'
                        ? '条件に一致するモデルが見つかりません。'
                        : 'No matching models found.'}
                    </div>
                  ) : (
                    filteredCatalog.map((item) => {
                      const alreadyAdded = registeredKindSet.has(item.deviceKind);
                      const checked = selectedSet.has(item.deviceKind);
                      return (
                        <label
                          key={item.deviceKind}
                          className={`px-6 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                            alreadyAdded
                              ? 'opacity-50 cursor-default'
                              : checked
                                ? 'bg-[#FF5500]/[0.06] cursor-pointer'
                                : 'hover:bg-white/[0.025] cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={alreadyAdded || isDevBusy}
                              checked={alreadyAdded || checked}
                              onChange={() => toggleKind(item.deviceKind)}
                              className="w-3.5 h-3.5 accent-[#FF5500] shrink-0 cursor-pointer disabled:cursor-default"
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-[#F4F4F6] truncate">
                                {item.displayName}
                              </div>
                              {item.brand && (
                                <div className="text-[11px] text-[#71717A] truncate">
                                  {item.brand}
                                </div>
                              )}
                            </div>
                          </div>
                          {alreadyAdded && (
                            <span className="text-[11px] text-[#71717A] whitespace-nowrap shrink-0">
                              {lang === 'ja' ? '追加済み' : 'Added'}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>

                {/* Footer Actions */}
                <div className="px-6 py-4 border-t border-white/[0.08] bg-[#111113]/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  {onDevAddAllModels ? (
                    <button
                      type="button"
                      data-testid="dev-add-all-bulk-btn"
                      disabled={isDevBusy}
                      onClick={() => void handleAddAll()}
                      className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      {lang === 'ja'
                        ? `全モデルを一括追加（${catalogItems.length}台）`
                        : `Add All Models (${catalogItems.length})`}
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    data-testid="dev-add-selected-btn"
                    disabled={isDevBusy || devSelectedKinds.length === 0}
                    onClick={() => void handleAddSelected()}
                    className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold text-[#111113] active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'ja'
                      ? `選択したモデルを追加（${devSelectedKinds.length}台）`
                      : `Add Selected Models (${devSelectedKinds.length})`}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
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
