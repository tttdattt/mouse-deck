import React, { useMemo, useState } from 'react';
import { ExternalLink, Pin } from 'lucide-react';
import { AnnouncementItem } from '../types/mouse';
import { useI18n } from '../i18n';
import {
  AnnouncementFilter,
  getAnnouncementCategoryStyle,
  isSafeHttpUrl,
  sortAnnouncements,
} from './AnnouncementsModal';

export interface WebAnnouncementsSectionProps {
  items: AnnouncementItem[];
}

const FILTER_OPTIONS: AnnouncementFilter[] = [
  'all',
  'upcoming_update',
  'upcoming_device',
  'changelog',
];

export const WebAnnouncementsSection: React.FC<WebAnnouncementsSectionProps> = ({ items }) => {
  const { lang, t } = useI18n();
  const [activeCategory, setActiveCategory] = useState<AnnouncementFilter>('all');

  const sortedItems = useMemo(() => sortAnnouncements(items), [items]);
  const filteredItems = useMemo(() => {
    const list =
      activeCategory === 'all'
        ? sortedItems
        : sortedItems.filter((item) => item.category === activeCategory);
    return list.slice(0, 6);
  }, [sortedItems, activeCategory]);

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
                  onClick={() => setActiveCategory(cat)}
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
              return (
                <article
                  key={item.id}
                  className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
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
                      <time className="font-mono tabular-nums text-[11px] text-[#71717A]">
                        {item.publishedAt}
                      </time>
                    </div>

                    <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6] leading-snug">
                      {title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed max-w-[74ch] whitespace-pre-line">
                      {body}
                    </p>
                  </div>

                  {isSafeHttpUrl(item.linkUrl) && (
                    <a
                      href={item.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF5500] hover:underline underline-offset-4 shrink-0 self-start sm:self-center whitespace-nowrap"
                    >
                      <span>{t.announcements.openLink}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
