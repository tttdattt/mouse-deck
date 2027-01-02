import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { getUserDisplayLabel } from '../services/accountTicketApi';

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
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
    }, 120);
  }, [clearTimer]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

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
        setOpen(false);
        openCollectionView();
      },
    },
    {
      id: 'tickets',
      label: isJa ? 'マイチケット' : 'My Tickets',
      badgeCount: unreadTicketCount,
      onClick: () => {
        setOpen(false);
        openTicketsView(null);
      },
    },
    {
      id: 'settings',
      label: isJa ? '設定' : 'Settings',
      onClick: () => {
        setOpen(false);
        openAccountSettings('settings');
      },
    },
    {
      id: 'logout',
      label: isJa ? 'ログアウト' : 'Sign Out',
      onClick: () => {
        setOpen(false);
        void logout();
      },
      danger: true,
    },
  ];

  return (
    <div
      ref={wrapRef}
      className="relative"
      onMouseEnter={() => {
        clearTimer();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        data-testid={`${testIdPrefix}-trigger`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          clearTimer();
          setOpen((prev) => !prev);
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
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            onMouseEnter={clearTimer}
            onMouseLeave={scheduleClose}
            className="absolute right-0 top-full pt-2 z-50"
          >
            <div className="min-w-[172px] bg-[#16161A] border border-white/[0.08] py-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.65)] flex flex-col">
              <div className="px-4 py-1.5 border-b border-white/[0.06] mb-1">
                <div className="text-xs font-semibold text-[#F4F4F6] truncate">{label}</div>
                <div className="text-xs text-[#8E8E96] truncate">@{user.userId}</div>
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
