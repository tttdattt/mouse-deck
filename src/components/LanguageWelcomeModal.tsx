import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Globe } from 'lucide-react';
import { Language } from '../i18n';

export const INITIAL_LANGUAGE_SELECTED_KEY = 'maya_deck_initial_lang_selected';

export function hasSelectedInitialLanguage(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(INITIAL_LANGUAGE_SELECTED_KEY) === '1';
  } catch {
    return true;
  }
}

export function markInitialLanguageSelected(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INITIAL_LANGUAGE_SELECTED_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

interface LanguageWelcomeModalProps {
  open: boolean;
  onSelectLanguage: (lang: Language) => void;
  onConfirm: (lang: Language) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const LanguageWelcomeModal: React.FC<LanguageWelcomeModalProps> = ({
  open,
  onSelectLanguage,
  onConfirm,
}) => {
  const [selectedLang, setSelectedLang] = useState<Language | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const handleChoose = (lang: Language) => {
    setSelectedLang(lang);
    onSelectLanguage(lang);
  };

  const handleConfirm = () => {
    if (!selectedLang) return;
    markInitialLanguageSelected();
    onConfirm(selectedLang);
  };

  const copy =
    selectedLang === 'ja'
      ? {
          title: 'MOUSE DECK へようこそ！',
          subtitle: '使用する言語が「日本語」に設定されました。',
          helper: 'あとから設定画面でいつでも言語を変更できます。',
          cta: 'はじめる',
        }
      : selectedLang === 'en'
        ? {
            title: 'Welcome to MOUSE DECK!',
            subtitle: 'Display language is set to English.',
            helper: 'You can change the language anytime in Settings.',
            cta: 'Get Started',
          }
        : {
            title: 'MOUSE DECK へようこそ！ / Welcome to MOUSE DECK',
            subtitle: '使用する言語を選択してください / Please select your language',
            helper: '日本語または English を選ぶと、そのまま言語が切り替わります / Choose a language to preview and continue',
            cta: 'はじめる / Get Started',
          };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="language-welcome-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="language-welcome-title"
          data-testid="language-welcome-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="w-full max-w-[520px] bg-[#141417] border border-white/[0.14] shadow-[0_28px_72px_rgba(0,0,0,0.8)] overflow-hidden"
          >
            <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />

            <div className="px-6 sm:px-7 pt-6 pb-7 space-y-6">
              {/* Brand Mark */}
              <div className="flex items-center gap-3">
                {!logoFailed ? (
                  <img
                    src="/apple-touch-icon.png"
                    alt="MOUSE DECK"
                    draggable={false}
                    onError={() => setLogoFailed(true)}
                    className="w-8 h-8 object-contain shrink-0"
                  />
                ) : (
                  <span
                    className="inline-flex items-center justify-center w-8 h-8 bg-[#FF5500]/15 border border-[#FF5500]/50 text-[#FF5500] shrink-0"
                    aria-hidden="true"
                  >
                    <Globe className="w-4 h-4" strokeWidth={1.8} />
                  </span>
                )}
                <span className="font-mono text-sm font-bold tracking-[0.16em] text-[#F4F4F6] uppercase select-none">
                  MOUSE DECK
                </span>
              </div>

              {/* Heading & Message */}
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedLang ?? 'bilingual'}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                  className="space-y-2"
                >
                  <h2
                    id="language-welcome-title"
                    className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#F4F4F6] leading-snug"
                  >
                    {copy.title}
                  </h2>
                  <p className="text-sm text-[#D4D4D8] leading-relaxed">
                    {copy.subtitle}
                  </p>
                  <p className="text-xs text-[#8E8E96] leading-relaxed">
                    {copy.helper}
                  </p>
                </motion.div>
              </AnimatePresence>

              {/* Language Selection Buttons */}
              <div
                role="radiogroup"
                aria-label="Language selection / 言語選択"
                className="grid grid-cols-2 gap-3"
              >
                {(
                  [
                    { code: 'ja' as const, label: '日本語', sub: 'Japanese' },
                    { code: 'en' as const, label: 'English', sub: '英語' },
                  ]
                ).map((opt) => {
                  const isSelected = selectedLang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      data-testid={`language-welcome-option-${opt.code}`}
                      onClick={() => handleChoose(opt.code)}
                      className={`group relative px-4 py-4 border text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.985] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                        isSelected
                          ? 'bg-[#FF5500]/12 border-[#FF5500] text-[#F4F4F6]'
                          : 'bg-[#111113] border-white/[0.12] hover:border-white/35 text-[#D4D4D8] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-semibold tracking-[-0.01em]">
                          {opt.label}
                        </span>
                        <span
                          className={`w-4 h-4 flex items-center justify-center border transition-colors duration-150 shrink-0 ${
                            isSelected
                              ? 'border-[#FF5500] bg-[#FF5500] text-[#111113]'
                              : 'border-white/20 bg-transparent text-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          <Check className="w-3 h-3" strokeWidth={2.5} />
                        </span>
                      </div>
                      <span className="mt-1 block font-mono text-[11px] text-[#8E8E96]">
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Continue CTA */}
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  data-testid="language-welcome-continue-btn"
                  disabled={selectedLang === null}
                  onClick={handleConfirm}
                  className={`w-full sm:w-auto min-w-[168px] px-6 py-2.5 text-xs font-semibold tracking-tight transition-[background-color,opacity,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#141417] ${
                    selectedLang === null
                      ? 'bg-white/[0.08] text-[#71717A] cursor-not-allowed'
                      : 'bg-[#FF5500] hover:bg-[#FF6B22] active:scale-[0.98] text-[#111113] cursor-pointer'
                  }`}
                >
                  {copy.cta}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
