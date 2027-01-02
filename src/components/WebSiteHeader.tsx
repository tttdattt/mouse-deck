import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ChevronDown } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { BrandLockup } from './BrandLockup';
import { AccountMenuButton } from './AccountMenuButton';
import { useAccount } from '../context/AccountContext';
import {
  HEADER_HOVER_MENU_OPEN_EVENT,
  MENU_HIDE_DELAY_MS,
  MENU_SHOW_DELAY_MS,
  notifyHeaderHoverMenuOpened,
} from '../constants/menuTiming';

export type WebHeaderActivePage =
  | 'landing'
  | 'devices'
  | 'finder'
  | 'compare'
  | 'guide'
  | 'about'
  | 'community'
  | 'contact'
  | 'tickets'
  | 'discord-verify'
  | 'collection'
  | 'account'
  | 'login'
  | 'terms'
  | 'privacy';

export interface WebSiteHeaderProps {
  activePage: WebHeaderActivePage;
  fullWidth?: boolean;
  showBrand?: boolean;
  onBackToHome?: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenNews?: () => void;
  onOpenAbout?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

export const WebSiteHeader: React.FC<WebSiteHeaderProps> = ({
  activePage,
  showBrand = true,
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onOpenNews,
  onSelectLang,
}) => {
  const { lang, setLang, t } = useI18n();
  const { user, unreadPersonalCount, unreadTicketCount } = useAccount();
  const webUnreadBellCount = user ? unreadPersonalCount + unreadTicketCount : 0;
  const webUnreadBellLabel = webUnreadBellCount > 99 ? '99+' : String(webUnreadBellCount);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuOpenRef = useRef(false);
  const menuWrapperRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const menuSourceId = 'web-site-header-menu';

  const prefix = lang === 'ja' ? '/jp' : '/en';
  const homeHref = prefix;
  const devicesHref = `${prefix}/devices`;
  const finderHref = `${prefix}/finder`;
  const compareHref = `${prefix}/compare`;
  const guideHref = `${prefix}/guide`;

  const clearOpenTimer = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    clearOpenTimer();
    clearCloseTimer();
  }, [clearOpenTimer, clearCloseTimer]);

  const closeMenuImmediately = useCallback(() => {
    clearAllTimers();
    menuOpenRef.current = false;
    setMenuOpen(false);
  }, [clearAllTimers]);

  const handleHoverEnterMenu = useCallback(() => {
    clearCloseTimer();
    if (menuOpenRef.current) {
      clearOpenTimer();
      return;
    }
    if (openTimerRef.current !== null) return;
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      menuOpenRef.current = true;
      setMenuOpen(true);
      notifyHeaderHoverMenuOpened(menuSourceId);
    }, MENU_SHOW_DELAY_MS);
  }, [clearCloseTimer, clearOpenTimer]);

  const handleHoverLeaveMenu = useCallback(() => {
    clearOpenTimer();
    if (!menuOpenRef.current) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      menuOpenRef.current = false;
      setMenuOpen(false);
    }, MENU_HIDE_DELAY_MS);
  }, [clearOpenTimer, clearCloseTimer]);

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  useEffect(() => {
    const handleSiblingMenuOpen = (e: Event) => {
      const sourceId = (e as CustomEvent<{ sourceId?: string }>).detail?.sourceId;
      if (sourceId && sourceId !== menuSourceId) {
        closeMenuImmediately();
      }
    };
    window.addEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    return () => {
      window.removeEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    };
  }, [closeMenuImmediately]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        !menuOpenRef.current &&
        openTimerRef.current === null &&
        closeTimerRef.current === null
      ) {
        return;
      }
      if (menuWrapperRef.current && !menuWrapperRef.current.contains(e.target as Node)) {
        closeMenuImmediately();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        !menuOpenRef.current &&
        openTimerRef.current === null &&
        closeTimerRef.current === null
      ) {
        return;
      }
      closeMenuImmediately();
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeMenuImmediately]);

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

  const interceptClick = useCallback(
    (handler?: () => void) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      closeMenuImmediately();
      if (!handler) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      handler();
    },
    [closeMenuImmediately]
  );

  const menuItems: Array<{
    id: 'devices' | 'finder' | 'compare' | 'guide';
    label: string;
    href: string;
    active: boolean;
    onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void;
    testId: string;
  }> = [
    {
      id: 'finder',
      label: lang === 'ja' ? 'マウスを探す' : 'Find a Mouse',
      href: finderHref,
      active: activePage === 'finder',
      onClick: interceptClick(onOpenFinder),
      testId: 'web-header-nav-finder',
    },
    {
      id: 'compare',
      label: lang === 'ja' ? 'マウスを比較する' : 'Compare Mice',
      href: compareHref,
      active: activePage === 'compare',
      onClick: interceptClick(onOpenCompare),
      testId: 'web-header-nav-compare',
    },
    {
      id: 'devices',
      label: t.webLanding.navDevices,
      href: devicesHref,
      active: activePage === 'devices',
      onClick: interceptClick(onOpenDevices),
      testId: 'web-header-nav-devices',
    },
    {
      id: 'guide',
      label: lang === 'ja' ? 'アプリガイド' : 'App Guide',
      href: guideHref,
      active: activePage === 'guide',
      onClick: interceptClick(onOpenGuide),
      testId: 'web-header-nav-guide',
    },
  ];

  const isMenuPageActive =
    activePage === 'devices' ||
    activePage === 'finder' ||
    activePage === 'compare' ||
    activePage === 'guide';

  return (
    <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
      <div className="w-full px-3.5 sm:px-8 lg:px-10 xl:px-12 py-2.5 sm:py-3">
        <div className="flex items-center justify-between gap-2 sm:gap-4 min-h-[36px]">
          {/* Left: Brand Lockup */}
          {showBrand ? (
            <a
              href={homeHref}
              data-testid={`${activePage}-brand-home-link`}
              onClick={interceptClick(onBackToHome)}
              className="inline-flex items-center select-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
            >
              <BrandLockup size="md" />
            </a>
          ) : (
            <div className="shrink-0" />
          )}

          {/* Right: Single Hover Menu Button + Language Switch */}
          <div className="flex items-center justify-end gap-2 sm:gap-5 min-w-0 shrink-0">
              {/* Hover + Click Feature Dropdown Menu */}
              <div
                ref={menuWrapperRef}
                className="relative"
                onMouseEnter={handleHoverEnterMenu}
                onMouseLeave={handleHoverLeaveMenu}
              >
                <button
                  type="button"
                  data-testid="web-header-menu-trigger"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => {
                    clearAllTimers();
                    const nextOpen = !menuOpenRef.current;
                    menuOpenRef.current = nextOpen;
                    setMenuOpen(nextOpen);
                    if (nextOpen) {
                      notifyHeaderHoverMenuOpened(menuSourceId);
                    }
                  }}
                  className={`inline-flex items-center gap-0.5 sm:gap-1 py-1 text-[11px] sm:text-[13px] font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                    menuOpen || isMenuPageActive
                      ? 'text-[#F4F4F6]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  <span>{lang === 'ja' ? 'メニュー' : 'Menu'}</span>
                  <ChevronDown
                    className={`w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform duration-150 ${
                      menuOpen ? 'rotate-180 text-[#FF5500]' : 'text-[#71717A]'
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>

                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      key="web-header-menu-dropdown"
                      role="menu"
                      data-testid="web-header-menu-dropdown"
                      initial={{ opacity: 0, pointerEvents: 'none' }}
                      animate={{ opacity: 1, pointerEvents: 'auto' }}
                      exit={{ opacity: 0, pointerEvents: 'none' }}
                      transition={{ duration: 0.14, ease: 'easeOut' }}
                      onMouseEnter={clearCloseTimer}
                      className="absolute right-0 top-full pt-2 z-40"
                    >
                      <div className="min-w-[184px] bg-[#16161A]/95 backdrop-blur-md py-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.6)] flex flex-col">
                        {menuItems.map((item, idx) => (
                          <motion.a
                            key={item.id}
                            href={item.href}
                            role="menuitem"
                            data-testid={item.testId}
                            aria-current={item.active ? 'page' : undefined}
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{
                              duration: 0.16,
                              delay: idx * 0.03,
                              ease: 'easeOut',
                            }}
                            onClick={item.onClick}
                            className={`group/item block px-4 py-2 text-xs sm:text-[13px] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none ${
                              item.active
                                ? 'text-[#FF5500] font-semibold'
                                : 'text-[#D4D4D8] hover:text-[#F4F4F6] focus-visible:text-[#F4F4F6] font-medium'
                            }`}
                          >
                            <span className="relative inline-block pb-0.5">
                              {item.label}
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform duration-200 ease-out ${
                                  item.active ? 'bg-[#FF5500]' : 'bg-[#F4F4F6]/80'
                                }`}
                              />
                            </span>
                          </motion.a>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <span className="h-3 sm:h-3.5 w-px bg-white/[0.12] shrink-0" aria-hidden="true" />

              {user && (
                <button
                  type="button"
                  data-testid="web-header-notifications-btn"
                  aria-label={lang === 'ja' ? '通知' : 'Notifications'}
                  onClick={() => {
                    if (onOpenNews) {
                      onOpenNews();
                    } else {
                      window.dispatchEvent(new CustomEvent('md-open-announcements'));
                    }
                  }}
                  className="relative p-1 text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.97] transition-[color,transform] duration-150 cursor-pointer shrink-0 focus:outline-none focus-visible:outline-none"
                >
                  <Bell className="w-4 h-4" strokeWidth={1.75} />
                  {webUnreadBellCount > 0 && (
                    <span
                      data-testid="web-header-notifications-badge"
                      className="pointer-events-none absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#EF4444] text-white text-[9px] font-bold leading-none tabular-nums inline-flex items-center justify-center ring-2 ring-[#111113]"
                    >
                      {webUnreadBellLabel}
                    </span>
                  )}
                </button>
              )}

              <AccountMenuButton testIdPrefix="web-header-account" />

              {!user && (
                <>
                  <span className="h-3 sm:h-3.5 w-px bg-white/[0.12] shrink-0" aria-hidden="true" />

                  <div
                    role="group"
                    aria-label={t.webLanding.langSwitchAria}
                    className="inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-medium tracking-wide shrink-0"
                  >
                    {LANG_OPTIONS.map((opt, idx) => {
                      const active = lang === opt.value;
                      return (
                        <React.Fragment key={opt.value}>
                          {idx > 0 && (
                            <span className="text-white/25 select-none" aria-hidden="true">
                              /
                            </span>
                          )}
                          <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleChangeLang(opt.value)}
                            className={`px-0.5 py-0.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                              active
                                ? 'text-[#F4F4F6] font-semibold'
                                : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                            }`}
                          >
                            {opt.value === 'ja' ? (
                              <>
                                <span className="sm:hidden">JP</span>
                                <span className="hidden sm:inline">{opt.label}</span>
                              </>
                            ) : (
                              opt.label
                            )}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>
                </>
              )}
          </div>
        </div>
      </div>
    </header>
  );
};
