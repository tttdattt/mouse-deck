import React, { useCallback } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { Language, useI18n } from '../i18n';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

export interface WebLegalAnchorItem {
  id: string;
  num: string;
  label: string;
}

export interface WebLegalLayoutProps {
  pageId: 'terms' | 'privacy' | 'contact';
  kicker: string;
  title: string;
  subtitle: string;
  lastUpdatedLabel?: string;
  lastUpdatedDate?: string;
  backToHomeLabel: string;
  navAriaLabel?: string;
  anchors?: WebLegalAnchorItem[];
  onBackToHome: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  headerMaxWidthClass?: string;
  headerBottomPaddingClass?: string;
  children: React.ReactNode;
}

export const WebLegalLayout: React.FC<WebLegalLayoutProps> = ({
  pageId,
  kicker,
  title,
  subtitle,
  lastUpdatedLabel,
  lastUpdatedDate,
  backToHomeLabel,
  navAriaLabel,
  anchors,
  onBackToHome,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  headerMaxWidthClass = 'max-w-[920px]',
  headerBottomPaddingClass = 'pb-10',
  children,
}) => {
  const { lang, setLang, t } = useI18n();
  const homeHref = lang === 'ja' ? '/jp' : '/en';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const handleChangeLang = useCallback(
    (nextLang: Language) => {
      if (onSelectLang) {
        onSelectLang(nextLang);
      } else {
        setLang(nextLang);
      }
    },
    [onSelectLang, setLang]
  );

  const handleHomeLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onBackToHome();
    },
    [onBackToHome]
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
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <a
            href={homeHref}
            data-testid={`${pageId}-brand-home-link`}
            onClick={handleHomeLinkClick}
            className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
          >
            <span className="w-2 h-2 bg-[#FF5500] shrink-0" aria-hidden="true" />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-[#F4F4F6] hover:text-white uppercase transition-colors duration-150">
              MOUSE DECK
            </span>
          </a>

          <div className="flex items-center gap-4 sm:gap-5 shrink-0">
            <a
              href={homeHref}
              data-testid={`${pageId}-back-home-link`}
              onClick={handleHomeLinkClick}
              className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{backToHomeLabel}</span>
            </a>

            <div
              role="group"
              aria-label={t.webLanding.langSwitchAria}
              className="inline-flex items-center gap-1.5 text-xs font-mono tracking-wide shrink-0"
            >
              {LANG_OPTIONS.map((opt, idx) => {
                const active = lang === opt.value;
                return (
                  <React.Fragment key={opt.value}>
                    {idx > 0 && (
                      <span className="text-white/25 select-none" aria-hidden="true">
                        /
                      </span>
                    )}
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleChangeLang(opt.value)}
                      className={`px-0.5 py-0.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                        active
                          ? 'text-[#F4F4F6] font-medium'
                          : 'text-[#71717A] hover:text-[#D4D4D8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Page Header + Optional In-Page Anchor Navigation */}
        <section
          className={`w-full ${headerMaxWidthClass} mx-auto px-6 lg:px-10 pt-14 lg:pt-20 ${headerBottomPaddingClass}`}
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono text-[11px] tracking-[0.2em] text-[#FF5500] uppercase">
                {kicker}
              </div>
              {lastUpdatedLabel && lastUpdatedDate && (
                <div
                  data-testid={`${pageId}-last-updated`}
                  className="font-mono text-xs text-[#71717A] tabular-nums"
                >
                  {lastUpdatedLabel}: {lastUpdatedDate}
                </div>
              )}
            </div>

            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {title}
            </h1>

            <p className="mt-4 text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed max-w-[70ch]">
              {subtitle}
            </p>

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
                    <span className="font-mono text-[11px] text-[#71717A] group-hover:text-[#FF5500] transition-colors">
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
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <a
            href={homeHref}
            onClick={handleHomeLinkClick}
            className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.18em] text-[#F4F4F6] hover:text-[#FF5500] uppercase transition-colors duration-150"
          >
            <span className="w-1.5 h-1.5 bg-[#FF5500]" aria-hidden="true" />
            <span>MOUSE DECK</span>
          </a>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <a
              href={contactHref}
              data-testid={`${pageId}-footer-contact-link`}
              aria-current={pageId === 'contact' ? 'page' : undefined}
              onClick={handleContactLinkClick}
              className={`transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                pageId === 'contact'
                  ? 'text-[#F4F4F6] font-medium'
                  : 'text-[#8E8E96] hover:text-[#F4F4F6]'
              }`}
            >
              {t.webLanding.footerContact}
            </a>

            <a
              href={termsHref}
              data-testid={`${pageId}-footer-terms-link`}
              aria-current={pageId === 'terms' ? 'page' : undefined}
              onClick={handleTermsLinkClick}
              className={`transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                pageId === 'terms'
                  ? 'text-[#F4F4F6] font-medium'
                  : 'text-[#8E8E96] hover:text-[#F4F4F6]'
              }`}
            >
              {t.webLanding.footerTerms}
            </a>

            <a
              href={privacyHref}
              data-testid={`${pageId}-footer-privacy-link`}
              aria-current={pageId === 'privacy' ? 'page' : undefined}
              onClick={handlePrivacyLinkClick}
              className={`transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500] ${
                pageId === 'privacy'
                  ? 'text-[#F4F4F6] font-medium'
                  : 'text-[#8E8E96] hover:text-[#F4F4F6]'
              }`}
            >
              {t.webLanding.footerPrivacy}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
