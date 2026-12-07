import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BottomDpiBtnFunc, DeviceKind, MouseSpec } from '../types/mouse';
import { resolveDeviceSpec } from '../services/mouseApi';
import { Language, translations, useI18n } from '../i18n';

export type GuideSectionId = 'overview' | 'bms' | 'controls' | 'device' | 'performance';

type CanonicalSectionId = 'overview' | 'bms' | 'controls' | 'device';

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: GuideSectionId;
  initialLang?: Language;
  deviceKind?: DeviceKind;
  deviceSpec?: MouseSpec;
}

interface GuideEntry {
  heading: string;
  tag?: string;
  body: string;
  bullets?: string[];
}

interface GuideSectionContent {
  id: CanonicalSectionId;
  navLabel: string;
  title: string;
  lead: string;
  entries: GuideEntry[];
}

interface GuideLocaleContent {
  modalTitle: string;
  modalSubtitle: string;
  langSwitchAria: string;
  closeAria: string;
  closeButton: string;
  prevButton: string;
  nextButton: string;
  sections: GuideSectionContent[];
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function toCanonicalSection(section?: GuideSectionId): CanonicalSectionId {
  if (section === 'bms' || section === 'controls' || section === 'device') {
    return section;
  }
  if (section === 'performance') {
    return 'device';
  }
  return 'overview';
}

function formatPollingRange(rates: number[], fallbackMax: number): string {
  const sorted = [...rates].filter((r) => Number.isFinite(r) && r > 0).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return `${fallbackMax.toLocaleString('en-US')} Hz`;
  }
  if (sorted.length === 1) {
    return `${sorted[0].toLocaleString('en-US')} Hz`;
  }
  return `${sorted[0].toLocaleString('en-US')}–${sorted[sorted.length - 1].toLocaleString('en-US')} Hz`;
}

function buildGuideContent(lang: Language, spec: MouseSpec): GuideLocaleContent {
  const tAll = translations[lang];
  const g = tAll.guide;
  const ug = g.userGuide;

  const deviceLabel = spec.displayName || 'MOUSE DECK';
  const minDpi = spec.minDpi ?? 50;
  const maxDpi = spec.maxDpi;
  const dpiStep = spec.dpiStep > 0 ? spec.dpiStep : 50;
  const maxDpiStages = Math.min(6, Math.max(1, spec.maxDpiStages ?? 5));
  const profileCount = Math.min(3, Math.max(1, spec.profileCount ?? 3));
  const macroSlots = spec.onboardMacroSlots ?? (spec.supportsOnboardMacros === false ? 0 : 30);
  const debounceMinMs = spec.debounceMinMs ?? 0;
  const debounceMaxMs = Math.max(debounceMinMs, spec.debounceMaxMs ?? 15);
  const bmsTier =
    spec.bmsCalibrationTier === 'empirical' ? g.bmsTier.empirical : g.bmsTier.specBaseline;

  const wirelessRange = formatPollingRange(spec.wirelessPollingRates, spec.maxPollingHzWireless);
  const wiredRange = formatPollingRange(
    spec.wiredPollingRates,
    spec.maxPollingHzWired ?? 1000
  );

  const commonSections: GuideSectionContent[] = [
    {
      id: 'overview',
      navLabel: ug.overviewNav,
      title: ug.overviewTitle,
      lead: ug.overviewLead(deviceLabel),
      entries: [
        {
          heading: ug.overviewAutoDetectHeading,
          tag: ug.overviewAutoDetectTag,
          body: ug.overviewAutoDetectBody,
        },
        {
          heading: ug.overviewTabsHeading,
          tag: ug.overviewTabsTag,
          body: ug.overviewTabsBody,
        },
        {
          heading: ug.overviewSyncHeading,
          tag: ug.overviewSyncTag,
          body: ug.overviewSyncBody(profileCount),
        },
        {
          heading: ug.overviewLangHeading,
          tag: ug.overviewLangTag,
          body: ug.overviewLangBody,
        },
      ],
    },
    {
      id: 'bms',
      navLabel: ug.bmsNav,
      title: ug.bmsTitle,
      lead: ug.bmsLead(bmsTier),
      entries: [
        {
          heading: ug.bmsPrecisionHeading,
          tag: ug.bmsPrecisionTag(bmsTier),
          body: ug.bmsPrecisionBody(bmsTier),
        },
        {
          heading: ug.bmsRuntimeHeading,
          tag: ug.bmsRuntimeTag,
          body: ug.bmsRuntimeBody,
        },
        {
          heading: ug.bmsHealthHeading,
          tag: ug.bmsHealthTag,
          body: ug.bmsHealthBody,
        },
        {
          heading: ug.bmsChargeHeading,
          tag: ug.bmsChargeTag,
          body: ug.bmsChargeBody,
        },
        {
          heading: ug.bmsSpecSyncHeading,
          tag: ug.bmsSpecSyncTag,
          body: ug.bmsSpecSyncBody,
        },
        {
          heading: ug.bmsTelemetryHeading,
          tag: ug.bmsTelemetryTag,
          body: ug.bmsTelemetryBody,
        },
      ],
    },
    {
      id: 'controls',
      navLabel: ug.controlsNav,
      title: ug.controlsTitle,
      lead: ug.controlsLead,
      entries: [
        {
          heading: ug.controlsButtonsHeading,
          tag: ug.controlsButtonsTag,
          body: ug.controlsButtonsBody,
        },
        {
          heading: ug.controlsMacroHeading,
          tag: ug.controlsMacroTag(macroSlots),
          body: ug.controlsMacroBody(macroSlots),
        },
        {
          heading: ug.controlsTrayHeading,
          tag: ug.controlsTrayTag,
          body: ug.controlsTrayBody,
        },
        {
          heading: ug.controlsOverlayHeading,
          tag: ug.controlsOverlayTag,
          body: ug.controlsOverlayBody,
          bullets: ug.controlsOverlayBullets,
        },
      ],
    },
  ];

  // Dynamic Hardware Spec Summary bullets
  const specBullets: string[] = [];
  if (spec.sensor) {
    specBullets.push(ug.deviceSpecsBullets.sensor(spec.sensor));
  }
  if (typeof spec.batteryCapacityMah === 'number' && spec.batteryCapacityMah > 0) {
    specBullets.push(ug.deviceSpecsBullets.battery(spec.batteryCapacityMah));
  }
  specBullets.push(ug.deviceSpecsBullets.polling(wirelessRange, wiredRange));
  specBullets.push(ug.deviceSpecsBullets.dpi(minDpi, maxDpi, dpiStep, maxDpiStages));
  specBullets.push(ug.deviceSpecsBullets.bms(bmsTier));

  const specTagParts: string[] = [];
  if (spec.sensor) specTagParts.push(spec.sensor);
  if (typeof spec.batteryCapacityMah === 'number' && spec.batteryCapacityMah > 0) {
    specTagParts.push(`${spec.batteryCapacityMah} mAh`);
  }
  if (specTagParts.length === 0) {
    specTagParts.push(`${minDpi.toLocaleString('en-US')}–${maxDpi.toLocaleString('en-US')} DPI`);
  }

  // Dynamic Supported Feature list derived solely from supports* capability flags
  const featureBullets: string[] = [];
  if (spec.supportsLod) {
    const lodList =
      spec.lodOptions && spec.lodOptions.length > 0
        ? spec.lodOptions.join(' / ')
        : '0.7mm / 1mm / 2mm';
    featureBullets.push(ug.featureLabels.lod(lodList));
  }
  if (spec.supportsPreciseLod) {
    const preciseList =
      spec.preciseLodOptions && spec.preciseLodOptions.length > 0
        ? `${spec.preciseLodOptions[0]}–${spec.preciseLodOptions[spec.preciseLodOptions.length - 1]}`
        : '0.7mm–1.7mm';
    featureBullets.push(ug.featureLabels.preciseLod(preciseList));
  }
  if (spec.supportsButtonCombinations) {
    featureBullets.push(ug.featureLabels.buttonCombinations);
  }
  if (spec.supportsMotionSync) {
    featureBullets.push(ug.featureLabels.motionSync);
  }
  if (spec.supportsAngleTune) {
    featureBullets.push(ug.featureLabels.angleTune);
  }
  if (spec.supportsRippleControl ?? true) {
    featureBullets.push(ug.featureLabels.rippleControl);
  }
  if (spec.supportsAngleSnap ?? true) {
    featureBullets.push(ug.featureLabels.angleSnap);
  }
  if (spec.supportsHyperMode) {
    featureBullets.push(ug.featureLabels.hyperMode);
  }
  if (spec.supports20kFps) {
    featureBullets.push(ug.featureLabels.fps20k);
  }
  if (spec.supportsXyIndependent ?? true) {
    featureBullets.push(ug.featureLabels.xyIndependent);
  }
  if (spec.supportsSoh !== false) {
    featureBullets.push(ug.featureLabels.soh);
  }
  if (spec.supportsBottomDpiSwitch) {
    featureBullets.push(ug.featureLabels.bottomDpi);
  }
  if (macroSlots > 0) {
    featureBullets.push(ug.featureLabels.onboardMacros(macroSlots));
  }
  if (profileCount > 1) {
    featureBullets.push(ug.featureLabels.profiles(profileCount));
  }

  const deviceEntries: GuideEntry[] = [
    {
      heading: ug.deviceSpecsHeading,
      tag: specTagParts.join(' · '),
      body: ug.deviceSpecsBody({
        deviceName: deviceLabel,
        sensor: spec.sensor ?? undefined,
        batteryCapacityMah: spec.batteryCapacityMah ?? undefined,
        maxWirelessHz: spec.maxPollingHzWireless,
        minDpi,
        maxDpi,
        dpiStep,
        bmsTier,
      }),
      bullets: specBullets,
    },
    {
      heading: ug.devicePollingHeading,
      tag: ug.devicePollingTag(wirelessRange, wiredRange),
      body: ug.devicePollingBody({
        deviceName: deviceLabel,
        wirelessRange,
        wiredRange,
        maxWirelessHz: spec.maxPollingHzWireless,
      }),
    },
  ];

  if (spec.supportsHyperMode) {
    deviceEntries.push({
      heading: ug.deviceHyperHeading,
      tag: ug.deviceHyperTag(spec.supports20kFps),
      body: ug.deviceHyperBody(spec.supports20kFps),
    });
  }

  if (featureBullets.length > 0) {
    deviceEntries.push({
      heading: ug.deviceFeaturesHeading,
      tag: ug.deviceFeaturesTag(featureBullets.length),
      body: ug.deviceFeaturesBody(debounceMinMs, debounceMaxMs),
      bullets: featureBullets,
    });
  }

  if (spec.supportsBottomDpiSwitch) {
    const bottomOpts: BottomDpiBtnFunc[] =
      spec.bottomDpiOptions && spec.bottomDpiOptions.length > 0
        ? spec.bottomDpiOptions
        : (['DPILoop', 'LOD', 'PollingRate', 'GameMode'] as BottomDpiBtnFunc[]).filter((val) => {
            if (val === 'LOD') return spec.supportsLod;
            if (val === 'GameMode') return spec.supportsHyperMode;
            return true;
          });
    const optionsText = bottomOpts
      .map((opt) => tAll.buttons.bottomDpiOptions[opt]?.label ?? opt)
      .join(lang === 'ja' ? '・' : ', ');

    deviceEntries.push({
      heading: ug.deviceBottomDpiHeading,
      tag: ug.deviceBottomDpiTag(profileCount),
      body: ug.deviceBottomDpiBody(profileCount, optionsText),
    });
  }

  if (spec.hasChargingDock === true) {
    deviceEntries.push({
      heading: ug.deviceDockHeading,
      tag: ug.deviceDockTag,
      body: ug.deviceDockBody,
    });
  }

  const deviceSection: GuideSectionContent = {
    id: 'device',
    navLabel: deviceLabel,
    title: ug.deviceTitle(deviceLabel),
    lead: ug.deviceLead(deviceLabel),
    entries: deviceEntries,
  };

  return {
    modalTitle: ug.modalTitle,
    modalSubtitle: ug.modalSubtitle(deviceLabel),
    langSwitchAria: ug.langSwitchAria,
    closeAria: ug.closeAria,
    closeButton: ug.closeButton,
    prevButton: ug.prevButton,
    nextButton: ug.nextButton,
    sections: [...commonSections, deviceSection],
  };
}

const SECTION_ICONS: Record<CanonicalSectionId, React.ReactNode> = {
  overview: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="2.5" y="3" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="2.5" y1="6.8" x2="15.5" y2="6.8" stroke="currentColor" strokeWidth="1.2" />
      <line x1="5.5" y1="10.2" x2="12.5" y2="10.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  ),
  bms: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1.8" y="4.8" width="12.4" height="8.4" rx="1.6" stroke="currentColor" strokeWidth="1.35" />
      <path d="M16 7.4V10.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M4.6 9H6.5L7.6 7L9.1 11L10.3 9H11.6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  controls: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="2" y="3" width="14" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="2.2" y1="11.6" x2="15.8" y2="11.6" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="13.2" cy="13.3" r="0.75" fill="currentColor" />
      <line x1="4.6" y1="13.3" x2="8.2" y2="13.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  ),
  device: (
    <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="4.5" y="2" width="9" height="14" rx="4.5" stroke="currentColor" strokeWidth="1.35" />
      <line x1="9" y1="4.8" x2="9" y2="7.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  ),
};

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  open,
  onClose,
  initialSection = 'overview',
  initialLang,
  deviceKind,
  deviceSpec,
}) => {
  const { lang: appLang } = useI18n();
  const [guideLang, setGuideLang] = useState<Language>(() => initialLang ?? appLang);
  const [activeSection, setActiveSection] = useState<CanonicalSectionId>(() =>
    toCanonicalSection(initialSection)
  );
  const contentScrollRef = useRef<HTMLDivElement | null>(null);

  const spec = resolveDeviceSpec(
    deviceKind ? { deviceKind, deviceName: '' } : undefined,
    deviceSpec
  );

  useEffect(() => {
    if (open) {
      setGuideLang(initialLang ?? appLang);
      setActiveSection(toCanonicalSection(initialSection));
    }
  }, [open, appLang, initialLang, initialSection]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeSection, guideLang, spec.id]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const locale = buildGuideContent(guideLang, spec);
  const currentIdx = Math.max(
    0,
    locale.sections.findIndex((s) => s.id === activeSection)
  );
  const currentSection = locale.sections[currentIdx] ?? locale.sections[0];
  const prevSection = currentIdx > 0 ? locale.sections[currentIdx - 1] : null;
  const nextSection =
    currentIdx < locale.sections.length - 1 ? locale.sections[currentIdx + 1] : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-guide-modal-title"
          data-device-kind={deviceKind ?? spec.id}
          data-device-id={spec.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[860px] h-[min(84vh,680px)] bg-[#141417] border border-white/15 shadow-[0_28px_72px_rgba(0,0,0,0.82)] flex flex-col overflow-hidden"
          >
            {/* Top Bar */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0 bg-[#141417]">
              <div className="min-w-0">
                <h2
                  id="user-guide-modal-title"
                  className="text-base sm:text-lg font-semibold tracking-tight text-[#F4F4F6] truncate"
                >
                  {locale.modalTitle}
                </h2>
                <p className="text-[11px] font-mono text-[#8E8E96] mt-0.5 truncate">
                  {locale.modalSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {/* Modal-local English / 日本語 toggle */}
                <div
                  role="radiogroup"
                  aria-label={locale.langSwitchAria}
                  className="inline-flex items-center border border-white/15 bg-[#111113] p-0.5"
                >
                  {(
                    [
                      { code: 'en', label: 'English' },
                      { code: 'ja', label: '日本語' },
                    ] as const
                  ).map((option) => {
                    const selected = guideLang === option.code;
                    return (
                      <button
                        key={option.code}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setGuideLang(option.code)}
                        className={`relative px-2.5 py-1 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                          selected
                            ? 'text-[#111113]'
                            : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="guide-lang-segment"
                            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                            className="absolute inset-0 bg-[#FF5500]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10">{option.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Close icon button */}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={locale.closeAria}
                  className="w-8 h-8 border border-white/10 hover:border-white/30 text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.96] flex items-center justify-center transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path
                      d="M2.25 2.25L9.75 9.75M9.75 2.25L2.25 9.75"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* 2-Pane Body: Left Section Navigation + Right Scrollable Reference */}
            <div className="flex-1 min-h-0 flex flex-col md:flex-row">
              <nav
                aria-label={locale.modalTitle}
                className="md:w-[228px] shrink-0 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#111113]/65 flex md:flex-col overflow-x-auto md:overflow-y-auto subtle-scrollbar"
              >
                {locale.sections.map((section) => {
                  const isActive = section.id === currentSection.id;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setActiveSection(section.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative px-5 py-3.5 md:py-4 flex items-center gap-3 text-left text-xs font-medium whitespace-nowrap md:whitespace-normal transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none ${
                        isActive
                          ? 'text-[#F4F4F6] bg-white/[0.03]'
                          : 'text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.015]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="user-guide-nav-indicator"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                          className="absolute bottom-0 left-0 right-0 h-[2px] md:top-0 md:bottom-0 md:right-auto md:w-[2px] md:h-auto bg-[#FF5500] pointer-events-none"
                          aria-hidden="true"
                        />
                      )}
                      <span className={isActive ? 'text-[#FF5500]' : 'text-[#8E8E96]'}>
                        {SECTION_ICONS[section.id]}
                      </span>
                      <span className="leading-snug">{section.navLabel}</span>
                    </button>
                  );
                })}
              </nav>

              <div
                ref={contentScrollRef}
                className="flex-1 min-h-0 overflow-y-auto subtle-scrollbar px-6 py-6 sm:px-8 sm:py-7"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${guideLang}-${spec.id}-${currentSection.id}`}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                    className="space-y-6 max-w-[65ch]"
                  >
                    <header className="space-y-2 pb-5 border-b border-white/[0.08]">
                      <h3 className="text-lg font-semibold tracking-tight text-[#F4F4F6]">
                        {currentSection.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                        {currentSection.lead}
                      </p>
                    </header>

                    <div className="space-y-3.5">
                      {currentSection.entries.map((entry) => (
                        <article
                          key={entry.heading}
                          className="p-4 bg-white/[0.02] border border-white/[0.08] space-y-2"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="text-sm font-medium text-[#F4F4F6]">
                              {entry.heading}
                            </h4>
                            {entry.tag && (
                              <span className="text-[11px] font-mono tabular-nums text-[#FF5500]">
                                {entry.tag}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-[#C8C8CE] leading-relaxed">
                            {entry.body}
                          </p>

                          {entry.bullets && entry.bullets.length > 0 && (
                            <ul className="pt-1.5 space-y-1.5 border-t border-white/[0.06]">
                              {entry.bullets.map((bullet) => (
                                <li
                                  key={bullet}
                                  className="flex items-start gap-2.5 text-xs text-[#A1A1AA] leading-relaxed"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mt-[7px] w-1 h-1 bg-[#FF5500] shrink-0"
                                  />
                                  <span>{bullet}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* Bottom Footer Bar: Section Prev/Next + Close */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#111113]/70 flex items-center justify-between gap-4 shrink-0 text-xs">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={!prevSection}
                  onClick={() => prevSection && setActiveSection(prevSection.id)}
                  className="py-1.5 text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  ← {prevSection ? prevSection.navLabel : locale.prevButton}
                </button>
                <span aria-hidden="true" className="text-white/15">|</span>
                <button
                  type="button"
                  disabled={!nextSection}
                  onClick={() => nextSection && setActiveSection(nextSection.id)}
                  className="py-1.5 text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {nextSection ? nextSection.navLabel : locale.nextButton} →
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.98] text-[#F4F4F6] font-medium transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
              >
                {locale.closeButton}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
