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

export const OVERLAY_TILE_WIDTH = 76;
export const OVERLAY_TILE_HEIGHT = 24;
export const OVERLAY_TILE_MIN_WIDTH = 36;
export const OVERLAY_TILE_MIN_HEIGHT = 16;
export const OVERLAY_FRAME_PADDING = 2;
export const OVERLAY_TILE_GAP_X = 6;
export const OVERLAY_TILE_GAP_Y = 4;
export const OVERLAY_GRID_SNAP = 2;

export const OVERLAY_MIN_FRAME_WIDTH = 48;
export const OVERLAY_MIN_FRAME_HEIGHT = 24;
export const OVERLAY_MAX_FRAME_WIDTH = 960;
export const OVERLAY_MAX_FRAME_HEIGHT = 480;

export interface OverlayTileSize {
  width: number;
  height: number;
}

export type OverlayTileSizeMap = Partial<Record<OverlayTileId, OverlayTileSize>>;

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

export function getOverlayTileSize(
  id: OverlayTileId,
  tileSizes?: OverlayTileSizeMap
): OverlayTileSize {
  const custom = tileSizes?.[id];
  if (
    custom &&
    Number.isFinite(custom.width) &&
    custom.width > 0 &&
    Number.isFinite(custom.height) &&
    custom.height > 0
  ) {
    return {
      width: Math.ceil(custom.width),
      height: Math.ceil(custom.height),
    };
  }
  return {
    width: OVERLAY_TILE_WIDTH,
    height: OVERLAY_TILE_HEIGHT,
  };
}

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
  frameHeight: number,
  tileWidth: number = OVERLAY_TILE_MIN_WIDTH,
  tileHeight: number = OVERLAY_TILE_MIN_HEIGHT
): { x: number; y: number } {
  const safeW = Number.isFinite(tileWidth) && tileWidth > 0 ? tileWidth : OVERLAY_TILE_MIN_WIDTH;
  const safeH = Number.isFinite(tileHeight) && tileHeight > 0 ? tileHeight : OVERLAY_TILE_MIN_HEIGHT;
  const maxX = Math.max(0, frameWidth - safeW);
  const maxY = Math.max(0, frameHeight - safeH);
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
  preset: OverlayAutoLayoutPreset,
  tileSizes?: OverlayTileSizeMap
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

  const posMap = new Map<OverlayTileId, { x: number; y: number }>();
  let contentW = 0;
  let contentH = 0;

  if (preset === 'row') {
    let curX = OVERLAY_FRAME_PADDING;
    let maxH = 0;
    for (const tile of enabledTiles) {
      const sz = getOverlayTileSize(tile.id, tileSizes);
      posMap.set(tile.id, { x: curX, y: OVERLAY_FRAME_PADDING });
      curX += sz.width + OVERLAY_TILE_GAP_X;
      if (sz.height > maxH) maxH = sz.height;
    }
    contentW = curX - OVERLAY_TILE_GAP_X - OVERLAY_FRAME_PADDING;
    contentH = maxH;
  } else if (preset === 'column') {
    let curY = OVERLAY_FRAME_PADDING;
    let maxW = 0;
    for (const tile of enabledTiles) {
      const sz = getOverlayTileSize(tile.id, tileSizes);
      posMap.set(tile.id, { x: OVERLAY_FRAME_PADDING, y: curY });
      curY += sz.height + OVERLAY_TILE_GAP_Y;
      if (sz.width > maxW) maxW = sz.width;
    }
    contentW = maxW;
    contentH = curY - OVERLAY_TILE_GAP_Y - OVERLAY_FRAME_PADDING;
  } else {
    const cols = Math.min(2, count);
    const rows = Math.ceil(count / cols);
    const colWidths = new Array<number>(cols).fill(0);
    const rowHeights = new Array<number>(rows).fill(0);

    enabledTiles.forEach((tile, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const sz = getOverlayTileSize(tile.id, tileSizes);
      if (sz.width > colWidths[col]) colWidths[col] = sz.width;
      if (sz.height > rowHeights[row]) rowHeights[row] = sz.height;
    });

    const colOffsets: number[] = [];
    let accX = OVERLAY_FRAME_PADDING;
    for (let c = 0; c < cols; c++) {
      colOffsets.push(accX);
      accX += colWidths[c] + OVERLAY_TILE_GAP_X;
    }

    const rowOffsets: number[] = [];
    let accY = OVERLAY_FRAME_PADDING;
    for (let r = 0; r < rows; r++) {
      rowOffsets.push(accY);
      accY += rowHeights[r] + OVERLAY_TILE_GAP_Y;
    }

    enabledTiles.forEach((tile, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      posMap.set(tile.id, { x: colOffsets[col], y: rowOffsets[row] });
    });

    contentW = accX - OVERLAY_TILE_GAP_X - OVERLAY_FRAME_PADDING;
    contentH = accY - OVERLAY_TILE_GAP_Y - OVERLAY_FRAME_PADDING;
  }

  const frameWidth = Math.min(
    OVERLAY_MAX_FRAME_WIDTH,
    Math.max(OVERLAY_MIN_FRAME_WIDTH, Math.round(contentW + OVERLAY_FRAME_PADDING * 2))
  );
  const frameHeight = Math.min(
    OVERLAY_MAX_FRAME_HEIGHT,
    Math.max(OVERLAY_MIN_FRAME_HEIGHT, Math.round(contentH + OVERLAY_FRAME_PADDING * 2))
  );

  const arranged = ordered.map((tile) => {
    const pos = posMap.get(tile.id);
    if (pos) {
      return { ...tile, x: pos.x, y: pos.y };
    }
    const sz = getOverlayTileSize(tile.id, tileSizes);
    const clamped = clampOverlayTilePos(tile.x, tile.y, frameWidth, frameHeight, sz.width, sz.height);
    return { ...tile, x: clamped.x, y: clamped.y };
  });

  return {
    tiles: arranged,
    frameWidth,
    frameHeight,
  };
}

export interface OverlayBounds {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

/**
 * Computes the tight bounding rectangle wrapping only enabled tiles.
 */
export function getEnabledTilesBounds(
  tiles: OverlayTileLayout[],
  tileSizes?: OverlayTileSizeMap
): OverlayBounds {
  const enabled = tiles.filter((t) => t.enabled);
  if (enabled.length === 0) {
    return { minX: 0, minY: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of enabled) {
    const sz = getOverlayTileSize(t.id, tileSizes);
    if (t.x < minX) minX = t.x;
    if (t.y < minY) minY = t.y;
    const right = t.x + sz.width;
    const bottom = t.y + sz.height;
    if (right > maxX) maxX = right;
    if (bottom > maxY) maxY = bottom;
  }
  return {
    minX: Math.round(minX),
    minY: Math.round(minY),
    width: Math.max(0, Math.round(maxX - minX)),
    height: Math.max(0, Math.round(maxY - minY)),
  };
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  padX: number = 0,
  padY: number = 0
): boolean {
  return (
    ax < bx + bw + padX &&
    ax + aw + padX > bx &&
    ay < by + bh + padY &&
    ay + ah + padY > by
  );
}

export function hasAnyEnabledTileOverlap(
  tiles: OverlayTileLayout[],
  tileSizes?: OverlayTileSizeMap
): boolean {
  const enabled = tiles.filter((t) => t.enabled);
  for (let i = 0; i < enabled.length; i++) {
    const szA = getOverlayTileSize(enabled[i].id, tileSizes);
    for (let j = i + 1; j < enabled.length; j++) {
      const szB = getOverlayTileSize(enabled[j].id, tileSizes);
      if (
        rectsOverlap(
          enabled[i].x,
          enabled[i].y,
          szA.width,
          szA.height,
          enabled[j].x,
          enabled[j].y,
          szB.width,
          szB.height,
          0,
          0
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Resolves overlaps among enabled tiles inside the editor frame using each tile's
 * real (or compact default) dimensions.
 */
export function resolveTileOverlaps(
  tiles: OverlayTileLayout[],
  frameWidth: number,
  frameHeight: number,
  anchorTileId?: OverlayTileId,
  tileSizes?: OverlayTileSizeMap
): { tiles: OverlayTileLayout[]; frameWidth: number; frameHeight: number } {
  const ordered = OVERLAY_TILE_IDS.map((id) => {
    const existing = tiles.find((t) => t.id === id);
    return existing ? { ...existing } : { id, enabled: true, x: 0, y: 0 };
  });

  const enabled = ordered.filter((t) => t.enabled);
  if (enabled.length <= 1) {
    return {
      tiles: ordered.map((t) => {
        const sz = getOverlayTileSize(t.id, tileSizes);
        const c = clampOverlayTilePos(t.x, t.y, frameWidth, frameHeight, sz.width, sz.height);
        return { ...t, x: c.x, y: c.y };
      }),
      frameWidth,
      frameHeight,
    };
  }

  let maxTileW = 0;
  let maxTileH = 0;
  for (const t of enabled) {
    const sz = getOverlayTileSize(t.id, tileSizes);
    if (sz.width > maxTileW) maxTileW = sz.width;
    if (sz.height > maxTileH) maxTileH = sz.height;
  }

  let nextW = Math.min(
    OVERLAY_MAX_FRAME_WIDTH,
    Math.max(OVERLAY_MIN_FRAME_WIDTH, maxTileW, Math.round(frameWidth))
  );
  let nextH = Math.min(
    OVERLAY_MAX_FRAME_HEIGHT,
    Math.max(OVERLAY_MIN_FRAME_HEIGHT, maxTileH, Math.round(frameHeight))
  );

  const colsFit = Math.max(
    1,
    Math.floor((nextW - OVERLAY_FRAME_PADDING * 2 + OVERLAY_TILE_GAP_X) / (maxTileW + OVERLAY_TILE_GAP_X))
  );
  const rowsNeeded = Math.ceil(enabled.length / colsFit);
  const minRequiredH =
    OVERLAY_FRAME_PADDING * 2 +
    rowsNeeded * maxTileH +
    Math.max(0, rowsNeeded - 1) * OVERLAY_TILE_GAP_Y;

  if (minRequiredH > nextH) {
    if (minRequiredH <= OVERLAY_MAX_FRAME_HEIGHT) {
      nextH = minRequiredH;
    } else {
      const maxRows = Math.max(
        1,
        Math.floor(
          (OVERLAY_MAX_FRAME_HEIGHT - OVERLAY_FRAME_PADDING * 2 + OVERLAY_TILE_GAP_Y) /
            (maxTileH + OVERLAY_TILE_GAP_Y)
        )
      );
      const colsNeeded = Math.ceil(enabled.length / maxRows);
      nextW = Math.min(
        OVERLAY_MAX_FRAME_WIDTH,
        Math.max(
          nextW,
          OVERLAY_FRAME_PADDING * 2 +
            colsNeeded * maxTileW +
            Math.max(0, colsNeeded - 1) * OVERLAY_TILE_GAP_X
        )
      );
      nextH = OVERLAY_MAX_FRAME_HEIGHT;
    }
  }

  const placed: Array<{ tile: OverlayTileLayout; width: number; height: number }> = [];
  const placedMap = new Map<OverlayTileId, { x: number; y: number }>();

  const anchorTile = anchorTileId ? enabled.find((t) => t.id === anchorTileId) : undefined;
  const remaining = enabled
    .filter((t) => t.id !== anchorTile?.id)
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

  const processingOrder = anchorTile ? [anchorTile, ...remaining] : remaining;

  const isFree = (
    x: number,
    y: number,
    w: number,
    h: number,
    padX: number,
    padY: number
  ): boolean => {
    for (const p of placed) {
      if (rectsOverlap(x, y, w, h, p.tile.x, p.tile.y, p.width, p.height, padX, padY)) {
        return false;
      }
    }
    return true;
  };

  const findNearestFreePos = (
    origX: number,
    origY: number,
    tileW: number,
    tileH: number,
    w: number,
    h: number
  ): { x: number; y: number } | null => {
    const maxX = Math.max(0, w - tileW);
    const maxY = Math.max(0, h - tileH);
    const candidates: Array<{ x: number; y: number }> = [];
    const seen = new Set<string>();

    const pushCandidate = (cx: number, cy: number) => {
      const clamped = clampOverlayTilePos(
        snapToOverlayGrid(cx),
        snapToOverlayGrid(cy),
        w,
        h,
        tileW,
        tileH
      );
      const key = `${clamped.x},${clamped.y}`;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(clamped);
      }
    };

    // 1. Directional push candidates around each placed tile
    for (const p of placed) {
      pushCandidate(p.tile.x + p.width + OVERLAY_TILE_GAP_X, origY);
      pushCandidate(p.tile.x - tileW - OVERLAY_TILE_GAP_X, origY);
      pushCandidate(origX, p.tile.y + p.height + OVERLAY_TILE_GAP_Y);
      pushCandidate(origX, p.tile.y - tileH - OVERLAY_TILE_GAP_Y);
      pushCandidate(p.tile.x + p.width + OVERLAY_TILE_GAP_X, p.tile.y);
      pushCandidate(p.tile.x - tileW - OVERLAY_TILE_GAP_X, p.tile.y);
      pushCandidate(p.tile.x, p.tile.y + p.height + OVERLAY_TILE_GAP_Y);
      pushCandidate(p.tile.x, p.tile.y - tileH - OVERLAY_TILE_GAP_Y);
    }

    // 2. Standard grid slots inside the frame
    const stepX = Math.max(12, maxTileW + OVERLAY_TILE_GAP_X);
    const stepY = Math.max(10, maxTileH + OVERLAY_TILE_GAP_Y);
    for (let gy = OVERLAY_FRAME_PADDING; gy <= maxY; gy += stepY) {
      for (let gx = OVERLAY_FRAME_PADDING; gx <= maxX; gx += stepX) {
        pushCandidate(gx, gy);
      }
    }

    // 3. Finer fallback scan if frame is tight
    const fineStepX = 12;
    const fineStepY = 6;
    for (let fy = 0; fy <= maxY; fy += fineStepY) {
      for (let fx = 0; fx <= maxX; fx += fineStepX) {
        pushCandidate(fx, fy);
      }
    }
    pushCandidate(0, 0);
    pushCandidate(maxX, maxY);

    const pickBest = (padX: number, padY: number): { x: number; y: number } | null => {
      let best: { x: number; y: number } | null = null;
      let bestDistSq = Infinity;
      for (const c of candidates) {
        if (!isFree(c.x, c.y, tileW, tileH, padX, padY)) continue;
        const dx = c.x - origX;
        const dy = c.y - origY;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = c;
        }
      }
      return best;
    };

    return pickBest(Math.max(0, OVERLAY_TILE_GAP_X - 2), Math.max(0, OVERLAY_TILE_GAP_Y - 1)) ?? pickBest(0, 0);
  };

  let needsCleanPack = false;
  for (const tile of processingOrder) {
    const sz = getOverlayTileSize(tile.id, tileSizes);
    const clamped = clampOverlayTilePos(tile.x, tile.y, nextW, nextH, sz.width, sz.height);
    if (isFree(clamped.x, clamped.y, sz.width, sz.height, 0, 0)) {
      const placedTile = { ...tile, x: clamped.x, y: clamped.y };
      placed.push({ tile: placedTile, width: sz.width, height: sz.height });
      placedMap.set(tile.id, { x: clamped.x, y: clamped.y });
      continue;
    }

    const freePos = findNearestFreePos(clamped.x, clamped.y, sz.width, sz.height, nextW, nextH);
    if (freePos) {
      const placedTile = { ...tile, x: freePos.x, y: freePos.y };
      placed.push({ tile: placedTile, width: sz.width, height: sz.height });
      placedMap.set(tile.id, freePos);
    } else {
      needsCleanPack = true;
      break;
    }
  }

  if (needsCleanPack) {
    const cols = Math.max(
      1,
      Math.floor((nextW - OVERLAY_FRAME_PADDING * 2 + OVERLAY_TILE_GAP_X) / (maxTileW + OVERLAY_TILE_GAP_X))
    );
    const rows = Math.ceil(enabled.length / cols);
    const packedW = Math.max(
      nextW,
      OVERLAY_FRAME_PADDING * 2 + cols * maxTileW + Math.max(0, cols - 1) * OVERLAY_TILE_GAP_X
    );
    const packedH = Math.max(
      nextH,
      OVERLAY_FRAME_PADDING * 2 + rows * maxTileH + Math.max(0, rows - 1) * OVERLAY_TILE_GAP_Y
    );
    let idx = 0;
    const packedTiles = ordered.map((tile) => {
      const sz = getOverlayTileSize(tile.id, tileSizes);
      if (!tile.enabled) {
        const c = clampOverlayTilePos(tile.x, tile.y, packedW, packedH, sz.width, sz.height);
        return { ...tile, x: c.x, y: c.y };
      }
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      idx += 1;
      return {
        ...tile,
        x: OVERLAY_FRAME_PADDING + col * (maxTileW + OVERLAY_TILE_GAP_X),
        y: OVERLAY_FRAME_PADDING + row * (maxTileH + OVERLAY_TILE_GAP_Y),
      };
    });
    return {
      tiles: packedTiles,
      frameWidth: Math.min(OVERLAY_MAX_FRAME_WIDTH, packedW),
      frameHeight: Math.min(OVERLAY_MAX_FRAME_HEIGHT, packedH),
    };
  }

  const finalTiles = ordered.map((tile) => {
    const sz = getOverlayTileSize(tile.id, tileSizes);
    if (!tile.enabled) {
      const c = clampOverlayTilePos(tile.x, tile.y, nextW, nextH, sz.width, sz.height);
      return { ...tile, x: c.x, y: c.y };
    }
    const pos = placedMap.get(tile.id);
    return pos ? { ...tile, x: pos.x, y: pos.y } : tile;
  });

  return {
    tiles: finalTiles,
    frameWidth: nextW,
    frameHeight: nextH,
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
    autoArrange: true,
    monitorIndex: 0,
    anchor: 'top-right',
    posX: 100,
    posY: 0,
    opacity: 0.88,
    scale: 1.0,
    showBackground: true,
    bgColor: '#0E0E11',
    textColor: '#F4F4F6',
    showBorder: true,
    frameWidth: arranged.frameWidth,
    frameHeight: arranged.frameHeight,
    tiles: arranged.tiles,
  };
}

export function normalizeOverlayConfig(
  raw?: Partial<OverlayConfig> | null,
  tileSizes?: OverlayTileSizeMap
): OverlayConfig {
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
    const measured = tileSizes?.[id];
    const clampW = measured ? Math.ceil(measured.width) : OVERLAY_TILE_MIN_WIDTH;
    const clampH = measured ? Math.ceil(measured.height) : OVERLAY_TILE_MIN_HEIGHT;
    if (!found) {
      const clamped = clampOverlayTilePos(
        fallbackTile.x,
        fallbackTile.y,
        frameWidth,
        frameHeight,
        clampW,
        clampH
      );
      return { ...fallbackTile, x: clamped.x, y: clamped.y };
    }
    const clamped = clampOverlayTilePos(
      typeof found.x === 'number' ? found.x : fallbackTile.x,
      typeof found.y === 'number' ? found.y : fallbackTile.y,
      frameWidth,
      frameHeight,
      clampW,
      clampH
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
    autoArrange: typeof raw.autoArrange === 'boolean' ? raw.autoArrange : defaults.autoArrange,
    monitorIndex: numClamp(raw.monitorIndex, 0, 16, defaults.monitorIndex),
    anchor: validAnchor,
    posX: numClamp(raw.posX, 0, 100, defaults.posX),
    posY: numClamp(raw.posY, 0, 100, defaults.posY),
    opacity: numClamp(raw.opacity, 0.1, 1.0, defaults.opacity, 2),
    scale: numClamp(raw.scale, 0.6, 2.0, defaults.scale, 2),
    showBackground:
      typeof raw.showBackground === 'boolean' ? raw.showBackground : defaults.showBackground,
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

export type LiveOverlayLayoutResult =
  | { kind: 'empty' }
  | { kind: 'row'; tiles: OverlayTileLayout[] }
  | { kind: 'column'; tiles: OverlayTileLayout[] }
  | {
      kind: 'grid';
      cols: number;
      rows: number;
      cells: Array<{ tile: OverlayTileLayout; row: number; col: number }>;
    }
  | {
      kind: 'freeform';
      width: number;
      height: number;
      tiles: Array<{ tile: OverlayTileLayout; x: number; y: number }>;
    };

function clusterAxisValues(values: number[], threshold: number): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const cur = clusters[clusters.length - 1];
    if (sorted[i] - cur[cur.length - 1] <= threshold) {
      cur.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((group) => group.reduce((sum, v) => sum + v, 0) / group.length);
}

function findNearestCenterIndex(value: number, centers: number[]): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const dist = Math.abs(value - centers[i]);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Classifies enabled tiles for live desktop overlay rendering so tiles shrink
 * tightly to their content without leaving dead transparent horizontal or vertical margins.
 */
export function classifyLiveOverlayLayout(tiles: OverlayTileLayout[]): LiveOverlayLayoutResult {
  const enabled = tiles.filter((t) => t.enabled);
  if (enabled.length === 0) {
    return { kind: 'empty' };
  }
  if (enabled.length === 1) {
    return { kind: 'row', tiles: enabled };
  }

  const rowCenters = clusterAxisValues(
    enabled.map((t) => t.y),
    OVERLAY_TILE_HEIGHT * 0.5
  );
  const colCenters = clusterAxisValues(
    enabled.map((t) => t.x),
    OVERLAY_TILE_WIDTH * 0.5
  );

  const cells = enabled.map((tile) => ({
    tile,
    row: findNearestCenterIndex(tile.y, rowCenters) + 1,
    col: findNearestCenterIndex(tile.x, colCenters) + 1,
  }));

  const seenCells = new Set<string>();
  let hasCellCollision = false;
  for (const cell of cells) {
    const key = `${cell.row},${cell.col}`;
    if (seenCells.has(key)) {
      hasCellCollision = true;
      break;
    }
    seenCells.add(key);
  }

  if (!hasCellCollision) {
    if (rowCenters.length === 1) {
      return {
        kind: 'row',
        tiles: [...enabled].sort((a, b) => a.x - b.x),
      };
    }
    if (colCenters.length === 1) {
      return {
        kind: 'column',
        tiles: [...enabled].sort((a, b) => a.y - b.y),
      };
    }
    return {
      kind: 'grid',
      cols: colCenters.length,
      rows: rowCenters.length,
      cells,
    };
  }

  // Fallback for intentionally overlapping freeform layouts
  const bounds = getEnabledTilesBounds(enabled);
  const positioned = enabled.map((tile) => ({
    tile,
    x: Math.max(0, Math.round(tile.x - bounds.minX)),
    y: Math.max(0, Math.round(tile.y - bounds.minY)),
  }));
  return {
    kind: 'freeform',
    width: Math.max(1, bounds.width),
    height: Math.max(1, bounds.height),
    tiles: positioned,
  };
}

