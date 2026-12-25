import React, { useCallback } from 'react';
import { Language, useI18n } from '../i18n';
import { BrandLockup } from './BrandLockup';
import { PresenceIndicator } from './PresenceIndicator';

export type WebHeaderActivePage =
  | 'landing'
  | 'devices'
  | 'finder'
  | 'compare'
  | 'about'
  | 'contact'
  | 'terms'
  | 'privacy';

export interface WebSiteHeaderProps {
  activePage: WebHeaderActivePage;
  fullWidth?: boolean;
  showBrand?: boolean;
  onBackToHome?: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onEnterDemo?: () => void;
  onOpenNews?: () => void;
  onOpenAbout?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

export const WebSiteHeader: React.FC<WebSiteHeaderProps> = ({
  activePage,
  fullWidth = false,
  showBrand = true,
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onEnterDemo,
  onOpenNews,
  onOpenAbout,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, setLang, t } = useI18n();

  const prefix = lang === 'ja' ? '/jp' : '/en';
  const homeHref = prefix;
  const devicesHref = `${prefix}/devices`;
  const finderHref = `${prefix}/finder`;
  const compareHref = `${prefix}/compare`;
  const demoHref = `${prefix}/demo`;
  const newsHref = `${prefix}#news`;
  const aboutHref = `${prefix}/about`;

  const handleChangeLang = useCallback(
    (nextLang: Language) => {
      if (onSelectLang) {
        onSelectLang(nextLang);
      } else {
        setLang(nextLang);
      }
    },
    [onSelectLang, setLang]
  );

  const interceptClick = useCallback(
    (handler?: () => void) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!handler) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      handler();
    },
    []
  );

  const handleNewsClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (activePage === 'landing') {
        e.preventDefault();
        const target = document.getElementById('news');
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      if (onOpenNews) {
        e.preventDefault();
        onOpenNews();
      } else if (onBackToHome) {
        e.preventDefault();
        onBackToHome();
        window.setTimeout(() => {
          document.getElementById('news')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    },
    [activePage, onOpenNews, onBackToHome]
  );

  const navItems: Array<{
    id: string;
    label: string;
    href: string;
    active: boolean;
    onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void;
    testId: string;
  }> = [
    {
      id: 'devices',
      label: t.webLanding.navDevices,
      href: devicesHref,
      active: activePage === 'devices',
      onClick: interceptClick(onOpenDevices),
      testId: 'web-header-nav-devices',
    },
    {
      id: 'finder',
      label: 'MOUSE FINDER',
      href: finderHref,
      active: activePage === 'finder',
      onClick: interceptClick(onOpenFinder),
      testId: 'web-header-nav-finder',
    },
    {
      id: 'compare',
      label: lang === 'ja' ? '実寸比較' : 'Compare',
      href: compareHref,
      active: activePage === 'compare',
      onClick: interceptClick(onOpenCompare),
      testId: 'web-header-nav-compare',
    },
    {
      id: 'demo',
      label: lang === 'ja' ? 'デモ' : 'Demo',
      href: demoHref,
      active: false,
      onClick: interceptClick(onEnterDemo),
      testId: 'web-header-nav-demo',
    },
    {
      id: 'news',
      label: 'NEWS',
      href: newsHref,
      active: false,
      onClick: handleNewsClick,
      testId: 'web-header-nav-news',
    },
    {
      id: 'about',
      label: 'About',
      href: aboutHref,
      active: activePage === 'about',
      onClick: interceptClick(onOpenAbout),
      testId: 'web-header-nav-about',
    },
  ];

  const containerClass = fullWidth
    ? 'w-full px-5 sm:px-6 lg:px-8 xl:px-10'
    : 'w-full max-w-[1360px] mx-auto px-6 lg:px-10';

  return (
    <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
      <div className={`${containerClass} py-3 flex flex-col gap-2`}>
        <div className="flex items-center justify-between gap-4 min-h-[36px]">
          {/* Left: Brand Lockup (or spacer on landing if hidden) */}
          {showBrand ? (
            <a
              href={homeHref}
              data-testid={`${activePage}-brand-home-link`}
              onClick={interceptClick(onBackToHome)}
              className="inline-flex items-center select-none whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
            >
              <BrandLockup size="md" />
            </a>
          ) : (
            <div className="shrink-0" />
          )}

          {/* Right: Navigation Links + Language Switch + Presence Indicator Underneath */}
          <div className="flex flex-col items-end gap-1 min-w-0">
            <div className="flex items-center justify-end gap-4 sm:gap-6 min-w-0 max-w-full">
              <nav
                aria-label={lang === 'ja' ? '主要ナビゲーション' : 'Primary navigation'}
                className="flex items-center gap-3.5 sm:gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-0.5"
              >
                {navItems.map((item) => (
                  <a
                    key={item.id}
                    href={item.href}
                    data-testid={item.testId}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={item.onClick}
                    className={`text-xs sm:text-[13px] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500] ${
                      item.active
                        ? 'text-[#FF5500] font-semibold'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F6] font-medium'
                    }`}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>

              <span className="hidden sm:block h-3.5 w-px bg-white/[0.12] shrink-0" aria-hidden="true" />

              <div
                role="group"
                aria-label={t.webLanding.langSwitchAria}
                className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wide shrink-0"
              >
                {LANG_OPTIONS.map((opt, idx) => {
                  const active = lang === opt.value;
                  return (
                    <React.Fragment key={opt.value}>
                      {idx > 0 && (
                        <span className="text-white/25 select-none" aria-hidden="true">
                          /
                        </span>
                      )}
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChangeLang(opt.value)}
                        className={`px-0.5 py-0.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                          active
                            ? 'text-[#F4F4F6] font-semibold'
                            : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Quiet borderless Online/Offline presence indicator directly below top-right controls */}
            <PresenceIndicator
              onlineCount={onlineCount}
              offlineCount={offlineCount}
              align="right"
              testId="web-header-presence"
            />
          </div>
        </div>
      </div>
    </header>
  );
};
