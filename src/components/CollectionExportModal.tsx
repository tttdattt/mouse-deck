import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, Image as ImageIcon, X } from 'lucide-react';
import { CollectionDeviceView } from '../types/mouse';
import { getBrandLogoPath } from '../utils/brandLogos';
import { useI18n } from '../i18n';

export interface CollectionExportModalProps {
  open: boolean;
  devices: CollectionDeviceView[];
  onClose: () => void;
}

type ExportTemplateId = 'x' | 'square' | 'story';
type ExportThemeId = 'dark' | 'minimal';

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
  wordmarkSize: number;
  wordmarkTracking: number;
  lockupGap: number;
  iconSize: number;
  iconRadius: number;
}

const TEMPLATES: Record<ExportTemplateId, TemplateSpec> = {
  x: {
    id: 'x',
    width: 1200,
    height: 675,
    padX: 60,
    padTop: 44,
    padBottom: 38,
    titleSize: 13,
    titleTracking: 3.6,
    headerReserve: 46,
    footerReserve: 54,
    wordmarkSize: 18,
    wordmarkTracking: 0.9,
    lockupGap: 9,
    iconSize: 26,
    iconRadius: 6,
  },
  square: {
    id: 'square',
    width: 1080,
    height: 1080,
    padX: 68,
    padTop: 58,
    padBottom: 50,
    titleSize: 15,
    titleTracking: 4.2,
    headerReserve: 58,
    footerReserve: 66,
    wordmarkSize: 21,
    wordmarkTracking: 1.0,
    lockupGap: 10,
    iconSize: 30,
    iconRadius: 7,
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
    headerReserve: 74,
    footerReserve: 84,
    wordmarkSize: 24,
    wordmarkTracking: 1.15,
    lockupGap: 11,
    iconSize: 34,
    iconRadius: 8,
  },
};

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const FONT_DISPLAY =
  '"Plus Jakarta Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
const FONT_SANS =
  '"Plus Jakarta Sans", "Noto Sans JP", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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
        const rest = words.slice(i).join(' ');
        current = rest;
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
  ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(255, 255, 255, 0.045)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.012);
  ctx.strokeStyle = 'rgba(244, 244, 246, 0.22)';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2 + 4);
  ctx.lineTo(cx, cy - h * 0.06);
  ctx.strokeStyle = 'rgba(244, 244, 246, 0.16)';
  ctx.stroke();

  drawRoundedRect(ctx, cx - w * 0.08, cy - h * 0.31, w * 0.16, h * 0.16, w * 0.07);
  ctx.fillStyle = 'rgba(244, 244, 246, 0.38)';
  ctx.fill();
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
  const { t } = useI18n();
  const [templateId, setTemplateId] = useState<ExportTemplateId>('x');
  const [themeId, setThemeId] = useState<ExportThemeId>('dark');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [isRendering, setIsRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const visibleDevices = useMemo(() => devices.slice(0, 15), [devices]);

  useEffect(() => {
    if (!open) return;
    setCopyStatus('idle');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const renderCanvas = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const spec = TEMPLATES[templateId];
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsRendering(true);

    // Ensure geometric display font weight 800/600 is ready before drawing
    let hasExtraBoldWebFont = false;
    try {
      if (typeof document !== 'undefined' && document.fonts) {
        await Promise.allSettled([
          document.fonts.load(`800 ${spec.wordmarkSize}px "Plus Jakarta Sans"`),
          document.fonts.load(`600 ${spec.titleSize}px "Plus Jakarta Sans"`),
          document.fonts.ready,
        ]);
        hasExtraBoldWebFont = document.fonts.check(`800 ${spec.wordmarkSize}px "Plus Jakarta Sans"`);
      }
    } catch {
      // Ignore font loading failures gracefully
    }

    const isDark = themeId === 'dark';

    // 1. Background — Quiet luxury matte showcase (no orange bars, no dividers, no dashboard clutter)
    if (isDark) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, spec.height);
      bgGrad.addColorStop(0, '#0E0E11');
      bgGrad.addColorStop(0.55, '#0B0B0D');
      bgGrad.addColorStop(1, '#09090B');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, spec.width, spec.height);
    } else {
      // Minimal flat architectural charcoal
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, spec.width, spec.height);
    }

    // 2. Single-line English Title (no device count, no double kicker, generous tracking)
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.fillStyle = isDark ? 'rgba(244, 244, 246, 0.72)' : 'rgba(244, 244, 246, 0.68)';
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

    // 3. Load mouse photos, brand logos, and app icon in parallel
    const [mouseImgs, logoImgs, iconImg] = await Promise.all([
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
      loadImage('/brand/mouse-deck-icon.png'),
    ]);

    // 4. Showcase Stage / Grid Area
    const stageTop = spec.padTop + spec.headerReserve;
    const stageBottom = spec.height - spec.padBottom - spec.footerReserve;
    const availW = spec.width - spec.padX * 2;
    const availH = Math.max(200, stageBottom - stageTop);

    if (visibleDevices.length === 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(161, 161, 170, 0.7)';
      ctx.font = `500 20px ${FONT_SANS}`;
      ctx.fillText(t.collection.exportDialog.emptyNotice, spec.width / 2, stageTop + availH / 2);
      ctx.restore();
    } else {
      const count = visibleDevices.length;
      const { cols, rows } = computeGridLayout(count, templateId);
      const isHeroOne = count === 1;
      const isDuo = count === 2;

      // Compute balanced stage bounds so 1–2 devices have museum-grade proportions
      let gridW = availW;
      let gridH = availH;

      if (isHeroOne) {
        if (templateId === 'x') {
          gridW = Math.min(availW, 820);
          gridH = availH;
        } else if (templateId === 'square') {
          gridW = Math.min(availW, 840);
          gridH = Math.min(availH, 820);
        } else {
          // story
          gridW = Math.min(availW, 880);
          gridH = Math.min(availH, 1140);
        }
      } else if (isDuo) {
        if (templateId === 'square') {
          gridH = Math.min(availH, 680);
        } else if (templateId === 'story') {
          gridW = Math.min(availW, 860);
          gridH = Math.min(availH, 1380);
        }
      }

      const gridOriginX = spec.padX + (availW - gridW) / 2;
      const gridOriginY = stageTop + (availH - gridH) / 2;

      const gap = isHeroOne
        ? 0
        : isDuo
          ? templateId === 'x'
            ? 28
            : 32
          : templateId === 'x'
            ? count <= 4
              ? 22
              : 16
            : count <= 6
              ? 24
              : 18;

      const cellW = (gridW - gap * (cols - 1)) / cols;
      const cellH = (gridH - gap * (rows - 1)) / rows;

      visibleDevices.forEach((device, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const itemsInRow = row === rows - 1 ? count - row * cols : cols;
        const rowTotalW = itemsInRow * cellW + Math.max(0, itemsInRow - 1) * gap;
        const rowOffsetX = (gridW - rowTotalW) / 2;

        const x = gridOriginX + rowOffsetX + col * (cellW + gap);
        const y = gridOriginY + row * (cellH + gap);

        // Subtle showcase surface: frameless-feeling in Dark, crisp flat catalog tile in Minimal
        if (isDark) {
          if (!isHeroOne) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.016)';
            ctx.fillRect(x, y, cellW, cellH);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
          } else {
            // Ultra-subtle single hairline studio frame for 1-mouse showcase
            ctx.fillStyle = 'rgba(255, 255, 255, 0.012)';
            ctx.fillRect(x, y, cellW, cellH);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
          }
        } else {
          // Minimal theme: quiet flat tonal surface with whisper-thin border
          ctx.fillStyle = '#1E1E22';
          ctx.fillRect(x, y, cellW, cellH);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
        }

        const innerPadX = Math.max(16, Math.min(34, cellW * 0.07));
        const innerPadTop = Math.max(16, Math.min(30, cellH * 0.065));
        const innerPadBottom = Math.max(16, Math.min(32, cellH * 0.068));

        // Brand transparent logo top-left (quiet, gallery-grade)
        const brandLabel = (device.brand || device.spec?.brand || '').trim();
        const logoImg = logoImgs[idx];
        const logoMaxH = isHeroOne
          ? Math.max(18, Math.min(26, cellH * 0.048))
          : isDuo
            ? Math.max(15, Math.min(22, cellH * 0.05))
            : Math.max(12, Math.min(18, cellH * 0.075));
        const logoMaxW = Math.min(isHeroOne ? 138 : 112, cellW * 0.38);

        if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
          const ratio = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight);
          const drawW = logoImg.naturalWidth * ratio;
          const drawH = logoImg.naturalHeight * ratio;
          ctx.save();
          ctx.globalAlpha = isDark ? 0.62 : 0.68;
          ctx.drawImage(logoImg, x + innerPadX, y + innerPadTop, drawW, drawH);
          ctx.restore();
        } else if (brandLabel) {
          ctx.save();
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(161, 161, 170, 0.65)';
          const brandFontSize = Math.max(10, Math.min(13, Math.round(cellH * 0.036)));
          ctx.font = `600 ${brandFontSize}px ${FONT_DISPLAY}`;
          drawTrackedText(
            ctx,
            brandLabel.toUpperCase(),
            x + innerPadX,
            y + innerPadTop,
            1.8,
            'left'
          );
          ctx.restore();
        }

        // Split display name into clean model + optional edition line
        const { model, edition } = splitDisplayName(device.displayName);
        const modelFontSize = isHeroOne
          ? Math.max(17, Math.min(22, Math.round(cellW * 0.028)))
          : isDuo
            ? Math.max(15, Math.min(19, Math.round(cellW * 0.036)))
            : Math.max(12, Math.min(16, Math.round(cellW * 0.054)));
        const editionFontSize = Math.max(10, Math.round(modelFontSize * 0.78));
        const nameBlockH = edition
          ? modelFontSize * 1.35 + editionFontSize * 1.45
          : modelFontSize * 2.25;

        // Mouse Hero Stage inside cell
        const imgTop = y + innerPadTop + logoMaxH + (isHeroOne ? 16 : 12);
        const imgBottom = y + cellH - innerPadBottom - nameBlockH - (isHeroOne ? 14 : 10);
        const imgAreaW = Math.max(60, cellW - innerPadX * 2);
        const imgAreaH = Math.max(64, imgBottom - imgTop);
        const stageCenterX = x + cellW / 2;
        const stageCenterY = imgTop + imgAreaH / 2;

        // Subtle radial spotlight behind the mouse body ONLY in Dark theme
        if (isDark) {
          const spotRadius = Math.max(imgAreaW, imgAreaH) * (isHeroOne ? 0.56 : 0.62);
          const spot = ctx.createRadialGradient(
            stageCenterX,
            stageCenterY,
            spotRadius * 0.06,
            stageCenterX,
            stageCenterY,
            spotRadius
          );
          spot.addColorStop(0, isHeroOne ? 'rgba(255, 255, 255, 0.075)' : 'rgba(255, 255, 255, 0.06)');
          spot.addColorStop(0.48, 'rgba(255, 255, 255, 0.022)');
          spot.addColorStop(1, 'rgba(11, 11, 13, 0)');
          ctx.save();
          ctx.beginPath();
          ctx.rect(x, y, cellW, cellH);
          ctx.clip();
          ctx.fillStyle = spot;
          ctx.fillRect(
            stageCenterX - spotRadius,
            stageCenterY - spotRadius,
            spotRadius * 2,
            spotRadius * 2
          );
          ctx.restore();
        }

        const mouseImg = mouseImgs[idx];
        const fillFactor = isHeroOne ? 0.94 : isDuo ? 0.92 : 0.88;
        if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
          const scale = Math.min(
            (imgAreaW * fillFactor) / mouseImg.naturalWidth,
            (imgAreaH * fillFactor) / mouseImg.naturalHeight
          );
          const drawW = mouseImg.naturalWidth * scale;
          const drawH = mouseImg.naturalHeight * scale;
          const drawX = stageCenterX - drawW / 2;
          const drawY = stageCenterY - drawH / 2;

          ctx.save();
          if (isDark) {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
            ctx.shadowBlur = isHeroOne ? 42 : 28;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = isHeroOne ? 18 : 12;
          }
          ctx.drawImage(mouseImg, drawX, drawY, drawW, drawH);
          ctx.restore();
        } else {
          drawMouseFallbackSilhouette(
            ctx,
            stageCenterX,
            stageCenterY,
            Math.min(imgAreaW, imgAreaH) * 0.82,
            isDark
          );
        }

        // Model Name (bottom centered, delicate tracking, understated luxury sizing)
        const modelTracking = Math.max(0.4, modelFontSize * 0.035);
        const nameY = y + cellH - innerPadBottom - nameBlockH + 4;
        ctx.save();
        ctx.textBaseline = 'top';
        ctx.fillStyle = isDark ? 'rgba(244, 244, 246, 0.92)' : 'rgba(244, 244, 246, 0.9)';
        ctx.font = `500 ${modelFontSize}px ${FONT_SANS}`;

        if (edition) {
          const usedLines = drawWrappedTrackedText(
            ctx,
            model,
            stageCenterX,
            nameY,
            cellW - innerPadX * 2,
            modelFontSize * 1.25,
            1,
            modelTracking,
            'center'
          );
          ctx.fillStyle = 'rgba(161, 161, 170, 0.78)';
          ctx.font = `400 ${editionFontSize}px ${FONT_SANS}`;
          drawWrappedTrackedText(
            ctx,
            edition,
            stageCenterX,
            nameY + usedLines * modelFontSize * 1.32 + 2,
            cellW - innerPadX * 2,
            editionFontSize * 1.25,
            1,
            Math.max(0.35, editionFontSize * 0.03),
            'center'
          );
        } else {
          drawWrappedTrackedText(
            ctx,
            model,
            stageCenterX,
            nameY + (modelFontSize * 0.35),
            cellW - innerPadX * 2,
            modelFontSize * 1.28,
            2,
            modelTracking,
            'center'
          );
        }
        ctx.restore();
      });
    }

    // 5. Bottom-Right MOUSE DECK Lockup — Matches BrandLockup (Bold ExtraBold wordmark left + tight gap + app icon right)
    const lockupCenterY = spec.height - spec.padBottom - spec.iconSize / 2;
    const iconX = spec.width - spec.padX - spec.iconSize;
    const iconY = lockupCenterY - spec.iconSize / 2;

    if (iconImg && iconImg.naturalWidth > 0) {
      ctx.save();
      drawRoundedRect(ctx, iconX, iconY, spec.iconSize, spec.iconSize, spec.iconRadius);
      ctx.clip();
      ctx.drawImage(iconImg, iconX, iconY, spec.iconSize, spec.iconSize);
      ctx.restore();
    }

    // Crisp ExtraBold geometric wordmark with exact optical vertical centering & tight gap
    ctx.save();
    ctx.font = `800 ${spec.wordmarkSize}px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#F4F4F6';
    ctx.strokeStyle = '#F4F4F6';
    ctx.textBaseline = 'alphabetic';

    // Optical cap-height alignment against the icon's vertical center
    const metrics = ctx.measureText('MOUSE DECK');
    const ascent =
      typeof metrics.actualBoundingBoxAscent === 'number' && metrics.actualBoundingBoxAscent > 0
        ? metrics.actualBoundingBoxAscent
        : spec.wordmarkSize * 0.72;
    const descent =
      typeof metrics.actualBoundingBoxDescent === 'number' && metrics.actualBoundingBoxDescent >= 0
        ? metrics.actualBoundingBoxDescent
        : 0;
    const baselineY = lockupCenterY + (ascent - descent) / 2;
    const wordmarkRightX = iconX - spec.lockupGap;

    // Slight stroke reinforcement ONLY if the 800 webfont isn't available offline
    const reinforceStroke = hasExtraBoldWebFont ? 0 : spec.wordmarkSize * 0.024;
    drawTrackedText(
      ctx,
      'MOUSE DECK',
      wordmarkRightX,
      baselineY,
      spec.wordmarkTracking,
      'right',
      reinforceStroke
    );
    ctx.restore();

    setIsRendering(false);
  }, [t.collection.exportDialog.emptyNotice, templateId, themeId, visibleDevices]);

  useEffect(() => {
    if (!open) return;
    void renderCanvas();
  }, [open, renderCanvas]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `mouse-deck-collection-${templateId}-${themeId}.png`;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Ignore tainted canvas / download error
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

  const templateOptions: Array<{ id: ExportTemplateId; label: string }> = [
    { id: 'x', label: t.collection.exportDialog.templateX },
    { id: 'square', label: t.collection.exportDialog.templateSquare },
    { id: 'story', label: t.collection.exportDialog.templateStory },
  ];

  const themeOptions: Array<{ id: ExportThemeId; label: string }> = [
    { id: 'dark', label: t.collection.exportDialog.themeDark },
    { id: 'minimal', label: t.collection.exportDialog.themeMinimal },
  ];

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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[820px] max-h-[88vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
          >
            <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

            {/* Header */}
            <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <ImageIcon className="w-4 h-4 text-[#FF5500] shrink-0" strokeWidth={1.75} />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#FF5500]">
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
                className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Controls Row */}
            <div className="px-6 py-4 border-b border-white/[0.08] bg-[#141417] flex flex-wrap items-center justify-between gap-4 shrink-0">
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono text-[#8E8E96]">
                  {t.collection.exportDialog.templateLabel}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {templateOptions.map((opt) => {
                    const active = templateId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`export-template-${opt.id}`}
                        aria-pressed={active}
                        onClick={() => setTemplateId(opt.id)}
                        className={`px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6]'
                            : 'border-white/[0.1] bg-[#111113] text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-mono text-[#8E8E96]">
                  {t.collection.exportDialog.themeLabel}
                </div>
                <div className="flex items-center gap-1.5">
                  {themeOptions.map((opt) => {
                    const active = themeId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`export-theme-${opt.id}`}
                        aria-pressed={active}
                        onClick={() => setThemeId(opt.id)}
                        className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'border-[#FF5500] bg-[#FF5500]/15 text-[#F4F4F6]'
                            : 'border-white/[0.1] bg-[#111113] text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Canvas Preview */}
            <div className="flex-1 overflow-y-auto subtle-scrollbar p-6 flex flex-col items-center justify-center bg-[#0D0D10]">
              <div className="w-full flex items-center justify-center">
                <canvas
                  ref={canvasRef}
                  data-testid="collection-export-canvas"
                  className={`max-w-full border border-white/[0.1] shadow-2xl transition-opacity duration-150 ${
                    templateId === 'story'
                      ? 'max-h-[440px] w-auto'
                      : templateId === 'square'
                        ? 'max-h-[420px] w-auto'
                        : 'max-h-[390px] w-auto'
                  } ${isRendering ? 'opacity-70' : 'opacity-100'}`}
                />
              </div>

              {copyStatus === 'error' && (
                <p className="mt-3 text-xs text-amber-400">{t.collection.exportDialog.copyFailed}</p>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-white/[0.08] bg-[#141417] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <span className="font-mono text-xs text-[#8E8E96] tabular-nums">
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
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>{t.collection.exportDialog.downloadBtn}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
