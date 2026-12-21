import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import { useI18n } from '../i18n';

export interface UpdateCompletedModalProps {
  open: boolean;
  previousVersion: string;
  currentVersion: string;
  releaseNotes: string;
  onClose: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function formatVersion(version: string): string {
  const normalized = version.trim().replace(/^v/i, '');
  return normalized ? `v${normalized}` : '';
}

export const UpdateCompletedModal: React.FC<UpdateCompletedModalProps> = ({
  open,
  previousVersion,
  currentVersion,
  releaseNotes,
  onClose,
}) => {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const prevLabel = formatVersion(previousVersion);
  const currLabel = formatVersion(currentVersion);
  const showTransition = Boolean(prevLabel && currLabel && prevLabel !== currLabel);
  const trimmedNotes = releaseNotes.trim();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="update-completed-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.01 : 0.18, ease: EASE_OUT_EXPO }}
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <motion.div
            key="update-completed-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-completed-title"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 8 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 4 }
            }
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.22, ease: EASE_OUT_EXPO }}
            className="w-full max-w-md bg-[#18181B] border border-[#27272A] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Top accent hairline */}
            <div className="h-[2px] w-full bg-[#FF5500]" />

            {/* Header */}
            <div className="px-6 pt-5 pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 flex items-center justify-center bg-[#FF5500]/10 border border-[#FF5500]/25 shrink-0 mt-0.5">
                    <CheckCircle2 className="w-[18px] h-[18px] text-[#FF5500]" strokeWidth={1.85} />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="update-completed-title"
                      className="text-[16px] font-semibold tracking-[-0.01em] text-[#F4F4F5] leading-snug"
                    >
                      {t.updateCompletedModal.title}
                    </h2>

                    {(showTransition || currLabel) && (
                      <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 bg-[#111113] border border-[#27272A] text-xs font-semibold tabular-nums leading-none">
                        {showTransition ? (
                          <>
                            <span className="font-medium text-[#A1A1AA]">{prevLabel}</span>
                            <ArrowRight
                              className="w-3.5 h-3.5 text-[#FF5500] shrink-0"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-[#FF5500]">{currLabel}</span>
                          </>
                        ) : (
                          <span className="font-semibold text-[#FF5500]">{currLabel}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t.updateCompletedModal.closeAria}
                  className="p-1.5 text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors duration-150 active:scale-[0.95] shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Release Notes Section */}
            <div className="border-t border-[#27272A] bg-[#111113]/65 px-6 py-4">
              <div className="text-xs font-semibold tracking-[0.06em] uppercase text-[#A1A1AA] mb-2.5">
                {t.updateCompletedModal.whatsNewLabel}
              </div>

              <div className="max-h-56 overflow-y-auto subtle-scrollbar pr-1">
                {trimmedNotes ? (
                  <div className="whitespace-pre-line text-[13px] leading-[1.7] text-[#D4D4D8] break-words">
                    {trimmedNotes}
                  </div>
                ) : (
                  <p className="text-[13px] leading-[1.7] text-[#A1A1AA]">
                    {t.updateCompletedModal.fallbackNotes}
                  </p>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-[#27272A] bg-[#141417] px-6 py-3.5 flex items-center justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 bg-[#FF5500] hover:bg-[#FF6B22] text-[#111113] text-[13px] font-semibold tracking-[0.01em] transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5500] cursor-pointer"
              >
                {t.updateCompletedModal.confirmBtn}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
