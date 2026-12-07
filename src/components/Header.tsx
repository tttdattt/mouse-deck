import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LayoutGrid } from 'lucide-react';
import { MouseSpec, MouseTelemetry, ProfileId, SaveStatus, TabId } from '../types/mouse';
import { isTauriRuntime, resolveDeviceSpec } from '../services/mouseApi';
import { formatRemainingHours } from '../utils/formatTime';
import { useI18n } from '../i18n';

interface HeaderProps {
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  lowBatteryThreshold: number;
  activeTab: TabId;
  activeProfileId: ProfileId;
  saveStatus: SaveStatus;
  savePulseKey: number;
  onSelectTab: (tab: TabId) => void;
  onSelectProfile: (profileId: ProfileId) => void;
  onReturnToCollection?: () => void;
  onToggleDongleConnected?: () => void;
  onCycleSaveStatusPreview?: () => void;
  hasSettingsUpdateBadge?: boolean;
  isDemoMode?: boolean;
  onExitDemo?: () => void;
  isWebDemo?: boolean;
  onNavigateDownload?: () => void;
}

const TAB_IDS: TabId[] = ['Home', 'Buttons', 'Macro', 'Battery', 'Settings'];

const PROFILES: ProfileId[] = [1, 2, 3];

const SAVE_STATUS_COLORS: Record<SaveStatus, { dotColor: string; ringColor: string }> = {
  saved: {
    dotColor: '#22C55E',
    ringColor: 'rgba(34, 197, 94, 0.75)',
  },
  saving: {
    dotColor: '#EAB308',
    ringColor: 'rgba(234, 179, 8, 0.8)',
  },
  error: {
    dotColor: '#EF4444',
    ringColor: 'rgba(239, 68, 68, 0.8)',
  },
};

export const Header: React.FC<HeaderProps> = ({
  telemetry,
  deviceSpec,
  lowBatteryThreshold,
  activeTab,
  activeProfileId,
  saveStatus,
  savePulseKey,
  onSelectTab,
  onSelectProfile,
  onReturnToCollection,
  onToggleDongleConnected,
  onCycleSaveStatusPreview,
  hasSettingsUpdateBadge = false,
  isDemoMode = false,
  onExitDemo,
  isWebDemo = false,
  onNavigateDownload,
}) => {
  const { lang, t } = useI18n();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const isTauri = isTauriRuntime();
  const spec = resolveDeviceSpec(telemetry, deviceSpec);
  const profileCount = Math.min(3, Math.max(1, spec.profileCount ?? 3));
  const availableProfiles = PROFILES.slice(0, profileCount);

  const statusMeta = {
    ...SAVE_STATUS_COLORS[saveStatus],
    label: t.header.saveStatus[saveStatus],
  };

  const rawDeviceName = telemetry.deviceName?.trim() || '';
  const isDisconnected = !telemetry.dongleConnected && !telemetry.wiredConnected;
  const specFormattedName = (() => {
    const baseName = (spec.displayName || 'MOUSE DECK').trim();
    if (telemetry.connectionMode === '2.4GHz') {
      const receiverSuffix =
        spec.wirelessReceiverLabel ??
        (spec.maxPollingHzWireless >= 8000
          ? '8K RECEIVER'
          : spec.maxPollingHzWireless >= 4000
            ? '4K RECEIVER'
            : '2.4GHz RECEIVER');
      return `${baseName} ${receiverSuffix}`.trim().toUpperCase();
    }
    if (telemetry.connectionMode === 'Wired') {
      return `${baseName}${spec.wiredLabel ? ` ${spec.wiredLabel}` : ' WIRED'}`
        .trim()
        .toUpperCase();
    }
    return baseName.toUpperCase();
  })();

  const hasMismatchedConnectionSuffix =
    (telemetry.connectionMode === 'Wired' && /\breceiver\b/i.test(rawDeviceName)) ||
    (telemetry.connectionMode === '2.4GHz' && /\bwired\b/i.test(rawDeviceName));

  const displayDeviceName = isDisconnected
    ? rawDeviceName.length > 0
      ? rawDeviceName.toUpperCase()
      : 'NO DEVICE CONNECTED'
    : isTauri && rawDeviceName.length > 0 && !hasMismatchedConnectionSuffix
      ? rawDeviceName.toUpperCase()
      : specFormattedName;

  const hasFiniteBattery =
    typeof telemetry.batteryPercent === 'number' && Number.isFinite(telemetry.batteryPercent);
  const clampedBattery = hasFiniteBattery
    ? Math.max(0, Math.min(100, telemetry.batteryPercent))
    : null;
  const virtualOrRawBattery =
    typeof telemetry.virtualBatteryPercent === 'number' &&
    Number.isFinite(telemetry.virtualBatteryPercent)
      ? telemetry.virtualBatteryPercent
      : clampedBattery;
  const rawVirtualBattery =
    virtualOrRawBattery === null
      ? null
      : telemetry.chargeStatus === 'Done' && hasFiniteBattery && telemetry.batteryPercent >= 100
        ? 100
        : telemetry.chargeStatus === 'Finishing'
          ? Math.min(virtualOrRawBattery, 99.9)
          : virtualOrRawBattery;
  const clampedVirtualBattery =
    rawVirtualBattery !== null ? Math.max(0, Math.min(100, rawVirtualBattery)) : 0;
  const isLowBattery =
    clampedBattery !== null && clampedBattery <= lowBatteryThreshold && !telemetry.isCharging;
  const batteryFillColor = telemetry.isCharging
    ? '#22C55E'
    : isLowBattery
      ? '#FF5500'
      : '#F4F4F6';

  const remHours = telemetry.remainingHours;
  const remActive = telemetry.remainingHoursActive;
  const drawMa = telemetry.currentDrawMa;
  const remHoursText =
    typeof remHours === 'number' && Number.isFinite(remHours)
      ? formatRemainingHours(remHours, { spaced: false, lang })
      : t.common.measuring;
  const remActiveText =
    typeof remActive === 'number' && Number.isFinite(remActive)
      ? formatRemainingHours(remActive, { spaced: false, prefix: '~', lang })
      : '--';
  const drawMaText =
    typeof drawMa === 'number' && Number.isFinite(drawMa) ? `${drawMa}mA` : '--';
  const healthPct = telemetry.batteryHealthPct;
  const healthStatus = telemetry.batteryHealthStatus ?? 'Uncalibrated';
  const healthTooltipText =
    typeof healthPct === 'number' &&
    Number.isFinite(healthPct) &&
    healthStatus !== 'Uncalibrated'
      ? `${healthPct.toFixed(1)}%${healthStatus === 'Provisional' ? t.header.battery.provisionalSuffix : ''}`
      : t.common.measuring;
  const batteryRemainingTitle = t.header.battery.tooltipRemaining(
    remHoursText,
    remActiveText,
    drawMaText,
    healthTooltipText
  );

  const canToggleDongle = !isTauri && typeof onToggleDongleConnected === 'function';
  const canCycleSaveStatus = !isTauri && typeof onCycleSaveStatusPreview === 'function';

  useEffect(() => {
    if (profileCount <= 1 && isProfileMenuOpen) {
      setIsProfileMenuOpen(false);
    }
  }, [profileCount, isProfileMenuOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <header className="w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm sticky top-0 z-30">
      {/* 非全画面ウィンドウ（960px〜1200px）でも要素同士が絶対に重ならない flex justify-between レイアウト */}
      <div className="w-full px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1 (左グループ): コレクション復帰・デバイス名・表示専用接続状態・表示専用バッテリータンク＆残量 */}
        <div className="flex items-center gap-3 whitespace-nowrap min-w-0 shrink-0">
          {typeof onReturnToCollection === 'function' && (
            <>
              <button
                type="button"
                data-testid="header-back-to-collection-btn"
                onClick={onReturnToCollection}
                title={t.header.backToCollection}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/[0.12] hover:border-[#FF5500] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0 text-[#FF5500]" strokeWidth={1.75} />
                <span className="hidden sm:inline">{t.header.backToCollection}</span>
              </button>
              <span className="h-4 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />
            </>
          )}

          {canToggleDongle ? (
            <motion.button
              layout="position"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              type="button"
              onClick={onToggleDongleConnected}
              title={`${displayDeviceName} — ${t.header.simulateDongleTitle}`}
              className="text-left text-base lg:text-lg font-bold tracking-tight text-[#F4F4F6] hover:text-white transition-colors duration-150 shrink-0 truncate max-w-[190px] xl:max-w-[270px] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {displayDeviceName}
            </motion.button>
          ) : (
            <motion.span
              layout="position"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              title={displayDeviceName}
              className="text-left text-base lg:text-lg font-bold tracking-tight text-[#F4F4F6] shrink-0 truncate max-w-[190px] xl:max-w-[270px] select-none cursor-default"
            >
              {displayDeviceName}
            </motion.span>
          )}

          <motion.div
            layout="position"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="flex items-center text-xs text-[#8E8E96] font-mono tabular-nums shrink-0"
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              role="status"
              aria-label={`${t.header.connection.ariaPrefix} ${telemetry.connectionMode === '2.4GHz' ? t.header.connection.wireless : t.header.connection.wired}`}
              className="relative inline-flex items-center w-auto text-left cursor-default select-none"
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={`${telemetry.connectionMode}-${lang}`}
                  layout
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="inline-block whitespace-nowrap"
                >
                  {telemetry.connectionMode === '2.4GHz'
                    ? t.header.connection.wireless
                    : t.header.connection.wired}
                </motion.span>
              </AnimatePresence>
            </motion.span>

            <motion.span
              layout="position"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              aria-hidden="true"
              className="text-white/20 mx-2 select-none"
            >
              /
            </motion.span>

            {/* iPhoneステータスバー風バッテリータンクアイコン ＋ すぐ隣の残量％（クリック不可・純粋なステータス表示、ホバー時にVirtual BMSツールチップ） */}
            <motion.div
              layout="position"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              role="status"
              title={batteryRemainingTitle}
              aria-label={`${t.header.battery.ariaPrefix} ${clampedBattery !== null ? `${clampedBattery}%` : '--%'} ${telemetry.isCharging ? t.header.battery.charging : t.header.battery.discharging}`}
              className="relative inline-flex items-center gap-1.5 cursor-default select-none"
            >
              {/* iPhone風バッテリータンク（角丸外枠 ＋ 右端プラス極突起 ＋ 内部残量バー ＋ 雷アイコン） */}
              <span
                className="inline-flex items-center shrink-0"
                aria-hidden="true"
              >
                <span className="relative w-[25px] h-[12px] rounded-[3.5px] border border-white/40 p-[1.5px] flex items-center overflow-hidden bg-white/[0.03]">
                  <motion.span
                    initial={false}
                    animate={{
                      width: `${Math.max(6, clampedVirtualBattery)}%`,
                      backgroundColor: batteryFillColor,
                    }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="block h-full rounded-[1.5px]"
                  />
                  <AnimatePresence initial={false}>
                    {telemetry.isCharging && (
                      <motion.span
                        key="charging-bolt"
                        initial={{ opacity: 0, scale: 0.75 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.75 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 flex items-center justify-center pointer-events-none"
                      >
                        <svg
                          width="9"
                          height="10"
                          viewBox="0 0 9 10"
                          fill="none"
                          className="drop-shadow-[0_0_2px_rgba(17,17,19,0.95)]"
                        >
                          <path
                            d="M5.2 0.6L1.4 5.4H4.3L3.8 9.4L7.6 4.6H4.7L5.2 0.6Z"
                            fill="#F4F4F6"
                            stroke="#111113"
                            strokeWidth="0.6"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                {/* 右端のプラス極突起 */}
                <span className="w-[2px] h-[4.5px] rounded-r-[1.5px] bg-white/40 ml-[1px]" />
              </span>

              <span
                title={batteryRemainingTitle}
                className={`inline-block min-w-[30px] text-left tabular-nums transition-colors duration-200 ${
                  isLowBattery ? 'text-[#FF5500]' : 'text-[#F4F4F6]'
                }`}
              >
                {clampedBattery !== null ? `${clampedBattery}%` : '--%'}
              </span>
            </motion.div>
          </motion.div>
        </div>

        {/* Zone 2 (中央ナビゲーションタブ): 960px〜1200pxでも左右グループと重ならない柔軟な間隔 */}
        <nav
          aria-label={t.header.navAriaLabel}
          className="flex items-center gap-4 lg:gap-6 whitespace-nowrap shrink-0"
        >
          {TAB_IDS.map((tabId) => {
            const isActive = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => onSelectTab(tabId)}
                className={`relative py-5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
                  isActive
                    ? 'text-[#F4F4F6]'
                    : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                }`}
              >
                <span className="relative inline-flex items-center">
                  {t.header.tabs[tabId]}
                  <AnimatePresence initial={false}>
                    {tabId === 'Settings' && hasSettingsUpdateBadge && (
                      <motion.span
                        key="settings-update-dot"
                        data-testid="header-settings-update-dot"
                        aria-hidden="true"
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.6 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute -top-0.5 -right-2 w-[5px] h-[5px] rounded-full bg-[#FF5500] pointer-events-none"
                      />
                    )}
                  </AnimatePresence>
                </span>
                {isActive && (
                  <motion.span
                    layoutId="header-active-tab-indicator"
                    transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#FF5500] pointer-events-none"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3 (右グループ): デモ終了 / 更新通知ピル ＋ 保存ステータスドット ＋ プロファイルプルダウン */}
        <div
          ref={dropdownRef}
          className="relative flex items-center gap-2 text-xs font-mono tabular-nums whitespace-nowrap shrink-0"
        >
          {/* Web ライブデモ時のみ表示するサイトホーム復帰ボタン（現在の言語に合わせて /jp または /en へ SPA 遷移） */}
          <AnimatePresence initial={false}>
            {isWebDemo && !isTauri && typeof onNavigateDownload === 'function' && (
              <motion.button
                key="header-web-back-to-site-btn"
                data-testid="header-web-back-to-site-btn"
                type="button"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={onNavigateDownload}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-sans font-medium text-[#D4D4D8] hover:text-[#F4F4F6] border border-white/[0.14] hover:border-white/30 bg-white/[0.03] hover:bg-white/[0.06] transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:border-[#FF5500]"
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
                <span>{t.header.backToSite}</span>
              </motion.button>
            )}
          </AnimatePresence>

          {/* Tauri デモモード時のみ表示する接続画面復帰ボタン */}
          <AnimatePresence initial={false}>
            {!isWebDemo && isDemoMode && typeof onExitDemo === 'function' && (
              <motion.button
                key="header-exit-demo-btn"
                data-testid="header-exit-demo-btn"
                type="button"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={onExitDemo}
                className="inline-flex items-center px-2.5 py-1 text-[11px] font-sans font-medium text-[#D4D4D8] hover:text-[#F4F4F6] border border-white/[0.14] hover:border-white/30 bg-white/[0.03] hover:bg-white/[0.06] transition-colors duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                {t.header.exitDemo}
              </motion.button>
            )}
          </AnimatePresence>

          {/* アプリ更新あり時のみ表示する控えめなオレンジピルボタン */}
          <AnimatePresence initial={false}>
            {hasSettingsUpdateBadge && (
              <motion.button
                key="header-update-available-pill"
                data-testid="header-update-available-pill"
                type="button"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => onSelectTab('Settings')}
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

          {/* 保存ステータスドット単体（ツールチップのみ・波紋は absolute & pointer-events-none でサイズ不変） */}
          {canCycleSaveStatus ? (
            <button
              type="button"
              onClick={onCycleSaveStatusPreview}
              title={statusMeta.label}
              aria-label={`${t.header.saveStatus.ariaPrefix}: ${statusMeta.label}`}
              className="relative w-6 h-6 flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none"
            >
              <span className="relative flex items-center justify-center w-2.5 h-2.5">
                <span
                  key={`ripple-1-${saveStatus}-${savePulseKey}`}
                  className={`absolute inset-0 rounded-full pointer-events-none ${
                    saveStatus === 'saving' ? 'animate-status-ripple-loop' : 'animate-status-ripple-1'
                  }`}
                  style={{
                    border: `1.5px solid ${statusMeta.ringColor}`,
                  }}
                />
                <span
                  key={`ripple-2-${saveStatus}-${savePulseKey}`}
                  className="absolute inset-0 rounded-full pointer-events-none animate-status-ripple-2"
                  style={{
                    border: `1px solid ${statusMeta.ringColor}`,
                  }}
                />
                <span
                  className="relative block w-2 h-2 rounded-full transition-colors duration-200 pointer-events-none"
                  style={{ backgroundColor: statusMeta.dotColor }}
                />
              </span>
            </button>
          ) : (
            <div
              role="status"
              title={statusMeta.label}
              aria-label={`${t.header.saveStatus.ariaPrefix}: ${statusMeta.label}`}
              className="relative w-6 h-6 flex items-center justify-center shrink-0 cursor-default"
            >
              <span className="relative flex items-center justify-center w-2.5 h-2.5">
                <span
                  key={`ripple-1-${saveStatus}-${savePulseKey}`}
                  className={`absolute inset-0 rounded-full pointer-events-none ${
                    saveStatus === 'saving' ? 'animate-status-ripple-loop' : 'animate-status-ripple-1'
                  }`}
                  style={{
                    border: `1.5px solid ${statusMeta.ringColor}`,
                  }}
                />
                <span
                  key={`ripple-2-${saveStatus}-${savePulseKey}`}
                  className="absolute inset-0 rounded-full pointer-events-none animate-status-ripple-2"
                  style={{
                    border: `1px solid ${statusMeta.ringColor}`,
                  }}
                />
                <span
                  className="relative block w-2 h-2 rounded-full transition-colors duration-200 pointer-events-none"
                  style={{ backgroundColor: statusMeta.dotColor }}
                />
              </span>
            </div>
          )}

          {/* プロファイル切替プルダウン（単一プロファイル機種は静的ラベル表示） */}
          {profileCount <= 1 ? (
            <div className="w-[116px] flex items-center justify-end py-1.5 px-2 text-xs font-medium text-[#8E8E96] select-none cursor-default">
              <span className="tabular-nums">{t.header.profile.label(activeProfileId)}</span>
            </div>
          ) : (
            <div className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isProfileMenuOpen}
                aria-label={t.header.profile.menuAriaLabel}
                onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                className="w-[116px] flex items-center justify-between gap-2 py-1.5 px-2 text-xs font-medium text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 cursor-pointer focus-visible:outline-none"
              >
                <span className="tabular-nums">{t.header.profile.label(activeProfileId)}</span>
                <motion.svg
                  animate={{ rotate: isProfileMenuOpen ? 180 : 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  width="10"
                  height="10"
                  viewBox="0 0 10 10"
                  fill="none"
                  aria-hidden="true"
                  className="text-[#8E8E96] shrink-0"
                >
                  <path
                    d="M2 3.5L5 6.5L8 3.5"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="square"
                  />
                </motion.svg>
              </button>

              <AnimatePresence>
                {isProfileMenuOpen && (
                  <motion.div
                    role="listbox"
                    aria-label={t.header.profile.listAriaLabel}
                    initial={{ opacity: 0, scale: 0.96, y: -6, height: 0 }}
                    animate={{ opacity: 1, scale: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, scale: 0.96, y: -6, height: 0 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    style={{ transformOrigin: 'top right' }}
                    className="absolute right-0 mt-2 w-40 overflow-hidden bg-[#161619] border border-white/15 shadow-2xl z-50 divide-y divide-white/[0.06]"
                  >
                    {availableProfiles.map((pid) => {
                      const isSelected = activeProfileId === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            onSelectProfile(pid);
                            setIsProfileMenuOpen(false);
                          }}
                          className={`w-full px-4 py-2.5 flex items-center justify-between text-left text-xs font-medium transition-colors cursor-pointer ${
                            isSelected
                              ? 'text-[#FF5500] bg-white/[0.03]'
                              : 'text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.03]'
                          }`}
                        >
                          <span className="tabular-nums">{t.header.profile.label(pid)}</span>
                          <span
                            className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                              isSelected ? 'bg-[#FF5500] opacity-100' : 'opacity-0'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
