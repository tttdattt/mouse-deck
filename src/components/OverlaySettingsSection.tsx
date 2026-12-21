import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  DeviceSettings,
  MonitorInfo,
  MouseSpec,
  MouseTelemetry,
  OverlayAnchor,
  OverlayConfig,
  OverlayTileId,
  OverlayTileLayout,
  ProfileConfig,
  ProfileId,
} from '../types/mouse';
import { isWiredOnlySpec, mouseApi, resolveDeviceSpec } from '../services/mouseApi';
import {
  autoArrangeOverlayTiles,
  clampOverlayTilePos,
  getEffectiveOverlayCoords,
  getOverlayTileSize,
  normalizeHexColor,
  normalizeOverlayConfig,
  OVERLAY_BG_PRESETS,
  OVERLAY_MAX_FRAME_HEIGHT,
  OVERLAY_MAX_FRAME_WIDTH,
  OVERLAY_MIN_FRAME_HEIGHT,
  OVERLAY_MIN_FRAME_WIDTH,
  OVERLAY_TEXT_PRESETS,
  OVERLAY_TILE_IDS,
  OverlayAutoLayoutPreset,
  OverlayTileSizeMap,
  resolveTileOverlaps,
  snapToOverlayGrid,
} from '../utils/overlayLayout';
import { useI18n } from '../i18n';
import { DesktopOverlay } from './DesktopOverlay';
import { HelpTooltip } from './HelpTooltip';

interface OverlaySettingsSectionProps {
  settings: DeviceSettings;
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  profile: ProfileConfig;
  activeProfileId: ProfileId;
  onUpdateSettings: (patch: Partial<DeviceSettings>) => void;
  embedded?: boolean;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

const ANCHOR_PRESETS: Array<Exclude<OverlayAnchor, 'custom'>> = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const OverlaySettingsSection: React.FC<OverlaySettingsSectionProps> = ({
  settings,
  telemetry,
  deviceSpec,
  profile,
  activeProfileId,
  onUpdateSettings,
  embedded = false,
}) => {
  const { t } = useI18n();
  const spec = resolveDeviceSpec(telemetry, deviceSpec);
  const supportsModeTile = spec.supportsHyperMode;
  const supportsBatteryTile = !isWiredOnlySpec(spec);
  const visibleTileIds = OVERLAY_TILE_IDS.filter((id) => {
    if (!supportsModeTile && id === 'mode') return false;
    if (!supportsBatteryTile && id === 'battery') return false;
    return true;
  });
  const overlay = normalizeOverlayConfig(settings.overlay);
  const autoArrangeEnabled = overlay.autoArrange !== false;
  const showBackgroundEnabled = overlay.showBackground !== false;

  const maskTilesForDevice = (tiles: OverlayTileLayout[]): OverlayTileLayout[] =>
    tiles.map((tile) => {
      if (!supportsModeTile && tile.id === 'mode') return { ...tile, enabled: false };
      if (!supportsBatteryTile && tile.id === 'battery') return { ...tile, enabled: false };
      return tile;
    });

  const restoreHiddenTileState = (
    nextTiles: OverlayTileLayout[],
    sourceTiles: OverlayTileLayout[]
  ): OverlayTileLayout[] => {
    if (supportsModeTile && supportsBatteryTile) return nextTiles;
    const origMode = sourceTiles.find((tile) => tile.id === 'mode');
    const origBattery = sourceTiles.find((tile) => tile.id === 'battery');
    return nextTiles.map((tile) => {
      if (!supportsModeTile && tile.id === 'mode' && origMode) {
        return { ...tile, enabled: origMode.enabled };
      }
      if (!supportsBatteryTile && tile.id === 'battery' && origBattery) {
        return { ...tile, enabled: origBattery.enabled };
      }
      return tile;
    });
  };

  // Defaults to collapsed even when overlay.enabled is ON; forced closed when OFF
  const [detailsOpen, setDetailsOpen] = useState<boolean>(false);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([
    { index: 0, name: 'Monitor 1', width: 2560, height: 1440, isPrimary: true },
  ]);
  const [bgHexDraft, setBgHexDraft] = useState<string>(overlay.bgColor);
  const [textHexDraft, setTextHexDraft] = useState<string>(overlay.textColor);
  const [draggingTileId, setDraggingTileId] = useState<OverlayTileId | null>(null);

  const minimapRef = useRef<HTMLDivElement | null>(null);
  const minimapDraggingRef = useRef<boolean>(false);
  const editorStageRef = useRef<HTMLDivElement | null>(null);

  const tileDragStateRef = useRef<{
    tileId: OverlayTileId;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    scale: number;
    frameWidth: number;
    frameHeight: number;
    tileWidth: number;
    tileHeight: number;
    tileSizes: OverlayTileSizeMap;
  } | null>(null);

  const frameResizeRef = useRef<{
    corner: ResizeCorner;
    startClientX: number;
    startClientY: number;
    origW: number;
    origH: number;
    origTiles: OverlayTileLayout[];
    scale: number;
    tileSizes: OverlayTileSizeMap;
  } | null>(null);

  const latestOverlayRef = useRef<OverlayConfig>(overlay);
  latestOverlayRef.current = overlay;
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!overlay.enabled && detailsOpen) {
      setDetailsOpen(false);
    }
  }, [overlay.enabled, detailsOpen]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    setBgHexDraft(overlay.bgColor);
  }, [overlay.bgColor]);

  useEffect(() => {
    setTextHexDraft(overlay.textColor);
  }, [overlay.textColor]);

  useEffect(() => {
    let mounted = true;
    void mouseApi.listMonitors().then((list) => {
      if (mounted && Array.isArray(list) && list.length > 0) {
        setMonitors(list);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const measureEditorTileSizes = (): OverlayTileSizeMap => {
    const map: OverlayTileSizeMap = {};
    const stage = editorStageRef.current;
    if (!stage) return map;
    const nodes = stage.querySelectorAll<HTMLElement>('[data-overlay-tile]');
    nodes.forEach((node) => {
      const id = node.dataset.overlayTile as OverlayTileId | undefined;
      if (!id) return;
      const w = Math.ceil(node.offsetWidth);
      const h = Math.ceil(node.offsetHeight);
      if (w > 0 && h > 0) {
        map[id] = { width: w, height: h };
      }
    });
    return map;
  };

  const updateOverlay = (
    patch: Partial<OverlayConfig>,
    explicitTileSizes?: OverlayTileSizeMap
  ) => {
    const tileSizes = explicitTileSizes ?? measureEditorTileSizes();
    const next: OverlayConfig = normalizeOverlayConfig(
      {
        ...overlay,
        ...patch,
      },
      tileSizes
    );
    onUpdateSettings({ overlay: next });
  };

  const handleToggleMaster = () => {
    const nextEnabled = !overlay.enabled;
    if (!nextEnabled) {
      setDetailsOpen(false);
    }
    updateOverlay({ enabled: nextEnabled });
  };

  // --- Monitor Minimap Pointer Handling ---
  const updatePosFromPointer = (clientX: number, clientY: number) => {
    const rect = minimapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.round(Math.min(100, Math.max(0, rawX)));
    const clampedY = Math.round(Math.min(100, Math.max(0, rawY)));
    updateOverlay({
      anchor: 'custom',
      posX: clampedX,
      posY: clampedY,
    });
  };

  const handleMinimapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    minimapDraggingRef.current = true;
    updatePosFromPointer(e.clientX, e.clientY);
  };

  const handleMinimapPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!minimapDraggingRef.current) return;
    updatePosFromPointer(e.clientX, e.clientY);
  };

  const handleMinimapPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!minimapDraggingRef.current) return;
    minimapDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSelectAnchor = (anchor: OverlayAnchor) => {
    if (anchor === 'custom') {
      const coords = getEffectiveOverlayCoords(overlay.anchor, overlay.posX, overlay.posY);
      updateOverlay({ anchor: 'custom', posX: coords.x, posY: coords.y });
      return;
    }
    const coords = getEffectiveOverlayCoords(anchor, overlay.posX, overlay.posY);
    updateOverlay({ anchor, posX: coords.x, posY: coords.y });
  };

  // --- Hex Input Handling ---
  const handleHexChange = (field: 'bgColor' | 'textColor', val: string) => {
    const cleaned = val.slice(0, 7);
    if (field === 'bgColor') {
      setBgHexDraft(cleaned);
    } else {
      setTextHexDraft(cleaned);
    }
    const trimmed = cleaned.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
      updateOverlay({ [field]: `#${trimmed.toUpperCase()}` });
    }
  };

  const handleHexCommit = (field: 'bgColor' | 'textColor') => {
    const draft = field === 'bgColor' ? bgHexDraft : textHexDraft;
    const fallback = field === 'bgColor' ? overlay.bgColor : overlay.textColor;
    const normalized = normalizeHexColor(draft, fallback);
    if (field === 'bgColor') {
      setBgHexDraft(normalized);
      if (normalized !== overlay.bgColor) {
        updateOverlay({ bgColor: normalized });
      }
    } else {
      setTextHexDraft(normalized);
      if (normalized !== overlay.textColor) {
        updateOverlay({ textColor: normalized });
      }
    }
  };

  // --- Tile Enable / Disable Toggle ---
  const handleToggleTile = (tileId: OverlayTileId) => {
    const tileSizes = measureEditorTileSizes();
    const toggledTiles = overlay.tiles.map((tile) =>
      tile.id === tileId ? { ...tile, enabled: !tile.enabled } : tile
    );
    const nowEnabled = toggledTiles.find((item) => item.id === tileId)?.enabled;
    if (autoArrangeEnabled && nowEnabled) {
      const resolved = resolveTileOverlaps(
        maskTilesForDevice(toggledTiles),
        overlay.frameWidth,
        overlay.frameHeight,
        tileId,
        tileSizes
      );
      updateOverlay(
        {
          tiles: restoreHiddenTileState(resolved.tiles, toggledTiles),
          frameWidth: resolved.frameWidth,
          frameHeight: resolved.frameHeight,
        },
        tileSizes
      );
      return;
    }
    updateOverlay({ tiles: toggledTiles }, tileSizes);
  };

  // --- Auto-Arrange Toggle (Overlap Prevention) ---
  const handleToggleAutoArrange = () => {
    const tileSizes = measureEditorTileSizes();
    const nextAuto = !autoArrangeEnabled;
    if (nextAuto) {
      const resolved = resolveTileOverlaps(
        maskTilesForDevice(overlay.tiles),
        overlay.frameWidth,
        overlay.frameHeight,
        undefined,
        tileSizes
      );
      updateOverlay(
        {
          autoArrange: true,
          tiles: restoreHiddenTileState(resolved.tiles, overlay.tiles),
          frameWidth: resolved.frameWidth,
          frameHeight: resolved.frameHeight,
        },
        tileSizes
      );
      return;
    }
    updateOverlay({ autoArrange: false }, tileSizes);
  };

  // --- Auto-Arrange Presets (1 Row / 1 Column / 2-Col Grid) ---
  const handleAutoArrange = (preset: OverlayAutoLayoutPreset) => {
    const tileSizes = measureEditorTileSizes();
    const arranged = autoArrangeOverlayTiles(maskTilesForDevice(overlay.tiles), preset, tileSizes);
    updateOverlay(
      {
        tiles: restoreHiddenTileState(arranged.tiles, overlay.tiles),
        frameWidth: arranged.frameWidth,
        frameHeight: arranged.frameHeight,
      },
      tileSizes
    );
  };

  // --- Interactive Tile Dragging inside Custom Layout Frame ---
  const handleTilePointerDown = (
    tileId: OverlayTileId,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const curOverlay = latestOverlayRef.current;
    const target = curOverlay.tiles.find((item) => item.id === tileId);
    if (!target) return;

    dragCleanupRef.current?.();

    const fallbackSize = getOverlayTileSize(tileId);
    const tileWidth = Math.ceil(e.currentTarget.offsetWidth) || fallbackSize.width;
    const tileHeight = Math.ceil(e.currentTarget.offsetHeight) || fallbackSize.height;
    const tileSizes: OverlayTileSizeMap = {
      ...measureEditorTileSizes(),
      [tileId]: { width: tileWidth, height: tileHeight },
    };

    tileDragStateRef.current = {
      tileId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: target.x,
      origY: target.y,
      scale: curOverlay.scale,
      frameWidth: curOverlay.frameWidth,
      frameHeight: curOverlay.frameHeight,
      tileWidth,
      tileHeight,
      tileSizes,
    };
    setDraggingTileId(tileId);

    const handleWindowPointerMove = (moveEvent: PointerEvent) => {
      const drag = tileDragStateRef.current;
      if (!drag) return;
      const latest = latestOverlayRef.current;
      const dx = (moveEvent.clientX - drag.startClientX) / drag.scale;
      const dy = (moveEvent.clientY - drag.startClientY) / drag.scale;
      const snappedX = snapToOverlayGrid(drag.origX + dx);
      const snappedY = snapToOverlayGrid(drag.origY + dy);
      const clamped = clampOverlayTilePos(
        snappedX,
        snappedY,
        latest.frameWidth,
        latest.frameHeight,
        drag.tileWidth,
        drag.tileHeight
      );

      const movedTiles = latest.tiles.map((item) =>
        item.id === drag.tileId ? { ...item, x: clamped.x, y: clamped.y } : item
      );

      if (latest.autoArrange !== false) {
        const resolved = resolveTileOverlaps(
          maskTilesForDevice(movedTiles),
          latest.frameWidth,
          latest.frameHeight,
          drag.tileId,
          drag.tileSizes
        );
        onUpdateSettings({
          overlay: normalizeOverlayConfig(
            {
              ...latest,
              tiles: restoreHiddenTileState(resolved.tiles, movedTiles),
              frameWidth: resolved.frameWidth,
              frameHeight: resolved.frameHeight,
            },
            drag.tileSizes
          ),
        });
      } else {
        onUpdateSettings({
          overlay: normalizeOverlayConfig(
            {
              ...latest,
              tiles: movedTiles,
            },
            drag.tileSizes
          ),
        });
      }
    };

    const cleanup = () => {
      tileDragStateRef.current = null;
      setDraggingTileId(null);
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', cleanup);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', cleanup);
  };

  // --- 4-Corner Frame Resize Handles (nw / ne / sw / se) ---
  const handleFrameResizePointerDown = (
    corner: ResizeCorner,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();

    dragCleanupRef.current?.();
    const curOverlay = latestOverlayRef.current;
    const tileSizes = measureEditorTileSizes();

    frameResizeRef.current = {
      corner,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origW: curOverlay.frameWidth,
      origH: curOverlay.frameHeight,
      origTiles: curOverlay.tiles.map((item) => ({ ...item })),
      scale: curOverlay.scale,
      tileSizes,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      const r = frameResizeRef.current;
      if (!r) return;
      const latest = latestOverlayRef.current;
      const dx = (moveEvent.clientX - r.startClientX) / r.scale;
      const dy = (moveEvent.clientY - r.startClientY) / r.scale;

      const isLeft = r.corner === 'nw' || r.corner === 'sw';
      const isTop = r.corner === 'nw' || r.corner === 'ne';

      const rawW = isLeft ? r.origW - dx : r.origW + dx;
      const rawH = isTop ? r.origH - dy : r.origH + dy;

      const nextW = Math.min(
        OVERLAY_MAX_FRAME_WIDTH,
        Math.max(OVERLAY_MIN_FRAME_WIDTH, snapToOverlayGrid(rawW))
      );
      const nextH = Math.min(
        OVERLAY_MAX_FRAME_HEIGHT,
        Math.max(OVERLAY_MIN_FRAME_HEIGHT, snapToOverlayGrid(rawH))
      );

      // Shift tile positions when resizing from top or left edge so opposite edge stays anchored
      const shiftX = isLeft ? nextW - r.origW : 0;
      const shiftY = isTop ? nextH - r.origH : 0;

      const shiftedTiles = r.origTiles.map((tile) => {
        const sz = getOverlayTileSize(tile.id, r.tileSizes);
        const clamped = clampOverlayTilePos(
          snapToOverlayGrid(tile.x + shiftX),
          snapToOverlayGrid(tile.y + shiftY),
          nextW,
          nextH,
          sz.width,
          sz.height
        );
        return { ...tile, x: clamped.x, y: clamped.y };
      });

      if (latest.autoArrange !== false) {
        const resolved = resolveTileOverlaps(
          maskTilesForDevice(shiftedTiles),
          nextW,
          nextH,
          undefined,
          r.tileSizes
        );
        onUpdateSettings({
          overlay: normalizeOverlayConfig(
            {
              ...latest,
              frameWidth: resolved.frameWidth,
              frameHeight: resolved.frameHeight,
              tiles: restoreHiddenTileState(resolved.tiles, shiftedTiles),
            },
            r.tileSizes
          ),
        });
      } else {
        onUpdateSettings({
          overlay: normalizeOverlayConfig(
            {
              ...latest,
              frameWidth: nextW,
              frameHeight: nextH,
              tiles: shiftedTiles,
            },
            r.tileSizes
          ),
        });
      }
    };

    const cleanup = () => {
      frameResizeRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
  };

  const effectiveCoords = getEffectiveOverlayCoords(
    overlay.anchor,
    overlay.posX,
    overlay.posY
  );
  const selectedMonitor =
    monitors.find((m) => m.index === overlay.monitorIndex) || monitors[0];
  const enabledCount = overlay.tiles.filter(
    (tile) =>
      tile.enabled &&
      (supportsModeTile || tile.id !== 'mode') &&
      (supportsBatteryTile || tile.id !== 'battery')
  ).length;
  const isExpanded = overlay.enabled && detailsOpen;

  const overlayBody = (
    <>
      {/* 1. オーバーレイ マスタースイッチ ＆ 詳細アコーディオン開閉行 */}
      <div className={embedded ? 'space-y-2.5' : 'pt-1 pb-5 space-y-3'}>
        <div className="flex items-center justify-between gap-8">
          <span className="text-base font-medium text-[#F4F4F6]">{t.overlay.enableTitle}</span>
          <button
            type="button"
            role="switch"
            data-testid="overlay-master-switch"
            aria-label={t.overlay.enableTitle}
            aria-checked={overlay.enabled}
            onClick={handleToggleMaster}
            className="shrink-0 flex items-center gap-3 text-xs font-semibold cursor-pointer focus-visible:outline-none"
          >
            <span
              className={`inline-block w-8 text-right ${
                overlay.enabled ? 'text-[#FF5500]' : 'text-[#8E8E96]'
              }`}
            >
              {overlay.enabled ? t.common.on : t.common.off}
            </span>
            <span
              className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                overlay.enabled
                  ? 'border-[#FF5500] bg-[#FF5500]/15'
                  : 'border-white/25 bg-transparent'
              }`}
            >
              <motion.span
                initial={false}
                animate={{
                  x: overlay.enabled ? 20 : 3,
                  backgroundColor: overlay.enabled ? '#FF5500' : '#8E8E96',
                }}
                transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                className="block absolute left-0 top-[2px] w-2.5 h-2.5"
              />
            </span>
          </button>
        </div>

        {/* 詳細設定アコーディオントリガー（OFF時は開けず、ON時も初期折りたたみ） */}
        <div className="flex items-center justify-between gap-4">
          {overlay.enabled ? (
            <button
              type="button"
              data-testid="overlay-details-toggle"
              aria-expanded={isExpanded}
              onClick={() => setDetailsOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 text-xs text-[#8E8E96] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <span className="font-medium tabular-nums text-[#A1A1AA]">
                {t.overlay.activeTilesSummary(enabledCount)}
              </span>
              <span aria-hidden="true" className="text-white/20">
                ·
              </span>
              <span className="font-medium">
                {isExpanded ? t.overlay.detailsClose : t.overlay.detailsOpen}
              </span>
              <motion.svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                animate={{ rotate: isExpanded ? 180 : 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="shrink-0"
              >
                <path
                  d="M2.5 4.5L6 8L9.5 4.5"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="square"
                />
              </motion.svg>
            </button>
          ) : (
            <span className="text-xs text-[#8E8E96]/70 select-none">
              {t.overlay.detailsDisabledHint}
            </span>
          )}
        </div>
      </div>

      {/* 折りたたみ式 オーバーレイ詳細パネル */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key="overlay-details-accordion"
            data-testid="overlay-details-panel"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="overflow-hidden border-t-0"
          >
            <div
              className={
                embedded
                  ? 'mt-4 pl-4 border-l border-white/[0.1] divide-y divide-white/[0.08]'
                  : 'divide-y divide-white/[0.08]'
              }
            >
                {/* 1. クリック挙動（固定 / 解除 + ? ツールチップ） */}
                <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#F4F4F6]">
                      {t.overlay.clickBehaviorTitle}
                    </span>
                    <HelpTooltip
                      text={t.overlay.clickBehaviorHelp}
                      label={t.overlay.clickBehaviorTitle}
                    />
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t.overlay.clickBehaviorTitle}
                    className="inline-flex items-center gap-5 text-xs font-medium shrink-0"
                  >
                    {(
                      [
                        { locked: true, label: t.overlay.lockedLabel },
                        { locked: false, label: t.overlay.unlockedLabel },
                      ] as const
                    ).map((opt) => {
                      const selected = overlay.locked === opt.locked;
                      return (
                        <button
                          key={String(opt.locked)}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => updateOverlay({ locked: opt.locked })}
                          className={`relative py-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                            selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                          }`}
                        >
                          {opt.label}
                          {selected && (
                            <motion.span
                              layoutId="overlay-lock-mode-indicator"
                              transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                              className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. 表示モニター */}
                <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <label
                    htmlFor="overlay-monitor-select"
                    className="text-sm font-medium text-[#F4F4F6]"
                  >
                    {t.overlay.monitorTitle}
                  </label>
                  <select
                    id="overlay-monitor-select"
                    aria-label={t.overlay.monitorAria}
                    value={selectedMonitor ? selectedMonitor.index : 0}
                    onChange={(e) => updateOverlay({ monitorIndex: Number(e.target.value) })}
                    className="min-w-[240px] bg-[#161619] border border-white/20 px-3 py-2 text-xs font-medium tabular-nums text-[#F4F4F6] hover:border-white/35 focus:border-[#FF5500] focus:outline-none transition-colors cursor-pointer"
                  >
                    {monitors.map((m) => (
                      <option
                        key={m.index}
                        value={m.index}
                        className="bg-[#161619] text-[#F4F4F6]"
                      >
                        {m.name}
                        {m.isPrimary ? ` · ${t.overlay.primaryBadge}` : ''} · {m.width}×{m.height}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. モニター表示位置（4隅プリセット＋自由位置＋16:9ミニマップ＋X/Yスライダー） */}
                <div className="py-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#F4F4F6]">
                      {t.overlay.positionTitle}
                    </span>
                    <div
                      role="radiogroup"
                      aria-label={t.overlay.positionTitle}
                      className="flex flex-wrap items-center gap-2 font-medium text-xs"
                    >
                      {ANCHOR_PRESETS.map((anchorKey) => {
                        const selected = overlay.anchor === anchorKey;
                        return (
                          <button
                            key={anchorKey}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => handleSelectAnchor(anchorKey)}
                            className={`py-1.5 px-3 border transition-colors duration-150 cursor-pointer whitespace-nowrap active:scale-[0.97] focus-visible:outline-none ${
                              selected
                                ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                                : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/30'
                            }`}
                          >
                            {t.overlay.anchors[anchorKey]}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={overlay.anchor === 'custom'}
                        onClick={() => handleSelectAnchor('custom')}
                        className={`py-1.5 px-3 border transition-colors duration-150 cursor-pointer whitespace-nowrap active:scale-[0.97] focus-visible:outline-none ${
                          overlay.anchor === 'custom'
                            ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                            : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/30'
                        }`}
                      >
                        {t.overlay.anchors.custom}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                    {/* 16:9 モニターミニマップ */}
                    <div className="md:col-span-6 space-y-2">
                      <div
                        ref={minimapRef}
                        role="application"
                        aria-label={t.overlay.minimapAria}
                        onPointerDown={handleMinimapPointerDown}
                        onPointerMove={handleMinimapPointerMove}
                        onPointerUp={handleMinimapPointerUp}
                        onPointerCancel={handleMinimapPointerUp}
                        className="relative w-full aspect-video bg-[#151518] border border-white/15 hover:border-white/30 transition-colors cursor-crosshair select-none touch-none overflow-hidden"
                      >
                        <div
                          aria-hidden="true"
                          className="absolute inset-y-0 left-1/2 w-px bg-white/[0.05] pointer-events-none"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 top-1/2 h-px bg-white/[0.05] pointer-events-none"
                        />
                        {selectedMonitor && (
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 flex items-center justify-center pointer-events-none"
                          >
                            <span className="tabular-nums font-medium text-[11px] text-white/30">
                              {selectedMonitor.name} · {selectedMonitor.width}×
                              {selectedMonitor.height}
                            </span>
                          </div>
                        )}

                        <div
                          data-testid="overlay-minimap-indicator"
                          className="absolute pointer-events-none"
                          style={{
                            left: `${effectiveCoords.x}%`,
                            top: `${effectiveCoords.y}%`,
                            transform: `translate(${-effectiveCoords.x}%, ${-effectiveCoords.y}%)`,
                          }}
                        >
                          <div className="w-7 h-4 border border-[#FF5500] bg-[#FF5500]/30 flex items-center justify-center">
                            <span className="w-1.5 h-1.5 bg-[#FF5500]" />
                          </div>
                        </div>
                      </div>
                      <div className="text-[11px] text-[#8E8E96]">{t.overlay.minimapHint}</div>
                    </div>

                    {/* X / Y 微調整スライダー */}
                    <div className="md:col-span-6 space-y-5">
                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-[#A1A1AA]">{t.overlay.posXLabel}</span>
                          <span className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                            {effectiveCoords.x}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums text-[11px] font-medium text-[#A1A1AA]">
                          <span>0%</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            aria-label={t.overlay.posXLabel}
                            value={effectiveCoords.x}
                            onChange={(e) =>
                              updateOverlay({
                                anchor: 'custom',
                                posX: Number(e.target.value),
                                posY: effectiveCoords.y,
                              })
                            }
                            className="industrial-slider flex-1"
                          />
                          <span>100%</span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-[#A1A1AA]">{t.overlay.posYLabel}</span>
                          <span className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                            {effectiveCoords.y}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums text-[11px] font-medium text-[#A1A1AA]">
                          <span>0%</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            aria-label={t.overlay.posYLabel}
                            value={effectiveCoords.y}
                            onChange={(e) =>
                              updateOverlay({
                                anchor: 'custom',
                                posX: effectiveCoords.x,
                                posY: Number(e.target.value),
                              })
                            }
                            className="industrial-slider flex-1"
                          />
                          <span>100%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. カスタム配置エディター（モニター表示位置の直下配置・自動配列トグル・4隅リサイズ） */}
                <div className="py-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {t.overlay.layoutEditorTitle}
                      </span>
                      <HelpTooltip
                        text={t.overlay.layoutEditorHelp}
                        label={t.overlay.layoutEditorTitle}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-4 shrink-0">
                      {/* 自動配列（重なり防止）ON/OFF トグル */}
                      <div className="flex items-center gap-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-[#8E8E96]">
                            {t.overlay.autoArrangeToggleLabel}
                          </span>
                          <HelpTooltip
                            text={t.overlay.autoArrangeToggleHelp}
                            label={t.overlay.autoArrangeToggleLabel}
                          />
                        </div>
                        <button
                          type="button"
                          role="switch"
                          data-testid="overlay-auto-arrange-switch"
                          aria-label={t.overlay.autoArrangeToggleLabel}
                          aria-checked={autoArrangeEnabled}
                          onClick={handleToggleAutoArrange}
                          className="shrink-0 flex items-center gap-2 text-xs font-semibold cursor-pointer focus-visible:outline-none"
                        >
                          <span
                            className={`inline-block w-7 text-right ${
                              autoArrangeEnabled ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                            }`}
                          >
                            {autoArrangeEnabled ? t.common.on : t.common.off}
                          </span>
                          <span
                            className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                              autoArrangeEnabled
                                ? 'border-[#FF5500] bg-[#FF5500]/15'
                                : 'border-white/25 bg-transparent'
                            }`}
                          >
                            <motion.span
                              initial={false}
                              animate={{
                                x: autoArrangeEnabled ? 20 : 3,
                                backgroundColor: autoArrangeEnabled ? '#FF5500' : '#8E8E96',
                              }}
                              transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                              className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                            />
                          </span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 font-medium text-xs">
                        {(
                          [
                            { preset: 'row', label: t.overlay.autoArrange.row },
                            { preset: 'column', label: t.overlay.autoArrange.column },
                            { preset: 'grid-2', label: t.overlay.autoArrange.grid2 },
                          ] as const
                        ).map((btn) => (
                          <button
                            key={btn.preset}
                            type="button"
                            onClick={() => handleAutoArrange(btn.preset)}
                            className="py-1.5 px-3 border border-white/20 text-[#F4F4F6] hover:border-[#FF5500] hover:text-[#FF5500] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                    <span>
                      {t.overlay.frameSizeLabel}: {overlay.frameWidth} × {overlay.frameHeight} px
                    </span>
                    <span>
                      {Math.round(overlay.scale * 100)}% ·{' '}
                      {Math.round(overlay.frameWidth * overlay.scale)} ×{' '}
                      {Math.round(overlay.frameHeight * overlay.scale)} px
                    </span>
                  </div>

                  {/* Live scaled interactive preview stage with 4-corner resize handles */}
                  <div className="overlay-editor-stage border border-white/10 p-7 min-h-[216px] overflow-x-auto subtle-scrollbar flex items-center justify-center">
                    {enabledCount === 0 ? (
                      <p className="text-xs text-[#A1A1AA]">
                        {t.overlay.emptyTilesHint}
                      </p>
                    ) : (
                      <div ref={editorStageRef} className="relative inline-block shrink-0">
                        <DesktopOverlay
                          overlay={overlay}
                          telemetry={telemetry}
                          deviceSpec={spec}
                          settings={settings}
                          profile={profile}
                          activeProfileId={activeProfileId}
                          editorMode
                          draggingTileId={draggingTileId}
                          onTilePointerDown={handleTilePointerDown}
                        />

                        {/* Top-Left (NW) corner resize handle */}
                        <button
                          type="button"
                          data-resize-corner="nw"
                          aria-label={t.overlay.resizeHandles.nw}
                          onPointerDown={(e) => handleFrameResizePointerDown('nw', e)}
                          className="absolute -top-2 -left-2 w-4 h-4 flex items-center justify-center cursor-nwse-resize text-white/45 hover:text-[#FF5500] transition-colors focus-visible:outline-none"
                        >
                          <svg width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true">
                            <path
                              d="M1 8V1H8"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="square"
                            />
                          </svg>
                        </button>

                        {/* Top-Right (NE) corner resize handle */}
                        <button
                          type="button"
                          data-resize-corner="ne"
                          aria-label={t.overlay.resizeHandles.ne}
                          onPointerDown={(e) => handleFrameResizePointerDown('ne', e)}
                          className="absolute -top-2 -right-2 w-4 h-4 flex items-center justify-center cursor-nesw-resize text-white/45 hover:text-[#FF5500] transition-colors focus-visible:outline-none"
                        >
                          <svg width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true">
                            <path
                              d="M1 1H8V8"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="square"
                            />
                          </svg>
                        </button>

                        {/* Bottom-Left (SW) corner resize handle */}
                        <button
                          type="button"
                          data-resize-corner="sw"
                          aria-label={t.overlay.resizeHandles.sw}
                          onPointerDown={(e) => handleFrameResizePointerDown('sw', e)}
                          className="absolute -bottom-2 -left-2 w-4 h-4 flex items-center justify-center cursor-nesw-resize text-white/45 hover:text-[#FF5500] transition-colors focus-visible:outline-none"
                        >
                          <svg width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true">
                            <path
                              d="M1 1V8H8"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="square"
                            />
                          </svg>
                        </button>

                        {/* Bottom-Right (SE) corner resize handle */}
                        <button
                          type="button"
                          data-resize-corner="se"
                          aria-label={t.overlay.resizeHandles.se}
                          onPointerDown={(e) => handleFrameResizePointerDown('se', e)}
                          className="absolute -bottom-2 -right-2 w-4 h-4 flex items-center justify-center cursor-nwse-resize text-white/45 hover:text-[#FF5500] transition-colors focus-visible:outline-none"
                        >
                          <svg width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true">
                            <path
                              d="M8 1V8H1"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="square"
                            />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* 5. 表示タイル ＆ 見た目カスタム */}
                <div className="py-6 space-y-6">
                  {/* 表示タイル（6種） */}
                  <div className="space-y-3">
                    <div className="text-sm font-medium text-[#F4F4F6]">
                      {t.overlay.visibleTilesTitle}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-medium text-xs">
                      {visibleTileIds.map((tileId) => {
                        const tile = overlay.tiles.find((item) => item.id === tileId);
                        const active = Boolean(tile?.enabled);
                        return (
                          <button
                            key={tileId}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleToggleTile(tileId)}
                            className={`py-1.5 px-3 border transition-colors duration-150 cursor-pointer select-none whitespace-nowrap active:scale-[0.97] focus-visible:outline-none ${
                              active
                                ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                                : 'border-white/15 text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/30'
                            }`}
                          >
                            {t.overlay.tileNames[tileId]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 見た目（不透明度・大きさ・背景色・文字色・枠線） */}
                  <div className="pt-5 border-t border-white/[0.06] space-y-6">
                    <div className="text-sm font-medium text-[#F4F4F6]">
                      {t.overlay.appearanceTitle}
                    </div>

                    {/* 不透明度 & 大きさスライダー */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-[#A1A1AA]">{t.overlay.opacityLabel}</span>
                          <span className="tabular-nums text-base font-semibold text-[#F4F4F6]">
                            {Math.round(overlay.opacity * 100)}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums text-[11px] font-medium text-[#A1A1AA]">
                          <span>10%</span>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            step={1}
                            aria-label={t.overlay.opacityLabel}
                            value={Math.round(overlay.opacity * 100)}
                            onChange={(e) =>
                              updateOverlay({ opacity: Number(e.target.value) / 100 })
                            }
                            className="industrial-slider flex-1"
                          />
                          <span>100%</span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-[#A1A1AA]">{t.overlay.scaleLabel}</span>
                          <span className="tabular-nums text-base font-semibold text-[#F4F4F6]">
                            {Math.round(overlay.scale * 100)}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums text-[11px] font-medium text-[#A1A1AA]">
                          <span>60%</span>
                          <input
                            type="range"
                            min={60}
                            max={200}
                            step={5}
                            aria-label={t.overlay.scaleLabel}
                            value={Math.round(overlay.scale * 100)}
                            onChange={(e) =>
                              updateOverlay({ scale: Number(e.target.value) / 100 })
                            }
                            className="industrial-slider flex-1"
                          />
                          <span>200%</span>
                        </div>
                      </div>
                    </div>

                    {/* 背景色 & 文字色 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 items-start">
                      <div className="space-y-2.5">
                        <div className="min-h-[24px] flex items-center justify-between gap-4">
                          <div className="flex items-center gap-1.5">
                            <span className="block text-xs text-[#A1A1AA]">
                              {t.overlay.bgColorLabel}
                            </span>
                            <HelpTooltip
                              text={t.overlay.showBackgroundHelp}
                              label={t.overlay.bgColorLabel}
                            />
                          </div>
                          <button
                            type="button"
                            role="switch"
                            data-testid="overlay-show-background-switch"
                            aria-label={t.overlay.bgColorLabel}
                            aria-checked={showBackgroundEnabled}
                            onClick={() =>
                              updateOverlay({ showBackground: !showBackgroundEnabled })
                            }
                            className="shrink-0 flex items-center gap-2.5 text-xs font-semibold cursor-pointer focus-visible:outline-none"
                          >
                            <span
                              className={`inline-block w-8 text-right ${
                                showBackgroundEnabled ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                              }`}
                            >
                              {showBackgroundEnabled ? t.common.on : t.common.off}
                            </span>
                            <span
                              className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                                showBackgroundEnabled
                                  ? 'border-[#FF5500] bg-[#FF5500]/15'
                                  : 'border-white/25 bg-transparent'
                              }`}
                            >
                              <motion.span
                                initial={false}
                                animate={{
                                  x: showBackgroundEnabled ? 20 : 3,
                                  backgroundColor: showBackgroundEnabled ? '#FF5500' : '#8E8E96',
                                }}
                                transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                                className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                              />
                            </span>
                          </button>
                        </div>

                        <AnimatePresence initial={false}>
                          {showBackgroundEnabled && (
                            <motion.div
                              key="overlay-bg-color-palette"
                              data-testid="overlay-bg-color-controls"
                              initial={{ opacity: 0, height: 0, y: -4 }}
                              animate={{ opacity: 1, height: 'auto', y: 0 }}
                              exit={{ opacity: 0, height: 0, y: -4 }}
                              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                              className="overflow-hidden"
                            >
                              <div className="flex flex-wrap items-center gap-2.5 p-1">
                                <div className="flex items-center gap-2.5">
                                  {OVERLAY_BG_PRESETS.map((hex) => {
                                    const selected =
                                      overlay.bgColor.toUpperCase() === hex.toUpperCase();
                                    return (
                                      <button
                                        key={hex}
                                        type="button"
                                        aria-label={`${t.overlay.bgColorLabel} ${hex}`}
                                        onClick={() => updateOverlay({ bgColor: hex })}
                                        style={{ backgroundColor: hex }}
                                        className={`relative w-5 h-5 border border-white/25 shrink-0 transition-opacity cursor-pointer ${
                                          selected ? 'opacity-100' : 'opacity-70 hover:opacity-100'
                                        }`}
                                      >
                                        {selected && (
                                          <span
                                            aria-hidden="true"
                                            className="absolute -inset-[3px] border border-[#FF5500] pointer-events-none"
                                          />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                <span aria-hidden="true" className="text-white/15">
                                  |
                                </span>

                                <label className="relative flex items-center cursor-pointer shrink-0">
                                  <input
                                    type="color"
                                    aria-label={t.overlay.bgColorPickerAria}
                                    value={overlay.bgColor}
                                    onChange={(e) =>
                                      updateOverlay({
                                        bgColor: normalizeHexColor(
                                          e.target.value,
                                          overlay.bgColor
                                        ),
                                      })
                                    }
                                    className="sr-only"
                                  />
                                  <span
                                    className="w-5 h-5 border border-white/35 hover:border-[#FF5500] transition-colors"
                                    style={{ backgroundColor: overlay.bgColor }}
                                  />
                                </label>

                                <input
                                  type="text"
                                  maxLength={7}
                                  aria-label={t.overlay.bgColorHexAria}
                                  value={bgHexDraft}
                                  onChange={(e) => handleHexChange('bgColor', e.target.value)}
                                  onBlur={() => handleHexCommit('bgColor')}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleHexCommit('bgColor');
                                    }
                                  }}
                                  className="w-[78px] bg-transparent border-b border-white/20 focus:border-[#FF5500] py-0.5 tabular-nums text-xs font-semibold uppercase text-[#F4F4F6] focus:outline-none transition-colors"
                                />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      <div className="space-y-2.5">
                        <div className="min-h-[24px] flex items-center">
                          <span className="block text-xs text-[#8E8E96]">
                            {t.overlay.textColorLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 p-1">
                          <div className="flex items-center gap-2.5">
                            {OVERLAY_TEXT_PRESETS.map((hex) => {
                              const selected =
                                overlay.textColor.toUpperCase() === hex.toUpperCase();
                              return (
                                <button
                                  key={hex}
                                  type="button"
                                  aria-label={`${t.overlay.textColorLabel} ${hex}`}
                                  onClick={() => updateOverlay({ textColor: hex })}
                                  style={{ backgroundColor: hex }}
                                  className={`relative w-5 h-5 border border-white/25 shrink-0 transition-opacity cursor-pointer ${
                                    selected ? 'opacity-100' : 'opacity-70 hover:opacity-100'
                                  }`}
                                >
                                  {selected && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute -inset-[3px] border border-[#FF5500] pointer-events-none"
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <span aria-hidden="true" className="text-white/15">
                            |
                          </span>

                          <label className="relative flex items-center cursor-pointer shrink-0">
                            <input
                              type="color"
                              aria-label={t.overlay.textColorPickerAria}
                              value={overlay.textColor}
                              onChange={(e) =>
                                updateOverlay({
                                  textColor: normalizeHexColor(e.target.value, overlay.textColor),
                                })
                              }
                              className="sr-only"
                            />
                            <span
                              className="w-5 h-5 border border-white/35 hover:border-[#FF5500] transition-colors"
                              style={{ backgroundColor: overlay.textColor }}
                            />
                          </label>

                          <input
                            type="text"
                            maxLength={7}
                            aria-label={t.overlay.textColorHexAria}
                            value={textHexDraft}
                            onChange={(e) => handleHexChange('textColor', e.target.value)}
                            onBlur={() => handleHexCommit('textColor')}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleHexCommit('textColor');
                              }
                            }}
                            className="w-[78px] bg-transparent border-b border-white/20 focus:border-[#FF5500] py-0.5 tabular-nums text-xs font-semibold uppercase text-[#F4F4F6] focus:outline-none transition-colors"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 枠線 ON/OFF スイッチ + ? ツールチップ */}
                    <div className="pt-1 flex items-center justify-between gap-8">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#F4F4F6]">
                          {t.overlay.showBorderLabel}
                        </span>
                        <HelpTooltip
                          text={t.overlay.showBorderHelp}
                          label={t.overlay.showBorderLabel}
                        />
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label={t.overlay.showBorderLabel}
                        aria-checked={overlay.showBorder}
                        onClick={() => updateOverlay({ showBorder: !overlay.showBorder })}
                        className="shrink-0 flex items-center gap-3 text-xs font-semibold cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          className={`inline-block w-8 text-right ${
                            overlay.showBorder ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                          }`}
                        >
                          {overlay.showBorder ? t.common.on : t.common.off}
                        </span>
                        <span
                          className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                            overlay.showBorder
                              ? 'border-[#FF5500] bg-[#FF5500]/15'
                              : 'border-white/25 bg-transparent'
                          }`}
                        >
                          <motion.span
                            initial={false}
                            animate={{
                              x: overlay.showBorder ? 20 : 3,
                              backgroundColor: overlay.showBorder ? '#FF5500' : '#8E8E96',
                            }}
                            transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                            className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
    </>
  );

  if (embedded) {
    return (
      <div data-testid="settings-overlay-block" className="py-5">
        {overlayBody}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
      <div className="lg:col-span-4 xl:col-span-3 pt-1">
        <h2 className="text-base font-medium text-[#F4F4F6]">{t.overlay.sectionTitle}</h2>
      </div>
      <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
        {overlayBody}
      </div>
    </div>
  );
};
