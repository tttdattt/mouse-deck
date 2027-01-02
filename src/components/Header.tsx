import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ChevronDown, LayoutGrid } from 'lucide-react';
import { MouseSpec, MouseTelemetry, ProfileId, SaveStatus, TabId } from '../types/mouse';
import { isTauriRuntime, isWiredOnlySpec, resolveDeviceSpec } from '../services/mouseApi';
import { formatRemainingHours } from '../utils/formatTime';
import { useI18n } from '../i18n';
import {
  HEADER_HOVER_MENU_OPEN_EVENT,
  MENU_HIDE_DELAY_MS,
  MENU_SHOW_DELAY_MS,
  notifyHeaderHoverMenuOpened,
} from '../constants/menuTiming';

interface HeaderProps {
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  lowBatteryThreshold: number;
  activeTab: TabId;
  activeProfileId?: ProfileId;
  saveStatus: SaveStatus;
  savePulseKey: number;
  onSelectTab: (tab: TabId) => void;
  onSelectProfile?: (profileId: ProfileId) => void;
  onReturnToCollection?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenDevices?: () => void;
  onOpenExport?: () => void;
  onToggleDongleConnected?: () => void;
  onCycleSaveStatusPreview?: () => void;
  hasUpdateAvailable?: boolean;
  onOpenUpdateModal?: () => void;
  isDemoMode?: boolean;
  onExitDemo?: () => void;
  isWebDemo?: boolean;
  onNavigateDownload?: () => void;
  unreadAnnouncementCount?: number;
  onOpenAnnouncements?: () => void;
  onCorrectMouseModel?: () => void;
}

const TAB_IDS: TabId[] = ['Home', 'Buttons', 'Macro', 'Battery', 'Settings'];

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
  saveStatus,
  savePulseKey,
  onSelectTab,
  onReturnToCollection,
  onOpenFinder,
  onOpenCompare,
  onOpenDevices,
  onOpenExport,
  onToggleDongleConnected,
  onCycleSaveStatusPreview,
  hasUpdateAvailable = false,
  onOpenUpdateModal,
  isDemoMode = false,
  onExitDemo,
  isWebDemo = false,
  onNavigateDownload,
  unreadAnnouncementCount = 0,
  onOpenAnnouncements,
  onCorrectMouseModel,
}) => {
  const { lang, t } = useI18n();
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const toolsMenuOpenRef = useRef(false);
  const toolsMenuWrapperRef = useRef<HTMLDivElement | null>(null);
  const menuOpenTimerRef = useRef<number | null>(null);
  const menuCloseTimerRef = useRef<number | null>(null);
  const menuSourceId = 'app-header-tools-menu';

  const isTauri = isTauriRuntime();
  const spec = resolveDeviceSpec(telemetry, deviceSpec);
  const wiredOnly = isWiredOnlySpec(spec);
  const visibleTabIds = wiredOnly ? TAB_IDS.filter((id) => id !== 'Battery') : TAB_IDS;

  const statusMeta = {
    ...SAVE_STATUS_COLORS[saveStatus],
    label: t.header.saveStatus[saveStatus],
  };

  const rawDeviceName = telemetry.deviceName?.trim() || '';
  const isDisconnected =
    !telemetry.dongleConnected && !telemetry.wiredConnected && !telemetry.bluetoothConnected;

  const displayDeviceName = isDisconnected
    ? rawDeviceName.length > 0
      ? rawDeviceName
      : 'NO DEVICE CONNECTED'
    : rawDeviceName.length > 0
      ? rawDeviceName
      : (spec.displayName || 'MOUSE DECK').trim();

  const connectionModeLabel =
    telemetry.connectionMode === 'Bluetooth'
      ? t.header.connection.bluetooth
      : telemetry.connectionMode === '2.4GHz'
        ? t.header.connection.wireless
        : t.header.connection.wired;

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
  const batteryRemainingTitle = t.header.battery.tooltipRemaining(
    remHoursText,
    remActiveText,
    drawMaText
  );

  const canToggleDongle = !isTauri && typeof onToggleDongleConnected === 'function';
  const canCycleSaveStatus = !isTauri && typeof onCycleSaveStatusPreview === 'function';

  const clearMenuOpenTimer = useCallback(() => {
    if (menuOpenTimerRef.current !== null) {
      window.clearTimeout(menuOpenTimerRef.current);
      menuOpenTimerRef.current = null;
    }
  }, []);

  const clearMenuCloseTimer = useCallback(() => {
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
  }, []);

  const clearAllMenuTimers = useCallback(() => {
    clearMenuOpenTimer();
    clearMenuCloseTimer();
  }, [clearMenuOpenTimer, clearMenuCloseTimer]);

  const closeToolsMenuImmediately = useCallback(() => {
    clearAllMenuTimers();
    toolsMenuOpenRef.current = false;
    setIsToolsMenuOpen(false);
  }, [clearAllMenuTimers]);

  const handleHoverEnterToolsMenu = useCallback(() => {
    clearMenuCloseTimer();
    if (toolsMenuOpenRef.current) {
      clearMenuOpenTimer();
      return;
    }
    if (menuOpenTimerRef.current !== null) return;
    menuOpenTimerRef.current = window.setTimeout(() => {
      menuOpenTimerRef.current = null;
      toolsMenuOpenRef.current = true;
      setIsToolsMenuOpen(true);
      notifyHeaderHoverMenuOpened(menuSourceId);
    }, MENU_SHOW_DELAY_MS);
  }, [clearMenuCloseTimer, clearMenuOpenTimer]);

  const handleHoverLeaveToolsMenu = useCallback(() => {
    clearMenuOpenTimer();
    if (!toolsMenuOpenRef.current) return;
    clearMenuCloseTimer();
    menuCloseTimerRef.current = window.setTimeout(() => {
      menuCloseTimerRef.current = null;
      toolsMenuOpenRef.current = false;
      setIsToolsMenuOpen(false);
    }, MENU_HIDE_DELAY_MS);
  }, [clearMenuOpenTimer, clearMenuCloseTimer]);

  useEffect(() => {
    return () => {
      clearAllMenuTimers();
    };
  }, [clearAllMenuTimers]);

  useEffect(() => {
    const handleSiblingMenuOpen = (e: Event) => {
      const sourceId = (e as CustomEvent<{ sourceId?: string }>).detail?.sourceId;
      if (sourceId && sourceId !== menuSourceId) {
        closeToolsMenuImmediately();
      }
    };
    window.addEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    return () => {
      window.removeEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    };
  }, [closeToolsMenuImmediately]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        !toolsMenuOpenRef.current &&
        menuOpenTimerRef.current === null &&
        menuCloseTimerRef.current === null
      ) {
        return;
      }
      if (toolsMenuWrapperRef.current && !toolsMenuWrapperRef.current.contains(e.target as Node)) {
        closeToolsMenuImmediately();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        !toolsMenuOpenRef.current &&
        menuOpenTimerRef.current === null &&
        menuCloseTimerRef.current === null
      ) {
        return;
      }
      closeToolsMenuImmediately();
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeToolsMenuImmediately]);

  const menuItems = [
    onOpenFinder
      ? {
          id: 'finder',
          label: lang === 'ja' ? 'マウスを探す' : 'Find a Mouse',
          testId: 'header-menu-finder',
          onClick: onOpenFinder,
        }
      : null,
    onOpenCompare
      ? {
          id: 'compare',
          label: lang === 'ja' ? 'マウスを比較する' : 'Compare Mice',
          testId: 'header-menu-compare',
          onClick: onOpenCompare,
        }
      : null,
    onOpenDevices
      ? {
          id: 'devices',
          label: t.webLanding.navDevices,
          testId: 'header-menu-devices',
          onClick: onOpenDevices,
        }
      : null,
    onOpenExport
      ? {
          id: 'export',
          label: t.collection.exportBtn,
          testId: 'header-menu-export',
          onClick: onOpenExport,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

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
                aria-label={t.header.backToCollectionTooltip}
                title={t.header.backToCollectionTooltip}
                className="w-8 h-8 inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#FF5500] active:scale-[0.96] transition-[color,transform] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <LayoutGrid className="w-4 h-4 shrink-0" strokeWidth={1.75} />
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
              className="text-left text-sm lg:text-base font-bold tracking-tight text-[#F4F4F6] hover:text-white transition-colors duration-150 shrink min-w-0 truncate max-w-[180px] lg:max-w-[260px] xl:max-w-[360px] 2xl:max-w-[440px] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {displayDeviceName}
            </motion.button>
          ) : (
            <motion.span
              layout="position"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              title={displayDeviceName}
              className="text-left text-sm lg:text-base font-bold tracking-tight text-[#F4F4F6] shrink min-w-0 truncate max-w-[180px] lg:max-w-[260px] xl:max-w-[360px] 2xl:max-w-[440px] select-none cursor-default"
            >
              {displayDeviceName}
            </motion.span>
          )}

          <motion.div
            layout="position"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="flex items-center text-xs font-medium text-[#A1A1AA] tabular-nums shrink-0"
          >
            <motion.span
              layout
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              role="status"
              aria-label={`${t.header.connection.ariaPrefix} ${connectionModeLabel}`}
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
                  {connectionModeLabel}
                </motion.span>
              </AnimatePresence>
            </motion.span>

            {!wiredOnly && (
              <>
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
                    className={`inline-block min-w-[30px] text-left font-semibold tabular-nums transition-colors duration-200 ${
                      isLowBattery ? 'text-[#FF5500]' : 'text-[#F4F4F6]'
                    }`}
                  >
                    {clampedBattery !== null ? `${clampedBattery}%` : '--%'}
                  </span>
                </motion.div>
              </>
            )}
          </motion.div>

          {typeof onCorrectMouseModel === 'function' && !isDisconnected && (
            <button
              type="button"
              data-testid="header-wrong-mouse-btn"
              onClick={onCorrectMouseModel}
              className="hidden md:inline-block ml-1 text-[11px] font-medium text-[#71717A] hover:text-[#D4D4D8] transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.collection.dongleCandidate.wrongMouseLink}
            </button>
          )}
        </div>

        {/* Zone 2 (中央ナビゲーションタブ): 960px〜1200pxでも左右グループと重ならない柔軟な間隔 */}
        <nav
          aria-label={t.header.navAriaLabel}
          className="flex items-center gap-4 lg:gap-6 whitespace-nowrap shrink-0"
        >
          {visibleTabIds.map((tabId) => {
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
          className="relative flex items-center gap-2 text-xs tabular-nums whitespace-nowrap shrink-0"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-sans font-medium text-[#F4F4F6] bg-[#27272A] hover:bg-[#323236] rounded-none transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none"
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
                className="inline-flex items-center px-3 py-1.5 text-[11px] font-sans font-medium text-[#F4F4F6] bg-[#27272A] hover:bg-[#323236] rounded-none transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none"
              >
                {t.header.exitDemo}
              </motion.button>
            )}
          </AnimatePresence>

          {/* アプリ更新あり時のみ表示するシャープなテキスト＋下線ボタン */}
          <AnimatePresence initial={false}>
            {hasUpdateAvailable && (
              <motion.button
                key="header-update-available-pill"
                data-testid="header-update-available-pill"
                type="button"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => onOpenUpdateModal?.()}
                className="inline-flex items-center text-[#FF5500] hover:text-[#ff7029] text-[11px] font-sans font-medium pb-[2px] border-b border-[#FF5500]/75 hover:border-[#FF5500] transition-colors duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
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

          {/* 枠なし順送りメニュー（マウスを探す / マウスを比較する / 対応デバイス一覧 / 画像として書き出し） */}
          {menuItems.length > 0 && (
            <div
              ref={toolsMenuWrapperRef}
              className="relative ml-1"
              onMouseEnter={handleHoverEnterToolsMenu}
              onMouseLeave={handleHoverLeaveToolsMenu}
            >
              <button
                type="button"
                data-testid="header-tools-menu-trigger"
                aria-haspopup="menu"
                aria-expanded={isToolsMenuOpen}
                onClick={() => {
                  clearAllMenuTimers();
                  const nextOpen = !toolsMenuOpenRef.current;
                  toolsMenuOpenRef.current = nextOpen;
                  setIsToolsMenuOpen(nextOpen);
                  if (nextOpen) {
                    notifyHeaderHoverMenuOpened(menuSourceId);
                  }
                }}
                className={`inline-flex items-center gap-1 py-1.5 px-1 text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                  isToolsMenuOpen
                    ? 'text-[#F4F4F6]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                <span>{lang === 'ja' ? 'メニュー' : 'Menu'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    isToolsMenuOpen ? 'rotate-180 text-[#FF5500]' : 'text-[#71717A]'
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {isToolsMenuOpen && (
                  <motion.div
                    key="header-tools-menu-dropdown"
                    role="menu"
                    data-testid="header-tools-menu-dropdown"
                    initial={{ opacity: 0, pointerEvents: 'none' }}
                    animate={{ opacity: 1, pointerEvents: 'auto' }}
                    exit={{ opacity: 0, pointerEvents: 'none' }}
                    transition={{ duration: 0.14, ease: 'easeOut' }}
                    onMouseEnter={clearMenuCloseTimer}
                    className="absolute right-0 top-full pt-2 z-50"
                  >
                    <div className="min-w-[184px] py-1 flex flex-col gap-0.5 bg-[#141417]/95 backdrop-blur-md shadow-[0_14px_34px_rgba(0,0,0,0.65)]">
                      {menuItems.map((item, idx) => (
                        <motion.button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          data-testid={item.testId}
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{
                            duration: 0.18,
                            delay: idx * 0.03,
                            ease: 'easeOut',
                          }}
                          onClick={() => {
                            closeToolsMenuImmediately();
                            item.onClick();
                          }}
                          className="group/item w-full px-4 py-2 text-left text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] hover:bg-white/[0.04] focus-visible:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none"
                        >
                          <span className="relative inline-block pb-0.5">
                            {item.label}
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left bg-[#F4F4F6]/80 scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform duration-200 ease-out"
                            />
                          </span>
                        </motion.button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {typeof onOpenAnnouncements === 'function' && (
            <button
              type="button"
              data-testid="header-announcements-btn"
              aria-label={t.announcements.bellAria(unreadAnnouncementCount)}
              onClick={onOpenAnnouncements}
              className="relative inline-flex items-center justify-center p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.96] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <Bell className="w-4 h-4" strokeWidth={1.75} />
              {unreadAnnouncementCount > 0 && (
                <span
                  data-testid="header-announcements-unread-dot"
                  className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#EF4444] text-white tabular-nums text-[10px] font-bold leading-none inline-flex items-center justify-center"
                >
                  {unreadAnnouncementCount > 99 ? '99+' : unreadAnnouncementCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
