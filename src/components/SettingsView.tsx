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
import {
  APP_VERSION,
  isTauriRuntime,
  isWiredOnlySpec,
  mouseApi,
  resolveDeviceSpec,
} from '../services/mouseApi';
import { useI18n } from '../i18n';
import { buildAppDiagnostics } from '../utils/diagnostics';
import { HelpTooltip } from './HelpTooltip';
import { OverlaySettingsSection } from './OverlaySettingsSection';
import { HardwareSpecsList } from './HardwareSpecsView';
import { useAccount } from '../context/AccountContext';
import { getUserDisplayLabel } from '../services/accountTicketApi';
export type { AppUpdateUiStatus, AppUpdateViewState } from './UpdateConfirmModal';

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
  onDisconnectToGate?: () => void;
  onOpenWelcome?: () => void;
  onOpenGuide?: () => void;
  onOpenContact?: () => void;
  isWebDemo?: boolean;
  hasConnectedDevice?: boolean;
  onNavigateDownload?: () => void;
  onCorrectMouseModel?: () => void;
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
const CONTACT_EMAIL = 'mousedeck.app@gmail.com';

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
    className="shrink-0 flex items-center gap-3 text-xs font-semibold cursor-pointer focus-visible:outline-none"
  >
    <span
      className={`inline-block w-8 text-right ${checked ? 'text-[#FF5500]' : 'text-[#8E8E96]'}`}
    >
      {checked ? onLabel : offLabel}
    </span>
    <span
      className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
        checked ? 'border-[#FF5500] bg-[#FF5500]' : 'border-white/25 bg-white/[0.04]'
      }`}
    >
      <motion.span
        initial={false}
        animate={{
          x: checked ? 21 : 2,
          backgroundColor: checked ? '#FFFFFF' : '#71717A',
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
  onOpenWelcome,
  onOpenGuide,
  onOpenContact,
  isWebDemo = false,
  hasConnectedDevice = true,
  onNavigateDownload,
  onCorrectMouseModel,
}) => {
  const { lang, setLang, t } = useI18n();
  const { user: accountUser, openAuthModal, openSettingsModal, openTicketsView } = useAccount();
  const isTauri = isTauriRuntime();
  const supportDesktopNotifyEnabled = settings.supportDesktopNotify !== false;
  const webLocked = isWebDemo && !isTauri;

  // Unified expandable accordions — all collapsed by default
  const [autoStartOpen, setAutoStartOpen] = useState<boolean>(false);
  const [taskbarOpen, setTaskbarOpen] = useState<boolean>(false);
  const [batteryNotifyOpen, setBatteryNotifyOpen] = useState<boolean>(false);
  const [deviceInfoOpen, setDeviceInfoOpen] = useState<boolean>(false);
  const [supportOpen, setSupportOpen] = useState<boolean>(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState<boolean>(false);

  // Taskbar Display Master switch remembers previous 4-item selection when toggled OFF -> ON
  const lastTaskbarSnapshotRef = useRef<TaskbarSnapshot>({
    trayBatteryIcon: settings.trayBatteryIcon,
    taskbarShowBattery: settings.taskbarShowBattery,
    taskbarShowDpi: settings.taskbarShowDpi,
    taskbarShowPolling: settings.taskbarShowPolling,
  });

  // Maintenance modals & inline confirmation
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [showUninstallModal, setShowUninstallModal] = useState<boolean>(false);
  const [uninstallRemoveSettings, setUninstallRemoveSettings] = useState<boolean>(false);
  const [uninstallRemoveBatteryLogs, setUninstallRemoveBatteryLogs] = useState<boolean>(false);
  const [isUninstalling, setIsUninstalling] = useState<boolean>(false);
  const [lockedFeatureName, setLockedFeatureName] = useState<string | null>(null);

  useEffect(() => {
    if (!showUninstallModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUninstalling) {
        setShowUninstallModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showUninstallModal, isUninstalling]);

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
        className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-white/[0.12] bg-white/[0.04] text-[11px] font-medium tracking-wide text-[#A1A1AA] shrink-0 select-none"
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
    const diagnostics = buildAppDiagnostics(telemetry, settings);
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

  const resolvedSpec = resolveDeviceSpec(telemetry, deviceSpec);
  const wiredOnly = isWiredOnlySpec(resolvedSpec);

  const taskbarItemsState: TaskbarSnapshot = {
    trayBatteryIcon: wiredOnly ? false : Boolean(settings.trayBatteryIcon),
    taskbarShowBattery: wiredOnly ? false : Boolean(settings.taskbarShowBattery),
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

  const handleConfirmReset = async () => {
    await onFactoryReset();
    setShowResetModal(false);
  };

  const handleOpenUninstall = () => {
    const label = lang === 'ja' ? 'アプリのアンインストール' : 'Uninstall App';
    if (webLocked) {
      openWindowsOnlyModal(label);
      return;
    }
    setUninstallRemoveSettings(false);
    setUninstallRemoveBatteryLogs(false);
    setShowUninstallModal(true);
  };

  const handleConfirmUninstall = async () => {
    if (isUninstalling) return;
    setIsUninstalling(true);
    try {
      await mouseApi.uninstallApp({
        removeSettings: uninstallRemoveSettings,
        removeBatteryLogs: uninstallRemoveBatteryLogs,
      });
      if (supportMountedRef.current) {
        setShowUninstallModal(false);
      }
    } catch {
      // Allow user to retry or dismiss if backend command is unavailable
    } finally {
      if (supportMountedRef.current) {
        setIsUninstalling(false);
      }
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
  const collectionGrayOfflineEnabled = Boolean(settings.collectionGrayOffline);
  const collectionHideOfflineEnabled = settings.collectionHideOffline === true;
  const collectionGalleryModeEnabled = settings.collectionGalleryMode === true;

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
                    <span className="font-medium text-[#A1A1AA]">{autoStartModeSummary}</span>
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
                    <span className="font-medium tabular-nums text-[#A1A1AA]">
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
                    {/* トレイ残量アイコン（有線専用モデルでは非表示） */}
                    {!wiredOnly && (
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
                    )}

                    {/* バッテリー残量（有線専用では除外） / DPI / ポーリングレート */}
                    {(wiredOnly
                      ? (['taskbarShowDpi', 'taskbarShowPolling'] as const)
                      : (['taskbarShowBattery', 'taskbarShowDpi', 'taskbarShowPolling'] as const)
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
          {/* バッテリー通知（有線専用モデルでは非表示） */}
          {!wiredOnly && (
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
                <span className="font-medium tabular-nums text-[#A1A1AA]">{batteryNotifySummary}</span>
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
                                <div className="text-xs font-medium text-[#A1A1AA]">
                                  {t.settings.lowBatteryThresholdLabel}
                                </div>
                                <div className="inline-block min-w-[4ch] tabular-nums text-2xl font-semibold text-[#F4F4F6]">
                                  {clampedLowThreshold}%
                                </div>
                              </div>

                              <div className="flex-1 max-w-xl flex items-center gap-3 tabular-nums text-xs font-medium text-[#A1A1AA]">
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
                                  <div className="text-xs font-medium text-[#A1A1AA]">
                                    {t.settings.chargeTargetValueLabel}
                                  </div>
                                  <div className="inline-block min-w-[4ch] tabular-nums text-2xl font-semibold text-[#F4F4F6]">
                                    {clampedChargeTarget}%
                                  </div>
                                </div>

                                <div className="flex-1 max-w-xl flex items-center gap-3 tabular-nums text-xs font-medium text-[#A1A1AA]">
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

                              <div className="flex flex-wrap items-center gap-2 tabular-nums font-semibold text-xs">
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
          )}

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

          {/* サポート・個別通知のデスクトップ通知 */}
          <div className="py-5 flex items-center justify-between gap-8" data-testid="settings-support-desktop-notify-row">
            <div className="min-w-0">
              <div className="text-base font-medium text-[#F4F4F6]">
                {lang === 'ja'
                  ? 'サポート・個別通知のデスクトップ通知'
                  : 'Support & Personal Desktop Notifications'}
              </div>
              <p className="mt-0.5 text-xs text-[#8E8E96]">
                {lang === 'ja'
                  ? 'チケットへの返信や運営からの個別通知をデスクトップでお知らせします。'
                  : 'Show desktop alerts for support ticket replies and direct notices.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={supportDesktopNotifyEnabled}
              data-testid="support-desktop-notify-switch"
              aria-label={
                lang === 'ja'
                  ? 'サポート・個別通知のデスクトップ通知'
                  : 'Support & Personal Desktop Notifications'
              }
              onClick={() =>
                onUpdateSettings({ supportDesktopNotify: !supportDesktopNotifyEnabled })
              }
              className={`relative inline-flex items-center w-10 h-5 rounded-full transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                supportDesktopNotifyEnabled ? 'bg-[#FF5500]' : 'bg-white/[0.16]'
              }`}
            >
              <span
                className={`inline-block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                  supportDesktopNotifyEnabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* 4. コレクション・起動 (Collection & Startup) */}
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

          {/* 閲覧モード */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.collectionGalleryModeTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.collectionGalleryMode}
                label={t.settings.collectionGalleryModeTitle}
              />
            </div>
            <SwitchControl
              checked={collectionGalleryModeEnabled}
              label={t.settings.collectionGalleryModeTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() =>
                onUpdateSettings({ collectionGalleryMode: !collectionGalleryModeEnabled })
              }
              testId="collection-gallery-mode-switch"
            />
          </div>
        </div>
      </div>

      {/* 5. システム (System) */}
      <div
        data-testid="settings-section-system"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionSystem}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9">
          <div className="divide-y divide-white/[0.08]">
          {/* MOUSE DECK アカウント */}
          <div className="pt-1 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4" data-testid="settings-account-row">
            <div className="min-w-0">
              <div className="text-base font-medium text-[#F4F4F6]">
                {lang === 'ja' ? 'MOUSE DECK アカウント' : 'MOUSE DECK Account'}
              </div>
              <p className="mt-0.5 text-xs text-[#8E8E96] truncate">
                {accountUser
                  ? `${getUserDisplayLabel(accountUser)} (@${accountUser.userId}) · ${accountUser.email}`
                  : lang === 'ja'
                    ? '未ログイン（ログインするとサポートチケットや個別通知を利用できます）'
                    : 'Not signed in (sign in to use support tickets and personal notices)'}
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0 text-xs font-medium">
              {accountUser ? (
                <>
                  <button
                    type="button"
                    data-testid="settings-open-my-tickets"
                    onClick={() => openTicketsView(null)}
                    className="text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    {lang === 'ja' ? 'マイチケット' : 'My Tickets'}
                  </button>
                  <button
                    type="button"
                    data-testid="settings-open-account-settings"
                    onClick={openSettingsModal}
                    className="text-[#FF5500] hover:text-[#FF7733] font-semibold transition-colors cursor-pointer"
                  >
                    {lang === 'ja' ? 'アカウント設定' : 'Account Settings'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="settings-account-login"
                  onClick={openAuthModal}
                  className="text-[#FF5500] hover:text-[#FF7733] font-semibold transition-colors cursor-pointer"
                >
                  {lang === 'ja' ? 'ログイン' : 'Sign In'}
                </button>
              )}
            </div>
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

          {/* デバイス情報（接続/選択中のマウスがある場合のみ表示） */}
          {hasConnectedDevice && (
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
                    className="text-xs font-medium text-[#A1A1AA] truncate min-w-0"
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
                      <span className="text-sm font-medium text-[#A1A1AA] shrink-0">
                        {t.settings.mouseModelTitle}
                      </span>
                      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 min-w-0">
                        <span
                          data-testid="device-info-mouse-model"
                          title={connectedMouseName}
                          className="text-sm font-semibold text-[#F4F4F6] text-right truncate min-w-0"
                        >
                          {connectedMouseName}
                        </span>
                        {typeof onCorrectMouseModel === 'function' && (
                          <button
                            type="button"
                            data-testid="settings-wrong-mouse-btn"
                            onClick={onCorrectMouseModel}
                            className="text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
                          >
                            {t.collection.dongleCandidate.wrongMouseLink}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* マウス本体 FW + 有線接続ステータス */}
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm font-medium text-[#A1A1AA]">
                          {t.settings.mouseFwTitle}
                        </span>
                        {isTauri ? (
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 border select-none cursor-default ${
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
                            className={`text-[11px] font-medium px-2 py-0.5 border transition-colors cursor-pointer ${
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
                      <span className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                        {settings.mouseFwVersion}
                      </span>
                    </div>

                    {/* 2.4GHz ドングル FW + 2.4GHz レシーバー接続ステータス */}
                    <div className="pt-2.5 pb-1 flex items-center justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm font-medium text-[#A1A1AA]">
                          {t.settings.dongleFwTitle}
                        </span>
                        {isTauri ? (
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 border select-none cursor-default ${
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
                            className={`text-[11px] font-medium px-2 py-0.5 border transition-colors cursor-pointer ${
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
                      <span className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                        {settings.dongleFwVersion}
                      </span>
                    </div>

                    {/* Bluetooth 接続ステータス（Bluetooth 対応または接続時のみ表示） */}
                    {(telemetry.bluetoothConnected || deviceSpec?.supportsBluetooth) && (
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <span className="text-sm font-medium text-[#A1A1AA]">Bluetooth</span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 border select-none cursor-default ${
                            telemetry.bluetoothConnected
                              ? 'border-white/20 text-[#F4F4F6]'
                              : 'border-white/[0.1] text-[#A1A1AA]'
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
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#A1A1AA]">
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
                      <p className="text-xs text-[#8E8E96] max-w-2xl leading-relaxed [word-break:auto-phrase]">
                        {t.settings.supportDesc}
                      </p>

                      <button
                        type="button"
                        data-testid="settings-copy-diagnostics-btn"
                        onClick={() => void handleCopyDiagnostics()}
                        className="min-w-[144px] px-3 py-2 border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] text-[#F4F4F6] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-[border-color,color,transform] duration-150 active:scale-[0.98] shrink-0 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                      >
                        {copiedDiagnostics ? (
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0 text-[#22C55E]"
                          >
                            <path
                              d="M2.5 7.2L5.6 10.3L11.5 3.8"
                              stroke="currentColor"
                              strokeWidth="1.8"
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
                        <span>{t.settings.supportCopyDiagnostics}</span>
                      </button>
                    </div>

                    {/* メールでお問い合わせ（専用フル画面を開く） */}
                    {onOpenContact && (
                      <div
                        data-testid="settings-support-email-row"
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-medium text-[#F4F4F6]">
                            {t.settings.supportEmailLabel}
                          </div>
                          <div className="text-xs font-medium text-[#A1A1AA] truncate">
                            {CONTACT_EMAIL}
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="settings-open-contact-btn"
                          onClick={onOpenContact}
                          className="min-w-[144px] px-3 py-2 border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs font-medium text-[#F4F4F6] inline-flex items-center justify-center gap-1.5 transition-[border-color,color,transform] duration-150 shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                        >
                          <span>{t.settings.supportOpenContactBtn}</span>
                          <svg
                            width="11"
                            height="11"
                            viewBox="0 0 12 12"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path
                              d="M2.5 6H9.5M9.5 6L6.5 3M9.5 6L6.5 9"
                              stroke="currentColor"
                              strokeWidth="1.35"
                              strokeLinecap="square"
                            />
                          </svg>
                        </button>
                      </div>
                    )}

                    {/* バッテリーログ保存先フォルダ変更（有線専用・Webデモ以外） */}
                    {!wiredOnly && !webLocked && (
                      <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <span className="text-sm font-medium text-[#F4F4F6]">
                          {t.settings.supportLogFolderLabel}
                        </span>
                        <button
                          type="button"
                          data-testid="settings-change-log-dir-btn"
                          onClick={() => void mouseApi.selectBmsLogDir()}
                          className="min-w-[144px] px-3 py-2 border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs font-medium text-[#F4F4F6] inline-flex items-center justify-center transition-[border-color,color,transform] duration-150 shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                        >
                          {t.settings.supportLogFolderBtn}
                        </button>
                      </div>
                    )}

                    {/* X (Twitter) */}
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-sm text-[#8E8E96]">{t.settings.supportXLabel}</span>
                      <a
                        href={DEVELOPER_X_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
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
                      <span className="text-sm text-[#A1A1AA]">
                        {t.settings.supportDiscordLabel}
                      </span>
                      <div className="inline-flex items-center gap-2.5">
                        <span className="text-xs font-semibold text-[#F4F4F6]">
                          {DEVELOPER_DISCORD_ID}
                        </span>
                        <button
                          type="button"
                          data-testid="settings-copy-discord-btn"
                          aria-label={t.settings.supportCopyDiscordAria}
                          onClick={() => void handleCopyDiscord()}
                          className="inline-flex items-center justify-center p-1 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                        >
                          {copiedDiscord ? (
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 14 14"
                              fill="none"
                              aria-hidden="true"
                              className="shrink-0 text-[#22C55E]"
                            >
                              <path
                                d="M2.5 7.2L5.6 10.3L11.5 3.8"
                                stroke="currentColor"
                                strokeWidth="1.8"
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
                              className="shrink-0"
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
                    {/* 工場出荷時リセット（マウス選択・接続時のみ） */}
                    {hasConnectedDevice && (
                      <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                    )}

                    {/* アプリのアンインストール */}
                    <div
                      data-testid="settings-uninstall-row"
                      className={
                        hasConnectedDevice
                          ? 'pt-3 pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4'
                          : 'py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4'
                      }
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#F4F4F6]">
                          {lang === 'ja' ? 'アプリのアンインストール' : 'Uninstall App'}
                        </span>
                        {renderWindowsLockBadge()}
                      </div>
                      <button
                        type="button"
                        data-testid="settings-uninstall-btn"
                        onClick={handleOpenUninstall}
                        className="w-[144px] py-2 text-center border border-white/25 hover:border-[#EF4444]/80 hover:text-[#F87171] active:scale-[0.98] text-xs text-[#8E8E96] transition-[border-color,color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:border-[#EF4444]"
                      >
                        {lang === 'ja' ? 'アンインストール' : 'Uninstall'}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          </div>
          <div
            data-testid="settings-version-footer"
            className="pt-3 flex justify-end select-none"
          >
            <span className="tabular-nums text-[11px] font-medium text-[#8E8E96]">
              MOUSE DECK v{APP_VERSION.replace(/^v/i, '')}
            </span>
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
                <div className="text-xs font-semibold text-[#FF5500]">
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

      {/* アプリのアンインストール確認モーダル */}
      <AnimatePresence>
        {showUninstallModal && (
          <motion.div
            key="uninstall-app-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="uninstall-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => !isUninstalling && setShowUninstallModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="uninstall-app-modal"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[460px] bg-[#18181B] shadow-2xl p-6 sm:p-7 space-y-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <h3
                    id="uninstall-dialog-title"
                    className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6] break-keep [word-break:auto-phrase]"
                  >
                    {lang === 'ja'
                      ? 'MOUSE DECK をアンインストールしますか？'
                      : 'Uninstall MOUSE DECK?'}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                    {lang === 'ja'
                      ? 'アプリ本体と自動起動の登録を削除します。保存データもあわせて消去する場合は以下を選択してください。'
                      : 'This removes the app and its startup entry. Choose any saved data below if you also want to delete it.'}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label={t.common.close}
                  disabled={isUninstalling}
                  onClick={() => setShowUninstallModal(false)}
                  className="w-7 h-7 flex items-center justify-center text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 disabled:opacity-40 focus-visible:outline-none"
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

              <div className="space-y-4 pt-1">
                <label className="flex items-start gap-3 cursor-pointer group select-none">
                  <input
                    type="checkbox"
                    data-testid="uninstall-remove-settings-checkbox"
                    checked={uninstallRemoveSettings}
                    disabled={isUninstalling}
                    onChange={(e) => setUninstallRemoveSettings(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#EF4444] cursor-pointer shrink-0"
                  />
                  <span className="space-y-0.5 min-w-0">
                    <span className="block text-xs sm:text-[13px] font-medium text-[#E4E4E7] group-hover:text-white transition-colors [word-break:auto-phrase]">
                      {lang === 'ja'
                        ? 'アプリやマウスの設定・コレクションデータも削除する'
                        : 'Also delete app settings, mouse configs & collection data'}
                    </span>
                    <span className="block text-[11px] text-[#8E8E96] leading-relaxed [word-break:auto-phrase]">
                      {lang === 'ja'
                        ? '登録マウス一覧・マクロ・自動起動などの保存設定を消去します'
                        : 'Clears your registered mice, macros, startup settings, and preferences.'}
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer group select-none">
                  <input
                    type="checkbox"
                    data-testid="uninstall-remove-battery-logs-checkbox"
                    checked={uninstallRemoveBatteryLogs}
                    disabled={isUninstalling}
                    onChange={(e) => setUninstallRemoveBatteryLogs(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#EF4444] cursor-pointer shrink-0"
                  />
                  <span className="space-y-0.5 min-w-0">
                    <span className="block text-xs sm:text-[13px] font-medium text-[#E4E4E7] group-hover:text-white transition-colors [word-break:auto-phrase]">
                      {lang === 'ja'
                        ? 'バッテリー学習のログも削除する'
                        : 'Also delete battery learning logs'}
                    </span>
                    <span className="block text-[11px] text-[#8E8E96] leading-relaxed [word-break:auto-phrase]">
                      {lang === 'ja'
                        ? 'これまでのバッテリー残量・充電時間の学習履歴とCSVログを消去します'
                        : 'Clears battery discharge/charge learning history and CSV logs.'}
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-5 pt-4 border-t border-white/[0.08] text-xs">
                <button
                  type="button"
                  data-testid="uninstall-cancel-btn"
                  disabled={isUninstalling}
                  onClick={() => setShowUninstallModal(false)}
                  className="py-2 px-2 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  data-testid="uninstall-confirm-btn"
                  disabled={isUninstalling}
                  onClick={() => void handleConfirmUninstall()}
                  className="py-2 px-5 bg-[#DC2626] hover:bg-[#EF4444] text-white font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60 focus-visible:outline-none"
                >
                  {isUninstalling
                    ? lang === 'ja'
                      ? 'アンインストール中...'
                      : 'Uninstalling...'
                    : lang === 'ja'
                      ? 'アンインストールする'
                      : 'Uninstall'}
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
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FF5500]">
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
