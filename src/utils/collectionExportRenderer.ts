import { CollectionDeviceView } from '../types/mouse';
import { getBrandLogoPath, getBrandLogoScale } from './brandLogos';

export type ExportTemplateId = 'x' | 'wallpaper' | 'header' | 'square' | 'portrait' | 'story';
export type ExportLayoutPresetId = 'standard' | 'gallery' | 'showcase' | 'true_scale';
export type ExportLabelAlign = 'center' | 'left' | 'photo_only';
export type ExportTextColorMode = 'auto' | 'white' | 'black';

export type ExportLightingMode =
  | 'none'
  | 'spotlight'
  | 'edge_rim'
  | 'gradient'
  | 'dual_glow'
  | 'mouse_halo'
  | 'horizon';

export type SpotlightPosition = 'top' | 'center' | 'top_left' | 'top_right' | 'bottom';
export type EdgeRimSides = 'lr' | 'left' | 'right' | 'tb' | 'all';
export type GradientStyle = 'linear' | 'diagonal' | 'radial' | 'aurora';

export type ExportPatternId =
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

export type PatternColorMode = 'auto' | 'accent' | 'custom';
export type PatternBrandStyle = 'fill' | 'outline' | 'outline_glow';

export interface ExportStudioConfig {
  templateId: ExportTemplateId;
  layoutPreset: ExportLayoutPresetId;
  overallScale: number; // 0.65 - 1.35
  detailUnlocked: boolean;
  mouseScale: number; // 0.65 - 1.35
  showBrandLogo: boolean;
  logoScale: number; // 0.65 - 1.4
  showLabels: boolean;
  labelScale: number; // 0.7 - 1.35
  labelAlign: ExportLabelAlign;
  spacingScale: number; // 0.6 - 1.5
  shadowIntensity: number; // 0 - 100

  // Color
  bgPresetId: string; // preset id or 'custom'
  bgHex: string;
  textColorMode: ExportTextColorMode;

  // Lighting
  lightingMode: ExportLightingMode;
  vignetteIntensity: number; // 0 - 100
  spotlightPos: SpotlightPosition;
  spotlightColor: string;
  spotlightIntensity: number; // 0 - 100
  spotlightSpread: number; // 20 - 100
  edgeSides: EdgeRimSides;
  edgePrimaryColor: string;
  edgeSecondaryColor: string;
  edgeWidth: number; // 10 - 100
  edgeIntensity: number; // 0 - 100
  gradientStyle: GradientStyle;
  gradientStopCount: 2 | 3 | 4;
  gradientColors: [string, string, string, string];
  gradientAngle: number; // 0 - 360
  gradientIntensity: number; // 0 - 100
  dualColor1: string;
  dualColor2: string;
  dualFlipped: boolean;
  dualIntensity: number; // 0 - 100
  haloColor: string;
  haloIntensity: number; // 0 - 100
  haloSpread: number; // 25 - 100
  horizonColor: string;
  horizonHeight: number; // 15 - 75
  horizonIntensity: number; // 0 - 100

  // Pattern
  patternId: ExportPatternId;
  patternOpacity: number; // 5 - 100
  patternScale: number; // 0.5 - 2.0
  patternColorMode: PatternColorMode;
  patternCustomColor: string;
  patternMouseFade: boolean;
  patternBrandStyle: PatternBrandStyle;
  patternAngle: number; // -45 - 45
  patternLineWidth: number; // 0.5 - 3
  patternHighlightAccent: boolean;
  patternMarginOffset: number; // 0 - 100
  patternTickAccent: boolean;
}

export interface ColorPreset {
  id: string;
  labelJa: string;
  labelEn: string;
  hex: string;
}

export const COLOR_PRESETS: ColorPreset[] = [
  { id: 'pure_black', labelJa: 'ピュアブラック', labelEn: 'Pure Black', hex: '#060607' },
  { id: 'dark', labelJa: 'ダーク', labelEn: 'Dark', hex: '#111113' },
  { id: 'graphite', labelJa: 'グラファイト', labelEn: 'Graphite', hex: '#1C1D22' },
  { id: 'warm_carbon', labelJa: 'ウォームカーボン', labelEn: 'Warm Carbon', hex: '#1B1715' },
  { id: 'midnight', labelJa: 'ミッドナイト', labelEn: 'Midnight', hex: '#0F131F' },
  { id: 'deep_navy', labelJa: 'ディープネイビー', labelEn: 'Deep Navy', hex: '#0B1628' },
  { id: 'forest_dark', labelJa: 'フォレストダーク', labelEn: 'Forest Dark', hex: '#0E1915' },
  { id: 'deep_plum', labelJa: 'ディーププラム', labelEn: 'Deep Plum', hex: '#19111D' },
  { id: 'slate_gray', labelJa: 'スレートグレー', labelEn: 'Slate Gray', hex: '#2B303A' },
  { id: 'titanium_silver', labelJa: 'チタンシルバー', labelEn: 'Titanium Silver', hex: '#B8BCC6' },
  { id: 'warm_paper', labelJa: 'ウォームペーパー', labelEn: 'Warm Paper', hex: '#EAE5DC' },
  { id: 'soft_light', labelJa: 'ソフトライト', labelEn: 'Soft Light', hex: '#DCE0E8' },
  { id: 'pure_light', labelJa: 'ピュアライト', labelEn: 'Pure Light', hex: '#F3F4F8' },
  { id: 'off_white', labelJa: 'オフホワイト', labelEn: 'Off White', hex: '#F9F8F5' },
];

export const DEFAULT_EXPORT_CONFIG: ExportStudioConfig = {
  templateId: 'x',
  layoutPreset: 'standard',
  overallScale: 1,
  detailUnlocked: false,
  mouseScale: 1,
  showBrandLogo: true,
  logoScale: 1,
  showLabels: true,
  labelScale: 1,
  labelAlign: 'center',
  spacingScale: 1,
  shadowIntensity: 68,

  bgPresetId: 'dark',
  bgHex: '#111113',
  textColorMode: 'auto',

  lightingMode: 'spotlight',
  vignetteIntensity: 32,
  spotlightPos: 'top',
  spotlightColor: '#FFFFFF',
  spotlightIntensity: 38,
  spotlightSpread: 62,
  edgeSides: 'lr',
  edgePrimaryColor: '#FF5500',
  edgeSecondaryColor: '#3B82F6',
  edgeWidth: 34,
  edgeIntensity: 48,
  gradientStyle: 'diagonal',
  gradientStopCount: 3,
  gradientColors: ['#111113', '#1E1512', '#FF5500', '#3B82F6'],
  gradientAngle: 135,
  gradientIntensity: 42,
  dualColor1: '#FF5500',
  dualColor2: '#3B82F6',
  dualFlipped: false,
  dualIntensity: 46,
  haloColor: '#FF5500',
  haloIntensity: 44,
  haloSpread: 58,
  horizonColor: '#FF5500',
  horizonHeight: 36,
  horizonIntensity: 45,

  patternId: 'none',
  patternOpacity: 36,
  patternScale: 1,
  patternColorMode: 'auto',
  patternCustomColor: '#FF5500',
  patternMouseFade: true,
  patternBrandStyle: 'fill',
  patternAngle: -18,
  patternLineWidth: 1,
  patternHighlightAccent: false,
  patternMarginOffset: 42,
  patternTickAccent: true,
};

export interface TemplateSpec {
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

export const TEMPLATES: Record<ExportTemplateId, TemplateSpec> = {
  x: {
    id: 'x',
    width: 1200,
    height: 675,
    padX: 56,
    padTop: 40,
    padBottom: 36,
    titleSize: 13,
    titleTracking: 3.6,
    headerReserve: 40,
    footerReserve: 50,
    lockupMaxH: 28,
    lockupMaxW: 196,
    wordmarkFallbackSize: 18,
    wordmarkFallbackTracking: 0.9,
  },
  wallpaper: {
    id: 'wallpaper',
    width: 1920,
    height: 1080,
    padX: 90,
    padTop: 62,
    padBottom: 56,
    titleSize: 18,
    titleTracking: 5.2,
    headerReserve: 60,
    footerReserve: 74,
    lockupMaxH: 38,
    lockupMaxW: 268,
    wordmarkFallbackSize: 25,
    wordmarkFallbackTracking: 1.2,
  },
  header: {
    id: 'header',
    width: 1500,
    height: 500,
    padX: 60,
    padTop: 30,
    padBottom: 26,
    titleSize: 12,
    titleTracking: 3.2,
    headerReserve: 32,
    footerReserve: 40,
    lockupMaxH: 24,
    lockupMaxW: 168,
    wordmarkFallbackSize: 16,
    wordmarkFallbackTracking: 0.85,
  },
  square: {
    id: 'square',
    width: 1080,
    height: 1080,
    padX: 62,
    padTop: 52,
    padBottom: 48,
    titleSize: 15,
    titleTracking: 4.2,
    headerReserve: 50,
    footerReserve: 64,
    lockupMaxH: 32,
    lockupMaxW: 224,
    wordmarkFallbackSize: 21,
    wordmarkFallbackTracking: 1.0,
  },
  portrait: {
    id: 'portrait',
    width: 1080,
    height: 1350,
    padX: 62,
    padTop: 60,
    padBottom: 56,
    titleSize: 16,
    titleTracking: 4.4,
    headerReserve: 56,
    footerReserve: 72,
    lockupMaxH: 34,
    lockupMaxW: 238,
    wordmarkFallbackSize: 22,
    wordmarkFallbackTracking: 1.05,
  },
  story: {
    id: 'story',
    width: 1080,
    height: 1920,
    padX: 66,
    padTop: 86,
    padBottom: 72,
    titleSize: 17,
    titleTracking: 4.8,
    headerReserve: 68,
    footerReserve: 84,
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

export function normalizeHex(hex: string, fallback = '#111113'): string {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toUpperCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const exp = clean
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${exp.toUpperCase()}`;
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHex(hex, '#111113').slice(1);
  return {
    r: parseInt(norm.slice(0, 2), 16),
    g: parseInt(norm.slice(2, 4), 16),
    b: parseInt(norm.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(4)})`;
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function resolveIsDarkSurface(hex: string, textColorMode: ExportTextColorMode): boolean {
  if (textColorMode === 'white') return true;
  if (textColorMode === 'black') return false;
  return getRelativeLuminance(hex) < 0.36;
}

function shiftHexLuminance(hex: string, delta: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const nr = clamp(r + delta);
  const ng = clamp(g + delta);
  const nb = clamp(b + delta);
  return `#${[nr, ng, nb].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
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
  strokeWidth = 0,
  strokeOnly = false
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
    if (strokeWidth > 0) {
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(ch, cursorX, y);
    }
    if (!strokeOnly) {
      ctx.fillText(ch, cursorX, y);
    }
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

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureTrackedText(ctx, candidate, tracking) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  // Truncate last line if overflow
  const lastIdx = lines.length - 1;
  if (lastIdx >= 0 && measureTrackedText(ctx, lines[lastIdx], tracking) > maxWidth) {
    let trimmed = lines[lastIdx];
    while (trimmed.length > 1 && measureTrackedText(ctx, `${trimmed}…`, tracking) > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[lastIdx] = `${trimmed}…`;
  }

  lines.forEach((line, idx) => {
    drawTrackedText(ctx, line, x, y + idx * lineHeight, tracking, align);
  });
  return lines.length;
}

function splitDisplayName(displayName: string): { model: string; edition: string | null } {
  const trimmed = displayName.trim();
  const parenMatch = trimmed.match(/^(.*?)\s*[（(]([^）)]+)[）)]\s*$/);
  if (parenMatch && parenMatch[1].trim()) {
    return { model: parenMatch[1].trim(), edition: parenMatch[2].trim() };
  }
  return { model: trimmed, edition: null };
}

function drawMouseDeckSymbolPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  alpha: number,
  style: PatternBrandStyle = 'fill'
) {
  // Official 218 x 275 2-wing mark
  const scale = size / 275;
  const ox = cx - (218 * scale) / 2;
  const oy = cy - (275 * scale) / 2;
  const leftPts: Array<[number, number]> = [
    [31.5, 0],
    [90, 64],
    [90, 124],
    [42, 71],
    [42, 159],
    [90, 212],
    [90, 275],
    [0, 176],
    [0, 29],
  ];
  const rightPts: Array<[number, number]> = [
    [186.5, 0],
    [128, 64],
    [128, 124],
    [176, 71],
    [176, 159],
    [128, 212],
    [128, 275],
    [218, 176],
    [218, 29],
  ];

  const tracePoly = (pts: Array<[number, number]>) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const tx = ox + px * scale;
      const ty = oy + py * scale;
      if (i === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    });
    ctx.closePath();
  };

  ctx.save();
  ctx.globalAlpha = alpha;
  if (style === 'outline' || style === 'outline_glow') {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, scale * 4);
    ctx.lineJoin = 'round';
    if (style === 'outline_glow') {
      ctx.shadowColor = color;
      ctx.shadowBlur = Math.max(10, size * 0.12);
    }
    tracePoly(leftPts);
    ctx.stroke();
    tracePoly(rightPts);
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    tracePoly(leftPts);
    ctx.fill();
    tracePoly(rightPts);
    ctx.fill();
  }
  ctx.restore();
}

interface PlacedMouseSlot {
  deviceIndex: number;
  cellX: number;
  cellY: number;
  cellW: number;
  cellH: number;
  mouseCx: number;
  mouseCy: number;
  mouseW: number;
  mouseH: number;
  placardTopY: number;
  placardX: number;
  placardMaxW: number;
  modelFontSize: number;
  editionFontSize: number;
  logoMaxH: number;
  logoMaxW: number;
  isHero: boolean;
}

function computeGridDimensions(count: number, template: ExportTemplateId): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (template === 'header') {
    if (count <= 6) return { cols: count, rows: 1 };
    if (count <= 12) return { cols: Math.ceil(count / 2), rows: 2 };
    if (count <= 18) return { cols: Math.ceil(count / 3), rows: 3 };
    return { cols: 8, rows: Math.ceil(count / 8) };
  }
  if (template === 'x' || template === 'wallpaper') {
    if (count <= 4) return { cols: count, rows: 1 };
    if (count <= 8) return { cols: 4, rows: 2 };
    if (count <= 12) return { cols: 4, rows: 3 };
    if (count <= 15) return { cols: 5, rows: 3 };
    if (count <= 20) return { cols: 5, rows: 4 };
    return { cols: 6, rows: Math.ceil(count / 6) };
  }
  if (template === 'square') {
    if (count === 2) return { cols: 2, rows: 1 };
    if (count <= 4) return { cols: 2, rows: 2 };
    if (count <= 6) return { cols: 3, rows: 2 };
    if (count <= 9) return { cols: 3, rows: 3 };
    if (count <= 12) return { cols: 4, rows: 3 };
    if (count <= 16) return { cols: 4, rows: 4 };
    if (count <= 20) return { cols: 5, rows: 4 };
    return { cols: 5, rows: Math.ceil(count / 5) };
  }
  if (template === 'portrait') {
    if (count === 2) return { cols: 2, rows: 1 };
    if (count <= 4) return { cols: 2, rows: 2 };
    if (count <= 6) return { cols: 2, rows: 3 };
    if (count <= 9) return { cols: 3, rows: 3 };
    if (count <= 12) return { cols: 3, rows: 4 };
    if (count <= 16) return { cols: 4, rows: 4 };
    if (count <= 20) return { cols: 4, rows: 5 };
    return { cols: 4, rows: Math.ceil(count / 4) };
  }
  // story
  if (count === 2) return { cols: 1, rows: 2 };
  if (count <= 6) return { cols: 2, rows: Math.ceil(count / 2) };
  if (count <= 12) return { cols: 3, rows: Math.ceil(count / 3) };
  if (count <= 16) return { cols: 4, rows: 4 };
  return { cols: 4, rows: Math.ceil(count / 4) };
}

function computeMouseSlots(
  devices: CollectionDeviceView[],
  mouseImgs: Array<HTMLImageElement | null>,
  spec: TemplateSpec,
  config: ExportStudioConfig
): PlacedMouseSlot[] {
  const count = devices.length;
  if (count === 0) return [];

  const stageTop = spec.padTop + spec.headerReserve;
  const stageBottom = spec.height - spec.padBottom - spec.footerReserve;
  const availW = spec.width - spec.padX * 2;
  const availH = Math.max(160, stageBottom - stageTop);

  const mouseFactor = config.detailUnlocked ? config.mouseScale : config.overallScale;
  const logoFactor = config.detailUnlocked ? config.logoScale : config.overallScale;
  const labelFactor = config.detailUnlocked ? config.labelScale : config.overallScale;
  const showLogo = config.detailUnlocked ? config.showBrandLogo : true;
  const showLabels = config.detailUnlocked ? config.showLabels : true;
  const labelAlign = config.detailUnlocked ? config.labelAlign : 'center';
  const spacingMult = config.detailUnlocked ? config.spacingScale : 1;

  const isWideHeader = config.templateId === 'header';
  const isGallery = config.layoutPreset === 'gallery';
  const isShowcase = config.layoutPreset === 'showcase' && count >= 2;
  const isTrueScale = config.layoutPreset === 'true_scale';

  // For true_scale, calculate each mouse's physical length ratio relative to max selected length
  const lengths = devices.map((d) => {
    const mm = d.spec?.dimensionsMm?.length;
    return typeof mm === 'number' && mm > 60 && mm < 200 ? mm : 122;
  });
  const maxLengthMm = Math.max(...lengths, 122);

  const buildSlot = (
    deviceIndex: number,
    cellX: number,
    cellY: number,
    cellW: number,
    cellH: number,
    isHero: boolean
  ): PlacedMouseSlot => {
    const dev = devices[deviceIndex];
    const mouseImg = mouseImgs[deviceIndex];
    const { edition } = splitDisplayName(dev.displayName);
    const hasBrand = Boolean(showLogo && (dev.brand || dev.spec?.brand));
    const photoOnly = labelAlign === 'photo_only' || (!showLabels && !hasBrand);

    const baseModelFs = isHero
      ? Math.max(16, Math.min(30, Math.round(cellW * 0.055)))
      : count <= 2
        ? Math.max(15, Math.min(24, Math.round(cellW * 0.044)))
        : Math.max(10, Math.min(18, Math.round(cellW * 0.056)));
    const modelFontSize = Math.max(9, Math.round(baseModelFs * labelFactor));
    const editionFontSize = Math.max(8, Math.round(modelFontSize * 0.76));
    const baseLogoH = isHero
      ? Math.max(15, Math.min(26, cellH * 0.052))
      : count <= 2
        ? Math.max(14, Math.min(22, cellH * 0.048))
        : Math.max(9, Math.min(16, cellH * 0.058));
    const logoMaxH = Math.max(8, Math.round(baseLogoH * logoFactor));
    const logoMaxW = Math.min(cellW * 0.62, logoMaxH * 6.4);

    const brandGap = hasBrand && showLabels ? (isHero ? 9 : 5) : 0;
    const placardH = photoOnly
      ? 0
      : (hasBrand ? logoMaxH + brandGap : 0) +
        (showLabels
          ? edition
            ? modelFontSize * 1.24 + editionFontSize * 1.28 + 3
            : modelFontSize * (count > 12 ? 1.45 : 1.95)
          : 0);

    const mouseToPlacardGap = photoOnly
      ? 0
      : isWideHeader
        ? 8
        : isGallery
          ? Math.max(14, Math.min(26, cellH * 0.08))
          : isHero
            ? 18
            : Math.max(8, Math.min(16, cellH * 0.055));

    const padInner = isGallery ? 0.8 : 0.9;
    const imgAreaW = Math.max(44, cellW * padInner);
    const imgAreaH = Math.max(48, cellH - placardH - mouseToPlacardGap);

    const trueScaleRatio = isTrueScale ? lengths[deviceIndex] / maxLengthMm : 1;
    const fillFactor = (isHero ? 0.92 : isGallery ? 0.82 : 0.88) * mouseFactor * trueScaleRatio;

    let drawW = imgAreaW * Math.min(1.2, fillFactor);
    let drawH = imgAreaH * Math.min(1.2, fillFactor);

    if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
      const baseScale = Math.min(
        (imgAreaW * 0.92) / mouseImg.naturalWidth,
        (imgAreaH * 0.92) / mouseImg.naturalHeight
      );
      const finalScale = baseScale * Math.max(0.45, Math.min(1.38, mouseFactor * trueScaleRatio));
      drawW = mouseImg.naturalWidth * finalScale;
      drawH = mouseImg.naturalHeight * finalScale;
    }

    const totalContentH = imgAreaH + mouseToPlacardGap + placardH;
    const topY = cellY + Math.max(0, (cellH - totalContentH) / 2);
    const mouseCx = cellX + cellW / 2;
    const mouseCy = topY + imgAreaH / 2;
    const placardTopY = topY + imgAreaH + mouseToPlacardGap;
    const placardX = labelAlign === 'left' ? cellX + cellW * 0.08 : mouseCx;
    const placardMaxW = cellW * (labelAlign === 'left' ? 0.84 : 0.94);

    return {
      deviceIndex,
      cellX,
      cellY,
      cellW,
      cellH,
      mouseCx,
      mouseCy,
      mouseW: drawW,
      mouseH: drawH,
      placardTopY,
      placardX,
      placardMaxW,
      modelFontSize,
      editionFontSize,
      logoMaxH,
      logoMaxW,
      isHero,
    };
  };

  if (count === 1) {
    const heroW = Math.min(availW * (isGallery ? 0.72 : 0.84), spec.width * 0.64);
    const heroH = availH * (isGallery ? 0.9 : 0.96);
    const x = spec.padX + (availW - heroW) / 2;
    const y = stageTop + (availH - heroH) / 2;
    return [buildSlot(0, x, y, heroW, heroH, true)];
  }

  if (isShowcase) {
    const isVertical = spec.height > spec.width * 1.1;
    const restCount = count - 1;
    const gap = Math.round((isVertical ? 28 : 34) * spacingMult);
    const slots: PlacedMouseSlot[] = [];

    if (isVertical) {
      const heroH = availH * (restCount <= 3 ? 0.48 : 0.4);
      slots.push(buildSlot(0, spec.padX, stageTop, availW, heroH, true));
      const subTop = stageTop + heroH + gap;
      const subH = Math.max(120, availH - heroH - gap);
      const subCols = restCount <= 2 ? restCount : restCount <= 6 ? 3 : 4;
      const subRows = Math.ceil(restCount / subCols);
      const cellGapX = Math.round(20 * spacingMult);
      const cellGapY = Math.round(20 * spacingMult);
      const cellW = (availW - cellGapX * (subCols - 1)) / subCols;
      const cellH = (subH - cellGapY * (subRows - 1)) / subRows;
      for (let i = 0; i < restCount; i++) {
        const r = Math.floor(i / subCols);
        const c = i % subCols;
        const inRow = r === subRows - 1 ? restCount - r * subCols : subCols;
        const rowW = inRow * cellW + Math.max(0, inRow - 1) * cellGapX;
        const rowOffset = (availW - rowW) / 2;
        slots.push(
          buildSlot(
            i + 1,
            spec.padX + rowOffset + c * (cellW + cellGapX),
            subTop + r * (cellH + cellGapY),
            cellW,
            cellH,
            false
          )
        );
      }
    } else {
      const heroW = availW * (restCount <= 2 ? 0.46 : restCount <= 6 ? 0.4 : 0.34);
      slots.push(buildSlot(0, spec.padX, stageTop, heroW, availH, true));
      const subX = spec.padX + heroW + gap;
      const subW = Math.max(140, availW - heroW - gap);
      const subCols = restCount === 1 ? 1 : restCount <= 4 ? 2 : restCount <= 9 ? 3 : 4;
      const subRows = Math.ceil(restCount / subCols);
      const cellGapX = Math.round(20 * spacingMult);
      const cellGapY = Math.round(18 * spacingMult);
      const cellW = (subW - cellGapX * (subCols - 1)) / subCols;
      const cellH = (availH - cellGapY * (subRows - 1)) / subRows;
      for (let i = 0; i < restCount; i++) {
        const r = Math.floor(i / subCols);
        const c = i % subCols;
        const inRow = r === subRows - 1 ? restCount - r * subCols : subCols;
        const rowW = inRow * cellW + Math.max(0, inRow - 1) * cellGapX;
        const rowOffset = (subW - rowW) / 2;
        slots.push(
          buildSlot(
            i + 1,
            subX + rowOffset + c * (cellW + cellGapX),
            stageTop + r * (cellH + cellGapY),
            cellW,
            cellH,
            false
          )
        );
      }
    }
    return slots;
  }

  // Standard / Gallery / True Scale Grid
  const { cols, rows } = computeGridDimensions(count, config.templateId);
  const baseGapX = isWideHeader ? 24 : count === 2 ? 48 : isGallery ? 40 : count <= 8 ? 30 : 20;
  const baseGapY = isWideHeader ? 16 : count === 2 ? 44 : isGallery ? 38 : count <= 8 ? 28 : 20;
  const gapX = Math.round(baseGapX * spacingMult);
  const gapY = Math.round(baseGapY * spacingMult);

  const cellW = (availW - gapX * (cols - 1)) / cols;
  const cellH = (availH - gapY * (rows - 1)) / rows;

  const slots: PlacedMouseSlot[] = [];
  for (let idx = 0; idx < count; idx++) {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const rowW = inRow * cellW + Math.max(0, inRow - 1) * gapX;
    const rowOffsetX = (availW - rowW) / 2;
    const x = spec.padX + rowOffsetX + col * (cellW + gapX);
    const y = stageTop + row * (cellH + gapY);
    slots.push(buildSlot(idx, x, y, cellW, cellH, false));
  }
  return slots;
}

function drawBaseBackground(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  bgHex: string,
  isDark: boolean
) {
  const norm = normalizeHex(bgHex, '#111113');
  const { width, height } = spec;
  const topColor = shiftHexLuminance(norm, isDark ? 6 : 4);
  const bottomColor = shiftHexLuminance(norm, isDark ? -6 : -6);
  const g = ctx.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, topColor);
  g.addColorStop(0.55, norm);
  g.addColorStop(1, bottomColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

function drawLightingLayer(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  config: ExportStudioConfig,
  isDark: boolean,
  slots: PlacedMouseSlot[]
) {
  const { width, height } = spec;
  const maxDim = Math.max(width, height);
  ctx.save();

  if (config.lightingMode === 'spotlight') {
    const intensity = (config.spotlightIntensity / 100) * (isDark ? 0.5 : 0.65);
    const spread = Math.max(0.2, config.spotlightSpread / 100);
    const posMap: Record<SpotlightPosition, [number, number]> = {
      top: [0.5, 0.12],
      center: [0.5, 0.48],
      top_left: [0.14, 0.12],
      top_right: [0.86, 0.12],
      bottom: [0.5, 0.92],
    };
    const [px, py] = posMap[config.spotlightPos];
    const r = maxDim * (0.32 + spread * 0.65);
    const grad = ctx.createRadialGradient(width * px, height * py, r * 0.03, width * px, height * py, r);
    grad.addColorStop(0, hexToRgba(config.spotlightColor, intensity));
    grad.addColorStop(0.45, hexToRgba(config.spotlightColor, intensity * 0.34));
    grad.addColorStop(1, hexToRgba(config.spotlightColor, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (config.lightingMode === 'edge_rim') {
    const intensity = (config.edgeIntensity / 100) * 0.48;
    const bandRatio = 0.06 + (config.edgeWidth / 100) * 0.28;
    const drawEdge = (x0: number, y0: number, x1: number, y1: number, color: string) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, hexToRgba(color, intensity));
      g.addColorStop(0.42, hexToRgba(color, intensity * 0.3));
      g.addColorStop(1, hexToRgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    };
    const wBand = width * bandRatio;
    const hBand = height * bandRatio;
    if (config.edgeSides === 'left' || config.edgeSides === 'lr' || config.edgeSides === 'all') {
      drawEdge(0, 0, wBand, 0, config.edgePrimaryColor);
    }
    if (config.edgeSides === 'right' || config.edgeSides === 'lr' || config.edgeSides === 'all') {
      drawEdge(
        width,
        0,
        width - wBand,
        0,
        config.edgeSides === 'right' ? config.edgePrimaryColor : config.edgeSecondaryColor
      );
    }
    if (config.edgeSides === 'tb' || config.edgeSides === 'all') {
      drawEdge(0, 0, 0, hBand, config.edgePrimaryColor);
      drawEdge(0, height, 0, height - hBand, config.edgeSecondaryColor);
    }
  } else if (config.lightingMode === 'gradient') {
    const alpha = Math.max(0.05, config.gradientIntensity / 100);
    const stops = config.gradientColors.slice(0, config.gradientStopCount);
    ctx.globalAlpha = alpha;
    if (config.gradientStyle === 'radial') {
      const r = Math.hypot(width, height) * 0.56;
      const g = ctx.createRadialGradient(width * 0.5, height * 0.45, 0, width * 0.5, height * 0.5, r);
      stops.forEach((c, idx) => {
        g.addColorStop(idx / Math.max(1, stops.length - 1), normalizeHex(c));
      });
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    } else if (config.gradientStyle === 'aurora') {
      const anchors: Array<[number, number, number]> = [
        [0.18, 0.2, 0.58],
        [0.82, 0.26, 0.54],
        [0.52, 0.85, 0.62],
        [0.22, 0.78, 0.48],
      ];
      stops.forEach((c, idx) => {
        const [ax, ay, ar] = anchors[idx % anchors.length];
        const rad = maxDim * ar;
        const g = ctx.createRadialGradient(width * ax, height * ay, rad * 0.04, width * ax, height * ay, rad);
        g.addColorStop(0, hexToRgba(c, 0.72));
        g.addColorStop(0.55, hexToRgba(c, 0.22));
        g.addColorStop(1, hexToRgba(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      });
    } else {
      const angleDeg = config.gradientStyle === 'diagonal' ? config.gradientAngle : config.gradientAngle;
      const rad = (angleDeg * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const half = Math.hypot(width, height) * 0.5;
      const g = ctx.createLinearGradient(
        width / 2 - dx * half,
        height / 2 - dy * half,
        width / 2 + dx * half,
        height / 2 + dy * half
      );
      stops.forEach((c, idx) => {
        g.addColorStop(idx / Math.max(1, stops.length - 1), normalizeHex(c));
      });
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalAlpha = 1;
  } else if (config.lightingMode === 'dual_glow') {
    const intensity = (config.dualIntensity / 100) * 0.46;
    const c1 = config.dualFlipped ? config.dualColor2 : config.dualColor1;
    const c2 = config.dualFlipped ? config.dualColor1 : config.dualColor2;
    const r1 = maxDim * 0.68;
    const g1 = ctx.createRadialGradient(width * 0.08, height * 0.14, 0, width * 0.1, height * 0.16, r1);
    g1.addColorStop(0, hexToRgba(c1, intensity));
    g1.addColorStop(0.5, hexToRgba(c1, intensity * 0.25));
    g1.addColorStop(1, hexToRgba(c1, 0));
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);

    const r2 = maxDim * 0.68;
    const g2 = ctx.createRadialGradient(width * 0.92, height * 0.88, 0, width * 0.9, height * 0.86, r2);
    g2.addColorStop(0, hexToRgba(c2, intensity));
    g2.addColorStop(0.5, hexToRgba(c2, intensity * 0.25));
    g2.addColorStop(1, hexToRgba(c2, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, width, height);
  } else if (config.lightingMode === 'mouse_halo') {
    const intensity = (config.haloIntensity / 100) * 0.56;
    const spreadMult = 0.55 + (config.haloSpread / 100) * 0.9;
    slots.forEach((slot) => {
      const r = Math.max(slot.mouseW, slot.mouseH) * 0.65 * spreadMult;
      const g = ctx.createRadialGradient(slot.mouseCx, slot.mouseCy, r * 0.04, slot.mouseCx, slot.mouseCy, r);
      g.addColorStop(0, hexToRgba(config.haloColor, intensity));
      g.addColorStop(0.45, hexToRgba(config.haloColor, intensity * 0.32));
      g.addColorStop(1, hexToRgba(config.haloColor, 0));
      ctx.fillStyle = g;
      ctx.fillRect(slot.mouseCx - r, slot.mouseCy - r, r * 2, r * 2);
    });
  } else if (config.lightingMode === 'horizon') {
    const intensity = (config.horizonIntensity / 100) * 0.55;
    const hBand = height * Math.max(0.15, config.horizonHeight / 100);
    const g = ctx.createLinearGradient(0, height, 0, height - hBand);
    g.addColorStop(0, hexToRgba(config.horizonColor, intensity));
    g.addColorStop(0.5, hexToRgba(config.horizonColor, intensity * 0.28));
    g.addColorStop(1, hexToRgba(config.horizonColor, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, height - hBand, width, hBand);

    // Subtle center bloom on floor
    const rad = width * 0.52;
    const bloom = ctx.createRadialGradient(width * 0.5, height, 0, width * 0.5, height, rad);
    bloom.addColorStop(0, hexToRgba(config.horizonColor, intensity * 0.55));
    bloom.addColorStop(1, hexToRgba(config.horizonColor, 0));
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, width, height);
  }

  // Independent Vignette layer
  if (config.vignetteIntensity > 0) {
    const vAlpha = (config.vignetteIntensity / 100) * (isDark ? 0.72 : 0.28);
    const vigR = Math.hypot(width, height) * 0.58;
    const vig = ctx.createRadialGradient(width * 0.5, height * 0.48, vigR * 0.28, width * 0.5, height * 0.5, vigR);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.68, `rgba(0, 0, 0, ${(vAlpha * 0.34).toFixed(4)})`);
    vig.addColorStop(1, `rgba(0, 0, 0, ${vAlpha.toFixed(4)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function drawPatternLayer(
  ctx: CanvasRenderingContext2D,
  spec: TemplateSpec,
  config: ExportStudioConfig,
  isDark: boolean,
  slots: PlacedMouseSlot[],
  wordmarkImg: HTMLImageElement | null,
  symbolImg: HTMLImageElement | null
) {
  if (config.patternId === 'none') return;
  const { width, height } = spec;

  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const pctx = off.getContext('2d');
  if (!pctx) return;

  const patternHex =
    config.patternColorMode === 'accent'
      ? '#FF5500'
      : config.patternColorMode === 'custom'
        ? normalizeHex(config.patternCustomColor, '#FF5500')
        : isDark
          ? '#F4F4F6'
          : '#18181F';

  const opacity = Math.max(0.03, Math.min(1, config.patternOpacity / 100));
  const scale = Math.max(0.45, Math.min(2.2, config.patternScale));
  const lw = Math.max(0.5, Math.min(3.5, config.patternLineWidth));
  const accentHex = '#FF5500';

  pctx.save();
  const baseLine = hexToRgba(patternHex, opacity * 0.38);
  const strongLine = hexToRgba(patternHex, opacity * 0.68);
  const accentLine = hexToRgba(accentHex, Math.min(0.85, opacity * 0.85));

  if (config.patternId === 'watermark') {
    const angleRad = (config.patternAngle * Math.PI) / 180;
    pctx.translate(width / 2, height / 2);
    pctx.rotate(angleRad);
    const diag = Math.hypot(width, height) * 0.72;
    const stepX = 320 * scale;
    const stepY = 110 * scale;
    const fontSize = Math.round(24 * scale);
    const tinted =
      wordmarkImg && config.patternBrandStyle === 'fill'
        ? tintImageToCanvas(wordmarkImg, patternHex)
        : null;

    for (let y = -diag, row = 0; y <= diag; y += stepY, row++) {
      const offsetX = row % 2 === 0 ? 0 : stepX * 0.5;
      for (let x = -diag - stepX; x <= diag + stepX; x += stepX) {
        if (tinted && wordmarkImg && config.patternBrandStyle === 'fill') {
          const drawH = 20 * scale;
          const drawW = (wordmarkImg.naturalWidth / wordmarkImg.naturalHeight) * drawH;
          pctx.globalAlpha = opacity * 0.26;
          pctx.drawImage(tinted, x + offsetX - drawW / 2, y - drawH / 2, drawW, drawH);
        } else {
          pctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
          pctx.fillStyle = hexToRgba(patternHex, opacity * 0.24);
          pctx.strokeStyle = hexToRgba(patternHex, opacity * 0.42);
          pctx.textBaseline = 'middle';
          if (config.patternBrandStyle === 'outline_glow') {
            pctx.shadowColor = patternHex;
            pctx.shadowBlur = 10;
          } else {
            pctx.shadowBlur = 0;
          }
          drawTrackedText(
            pctx,
            'MOUSE DECK',
            x + offsetX,
            y,
            2.4 * scale,
            'center',
            config.patternBrandStyle === 'fill' ? 0 : Math.max(1, 1.2 * scale),
            config.patternBrandStyle !== 'fill'
          );
        }
      }
    }
  } else if (config.patternId === 'symbol') {
    const angleRad = (config.patternAngle * Math.PI) / 180;
    pctx.translate(width / 2, height / 2);
    pctx.rotate(angleRad);
    const size = Math.min(width, height) * 0.62 * scale;
    if (symbolImg && config.patternBrandStyle === 'fill') {
      const tinted = tintImageToCanvas(symbolImg, patternHex) ?? symbolImg;
      const drawH = size;
      const drawW = (symbolImg.naturalWidth / symbolImg.naturalHeight) * drawH;
      pctx.globalAlpha = opacity * 0.22;
      pctx.drawImage(tinted, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      drawMouseDeckSymbolPath(pctx, 0, 0, size, patternHex, opacity * 0.28, config.patternBrandStyle);
    }
  } else if (config.patternId === 'typo') {
    const angleRad = (config.patternAngle * Math.PI) / 180;
    pctx.translate(width / 2, height / 2);
    pctx.rotate(angleRad);
    const fontSize = Math.round(Math.min(width, height) * 0.24 * scale);
    pctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
    pctx.fillStyle = hexToRgba(patternHex, opacity * 0.18);
    pctx.strokeStyle = hexToRgba(patternHex, opacity * 0.38);
    pctx.textBaseline = 'middle';
    if (config.patternBrandStyle === 'outline_glow') {
      pctx.shadowColor = patternHex;
      pctx.shadowBlur = 18;
    }
    const lineGap = fontSize * 1.12;
    [-1, 0, 1].forEach((row) => {
      drawTrackedText(
        pctx,
        'MOUSE DECK',
        row * 50 * scale,
        row * lineGap,
        fontSize * 0.08,
        'center',
        config.patternBrandStyle === 'fill' ? 0 : Math.max(1.2, lw * 1.4),
        config.patternBrandStyle !== 'fill'
      );
    });
  } else if (config.patternId === 'dots') {
    const step = Math.max(14, Math.round(28 * scale));
    const radius = Math.max(0.8, lw * 1.15);
    for (let y = step / 2, ri = 0; y < height; y += step, ri++) {
      for (let x = step / 2, ci = 0; x < width; x += step, ci++) {
        const isAccent = config.patternHighlightAccent && ri % 4 === 0 && ci % 4 === 0;
        pctx.fillStyle = isAccent ? accentLine : strongLine;
        pctx.beginPath();
        pctx.arc(x, y, isAccent ? radius * 1.5 : radius, 0, Math.PI * 2);
        pctx.fill();
      }
    }
  } else if (config.patternId === 'blueprint') {
    const minor = Math.max(16, Math.round(32 * scale));
    const majorEvery = 4;
    pctx.lineWidth = lw;
    pctx.strokeStyle = baseLine;
    pctx.beginPath();
    for (let x = 0, i = 0; x <= width; x += minor, i++) {
      if (i % majorEvery === 0) continue;
      pctx.moveTo(x + 0.5, 0);
      pctx.lineTo(x + 0.5, height);
    }
    for (let y = 0, i = 0; y <= height; y += minor, i++) {
      if (i % majorEvery === 0) continue;
      pctx.moveTo(0, y + 0.5);
      pctx.lineTo(width, y + 0.5);
    }
    pctx.stroke();

    pctx.strokeStyle = config.patternHighlightAccent ? accentLine : strongLine;
    pctx.lineWidth = lw * 1.2;
    pctx.beginPath();
    for (let x = 0; x <= width; x += minor * majorEvery) {
      pctx.moveTo(x + 0.5, 0);
      pctx.lineTo(x + 0.5, height);
    }
    for (let y = 0; y <= height; y += minor * majorEvery) {
      pctx.moveTo(0, y + 0.5);
      pctx.lineTo(width, y + 0.5);
    }
    pctx.stroke();
  } else if (config.patternId === 'diagonal') {
    const step = Math.max(14, Math.round(28 * scale));
    pctx.lineWidth = lw;
    for (let i = -height, idx = 0; i < width + height; i += step, idx++) {
      pctx.strokeStyle = config.patternHighlightAccent && idx % 6 === 0 ? accentLine : baseLine;
      pctx.beginPath();
      pctx.moveTo(i, 0);
      pctx.lineTo(i - height, height);
      pctx.stroke();
    }
  } else if (config.patternId === 'contour') {
    const rings = Math.max(6, Math.round(14 / Math.max(0.6, scale * 0.7)));
    const cx = width * 0.52;
    const cy = height * 0.48;
    pctx.lineWidth = lw;
    for (let i = 1; i <= rings; i++) {
      const rx = width * 0.08 * i * scale;
      const ry = height * 0.075 * i * scale;
      pctx.strokeStyle = config.patternHighlightAccent && i % 4 === 0 ? accentLine : baseLine;
      pctx.beginPath();
      for (let a = 0; a <= Math.PI * 2 + 0.05; a += 0.08) {
        const wobble = 1 + 0.08 * Math.sin(a * 3 + i * 0.7) + 0.05 * Math.cos(a * 5 - i * 0.4);
        const x = cx + Math.cos(a) * rx * wobble;
        const y = cy + Math.sin(a) * ry * wobble;
        if (a === 0) pctx.moveTo(x, y);
        else pctx.lineTo(x, y);
      }
      pctx.closePath();
      pctx.stroke();
    }
  } else if (config.patternId === 'honeycomb') {
    const r = Math.max(14, Math.round(28 * scale));
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    pctx.lineWidth = lw;
    pctx.strokeStyle = baseLine;
    for (let col = -1; col * dx < width + r * 2; col++) {
      for (let row = -1; row * dy < height + r * 2; row++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
        const isAcc = config.patternHighlightAccent && (col + row) % 7 === 0;
        pctx.strokeStyle = isAcc ? accentLine : baseLine;
        pctx.beginPath();
        for (let s = 0; s < 6; s++) {
          const ang = (Math.PI / 3) * s;
          const px = cx + r * Math.cos(ang);
          const py = cy + r * Math.sin(ang);
          if (s === 0) pctx.moveTo(px, py);
          else pctx.lineTo(px, py);
        }
        pctx.closePath();
        pctx.stroke();
      }
    }
  } else if (config.patternId === 'crosshair') {
    const margin = Math.round(24 + (config.patternMarginOffset / 100) * 60);
    const step = Math.max(60, Math.round(120 * scale));
    const arm = Math.max(5, Math.round(8 * scale));
    pctx.lineWidth = lw;
    for (let y = margin, r = 0; y <= height - margin; y += step, r++) {
      for (let x = margin, c = 0; x <= width - margin; x += step, c++) {
        pctx.strokeStyle = config.patternTickAccent && r % 2 === 0 && c % 2 === 0 ? accentLine : strongLine;
        pctx.beginPath();
        pctx.moveTo(x - arm, y);
        pctx.lineTo(x + arm, y);
        pctx.moveTo(x, y - arm);
        pctx.lineTo(x, y + arm);
        pctx.stroke();
      }
    }
  } else if (config.patternId === 'radial_rings') {
    const cx = width / 2;
    const cy = height / 2;
    const maxR = Math.hypot(width, height) * 0.58;
    const step = Math.max(36, Math.round(Math.min(width, height) * 0.085 * scale));
    pctx.lineWidth = lw;
    for (let r = step, i = 1; r < maxR; r += step, i++) {
      pctx.strokeStyle = config.patternHighlightAccent && i % 3 === 0 ? accentLine : baseLine;
      pctx.beginPath();
      pctx.arc(cx, cy, r, 0, Math.PI * 2);
      pctx.stroke();
    }
    pctx.strokeStyle = baseLine;
    pctx.beginPath();
    pctx.moveTo(cx, 0);
    pctx.lineTo(cx, height);
    pctx.moveTo(0, cy);
    pctx.lineTo(width, cy);
    pctx.stroke();
  } else if (config.patternId === 'iso_grid') {
    const spacing = Math.max(24, Math.round(46 * scale));
    const slope = Math.tan(Math.PI / 6);
    pctx.lineWidth = lw;
    pctx.strokeStyle = baseLine;
    pctx.beginPath();
    for (let y = -width * slope; y < height + width * slope; y += spacing) {
      pctx.moveTo(0, y);
      pctx.lineTo(width, y + width * slope);
      pctx.moveTo(0, y);
      pctx.lineTo(width, y - width * slope);
    }
    pctx.stroke();
    pctx.strokeStyle = config.patternHighlightAccent ? accentLine : baseLine;
    pctx.beginPath();
    for (let x = 0; x <= width; x += spacing * Math.cos(Math.PI / 6) * 2) {
      pctx.moveTo(x + 0.5, 0);
      pctx.lineTo(x + 0.5, height);
    }
    pctx.stroke();
  } else if (config.patternId === 'corner_frame') {
    const mX = Math.round(18 + (config.patternMarginOffset / 100) * 58);
    const mY = Math.round(16 + (config.patternMarginOffset / 100) * 48);
    const len = Math.max(24, Math.round(Math.min(width, height) * 0.055 * scale));
    pctx.strokeStyle = config.patternTickAccent ? accentLine : strongLine;
    pctx.lineWidth = Math.max(1.5, lw * 1.4);
    pctx.beginPath();
    pctx.moveTo(mX, mY + len);
    pctx.lineTo(mX, mY);
    pctx.lineTo(mX + len, mY);
    pctx.moveTo(width - mX - len, mY);
    pctx.lineTo(width - mX, mY);
    pctx.lineTo(width - mX, mY + len);
    pctx.moveTo(mX, height - mY - len);
    pctx.lineTo(mX, height - mY);
    pctx.lineTo(mX + len, height - mY);
    pctx.moveTo(width - mX - len, height - mY);
    pctx.lineTo(width - mX, height - mY);
    pctx.lineTo(width - mX, height - mY - len);
    pctx.stroke();

    pctx.strokeStyle = baseLine;
    pctx.lineWidth = 1;
    pctx.strokeRect(mX + 0.5, mY + 0.5, width - mX * 2 - 1, height - mY * 2 - 1);
  } else if (config.patternId === 'micro_ruler') {
    const inset = Math.round((config.patternMarginOffset / 100) * 24);
    const tickStep = Math.max(10, Math.round(14 * scale));
    const majorEvery = 5;
    pctx.lineWidth = lw;
    for (let x = tickStep, idx = 1; x < width - tickStep; x += tickStep, idx++) {
      const isMajor = idx % majorEvery === 0;
      const len = isMajor ? 12 : 5;
      pctx.strokeStyle = isMajor && config.patternTickAccent ? accentLine : strongLine;
      pctx.beginPath();
      pctx.moveTo(x + 0.5, inset);
      pctx.lineTo(x + 0.5, inset + len);
      pctx.moveTo(x + 0.5, height - inset);
      pctx.lineTo(x + 0.5, height - inset - len);
      pctx.stroke();
    }
    for (let y = tickStep, idx = 1; y < height - tickStep; y += tickStep, idx++) {
      const isMajor = idx % majorEvery === 0;
      const len = isMajor ? 12 : 5;
      pctx.strokeStyle = isMajor && config.patternTickAccent ? accentLine : strongLine;
      pctx.beginPath();
      pctx.moveTo(inset, y + 0.5);
      pctx.lineTo(inset + len, y + 0.5);
      pctx.moveTo(width - inset, y + 0.5);
      pctx.lineTo(width - inset - len, y + 0.5);
      pctx.stroke();
    }
  }
  pctx.restore();

  // Auto-fade pattern behind every mouse so hardware silhouettes pop cleanly
  if (config.patternMouseFade && slots.length > 0) {
    pctx.save();
    pctx.globalCompositeOperation = 'destination-out';
    slots.forEach((slot) => {
      const r = Math.max(slot.mouseW, slot.mouseH) * 0.72;
      const fade = pctx.createRadialGradient(
        slot.mouseCx,
        slot.mouseCy,
        r * 0.18,
        slot.mouseCx,
        slot.mouseCy,
        r
      );
      fade.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
      fade.addColorStop(0.55, 'rgba(0, 0, 0, 0.52)');
      fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
      pctx.fillStyle = fade;
      pctx.beginPath();
      pctx.arc(slot.mouseCx, slot.mouseCy, r, 0, Math.PI * 2);
      pctx.fill();
    });
    pctx.restore();
  }

  ctx.drawImage(off, 0, 0);
}

export async function renderCollectionExportCanvas(
  canvas: HTMLCanvasElement,
  devices: CollectionDeviceView[],
  config: ExportStudioConfig,
  emptyNotice: string
): Promise<void> {
  const spec = TEMPLATES[config.templateId];
  const isDark = resolveIsDarkSurface(config.bgHex, config.textColorMode);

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
    // Ignore font loading errors
  }

  const [mouseImgs, logoImgs, lockupImg, wordmarkImg, symbolImg] = await Promise.all([
    Promise.all(
      devices.map((d) =>
        loadImage(d.customImageDataUrl || d.presetImageUrl || d.imageUrl || d.spec?.imageUrl || '')
      )
    ),
    Promise.all(
      devices.map((d) => {
        const logoPath = getBrandLogoPath(d.brand || d.spec?.brand, 'full');
        return logoPath ? loadImage(logoPath) : Promise.resolve(null);
      })
    ),
    loadImage(BRAND_LOCKUP_SRC),
    config.patternId === 'watermark' ? loadImage(BRAND_WORDMARK_SRC) : Promise.resolve(null),
    config.patternId === 'symbol' ? loadImage(BRAND_SYMBOL_SRC) : Promise.resolve(null),
  ]);

  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const slots = computeMouseSlots(devices, mouseImgs, spec, config);

  // 1. Base Color
  drawBaseBackground(ctx, spec, config.bgHex, isDark);

  // 2. Lighting + Independent Vignette
  drawLightingLayer(ctx, spec, config, isDark, slots);

  // 3. Background Pattern (with optional auto-fade behind mice)
  drawPatternLayer(ctx, spec, config, isDark, slots, wordmarkImg, symbolImg);

  const textPrimary = isDark ? 'rgba(244, 244, 246, 0.94)' : 'rgba(24, 24, 31, 0.94)';
  const textTitle = isDark ? 'rgba(244, 244, 246, 0.72)' : 'rgba(24, 24, 31, 0.72)';
  const textSecondary = isDark ? 'rgba(161, 161, 170, 0.88)' : 'rgba(84, 86, 98, 0.9)';
  const textMuted = isDark ? 'rgba(161, 161, 170, 0.72)' : 'rgba(84, 86, 98, 0.78)';
  const logoTintColor = isDark ? '#F4F4F6' : '#18181F';

  // 4. Title (top-left)
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.fillStyle = textTitle;
  ctx.font = `600 ${spec.titleSize}px ${FONT_DISPLAY}`;
  drawTrackedText(ctx, 'MY MOUSE COLLECTION', spec.padX, spec.padTop, spec.titleTracking, 'left');
  ctx.restore();

  const shadowFactor = Math.max(0, Math.min(1, config.shadowIntensity / 100));
  const showLogo = config.detailUnlocked ? config.showBrandLogo : true;
  const showLabels = config.detailUnlocked ? config.showLabels : true;
  const labelAlign = config.detailUnlocked ? config.labelAlign : 'center';
  const photoOnly = labelAlign === 'photo_only' || (!showLabels && !showLogo);

  // 5. Render Mice + Brand Logos (applying BOTH getBrandLogoPath AND getBrandLogoScale!) + Labels
  if (slots.length === 0) {
    const stageTop = spec.padTop + spec.headerReserve;
    const availH = spec.height - spec.padBottom - spec.footerReserve - stageTop;
    drawMouseDeckSymbolPath(
      ctx,
      spec.width / 2,
      stageTop + availH * 0.44,
      Math.min(spec.width, availH) * 0.28,
      logoTintColor,
      0.16
    );
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textSecondary;
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillText(emptyNotice, spec.width / 2, stageTop + availH * 0.72);
    ctx.restore();
  } else {
    slots.forEach((slot) => {
      const device = devices[slot.deviceIndex];
      const mouseImg = mouseImgs[slot.deviceIndex];
      const logoImg = logoImgs[slot.deviceIndex];
      const brandLabel = (device.brand || device.spec?.brand || '').trim();
      const { model, edition } = splitDisplayName(device.displayName);

      // Mouse image
      if (mouseImg && mouseImg.naturalWidth > 0 && mouseImg.naturalHeight > 0) {
        ctx.save();
        if (shadowFactor > 0.01) {
          ctx.shadowColor = isDark
            ? `rgba(0, 0, 0, ${(0.82 * shadowFactor).toFixed(3)})`
            : `rgba(15, 15, 22, ${(0.24 * shadowFactor).toFixed(3)})`;
          ctx.shadowBlur = (slot.isHero ? 44 : 24) * shadowFactor;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = (slot.isHero ? 16 : 9) * shadowFactor;
        }
        ctx.drawImage(
          mouseImg,
          slot.mouseCx - slot.mouseW / 2,
          slot.mouseCy - slot.mouseH / 2,
          slot.mouseW,
          slot.mouseH
        );
        ctx.restore();
      } else {
        drawMouseDeckSymbolPath(
          ctx,
          slot.mouseCx,
          slot.mouseCy,
          Math.min(slot.mouseW, slot.mouseH) * 0.46,
          logoTintColor,
          0.18
        );
      }

      if (photoOnly) return;

      let cursorY = slot.placardTopY;
      const textAlign: 'left' | 'center' = labelAlign === 'left' ? 'left' : 'center';

      // Brand logo with optical scale compensation via getBrandLogoScale(brand, 'full')
      if (showLogo) {
        if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
          const opticalScale = getBrandLogoScale(brandLabel, 'full');
          const targetMaxH = Math.min(slot.logoMaxH * 1.65, slot.logoMaxH * opticalScale);
          const targetMaxW = Math.min(slot.placardMaxW * 0.88, slot.logoMaxW * Math.max(1, opticalScale * 0.92));
          const ratio = Math.min(targetMaxW / logoImg.naturalWidth, targetMaxH / logoImg.naturalHeight);
          const drawW = logoImg.naturalWidth * ratio;
          const drawH = logoImg.naturalHeight * ratio;
          const source = tintImageToCanvas(logoImg, logoTintColor) ?? logoImg;
          const drawX = textAlign === 'left' ? slot.placardX : slot.placardX - drawW / 2;
          const drawY = cursorY + (slot.logoMaxH - drawH) / 2;
          ctx.save();
          ctx.globalAlpha = isDark ? 0.66 : 0.76;
          ctx.drawImage(source, drawX, drawY, drawW, drawH);
          ctx.restore();
          cursorY += slot.logoMaxH + (slot.isHero ? 9 : 5);
        } else if (brandLabel) {
          ctx.save();
          ctx.textBaseline = 'top';
          ctx.fillStyle = textMuted;
          ctx.font = `600 ${Math.max(8, Math.round(slot.modelFontSize * 0.62))}px ${FONT_DISPLAY}`;
          drawTrackedText(ctx, brandLabel.toUpperCase(), slot.placardX, cursorY + 1, 1.8, textAlign);
          ctx.restore();
          cursorY += slot.logoMaxH + (slot.isHero ? 8 : 4);
        }
      }

      // Model & edition label
      if (showLabels) {
        const modelTracking = Math.max(0.3, slot.modelFontSize * 0.032);
        ctx.save();
        ctx.textBaseline = 'top';
        ctx.fillStyle = textPrimary;
        ctx.font = `500 ${slot.modelFontSize}px ${FONT_SANS}`;
        if (edition) {
          const usedLines = drawWrappedTrackedText(
            ctx,
            model,
            slot.placardX,
            cursorY,
            slot.placardMaxW,
            slot.modelFontSize * 1.24,
            1,
            modelTracking,
            textAlign
          );
          ctx.fillStyle = textSecondary;
          ctx.font = `400 ${slot.editionFontSize}px ${FONT_SANS}`;
          drawWrappedTrackedText(
            ctx,
            edition,
            slot.placardX,
            cursorY + usedLines * slot.modelFontSize * 1.26 + 2,
            slot.placardMaxW,
            slot.editionFontSize * 1.24,
            1,
            Math.max(0.25, slot.editionFontSize * 0.03),
            textAlign
          );
        } else {
          drawWrappedTrackedText(
            ctx,
            model,
            slot.placardX,
            cursorY,
            slot.placardMaxW,
            slot.modelFontSize * 1.24,
            2,
            modelTracking,
            textAlign
          );
        }
        ctx.restore();
      }
    });
  }

  // 6. Official Bottom-Right Lockup
  const lockupRightX = spec.width - spec.padX;
  const lockupBottomY = spec.height - spec.padBottom;
  if (lockupImg && lockupImg.naturalWidth > 0 && lockupImg.naturalHeight > 0) {
    const ratio = Math.min(
      spec.lockupMaxW / lockupImg.naturalWidth,
      spec.lockupMaxH / lockupImg.naturalHeight
    );
    const drawW = lockupImg.naturalWidth * ratio;
    const drawH = lockupImg.naturalHeight * ratio;
    const source = isDark ? lockupImg : tintImageToCanvas(lockupImg, '#18181F') ?? lockupImg;
    ctx.save();
    ctx.globalAlpha = isDark ? 0.92 : 0.9;
    ctx.drawImage(source, lockupRightX - drawW, lockupBottomY - drawH, drawW, drawH);
    ctx.restore();
  } else {
    ctx.save();
    const fg = isDark ? '#F4F4F6' : '#141418';
    ctx.font = `800 ${spec.wordmarkFallbackSize}px ${FONT_DISPLAY}`;
    ctx.fillStyle = fg;
    ctx.strokeStyle = fg;
    ctx.textBaseline = 'alphabetic';
    const reinforce = hasExtraBoldWebFont ? 0 : spec.wordmarkFallbackSize * 0.024;
    drawTrackedText(
      ctx,
      'MOUSE DECK',
      lockupRightX,
      lockupBottomY - 3,
      spec.wordmarkFallbackTracking,
      'right',
      reinforce
    );
    ctx.restore();
  }
}
