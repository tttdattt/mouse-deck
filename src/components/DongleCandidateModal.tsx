import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import { DeviceKind, SharedDongleCandidate } from '../types/mouse';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import { DISCORD_INVITE_URL, handleExternalLinkClick } from '../constants/links';
import { useI18n } from '../i18n';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface DongleCandidateModalProps {
  open: boolean;
  mode: 'select' | 'correct';
  candidates: SharedDongleCandidate[];
  currentDeviceKind?: DeviceKind | null;
  isSubmitting?: boolean;
  allowDismiss?: boolean;
  onSelectCandidate: (candidate: SharedDongleCandidate) => void | Promise<void>;
  onClose: () => void;
  onOpenContact?: () => void;
  onOpenCommunity?: () => void;
}

function hasLeadingBrand(brand: string | null | undefined, displayName: string): boolean {
  const b = (brand ?? '').trim().toLowerCase();
  if (!b) return false;
  const d = displayName.trim().toLowerCase();
  return d === b || d.startsWith(`${b} `) || d.startsWith(`${b}-`);
}

export const DongleCandidateModal: React.FC<DongleCandidateModalProps> = ({
  open,
  mode,
  candidates,
  currentDeviceKind = null,
  isSubmitting = false,
  allowDismiss = true,
  onSelectCandidate,
  onClose,
  onOpenContact,
  onOpenCommunity,
}) => {
  const { t } = useI18n();
  const copy = t.collection.dongleCandidate;
  const [showNotListed, setShowNotListed] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (open) {
      setShowNotListed(false);
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open || !allowDismiss) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, allowDismiss, isSubmitting, onClose]);

  const title = showNotListed
    ? copy.notListedTitle
    : mode === 'correct'
      ? copy.correctTitle
      : copy.selectTitle;

  const subtitle = showNotListed
    ? null
    : mode === 'correct'
      ? copy.correctSubtitle
      : copy.selectSubtitle;

  const notListedLinkLabel =
    mode === 'correct' ? copy.notListedCorrect : copy.notListedSelect;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="dongle-candidate-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dongle-candidate-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          onClick={() => {
            if (allowDismiss && !isSubmitting) {
              onClose();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            data-testid="dongle-candidate-modal"
            data-mode={mode}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-4 border-b border-white/[0.06] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2
                  id="dongle-candidate-modal-title"
                  className="text-base font-bold tracking-[-0.015em] text-[#F4F4F6] [word-break:auto-phrase]"
                >
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-1 text-xs text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                    {subtitle}
                  </p>
                )}
              </div>

              {allowDismiss && (
                <button
                  type="button"
                  data-testid="dongle-candidate-close-btn"
                  aria-label={t.common.close}
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="p-1 -mr-1 text-[#8E8E96] hover:text-white transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              )}
            </div>

            {/* Body */}
            <AnimatePresence mode="wait" initial={false}>
              {showNotListed ? (
                <motion.div
                  key="dongle-not-listed-view"
                  data-testid="dongle-candidate-not-listed-view"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="px-6 py-5 space-y-5"
                >
                  <p className="text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed [word-break:auto-phrase]">
                    {copy.notListedBody}
                  </p>

                  <div className="flex flex-wrap items-center gap-4">
                    {onOpenContact ? (
                      <>
                        <button
                          type="button"
                          data-testid="dongle-candidate-open-contact-btn"
                          onClick={() => {
                            onClose();
                            onOpenContact();
                          }}
                          className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                        >
                          {copy.openContact}
                        </button>
                        {onOpenCommunity ? (
                          <button
                            type="button"
                            data-testid="dongle-candidate-open-community-btn"
                            onClick={() => {
                              onClose();
                              onOpenCommunity();
                            }}
                            className="inline-flex items-center gap-1.5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                          >
                            <span>{copy.openCommunity}</span>
                          </button>
                        ) : (
                          <a
                            href={DISCORD_INVITE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid="dongle-candidate-open-community-link"
                            onClick={(e) => handleExternalLinkClick(e, DISCORD_INVITE_URL)}
                            className="inline-flex items-center gap-1.5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors"
                          >
                            <span>{copy.openCommunity}</span>
                            <ExternalLink className="w-3 h-3 opacity-75" strokeWidth={1.75} />
                          </a>
                        )}
                      </>
                    ) : onOpenCommunity ? (
                      <button
                        type="button"
                        data-testid="dongle-candidate-open-community-btn"
                        onClick={() => {
                          onClose();
                          onOpenCommunity();
                        }}
                        className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                      >
                        {copy.openCommunity}
                      </button>
                    ) : (
                      <a
                        href={DISCORD_INVITE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="dongle-candidate-open-community-link"
                        onClick={(e) => handleExternalLinkClick(e, DISCORD_INVITE_URL)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-white text-xs font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150"
                      >
                        <span>{copy.openCommunity}</span>
                        <ExternalLink className="w-3 h-3" strokeWidth={2} />
                      </a>
                    )}
                  </div>

                  {candidates.length > 0 && (
                    <div className="pt-3 border-t border-white/[0.06]">
                      <button
                        type="button"
                        data-testid="dongle-candidate-back-to-list-btn"
                        onClick={() => setShowNotListed(false)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{copy.backToList}</span>
                      </button>
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key="dongle-candidate-list-view"
                  data-testid="dongle-candidate-list-view"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                >
                  {candidates.length > 0 ? (
                    <div className="max-h-[360px] overflow-y-auto subtle-scrollbar divide-y divide-white/[0.06]">
                      {candidates.map((cand) => {
                        const isCurrent =
                          mode === 'correct' &&
                          Boolean(currentDeviceKind) &&
                          cand.deviceKind === currentDeviceKind;
                        const showBrand =
                          Boolean(cand.brand?.trim()) &&
                          !hasLeadingBrand(cand.brand, cand.displayName);
                        const imgFailed = failedImages[cand.deviceKind];

                        return (
                          <button
                            key={cand.deviceKind}
                            type="button"
                            data-testid={`dongle-candidate-option-${cand.deviceKind}`}
                            disabled={isSubmitting}
                            onClick={() => void onSelectCandidate(cand)}
                            className="group w-full px-6 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.05] active:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:bg-white/[0.06]"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-12 h-12 bg-[#0D0D10] flex items-center justify-center shrink-0">
                                {cand.imageUrl && !imgFailed ? (
                                  <img
                                    src={cand.imageUrl}
                                    alt={cand.displayName}
                                    referrerPolicy="no-referrer"
                                    draggable={false}
                                    onError={() =>
                                      setFailedImages((prev) => ({
                                        ...prev,
                                        [cand.deviceKind]: true,
                                      }))
                                    }
                                    className="w-10 h-10 object-contain transition-transform duration-150 group-hover:scale-105"
                                  />
                                ) : (
                                  <TopDownMouseSilhouette online={true} size="compact" />
                                )}
                              </div>

                              <div className="min-w-0">
                                {showBrand && (
                                  <div className="text-[11px] font-medium text-[#8E8E96] truncate">
                                    {cand.brand}
                                  </div>
                                )}
                                <div className="text-sm font-semibold text-[#F4F4F6] group-hover:text-white truncate">
                                  {cand.displayName}
                                </div>
                              </div>
                            </div>

                            {isCurrent ? (
                              <span className="text-[11px] font-medium text-[#FF5500] shrink-0">
                                {copy.currentLabel}
                              </span>
                            ) : (
                              <ChevronRight
                                className="w-4 h-4 text-[#71717A] group-hover:text-[#FF5500] group-hover:translate-x-0.5 transition-[color,transform] duration-150 shrink-0"
                                strokeWidth={1.75}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="px-6 py-8 text-center">
                      <p className="text-xs text-[#A1A1AA] [word-break:auto-phrase]">
                        {copy.emptyCandidates}
                      </p>
                    </div>
                  )}

                  {/* Subtle bottom text link for missing models */}
                  <div className="px-6 py-3.5 border-t border-white/[0.06] flex items-center justify-center">
                    <button
                      type="button"
                      data-testid="dongle-candidate-not-listed-btn"
                      disabled={isSubmitting}
                      onClick={() => setShowNotListed(true)}
                      className="text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {notListedLinkLabel}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
