import React, { useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { isTauriRuntime } from '../services/mouseApi';
import { useAccount } from '../context/AccountContext';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';
import { SupportTicketWorkspace } from './SupportTicketWorkspace';

export interface WebTicketsPageProps {
  mode?: 'web' | 'app';
  initialTicketId?: string | null;
  appDiagnosticsText?: string;
  onBack?: () => void;
  onBackToHome?: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenAbout?: () => void;
  onOpenCommunity?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

export const WebTicketsPage: React.FC<WebTicketsPageProps> = ({
  mode = 'web',
  initialTicketId = null,
  appDiagnosticsText = '',
  onBack,
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onEnterDemo,
  onOpenAbout,
  onOpenCommunity,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, t } = useI18n();
  const isJa = lang === 'ja';
  const isAppMode = mode === 'app';
  const { user, tickets, quota, openAuthModal } = useAccount();
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const resolvedDiagnosticsPreview =
    appDiagnosticsText?.trim() ||
    `App: MOUSE DECK (${isTauriRuntime() ? 'Desktop' : 'Web'})\nLang: ${lang}\nUA: ${
      typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown'
    }`;

  const content = !user ? (
    <div className="py-16 flex flex-col items-start gap-5">
      <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
        {isJa ? 'マイチケット' : 'My Tickets'}
      </h1>
      <button
        type="button"
        data-testid="web-tickets-login-btn"
        onClick={() => openAuthModal('login')}
        className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
      >
        {isJa ? 'ログインしてマイチケットを表示' : 'Sign in to view My Tickets'}
      </button>
    </div>
  ) : (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
              {isJa ? 'マイチケット' : 'My Tickets'}
            </h1>
            <span className="text-sm font-semibold tabular-nums text-[#71717A]">
              ({tickets.length})
            </span>
          </div>
          <p className="text-[11px] text-[#71717A] tabular-nums">
            {isJa
              ? `1日${quota.limit}件まで作成可能（本日残り ${quota.remainingToday} 件）`
              : `Up to ${quota.limit} tickets per day (${quota.remainingToday} remaining today)`}
          </p>
        </div>

        <button
          type="button"
          data-testid="tickets-page-new-btn"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.3} aria-hidden="true" />
          <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
        </button>
      </div>

      <SupportTicketWorkspace
        initialTicketId={initialTicketId}
        diagnosticsPreviewText={resolvedDiagnosticsPreview}
        createModalOpen={createModalOpen}
        onCreateModalOpenChange={setCreateModalOpen}
        hideHeaderBar
      />
    </div>
  );

  if (isAppMode) {
    return (
      <div
        data-testid="app-tickets-page"
        className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
      >
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              data-testid="app-tickets-back-btn"
              onClick={() => onBack?.()}
              className="inline-flex items-center gap-2 py-1 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{isJa ? '戻る' : 'Back'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-8 pb-16">
          {content}
        </main>
      </div>
    );
  }

  const prefix = isJa ? '/jp' : '/en';

  return (
    <div
      data-testid="web-tickets-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="tickets"
        onBackToHome={onBackToHome}
        onOpenDevices={onOpenDevices}
        onOpenFinder={onOpenFinder}
        onOpenCompare={onOpenCompare}
        onOpenGuide={onOpenGuide}
        onEnterDemo={onEnterDemo}
        onOpenAbout={onOpenAbout}
        onSelectLang={onSelectLang}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
      />

      <main className="flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-10 lg:pt-14 pb-20">
        {content}
      </main>

      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <PresenceIndicator
            onlineCount={onlineCount}
            offlineCount={offlineCount}
            align="left"
            placement="top"
            testId="web-footer-presence"
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#8E8E96]">
            {onOpenContact && (
              <a
                href={`${prefix}/contact`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenContact();
                }}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerContact}
              </a>
            )}
            {onOpenCommunity && (
              <a
                href={`${prefix}/community`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenCommunity();
                }}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerDiscord}
              </a>
            )}
            {onOpenTerms && (
              <a
                href={`${prefix}/terms`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenTerms();
                }}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerTerms}
              </a>
            )}
            {onOpenPrivacy && (
              <a
                href={`${prefix}/privacy`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPrivacy();
                }}
                className="hover:text-[#F4F4F6] transition-colors"
              >
                {t.webLanding.footerPrivacy}
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
