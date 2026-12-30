import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { DeviceKind, MouseSpec } from '../types/mouse';
import { Language, useI18n } from '../i18n';
import {
  getGuideSections,
  GuideContent,
  GuideLightbox,
  GuideScreenshotItem,
  GuideSectionKey,
} from './GuideContent';

export type GuideSectionId =
  | GuideSectionKey
  | 'overview'
  | 'bms'
  | 'device'
  | 'performance';

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: GuideSectionId;
  initialLang?: Language;
  deviceKind?: DeviceKind;
  deviceSpec?: MouseSpec;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function toGuideSectionKey(section?: GuideSectionId): GuideSectionKey {
  if (section === 'collection' || section === 'overview') return 'collection';
  if (section === 'controls') return 'controls';
  if (section === 'buttons') return 'buttons';
  if (section === 'battery' || section === 'bms') return 'battery';
  if (section === 'tools' || section === 'device' || section === 'performance') return 'tools';
  if (section === 'account') return 'account';
  return 'collection';
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  open,
  onClose,
  initialSection = 'collection',
  initialLang,
}) => {
  const { lang: appLang } = useI18n();
  const [guideLang, setGuideLang] = useState<Language>(() => initialLang ?? appLang);
  const [activeSection, setActiveSection] = useState<GuideSectionKey>(() =>
    toGuideSectionKey(initialSection)
  );
  const [zoomedImage, setZoomedImage] = useState<GuideScreenshotItem | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setGuideLang(initialLang ?? appLang);
      setActiveSection(toGuideSectionKey(initialSection));
      setZoomedImage(null);
    }
  }, [open, appLang, initialLang, initialSection]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeSection, guideLang]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedImage) {
          setZoomedImage(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, zoomedImage]);

  const isJa = guideLang === 'ja';
  const sections = getGuideSections(guideLang);
  const currentIdx = Math.max(
    0,
    sections.findIndex((s) => s.id === activeSection)
  );
  const prevSection = currentIdx > 0 ? sections[currentIdx - 1] : null;
  const nextSection =
    currentIdx < sections.length - 1 ? sections[currentIdx + 1] : null;

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-guide-modal-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[960px] h-[min(86vh,700px)] bg-[#141417] shadow-[0_28px_72px_rgba(0,0,0,0.82)] flex flex-col overflow-hidden"
            >
              {/* Top Bar: Clean Title + Language Toggle & × Only (No duplicate close button) */}
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <h2
                  id="user-guide-modal-title"
                  className="text-base sm:text-lg font-semibold tracking-tight text-[#F4F4F6] truncate"
                >
                  {isJa ? 'アプリガイド' : 'App Guide'}
                </h2>

                <div className="flex items-center gap-4 shrink-0">
                  <div
                    role="radiogroup"
                    aria-label={isJa ? 'ガイド言語切替' : 'Switch guide language'}
                    className="inline-flex items-center gap-3 text-xs"
                  >
                    {(
                      [
                        { code: 'ja', label: '日本語' },
                        { code: 'en', label: 'English' },
                      ] as const
                    ).map((opt) => {
                      const selected = guideLang === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setGuideLang(opt.code)}
                          className={`relative py-0.5 font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                            selected
                              ? 'text-[#F4F4F6]'
                              : 'text-[#71717A] hover:text-[#D4D4D8]'
                          }`}
                        >
                          {opt.label}
                          {selected && (
                            <motion.span
                              layoutId="guide-modal-lang-underline"
                              transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                              className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500]"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={isJa ? '閉じる' : 'Close'}
                    className="p-1.5 -mr-1.5 text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.95] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              {/* 2-Pane Body */}
              <div className="flex-1 min-h-0 flex flex-col md:flex-row">
                <nav
                  aria-label={isJa ? 'ガイド目次' : 'Guide sections'}
                  className="md:w-[220px] shrink-0 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#111113]/65 flex md:flex-col overflow-x-auto md:overflow-y-auto subtle-scrollbar"
                >
                  {sections.map((section) => {
                    const isActive = section.id === activeSection;
                    return (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => setActiveSection(section.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`relative px-5 py-3.5 md:py-4 flex items-center text-left text-xs font-medium whitespace-nowrap md:whitespace-normal transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none ${
                          isActive
                            ? 'text-[#F4F4F6] bg-white/[0.03]'
                            : 'text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.015]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="user-guide-nav-indicator"
                            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                            className="absolute bottom-0 left-0 right-0 h-[2px] md:top-0 md:bottom-0 md:right-auto md:w-[2px] md:h-auto bg-[#FF5500] pointer-events-none"
                            aria-hidden="true"
                          />
                        )}
                        <span className="leading-snug">{section.navLabel}</span>
                      </button>
                    );
                  })}
                </nav>

                <div
                  ref={contentScrollRef}
                  className="flex-1 min-h-0 overflow-y-auto subtle-scrollbar px-6 py-6 sm:px-8 sm:py-7"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`${guideLang}-${activeSection}`}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                    >
                      <GuideContent
                        lang={guideLang}
                        mode="single"
                        activeSection={activeSection}
                        onZoomImage={setZoomedImage}
                      />
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>

              {/* Bottom Prev / Next Bar (No duplicate Close button) */}
              <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#111113]/70 flex items-center justify-between gap-4 shrink-0 text-xs">
                <button
                  type="button"
                  disabled={!prevSection}
                  onClick={() => prevSection && setActiveSection(prevSection.id)}
                  className="py-1 text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  ← {prevSection ? prevSection.navLabel : isJa ? '前へ' : 'Previous'}
                </button>
                <button
                  type="button"
                  disabled={!nextSection}
                  onClick={() => nextSection && setActiveSection(nextSection.id)}
                  className="py-1 text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {nextSection ? nextSection.navLabel : isJa ? '次へ' : 'Next'} →
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <GuideLightbox
        image={zoomedImage}
        lang={guideLang}
        onClose={() => setZoomedImage(null)}
      />
    </>
  );
};
