import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, Compass, Sliders } from 'lucide-react';
import { DeviceKind, MouseSpec } from '../types/mouse';
import { resolveDeviceSpec } from '../services/mouseApi';
import { Language, useI18n } from '../i18n';

export const ONBOARDED_STORAGE_KEY = 'maya_deck_onboarded';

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
  onClose: () => void;
  onOpenFullGuide?: (lang: Language) => void;
  deviceKind?: DeviceKind;
  deviceSpec?: MouseSpec;
  isDisconnected?: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const WelcomeModal: React.FC<WelcomeModalProps> = ({
  open,
  onClose,
  onOpenFullGuide,
  deviceKind,
  deviceSpec,
  isDisconnected = false,
}) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';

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

  const resolvedSpec =
    deviceSpec || deviceKind
      ? resolveDeviceSpec(
          deviceKind ? { deviceKind, deviceName: '' } : undefined,
          deviceSpec
        )
      : null;

  const isUnconnected = Boolean(isDisconnected || !resolvedSpec);
  const deviceName = resolvedSpec?.displayName || 'MOUSE DECK';

  const highlights = [
    {
      key: 'device' as const,
      icon: <Sliders className="w-[18px] h-[18px] text-[#FF5500] shrink-0" strokeWidth={1.75} />,
      title: isUnconnected
        ? isJa
          ? 'マウス未接続'
          : 'No Mouse Connected'
        : isJa
          ? `接続中 : ${deviceName}`
          : `Connected : ${deviceName}`,
      body: isJa
        ? '公式ソフトと同じ設定変更に加え、残り稼働時間の予測にも対応しています。'
        : 'Adjust all standard mouse settings in one place, with adaptive remaining-battery forecasting built in.',
    },
    {
      key: 'tools' as const,
      icon: <Compass className="w-[18px] h-[18px] text-[#FF5500] shrink-0" strokeWidth={1.75} />,
      title: isJa ? 'マウス探し・サイズ比較などの内蔵ツール' : 'Built-In Mouse Tools',
      body: isJa
        ? 'メニューから 31 メーカー・800 機種の対応一覧・マウスファインダー・実寸マウス比較・コレクション画像書き出しをすぐ使え、ログインすれば Web でも閲覧・書き出しできます。'
        : 'Open the 31-brand, 800-model directory, Mouse Finder, true-scale Compare, and collection image export straight from the menu—plus view and export on the web when signed in.',
    },
    {
      key: 'tray' as const,
      icon: <Bell className="w-[18px] h-[18px] text-[#FF5500] shrink-0" strokeWidth={1.75} />,
      title: isJa ? '閉じたあともトレイでバッテリーを見守り' : 'Background Battery Alerts & Updates',
      body: isJa
        ? 'ウィンドウを閉じても通知領域に常駐し、低残量や充電目標を通知。アップデートもワンクリックで完了します。'
        : 'Stays quietly in the system tray for low-battery and charge-target alerts, with one-click app updates.',
    },
  ];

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
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="w-full max-w-[520px] bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.78)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-white/[0.08]">
              <h2
                id="welcome-modal-title"
                className="text-base sm:text-lg font-semibold tracking-tight text-[#F4F4F6] leading-tight"
              >
                {isJa ? 'MOUSE DECK へようこそ' : 'Welcome to MOUSE DECK'}
              </h2>
            </div>

            {/* Body: 3 concise highlights without icon box borders */}
            <div className="px-6 py-2 divide-y divide-white/[0.06]">
              {highlights.map((item) => (
                <div key={item.key} className="py-4 flex items-start gap-3.5">
                  <div className="mt-0.5 shrink-0" aria-hidden="true">
                    {item.icon}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-sm font-medium text-[#F4F4F6] [word-break:auto-phrase]">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-white/[0.08] bg-[#111113]/60 flex items-center justify-between gap-4">
              {onOpenFullGuide ? (
                <button
                  type="button"
                  onClick={() => onOpenFullGuide(lang)}
                  className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {isJa ? '詳しいアプリガイドを見る' : 'Open App Guide'} →
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-[#FF5500] hover:bg-[#FF6B22] active:scale-[0.98] text-[#111113] text-xs font-semibold tracking-tight transition-[background-color,transform] duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none"
              >
                {isJa ? 'はじめる' : 'Get Started'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
