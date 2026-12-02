import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  DeviceSettings,
  MouseTelemetry,
  OverlayConfig,
  OverlayTileId,
  OverlayTileLayout,
  ProfileConfig,
  ProfileId,
} from '../types/mouse';
import { getPollingRatesForConnection, mouseApi } from '../services/mouseApi';
import { formatChargeMinutes, formatRemainingHours } from '../utils/formatTime';
import {
  classifyLiveOverlayLayout,
  getEffectiveOverlayCoords,
  getEnabledTilesBounds,
  OVERLAY_TILE_GAP_X,
  OVERLAY_TILE_GAP_Y,
  OVERLAY_TILE_HEIGHT,
  OVERLAY_TILE_WIDTH,
  resolveOverlayPopoverDirection,
} from '../utils/overlayLayout';
import { useI18n } from '../i18n';

export interface DesktopOverlayProps {
  overlay: OverlayConfig;
  telemetry: MouseTelemetry;
  settings: DeviceSettings;
  profile: ProfileConfig;
  activeProfileId: ProfileId;
  onCycleDpi?: () => void;
  onCyclePolling?: () => void;
  onCycleMode?: () => void;
  onCycleProfile?: () => void;
  /** Used inside SettingsView's interactive custom layout editor */
  editorMode?: boolean;
  draggingTileId?: OverlayTileId | null;
  onTilePointerDown?: (tileId: OverlayTileId, e: React.PointerEvent<HTMLDivElement>) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const DesktopOverlay: React.FC<DesktopOverlayProps> = ({
  overlay,
  telemetry,
  settings,
  profile,
  activeProfileId,
  onCycleDpi,
  onCyclePolling,
  onCycleMode,
  onCycleProfile,
  editorMode = false,
  draggingTileId = null,
  onTilePointerDown,
}) => {
  const { lang, t } = useI18n();
  const [batteryHovered, setBatteryHovered] = useState(false);
  const isInteractive = !editorMode && !overlay.locked;

  const innerFrameRef = useRef<HTMLDivElement | null>(null);
  const batteryTileRef = useRef<HTMLDivElement | null>(null);
  const [liveFrameSize, setLiveFrameSize] = useState<{ width: number; height: number } | null>(
    null
  );
  const [liveBatBox, setLiveBatBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!isInteractive) {
      setBatteryHovered(false);
      return;
    }
    void mouseApi.setOverlayBatteryHover(batteryHovered);
  }, [isInteractive, batteryHovered]);

  useEffect(() => {
    if (!isInteractive) return;
    return () => {
      void mouseApi.setOverlayBatteryHover(false);
    };
  }, [isInteractive]);

  const isFiniteNum = (v: number | null | undefined): v is number =>
    typeof v === 'number' && Number.isFinite(v);

  const isOffline = !telemetry.dongleConnected && !telemetry.wiredConnected;
  const isSleep =
    !isOffline &&
    typeof telemetry.sensorPowerState === 'string' &&
    telemetry.sensorPowerState.trim().toUpperCase() === 'SLEEP';

  const safeStageIdx = Math.min(
    Math.max(0, profile.activeStageIndex),
    Math.max(0, profile.stageCount - 1)
  );
  const activeStage = profile.stages[safeStageIdx] || profile.stages[0];
  const { active: activePolling } = getPollingRatesForConnection(
    telemetry.connectionMode,
    profile.performance
  );

  const currentModeText = profile.performance.hyperMode
    ? profile.performance.fps20k
      ? t.overlay.hud.mode20k
      : t.overlay.hud.modeHyper
    : t.overlay.hud.modeOff;

  const isChargeMode =
    telemetry.isCharging || (telemetry.wiredConnected && telemetry.chargeStatus === 'Done');

  const remainingRuntimeText = isFiniteNum(telemetry.remainingHours)
    ? formatRemainingHours(telemetry.remainingHours, { spaced: true, lang })
    : t.common.measuring;

  let chargeEtaText = t.common.measuringEllipsis;
  if (telemetry.chargeStatus === 'Done') {
    chargeEtaText = t.battery.chargeDone;
  } else if (telemetry.chargeStatus === 'Finishing' && telemetry.estimatedChargeMinutes === 0) {
    chargeEtaText = t.battery.chargeFinishingSoon;
  } else if (
    telemetry.chargeStatus === 'Paused' &&
    telemetry.chargePauseReason === 'NotCharging'
  ) {
    chargeEtaText = t.battery.chargePaused;
  } else if (isFiniteNum(telemetry.estimatedChargeMinutes)) {
    chargeEtaText = formatChargeMinutes(telemetry.estimatedChargeMinutes, lang);
  }

  const targetPct = Math.min(99, Math.max(50, Math.round(settings.chargeTargetPct ?? 80)));
  let chargeTargetText: string | null = null;
  if (isChargeMode && settings.chargeTargetEnabled) {
    if (telemetry.estimatedChargeMinutesToTarget === 0) {
      chargeTargetText = t.battery.chargeTargetReached(targetPct);
    } else if (isFiniteNum(telemetry.estimatedChargeMinutesToTarget)) {
      chargeTargetText = t.battery.chargeTargetUntil(
        targetPct,
        formatChargeMinutes(telemetry.estimatedChargeMinutesToTarget, lang)
      );
    }
  }

  const enabledTiles = overlay.tiles.filter((tile) => tile.enabled);
  const tightBounds = getEnabledTilesBounds(overlay.tiles);
  const liveLayout = useMemo(
    () => (editorMode ? null : classifyLiveOverlayLayout(overlay.tiles)),
    [editorMode, overlay.tiles]
  );

  const showBackground = overlay.showBackground !== false;
  const showFrameBox = showBackground || overlay.showBorder;
  const effectiveCoords = getEffectiveOverlayCoords(overlay.anchor, overlay.posX, overlay.posY);

  // Measure tight unscaled live container & BAT tile box synchronously before paint
  useLayoutEffect(() => {
    if (editorMode || enabledTiles.length === 0) return;

    const measure = () => {
      const frameEl = innerFrameRef.current;
      if (frameEl) {
        const nextW = Math.ceil(frameEl.offsetWidth);
        const nextH = Math.ceil(frameEl.offsetHeight);
        if (nextW > 0 && nextH > 0) {
          setLiveFrameSize((prev) =>
            prev && prev.width === nextW && prev.height === nextH
              ? prev
              : { width: nextW, height: nextH }
          );
        }
      }

      const batEl = batteryTileRef.current;
      if (batEl) {
        const nextBat = {
          left: batEl.offsetLeft,
          top: batEl.offsetTop,
          width: batEl.offsetWidth,
          height: batEl.offsetHeight,
        };
        setLiveBatBox((prev) =>
          prev &&
          prev.left === nextBat.left &&
          prev.top === nextBat.top &&
          prev.width === nextBat.width &&
          prev.height === nextBat.height
            ? prev
            : nextBat
        );
      } else {
        setLiveBatBox((prev) => (prev === null ? prev : null));
      }
    };

    measure();

    const frameEl = innerFrameRef.current;
    if (!frameEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(frameEl);
    return () => ro.disconnect();
  }, [
    editorMode,
    enabledTiles.length,
    liveLayout,
    showFrameBox,
    overlay.anchor,
    overlay.posX,
    overlay.posY,
    lang,
    isOffline,
    isSleep,
    telemetry.batteryPercent,
    telemetry.isCharging,
    telemetry.connectionMode,
    activeStage?.x,
    activeStage?.y,
    profile.xyIndependent,
    activePolling,
    currentModeText,
    activeProfileId,
  ]);

  if (!editorMode && enabledTiles.length === 0) {
    return null;
  }

  const baseWidth = editorMode
    ? overlay.frameWidth
    : (liveFrameSize?.width ?? tightBounds.width);
  const baseHeight = editorMode
    ? overlay.frameHeight
    : (liveFrameSize?.height ?? tightBounds.height);
  const offsetX = editorMode ? 0 : tightBounds.minX;
  const offsetY = editorMode ? 0 : tightBounds.minY;

  const scaledWidth = Math.round(baseWidth * overlay.scale);
  const scaledHeight = Math.round(baseHeight * overlay.scale);

  const { direction: popoverDir, align: popoverAlign } = resolveOverlayPopoverDirection(
    overlay.anchor,
    overlay.posX,
    overlay.posY
  );

  const getTileDisplayValue = (id: OverlayTileId): string => {
    switch (id) {
      case 'battery':
        if (isOffline) return t.overlay.hud.offline;
        if (isSleep) return t.overlay.hud.sleep;
        return isFiniteNum(telemetry.batteryPercent)
          ? `${Math.round(telemetry.batteryPercent)}%`
          : '--%';
      case 'dpi':
        if (isOffline) return t.overlay.hud.offline;
        if (isSleep) return t.overlay.hud.sleep;
        if (!activeStage) return '--';
        return profile.xyIndependent && activeStage.x !== activeStage.y
          ? `${activeStage.x}/${activeStage.y}`
          : String(activeStage.x);
      case 'polling':
        if (isOffline) return t.overlay.hud.offline;
        if (isSleep) return t.overlay.hud.sleep;
        return `${activePolling}Hz`;
      case 'mode':
        if (isOffline) return t.overlay.hud.offline;
        if (isSleep) return t.overlay.hud.sleep;
        return currentModeText;
      case 'profile':
        if (isOffline) return t.overlay.hud.offline;
        return `P${activeProfileId}`;
      case 'connection':
        if (isOffline) return t.overlay.hud.offline;
        if (isSleep) return t.overlay.hud.sleep;
        return telemetry.connectionMode === 'Wired'
          ? t.overlay.hud.wired
          : t.overlay.hud.wireless;
    }
  };

  const getTileAction = (id: OverlayTileId): { onClick?: () => void; title?: string } => {
    if (!isInteractive) return {};
    switch (id) {
      case 'dpi':
        return { onClick: onCycleDpi, title: t.overlay.hud.cycleDpiTitle };
      case 'polling':
        return { onClick: onCyclePolling, title: t.overlay.hud.cyclePollingTitle };
      case 'mode':
        return { onClick: onCycleMode, title: t.overlay.hud.cycleModeTitle };
      case 'profile':
        return { onClick: onCycleProfile, title: t.overlay.hud.cycleProfileTitle };
      default:
        return {};
    }
  };

  const batteryTile = enabledTiles.find((tile) => tile.id === 'battery');
  const batBaseLeft = !editorMode && liveBatBox ? liveBatBox.left : batteryTile ? batteryTile.x - offsetX : 0;
  const batBaseTop = !editorMode && liveBatBox ? liveBatBox.top : batteryTile ? batteryTile.y - offsetY : 0;
  const batBaseWidth = !editorMode && liveBatBox ? liveBatBox.width : OVERLAY_TILE_WIDTH;
  const batBaseHeight = !editorMode && liveBatBox ? liveBatBox.height : OVERLAY_TILE_HEIGHT;

  const batLeft = Math.round(batBaseLeft * overlay.scale);
  const batTop = Math.round(batBaseTop * overlay.scale);
  const batRight = batLeft + Math.round(batBaseWidth * overlay.scale);
  const batBottom = batTop + Math.round(batBaseHeight * overlay.scale);

  const POPOVER_SAFE_WIDTH = 240;
  const POPOVER_SAFE_HEIGHT = chargeTargetText ? 68 : 46;

  const popoverPositionStyle: React.CSSProperties = (() => {
    if (popoverDir === 'top' || popoverDir === 'bottom') {
      const verticalEdge =
        popoverDir === 'top'
          ? { bottom: 'calc(100% + 8px)' }
          : { top: 'calc(100% + 8px)' };
      const verticalOrigin = popoverDir === 'top' ? 'bottom' : 'top';

      let horizontalStyle: Pick<React.CSSProperties, 'left' | 'right'>;
      let horizontalOrigin: 'left' | 'right';

      if (batLeft + POPOVER_SAFE_WIDTH <= scaledWidth) {
        horizontalStyle = { left: `${Math.max(0, batLeft)}px` };
        horizontalOrigin = 'left';
      } else if (batRight >= POPOVER_SAFE_WIDTH) {
        horizontalStyle = { right: `${Math.max(0, scaledWidth - batRight)}px` };
        horizontalOrigin = 'right';
      } else if (popoverAlign === 'end') {
        horizontalStyle = { right: '0px' };
        horizontalOrigin = 'right';
      } else {
        horizontalStyle = { left: `${Math.max(0, batLeft)}px` };
        horizontalOrigin = 'left';
      }

      return {
        ...verticalEdge,
        ...horizontalStyle,
        transformOrigin: `${verticalOrigin} ${horizontalOrigin}`,
      };
    }

    const horizontalEdge =
      popoverDir === 'left'
        ? { right: 'calc(100% + 8px)' }
        : { left: 'calc(100% + 8px)' };
    const horizontalOrigin = popoverDir === 'left' ? 'right' : 'left';

    let verticalStyle: Pick<React.CSSProperties, 'top' | 'bottom'>;
    let verticalOrigin: 'top' | 'bottom';

    if (batTop + POPOVER_SAFE_HEIGHT <= scaledHeight) {
      verticalStyle = { top: `${Math.max(0, batTop)}px` };
      verticalOrigin = 'top';
    } else if (batBottom >= POPOVER_SAFE_HEIGHT) {
      verticalStyle = { bottom: `${Math.max(0, scaledHeight - batBottom)}px` };
      verticalOrigin = 'bottom';
    } else if (popoverAlign === 'end') {
      verticalStyle = { bottom: '0px' };
      verticalOrigin = 'bottom';
    } else {
      verticalStyle = { top: `${Math.max(0, batTop)}px` };
      verticalOrigin = 'top';
    }

    return {
      ...horizontalEdge,
      ...verticalStyle,
      transformOrigin: `${verticalOrigin} ${horizontalOrigin}`,
    };
  })();

  const popoverMotionOffset =
    popoverDir === 'top'
      ? { y: 4, x: 0 }
      : popoverDir === 'bottom'
        ? { y: -4, x: 0 }
        : popoverDir === 'left'
          ? { x: 4, y: 0 }
          : { x: -4, y: 0 };

  const borderStyleValue = overlay.showBorder
    ? `1px solid ${overlay.textColor}`
    : editorMode
      ? '1px solid transparent'
      : 'none';

  const tileBgColor = showBackground ? overlay.bgColor : 'transparent';
  const hoverCardBgColor = showBackground ? overlay.bgColor : 'rgba(14, 14, 17, 0.86)';
  const hoverCardBorder = overlay.showBorder
    ? `1px solid ${overlay.textColor}`
    : showBackground
      ? '1px solid transparent'
      : '1px solid rgba(255, 255, 255, 0.14)';

  const tilePaddingClass = editorMode ? 'px-2.5' : showFrameBox ? 'px-1.5' : 'px-0.5';

  const renderTileElement = (
    tile: OverlayTileLayout,
    layoutStyle: React.CSSProperties,
    positionClass: string
  ) => {
    const label = t.overlay.hud.tileLabels[tile.id];
    const value = getTileDisplayValue(tile.id);
    const action = getTileAction(tile.id);
    const isClickable = Boolean(action.onClick);
    const isBatteryTile = tile.id === 'battery';
    const isDragging = editorMode && draggingTileId === tile.id;

    const tileBoxStyle: React.CSSProperties = {
      ...layoutStyle,
      height: `${OVERLAY_TILE_HEIGHT}px`,
      backgroundColor: tileBgColor,
      color: overlay.textColor,
      border: borderStyleValue,
    };

    const tileContent = (
      <div
        className={`w-full h-full ${tilePaddingClass} flex items-center justify-center gap-2 min-w-0`}
      >
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          {tile.id === 'dpi' && activeStage && (
            <span
              aria-hidden="true"
              className="w-[3px] h-3.5 shrink-0"
              style={{ backgroundColor: activeStage.color }}
            />
          )}
          <span className="text-[10px] font-mono tracking-wider opacity-65 whitespace-nowrap">
            {label}
          </span>
        </div>

        <div className="flex items-center gap-1 min-w-0 shrink-0">
          {isBatteryTile && !isOffline && !isSleep && telemetry.isCharging && (
            <svg
              width="10"
              height="10"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
              className="shrink-0 opacity-90"
            >
              <path d="M9.5 1L3 9h4.5L6.5 15 13 7H8.5L9.5 1z" />
            </svg>
          )}
          <span className="font-mono tabular-nums text-xs font-medium tracking-tight whitespace-nowrap">
            {value}
          </span>
        </div>
      </div>
    );

    if (editorMode) {
      const editorTileInnerPadding = showFrameBox ? 'px-1.5 py-1' : 'px-1.5 py-0.5';
      return (
        <div
          key={tile.id}
          style={{
            ...layoutStyle,
            height: `${OVERLAY_TILE_HEIGHT}px`,
          }}
          className={`${positionClass} flex items-center justify-center pointer-events-none ${
            isDragging ? 'z-20' : 'z-10'
          }`}
        >
          <div
            data-overlay-tile={tile.id}
            onPointerDown={(e) => onTilePointerDown?.(tile.id, e)}
            style={{
              backgroundColor: tileBgColor,
              color: overlay.textColor,
              border: overlay.showBorder ? `1px solid ${overlay.textColor}` : 'none',
            }}
            className={`inline-flex items-center justify-center gap-1.5 ${editorTileInnerPadding} max-w-full pointer-events-auto touch-none select-none transition-shadow duration-150 ${
              isDragging
                ? 'cursor-grabbing ring-1 ring-[#FF5500]'
                : 'cursor-grab hover:ring-1 hover:ring-[#FF5500]/75'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0 shrink-0">
              {tile.id === 'dpi' && activeStage && (
                <span
                  aria-hidden="true"
                  className="w-[3px] h-3.5 shrink-0"
                  style={{ backgroundColor: activeStage.color }}
                />
              )}
              <span className="text-[10px] font-mono tracking-wider opacity-65 whitespace-nowrap">
                {label}
              </span>
            </div>

            <div className="flex items-center gap-1 min-w-0 shrink-0">
              {isBatteryTile && !isOffline && !isSleep && telemetry.isCharging && (
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  aria-hidden="true"
                  className="shrink-0 opacity-90"
                >
                  <path d="M9.5 1L3 9h4.5L6.5 15 13 7H8.5L9.5 1z" />
                </svg>
              )}
              <span className="font-mono tabular-nums text-xs font-medium tracking-tight whitespace-nowrap">
                {value}
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (isClickable) {
      return (
        <button
          key={tile.id}
          type="button"
          data-overlay-tile={tile.id}
          onClick={action.onClick}
          title={action.title}
          style={tileBoxStyle}
          className={`${positionClass} pointer-events-auto text-left cursor-pointer transition-[transform,filter] duration-150 ease-out hover:brightness-115 active:scale-[0.97] focus-visible:outline-1 focus-visible:outline-[#FF5500]`}
        >
          {tileContent}
        </button>
      );
    }

    return (
      <div
        key={tile.id}
        ref={isBatteryTile ? batteryTileRef : undefined}
        data-overlay-tile={tile.id}
        tabIndex={isInteractive && isBatteryTile ? 0 : undefined}
        onMouseEnter={isInteractive && isBatteryTile ? () => setBatteryHovered(true) : undefined}
        onMouseLeave={isInteractive && isBatteryTile ? () => setBatteryHovered(false) : undefined}
        onFocus={isInteractive && isBatteryTile ? () => setBatteryHovered(true) : undefined}
        onBlur={isInteractive && isBatteryTile ? () => setBatteryHovered(false) : undefined}
        style={tileBoxStyle}
        className={`${positionClass} ${
          isInteractive
            ? 'pointer-events-auto cursor-default focus-visible:outline-1 focus-visible:outline-[#FF5500]'
            : 'pointer-events-none'
        }`}
      >
        {tileContent}
      </div>
    );
  };

  const renderLiveTiles = () => {
    if (!liveLayout || liveLayout.kind === 'empty') return null;

    if (liveLayout.kind === 'row') {
      return (
        <div
          ref={innerFrameRef}
          className="relative inline-flex items-center origin-top-left pointer-events-none"
          style={{
            gap: `${showFrameBox ? OVERLAY_TILE_GAP_X : 10}px`,
            transform: `scale(${overlay.scale})`,
          }}
        >
          {liveLayout.tiles.map((tile) =>
            renderTileElement(tile, { width: 'max-content' }, 'relative shrink-0')
          )}
        </div>
      );
    }

    if (liveLayout.kind === 'column') {
      const alignClass = showFrameBox
        ? 'items-stretch'
        : effectiveCoords.x >= 55
          ? 'items-end'
          : 'items-start';
      return (
        <div
          ref={innerFrameRef}
          className={`relative inline-flex flex-col ${alignClass} origin-top-left pointer-events-none`}
          style={{
            gap: `${OVERLAY_TILE_GAP_Y}px`,
            transform: `scale(${overlay.scale})`,
          }}
        >
          {liveLayout.tiles.map((tile) =>
            renderTileElement(
              tile,
              { width: showFrameBox ? '100%' : 'max-content' },
              'relative shrink-0'
            )
          )}
        </div>
      );
    }

    if (liveLayout.kind === 'grid') {
      return (
        <div
          ref={innerFrameRef}
          className="relative inline-grid origin-top-left pointer-events-none"
          style={{
            gridTemplateColumns: `repeat(${liveLayout.cols}, max-content)`,
            columnGap: `${showFrameBox ? OVERLAY_TILE_GAP_X : 10}px`,
            rowGap: `${OVERLAY_TILE_GAP_Y}px`,
            justifyItems: showFrameBox
              ? 'stretch'
              : effectiveCoords.x >= 55
                ? 'end'
                : 'start',
            transform: `scale(${overlay.scale})`,
          }}
        >
          {liveLayout.cells.map(({ tile, row, col }) =>
            renderTileElement(
              tile,
              {
                gridColumn: col,
                gridRow: row,
                width: showFrameBox ? '100%' : 'max-content',
              },
              'relative shrink-0'
            )
          )}
        </div>
      );
    }

    // Freeform fallback (intentionally overlapping custom positions)
    return (
      <div
        ref={innerFrameRef}
        className="relative origin-top-left pointer-events-none"
        style={{
          width: `${liveLayout.width}px`,
          height: `${liveLayout.height}px`,
          transform: `scale(${overlay.scale})`,
        }}
      >
        {liveLayout.tiles.map(({ tile, x, y }) =>
          renderTileElement(
            tile,
            {
              left: `${x}px`,
              top: `${y}px`,
              width: 'max-content',
            },
            'absolute'
          )
        )}
      </div>
    );
  };

  const rootSizeStyle: React.CSSProperties =
    editorMode || liveFrameSize
      ? {
          width: `${scaledWidth}px`,
          height: `${scaledHeight}px`,
          opacity: overlay.opacity,
        }
      : {
          opacity: overlay.opacity,
        };

  return (
    <div
      data-testid="desktop-overlay-root"
      data-popover-direction={popoverDir}
      data-tight-bounds={editorMode ? undefined : `${baseWidth}x${baseHeight}`}
      className="relative select-none pointer-events-none"
      style={rootSizeStyle}
    >
      {editorMode ? (
        /* Editor mode preserves exact frameWidth × frameHeight & fixed 128×32 drag tiles */
        <div
          className="relative origin-top-left pointer-events-none border border-dashed border-white/25"
          style={{
            width: `${overlay.frameWidth}px`,
            height: `${overlay.frameHeight}px`,
            transform: `scale(${overlay.scale})`,
          }}
        >
          {enabledTiles.map((tile: OverlayTileLayout) =>
            renderTileElement(
              tile,
              {
                left: `${tile.x - offsetX}px`,
                top: `${tile.y - offsetY}px`,
                width: `${OVERLAY_TILE_WIDTH}px`,
              },
              'absolute'
            )
          )}
        </div>
      ) : (
        renderLiveTiles()
      )}

      {/* Battery hover detail card (only in live unlocked mode when hovering Battery tile) */}
      <AnimatePresence>
        {isInteractive && batteryHovered && (
          <motion.div
            key="overlay-battery-detail-card"
            data-testid="overlay-battery-detail"
            data-direction={popoverDir}
            onMouseEnter={() => setBatteryHovered(true)}
            onMouseLeave={() => setBatteryHovered(false)}
            initial={{ opacity: 0, scale: 0.96, ...popoverMotionOffset }}
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, ...popoverMotionOffset }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            style={{
              ...popoverPositionStyle,
              backgroundColor: hoverCardBgColor,
              color: overlay.textColor,
              border: hoverCardBorder,
            }}
            className="absolute z-30 w-max min-w-[228px] px-3.5 py-2.5 pointer-events-auto space-y-2"
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[11px] opacity-70 whitespace-nowrap shrink-0">
                {isChargeMode
                  ? t.overlay.hud.hoverDetailCharge
                  : t.overlay.hud.hoverDetailRuntime}
              </span>
              <span className="font-mono tabular-nums text-xs font-medium whitespace-nowrap shrink-0">
                {isOffline
                  ? t.overlay.hud.offline
                  : isChargeMode
                    ? chargeEtaText
                    : remainingRuntimeText}
              </span>
            </div>

            {!isOffline && chargeTargetText && (
              <div className="text-[10px] font-mono tabular-nums opacity-70 text-right whitespace-nowrap">
                {chargeTargetText}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
