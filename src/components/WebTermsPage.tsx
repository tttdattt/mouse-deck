import React, { useCallback } from 'react';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { WebLegalLayout } from './WebLegalLayout';

export interface WebTermsPageProps {
  onBackToHome: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenAbout?: () => void;
  onOpenCommunity?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

export const WebTermsPage: React.FC<WebTermsPageProps> = ({
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onEnterDemo,
  onOpenAbout,
  onOpenCommunity,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, t } = useI18n();
  const terms = t.webTerms;
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';

  const handleContactLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenContact) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenContact();
    },
    [onOpenContact]
  );

  const anchors = [
    { id: 'positioning', num: '01', label: terms.section1Nav },
    { id: 'disclaimer', num: '02', label: terms.section2Nav },
    { id: 'license', num: '03', label: terms.section3Nav },
    { id: 'contact', num: '04', label: terms.section4Nav },
  ];

  return (
    <WebLegalLayout
      pageId="terms"
      kicker={terms.kicker}
      title={terms.title}
      subtitle={terms.subtitle}
      lastUpdatedLabel={terms.lastUpdatedLabel}
      lastUpdatedDate={terms.lastUpdatedDate}
      backToHomeLabel={terms.backToHome}
      navAriaLabel={terms.navAria}
      anchors={anchors}
      onBackToHome={onBackToHome}
      onOpenDevices={onOpenDevices}
      onOpenFinder={onOpenFinder}
      onOpenCompare={onOpenCompare}
      onOpenGuide={onOpenGuide}
      onEnterDemo={onEnterDemo}
      onOpenAbout={onOpenAbout}
      onOpenCommunity={onOpenCommunity}
      onOpenContact={onOpenContact}
      onOpenTerms={onOpenTerms}
      onOpenPrivacy={onOpenPrivacy}
      onSelectLang={onSelectLang}
      onlineCount={onlineCount}
      offlineCount={offlineCount}
    >
      {/* 01. Positioning & Trademarks */}
      <section id="positioning" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
              01
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {terms.section1Heading}
            </h2>
          </div>
          <div className="md:col-span-8 space-y-3.5 text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
            {terms.section1Paragraphs.map((paragraph, idx) => (
              <p key={`t1-${idx}`}>{paragraph}</p>
            ))}
          </div>
        </div>
      </section>

      {/* 02. Disclaimer (AS-IS & Anti-Cheat Notice) */}
      <section id="disclaimer" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
              02
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {terms.section2Heading}
            </h2>
          </div>
          <div className="md:col-span-8 space-y-4">
            <div className="space-y-3.5 text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
              {terms.section2Paragraphs.map((paragraph, idx) => (
                <p key={`t2-${idx}`}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-2 border-l-2 border-[#FF5500] bg-[#16161A] px-4 py-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-[#F4F4F6]">
                <ShieldAlert
                  className="w-3.5 h-3.5 text-[#FF5500] shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{terms.section2AntiCheatTitle}</span>
              </div>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {terms.section2AntiCheatBody}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 03. License & Prohibited Acts */}
      <section id="license" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
              03
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {terms.section3Heading}
            </h2>
          </div>
          <div className="md:col-span-8 space-y-7">
            <div className="space-y-2">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {terms.section3LicenseTitle}
              </h3>
              <p className="text-sm text-[#D4D4D8] leading-[1.85]">{terms.section3LicenseBody}</p>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {terms.section3AccountTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {terms.section3AccountIntro}
              </p>
              <ul className="space-y-2.5 text-sm text-[#D4D4D8] leading-relaxed">
                {terms.section3AccountItems.map((item, idx) => (
                  <li key={`t3-acc-${idx}`} className="flex items-start gap-3">
                    <span
                      className="mt-2 w-1.5 h-1.5 bg-[#FF5500]/75 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {terms.section3SupportTitle}
              </h3>
              <ul className="space-y-2.5 text-sm text-[#D4D4D8] leading-relaxed">
                {terms.section3SupportItems.map((item, idx) => (
                  <li key={`t3-sup-${idx}`} className="flex items-start gap-3">
                    <span
                      className="mt-2 w-1.5 h-1.5 bg-[#71717A] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {terms.section3ProhibitedTitle}
              </h3>
              <ul className="space-y-2.5 text-sm text-[#D4D4D8] leading-relaxed">
                {terms.section3ProhibitedItems.map((item, idx) => (
                  <li key={`t3-${idx}`} className="flex items-start gap-3">
                    <span
                      className="mt-2 w-1.5 h-1.5 bg-[#71717A] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 04. Amendments & Contact */}
      <section id="contact" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
              04
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {terms.section4Heading}
            </h2>
          </div>

          <div className="md:col-span-8 space-y-7">
            <div className="space-y-2">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {terms.section4AmendmentTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {terms.section4AmendmentBody}
              </p>
            </div>

            <div className="space-y-3.5">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {terms.section4ContactTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {terms.section4ContactBody}
              </p>

              <div className="pt-0.5">
                <a
                  href={contactHref}
                  data-testid="terms-contact-page-link"
                  onClick={handleContactLinkClick}
                  className="group inline-flex items-center gap-2 px-4 py-2.5 border border-white/[0.14] hover:border-[#FF5500] hover:bg-[#FF5500]/[0.06] text-xs sm:text-[13px] font-medium text-[#F4F4F6] hover:text-[#FF5500] transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
                >
                  <span>{terms.section4ContactLinkLabel}</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 text-[#8E8E96] group-hover:text-[#FF5500] group-hover:translate-x-0.5 transition-[color,transform] duration-150 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </WebLegalLayout>
  );
};
