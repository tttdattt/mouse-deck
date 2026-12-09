import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { Language, useI18n } from '../i18n';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const GITHUB_ISSUES_URL = 'https://github.com/tttdattt/mouse-deck/issues';
const DEVELOPER_DISCORD_ID = 'dr.3ko_';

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
  pageId: 'terms' | 'privacy';
  kicker: string;
  title: string;
  subtitle: string;
  lastUpdatedLabel: string;
  lastUpdatedDate: string;
  backToHomeLabel: string;
  navAriaLabel: string;
  anchors: WebLegalAnchorItem[];
  onBackToHome: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  children: React.ReactNode;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const WebLegalContactBox: React.FC<{
  testIdPrefix: 'terms' | 'privacy';
  githubIssuesLabel: string;
  discordLabel: string;
}> = ({ testIdPrefix, githubIssuesLabel, discordLabel }) => {
  const { t } = useI18n();
  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const discordTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (discordTimerRef.current !== null) {
        window.clearTimeout(discordTimerRef.current);
      }
    };
  }, []);

  const handleCopyDiscord = useCallback(async () => {
    const ok = await copyTextToClipboard(DEVELOPER_DISCORD_ID);
    if (!ok || !mountedRef.current) return;
    setCopiedDiscord(true);
    if (discordTimerRef.current !== null) {
      window.clearTimeout(discordTimerRef.current);
    }
    discordTimerRef.current = window.setTimeout(() => {
      discordTimerRef.current = null;
      if (mountedRef.current) setCopiedDiscord(false);
    }, 2200);
  }, []);

  return (
    <div className="border border-white/[0.08] bg-[#18181B]/60 divide-y divide-white/[0.08] font-mono text-xs">
      {/* GitHub Issues */}
      <a
        href={GITHUB_ISSUES_URL}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`${testIdPrefix}-contact-github-issues`}
        className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors duration-150 group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[#71717A] w-28 shrink-0">{githubIssuesLabel}</span>
          <span className="text-[#F4F4F6] group-hover:text-[#FF5500] transition-colors truncate">
            tttdattt/mouse-deck/issues
          </span>
        </div>
        <svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="shrink-0 text-[#71717A] group-hover:text-[#FF5500] transition-colors"
        >
          <path
            d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="square"
          />
        </svg>
      </a>

      {/* Developer Discord (click-to-copy) */}
      <div className="px-5 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[#71717A] w-28 shrink-0">{discordLabel}</span>
          <span
            data-testid={`${testIdPrefix}-contact-discord-id`}
            className="text-[#F4F4F6] truncate"
          >
            {DEVELOPER_DISCORD_ID}
          </span>
        </div>
        <button
          type="button"
          data-testid={`${testIdPrefix}-copy-discord-btn`}
          aria-label={t.webLanding.copyDiscordAria}
          onClick={() => void handleCopyDiscord()}
          className={`px-2.5 py-1 border text-[11px] transition-colors duration-150 active:scale-[0.96] cursor-pointer shrink-0 focus-visible:outline-none ${
            copiedDiscord
              ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10'
              : 'border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
          }`}
        >
          {copiedDiscord ? t.webLanding.copiedBtn : t.webLanding.copyBtn}
        </button>
      </div>
    </div>
  );
};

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
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  children,
}) => {
  const { lang, setLang, t } = useI18n();
  const homeHref = lang === 'ja' ? '/jp' : '/en';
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
        {/* Page Header + In-Page Anchor Navigation */}
        <section className="w-full max-w-[920px] mx-auto px-6 lg:px-10 pt-14 lg:pt-20 pb-10">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-mono text-[11px] tracking-[0.2em] text-[#FF5500] uppercase">
                {kicker}
              </div>
              <div
                data-testid={`${pageId}-last-updated`}
                className="font-mono text-xs text-[#71717A] tabular-nums"
              >
                {lastUpdatedLabel}: {lastUpdatedDate}
              </div>
            </div>

            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {title}
            </h1>

            <p className="mt-4 text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed max-w-[70ch]">
              {subtitle}
            </p>

            {/* On-Page Section Jump Links (01–04) */}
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
