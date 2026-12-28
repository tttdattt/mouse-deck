import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download } from 'lucide-react';
import { CollectionDeviceView } from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { getBrandLogoPath } from '../utils/brandLogos';
import { useI18n } from '../i18n';

type MouseApiWithSavePng = typeof mouseApi & {
  savePngFile?: (filename: string, blob: Blob) => Promise<'saved' | 'cancelled' | string | void>;
};

export interface CollectionExportPageProps {
  devices: CollectionDeviceView[];
  onBack: () => void;
}

type ExportTemplateId = 'x' | 'wallpaper' | 'header' | 'square' | 'portrait' | 'story';

type ExportBaseTheme =
  | 'dark'
  | 'pure_black'
  | 'midnight'
  | 'graphite'
  | 'warm_carbon'
  | 'soft_light'
  | 'pure_light';

type ExportLightingId =
  | 'none'
  | 'studio'
  | 'accent'
  | 'dual'
  | 'top_spot'
  | 'horizon'
  | 'rim_glow'
  | 'vignette';

type ExportPatternId =
  | 'none'
  | 'watermark'
  | 'symbol'
  | 'dots'
  | 'blueprint'
  | 'diagonal'
  | 'typo'
  | 'contour'
  | 'honeycomb'
  | 'crosshair'
  | 'radial_rings'
  | 'iso_grid'
  | 'corner_frame'
  | 'micro_ruler';

interface TemplateSpec {
  id: ExportTemplateId;
  width: number;
  height: number;
  padX: number;
  padTop: number;
  padBottom: number;
  titleSize: number;
  titleTracking: number;
  headerReserve: number;
  footerReserve: number;
  lockupMaxH: number;
  lockupMaxW: number;
  wordmarkFallbackSize: number;
  wordmarkFallbackTracking: number;
}

const TEMPLATES: Record<ExportTemplateId, TemplateSpec> = {
  x: {
    id: 'x',
    width: 1200,
    height: 675,
    padX: 58,
    padTop: 42,
    padBottom: 38,
    titleSize: 13,
    titleTracking: 3.6,
    headerReserve: 42,
    footerReserve: 54,
    lockupMaxH: 28,
    lockupMaxW: 196,
    wordmarkFallbackSize: 18,
    wordmarkFallbackTracking: 0.9,
  },
  wallpaper: {
    id: 'wallpaper',
    width: 1920,
    height: 1080,
    padX: 92,
    padTop: 64,
    padBottom: 58,
    titleSize: 18,
    titleTracking: 5.2,
    headerReserve: 62,
    footerReserve: 78,
    lockupMaxH: 38,
    lockupMaxW: 268,
    wordmarkFallbackSize: 25,
    wordmarkFallbackTracking: 1.2,
  },
  header: {
    id: 'header',
    width: 1500,
    height: 500,
    padX: 64,
    padTop: 32,
    padBottom: 28,
    titleSize: 12,
    titleTracking: 3.2,
    headerReserve: 34,
    footerReserve: 44,
    lockupMaxH: 24,
    lockupMaxW: 168,
    wordmarkFallbackSize: 16,
    wordmarkFallbackTracking: 0.85,
  },
  square: {
    id: 'square',
    width: 1080,
    height: 1080,
    padX: 68,
    padTop: 56,
    padBottom: 50,
    titleSize: 15,
    titleTracking: 4.2,
    headerReserve: 54,
    footerReserve: 66,
    lockupMaxH: 32,
    lockupMaxW: 224,
    wordmarkFallbackSize: 21,
    wordmarkFallbackTracking: 1.0,
  },
  portrait: {
    id: 'portrait',
    width: 1080,
    height: 1350,
    padX: 68,
    padTop: 68,
    padBottom: 60,
    titleSize: 16,
    titleTracking: 4.4,
    headerReserve: 60,
    footerReserve: 74,
    lockupMaxH: 34,
    lockupMaxW: 240,
    wordmarkFallbackSize: 22,
    wordmarkFallbackTracking: 1.05,
  },
  story: {
    id: 'story',
    width: 1080,
    height: 1920,
    padX: 68,
    padTop: 88,
    padBottom: 74,
    titleSize: 17,
    titleTracking: 4.8,
    headerReserve: 70,
    footerReserve: 86,
    lockupMaxH: 38,
    lockupMaxW: 264,
    wordmarkFallbackSize: 24,
    wordmarkFallbackTracking: 1.15,
  },
};

const FONT_DISPLAY =
  '"Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
const FONT_SANS =
  '"Plus Jakarta Sans", "Noto Sans JP", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';

const BRAND_LOCKUP_SRC = '/brand/mouse-deck-lockup.png';
const BRAND_WORDMARK_SRC = '/brand/mouse-deck-wordmark.png';
const BRAND_SYMBOL_SRC = '/brand/mouse-deck-symbol.svg';

const imageLoadCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  const cached = imageLoadCache.get(src);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageLoadCache.delete(src);
      resolve(null);
    };
    img.src = src;
  });

  imageLoadCache.set(src, promise);
  return promise;
}

function isLightBaseTheme(theme: ExportBaseTheme): boolean {
  return theme === 'soft_light' || theme === 'pure_light';
}

function tintImageToCanvas(img: HTMLImageElement, color: string): HTMLCanvasElement | null {
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  try {
    const off = document.createElement('canvas');
    off.width = img.naturalWidth;
    off.height = img.naturalHeight;
    const octx = off.getContext('2d');
    if (!octx) return null;
    octx.drawImage(img, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = color;
    octx.fillRect(0, 0, off.width, off.height);
    octx.globalCompositeOperation = 'source-over';
    return off;
  } catch {
    return null;
  }
}

function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  if (tracking === 0) return ctx.measureText(text).width;
  let width = 0;
  for (let i = 0; i < chars.length; i++) {
    width += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) width += tracking;
  }
  return width;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'center' | 'right' = 'left',
  strokeReinforceWidth = 0
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;

  const totalW = measureTrackedText(ctx, text, tracking);
  let cursorX = x;
  if (align === 'center') cursorX = x - totalW / 2;
  else if (align === 'right') cursorX = x - totalW;

  ctx.save();
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (strokeReinforceWidth > 0) {
      ctx.lineWidth = strokeReinforceWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(ch, cursorX, y);
    }
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + tracking;
  }
  ctx.restore();
}

function drawWrappedTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
  tracking: number,
  align: 'left' | 'center' = 'center'
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;

  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (measureTrackedText(ctx, candidate, tracking) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) {
        current = words.slice(i).join(' ');
        break;
      }
    }
  }
  if (current) lines.push(current);

  const clamped = lines.slice(0, maxLines);
  clamped.forEach((rawLine, idx) => {
    let out = rawLine;
    if (idx === maxLines - 1 && measureTrackedText(ctx, out, tracking) > maxWidth) {
      while (out.length > 1 && measureTrackedText(ctx, `${out}…`, tracking) > maxWidth) {
        out = out.slice(0, -1).trimEnd();
      }
      out = `${out}…`;
    }
    drawTrackedText(ctx, out, x, y + idx * lineHeight, tracking, align);
  });

  return clamped.length;
}

function splitDisplayName(displayName: string): { model: string; edition: string | null } {
  const trimmed = displayName.trim();
  const dashIdx = trimmed.indexOf('—');
  if (dashIdx <= 0) return { model: trimmed, edition: null };
  const model = trimmed.slice(0, dashIdx).trim();
  const edition = trimmed.slice(dashIdx + 1).trim();
  if (!model || !edition) return { model: trimmed, edition: null };
  return { model, edition };
}

const MOUSE_DECK_SYMBOL_WIDTH = 218;
const MOUSE_DECK_SYMBOL_HEIGHT = 275;
const MOUSE_DECK_SYMBOL_POLYGONS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [31.5, 0],
    [90, 64],
    [90, 124],
    [42, 71],
    [42, 159],
    [90, 212],
    [90, 275],
    [0, 176],
    [0, 29],
  ],
  [
    [186.5, 0],
    [128, 64],
    [128, 124],
    [176, 71],
    [176, 159],
    [128, 212],
    [128, 275],
    [218, 176],
    [218, 29],
  ],
];

/**
 * Draws the subtle official MOUSE DECK symbol fallback when an individual mouse has no photo.
 */
function drawMouseDeckSymbolPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  boxSize: number,
  color: string,
  alpha: number
) {
  const scale = Math.min(boxSize / MOUSE_DECK_SYMBOL_WIDTH, boxSize / MOUSE_DECK_SYMBOL_HEIGHT);
  const drawW = MOUSE_DECK_SYMBOL_WIDTH * scale;
  const drawH = MOUSE_DECK_SYMBOL_HEIGHT * scale;

  ctx.save();
  ctx.translate(cx - drawW / 2, cy - drawH / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;

  for (const poly of MOUSE_DECK_SYMBOL_POLYGONS) {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i += 1) {
      ctx.lineTo(poly[i][0], poly[i][1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawBackgroundBase(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  baseTheme: ExportBaseTheme
) {
  const { width, height } = spec;
  if (baseTheme === 'pure_black') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (baseTheme === 'dark') {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#101014');
    g.addColorStop(0.5, '#0D0D11');
    g.addColorStop(1, '#0B0B0E');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (baseTheme === 'midnight') {
    const g = ctx.createLinearGradient(0, 0, width * 0.25, height);
    g.addColorStop(0, '#0E1525');
    g.addColorStop(0.55, '#090F1B');
    g.addColorStop(1, '#060912');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (baseTheme === 'graphite') {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#22232A');
    g.addColorStop(0.55, '#1B1C22');
    g.addColorStop(1, '#14151A');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (baseTheme === 'warm_carbon') {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#1B1715');
    g.addColorStop(0.55, '#141110');
    g.addColorStop(1, '#0E0C0B');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  if (baseTheme === 'soft_light') {
    const radius = Math.hypot(width, height) * 0.58;
    const g = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      radius * 0.06,
      width * 0.5,
      height * 0.5,
      radius
    );
    g.addColorStop(0, '#E4E6EC');
    g.addColorStop(0.62, '#DCDFE7');
    g.addColorStop(1, '#D4D7E0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  // pure_light
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, '#F8F9FB');
  g.addColorStop(0.6, '#F2F3F7');
  g.addColorStop(1, '#EAEDF3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

function drawBackgroundLighting(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  isDark: boolean,
  lightingId: ExportLightingId
) {
  if (lightingId === 'none') return;

  ctx.save();
  const { width, height } = spec;
  const maxDim = Math.max(width, height);

  if (lightingId === 'studio') {
    const keyRadius = maxDim * 0.72;
    const keyGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.14,
      keyRadius * 0.04,
      width * 0.5,
      height * 0.18,
      keyRadius
    );
    if (isDark) {
      keyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.075)');
      keyGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.025)');
      keyGrad.addColorStop(1, 'rgba(11, 11, 14, 0)');
    } else {
      keyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
      keyGrad.addColorStop(0.46, 'rgba(255, 255, 255, 0.28)');
      keyGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    ctx.fillStyle = keyGrad;
    ctx.fillRect(0, 0, width, height);

    const vigRadius = Math.hypot(width, height) * 0.58;
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      vigRadius * 0.34,
      width * 0.5,
      height * 0.5,
      vigRadius
    );
    if (isDark) {
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.72, 'rgba(0, 0, 0, 0.14)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
    } else {
      vig.addColorStop(0, 'rgba(20, 24, 36, 0)');
      vig.addColorStop(0.68, 'rgba(20, 24, 36, 0.055)');
      vig.addColorStop(1, 'rgba(20, 24, 36, 0.16)');
    }
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'accent') {
    const primaryRadius = maxDim * 0.7;
    const primary = ctx.createRadialGradient(
      width * 0.18,
      height * 0.95,
      primaryRadius * 0.04,
      width * 0.2,
      height * 0.93,
      primaryRadius
    );
    if (isDark) {
      primary.addColorStop(0, 'rgba(255, 85, 0, 0.18)');
      primary.addColorStop(0.44, 'rgba(255, 85, 0, 0.058)');
      primary.addColorStop(1, 'rgba(255, 85, 0, 0)');
    } else {
      primary.addColorStop(0, 'rgba(255, 85, 0, 0.24)');
      primary.addColorStop(0.45, 'rgba(255, 85, 0, 0.085)');
      primary.addColorStop(1, 'rgba(255, 85, 0, 0)');
    }
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, width, height);

    const secondaryRadius = maxDim * 0.52;
    const secondary = ctx.createRadialGradient(
      width * 0.92,
      height * 0.08,
      secondaryRadius * 0.02,
      width * 0.92,
      height * 0.08,
      secondaryRadius
    );
    if (isDark) {
      secondary.addColorStop(0, 'rgba(255, 85, 0, 0.075)');
      secondary.addColorStop(0.55, 'rgba(255, 85, 0, 0.02)');
      secondary.addColorStop(1, 'rgba(255, 85, 0, 0)');
    } else {
      secondary.addColorStop(0, 'rgba(255, 85, 0, 0.14)');
      secondary.addColorStop(0.55, 'rgba(255, 85, 0, 0.045)');
      secondary.addColorStop(1, 'rgba(255, 85, 0, 0)');
    }
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'dual') {
    const coolRadius = maxDim * 0.7;
    const cool = ctx.createRadialGradient(
      width * 0.06,
      height * 0.08,
      coolRadius * 0.03,
      width * 0.08,
      height * 0.1,
      coolRadius
    );
    if (isDark) {
      cool.addColorStop(0, 'rgba(96, 175, 255, 0.15)');
      cool.addColorStop(0.46, 'rgba(96, 175, 255, 0.05)');
      cool.addColorStop(1, 'rgba(96, 175, 255, 0)');
    } else {
      cool.addColorStop(0, 'rgba(38, 136, 255, 0.22)');
      cool.addColorStop(0.46, 'rgba(38, 136, 255, 0.08)');
      cool.addColorStop(1, 'rgba(38, 136, 255, 0)');
    }
    ctx.fillStyle = cool;
    ctx.fillRect(0, 0, width, height);

    const warmRadius = maxDim * 0.7;
    const warm = ctx.createRadialGradient(
      width * 0.94,
      height * 0.92,
      warmRadius * 0.03,
      width * 0.92,
      height * 0.9,
      warmRadius
    );
    if (isDark) {
      warm.addColorStop(0, 'rgba(255, 118, 46, 0.155)');
      warm.addColorStop(0.46, 'rgba(255, 118, 46, 0.05)');
      warm.addColorStop(1, 'rgba(255, 118, 46, 0)');
    } else {
      warm.addColorStop(0, 'rgba(255, 98, 22, 0.22)');
      warm.addColorStop(0.46, 'rgba(255, 98, 22, 0.08)');
      warm.addColorStop(1, 'rgba(255, 98, 22, 0)');
    }
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'top_spot') {
    // Focused cone spotlight from top center
    const cone = ctx.createRadialGradient(
      width * 0.5,
      -height * 0.08,
      maxDim * 0.02,
      width * 0.5,
      height * 0.24,
      maxDim * 0.62
    );
    if (isDark) {
      cone.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      cone.addColorStop(0.42, 'rgba(255, 255, 255, 0.045)');
      cone.addColorStop(1, 'rgba(255, 255, 255, 0)');
    } else {
      cone.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      cone.addColorStop(0.45, 'rgba(255, 255, 255, 0.34)');
      cone.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    ctx.fillStyle = cone;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'horizon') {
    // Soft horizontal floor-wash band along the lower horizon
    const band = ctx.createLinearGradient(0, height * 0.35, 0, height);
    if (isDark) {
      band.addColorStop(0, 'rgba(255, 85, 0, 0)');
      band.addColorStop(0.68, 'rgba(255, 85, 0, 0.055)');
      band.addColorStop(1, 'rgba(255, 85, 0, 0.16)');
    } else {
      band.addColorStop(0, 'rgba(255, 85, 0, 0)');
      band.addColorStop(0.7, 'rgba(255, 85, 0, 0.07)');
      band.addColorStop(1, 'rgba(255, 85, 0, 0.2)');
    }
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'rim_glow') {
    // Subtle left & right perimeter rim highlights
    const leftRim = ctx.createLinearGradient(0, 0, width * 0.28, 0);
    const rightRim = ctx.createLinearGradient(width, 0, width * 0.72, 0);
    if (isDark) {
      leftRim.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
      leftRim.addColorStop(1, 'rgba(255, 255, 255, 0)');
      rightRim.addColorStop(0, 'rgba(255, 85, 0, 0.12)');
      rightRim.addColorStop(1, 'rgba(255, 85, 0, 0)');
    } else {
      leftRim.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      leftRim.addColorStop(1, 'rgba(255, 255, 255, 0)');
      rightRim.addColorStop(0, 'rgba(255, 85, 0, 0.15)');
      rightRim.addColorStop(1, 'rgba(255, 85, 0, 0)');
    }
    ctx.fillStyle = leftRim;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = rightRim;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'vignette') {
    const vigRadius = Math.hypot(width, height) * 0.56;
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      vigRadius * 0.22,
      width * 0.5,
      height * 0.5,
      vigRadius
    );
    if (isDark) {
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.64)');
    } else {
      vig.addColorStop(0, 'rgba(18, 22, 34, 0)');
      vig.addColorStop(0.62, 'rgba(18, 22, 34, 0.08)');
      vig.addColorStop(1, 'rgba(18, 22, 34, 0.26)');
    }
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function drawBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  isDark: boolean,
  patternId: ExportPatternId,
  wordmarkImg: HTMLImageElement | null,
  symbolImg: HTMLImageElement | null
) {
  if (patternId === 'none') return;

  const { width, height } = spec;
  const lineSubtle = isDark ? 'rgba(255, 255, 255, 0.055)' : 'rgba(24, 24, 31, 0.11)';
  const lineMid = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(24, 24, 31, 0.19)';
  ctx.save();

  if (patternId === 'dots') {
    const pitch = 32;
    const offsetX = (width % pitch) / 2 || pitch / 2;
    const offsetY = (height % pitch) / 2 || pitch / 2;
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.085)' : 'rgba(24, 24, 31, 0.2)';
    for (let y = offsetY; y < height; y += pitch) {
      for (let x = offsetX; x < width; x += pitch) {
        ctx.beginPath();
        ctx.arc(x, y, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (patternId === 'blueprint') {
    const pitch = 64;
    const offsetX = Math.floor((width % pitch) / 2);
    const offsetY = Math.floor((height % pitch) / 2);

    ctx.strokeStyle = lineSubtle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x <= width; x += pitch) {
      const sx = x + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = offsetY; y <= height; y += pitch) {
      const sy = y + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    const insetX = Math.max(26, Math.round(spec.padX * 0.48));
    const insetY = Math.max(24, Math.round(spec.padTop * 0.55));
    const arm = 6;
    const corners: Array<[number, number]> = [
      [insetX, insetY],
      [width - insetX, insetY],
      [insetX, height - insetY],
      [width - insetX, height - insetY],
    ];
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(24, 24, 31, 0.28)';
    ctx.beginPath();
    corners.forEach(([cx, cy]) => {
      const sx = Math.round(cx) + 0.5;
      const sy = Math.round(cy) + 0.5;
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm);
      ctx.lineTo(sx, sy + arm);
    });
    ctx.stroke();
  } else if (patternId === 'diagonal') {
    const spacing = 18;
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.042)' : 'rgba(24, 24, 31, 0.095)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let offset = -height; offset < width + height; offset += spacing) {
      ctx.moveTo(offset, height);
      ctx.lineTo(offset + height, 0);
    }
    ctx.stroke();
  } else if (patternId === 'watermark') {
    const tintColor = isDark ? '#FFFFFF' : '#18181F';
    const tintedWordmark =
      wordmarkImg && wordmarkImg.naturalWidth > 0
        ? tintImageToCanvas(wordmarkImg, tintColor)
        : null;

    ctx.translate(width / 2, height / 2);
    ctx.rotate((-24 * Math.PI) / 180);
    ctx.globalAlpha = isDark ? 0.048 : 0.095;

    const diag = Math.hypot(width, height) * 0.68;

    if (tintedWordmark && tintedWordmark.width > 0 && tintedWordmark.height > 0) {
      const targetW = spec.id === 'story' || spec.id === 'wallpaper' ? 286 : 244;
      const scale = targetW / tintedWordmark.width;
      const drawW = tintedWordmark.width * scale;
      const drawH = tintedWordmark.height * scale;
      const stepX = drawW * 1.42;
      const stepY = Math.max(drawH * 2.75, 108);

      let rowIdx = 0;
      for (let y = -diag; y <= diag; y += stepY) {
        const shiftX = rowIdx % 2 === 1 ? stepX / 2 : 0;
        for (let x = -diag - stepX; x <= diag + stepX; x += stepX) {
          ctx.drawImage(tintedWordmark, x + shiftX - drawW / 2, y - drawH / 2, drawW, drawH);
        }
        rowIdx += 1;
      }
    } else {
      const fontSize = spec.id === 'story' || spec.id === 'wallpaper' ? 38 : 30;
      const tracking = fontSize * 0.08;
      ctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
      ctx.fillStyle = tintColor;
      ctx.textBaseline = 'middle';
      const textW = measureTrackedText(ctx, 'MOUSE DECK', tracking);
      const stepX = textW * 1.42;
      const stepY = fontSize * 3.1;

      let rowIdx = 0;
      for (let y = -diag; y <= diag; y += stepY) {
        const shiftX = rowIdx % 2 === 1 ? stepX / 2 : 0;
        for (let x = -diag - stepX; x <= diag + stepX; x += stepX) {
          drawTrackedText(ctx, 'MOUSE DECK', x + shiftX, y, tracking, 'center');
        }
        rowIdx += 1;
      }
    }
  } else if (patternId === 'symbol') {
    const tintColor = isDark ? '#FFFFFF' : '#18181F';
    const shortSide = Math.min(width, height);
    const targetBox = shortSide * 0.71;
    const tintedSymbol =
      symbolImg && symbolImg.naturalWidth > 0 ? tintImageToCanvas(symbolImg, tintColor) : null;

    if (tintedSymbol && tintedSymbol.width > 0 && tintedSymbol.height > 0) {
      ctx.globalAlpha = isDark ? 0.06 : 0.1;
      const ratio = Math.min(targetBox / tintedSymbol.width, targetBox / tintedSymbol.height);
      const drawW = tintedSymbol.width * ratio;
      const drawH = tintedSymbol.height * ratio;
      ctx.drawImage(tintedSymbol, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    } else {
      drawMouseDeckSymbolPath(
        ctx,
        width / 2,
        height / 2,
        targetBox,
        tintColor,
        isDark ? 0.06 : 0.1
      );
    }
  } else if (patternId === 'typo') {
    const label = 'MOUSE DECK';
    const baseSize = 100;
    ctx.font = `800 ${baseSize}px ${FONT_DISPLAY}`;
    const baseTrack = 4;
    const baseW = measureTrackedText(ctx, label, baseTrack);
    const targetW = width * 0.96;
    const fittedSize = Math.max(64, (targetW / Math.max(1, baseW)) * baseSize);
    const fittedTrack = fittedSize * 0.04;

    ctx.font = `800 ${fittedSize}px ${FONT_DISPLAY}`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.038)' : 'rgba(24, 24, 31, 0.09)';
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.028)' : 'rgba(24, 24, 31, 0.05)';
    drawTrackedText(ctx, label, width / 2, height * 0.5, fittedTrack, 'center', 1);
  } else if (patternId === 'contour') {
    // Topographic organic contour waves
    ctx.strokeStyle = lineSubtle;
    ctx.lineWidth = 1.1;
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      const baseY = (height / (bands - 1)) * i;
      ctx.beginPath();
      for (let x = -20; x <= width + 20; x += 24) {
        const wave =
          Math.sin(x * 0.0045 + i * 0.58) * 28 +
          Math.cos(x * 0.009 - i * 0.35) * 14 +
          Math.sin((x + i * 40) * 0.0022) * 18;
        const y = baseY + wave;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (patternId === 'honeycomb') {
    const r = 30;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    ctx.strokeStyle = lineSubtle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let col = -1; col * dx < width + r * 2; col++) {
      const cx = col * dx;
      const yOffset = col % 2 === 0 ? 0 : dy / 2;
      for (let row = -1; row * dy < height + r * 2; row++) {
        const cy = row * dy + yOffset;
        for (let k = 0; k < 6; k++) {
          const angle = (Math.PI / 3) * k;
          const px = cx + r * Math.cos(angle);
          const py = cy + r * Math.sin(angle);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }
    ctx.stroke();
  } else if (patternId === 'crosshair') {
    const pitch = 72;
    const arm = 4.5;
    const offsetX = Math.floor((width % pitch) / 2);
    const offsetY = Math.floor((height % pitch) / 2);
    ctx.strokeStyle = lineMid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = offsetY; y <= height; y += pitch) {
      for (let x = offsetX; x <= width; x += pitch) {
        const sx = x + 0.5;
        const sy = y + 0.5;
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
      }
    }
    ctx.stroke();
  } else if (patternId === 'radial_rings') {
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(width, height) * 0.56;
    const step = Math.max(46, Math.round(Math.min(width, height) * 0.085));
    ctx.strokeStyle = lineSubtle;
    ctx.lineWidth = 1;
    for (let r = step; r < maxR; r += step) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(24, 24, 31, 0.07)';
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.stroke();
  } else if (patternId === 'iso_grid') {
    const spacing = 46;
    const slope = Math.tan(Math.PI / 6); // 30 deg
    ctx.strokeStyle = lineSubtle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = -width * slope; y < height + width * slope; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y + width * slope);
      ctx.moveTo(0, y);
      ctx.lineTo(width, y - width * slope);
    }
    for (let x = 0; x <= width; x += spacing * Math.cos(Math.PI / 6) * 2) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    ctx.stroke();
  } else if (patternId === 'corner_frame') {
    const mX = Math.max(26, Math.round(spec.padX * 0.45));
    const mY = Math.max(22, Math.round(spec.padTop * 0.48));
    const len = Math.max(28, Math.round(Math.min(width, height) * 0.055));
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(24, 24, 31, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(mX, mY + len);
    ctx.lineTo(mX, mY);
    ctx.lineTo(mX + len, mY);
    // Top-right
    ctx.moveTo(width - mX - len, mY);
    ctx.lineTo(width - mX, mY);
    ctx.lineTo(width - mX, mY + len);
    // Bottom-left
    ctx.moveTo(mX, height - mY - len);
    ctx.lineTo(mX, height - mY);
    ctx.lineTo(mX + len, height - mY);
    // Bottom-right
    ctx.moveTo(width - mX - len, height - mY);
    ctx.lineTo(width - mX, height - mY);
    ctx.lineTo(width - mX, height - mY - len);
    ctx.stroke();

    // Subtle thin inner border hairline
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(24, 24, 31, 0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mX + 0.5, mY + 0.5, width - mX * 2 - 1, height - mY * 2 - 1);
  } else if (patternId === 'micro_ruler') {
    const tickStep = 14;
    const majorEvery = 5;
    ctx.strokeStyle = lineMid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Top & bottom edge ticks
    for (let x = tickStep, idx = 1; x < width; x += tickStep, idx++) {
      const len = idx % majorEvery === 0 ? 11 : 5;
      const sx = x + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, len);
      ctx.moveTo(sx, height);
      ctx.lineTo(sx, height - len);
    }
    // Left & right edge ticks
    for (let y = tickStep, idx = 1; y < height; y += tickStep, idx++) {
      const len = idx % majorEvery === 0 ? 11 : 5;
      const sy = y + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(len, sy);
      ctx.moveTo(width, sy);
      ctx.lineTo(width - len, sy);
    }
    ctx.stroke();
  }

  ctx.restore();
}

function computeGridLayout(count: number, template: ExportTemplateId): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (template === 'header') {
    if (count <= 6) return { cols: count, rows: 1 };
    if (count <= 12) return { cols: Math.ceil(count / 2), rows: 2 };
    return { cols: 6, rows: Math.ceil(count / 6) };
  }
  if (template === 'x' || template === 'wallpaper') {
    if (count <= 4) return { cols: count, rows: 1 };
    if (count <= 8) return { cols: 4, rows: 2 };
    if (count <= 12) return { cols: 4, rows: 3 };
    return { cols: 5, rows: Math.ceil(count / 5) };
  }
  if (template === 'square') {
    if (count === 2) return { cols: 2, rows: 1 };
    if (count <= 4) return { cols: 2, rows: 2 };
    if (count <= 6) return { cols: 3, rows: 2 };
    if (count <= 9) return { cols: 3, rows: 3 };
    return { cols: 4, rows: Math.ceil(count / 4) };
  }
  if (template === 'portrait') {
    if (count === 2) return { cols: 2, rows: 1 };
    if (count <= 4) return { cols: 2, rows: 2 };
    if (count <= 6) return { cols: 2, rows: 3 };
    if (count <= 9) return { cols: 3, rows: 3 };
    return { cols: 3, rows: Math.ceil(count / 3) };
  }
  // story (1080 x 1920)
  if (count === 2) return { cols: 1, rows: 2 };
  if (count <= 6) return { cols: 2, rows: Math.ceil(count / 2) };
  return { cols: 3, rows: Math.ceil(count / 3) };
}

export const CollectionExportPage: React.FC<CollectionExportPageProps> = ({
  devices,
  onBack,
}) => {
  const { t, lang } = useI18n();
  const isJa = lang === 'ja';

  const [templateId, setTemplateId] = useState<ExportTemplateId>('x');
  const [baseTheme, setBaseTheme] = useState<ExportBaseTheme>('dark');
  const [lightingId, setLightingId] = useState<ExportLightingId>('studio');
  const [patternId, setPatternId] = useState<ExportPatternId>('none');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');
  const [isRendering, setIsRendering] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const saveFeedbackTimerRef = useRef<number | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const renderSeqRef = useRef(0);

  const visibleDevices = useMemo(() => devices.slice(0, 15), [devices]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (saveFeedbackTimerRef.current !== null) {
        window.clearTimeout(saveFeedbackTimerRef.current);
      }
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, [onBack]);

  const renderCanvas = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const seq = ++renderSeqRef.current;
    const spec = TEMPLATES[templateId];
    const isDark = !isLightBaseTheme(baseTheme);

    setIsRendering(true);

    let hasExtraBoldWebFont = false;
    try {
      if (typeof document !== 'undefined' && document.fonts) {
        await Promise.allSettled([
          document.fonts.load(`800 ${spec.wordmarkFallbackSize}px "Plus Jakarta Sans"`),
          document.fonts.load(`600 ${spec.titleSize}px "Plus Jakarta Sans"`),
          document.fonts.ready,
        ]);
        hasExtraBoldWebFont = document.fonts.check(
          `800 ${spec.wordmarkFallbackSize}px "Plus Jakarta Sans"`
        );
      }
    } catch {
      // Ignore font loading failures gracefully
    }

    const [mouseImgs, logoImgs, lockupImg, wordmarkImg, symbolImg] = await Promise.all([
      Promise.all(
        visibleDevices.map((d) =>
          loadImage(d.customImageDataUrl || d.presetImageUrl || d.imageUrl || d.spec?.imageUrl || '')
        )
      ),
      Promise.all(
        visibleDevices.map((d) => {
          const logoPath = getBrandLogoPath(d.brand || d.spec?.brand, 'full');
          return logoPath ? loadImage(logoPath) : Promise.resolve(null);
        })
      ),
      loadImage(BRAND_LOCKUP_SRC),
      patternId === 'watermark' ? loadImage(BRAND_WORDMARK_SRC) : Promise.resolve(null),
      patternId === 'symbol' ? loadImage(BRAND_SYMBOL_SRC) : Promise.resolve(null),
    ]);

    if (seq !== renderSeqRef.current) return;

    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Base Surface
    drawBackgroundBase(ctx, spec, baseTheme);

    // 2. Ambient Lighting Layer
    drawBackgroundLighting(ctx, spec, isDark, lightingId);

    // 3. Background Pattern Layer
    drawBackgroundPattern(ctx, spec, isDark, patternId, wordmarkImg, symbolImg);

    const textPrimary = isDark ? 'rgba(244, 244, 246, 0.94)' : 'rgba(24, 24, 31, 0.94)';
    const textTitle = isDark ? 'rgba(244, 244, 246, 0.74)' : 'rgba(24, 24, 31, 0.74)';
    const textSecondary = isDark ? 'rgba(142, 142, 150, 0.86)' : 'rgba(84, 86, 98, 0.9)';
    const textMuted = isDark ? 'rgba(142, 142, 150, 0.72)' : 'rgba(84, 86, 98, 0.78)';
    const logoTintColor = '#18181F';
    const symbolFallbackColor = isDark ? '#F4F4F6' : '#18181F';

    // 4. Single-line English Title (top-left)
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.fillStyle = textTitle;
    ctx.font = `600 ${spec.titleSize}px ${FONT_DISPLAY}`;
    drawTrackedText(
      ctx,
      'MY MOUSE COLLECTION',
      spec.padX,
      spec.padTop,
      spec.titleTracking,
      'left'
    );
    ctx.restore();

    const stageTop = spec.padTop + spec.headerReserve;
    const stageBottom = spec.height - spec.padBottom - spec.footerReserve;
    const availW = spec.width - spec.padX * 2;
    const availH = Math.max(180, stageBottom - stageTop);

    const drawBrandLogoOrText = (
      logoImg: HTMLImageElement | null,
      brandLabel: string,
      cx: number,
      topY: number,
      maxW: number,
      maxH: number,
      fallbackFontSize: number,
      fallbackTracking: number,
      alphaDark: number,
      alphaLight: number
    ): boolean => {
      if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
        const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight);
        const drawW = logoImg.naturalWidth * ratio;
        const drawH = logoImg.naturalHeight * ratio;
        const source = isDark ? logoImg : tintImageToCanvas(logoImg, logoTintColor) ?? logoImg;
        ctx.save();
        ctx.globalAlpha = isDark ? alphaDark : alphaLight;
        ctx.drawImage(source, cx - drawW / 2, topY + (maxH - drawH) / 2, drawW, drawH);
        ctx.restore();
        return true;
      }
      if (brandLabel) {
        ctx.save();
        ctx.textBaseline = 'top';
        ctx.fillStyle = textMuted;
        ctx.font = `600 ${fallbackFontSize}px ${FONT_DISPLAY}`;
        drawTrackedText(ctx, brandLabel.toUpperCase(), cx, topY + 2, fallbackTracking, 'center');
        ctx.restore();
        return true;
      }
      return false;
    };

    const applyMouseShadow = (blurDark: number, yDark: number, blurLight: number, yLight: number) => {
      if (isDark) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.76)';
        ctx.shadowBlur = blurDark;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = yDark;
      } else {
        ctx.shadowColor = 'rgba(15, 15, 22, 0.17)';
        ctx.shadowBlur = blurLight;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = yLight;
      }
    };

    const isWideHeader = templateId === 'header';
    const scaleFactor = Math.min(spec.width, spec.height) / 675;

    if (visibleDevices.length === 0) {
      drawMouseDeckSymbolPath(
        ctx,
        spec.width / 2,
        stageTop + availH * 0.44,
        Math.min(availW, availH) * 0.28,
        symbolFallbackColor,
        0.18
      );
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textSecondary;
      ctx.font = `500 ${Math.round(18 * Math.max(0.9, scaleFactor * 0.85))}px ${FONT_SANS}`;
      ctx.fillText(t.collection.exportDialog.emptyNotice, spec.width / 2, stageTop + availH * 0.72);
      ctx.restore();
    } else if (visibleDevices.length === 1) {
      const device = visibleDevices[0];
      const mouseImg = mouseImgs[0];
      const logoImg = logoImgs[0];
      const brandLabel = (device.brand || device.spec?.brand || '').trim();
      const { model, edition } = splitDisplayName(device.displayName);

      const centerX = spec.width / 2;
      const modelFontSize = isWideHeader
        ? 18
        : Math.round(Math.min(34, Math.max(20, 22 * Math.pow(scaleFactor, 0.5))));
      const editionFontSize = Math.round(modelFontSize * 0.64);
      const logoMaxH = isWideHeader ? 16 : Math.round(modelFontSize * 0.9);
      const logoMaxW = logoMaxH * 7.2;

      const hasBrand = Boolean((logoImg && logoImg.naturalWidth > 0) || brandLabel);
      const brandGap = hasBrand ? (isWideHeader ? 8 : 14) : 0;
      const editionGap = edition ? (isWideHeader ? 5 : 8) : 0;
      const placardH =
        (hasBrand ? logoMaxH + brandGap : 0) +
        modelFontSize * 1.25 +
        (edition ? editionGap + editionFontSize * 1.25 : 0);

      const mouseToPlacardGap = isWideHeader ? 14 : Math.round(24 * Math.max(1, scaleFactor * 0.75));
      const maxHeroH = Math.max(120, Math.min(availH - placardH - mouseToPlacardGap, availH * 0.78));
      const maxHeroW = Math.min(availW * 0.86, spec.width * 0.62);

      const totalBlockH = maxHeroH + mouseToPlacardGap + placardH;
      const blockTopY = stageTop + (availH - totalBlockH) / 2;
      const mouseCenterY = blockTopY + maxHeroH / 2;

      if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
        const scale = Math.min(maxHeroW / mouseImg.naturalWidth, maxHeroH / mouseImg.naturalHeight);
        const drawW = mouseImg.naturalWidth * scale;
        const drawH = mouseImg.naturalHeight * scale;
        ctx.save();
        applyMouseShadow(46, 18, 26, 12);
        ctx.drawImage(mouseImg, centerX - drawW / 2, mouseCenterY - drawH / 2, drawW, drawH);
        ctx.restore();
      } else {
        drawMouseDeckSymbolPath(
          ctx,
          centerX,
          mouseCenterY,
          Math.min(maxHeroW, maxHeroH) * 0.42,
          symbolFallbackColor,
          0.18
        );
      }

      let cursorY = blockTopY + maxHeroH + mouseToPlacardGap;
      const drewBrand = drawBrandLogoOrText(
        logoImg,
        brandLabel,
        centerX,
        cursorY,
        logoMaxW,
        logoMaxH,
        Math.round(modelFontSize * 0.55),
        2.4,
        0.64,
        0.74
      );
      if (drewBrand) cursorY += logoMaxH + brandGap;

      ctx.save();
      ctx.textBaseline = 'top';
      ctx.fillStyle = textPrimary;
      ctx.font = `500 ${modelFontSize}px ${FONT_SANS}`;
      const usedLines = drawWrappedTrackedText(
        ctx,
        model,
        centerX,
        cursorY,
        availW * 0.82,
        modelFontSize * 1.24,
        2,
        modelFontSize * 0.04,
        'center'
      );
      if (edition) {
        ctx.fillStyle = textSecondary;
        ctx.font = `400 ${editionFontSize}px ${FONT_SANS}`;
        drawWrappedTrackedText(
          ctx,
          edition,
          centerX,
          cursorY + usedLines * modelFontSize * 1.24 + editionGap,
          availW * 0.78,
          editionFontSize * 1.25,
          1,
          editionFontSize * 0.04,
          'center'
        );
      }
      ctx.restore();
    } else {
      const count = visibleDevices.length;
      const { cols, rows } = computeGridLayout(count, templateId);
      const isDuo = count === 2;

      const gridW = availW;
      const gridH = availH;
      const gridOriginX = spec.padX;
      const gridOriginY = stageTop;

      const gapX = isWideHeader ? 26 : isDuo ? 48 : count <= 4 ? 34 : 26;
      const gapY = isWideHeader ? 18 : isDuo ? 48 : templateId === 'story' ? 42 : 30;

      const cellW = (gridW - gapX * (cols - 1)) / cols;
      const cellH = (gridH - gapY * (rows - 1)) / rows;

      visibleDevices.forEach((device, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const itemsInRow = row === rows - 1 ? count - row * cols : cols;
        const rowTotalW = itemsInRow * cellW + Math.max(0, itemsInRow - 1) * gapX;
        const rowOffsetX = (gridW - rowTotalW) / 2;

        const x = gridOriginX + rowOffsetX + col * (cellW + gapX);
        const y = gridOriginY + row * (cellH + gapY);
        const centerX = x + cellW / 2;

        const brandLabel = (device.brand || device.spec?.brand || '').trim();
        const logoImg = logoImgs[idx];
        const { model, edition } = splitDisplayName(device.displayName);

        const modelFontSize = isDuo
          ? Math.max(15, Math.min(24, Math.round(cellW * 0.042)))
          : Math.max(11, Math.min(18, Math.round(cellW * 0.056)));
        const editionFontSize = Math.max(10, Math.round(modelFontSize * 0.78));
        const logoMaxH = isDuo
          ? Math.max(14, Math.min(22, cellH * 0.045))
          : Math.max(10, Math.min(16, cellH * 0.055));
        const logoMaxW = Math.min(isDuo ? 140 : 108, cellW * 0.5);

        const hasBrand = Boolean((logoImg && logoImg.naturalWidth > 0) || brandLabel);
        const brandToNameGap = hasBrand ? (isDuo ? 10 : 6) : 0;
        const placardH =
          (hasBrand ? logoMaxH + brandToNameGap : 0) +
          (edition
            ? modelFontSize * 1.28 + editionFontSize * 1.35 + 3
            : modelFontSize * 2.1);

        const mouseToPlacardGap = isWideHeader
          ? 10
          : isDuo
            ? 20
            : Math.max(10, Math.min(18, cellH * 0.06));
        const imgAreaW = Math.max(52, cellW * 0.88);
        const imgAreaH = Math.max(56, cellH - placardH - mouseToPlacardGap);
        const mouseCenterY = y + imgAreaH / 2;

        const mouseImg = mouseImgs[idx];
        const fillFactor = isDuo ? 0.92 : 0.88;
        if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
          const scale = Math.min(
            (imgAreaW * fillFactor) / mouseImg.naturalWidth,
            (imgAreaH * fillFactor) / mouseImg.naturalHeight
          );
          const drawW = mouseImg.naturalWidth * scale;
          const drawH = mouseImg.naturalHeight * scale;
          ctx.save();
          applyMouseShadow(isDuo ? 34 : 22, isDuo ? 14 : 9, isDuo ? 20 : 14, isDuo ? 9 : 6);
          ctx.drawImage(mouseImg, centerX - drawW / 2, mouseCenterY - drawH / 2, drawW, drawH);
          ctx.restore();
        } else {
          drawMouseDeckSymbolPath(
            ctx,
            centerX,
            mouseCenterY,
            Math.min(imgAreaW, imgAreaH) * 0.4,
            symbolFallbackColor,
            0.18
          );
        }

        let cursorY = y + imgAreaH + mouseToPlacardGap;
        const drewBrand = drawBrandLogoOrText(
          logoImg,
          brandLabel,
          centerX,
          cursorY,
          logoMaxW,
          logoMaxH,
          Math.max(9, Math.min(12, Math.round(modelFontSize * 0.68))),
          1.8,
          0.6,
          0.72
        );
        if (drewBrand) cursorY += logoMaxH + brandToNameGap;

        const modelTracking = Math.max(0.35, modelFontSize * 0.035);
        ctx.save();
        ctx.textBaseline = 'top';
        ctx.fillStyle = textPrimary;
        ctx.font = `500 ${modelFontSize}px ${FONT_SANS}`;

        if (edition) {
          const usedLines = drawWrappedTrackedText(
            ctx,
            model,
            centerX,
            cursorY,
            cellW * 0.94,
            modelFontSize * 1.24,
            1,
            modelTracking,
            'center'
          );
          ctx.fillStyle = textSecondary;
          ctx.font = `400 ${editionFontSize}px ${FONT_SANS}`;
          drawWrappedTrackedText(
            ctx,
            edition,
            centerX,
            cursorY + usedLines * modelFontSize * 1.28 + 3,
            cellW * 0.92,
            editionFontSize * 1.24,
            1,
            Math.max(0.3, editionFontSize * 0.03),
            'center'
          );
        } else {
          drawWrappedTrackedText(
            ctx,
            model,
            centerX,
            cursorY,
            cellW * 0.94,
            modelFontSize * 1.26,
            2,
            modelTracking,
            'center'
          );
        }
        ctx.restore();
      });
    }

    // 6. Bottom-Right Official Lockup
    const lockupRightX = spec.width - spec.padX;
    const lockupBottomY = spec.height - spec.padBottom;

    if (lockupImg && lockupImg.naturalWidth > 0 && lockupImg.naturalHeight > 0) {
      const ratio = Math.min(
        spec.lockupMaxW / lockupImg.naturalWidth,
        spec.lockupMaxH / lockupImg.naturalHeight
      );
      const drawW = lockupImg.naturalWidth * ratio;
      const drawH = lockupImg.naturalHeight * ratio;
      const source = isDark
        ? lockupImg
        : tintImageToCanvas(lockupImg, logoTintColor) ?? lockupImg;
      ctx.save();
      ctx.globalAlpha = isDark ? 0.94 : 0.92;
      ctx.drawImage(source, lockupRightX - drawW, lockupBottomY - drawH, drawW, drawH);
      ctx.restore();
    } else {
      ctx.save();
      const fg = isDark ? '#F4F4F6' : '#141418';
      ctx.font = `800 ${spec.wordmarkFallbackSize}px ${FONT_DISPLAY}`;
      ctx.fillStyle = fg;
      ctx.strokeStyle = fg;
      ctx.textBaseline = 'alphabetic';
      const reinforceStroke = hasExtraBoldWebFont ? 0 : spec.wordmarkFallbackSize * 0.024;
      drawTrackedText(
        ctx,
        'MOUSE DECK',
        lockupRightX,
        lockupBottomY - 3,
        spec.wordmarkFallbackTracking,
        'right',
        reinforceStroke
      );
      ctx.restore();
    }

    setIsRendering(false);
  }, [
    baseTheme,
    lightingId,
    patternId,
    t.collection.exportDialog.emptyNotice,
    templateId,
    visibleDevices,
  ]);

  useEffect(() => {
    void renderCanvas();
  }, [renderCanvas]);

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isSaving) return;
    setIsSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) return;

      const filename = `mouse-deck-collection-${templateId}-${baseTheme}-${patternId}.png`;
      const api = mouseApi as MouseApiWithSavePng;
      let didSave = false;

      if (typeof api.savePngFile === 'function') {
        const result = await api.savePngFile(filename, blob);
        if (result === 'saved') didSave = true;
      } else {
        const objectUrl = URL.createObjectURL(blob);
        try {
          const link = document.createElement('a');
          link.download = filename;
          link.href = objectUrl;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          didSave = true;
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        }
      }

      if (didSave) {
        setSaveStatus('saved');
        if (saveFeedbackTimerRef.current !== null) {
          window.clearTimeout(saveFeedbackTimerRef.current);
        }
        saveFeedbackTimerRef.current = window.setTimeout(() => {
          setSaveStatus('idle');
          saveFeedbackTimerRef.current = null;
        }, 2200);
      }
    } catch {
      // Ignore tainted canvas / download errors
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
        setCopyStatus('error');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopyStatus('copied');
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setCopyStatus('idle');
        copyFeedbackTimerRef.current = null;
      }, 2200);
    } catch {
      setCopyStatus('error');
    }
  };

  const templateOptions: Array<{ id: ExportTemplateId; label: string; sizeText: string }> = [
    { id: 'x', label: isJa ? 'X投稿 16:9' : 'X Post 16:9', sizeText: '1200×675' },
    { id: 'wallpaper', label: isJa ? '壁紙 16:9' : 'Wallpaper 16:9', sizeText: '1920×1080' },
    { id: 'header', label: isJa ? 'Xヘッダー 3:1' : 'X Header 3:1', sizeText: '1500×500' },
    { id: 'square', label: isJa ? '正方形 1:1' : 'Square 1:1', sizeText: '1080×1080' },
    { id: 'portrait', label: isJa ? 'ポートレート 4:5' : 'Portrait 4:5', sizeText: '1080×1350' },
    { id: 'story', label: isJa ? 'ストーリー 9:16' : 'Story 9:16', sizeText: '1080×1920' },
  ];

  const baseThemeOptions: Array<{ id: ExportBaseTheme; label: string; swatchHex: string }> = [
    { id: 'dark', label: isJa ? 'ダーク' : 'Dark', swatchHex: '#0D0D11' },
    { id: 'pure_black', label: isJa ? 'ピュアブラック' : 'Pure Black', swatchHex: '#000000' },
    { id: 'midnight', label: isJa ? 'ミッドナイト' : 'Midnight', swatchHex: '#0D1526' },
    { id: 'graphite', label: isJa ? 'グラファイト' : 'Graphite', swatchHex: '#22232A' },
    { id: 'warm_carbon', label: isJa ? 'ウォームカーボン' : 'Warm Carbon', swatchHex: '#1B1715' },
    { id: 'soft_light', label: isJa ? 'ソフトライト' : 'Soft Light', swatchHex: '#DFE2EA' },
    { id: 'pure_light', label: isJa ? 'ピュアライト' : 'Pure Light', swatchHex: '#F7F8FA' },
  ];

  const lightingOptions: Array<{ id: ExportLightingId; label: string }> = [
    { id: 'none', label: isJa ? 'なし' : 'None' },
    { id: 'studio', label: isJa ? 'スタジオ' : 'Studio' },
    { id: 'accent', label: isJa ? 'アクセント' : 'Accent' },
    { id: 'dual', label: isJa ? 'デュアル' : 'Dual' },
    { id: 'top_spot', label: isJa ? 'トップスポット' : 'Top Spot' },
    { id: 'horizon', label: isJa ? 'ホライゾン' : 'Horizon' },
    { id: 'rim_glow', label: isJa ? 'リムグロウ' : 'Rim Glow' },
    { id: 'vignette', label: isJa ? 'ビネット' : 'Vignette' },
  ];

  const patternOptions: Array<{ id: ExportPatternId; label: string }> = [
    { id: 'none', label: isJa ? 'なし' : 'None' },
    { id: 'watermark', label: isJa ? 'ワードマーク' : 'Wordmark' },
    { id: 'symbol', label: isJa ? 'シンボル' : 'Symbol' },
    { id: 'dots', label: isJa ? 'ドット' : 'Dots' },
    { id: 'blueprint', label: isJa ? 'ブループリント' : 'Blueprint' },
    { id: 'diagonal', label: isJa ? 'ダイアゴナル' : 'Diagonal' },
    { id: 'typo', label: isJa ? 'タイポ' : 'Typo' },
    { id: 'contour', label: isJa ? '等高線' : 'Contour' },
    { id: 'honeycomb', label: isJa ? 'ハニカム' : 'Honeycomb' },
    { id: 'crosshair', label: isJa ? 'クロスヘア' : 'Crosshair' },
    { id: 'radial_rings', label: isJa ? 'ラジアルリング' : 'Radial Rings' },
    { id: 'iso_grid', label: isJa ? 'アイソメグリッド' : 'Isometric' },
    { id: 'corner_frame', label: isJa ? 'コーナーフレーム' : 'Corner Frame' },
    { id: 'micro_ruler', label: isJa ? 'マイクロルーラー' : 'Micro Ruler' },
  ];

  const activeSpec = TEMPLATES[templateId];

  return (
    <div
      data-testid="collection-export-page"
      className="min-h-screen bg-[#111113] text-[#F4F4F6] flex flex-col"
    >
      {/* Top Bar: Borderless Back Button + Clean Title */}
      <header className="w-full h-16 px-6 md:px-10 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-5 min-w-0">
          <button
            type="button"
            data-testid="export-page-back-btn"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 py-1 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{isJa ? '戻る' : 'Back'}</span>
          </button>

          <span className="h-4 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />

          <h1 className="text-sm font-semibold tracking-[-0.01em] text-[#F4F4F6] truncate">
            {isJa ? 'コレクション画像を書き出し' : 'Export Collection Image'}
          </h1>
        </div>

        <span className="text-xs font-medium tabular-nums text-[#71717A] shrink-0">
          {activeSpec.width} × {activeSpec.height}
        </span>
      </header>

      {/* Main Two-Column Studio Layout */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left: Large Real-time Canvas Preview Stage */}
        <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-12 bg-[#0D0D10] min-h-[340px] lg:min-h-0">
          <div className="relative w-full h-full flex items-center justify-center">
            <canvas
              ref={canvasRef}
              data-testid="collection-export-canvas"
              className={`max-w-full max-h-[68vh] lg:max-h-[calc(100vh-140px)] w-auto h-auto shadow-[0_28px_72px_rgba(0,0,0,0.72)] transition-opacity duration-200 ${
                isRendering ? 'opacity-80' : 'opacity-100'
              }`}
            />
          </div>
        </div>

        {/* Right: Clean Borderless Settings Sidebar + Actions */}
        <aside className="w-full lg:w-[360px] xl:w-[390px] lg:border-l lg:border-white/[0.08] bg-[#111113] flex flex-col shrink-0">
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
            {/* 1. Aspect Ratio / Size (6) */}
            <section className="space-y-3">
              <div className="text-[11px] font-medium tracking-[0.04em] text-[#8E8E96]">
                {isJa ? 'サイズ比率' : 'Aspect Ratio'}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {templateOptions.map((opt) => {
                  const selected = templateId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`export-template-${opt.id}`}
                      onClick={() => setTemplateId(opt.id)}
                      className={`group text-left py-1.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                        selected ? 'text-[#FF5500]' : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1 h-3.5 transition-colors ${
                            selected ? 'bg-[#FF5500]' : 'bg-white/10 group-hover:bg-white/25'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{opt.label}</div>
                          <div className="text-[10px] tabular-nums text-[#71717A]">{opt.sizeText}</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Base Color (7) */}
            <section className="space-y-3 pt-6 border-t border-white/[0.06]">
              <div className="text-[11px] font-medium tracking-[0.04em] text-[#8E8E96]">
                {isJa ? 'ベース色' : 'Base Color'}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {baseThemeOptions.map((opt) => {
                  const selected = baseTheme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`export-theme-${opt.id}`}
                      onClick={() => setBaseTheme(opt.id)}
                      className={`flex items-center gap-2.5 py-1 text-left text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                        selected ? 'text-[#FF5500]' : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                        style={{ backgroundColor: opt.swatchHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Lighting (8) */}
            <section className="space-y-3 pt-6 border-t border-white/[0.06]">
              <div className="text-[11px] font-medium tracking-[0.04em] text-[#8E8E96]">
                {isJa ? 'ライティング' : 'Lighting'}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {lightingOptions.map((opt) => {
                  const selected = lightingId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`export-lighting-${opt.id}`}
                      onClick={() => setLightingId(opt.id)}
                      className={`flex items-center gap-2 py-1 text-left text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                        selected ? 'text-[#FF5500]' : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                          selected ? 'bg-[#FF5500] opacity-100' : 'bg-white/20 opacity-40'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4. Background Pattern (14) */}
            <section className="space-y-3 pt-6 border-t border-white/[0.06]">
              <div className="text-[11px] font-medium tracking-[0.04em] text-[#8E8E96]">
                {isJa ? '背景パターン' : 'Pattern'}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                {patternOptions.map((opt) => {
                  const selected = patternId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`export-pattern-${opt.id}`}
                      onClick={() => setPatternId(opt.id)}
                      className={`flex items-center gap-2 py-1 text-left text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                        selected ? 'text-[#FF5500]' : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                          selected ? 'bg-[#FF5500] opacity-100' : 'bg-white/20 opacity-40'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Bottom Export Actions */}
          <div className="px-6 py-5 border-t border-white/[0.08] flex flex-col gap-3 shrink-0">
            <button
              type="button"
              data-testid="export-save-png-btn"
              disabled={isSaving || visibleDevices.length === 0}
              onClick={() => void handleDownloadPng()}
              className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#ff661a] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold text-[#111113] inline-flex items-center justify-center gap-2 active:scale-[0.985] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
            >
              {saveStatus === 'saved' ? (
                <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
              )}
              <span>{isJa ? '画像を保存' : 'Save Image'}</span>
            </button>

            <button
              type="button"
              data-testid="export-copy-clipboard-btn"
              disabled={visibleDevices.length === 0}
              onClick={() => void handleCopyImage()}
              className="w-full py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {copyStatus === 'copied' ? (
                <Check className="w-3.5 h-3.5 shrink-0 text-[#22C55E]" strokeWidth={2.2} />
              ) : (
                <Copy className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              )}
              <span>{isJa ? 'クリップボードにコピー' : 'Copy to Clipboard'}</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
