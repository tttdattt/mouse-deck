import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, X } from 'lucide-react';
import { Language } from '../i18n';

export type GuideSectionKey = 'collection' | 'controls' | 'buttons' | 'battery' | 'tools';

export const GUIDE_SECTION_KEYS: GuideSectionKey[] = [
  'collection',
  'controls',
  'buttons',
  'battery',
  'tools',
];

export interface GuideScreenshotItem {
  src: string;
  alt: string;
  caption?: string;
}

export interface GuideSectionMeta {
  id: GuideSectionKey;
  navLabel: string;
  title: string;
  summary: string;
  points: string[];
  screenshots: GuideScreenshotItem[];
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function getGuideSections(lang: Language): GuideSectionMeta[] {
  const isJa = lang === 'ja';
  const base = `/screenshots/${lang}`;

  return [
    {
      id: 'collection',
      navLabel: isJa ? 'コレクションと接続' : 'Collection & Connection',
      title: isJa ? 'コレクションと接続・設定' : 'Collection, Connection & Colors',
      summary: isJa
        ? 'マウスや USB ドングルを繋ぐだけで自動認識し、一覧からすぐ設定画面を開けます。'
        : 'Plug in your mouse or USB receiver to auto-detect it and open its settings in one click.',
      points: isJa
        ? [
            '共有ドングルで複数候補が出た場合は、一覧から自分の機種を 1 クリックで確定でき、実機接続済みのマウスには VERIFIED 認証バッジが付与されます。',
            'カード右上の ⋮ メニューからカラー切替や仕様確認ができるほか、コレクション画像書き出しや、アカウントログインによる Web 版マイコレクション閲覧・書き出しにも対応しています。',
          ]
        : [
            'If a shared dongle shows multiple candidates, pick your model in one click; hardware-connected mice receive a VERIFIED badge.',
            'Use the card ⋮ menu to switch colors or view specs, export your lineup image, or sign in to view and export your synced collection on the web.',
          ],
      screenshots: [
        {
          src: `${base}/collection.png`,
          alt: isJa ? 'コレクション画面' : 'Collection screen',
        },
      ],
    },
    {
      id: 'controls',
      navLabel: isJa ? 'DPI・センサー設定' : 'DPI & Sensor',
      title: isJa ? 'DPI・センサー設定と自動保存' : 'DPI, Polling Rate & Auto-Save',
      summary: isJa
        ? 'DPI ステージ・最大 8K Hz・LOD・デバウンスなど、普段触る項目を 1 画面でまとめて調整できます。'
        : 'Adjust DPI stages, up to 8K polling rate, LOD, and debounce together on one screen.',
      points: isJa
        ? [
            '変更した設定はマウス本体のオンボードメモリへ自動で書き込まれます。',
            '別の PC へ繋ぎ替えても、そのまま同じ設定で使えます。',
          ]
        : [
            'Every change writes automatically to onboard mouse memory.',
            'Your tuning travels with the mouse even when plugged into another PC.',
          ],
      screenshots: [
        {
          src: `${base}/home.png`,
          alt: isJa ? 'ホーム画面（DPI・センサー設定）' : 'Home screen (DPI & sensor tuning)',
        },
      ],
    },
    {
      id: 'buttons',
      navLabel: isJa ? 'ボタンとマクロ' : 'Buttons & Macros',
      title: isJa ? 'ボタン割り当てとマクロ' : 'Button Remapping & Macros',
      summary: isJa
        ? '実機写真を見ながら各ボタンにキーや機能を割り当て、よく使う操作をマクロとして登録できます。'
        : 'Remap buttons visually beside your mouse photo and assign recorded macros cleanly.',
      points: isJa
        ? [
            '左右クリック・サイドボタン・ホイール・底面 DPI ボタンに対応しています。',
            '連打や遅延を含むキー入力をマクロ画面で記録し、任意のボタンへ割り当てられます。',
          ]
        : [
            'Supports main clicks, side buttons, scroll wheel, and bottom DPI buttons.',
            'Record multi-step macros with timing in the Macro tab and bind them to any button.',
          ],
      screenshots: [
        {
          src: `${base}/buttons.png`,
          alt: isJa ? 'ボタン割り当て画面' : 'Button remapping screen',
          caption: isJa ? 'ボタン割り当て' : 'Buttons',
        },
        {
          src: `${base}/macros.png`,
          alt: isJa ? 'マクロ編集画面' : 'Macro editor screen',
          caption: isJa ? 'マクロ編集' : 'Macros',
        },
      ],
    },
    {
      id: 'battery',
      navLabel: isJa ? 'バッテリー予測と通知' : 'Battery & Alerts',
      title: isJa ? 'バッテリー予測と通知設定' : 'Battery Forecast & Charge Alerts',
      summary: isJa
        ? '消費ペースを学習し、残り稼働時間と充電完了までの目安をリアルタイムに予測します。'
        : 'Learns real power draw to forecast remaining runtime and charging time in real time.',
      points: isJa
        ? [
            '低残量アラートや 80% 目標充電通知で、試合中の電池切れとバッテリー劣化を防ぎます。',
            '日ごとの使用時間・消費推移グラフの確認や、学習ログのリセットにも対応しています。',
          ]
        : [
            'Use low-battery and 80% charge-target notices to avoid mid-match dropouts and wear.',
            'Review daily usage and drain history, or reset learning logs anytime.',
          ],
      screenshots: [
        {
          src: `${base}/battery.png`,
          alt: isJa ? 'バッテリー予測・ログ画面' : 'Battery forecast and history screen',
        },
      ],
    },
    {
      id: 'tools',
      navLabel: isJa ? '常駐・オーバーレイ・アカウント' : 'Tray, Overlay & Account',
      title: isJa ? '常駐・オーバーレイ・アカウント・保守' : 'Tray Residency, Overlay, Account & Care',
      summary: isJa
        ? '画面を閉じてもトレイで静かに常駐し、ゲーム中のミニオーバーレイから Web 共通アカウント・通知・アプリ更新まで設定画面で完結します。'
        : 'Close the window anytime to stay quietly in the tray, with HUD overlay, shared account controls, notifications, and updates in Settings.',
      points: isJa
        ? [
            'クリック透過のミニオーバーレイや Windows タスクバー表示で、残量や DPI をいつでも確認できます。',
            'MOUSE DECK アカウント（メール／Google／Discord・2段階認証・緊急バックアップコード・ログイン中デバイス管理対応）でログインすると、右上の通知ベルやメール／Discord DM でお知らせやチャット形式のサポートチケット返信（OFFICIAL 表示・既読・履歴保存対応）を受け取れます。',
            '言語・通知設定のアカウント同期、自動アップデート、不要時の完全アンインストールも設定から行えます。',
          ]
        : [
            'Show live battery and DPI via a click-through overlay or directly in the Windows taskbar.',
            'Sign in with a MOUSE DECK Account (Email, Google, or Discord with 2FA, emergency backup codes, and active device management) to receive announcements and chat support replies (with OFFICIAL badge, read receipts, and .txt export) via the top-right bell, email, or Discord DM.',
            'Sync language and notification settings across devices, run in-app updates, or cleanly uninstall from Settings.',
          ],
      screenshots: [
        {
          src: `${base}/settings.png`,
          alt: isJa ? '設定画面（常駐・オーバーレイ・メンテナンス）' : 'Settings screen (tray, overlay, maintenance)',
        },
      ],
    },
  ];
}

interface GuideScreenshotFrameProps {
  image: GuideScreenshotItem;
  lang: Language;
  onZoom?: (image: GuideScreenshotItem) => void;
  className?: string;
}

export const GuideScreenshotFrame: React.FC<GuideScreenshotFrameProps> = ({
  image,
  lang,
  onZoom,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [image.src]);

  const zoomLabel =
    lang === 'ja' ? `${image.alt} を拡大表示` : `Enlarge ${image.alt}`;

  if (failed) {
    return (
      <figure className={`space-y-1.5 ${className}`}>
        <div className="w-full aspect-[16/10] bg-[#161619] border border-white/[0.08] flex flex-col items-center justify-center gap-3 px-4 text-center select-none">
          <img
            src="/brand/mouse-deck-symbol.svg"
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-8 h-10 object-contain opacity-20"
          />
          <span className="text-xs text-[#71717A]">{image.caption ?? image.alt}</span>
        </div>
        {image.caption && (
          <figcaption className="text-[11px] text-[#8E8E96]">{image.caption}</figcaption>
        )}
      </figure>
    );
  }

  return (
    <figure className={`space-y-1.5 ${className}`}>
      <button
        type="button"
        onClick={() => onZoom?.(image)}
        aria-label={zoomLabel}
        className="group relative block w-full overflow-hidden bg-[#141417] border border-white/[0.08] hover:border-white/25 transition-colors duration-150 cursor-zoom-in focus-visible:outline-none focus-visible:border-[#FF5500]"
      >
        <img
          src={image.src}
          alt={image.alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="block w-full h-auto object-cover transition-transform duration-200 ease-out group-hover:scale-[1.01]"
        />
        {onZoom && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center justify-center w-7 h-7 bg-[#111113]/80 text-[#D4D4D8] opacity-0 group-hover:opacity-100 transition-opacity duration-150"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
          </span>
        )}
      </button>
      {image.caption && (
        <figcaption className="text-[11px] text-[#8E8E96]">{image.caption}</figcaption>
      )}
    </figure>
  );
};

interface GuideLightboxProps {
  image: GuideScreenshotItem | null;
  lang: Language;
  onClose: () => void;
}

export const GuideLightbox: React.FC<GuideLightboxProps> = ({
  image,
  lang,
  onClose,
}) => {
  useEffect(() => {
    if (!image) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [image, onClose]);

  return (
    <AnimatePresence>
      {image && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={image.alt}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4 sm:p-8 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label={lang === 'ja' ? '閉じる' : 'Close'}
            className="fixed top-4 right-4 sm:top-6 sm:right-6 z-10 p-2 text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.95] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>

          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="max-w-[min(92vw,1240px)] max-h-[88vh] flex flex-col items-center gap-3 cursor-default"
          >
            <img
              src={image.src}
              alt={image.alt}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[82vh] w-auto h-auto object-contain border border-white/[0.1] shadow-[0_24px_72px_rgba(0,0,0,0.85)]"
            />
            <p className="text-xs text-[#A1A1AA]">{image.caption ?? image.alt}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface GuideContentProps {
  lang: Language;
  mode?: 'all' | 'single';
  activeSection?: GuideSectionKey;
  onZoomImage?: (image: GuideScreenshotItem) => void;
}

export const GuideContent: React.FC<GuideContentProps> = ({
  lang,
  mode = 'all',
  activeSection = 'collection',
  onZoomImage,
}) => {
  const [internalZoomImage, setInternalZoomImage] = useState<GuideScreenshotItem | null>(null);
  const sections = getGuideSections(lang);
  const visible =
    mode === 'single'
      ? sections.filter((s) => s.id === activeSection)
      : sections;

  const handleZoom = onZoomImage ?? setInternalZoomImage;

  return (
    <>
      <div className={mode === 'all' ? 'divide-y divide-white/[0.08]' : ''}>
        {visible.map((section) => {
          const isMultiImage = section.screenshots.length > 1;
          return (
            <article
              key={section.id}
              data-testid={`guide-section-${section.id}`}
              className={mode === 'all' ? 'py-10 first:pt-0 space-y-5' : 'space-y-5'}
            >
              <div
                className={
                  isMultiImage
                    ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
                    : 'w-full'
                }
              >
                {section.screenshots.map((shot) => (
                  <GuideScreenshotFrame
                    key={shot.src}
                    image={shot}
                    lang={lang}
                    onZoom={handleZoom}
                  />
                ))}
              </div>

              <div className="space-y-2.5 max-w-[66ch]">
                <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]">
                  {section.title}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#D4D4D8] leading-[1.72] break-keep [word-break:auto-phrase]">
                  {section.summary}
                </p>

                <ul className="space-y-1.5 pt-1">
                  {section.points.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-2.5 text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.68] break-keep [word-break:auto-phrase]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-[8px] w-1 h-1 bg-[#FF5500] shrink-0"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>

      {!onZoomImage && (
        <GuideLightbox
          image={internalZoomImage}
          lang={lang}
          onClose={() => setInternalZoomImage(null)}
        />
      )}
    </>
  );
};
