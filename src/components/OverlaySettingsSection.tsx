import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  DeviceSettings,
  MonitorInfo,
  MouseTelemetry,
  OverlayAnchor,
  OverlayConfig,
  OverlayTileId,
  ProfileConfig,
  ProfileId,
} from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import {
  autoArrangeOverlayTiles,
  clampOverlayTilePos,
  getEffectiveOverlayCoords,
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
  snapToOverlayGrid,
} from '../utils/overlayLayout';
import { useI18n } from '../i18n';
import { DesktopOverlay } from './DesktopOverlay';

interface OverlaySettingsSectionProps {
  settings: DeviceSettings;
  telemetry: MouseTelemetry;
  profile: ProfileConfig;
  activeProfileId: ProfileId;
  onUpdateSettings: (patch: Partial<DeviceSettings>) => void;
}

const ANCHOR_PRESETS: Array<Exclude<OverlayAnchor, 'custom'>> = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

export const OverlaySettingsSection: React.FC<OverlaySettingsSectionProps> = ({
  settings,
  telemetry,
  profile,
  activeProfileId,
  onUpdateSettings,
}) => {
  const { t } = useI18n();
  const overlay = normalizeOverlayConfig(settings.overlay);

  const [monitors, setMonitors] = useState<MonitorInfo[]>([
    { index: 0, name: 'Monitor 1', width: 2560, height: 1440, isPrimary: true },
  ]);
  const [bgHexDraft, setBgHexDraft] = useState<string>(overlay.bgColor);
  const [textHexDraft, setTextHexDraft] = useState<string>(overlay.textColor);
  const [draggingTileId, setDraggingTileId] = useState<OverlayTileId | null>(null);

  const minimapRef = useRef<HTMLDivElement | null>(null);
  const minimapDraggingRef = useRef<boolean>(false);

  const tileDragStateRef = useRef<{
    tileId: OverlayTileId;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    scale: number;
    frameWidth: number;
    frameHeight: number;
  } | null>(null);

  const frameResizeRef = useRef<{
    startClientX: number;
    startClientY: number;
    origW: number;
    origH: number;
    scale: number;
  } | null>(null);

  const latestOverlayRef = useRef<OverlayConfig>(overlay);
  latestOverlayRef.current = overlay;
  const dragCleanupRef = useRef<(() => void) | null>(null);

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

  const updateOverlay = (patch: Partial<OverlayConfig>) => {
    const next: OverlayConfig = normalizeOverlayConfig({
      ...overlay,
      ...patch,
    });
    onUpdateSettings({ overlay: next });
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
    const nextTiles = overlay.tiles.map((tile) =>
      tile.id === tileId ? { ...tile, enabled: !tile.enabled } : tile
    );
    updateOverlay({ tiles: nextTiles });
  };

  // --- Auto-Arrange Presets (1 Row / 1 Column / 2-Col Grid) ---
  const handleAutoArrange = (preset: OverlayAutoLayoutPreset) => {
    const arranged = autoArrangeOverlayTiles(overlay.tiles, preset);
    updateOverlay({
      tiles: arranged.tiles,
      frameWidth: arranged.frameWidth,
      frameHeight: arranged.frameHeight,
    });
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

    tileDragStateRef.current = {
      tileId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: target.x,
      origY: target.y,
      scale: curOverlay.scale,
      frameWidth: curOverlay.frameWidth,
      frameHeight: curOverlay.frameHeight,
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
      const clamped = clampOverlayTilePos(snappedX, snappedY, drag.frameWidth, drag.frameHeight);

      const nextTiles = latest.tiles.map((item) =>
        item.id === drag.tileId ? { ...item, x: clamped.x, y: clamped.y } : item
      );
      onUpdateSettings({
        overlay: normalizeOverlayConfig({
          ...latest,
          tiles: nextTiles,
        }),
      });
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

  // --- Frame Corner Resize Handle ---
  const handleFrameResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    dragCleanupRef.current?.();
    const curOverlay = latestOverlayRef.current;

    frameResizeRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      origW: curOverlay.frameWidth,
      origH: curOverlay.frameHeight,
      scale: curOverlay.scale,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      const r = frameResizeRef.current;
      if (!r) return;
      const latest = latestOverlayRef.current;
      const dx = (moveEvent.clientX - r.startClientX) / r.scale;
      const dy = (moveEvent.clientY - r.startClientY) / r.scale;
      const nextW = Math.min(
        OVERLAY_MAX_FRAME_WIDTH,
        Math.max(OVERLAY_MIN_FRAME_WIDTH, snapToOverlayGrid(r.origW + dx))
      );
      const nextH = Math.min(
        OVERLAY_MAX_FRAME_HEIGHT,
        Math.max(OVERLAY_MIN_FRAME_HEIGHT, snapToOverlayGrid(r.origH + dy))
      );

      onUpdateSettings({
        overlay: normalizeOverlayConfig({
          ...latest,
          frameWidth: nextW,
          frameHeight: nextH,
        }),
      });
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
  const enabledCount = overlay.tiles.filter((tile) => tile.enabled).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
      <div className="lg:col-span-4 xl:col-span-3 pt-1">
        <h2 className="text-base font-medium text-[#F4F4F6]">{t.overlay.sectionTitle}</h2>
      </div>

      <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
        {/* 1. オーバーレイ表示 ON/OFF スイッチ */}
        <div className="pt-1 pb-5 flex items-center justify-between gap-8">
          <span className="text-base font-medium text-[#F4F4F6]">{t.overlay.enableTitle}</span>
          <button
            type="button"
            role="switch"
            aria-label={t.overlay.enableTitle}
            aria-checked={overlay.enabled}
            onClick={() => updateOverlay({ enabled: !overlay.enabled })}
            className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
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

        {/* 2. クリック挙動切替（固定＝クリック透過 / 解除＝クリック操作可） */}
        <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <span className="text-sm font-medium text-[#F4F4F6]">
            {t.overlay.clickBehaviorTitle}
          </span>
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

        {/* 3. モニター選択 */}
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
            className="min-w-[240px] bg-[#161619] border border-white/20 px-3 py-2 text-xs font-mono tabular-nums text-[#F4F4F6] hover:border-white/35 focus:border-[#FF5500] focus:outline-none transition-colors cursor-pointer"
          >
            {monitors.map((m) => (
              <option key={m.index} value={m.index} className="bg-[#161619] text-[#F4F4F6]">
                {m.name}
                {m.isPrimary ? ` (${t.overlay.primaryBadge})` : ''} · {m.width}×{m.height}
              </option>
            ))}
          </select>
        </div>

        {/* 4. 配置コントロール（4隅プリセット＋自由位置＋16:9モニターミニマップ＋X/Yスライダー） */}
        <div className="py-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-sm font-medium text-[#F4F4F6]">{t.overlay.positionTitle}</span>
            <div
              role="radiogroup"
              aria-label={t.overlay.positionTitle}
              className="flex flex-wrap items-center gap-2 font-mono text-xs"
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
                {/* Subtle monitor guide crosshairs */}
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 left-1/2 w-px bg-white/[0.05] pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-1/2 h-px bg-white/[0.05] pointer-events-none"
                />
                {/* Simulated taskbar line */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-1.5 bg-white/[0.07] pointer-events-none"
                />
                {/* Monitor resolution readout */}
                {selectedMonitor && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center pointer-events-none"
                  >
                    <span className="font-mono tabular-nums text-[10px] text-white/25">
                      {selectedMonitor.name} · {selectedMonitor.width}×{selectedMonitor.height}
                    </span>
                  </div>
                )}

                {/* Draggable overlay indicator */}
                <div
                  data-testid="overlay-minimap-indicator"
                  className="absolute pointer-events-none"
                  style={{
                    left: `${effectiveCoords.x}%`,
                    top: `${effectiveCoords.y}%`,
                    transform: `translate(${-effectiveCoords.x}%, ${-effectiveCoords.y}%)`,
                  }}
                >
                  <div className="p-1.5">
                    <div className="w-7 h-4 border border-[#FF5500] bg-[#FF5500]/30 flex items-center justify-center">
                      <span className="w-1.5 h-1.5 bg-[#FF5500]" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="text-[11px] text-[#8E8E96]">{t.overlay.minimapHint}</div>
            </div>

            {/* X / Y 微調整スライダー */}
            <div className="md:col-span-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-[#8E8E96]">{t.overlay.posXLabel}</span>
                  <span className="font-mono tabular-nums text-sm text-[#F4F4F6]">
                    {effectiveCoords.x}%
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-[#8E8E96]">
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
                  <span className="text-[#8E8E96]">{t.overlay.posYLabel}</span>
                  <span className="font-mono tabular-nums text-sm text-[#F4F4F6]">
                    {effectiveCoords.y}%
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-[#8E8E96]">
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

        {/* 5. 見た目カスタム（全タイル共通：不透明度・大きさ・背景色・文字色・枠線） */}
        <div className="py-6 space-y-6">
          <div className="text-sm font-medium text-[#F4F4F6]">{t.overlay.appearanceTitle}</div>

          {/* 不透明度 & 大きさスライダー */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
            {/* Opacity (10%..100%) */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="text-[#8E8E96]">{t.overlay.opacityLabel}</span>
                <span className="font-mono tabular-nums text-base font-light text-[#F4F4F6]">
                  {Math.round(overlay.opacity * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-[#8E8E96]">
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

            {/* Scale (60%..200%) */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="text-[#8E8E96]">{t.overlay.scaleLabel}</span>
                <span className="font-mono tabular-nums text-base font-light text-[#F4F4F6]">
                  {Math.round(overlay.scale * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-[#8E8E96]">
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

          {/* タイル背景色 & 文字色（プリセット＋カラーピッカー＋HEX入力） */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-1">
            {/* Tile Background Color */}
            <div className="space-y-3">
              <span className="block text-xs text-[#8E8E96]">{t.overlay.bgColorLabel}</span>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  {OVERLAY_BG_PRESETS.map((hex) => {
                    const selected = overlay.bgColor.toUpperCase() === hex.toUpperCase();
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
                      updateOverlay({ bgColor: normalizeHexColor(e.target.value, overlay.bgColor) })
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
                  className="w-[78px] bg-transparent border-b border-white/20 focus:border-[#FF5500] py-0.5 font-mono tabular-nums text-xs uppercase text-[#F4F4F6] focus:outline-none transition-colors"
                />
              </div>
            </div>

            {/* Text Color */}
            <div className="space-y-3">
              <span className="block text-xs text-[#8E8E96]">{t.overlay.textColorLabel}</span>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  {OVERLAY_TEXT_PRESETS.map((hex) => {
                    const selected = overlay.textColor.toUpperCase() === hex.toUpperCase();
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
                  className="w-[78px] bg-transparent border-b border-white/20 focus:border-[#FF5500] py-0.5 font-mono tabular-nums text-xs uppercase text-[#F4F4F6] focus:outline-none transition-colors"
                />
              </div>
            </div>
          </div>

          {/* 枠線 ON/OFF スイッチ */}
          <div className="pt-2 flex items-center justify-between gap-8">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-[#F4F4F6]">{t.overlay.showBorderLabel}</div>
              <div className="text-xs text-[#8E8E96]">{t.overlay.showBorderHint}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label={t.overlay.showBorderLabel}
              aria-checked={overlay.showBorder}
              onClick={() => updateOverlay({ showBorder: !overlay.showBorder })}
              className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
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

        {/* 6. 表示タイルの個別 ON/OFF トグル（6種） */}
        <div className="py-5 space-y-3">
          <div className="text-sm font-medium text-[#F4F4F6]">{t.overlay.visibleTilesTitle}</div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            {OVERLAY_TILE_IDS.map((tileId) => {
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

        {/* 7. インタラクティブ配置エディター（カスタム枠＋3つの自動配置ボタン） */}
        <div className="py-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-medium text-[#F4F4F6]">
                {t.overlay.layoutEditorTitle}
              </div>
              <div className="text-xs text-[#8E8E96]">{t.overlay.layoutEditorHint}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs shrink-0">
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

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8E8E96]">
            <span>
              {t.overlay.frameSizeLabel}: {overlay.frameWidth} × {overlay.frameHeight} px
            </span>
            <span>
              {Math.round(overlay.scale * 100)}% ({Math.round(overlay.frameWidth * overlay.scale)}{' '}
              × {Math.round(overlay.frameHeight * overlay.scale)} px)
            </span>
          </div>

          {/* Live scaled interactive preview stage */}
          <div className="overlay-editor-stage border border-white/10 p-6 min-h-[210px] overflow-x-auto subtle-scrollbar flex items-center justify-center">
            {enabledCount === 0 ? (
              <p className="text-xs text-[#8E8E96] font-mono">{t.overlay.emptyTilesHint}</p>
            ) : (
              <div className="relative inline-block shrink-0">
                <DesktopOverlay
                  overlay={overlay}
                  telemetry={telemetry}
                  settings={settings}
                  profile={profile}
                  activeProfileId={activeProfileId}
                  editorMode
                  draggingTileId={draggingTileId}
                  onTilePointerDown={handleTilePointerDown}
                />

                {/* Subtle bottom-right frame resize handle */}
                <button
                  type="button"
                  aria-label={t.overlay.resizeHandleAria}
                  onPointerDown={handleFrameResizePointerDown}
                  className="absolute -bottom-2 -right-2 w-4 h-4 flex items-center justify-center cursor-nwse-resize text-white/40 hover:text-[#FF5500] transition-colors focus-visible:outline-none"
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M9 1L1 9M9 5L5 9"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
