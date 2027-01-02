import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL, handleExternalLinkClick } from '../constants/links';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';

export interface WebCommunityPageProps {
  onBackToHome: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenAbout?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const DiscordMark: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
  </svg>
);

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

export const WebCommunityPage: React.FC<WebCommunityPageProps> = ({
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onEnterDemo,
  onOpenAbout,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, t } = useI18n();
  const [copiedInvite, setCopiedInvite] = useState(false);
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

  const handleCopyInvite = useCallback(async () => {
    const ok = await copyTextToClipboard(DISCORD_INVITE_URL);
    if (!ok || !mountedRef.current) return;
    setCopiedInvite(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      if (mountedRef.current) setCopiedInvite(false);
    }, 2200);
  }, []);

  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const makeLinkHandler = (cb?: () => void) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!cb) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    cb();
  };

  const highlights =
    lang === 'ja'
      ? [
          {
            num: '01',
            title: '言語選択・サポートパネル',
            body: '参加時に日本語 / English を選べるほか、サーバー内サポートパネルからセルフヘルプの確認やチケット作成、Discord DM での返信通知を利用できます。',
          },
          {
            num: '02',
            title: 'アカウント連携ロール',
            body: 'MOUSE\u00A0DECK アカウントを Discord と連携すると、登録・実機接続状況に応じて DECK\u00A0MEMBER / DECK\u00A0USER ロールが付与されます。連携解除時はロールも自動で解除されます。',
          },
          {
            num: '03',
            title: '不具合報告・コレクション共有',
            body: '対応マウスの追加要望や不具合報告のほか、書き出したマイコレクション画像や DPI・バッテリー運用を気軽に共有できます。',
          },
        ]
      : [
          {
            num: '01',
            title: 'Language & Support Panel',
            body: 'Pick JP or EN when you join, check self-help guides or open tickets directly from the in-server support panel, and receive ticket replies via Discord DM.',
          },
          {
            num: '02',
            title: 'Account Verification Roles',
            body: 'Link your MOUSE\u00A0DECK Account with Discord to receive DECK\u00A0MEMBER or DECK\u00A0USER roles. Unlinking Discord in Account Settings automatically removes these roles.',
          },
          {
            num: '03',
            title: 'Requests & Collections',
            body: 'Submit bug reports and new mouse requests, or share your exported collection showcase images, DPI setups, and battery workflows.',
          },
        ];

  return (
    <div
      data-testid="web-community-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#5865F2]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="community"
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

      <main className="flex-1 w-full flex flex-col">
        {/* Full-Width Discord Hero Band */}
        <section className="relative w-full overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-gradient-to-b from-[#5865F2]/[0.09] via-[#5865F2]/[0.03] to-transparent"
          />

          <div className="relative w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-16 sm:pt-24 lg:pt-28 pb-16 sm:pb-20">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="max-w-3xl"
            >
              <div className="flex items-center gap-3.5 sm:gap-4">
                <DiscordMark className="w-8 h-8 sm:w-10 sm:h-10 text-[#8B95FF] shrink-0" />
                <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.12] text-[#F4F4F6]">
                  {lang === 'ja' ? 'MOUSE\u00A0DECK 公式 Discord' : 'Official MOUSE\u00A0DECK Discord'}
                </h1>
              </div>

              <p className="mt-6 text-sm sm:text-base text-[#A1A1AA] leading-[1.9] max-w-2xl [word-break:auto-phrase]">
                {lang === 'ja' ? (
                  <>
                    参加時の言語選択（JP / EN）やサーバー内サポートパネルでのチケット作成・セルフヘルプ確認、アカウント連携ロール（DECK&nbsp;MEMBER / DECK&nbsp;USER）に対応した公式 Discord サーバーです。
                    <br className="hidden sm:inline" />
                    どなたでも気軽にご参加いただけます。
                  </>
                ) : (
                  'Our official Discord server with join-time language selection (JP / EN), an in-server support panel for tickets and self-help, collection sharing, and account verification roles (DECK\u00A0MEMBER / DECK\u00A0USER). Everyone is welcome to join.'
                )}
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-6">
                <a
                  href={DISCORD_INVITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="community-join-discord-btn"
                  onClick={(e) => handleExternalLinkClick(e, DISCORD_INVITE_URL)}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-[#5865F2] hover:bg-[#4752C4] text-white text-sm font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]/60"
                >
                  <span>
                    {lang === 'ja' ? 'Discord サーバーに参加' : 'Join Discord Server'}
                  </span>
                  <ExternalLink
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                </a>

                <button
                  type="button"
                  data-testid="community-copy-invite-btn"
                  aria-label={lang === 'ja' ? '招待リンクをコピー' : 'Copy invite link'}
                  onClick={() => void handleCopyInvite()}
                  className="inline-flex items-center gap-2 py-2 text-xs sm:text-sm font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:text-[#8B95FF]"
                >
                  {copiedInvite ? (
                    <Check
                      className="w-4 h-4 text-[#22C55E] shrink-0"
                      strokeWidth={2.25}
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy
                      className="w-4 h-4 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <span>{lang === 'ja' ? '招待リンクをコピー' : 'Copy invite link'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Borderless 3-Column Highlights */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-14 sm:py-16 lg:py-20">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-14">
              {highlights.map((item) => (
                <div key={item.num} className="space-y-2.5">
                  <div className="text-xs font-semibold tabular-nums text-[#8B95FF] tracking-[0.1em]">
                    {item.num}
                  </div>
                  <h2 className="text-base sm:text-[17px] font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                    {item.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#A1A1AA] leading-[1.8] [word-break:auto-phrase]">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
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
            <a
              href={aboutHref}
              data-testid="community-footer-about-link"
              onClick={makeLinkHandler(onOpenAbout)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerAboutLinkLabel}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={contactHref}
              data-testid="community-footer-contact-link"
              onClick={makeLinkHandler(onOpenContact)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerContact}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <span
              aria-current="page"
              className="text-[#F4F4F6] font-medium whitespace-nowrap select-none"
            >
              {t.webLanding.footerDiscord}
            </span>

            <a
              href={termsHref}
              data-testid="community-footer-terms-link"
              onClick={makeLinkHandler(onOpenTerms)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerTerms}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={privacyHref}
              data-testid="community-footer-privacy-link"
              onClick={makeLinkHandler(onOpenPrivacy)}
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
