import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, Image as ImageIcon, X } from 'lucide-react';
import { CollectionDeviceView } from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { getBrandLogoPath } from '../utils/brandLogos';
import { useI18n } from '../i18n';

type MouseApiWithSavePng = typeof mouseApi & {
  savePngFile?: (filename: string, blob: Blob) => Promise<'saved' | 'cancelled' | string | void>;
};

export interface CollectionExportModalProps {
  open: boolean;
  devices: CollectionDeviceView[];
  onClose: () => void;
}

type ExportTemplateId = 'x' | 'square' | 'story';
type ExportBaseTheme = 'dark' | 'light';
type ExportPatternId = 'none' | 'watermark' | 'symbol' | 'dots' | 'blueprint' | 'diagonal' | 'typo';
type ExportLightingId = 'none' | 'studio' | 'accent' | 'dual';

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

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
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

/**
 * Recolors a silhouette/white logo image onto an offscreen canvas using `source-in`
 * so white dark-mode brand assets remain crisp on light backgrounds or tinted watermarks.
 */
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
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

function drawMouseFallbackSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  isDark: boolean
) {
  ctx.save();
  const w = size * 0.44;
  const h = size * 0.72;
  drawRoundedRect(ctx, cx - w / 2, cy - h / 2, w, h, w * 0.46);
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(20, 20, 24, 0.045)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = isDark ? 'rgba(244, 244, 246, 0.22)' : 'rgba(20, 20, 24, 0.22)';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2 + 4);
  ctx.lineTo(cx, cy - h * 0.06);
  ctx.strokeStyle = isDark ? 'rgba(244, 244, 246, 0.16)' : 'rgba(20, 20, 24, 0.15)';
  ctx.stroke();

  drawRoundedRect(ctx, cx - w * 0.08, cy - h * 0.31, w * 0.16, h * 0.16, w * 0.07);
  ctx.fillStyle = isDark ? 'rgba(244, 244, 246, 0.38)' : 'rgba(20, 20, 24, 0.34)';
  ctx.fill();
  ctx.restore();
}

function drawBackgroundBase(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  isDark: boolean
) {
  if (isDark) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, spec.height);
    bgGrad.addColorStop(0, '#101014');
    bgGrad.addColorStop(0.5, '#0D0D11');
    bgGrad.addColorStop(1, '#0B0B0E');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, spec.width, spec.height);
  } else {
    // Toned matte light-gray radial gradient (#E4E6EC center -> #D4D7E0 outer) so both white & black mice pop
    const radius = Math.hypot(spec.width, spec.height) * 0.58;
    const bgGrad = ctx.createRadialGradient(
      spec.width * 0.5,
      spec.height * 0.48,
      radius * 0.06,
      spec.width * 0.5,
      spec.height * 0.5,
      radius
    );
    bgGrad.addColorStop(0, '#E4E6EC');
    bgGrad.addColorStop(0.62, '#DCDFE7');
    bgGrad.addColorStop(1, '#D4D7E0');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, spec.width, spec.height);
  }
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
    // Soft overhead top-center studio key light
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

    // Corner-tightening studio vignette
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
    // MOUSE DECK signature #FF5500 indirect corner glow (boosted on Light to prevent washout)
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
      primary.addColorStop(0, 'rgba(255, 85, 0, 0.26)');
      primary.addColorStop(0.45, 'rgba(255, 85, 0, 0.095)');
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
      secondary.addColorStop(0, 'rgba(255, 85, 0, 0.16)');
      secondary.addColorStop(0.55, 'rgba(255, 85, 0, 0.05)');
      secondary.addColorStop(1, 'rgba(255, 85, 0, 0)');
    }
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 0, width, height);
  } else if (lightingId === 'dual') {
    // Diagonal Dual Glow: cool ice-blue (top-left) + warm amber-orange (bottom-right)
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
      cool.addColorStop(0, 'rgba(38, 136, 255, 0.25)');
      cool.addColorStop(0.46, 'rgba(38, 136, 255, 0.09)');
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
      warm.addColorStop(0, 'rgba(255, 98, 22, 0.26)');
      warm.addColorStop(0.46, 'rgba(255, 98, 22, 0.09)');
      warm.addColorStop(1, 'rgba(255, 98, 22, 0)');
    }
    ctx.fillStyle = warm;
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
  ctx.save();

  if (patternId === 'dots') {
    const pitch = 32;
    const offsetX = width % pitch / 2 || pitch / 2;
    const offsetY = height % pitch / 2 || pitch / 2;
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(24, 24, 31, 0.22)';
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

    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(24, 24, 31, 0.13)';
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

    // Precision micro crosshairs (+) near the 4 corners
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
    ctx.lineWidth = 1;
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
    const spacing = 16;
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(24, 24, 31, 0.11)';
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
    ctx.globalAlpha = isDark ? 0.048 : 0.1;

    const diag = Math.hypot(width, height) * 0.68;

    if (tintedWordmark && tintedWordmark.width > 0 && tintedWordmark.height > 0) {
      // ~1.7x larger wordmark watermark so MOUSE DECK reads clearly at a glance
      const targetW = spec.id === 'story' ? 286 : 252;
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
      // Fallback to bold geometric MOUSE DECK wordmark (~1.7x enlarged)
      const fontSize = spec.id === 'story' ? 38 : 32;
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
    // Single oversized central official symbol watermark (~71% of canvas short side)
    const tintColor = isDark ? '#FFFFFF' : '#18181F';
    const shortSide = Math.min(width, height);
    const targetBox = shortSide * 0.71;
    const tintedSymbol =
      symbolImg && symbolImg.naturalWidth > 0
        ? tintImageToCanvas(symbolImg, tintColor)
        : null;

    ctx.globalAlpha = isDark ? 0.06 : 0.1;

    if (tintedSymbol && tintedSymbol.width > 0 && tintedSymbol.height > 0) {
      const ratio = Math.min(targetBox / tintedSymbol.width, targetBox / tintedSymbol.height);
      const drawW = tintedSymbol.width * ratio;
      const drawH = tintedSymbol.height * ratio;
      ctx.drawImage(tintedSymbol, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    } else {
      // Geometric emblem fallback when SVG asset is absent in standalone preview
      const cx = width / 2;
      const cy = height / 2;
      const box = targetBox * 0.86;
      const half = box / 2;
      ctx.strokeStyle = tintColor;
      ctx.fillStyle = tintColor;
      ctx.lineWidth = Math.max(8, box * 0.045);
      drawRoundedRect(ctx, cx - half, cy - half, box, box, box * 0.14);
      ctx.stroke();

      ctx.font = `800 ${Math.round(box * 0.56)}px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('M', cx, cy + box * 0.03);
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
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.038)' : 'rgba(24, 24, 31, 0.095)';
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.028)' : 'rgba(24, 24, 31, 0.055)';
    drawTrackedText(ctx, label, width / 2, height * 0.5, fittedTrack, 'center', 1);
  }

  ctx.restore();
}

function computeGridLayout(count: number, template: ExportTemplateId): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (template === 'x') {
    if (count <= 3) return { cols: count, rows: 1 };
    if (count === 4) return { cols: 4, rows: 1 };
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
  // story (1080 x 1920)
  if (count === 2) return { cols: 1, rows: 2 };
  if (count <= 6) return { cols: 2, rows: Math.ceil(count / 2) };
  return { cols: 3, rows: Math.ceil(count / 3) };
}

export const CollectionExportModal: React.FC<CollectionExportModalProps> = ({
  open,
  devices,
  onClose,
}) => {
  const { t, lang } = useI18n();
  const [templateId, setTemplateId] = useState<ExportTemplateId>('x');
  const [baseTheme, setBaseTheme] = useState<ExportBaseTheme>('dark');
  const [patternId, setPatternId] = useState<ExportPatternId>('none');
  const [lightingId, setLightingId] = useState<ExportLightingId>('none');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');
  const [isRendering, setIsRendering] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const saveFeedbackTimerRef = useRef<number | null>(null);
  const renderSeqRef = useRef(0);

  const visibleDevices = useMemo(() => devices.slice(0, 15), [devices]);

  useEffect(() => {
    if (!open) return;
    setCopyStatus('idle');
    setSaveStatus('idle');
    setIsSaving(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (saveFeedbackTimerRef.current !== null) {
        window.clearTimeout(saveFeedbackTimerRef.current);
        saveFeedbackTimerRef.current = null;
      }
    };
  }, [open, onClose]);

  const renderCanvas = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const seq = ++renderSeqRef.current;
    const spec = TEMPLATES[templateId];
    const isDark = baseTheme === 'dark';

    setIsRendering(true);

    // Ensure display webfont is ready before drawing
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

    // Load mouse photos, brand logos, official lockup, and optional background brand assets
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

    // 1. Base Surface (Dark / Light)
    drawBackgroundBase(ctx, spec, isDark);

    // 2. Ambient Lighting Layer (None / Studio / Accent / Dual)
    drawBackgroundLighting(ctx, spec, isDark, lightingId);

    // 3. Background Pattern Layer (None / Watermark / Symbol / Dots / Blueprint / Diagonal / Typo)
    drawBackgroundPattern(ctx, spec, isDark, patternId, wordmarkImg, symbolImg);

    // Theme-aware palette tokens
    const textPrimary = isDark ? 'rgba(244, 244, 246, 0.94)' : 'rgba(24, 24, 31, 0.94)';
    const textTitle = isDark ? 'rgba(244, 244, 246, 0.74)' : 'rgba(24, 24, 31, 0.74)';
    const textSecondary = isDark ? 'rgba(142, 142, 150, 0.86)' : 'rgba(84, 86, 98, 0.9)';
    const textMuted = isDark ? 'rgba(142, 142, 150, 0.72)' : 'rgba(84, 86, 98, 0.78)';
    const logoTintColor = '#18181F';

    // 4. Single-line English Title (top-left, wide tracking)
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

    // 5. Unified Frameless Showcase Composition
    const stageTop = spec.padTop + spec.headerReserve;
    const stageBottom = spec.height - spec.padBottom - spec.footerReserve;
    const availW = spec.width - spec.padX * 2;
    const availH = Math.max(200, stageBottom - stageTop);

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

    if (visibleDevices.length === 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textSecondary;
      ctx.font = `500 20px ${FONT_SANS}`;
      ctx.fillText(t.collection.exportDialog.emptyNotice, spec.width / 2, stageTop + availH / 2);
      ctx.restore();
    } else if (visibleDevices.length === 1) {
      // Single-Device Studio Product Poster Composition
      const device = visibleDevices[0];
      const mouseImg = mouseImgs[0];
      const logoImg = logoImgs[0];
      const brandLabel = (device.brand || device.spec?.brand || '').trim();
      const { model, edition } = splitDisplayName(device.displayName);

      const centerX = spec.width / 2;
      const modelFontSize = templateId === 'x' ? 22 : templateId === 'square' ? 26 : 30;
      const editionFontSize = templateId === 'x' ? 14 : templateId === 'square' ? 16 : 19;
      const logoMaxH = templateId === 'x' ? 20 : templateId === 'square' ? 24 : 28;
      const logoMaxW = templateId === 'x' ? 148 : templateId === 'square' ? 176 : 204;

      const hasBrand = Boolean((logoImg && logoImg.naturalWidth > 0) || brandLabel);
      const brandGap = hasBrand ? (templateId === 'x' ? 14 : 18) : 0;
      const editionGap = edition ? (templateId === 'x' ? 8 : 10) : 0;
      const placardH =
        (hasBrand ? logoMaxH + brandGap : 0) +
        modelFontSize * 1.25 +
        (edition ? editionGap + editionFontSize * 1.25 : 0);

      const mouseToPlacardGap = templateId === 'x' ? 24 : templateId === 'square' ? 36 : 52;
      const maxHeroH =
        templateId === 'x'
          ? Math.min(availH - placardH - mouseToPlacardGap, 370)
          : templateId === 'square'
            ? Math.min(availH - placardH - mouseToPlacardGap, 580)
            : Math.min(availH - placardH - mouseToPlacardGap, 860);
      const maxHeroW =
        templateId === 'x'
          ? Math.min(availW, 640)
          : templateId === 'square'
            ? Math.min(availW, 680)
            : Math.min(availW, 760);

      const totalBlockH = maxHeroH + mouseToPlacardGap + placardH;
      const blockTopY = stageTop + (availH - totalBlockH) / 2 - (templateId === 'story' ? 24 : 4);
      const mouseCenterY = blockTopY + maxHeroH / 2;

      // Subtle behind-mouse studio halo on Dark + Studio mode
      if (isDark && lightingId === 'studio') {
        const spotRadius = Math.max(maxHeroW, maxHeroH) * (templateId === 'story' ? 0.64 : 0.68);
        const spot = ctx.createRadialGradient(
          centerX,
          mouseCenterY,
          spotRadius * 0.04,
          centerX,
          mouseCenterY,
          spotRadius
        );
        spot.addColorStop(0, 'rgba(255, 255, 255, 0.065)');
        spot.addColorStop(0.42, 'rgba(255, 255, 255, 0.02)');
        spot.addColorStop(1, 'rgba(11, 11, 14, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, spec.width, spec.height);
      }

      if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
        const scale = Math.min(maxHeroW / mouseImg.naturalWidth, maxHeroH / mouseImg.naturalHeight);
        const drawW = mouseImg.naturalWidth * scale;
        const drawH = mouseImg.naturalHeight * scale;
        ctx.save();
        applyMouseShadow(
          templateId === 'story' ? 58 : 46,
          templateId === 'story' ? 24 : 18,
          templateId === 'story' ? 34 : 26,
          templateId === 'story' ? 16 : 12
        );
        ctx.drawImage(mouseImg, centerX - drawW / 2, mouseCenterY - drawH / 2, drawW, drawH);
        ctx.restore();
      } else {
        drawMouseFallbackSilhouette(
          ctx,
          centerX,
          mouseCenterY,
          Math.min(maxHeroW, maxHeroH) * 0.85,
          isDark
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
        templateId === 'x' ? 12 : 14,
        2.6,
        0.64,
        0.74
      );
      if (drewBrand) {
        cursorY += logoMaxH + brandGap;
      }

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
      // Multi-Device Unified Frameless Gallery Grid
      const count = visibleDevices.length;
      const { cols, rows } = computeGridLayout(count, templateId);
      const isDuo = count === 2;

      let gridW = availW;
      let gridH = availH;

      if (isDuo) {
        if (templateId === 'square') {
          gridH = Math.min(availH, 680);
        } else if (templateId === 'story') {
          gridW = Math.min(availW, 820);
          gridH = Math.min(availH, 1360);
        }
      }

      const gridOriginX = spec.padX + (availW - gridW) / 2;
      const gridOriginY = stageTop + (availH - gridH) / 2;

      const gapX = isDuo
        ? templateId === 'x'
          ? 56
          : 44
        : templateId === 'x'
          ? count <= 4
            ? 34
            : 26
          : count <= 6
            ? 38
            : 28;
      const gapY = isDuo
        ? 56
        : templateId === 'x'
          ? 28
          : templateId === 'story'
            ? 44
            : 34;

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
          ? Math.max(16, Math.min(21, Math.round(cellW * 0.042)))
          : Math.max(12, Math.min(16, Math.round(cellW * 0.056)));
        const editionFontSize = Math.max(10, Math.round(modelFontSize * 0.78));
        const logoMaxH = isDuo
          ? Math.max(15, Math.min(20, cellH * 0.042))
          : Math.max(11, Math.min(16, cellH * 0.055));
        const logoMaxW = Math.min(isDuo ? 132 : 104, cellW * 0.48);

        const hasBrand = Boolean((logoImg && logoImg.naturalWidth > 0) || brandLabel);
        const brandToNameGap = hasBrand ? (isDuo ? 10 : 7) : 0;
        const placardH =
          (hasBrand ? logoMaxH + brandToNameGap : 0) +
          (edition
            ? modelFontSize * 1.28 + editionFontSize * 1.35 + 3
            : modelFontSize * 2.15);

        const mouseToPlacardGap = isDuo ? 22 : Math.max(12, Math.min(18, cellH * 0.06));
        const imgAreaW = Math.max(56, cellW * (isDuo ? 0.9 : 0.88));
        const imgAreaH = Math.max(60, cellH - placardH - mouseToPlacardGap);
        const mouseCenterY = y + imgAreaH / 2;

        if (isDark && lightingId === 'studio') {
          const spotRadius = Math.min(cellW, imgAreaH) * (isDuo ? 0.62 : 0.6);
          const spot = ctx.createRadialGradient(
            centerX,
            mouseCenterY,
            spotRadius * 0.05,
            centerX,
            mouseCenterY,
            spotRadius
          );
          spot.addColorStop(0, isDuo ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.048)');
          spot.addColorStop(0.45, 'rgba(255, 255, 255, 0.015)');
          spot.addColorStop(1, 'rgba(11, 11, 14, 0)');
          ctx.fillStyle = spot;
          ctx.fillRect(
            centerX - spotRadius,
            mouseCenterY - spotRadius,
            spotRadius * 2,
            spotRadius * 2
          );
        }

        const mouseImg = mouseImgs[idx];
        const fillFactor = isDuo ? 0.94 : 0.9;
        if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
          const scale = Math.min(
            (imgAreaW * fillFactor) / mouseImg.naturalWidth,
            (imgAreaH * fillFactor) / mouseImg.naturalHeight
          );
          const drawW = mouseImg.naturalWidth * scale;
          const drawH = mouseImg.naturalHeight * scale;
          ctx.save();
          applyMouseShadow(isDuo ? 36 : 24, isDuo ? 15 : 10, isDuo ? 22 : 16, isDuo ? 10 : 7);
          ctx.drawImage(mouseImg, centerX - drawW / 2, mouseCenterY - drawH / 2, drawW, drawH);
          ctx.restore();
        } else {
          drawMouseFallbackSilhouette(
            ctx,
            centerX,
            mouseCenterY,
            Math.min(imgAreaW, imgAreaH) * 0.82,
            isDark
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
        if (drewBrand) {
          cursorY += logoMaxH + brandToNameGap;
        }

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

    // 6. Bottom-Right Official Lockup (/brand/mouse-deck-lockup.png, tinted #141418 on Light)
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
      // Crisp typographic lockup fallback if PNG is absent in standalone preview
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
    if (!open) return;
    void renderCanvas();
  }, [open, renderCanvas]);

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
        if (result === 'saved') {
          didSave = true;
        }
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
        }, 2400);
      }
    } catch {
      // Ignore tainted canvas / download error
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
      window.setTimeout(() => setCopyStatus('idle'), 2400);
    } catch {
      setCopyStatus('error');
    }
  };

  const isJa = lang === 'ja';

  const templateOptions: Array<{ id: ExportTemplateId; ratio: string; sub: string }> = [
    { id: 'x', ratio: '16:9', sub: isJa ? '横長' : 'Wide' },
    { id: 'square', ratio: '1:1', sub: isJa ? '正方形' : 'Square' },
    { id: 'story', ratio: '9:16', sub: isJa ? '縦長' : 'Story' },
  ];

  const baseThemeOptions: Array<{ id: ExportBaseTheme; label: string; swatchClass: string }> = [
    {
      id: 'dark',
      label: 'Dark',
      swatchClass: 'bg-[#0D0D11] border border-white/25',
    },
    {
      id: 'light',
      label: 'Light',
      swatchClass: 'bg-[#DFE2EA] border border-black/25',
    },
  ];

  const patternOptions: Array<{ id: ExportPatternId; label: string; spanTwo?: boolean }> = [
    { id: 'none', label: isJa ? 'なし' : 'Solid' },
    { id: 'watermark', label: isJa ? 'ロゴ透かし' : 'Watermark' },
    { id: 'symbol', label: isJa ? 'ビッグロゴ' : 'Big Logo' },
    { id: 'dots', label: isJa ? 'ドット' : 'Dot Grid' },
    { id: 'blueprint', label: isJa ? 'グリッド' : 'Blueprint' },
    { id: 'diagonal', label: isJa ? '斜線' : 'Diagonal' },
    { id: 'typo', label: isJa ? 'ビッグタイポ' : 'Oversized Typo', spanTwo: true },
  ];

  const lightingOptions: Array<{ id: ExportLightingId; label: string }> = [
    { id: 'none', label: isJa ? 'なし' : 'None' },
    { id: 'studio', label: isJa ? 'スタジオ' : 'Studio' },
    { id: 'accent', label: isJa ? 'オレンジ' : 'Accent' },
    { id: 'dual', label: isJa ? 'エッジグロー' : 'Dual Glow' },
  ];

  const activeBtnClass = 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6]';
  const inactiveBtnClass =
    'border-white/[0.1] bg-[#111113] text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/25';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="collection-export-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="collection-export-title"
          data-testid="collection-export-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-5"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[1040px] max-h-[90vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
          >
            <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

            {/* Header */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <ImageIcon className="w-4 h-4 text-[#FF5500] shrink-0" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#FF5500]">
                    {t.collection.exportDialog.kicker}
                  </div>
                  <h3
                    id="collection-export-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6] truncate"
                  >
                    {t.collection.exportDialog.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label={t.common.close}
                onClick={onClose}
                className="p-1.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* 2-Column Studio Body (Left: Live Preview Stage / Right: Inspector Controls) */}
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden subtle-scrollbar">
              {/* Left Preview Stage */}
              <div className="flex-1 min-w-0 min-h-[260px] lg:min-h-0 bg-[#070709] p-5 sm:p-7 lg:p-8 flex flex-col items-center justify-center relative">
                <div className="w-full h-full flex items-center justify-center">
                  <canvas
                    ref={canvasRef}
                    data-testid="collection-export-canvas"
                    className={`max-w-full shadow-[0_24px_64px_rgba(0,0,0,0.78)] ring-1 ring-white/[0.08] transition-opacity duration-150 ${
                      templateId === 'story'
                        ? 'max-h-[380px] lg:max-h-[540px] w-auto'
                        : templateId === 'square'
                          ? 'max-h-[360px] lg:max-h-[500px] w-auto'
                          : 'max-h-[340px] lg:max-h-[460px] w-auto'
                    } ${isRendering ? 'opacity-75' : 'opacity-100'}`}
                  />
                </div>

                {copyStatus === 'error' && (
                  <p className="mt-3 text-xs text-amber-400">
                    {t.collection.exportDialog.copyFailed}
                  </p>
                )}
              </div>

              {/* Right Settings Inspector */}
              <aside className="w-full lg:w-[300px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#141417] lg:overflow-y-auto subtle-scrollbar divide-y divide-white/[0.08]">
                {/* 1. Size */}
                <section className="px-5 py-4 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                    {isJa ? 'サイズ' : 'SIZE'}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {templateOptions.map((opt) => {
                      const active = templateId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`export-template-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => setTemplateId(opt.id)}
                          className={`px-2 py-2 border text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            active ? activeBtnClass : inactiveBtnClass
                          }`}
                        >
                          <div className="text-xs font-semibold tabular-nums leading-none">
                            {opt.ratio}
                          </div>
                          <div className="mt-1 text-[10px] leading-none opacity-75 whitespace-nowrap">
                            {opt.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 2. Base Theme */}
                <section className="px-5 py-4 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                    {isJa ? 'ベース' : 'BASE'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {baseThemeOptions.map((opt) => {
                      const active = baseTheme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`export-theme-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => setBaseTheme(opt.id)}
                          className={`px-3 py-2 border flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            active ? activeBtnClass : inactiveBtnClass
                          }`}
                        >
                          <span
                            className={`w-2.5 h-2.5 shrink-0 ${opt.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 3. Background Pattern */}
                <section className="px-5 py-4 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                    {isJa ? '背景パターン' : 'PATTERN'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {patternOptions.map((opt) => {
                      const active = patternId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`export-pattern-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => setPatternId(opt.id)}
                          className={`px-2.5 py-2 border text-xs font-medium text-left truncate transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            opt.spanTwo ? 'col-span-2' : ''
                          } ${active ? activeBtnClass : inactiveBtnClass}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 4. Lighting */}
                <section className="px-5 py-4 space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
                    {isJa ? 'ライティング' : 'LIGHTING'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {lightingOptions.map((opt) => {
                      const active = lightingId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`export-lighting-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => setLightingId(opt.id)}
                          className={`px-2.5 py-2 border text-xs font-medium text-left truncate transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            active ? activeBtnClass : inactiveBtnClass
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </aside>
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <span className="text-xs font-medium text-[#A1A1AA] tabular-nums">
                {TEMPLATES[templateId].width} × {TEMPLATES[templateId].height} px · PNG
              </span>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-testid="collection-export-copy-btn"
                  onClick={() => void handleCopyImage()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 border text-xs font-medium transition-colors active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                    copyStatus === 'copied'
                      ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#4ADE80]'
                      : 'border-white/[0.15] hover:border-white/35 text-[#F4F4F6]'
                  }`}
                >
                  {copyStatus === 'copied' ? (
                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  )}
                  <span>
                    {copyStatus === 'copied'
                      ? t.collection.exportDialog.copiedBtn
                      : t.collection.exportDialog.copyBtn}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="collection-export-download-btn"
                  disabled={isSaving}
                  onClick={() => void handleDownloadPng()}
                  className={`inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold active:scale-[0.97] transition-[background-color,transform,opacity] duration-150 whitespace-nowrap ${
                    isSaving
                      ? 'bg-[#FF5500]/65 text-[#111113] cursor-wait'
                      : saveStatus === 'saved'
                        ? 'bg-[#22C55E] text-[#111113] cursor-pointer'
                        : 'bg-[#FF5500] hover:bg-[#ff661a] text-[#111113] cursor-pointer'
                  }`}
                >
                  {saveStatus === 'saved' ? (
                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  ) : (
                    <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  )}
                  <span>
                    {isSaving
                      ? isJa
                        ? '保存中…'
                        : 'Saving…'
                      : saveStatus === 'saved'
                        ? isJa
                          ? '保存しました'
                          : 'Saved'
                        : t.collection.exportDialog.downloadBtn}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
