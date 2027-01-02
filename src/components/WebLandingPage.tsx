import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, Pause, Play } from 'lucide-react';
import { APP_VERSION } from '../services/mouseApi';
import { Language, useI18n } from '../i18n';
import { BrandLockup } from './BrandLockup';
import { PresenceIndicator } from './PresenceIndicator';
import { WebSiteHeader } from './WebSiteHeader';
import { useAnnouncements } from './AnnouncementsModal';
import { WebAnnouncementsSection } from './WebAnnouncementsSection';

export interface WebLandingPageProps {
  onEnterDemo: () => void;
  onOpenDevices: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onOpenAbout?: () => void;
  onOpenCommunity?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

interface ReleaseMeta {
  version: string;
  sizeText: string | null;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const DOWNLOAD_LATEST_URL = '/api/download/latest';
const LATEST_RELEASE_API = '/api/latest-release';

function isMobileOsUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData && typeof uaData.mobile === 'boolean' && uaData.mobile) {
    return true;
  }
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
    return true;
  }
  return false;
}

type LandingSlide =
  | { id: 'preview'; type: 'video'; labelKey: 'preview' }
  | { id: 'collection'; type: 'image'; labelKey: 'collection' }
  | {
      id: 'home' | 'buttons' | 'macros' | 'battery' | 'settings';
      type: 'image';
      tabKey: 'Home' | 'Buttons' | 'Macro' | 'Battery' | 'Settings';
    };

const VIDEO_SLIDE: Extract<LandingSlide, { type: 'video' }> = {
  id: 'preview',
  type: 'video',
  labelKey: 'preview',
};

const IMAGE_SLIDES: readonly Exclude<LandingSlide, { type: 'video' }>[] = [
  { id: 'home', type: 'image', tabKey: 'Home' },
  { id: 'buttons', type: 'image', tabKey: 'Buttons' },
  { id: 'macros', type: 'image', tabKey: 'Macro' },
  { id: 'battery', type: 'image', tabKey: 'Battery' },
  { id: 'settings', type: 'image', tabKey: 'Settings' },
  { id: 'collection', type: 'image', labelKey: 'collection' },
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
  onOpenCompare,
  onOpenGuide,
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
  const devicesHref = lang === 'ja' ? '/jp/devices' : '/en/devices';
  const guideHref = lang === 'ja' ? '/jp/guide' : '/en/guide';
  const aboutHref = lang === 'ja' ? '/jp/about' : '/en/about';
  const communityHref = lang === 'ja' ? '/jp/community' : '/en/community';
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
  const handleCommunityLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenCommunity) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenCommunity();
    },
    [onOpenCommunity]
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
  const handleGuideLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenGuide) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      onOpenGuide();
    },
    [onOpenGuide]
  );
  const [releaseMeta, setReleaseMeta] = useState<ReleaseMeta>({
    version: formatVersionLabel(APP_VERSION),
    sizeText: null,
  });
  const videoPosterSrc = `/screenshots/${lang}/collection.png`;
  const [previewMediaMode, setPreviewMediaMode] = useState<'images' | 'video'>('images');
  const [previewSize, setPreviewSize] = useState<'compact' | 'large'>('compact');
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

  const isVideoMode = previewMediaMode === 'video';
  const slideCount = IMAGE_SLIDES.length;

  const resetLightboxTransform = useCallback(() => {
    setLightboxZoom(1);
    setLightboxPan({ x: 0, y: 0 });
    setIsLightboxPanning(false);
    setIsLightboxDragging(false);
    setLightboxDragOffsetPx(0);
  }, []);

  const handleSelectPreviewMode = useCallback(
    (nextMode: 'images' | 'video') => {
      if (nextMode === previewMediaMode) return;
      if (nextMode === 'images') {
        inlineVideoRef.current?.pause();
        lightboxVideoRef.current?.pause();
        setIsDragging(false);
        setDragOffsetPx(0);
      } else {
        setIsDragging(false);
        setDragOffsetPx(0);
        setIsVideoPlaying(true);
      }
      resetLightboxTransform();
      setPreviewMediaMode(nextMode);
    },
    [previewMediaMode, resetLightboxTransform]
  );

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

  // Horizontal wheel / trackpad swipe support (never blocks normal vertical scrolling; Images mode only)
  useEffect(() => {
    if (isVideoMode) return;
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
  }, [isVideoMode, goNextSlide, goPrevSlide]);

  const isMobileOs = useMemo(() => isMobileOsUserAgent(), []);
  const suppressImageTapRef = useRef(false);

  const handleCarouselPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isVideoMode) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest('button')) return;

      suppressImageTapRef.current = false;
      dragStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        lastDx: 0,
        axisLocked: 'none',
      };
    },
    [isVideoMode]
  );

  const handleCarouselPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.axisLocked === 'none') {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        drag.axisLocked = 'x';
        suppressImageTapRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors on synthetic events
        }
        setIsDragging(true);
      } else {
        drag.axisLocked = 'y';
        suppressImageTapRef.current = true;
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
      if (isVideoMode) return;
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
    [isVideoMode, goNextSlide, goPrevSlide, goToSlide, slideCount]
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

  // Reset zoom and pan whenever active slide changes
  useEffect(() => {
    resetLightboxTransform();
  }, [activeSlide, previewMediaMode, resetLightboxTransform]);

  // Synchronize inline & lightbox preview video playback with Video mode, play state, and language
  useEffect(() => {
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

    syncElement(inlineEl, isVideoMode && !isLightboxOpen && isVideoPlaying);
    syncElement(lightboxEl, isVideoMode && isLightboxOpen && isVideoPlaying);
  }, [isVideoMode, isLightboxOpen, isVideoPlaying, lang]);

  // Spacebar play/pause toggle whenever Video mode is active (inline or lightbox)
  useEffect(() => {
    if (!isVideoMode) return;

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
  }, [isVideoMode]);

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
      } else if (!isVideoMode && e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevSlide();
      } else if (!isVideoMode && e.key === 'ArrowRight') {
        e.preventDefault();
        goNextSlide();
      } else if (!isVideoMode && e.key === 'Home') {
        e.preventDefault();
        goToSlide(0);
      } else if (!isVideoMode && e.key === 'End') {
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
    isVideoMode,
    closeLightbox,
    goNextSlide,
    goPrevSlide,
    goToSlide,
    slideCount,
    handleZoomStep,
    resetLightboxTransform,
  ]);

  // Mouse wheel zoom (vertical) & horizontal swipe slide change (when zoom === 1, Images mode only) inside fullscreen lightbox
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

        if (isVideoMode) return;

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
  }, [isLightboxOpen, isVideoMode, goNextSlide, goPrevSlide, applyLightboxZoom]);

  const handleLightboxPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest('button')) return;

      const isZoomed = lightboxZoomRef.current > 1;
      if (!isZoomed && isVideoMode) return;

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
    },
    [isVideoMode]
  );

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

  const currentSlide: LandingSlide = isVideoMode
    ? VIDEO_SLIDE
    : IMAGE_SLIDES[activeSlide] ?? IMAGE_SLIDES[0];
  const currentSlideLabel = getSlideLabel(currentSlide);
  const isVideoSlideActive = isVideoMode;

  return (
    <div
      data-testid="web-landing-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      {/* Unified Sticky Site Header */}
      <WebSiteHeader
        activePage="landing"
        onOpenDevices={onOpenDevices}
        onOpenFinder={onOpenFinder}
        onOpenCompare={onOpenCompare}
        onOpenGuide={onOpenGuide}
        onEnterDemo={onEnterDemo}
        onOpenAbout={onOpenAbout}
        onSelectLang={onSelectLang}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
      />

      <main className="flex-1 w-full">
        {/* Hero Section */}
        <section className="w-full px-4 sm:px-8 lg:px-10 xl:px-12 pt-10 sm:pt-12 lg:pt-14 pb-16 lg:pb-20">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <h1>
              <BrandLockup size="hero" />
            </h1>

            <p className="mt-4 text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
              {t.webLanding.heroSub}
            </p>

            {/* Primary & Secondary CTAs (hidden on mobile OS and mobile widths) */}
            {!isMobileOs && (
              <div className="hidden md:flex mt-7 flex-wrap items-center gap-3">
                <a
                  href={DOWNLOAD_LATEST_URL}
                  data-testid="landing-download-cta"
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-none bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-sm font-bold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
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
                  className="hidden md:inline-flex items-center justify-center gap-2 px-5 py-3 rounded-none bg-[#27272A] hover:bg-[#323236] text-[#F4F4F6] text-sm font-medium transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none"
                >
                  <span>{t.webLanding.tryDemoSecondary}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} />
                </button>
              </div>
            )}

            {/* Quiet Windows-only notice on mobile viewports / mobile OS */}
            <p
              data-testid="landing-windows-only-notice"
              className={`${isMobileOs ? 'block' : 'block md:hidden'} mt-5 text-xs text-[#8E8E96]`}
            >
              {lang === 'ja' ? 'Windows でのみ利用できます' : 'Available on Windows only'}
            </p>

            {/* Quiet Release Metadata */}
            <div
              data-testid="landing-release-meta"
              className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#8E8E96] tabular-nums"
            >
              <span className="text-[#D4D4D8] font-medium">{releaseMeta.version}</span>
              {releaseMeta.sizeText && (
                <>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span>{releaseMeta.sizeText}</span>
                </>
              )}
              <span className="text-white/25" aria-hidden="true">·</span>
              <span>{t.webLanding.metaOs}</span>
            </div>
          </motion.div>

          {/* Language-Synced App Preview + Core Features (Compact: 6:6 Features Left / Preview Right, Large: Full-Width Stacked) */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.06, ease: EASE_OUT_EXPO }}
            className={`mt-10 lg:mt-12 grid grid-cols-1 lg:grid-cols-12 gap-y-12 lg:gap-x-10 xl:gap-x-12 ${
              previewSize === 'compact' ? 'items-start lg:items-stretch' : 'items-start'
            }`}
          >
            <motion.div
              layout="position"
              transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
              data-testid="landing-preview-size-container"
              data-preview-size={previewSize}
              className={`w-full min-w-0 ${
                previewSize === 'compact'
                  ? 'lg:col-span-6 lg:order-2'
                  : 'lg:col-span-12 lg:order-1'
              }`}
            >
              {/* Clean Borderless Row Directly Above Preview Frame */}
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3 select-none">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 bg-[#FF5500] shrink-0" aria-hidden="true" />
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={`${lang}-${previewMediaMode}-${currentSlide.id}`}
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
                  {/* Quiet Borderless Images / Video Switcher */}
                  <div
                    role="tablist"
                    aria-label={lang === 'ja' ? 'プレビュー切替' : 'Preview media type'}
                    className="inline-flex items-center gap-3 text-xs shrink-0"
                  >
                    <button
                      type="button"
                      role="tab"
                      data-testid="landing-preview-tab-images"
                      aria-selected={!isVideoMode}
                      onClick={() => handleSelectPreviewMode('images')}
                      className={`pb-0.5 border-b transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                        !isVideoMode
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8] font-medium'
                      }`}
                    >
                      {lang === 'ja' ? '画像' : 'Images'}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      data-testid="landing-preview-tab-video"
                      aria-selected={isVideoMode}
                      onClick={() => handleSelectPreviewMode('video')}
                      className={`pb-0.5 border-b transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                        isVideoMode
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8] font-medium'
                      }`}
                    >
                      {lang === 'ja' ? '動画' : 'Video'}
                    </button>
                  </div>

                  <span className="hidden lg:block w-px h-3.5 bg-white/[0.12] shrink-0" aria-hidden="true" />

                  {/* Quiet Borderless Compact / Large Size Toggle (desktop layout only) */}
                  <div
                    role="group"
                    aria-label={lang === 'ja' ? '表示サイズ切替' : 'Preview size'}
                    className="hidden lg:inline-flex items-center gap-2.5 text-xs shrink-0"
                  >
                    <button
                      type="button"
                      data-testid="landing-preview-size-compact"
                      aria-pressed={previewSize === 'compact'}
                      onClick={() => setPreviewSize('compact')}
                      className={`pb-0.5 border-b transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                        previewSize === 'compact'
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8] font-medium'
                      }`}
                    >
                      {lang === 'ja' ? '小' : 'Compact'}
                    </button>
                    <button
                      type="button"
                      data-testid="landing-preview-size-large"
                      aria-pressed={previewSize === 'large'}
                      onClick={() => setPreviewSize('large')}
                      className={`pb-0.5 border-b transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                        previewSize === 'large'
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8] font-medium'
                      }`}
                    >
                      {lang === 'ja' ? '大' : 'Large'}
                    </button>
                  </div>

                  <span className="w-px h-3.5 bg-white/[0.12] shrink-0" aria-hidden="true" />

                  {isVideoSlideActive ? (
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
                  ) : (
                    <>
                      <div
                        data-testid="landing-carousel-counter"
                        className="text-xs font-semibold tabular-nums text-[#A1A1AA] whitespace-nowrap shrink-0"
                      >
                        <span className="text-[#F4F4F6]">{activeSlide + 1}</span>
                        <span> / {slideCount}</span>
                      </div>

                      <span className="w-px h-3.5 bg-white/[0.12] shrink-0" aria-hidden="true" />
                    </>
                  )}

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

              {/* Preview Frame */}
              <div
                role="region"
                aria-roledescription={isVideoMode ? undefined : 'carousel'}
                aria-label={t.webLanding.carouselAria}
                tabIndex={0}
                data-testid="landing-screenshot-carousel"
                onKeyDown={handleCarouselKeyDown}
                className="-mx-4 sm:mx-0 border-y sm:border border-white/[0.1] bg-[#18181B] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
              >
                {isVideoMode ? (
                  /* Dedicated Video View (no slide arrows, no dots, no horizontal swipe) */
                  <div
                    data-testid="landing-carousel-viewport"
                    className="relative w-full bg-[#111113] overflow-hidden select-none"
                  >
                    {(() => {
                      const slideKey = `${lang}:${VIDEO_SLIDE.id}`;
                      const slideLabel = getSlideLabel(VIDEO_SLIDE);
                      const slideSrc = getSlideSrc(lang, VIDEO_SLIDE);
                      const isFailed = Boolean(failedSlides[slideKey]);
                      return (
                        <div
                          data-testid={`landing-carousel-slide-${VIDEO_SLIDE.id}`}
                          className="w-full bg-[#111113]"
                        >
                          {!isFailed ? (
                            <video
                              key={slideSrc}
                              ref={inlineVideoRef}
                              src={slideSrc}
                              poster={videoPosterSrc}
                              muted
                              loop
                              playsInline
                              autoPlay={!isLightboxOpen && isVideoPlaying}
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
                            <div
                              data-testid={`landing-screenshot-fallback-${VIDEO_SLIDE.id}`}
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
                    })()}
                  </div>
                ) : (
                  <>
                    {/* Interactive 6-Image Slide Viewport (Mouse Drag / Touch Swipe / Horizontal Wheel / Edge Arrows) */}
                    <div
                      ref={carouselViewportRef}
                      data-testid="landing-carousel-viewport"
                      onPointerDown={handleCarouselPointerDown}
                      onPointerMove={handleCarouselPointerMove}
                      onPointerUp={finishCarouselDrag}
                      onPointerCancel={finishCarouselDrag}
                      onClick={(e) => {
                        if (suppressImageTapRef.current) {
                          suppressImageTapRef.current = false;
                          return;
                        }
                        if ((e.target as HTMLElement | null)?.closest('button')) return;
                        openLightbox();
                      }}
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
                          {IMAGE_SLIDES.map((slide) => {
                            const slideKey = `${lang}:${slide.id}`;
                            const slideLabel = getSlideLabel(slide);
                            const slideSrc = getSlideSrc(lang, slide);
                            const isFailed = Boolean(failedSlides[slideKey]);

                            return (
                              <div
                                key={slide.id}
                                data-testid={`landing-carousel-slide-${slide.id}`}
                                aria-hidden={IMAGE_SLIDES[activeSlide]?.id !== slide.id}
                                className="w-full shrink-0 bg-[#111113]"
                              >
                                {!isFailed ? (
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
                        className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 flex items-center justify-center text-[#D4D4D8]/80 hover:text-[#FF5500] drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] transition-[color,transform] duration-150 hover:scale-110 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 16 16"
                          fill="none"
                          aria-hidden="true"
                          className="shrink-0"
                        >
                          <path
                            d="M10 3.5L5.5 8L10 12.5"
                            stroke="currentColor"
                            strokeWidth="1.75"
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
                        className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 flex items-center justify-center text-[#D4D4D8]/80 hover:text-[#FF5500] drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] transition-[color,transform] duration-150 hover:scale-110 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 16 16"
                          fill="none"
                          aria-hidden="true"
                          className="shrink-0"
                        >
                          <path
                            d="M6 3.5L10.5 8L6 12.5"
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="square"
                          />
                        </svg>
                      </button>
                    </div>

                    {/* Bottom Dot Indicators */}
                    <div className="h-10 px-4 border-t border-white/[0.08] bg-[#141417] flex items-center justify-center gap-1.5">
                      {IMAGE_SLIDES.map((slide, idx) => {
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
                  </>
                )}
              </div>
            </motion.div>

            {/* Core Features: Left 6-col 2x2 beside compact preview on desktop; Full-width 2x2 below in large mode */}
            <motion.div
              layout="position"
              transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
              data-testid="landing-features-section"
              className={
                previewSize === 'compact'
                  ? 'lg:col-span-6 lg:order-1 pt-8 border-t border-white/[0.08] lg:pt-0 lg:border-t-0 flex flex-col justify-center gap-7 xl:gap-8'
                  : 'lg:col-span-12 lg:order-2 pt-12 lg:pt-14 border-t border-white/[0.08] space-y-10'
              }
            >
              <div className={previewSize === 'compact' ? 'space-y-3' : 'space-y-3 max-w-3xl'}>
                <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
                  <h2
                    className={`font-bold tracking-[-0.02em] text-[#F4F4F6] [word-break:auto-phrase] ${
                      previewSize === 'compact' ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
                    }`}
                  >
                    {t.webLanding.featuresSectionTitle}
                  </h2>

                  <a
                    href={guideHref}
                    data-testid="landing-features-details-link"
                    onClick={handleGuideLinkClick}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-[#8E8E96] hover:text-[#FF5500] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    <span>{lang === 'ja' ? '詳細' : 'Details'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.65} aria-hidden="true" />
                  </a>
                </div>

                <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.75] [word-break:auto-phrase]">
                  {t.webLanding.featuresSectionIntro}
                </p>
              </div>

              <div
                className={
                  previewSize === 'compact'
                    ? 'grid grid-cols-1 md:grid-cols-2 gap-x-7 xl:gap-x-9 gap-y-7 xl:gap-y-8'
                    : 'grid grid-cols-1 md:grid-cols-2 gap-x-12 lg:gap-x-16 gap-y-10 lg:gap-y-12'
                }
              >
                {t.webLanding.features.map((feat) => (
                  <div
                    key={feat.id}
                    className="min-w-0 flex flex-col justify-between gap-3.5"
                  >
                    <div className={previewSize === 'compact' ? 'space-y-2' : 'space-y-2.5'}>
                      <div className="flex items-start gap-2.5">
                        <span className="text-[#FF5500] shrink-0 mt-0.5">
                          <FeatureIcon id={feat.id} />
                        </span>
                        <h3
                          className={`font-semibold tracking-[-0.015em] text-[#F4F4F6] leading-snug [word-break:auto-phrase] ${
                            previewSize === 'compact'
                              ? 'text-[14px] sm:text-[15px]'
                              : 'text-base sm:text-[17px]'
                          }`}
                        >
                          {feat.title}
                        </h3>
                      </div>

                      <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-[1.72] [word-break:auto-phrase]">
                        {feat.body.split('\n').map((line, lineIdx) => (
                          <React.Fragment key={lineIdx}>
                            {lineIdx > 0 && <br className="hidden sm:inline" />}
                            {lineIdx > 0 && lang === 'en' && <span className="sm:hidden"> </span>}
                            {line}
                          </React.Fragment>
                        ))}
                      </p>
                    </div>

                    {feat.id === 'multi-mouse' && (
                      <div className="pt-0.5">
                        <a
                          href={devicesHref}
                          data-testid="landing-feature-devices-link"
                          onClick={handleDevicesClick}
                          className="group w-fit inline-flex flex-col gap-1 text-xs font-medium text-[#E4E4E7] hover:text-[#FF5500] transition-colors duration-150 focus-visible:outline-none focus-visible:text-[#FF5500]"
                        >
                          <span className="inline-flex items-center gap-1.5">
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
                          </span>
                          <span
                            aria-hidden="true"
                            className="relative block h-px w-full bg-white/[0.16] overflow-hidden"
                          >
                            <span className="animate-landing-line-sweep absolute inset-y-0 left-0 w-[44%] bg-gradient-to-r from-transparent via-[#FF5500]/90 to-transparent" />
                          </span>
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        </section>

        {/* Announcements / News Section (auto-hides when 0 items) */}
        <WebAnnouncementsSection items={announcements} />
      </main>

      {/* Quiet Footer */}
      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <PresenceIndicator
            onlineCount={onlineCount}
            offlineCount={offlineCount}
            align="left"
            placement="top"
            testId="web-footer-presence"
          />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <a
              href={aboutHref}
              data-testid="landing-footer-about-link"
              aria-label={t.webLanding.footerAboutLinkAria}
              onClick={handleAboutLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerAboutLinkLabel}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={contactHref}
              data-testid="landing-footer-contact-link"
              onClick={handleContactLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerContact}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={communityHref}
              data-testid="landing-footer-discord-link"
              onClick={handleCommunityLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerDiscord}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={termsHref}
              data-testid="landing-footer-terms-link"
              onClick={handleTermsLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerTerms}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
            </a>

            <a
              href={privacyHref}
              data-testid="landing-footer-privacy-link"
              onClick={handlePrivacyLinkClick}
              className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="relative inline-block pb-0.5">
                {t.webLanding.footerPrivacy}
                <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
              </span>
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
              className={`fixed inset-0 w-screen h-screen overflow-hidden touch-none ${
                isVideoMode && lightboxZoom <= 1
                  ? 'cursor-default'
                  : 'cursor-grab active:cursor-grabbing'
              }`}
            >
              {isVideoMode ? (
                <div className="w-screen h-screen flex items-center justify-center overflow-hidden">
                  <div
                    style={{
                      transform: `translate3d(${lightboxPan.x}px, ${lightboxPan.y}px, 0) scale(${lightboxZoom})`,
                      transition: isLightboxPanning
                        ? 'none'
                        : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className="w-full h-full flex items-center justify-center will-change-transform"
                  >
                    {(() => {
                      const slideKey = `${lang}:${VIDEO_SLIDE.id}`;
                      const slideLabel = getSlideLabel(VIDEO_SLIDE);
                      const slideSrc = getSlideSrc(lang, VIDEO_SLIDE);
                      const isFailed = Boolean(failedSlides[slideKey]);
                      return !isFailed ? (
                        <video
                          key={`lb-video-${slideSrc}`}
                          ref={lightboxVideoRef}
                          src={slideSrc}
                          poster={videoPosterSrc}
                          muted
                          loop
                          playsInline
                          autoPlay={isLightboxOpen && isVideoPlaying}
                          preload="auto"
                          aria-label={`${t.webLanding.screenshotAlt} — ${slideLabel}`}
                          onLoadedMetadata={(e) => {
                            if (pendingLightboxVideoTimeRef.current !== null) {
                              try {
                                e.currentTarget.currentTime = pendingLightboxVideoTimeRef.current;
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
                        <div
                          data-testid={`landing-lightbox-fallback-${VIDEO_SLIDE.id}`}
                          className="w-[88vw] max-w-[1120px] aspect-[16/10] max-h-[82vh] border border-white/[0.1] bg-[#111113] flex flex-col items-center justify-center gap-2.5 px-6 text-center select-none pointer-events-none"
                        >
                          <span className="text-xs font-semibold tracking-[0.14em] text-[#A1A1AA] uppercase tabular-nums">
                            MOUSE DECK · {releaseMeta.version}
                          </span>
                          <span className="text-base font-medium text-[#D4D4D8]">{slideLabel}</span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : (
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
                    {IMAGE_SLIDES.map((slide, idx) => {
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
              )}
            </motion.div>

            {/* Floating Top-Left Brand & Screen Label */}
            <div className="fixed top-4 left-4 sm:top-5 sm:left-5 z-20 h-9 px-3.5 bg-[#111113]/85 backdrop-blur-sm border border-white/[0.12] flex items-center gap-2 text-xs font-medium text-[#A1A1AA] pointer-events-none">
              <span className="w-1.5 h-1.5 bg-[#FF5500] shrink-0" aria-hidden="true" />
              <span className="shrink-0 font-semibold text-[#D4D4D8]">MOUSE DECK</span>
              <span className="text-white/20 shrink-0">/</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={`lb-${lang}-${previewMediaMode}-${currentSlide.id}`}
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

            {/* Floating Top-Right Slide Counter, Edge Arrows & Bottom Dots (Images mode only) */}
            {!isVideoMode && (
              <>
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
                  className="fixed left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 flex items-center justify-center text-[#E4E4E7]/85 hover:text-[#FF5500] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition-[color,transform] duration-150 hover:scale-110 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M10 3.5L5.5 8L10 12.5"
                      stroke="currentColor"
                      strokeWidth="1.75"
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
                  className="fixed right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 w-11 h-11 flex items-center justify-center text-[#E4E4E7]/85 hover:text-[#FF5500] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition-[color,transform] duration-150 hover:scale-110 active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M6 3.5L10.5 8L6 12.5"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>

                {/* Floating Bottom Center Dot Indicators */}
                <div className="fixed bottom-16 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 h-9 px-3 bg-[#111113]/85 backdrop-blur-sm border border-white/[0.12] flex items-center justify-center gap-1.5">
                  {IMAGE_SLIDES.map((slide, idx) => {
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
              </>
            )}

            {/* Floating Bottom-Right Control Bar (Play/Pause for Video | Zoom Out / % Reset / Zoom In | Exit Fullscreen) */}
            <div
              data-testid="landing-lightbox-controls"
              className="fixed bottom-4 left-1/2 -translate-x-1/2 sm:bottom-5 sm:left-auto sm:translate-x-0 sm:right-5 z-20 h-9 bg-[#111113]/90 backdrop-blur-sm border border-white/[0.14] flex items-center shadow-2xl"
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
