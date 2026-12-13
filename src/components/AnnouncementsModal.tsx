import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ExternalLink, Pin, X } from 'lucide-react';
import { AnnouncementCategory, AnnouncementItem } from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { useI18n } from '../i18n';

const READ_STORAGE_KEY = 'mouse_deck_read_announcements_v1';
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export type AnnouncementFilter = 'all' | AnnouncementCategory;

const FILTER_OPTIONS: AnnouncementFilter[] = [
  'all',
  'upcoming_update',
  'upcoming_device',
  'changelog',
];

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim());
}

export function getAnnouncementCategoryStyle(category: AnnouncementCategory): string {
  switch (category) {
    case 'upcoming_update':
      return 'border-[#FF5500]/45 bg-[#FF5500]/10 text-[#FF5500]';
    case 'upcoming_device':
      return 'border-sky-400/40 bg-sky-500/10 text-sky-300';
    case 'changelog':
      return 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300';
  }
}

export function sortAnnouncements(items: AnnouncementItem[]): AnnouncementItem[] {
  return [...items].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
  });
}

function loadReadIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveReadIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function useAnnouncements() {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds());

  useEffect(() => {
    let active = true;
    void mouseApi
      .fetchAnnouncements()
      .then((list) => {
        if (!active) return;
        setItems(Array.isArray(list) ? sortAnnouncements(list) : []);
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setItems([]);
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const readSet = useMemo(() => new Set(readIds), [readIds]);

  const unreadCount = useMemo(
    () => items.filter((item) => !readSet.has(item.id)).length,
    [items, readSet]
  );

  const markAllRead = useCallback(() => {
    if (items.length === 0) return;
    setReadIds((prev) => {
      const merged = Array.from(new Set([...prev, ...items.map((i) => i.id)]));
      saveReadIds(merged);
      return merged;
    });
  }, [items]);

  return {
    items,
    loaded,
    readSet,
    unreadCount,
    markAllRead,
  };
}

export interface AnnouncementsModalProps {
  open: boolean;
  items: AnnouncementItem[];
  onClose: () => void;
  onMarkAllRead?: () => void;
}

export const AnnouncementsModal: React.FC<AnnouncementsModalProps> = ({
  open,
  items,
  onClose,
  onMarkAllRead,
}) => {
  const { lang, t } = useI18n();
  const [activeCategory, setActiveCategory] = useState<AnnouncementFilter>('all');

  useEffect(() => {
    if (!open) return;
    onMarkAllRead?.();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, onMarkAllRead]);

  const sortedItems = useMemo(() => sortAnnouncements(items), [items]);
  const filteredItems = useMemo(
    () =>
      activeCategory === 'all'
        ? sortedItems
        : sortedItems.filter((item) => item.category === activeCategory),
    [sortedItems, activeCategory]
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="announcements-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="announcements-modal-title"
          data-testid="announcements-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[620px] max-h-[82vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
          >
            <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

            {/* Header */}
            <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-[#FF5500] shrink-0" strokeWidth={1.75} />
                <h3
                  id="announcements-modal-title"
                  className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] truncate"
                >
                  {t.announcements.modalTitle}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t.announcements.closeBtn}
                onClick={onClose}
                className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Category Filter Tabs */}
            <div className="px-6 py-3 border-b border-white/[0.08] bg-[#141417] flex flex-wrap items-center gap-2 shrink-0">
              {FILTER_OPTIONS.map((cat) => {
                const active = activeCategory === cat;
                const label =
                  cat === 'all' ? t.announcements.filterAll : t.announcements.categories[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveCategory(cat)}
                    className={`px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6]'
                        : 'border-white/[0.1] bg-transparent text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/25'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto subtle-scrollbar divide-y divide-white/[0.07]">
              {filteredItems.length === 0 ? (
                <div className="py-12 px-6 text-center text-xs text-[#8E8E96]">
                  {items.length === 0 ? t.announcements.emptyAll : t.announcements.emptyCategory}
                </div>
              ) : (
                filteredItems.map((item) => {
                  const title = lang === 'ja' ? item.titleJa : item.titleEn;
                  const body = lang === 'ja' ? item.bodyJa : item.bodyEn;
                  return (
                    <article key={item.id} className="px-6 py-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 border text-[10px] font-mono uppercase tracking-[0.06em] ${getAnnouncementCategoryStyle(
                              item.category
                            )}`}
                          >
                            {t.announcements.categories[item.category]}
                          </span>
                          {item.pinned && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#FF5500]">
                              <Pin className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <span>{t.announcements.pinnedLabel}</span>
                            </span>
                          )}
                        </div>
                        <time className="font-mono tabular-nums text-[11px] text-[#71717A]">
                          {item.publishedAt}
                        </time>
                      </div>

                      <h4 className="text-sm font-semibold text-[#F4F4F6] leading-snug">{title}</h4>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed whitespace-pre-line">
                        {body}
                      </p>

                      {isSafeHttpUrl(item.linkUrl) && (
                        <div className="pt-1">
                          <a
                            href={item.linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF5500] hover:underline underline-offset-4"
                          >
                            <span>{t.announcements.openLink}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                          </a>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
              >
                {t.announcements.closeBtn}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
