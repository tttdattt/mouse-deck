import React, { useEffect, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, ArrowRight, Download, Loader2, RotateCcw, X } from 'lucide-react';
import { APP_VERSION, AppUpdateInfo } from '../services/mouseApi';
import { useI18n } from '../i18n';
import { extractLocalizedReleaseNotes } from '../utils/releaseNotes';

export type AppUpdateUiStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'installing'
  | 'done'
  | 'error';

export interface AppUpdateViewState {
  status: AppUpdateUiStatus;
  info: AppUpdateInfo | null;
  lastCheckedAt: string | null;
  upToDateAnimKey: number;
}

export interface UpdateConfirmModalProps {
  open: boolean;
  updateState: AppUpdateViewState;
  onInstall: () => Promise<void>;
  onClose: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function formatVersion(version: string | null | undefined): string {
  if (!version) return '';
  const normalized = version.trim().replace(/^v/i, '');
  return normalized ? `v${normalized}` : '';
}

interface ParsedNoteLine {
  type: 'heading' | 'bullet' | 'text';
  text: string;
}

function parseReleaseNoteLines(notes: string): ParsedNoteLine[] {
  const result: ParsedNoteLine[] = [];
  for (const rawLine of notes.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^#{1,4}\s+/.test(trimmed)) {
      result.push({
        type: 'heading',
        text: trimmed.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '').trim(),
      });
    } else if (/^[-*•・]\s+/.test(trimmed)) {
      result.push({
        type: 'bullet',
        text: trimmed.replace(/^[-*•・]\s+/, '').replace(/\*\*/g, '').trim(),
      });
    } else {
      result.push({
        type: 'text',
        text: trimmed.replace(/\*\*/g, '').trim(),
      });
    }
  }
  return result;
}

export const UpdateConfirmModal: React.FC<UpdateConfirmModalProps> = ({
  open,
  updateState,
  onInstall,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const prefersReducedMotion = useReducedMotion();

  const isInstalling = updateState.status === 'installing';
  const isError = updateState.status === 'error';
  const isChecking = updateState.status === 'checking';

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isInstalling) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isInstalling, onClose]);

  const currentLabel = formatVersion(updateState.info?.currentVersion || APP_VERSION);
  const latestLabel = formatVersion(updateState.info?.latestVersion);
  const showTransition = Boolean(currentLabel && latestLabel && currentLabel !== latestLabel);

  const localizedNotes = useMemo(
    () => extractLocalizedReleaseNotes(updateState.info?.releaseNotes, lang),
    [updateState.info?.releaseNotes, lang]
  );

  const parsedLines = useMemo(
    () => (localizedNotes ? parseReleaseNoteLines(localizedNotes) : []),
    [localizedNotes]
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="update-confirm-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.01 : 0.16, ease: EASE_OUT_EXPO }}
          onClick={(event) => {
            if (event.target === event.currentTarget && !isInstalling) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <motion.div
            key="update-confirm-card"
            data-testid="update-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-confirm-title"
            initial={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }
            }
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.2, ease: EASE_OUT_EXPO }}
            className="w-full max-w-[460px] bg-[#18181B] border border-[#27272A] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Top accent hairline */}
            <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />

            {/* Header */}
            <div className="px-6 pt-5 pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 flex items-center justify-center bg-[#FF5500]/10 border border-[#FF5500]/25 shrink-0 mt-0.5">
                    <Download
                      className="w-[18px] h-[18px] text-[#FF5500]"
                      strokeWidth={1.85}
                    />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="update-confirm-title"
                      className="text-[16px] font-semibold tracking-[-0.015em] text-[#F4F4F5] leading-snug"
                    >
                      {t.updateConfirmModal.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                      {t.updateConfirmModal.description}
                    </p>

                    {(showTransition || latestLabel || currentLabel) && (
                      <div
                        data-testid="update-confirm-version-badge"
                        className="mt-3 inline-flex items-center gap-2 px-2.5 py-1 bg-[#111113] border border-[#27272A] text-[12px] font-mono tabular-nums leading-none"
                      >
                        {showTransition ? (
                          <>
                            <span className="text-[#8E8E96]">{currentLabel}</span>
                            <ArrowRight
                              className="w-3.5 h-3.5 text-[#FF5500] shrink-0"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-[#FF5500]">{latestLabel}</span>
                          </>
                        ) : (
                          <span className="font-semibold text-[#FF5500]">
                            {latestLabel || currentLabel}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isInstalling}
                  onClick={onClose}
                  aria-label={t.updateConfirmModal.closeAria}
                  className="p-1.5 text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors duration-150 active:scale-[0.95] shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {/* Release Notes Section */}
            <div className="border-t border-[#27272A] bg-[#111113]/65 px-6 py-4">
              <div className="text-[11px] font-mono font-semibold tracking-[0.08em] uppercase text-[#8E8E96] mb-2.5">
                {t.updateConfirmModal.whatsNewLabel}
              </div>

              <div
                data-testid="update-confirm-release-notes"
                className="max-h-56 overflow-y-auto subtle-scrollbar pr-1.5"
              >
                {isChecking && parsedLines.length === 0 ? (
                  <div className="flex items-center gap-2 py-2 text-xs text-[#8E8E96]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5500] shrink-0" />
                    <span>{t.settings.appUpdateChecking}</span>
                  </div>
                ) : parsedLines.length > 0 ? (
                  <div className="space-y-2 text-[13px] leading-[1.65] text-[#D4D4D8] break-words">
                    {parsedLines.map((item, idx) => {
                      if (item.type === 'heading') {
                        return (
                          <div
                            key={idx}
                            className="pt-1 text-xs font-semibold tracking-wide text-[#F4F4F6]"
                          >
                            {item.text}
                          </div>
                        );
                      }
                      if (item.type === 'bullet') {
                        return (
                          <div key={idx} className="flex items-start gap-2">
                            <span
                              className="w-1 h-1 mt-[9px] bg-[#FF5500] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">{item.text}</span>
                          </div>
                        );
                      }
                      return (
                        <p key={idx} className="text-[#D4D4D8]">
                          {item.text}
                        </p>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13px] leading-[1.65] text-[#A1A1AA]">
                    {t.updateConfirmModal.fallbackNotes}
                  </p>
                )}
              </div>

              <AnimatePresence initial={false}>
                {isError && (
                  <motion.div
                    key="update-confirm-error"
                    data-testid="update-confirm-error"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                    className="mt-3.5 px-3 py-2.5 border border-[#EF4444]/35 bg-[#EF4444]/[0.08] flex items-start gap-2 text-xs text-[#FCA5A5]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>{t.updateConfirmModal.errorMessage}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Footer */}
            <div className="border-t border-[#27272A] bg-[#141417] px-6 py-3.5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                data-testid="update-confirm-cancel-btn"
                disabled={isInstalling}
                onClick={onClose}
                className="px-4 py-2 border border-white/[0.12] hover:border-white/25 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                {t.updateConfirmModal.cancelBtn}
              </button>

              <button
                type="button"
                data-testid="update-confirm-install-btn"
                disabled={isInstalling || isChecking}
                onClick={() => void onInstall()}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2 bg-[#FF5500] hover:bg-[#FF6B22] text-[#111113] text-xs font-semibold tracking-[0.01em] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5500]"
              >
                {isInstalling ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={2} />
                    <span>{t.updateConfirmModal.updatingBtn}</span>
                  </>
                ) : isError ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                    <span>{t.updateConfirmModal.retryBtn}</span>
                  </>
                ) : (
                  <span>{t.updateConfirmModal.updateBtn}</span>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
