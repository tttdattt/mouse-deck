import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { getUserDisplayLabel } from '../services/accountTicketApi';
import {
  HEADER_HOVER_MENU_OPEN_EVENT,
  MENU_HIDE_DELAY_MS,
  MENU_SHOW_DELAY_MS,
  notifyHeaderHoverMenuOpened,
} from '../constants/menuTiming';

export const AccountMenuButton: React.FC<{ testIdPrefix?: string }> = ({ testIdPrefix = 'account-menu' }) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const {
    user,
    unreadTicketCount,
    openAuthModal,
    openAccountSettings,
    openTicketsView,
    openCollectionView,
    logout,
  } = useAccount();

  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const menuSourceId = `account-menu-${testIdPrefix}`;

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

  const closeImmediately = useCallback(() => {
    clearAllTimers();
    openRef.current = false;
    setOpen(false);
  }, [clearAllTimers]);

  const handleHoverEnter = useCallback(() => {
    clearCloseTimer();
    if (openRef.current) {
      clearOpenTimer();
      return;
    }
    if (openTimerRef.current !== null) return;
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      openRef.current = true;
      setOpen(true);
      notifyHeaderHoverMenuOpened(menuSourceId);
    }, MENU_SHOW_DELAY_MS);
  }, [clearCloseTimer, clearOpenTimer, menuSourceId]);

  const handleHoverLeave = useCallback(() => {
    clearOpenTimer();
    if (!openRef.current) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      openRef.current = false;
      setOpen(false);
    }, MENU_HIDE_DELAY_MS);
  }, [clearOpenTimer, clearCloseTimer]);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  useEffect(() => {
    const handleSiblingMenuOpen = (e: Event) => {
      const sourceId = (e as CustomEvent<{ sourceId?: string }>).detail?.sourceId;
      if (sourceId && sourceId !== menuSourceId) {
        closeImmediately();
      }
    };
    window.addEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    return () => {
      window.removeEventListener(HEADER_HOVER_MENU_OPEN_EVENT, handleSiblingMenuOpen);
    };
  }, [closeImmediately, menuSourceId]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!openRef.current && openTimerRef.current === null && closeTimerRef.current === null) {
        return;
      }
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        closeImmediately();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!openRef.current && openTimerRef.current === null && closeTimerRef.current === null) {
        return;
      }
      closeImmediately();
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeImmediately]);

  if (!user) {
    return (
      <button
        type="button"
        data-testid={`${testIdPrefix}-login`}
        onClick={() => openAuthModal('login')}
        className="group/item py-1 text-[11px] sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
      >
        <span className="relative inline-block pb-0.5">
          {isJa ? 'ログイン' : 'Sign In'}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80"
          />
        </span>
      </button>
    );
  }

  const label = getUserDisplayLabel(user);
  const actions: Array<{
    id: string;
    label: string;
    badgeCount?: number;
    onClick: () => void;
    danger?: boolean;
  }> = [
    {
      id: 'collection',
      label: isJa ? 'マイコレクション' : 'My Collection',
      onClick: () => {
        closeImmediately();
        openCollectionView();
      },
    },
    {
      id: 'tickets',
      label: isJa ? 'マイチケット' : 'My Tickets',
      badgeCount: unreadTicketCount,
      onClick: () => {
        closeImmediately();
        openTicketsView(null);
      },
    },
    {
      id: 'logout',
      label: isJa ? 'ログアウト' : 'Sign Out',
      onClick: () => {
        closeImmediately();
        void logout();
      },
      danger: true,
    },
  ];

  return (
    <div
      ref={wrapRef}
      className="relative"
      onMouseEnter={handleHoverEnter}
      onMouseLeave={handleHoverLeave}
    >
      <button
        type="button"
        data-testid={`${testIdPrefix}-trigger`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          clearAllTimers();
          const nextOpen = !openRef.current;
          openRef.current = nextOpen;
          setOpen(nextOpen);
          if (nextOpen) {
            notifyHeaderHoverMenuOpened(menuSourceId);
          }
        }}
        className={`inline-flex items-center gap-1 sm:gap-1.5 py-1 text-[11px] sm:text-[13px] font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer max-w-[104px] sm:max-w-[168px] focus-visible:outline-none focus-visible:text-[#FF5500] ${
          open ? 'text-[#F4F4F6]' : 'text-[#D4D4D8] hover:text-[#F4F4F6]'
        }`}
      >
        <span className="truncate">{label}</span>
        {unreadTicketCount > 0 && (
          <span
            data-testid={`${testIdPrefix}-unread-badge`}
            className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#EF4444] text-white tabular-nums text-[10px] font-bold leading-none inline-flex items-center justify-center shrink-0"
          >
            {unreadTicketCount > 99 ? '99+' : unreadTicketCount}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#FF5500]' : 'text-[#71717A]'
          }`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="account-menu-dropdown"
            role="menu"
            data-testid={`${testIdPrefix}-dropdown`}
            initial={{ opacity: 0, pointerEvents: 'none' }}
            animate={{ opacity: 1, pointerEvents: 'auto' }}
            exit={{ opacity: 0, pointerEvents: 'none' }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            onMouseEnter={clearCloseTimer}
            className="absolute right-0 top-full pt-2 z-50"
          >
            <div className="min-w-[184px] bg-[#16161A] border border-white/[0.08] py-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.65)] flex flex-col">
              <div className="px-4 py-1.5 border-b border-white/[0.06] mb-1 flex items-baseline gap-2 min-w-0">
                <div className="text-xs font-semibold text-[#F4F4F6] truncate">{label}</div>
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-userid-link`}
                  onClick={() => {
                    closeImmediately();
                    openAccountSettings('account');
                  }}
                  className="group/id shrink-0 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  <span className="relative inline-block pb-0.5">
                    @{user.userId}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/id:scale-x-100 group-focus-visible/id:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80"
                    />
                  </span>
                </button>
              </div>
              {actions.map((item, idx) => (
                <motion.button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  data-testid={`${testIdPrefix}-item-${item.id}`}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, delay: idx * 0.025, ease: 'easeOut' }}
                  onClick={item.onClick}
                  className={`group/item w-full text-left px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none flex items-center justify-between gap-3 ${
                    item.danger
                      ? 'text-[#A1A1AA] hover:text-[#EF4444]'
                      : 'text-[#D4D4D8] hover:text-[#F4F4F6]'
                  }`}
                >
                  <span className="relative inline-block pb-0.5">
                    {item.label}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/item:scale-x-100 group-focus-visible/item:scale-x-100 transition-transform duration-200 ease-out ${
                        item.danger ? 'bg-[#EF4444]/80' : 'bg-[#F4F4F6]/80'
                      }`}
                    />
                  </span>
                  {item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span
                      data-testid={`${testIdPrefix}-item-${item.id}-badge`}
                      className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#EF4444] text-white tabular-nums text-[10px] font-bold leading-none inline-flex items-center justify-center shrink-0"
                    >
                      {item.badgeCount > 99 ? '99+' : item.badgeCount}
                    </span>
                  )}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
