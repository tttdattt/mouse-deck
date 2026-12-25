import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { DISCORD_INVITE_URL, handleExternalLinkClick } from '../constants/links';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface CommunityFooterLinkProps {
  testId?: string;
  className?: string;
}

const DiscordMark: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
  </svg>
);

export const CommunityFooterLink: React.FC<CommunityFooterLinkProps> = ({
  testId = 'footer-discord-link',
  className = 'text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]',
}) => {
  const { lang, t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const modal = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="community-guide-modal"
          data-testid="community-guide-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="community-guide-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] bg-[#15151C] border border-[#5865F2]/30 overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
          >
            {/* Subtle Discord purple top accent line */}
            <div className="h-[2px] w-full bg-[#5865F2]" aria-hidden="true" />

            <div className="px-6 pt-5 pb-6 space-y-5 bg-gradient-to-b from-[#5865F2]/[0.08] via-transparent to-transparent">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <DiscordMark className="w-4 h-4 text-[#8B95FF] shrink-0" />
                  <h2
                    id="community-guide-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {lang === 'ja' ? 'MOUSE DECK コミュニティ' : 'MOUSE DECK Community'}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label={t.common.close}
                  onClick={() => setIsOpen(false)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <p className="text-xs sm:text-[13px] text-[#D4D4D8] leading-[1.8] [word-break:auto-phrase]">
                {lang === 'ja'
                  ? '質問や不具合報告、対応マウスのリクエスト、設定やバッテリー情報の共有などができる公式 Discord サーバーです。どなたでも気軽にご参加いただけます。'
                  : 'Our official Discord server for questions, bug reports, supported mouse requests, and sharing setups or battery tips. Everyone is welcome to join.'}
              </p>

              <div className="pt-2 flex items-center justify-end gap-4">
                <button
                  type="button"
                  data-testid="community-modal-close-btn"
                  onClick={() => setIsOpen(false)}
                  className="px-2 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {t.common.close}
                </button>
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="community-modal-join-btn"
                  onClick={(e) => {
                    handleExternalLinkClick(e, DISCORD_INVITE_URL);
                    setIsOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs sm:text-[13px] font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]/60"
                >
                  <span>{lang === 'ja' ? 'Discord サーバーに参加' : 'Join Discord Server'}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                </a>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        type="button"
        data-testid={testId}
        onClick={() => setIsOpen(true)}
        className={`cursor-pointer ${className}`}
      >
        {t.webLanding.footerDiscord}
      </button>
      {typeof document !== 'undefined' ? createPortal(modal, document.body) : null}
    </>
  );
};
