import React, { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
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

type GuideTabId = 'overview' | 'setup';
type CapabilityKey = 'concept' | 'tuning' | 'battery' | 'overlay' | 'ecosystem';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DOWNLOAD_LATEST_URL = '/api/download/latest';

const CapabilityDiagram: React.FC<{ id: CapabilityKey; lang: Language }> = ({ id, lang }) => {
  const isJa = lang === 'ja';

  if (id === 'concept') {
    return (
      <svg
        viewBox="0 0 460 116"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        {/* Multiple brands on left */}
        <line x1="12" y1="26" x2="118" y2="26" stroke="rgba(255,255,255,0.12)" />
        <text x="12" y="20" fill="#A1A1AA" fontSize="10" fontFamily="sans-serif">
          {isJa ? '複数メーカーのマウス' : 'Multiple Mouse Brands'}
        </text>
        <circle cx="24" cy="48" r="3" fill="#D4D4D8" />
        <text x="34" y="51" fill="#D4D4D8" fontSize="10" fontFamily="sans-serif">LAMZU / Pulsar / WLmouse</text>
        <circle cx="24" cy="68" r="3" fill="#A1A1AA" />
        <text x="34" y="71" fill="#A1A1AA" fontSize="10" fontFamily="sans-serif">VGN / ATK / Scyrox / Maya</text>
        <circle cx="24" cy="88" r="3" fill="#71717A" />
        <text x="34" y="91" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? 'ほか対応 USB HID 機種' : '& more USB HID mice'}
        </text>

        {/* Converging arrow */}
        <path d="M180 62H214M208 56L214 62L208 68" stroke="#FF5500" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Single lightweight .exe */}
        <rect x="224" y="24" width="110" height="74" rx="2" fill="#18181B" stroke="#FF5500" strokeOpacity="0.65" />
        <text x="279" y="52" textAnchor="middle" fill="#F4F4F6" fontSize="11" fontWeight="700" fontFamily="sans-serif">
          MOUSE DECK
        </text>
        <text x="279" y="68" textAnchor="middle" fill="#FF5500" fontSize="9.5" fontWeight="600" fontFamily="sans-serif">
          {isJa ? '単体 .exe で完結' : 'Single .exe'}
        </text>
        <text x="279" y="84" textAnchor="middle" fill="#8E8E96" fontSize="9" fontFamily="sans-serif">
          USB HID
        </text>

        {/* Arrow to Onboard Memory */}
        <path d="M342 62H368M362 56L368 62L362 68" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Onboard memory */}
        <rect x="376" y="34" width="80" height="54" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.14)" />
        <circle cx="416" cy="54" r="4" fill="#22C55E" />
        <text x="416" y="75" textAnchor="middle" fill="#D4D4D8" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? '本体メモリ保存' : 'Onboard Mem'}
        </text>
      </svg>
    );
  }

  if (id === 'tuning') {
    return (
      <svg
        viewBox="0 0 460 116"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        <rect x="1" y="10" width="214" height="96" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        <text x="16" y="30" fill="#8E8E96" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? 'DPI・ポーリングレート・LOD' : 'DPI · Polling · LOD'}
        </text>
        <text x="16" y="56" fill="#F4F4F6" fontSize="19" fontWeight="700" fontFamily="sans-serif">800</text>
        <text x="64" y="56" fill="#FF5500" fontSize="12" fontWeight="600" fontFamily="sans-serif">8000 Hz</text>
        <line x1="16" y1="74" x2="196" y2="74" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
        <line x1="16" y1="74" x2="136" y2="74" stroke="#FF5500" strokeWidth="2" />
        <circle cx="136" cy="74" r="4" fill="#FF5500" />
        <text x="16" y="94" fill="#8E8E96" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? 'LOD 1.0mm · デバウンス 2ms' : 'LOD 1.0mm · Debounce 2ms'}
        </text>

        <rect x="230" y="10" width="229" height="96" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        <text x="246" y="30" fill="#8E8E96" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? 'ボタン割り当て ＆ マクロ' : 'Buttons & Macros'}
        </text>
        {/* Minimal top-down mouse wireframe */}
        <rect x="266" y="42" width="32" height="50" rx="15" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" />
        <line x1="282" y1="42" x2="282" y2="62" stroke="rgba(255,255,255,0.22)" />
        <line x1="282" y1="48" x2="282" y2="56" stroke="#FF5500" strokeWidth="1.8" strokeLinecap="round" />
        {/* Callout lines */}
        <line x1="298" y1="54" x2="328" y2="54" stroke="#FF5500" strokeOpacity="0.7" />
        <text x="334" y="57" fill="#E4E4E7" fontSize="10" fontFamily="sans-serif">
          {isJa ? 'サイド1 / サイド2' : 'Side 1 / Side 2'}
        </text>
        <line x1="298" y1="74" x2="328" y2="74" stroke="rgba(255,255,255,0.25)" />
        <text x="334" y="77" fill="#A1A1AA" fontSize="10" fontFamily="sans-serif">
          {isJa ? 'マクロ ／ DPI 切替' : 'Macro / DPI Cycle'}
        </text>
      </svg>
    );
  }

  if (id === 'battery') {
    return (
      <svg
        viewBox="0 0 460 116"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        <rect x="1" y="10" width="458" height="96" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        <text x="20" y="32" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? '残り稼働時間の予測' : 'Runtime Forecast'}
        </text>
        <text x="20" y="60" fill="#F4F4F6" fontSize="22" fontWeight="700" fontFamily="sans-serif">
          78%
        </text>
        <text x="80" y="59" fill="#D4D4D8" fontSize="12" fontFamily="sans-serif">
          {isJa ? 'あと約 38 時間' : '~38 hrs left'}
        </text>
        <rect x="20" y="76" width="166" height="4" fill="rgba(255,255,255,0.08)" />
        <rect x="20" y="76" width="130" height="4" fill="#22C55E" />
        <text x="20" y="94" fill="#71717A" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? '充電完了目安：約 45 分' : 'Charge est.: ~45 min'}
        </text>

        <line x1="216" y1="24" x2="216" y2="92" stroke="rgba(255,255,255,0.08)" />

        <text x="236" y="32" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? '目標充電 80% アラート' : '80% Charge Target Alert'}
        </text>
        <path
          d="M236 80 C 272 72, 304 60, 344 48 C 374 40, 404 37, 438 34"
          stroke="#FF5500"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="384" cy="40" r="3.5" fill="#FF5500" />
        <line x1="384" y1="40" x2="384" y2="86" stroke="#FF5500" strokeOpacity="0.35" strokeDasharray="2 3" />
        <text x="236" y="94" fill="#A1A1AA" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? '低残量通知 ＆ 過充電の劣化防止' : 'Low-battery & wear protection'}
        </text>
      </svg>
    );
  }

  if (id === 'overlay') {
    return (
      <svg
        viewBox="0 0 460 116"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        <rect x="1" y="10" width="458" height="96" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        {/* Floating click-through HUD */}
        <rect x="20" y="24" width="148" height="34" rx="2" fill="#111113" stroke="#FF5500" strokeOpacity="0.55" />
        <circle cx="34" cy="41" r="3" fill="#22C55E" />
        <text x="44" y="45" fill="#F4F4F6" fontSize="11" fontWeight="600" fontFamily="sans-serif">
          78% · 800 · 4K
        </text>
        <text x="184" y="38" fill="#E4E4E7" fontSize="10.5" fontFamily="sans-serif">
          {isJa ? 'ゲーム画面上へ透過ミニオーバーレイ' : 'Click-through HUD overlay over games'}
        </text>
        <text x="184" y="54" fill="#8E8E96" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? '位置・項目・サイズを自由にカスタマイズ' : 'Customize position, fields, and scale'}
        </text>

        {/* Bottom Windows Taskbar strip */}
        <line x1="1" y1="80" x2="459" y2="80" stroke="rgba(255,255,255,0.08)" />
        <text x="20" y="96" fill="#8E8E96" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? '画面を閉じてもトレイ ＆ タスクバーで静かに常駐' : 'Quiet taskbar & system tray residency when closed'}
        </text>
        <circle cx="394" cy="92" r="3" fill="#22C55E" />
        <text x="404" y="96" fill="#E4E4E7" fontSize="10" fontWeight="600" fontFamily="sans-serif">78%</text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 460 116"
      fill="none"
      aria-hidden="true"
      className="w-full max-w-[460px] h-auto select-none"
    >
      {/* Collection Card + Export */}
      <rect x="1" y="10" width="214" height="96" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
      <text x="16" y="30" fill="#FF5500" fontSize="10" fontWeight="600" fontFamily="sans-serif">
        {isJa ? 'コレクション ＆ 画像書き出し' : 'Collection & Image Export'}
      </text>
      <rect x="16" y="42" width="54" height="48" rx="2" fill="#111113" stroke="rgba(255,255,255,0.12)" />
      <rect x="78" y="42" width="54" height="48" rx="2" fill="#111113" stroke="rgba(255,255,255,0.12)" />
      <rect x="140" y="42" width="54" height="48" rx="2" fill="#111113" stroke="#FF5500" strokeOpacity="0.45" />
      <text x="167" y="70" textAnchor="middle" fill="#D4D4D8" fontSize="9" fontFamily="sans-serif">PNG</text>

      {/* Finder & True-Scale Compare */}
      <rect x="230" y="10" width="229" height="96" rx="2" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
      <text x="246" y="30" fill="#FF5500" fontSize="10" fontWeight="600" fontFamily="sans-serif">
        {isJa ? '800 機種の検索 ＆ 実寸比較' : '800-Model Finder & Compare'}
      </text>
      {/* Overlapping silhouette curves */}
      <rect x="260" y="42" width="32" height="50" rx="15" stroke="#FF5500" strokeWidth="1.5" />
      <rect x="266" y="46" width="28" height="44" rx="13" stroke="#38BDF8" strokeWidth="1.4" strokeDasharray="3 2" />
      <text x="312" y="59" fill="#E4E4E7" fontSize="10" fontFamily="sans-serif">
        {isJa ? '1:1 実寸シルエット比較' : '1:1 True-scale overlay'}
      </text>
      <text x="312" y="77" fill="#A1A1AA" fontSize="9.5" fontFamily="sans-serif">
        {isJa ? '重さ・形状・センサーで絞り込み' : 'Filter by weight, shape & sensor'}
      </text>
    </svg>
  );
};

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

  const capabilities: Array<{
    id: CapabilityKey;
    number: string;
    title: string;
    summary: string;
    bullets: string[];
  }> = [
    {
      id: 'concept',
      number: '01',
      title: isJa
        ? '複数メーカーのマウスを、1 本の軽量 .exe でまとめて管理'
        : 'Manage Multiple Brands in One Lightweight .exe',
      summary: isJa
        ? 'メーカーごとに重い専用ドライバや常駐ソフトを何本も入れる必要はありません。MOUSE DECK はダウンロードした単体の実行ファイル（.exe）からすぐ起動でき、対応マウスと USB HID で直接通信して設定を本体メモリへ書き込みます。'
        : 'Skip installing separate heavy driver suites for every mouse brand. Launch MOUSE DECK straight from the downloaded .exe and communicate directly over USB HID, writing every change straight to onboard mouse memory.',
      bullets: isJa
        ? [
            '複数メーカーの対応マウスを 1 つの統一された操作画面でシームレスに管理。',
            '設定値はマウス本体のオンボードメモリへ直接保存されるため、別の PC へ繋ぎ替えてもそのまま使えます。',
            '余計なバックグラウンドサービスを増やさず、軽量・省メモリで軽快に動作します。',
          ]
        : [
            'Configure supported mice across brands inside one clean, consistent interface.',
            'Changes write directly to onboard memory so your tuning travels with the mouse.',
            'Minimal memory footprint with zero unnecessary vendor background bloat.',
          ],
    },
    {
      id: 'tuning',
      number: '02',
      title: isJa
        ? 'DPI・最大 8K ポーリングレート・ボタン割り当て・マクロを一括調整'
        : 'DPI Stages, Up to 8K Polling, Buttons & Macros',
      summary: isJa
        ? '公式ドライバで普段よく触るセンサー・パフォーマンス設定から、実機写真を見ながらのボタン割り当て、複数プロファイル管理やマクロ作成まで、必要な操作を迷わず完結できます。'
        : 'Adjust everyday sensor and performance tuning alongside visual button remapping, onboard profiles, and custom macros—all without digging through cluttered tabs.',
      bullets: isJa
        ? [
            'DPI ステージ（XY 独立設定対応）・最大 8000Hz ポーリングレート・LOD・デバウンス・競技モードに対応。',
            '実機写真と連動したボタン画面で、左右クリック・サイドボタン・ホイール・底面 DPI ボタンを直感的に設定。',
            'よく使うキー入力や連打・遅延付きシーケンスをマクロとして記録し、任意のボタンへ割り当て可能。',
          ]
        : [
            'Fine-tune DPI stages (with X/Y split), up to 8000Hz polling, LOD, debounce, and competitive modes.',
            'Remap main, side, scroll, and bottom DPI buttons visually alongside your mouse photo.',
            'Record multi-step macros with timing and assign them cleanly to any supported button.',
          ],
    },
    {
      id: 'battery',
      number: '03',
      title: isJa
        ? '消費ペースを学習するバッテリー予測と、劣化を防ぐ通知機能'
        : 'Adaptive Battery Learning & Cell-Health Alerts',
      summary: isJa
        ? '単なる残量％だけでなく、普段のポーリングレートや実際の消費傾向から「あと何時間使えるか」「充電完了まであと何分か」をリアルタイムに予測します。'
        : 'Goes beyond raw battery percentages by learning real power draw across polling rates to forecast remaining hours and charging time in real time.',
      bullets: isJa
        ? [
            '普段使いと連続ゲーム時の残り稼働時間、および満充電までの予測時間を自動算出。',
            '指定残量での低残量アラートで試合中の突然の電池切れを防止。',
            '80% などの目標充電％到達を知らせる通知機能で、バッテリー劣化を抑えながら運用できます。',
          ]
        : [
            'Estimates daily runtime, continuous active gaming hours, and minutes until full charge.',
            'Receive low-battery alerts before mid-match dropouts happen.',
            'Enable custom charge-target notices (e.g. 80%) to reduce long-term battery wear.',
          ],
    },
    {
      id: 'overlay',
      number: '04',
      title: isJa
        ? '画面を閉じても静かに常駐するオーバーレイ ＆ タスクバー表示'
        : 'Quiet Background Residency with Overlay & Taskbar Status',
      summary: isJa
        ? 'アプリ画面を開きっぱなしにする必要はありません。ウィンドウを閉じても最小限のメモリでトレイ常駐し、ゲーム中や作業中でも残量・DPI・Hz をいつでも視界の端で確認できます。'
        : 'Close the main window anytime—MOUSE DECK stays quietly in the tray with minimal memory overhead, surfacing live battery, DPI, and polling rate wherever you want.',
      bullets: isJa
        ? [
            'クリック透過のミニオーバーレイをゲーム画面やデスクトップの好きな位置へ自由に配置。',
            'Windows タスクバーおよびシステムトレイから、アプリを開かずに残量と接続状態を確認可能。',
            'ウィンドウを閉じたままでも低残量通知・充電目標通知がそのまま機能します。',
          ]
        : [
            'Place a click-through mini HUD overlay anywhere on screen during games or desktop work.',
            'Check live battery and connection status directly from the Windows taskbar and system tray.',
            'Low-battery and charge-target notifications keep working quietly in the background.',
          ],
    },
    {
      id: 'ecosystem',
      number: '05',
      title: isJa
        ? 'コレクション管理・画像書き出し ＆ 800 機種のマウス選びツール連携'
        : 'Collection Showcase, Image Export & 800-Model Mouse Tools',
      summary: isJa
        ? '手持ちマウスの管理だけでなく、コレクション画像の SNS 共有や、次の 1 台を探すためのファインダー・実寸シルエット比較まで 1 つのエコシステムとして連携しています。'
        : 'Beyond daily tuning, organize your mice as a visual collection, export clean showcase images for sharing, and explore 800+ models with Mouse Finder and true-scale Compare.',
      bullets: isJa
        ? [
            '繋いだマウスが自動でコレクションに並び、カラー・エディション切替やハードウェア仕様確認が可能。',
            'お気に入りのレイアウトでコレクション一覧を 1 枚の画像に書き出し、SNS へ手軽に共有できます。',
            '800 機種対応の「マウスを探す」と 1:1 実寸「マウスを比較する」をアプリ内・Web のどちらからでも利用可能。',
          ]
        : [
            'Connected mice register into your visual collection with color/edition switching and spec sheets.',
            'Export polished showcase images of your mouse lineup for sharing in one click.',
            'Use the 800-model Mouse Finder and 1:1 true-scale Mouse Compare both in-app and on the web.',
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
                ? 'MOUSE DECK でできることの全体像から、ダウンロード後の初回起動・日々の使い方までまとめています。'
                : 'Explore everything MOUSE DECK can do, then follow the setup steps and daily usage guide.'}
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
                  label: isJa ? 'アプリでできること' : 'What It Does',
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
                <div className="max-w-4xl divide-y divide-white/[0.08]">
                  {capabilities.map((item) => (
                    <article
                      key={item.id}
                      data-testid={`guide-capability-${item.id}`}
                      className="py-10 first:pt-0 space-y-6"
                    >
                      <header className="space-y-2">
                        <div className="text-[11px] font-semibold tabular-nums tracking-[0.12em] text-[#FF5500]">
                          {item.number}
                        </div>
                        <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                          {item.title}
                        </h2>
                        <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.78] break-keep [word-break:auto-phrase] max-w-[66ch]">
                          {item.summary}
                        </p>
                      </header>

                      <div className="pt-1">
                        <CapabilityDiagram id={item.id} lang={lang} />
                      </div>

                      <ul className="space-y-2.5 pt-2 border-t border-white/[0.06] max-w-[66ch]">
                        {item.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className="flex items-start gap-2.5 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed break-keep [word-break:auto-phrase]"
                          >
                            <span
                              aria-hidden="true"
                              className="mt-[8px] w-1 h-1 bg-[#FF5500] shrink-0"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>

                {/* Quiet Borderless Next-Step Links */}
                <div className="max-w-4xl mt-4 pt-10 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-6">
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

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 lg:gap-12 pt-2">
                  {/* STEP 1 */}
                  <div className="space-y-3.5">
                    <div className="text-xs font-semibold tabular-nums tracking-[0.1em] text-[#FF5500]">
                      01
                    </div>
                    <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                      {isJa ? '.exe をダウンロードして配置' : 'Download & Place the .exe'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                      {isJa
                        ? 'トップページから単体実行ファイル（.exe）をダウンロードし、任意のフォルダへ置いてそのまま起動します。'
                        : 'Download the single .exe from the homepage, place it in any folder you prefer, and launch it directly.'}
                    </p>
                  </div>

                  {/* STEP 2 + SmartScreen Mini Diagram */}
                  <div className="space-y-3.5">
                    <div className="text-xs font-semibold tabular-nums tracking-[0.1em] text-[#FF5500]">
                      02
                    </div>
                    <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                      {isJa ? '初回起動の保護警告を通過' : 'Pass Windows SmartScreen'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                      {isJa
                        ? '初回のみ Windows の保護画面が出ることがあります。「詳細情報」をクリックし、続けて「実行」を押すと起動します。'
                        : 'On first launch, Windows may show a SmartScreen notice. Click "More info", then click "Run anyway".'}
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
                  <div className="space-y-3.5">
                    <div className="text-xs font-semibold tabular-nums tracking-[0.1em] text-[#FF5500]">
                      03
                    </div>
                    <h3 className="text-base font-semibold text-[#F4F4F6] [word-break:auto-phrase]">
                      {isJa ? 'USB 接続で自動認識' : 'Plug In & Auto-Detect'}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                      {isJa
                        ? 'USB ドングルまたは有線ケーブルを繋ぐと自動で機種を認識します。共有ドングルで複数候補が出た場合は一覧から 1 クリックで選択でき、あとからの機種訂正にも対応しています。'
                        : 'Connect your USB receiver or cable to auto-detect your mouse. If a shared dongle matches multiple models, pick yours in one click—and correct it anytime later.'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Post-Install Daily Usage (Shared 4-Section Illustrated Guide) */}
              <section className="w-full border-t border-white/[0.08]">
                <div className="w-full max-w-4xl px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 space-y-10">
                  <div className="space-y-1.5">
                    <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#F4F4F6]">
                      {isJa ? '各画面の使い方' : 'How to Use Each Screen'}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase]">
                      {isJa
                        ? 'コレクション管理から日々のチューニング、バッテリー学習、常駐とメンテナンスまでの基本操作です。'
                        : 'Core workflows from collection management and tuning to battery learning and ongoing maintenance.'}
                    </p>
                  </div>

                  <GuideContent lang={lang} mode="all" />
                </div>
              </section>
            </motion.div>
          )}
        </AnimatePresence>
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
