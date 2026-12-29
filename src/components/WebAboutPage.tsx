import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, Code2, Copy, Crosshair, ExternalLink, Feather, LayoutGrid } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';

export interface WebAboutPageProps {
  onBackToHome: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenCommunity?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const GITHUB_REPO_URL = 'https://github.com/tttdattt/mouse-deck';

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
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onEnterDemo,
  onOpenCommunity,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, t } = useI18n();
  const [copiedGithubUrl, setCopiedGithubUrl] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyGithubUrl = useCallback(async () => {
    const ok = await copyTextToClipboard(GITHUB_REPO_URL);
    if (!ok || !mountedRef.current) return;
    setCopiedGithubUrl(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      if (mountedRef.current) setCopiedGithubUrl(false);
    }, 2200);
  }, []);

  const guideHref = lang === 'ja' ? '/jp/guide' : '/en/guide';
  const communityHref = lang === 'ja' ? '/jp/community' : '/en/community';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const handleGuideLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenGuide) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenGuide();
    },
    [onOpenGuide]
  );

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

  return (
    <div
      data-testid="web-about-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="about"
        onBackToHome={onBackToHome}
        onOpenDevices={onOpenDevices}
        onOpenFinder={onOpenFinder}
        onOpenCompare={onOpenCompare}
        onOpenGuide={onOpenGuide}
        onEnterDemo={onEnterDemo}
        onSelectLang={onSelectLang}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
      />

      <main className="flex-1 w-full">
        {/* Page Header */}
        <section className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-14 lg:pt-20 pb-10">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {t.webAbout.title}
            </h1>
          </motion.div>
        </section>

        {/* 1. 開発者について / About */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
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
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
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
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-14 space-y-7">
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

        {/* 4. GitHub */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="min-w-0 max-w-2xl space-y-2.5">
              <div>
                <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                  04
                </div>
                <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                  {t.webAbout.linksHeading}
                </h2>
              </div>
              <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85] [word-break:auto-phrase]">
                {lang === 'ja' ? (
                  <>
                    MOUSE DECK のソースコードは GitHub で公開しています。
                    <br className="hidden sm:inline" />
                    オープンソースとして、誰でもコードの閲覧や確認ができます。
                  </>
                ) : (
                  t.webAbout.linksBody
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 shrink-0">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="about-link-github"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 group focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="border-b border-white/25 group-hover:border-[#FF5500] pb-0.5 transition-colors">
                  GitHub
                </span>
                <ExternalLink
                  className="w-3.5 h-3.5 shrink-0 text-[#8E8E96] group-hover:text-[#FF5500] transition-colors"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
              </a>

              <button
                type="button"
                data-testid="about-copy-github-url-btn"
                aria-label={lang === 'ja' ? 'GitHub URL をコピー' : 'Copy GitHub URL'}
                onClick={() => void handleCopyGithubUrl()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 active:scale-[0.96] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {copiedGithubUrl ? (
                  <Check
                    className="w-3.5 h-3.5 text-[#22C55E] shrink-0"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                ) : (
                  <Copy
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <span>{lang === 'ja' ? 'URL をコピー' : 'Copy URL'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* 5. アプリガイド / App Guide */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="min-w-0 max-w-2xl space-y-2.5">
              <div>
                <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                  05
                </div>
                <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                  {lang === 'ja' ? 'アプリガイド' : 'App Guide'}
                </h2>
              </div>
              <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85] break-keep [word-break:auto-phrase]">
                {lang === 'ja'
                  ? '初回起動から基本設定・バッテリー学習・便利ツールの使い方をまとめています。'
                  : 'Read the step-by-step guide for first launch, tuning, battery learning, and built-in tools.'}
              </p>
            </div>

            <a
              href={guideHref}
              onClick={handleGuideLinkClick}
              data-testid="about-link-guide"
              className="w-fit inline-flex items-center gap-2 text-sm font-semibold text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 group shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="border-b border-white/25 group-hover:border-[#FF5500] pb-0.5 transition-colors">
                {lang === 'ja' ? 'アプリガイドを見る' : 'Open App Guide'}
              </span>
              <ArrowRight
                className="w-3.5 h-3.5 shrink-0 text-[#8E8E96] group-hover:text-[#FF5500] transition-colors"
                strokeWidth={1.85}
                aria-hidden="true"
              />
            </a>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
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
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerContact}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={communityHref}
              data-testid="about-footer-discord-link"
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
              data-testid="about-footer-terms-link"
              onClick={handleTermsLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerTerms}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={privacyHref}
              data-testid="about-footer-privacy-link"
              onClick={handlePrivacyLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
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
