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
}

const TEMPLATES: Record<ExportTemplateId, TemplateSpec> = {
  x: { id: 'x', width: 1200, height: 675 },
  square: { id: 'square', width: 1080, height: 1080 },
  story: { id: 'story', width: 1080, height: 1920 },
};

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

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

function drawMouseFallbackSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  accentColor: string
) {
  ctx.save();
  const w = size * 0.44;
  const h = size * 0.7;
  drawRoundedRect(ctx, cx - w / 2, cy - h / 2, w, h, w * 0.46);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.015);
  ctx.strokeStyle = 'rgba(244, 244, 246, 0.25)';
  ctx.stroke();

  // Center split
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2 + 4);
  ctx.lineTo(cx, cy - h * 0.05);
  ctx.strokeStyle = 'rgba(244, 244, 246, 0.2)';
  ctx.stroke();

  // Wheel
  drawRoundedRect(ctx, cx - w * 0.09, cy - h * 0.32, w * 0.18, h * 0.17, w * 0.08);
  ctx.fillStyle = accentColor;
  ctx.fill();
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !current) {
      current = test;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current) lines.push(current);

  const clampedLines = lines.slice(0, maxLines);
  clampedLines.forEach((line, idx) => {
    let out = line;
    if (idx === maxLines - 1 && lines.length > maxLines) {
      while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
        out = out.slice(0, -1);
      }
      out = `${out}…`;
    }
    ctx.fillText(out, x, y + idx * lineHeight);
  });
}

function computeGridLayout(count: number, template: ExportTemplateId): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (template === 'x') {
    if (count <= 3) return { cols: count, rows: 1 };
    if (count <= 4) return { cols: 4, rows: 1 };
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
  // story (portrait 1080 x 1920)
  if (count <= 2) return { cols: 1, rows: count };
  if (count <= 6) return { cols: 2, rows: Math.ceil(count / 2) };
  if (count <= 12) return { cols: 3, rows: Math.ceil(count / 3) };
  return { cols: 3, rows: Math.ceil(count / 3) };
}

export const CollectionExportModal: React.FC<CollectionExportModalProps> = ({
  open,
  devices,
  onClose,
}) => {
  const { lang, t } = useI18n();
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

    const isDark = themeId === 'dark';
    const bgPrimary = isDark ? '#111113' : '#18181B';
    const cardBg = isDark ? '#16161A' : '#202024';
    const cardBorder = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.08)';
    const accent = isDark ? '#FF5500' : '#E4E4E7';
    const textPrimary = '#F4F4F6';
    const textMuted = '#8E8E96';

    // 1. Background
    ctx.fillStyle = bgPrimary;
    ctx.fillRect(0, 0, spec.width, spec.height);

    if (isDark) {
      // Top industrial hairline accent bar
      ctx.fillStyle = '#FF5500';
      ctx.fillRect(0, 0, spec.width, 6);

      // Subtle radial glow behind collection
      const grad = ctx.createRadialGradient(
        spec.width * 0.5,
        spec.height * 0.38,
        40,
        spec.width * 0.5,
        spec.height * 0.45,
        Math.max(spec.width, spec.height) * 0.65
      );
      grad.addColorStop(0, 'rgba(255, 85, 0, 0.07)');
      grad.addColorStop(1, 'rgba(17, 17, 19, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, spec.width, spec.height);
    }

    const padX = templateId === 'x' ? 56 : 64;
    const padTop = templateId === 'x' ? 50 : 68;
    const footerH = templateId === 'x' ? 76 : 96;
    const headerH = templateId === 'x' ? 78 : 104;

    // 2. Header Title + Total Devices Count
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = `600 ${templateId === 'x' ? 14 : 16}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText('MY MOUSE COLLECTION', padX, padTop);

    ctx.fillStyle = textPrimary;
    ctx.font = `700 ${templateId === 'x' ? 30 : 38}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(
      lang === 'ja' ? 'マイマウスコレクション' : 'My Mouse Collection',
      padX,
      padTop + (templateId === 'x' ? 24 : 30)
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = textMuted;
    ctx.font = `600 ${templateId === 'x' ? 16 : 20}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      t.collection.exportDialog.totalDevices(devices.length),
      spec.width - padX,
      padTop + (templateId === 'x' ? 34 : 42)
    );

    // Subtle header divider
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(padX, padTop + headerH, spec.width - padX * 2, 1);

    // 3. Load all mouse images + brand logos + brand lockup in parallel
    const [mouseImgs, logoImgs, wordmarkImg, iconImg] = await Promise.all([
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
      loadImage('/brand/mouse-deck-wordmark.svg'),
      loadImage('/brand/mouse-deck-icon.png'),
    ]);

    // 4. Grid of Devices
    const gridTop = padTop + headerH + 28;
    const gridBottom = spec.height - footerH - 20;
    const gridW = spec.width - padX * 2;
    const gridH = Math.max(180, gridBottom - gridTop);

    if (visibleDevices.length === 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textMuted;
      ctx.font = '500 22px Inter, system-ui, sans-serif';
      ctx.fillText(t.collection.exportDialog.emptyNotice, spec.width / 2, gridTop + gridH / 2);
    } else {
      const { cols, rows } = computeGridLayout(visibleDevices.length, templateId);
      const gap = templateId === 'x' ? 18 : 22;
      const cellW = (gridW - gap * (cols - 1)) / cols;
      const cellH = (gridH - gap * (rows - 1)) / rows;

      visibleDevices.forEach((device, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = padX + col * (cellW + gap);
        const y = gridTop + row * (cellH + gap);

        // Card surface
        ctx.fillStyle = cardBg;
        ctx.fillRect(x, y, cellW, cellH);
        ctx.strokeStyle = cardBorder;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);

        // Brand logo or brand label top-left
        const brandLabel = (device.brand || device.spec?.brand || '').trim();
        const logoImg = logoImgs[idx];
        const innerPad = Math.max(12, Math.min(22, cellW * 0.06));

        if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
          const maxLogoH = Math.max(14, Math.min(22, cellH * 0.09));
          const maxLogoW = Math.min(110, cellW * 0.42);
          const ratio = Math.min(maxLogoW / logoImg.naturalWidth, maxLogoH / logoImg.naturalHeight);
          const drawW = logoImg.naturalWidth * ratio;
          const drawH = logoImg.naturalHeight * ratio;
          ctx.save();
          ctx.globalAlpha = 0.75;
          ctx.drawImage(logoImg, x + innerPad, y + innerPad, drawW, drawH);
          ctx.restore();
        } else if (brandLabel) {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillStyle = textMuted;
          ctx.font = `600 ${Math.max(10, Math.min(13, cellH * 0.05))}px ui-monospace, SFMono-Regular, monospace`;
          ctx.fillText(brandLabel.toUpperCase(), x + innerPad, y + innerPad);
        }

        // Mouse photo centered
        const nameAreaH = Math.max(44, Math.min(64, cellH * 0.24));
        const imgTop = y + innerPad + 22;
        const imgAreaH = Math.max(60, cellH - (imgTop - y) - nameAreaH);
        const imgAreaW = cellW - innerPad * 2;
        const mouseImg = mouseImgs[idx];

        if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
          const scale = Math.min(imgAreaW / mouseImg.naturalWidth, imgAreaH / mouseImg.naturalHeight);
          const drawW = mouseImg.naturalWidth * scale;
          const drawH = mouseImg.naturalHeight * scale;
          const drawX = x + (cellW - drawW) / 2;
          const drawY = imgTop + (imgAreaH - drawH) / 2;
          ctx.drawImage(mouseImg, drawX, drawY, drawW, drawH);
        } else {
          drawMouseFallbackSilhouette(
            ctx,
            x + cellW / 2,
            imgTop + imgAreaH / 2,
            Math.min(imgAreaW, imgAreaH) * 0.85,
            accent
          );
        }

        // Model name at bottom of cell
        const fontSize = Math.max(13, Math.min(20, Math.round(cellW * 0.068)));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = textPrimary;
        ctx.font = `600 ${fontSize}px Inter, "Segoe UI", system-ui, sans-serif`;
        drawWrappedText(
          ctx,
          device.displayName,
          x + innerPad,
          y + cellH - nameAreaH + 8,
          cellW - innerPad * 2,
          fontSize * 1.25,
          2
        );
      });
    }

    // 5. Bottom-Right MOUSE DECK Brand Lockup (Wordmark left + Icon right)
    const footerY = spec.height - footerH;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(padX, footerY, spec.width - padX * 2, 1);

    const iconSize = templateId === 'x' ? 28 : 34;
    const iconX = spec.width - padX - iconSize;
    const centerY = footerY + footerH / 2;

    if (iconImg && iconImg.naturalWidth > 0) {
      ctx.drawImage(iconImg, iconX, centerY - iconSize / 2, iconSize, iconSize);
    }

    if (wordmarkImg && wordmarkImg.naturalWidth > 0 && wordmarkImg.naturalHeight > 0) {
      const targetH = templateId === 'x' ? 20 : 24;
      const targetW = (wordmarkImg.naturalWidth / wordmarkImg.naturalHeight) * targetH;
      ctx.drawImage(wordmarkImg, iconX - 12 - targetW, centerY - targetH / 2, targetW, targetH);
    } else {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textPrimary;
      ctx.font = `800 ${templateId === 'x' ? 20 : 24}px Inter, "Segoe UI", system-ui, sans-serif`;
      ctx.fillText('MOUSE DECK', iconX - 12, centerY);
    }

    setIsRendering(false);
  }, [devices.length, lang, t.collection.exportDialog, templateId, themeId, visibleDevices]);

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
