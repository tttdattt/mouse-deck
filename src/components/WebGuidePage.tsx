import React, { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';
import {
  GuideContent,
  GuideLightbox,
  GuideScreenshotFrame,
  GuideScreenshotItem,
} from './GuideContent';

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

type GuideTabId = 'overview' | 'setup';
type CapabilityKey = 'tuning' | 'buttons' | 'battery' | 'overlay' | 'ecosystem';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DOWNLOAD_LATEST_URL = '/api/download/latest';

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
  const [activeTab, setActiveTab] = useState<GuideTabId>('overview');
  const [zoomedImage, setZoomedImage] = useState<GuideScreenshotItem | null>(null);

  const devicesHref = isJa ? '/jp/devices' : '/en/devices';
  const finderHref = isJa ? '/jp/finder' : '/en/finder';
  const compareHref = isJa ? '/jp/compare' : '/en/compare';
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

  const shotBase = `/screenshots/${lang}`;

  const capabilities: Array<{
    id: CapabilityKey;
    title: string;
    body: string;
    screenshots: GuideScreenshotItem[];
  }> = [
    {
      id: 'tuning',
      title: isJa
        ? 'DPI・最大 8K Hz・センサー設定を本体へ直接保存'
        : 'DPI, 8K Hz & Sensor Settings Saved Onboard',
      body: isJa
        ? 'DPI ステージ・最大 8000Hz ポーリングレート・LOD・デバウンス・競技モードを 1 画面で軽快に調整できます。設定はマウス本体のオンボードメモリへ直接書き込まれるため、別の PC に繋ぎ替えてもそのまま使えます。'
        : 'Fine-tune DPI stages, up to 8000Hz polling rate, LOD, debounce, and competitive modes on one clean screen. Every change writes straight to onboard mouse memory so it stays with your mouse on any PC.',
      screenshots: [
        {
          src: `${shotBase}/home.png`,
          alt: isJa ? 'DPI・ポーリングレート・センサー設定画面' : 'DPI, polling rate and sensor settings screen',
        },
      ],
    },
    {
      id: 'buttons',
      title: isJa
        ? '写真を見ながらボタン割り当て＆マクロ'
        : 'Visual Button Remapping & Macros',
      body: isJa
        ? '手元のマウス写真と照らし合わせながら、左右クリック・サイドボタン・ホイール・底面 DPI ボタンを直感的に設定できます。連打やタイミング指定のマクロ作成にも対応しています。'
        : 'Remap main clicks, side buttons, scroll wheel, and bottom DPI buttons right alongside your mouse photo. Record timed macros and assign them cleanly to any supported button.',
      screenshots: [
        {
          src: `${shotBase}/buttons.png`,
          alt: isJa ? 'ボタン割り当て画面' : 'Button remapping screen',
        },
      ],
    },
    {
      id: 'battery',
      title: isJa
        ? '「あと何時間使えるか」を予測＆充電通知'
        : 'Remaining Runtime Forecast & Charge Alerts',
      body: isJa
        ? '普段の消費ペースを自動学習し、残り稼働時間と満充電までの目安をリアルタイムに算出します。低残量アラートや 80% 充電通知で、試合中の電池切れとバッテリー劣化を防ぎます。'
        : 'Learns your real power draw to estimate remaining hours and time until full charge in real time. Low-battery alerts and 80% charge-target notices help prevent dropouts and battery wear.',
      screenshots: [
        {
          src: `${shotBase}/battery.png`,
          alt: isJa ? 'バッテリー予測・消費ログ画面' : 'Battery prediction and usage log screen',
        },
      ],
    },
    {
      id: 'overlay',
      title: isJa
        ? 'ゲーム中も邪魔にならないミニ表示・トレイ常駐・通知'
        : 'Click-Through Overlay, Tray Residency & Notifications',
      body: isJa
        ? 'ゲーム画面上の好きな位置へ透過配置できるミニオーバーレイと、Windows タスクバー・システムトレイ表示に対応。ウィンドウを閉じても省メモリで静かに常駐し、右上の通知ベルから重要なお知らせやサポートチケットの返信も確認できます。'
        : 'Pin a subtle click-through HUD anywhere over games, or check status right from the Windows taskbar and tray. Close the main window anytime while live readings, announcements, and support ticket replies stay within reach.',
      screenshots: [
        {
          src: `${shotBase}/guide-overlay.png`,
          alt: isJa ? 'ミニオーバーレイ・トレイ常駐画面' : 'Mini overlay and tray residency',
        },
      ],
    },
    {
      id: 'ecosystem',
      title: isJa
        ? 'マウス探し・実寸比較・スタジオ画像書き出し'
        : 'Mouse Finder, True-Scale Compare & Export Studio',
      body: isJa
        ? '31 メーカー・800 機種から重さや形状で絞り込める「マウスを探す」、1:1 実寸で輪郭を重ねて比べられる「マウスを比較する」、比率・背景・ライティング・マイプリセットまで自由に整えられるコレクション画像書き出しを搭載。さらに MOUSE DECK アカウントでログインすると、Web 上でのマイコレクション閲覧・画像書き出し、OFFICIAL バッジ・既読・履歴保存付きのチャットサポートチケット、公式 Discord サーバーのロール認証（DECK MEMBER / DECK USER）まで利用できます。'
        : 'Search 800 models across 31 brands in Mouse Finder, overlay shapes at 1:1 true scale in Mouse Compare, and customize showcase images with ratios, lighting, patterns, and My Presets. Sign in with a shared MOUSE DECK Account to view and export your synced My Collection on the web, use chat support tickets (with OFFICIAL badge, read receipts, and .txt export), and unlock official Discord verification roles (DECK MEMBER / DECK USER).',
      screenshots: [
        {
          src: `${shotBase}/guide-compare.png`,
          alt: isJa ? '実寸マウス比較画面' : 'True-scale Mouse Compare screen',
          caption: isJa ? 'マウスを比較する' : 'Mouse Compare',
        },
        {
          src: `${shotBase}/guide-finder.png`,
          alt: isJa ? 'マウスファインダー画面' : 'Mouse Finder screen',
          caption: isJa ? 'マウスを探す' : 'Mouse Finder',
        },
        {
          src: `${shotBase}/guide-export.png`,
          alt: isJa ? 'コレクション画像書き出し画面' : 'Collection image export screen',
          caption: isJa ? 'コレクション画像書き出し' : 'Collection Export',
        },
      ],
    },
  ];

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
        {/* Page Header + Borderless 2-Tab Navigation */}
        <section className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-14 lg:pt-20">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="max-w-3xl space-y-3"
          >
            <h1 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
              {isJa ? 'アプリガイド' : 'App Guide'}
            </h1>
            <p className="text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
              {isJa
                ? '実際の画面を見ながら、MOUSE DECK でできることと導入・使い方を確認できます。'
                : 'See what MOUSE DECK can do through real screens, then follow the quick setup and usage guide.'}
            </p>
          </motion.div>

          {/* Quiet Borderless Underline 2-Tab Switcher */}
          <div
            role="tablist"
            aria-label={isJa ? 'アプリガイドのセクション切替' : 'App Guide sections'}
            className="mt-9 flex items-center gap-7 border-b border-white/[0.08]"
          >
            {(
              [
                {
                  id: 'overview' as const,
                  label: isJa ? '何ができる？' : 'What It Does',
                  testId: 'guide-tab-overview',
                },
                {
                  id: 'setup' as const,
                  label: isJa ? '導入と使い方' : 'Setup & How to Use',
                  testId: 'guide-tab-setup',
                },
              ]
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={tab.testId}
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative pb-3 text-sm font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                    selected
                      ? 'text-[#F4F4F6] font-semibold'
                      : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {selected && (
                    <motion.span
                      layoutId="web-guide-tab-underline"
                      transition={{ type: 'spring', stiffness: 460, damping: 38 }}
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#FF5500]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Tab Content Panel */}
        <AnimatePresence mode="wait" initial={false}>
          {activeTab === 'overview' ? (
            <motion.div
              key="guide-panel-overview"
              role="tabpanel"
              data-testid="guide-panel-overview"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="w-full"
            >
              <section className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16">
                <div className="max-w-6xl divide-y divide-white/[0.08]">
                  {capabilities.map((item) => {
                    const isGallery = item.screenshots.length > 1;
                    return (
                      <article
                        key={item.id}
                        data-testid={`guide-capability-${item.id}`}
                        className="py-12 first:pt-0"
                      >
                        {isGallery ? (
                          <div className="space-y-6">
                            <div className="max-w-2xl space-y-2.5">
                              <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                                {item.title}
                              </h2>
                              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.75] break-keep [word-break:auto-phrase]">
                                {item.body}
                              </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                              {item.screenshots.map((shot) => (
                                <GuideScreenshotFrame
                                  key={shot.src}
                                  image={shot}
                                  lang={lang}
                                  onZoom={setZoomedImage}
                                />
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
                            <div className="lg:col-span-7">
                              <GuideScreenshotFrame
                                image={item.screenshots[0]}
                                lang={lang}
                                onZoom={setZoomedImage}
                              />
                            </div>
                            <div className="lg:col-span-5 space-y-3">
                              <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                                {item.title}
                              </h2>
                              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.78] break-keep [word-break:auto-phrase]">
                                {item.body}
                              </p>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Quiet Borderless Next-Step Links */}
                <div className="max-w-6xl mt-4 pt-10 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-6">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium">
                    <a
                      href={DOWNLOAD_LATEST_URL}
                      data-testid="guide-overview-download-link"
                      className="inline-flex items-center gap-1.5 text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      <span className="border-b border-[#FF5500] pb-0.5">
                        {isJa ? 'Windows 版をダウンロード' : 'Download for Windows'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.75} aria-hidden="true" />
                    </a>

                    <a
                      href={devicesHref}
                      onClick={makeSpaHandler(onOpenDevices)}
                      className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      <span>{isJa ? '対応デバイス一覧を見る' : 'View Supported Devices'}</span>
                      <ArrowRight className="w-3 h-3 text-[#71717A]" strokeWidth={1.75} aria-hidden="true" />
                    </a>

                    <a
                      href={finderHref}
                      onClick={makeSpaHandler(onOpenFinder)}
                      className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      <span>{isJa ? 'マウスを探す' : 'Mouse Finder'}</span>
                    </a>

                    <a
                      href={compareHref}
                      onClick={makeSpaHandler(onOpenCompare)}
                      className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      <span>{isJa ? 'マウスを比較する' : 'Mouse Compare'}</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('setup');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D8] hover:text-[#FF5500] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <span>{isJa ? '導入と使い方を見る' : 'Read Setup & How to Use'}</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </section>
            </motion.div>
          ) : (
            <motion.div
              key="guide-panel-setup"
              role="tabpanel"
              data-testid="guide-panel-setup"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="w-full"
            >
              {/* 3-Step First-Launch Setup */}
              <section className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 space-y-8">
                <div className="space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                    {isJa ? '導入 3 ステップ' : 'Up and Running in 3 Steps'}
                  </h2>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                    {isJa
                      ? 'ダウンロードした実行ファイル（.exe）からすぐ起動し、マウスを繋ぐだけで使い始められます。'
                      : 'Launch directly from the downloaded .exe and connect your mouse to get started.'}
                  </p>
                </div>

                <div className="max-w-6xl grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12 pt-2">
                  {/* STEP 1 */}
                  <div className="space-y-2.5">
                    <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                      {isJa ? '1. .exe をダウンロードして開く' : '1. Download & Open the .exe'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.72] break-keep [word-break:auto-phrase]">
                      {isJa
                        ? 'トップページから実行ファイル（.exe）をダウンロードし、好きなフォルダに置いてそのまま起動します。'
                        : 'Download the single .exe from the homepage, place it anywhere you like, and launch it directly.'}
                    </p>
                  </div>

                  {/* STEP 2 + SmartScreen Mini Diagram */}
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                      {isJa ? '2. 保護画面が出たら「詳細情報 → 実行」' : '2. Pass Windows SmartScreen'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.72] break-keep [word-break:auto-phrase]">
                      {isJa
                        ? '初回のみ青い保護画面が出ることがあります。「詳細情報」を押してから「実行」をクリックしてください。'
                        : 'On first launch, Windows may show a SmartScreen notice. Click "More info", then "Run anyway".'}
                    </p>

                    {/* Compact SmartScreen Mini Diagram */}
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

                      <text x="14" y="68" fill="#FF5500" fontSize="10" fontWeight="600" textDecoration="underline" fontFamily="sans-serif">
                        {isJa ? '① 詳細情報' : '1. More info'}
                      </text>

                      <path d="M84 65 H114 L122 86" stroke="#FF5500" strokeOpacity="0.7" strokeWidth="1.2" strokeDasharray="2 2" />

                      <rect x="128" y="76" width="84" height="24" rx="2" fill="#FF5500" />
                      <text x="170" y="92" textAnchor="middle" fill="#111113" fontSize="10" fontWeight="700" fontFamily="sans-serif">
                        {isJa ? '② 実行' : '2. Run anyway'}
                      </text>

                      <rect x="220" y="76" width="84" height="24" rx="2" fill="rgba(255,255,255,0.06)" />
                      <text x="262" y="92" textAnchor="middle" fill="#71717A" fontSize="9.5" fontFamily="sans-serif">
                        {isJa ? '実行しない' : "Don't run"}
                      </text>
                    </svg>
                  </div>

                  {/* STEP 3 */}
                  <div className="space-y-2.5">
                    <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                      {isJa ? '3. USB 接続で自動認識' : '3. Plug In & Auto-Detect'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.72] break-keep [word-break:auto-phrase]">
                      {isJa
                        ? 'USB ドングルまたは有線で繋ぐと自動で機種を認識します。候補が出た場合は自分の機種を選択してください。'
                        : 'Connect your USB receiver or cable to auto-detect your mouse. If multiple candidates appear, simply pick your model.'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Post-Install Daily Usage (Screenshot-Led 5-Section Guide) */}
              <section className="w-full border-t border-white/[0.08]">
                <div className="w-full max-w-4xl px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 space-y-10">
                  <div className="space-y-1.5">
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                      {isJa ? '各画面の使い方' : 'How to Use Each Screen'}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                      {isJa
                        ? 'スクリーンショットをクリックすると拡大して確認できます。'
                        : 'Click any screenshot to inspect it at full size.'}
                    </p>
                  </div>

                  <GuideContent
                    lang={lang}
                    mode="all"
                    onZoomImage={setZoomedImage}
                  />
                </div>
              </section>
            </motion.div>
          )}
        </AnimatePresence>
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
              onClick={makeSpaHandler(onOpenAbout)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerAboutLinkLabel}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={contactHref}
              onClick={makeSpaHandler(onOpenContact)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerContact}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={communityHref}
              onClick={makeSpaHandler(onOpenCommunity)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerDiscord}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={termsHref}
              onClick={makeSpaHandler(onOpenTerms)}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerTerms}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={privacyHref}
              onClick={makeSpaHandler(onOpenPrivacy)}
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

      <GuideLightbox
        image={zoomedImage}
        lang={lang}
        onClose={() => setZoomedImage(null)}
      />
    </div>
  );
};
