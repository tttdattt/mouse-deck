import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Language, useI18n } from '../i18n';
import { MouseDeviceKind } from '../types/mouse';

export const ONBOARDED_STORAGE_KEY = 'mouse_deck_onboarded';

export function hasCompletedOnboarding(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(ONBOARDED_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markOnboardingCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

interface WelcomeModalProps {
  open: boolean;
  deviceKind?: MouseDeviceKind | null;
  onClose: () => void;
  onOpenFullGuide?: (lang: Language) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface WelcomeCopy {
  title: string;
  langSwitchAria: string;
  highlights: Array<{
    key: 'device' | 'bms-tooltips' | 'tray-taskbar';
    title: string;
    body: string;
  }>;
  footerNote: string;
  openFullGuide: string;
  cta: string;
}

const WELCOME_COPY: Record<Language, WelcomeCopy> = {
  en: {
    title: 'Welcome to MOUSE DECK',
    langSwitchAria: 'Guide display language',
    highlights: [
      {
        key: 'device',
        title: 'Supported Devices',
        body: 'Unofficial lightweight desktop hub supporting Original LAMZU MAYA (8K) & Attack Shark X11 (PAW3311).',
      },
      {
        key: 'bms-tooltips',
        title: 'Virtual BMS & Desktop Overlay',
        body: 'Automatically learns battery runtime and charge ETA, with a customizable always-on-top screen overlay.',
      },
      {
        key: 'tray-taskbar',
        title: 'Tray, Taskbar & Auto-Updates',
        body: 'Stay resident in the system tray, show live stats on your taskbar, and get notified when new versions arrive.',
      },
    ],
    footerNote:
      'You can change the app language anytime in Settings → Language. Reopen this guide from Settings → Quick Guide.',
    openFullGuide: 'Open App & Mouse Guide',
    cta: 'Get Started',
  },
  ja: {
    title: 'MOUSE DECK へようこそ',
    langSwitchAria: 'ガイドの表示言語',
    highlights: [
      {
        key: 'device',
        title: '対応マウス（自動切替）',
        body: '初代 LAMZU MAYA（8K）および Attack Shark X11（PAW3311）に対応した非公式デスクトップハブです。',
      },
      {
        key: 'bms-tooltips',
        title: '仮想 BMS ＆ デスクトップオーバーレイ',
        body: '普段使いで残り時間や充電時間を自動学習し、画面上に自由配置できるカスタムオーバーレイも搭載しています。',
      },
      {
        key: 'tray-taskbar',
        title: 'トレイ常駐・タスクバー・自動更新通知',
        body: 'トレイ常駐やタスクバー表示に加え、最新バージョン公開時のアップデート通知・更新にも対応しています。',
      },
    ],
    footerNote:
      'アプリ本体の言語は「設定 → 言語（Language）」からいつでも変更できます。この案内は「設定 → クイックガイド」から再表示できます。',
    openFullGuide: 'アプリ＆マウス別ガイドを見る',
    cta: 'はじめる',
  },
};

const HIGHLIGHT_ICONS: Record<'device' | 'bms-tooltips' | 'tray-taskbar', React.ReactNode> = {
  device: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="text-[#FF5500] shrink-0"
    >
      <rect
        x="5.5"
        y="2.25"
        width="9"
        height="15.5"
        rx="4.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <line
        x1="10"
        y1="5.2"
        x2="10"
        y2="8.4"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M2.5 7.5C1.9 8.7 1.9 11.3 2.5 12.5M17.5 7.5C18.1 8.7 18.1 11.3 17.5 12.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  ),
  'bms-tooltips': (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="text-[#FF5500] shrink-0"
    >
      <rect
        x="2.25"
        y="5.25"
        width="13.5"
        height="9.5"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M17.5 8.2V11.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M5.2 10H7.3L8.5 7.7L10.1 12.3L11.4 10H12.9"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  'tray-taskbar': (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="text-[#FF5500] shrink-0"
    >
      <rect
        x="2.25"
        y="3.25"
        width="15.5"
        height="13.5"
        rx="1.75"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <line
        x1="2.5"
        y1="13"
        x2="17.5"
        y2="13"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="14.75" cy="14.85" r="0.85" fill="currentColor" />
      <circle cx="12.25" cy="14.85" r="0.85" fill="currentColor" />
      <line
        x1="5"
        y1="14.85"
        x2="8.5"
        y2="14.85"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  ),
};

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  open,
  deviceKind,
  onClose,
  onOpenFullGuide,
}) => {
  const { lang: appLang } = useI18n();
  const [modalLang, setModalLang] = useState<Language>(() => appLang);

  // Sync initial modal display language to current app language whenever reopened
  useEffect(() => {
    if (open) {
      setModalLang(appLang);
    }
  }, [open, appLang]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const baseCopy = WELCOME_COPY[modalLang];
  const deviceHighlightBody =
    deviceKind === 'attack-shark-x11'
      ? modalLang === 'ja'
        ? 'Attack Shark X11（PAW3311 / 2.4GHz・有線 / 最大22,000 DPI・1000Hz）を検出しました。専用設定とガイドが利用できます。'
        : 'Attack Shark X11 (PAW3311 / 2.4GHz & Wired / up to 22,000 DPI, 1000Hz) detected. Dedicated controls and mouse guide are ready.'
      : deviceKind === 'lamzu-maya'
        ? modalLang === 'ja'
          ? '初代 LAMZU MAYA（8K レシーバー / 最大30,000 DPI・8000Hz・20K FPS・実測校正済み BMS）を検出しました。'
          : 'Original LAMZU MAYA (8K Receiver / up to 30,000 DPI, 8000Hz, 20K FPS & calibrated BMS) detected.'
        : baseCopy.highlights[0].body;
  const copy: WelcomeCopy = {
    ...baseCopy,
    highlights: baseCopy.highlights.map((h, idx) =>
      idx === 0 ? { ...h, body: deviceHighlightBody } : h
    ),
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="welcome-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="w-full max-w-[540px] bg-[#141417] border border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Header: Single-language title + modal-only English / 日本語 segmented toggle */}
            <div className="px-6 py-5 border-b border-white/[0.08] flex items-center justify-between gap-4">
              <AnimatePresence mode="wait" initial={false}>
                <motion.h2
                  key={`welcome-title-${modalLang}`}
                  id="welcome-modal-title"
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                  className="text-lg font-semibold tracking-tight text-[#F4F4F6] leading-tight"
                >
                  {copy.title}
                </motion.h2>
              </AnimatePresence>

              <div
                role="radiogroup"
                aria-label={copy.langSwitchAria}
                className="inline-flex items-center border border-white/15 bg-[#111113] p-0.5 shrink-0"
              >
                {(
                  [
                    { code: 'en', label: 'English' },
                    { code: 'ja', label: '日本語' },
                  ] as const
                ).map((option) => {
                  const selected = modalLang === option.code;
                  return (
                    <button
                      key={option.code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setModalLang(option.code)}
                      className={`relative px-3 py-1 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                        selected
                          ? 'text-[#111113]'
                          : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="welcome-lang-segment"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute inset-0 bg-[#FF5500]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body: 3 compact single-language points separated by crisp 1px rules */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`welcome-body-${modalLang}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15, ease: EASE_OUT_EXPO }}
                className="px-6 py-2 divide-y divide-white/[0.07]"
              >
                {copy.highlights.map((item) => (
                  <div key={item.key} className="py-4 flex items-start gap-4">
                    <div className="mt-0.5 w-9 h-9 border border-white/10 bg-white/[0.02] flex items-center justify-center shrink-0">
                      {HIGHLIGHT_ICONS[item.key]}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-sm font-medium text-[#F4F4F6]">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>

            {/* Footer: Settings language & Quick Guide note + Open Full Guide + single-language CTA */}
            <div className="px-6 py-4 border-t border-white/[0.08] bg-[#111113]/60 space-y-3.5">
              <p className="text-[11px] text-[#8E8E96] leading-relaxed">
                {copy.footerNote}
              </p>
              <div className="flex items-center justify-between gap-4">
                {onOpenFullGuide ? (
                  <button
                    type="button"
                    onClick={() => onOpenFullGuide(modalLang)}
                    className="text-xs text-[#D4D4D8] hover:text-[#FF5500] underline underline-offset-4 decoration-white/25 hover:decoration-[#FF5500] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    {copy.openFullGuide} →
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF6B22] active:scale-[0.98] text-[#111113] text-xs font-semibold tracking-tight transition-[background-color,transform] duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#141417]"
                >
                  {copy.cta}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
