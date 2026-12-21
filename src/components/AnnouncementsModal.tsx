import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, X } from 'lucide-react';
import { AnnouncementCategory, AnnouncementItem } from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { useI18n } from '../i18n';

type MouseApiWithExternalUrl = typeof mouseApi & {
  openExternalUrl?: (url: string) => Promise<void> | void;
};

const READ_STORAGE_KEY = 'mouse_deck_read_announcements_v1';
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export type AnnouncementFilter = 'all' | AnnouncementCategory;

const FILTER_OPTIONS: AnnouncementFilter[] = [
  'changelog',
  'upcoming_update',
  'upcoming_device',
  'all',
];

export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim());
}

/**
 * Formats an ISO or date string into concise `YY.MM.DD` format (e.g. `26.12.14`).
 */
export function formatAnnouncementDate(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1].slice(-2)}.${isoMatch[2]}.${isoMatch[3]}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = String(parsed.getFullYear()).slice(-2);
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}.${m}.${d}`;
  }
  return trimmed;
}

export function getAnnouncementCategoryStyle(
  category: AnnouncementCategory,
  isLatest: boolean = true
): string {
  switch (category) {
    case 'upcoming_update':
      return 'text-[#FF5500] font-medium';
    case 'upcoming_device':
      return 'text-sky-400 font-medium';
    case 'changelog':
      return isLatest ? 'text-emerald-400 font-semibold' : 'text-[#71717A] font-medium';
  }
}

export const AnnouncementCategoryBadge: React.FC<{
  category: AnnouncementCategory;
  label: string;
  isLatest?: boolean;
}> = ({ category, label, isLatest = true }) => (
  <span
    className={`inline-block min-w-[36px] text-xs tracking-[0.03em] leading-none shrink-0 whitespace-nowrap ${getAnnouncementCategoryStyle(
      category,
      isLatest
    )}`}
  >
    {label}
  </span>
);

export const AnnouncementPinBadge: React.FC<{ title?: string }> = ({ title }) => (
  <span
    title={title}
    aria-label={title}
    className="inline-flex items-center px-1.5 py-[2px] border border-[#FF5500]/55 text-[#FF5500] text-[10px] font-semibold tracking-[0.08em] uppercase leading-none shrink-0 whitespace-nowrap"
  >
    PIN
  </span>
);

function parseAnnouncementTimestamp(raw: string | null | undefined): number {
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  // Normalize "YYYY-MM-DD HH:MM:SS" to ISO-like "YYYY-MM-DDTHH:MM:SS"
  const normalized = trimmed.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractSemverTuple(item: AnnouncementItem): [number, number, number] | null {
  const candidates = [item.id, item.titleJa, item.titleEn];
  for (const text of candidates) {
    if (typeof text !== 'string' || !text) continue;
    const match = text.match(/(?:^|[^0-9])v?(\d+)\.(\d+)(?:\.(\d+))?(?:[^0-9]|$)/i);
    if (match) {
      return [
        Number.parseInt(match[1], 10) || 0,
        Number.parseInt(match[2], 10) || 0,
        Number.parseInt(match[3] ?? '0', 10) || 0,
      ];
    }
  }
  return null;
}

function compareSemverDesc(
  a: [number, number, number] | null,
  b: [number, number, number] | null
): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (b[0] !== a[0]) return b[0] - a[0];
  if (b[1] !== a[1]) return b[1] - a[1];
  return b[2] - a[2];
}

export function sortAnnouncements(items: AnnouncementItem[]): AnnouncementItem[] {
  return [...items].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;

    const tsA = parseAnnouncementTimestamp(a.publishedAt);
    const tsB = parseAnnouncementTimestamp(b.publishedAt);
    if (tsB !== tsA) return tsB - tsA;

    const semverDiff = compareSemverDesc(extractSemverTuple(a), extractSemverTuple(b));
    if (semverDiff !== 0) return semverDiff;

    const rawDiff = String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
    if (rawDiff !== 0) return rawDiff;
    return b.id.localeCompare(a.id);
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
  initialCategory?: AnnouncementFilter;
}

export const AnnouncementsModal: React.FC<AnnouncementsModalProps> = ({
  open,
  items,
  onClose,
  onMarkAllRead,
  initialCategory = 'all',
}) => {
  const { lang, t } = useI18n();
  const [activeCategory, setActiveCategory] = useState<AnnouncementFilter>(initialCategory);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onMarkAllReadRef = useRef(onMarkAllRead);
  onMarkAllReadRef.current = onMarkAllRead;

  useEffect(() => {
    if (!open) {
      setExpandedIds({});
      setHoveredId(null);
      return;
    }
    setActiveCategory(initialCategory);
    onMarkAllReadRef.current?.();
  }, [open, initialCategory]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const handleSelectCategory = (cat: AnnouncementFilter) => {
    setActiveCategory(cat);
    setExpandedIds({});
    setHoveredId(null);
  };

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const sortedItems = useMemo(() => sortAnnouncements(items), [items]);
  const latestChangelogId = useMemo(
    () => sortedItems.find((item) => item.category === 'changelog')?.id ?? null,
    [sortedItems]
  );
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
            className="w-full max-w-[720px] max-h-[84vh] flex flex-col bg-[#141418] border border-white/[0.14] rounded-none rounded-tr-2xl overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-4 border-b border-white/[0.1] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="font-['Plus_Jakarta_Sans','Noto_Sans_JP',sans-serif] text-lg font-extrabold tracking-[0.14em] text-[#FF5500] leading-none shrink-0">
                  NEWS
                </span>
                <h3
                  id="announcements-modal-title"
                  className="text-xs sm:text-[13px] font-medium tracking-[0.06em] text-[#A1A1AA] truncate"
                >
                  {t.announcements.modalTitle}
                </h3>
              </div>
              <button
                type="button"
                aria-label={t.announcements.closeBtn}
                onClick={onClose}
                className="p-1.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Category Underline Tabs */}
            <div className="px-6 border-b border-white/[0.08] bg-[#111114]/70 flex items-center gap-5 sm:gap-7 overflow-x-auto shrink-0">
              {FILTER_OPTIONS.map((cat) => {
                const active = activeCategory === cat;
                const label =
                  cat === 'all' ? t.announcements.filterAll : t.announcements.categories[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategory(cat)}
                    className={`relative py-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none ${
                      active ? 'text-[#F4F4F6]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                    }`}
                  >
                    <span>{label}</span>
                    {active && (
                      <motion.span
                        layoutId="announcements-modal-tab-underline"
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF5500] shadow-[0_0_8px_rgba(255,85,0,0.5)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Announcement List */}
            <div
              onMouseLeave={() => setHoveredId(null)}
              className="flex-1 overflow-y-auto subtle-scrollbar divide-y divide-white/[0.08]"
            >
              {filteredItems.length === 0 ? (
                <div className="py-14 px-6 text-center text-xs text-[#8E8E96]">
                  {items.length === 0 ? t.announcements.emptyAll : t.announcements.emptyCategory}
                </div>
              ) : (
                filteredItems.map((item) => {
                  const title = lang === 'ja' ? item.titleJa : item.titleEn;
                  const body = lang === 'ja' ? item.bodyJa : item.bodyEn;
                  const dateLabel = formatAnnouncementDate(item.publishedAt);
                  const isOpen = Boolean(expandedIds[item.id]);
                  const isHovered = hoveredId === item.id;
                  const hasLink = isSafeHttpUrl(item.linkUrl);

                  return (
                    <article key={item.id} className="relative bg-transparent">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onMouseEnter={() => setHoveredId(item.id)}
                        onFocus={() => setHoveredId(item.id)}
                        onClick={() => toggleItem(item.id)}
                        className="group relative w-full px-6 py-4 text-left flex items-center justify-between gap-3 hover:bg-white/[0.025] focus-visible:outline-none focus-visible:bg-white/[0.04] transition-colors duration-150 cursor-pointer"
                      >
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 min-w-0 flex-1">
                          <AnnouncementCategoryBadge
                            category={item.category}
                            label={t.announcements.categories[item.category]}
                            isLatest={
                              item.category !== 'changelog' || item.id === latestChangelogId
                            }
                          />

                          <span
                            className={`text-[13px] sm:text-sm font-medium leading-snug min-w-0 basis-full sm:basis-auto sm:flex-1 break-words transition-colors ${
                              item.pinned
                                ? 'text-[#FF5500]'
                                : isOpen
                                  ? 'text-white'
                                  : 'text-[#F4F4F6] group-hover:text-white'
                            }`}
                          >
                            {title}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.pinned && <AnnouncementPinBadge title={t.announcements.pinnedLabel} />}
                          {dateLabel && (
                            <time className="tabular-nums text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
                              {dateLabel}
                            </time>
                          )}
                        </div>

                        {isHovered ? (
                          <motion.span
                            layoutId="announcements-modal-hover-row-bar"
                            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#FF5500] shadow-[0_0_10px_rgba(255,85,0,0.65)]"
                          >
                            <span className="absolute left-0 bottom-0 w-[3px] h-2.5 bg-[#FF5500]" />
                          </motion.span>
                        ) : (
                          isOpen && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#FF5500]/90 shadow-[0_0_10px_rgba(255,85,0,0.5)]"
                            >
                              <span className="absolute left-0 bottom-0 w-[3px] h-2.5 bg-[#FF5500]" />
                            </span>
                          )
                        )}
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            key={`modal-announcement-body-${item.id}`}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                            className="overflow-hidden"
                          >
                            <div className="px-6 py-4 space-y-3 bg-[#111114]/70 border-t border-white/[0.04]">
                              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed whitespace-pre-line">
                                {body}
                              </p>

                              {hasLink && (
                                <div className="pt-0.5">
                                  <a
                                    href={item.linkUrl!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => {
                                      const api = mouseApi as MouseApiWithExternalUrl;
                                      if (typeof api.openExternalUrl === 'function') {
                                        e.preventDefault();
                                        void api.openExternalUrl(item.linkUrl!);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[#FF5500] hover:text-[#ff7029] hover:underline underline-offset-4 whitespace-nowrap transition-colors"
                                  >
                                    <span>{t.announcements.openLink}</span>
                                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                                  </a>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </article>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#111114] flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] rounded-none rounded-tr-lg text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none"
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
