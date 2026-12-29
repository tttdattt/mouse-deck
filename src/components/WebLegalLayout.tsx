import React, { useCallback } from 'react';
import { motion } from 'motion/react';
import { Language, useI18n } from '../i18n';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface WebLegalAnchorItem {
  id: string;
  num: string;
  label: string;
}

export interface WebLegalLayoutProps {
  pageId: 'terms' | 'privacy' | 'contact';
  kicker: string;
  title: string;
  subtitle?: React.ReactNode;
  subtitleClassName?: string;
  lastUpdatedLabel?: string;
  lastUpdatedDate?: string;
  backToHomeLabel?: string;
  navAriaLabel?: string;
  anchors?: WebLegalAnchorItem[];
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
  headerMaxWidthClass?: string;
  headerBottomPaddingClass?: string;
  children: React.ReactNode;
}

export const WebLegalLayout: React.FC<WebLegalLayoutProps> = ({
  pageId,
  title,
  subtitle,
  subtitleClassName = 'max-w-[70ch] [word-break:auto-phrase]',
  lastUpdatedLabel,
  lastUpdatedDate,
  navAriaLabel,
  anchors,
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
  headerMaxWidthClass = '',
  headerBottomPaddingClass = 'pb-10',
  children,
}) => {
  const { lang, t } = useI18n();
  const communityHref = lang === 'ja' ? '/jp/community' : '/en/community';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const handleCommunityLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenCommunity) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenCommunity();
    },
    [onOpenCommunity]
  );

  const handleContactLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenContact) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenContact();
    },
    [onOpenContact]
  );

  const handleTermsLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenTerms) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenTerms();
    },
    [onOpenTerms]
  );

  const handlePrivacyLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenPrivacy) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenPrivacy();
    },
    [onOpenPrivacy]
  );

  const handleJumpToSection = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
      e.preventDefault();
      const target = document.getElementById(sectionId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    []
  );

  return (
    <div
      data-testid={`web-${pageId}-page`}
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage={pageId}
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

      <main className="flex-1 w-full">
        {/* Page Header + Optional In-Page Anchor Navigation */}
        <section
          className={`w-full ${headerMaxWidthClass} px-5 sm:px-8 lg:px-10 xl:px-12 pt-14 lg:pt-20 ${headerBottomPaddingClass}`}
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
                {title}
              </h1>
              {lastUpdatedLabel && lastUpdatedDate && (
                <div
                  data-testid={`${pageId}-last-updated`}
                  className="text-xs font-medium text-[#A1A1AA] tabular-nums"
                >
                  {lastUpdatedLabel}: {lastUpdatedDate}
                </div>
              )}
            </div>

            {subtitle && (
              <p className={`mt-4 text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed ${subtitleClassName}`}>
                {subtitle}
              </p>
            )}

            {anchors && anchors.length > 0 && (
              <nav
                aria-label={navAriaLabel}
                data-testid={`${pageId}-section-nav`}
                className="mt-7 pt-5 border-t border-white/[0.08] flex flex-wrap items-center gap-x-6 gap-y-2.5"
              >
                {anchors.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    data-testid={`${pageId}-nav-${item.id}`}
                    onClick={(e) => handleJumpToSection(e, item.id)}
                    className="group inline-flex items-center gap-2 text-xs sm:text-[13px] text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <span className="text-xs font-semibold tabular-nums text-[#A1A1AA] group-hover:text-[#FF5500] transition-colors">
                      {item.num}
                    </span>
                    <span>{item.label}</span>
                  </a>
                ))}
              </nav>
            )}
          </motion.div>
        </section>

        {children}
      </main>

      {/* Unified Quiet Footer */}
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
            <a
              href={contactHref}
              data-testid={`${pageId}-footer-contact-link`}
              aria-current={pageId === 'contact' ? 'page' : undefined}
              onClick={handleContactLinkClick}
              className={`group/link transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                pageId === 'contact'
                  ? 'text-[#F4F4F6] font-medium'
                  : 'text-[#8E8E96] hover:text-[#F4F4F6]'
              }`}
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerContact}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={communityHref}
              data-testid={`${pageId}-footer-discord-link`}
              onClick={handleCommunityLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerDiscord}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={termsHref}
              data-testid={`${pageId}-footer-terms-link`}
              aria-current={pageId === 'terms' ? 'page' : undefined}
              onClick={handleTermsLinkClick}
              className={`group/link transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                pageId === 'terms'
                  ? 'text-[#F4F4F6] font-medium'
                  : 'text-[#8E8E96] hover:text-[#F4F4F6]'
              }`}
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerTerms}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={privacyHref}
              data-testid={`${pageId}-footer-privacy-link`}
              aria-current={pageId === 'privacy' ? 'page' : undefined}
              onClick={handlePrivacyLinkClick}
              className={`group/link transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                pageId === 'privacy'
                  ? 'text-[#F4F4F6] font-medium'
                  : 'text-[#8E8E96] hover:text-[#F4F4F6]'
              }`}
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerPrivacy}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
