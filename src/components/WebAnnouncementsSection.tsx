import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ExternalLink, Pin } from 'lucide-react';
import { AnnouncementItem } from '../types/mouse';
import { useI18n } from '../i18n';
import {
  AnnouncementFilter,
  formatAnnouncementDate,
  getAnnouncementCategoryStyle,
  isSafeHttpUrl,
  sortAnnouncements,
} from './AnnouncementsModal';

export interface WebAnnouncementsSectionProps {
  items: AnnouncementItem[];
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const FILTER_OPTIONS: AnnouncementFilter[] = [
  'all',
  'upcoming_update',
  'upcoming_device',
  'changelog',
];

export const WebAnnouncementsSection: React.FC<WebAnnouncementsSectionProps> = ({ items }) => {
  const { lang, t } = useI18n();
  const [activeCategory, setActiveCategory] = useState<AnnouncementFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const sortedItems = useMemo(() => sortAnnouncements(items), [items]);
  const filteredItems = useMemo(() => {
    const list =
      activeCategory === 'all'
        ? sortedItems
        : sortedItems.filter((item) => item.category === activeCategory);
    return list.slice(0, 6);
  }, [sortedItems, activeCategory]);

  const handleSelectCategory = (cat: AnnouncementFilter) => {
    setActiveCategory(cat);
    setExpandedIds({});
  };

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Completely hide section when there are 0 announcements
  if (sortedItems.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="web-announcements-section"
      className="w-full border-t border-white/[0.08]"
    >
      <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-14 lg:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="font-mono text-[11px] tracking-[0.2em] text-[#FF5500] uppercase">
              {t.announcements.sectionKicker}
            </div>
            <h2 className="mt-2 text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
              {t.announcements.sectionTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {FILTER_OPTIONS.map((cat) => {
              const active = activeCategory === cat;
              const label =
                cat === 'all' ? t.announcements.filterAll : t.announcements.categories[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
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
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-10 border border-white/[0.08] bg-[#141417] text-center text-xs text-[#8E8E96]">
            {t.announcements.emptyCategory}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[#141417]/60">
            {filteredItems.map((item) => {
              const title = lang === 'ja' ? item.titleJa : item.titleEn;
              const body = lang === 'ja' ? item.bodyJa : item.bodyEn;
              const dateLabel = formatAnnouncementDate(item.publishedAt);
              const isOpen = Boolean(expandedIds[item.id]);
              const hasLink = isSafeHttpUrl(item.linkUrl);

              return (
                <article key={item.id} className="bg-transparent">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => toggleItem(item.id)}
                    className="group w-full px-5 sm:px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:bg-white/[0.04] transition-colors duration-150 cursor-pointer"
                  >
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 min-w-0 flex-1">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 border text-[10px] font-mono tracking-[0.04em] shrink-0 whitespace-nowrap ${getAnnouncementCategoryStyle(
                          item.category
                        )}`}
                      >
                        {t.announcements.categories[item.category]}
                      </span>

                      {dateLabel && (
                        <time className="font-mono tabular-nums text-[11px] text-[#71717A] shrink-0 whitespace-nowrap">
                          {dateLabel}
                        </time>
                      )}

                      {item.pinned && (
                        <span
                          title={t.announcements.pinnedLabel}
                          aria-label={t.announcements.pinnedLabel}
                          className="inline-flex items-center text-[#FF5500] shrink-0"
                        >
                          <Pin className="w-3 h-3" strokeWidth={1.85} />
                        </span>
                      )}

                      <span className="text-sm sm:text-[15px] font-medium text-[#F4F4F6] group-hover:text-white leading-snug min-w-0 basis-full sm:basis-auto sm:flex-1 break-words">
                        {title}
                      </span>
                    </div>

                    <ChevronDown
                      className={`w-4 h-4 text-[#71717A] group-hover:text-[#D4D4D8] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#F4F4F6]' : ''
                      }`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key={`web-announcement-body-${item.id}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="overflow-hidden"
                      >
                        <div className="px-5 sm:px-6 pb-5 pt-2 space-y-3 border-t border-white/[0.05] bg-white/[0.015]">
                          <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed max-w-[78ch] whitespace-pre-line">
                            {body}
                          </p>

                          {hasLink && (
                            <div>
                              <a
                                href={item.linkUrl!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF5500] hover:underline underline-offset-4 whitespace-nowrap"
                              >
                                <span>{t.announcements.openLink}</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                              </a>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
