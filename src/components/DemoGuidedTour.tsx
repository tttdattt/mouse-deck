import React, { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Download, Minus, X } from 'lucide-react';
import { TabId } from '../types/mouse';
import { useI18n } from '../i18n';

export interface DemoGuidedTourProps {
  onSelectTab?: (tab: TabId) => void;
  onExitDemo?: () => void;
}

interface TourStep {
  id: string;
  titleJa: string;
  titleEn: string;
  bodyJa: string;
  bodyEn: string;
  targetTab?: TabId;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'collection',
    titleJa: '複数メーカー管理',
    titleEn: 'Manage Multiple Brands',
    bodyJa:
      '複数ブランドのゲーミングマウスを 1 つのアプリにまとめ、コレクション画面から切り替えて管理できます。',
    bodyEn:
      'Keep gaming mice from multiple brands in one place and switch between them from the collection screen.',
  },
  {
    id: 'performance',
    titleJa: 'DPI・ポーリング設定',
    titleEn: 'DPI & Polling Settings',
    bodyJa:
      'DPI ステージやポーリングレート、センサー挙動をプロファイルごとに分かりやすく調整できます。',
    bodyEn:
      'Adjust DPI stages, polling rate, and sensor behavior cleanly for each profile.',
    targetTab: 'Home',
  },
  {
    id: 'buttons',
    titleJa: 'ボタン・マクロ',
    titleEn: 'Buttons & Macros',
    bodyJa:
      '各ボタンのキー割り当てやマクロ設定を直感的に編集し、ゲームごとの操作を最適化できます。',
    bodyEn:
      'Customize button bindings and macros per profile to match each game.',
    targetTab: 'Buttons',
  },
  {
    id: 'battery',
    titleJa: 'バッテリー推定',
    titleEn: 'Battery Estimation',
    bodyJa:
      '残量とポーリングレートに応じた残り稼働時間の目安を確認し、充電タイミングを把握できます。',
    bodyEn:
      'Check remaining battery life estimates based on polling rate so you know when to recharge.',
    targetTab: 'Battery',
  },
];

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const DemoGuidedTour: React.FC<DemoGuidedTourProps> = ({
  onSelectTab,
  onExitDemo,
}) => {
  const { lang } = useI18n();
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, nextIndex));
      setStepIndex(clamped);
      const nextStep = TOUR_STEPS[clamped];
      if (nextStep?.targetTab) {
        onSelectTab?.(nextStep.targetTab);
      }
    },
    [onSelectTab]
  );

  if (isDismissed) return null;

  const currentStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  return (
    <div
      data-testid="demo-guided-tour"
      className="fixed bottom-4 right-4 z-40 max-w-[calc(100vw-2rem)]"
    >
      <AnimatePresence mode="wait" initial={false}>
        {isMinimized ? (
          <motion.div
            key="demo-tour-minimized"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="flex items-center gap-3 px-3.5 py-2 bg-[#141417]/95 backdrop-blur-md border border-white/[0.12] shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
          >
            <button
              type="button"
              data-testid="demo-tour-restore-btn"
              onClick={() => setIsMinimized(false)}
              className="text-xs font-semibold text-[#F4F4F6] hover:text-[#FF5500] transition-colors cursor-pointer whitespace-nowrap"
            >
              {lang === 'ja' ? 'デモガイド' : 'Demo Guide'}
            </button>

            {onExitDemo && (
              <>
                <span aria-hidden="true" className="w-px h-3.5 bg-white/[0.12]" />
                <button
                  type="button"
                  data-testid="demo-tour-minimized-download-btn"
                  onClick={() => onExitDemo()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>
                    {lang === 'ja' ? 'Windows 版をダウンロード' : 'Download for Windows'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              aria-label={lang === 'ja' ? '閉じる' : 'Close'}
              data-testid="demo-tour-close-btn"
              onClick={() => setIsDismissed(true)}
              className="p-0.5 text-[#71717A] hover:text-[#F4F4F6] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </motion.div>
        ) : (
          <motion.aside
            key="demo-tour-expanded"
            aria-label={lang === 'ja' ? 'Web デモガイド' : 'Web Demo Guide'}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            className="w-[320px] sm:w-[340px] bg-[#141417]/95 backdrop-blur-md border border-white/[0.12] shadow-[0_18px_48px_rgba(0,0,0,0.65)]"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#FF5500] whitespace-nowrap">
                  {lang === 'ja' ? 'デモガイド' : 'Demo Guide'}
                </span>
                <span className="text-[11px] font-medium tabular-nums text-[#71717A]">
                  {stepIndex + 1} / {TOUR_STEPS.length}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label={lang === 'ja' ? '最小化' : 'Minimize'}
                  data-testid="demo-tour-minimize-btn"
                  onClick={() => setIsMinimized(true)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  aria-label={lang === 'ja' ? '閉じる' : 'Close'}
                  data-testid="demo-tour-close-btn"
                  onClick={() => setIsDismissed(true)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Step Content */}
            <div className="px-4 py-3.5 min-h-[104px]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={currentStep.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="space-y-1.5"
                >
                  <h3 className="text-sm font-semibold text-[#F4F4F6] leading-snug">
                    {lang === 'ja' ? currentStep.titleJa : currentStep.titleEn}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    {lang === 'ja' ? currentStep.bodyJa : currentStep.bodyEn}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer Navigation */}
            <div className="px-4 py-3 border-t border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {TOUR_STEPS.map((step, idx) => {
                  const active = idx === stepIndex;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      aria-label={`${idx + 1}: ${lang === 'ja' ? step.titleJa : step.titleEn}`}
                      aria-current={active ? 'step' : undefined}
                      onClick={() => goToStep(idx)}
                      className={`h-1.5 rounded-full transition-[width,background-color] duration-200 cursor-pointer ${
                        active
                          ? 'w-4 bg-[#FF5500]'
                          : 'w-1.5 bg-white/25 hover:bg-white/50'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="demo-tour-prev-btn"
                  disabled={isFirst}
                  onClick={() => goToStep(stepIndex - 1)}
                  className="inline-flex items-center gap-0.5 px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{lang === 'ja' ? '戻る' : 'Back'}</span>
                </button>

                {isLast ? (
                  onExitDemo ? (
                    <button
                      type="button"
                      data-testid="demo-tour-exit-btn"
                      onClick={() => onExitDemo()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                      <span>{lang === 'ja' ? 'ダウンロード' : 'Download'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid="demo-tour-done-btn"
                      onClick={() => setIsDismissed(true)}
                      className="px-3 py-1.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {lang === 'ja' ? '完了' : 'Done'}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    data-testid="demo-tour-next-btn"
                    onClick={() => goToStep(stepIndex + 1)}
                    className="inline-flex items-center gap-0.5 px-3 py-1.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span>{lang === 'ja' ? '次へ' : 'Next'}</span>
                    <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.85} />
                  </button>
                )}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
};
