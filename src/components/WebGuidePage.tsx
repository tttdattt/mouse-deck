import React, { useCallback } from 'react';
import { motion } from 'motion/react';
import { Language, useI18n } from '../i18n';
import { WebSiteHeader } from './WebSiteHeader';
import { GuideContent } from './GuideContent';

export interface WebGuidePageProps {
  onBackToHome: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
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

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const WebGuidePage: React.FC<WebGuidePageProps> = ({
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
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

  const aboutHref = isJa ? '/jp/about' : '/en/about';
  const communityHref = isJa ? '/jp/community' : '/en/community';
  const contactHref = isJa ? '/jp/contact' : '/en/contact';
  const termsHref = isJa ? '/jp/terms' : '/en/terms';
  const privacyHref = isJa ? '/jp/privacy' : '/en/privacy';

  const makeSpaHandler = useCallback(
    (cb?: () => void) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!cb) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      cb();
    },
    []
  );

  return (
    <div
      data-testid="web-guide-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="guide"
        onBackToHome={onBackToHome}
        onOpenDevices={onOpenDevices}
        onOpenFinder={onOpenFinder}
        onOpenCompare={onOpenCompare}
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
            className="max-w-3xl space-y-3"
          >
            <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {isJa ? '使い方ガイド' : 'User Guide'}
            </h1>
            <p className="text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
              {isJa
                ? 'ダウンロードから初回起動、日々の設定やバッテリー管理までの流れをまとめました。'
                : 'Everything from first launch to daily tuning, battery learning, and built-in tools.'}
            </p>
          </motion.div>
        </section>

        {/* Web-Only 3-Step Getting Started (Download -> SmartScreen -> Plug in) */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 space-y-8">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold tracking-[0.1em] uppercase text-[#FF5500]">
                {isJa ? 'はじめ方' : 'GETTING STARTED'}
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                {isJa ? '3ステップですぐに起動' : 'Up and Running in 3 Steps'}
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12 pt-2">
              {/* STEP 1 */}
              <div className="space-y-4">
                <div className="text-xs font-semibold tabular-nums tracking-[0.1em] text-[#FF5500]">
                  STEP 1
                </div>
                <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                  {isJa ? '.exe をダウンロード' : 'Download the .exe'}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                  {isJa
                    ? 'トップページから単体実行ファイル（.exe）をダウンロード。インストール不要で好きなフォルダから起動できます。'
                    : 'Download the portable single .exe from the homepage. No installer required—run it from any folder.'}
                </p>
              </div>

              {/* STEP 2 + SmartScreen Mini Diagram */}
              <div className="space-y-4">
                <div className="text-xs font-semibold tabular-nums tracking-[0.1em] text-[#FF5500]">
                  STEP 2
                </div>
                <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                  {isJa ? '初回起動の警告画面を通過' : 'Pass Windows SmartScreen'}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                  {isJa
                    ? '青い警告が出た場合は「詳細情報」を押し、表示された「実行」をクリックすると起動します。'
                    : 'If Windows shows a SmartScreen prompt, click "More info" and then "Run anyway".'}
                </p>

                {/* Minimalist SmartScreen Mini Diagram */}
                <svg
                  viewBox="0 0 320 118"
                  fill="none"
                  aria-hidden="true"
                  className="w-full max-w-[320px] h-auto select-none pt-1"
                >
                  <rect x="1" y="1" width="318" height="116" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.1)" />
                  <rect x="1" y="1" width="318" height="24" rx="2" fill="#1D3557" fillOpacity="0.65" />
                  <text x="14" y="17" fill="#E4E4E7" fontSize="9.5" fontWeight="600" fontFamily="sans-serif">
                    {isJa ? 'Windows によって PC が保護されました' : 'Windows protected your PC'}
                  </text>
                  <text x="14" y="46" fill="#A1A1AA" fontSize="9.5" fontFamily="sans-serif">
                    MOUSE DECK.exe
                  </text>

                  {/* 1. More Info */}
                  <text x="14" y="68" fill="#FF5500" fontSize="10" fontWeight="600" textDecoration="underline" fontFamily="sans-serif">
                    {isJa ? '① 詳細情報' : '1. More info'}
                  </text>

                  {/* Arrow to Run */}
                  <path d="M84 65 H114 L122 86" stroke="#FF5500" strokeOpacity="0.7" strokeWidth="1.2" strokeDasharray="2 2" />

                  {/* 2. Run anyway button */}
                  <rect x="128" y="76" width="84" height="24" rx="2" fill="#FF5500" />
                  <text x="170" y="92" textAnchor="middle" fill="#111113" fontSize="10" fontWeight="700" fontFamily="sans-serif">
                    {isJa ? '② 実行' : '2. Run anyway'}
                  </text>

                  {/* Don't run muted button */}
                  <rect x="220" y="76" width="84" height="24" rx="2" fill="rgba(255,255,255,0.06)" />
                  <text x="262" y="92" textAnchor="middle" fill="#71717A" fontSize="9.5" fontFamily="sans-serif">
                    {isJa ? '実行しない' : "Don't run"}
                  </text>
                </svg>
              </div>

              {/* STEP 3 */}
              <div className="space-y-4">
                <div className="text-xs font-semibold tabular-nums tracking-[0.1em] text-[#FF5500]">
                  STEP 3
                </div>
                <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                  {isJa ? 'マウスを接続して自動認識' : 'Plug In & Auto-Detect'}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                  {isJa
                    ? 'USB ドングルまたは有線ケーブルを接続すると自動で機種を検出し、コレクション画面に表示されます。'
                    : 'Connect your USB receiver or cable—your mouse is automatically recognized and ready to tune.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Shared 4-Section Feature Guide */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-4xl px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16">
            <GuideContent lang={lang} mode="all" />
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-8 flex flex-col sm:flex-row sm:items-center justify-end gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <a
              href={aboutHref}
              onClick={makeSpaHandler(onOpenAbout)}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerAboutLinkLabel}
            </a>

            <a
              href={contactHref}
              onClick={makeSpaHandler(onOpenContact)}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerContact}
            </a>

            <a
              href={communityHref}
              onClick={makeSpaHandler(onOpenCommunity)}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerDiscord}
            </a>

            <a
              href={termsHref}
              onClick={makeSpaHandler(onOpenTerms)}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerTerms}
            </a>

            <a
              href={privacyHref}
              onClick={makeSpaHandler(onOpenPrivacy)}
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
