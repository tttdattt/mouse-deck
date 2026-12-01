import {
  OverlayAnchor,
  OverlayConfig,
  OverlayTileId,
  OverlayTileLayout,
} from '../types/mouse';

export const OVERLAY_TILE_IDS: OverlayTileId[] = [
  'battery',
  'dpi',
  'polling',
  'mode',
  'profile',
  'connection',
];

export const OVERLAY_TILE_WIDTH = 128;
export const OVERLAY_TILE_HEIGHT = 32;
export const OVERLAY_FRAME_PADDING = 8;
export const OVERLAY_TILE_GAP_X = 8;
export const OVERLAY_TILE_GAP_Y = 6;
export const OVERLAY_GRID_SNAP = 4;

export const OVERLAY_MIN_FRAME_WIDTH = OVERLAY_TILE_WIDTH + OVERLAY_FRAME_PADDING * 2;
export const OVERLAY_MIN_FRAME_HEIGHT = OVERLAY_TILE_HEIGHT + OVERLAY_FRAME_PADDING * 2;
export const OVERLAY_MAX_FRAME_WIDTH = 960;
export const OVERLAY_MAX_FRAME_HEIGHT = 480;

export const OVERLAY_BG_PRESETS = [
  '#0E0E11',
  '#16161B',
  '#090D16',
  '#1A1412',
  '#0C1410',
  '#F4F4F6',
];

export const OVERLAY_TEXT_PRESETS = [
  '#F4F4F6',
  '#FF5500',
  '#38BDF8',
  '#A3E635',
  '#FACC15',
  '#111113',
];

export type OverlayAutoLayoutPreset = 'row' | 'column' | 'grid-2';

export type OverlayPopoverDirection = 'bottom' | 'top' | 'left' | 'right';
export type OverlayPopoverAlign = 'start' | 'end';

export function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return fallback;
}

export function clampOverlayTilePos(
  x: number,
  y: number,
  frameWidth: number,
  frameHeight: number
): { x: number; y: number } {
  const maxX = Math.max(0, frameWidth - OVERLAY_TILE_WIDTH);
  const maxY = Math.max(0, frameHeight - OVERLAY_TILE_HEIGHT);
  return {
    x: Math.round(Math.min(maxX, Math.max(0, Number.isFinite(x) ? x : 0))),
    y: Math.round(Math.min(maxY, Math.max(0, Number.isFinite(y) ? y : 0))),
  };
}

export function snapToOverlayGrid(value: number, step: number = OVERLAY_GRID_SNAP): number {
  if (step <= 1) return Math.round(value);
  return Math.round(value / step) * step;
}

export function autoArrangeOverlayTiles(
  tiles: OverlayTileLayout[],
  preset: OverlayAutoLayoutPreset
): { tiles: OverlayTileLayout[]; frameWidth: number; frameHeight: number } {
  const ordered = OVERLAY_TILE_IDS.map((id) => {
    const existing = tiles.find((t) => t.id === id);
    return existing ? { ...existing } : { id, enabled: true, x: 0, y: 0 };
  });

  const enabledTiles = ordered.filter((t) => t.enabled);
  const count = enabledTiles.length;

  if (count === 0) {
    return {
      tiles: ordered,
      frameWidth: OVERLAY_MIN_FRAME_WIDTH,
      frameHeight: OVERLAY_MIN_FRAME_HEIGHT,
    };
  }

  const cols = preset === 'row' ? count : preset === 'column' ? 1 : Math.min(2, count);
  const rows = Math.ceil(count / cols);

  const frameWidth =
    OVERLAY_FRAME_PADDING * 2 +
    cols * OVERLAY_TILE_WIDTH +
    Math.max(0, cols - 1) * OVERLAY_TILE_GAP_X;
  const frameHeight =
    OVERLAY_FRAME_PADDING * 2 +
    rows * OVERLAY_TILE_HEIGHT +
    Math.max(0, rows - 1) * OVERLAY_TILE_GAP_Y;

  let enabledIdx = 0;
  const arranged = ordered.map((tile) => {
    if (!tile.enabled) {
      const clamped = clampOverlayTilePos(tile.x, tile.y, frameWidth, frameHeight);
      return { ...tile, x: clamped.x, y: clamped.y };
    }
    const col = enabledIdx % cols;
    const row = Math.floor(enabledIdx / cols);
    enabledIdx += 1;
    const x = OVERLAY_FRAME_PADDING + col * (OVERLAY_TILE_WIDTH + OVERLAY_TILE_GAP_X);
    const y = OVERLAY_FRAME_PADDING + row * (OVERLAY_TILE_HEIGHT + OVERLAY_TILE_GAP_Y);
    return { ...tile, x, y };
  });

  return {
    tiles: arranged,
    frameWidth,
    frameHeight,
  };
}

export function getDefaultOverlayConfig(): OverlayConfig {
  const initialTiles: OverlayTileLayout[] = OVERLAY_TILE_IDS.map((id) => ({
    id,
    enabled: true,
    x: 0,
    y: 0,
  }));
  const arranged = autoArrangeOverlayTiles(initialTiles, 'grid-2');

  return {
    enabled: false,
    locked: true,
    monitorIndex: 0,
    anchor: 'top-right',
    posX: 100,
    posY: 0,
    opacity: 0.88,
    scale: 1.0,
    bgColor: '#0E0E11',
    textColor: '#F4F4F6',
    showBorder: true,
    frameWidth: arranged.frameWidth,   // 280
    frameHeight: arranged.frameHeight, // 124
    tiles: arranged.tiles,
  };
}

export function normalizeOverlayConfig(raw?: Partial<OverlayConfig> | null): OverlayConfig {
  const defaults = getDefaultOverlayConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const validAnchor: OverlayAnchor =
    raw.anchor === 'top-left' ||
    raw.anchor === 'top-right' ||
    raw.anchor === 'bottom-left' ||
    raw.anchor === 'bottom-right' ||
    raw.anchor === 'custom'
      ? raw.anchor
      : defaults.anchor;

  const numClamp = (val: unknown, min: number, max: number, fallback: number, decimals?: number) => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    const clamped = Math.min(max, Math.max(min, val));
    if (typeof decimals === 'number') {
      const p = 10 ** decimals;
      return Math.round(clamped * p) / p;
    }
    return Math.round(clamped);
  };

  const frameWidth = numClamp(
    raw.frameWidth,
    OVERLAY_MIN_FRAME_WIDTH,
    OVERLAY_MAX_FRAME_WIDTH,
    defaults.frameWidth
  );
  const frameHeight = numClamp(
    raw.frameHeight,
    OVERLAY_MIN_FRAME_HEIGHT,
    OVERLAY_MAX_FRAME_HEIGHT,
    defaults.frameHeight
  );

  const rawTiles = Array.isArray(raw.tiles) ? raw.tiles : [];
  const normalizedTiles: OverlayTileLayout[] = OVERLAY_TILE_IDS.map((id, idx) => {
    const found = rawTiles.find((item) => item && item.id === id);
    const fallbackTile = defaults.tiles[idx];
    if (!found) {
      const clamped = clampOverlayTilePos(fallbackTile.x, fallbackTile.y, frameWidth, frameHeight);
      return { ...fallbackTile, x: clamped.x, y: clamped.y };
    }
    const clamped = clampOverlayTilePos(
      typeof found.x === 'number' ? found.x : fallbackTile.x,
      typeof found.y === 'number' ? found.y : fallbackTile.y,
      frameWidth,
      frameHeight
    );
    return {
      id,
      enabled: typeof found.enabled === 'boolean' ? found.enabled : fallbackTile.enabled,
      x: clamped.x,
      y: clamped.y,
    };
  });

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    locked: typeof raw.locked === 'boolean' ? raw.locked : defaults.locked,
    monitorIndex: numClamp(raw.monitorIndex, 0, 16, defaults.monitorIndex),
    anchor: validAnchor,
    posX: numClamp(raw.posX, 0, 100, defaults.posX),
    posY: numClamp(raw.posY, 0, 100, defaults.posY),
    opacity: numClamp(raw.opacity, 0.1, 1.0, defaults.opacity, 2),
    scale: numClamp(raw.scale, 0.6, 2.0, defaults.scale, 2),
    bgColor: normalizeHexColor(raw.bgColor, defaults.bgColor),
    textColor: normalizeHexColor(raw.textColor, defaults.textColor),
    showBorder: typeof raw.showBorder === 'boolean' ? raw.showBorder : defaults.showBorder,
    frameWidth,
    frameHeight,
    tiles: normalizedTiles,
  };
}

export function getEffectiveOverlayCoords(
  anchor: OverlayAnchor,
  posX: number,
  posY: number
): { x: number; y: number } {
  switch (anchor) {
    case 'top-left':
      return { x: 0, y: 0 };
    case 'top-right':
      return { x: 100, y: 0 };
    case 'bottom-left':
      return { x: 0, y: 100 };
    case 'bottom-right':
      return { x: 100, y: 100 };
    case 'custom':
    default:
      return {
        x: Math.min(100, Math.max(0, Number.isFinite(posX) ? posX : 50)),
        y: Math.min(100, Math.max(0, Number.isFinite(posY) ? posY : 50)),
      };
  }
}

/**
 * Automatically selects a safe popover direction & edge alignment so the
 * battery hover detail card never overflows outside the monitor bounds.
 */
export function resolveOverlayPopoverDirection(
  anchor: OverlayAnchor,
  posX: number,
  posY: number
): { direction: OverlayPopoverDirection; align: OverlayPopoverAlign } {
  const { x, y } = getEffectiveOverlayCoords(anchor, posX, posY);

  if (y >= 65) {
    return {
      direction: 'top',
      align: x >= 55 ? 'end' : 'start',
    };
  }

  if (y <= 35) {
    return {
      direction: 'bottom',
      align: x >= 55 ? 'end' : 'start',
    };
  }

  if (x >= 65) {
    return {
      direction: 'left',
      align: y >= 50 ? 'end' : 'start',
    };
  }

  if (x <= 35) {
    return {
      direction: 'right',
      align: y >= 50 ? 'end' : 'start',
    };
  }

  return {
    direction: 'bottom',
    align: x >= 55 ? 'end' : 'start',
  };
}
