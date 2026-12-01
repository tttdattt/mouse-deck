import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DeviceSettings, MouseTelemetry, ProfileConfig, ProfileId } from '../types/mouse';
import {
  APP_VERSION,
  applyPerformanceInterlock,
  isTauriRuntime,
  mouseApi,
} from '../services/mouseApi';
import { useI18n } from '../i18n';
import { HelpTooltip } from './HelpTooltip';
import { OverlaySettingsSection } from './OverlaySettingsSection';

interface SettingsViewProps {
  settings: DeviceSettings;
  telemetry: MouseTelemetry;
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
  onOpenWelcome?: () => void;
  onOpenGuide?: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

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

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  telemetry,
  profile,
  activeProfileId,
  onUpdateProfile,
  onUpdateSettings,
  onUpdateTelemetryHardware,
  onFactoryReset,
  onOpenWelcome,
  onOpenGuide,
}) => {
  const { lang, setLang, t } = useI18n();
  const isTauri = isTauriRuntime();

  // Taskbar Settings accordion: collapsed by default
  const [taskbarOpen, setTaskbarOpen] = useState<boolean>(false);

  // App updater local UI state
  const [updateState, setUpdateState] = useState<
    'idle' | 'checking' | 'up-to-date' | 'available' | 'installing' | 'done' | 'error'
  >('idle');
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);

  const [pairingState, setPairingState] = useState<'idle' | 'searching' | 'paired'>('idle');
  const [pairedDongleId, setPairedDongleId] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [sohResetStep, setSohResetStep] = useState<
    'idle' | 'confirm' | 'resetting' | 'done' | 'error'
  >('idle');
  const [localQuickMode, setLocalQuickMode] = useState<'off' | 'hyper' | '20k'>('off');

  const currentQuickMode: 'off' | 'hyper' | '20k' = profile
    ? profile.performance.hyperMode && profile.performance.fps20k
      ? '20k'
      : profile.performance.hyperMode
        ? 'hyper'
        : 'off'
    : localQuickMode;

  const quickModeLabel = t.settings.quickModeLabels[currentQuickMode];

  const handleCycleQuickMode = () => {
    if (profile && onUpdateProfile) {
      onUpdateProfile((prev) => {
        const isHyper = prev.performance.hyperMode;
        const is20k = prev.performance.fps20k;
        const nextPatch = !isHyper
          ? { hyperMode: true, fps20k: false }
          : !is20k
            ? { hyperMode: true, fps20k: true }
            : { hyperMode: false, fps20k: false };
        return {
          ...prev,
          performance: applyPerformanceInterlock(prev.performance, nextPatch),
        };
      });
    } else {
      setLocalQuickMode((prev) =>
        prev === 'off' ? 'hyper' : prev === 'hyper' ? '20k' : 'off'
      );
    }
  };

  const handleCheckUpdates = async () => {
    setUpdateState('checking');
    try {
      const info = await mouseApi.checkAppUpdate();
      if (info.available) {
        setAvailableVersion(info.latestVersion);
        setUpdateState('available');
      } else {
        setAvailableVersion(null);
        setUpdateState('up-to-date');
      }
    } catch {
      setUpdateState('error');
    }
  };

  const handleInstallUpdate = async () => {
    setUpdateState('installing');
    try {
      const res = await mouseApi.installAppUpdate();
      setUpdateState(res.ok ? 'done' : 'error');
    } catch {
      setUpdateState('error');
    }
  };

  const handleStartPairing = async () => {
    if (isTauri) return;
    setPairingState('searching');
    setPairedDongleId(null);
    try {
      const res = await mouseApi.startDonglePairing();
      if (res.paired) {
        setPairingState('paired');
        setPairedDongleId(res.dongleId);
        onUpdateTelemetryHardware({ dongleConnected: true });
      } else {
        setPairingState('idle');
      }
    } catch {
      setPairingState('idle');
    }
  };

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

  const taskbarEnabledCount = [
    settings.taskbarShowBattery,
    settings.taskbarShowDpi,
    settings.taskbarShowPolling,
  ].filter(Boolean).length;

  const updateNotifyEnabled = settings.updateNotify !== false;
  const clampedLowThreshold = Math.min(99, Math.max(1, Math.round(settings.lowBatteryThreshold)));
  const clampedChargeTarget = Math.min(99, Math.max(50, Math.round(settings.chargeTargetPct ?? 80)));

  return (
    <section className="py-10 xl:py-12 space-y-12 xl:space-y-14">
      {/* セクション1：一般 ＆ アプリ */}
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

          {/* ユーザーガイド ＆ クイックガイド */}
          {(onOpenGuide || onOpenWelcome) && (
            <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.userGuideTitle}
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

          {/* アプリのアップデート（確認・更新・通知ON/OFF） */}
          <div className="py-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <span className="text-base font-medium text-[#F4F4F6]">
                    {t.settings.appUpdateTitle}
                  </span>
                  <span className="font-mono tabular-nums text-xs text-[#8E8E96]">
                    {t.settings.appUpdateVersion(APP_VERSION)}
                  </span>
                </div>
                <AnimatePresence initial={false}>
                  {updateState !== 'idle' && updateState !== 'checking' && (
                    <motion.p
                      key={updateState}
                      initial={{ opacity: 0, y: -3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      className={`text-xs font-mono ${
                        updateState === 'available' || updateState === 'done'
                          ? 'text-[#FF5500]'
                          : updateState === 'error'
                            ? 'text-[#EF4444]'
                            : 'text-[#8E8E96]'
                      }`}
                    >
                      {updateState === 'up-to-date' && t.settings.appUpdateUpToDate}
                      {updateState === 'available' &&
                        availableVersion &&
                        t.settings.appUpdateAvailable(availableVersion)}
                      {updateState === 'installing' && t.settings.appUpdateInstalling}
                      {updateState === 'done' && t.settings.appUpdateDone}
                      {updateState === 'error' && t.settings.appUpdateError}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {updateState === 'available' ? (
                  <button
                    type="button"
                    onClick={() => void handleInstallUpdate()}
                    className="w-[144px] py-2 text-center bg-[#FF5500] hover:bg-[#FF6B22] active:scale-[0.98] text-xs font-semibold text-[#111113] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                  >
                    {t.settings.appUpdateInstallButton}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={updateState === 'checking' || updateState === 'installing'}
                    onClick={() => void handleCheckUpdates()}
                    className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-xs text-[#F4F4F6] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:border-[#FF5500]"
                  >
                    {updateState === 'checking'
                      ? t.settings.appUpdateChecking
                      : updateState === 'installing'
                        ? t.settings.appUpdateInstalling
                        : t.settings.appUpdateCheckButton}
                  </button>
                )}
              </div>
            </div>

            <div className="pl-4 border-l border-white/[0.1] pt-1 flex items-center justify-between gap-8">
              <span className="text-sm text-[#8E8E96]">{t.settings.appUpdateNotifyTitle}</span>
              <SwitchControl
                checked={updateNotifyEnabled}
                label={t.settings.appUpdateNotifyTitle}
                onLabel={t.common.on}
                offLabel={t.common.off}
                onToggle={() => onUpdateSettings({ updateNotify: !updateNotifyEnabled })}
              />
            </div>
          </div>

          {/* Windows 起動時に自動起動 */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.autoStartTitle}
              </span>
              <SwitchControl
                checked={settings.autoStart}
                label={t.settings.autoStartTitle}
                onLabel={t.common.on}
                offLabel={t.common.off}
                onToggle={() => onUpdateSettings({ autoStart: !settings.autoStart })}
              />
            </div>

            <AnimatePresence initial={false}>
              {settings.autoStart && (
                <motion.div
                  key="auto-start-mode-panel"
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

      {/* セクション2：トレイ ＆ タスクバー・通知 */}
      <div
        data-testid="settings-section-tray"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionTrayAlerts}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* トレイ常駐 */}
          <div className="pt-1 pb-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.trayResidentTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.trayResident}
                label={t.settings.trayResidentTitle}
              />
            </div>
            <SwitchControl
              checked={settings.trayResidentMode}
              label={t.settings.trayResidentTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() =>
                onUpdateSettings({ trayResidentMode: !settings.trayResidentMode })
              }
            />
          </div>

          {/* トレイ残量アイコン */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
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
            />
          </div>

          {/* タスクバー設定（折りたたみアコーディオン・初期状態は折りたたみ） */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <div className="flex items-center gap-2">
                <span className="text-base font-medium text-[#F4F4F6]">
                  {t.settings.taskbarSettingsTitle}
                </span>
                <HelpTooltip
                  text={t.settings.help.taskbarSettings}
                  label={t.settings.taskbarSettingsTitle}
                />
              </div>

              <button
                type="button"
                data-testid="taskbar-accordion-toggle"
                aria-expanded={taskbarOpen}
                onClick={() => setTaskbarOpen((prev) => !prev)}
                className="inline-flex items-center gap-2.5 text-xs font-mono text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="tabular-nums">
                  {taskbarOpen
                    ? t.settings.taskbarCloseLabel
                    : t.settings.taskbarActiveSummary(taskbarEnabledCount)}
                </span>
                <motion.svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                  animate={{ rotate: taskbarOpen ? 180 : 0 }}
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
              </button>
            </div>

            <AnimatePresence initial={false}>
              {taskbarOpen && (
                <motion.div
                  key="taskbar-settings-accordion"
                  data-testid="taskbar-accordion-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] pt-1 pb-1 flex flex-wrap items-center gap-2 font-mono text-xs">
                    <button
                      type="button"
                      onClick={handleCycleQuickMode}
                      title={t.settings.quickModeTitle(quickModeLabel)}
                      className="inline-flex items-center gap-1.5 py-1.5 px-3 border border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10 active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer select-none whitespace-nowrap shrink-0 focus-visible:outline-none"
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0"
                      >
                        <rect
                          x="4"
                          y="1.5"
                          width="8"
                          height="13"
                          rx="4"
                          stroke="currentColor"
                          strokeWidth="1.35"
                        />
                        <line
                          x1="8"
                          y1="4.2"
                          x2="8"
                          y2="6.8"
                          stroke="currentColor"
                          strokeWidth="1.35"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>{t.settings.quickModeChip}</span>
                    </button>

                    {(
                      ['taskbarShowBattery', 'taskbarShowDpi', 'taskbarShowPolling'] as const
                    ).map((chipKey) => {
                      const active = settings[chipKey];
                      return (
                        <button
                          key={chipKey}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onUpdateSettings({ [chipKey]: !active })}
                          className={`py-1.5 px-3 border transition-colors duration-150 cursor-pointer select-none whitespace-nowrap shrink-0 active:scale-[0.97] focus-visible:outline-none ${
                            active
                              ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                              : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/30'
                          }`}
                        >
                          {t.settings.taskbarChips[chipKey]}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ゲーム中 OSD */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.osdTitle}
              </span>
              <HelpTooltip text={t.settings.help.osd} label={t.settings.osdTitle} />
            </div>
            <SwitchControl
              checked={settings.osdEnabled}
              label={t.settings.osdTitle}
              onLabel={t.common.on}
              offLabel={t.common.off}
              onToggle={() => onUpdateSettings({ osdEnabled: !settings.osdEnabled })}
            />
          </div>

          {/* 低バッテリー通知 + 1〜99% しきい値 */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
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
                  <div className="mt-4 pl-4 border-l border-white/[0.1] pt-1 pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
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
          <div className="py-5 flex items-center justify-between gap-8">
            <span className="text-base font-medium text-[#F4F4F6]">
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

          {/* 目標充電までの時間予測 */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <div className="flex items-center gap-2">
                <span className="text-base font-medium text-[#F4F4F6]">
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
                  onUpdateSettings({ chargeTargetEnabled: !settings.chargeTargetEnabled })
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
                  <div className="mt-5 pl-4 border-l border-white/[0.1] pt-2 pb-1 space-y-4">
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
                              chargeTargetPct: Math.min(99, Math.max(50, Number(e.target.value))),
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
      </div>

      {/* セクション3：デスクトップオーバーレイ */}
      {profile && (
        <div
          data-testid="settings-section-overlay"
          className="pt-12 border-t border-white/[0.08]"
        >
          <OverlaySettingsSection
            settings={settings}
            telemetry={telemetry}
            profile={profile}
            activeProfileId={activeProfileId ?? profile.id}
            onUpdateSettings={onUpdateSettings}
          />
        </div>
      )}

      {/* セクション4：デバイス ＆ メンテナンス */}
      <div
        data-testid="settings-section-device"
        className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start"
      >
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionDevice}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* マウスFWバージョン ＆ 有線接続ステータス */}
          <div className="pt-1 pb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-sm text-[#8E8E96]">{t.settings.mouseFwTitle}</span>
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
                    onUpdateTelemetryHardware({ wiredConnected: !telemetry.wiredConnected })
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

          {/* ドングルFWバージョン ＆ 8Kレシーバー接続ステータス */}
          <div className="py-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-sm text-[#8E8E96]">{t.settings.dongleFwTitle}</span>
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
                    onUpdateTelemetryHardware({ dongleConnected: !telemetry.dongleConnected })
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

          {/* ペアリング */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-sm font-medium text-[#F4F4F6]">
                {t.settings.pairingTitle}
              </span>
              <AnimatePresence initial={false}>
                {!isTauri && pairingState === 'paired' && pairedDongleId && (
                  <motion.p
                    key="paired-status"
                    initial={{ opacity: 0, height: 0, y: -4 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="text-xs font-mono tabular-nums text-[#FF5500] mt-1.5 overflow-hidden"
                  >
                    {t.settings.pairingDone(pairedDongleId)}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
            {isTauri ? (
              <button
                type="button"
                disabled
                title={t.settings.pairingUnsupportedTitle}
                className="w-[144px] py-2 text-center border border-white/15 text-xs text-[#8E8E96] shrink-0 opacity-50 cursor-not-allowed"
              >
                {t.common.unsupported}
              </button>
            ) : (
              <button
                type="button"
                disabled={pairingState === 'searching'}
                onClick={handleStartPairing}
                className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] text-xs text-[#F4F4F6] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
              >
                {pairingState === 'searching'
                  ? t.settings.pairingSearching
                  : t.settings.pairingStart}
              </button>
            )}
          </div>

          {/* バッテリー寿命の学習リセット */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                className="w-[144px] py-2 text-center border border-white/15 hover:border-white/35 hover:text-[#F4F4F6] text-xs text-[#8E8E96] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
              >
                {sohResetStep === 'resetting'
                  ? t.settings.sohResetting
                  : t.settings.sohResetButton}
              </button>
            )}
          </div>

          {/* ファクトリーリセット */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
              className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] text-xs text-[#8E8E96] transition-colors shrink-0 cursor-pointer"
            >
              {t.settings.factoryResetButton}
            </button>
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-6"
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
                  className="py-2 px-5 bg-[#FF5500] text-[#111113] font-semibold hover:bg-[#FF6B22] transition-colors cursor-pointer"
                >
                  {t.settings.resetDialog.confirm}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
