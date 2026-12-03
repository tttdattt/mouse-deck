import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { APP_VERSION } from '../services/mouseApi';
import { Language, useI18n } from '../i18n';

export interface WebLandingPageProps {
  onEnterDemo: () => void;
  onOpenDevices: () => void;
  onSelectLang?: (nextLang: Language) => void;
}

interface ReleaseMeta {
  version: string;
  sizeText: string | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DOWNLOAD_LATEST_URL = '/api/download/latest';
const LATEST_RELEASE_API = '/api/latest-release';
const DEVELOPER_X_URL = 'https://x.com/3koN0u9a';
const DEVELOPER_X_HANDLE = '@3koN0u9a';
const DEVELOPER_DISCORD_ID = 'dr.3ko_';
const GITHUB_REPO_URL = 'https://github.com/tttdattt/mouse-deck';

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

function formatVersionLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return `v${APP_VERSION.replace(/^v/i, '')}`;
  return /^v/i.test(trimmed) ? trimmed : `v${trimmed}`;
}

function formatByteSize(bytes: number): string | null {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

function parseReleasePayload(raw: unknown): ReleaseMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  const versionCandidate =
    typeof data.version === 'string'
      ? data.version
      : typeof data.tag_name === 'string'
        ? data.tag_name
        : typeof data.tagName === 'string'
          ? data.tagName
          : typeof data.latestVersion === 'string'
            ? data.latestVersion
            : null;

  let sizeText: string | null = null;
  const formattedCandidates = [data.sizeFormatted, data.size_formatted, data.fileSizeFormatted];
  for (const val of formattedCandidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      sizeText = val.trim();
      break;
    }
  }

  if (!sizeText) {
    const numericCandidates = [
      data.size,
      data.sizeBytes,
      data.size_bytes,
      data.fileSize,
      data.file_size,
      data.assetSize,
      data.asset_size,
    ];
    for (const val of numericCandidates) {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        sizeText = formatByteSize(val);
        break;
      }
      if (typeof val === 'string' && val.trim().length > 0) {
        const parsedNum = Number(val);
        if (Number.isFinite(parsedNum) && parsedNum > 0) {
          sizeText = formatByteSize(parsedNum);
        } else {
          sizeText = val.trim();
        }
        break;
      }
    }
  }

  if (!sizeText && Array.isArray(data.assets)) {
    const exeAsset = data.assets.find(
      (a): a is Record<string, unknown> =>
        Boolean(a) &&
        typeof a === 'object' &&
        typeof (a as Record<string, unknown>).name === 'string' &&
        /\.exe$/i.test(String((a as Record<string, unknown>).name))
    );
    if (exeAsset && typeof exeAsset.size === 'number') {
      sizeText = formatByteSize(exeAsset.size);
    }
  }

  if (!versionCandidate && !sizeText) return null;
  return {
    version: formatVersionLabel(versionCandidate ?? APP_VERSION),
    sizeText,
  };
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const FeatureIcon: React.FC<{ id: string }> = ({ id }) => {
  switch (id) {
    case 'multi-mouse':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="5" y="2.5" width="10" height="15" rx="5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M10 6V9.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'overlay':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="2.5" y="3.5" width="15" height="10.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M7 16.5H13M10 14V16.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
          <rect x="11" y="5.5" width="4.5" height="2.8" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1" />
        </svg>
      );
    case 'taskbar':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="2.5" y="3.5" width="15" height="13" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2.5 13H17.5" stroke="currentColor" strokeWidth="1.3" />
          <path d="M11.5 14.8H15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
      );
    case 'bms':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="2.5" y="5.5" width="13.5" height="9" stroke="currentColor" strokeWidth="1.4" />
          <path d="M17.5 8.2V11.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
          <path d="M9.8 7.6L7.4 10.5H9.6L9 12.6L11.5 9.6H9.3L9.8 7.6Z" fill="currentColor" />
        </svg>
      );
    default:
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M6.5 6.5L3 10L6.5 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
          <path d="M13.5 6.5L17 10L13.5 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
          <path d="M11.2 4.5L8.8 15.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
        </svg>
      );
  }
};

export const WebLandingPage: React.FC<WebLandingPageProps> = ({
  onEnterDemo,
  onOpenDevices,
  onSelectLang,
}) => {
  const { lang, setLang, t } = useI18n();
  const devicesHref = lang === 'ja' ? '/jp/devices' : '/en/devices';
  const handleDevicesClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenDevices();
    },
    [onOpenDevices]
  );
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
  const [releaseMeta, setReleaseMeta] = useState<ReleaseMeta>({
    version: formatVersionLabel(APP_VERSION),
    sizeText: null,
  });
  const [screenshotFailed, setScreenshotFailed] = useState<boolean>(false);
  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const discordTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (discordTimerRef.current !== null) {
        window.clearTimeout(discordTimerRef.current);
      }
    };
  }, []);

  // Retry screenshot whenever language changes
  useEffect(() => {
    setScreenshotFailed(false);
  }, [lang]);

  // Fetch latest release version & file size from /api/latest-release with graceful fallback
  useEffect(() => {
    const controller = new AbortController();
    const fetchRelease = async () => {
      try {
        const res = await fetch(LATEST_RELEASE_API, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const json: unknown = await res.json();
        const parsed = parseReleasePayload(json);
        if (parsed && mountedRef.current) {
          setReleaseMeta(parsed);
        }
      } catch {
        // Fallback to APP_VERSION + Windows 10/11 (x64)
      }
    };
    void fetchRelease();
    return () => controller.abort();
  }, []);

  const handleCopyDiscord = useCallback(async () => {
    const ok = await copyTextToClipboard(DEVELOPER_DISCORD_ID);
    if (!ok || !mountedRef.current) return;
    setCopiedDiscord(true);
    if (discordTimerRef.current !== null) {
      window.clearTimeout(discordTimerRef.current);
    }
    discordTimerRef.current = window.setTimeout(() => {
      discordTimerRef.current = null;
      if (mountedRef.current) setCopiedDiscord(false);
    }, 2200);
  }, []);

  const screenshotSrc = lang === 'ja' ? '/screenshots/home-ja.png' : '/screenshots/home-en.png';

  return (
    <div
      data-testid="web-landing-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 select-none">
            <span className="w-2 h-2 bg-[#FF5500] shrink-0" aria-hidden="true" />
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-[#F4F4F6] uppercase">
              MOUSE DECK
            </span>
          </div>

          <div className="flex items-center gap-5 sm:gap-6 shrink-0">
            <a
              href={devicesHref}
              data-testid="landing-nav-devices"
              onClick={handleDevicesClick}
              className="text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.navDevices}
            </a>

            <div
              role="group"
              aria-label={t.webLanding.langSwitchAria}
              className="inline-flex items-center border border-white/[0.08] bg-[#18181B] p-0.5 shrink-0"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleChangeLang(opt.value)}
                    className={`relative px-2.5 py-1 text-[11px] font-mono tracking-wide transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                      active ? 'text-[#F4F4F6]' : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="landing-lang-active"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 bg-white/[0.08]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Hero Section */}
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pt-14 lg:pt-20 pb-16 lg:pb-20">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="max-w-[920px]"
          >
            <div className="font-mono text-[11px] tracking-[0.2em] text-[#FF5500] uppercase">
              {t.webLanding.heroKicker}
            </div>

            <h1 className="mt-4 text-4xl sm:text-6xl font-bold tracking-[-0.03em] leading-[1.04] text-[#F4F4F6]">
              {t.webLanding.heroTitle}
            </h1>

            <p className="mt-5 text-sm sm:text-base text-[#A1A1AA] max-w-[62ch] leading-relaxed">
              {t.webLanding.heroSub}
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <a
                href={DOWNLOAD_LATEST_URL}
                data-testid="landing-download-cta"
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm sm:text-base font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    d="M8 2.2V10.5M8 10.5L4.8 7.3M8 10.5L11.2 7.3M2.5 13.3H13.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="square"
                  />
                </svg>
                <span>{t.webLanding.downloadPrimary}</span>
              </a>

              <button
                type="button"
                data-testid="landing-demo-cta"
                onClick={onEnterDemo}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 border border-white/[0.16] hover:border-white/35 hover:bg-white/[0.04] text-[#F4F4F6] text-sm sm:text-base font-medium transition-[border-color,background-color,transform] duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
              >
                <span>{t.webLanding.tryDemoSecondary}</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0 text-[#A1A1AA]"
                >
                  <path
                    d="M3 7H11M11 7L7.5 3.5M11 7L7.5 10.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="square"
                  />
                </svg>
              </button>
            </div>

            {/* Live Release Metadata Bar */}
            <div
              data-testid="landing-release-meta"
              className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-mono tabular-nums text-[#8E8E96]"
            >
              <span className="text-[#D4D4D8]">{releaseMeta.version}</span>
              {releaseMeta.sizeText && (
                <>
                  <span aria-hidden="true" className="text-white/20">
                    ·
                  </span>
                  <span>{releaseMeta.sizeText}</span>
                </>
              )}
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span>{t.webLanding.metaOs}</span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span>{t.webLanding.metaPortable}</span>
            </div>
          </motion.div>

          {/* Pure App Screenshot Showcase Frame (non-interactive) */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.06, ease: EASE_OUT_EXPO }}
            className="mt-12 border border-white/[0.1] bg-[#18181B]"
          >
            <div className="h-9 px-4 border-b border-white/[0.08] bg-[#141417] flex items-center select-none">
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#8E8E96]">
                <span className="w-1.5 h-1.5 bg-[#FF5500]" aria-hidden="true" />
                <span>MOUSE DECK</span>
                <span className="text-white/20">/</span>
                <span className="tabular-nums">{releaseMeta.version}</span>
              </div>
            </div>

            {!screenshotFailed ? (
              <div className="w-full bg-[#111113] overflow-hidden">
                <img
                  key={screenshotSrc}
                  src={screenshotSrc}
                  alt={t.webLanding.screenshotAlt}
                  onError={() => setScreenshotFailed(true)}
                  className="w-full h-auto block object-cover"
                />
              </div>
            ) : (
              <div
                data-testid="landing-screenshot-fallback"
                aria-label={t.webLanding.screenshotAlt}
                className="w-full aspect-[16/10] bg-[#111113] flex items-center justify-center select-none"
              >
                <span className="font-mono text-xs tracking-[0.2em] text-[#52525B] uppercase">
                  MOUSE DECK · {releaseMeta.version}
                </span>
              </div>
            )}
          </motion.div>
        </section>

        {/* Core Features Matrix (Asymmetric 2 + 3 Hairline Grid, Zero Nested Cards) */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-16 lg:py-20">
            <div className="mb-10">
              <div className="font-mono text-[11px] tracking-[0.2em] text-[#FF5500] uppercase">
                {t.webLanding.featuresSectionKicker}
              </div>
              <h2 className="mt-2.5 text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                {t.webLanding.featuresSectionTitle}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-px bg-white/[0.08] border border-white/[0.08]">
              {t.webLanding.features.map((feat, index) => {
                const colSpan = index < 2 ? 'md:col-span-3' : 'md:col-span-2';
                return (
                  <div
                    key={feat.id}
                    className={`${colSpan} bg-[#111113] p-6 lg:p-7 flex flex-col justify-between gap-5`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#FF5500] shrink-0">
                          <FeatureIcon id={feat.id} />
                        </span>
                        <span className="font-mono text-[10px] tracking-[0.14em] text-[#8E8E96] uppercase">
                          {feat.tag}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold tracking-[-0.01em] text-[#F4F4F6]">
                        {feat.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
                        {feat.body}
                      </p>
                    </div>

                    {feat.id === 'multi-mouse' && (
                      <div className="pt-1">
                        <a
                          href={devicesHref}
                          data-testid="landing-feature-devices-link"
                          onClick={handleDevicesClick}
                          className="group inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D8] hover:text-[#FF5500] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                        >
                          <span>{t.webLanding.viewSupportedDevicesLink}</span>
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0 text-[#8E8E96] group-hover:text-[#FF5500] group-hover:translate-x-0.5 transition-[color,transform] duration-150"
                          >
                            <path
                              d="M3 7H11M11 7L7.5 3.5M11 7L7.5 10.5"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="square"
                            />
                          </svg>
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* First Launch Guide (Windows Defender SmartScreen) */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-12 lg:py-14">
            <div className="border border-white/[0.08] bg-[#18181B]/70 p-6 lg:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-start gap-4 min-w-0">
                <span
                  className="mt-0.5 w-8 h-8 border border-[#FF5500]/40 bg-[#FF5500]/10 text-[#FF5500] flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M8 1.8L13.5 4V8.2C13.5 11.4 11.1 13.7 8 14.6C4.9 13.7 2.5 11.4 2.5 8.2V4L8 1.8Z"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeLinejoin="miter"
                    />
                    <path
                      d="M8 5.6V8.6M8 10.6V11.2"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="square"
                    />
                  </svg>
                </span>

                <div className="space-y-1.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-semibold text-[#F4F4F6]">
                    {t.webLanding.smartScreenTitle}
                  </h2>
                  <p className="text-xs sm:text-[13px] text-[#A1A1AA] max-w-[65ch] leading-relaxed">
                    {t.webLanding.smartScreenBody}
                  </p>
                </div>
              </div>

              <div className="px-4 py-2 border border-white/[0.12] bg-[#111113] font-mono text-xs text-[#F4F4F6] whitespace-nowrap shrink-0 self-start md:self-center">
                {t.webLanding.smartScreenSteps}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 font-mono text-xs font-bold tracking-[0.18em] text-[#F4F4F6] uppercase">
              <span className="w-1.5 h-1.5 bg-[#FF5500]" aria-hidden="true" />
              <span>MOUSE DECK</span>
            </div>
            <p className="text-xs text-[#8E8E96] max-w-[52ch] leading-relaxed">
              {t.webLanding.footerAbout}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-mono">
            <a
              href={DEVELOPER_X_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150"
            >
              <span className="text-[#71717A]">{t.webLanding.footerX}:</span>
              <span className="text-[#F4F4F6] hover:text-[#FF5500]">{DEVELOPER_X_HANDLE}</span>
              <svg
                width="10"
                height="10"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className="shrink-0 opacity-75"
              >
                <path
                  d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="square"
                />
              </svg>
            </a>

            <div className="inline-flex items-center gap-2">
              <span className="text-[#71717A]">{t.webLanding.footerDiscord}:</span>
              <span className="text-[#F4F4F6]">{DEVELOPER_DISCORD_ID}</span>
              <button
                type="button"
                data-testid="landing-copy-discord-btn"
                aria-label={t.webLanding.copyDiscordAria}
                onClick={() => void handleCopyDiscord()}
                className={`px-2 py-0.5 border text-[11px] transition-colors duration-150 active:scale-[0.96] cursor-pointer focus-visible:outline-none ${
                  copiedDiscord
                    ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10'
                    : 'border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
                }`}
              >
                {copiedDiscord ? t.webLanding.copiedBtn : t.webLanding.copyBtn}
              </button>
            </div>

            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150"
            >
              <span>{t.webLanding.footerGithub}</span>
              <svg
                width="10"
                height="10"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className="shrink-0 opacity-75"
              >
                <path
                  d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="square"
                />
              </svg>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
