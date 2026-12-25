import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, ChevronLeft, Compass, Download, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { TabId } from '../types/mouse';

export interface DemoGuidedTourProps {
  onSelectTab?: (tab: TabId) => void;
  onExitDemo?: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DOWNLOAD_LATEST_URL = '/api/download/latest';

interface TourStep {
  id: string;
  targetTab?: TabId;
  titleJa: string;
  titleEn: string;
  descJa: string;
  descEn: string;
}

const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'collection',
    titleJa: '複数メーカーを 1 画面で管理',
    titleEn: 'Manage all brands in one place',
    descJa:
      '26 メーカー・675 機種の設定やバッテリー残量を、メーカーごとの常駐ソフトなしで切り替えられます。まずは接続済みマウスをクリックして開いてみてください。',
    descEn:
      'Switch between 26 brands and 675 models without vendor bloatware. Click any mouse card to enter its control workspace.',
  },
  {
    id: 'home',
    targetTab: 'Home',
    titleJa: 'DPI・ポーリングレートを即座に調整',
    titleEn: 'Instant DPI & Polling Rate control',
    descJa:
      'DPI ステージや最大 8,000Hz ポーリングレート、LOD などのセンサー設定をすっきりした UI で変更できます。',
    descEn:
      'Adjust DPI stages, up to 8,000Hz polling rate, and sensor settings in a clean, distraction-free interface.',
  },
  {
    id: 'buttons',
    targetTab: 'Buttons',
    titleJa: 'ボタン割り当て & マクロ編集',
    titleEn: 'Button Remapping & Macro Studio',
    descJa:
      'サイドボタンやホイールのリマップ、ミリ秒単位のマクロ記録をオンボードメモリに保存できます。',
    descEn:
      'Remap side buttons and scroll actions, or record millisecond-accurate macros directly to onboard memory.',
  },
  {
    id: 'battery',
    targetTab: 'Battery',
    titleJa: '高精度バッテリー推定 (BMS)',
    titleEn: 'Precision Battery Estimation (BMS)',
    descJa:
      'ポーリングレート別の残り稼働時間を推定し、タスクバーやゲーム内オーバーレイからいつでも確認できます。',
    descEn:
      'Estimate remaining runtime by polling rate and monitor battery levels from the taskbar or in-game overlay.',
  },
] as const;

export const DemoGuidedTour: React.FC<DemoGuidedTourProps> = ({
  onSelectTab,
  onExitDemo,
}) => {
  const { lang } = useI18n();
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [minimized, setMinimized] = useState<boolean>(false);
  const [completed, setCompleted] = useState<boolean>(false);

  const current = TOUR_STEPS[stepIdx];
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  const goToStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIdx));
    setStepIdx(clamped);
    const target = TOUR_STEPS[clamped].targetTab;
    if (target && onSelectTab) {
      onSelectTab(target);
    }
  };

  if (minimized) {
    return (
      <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2">
        <button
          type="button"
          data-testid="demo-tour-reopen-btn"
          onClick={() => setMinimized(false)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#16161B]/95 backdrop-blur-sm border border-white/[0.14] hover:border-[#FF5500] text-xs font-medium text-[#E4E4E7] hover:text-[#FF5500] shadow-xl transition-colors cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>{lang === 'ja' ? 'デモガイド' : 'Demo Guide'}</span>
        </button>

        <a
          href={DOWNLOAD_LATEST_URL}
          data-testid="demo-floating-download-cta"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold shadow-xl transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          <span>{lang === 'ja' ? 'Windows 版をダウンロード' : 'Download for Windows'}</span>
        </a>
      </div>
    );
  }

  return (
    <AnimatePresence>
      <motion.aside
        key="demo-guided-tour"
        data-testid="demo-guided-tour"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
        className="fixed bottom-4 right-4 z-40 w-[min(360px,calc(100vw-2rem))] bg-[#16161B]/95 backdrop-blur-md border border-white/[0.14] shadow-2xl"
      >
        <div className="h-[2px] w-full bg-white/[0.08]">
          <div
            className="h-full bg-[#FF5500] transition-[width] duration-200"
            style={{
              width: completed
                ? '100%'
                : `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%`,
            }}
          />
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wide text-[#FF5500] tabular-nums">
              {completed
                ? lang === 'ja'
                  ? 'ガイド完了'
                  : 'Tour complete'
                : lang === 'ja'
                  ? `デモガイド ${stepIdx + 1} / ${TOUR_STEPS.length}`
                  : `Demo Tour ${stepIdx + 1} / ${TOUR_STEPS.length}`}
            </span>
            <button
              type="button"
              aria-label={lang === 'ja' ? 'ガイドを閉じる' : 'Dismiss tour'}
              data-testid="demo-tour-dismiss-btn"
              onClick={() => setMinimized(true)}
              className="p-1 text-[#71717A] hover:text-[#F4F4F6] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {completed ? (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F4F4F6]">
                  {lang === 'ja'
                    ? '実機で MOUSE DECK を使ってみませんか？'
                    : 'Ready to use MOUSE DECK with your own mouse?'}
                </h3>
                <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
                  {lang === 'ja'
                    ? 'Windows 10/11 (x64) 無料・インストール不要の単体実行ファイルですぐに始められます。'
                    : 'Free, portable Windows 10/11 (x64) executable — no installer required.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={DOWNLOAD_LATEST_URL}
                  data-testid="demo-tour-download-cta"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>
                    {lang === 'ja' ? 'Windows 版をダウンロード' : 'Download for Windows'}
                  </span>
                </a>
                {onExitDemo && (
                  <button
                    type="button"
                    onClick={onExitDemo}
                    className="px-3 py-2 border border-white/[0.12] hover:border-white/30 text-xs text-[#D4D4D8] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {lang === 'ja' ? 'デモ終了' : 'Exit Demo'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div>
                <h3 className="text-sm font-semibold text-[#F4F4F6]">
                  {lang === 'ja' ? current.titleJa : current.titleEn}
                </h3>
                <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed">
                  {lang === 'ja' ? current.descJa : current.descEn}
                </p>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => goToStep(stepIdx - 1)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{lang === 'ja' ? '戻る' : 'Back'}</span>
                </button>

                <button
                  type="button"
                  data-testid="demo-tour-next-btn"
                  onClick={() => {
                    if (isLast) {
                      setCompleted(true);
                    } else {
                      goToStep(stepIdx + 1);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {isLast ? (
                    <>
                      <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                      <span>{lang === 'ja' ? '完了' : 'Finish'}</span>
                    </>
                  ) : (
                    <>
                      <span>{lang === 'ja' ? '次へ' : 'Next'}</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </motion.aside>
    </AnimatePresence>
  );
};
