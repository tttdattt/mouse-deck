import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  DeviceSettings,
  MouseSpec,
  MouseTelemetry,
  ProfileConfig,
  ProfileId,
  StartupBehavior,
} from '../types/mouse';
import { APP_VERSION, AppUpdateInfo, isTauriRuntime, mouseApi } from '../services/mouseApi';
import { extractLocalizedReleaseNotes } from '../utils/releaseNotes';
import { useI18n } from '../i18n';
import { HelpTooltip } from './HelpTooltip';
import { OverlaySettingsSection } from './OverlaySettingsSection';
import { HardwareSpecsList } from './HardwareSpecsView';

export type AppUpdateUiStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'installing'
  | 'done'
  | 'error';

export interface AppUpdateViewState {
  status: AppUpdateUiStatus;
  info: AppUpdateInfo | null;
  lastCheckedAt: string | null;
  upToDateAnimKey: number;
}

interface SettingsViewProps {
  settings: DeviceSettings;
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  profile?: ProfileConfig;
  activeProfileId?: ProfileId;
  onUpdateProfile?: (updater: (prev: ProfileConfig) => ProfileConfig) => void;
  onUpdateSettings: (patch: Partial<DeviceSettings>) => void;
  onUpdateTelemetryHardware: (
    patch: Partial<
      Pick<MouseTelemetry, 'dongleConnected' | 'wiredConnected' | 'batteryPercent' | 'isCharging'>
    >
  ) => void;
  onFactoryReset: () => Promise<void>;
  onReturnToCollection?: () => void;
  onDisconnectToGate?: () => void;
  onOpenWelcome?: () => void;
  onOpenGuide?: () => void;
  appUpdate?: AppUpdateViewState;
  onCheckAppUpdate?: () => Promise<void>;
  onInstallAppUpdate?: () => Promise<void>;
  isWebDemo?: boolean;
  onNavigateDownload?: () => void;
}

interface TaskbarSnapshot {
  trayBatteryIcon: boolean;
  taskbarShowBattery: boolean;
  taskbarShowDpi: boolean;
  taskbarShowPolling: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DEVELOPER_X_URL = 'https://x.com/3koN0u9a';
const DEVELOPER_X_HANDLE = '@3koN0u9a';
const DEVELOPER_DISCORD_ID = 'dr.3ko_';

function formatHexId(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 'N/A';
  }
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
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

interface SwitchControlProps {
  checked: boolean;
  label: string;
  onLabel: string;
  offLabel: string;
  onToggle: () => void;
  testId?: string;
}

const SwitchControl: React.FC<SwitchControlProps> = ({
  checked,
  label,
  onLabel,
  offLabel,
  onToggle,
  testId,
}) => (
  <button
    type="button"
    role="switch"
    data-testid={testId}
    aria-label={label}
    aria-checked={checked}
    onClick={onToggle}
    className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
  >
    <span
      className={`inline-block w-8 text-right ${checked ? 'text-[#FF5500]' : 'text-[#8E8E96]'}`}
    >
      {checked ? onLabel : offLabel}
    </span>
    <span
      className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
        checked ? 'border-[#FF5500] bg-[#FF5500]/15' : 'border-white/25 bg-transparent'
      }`}
    >
      <motion.span
        initial={false}
        animate={{
          x: checked ? 20 : 3,
          backgroundColor: checked ? '#FF5500' : '#8E8E96',
        }}
        transition={{ type: 'spring', stiffness: 520, damping: 35 }}
        className="block absolute left-0 top-[2px] w-2.5 h-2.5"
      />
    </span>
  </button>
);

interface AccordionChevronProps {
  open: boolean;
}

const AccordionChevron: React.FC<AccordionChevronProps> = ({ open }) => (
  <motion.svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    aria-hidden="true"
    animate={{ rotate: open ? 180 : 0 }}
    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
    className="shrink-0"
  >
    <path
      d="M2.5 4.5L6 8L9.5 4.5"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="square"
    />
  </motion.svg>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  telemetry,
  deviceSpec,
  profile,
  activeProfileId,
  onUpdateSettings,
  onUpdateTelemetryHardware,
  onFactoryReset,
  onReturnToCollection,
  onDisconnectToGate,
  onOpenWelcome,
  onOpenGuide,
  appUpdate,
  onCheckAppUpdate,
  onInstallAppUpdate,
  isWebDemo = false,
  onNavigateDownload,
}) => {
  const { lang, setLang, t } = useI18n();
  const isTauri = isTauriRuntime();
  const webLocked = isWebDemo && !isTauri;

  // Unified expandable accordions — all collapsed by default
  const [autoStartOpen, setAutoStartOpen] = useState<boolean>(false);
  const [taskbarOpen, setTaskbarOpen] = useState<boolean>(false);
  const [batteryNotifyOpen, setBatteryNotifyOpen] = useState<boolean>(false);
  const [deviceInfoOpen, setDeviceInfoOpen] = useState<boolean>(false);
  const [supportOpen, setSupportOpen] = useState<boolean>(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState<boolean>(false);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState<boolean>(false);

  // Taskbar Display Master switch remembers previous 4-item selection when toggled OFF -> ON
  const lastTaskbarSnapshotRef = useRef<TaskbarSnapshot>({
    trayBatteryIcon: settings.trayBatteryIcon,
    taskbarShowBattery: settings.taskbarShowBattery,
    taskbarShowDpi: settings.taskbarShowDpi,
    taskbarShowPolling: settings.taskbarShowPolling,
  });

  // Fallback local updater state if SettingsView is rendered standalone
  const [localUpdateState, setLocalUpdateState] = useState<AppUpdateViewState>({
    status: 'idle',
    info: null,
    lastCheckedAt: null,
    upToDateAnimKey: 0,
  });

  const effectiveUpdate = appUpdate ?? localUpdateState;
  const updateState = effectiveUpdate.status;
  const updateInfo = effectiveUpdate.info;
  const lastCheckedAt = effectiveUpdate.lastCheckedAt;
  const upToDateAnimKey = effectiveUpdate.upToDateAnimKey;
  const initialUpToDateAnimKeyRef = useRef<number>(upToDateAnimKey);
  const shouldAnimateUpToDate = upToDateAnimKey > initialUpToDateAnimKeyRef.current;

  // Maintenance modals & inline confirmation
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [lockedFeatureName, setLockedFeatureName] = useState<string | null>(null);
  const [sohResetStep, setSohResetStep] = useState<
    'idle' | 'confirm' | 'resetting' | 'done' | 'error'
  >('idle');

  useEffect(() => {
    if (!lockedFeatureName) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLockedFeatureName(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [lockedFeatureName]);

  const openWindowsOnlyModal = (featureLabel: string) => {
    setLockedFeatureName(featureLabel);
  };

  const renderWindowsLockBadge = () =>
    webLocked ? (
      <span
        data-testid="windows-only-badge"
        className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-white/[0.12] bg-white/[0.04] text-[10px] font-mono tracking-wide text-[#A1A1AA] shrink-0 select-none"
      >
        <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <rect x="2.5" y="5.5" width="7" height="5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M4 5.5V4a2 2 0 1 1 4 0v1.5" stroke="currentColor" strokeWidth="1.2" />
        </svg>
        <span>{t.webDemoLock.badgeLabel}</span>
      </span>
    ) : null;

  // Support diagnostics & Discord ID copy feedback
  const [copiedDiagnostics, setCopiedDiagnostics] = useState<boolean>(false);
  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const diagCopyTimerRef = useRef<number | null>(null);
  const discordCopyTimerRef = useRef<number | null>(null);
  const supportMountedRef = useRef<boolean>(true);

  useEffect(() => {
    supportMountedRef.current = true;
    return () => {
      supportMountedRef.current = false;
      if (diagCopyTimerRef.current !== null) window.clearTimeout(diagCopyTimerRef.current);
      if (discordCopyTimerRef.current !== null) window.clearTimeout(discordCopyTimerRef.current);
    };
  }, []);

  const handleCopyDiagnostics = async () => {
    const userId = settings.anonId?.trim() || 'N/A';
    const diagnostics = `MOUSE DECK Diagnostics | App: ${APP_VERSION} | User ID: ${userId} | Device: ${telemetry.deviceName} | Kind: ${telemetry.deviceKind ?? 'unknown'} | Mode: ${telemetry.connectionMode} | VID: ${formatHexId(telemetry.vid)} | PID: ${formatHexId(telemetry.pid)}`;
    const ok = await copyTextToClipboard(diagnostics);
    if (!ok || !supportMountedRef.current) return;
    setCopiedDiagnostics(true);
    if (diagCopyTimerRef.current !== null) window.clearTimeout(diagCopyTimerRef.current);
    diagCopyTimerRef.current = window.setTimeout(() => {
      diagCopyTimerRef.current = null;
      if (supportMountedRef.current) setCopiedDiagnostics(false);
    }, 2200);
  };

  const handleCopyDiscord = async () => {
    const ok = await copyTextToClipboard(DEVELOPER_DISCORD_ID);
    if (!ok || !supportMountedRef.current) return;
    setCopiedDiscord(true);
    if (discordCopyTimerRef.current !== null) window.clearTimeout(discordCopyTimerRef.current);
    discordCopyTimerRef.current = window.setTimeout(() => {
      discordCopyTimerRef.current = null;
      if (supportMountedRef.current) setCopiedDiscord(false);
    }, 2200);
  };

  const taskbarItemsState: TaskbarSnapshot = {
    trayBatteryIcon: Boolean(settings.trayBatteryIcon),
    taskbarShowBattery: Boolean(settings.taskbarShowBattery),
    taskbarShowDpi: Boolean(settings.taskbarShowDpi),
    taskbarShowPolling: Boolean(settings.taskbarShowPolling),
  };

  const taskbarEnabledCount = Object.values(taskbarItemsState).filter(Boolean).length;
  const taskbarMasterEnabled = taskbarEnabledCount > 0;

  // Keep snapshot fresh whenever at least one taskbar item is enabled
  useEffect(() => {
    if (taskbarMasterEnabled) {
      lastTaskbarSnapshotRef.current = {
        trayBatteryIcon: Boolean(settings.trayBatteryIcon),
        taskbarShowBattery: Boolean(settings.taskbarShowBattery),
        taskbarShowDpi: Boolean(settings.taskbarShowDpi),
        taskbarShowPolling: Boolean(settings.taskbarShowPolling),
      };
    }
  }, [
    taskbarMasterEnabled,
    settings.trayBatteryIcon,
    settings.taskbarShowBattery,
    settings.taskbarShowDpi,
    settings.taskbarShowPolling,
  ]);

  // Master OFF always forces child accordion closed
  useEffect(() => {
    if (!settings.autoStart && autoStartOpen) {
      setAutoStartOpen(false);
    }
  }, [settings.autoStart, autoStartOpen]);

  useEffect(() => {
    if (!taskbarMasterEnabled && taskbarOpen) {
      setTaskbarOpen(false);
    }
  }, [taskbarMasterEnabled, taskbarOpen]);

  const handleToggleAutoStartMaster = () => {
    const nextEnabled = !settings.autoStart;
    if (!nextEnabled) {
      setAutoStartOpen(false);
    }
    onUpdateSettings({ autoStart: nextEnabled });
  };

  const handleToggleTaskbarMaster = () => {
    if (taskbarMasterEnabled) {
      lastTaskbarSnapshotRef.current = { ...taskbarItemsState };
      setTaskbarOpen(false);
      onUpdateSettings({
        trayBatteryIcon: false,
        taskbarShowBattery: false,
        taskbarShowDpi: false,
        taskbarShowPolling: false,
      });
    } else {
      const snap = lastTaskbarSnapshotRef.current;
      const hasAnySaved =
        snap.trayBatteryIcon ||
        snap.taskbarShowBattery ||
        snap.taskbarShowDpi ||
        snap.taskbarShowPolling;
      onUpdateSettings(
        hasAnySaved
          ? {
              trayBatteryIcon: snap.trayBatteryIcon,
              taskbarShowBattery: snap.taskbarShowBattery,
              taskbarShowDpi: snap.taskbarShowDpi,
              taskbarShowPolling: snap.taskbarShowPolling,
            }
          : {
              trayBatteryIcon: true,
              taskbarShowBattery: true,
              taskbarShowDpi: true,
              taskbarShowPolling: true,
            }
      );
    }
  };

  const formatCheckClock = (): string => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const handleCheckUpdates = async () => {
    if (onCheckAppUpdate) {
      await onCheckAppUpdate();
      return;
    }
    setLocalUpdateState((prev) => ({ ...prev, status: 'checking' }));
    try {
      const info = await mouseApi.checkAppUpdate();
      const checkedAt = formatCheckClock();
      if (info.available) {
        setLocalUpdateState((prev) => ({
          ...prev,
          status: 'available',
          info,
          lastCheckedAt: checkedAt,
        }));
      } else {
        setLocalUpdateState((prev) => ({
          status: 'up-to-date',
          info,
          lastCheckedAt: checkedAt,
          upToDateAnimKey: prev.upToDateAnimKey + 1,
        }));
      }
    } catch {
      setLocalUpdateState((prev) => ({ ...prev, status: 'error' }));
    }
  };

  const handleInstallUpdate = async () => {
    if (onInstallAppUpdate) {
      await onInstallAppUpdate();
      return;
    }
    setLocalUpdateState((prev) => ({ ...prev, status: 'installing' }));
    try {
      const res = await mouseApi.installAppUpdate();
      setLocalUpdateState((prev) => ({
        ...prev,
        status: res.ok ? 'done' : 'error',
      }));
    } catch {
      setLocalUpdateState((prev) => ({ ...prev, status: 'error' }));
    }
  };

  const releaseNotesText = extractLocalizedReleaseNotes(
    updateInfo?.releaseNotes,
    lang,
    900
  );
  const currentUpdateVersion = updateInfo?.currentVersion || APP_VERSION;
  const latestUpdateVersion = updateInfo?.latestVersion || APP_VERSION;

  useEffect(() => {
    if (updateState !== 'available' && releaseNotesOpen) {
      setReleaseNotesOpen(false);
    }
  }, [updateState, releaseNotesOpen]);

  const handleConfirmReset = async () => {
    await onFactoryReset();
    setShowResetModal(false);
  };

  const handleResetSohLearning = async () => {
    setSohResetStep('resetting');
    try {
      const ok = await mouseApi.resetSohLearningState();
      if (ok) {
        setSohResetStep('done');
        window.setTimeout(() => {
          setSohResetStep((curr) => (curr === 'done' ? 'idle' : curr));
        }, 2500);
      } else {
        setSohResetStep('error');
      }
    } catch {
      setSohResetStep('error');
    }
  };

  const updateNotifyEnabled = settings.updateNotify !== false;
  const telemetryOptInEnabled = settings.telemetryOptIn !== false;
  const clampedLowThreshold = Math.min(99, Math.max(1, Math.round(settings.lowBatteryThreshold)));
  const clampedChargeTarget = Math.min(99, Math.max(50, Math.round(settings.chargeTargetPct ?? 80)));

  const autoStartModeSummary =
    settings.autoStartMode === 'tray'
      ? t.settings.autoStartTrayTitle
      : settings.autoStartMode === 'minimized'
        ? t.settings.autoStartMinimizedTitle
        : t.settings.autoStartModeNormal;

  const batteryNotifySummaryParts: string[] = [];
  if (settings.lowBatteryNotify) {
    batteryNotifySummaryParts.push(t.settings.batteryNotifySummaryLow(clampedLowThreshold));
  }
  if (settings.fullBatteryNotify) {
    batteryNotifySummaryParts.push(t.settings.batteryNotifySummaryFull);
  }
  if (settings.chargeTargetEnabled) {
    batteryNotifySummaryParts.push(t.settings.batteryNotifySummaryTarget(clampedChargeTarget));
  }
  const batteryNotifySummary =
    batteryNotifySummaryParts.length > 0
      ? batteryNotifySummaryParts.join(' · ')
      : t.settings.batteryNotifySummaryOff;

  const isAutoStartExpanded = settings.autoStart && autoStartOpen;
  const isTaskbarExpanded = taskbarMasterEnabled && taskbarOpen;
  const connectedMouseName =
    telemetry.deviceName?.trim() || deviceSpec?.displayName || 'MOUSE DECK';
  const currentStartupBehavior: StartupBehavior = settings.startupBehavior ?? 'last_active';
  const collectionGrayOfflineEnabled = settings.collectionGrayOffline !== false;
  const collectionHideOfflineEnabled = settings.collectionHideOffline === true;
  const handleBackToCollection = onReturnToCollection ?? onDisconnectToGate;

  return (
    <section className="py-10 xl:py-12 space-y-12 xl:space-y-14">
      {/* 1. 一般 (General) */}
      <div
        data-testid="settings-section-general"
        className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionGeneral}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* 表示言語 */}
          <div className="pt-1 pb-5 flex items-center justify-between gap-8">
            <span className="text-base font-medium text-[#F4F4F6]">
              {t.settings.languageTitle}
            </span>
            <div
              role="radiogroup"
              aria-label={t.settings.languageTitle}
              className="inline-flex items-center gap-5 text-xs font-medium shrink-0"
            >
              {(
                [
                  { code: 'en', label: t.settings.languageEn },
                  { code: 'ja', label: t.settings.languageJa },
                ] as const
              ).map((opt) => {
                const selected = lang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setLang(opt.code)}
                    className={`relative py-1.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                      selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {opt.label}
                    {selected && (
                      <motion.span
                        layoutId="settings-language-indicator"
                        transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                        className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ガイド */}
          {(onOpenGuide || onOpenWelcome) && (
            <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.guidesTitle}
              </span>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {onOpenWelcome && (
                  <button
                    type="button"
                    onClick={onOpenWelcome}
                    className="px-3.5 py-2 text-center border border-white/15 hover:border-white/35 hover:text-[#F4F4F6] active:scale-[0.98] text-xs text-[#8E8E96] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                  >
                    {t.settings.quickGuideButton}
                  </button>
                )}
                {onOpenGuide && (
                  <button
                    type="button"
                    onClick={onOpenGuide}
                    className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs text-[#F4F4F6] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                  >
                    {t.settings.userGuideButton}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* トレイ常駐 */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.trayResidentTitle}
              </span>
              {renderWindowsLockBadge()}
              <HelpTooltip
                text={t.settings.help.trayResident}
                label={t.settings.trayResidentTitle}
              />
            </div>
            <SwitchControl
              checked={webLocked ? false : settings.trayResidentMode}
              label={t.settings.trayResidentTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() => {
                if (webLocked) {
                  openWindowsOnlyModal(t.settings.trayResidentTitle);
                  return;
                }
                onUpdateSettings({ trayResidentMode: !settings.trayResidentMode });
              }}
            />
          </div>

          {/* 自動起動（マスター ON/OFF ＋ 展開式アコーディオン・初期折りたたみ） */}
          <div className="py-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-8">
                <div className="flex items-center gap-2">
                  <span className="text-base font-medium text-[#F4F4F6]">
                    {t.settings.autoStartTitle}
                  </span>
                  {renderWindowsLockBadge()}
                </div>
                <SwitchControl
                  checked={webLocked ? false : settings.autoStart}
                  label={t.settings.autoStartTitle}
                  onLabel={t.common.on}
                  offLabel={t.common.off}
                  onToggle={() => {
                    if (webLocked) {
                      openWindowsOnlyModal(t.settings.autoStartTitle);
                      return;
                    }
                    handleToggleAutoStartMaster();
                  }}
                  testId="autostart-master-switch"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                {webLocked ? (
                  <button
                    type="button"
                    onClick={() => openWindowsOnlyModal(t.settings.autoStartTitle)}
                    className="text-xs text-[#8E8E96]/80 hover:text-[#FF5500] transition-colors cursor-pointer"
                  >
                    {t.webDemoLock.lockedFeatureHint}
                  </button>
                ) : settings.autoStart ? (
                  <button
                    type="button"
                    data-testid="autostart-accordion-toggle"
                    aria-expanded={isAutoStartExpanded}
                    onClick={() => setAutoStartOpen((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-xs text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <span className="font-mono">{autoStartModeSummary}</span>
                    <span aria-hidden="true" className="text-white/20">
                      ·
                    </span>
                    <span className="font-medium">
                      {isAutoStartExpanded
                        ? t.settings.accordionClose
                        : t.settings.accordionOpen}
                    </span>
                    <AccordionChevron open={isAutoStartExpanded} />
                  </button>
                ) : (
                  <span className="text-xs text-[#8E8E96]/70 select-none">
                    {t.settings.autoStartDisabledHint}
                  </span>
                )}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {!webLocked && isAutoStartExpanded && (
                <motion.div
                  key="auto-start-mode-panel"
                  data-testid="autostart-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    <div className="py-3 flex items-center justify-between gap-8">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {t.settings.autoStartTrayTitle}
                      </span>
                      <SwitchControl
                        checked={settings.autoStartMode === 'tray'}
                        label={t.settings.autoStartTrayTitle}
                        onLabel={t.common.on}
                        offLabel={t.common.off}
                        onToggle={() =>
                          onUpdateSettings({
                            autoStartMode:
                              settings.autoStartMode === 'tray' ? 'normal' : 'tray',
                          })
                        }
                      />
                    </div>

                    <div className="pt-3 pb-1 flex items-center justify-between gap-8">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {t.settings.autoStartMinimizedTitle}
                      </span>
                      <SwitchControl
                        checked={settings.autoStartMode === 'minimized'}
                        label={t.settings.autoStartMinimizedTitle}
                        onLabel={t.common.on}
                        offLabel={t.common.off}
                        onToggle={() =>
                          onUpdateSettings({
                            autoStartMode:
                              settings.autoStartMode === 'minimized' ? 'normal' : 'minimized',
                          })
                        }
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* 1.5. コレクション・起動 (Collection & Startup) */}
      <div
        data-testid="settings-section-collection"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionCollection}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* 起動時の画面 */}
          <div className="pt-1 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.startupBehaviorTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.startupBehavior}
                label={t.settings.startupBehaviorTitle}
              />
            </div>

            <div
              role="radiogroup"
              aria-label={t.settings.startupBehaviorTitle}
              className="inline-flex flex-wrap items-center gap-5 text-xs font-medium shrink-0"
            >
              {(['last_active', 'collection', 'favorite'] as const).map((behavior) => {
                const selected = currentStartupBehavior === behavior;
                return (
                  <button
                    key={behavior}
                    type="button"
                    role="radio"
                    data-testid={`startup-behavior-${behavior}`}
                    aria-checked={selected}
                    onClick={() => onUpdateSettings({ startupBehavior: behavior })}
                    className={`relative py-1.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                      selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {t.settings.startupBehaviorOptions[behavior]}
                    {selected && (
                      <motion.span
                        layoutId="settings-startup-behavior-indicator"
                        transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                        className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* オフラインのマウスをグレー表示 */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.collectionGrayOfflineTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.collectionGrayOffline}
                label={t.settings.collectionGrayOfflineTitle}
              />
            </div>
            <SwitchControl
              checked={collectionGrayOfflineEnabled}
              label={t.settings.collectionGrayOfflineTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() =>
                onUpdateSettings({ collectionGrayOffline: !collectionGrayOfflineEnabled })
              }
              testId="collection-gray-offline-switch"
            />
          </div>

          {/* オフラインのマウスを非表示 */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.collectionHideOfflineTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.collectionHideOffline}
                label={t.settings.collectionHideOfflineTitle}
              />
            </div>
            <SwitchControl
              checked={collectionHideOfflineEnabled}
              label={t.settings.collectionHideOfflineTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() =>
                onUpdateSettings({ collectionHideOffline: !collectionHideOfflineEnabled })
              }
              testId="collection-hide-offline-switch"
            />
          </div>
        </div>
      </div>

      {/* 2. 表示 (Display) */}
      <div
        data-testid="settings-section-display"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionDisplay}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* タスクバー表示（マスター ON/OFF ＋ 展開式アコーディオン・トレイ残量アイコン統合） */}
          <div className="pt-1 pb-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-8">
                <div className="flex items-center gap-2">
                  <span className="text-base font-medium text-[#F4F4F6]">
                    {t.settings.taskbarDisplayTitle}
                  </span>
                  {renderWindowsLockBadge()}
                  <HelpTooltip
                    text={t.settings.help.taskbarSettings}
                    label={t.settings.taskbarDisplayTitle}
                  />
                </div>
                <SwitchControl
                  checked={webLocked ? false : taskbarMasterEnabled}
                  label={t.settings.taskbarDisplayTitle}
                  onLabel={t.common.on}
                  offLabel={t.common.off}
                  onToggle={() => {
                    if (webLocked) {
                      openWindowsOnlyModal(t.settings.taskbarDisplayTitle);
                      return;
                    }
                    handleToggleTaskbarMaster();
                  }}
                  testId="taskbar-master-switch"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                {webLocked ? (
                  <button
                    type="button"
                    onClick={() => openWindowsOnlyModal(t.settings.taskbarDisplayTitle)}
                    className="text-xs text-[#8E8E96]/80 hover:text-[#FF5500] transition-colors cursor-pointer"
                  >
                    {t.webDemoLock.lockedFeatureHint}
                  </button>
                ) : taskbarMasterEnabled ? (
                  <button
                    type="button"
                    data-testid="taskbar-accordion-toggle"
                    aria-expanded={isTaskbarExpanded}
                    onClick={() => setTaskbarOpen((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-xs text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <span className="font-mono tabular-nums">
                      {t.settings.taskbarActiveSummary(taskbarEnabledCount)}
                    </span>
                    <span aria-hidden="true" className="text-white/20">
                      ·
                    </span>
                    <span className="font-medium">
                      {isTaskbarExpanded
                        ? t.settings.accordionClose
                        : t.settings.accordionOpen}
                    </span>
                    <AccordionChevron open={isTaskbarExpanded} />
                  </button>
                ) : (
                  <span className="text-xs text-[#8E8E96]/70 select-none">
                    {t.settings.taskbarDisabledHint}
                  </span>
                )}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {!webLocked && isTaskbarExpanded && (
                <motion.div
                  key="taskbar-settings-accordion"
                  data-testid="taskbar-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    {/* トレイ残量アイコン */}
                    <div className="py-3 flex items-center justify-between gap-8">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#F4F4F6]">
                          {t.settings.trayBatteryIconTitle}
                        </span>
                        <HelpTooltip
                          text={t.settings.help.trayBatteryIcon}
                          label={t.settings.trayBatteryIconTitle}
                        />
                      </div>
                      <SwitchControl
                        checked={settings.trayBatteryIcon}
                        label={t.settings.trayBatteryIconTitle}
                        onLabel={t.common.on}
                        offLabel={t.common.off}
                        onToggle={() =>
                          onUpdateSettings({ trayBatteryIcon: !settings.trayBatteryIcon })
                        }
                        testId="taskbar-item-tray-battery"
                      />
                    </div>

                    {/* バッテリー残量 / DPI / ポーリングレート */}
                    {(
                      ['taskbarShowBattery', 'taskbarShowDpi', 'taskbarShowPolling'] as const
                    ).map((itemKey) => {
                      const active = settings[itemKey];
                      return (
                        <div
                          key={itemKey}
                          className="py-3 flex items-center justify-between gap-8"
                        >
                          <span className="text-sm font-medium text-[#F4F4F6]">
                            {t.settings.taskbarItems[itemKey]}
                          </span>
                          <SwitchControl
                            checked={active}
                            label={t.settings.taskbarItems[itemKey]}
                            onLabel={t.common.on}
                            offLabel={t.common.off}
                            onToggle={() => onUpdateSettings({ [itemKey]: !active })}
                            testId={`taskbar-item-${itemKey}`}
                          />
                        </div>
                      );
                    })}

                    {/* クリック操作を無効化（クリック透過・完全固定） */}
                    <div className="pt-3 pb-1 flex items-center justify-between gap-8">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#F4F4F6]">
                          {t.settings.taskbarClickThroughTitle}
                        </div>
                        <p className="mt-0.5 text-xs text-[#8E8E96]">
                          {t.settings.taskbarClickThroughDesc}
                        </p>
                      </div>
                      <SwitchControl
                        checked={Boolean(settings.taskbarClickThrough)}
                        label={t.settings.taskbarClickThroughTitle}
                        onLabel={t.common.on}
                        offLabel={t.common.off}
                        onToggle={() =>
                          onUpdateSettings({
                            taskbarClickThrough: !Boolean(settings.taskbarClickThrough),
                          })
                        }
                        testId="taskbar-item-click-through"
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* デスクトップオーバーレイ（Web デモ時はロック表示、Tauri 時は従来どおりフル機能） */}
          {profile &&
            (webLocked ? (
              <div className="py-5 space-y-2.5" data-testid="overlay-web-locked-row">
                <div className="flex items-center justify-between gap-8">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-medium text-[#F4F4F6]">
                      {t.overlay.sectionTitle}
                    </span>
                    {renderWindowsLockBadge()}
                  </div>
                  <SwitchControl
                    checked={false}
                    label={t.overlay.sectionTitle}
                    onLabel={t.common.on}
                    offLabel={t.common.off}
                    onToggle={() => openWindowsOnlyModal(t.overlay.sectionTitle)}
                    testId="overlay-master-switch-locked"
                  />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => openWindowsOnlyModal(t.overlay.sectionTitle)}
                    className="text-xs text-[#8E8E96]/80 hover:text-[#FF5500] transition-colors cursor-pointer"
                  >
                    {t.webDemoLock.lockedFeatureHint}
                  </button>
                </div>
              </div>
            ) : (
              <OverlaySettingsSection
                embedded
                settings={settings}
                telemetry={telemetry}
                deviceSpec={deviceSpec}
                profile={profile}
                activeProfileId={activeProfileId ?? profile.id}
                onUpdateSettings={onUpdateSettings}
              />
            ))}
        </div>
      </div>

      {/* 3. 通知 (Notifications) */}
      <div
        data-testid="settings-section-notifications"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionNotifications}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* バッテリー通知（展開式アコーディオン・折りたたみ時に現在の有効状態サマリー表示） */}
          <div className="pt-1 pb-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.batteryNotificationsTitle}
              </span>

              <button
                type="button"
                data-testid="battery-notify-accordion-toggle"
                aria-expanded={batteryNotifyOpen}
                onClick={() => setBatteryNotifyOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="font-mono tabular-nums">{batteryNotifySummary}</span>
                <span aria-hidden="true" className="text-white/20">
                  ·
                </span>
                <span className="font-medium">
                  {batteryNotifyOpen
                    ? t.settings.accordionClose
                    : t.settings.accordionOpen}
                </span>
                <AccordionChevron open={batteryNotifyOpen} />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {batteryNotifyOpen && (
                <motion.div
                  key="battery-notify-accordion"
                  data-testid="battery-notify-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    {/* バッテリー低下通知 + 1〜99% しきい値 */}
                    <div className="py-3.5">
                      <div className="flex items-center justify-between gap-8">
                        <span className="text-sm font-medium text-[#F4F4F6]">
                          {t.settings.lowBatteryNotifyTitle}
                        </span>
                        <SwitchControl
                          checked={settings.lowBatteryNotify}
                          label={t.settings.lowBatteryNotifyTitle}
                          onLabel={t.common.on}
                          offLabel={t.common.off}
                          onToggle={() =>
                            onUpdateSettings({ lowBatteryNotify: !settings.lowBatteryNotify })
                          }
                        />
                      </div>

                      <AnimatePresence initial={false}>
                        {settings.lowBatteryNotify && (
                          <motion.div
                            key="low-battery-threshold-panel"
                            initial={{ opacity: 0, height: 0, y: -6 }}
                            animate={{ opacity: 1, height: 'auto', y: 0 }}
                            exit={{ opacity: 0, height: 0, y: -6 }}
                            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                            className="overflow-hidden"
                          >
                            <div className="mt-4 pl-4 border-l border-white/[0.08] pt-1 pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                              <div className="space-y-1">
                                <div className="text-xs text-[#8E8E96]">
                                  {t.settings.lowBatteryThresholdLabel}
                                </div>
                                <div className="inline-block min-w-[4ch] font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                                  {clampedLowThreshold}%
                                </div>
                              </div>

                              <div className="flex-1 max-w-xl flex items-center gap-3 font-mono tabular-nums text-xs text-[#8E8E96]">
                                <span>1%</span>
                                <input
                                  type="range"
                                  min={1}
                                  max={99}
                                  step={1}
                                  aria-label={t.settings.lowBatteryThresholdAria}
                                  value={clampedLowThreshold}
                                  onChange={(e) =>
                                    onUpdateSettings({
                                      lowBatteryThreshold: Math.min(
                                        99,
                                        Math.max(1, Number(e.target.value))
                                      ),
                                    })
                                  }
                                  className="industrial-slider flex-1"
                                />
                                <span>99%</span>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* 満充電通知 */}
                    <div className="py-3.5 flex items-center justify-between gap-8">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {t.settings.fullBatteryNotifyTitle}
                      </span>
                      <SwitchControl
                        checked={settings.fullBatteryNotify}
                        label={t.settings.fullBatteryNotifyTitle}
                        onLabel={t.common.on}
                        offLabel={t.common.off}
                        onToggle={() =>
                          onUpdateSettings({ fullBatteryNotify: !settings.fullBatteryNotify })
                        }
                      />
                    </div>

                    {/* 目標充電通知 / 時間予測 */}
                    <div className="pt-3.5 pb-1">
                      <div className="flex items-center justify-between gap-8">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#F4F4F6]">
                            {t.settings.chargeTargetTitle}
                          </span>
                          <HelpTooltip
                            text={t.settings.help.chargeTarget}
                            label={t.settings.chargeTargetTitle}
                          />
                        </div>
                        <SwitchControl
                          checked={Boolean(settings.chargeTargetEnabled)}
                          label={t.settings.chargeTargetTitle}
                          onLabel={t.common.on}
                          offLabel={t.common.off}
                          onToggle={() =>
                            onUpdateSettings({
                              chargeTargetEnabled: !settings.chargeTargetEnabled,
                            })
                          }
                        />
                      </div>

                      <AnimatePresence initial={false}>
                        {settings.chargeTargetEnabled && (
                          <motion.div
                            key="charge-target-pct-panel"
                            initial={{ opacity: 0, height: 0, y: -6 }}
                            animate={{ opacity: 1, height: 'auto', y: 0 }}
                            exit={{ opacity: 0, height: 0, y: -6 }}
                            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                            className="overflow-hidden"
                          >
                            <div className="mt-4 pl-4 border-l border-white/[0.08] pt-1 pb-1 space-y-4">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                                <div className="space-y-1">
                                  <div className="text-xs text-[#8E8E96]">
                                    {t.settings.chargeTargetValueLabel}
                                  </div>
                                  <div className="inline-block min-w-[4ch] font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                                    {clampedChargeTarget}%
                                  </div>
                                </div>

                                <div className="flex-1 max-w-xl flex items-center gap-3 font-mono tabular-nums text-xs text-[#8E8E96]">
                                  <span>50%</span>
                                  <input
                                    type="range"
                                    min={50}
                                    max={99}
                                    step={1}
                                    aria-label={t.settings.chargeTargetSliderAria}
                                    value={clampedChargeTarget}
                                    onChange={(e) =>
                                      onUpdateSettings({
                                        chargeTargetPct: Math.min(
                                          99,
                                          Math.max(50, Number(e.target.value))
                                        ),
                                      })
                                    }
                                    className="industrial-slider flex-1"
                                  />
                                  <span>99%</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-xs">
                                {[60, 70, 80, 85, 90, 95].map((preset) => {
                                  const isSelected = clampedChargeTarget === preset;
                                  return (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => onUpdateSettings({ chargeTargetPct: preset })}
                                      className={`py-1 px-2.5 border transition-colors duration-150 cursor-pointer select-none focus-visible:outline-none ${
                                        isSelected
                                          ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                                          : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6]'
                                      }`}
                                    >
                                      {preset}%
                                    </button>
                                  );
                                })}
                              </div>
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

          {/* アップデート通知 */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.appUpdateNotifyTitle}
              </span>
              {renderWindowsLockBadge()}
            </div>
            <SwitchControl
              checked={webLocked ? false : updateNotifyEnabled}
              label={t.settings.appUpdateNotifyTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() => {
                if (webLocked) {
                  openWindowsOnlyModal(t.settings.appUpdateNotifyTitle);
                  return;
                }
                onUpdateSettings({ updateNotify: !updateNotifyEnabled });
              }}
            />
          </div>
        </div>
      </div>

      {/* 4. システム (System) */}
      <div
        data-testid="settings-section-system"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionSystem}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* アプリ更新（囲いなしのフラット＆ミニマル表現） */}
          <div data-testid="app-update-block" className="pt-1 pb-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center flex-wrap gap-2.5">
                  <span className="text-base font-medium text-[#F4F4F6]">
                    {t.settings.appUpdateTitle}
                  </span>
                  {renderWindowsLockBadge()}
                  <span className="font-mono tabular-nums text-xs text-[#8E8E96]">
                    {t.settings.appUpdateVersion(APP_VERSION)}
                  </span>
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  {updateState === 'up-to-date' && (
                    <motion.div
                      key={`up-to-date-${upToDateAnimKey}`}
                      data-testid="app-update-uptodate-status"
                      initial={shouldAnimateUpToDate ? { opacity: 0, y: -2 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[#22C55E] font-medium">
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 14 14"
                          fill="none"
                          aria-hidden="true"
                          className="shrink-0"
                        >
                          <motion.path
                            d="M2.5 7.3L5.6 10.4L11.5 3.8"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="square"
                            strokeLinejoin="miter"
                            initial={
                              shouldAnimateUpToDate
                                ? { pathLength: 0, opacity: 0 }
                                : false
                            }
                            animate={{ pathLength: 1, opacity: 1 }}
                            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                          />
                        </svg>
                        <motion.span
                          initial={shouldAnimateUpToDate ? { opacity: 0, x: -3 } : false}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.2, delay: 0.04, ease: EASE_OUT_EXPO }}
                        >
                          {t.settings.appUpdateUpToDate}
                        </motion.span>
                      </span>
                      {lastCheckedAt && (
                        <span
                          data-testid="app-update-checked-at"
                          className="font-mono tabular-nums text-[#8E8E96]"
                        >
                          · {t.settings.appUpdateCheckedAt(lastCheckedAt)}
                        </span>
                      )}
                    </motion.div>
                  )}

                  {updateState === 'available' && (
                    <motion.div
                      key={`available-${latestUpdateVersion}`}
                      data-testid="app-update-available-status"
                      initial={{ opacity: 0, y: -2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs"
                    >
                      <span className="relative inline-flex items-center justify-center w-2 h-2 shrink-0">
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-[#FF5500]/60 animate-bms-dot-ripple pointer-events-none"
                        />
                        <span
                          aria-hidden="true"
                          className="relative block w-1.5 h-1.5 rounded-full bg-[#FF5500]"
                        />
                      </span>
                      <span
                        data-testid="app-update-version-arrow"
                        className="font-mono tabular-nums text-[#F4F4F6]"
                      >
                        <span className="text-[#8E8E96]">{currentUpdateVersion}</span>
                        <span aria-hidden="true" className="mx-1.5 text-[#8E8E96]">
                          →
                        </span>
                        <span className="text-[#FF5500] font-medium">{latestUpdateVersion}</span>
                      </span>
                      <span className="text-[#D4D4D8]">{t.settings.appUpdateNewAvailable}</span>
                    </motion.div>
                  )}

                  {updateState === 'installing' && (
                    <motion.p
                      key="installing"
                      initial={{ opacity: 0, y: -2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      className="text-xs font-mono text-[#8E8E96]"
                    >
                      {t.settings.appUpdateInstalling}
                    </motion.p>
                  )}

                  {updateState === 'done' && (
                    <motion.p
                      key="done"
                      initial={{ opacity: 0, y: -2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E]"
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0"
                      >
                        <path
                          d="M2.5 7.3L5.6 10.4L11.5 3.8"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="square"
                        />
                      </svg>
                      <span>{t.settings.appUpdateDone}</span>
                    </motion.p>
                  )}

                  {updateState === 'error' && (
                    <motion.p
                      key="error"
                      initial={{ opacity: 0, y: -2 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -2 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      className="text-xs font-mono text-[#EF4444]"
                    >
                      {t.settings.appUpdateError}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                {updateState === 'available' && !webLocked ? (
                  <button
                    type="button"
                    data-testid="app-update-install-btn"
                    onClick={() => void handleInstallUpdate()}
                    className="pb-0.5 border-b border-[#FF5500] hover:border-[#FF7A33] hover:shadow-[0_1px_0_0_#FF7A33] text-xs font-medium text-[#FF5500] hover:text-[#FF7A33] active:scale-[0.98] transition-[color,border-color,box-shadow,transform] duration-150 cursor-pointer focus-visible:outline-none"
                  >
                    {t.settings.appUpdateInstallButton}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="app-update-check-btn"
                    disabled={!webLocked && (updateState === 'checking' || updateState === 'installing')}
                    onClick={() => {
                      if (webLocked) {
                        openWindowsOnlyModal(t.settings.appUpdateTitle);
                        return;
                      }
                      void handleCheckUpdates();
                    }}
                    className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs text-[#F4F4F6] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:border-[#FF5500]"
                  >
                    {!webLocked && updateState === 'checking'
                      ? t.settings.appUpdateChecking
                      : !webLocked && updateState === 'installing'
                        ? t.settings.appUpdateInstalling
                        : t.settings.appUpdateCheckButton}
                  </button>
                )}
              </div>
            </div>

            {/* リリースノートがある場合のみ、囲いなし・左縦線インデントで折りたたみ表示 */}
            <AnimatePresence initial={false}>
              {updateState === 'available' && releaseNotesText.length > 0 && (
                <motion.div
                  key="app-update-release-notes-container"
                  initial={{ opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -4 }}
                  transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="pl-4 border-l border-white/[0.1] pt-1 space-y-2.5">
                    <button
                      type="button"
                      data-testid="app-update-release-notes-toggle"
                      aria-expanded={releaseNotesOpen}
                      onClick={() => setReleaseNotesOpen((prev) => !prev)}
                      className="inline-flex items-center gap-2 text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      <span>
                        {releaseNotesOpen
                          ? t.settings.appUpdateReleaseNotesClose
                          : t.settings.appUpdateReleaseNotesOpen}
                      </span>
                      <AccordionChevron open={releaseNotesOpen} />
                    </button>

                    <AnimatePresence initial={false}>
                      {releaseNotesOpen && (
                        <motion.div
                          key="app-update-release-notes-body"
                          data-testid="app-update-release-notes-body"
                          initial={{ opacity: 0, height: 0, y: -4 }}
                          animate={{ opacity: 1, height: 'auto', y: 0 }}
                          exit={{ opacity: 0, height: 0, y: -4 }}
                          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                          className="overflow-hidden"
                        >
                          <div className="pt-0.5 pb-1 text-xs text-[#A1A1AA] leading-relaxed whitespace-pre-line max-w-[65ch]">
                            {releaseNotesText}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 匿名バッテリーデータの提供（デフォルト ON） */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.telemetryOptInTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.telemetryOptIn}
                label={t.settings.telemetryOptInTitle}
              />
            </div>
            <SwitchControl
              checked={telemetryOptInEnabled}
              label={t.settings.telemetryOptInTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() =>
                onUpdateSettings({ telemetryOptIn: !telemetryOptInEnabled })
              }
              testId="telemetry-opt-in-switch"
            />
          </div>

          {/* デバイス情報（展開式アコーディオン・初期折りたたみ） */}
          <div className="py-5" data-testid="settings-device-info-section">
            <div className="flex items-center justify-between gap-6">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-base font-medium text-[#F4F4F6] shrink-0">
                  {t.settings.deviceInfoTitle}
                </span>
                {connectedMouseName && (
                  <span
                    data-testid="device-info-header-model"
                    title={connectedMouseName}
                    className="font-mono text-xs text-[#8E8E96] truncate min-w-0"
                  >
                    {connectedMouseName}
                  </span>
                )}
              </div>

              <button
                type="button"
                data-testid="device-info-accordion-toggle"
                aria-expanded={deviceInfoOpen}
                onClick={() => setDeviceInfoOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span>
                  {deviceInfoOpen ? t.settings.accordionClose : t.settings.accordionOpen}
                </span>
                <AccordionChevron open={deviceInfoOpen} />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {deviceInfoOpen && (
                <motion.div
                  key="device-info-accordion"
                  data-testid="device-info-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    {/* マウス名 */}
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-sm text-[#8E8E96] shrink-0">
                        {t.settings.mouseModelTitle}
                      </span>
                      <span
                        data-testid="device-info-mouse-model"
                        title={connectedMouseName}
                        className="font-mono text-sm text-[#F4F4F6] text-right truncate min-w-0"
                      >
                        {connectedMouseName}
                      </span>
                    </div>

                    {/* マウス本体 FW + 有線接続ステータス */}
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm text-[#8E8E96]">
                          {t.settings.mouseFwTitle}
                        </span>
                        {isTauri ? (
                          <span
                            className={`text-[11px] font-mono px-2 py-0.5 border select-none cursor-default ${
                              telemetry.wiredConnected
                                ? 'border-white/20 text-[#F4F4F6]'
                                : 'border-[#FF5500]/60 text-[#FF5500]'
                            }`}
                          >
                            {telemetry.wiredConnected
                              ? t.settings.wiredConnected
                              : t.settings.wiredDisconnected}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTelemetryHardware({
                                wiredConnected: !telemetry.wiredConnected,
                              })
                            }
                            title={t.settings.simulateWiredTitle}
                            className={`text-[11px] font-mono px-2 py-0.5 border transition-colors cursor-pointer ${
                              telemetry.wiredConnected
                                ? 'border-white/20 text-[#F4F4F6] hover:border-[#FF5500]'
                                : 'border-[#FF5500]/60 text-[#FF5500]'
                            }`}
                          >
                            {telemetry.wiredConnected
                              ? t.settings.wiredConnected
                              : t.settings.wiredDisconnected}
                          </button>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-sm text-[#F4F4F6]">
                        {settings.mouseFwVersion}
                      </span>
                    </div>

                    {/* 2.4GHz ドングル FW + 2.4GHz レシーバー接続ステータス */}
                    <div className="pt-2.5 pb-1 flex items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm text-[#8E8E96]">
                          {t.settings.dongleFwTitle}
                        </span>
                        {isTauri ? (
                          <span
                            className={`text-[11px] font-mono px-2 py-0.5 border select-none cursor-default ${
                              telemetry.dongleConnected
                                ? 'border-white/20 text-[#F4F4F6]'
                                : 'border-[#FF5500]/60 text-[#FF5500]'
                            }`}
                          >
                            {telemetry.dongleConnected
                              ? t.settings.dongleConnected
                              : t.settings.dongleDisconnected}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTelemetryHardware({
                                dongleConnected: !telemetry.dongleConnected,
                              })
                            }
                            title={t.settings.simulateDongleTitle}
                            className={`text-[11px] font-mono px-2 py-0.5 border transition-colors cursor-pointer ${
                              telemetry.dongleConnected
                                ? 'border-white/20 text-[#F4F4F6] hover:border-[#FF5500]'
                                : 'border-[#FF5500]/60 text-[#FF5500]'
                            }`}
                          >
                            {telemetry.dongleConnected
                              ? t.settings.dongleConnected
                              : t.settings.dongleDisconnected}
                          </button>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-sm text-[#F4F4F6]">
                        {settings.dongleFwVersion}
                      </span>
                    </div>

                    {/* Bluetooth 接続ステータス（Bluetooth 対応または接続時のみ表示） */}
                    {(telemetry.bluetoothConnected || deviceSpec?.supportsBluetooth) && (
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <span className="text-sm text-[#8E8E96]">Bluetooth</span>
                        <span
                          className={`text-[11px] font-mono px-2 py-0.5 border select-none cursor-default ${
                            telemetry.bluetoothConnected
                              ? 'border-white/20 text-[#F4F4F6]'
                              : 'border-white/[0.1] text-[#8E8E96]'
                          }`}
                        >
                          {telemetry.bluetoothConnected
                            ? t.settings.bluetoothConnected
                            : t.settings.bluetoothDisconnected}
                        </span>
                      </div>
                    )}

                    {/* 詳細ハードウェアスペック（存在するフィールドのみ汎用描画） */}
                    {deviceSpec && (
                      <div className="pt-4 pb-1 space-y-2.5">
                        <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#8E8E96]">
                          {t.settings.hardwareSpecsTitle}
                        </div>
                        <HardwareSpecsList
                          spec={deviceSpec}
                          editionLabel={telemetry.editionLabel}
                          compact
                        />
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* コレクションに戻る（旧・マウス接続の解除を置換） */}
          {typeof handleBackToCollection === 'function' && (
            <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-base font-medium text-[#F4F4F6]">
                  {t.settings.backToCollectionTitle}
                </div>
                <p className="mt-1 text-xs text-[#8E8E96] max-w-[56ch] leading-relaxed">
                  {t.settings.backToCollectionDesc}
                </p>
              </div>
              <button
                type="button"
                data-testid="settings-back-to-collection-btn"
                onClick={handleBackToCollection}
                className="w-[156px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs text-[#F4F4F6] transition-[border-color,color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                {t.settings.backToCollectionButton}
              </button>
            </div>
          )}

          {/* サポート・お問い合わせ（展開式アコーディオン・初期折りたたみ） */}
          <div className="py-5" data-testid="settings-support-section">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.supportTitle}
              </span>

              <button
                type="button"
                data-testid="support-accordion-toggle"
                aria-expanded={supportOpen}
                onClick={() => setSupportOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span>
                  {supportOpen ? t.settings.accordionClose : t.settings.accordionOpen}
                </span>
                <AccordionChevron open={supportOpen} />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {supportOpen && (
                <motion.div
                  key="support-accordion"
                  data-testid="support-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    {/* 説明文 + 診断情報をコピー */}
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <p className="text-xs text-[#8E8E96] max-w-[56ch] leading-relaxed">
                        {t.settings.supportDesc}
                      </p>

                      <button
                        type="button"
                        data-testid="settings-copy-diagnostics-btn"
                        onClick={() => void handleCopyDiagnostics()}
                        className={`min-w-[144px] px-3 py-2 border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] shrink-0 cursor-pointer focus-visible:outline-none ${
                          copiedDiagnostics
                            ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#4ADE80]'
                            : 'border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] text-[#F4F4F6]'
                        }`}
                      >
                        {copiedDiagnostics ? (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path
                              d="M2.5 7.2L5.6 10.3L11.5 3.8"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="square"
                            />
                          </svg>
                        ) : (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0 opacity-75"
                          >
                            <rect
                              x="5.5"
                              y="5.5"
                              width="8"
                              height="8"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                            <path
                              d="M10.5 5.5V2.5H2.5V10.5H5.5"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                          </svg>
                        )}
                        <span>
                          {copiedDiagnostics
                            ? t.settings.supportCopied
                            : t.settings.supportCopyDiagnostics}
                        </span>
                      </button>
                    </div>

                    {/* X (Twitter) */}
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-sm text-[#8E8E96]">{t.settings.supportXLabel}</span>
                      <a
                        href={DEVELOPER_X_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        <span>{DEVELOPER_X_HANDLE}</span>
                        <svg
                          width="11"
                          height="11"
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

                    {/* Discord */}
                    <div className="pt-2.5 pb-1 flex items-center justify-between gap-4">
                      <span className="text-sm text-[#8E8E96]">
                        {t.settings.supportDiscordLabel}
                      </span>
                      <div className="inline-flex items-center gap-2.5">
                        <span className="text-xs font-mono text-[#F4F4F6]">
                          {DEVELOPER_DISCORD_ID}
                        </span>
                        <button
                          type="button"
                          data-testid="settings-copy-discord-btn"
                          aria-label={t.settings.supportCopyDiscordAria}
                          onClick={() => void handleCopyDiscord()}
                          className={`px-2 py-0.5 border text-[11px] font-mono transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.96] cursor-pointer focus-visible:outline-none ${
                            copiedDiscord
                              ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10'
                              : 'border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
                          }`}
                        >
                          {copiedDiscord ? t.settings.supportCopied : t.settings.supportCopyBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* メンテナンス（展開式アコーディオン・初期折りたたみ） */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.maintenanceTitle}
              </span>

              <button
                type="button"
                data-testid="maintenance-accordion-toggle"
                aria-expanded={maintenanceOpen}
                onClick={() => setMaintenanceOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span>
                  {maintenanceOpen ? t.settings.accordionClose : t.settings.accordionOpen}
                </span>
                <AccordionChevron open={maintenanceOpen} />
              </button>
            </div>

            <AnimatePresence initial={false}>
              {maintenanceOpen && (
                <motion.div
                  key="maintenance-accordion"
                  data-testid="maintenance-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    {/* SOH 学習データのリセット */}
                    <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#F4F4F6]">
                            {t.settings.sohResetTitle}
                          </span>
                          <HelpTooltip
                            text={t.settings.help.sohReset}
                            label={t.settings.sohResetTitle}
                          />
                        </div>
                        {sohResetStep === 'done' && (
                          <p className="text-xs font-mono text-[#8E8E96] mt-1.5">
                            {t.settings.sohResetDone}
                          </p>
                        )}
                        {sohResetStep === 'error' && (
                          <p className="text-xs font-mono text-[#EF4444] mt-1.5">
                            {t.settings.sohResetError}
                          </p>
                        )}
                      </div>

                      {sohResetStep === 'confirm' ? (
                        <div className="flex items-center gap-2 text-xs font-mono shrink-0">
                          <span className="text-[#8E8E96]">{t.settings.sohResetConfirmPrompt}</span>
                          <button
                            type="button"
                            onClick={() => void handleResetSohLearning()}
                            className="px-2.5 py-1.5 border border-white/15 hover:border-white/30 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                          >
                            {t.common.execute}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSohResetStep('idle')}
                            className="px-2.5 py-1.5 border border-white/10 hover:border-white/25 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                          >
                            {t.common.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={sohResetStep === 'resetting'}
                          onClick={() => setSohResetStep('confirm')}
                          className="w-[144px] py-2 text-center border border-white/15 hover:border-white/35 hover:text-[#F4F4F6] active:scale-[0.98] text-xs text-[#8E8E96] transition-[border-color,color,transform] duration-150 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {sohResetStep === 'resetting'
                            ? t.settings.sohResetting
                            : t.settings.sohResetButton}
                        </button>
                      )}
                    </div>

                    {/* 工場出荷時リセット */}
                    <div className="pt-3.5 pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#F4F4F6]">
                          {t.settings.factoryResetTitle}
                        </span>
                        <HelpTooltip
                          text={t.settings.help.factoryReset}
                          label={t.settings.factoryResetTitle}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowResetModal(true)}
                        className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs text-[#8E8E96] transition-[border-color,color,transform] duration-150 shrink-0 cursor-pointer"
                      >
                        {t.settings.factoryResetButton}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* ファクトリーリセット確認モーダル */}
      <AnimatePresence>
        {showResetModal && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="w-full max-w-md bg-[#161619] border border-white/15 p-8 space-y-6"
            >
              <div className="space-y-2">
                <div className="text-xs font-mono text-[#FF5500]">
                  {t.settings.resetDialog.kicker}
                </div>
                <h3 id="reset-dialog-title" className="text-lg font-semibold text-[#F4F4F6]">
                  {t.settings.resetDialog.title}
                </h3>
                <p className="text-xs text-[#8E8E96] leading-relaxed">
                  {t.settings.resetDialog.body}
                </p>
              </div>

              <div className="flex items-center justify-end gap-6 pt-4 border-t border-white/[0.08] text-xs">
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="py-2 px-3 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="py-2 px-5 bg-[#FF5500] text-[#111113] font-semibold hover:bg-[#FF6B22] active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                >
                  {t.settings.resetDialog.confirm}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Windows アプリ版限定機能 ミニモーダル（Web ライブデモ時のみ表示） */}
      <AnimatePresence>
        {webLocked && lockedFeatureName && (
          <motion.div
            key="windows-only-feature-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="windows-only-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={() => setLockedFeatureName(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6"
          >
            <motion.div
              data-testid="windows-only-feature-modal"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] bg-[#18181B] border border-white/[0.1] shadow-2xl overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
              <div className="p-6 space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#FF5500]">
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0"
                      >
                        <rect
                          x="2.5"
                          y="5.5"
                          width="7"
                          height="5"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M4 5.5V4a2 2 0 1 1 4 0v1.5"
                          stroke="currentColor"
                          strokeWidth="1.2"
                        />
                      </svg>
                      <span>{t.webDemoLock.modalKicker}</span>
                    </div>
                    <h3
                      id="windows-only-dialog-title"
                      className="text-base font-bold tracking-[-0.015em] text-[#F4F4F6]"
                    >
                      {lockedFeatureName}
                    </h3>
                  </div>

                  <button
                    type="button"
                    aria-label={t.common.close}
                    onClick={() => setLockedFeatureName(null)}
                    className="w-7 h-7 flex items-center justify-center text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 focus-visible:outline-none"
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path
                        d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="square"
                      />
                    </svg>
                  </button>
                </div>

                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  {t.webDemoLock.modalDescription}
                </p>

                <div className="flex flex-col gap-2.5 pt-2">
                  <a
                    href="/api/download/latest"
                    data-testid="windows-only-download-cta"
                    className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
                  >
                    <svg
                      width="13"
                      height="13"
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
                    <span>{t.webDemoLock.downloadLatestBtn}</span>
                  </a>

                  {typeof onNavigateDownload === 'function' && (
                    <button
                      type="button"
                      data-testid="windows-only-view-page-btn"
                      onClick={() => {
                        setLockedFeatureName(null);
                        onNavigateDownload();
                      }}
                      className="w-full py-2.5 px-4 border border-white/[0.14] hover:border-white/30 hover:bg-white/[0.04] text-xs font-medium text-[#E4E4E7] hover:text-white active:scale-[0.98] transition-[border-color,background-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                    >
                      {t.webDemoLock.viewDownloadPageBtn}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
