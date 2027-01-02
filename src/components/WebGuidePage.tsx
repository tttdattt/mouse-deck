import React, { useCallback, useMemo, useState } from 'react';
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

function isMobileOsUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData && typeof uaData.mobile === 'boolean' && uaData.mobile) {
    return true;
  }
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
    return true;
  }
  return false;
}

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
  const isMobileOs = useMemo(() => isMobileOsUserAgent(), []);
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
        ? 'DPI ステージ、最大 8000Hz ポーリングレート、LOD、デバウンス、競技モードを 1 画面でまとめて調整できます。変更内容はマウス本体のオンボードメモリに保存されるため、別の PC に繋いでも同じ設定で使えます。'
        : 'Tune DPI stages, up to 8000Hz polling rate, LOD, debounce, and competitive modes in one view. Settings write straight to onboard mouse memory so they follow your mouse to any PC.',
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
        ? '実機写真を見ながらボタン割り当て＆マクロ'
        : 'Visual Button Remapping & Macros',
      body: isJa
        ? 'マウスの写真を見ながら、左右クリック・サイドボタン・ホイール・底面 DPI ボタンへキーや機能を割り当てられます。待機時間や連打を含むマクロ作成にも対応しています。'
        : 'Assign keys and functions to main clicks, side buttons, scroll wheel, and bottom DPI buttons right alongside your mouse photo, including timed multi-step macros.',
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
        ? '普段の消費ペースを学習し、残り稼働時間と満充電までの目安をリアルタイムに表示します。低残量アラートや 80% 目標充電通知で、試合中の電池切れと劣化を防ぎます。'
        : 'Learns your real usage pace to estimate remaining hours and charging time in real time, with low-battery alerts and 80% charge-target notices.',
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
        ? 'ゲーム中も邪魔にならないミニ表示・トレイ常駐'
        : 'Click-Through Overlay & Quiet Tray Residency',
      body: isJa
        ? 'クリック透過のミニオーバーレイや Windows タスクバー表示で、残量や DPI をいつでも確認できます。ウィンドウを閉じてもトレイで静かに常駐し、お知らせやサポート通知もすぐ確認できます。'
        : 'Keep battery and DPI visible with a click-through game overlay or Windows taskbar readout. Close the window anytime while MOUSE DECK stays quietly in the tray.',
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
        ? 'マウス探し・実寸比較・コレクション画像書き出し'
        : 'Mouse Finder, True-Scale Compare & Export Studio',
      body: isJa
        ? '31 メーカー・800 機種から探せる「マウスを探す」、1:1 実寸で形を重ねられる「マウスを比較する」、比率・背景・ライティング・マイプリセット対応のコレクション画像書き出しを備えています。アカウントでログインすれば Web 上でのコレクション閲覧・書き出しやサポートチケットも使えます。'
        : 'Browse 800 models across 31 brands in Mouse Finder, overlay shapes at 1:1 true scale in Mouse Compare, and export collection images with custom ratios, lighting, and My Presets—plus view your collection on the web and use chat support when signed in.',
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

  const faqItems: Array<{ q: string; a: string }> = isJa
    ? [
        {
          q: '起動時に Windows の青い警告画面（SmartScreen）が出ます',
          a: '個人開発の公開直後ビルドのため表示されることがあります。画面左の「詳細情報」をクリックし、表示された「実行」を押すと通常どおり起動します。',
        },
        {
          q: 'マウスが認識されない、または別の機種候補が表示されます',
          a: '共有 USB ドングルを使うモデルでは複数候補が表示されるため、手元の機種を選択してください。間違えた場合も「設定 ＞ システム ＞ デバイス情報」から後から変更できます。なお、ZOWIE や VAXEE などのドライバレス機種は認識・コレクション管理のみ対応しており、DPI 変更はマウス本体のボタンで行います。',
        },
        {
          q: 'DPI やアプリの設定はどこに保存されますか？',
          a: 'DPI・ポーリングレート・ボタン割り当て・マクロはマウス本体のオンボードメモリに保存されます。常駐・オーバーレイ・通知・書き出しプリセットなどのアプリ設定はこの PC に保存され、「設定 ＞ アカウント ＞ アプリ設定の自動保存」をオンにした場合のみアカウントにも保存されます。',
        },
        {
          q: 'アプリをアンインストールしたい',
          a: '「設定 ＞ システム ＞ メンテナンス ＞ アプリのアンインストール」から実行できます。アプリ本体と自動起動の解除に加え、保存設定やバッテリーログを消去するかも選んでまとめて削除できます。',
        },
      ]
    : [
        {
          q: 'Windows shows a blue SmartScreen warning on first launch',
          a: 'This can appear for newly released indie builds. Click "More info" on the prompt, then click "Run anyway" to launch normally.',
        },
        {
          q: 'My mouse is not detected, or alternate model candidates appear',
          a: 'Models that share a USB dongle show a candidate picker—select your model in one click, or change it later under Settings › System › Device Info. Driverless mice such as ZOWIE and VAXEE support detection and collection tracking only; change DPI using the mouse hardware buttons.',
        },
        {
          q: 'Where are my mouse and app settings saved?',
          a: 'DPI, polling rate, button bindings, and macros are written directly to onboard mouse memory. App preferences (tray, overlay, notifications, export presets) are stored on this PC, and are only saved to your account when you enable Settings › Account › Auto-save App Settings.',
        },
        {
          q: 'How do I uninstall MOUSE DECK?',
          a: 'Open Settings › System › Maintenance › Uninstall App. It removes the app and startup entry in one step and lets you choose whether to delete saved settings and battery logs too.',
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
                    {!isMobileOs && (
                      <a
                        href={DOWNLOAD_LATEST_URL}
                        data-testid="guide-overview-download-link"
                        className="hidden md:inline-flex items-center gap-1.5 text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        <span className="border-b border-[#FF5500] pb-0.5">
                          {isJa ? 'Windows 版をダウンロード' : 'Download for Windows'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    )}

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

              {/* Troubleshooting & FAQ */}
              <section
                data-testid="guide-faq-section"
                className="w-full border-t border-white/[0.08]"
              >
                <div className="w-full max-w-4xl px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 space-y-6">
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                    {isJa ? '困ったときは' : 'Troubleshooting & FAQ'}
                  </h2>

                  <div className="divide-y divide-white/[0.08]">
                    {faqItems.map((item) => (
                      <div key={item.q} className="py-5 first:pt-2 space-y-1.5">
                        <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                          {item.q}
                        </h3>
                        <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.72] break-keep [word-break:auto-phrase] max-w-[68ch]">
                          {item.a}
                        </p>
                      </div>
                    ))}
                  </div>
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
