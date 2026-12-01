import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isTauriRuntime, listenTauriEvent, mouseApi } from '../services/mouseApi';
import { Language, Translations, translations } from './translations';

export const LANG_STORAGE_KEY = 'maya_deck_lang';

export function detectInitialLanguage(): Language {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'ja' || saved === 'en') {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
  }

  return 'en';
}

interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  t: Translations;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  toggleLang: () => {},
  t: translations.en,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => detectInitialLanguage());

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors
      }
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Language = prev === 'ja' ? 'en' : 'ja';
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(LANG_STORAGE_KEY, next);
        } catch {
          // Ignore storage write errors
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    void mouseApi.setAppLanguage(lang);
  }, [lang]);

  // Live language sync across Main window and Desktop Overlay window
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const readStoredLang = (): Language | null => {
      try {
        const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
        return saved === 'ja' || saved === 'en' ? saved : null;
      } catch {
        return null;
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== LANG_STORAGE_KEY) return;
      const next =
        event.newValue === 'ja' || event.newValue === 'en' ? event.newValue : readStoredLang();
      if (next) {
        setLangState((prev) => (prev === next ? prev : next));
      }
    };

    window.addEventListener('storage', handleStorage);

    let cancelled = false;
    let unlistenSettings: (() => void) | null = null;

    if (isTauriRuntime()) {
      void listenTauriEvent<{ language?: string; lang?: string }>(
        'settings-updated',
        (payload) => {
          if (cancelled) return;
          const fromPayload =
            payload?.language === 'ja' || payload?.language === 'en'
              ? payload.language
              : payload?.lang === 'ja' || payload?.lang === 'en'
                ? payload.lang
                : null;
          const next = fromPayload ?? readStoredLang();
          if (next) {
            setLangState((prev) => (prev === next ? prev : next));
          }
        }
      )
        .then((unlisten) => {
          if (cancelled) {
            try {
              unlisten();
            } catch {
              // Ignore teardown errors
            }
          } else {
            unlistenSettings = unlisten;
          }
        })
        .catch(() => {
          // Ignore listener registration errors
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('storage', handleStorage);
      if (unlistenSettings) {
        try {
          unlistenSettings();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang,
      t: translations[lang],
    }),
    [lang, setLang, toggleLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
