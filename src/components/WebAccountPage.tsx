import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Language, useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { AccountSettingsTab } from '../types/accountTicket';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';
import { AccountSettingsPanel } from './AccountSettingsPanel';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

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

export const WebAccountPage: React.FC<WebAccountPageProps> = ({
  initialTab = 'settings',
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
  const [activeTab, setActiveTab] = useState<AccountSettingsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const prefix = isJa ? '/jp' : '/en';

  const tabs: Array<{ id: AccountSettingsTab; label: string }> = [
    { id: 'settings', label: isJa ? '設定' : 'Settings' },
    { id: 'account', label: isJa ? 'アカウント設定' : 'Account Settings' },
  ];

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
                className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
              >
                {isJa ? 'ログイン' : 'Sign In'}
              </button>
            </div>
          ) : (
            <div className="space-y-10">
              <div className="space-y-6">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
                  {activeTab === 'settings'
                    ? isJa
                      ? '設定'
                      : 'Settings'
                    : isJa
                      ? 'アカウント設定'
                      : 'Account Settings'}
                </h1>

                <div
                  role="tablist"
                  aria-label={isJa ? '設定タブ' : 'Settings tabs'}
                  className="flex items-center gap-7 border-b border-white/[0.08]"
                >
                  {tabs.map((tab) => {
                    const selected = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        data-testid={`web-account-tab-${tab.id}`}
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative pb-3 text-sm font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                          selected
                            ? 'text-[#F4F4F6] font-semibold'
                            : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {tab.label}
                        {selected && (
                          <motion.span
                            layoutId="web-account-tab-underline"
                            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                            className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#FF5500]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <AccountSettingsPanel activeTab={activeTab} onSelectLang={onSelectLang} />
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
