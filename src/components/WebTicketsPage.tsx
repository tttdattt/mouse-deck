import React, { useEffect, useState } from 'react';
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

const FOOTER_LINK_CLASS =
  'group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]';
const FOOTER_UNDERLINE_CLASS =
  'pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80';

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
  const { user, tickets, openAuthModal } = useAccount();
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    () => initialTicketId ?? null
  );

  useEffect(() => {
    if (initialTicketId) {
      setSelectedTicketId(initialTicketId);
    }
  }, [initialTicketId]);

  const hasActiveTicket = Boolean(
    selectedTicketId && tickets.some((ticket) => ticket.id === selectedTicketId)
  );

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
        className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold rounded-none active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
      >
        {isJa ? 'ログイン' : 'Sign In'}
      </button>
    </div>
  ) : (
    <div className={hasActiveTicket ? 'space-y-3' : 'space-y-6'}>
      {hasActiveTicket ? (
        <div className="flex items-center">
          <button
            type="button"
            data-testid="ticket-back-to-list-btn"
            onClick={() => setSelectedTicketId(null)}
            className="group/back inline-flex items-center gap-1.5 py-1 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="relative inline-block pb-0.5">
              {isJa ? 'チケット一覧に戻る' : 'Back to Tickets'}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/back:scale-x-100 group-focus-visible/back:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80"
              />
            </span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
              {isJa ? 'マイチケット' : 'My Tickets'}
            </h1>
            <span className="text-sm font-semibold tabular-nums text-[#71717A]">
              ({tickets.length})
            </span>
          </div>

          <button
            type="button"
            data-testid="tickets-page-new-btn"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold rounded-none active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap focus-visible:outline-none"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.3} aria-hidden="true" />
            <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
          </button>
        </div>
      )}

      <SupportTicketWorkspace
        initialTicketId={initialTicketId}
        selectedTicketId={selectedTicketId}
        onSelectedTicketIdChange={setSelectedTicketId}
        diagnosticsPreviewText={resolvedDiagnosticsPreview}
        createModalOpen={createModalOpen}
        onCreateModalOpenChange={setCreateModalOpen}
        hideHeaderBar
        hideBackButtonInChat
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
              className="group/back inline-flex items-center gap-2 py-1 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="relative inline-block pb-0.5">
                {isJa ? '戻る' : 'Back'}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/back:scale-x-100 group-focus-visible/back:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80"
                />
              </span>
            </button>
          </div>
        </header>

        <main
          className={`flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 ${
            hasActiveTicket ? 'pt-4 pb-8' : 'pt-8 pb-16'
          }`}
        >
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

      <main
        className={`flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 ${
          hasActiveTicket ? 'pt-4 lg:pt-5 pb-10' : 'pt-10 lg:pt-14 pb-20'
        }`}
      >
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
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            {onOpenContact && (
              <a
                href={`${prefix}/contact`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenContact();
                }}
                className={FOOTER_LINK_CLASS}
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerContact}
                  <span aria-hidden="true" className={FOOTER_UNDERLINE_CLASS} />
                </span>
              </a>
            )}
            {onOpenCommunity && (
              <a
                href={`${prefix}/community`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenCommunity();
                }}
                className={FOOTER_LINK_CLASS}
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerDiscord}
                  <span aria-hidden="true" className={FOOTER_UNDERLINE_CLASS} />
                </span>
              </a>
            )}
            {onOpenTerms && (
              <a
                href={`${prefix}/terms`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenTerms();
                }}
                className={FOOTER_LINK_CLASS}
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerTerms}
                  <span aria-hidden="true" className={FOOTER_UNDERLINE_CLASS} />
                </span>
              </a>
            )}
            {onOpenPrivacy && (
              <a
                href={`${prefix}/privacy`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPrivacy();
                }}
                className={FOOTER_LINK_CLASS}
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerPrivacy}
                  <span aria-hidden="true" className={FOOTER_UNDERLINE_CLASS} />
                </span>
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
