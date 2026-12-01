import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DeviceSettings, MouseTelemetry, ProfileConfig, ProfileId } from '../types/mouse';
import { applyPerformanceInterlock, isTauriRuntime, mouseApi } from '../services/mouseApi';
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
  const [pairingState, setPairingState] = useState<'idle' | 'searching' | 'paired'>('idle');
  const [pairedDongleId, setPairedDongleId] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState<boolean>(false);
  const [sohResetStep, setSohResetStep] = useState<
    'idle' | 'confirm' | 'resetting' | 'done' | 'error'
  >('idle');
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<import('../types/mouse').AppUpdateInfo | null>(null);
  const [localQuickMode, setLocalQuickMode] = useState<'off' | 'hyper' | '20k'>('off');

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    try {
      const info = await mouseApi.checkForUpdates();
      setUpdateInfo(info);
    } catch {
      setUpdateInfo({
        currentVersion: 'v1.1.0',
        latestVersion: null,
        updateAvailable: false,
        error: lang === 'ja' ? '確認に失敗しました' : 'Check failed',
      });
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleInstallUpdate = async () => {
    setUpdateInstalling(true);
    try {
      await mouseApi.installAppUpdate();
    } finally {
      setUpdateInstalling(false);
    }
  };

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

  return (
    <section className="py-10 xl:py-12 space-y-14 xl:space-y-16">
      {/* セクション1：システム ＆ トレイ常駐 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionSystem}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* 表示言語 (English / 日本語) */}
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

          {/* アプリのアップデート確認 ＆ 通知 */}
          <div className="py-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-base font-medium text-[#F4F4F6]">
                  {lang === 'ja' ? 'アプリのアップデート' : 'App Updates'}
                </span>
                <p className="mt-1 text-xs font-mono text-[#8E8E96]">
                  {lang === 'ja' ? '現在: ' : 'Current: '}
                  {updateInfo?.currentVersion ?? 'v1.1.0'}
                  {updateInfo && !updateInfo.error && (
                    <span className={updateInfo.updateAvailable ? ' text-[#FF5500] ml-2' : ' text-[#22C55E] ml-2'}>
                      {updateInfo.updateAvailable
                        ? lang === 'ja'
                          ? `最新 ${updateInfo.latestVersion} が利用可能`
                          : `Update available: ${updateInfo.latestVersion}`
                        : lang === 'ja'
                          ? '最新バージョンです'
                          : 'Up to date'}
                    </span>
                  )}
                  {updateInfo?.error && (
                    <span className="text-[#EF4444] ml-2">{updateInfo.error}</span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={updateChecking}
                  onClick={() => void handleCheckUpdates()}
                  className="px-3.5 py-2 text-center border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] disabled:opacity-50 text-xs text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {updateChecking
                    ? lang === 'ja'
                      ? '確認中...'
                      : 'Checking...'
                    : lang === 'ja'
                      ? '最新バージョンを確認'
                      : 'Check for Updates'}
                </button>
                {updateInfo?.updateAvailable && (
                  <button
                    type="button"
                    disabled={updateInstalling}
                    onClick={() => void handleInstallUpdate()}
                    className="px-3.5 py-2 text-center border border-[#FF5500] bg-[#FF5500]/15 hover:bg-[#FF5500] hover:text-[#111113] disabled:opacity-50 text-xs font-medium text-[#FF5500] transition-colors cursor-pointer"
                  >
                    {updateInstalling
                      ? lang === 'ja'
                        ? '更新中...'
                        : 'Updating...'
                      : lang === 'ja'
                        ? '今すぐ更新'
                        : 'Update Now'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-8 pt-1">
              <span className="text-sm text-[#A1A1AA]">
                {lang === 'ja'
                  ? '最新バージョンが公開されたら通知する'
                  : 'Notify when a new version is available'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.updateNotifyEnabled !== false}
                onClick={() =>
                  onUpdateSettings({
                    updateNotifyEnabled: !(settings.updateNotifyEnabled !== false),
                  })
                }
                className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`inline-block w-8 text-right ${
                    settings.updateNotifyEnabled !== false ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                  }`}
                >
                  {settings.updateNotifyEnabled !== false ? t.common.on : t.common.off}
                </span>
                <span
                  className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                    settings.updateNotifyEnabled !== false
                      ? 'border-[#FF5500] bg-[#FF5500]/15'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{
                      x: settings.updateNotifyEnabled !== false ? 20 : 3,
                      backgroundColor:
                        settings.updateNotifyEnabled !== false ? '#FF5500' : '#8E8E96',
                    }}
                    transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                    className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                  />
                </span>
              </button>
            </div>
          </div>

          {/* Windows 起動時に自動起動 */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.autoStartTitle}
              </span>
              <button
                type="button"
                role="switch"
                aria-label={t.settings.autoStartTitle}
                aria-checked={settings.autoStart}
                onClick={() => onUpdateSettings({ autoStart: !settings.autoStart })}
                className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`inline-block w-8 text-right ${
                    settings.autoStart ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                  }`}
                >
                  {settings.autoStart ? t.common.on : t.common.off}
                </span>
                <span
                  className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                    settings.autoStart
                      ? 'border-[#FF5500] bg-[#FF5500]/15'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{
                      x: settings.autoStart ? 20 : 3,
                      backgroundColor: settings.autoStart ? '#FF5500' : '#8E8E96',
                    }}
                    transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                    className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                  />
                </span>
              </button>
            </div>

            {/* 自動起動モード切替（2つの排他スイッチ、ON時に連続アニメーションで展開・OFFで収納） */}
            <AnimatePresence initial={false}>
              {settings.autoStart && (
                <motion.div
                  key="auto-start-mode-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.06]">
                    {/* 1) システム裏（トレイ）で起動 */}
                    <div className="py-3 flex items-center justify-between gap-8">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {t.settings.autoStartTrayTitle}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-label={t.settings.autoStartTrayTitle}
                        aria-checked={settings.autoStartMode === 'tray'}
                        onClick={() => {
                          onUpdateSettings({
                            autoStartMode:
                              settings.autoStartMode === 'tray' ? 'normal' : 'tray',
                          });
                        }}
                        className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          className={`inline-block w-8 text-right ${
                            settings.autoStartMode === 'tray' ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                          }`}
                        >
                          {settings.autoStartMode === 'tray' ? t.common.on : t.common.off}
                        </span>
                        <span
                          className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                            settings.autoStartMode === 'tray'
                              ? 'border-[#FF5500] bg-[#FF5500]/15'
                              : 'border-white/25 bg-transparent'
                          }`}
                        >
                          <motion.span
                            initial={false}
                            animate={{
                              x: settings.autoStartMode === 'tray' ? 20 : 3,
                              backgroundColor:
                                settings.autoStartMode === 'tray' ? '#FF5500' : '#8E8E96',
                            }}
                            transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                            className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                          />
                        </span>
                      </button>
                    </div>

                    {/* 2) 最小化した状態で起動 */}
                    <div className="pt-3 pb-1 flex items-center justify-between gap-8">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {t.settings.autoStartMinimizedTitle}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-label={t.settings.autoStartMinimizedTitle}
                        aria-checked={settings.autoStartMode === 'minimized'}
                        onClick={() => {
                          onUpdateSettings({
                            autoStartMode:
                              settings.autoStartMode === 'minimized' ? 'normal' : 'minimized',
                          });
                        }}
                        className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          className={`inline-block w-8 text-right ${
                            settings.autoStartMode === 'minimized'
                              ? 'text-[#FF5500]'
                              : 'text-[#8E8E96]'
                          }`}
                        >
                          {settings.autoStartMode === 'minimized' ? t.common.on : t.common.off}
                        </span>
                        <span
                          className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                            settings.autoStartMode === 'minimized'
                              ? 'border-[#FF5500] bg-[#FF5500]/15'
                              : 'border-white/25 bg-transparent'
                          }`}
                        >
                          <motion.span
                            initial={false}
                            animate={{
                              x: settings.autoStartMode === 'minimized' ? 20 : 3,
                              backgroundColor:
                                settings.autoStartMode === 'minimized' ? '#FF5500' : '#8E8E96',
                            }}
                            transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                            className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* トレイ常駐モード */}
          <div className="py-5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.trayResidentTitle}
              </span>
              <HelpTooltip
                text={t.settings.help.trayResident}
                label={t.settings.trayResidentTitle}
              />
            </div>
            <button
              type="button"
              role="switch"
              aria-label={t.settings.trayResidentTitle}
              aria-checked={settings.trayResidentMode}
              onClick={() => onUpdateSettings({ trayResidentMode: !settings.trayResidentMode })}
              className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
            >
              <span
                className={`inline-block w-8 text-right ${
                  settings.trayResidentMode ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                }`}
              >
                {settings.trayResidentMode ? t.common.on : t.common.off}
              </span>
              <span
                className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                  settings.trayResidentMode
                    ? 'border-[#FF5500] bg-[#FF5500]/15'
                    : 'border-white/25 bg-transparent'
                }`}
              >
                <motion.span
                  initial={false}
                  animate={{
                    x: settings.trayResidentMode ? 20 : 3,
                    backgroundColor: settings.trayResidentMode ? '#FF5500' : '#8E8E96',
                  }}
                  transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                  className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                />
              </span>
            </button>
          </div>

          {/* タスクバー常駐ステータス ＆ クイック操作（ON時に1行の横並びトグルチップを展開） */}
          <div className="py-5">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.settings.taskbarStatusTitle}
              </span>
              <button
                type="button"
                role="switch"
                aria-label={t.settings.taskbarStatusTitle}
                aria-checked={settings.trayBatteryIcon}
                onClick={() => onUpdateSettings({ trayBatteryIcon: !settings.trayBatteryIcon })}
                className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`inline-block w-8 text-right ${
                    settings.trayBatteryIcon ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                  }`}
                >
                  {settings.trayBatteryIcon ? t.common.on : t.common.off}
                </span>
                <span
                  className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                    settings.trayBatteryIcon
                      ? 'border-[#FF5500] bg-[#FF5500]/15'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{
                      x: settings.trayBatteryIcon ? 20 : 3,
                      backgroundColor: settings.trayBatteryIcon ? '#FF5500' : '#8E8E96',
                    }}
                    transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                    className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                  />
                </span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {settings.trayBatteryIcon && (
                <motion.div
                  key="taskbar-display-chips"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pt-4 flex flex-nowrap items-center gap-2 font-mono text-xs overflow-x-auto">
                    {/* 固定表示ボタン：クリックで オフ→競技→20K 切替 */}
                    <button
                      type="button"
                      onClick={handleCycleQuickMode}
                      title={t.settings.quickModeTitle(quickModeLabel)}
                      className="inline-flex items-center gap-1.5 py-1.5 px-2.5 border border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10 transition-colors duration-150 cursor-pointer select-none whitespace-nowrap shrink-0 focus-visible:outline-none"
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
                      [
                        'taskbarShowBattery',
                        'taskbarShowDpi',
                        'taskbarShowPolling',
                        'osdEnabled',
                      ] as const
                    ).map((chipKey) => {
                      const active = settings[chipKey];
                      return (
                        <button
                          key={chipKey}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onUpdateSettings({ [chipKey]: !active })}
                          className={`py-1.5 px-2.5 border transition-colors duration-150 cursor-pointer select-none whitespace-nowrap shrink-0 focus-visible:outline-none ${
                            active
                              ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                              : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6]'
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

          {/* 目標充電残量までの時間予測（ON時に50%〜99%設定パネルを展開） */}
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
              <button
                type="button"
                role="switch"
                aria-label={t.settings.chargeTargetTitle}
                aria-checked={Boolean(settings.chargeTargetEnabled)}
                onClick={() =>
                  onUpdateSettings({ chargeTargetEnabled: !settings.chargeTargetEnabled })
                }
                className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`inline-block w-8 text-right ${
                    settings.chargeTargetEnabled ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                  }`}
                >
                  {settings.chargeTargetEnabled ? t.common.on : t.common.off}
                </span>
                <span
                  className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                    settings.chargeTargetEnabled
                      ? 'border-[#FF5500] bg-[#FF5500]/15'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{
                      x: settings.chargeTargetEnabled ? 20 : 3,
                      backgroundColor: settings.chargeTargetEnabled ? '#FF5500' : '#8E8E96',
                    }}
                    transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                    className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                  />
                </span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {settings.chargeTargetEnabled && (
                <motion.div
                  key="charge-target-pct-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-5 pl-4 border-l border-white/[0.1] pt-2 pb-1 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                      <div className="space-y-1">
                        <div className="text-xs text-[#8E8E96]">
                          {t.settings.chargeTargetValueLabel}
                        </div>
                        <div className="inline-block min-w-[4ch] font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                          {Math.min(99, Math.max(50, Math.round(settings.chargeTargetPct ?? 80)))}%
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
                          value={Math.min(
                            99,
                            Math.max(50, Math.round(settings.chargeTargetPct ?? 80))
                          )}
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
                        const currentTarget = Math.min(
                          99,
                          Math.max(50, Math.round(settings.chargeTargetPct ?? 80))
                        );
                        const isSelected = currentTarget === preset;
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

      {/* セクション2：デスクトップオーバーレイ */}
      {profile && (
        <OverlaySettingsSection
          settings={settings}
          telemetry={telemetry}
          profile={profile}
          activeProfileId={activeProfileId ?? profile.id}
          onUpdateSettings={onUpdateSettings}
        />
      )}

      {/* セクション3：ファームウェア ＆ メンテナンス */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.settings.sectionFirmware}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* マウスFWバージョン ＆ 有線ケーブル接続ステータス */}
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
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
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

          {/* ファクトリーリセット */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-sm font-medium text-[#F4F4F6]">
              {t.settings.factoryResetTitle}
            </span>
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="w-[144px] py-2 text-center border border-white/25 hover:border-[#FF5500] hover:text-[#FF5500] text-xs text-[#8E8E96] transition-colors shrink-0 cursor-pointer"
            >
              {t.settings.factoryResetButton}
            </button>
          </div>

          {/* バッテリー寿命の学習リセット（控えめな保守用項目） */}
          <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-sm font-medium text-[#8E8E96]">
                {t.settings.sohResetTitle}
              </span>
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
                className="w-[144px] py-2 text-center border border-white/10 hover:border-white/25 hover:text-[#F4F4F6] text-xs text-[#8E8E96] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
              >
                {sohResetStep === 'resetting'
                  ? t.settings.sohResetting
                  : t.settings.sohResetButton}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ファクトリーリセット確認モーダル（背景フェード＋本体浮き上がり） */}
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
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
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
