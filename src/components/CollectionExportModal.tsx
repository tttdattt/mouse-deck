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
    padX: 58,
    padTop: 42,
    padBottom: 38,
    titleSize: 13,
    titleTracking: 3.6,
    headerReserve: 42,
    footerReserve: 52,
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
    padTop: 56,
    padBottom: 50,
    titleSize: 15,
    titleTracking: 4.2,
    headerReserve: 54,
    footerReserve: 64,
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
    headerReserve: 70,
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
  const { t, lang } = useI18n();
  const [templateId, setTemplateId] = useState<ExportTemplateId>('x');
  const [themeId, setThemeId] = useState<ExportThemeId>('dark');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');
  const [isRendering, setIsRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const saveFeedbackTimerRef = useRef<number | null>(null);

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

    // 1. Unified Single-Card Artboard Background (zero inner boxes or divider chrome)
    if (isDark) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, spec.height);
      bgGrad.addColorStop(0, '#0F0F12');
      bgGrad.addColorStop(0.55, '#0B0B0D');
      bgGrad.addColorStop(1, '#08080A');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, spec.width, spec.height);
    } else {
      // Minimal flat architectural charcoal
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, spec.width, spec.height);
    }

    // 2. Single-line English Title (top-left, wide tracking, no count)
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
      loadImage('/brand/mouse-deck-lockup.png'),
    ]);

    // 4. Unified Frameless Showcase Composition (zero inner card borders or tile fills)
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
    } else if (visibleDevices.length === 1) {
      // Single-Device Studio Product Poster Composition (no inner box, full artboard harmony)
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

      // Soft, seamless radial studio spotlight directly on the unified dark canvas
      if (isDark) {
        const spotRadius = Math.max(maxHeroW, maxHeroH) * (templateId === 'story' ? 0.68 : 0.72);
        const spot = ctx.createRadialGradient(
          centerX,
          mouseCenterY,
          spotRadius * 0.04,
          centerX,
          mouseCenterY,
          spotRadius
        );
        spot.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
        spot.addColorStop(0.38, 'rgba(255, 255, 255, 0.028)');
        spot.addColorStop(0.75, 'rgba(255, 255, 255, 0.006)');
        spot.addColorStop(1, 'rgba(11, 11, 13, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, spec.width, spec.height);
      }

      if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
        const scale = Math.min(maxHeroW / mouseImg.naturalWidth, maxHeroH / mouseImg.naturalHeight);
        const drawW = mouseImg.naturalWidth * scale;
        const drawH = mouseImg.naturalHeight * scale;
        ctx.save();
        if (isDark) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
          ctx.shadowBlur = templateId === 'story' ? 60 : 48;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = templateId === 'story' ? 26 : 20;
        }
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

      // Centered Exhibition Placard directly beneath the hero mouse
      let cursorY = blockTopY + maxHeroH + mouseToPlacardGap;

      if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
        const ratio = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight);
        const drawW = logoImg.naturalWidth * ratio;
        const drawH = logoImg.naturalHeight * ratio;
        ctx.save();
        ctx.globalAlpha = isDark ? 0.62 : 0.66;
        ctx.drawImage(logoImg, centerX - drawW / 2, cursorY + (logoMaxH - drawH) / 2, drawW, drawH);
        ctx.restore();
        cursorY += logoMaxH + brandGap;
      } else if (brandLabel) {
        ctx.save();
        ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(161, 161, 170, 0.65)';
        const brandFontSize = templateId === 'x' ? 12 : 14;
        ctx.font = `600 ${brandFontSize}px ${FONT_DISPLAY}`;
        drawTrackedText(ctx, brandLabel.toUpperCase(), centerX, cursorY + 3, 2.6, 'center');
        ctx.restore();
        cursorY += logoMaxH + brandGap;
      }

      ctx.save();
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(244, 244, 246, 0.94)';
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
        ctx.fillStyle = 'rgba(161, 161, 170, 0.78)';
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
      // Multi-Device Unified Frameless Gallery Grid (separated purely by whitespace, lighting & typography)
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

        // Soft unclipped radial spotlight right behind each mouse (Dark theme only)
        if (isDark) {
          const spotRadius = Math.min(cellW, imgAreaH) * (isDuo ? 0.66 : 0.64);
          const spot = ctx.createRadialGradient(
            centerX,
            mouseCenterY,
            spotRadius * 0.05,
            centerX,
            mouseCenterY,
            spotRadius
          );
          spot.addColorStop(0, isDuo ? 'rgba(255, 255, 255, 0.072)' : 'rgba(255, 255, 255, 0.06)');
          spot.addColorStop(0.45, 'rgba(255, 255, 255, 0.02)');
          spot.addColorStop(1, 'rgba(11, 11, 13, 0)');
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
          if (isDark) {
            ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
            ctx.shadowBlur = isDuo ? 38 : 26;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = isDuo ? 16 : 11;
          }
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

        // Centered Placard (Brand logo + Model name + Edition) cleanly below each mouse
        let cursorY = y + imgAreaH + mouseToPlacardGap;

        if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
          const ratio = Math.min(logoMaxW / logoImg.naturalWidth, logoMaxH / logoImg.naturalHeight);
          const drawW = logoImg.naturalWidth * ratio;
          const drawH = logoImg.naturalHeight * ratio;
          ctx.save();
          ctx.globalAlpha = isDark ? 0.58 : 0.64;
          ctx.drawImage(
            logoImg,
            centerX - drawW / 2,
            cursorY + (logoMaxH - drawH) / 2,
            drawW,
            drawH
          );
          ctx.restore();
          cursorY += logoMaxH + brandToNameGap;
        } else if (brandLabel) {
          ctx.save();
          ctx.textBaseline = 'top';
          ctx.fillStyle = 'rgba(161, 161, 170, 0.62)';
          const brandFontSize = Math.max(9, Math.min(12, Math.round(modelFontSize * 0.68)));
          ctx.font = `600 ${brandFontSize}px ${FONT_DISPLAY}`;
          drawTrackedText(ctx, brandLabel.toUpperCase(), centerX, cursorY + 2, 1.8, 'center');
          ctx.restore();
          cursorY += logoMaxH + brandToNameGap;
        }

        const modelTracking = Math.max(0.35, modelFontSize * 0.035);
        ctx.save();
        ctx.textBaseline = 'top';
        ctx.fillStyle = isDark ? 'rgba(244, 244, 246, 0.92)' : 'rgba(244, 244, 246, 0.9)';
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
          ctx.fillStyle = 'rgba(161, 161, 170, 0.76)';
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

    // 5. Bottom-Right Official MOUSE DECK Lockup (transparent custom wordmark + 2-wing symbol)
    const lockupTargetH = Math.round(spec.iconSize * 1.12);
    const lockupCenterY = spec.height - spec.padBottom - lockupTargetH / 2;

    if (iconImg && iconImg.naturalWidth > 0 && iconImg.naturalHeight > 0) {
      const drawW = Math.round(iconImg.naturalWidth * (lockupTargetH / iconImg.naturalHeight));
      const drawX = spec.width - spec.padX - drawW;
      const drawY = Math.round(lockupCenterY - lockupTargetH / 2);
      ctx.save();
      ctx.drawImage(iconImg, drawX, drawY, drawW, lockupTargetH);
      ctx.restore();
    } else {
      ctx.save();
      ctx.font = `800 ${spec.wordmarkSize}px ${FONT_DISPLAY}`;
      ctx.fillStyle = '#F4F4F6';
      ctx.strokeStyle = '#F4F4F6';
      ctx.textBaseline = 'alphabetic';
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
      const reinforceStroke = hasExtraBoldWebFont ? 0 : spec.wordmarkSize * 0.024;
      drawTrackedText(
        ctx,
        'MOUSE DECK',
        spec.width - spec.padX,
        baselineY,
        spec.wordmarkTracking,
        'right',
        reinforceStroke
      );
      ctx.restore();
    }

    setIsRendering(false);
  }, [t.collection.exportDialog.emptyNotice, templateId, themeId, visibleDevices]);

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

      const filename = `mouse-deck-collection-${templateId}-${themeId}.png`;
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

            {/* Live Canvas Preview — clean single-frame presentation */}
            <div className="flex-1 overflow-y-auto subtle-scrollbar p-6 sm:p-8 flex flex-col items-center justify-center bg-[#070709]">
              <canvas
                ref={canvasRef}
                data-testid="collection-export-canvas"
                className={`max-w-full shadow-[0_24px_60px_rgba(0,0,0,0.75)] ring-1 ring-white/[0.08] transition-opacity duration-150 ${
                  templateId === 'story'
                    ? 'max-h-[440px] w-auto'
                    : templateId === 'square'
                      ? 'max-h-[420px] w-auto'
                      : 'max-h-[390px] w-auto'
                } ${isRendering ? 'opacity-70' : 'opacity-100'}`}
              />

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
                      ? lang === 'ja'
                        ? '保存中…'
                        : 'Saving…'
                      : saveStatus === 'saved'
                        ? lang === 'ja'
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
