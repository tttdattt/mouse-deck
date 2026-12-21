import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Code2, Crosshair, Feather, LayoutGrid } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL } from '../constants/links';
import { BrandLockup } from './BrandLockup';

export interface WebAboutPageProps {
  onBackToHome: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DEVELOPER_X_URL = 'https://x.com/3koN0u9a';
const DEVELOPER_X_HANDLE = '@3koN0u9a';
const DEVELOPER_DISCORD_ID = 'dr.3ko_';
const GITHUB_REPO_URL = 'https://github.com/tttdattt/mouse-deck';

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

function renderValueIcon(id: string) {
  switch (id) {
    case 'lightweight':
      return <Feather className="w-4 h-4 text-[#FF5500]" strokeWidth={1.75} aria-hidden="true" />;
    case 'clean':
      return (
        <LayoutGrid className="w-4 h-4 text-[#FF5500]" strokeWidth={1.75} aria-hidden="true" />
      );
    case 'accurate':
      return <Crosshair className="w-4 h-4 text-[#FF5500]" strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <Code2 className="w-4 h-4 text-[#FF5500]" strokeWidth={1.75} aria-hidden="true" />;
  }
}

export const WebAboutPage: React.FC<WebAboutPageProps> = ({
  onBackToHome,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
}) => {
  const { lang, setLang, t } = useI18n();
  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const discordTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  const homeHref = lang === 'ja' ? '/jp' : '/en';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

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
    <div
      data-testid="web-about-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <a
            href={homeHref}
            data-testid="about-brand-home-link"
            onClick={handleHomeLinkClick}
            className="inline-flex items-center select-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
          >
            <BrandLockup size="md" />
          </a>

          <div className="flex items-center gap-4 sm:gap-5 shrink-0">
            <a
              href={homeHref}
              data-testid="about-back-home-link"
              onClick={handleHomeLinkClick}
              className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t.webAbout.backToHome}</span>
            </a>

            <div
              role="group"
              aria-label={t.webLanding.langSwitchAria}
              className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide shrink-0"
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
                          ? 'text-[#F4F4F6] font-semibold'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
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
        {/* Page Header */}
        <section className="w-full max-w-[920px] mx-auto px-6 lg:px-10 pt-14 lg:pt-20 pb-10">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            <div className="text-xs font-semibold tracking-[0.14em] text-[#FF5500] uppercase">
              {t.webAbout.kicker}
            </div>
            <h1 className="mt-3 text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {t.webAbout.title}
            </h1>
          </motion.div>
        </section>

        {/* 1. 開発者について / About */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                01
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webAbout.developerHeading}
              </h2>
            </div>
            <div className="md:col-span-8">
              <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
                {t.webAbout.developerBody}
              </p>
            </div>
          </div>
        </section>

        {/* 2. 作った経緯 / Background */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                02
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webAbout.backgroundHeading}
              </h2>
            </div>
            <div className="md:col-span-8">
              <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
                {t.webAbout.backgroundBody}
              </p>
            </div>
          </div>
        </section>

        {/* 3. 意識していること / What I Care About */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-12 lg:py-14 space-y-7">
            <div>
              <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                03
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webAbout.valuesHeading}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-l border-white/[0.08]">
              {t.webAbout.values.map((item) => (
                <div
                  key={item.id}
                  data-testid={`about-value-${item.id}`}
                  className="p-6 bg-[#141417]/75 border-r border-b border-white/[0.08] space-y-3"
                >
                  <div className="w-8 h-8 border border-white/[0.1] bg-[#111113] flex items-center justify-center">
                    {renderValueIcon(item.id)}
                  </div>
                  <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6] leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. リンク / Links */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[920px] mx-auto px-6 lg:px-10 py-12 lg:py-16 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                04
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {t.webAbout.linksHeading}
              </h2>
            </div>

            <div className="md:col-span-8 space-y-5">
              <p className="text-sm text-[#A1A1AA] leading-relaxed">{t.webAbout.linksBody}</p>

              <div className="border border-white/[0.08] bg-[#18181B]/60 divide-y divide-white/[0.08] text-xs">
                {/* X (Twitter) */}
                <a
                  href={DEVELOPER_X_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="about-link-x"
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors duration-150 group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-medium text-[#A1A1AA] w-24 shrink-0">{t.webLanding.footerX}</span>
                    <span className="font-semibold text-[#F4F4F6] group-hover:text-[#FF5500] transition-colors truncate">
                      {DEVELOPER_X_HANDLE}
                    </span>
                  </div>
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 12 12"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0 text-[#A1A1AA] group-hover:text-[#FF5500] transition-colors"
                  >
                    <path
                      d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeLinecap="square"
                    />
                  </svg>
                </a>

                {/* Discord (with copy button) */}
                <div className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-medium text-[#A1A1AA] w-24 shrink-0">
                      {t.webLanding.footerDiscord}
                    </span>
                    <span className="font-semibold text-[#F4F4F6] truncate">{DEVELOPER_DISCORD_ID}</span>
                  </div>
                  <button
                    type="button"
                    data-testid="about-copy-discord-btn"
                    aria-label={t.webLanding.copyDiscordAria}
                    onClick={() => void handleCopyDiscord()}
                    className={`px-2.5 py-1 border text-xs font-medium transition-colors duration-150 active:scale-[0.96] cursor-pointer shrink-0 focus-visible:outline-none ${
                      copiedDiscord
                        ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10'
                        : 'border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
                    }`}
                  >
                    {copiedDiscord ? t.webLanding.copiedBtn : t.webLanding.copyBtn}
                  </button>
                </div>

                {/* GitHub */}
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="about-link-github"
                  className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors duration-150 group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-medium text-[#A1A1AA] w-24 shrink-0">
                      {t.webLanding.footerGithub}
                    </span>
                    <span className="font-semibold text-[#F4F4F6] group-hover:text-[#FF5500] transition-colors truncate">
                      tttdattt/mouse-deck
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
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-8 flex flex-col sm:flex-row sm:items-center justify-end gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <span
              aria-current="page"
              className="text-[#F4F4F6] font-medium whitespace-nowrap select-none"
            >
              {t.webLanding.footerAboutLinkLabel}
            </span>

            <a
              href={contactHref}
              data-testid="about-footer-contact-link"
              onClick={handleContactLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerContact}
            </a>

            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="about-footer-discord-link"
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerDiscord}
            </a>

            <a
              href={termsHref}
              data-testid="about-footer-terms-link"
              onClick={handleTermsLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerTerms}
            </a>

            <a
              href={privacyHref}
              data-testid="about-footer-privacy-link"
              onClick={handlePrivacyLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerPrivacy}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
