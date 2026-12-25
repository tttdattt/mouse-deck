import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { AnnouncementItem } from '../types/mouse';
import { useI18n } from '../i18n';
import {
  AnnouncementCategoryBadge,
  AnnouncementFilter,
  AnnouncementPinBadge,
  AnnouncementsModal,
  formatAnnouncementDate,
  isSafeHttpUrl,
  sortAnnouncements,
} from './AnnouncementsModal';

export interface WebAnnouncementsSectionProps {
  items: AnnouncementItem[];
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const FILTER_OPTIONS: AnnouncementFilter[] = [
  'changelog',
  'upcoming_update',
  'upcoming_device',
  'all',
];

export const WebAnnouncementsSection: React.FC<WebAnnouncementsSectionProps> = ({ items }) => {
  const { lang, t } = useI18n();
  const [activeCategory, setActiveCategory] = useState<AnnouncementFilter>('all');
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'featured' | 'changelog'>('featured');
  const [showAllModal, setShowAllModal] = useState<boolean>(false);

  const sortedItems = useMemo(() => sortAnnouncements(items), [items]);
  const latestChangelogId = useMemo(
    () => sortedItems.find((item) => item.category === 'changelog')?.id ?? null,
    [sortedItems]
  );

  const changelogItems = useMemo(
    () => sortedItems.filter((item) => item.category === 'changelog'),
    [sortedItems]
  );

  const filteredItems = useMemo(() => {
    const list =
      activeCategory === 'all'
        ? sortedItems
        : sortedItems.filter((item) => item.category === activeCategory);
    return list.slice(0, 5);
  }, [sortedItems, activeCategory]);

  // Keep activeItemId pointing to the first item whenever filteredItems changes
  useEffect(() => {
    if (filteredItems.length === 0) {
      setActiveItemId(null);
      return;
    }
    setActiveItemId((prev) =>
      prev && filteredItems.some((item) => item.id === prev) ? prev : filteredItems[0].id
    );
  }, [filteredItems]);

  const activeItem = useMemo(() => {
    if (filteredItems.length === 0) return null;
    if (activeItemId) {
      const found = filteredItems.find((item) => item.id === activeItemId);
      if (found) return found;
    }
    return filteredItems[0];
  }, [filteredItems, activeItemId]);

  // Completely hide section when there are 0 announcements
  if (sortedItems.length === 0) {
    return null;
  }

  const headerSubtitle = lang === 'ja' ? 'お知らせ・更新情報' : 'UPDATES & CHANGELOG';
  const activeTitle = activeItem ? (lang === 'ja' ? activeItem.titleJa : activeItem.titleEn) : '';
  const activeBody = activeItem ? (lang === 'ja' ? activeItem.bodyJa : activeItem.bodyEn) : '';
  const activeDate = activeItem ? formatAnnouncementDate(activeItem.publishedAt) : '';
  const activeHasLink = Boolean(activeItem && isSafeHttpUrl(activeItem.linkUrl));

  return (
    <section
      id="news"
      data-testid="web-announcements-section"
      className="w-full border-t border-white/[0.08] scroll-mt-20"
    >
      <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-14 lg:py-20">
        {/* Geometric NEWS Header + Calm View Toggle (Featured / Changelog History) */}
        <div className="pb-5 mb-7 border-b border-white/[0.1] flex flex-wrap items-end justify-between gap-4 sm:gap-6">
          <div className="flex items-baseline gap-3 sm:gap-4 shrink-0">
            <h2 className="font-['Plus_Jakarta_Sans','Noto_Sans_JP',sans-serif] text-3xl sm:text-4xl font-extrabold tracking-[0.14em] text-[#FF5500] leading-none">
              NEWS
            </h2>
            <span className="text-xs font-medium tracking-[0.12em] text-[#A1A1AA] uppercase whitespace-nowrap">
              {headerSubtitle}
            </span>
          </div>

          {/* Geometric Circuit / Diagonal Hairline Decoration */}
          <div
            className="hidden sm:flex items-center flex-1 min-w-0 mb-1.5 select-none pointer-events-none"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 400 18"
              preserveAspectRatio="none"
              className="w-full h-[18px] overflow-visible"
              fill="none"
            >
              <path
                d="M0 14 H56 L68 4 H400"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M0 14 H36"
                stroke="#FF5500"
                strokeWidth="1.5"
                strokeOpacity="0.85"
                vectorEffect="non-scaling-stroke"
              />
              <rect x="65.5" y="1.5" width="4" height="4" fill="#FF5500" fillOpacity="0.85" />
            </svg>
          </div>
          {/* Quiet View Mode Toggle: Overview vs Changelog List */}
          {changelogItems.length > 0 && (
            <div className="inline-flex items-center gap-1 bg-[#16161A] p-0.5 border border-white/[0.08] shrink-0">
              <button
                type="button"
                data-testid="web-news-view-featured"
                onClick={() => setViewMode('featured')}
                className={`px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'featured'
                    ? 'bg-white/[0.12] text-[#F4F4F6]'
                    : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                }`}
              >
                {lang === 'ja' ? 'お知らせ' : 'Overview'}
              </button>
              <button
                type="button"
                data-testid="web-news-view-changelog"
                onClick={() => setViewMode('changelog')}
                className={`px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'changelog'
                    ? 'bg-white/[0.12] text-[#F4F4F6]'
                    : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                }`}
              >
                {lang === 'ja' ? '更新履歴一覧' : 'Changelog'}
              </button>
            </div>
          )}
        </div>

        {viewMode === 'changelog' && changelogItems.length > 0 ? (
          /* Structured Scannable Changelog History List */
          <div
            data-testid="web-news-changelog-list"
            className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]"
          >
            {changelogItems.slice(0, 8).map((item) => {
              const title = lang === 'ja' ? item.titleJa : item.titleEn;
              const body = lang === 'ja' ? item.bodyJa : item.bodyEn;
              const dateLabel = formatAnnouncementDate(item.publishedAt);
              const hasLink = isSafeHttpUrl(item.linkUrl);
              return (
                <article
                  key={item.id}
                  className="py-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-8"
                >
                  <div className="md:col-span-3 flex items-baseline gap-2.5">
                    {dateLabel && (
                      <time className="text-xs font-semibold tabular-nums text-[#FF5500] whitespace-nowrap">
                        {dateLabel}
                      </time>
                    )}
                    {item.id === latestChangelogId && (
                      <span className="text-[11px] font-medium text-[#A1A1AA]">
                        {lang === 'ja' ? '最新' : 'Latest'}
                      </span>
                    )}
                  </div>
                  <div className="md:col-span-9 space-y-2">
                    <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6] leading-snug">
                      {title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed whitespace-pre-line">
                      {body}
                    </p>
                    {hasLink && (
                      <a
                        href={item.linkUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 pt-0.5 text-xs font-medium text-[#FF5500] hover:underline underline-offset-4"
                      >
                        <span>{t.announcements.openLink}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.85} />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
        /* 2-Column Editorial Split (Left 7 cols: Tabs + 5-item List + MORE / Right 5 cols: Featured Preview Panel) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch">
          {/* Left Column */}
          <div className="lg:col-span-7 flex flex-col min-w-0">
            {/* Underline Category Tabs */}
            <div
              role="tablist"
              aria-label={t.announcements.sectionTitle}
              className="flex items-center gap-5 sm:gap-7 border-b border-white/[0.08] overflow-x-auto"
            >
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
                    data-testid={`web-news-tab-${cat}`}
                    onClick={() => setActiveCategory(cat)}
                    className={`relative pb-3 text-xs sm:text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none ${
                      active ? 'text-[#F4F4F6]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                    }`}
                  >
                    <span>{label}</span>
                    {active && (
                      <motion.span
                        layoutId="web-announcements-tab-underline"
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF5500] shadow-[0_0_8px_rgba(255,85,0,0.55)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Max 5-Item Hairline News List */}
            {filteredItems.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-12 border-b border-white/[0.08] text-xs text-[#8E8E96]">
                {t.announcements.emptyCategory}
              </div>
            ) : (
              <div className="flex-1">
                {filteredItems.map((item) => {
                  const title = lang === 'ja' ? item.titleJa : item.titleEn;
                  const dateLabel = formatAnnouncementDate(item.publishedAt);
                  const isActive = activeItem?.id === item.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`web-news-row-${item.id}`}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => setActiveItemId(item.id)}
                      className={`group relative w-full py-4 px-1.5 text-left border-b border-white/[0.08] flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                        isActive ? 'bg-white/[0.02]' : 'hover:bg-white/[0.015]'
                      }`}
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
                          className={`text-[13px] sm:text-[14px] font-medium leading-snug min-w-0 basis-full sm:basis-auto sm:flex-1 truncate transition-colors duration-150 ${
                            item.pinned
                              ? 'text-[#FF5500]'
                              : isActive
                                ? 'text-white'
                                : 'text-[#E4E4E7] group-hover:text-white'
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

                      {/* Active Bottom Accent Bar with Subtle Glow & Left Vertical Tick */}
                      {isActive && (
                        <motion.span
                          layoutId="web-announcements-active-row-bar"
                          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 -bottom-px h-[2px] bg-[#FF5500] shadow-[0_0_10px_rgba(255,85,0,0.65)]"
                        >
                          <span className="absolute left-0 bottom-0 w-[3px] h-2.5 bg-[#FF5500]" />
                        </motion.span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Bottom-Right Minimal Frameless MORE Button */}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                data-testid="web-news-more-btn"
                onClick={() => setShowAllModal(true)}
                className="group inline-flex items-center gap-1.5 py-1 text-xs font-semibold tracking-[0.1em] uppercase text-[#A1A1AA] hover:text-[#FF5500] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="group-hover:underline underline-offset-4">
                  {t.announcements.moreBtn}
                </span>
                <ArrowRight
                  className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-150 shrink-0"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Right Column: Featured Preview Panel */}
          <div className="lg:col-span-5 flex flex-col min-w-0">
            <div
              data-testid="web-news-preview-panel"
              className="relative flex flex-col flex-1 min-h-[280px] lg:min-h-[340px] max-h-[420px] bg-[#141418] border border-white/[0.14] rounded-none rounded-tr-2xl overflow-hidden"
            >
              {/* Subtle Top-Left Geometric Accent Hairline */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 w-16 h-[2px] bg-[#FF5500]"
              />

              {activeItem ? (
                <>
                  <div className="flex-1 min-h-0 flex flex-col p-6">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={activeItem.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                        className="flex flex-col flex-1 min-h-0"
                      >
                        {/* Top Meta Row */}
                        <div className="flex items-center justify-between gap-3 shrink-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <AnnouncementCategoryBadge
                              category={activeItem.category}
                              label={t.announcements.categories[activeItem.category]}
                              isLatest={
                                activeItem.category !== 'changelog' ||
                                activeItem.id === latestChangelogId
                              }
                            />
                            {activeItem.pinned && (
                              <AnnouncementPinBadge title={t.announcements.pinnedLabel} />
                            )}
                          </div>

                          {activeDate && (
                            <time className="tabular-nums text-xs font-medium text-[#A1A1AA] shrink-0 whitespace-nowrap">
                              {activeDate}
                            </time>
                          )}
                        </div>

                        {/* Title */}
                        <h3 className="mt-4 text-base sm:text-[17px] font-bold tracking-[-0.015em] text-[#F4F4F6] leading-snug shrink-0 [text-wrap:balance]">
                          {activeTitle}
                        </h3>

                        {/* Scrollable Body */}
                        <div className="mt-3.5 flex-1 min-h-0 overflow-y-auto subtle-scrollbar pr-1">
                          <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed whitespace-pre-line">
                            {activeBody}
                          </p>
                        </div>
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  {/* Preview Footer: Slide Indicator Dots (Left) + External Link (Right) */}
                  <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#111114]/60 flex items-center justify-between gap-4 shrink-0">
                    <div
                      className="flex items-center gap-1.5"
                      role="tablist"
                      aria-label={t.announcements.sectionTitle}
                    >
                      {filteredItems.map((dotItem, idx) => {
                        const isCurrent = dotItem.id === activeItem.id;
                        const dotTitle = lang === 'ja' ? dotItem.titleJa : dotItem.titleEn;
                        return (
                          <button
                            key={dotItem.id}
                            type="button"
                            role="tab"
                            aria-selected={isCurrent}
                            aria-label={`${idx + 1}: ${dotTitle}`}
                            onClick={() => setActiveItemId(dotItem.id)}
                            className={`h-1.5 rounded-full transition-[width,background-color] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                              isCurrent
                                ? 'w-5 bg-[#FF5500]'
                                : 'w-1.5 bg-white/25 hover:bg-white/50'
                            }`}
                          />
                        );
                      })}
                    </div>

                    {activeHasLink && (
                      <a
                        href={activeItem.linkUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#FF5500] hover:text-[#ff7029] hover:underline underline-offset-4 whitespace-nowrap transition-colors shrink-0"
                      >
                        <span>{t.announcements.openLink}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center p-6 text-xs text-[#8E8E96]">
                  {t.announcements.emptyCategory}
                </div>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Full Announcements Modal triggered by MORE button */}
      <AnnouncementsModal
        open={showAllModal}
        items={sortedItems}
        initialCategory={activeCategory}
        onClose={() => setShowAllModal(false)}
      />
    </section>
  );
};
