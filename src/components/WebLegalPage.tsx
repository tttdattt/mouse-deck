import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Language, useI18n } from '../i18n';

export interface WebLegalPageProps {
  onBackToHome: () => void;
  onSelectLang?: (nextLang: Language) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const GITHUB_REPO_URL = 'https://github.com/tttdattt/mouse-deck';
const GITHUB_ISSUES_URL = 'https://github.com/tttdattt/mouse-deck/issues';
const LEGAL_CONTACT_DISCORD_ID = 'dr3ko';

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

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

export const WebLegalPage: React.FC<WebLegalPageProps> = ({ onBackToHome, onSelectLang }) => {
  const { lang, setLang, t } = useI18n();
  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const discordTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  const homeHref = lang === 'ja' ? '/jp' : '/en';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (discordTimerRef.current !== null) {
        window.clearTimeout(discordTimerRef.current);
      }
    };
  }, []);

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

  const handleCopyDiscord = useCallback(async () => {
    const ok = await copyTextToClipboard(LEGAL_CONTACT_DISCORD_ID);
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

  const anchorLinks = [
    { id: 'terms', num: '01–03', label: t.webLegal.navTerms },
    { id: 'privacy', num: '04', label: t.webLegal.navPrivacy },
    { id: 'external', num: '05', label: t.webLegal.navExternal },
  ];

  return (
    <div
      data-testid="web-legal-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <a
            href={homeHref}
            data-testid="legal-brand-home-link"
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
              data-testid="legal-back-home-link"
              onClick={handleHomeLinkClick}
              className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t.webLegal.backToHome}</span>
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
                {t.webLegal.kicker}
              </div>
              <div
                data-testid="legal-last-updated"
                className="font-mono text-xs text-[#71717A] tabular-nums"
              >
                {t.webLegal.lastUpdatedLabel}: {t.webLegal.lastUpdatedDate}
              </div>
            </div>

            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {t.webLegal.title}
            </h1>

            <p className="mt-4 text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed max-w-[70ch]">
              {t.webLegal.subtitle}
            </p>

            {/* On-Page Section Jump Links */}
            <nav
              aria-label={t.webLegal.navAria}
              data-testid="legal-section-nav"
              className="mt-7 pt-5 border-t border-white/[0.08] flex flex-wrap items-center gap-x-6 gap-y-2.5"
            >
              {anchorLinks.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  data-testid={`legal-nav-${item.id}`}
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

        {/* 01. Positioning & Trademarks */}
        <section id="terms" className="w-full border-t border-white/[0.08] scroll-mt-20">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="font-mono text-[11px] text-[#71717A] tracking-[0.14em] uppercase">
                01
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webLegal.section1Heading}
              </h2>
            </div>
            <div className="md:col-span-8 space-y-3.5 text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
              {t.webLegal.section1Paragraphs.map((paragraph, idx) => (
                <p key={`s1-${idx}`}>{paragraph}</p>
              ))}
            </div>
          </div>
        </section>

        {/* 02. Terms of Use & Disclaimer (AS-IS + Anti-Cheat Notice) */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="font-mono text-[11px] text-[#71717A] tracking-[0.14em] uppercase">
                02
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webLegal.section2Heading}
              </h2>
            </div>
            <div className="md:col-span-8 space-y-4">
              <div className="space-y-3.5 text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
                {t.webLegal.section2Paragraphs.map((paragraph, idx) => (
                  <p key={`s2-${idx}`}>{paragraph}</p>
                ))}
              </div>

              <div className="mt-2 border-l-2 border-[#FF5500] bg-[#16161A] px-4 py-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-[#F4F4F6]">
                  <ShieldAlert
                    className="w-3.5 h-3.5 text-[#FF5500] shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t.webLegal.section2AntiCheatTitle}</span>
                </div>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                  {t.webLegal.section2AntiCheatBody}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 03. Prohibited Acts */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="font-mono text-[11px] text-[#71717A] tracking-[0.14em] uppercase">
                03
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webLegal.section3Heading}
              </h2>
            </div>
            <div className="md:col-span-8 space-y-4">
              <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
                {t.webLegal.section3Lead}
              </p>
              <ul className="space-y-2.5 text-sm text-[#D4D4D8] leading-relaxed">
                {t.webLegal.section3Items.map((item, idx) => (
                  <li key={`s3-${idx}`} className="flex items-start gap-3">
                    <span
                      className="mt-2 w-1.5 h-1.5 bg-[#71717A] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 04. Privacy Policy */}
        <section id="privacy" className="w-full border-t border-white/[0.08] scroll-mt-20">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-12 lg:py-14 space-y-7">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
              <div className="md:col-span-4">
                <div className="font-mono text-[11px] text-[#71717A] tracking-[0.14em] uppercase">
                  04
                </div>
                <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                  {t.webLegal.section4Heading}
                </h2>
              </div>
              <div className="md:col-span-8">
                <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
                  {t.webLegal.section4Lead}
                </p>
              </div>
            </div>

            {/* Structured Data Handling Matrix */}
            <div className="border border-white/[0.08] divide-y divide-white/[0.08] bg-[#141417]/75">
              {/* Desktop Anonymous Telemetry */}
              <div className="p-6 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                    {t.webLegal.section4TelemetryTitle}
                  </h3>
                  <span className="font-mono text-[11px] text-[#FF5500] tracking-wide">
                    {t.webLegal.section4TelemetryBadge}
                  </span>
                </div>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                  {t.webLegal.section4TelemetryBody}
                </p>
                <ul className="pt-1 space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                  {t.webLegal.section4TelemetryItems.map((item, idx) => (
                    <li key={`s4-tel-${idx}`} className="flex items-start gap-2.5">
                      <span
                        className="mt-1.5 w-1.5 h-1.5 bg-[#FF5500]/80 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Strictly Never Collected */}
              <div className="p-6 space-y-3.5">
                <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                  {t.webLegal.section4NeverTitle}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                  {t.webLegal.section4NeverBody}
                </p>
                <ul className="pt-1 space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                  {t.webLegal.section4NeverItems.map((item, idx) => (
                    <li key={`s4-never-${idx}`} className="flex items-start gap-2.5">
                      <span
                        className="font-mono text-[11px] text-[#71717A] leading-5 shrink-0 select-none"
                        aria-hidden="true"
                      >
                        —
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Local-Only Storage + Website Download Stats */}
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
                <div className="p-6 space-y-2.5">
                  <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                    {t.webLegal.section4LocalTitle}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                    {t.webLegal.section4LocalBody}
                  </p>
                </div>
                <div className="p-6 space-y-2.5">
                  <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                    {t.webLegal.section4WebsiteTitle}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                    {t.webLegal.section4WebsiteBody}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 05. External Connections, Amendments & Contact */}
        <section id="external" className="w-full border-t border-white/[0.08] scroll-mt-20">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-12 lg:py-16 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="font-mono text-[11px] text-[#71717A] tracking-[0.14em] uppercase">
                05
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webLegal.section5Heading}
              </h2>
            </div>

            <div className="md:col-span-8 space-y-8">
              {/* External Endpoints */}
              <div className="space-y-3">
                <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                  {t.webLegal.section5EndpointsTitle}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                  {t.webLegal.section5EndpointsLead}
                </p>
                <div className="border border-white/[0.08] bg-[#141417]/75 divide-y divide-white/[0.08]">
                  {t.webLegal.section5Endpoints.map((ep) => (
                    <div
                      key={ep.service}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-5"
                    >
                      <span className="font-mono text-xs font-medium text-[#F4F4F6] sm:w-40 shrink-0">
                        {ep.service}
                      </span>
                      <span className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                        {ep.purpose}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Policy Amendments */}
              <div className="space-y-2">
                <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                  {t.webLegal.section5AmendmentTitle}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                  {t.webLegal.section5AmendmentBody}
                </p>
              </div>

              {/* Contact Channels */}
              <div className="space-y-3">
                <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                  {t.webLegal.section5ContactTitle}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                  {t.webLegal.section5ContactBody}
                </p>

                <div className="border border-white/[0.08] bg-[#18181B]/60 divide-y divide-white/[0.08] font-mono text-xs">
                  {/* GitHub Issues */}
                  <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="legal-contact-github-issues"
                    className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors duration-150 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-[#71717A] w-28 shrink-0">
                        {t.webLegal.contactGithubIssuesLabel}
                      </span>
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
                      <span className="text-[#71717A] w-28 shrink-0">
                        {t.webLegal.contactDiscordLabel}
                      </span>
                      <span
                        data-testid="legal-contact-discord-id"
                        className="text-[#F4F4F6] truncate"
                      >
                        {LEGAL_CONTACT_DISCORD_ID}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="legal-copy-discord-btn"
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
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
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

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150"
          >
            <span>{t.webLanding.footerGithub}</span>
            <svg
              width="10"
              height="10"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden="true"
              className="shrink-0 opacity-75"
            >
              <path
                d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="square"
              />
            </svg>
          </a>
        </div>
      </footer>
    </div>
  );
};
