import React, { useCallback } from 'react';
import { ArrowRight } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { WebLegalLayout } from './WebLegalLayout';

export interface WebPrivacyPageProps {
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

export const WebPrivacyPage: React.FC<WebPrivacyPageProps> = ({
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
  const privacy = t.webPrivacy;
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
    { id: 'collection', num: '01', label: privacy.section1Nav },
    { id: 'control', num: '02', label: privacy.section2Nav },
    { id: 'external', num: '03', label: privacy.section3Nav },
    { id: 'contact', num: '04', label: privacy.section4Nav },
  ];

  return (
    <WebLegalLayout
      pageId="privacy"
      kicker={privacy.kicker}
      title={privacy.title}
      subtitle={privacy.subtitle}
      lastUpdatedLabel={privacy.lastUpdatedLabel}
      lastUpdatedDate={privacy.lastUpdatedDate}
      backToHomeLabel={privacy.backToHome}
      navAriaLabel={privacy.navAria}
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
      {/* 01. Information Collected & Purpose */}
      <section id="collection" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-14 space-y-7">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
            <div className="md:col-span-4">
              <div className="text-xs font-semibold tabular-nums text-[#A1A1AA] tracking-[0.1em] uppercase">
                01
              </div>
              <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
                {privacy.section1Heading}
              </h2>
            </div>
            <div className="md:col-span-8">
              <p className="text-sm sm:text-[15px] text-[#D4D4D8] leading-[1.85]">
                {privacy.section1Lead}
              </p>
            </div>
          </div>

          <div className="border border-white/[0.08] divide-y divide-white/[0.08] bg-[#141417]/75">
            {/* Desktop Anonymous Telemetry */}
            <div className="p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                  {privacy.section1TelemetryTitle}
                </h3>
                <span className="text-xs font-semibold text-[#FF5500] tracking-wide">
                  {privacy.section1TelemetryBadge}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section1TelemetryBody}
              </p>
              <ul className="pt-1 space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                {privacy.section1TelemetryItems.map((item, idx) => (
                  <li key={`p1-tel-${idx}`} className="flex items-start gap-2.5">
                    <span
                      className="mt-1.5 w-1.5 h-1.5 bg-[#FF5500]/80 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 2. MOUSE DECK Account, My Collection & App Settings Auto-Save */}
            <div className="p-6 space-y-3.5">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section1AccountTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section1AccountBody}
              </p>
              <ul className="pt-1 space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                {privacy.section1AccountItems.map((item, idx) => (
                  <li key={`p1-acc-${idx}`} className="flex items-start gap-2.5">
                    <span
                      className="mt-1.5 w-1.5 h-1.5 bg-[#FF5500]/80 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 3. Support Tickets & Anonymous Website Download Stats */}
            <div className="p-6 space-y-3.5">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section1SupportWebTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section1SupportWebBody}
              </p>
              <ul className="pt-1 space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                {privacy.section1SupportWebItems.map((item, idx) => (
                  <li key={`p1-web-${idx}`} className="flex items-start gap-2.5">
                    <span
                      className="mt-1.5 w-1.5 h-1.5 bg-[#71717A] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Strictly Never Collected */}
            <div className="p-6 space-y-3.5">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section1NeverTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section1NeverBody}
              </p>
              <ul className="pt-1 space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                {privacy.section1NeverItems.map((item, idx) => (
                  <li key={`p1-never-${idx}`} className="flex items-start gap-2.5">
                    <span
                      className="text-xs font-medium text-[#A1A1AA] leading-5 shrink-0 select-none"
                      aria-hidden="true"
                    >
                      —
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 02. Data Management & Opt-Out */}
      <section id="control" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-[11px] font-semibold tabular-nums text-[#A1A1AA] tracking-[0.14em] uppercase">
              02
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {privacy.section2Heading}
            </h2>
          </div>

          <div className="md:col-span-8 space-y-7">
            {/* Opt-out steps */}
            <div className="space-y-3">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section2OptOutTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section2OptOutBody}
              </p>
              <ol className="space-y-2 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed border border-white/[0.08] bg-[#141417]/75 p-4">
                {privacy.section2OptOutSteps.map((step, idx) => (
                  <li key={`p2-step-${idx}`} className="flex items-start gap-3">
                    <span className="text-xs font-semibold text-[#FF5500] tabular-nums shrink-0 mt-0.5">
                      0{idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Account deletion & local data */}
            <div className="space-y-3">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section2LocalTitle}
              </h3>
              <div className="space-y-2.5 text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                {privacy.section2LocalParagraphs.map((paragraph, idx) => (
                  <p key={`p2-loc-${idx}`}>{paragraph}</p>
                ))}
              </div>
            </div>

            {/* Local data deletion */}
            <div className="space-y-2.5">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section2LocalDeleteTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
                {privacy.section2LocalDeletePrimary}
              </p>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section2LocalDeleteNote}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 03. External Services & Endpoints */}
      <section id="external" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-11 lg:py-13 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-[11px] font-semibold tabular-nums text-[#A1A1AA] tracking-[0.14em] uppercase">
              03
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {privacy.section3Heading}
            </h2>
          </div>

          <div className="md:col-span-8 space-y-4">
            <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
              {privacy.section3Lead}
            </p>

            <div className="border border-white/[0.08] bg-[#141417]/75 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.02]">
                    <th className="px-4 py-3 text-xs font-medium tracking-wider uppercase text-[#A1A1AA] w-44">
                      {privacy.section3ColService}
                    </th>
                    <th className="px-4 py-3 text-xs font-medium tracking-wider uppercase text-[#A1A1AA]">
                      {privacy.section3ColPurpose}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.08]">
                  {privacy.section3Endpoints.map((ep) => (
                    <tr key={ep.service}>
                      <td className="px-4 py-3.5 text-xs font-semibold text-[#F4F4F6] align-top whitespace-nowrap">
                        {ep.service}
                      </td>
                      <td className="px-4 py-3.5 text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed align-top">
                        {ep.purpose}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 04. Policy Changes & Contact */}
      <section id="contact" className="w-full border-t border-white/[0.08] scroll-mt-20">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-12 lg:py-16 grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-10">
          <div className="md:col-span-4">
            <div className="text-[11px] font-semibold tabular-nums text-[#A1A1AA] tracking-[0.14em] uppercase">
              04
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {privacy.section4Heading}
            </h2>
          </div>

          <div className="md:col-span-8 space-y-7">
            <div className="space-y-2">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section4AmendmentTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section4AmendmentBody}
              </p>
            </div>

            <div className="space-y-3.5">
              <h3 className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6]">
                {privacy.section4ContactTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                {privacy.section4ContactBody}
              </p>

              <div className="pt-0.5">
                <a
                  href={contactHref}
                  data-testid="privacy-contact-page-link"
                  onClick={handleContactLinkClick}
                  className="group inline-flex items-center gap-2 px-4 py-2.5 border border-white/[0.14] hover:border-[#FF5500] hover:bg-[#FF5500]/[0.06] text-xs sm:text-[13px] font-medium text-[#F4F4F6] hover:text-[#FF5500] transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
                >
                  <span>{privacy.section4ContactLinkLabel}</span>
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
