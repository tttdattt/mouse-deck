import React from 'react';
import { Language } from '../i18n';

export type GuideSectionKey = 'collection' | 'controls' | 'battery' | 'tools';

export const GUIDE_SECTION_KEYS: GuideSectionKey[] = [
  'collection',
  'controls',
  'battery',
  'tools',
];

export interface GuideSectionMeta {
  id: GuideSectionKey;
  number: string;
  navLabel: string;
  title: string;
  summary: string;
  bullets: string[];
}

export function getGuideSections(lang: Language): GuideSectionMeta[] {
  const isJa = lang === 'ja';
  return [
    {
      id: 'collection',
      number: '01',
      navLabel: isJa ? 'コレクションと自動認識' : 'Collection & Auto-Detect',
      title: isJa ? 'コレクションと自動認識' : 'Collection & Auto-Detect',
      summary: isJa
        ? '対応マウスやドングルを接続するだけで自動認識し、コレクションへ追加されます。'
        : 'Plug in a supported mouse or USB dongle to detect and register it automatically.',
      bullets: isJa
        ? [
            '複数マウスをカードで一覧管理し、クリックですぐ設定画面へ切り替え。',
            '共通ドングルで候補が複数ある場合も、一覧から1クリックで確定・訂正可能。',
            'カード右上の ⋮ メニューから詳細スペック確認やカラー選択ができます。',
          ]
        : [
            'Manage all your mice in one collection and click any online card to configure.',
            'Resolve shared-dongle models in one click, and correct misidentifications anytime.',
            'Use the card ⋮ menu to inspect hardware specs or switch color editions.',
          ],
    },
    {
      id: 'controls',
      number: '02',
      navLabel: isJa ? 'ホーム・ボタン・マクロ設定' : 'Home, Buttons & Macros',
      title: isJa ? 'ホーム・ボタン・マクロ設定' : 'Home, Buttons & Macros',
      summary: isJa
        ? 'DPI・ポーリングレート・ボタン割り当て・マクロをオンボードメモリへ直接保存します。'
        : 'Write DPI, polling rate, button bindings, and macros directly to onboard memory.',
      bullets: isJa
        ? [
            'ホーム画面で DPI ステージ・最大 8K ポーリング・LOD・プロファイルを一括調整。',
            'ボタン画面では実機画像を見ながら左右・サイド・底面 DPI ボタンを直感的に割り当て。',
            '変更は自動で本体へ書き込まれ、右上のステータスドットで保存状態を確認できます。',
          ]
        : [
            'Tune DPI stages, up to 8K polling, LOD, and profiles on the Home tab.',
            'Assign main, side, and bottom DPI buttons directly alongside your mouse photo.',
            'Changes sync automatically—the status dot confirms every write.',
          ],
    },
    {
      id: 'battery',
      number: '03',
      navLabel: isJa ? 'バッテリー学習と通知' : 'Battery Learning & Alerts',
      title: isJa ? 'バッテリー学習と通知' : 'Battery Learning & Alerts',
      summary: isJa
        ? 'ポーリングレートや普段の使い方から消費を学習し、残り時間と充電完了を予測します。'
        : 'Learns real power draw across polling rates to estimate runtime and charge time.',
      bullets: isJa
        ? [
            '普段使いと連続ゲーム時の残り稼働時間をリアルタイムに算出。',
            '低残量アラート・目標充電％通知（例：80%）でバッテリー劣化を防止。',
            '使用時間と消費量の推移はバッテリータブからいつでも確認できます。',
          ]
        : [
            'Estimates both typical daily runtime and continuous gaming hours in real time.',
            'Set low-battery alerts and charge-target notifications (e.g. 80%) to protect cell life.',
            'Track daily usage time and drain trends inside the Battery tab.',
          ],
    },
    {
      id: 'tools',
      number: '04',
      navLabel: isJa ? 'トレイ常駐・ミニ表示・便利ツール' : 'Tray, Overlay & Built-In Tools',
      title: isJa ? 'トレイ常駐・ミニ表示・便利ツール' : 'Tray, Overlay & Built-In Tools',
      summary: isJa
        ? '画面を閉じても裏で静かに常駐。オーバーレイ表示や 800 機種対応の内蔵ツールもすぐ開けます。'
        : 'Runs quietly in the tray with a customizable HUD overlay and built-in mouse tools.',
      bullets: isJa
        ? [
            '通知領域アイコンで残量を確認でき、デスクトップにミニオーバーレイを自由配置。',
            'メニューから「マウスを探す」「マウスを比較する」「対応デバイス一覧」へ即アクセス。',
            '「画像として書き出し」でコレクション画像を SNS 向けにワンクリック保存。',
          ]
        : [
            'Check battery from the system tray or pin a click-through HUD overlay anywhere.',
            'Jump to Mouse Finder, true-scale Mouse Compare, and the 800-model list from Menu.',
            'Export crisp showcase images of your collection for sharing in one click.',
          ],
    },
  ];
}

const SectionDiagram: React.FC<{ id: GuideSectionKey; lang: Language }> = ({ id, lang }) => {
  const isJa = lang === 'ja';

  if (id === 'collection') {
    return (
      <svg
        viewBox="0 0 460 112"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        <rect x="1" y="10" width="128" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.1)" />
        <rect x="14" y="24" width="38" height="4" rx="1" fill="rgba(255,255,255,0.22)" />
        <rect x="46" y="38" width="36" height="40" rx="16" stroke="rgba(255,255,255,0.35)" strokeWidth="1.4" />
        <line x1="64" y1="44" x2="64" y2="54" stroke="#FF5500" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="14" y="88" width="76" height="2" fill="#22C55E" />

        <path d="M144 56H172M166 50L172 56L166 62" stroke="#FF5500" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="188" y="10" width="128" height="92" rx="3" fill="#18181B" stroke="#FF5500" strokeOpacity="0.65" />
        <circle cx="204" cy="26" r="3" fill="#22C55E" />
        <rect x="214" y="24" width="54" height="4" rx="1" fill="rgba(244,244,246,0.75)" />
        <rect x="234" y="38" width="36" height="40" rx="16" fill="rgba(255,85,0,0.08)" stroke="#FF5500" strokeWidth="1.4" />
        <line x1="252" y1="44" x2="252" y2="54" stroke="#FF5500" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="202" y="88" width="100" height="2" fill="#FF5500" />

        <rect x="332" y="10" width="127" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
        <circle cx="395" cy="52" r="14" stroke="rgba(255,255,255,0.22)" strokeWidth="1.3" />
        <path d="M395 46V58M389 52H401" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" strokeLinecap="round" />
        <text x="395" y="84" textAnchor="middle" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? 'USB自動検出' : 'Auto USB Detect'}
        </text>
      </svg>
    );
  }

  if (id === 'controls') {
    return (
      <svg
        viewBox="0 0 460 112"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        <rect x="1" y="10" width="212" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        <text x="16" y="30" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">DPI</text>
        <text x="16" y="54" fill="#F4F4F6" fontSize="20" fontWeight="700" fontFamily="sans-serif">1600</text>
        <line x1="16" y1="74" x2="194" y2="74" stroke="rgba(255,255,255,0.14)" strokeWidth="2" />
        <line x1="16" y1="74" x2="114" y2="74" stroke="#FF5500" strokeWidth="2" />
        <circle cx="114" cy="74" r="4.5" fill="#FF5500" />
        <text x="16" y="92" fill="#A1A1AA" fontSize="9.5" fontFamily="sans-serif">400 · 800 · 1600 · 3200</text>

        <rect x="228" y="10" width="231" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        <text x="244" y="30" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? 'ポーリングレート' : 'POLLING RATE'}
        </text>
        {['1K', '2K', '4K', '8K'].map((hz, i) => {
          const active = hz === '4K';
          const x = 244 + i * 50;
          return (
            <g key={hz}>
              <line x1={x} y1="44" x2={x + 38} y2="44" stroke={active ? '#FF5500' : 'rgba(255,255,255,0.1)'} strokeWidth="2" />
              <text x={x} y="66" fill={active ? '#F4F4F6' : '#71717A'} fontSize="13" fontWeight="600" fontFamily="sans-serif">
                {hz}
              </text>
            </g>
          );
        })}
        <circle cx="249" cy="88" r="3" fill="#22C55E" />
        <text x="258" y="91" fill="#A1A1AA" fontSize="10" fontFamily="sans-serif">
          {isJa ? '本体メモリへ自動保存' : 'Auto-saved to mouse memory'}
        </text>
      </svg>
    );
  }

  if (id === 'battery') {
    return (
      <svg
        viewBox="0 0 460 112"
        fill="none"
        aria-hidden="true"
        className="w-full max-w-[460px] h-auto select-none"
      >
        <rect x="1" y="10" width="458" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
        <text x="20" y="32" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? '推定残り時間' : 'ESTIMATED RUNTIME'}
        </text>
        <text x="20" y="60" fill="#F4F4F6" fontSize="22" fontWeight="700" fontFamily="sans-serif">
          84%
        </text>
        <text x="82" y="59" fill="#A1A1AA" fontSize="12" fontFamily="sans-serif">
          {isJa ? '約 42 時間' : '~42 hrs left'}
        </text>
        <rect x="20" y="76" width="160" height="4" fill="rgba(255,255,255,0.08)" />
        <rect x="20" y="76" width="134" height="4" fill="#22C55E" />

        <line x1="214" y1="24" x2="214" y2="88" stroke="rgba(255,255,255,0.08)" />

        <path
          d="M236 74 C 266 68, 294 62, 326 52 C 358 42, 392 38, 436 30"
          stroke="#FF5500"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="388" cy="39" r="3.5" fill="#FF5500" />
        <line x1="388" y1="39" x2="388" y2="82" stroke="#FF5500" strokeOpacity="0.35" strokeDasharray="2 3" />
        <text x="236" y="32" fill="#8E8E96" fontSize="10" fontFamily="sans-serif">
          {isJa ? '充電目標 80% 通知' : '80% Charge Target Alert'}
        </text>
        <text x="236" y="89" fill="#71717A" fontSize="9.5" fontFamily="sans-serif">
          {isJa ? '消費電力を自動学習' : 'Adaptive power learning'}
        </text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 460 112"
      fill="none"
      aria-hidden="true"
      className="w-full max-w-[460px] h-auto select-none"
    >
      <rect x="1" y="10" width="212" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
      <rect x="16" y="24" width="106" height="32" rx="2" fill="#111113" stroke="rgba(255,255,255,0.16)" />
      <text x="26" y="44" fill="#F4F4F6" fontSize="11" fontWeight="600" fontFamily="sans-serif">84% · 1600 · 4K</text>
      <line x1="1" y1="80" x2="213" y2="80" stroke="rgba(255,255,255,0.08)" />
      <circle cx="176" cy="91" r="3" fill="#22C55E" />
      <text x="16" y="94" fill="#8E8E96" fontSize="9.5" fontFamily="sans-serif">
        {isJa ? 'ミニ表示 ＆ トレイ常駐' : 'HUD Overlay & Tray'}
      </text>

      <rect x="228" y="10" width="231" height="92" rx="3" fill="#18181B" stroke="rgba(255,255,255,0.08)" />
      <text x="244" y="30" fill="#FF5500" fontSize="10" fontWeight="600" fontFamily="sans-serif">
        {isJa ? 'メニュー内蔵ツール' : 'BUILT-IN TOOLS'}
      </text>
      <text x="244" y="51" fill="#E4E4E7" fontSize="11" fontFamily="sans-serif">
        {isJa ? '· マウスを探す（800機種）' : '· Mouse Finder (800 models)'}
      </text>
      <text x="244" y="69" fill="#E4E4E7" fontSize="11" fontFamily="sans-serif">
        {isJa ? '· 実寸シルエット比較' : '· True-Scale Compare'}
      </text>
      <text x="244" y="87" fill="#E4E4E7" fontSize="11" fontFamily="sans-serif">
        {isJa ? '· コレクション画像書き出し' : '· Collection Image Export'}
      </text>
    </svg>
  );
};

interface GuideContentProps {
  lang: Language;
  mode?: 'all' | 'single';
  activeSection?: GuideSectionKey;
}

export const GuideContent: React.FC<GuideContentProps> = ({
  lang,
  mode = 'all',
  activeSection = 'collection',
}) => {
  const sections = getGuideSections(lang);
  const visible =
    mode === 'single'
      ? sections.filter((s) => s.id === activeSection)
      : sections;

  return (
    <div className={mode === 'all' ? 'divide-y divide-white/[0.08]' : ''}>
      {visible.map((section) => (
        <article
          key={section.id}
          data-testid={`guide-section-${section.id}`}
          className={mode === 'all' ? 'py-10 first:pt-0 space-y-6' : 'space-y-6'}
        >
          <header className="space-y-2">
            <div className="text-[11px] font-semibold tabular-nums tracking-[0.12em] text-[#FF5500]">
              {section.number}
            </div>
            <h3 className="text-lg sm:text-xl font-semibold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
              {section.title}
            </h3>
            <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed break-keep [word-break:auto-phrase] max-w-[62ch]">
              {section.summary}
            </p>
          </header>

          <div className="pt-1">
            <SectionDiagram id={section.id} lang={lang} />
          </div>

          <ul className="space-y-2.5 pt-2 border-t border-white/[0.06] max-w-[62ch]">
            {section.bullets.map((bullet) => (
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
  );
};
