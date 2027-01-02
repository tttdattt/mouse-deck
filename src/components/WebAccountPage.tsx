import React from 'react';
import { Language, useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { AccountSettingsTab } from '../types/accountTicket';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';
import { AccountSettingsPanel } from './AccountSettingsPanel';

export interface WebAccountPageProps {
  initialTab?: AccountSettingsTab;
  onBackToHome: () => void;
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

export const WebAccountPage: React.FC<WebAccountPageProps> = ({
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
  const { user, openAuthModal } = useAccount();

  const prefix = isJa ? '/jp' : '/en';

  return (
    <div
      data-testid="web-account-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="account"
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

      <main className="flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-10 lg:pt-14 pb-24">
        <div className="w-full max-w-3xl mx-auto">
          {!user ? (
            <div className="py-16 flex flex-col items-start gap-5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
                {isJa ? 'アカウント設定' : 'Account Settings'}
              </h1>
              <button
                type="button"
                data-testid="web-account-login-btn"
                onClick={() => openAuthModal('login')}
                className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold rounded-none active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
              >
                {isJa ? 'ログイン' : 'Sign In'}
              </button>
            </div>
          ) : (
            <div className="space-y-10">
              <div className="border-b border-white/[0.08] pb-5">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
                  {isJa ? 'アカウント設定' : 'Account Settings'}
                </h1>
              </div>

              <AccountSettingsPanel
                activeTab="account"
                includeNotificationsInAccountTab
                onSelectLang={onSelectLang}
              />
            </div>
          )}
        </div>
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
