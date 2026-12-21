import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Crosshair, Pause, Play, ShieldAlert } from 'lucide-react';
import { APP_VERSION } from '../services/mouseApi';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL } from '../constants/links';
import { BrandLockup } from './BrandLockup';
import { useAnnouncements } from './AnnouncementsModal';
import { WebAnnouncementsSection } from './WebAnnouncementsSection';

export interface WebLandingPageProps {
  onEnterDemo: () => void;
  onOpenDevices: () => void;
  onOpenFinder?: () => void;
  onOpenAbout?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
}

interface ReleaseMeta {
  version: string;
  sizeText: string | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DOWNLOAD_LATEST_URL = '/api/download/latest';
const LATEST_RELEASE_API = '/api/latest-release';

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

type LandingSlide =
  | { id: 'preview'; type: 'video'; labelKey: 'preview' }
  | { id: 'collection'; type: 'image'; labelKey: 'collection' }
  | {
      id: 'home' | 'buttons' | 'macros' | 'battery' | 'settings';
      type: 'image';
      tabKey: 'Home' | 'Buttons' | 'Macro' | 'Battery' | 'Settings';
    };

const SCREENSHOT_SLIDES: readonly LandingSlide[] = [
  { id: 'preview', type: 'video', labelKey: 'preview' },
  { id: 'collection', type: 'image', labelKey: 'collection' },
  { id: 'home', type: 'image', tabKey: 'Home' },
  { id: 'buttons', type: 'image', tabKey: 'Buttons' },
  { id: 'macros', type: 'image', tabKey: 'Macro' },
  { id: 'battery', type: 'image', tabKey: 'Battery' },
  { id: 'settings', type: 'image', tabKey: 'Settings' },
] as const;

function getSlideSrc(language: Language, slide: LandingSlide): string {
  return slide.type === 'video'
    ? `/screenshots/${language}/${slide.id}.mp4`
    : `/screenshots/${language}/${slide.id}.png`;
}

const WHEEL_COOLDOWN_MS = 360;
const WHEEL_DELTA_THRESHOLD = 18;
const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

function clampZoom(value: number): number {
  const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value));
  return Math.round(clamped * 100) / 100;
}

function clampPanOffset(
  x: number,
  y: number,
  zoom: number,
  viewportW: number,
  viewportH: number
): { x: number; y: number } {
  if (zoom <= 1) return { x: 0, y: 0 };
  const maxX = Math.max(0, ((zoom - 1) * viewportW) / 2);
  const maxY = Math.max(0, ((zoom - 1) * viewportH) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y)),
  };
}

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
  onOpenFinder,
  onOpenAbout,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
}) => {
  const { lang, setLang, t } = useI18n();
  const devicesHref = lang === 'ja' ? '/jp/devices' : '/en/devices';
  const finderHref = lang === 'ja' ? '/jp/finder' : '/en/finder';
  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const contactHref = lang === 'ja' ? '/jp/contact' : '/en/contact';
  const termsHref = lang === 'ja' ? '/jp/terms' : '/en/terms';
  const privacyHref = lang === 'ja' ? '/jp/privacy' : '/en/privacy';

  const handleAboutLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenAbout) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenAbout();
    },
    [onOpenAbout]
  );
  const handleContactLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenContact) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenContact();
    },
    [onOpenContact]
  );
  const handleTermsLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenTerms) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenTerms();
    },
    [onOpenTerms]
  );
  const handlePrivacyLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenPrivacy) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenPrivacy();
    },
    [onOpenPrivacy]
  );
  const handleDevicesClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenDevices();
    },
    [onOpenDevices]
  );
  const handleFinderClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenFinder) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenFinder();
    },
    [onOpenFinder]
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
  const [liveDeviceCount, setLiveDeviceCount] = useState<number | null>(null);
  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(true);
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});
  const [dragOffsetPx, setDragOffsetPx] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);
  const [lightboxDragOffsetPx, setLightboxDragOffsetPx] = useState<number>(0);
  const [isLightboxDragging, setIsLightboxDragging] = useState<boolean>(false);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1);
  const [lightboxPan, setLightboxPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isLightboxPanning, setIsLightboxPanning] = useState<boolean>(false);
  const { items: announcements } = useAnnouncements();
  const mountedRef = useRef<boolean>(true);
  const carouselViewportRef = useRef<HTMLDivElement | null>(null);
  const lightboxViewportRef = useRef<HTMLDivElement | null>(null);
  const inlineVideoRef = useRef<HTMLVideoElement | null>(null);
  const lightboxVideoRef = useRef<HTMLVideoElement | null>(null);
  const pendingLightboxVideoTimeRef = useRef<number | null>(null);
  const enteredNativeFullscreenRef = useRef<boolean>(false);
  const lightboxZoomRef = useRef<number>(1);
  lightboxZoomRef.current = lightboxZoom;
  const lightboxPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  lightboxPanRef.current = lightboxPan;
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
    axisLocked: 'none' | 'x' | 'y';
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDx: 0,
    axisLocked: 'none',
  });
  const lightboxDragRef = useRef<{
    active: boolean;
    mode: 'swipe' | 'pan';
    pointerId: number | null;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startTime: number;
    lastDx: number;
    axisLocked: 'none' | 'x' | 'y';
  }>({
    active: false,
    mode: 'swipe',
    pointerId: null,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
    startTime: 0,
    lastDx: 0,
    axisLocked: 'none',
  });
  const wheelStateRef = useRef<{
    lastNavAt: number;
    accum: number;
    lastEventAt: number;
  }>({
    lastNavAt: 0,
    accum: 0,
    lastEventAt: 0,
  });

  const slideCount = SCREENSHOT_SLIDES.length;

  const resetLightboxTransform = useCallback(() => {
    setLightboxZoom(1);
    setLightboxPan({ x: 0, y: 0 });
    setIsLightboxPanning(false);
    setIsLightboxDragging(false);
    setLightboxDragOffsetPx(0);
  }, []);

  const goToSlide = useCallback(
    (index: number) => {
      setActiveSlide(((index % slideCount) + slideCount) % slideCount);
    },
    [slideCount]
  );

  const goNextSlide = useCallback(() => {
    setActiveSlide((prev) => (prev + 1) % slideCount);
  }, [slideCount]);

  const goPrevSlide = useCallback(() => {
    setActiveSlide((prev) => (prev - 1 + slideCount) % slideCount);
  }, [slideCount]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (enteredNativeFullscreenRef.current && document.fullscreenElement) {
        enteredNativeFullscreenRef.current = false;
        try {
          const result = document.exitFullscreen?.();
          if (result && typeof result.catch === 'function') {
            result.catch(() => {});
          }
        } catch {
          // Ignore unmount exit errors
        }
      }
    };
  }, []);

  // Horizontal wheel / trackpad swipe support (never blocks normal vertical scrolling)
  useEffect(() => {
    const el = carouselViewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      let horizontalDelta = 0;

      if (e.shiftKey && absY > 0) {
        horizontalDelta = e.deltaY;
      } else if (absX > absY && absX > 4) {
        horizontalDelta = e.deltaX;
      } else {
        return;
      }

      e.preventDefault();

      const now = performance.now();
      const wheelState = wheelStateRef.current;
      if (now - wheelState.lastEventAt > 240) {
        wheelState.accum = 0;
      }
      wheelState.lastEventAt = now;

      if (now - wheelState.lastNavAt < WHEEL_COOLDOWN_MS) {
        return;
      }

      wheelState.accum += horizontalDelta;
      if (Math.abs(wheelState.accum) >= WHEEL_DELTA_THRESHOLD) {
        const direction = wheelState.accum > 0 ? 1 : -1;
        wheelState.accum = 0;
        wheelState.lastNavAt = now;
        if (direction > 0) {
          goNextSlide();
        } else {
          goPrevSlide();
        }
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [goNextSlide, goPrevSlide]);

  const handleCarouselPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;

    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      lastDx: 0,
      axisLocked: 'none',
    };
  }, []);

  const handleCarouselPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.axisLocked === 'none') {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        drag.axisLocked = 'x';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic events
        }
        setIsDragging(true);
      } else {
        drag.axisLocked = 'y';
        drag.active = false;
        return;
      }
    }

    if (drag.axisLocked === 'x') {
      drag.lastDx = dx;
      setDragOffsetPx(dx);
    }
  }, []);

  const finishCarouselDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;

      const wasHorizontal = drag.axisLocked === 'x';
      const dx = drag.lastDx;
      const elapsed = performance.now() - drag.startTime;

      dragStateRef.current = {
        active: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        startTime: 0,
        lastDx: 0,
        axisLocked: 'none',
      };

      if (wasHorizontal) {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors
        }
        setIsDragging(false);
        setDragOffsetPx(0);

        const viewportWidth = carouselViewportRef.current?.clientWidth || 640;
        const distanceThreshold = Math.min(64, viewportWidth * 0.14);
        const isQuickFlick = Math.abs(dx) >= 28 && elapsed < 220;

        if (Math.abs(dx) >= distanceThreshold || isQuickFlick) {
          if (dx < 0) {
            goNextSlide();
          } else {
            goPrevSlide();
          }
        }
      }
    },
    [goNextSlide, goPrevSlide]
  );

  const handleCarouselKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevSlide();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextSlide();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToSlide(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToSlide(slideCount - 1);
      }
    },
    [goNextSlide, goPrevSlide, goToSlide, slideCount]
  );

  const applyLightboxZoom = useCallback(
    (nextZoomRaw: number, focalOffset?: { x: number; y: number }) => {
      const nextZoom = clampZoom(nextZoomRaw);
      const vw = lightboxViewportRef.current?.clientWidth || window.innerWidth || 1280;
      const vh = lightboxViewportRef.current?.clientHeight || window.innerHeight || 720;

      setLightboxZoom(nextZoom);
      if (nextZoom <= 1) {
        setLightboxPan({ x: 0, y: 0 });
        return;
      }

      setLightboxPan((prev) => {
        if (focalOffset) {
          return clampPanOffset(focalOffset.x, focalOffset.y, nextZoom, vw, vh);
        }
        return clampPanOffset(prev.x, prev.y, nextZoom, vw, vh);
      });
    },
    []
  );

  const handleZoomStep = useCallback(
    (direction: 1 | -1) => {
      const current = lightboxZoomRef.current;
      const snapped =
        direction > 0
          ? Math.floor((current + 0.001) / ZOOM_STEP) * ZOOM_STEP + ZOOM_STEP
          : Math.ceil((current - 0.001) / ZOOM_STEP) * ZOOM_STEP - ZOOM_STEP;
      applyLightboxZoom(snapped);
    },
    [applyLightboxZoom]
  );

  const openLightbox = useCallback(() => {
    resetLightboxTransform();
    if (inlineVideoRef.current && Number.isFinite(inlineVideoRef.current.currentTime)) {
      pendingLightboxVideoTimeRef.current = inlineVideoRef.current.currentTime;
    }
    setIsLightboxOpen(true);

    try {
      const el = document.documentElement;
      if (el && typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
        const result = el.requestFullscreen();
        if (result && typeof result.then === 'function') {
          result
            .then(() => {
              if (mountedRef.current) {
                enteredNativeFullscreenRef.current = true;
              }
            })
            .catch(() => {
              enteredNativeFullscreenRef.current = false;
            });
        }
      }
    } catch {
      enteredNativeFullscreenRef.current = false;
    }
  }, [resetLightboxTransform]);

  const closeLightbox = useCallback(() => {
    if (
      lightboxVideoRef.current &&
      inlineVideoRef.current &&
      Number.isFinite(lightboxVideoRef.current.currentTime)
    ) {
      try {
        inlineVideoRef.current.currentTime = lightboxVideoRef.current.currentTime;
      } catch {
        // Ignore seek errors before metadata is loaded
      }
    }
    setIsLightboxOpen(false);
    resetLightboxTransform();
    enteredNativeFullscreenRef.current = false;

    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        const result = document.exitFullscreen();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  }, [resetLightboxTransform]);

  const toggleVideoPlayback = useCallback(() => {
    setIsVideoPlaying((prev) => !prev);
  }, []);

  // Reset zoom and pan whenever active slide changes; auto-resume video when returning to video slide
  useEffect(() => {
    resetLightboxTransform();
    if (SCREENSHOT_SLIDES[activeSlide].type === 'video') {
      setIsVideoPlaying(true);
    }
  }, [activeSlide, resetLightboxTransform]);

  // Synchronize inline & lightbox preview video playback with active slide, play state, and language
  useEffect(() => {
    const isVideoActive = SCREENSHOT_SLIDES[activeSlide].type === 'video';
    const inlineEl = inlineVideoRef.current;
    const lightboxEl = lightboxVideoRef.current;

    const syncElement = (el: HTMLVideoElement | null, shouldPlay: boolean) => {
      if (!el) return;
      if (shouldPlay) {
        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Autoplay may be blocked by browser policy
          });
        }
      } else {
        el.pause();
      }
    };

    syncElement(inlineEl, isVideoActive && !isLightboxOpen && isVideoPlaying);
    syncElement(lightboxEl, isVideoActive && isLightboxOpen && isVideoPlaying);
  }, [activeSlide, isLightboxOpen, isVideoPlaying, lang]);

  // Spacebar play/pause toggle whenever the preview video slide is active (inline or lightbox)
  useEffect(() => {
    if (SCREENSHOT_SLIDES[activeSlide].type !== 'video') return;

    const handleSpaceKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
        if (target.closest('button, a[href], [role="button"]')) {
          return;
        }
      }

      e.preventDefault();
      setIsVideoPlaying((prev) => !prev);
    };

    window.addEventListener('keydown', handleSpaceKeyDown);
    return () => window.removeEventListener('keydown', handleSpaceKeyDown);
  }, [activeSlide]);

  // Close lightbox automatically if user exits native browser fullscreen via Escape
  useEffect(() => {
    if (!isLightboxOpen) return;

    const handleFullscreenChange = () => {
      if (enteredNativeFullscreenRef.current && !document.fullscreenElement) {
        enteredNativeFullscreenRef.current = false;
        setIsLightboxOpen(false);
        resetLightboxTransform();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [isLightboxOpen, resetLightboxTransform]);

  // Lock background page scroll & handle keyboard controls while fullscreen lightbox is open
  useEffect(() => {
    if (!isLightboxOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevSlide();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextSlide();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToSlide(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToSlide(slideCount - 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomStep(1);
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomStep(-1);
      } else if (e.key === '0') {
        e.preventDefault();
        resetLightboxTransform();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [
    isLightboxOpen,
    closeLightbox,
    goNextSlide,
    goPrevSlide,
    goToSlide,
    slideCount,
    handleZoomStep,
    resetLightboxTransform,
  ]);

  // Mouse wheel zoom (vertical) & horizontal swipe slide change (when zoom === 1) inside fullscreen lightbox
  useEffect(() => {
    if (!isLightboxOpen) return;
    const el = lightboxViewportRef.current;
    if (!el) return;

    const handleLightboxWheel = (e: WheelEvent) => {
      e.preventDefault();

      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      const currentZoom = lightboxZoomRef.current;

      // Shift+wheel or dominant horizontal gesture
      if (e.shiftKey || (absX > absY && absX > 4)) {
        const horizontalDelta = e.shiftKey ? e.deltaY : e.deltaX;
        if (currentZoom > 1) {
          const vw = el.clientWidth || window.innerWidth || 1280;
          const vh = el.clientHeight || window.innerHeight || 720;
          setLightboxPan((prev) =>
            clampPanOffset(prev.x - horizontalDelta, prev.y, currentZoom, vw, vh)
          );
          return;
        }

        const now = performance.now();
        const wheelState = wheelStateRef.current;
        if (now - wheelState.lastEventAt > 240) {
          wheelState.accum = 0;
        }
        wheelState.lastEventAt = now;

        if (now - wheelState.lastNavAt < WHEEL_COOLDOWN_MS) {
          return;
        }

        wheelState.accum += horizontalDelta;
        if (Math.abs(wheelState.accum) >= WHEEL_DELTA_THRESHOLD) {
          const direction = wheelState.accum > 0 ? 1 : -1;
          wheelState.accum = 0;
          wheelState.lastNavAt = now;
          if (direction > 0) {
            goNextSlide();
          } else {
            goPrevSlide();
          }
        }
        return;
      }

      // Vertical wheel smoothly zooms in / out
      if (absY > 0) {
        const deltaZoom =
          absY >= 50
            ? e.deltaY < 0
              ? ZOOM_STEP
              : -ZOOM_STEP
            : Math.max(-ZOOM_STEP, Math.min(ZOOM_STEP, -e.deltaY * 0.004));
        applyLightboxZoom(currentZoom + deltaZoom);
      }
    };

    el.addEventListener('wheel', handleLightboxWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleLightboxWheel);
  }, [isLightboxOpen, goNextSlide, goPrevSlide, applyLightboxZoom]);

  const handleLightboxPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;

    const isZoomed = lightboxZoomRef.current > 1;
    lightboxDragRef.current = {
      active: true,
      mode: isZoomed ? 'pan' : 'swipe',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: lightboxPanRef.current.x,
      startPanY: lightboxPanRef.current.y,
      startTime: performance.now(),
      lastDx: 0,
      axisLocked: 'none',
    };

    if (isZoomed) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
      setIsLightboxPanning(true);
    }
  }, []);

  const handleLightboxPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = lightboxDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.mode === 'pan') {
      const vw = lightboxViewportRef.current?.clientWidth || window.innerWidth || 1280;
      const vh = lightboxViewportRef.current?.clientHeight || window.innerHeight || 720;
      setLightboxPan(
        clampPanOffset(drag.startPanX + dx, drag.startPanY + dy, lightboxZoomRef.current, vw, vh)
      );
      return;
    }

    if (drag.axisLocked === 'none') {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        drag.axisLocked = 'x';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors
        }
        setIsLightboxDragging(true);
      } else {
        drag.axisLocked = 'y';
        drag.active = false;
        return;
      }
    }

    if (drag.axisLocked === 'x') {
      drag.lastDx = dx;
      setLightboxDragOffsetPx(dx);
    }
  }, []);

  const finishLightboxDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = lightboxDragRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;

      const mode = drag.mode;
      const wasHorizontal = drag.axisLocked === 'x';
      const dx = drag.lastDx;
      const elapsed = performance.now() - drag.startTime;

      lightboxDragRef.current = {
        active: false,
        mode: 'swipe',
        pointerId: null,
        startX: 0,
        startY: 0,
        startPanX: 0,
        startPanY: 0,
        startTime: 0,
        lastDx: 0,
        axisLocked: 'none',
      };

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      if (mode === 'pan') {
        setIsLightboxPanning(false);
        return;
      }

      if (wasHorizontal) {
        setIsLightboxDragging(false);
        setLightboxDragOffsetPx(0);

        const viewportWidth = lightboxViewportRef.current?.clientWidth || window.innerWidth || 960;
        const distanceThreshold = Math.min(72, viewportWidth * 0.12);
        const isQuickFlick = Math.abs(dx) >= 28 && elapsed < 220;

        if (Math.abs(dx) >= distanceThreshold || isQuickFlick) {
          if (dx < 0) {
            goNextSlide();
          } else {
            goPrevSlide();
          }
        }
      }
    },
    [goNextSlide, goPrevSlide]
  );

  const handleLightboxDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement | null)?.closest('button')) return;

      if (lightboxZoomRef.current > 1) {
        applyLightboxZoom(1);
        return;
      }

      const rect = lightboxViewportRef.current?.getBoundingClientRect();
      if (rect) {
        const offsetX = rect.width / 2 - (e.clientX - rect.left);
        const offsetY = rect.height / 2 - (e.clientY - rect.top);
        applyLightboxZoom(2, { x: offsetX, y: offsetY });
      } else {
        applyLightboxZoom(2);
      }
    },
    [applyLightboxZoom]
  );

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

  // Fetch live supported model count for MOUSE FINDER section (never hardcoded)
  useEffect(() => {
    const controller = new AbortController();
    const fetchDeviceCount = async () => {
      try {
        const res = await fetch('/api/devices', {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const json: unknown = await res.json();
        if (!json || typeof json !== 'object') return;
        const devicesArr = (json as { devices?: unknown }).devices;
        if (!Array.isArray(devicesArr)) return;
        const expandedCount = devicesArr.reduce<number>((sum, item) => {
          if (!item || typeof item !== 'object') return sum;
          const editions = (item as { editions?: unknown }).editions;
          if (Array.isArray(editions) && editions.length > 0) {
            return sum + editions.length;
          }
          return sum + 1;
        }, 0);
        if (expandedCount > 0 && mountedRef.current) {
          setLiveDeviceCount(expandedCount);
        }
      } catch {
        // Gracefully fall back to generic label
      }
    };
    void fetchDeviceCount();
    return () => controller.abort();
  }, []);

  const getSlideLabel = useCallback(
    (slide: LandingSlide): string => {
      if ('labelKey' in slide) {
        return slide.labelKey === 'preview'
          ? t.webLanding.carouselSlidePreview
          : t.webLanding.carouselSlideCollection;
      }
      return t.header.tabs[slide.tabKey];
    },
    [t]
  );

  const currentSlide = SCREENSHOT_SLIDES[activeSlide];
  const currentSlideLabel = getSlideLabel(currentSlide);
  const isVideoSlideActive = currentSlide.type === 'video';

  return (
    <div
      data-testid="web-landing-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <main className="flex-1 w-full">
        {/* Hero Section */}
        <section className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pt-8 sm:pt-10 lg:pt-12 pb-16 lg:pb-20">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            {/* Top-Right Navigation Row: Supported Devices, MOUSE FINDER Flagship Link & Language Switch */}
            <div className="flex items-center justify-end gap-5 sm:gap-7">
              <a
                href={devicesHref}
                data-testid="landing-nav-devices"
                onClick={handleDevicesClick}
                className="text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {t.webLanding.navDevices}
              </a>

              <a
                href={finderHref}
                data-testid="landing-nav-finder"
                onClick={handleFinderClick}
                className="group inline-flex items-center gap-1.5 pb-0.5 border-b border-[#FF5500]/65 hover:border-[#FF5500] text-xs sm:text-[13px] font-semibold tracking-[0.04em] text-[#FF5500] hover:text-[#ff7029] transition-[color,border-color] duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#ff7029]"
              >
                <Crosshair
                  className="w-3.5 h-3.5 shrink-0 transition-transform duration-150 group-hover:rotate-45"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>{t.webLanding.navFinder}</span>
              </a>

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

            <div className="max-w-[920px]">
              <h1 className="mt-5 sm:mt-6">
                <BrandLockup size="hero" />
              </h1>

              <p className="mt-5 text-sm sm:text-base text-[#A1A1AA] leading-relaxed whitespace-pre-line">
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
              className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium tabular-nums text-[#A1A1AA]"
            >
              <span className="font-semibold text-[#E4E4E7]">{releaseMeta.version}</span>
              {releaseMeta.sizeText && (
                <>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span>{releaseMeta.sizeText}</span>
                </>
              )}
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span>{t.webLanding.metaOs}</span>
            </div>
            </div>
          </motion.div>

          {/* Language-Synced 7-Slide App Preview Carousel */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.06, ease: EASE_OUT_EXPO }}
            className="mt-12"
          >
            {/* Clean Borderless Row Directly Above Preview Frame */}
            <div className="mb-2.5 flex items-center justify-between gap-3 select-none">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-1.5 h-1.5 bg-[#FF5500] shrink-0" aria-hidden="true" />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={`${lang}-${currentSlide.id}`}
                    data-testid="landing-carousel-slide-label"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                    className="text-xs sm:text-[13px] font-medium text-[#E4E4E7] truncate"
                  >
                    {currentSlideLabel}
                  </motion.span>
                </AnimatePresence>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {isVideoSlideActive && (
                  <>
                    <button
                      type="button"
                      data-testid="landing-carousel-video-toggle"
                      title={
                        isVideoPlaying
                          ? t.webLanding.carouselVideoPauseAria
                          : t.webLanding.carouselVideoPlayAria
                      }
                      aria-label={
                        isVideoPlaying
                          ? t.webLanding.carouselVideoPauseAria
                          : t.webLanding.carouselVideoPlayAria
                      }
                      aria-pressed={!isVideoPlaying}
                      onClick={(e) => {
                        toggleVideoPlayback();
                        e.currentTarget.blur();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-[color,transform] duration-150 active:scale-[0.96] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      {isVideoPlaying ? (
                        <Pause className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                      )}
                      <span>
                        {isVideoPlaying
                          ? t.webLanding.carouselVideoPause
                          : t.webLanding.carouselVideoPlay}
                      </span>
                    </button>

                    <span className="w-px h-3.5 bg-white/[0.12] shrink-0" aria-hidden="true" />
                  </>
                )}

                <div
                  data-testid="landing-carousel-counter"
                  className="text-xs font-semibold tabular-nums text-[#A1A1AA] whitespace-nowrap shrink-0"
                >
                  <span className="text-[#F4F4F6]">{activeSlide + 1}</span>
                  <span> / {slideCount}</span>
                </div>

                <span className="w-px h-3.5 bg-white/[0.12] shrink-0" aria-hidden="true" />

                <button
                  type="button"
                  data-testid="landing-carousel-fullscreen-btn"
                  title={t.webLanding.carouselFullscreenOpen}
                  aria-label={t.webLanding.carouselFullscreenOpen}
                  onClick={openLightbox}
                  className="w-6 h-6 flex items-center justify-center text-[#A1A1AA] hover:text-[#FF5500] transition-[color,transform] duration-150 active:scale-[0.94] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M10 2.5H13.5V6M13.5 2.5L9.5 6.5M6 13.5H2.5V10M2.5 13.5L6.5 9.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* Carousel Frame */}
            <div
              role="region"
              aria-roledescription="carousel"
              aria-label={t.webLanding.carouselAria}
              tabIndex={0}
              data-testid="landing-screenshot-carousel"
              onKeyDown={handleCarouselKeyDown}
              className="border border-white/[0.1] bg-[#18181B] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
            >
              {/* Interactive Slide Viewport (Mouse Drag / Touch Swipe / Horizontal Wheel / Edge Arrows) */}
              <div
                ref={carouselViewportRef}
                data-testid="landing-carousel-viewport"
                onPointerDown={handleCarouselPointerDown}
                onPointerMove={handleCarouselPointerMove}
                onPointerUp={finishCarouselDrag}
                onPointerCancel={finishCarouselDrag}
                className="relative w-full bg-[#111113] overflow-hidden touch-pan-y select-none cursor-grab active:cursor-grabbing"
              >
                <div
                  style={{
                    transform: `translate3d(${dragOffsetPx}px, 0, 0)`,
                    transition: isDragging
                      ? 'none'
                      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="w-full will-change-transform"
                >
                  <motion.div
                    className="flex w-full will-change-transform"
                    animate={{ x: `${-activeSlide * 100}%` }}
                    transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  >
                    {SCREENSHOT_SLIDES.map((slide) => {
                      const slideKey = `${lang}:${slide.id}`;
                      const slideLabel = getSlideLabel(slide);
                      const slideSrc = getSlideSrc(lang, slide);
                      const isFailed = Boolean(failedSlides[slideKey]);

                      return (
                        <div
                          key={slide.id}
                          data-testid={`landing-carousel-slide-${slide.id}`}
                          aria-hidden={SCREENSHOT_SLIDES[activeSlide].id !== slide.id}
                          className="w-full shrink-0 bg-[#111113]"
                        >
                          {!isFailed ? (
                            slide.type === 'video' ? (
                              <video
                                key={slideSrc}
                                ref={inlineVideoRef}
                                src={slideSrc}
                                muted
                                loop
                                playsInline
                                autoPlay={isVideoSlideActive && !isLightboxOpen && isVideoPlaying}
                                preload="auto"
                                aria-label={`${t.webLanding.screenshotAlt} — ${slideLabel}`}
                                onError={() =>
                                  setFailedSlides((prev) =>
                                    prev[slideKey] ? prev : { ...prev, [slideKey]: true }
                                  )
                                }
                                className="w-full h-auto block object-cover pointer-events-none select-none"
                              />
                            ) : (
                              <img
                                key={slideSrc}
                                src={slideSrc}
                                alt={`${t.webLanding.screenshotAlt} — ${slideLabel}`}
                                draggable={false}
                                onError={() =>
                                  setFailedSlides((prev) =>
                                    prev[slideKey] ? prev : { ...prev, [slideKey]: true }
                                  )
                                }
                                className="w-full h-auto block object-cover pointer-events-none select-none"
                              />
                            )
                          ) : (
                            <div
                              data-testid={`landing-screenshot-fallback-${slide.id}`}
                              aria-label={`${t.webLanding.screenshotAlt} — ${slideLabel}`}
                              className="w-full aspect-[16/10] bg-[#111113] flex flex-col items-center justify-center gap-2 px-6 text-center select-none"
                            >
                              <span className="text-xs font-semibold tracking-[0.14em] text-[#A1A1AA] uppercase tabular-nums">
                                MOUSE DECK · {releaseMeta.version}
                              </span>
                              <span className="text-sm font-medium text-[#D4D4D8]">
                                {slideLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </motion.div>
                </div>

                {/* Left Edge Arrow */}
                <button
                  type="button"
                  data-testid="landing-carousel-prev"
                  aria-label={t.webLanding.carouselPrevAria}
                  onClick={goPrevSlide}
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#111113]/85 border border-white/[0.14] text-[#D4D4D8] hover:border-[#FF5500] hover:text-[#FF5500] hover:bg-[#111113] transition-[border-color,color,background-color,transform] duration-150 active:scale-[0.95] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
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
                      d="M10 3.5L5.5 8L10 12.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>

                {/* Right Edge Arrow */}
                <button
                  type="button"
                  data-testid="landing-carousel-next"
                  aria-label={t.webLanding.carouselNextAria}
                  onClick={goNextSlide}
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-[#111113]/85 border border-white/[0.14] text-[#D4D4D8] hover:border-[#FF5500] hover:text-[#FF5500] hover:bg-[#111113] transition-[border-color,color,background-color,transform] duration-150 active:scale-[0.95] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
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
                      d="M6 3.5L10.5 8L6 12.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>
              </div>

              {/* Bottom Dot Indicators */}
              <div className="h-10 px-4 border-t border-white/[0.08] bg-[#141417] flex items-center justify-center gap-1.5">
                {SCREENSHOT_SLIDES.map((slide, idx) => {
                  const isActive = idx === activeSlide;
                  const slideLabel = getSlideLabel(slide);
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      data-testid={`landing-carousel-dot-${idx}`}
                      aria-label={t.webLanding.carouselDotAria(idx + 1, slideCount, slideLabel)}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => goToSlide(idx)}
                      className="group py-2 px-1 flex items-center justify-center cursor-pointer focus-visible:outline-none"
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-[width,background-color] duration-200 ${
                          isActive
                            ? 'w-6 bg-[#FF5500]'
                            : 'w-1.5 bg-white/25 group-hover:bg-white/50 group-focus-visible:bg-white/75'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </section>

        {/* Announcements / News Section (auto-hides when 0 items) */}
        <WebAnnouncementsSection items={announcements} />

        {/* Flagship MOUSE FINDER Showcase Section */}
        <section
          data-testid="landing-mouse-finder-section"
          className="w-full border-t border-white/[0.08] bg-[#131316]"
        >
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-16 lg:py-20">
            <div className="border border-white/[0.1] bg-[#111113] overflow-hidden">
              <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                {/* Left Column: Value Proposition + 3 Highlights + Primary CTA */}
                <div className="lg:col-span-7 p-7 sm:p-9 lg:p-11 flex flex-col justify-between gap-8">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 tracking-[0.14em] text-[#FF5500]">
                        <Crosshair className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>{t.webLanding.finderSection.kicker}</span>
                      </span>
                      <span className="text-white/25" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium tabular-nums text-[#A1A1AA]">
                        {liveDeviceCount !== null
                          ? t.webLanding.finderSection.dynamicCountLabel(liveDeviceCount)
                          : t.webLanding.finderSection.fallbackCountLabel}
                      </span>
                    </div>

                    <h2 className="mt-4 text-2xl sm:text-3xl font-bold tracking-[-0.025em] leading-[1.2] text-[#F4F4F6] [text-wrap:balance]">
                      {t.webLanding.finderSection.title}
                    </h2>

                    <p className="mt-4 text-sm sm:text-[15px] text-[#A1A1AA] leading-relaxed max-w-[60ch]">
                      {t.webLanding.finderSection.body}
                    </p>

                    {/* 3 Clean Editorial Highlights */}
                    <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-white/[0.08]">
                      {t.webLanding.finderSection.highlights.map((item) => (
                        <div key={item.num} className="space-y-1.5">
                          <div className="text-xs font-semibold tabular-nums text-[#FF5500]">
                            {item.num}
                          </div>
                          <h3 className="text-sm font-semibold text-[#F4F4F6] leading-snug">
                            {item.title}
                          </h3>
                          <p className="text-xs text-[#A1A1AA] leading-relaxed">
                            {item.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    <a
                      href={finderHref}
                      data-testid="landing-finder-cta"
                      onClick={handleFinderClick}
                      className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm sm:text-base font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.97] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
                    >
                      <span>{t.webLanding.finderSection.ctaPrimary}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    </a>

                    <a
                      href={devicesHref}
                      data-testid="landing-finder-devices-link"
                      onClick={handleDevicesClick}
                      className="inline-flex items-center gap-1.5 px-2 py-2 text-xs sm:text-sm font-medium text-[#D4D4D8] hover:text-[#FF5500] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      <span>{t.webLanding.finderSection.ctaDevices}</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  </div>
                </div>

                {/* Right Column: Precision Real-Scale 3.2 px/mm Overlay Visual */}
                <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#0D0D10] p-7 sm:p-9 flex flex-col justify-between gap-5">
                  <div className="flex items-center justify-between gap-3 text-xs font-medium text-[#A1A1AA]">
                    <span className="font-semibold text-[#E4E4E7]">
                      {t.webLanding.finderSection.scaleBadge}
                    </span>
                    <span className="font-semibold tabular-nums text-[#FF5500]">
                      1 mm = 3.2 px
                    </span>
                  </div>

                  <div className="relative flex-1 min-h-[240px] flex items-center justify-center py-4">
                    <svg
                      viewBox="0 0 360 260"
                      className="w-full max-w-[340px] h-auto select-none"
                      fill="none"
                      aria-hidden="true"
                    >
                      {/* Precision 10mm Measurement Grid */}
                      <defs>
                        <pattern id="finder-grid-10mm" width="24" height="24" patternUnits="userSpaceOnUse">
                          <path
                            d="M 24 0 L 0 0 0 24"
                            stroke="rgba(255,255,255,0.055)"
                            strokeWidth="1"
                          />
                        </pattern>
                      </defs>
                      <rect x="0" y="0" width="360" height="260" fill="url(#finder-grid-10mm)" />

                      {/* Center Crosshair Axes */}
                      <line x1="180" y1="12" x2="180" y2="248" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 4" />
                      <line x1="36" y1="130" x2="324" y2="130" stroke="rgba(255,85,0,0.38)" strokeDasharray="4 4" />

                      {/* Model B Silhouette (Slightly wider/longer symmetrical contour in Cyan) */}
                      <path
                        d="M180 28 C214 28 232 48 234 86 C235 110 227 124 227 146 C227 188 214 232 180 232 C146 232 133 188 133 146 C133 124 125 110 126 86 C128 48 146 28 180 28 Z"
                        fill="rgba(56,189,248,0.08)"
                        stroke="#38BDF8"
                        strokeWidth="1.6"
                        strokeOpacity="0.82"
                      />

                      {/* Model A Silhouette (Compact agile contour in Signature Orange) */}
                      <path
                        d="M180 38 C209 38 225 56 226 90 C227 110 220 122 220 142 C220 180 209 222 180 222 C151 222 140 180 140 142 C140 122 133 110 134 90 C135 56 151 38 180 38 Z"
                        fill="rgba(255,85,0,0.12)"
                        stroke="#FF5500"
                        strokeWidth="2"
                      />
                      {/* Scroll wheel indicator */}
                      <rect x="176.5" y="60" width="7" height="22" rx="3.5" stroke="#FF5500" strokeWidth="1.4" fill="rgba(255,85,0,0.2)" />

                      {/* Dimension Callout Lines (Length & Width) */}
                      <path d="M256 38 V222 M251 38 H261 M251 222 H261" stroke="rgba(244,244,246,0.45)" strokeWidth="1" />
                      <path d="M134 244 H226 M134 239 V249 M226 239 V249" stroke="rgba(244,244,246,0.45)" strokeWidth="1" />
                    </svg>
                  </div>

                  {/* Unboxed Tabular Legend */}
                  <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="inline-flex items-center gap-2 font-semibold text-[#F4F4F6]">
                        <span className="w-2.5 h-0.5 bg-[#FF5500]" aria-hidden="true" />
                        <span>Model A · 119 × 61 × 38 mm</span>
                      </span>
                      <span className="inline-flex items-center gap-2 font-semibold text-[#38BDF8]">
                        <span className="w-2.5 h-0.5 bg-[#38BDF8]" aria-hidden="true" />
                        <span>Model B · 125 × 64 × 40 mm</span>
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      {t.webLanding.finderSection.visualCaption}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Features Matrix (Balanced 2x2 Hairline Grid, Zero Nested Cards) */}
        <section className="w-full border-t border-white/[0.08]">
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-16 lg:py-20">
            <div className="mb-10">
              <div className="text-xs font-semibold tracking-[0.14em] text-[#FF5500] uppercase">
                {t.webLanding.featuresSectionKicker}
              </div>
              <h2 className="mt-2.5 text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                {t.webLanding.featuresSectionTitle}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-white/[0.08] border border-white/[0.08]">
              {t.webLanding.features.map((feat) => (
                <div
                  key={feat.id}
                  className="bg-[#111113] p-6 lg:p-7 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#FF5500] shrink-0">
                        <FeatureIcon id={feat.id} />
                      </span>
                      <span className="text-xs font-medium tracking-[0.08em] text-[#A1A1AA] uppercase">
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
              ))}
            </div>
          </div>
        </section>

        {/* Quiet First-Launch Note (Windows Defender SmartScreen) */}
        <section className="w-full">
          <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 pb-10">
            <p
              data-testid="landing-smartscreen-note"
              className="flex items-start sm:items-center gap-2 text-xs text-[#71717A] leading-relaxed"
            >
              <ShieldAlert
                className="w-3.5 h-3.5 mt-0.5 sm:mt-0 text-[#71717A] shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t.webLanding.smartScreenNote}</span>
            </p>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full max-w-[1360px] mx-auto px-6 lg:px-10 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <p className="text-xs text-[#8E8E96] max-w-[52ch] leading-relaxed">
            {t.webLanding.footerAbout}
          </p>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <a
              href={aboutHref}
              data-testid="landing-footer-about-link"
              aria-label={t.webLanding.footerAboutLinkAria}
              onClick={handleAboutLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerAboutLinkLabel}
            </a>

            <a
              href={contactHref}
              data-testid="landing-footer-contact-link"
              onClick={handleContactLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerContact}
            </a>

            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="landing-footer-discord-link"
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerDiscord}
            </a>

            <a
              href={termsHref}
              data-testid="landing-footer-terms-link"
              onClick={handleTermsLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerTerms}
            </a>

            <a
              href={privacyHref}
              data-testid="landing-footer-privacy-link"
              onClick={handlePrivacyLinkClick}
              className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {t.webLanding.footerPrivacy}
            </a>
          </div>
        </div>
      </footer>

      {/* True Fullscreen Screenshot Lightbox Overlay */}
      <AnimatePresence>
        {isLightboxOpen && (
          <motion.div
            key="landing-screenshot-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={t.webLanding.carouselFullscreenDialogAria}
            data-testid="landing-screenshot-lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="fixed inset-0 z-50 w-screen h-screen bg-[#09090B] overflow-hidden select-none"
          >
            {/* Edge-to-Edge Fullscreen Image Viewport */}
            <motion.div
              ref={lightboxViewportRef}
              data-testid="landing-lightbox-viewport"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onPointerDown={handleLightboxPointerDown}
              onPointerMove={handleLightboxPointerMove}
              onPointerUp={finishLightboxDrag}
              onPointerCancel={finishLightboxDrag}
              onDoubleClick={handleLightboxDoubleClick}
              className="fixed inset-0 w-screen h-screen overflow-hidden touch-none cursor-grab active:cursor-grabbing"
            >
              <div
                style={{
                  transform: `translate3d(${lightboxDragOffsetPx}px, 0, 0)`,
                  transition: isLightboxDragging
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="w-full h-full will-change-transform"
              >
                <motion.div
                  className="flex w-full h-full will-change-transform"
                  animate={{ x: `${-activeSlide * 100}%` }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                >
                  {SCREENSHOT_SLIDES.map((slide, idx) => {
                    const slideKey = `${lang}:${slide.id}`;
                    const slideLabel = getSlideLabel(slide);
                    const slideSrc = getSlideSrc(lang, slide);
                    const isFailed = Boolean(failedSlides[slideKey]);
                    const isCurrent = idx === activeSlide;

                    return (
                      <div
                        key={`lb-slide-${slide.id}`}
                        className="w-screen h-screen shrink-0 flex items-center justify-center overflow-hidden"
                      >
                        <div
                          style={
                            isCurrent
                              ? {
                                  transform: `translate3d(${lightboxPan.x}px, ${lightboxPan.y}px, 0) scale(${lightboxZoom})`,
                                  transition: isLightboxPanning
                                    ? 'none'
                                    : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                                }
                              : undefined
                          }
                          className="w-full h-full flex items-center justify-center will-change-transform"
                        >
                          {!isFailed ? (
                            slide.type === 'video' ? (
                              <video
                                key={`lb-video-${slideSrc}`}
                                ref={lightboxVideoRef}
                                src={slideSrc}
                                muted
                                loop
                                playsInline
                                autoPlay={isVideoSlideActive && isLightboxOpen && isVideoPlaying}
                                preload="auto"
                                aria-label={`${t.webLanding.screenshotAlt} — ${slideLabel}`}
                                onLoadedMetadata={(e) => {
                                  if (pendingLightboxVideoTimeRef.current !== null) {
                                    try {
                                      e.currentTarget.currentTime =
                                        pendingLightboxVideoTimeRef.current;
                                    } catch {
                                      // Ignore seek errors
                                    }
                                    pendingLightboxVideoTimeRef.current = null;
                                  }
                                }}
                                onError={() =>
                                  setFailedSlides((prev) =>
                                    prev[slideKey] ? prev : { ...prev, [slideKey]: true }
                                  )
                                }
                                className="w-full h-full object-contain block pointer-events-none select-none"
                              />
                            ) : (
                              <img
                                key={`lb-img-${slideSrc}`}
                                src={slideSrc}
                                alt={`${t.webLanding.screenshotAlt} — ${slideLabel}`}
                                draggable={false}
                                onError={() =>
                                  setFailedSlides((prev) =>
                                    prev[slideKey] ? prev : { ...prev, [slideKey]: true }
                                  )
                                }
                                className="w-full h-full object-contain block pointer-events-none select-none"
                              />
                            )
                          ) : (
                            <div
                              data-testid={`landing-lightbox-fallback-${slide.id}`}
                              className="w-[88vw] max-w-[1120px] aspect-[16/10] max-h-[82vh] border border-white/[0.1] bg-[#111113] flex flex-col items-center justify-center gap-2.5 px-6 text-center select-none pointer-events-none"
                            >
                              <span className="text-xs font-semibold tracking-[0.14em] text-[#A1A1AA] uppercase tabular-nums">
                                MOUSE DECK · {releaseMeta.version}
                              </span>
                              <span className="text-base font-medium text-[#D4D4D8]">
                                {slideLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              </div>
            </motion.div>

            {/* Floating Top-Left Brand & Screen Label */}
            <div className="fixed top-4 left-4 sm:top-5 sm:left-5 z-20 h-9 px-3.5 bg-[#111113]/85 backdrop-blur-sm border border-white/[0.12] flex items-center gap-2 text-xs font-medium text-[#A1A1AA] pointer-events-none">
              <span className="w-1.5 h-1.5 bg-[#FF5500] shrink-0" aria-hidden="true" />
              <span className="shrink-0 font-semibold text-[#D4D4D8]">MOUSE DECK</span>
              <span className="text-white/20 shrink-0">/</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={`lb-${lang}-${currentSlide.id}`}
                  data-testid="landing-lightbox-slide-label"
                  initial={{ opacity: 0, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -2 }}
                  transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                  className="text-xs font-semibold text-[#F4F4F6] whitespace-nowrap"
                >
                  {currentSlideLabel}
                </motion.span>
              </AnimatePresence>
            </div>

            {/* Floating Top-Right Slide Counter */}
            <div
              data-testid="landing-lightbox-counter"
              className="fixed top-4 right-4 sm:top-5 sm:right-5 z-20 h-9 px-3.5 bg-[#111113]/85 backdrop-blur-sm border border-white/[0.12] flex items-center text-xs font-semibold tabular-nums text-[#A1A1AA] whitespace-nowrap pointer-events-none"
            >
              <span className="text-[#F4F4F6]">{activeSlide + 1}</span>
              <span> / {slideCount}</span>
            </div>

            {/* Floating Left Edge Arrow */}
            <button
              type="button"
              data-testid="landing-lightbox-prev"
              aria-label={t.webLanding.carouselPrevAria}
              onClick={goPrevSlide}
              className="fixed left-4 sm:left-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center bg-[#111113]/85 backdrop-blur-sm border border-white/[0.14] text-[#E4E4E7] hover:border-[#FF5500] hover:text-[#FF5500] hover:bg-[#111113] transition-[border-color,color,background-color,transform] duration-150 active:scale-[0.95] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M10 3.5L5.5 8L10 12.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="square"
                />
              </svg>
            </button>

            {/* Floating Right Edge Arrow */}
            <button
              type="button"
              data-testid="landing-lightbox-next"
              aria-label={t.webLanding.carouselNextAria}
              onClick={goNextSlide}
              className="fixed right-4 sm:right-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center bg-[#111113]/85 backdrop-blur-sm border border-white/[0.14] text-[#E4E4E7] hover:border-[#FF5500] hover:text-[#FF5500] hover:bg-[#111113] transition-[border-color,color,background-color,transform] duration-150 active:scale-[0.95] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M6 3.5L10.5 8L6 12.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="square"
                />
              </svg>
            </button>

            {/* Floating Bottom Center Dot Indicators */}
            <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 h-9 px-3 bg-[#111113]/85 backdrop-blur-sm border border-white/[0.12] flex items-center justify-center gap-1.5">
              {SCREENSHOT_SLIDES.map((slide, idx) => {
                const isActive = idx === activeSlide;
                const slideLabel = getSlideLabel(slide);
                return (
                  <button
                    key={`lb-dot-${slide.id}`}
                    type="button"
                    data-testid={`landing-lightbox-dot-${idx}`}
                    aria-label={t.webLanding.carouselDotAria(idx + 1, slideCount, slideLabel)}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => goToSlide(idx)}
                    className="group py-2 px-1 flex items-center justify-center cursor-pointer focus-visible:outline-none"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-[width,background-color] duration-200 ${
                        isActive
                          ? 'w-6 bg-[#FF5500]'
                          : 'w-1.5 bg-white/25 group-hover:bg-white/50 group-focus-visible:bg-white/75'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Floating Bottom-Right Control Bar (Play/Pause for Video | Zoom Out / % Reset / Zoom In | Exit Fullscreen) */}
            <div
              data-testid="landing-lightbox-controls"
              className="fixed bottom-5 right-5 z-20 h-9 bg-[#111113]/90 backdrop-blur-sm border border-white/[0.14] flex items-center shadow-2xl"
            >
              {isVideoSlideActive && (
                <>
                  <button
                    type="button"
                    data-testid="landing-lightbox-video-toggle"
                    title={
                      isVideoPlaying
                        ? t.webLanding.carouselVideoPauseAria
                        : t.webLanding.carouselVideoPlayAria
                    }
                    aria-label={
                      isVideoPlaying
                        ? t.webLanding.carouselVideoPauseAria
                        : t.webLanding.carouselVideoPlayAria
                    }
                    aria-pressed={!isVideoPlaying}
                    onClick={(e) => {
                      toggleVideoPlayback();
                      e.currentTarget.blur();
                    }}
                    className="h-9 px-3 inline-flex items-center gap-1.5 text-xs text-[#E4E4E7] hover:text-[#FF5500] hover:bg-white/[0.04] transition-[color,background-color,transform] duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    {isVideoPlaying ? (
                      <Pause className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    )}
                    <span>
                      {isVideoPlaying
                        ? t.webLanding.carouselVideoPause
                        : t.webLanding.carouselVideoPlay}
                    </span>
                  </button>
                  <span className="w-px h-5 bg-white/[0.12] shrink-0" aria-hidden="true" />
                </>
              )}
              <button
                type="button"
                data-testid="landing-lightbox-zoom-out"
                title={t.webLanding.carouselZoomOutAria}
                aria-label={t.webLanding.carouselZoomOutAria}
                disabled={lightboxZoom <= ZOOM_MIN}
                onClick={() => handleZoomStep(-1)}
                className="w-9 h-9 flex items-center justify-center text-[#D4D4D8] hover:text-[#FF5500] hover:bg-white/[0.04] disabled:text-[#52525B] disabled:hover:text-[#52525B] disabled:hover:bg-transparent disabled:cursor-not-allowed transition-[color,background-color,transform] duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    d="M3.5 8H12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="square"
                  />
                </svg>
              </button>

              <button
                type="button"
                data-testid="landing-lightbox-zoom-reset"
                title={t.webLanding.carouselZoomResetAria}
                aria-label={t.webLanding.carouselZoomResetAria}
                onClick={resetLightboxTransform}
                className="h-9 min-w-[50px] px-2 flex items-center justify-center text-xs font-semibold tabular-nums text-[#E4E4E7] hover:text-[#FF5500] hover:bg-white/[0.04] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {Math.round(lightboxZoom * 100)}%
              </button>

              <button
                type="button"
                data-testid="landing-lightbox-zoom-in"
                title={t.webLanding.carouselZoomInAria}
                aria-label={t.webLanding.carouselZoomInAria}
                disabled={lightboxZoom >= ZOOM_MAX}
                onClick={() => handleZoomStep(1)}
                className="w-9 h-9 flex items-center justify-center text-[#D4D4D8] hover:text-[#FF5500] hover:bg-white/[0.04] disabled:text-[#52525B] disabled:hover:text-[#52525B] disabled:hover:bg-transparent disabled:cursor-not-allowed transition-[color,background-color,transform] duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    d="M8 3.5V12.5M3.5 8H12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="square"
                  />
                </svg>
              </button>

              <span className="w-px h-5 bg-white/[0.12] shrink-0" aria-hidden="true" />

              <button
                type="button"
                data-testid="landing-lightbox-exit-btn"
                title={t.webLanding.carouselFullscreenExit}
                aria-label={t.webLanding.carouselFullscreenExit}
                onClick={closeLightbox}
                className="w-9 h-9 flex items-center justify-center text-[#E4E4E7] hover:text-[#FF5500] hover:bg-white/[0.04] transition-[color,background-color,transform] duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <path
                    d="M6 2.5V6H2.5M6 6L2.2 2.2M10 13.5V10H13.5M10 10L13.8 13.8"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="square"
                  />
                </svg>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
