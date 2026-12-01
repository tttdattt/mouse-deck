import React, { useEffect, useState } from 'react';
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
  getEnabledTilesBounds,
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

  if (!editorMode && enabledTiles.length === 0) {
    return null;
  }

  const baseWidth = editorMode ? overlay.frameWidth : tightBounds.width;
  const baseHeight = editorMode ? overlay.frameHeight : tightBounds.height;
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
  const batLeft = Math.round((batteryTile ? batteryTile.x - offsetX : 0) * overlay.scale);
  const batTop = Math.round((batteryTile ? batteryTile.y - offsetY : 0) * overlay.scale);
  const batRight = batLeft + Math.round(OVERLAY_TILE_WIDTH * overlay.scale);
  const batBottom = batTop + Math.round(OVERLAY_TILE_HEIGHT * overlay.scale);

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
    : '1px solid transparent';

  const showBackground = overlay.showBackground !== false;
  const tileBgColor = showBackground ? overlay.bgColor : 'transparent';
  const hoverCardBgColor = showBackground ? overlay.bgColor : 'rgba(14, 14, 17, 0.86)';
  const hoverCardBorder = overlay.showBorder
    ? borderStyleValue
    : showBackground
      ? '1px solid transparent'
      : '1px solid rgba(255, 255, 255, 0.14)';

  return (
    <div
      data-testid="desktop-overlay-root"
      data-popover-direction={popoverDir}
      data-tight-bounds={editorMode ? undefined : `${baseWidth}x${baseHeight}`}
      className="relative select-none pointer-events-none"
      style={{
        width: `${scaledWidth}px`,
        height: `${scaledHeight}px`,
        opacity: overlay.opacity,
      }}
    >
      {/* Scaled base-coordinate frame (transparent empty areas remain pointer-events-none) */}
      <div
        className={`relative origin-top-left pointer-events-none ${
          editorMode ? 'border border-dashed border-white/25' : ''
        }`}
        style={{
          width: `${baseWidth}px`,
          height: `${baseHeight}px`,
          transform: `scale(${overlay.scale})`,
        }}
      >
        {enabledTiles.map((tile: OverlayTileLayout) => {
          const label = t.overlay.hud.tileLabels[tile.id];
          const value = getTileDisplayValue(tile.id);
          const action = getTileAction(tile.id);
          const isClickable = Boolean(action.onClick);
          const isBatteryTile = tile.id === 'battery';
          const isDragging = editorMode && draggingTileId === tile.id;

          const tileBoxStyle: React.CSSProperties = {
            left: `${tile.x - offsetX}px`,
            top: `${tile.y - offsetY}px`,
            width: `${OVERLAY_TILE_WIDTH}px`,
            height: `${OVERLAY_TILE_HEIGHT}px`,
            backgroundColor: tileBgColor,
            color: overlay.textColor,
            border: borderStyleValue,
          };

          const tileContent = (
            <div className="w-full h-full px-2.5 flex items-center justify-center gap-2 min-w-0">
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

              <div className="flex items-center gap-1 min-w-0">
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
                <span className="font-mono tabular-nums text-xs font-medium tracking-tight truncate">
                  {value}
                </span>
              </div>
            </div>
          );

          if (editorMode) {
            return (
              <div
                key={tile.id}
                data-overlay-tile={tile.id}
                onPointerDown={(e) => onTilePointerDown?.(tile.id, e)}
                style={tileBoxStyle}
                className={`absolute pointer-events-auto touch-none select-none transition-shadow duration-150 ${
                  isDragging
                    ? 'cursor-grabbing z-20 ring-1 ring-[#FF5500]'
                    : 'cursor-grab hover:ring-1 hover:ring-[#FF5500]/75 z-10'
                }`}
              >
                {tileContent}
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
                className="absolute pointer-events-auto text-left cursor-pointer transition-[transform,filter] duration-150 ease-out hover:brightness-115 active:scale-[0.97] focus-visible:outline-1 focus-visible:outline-[#FF5500]"
              >
                {tileContent}
              </button>
            );
          }

          return (
            <div
              key={tile.id}
              data-overlay-tile={tile.id}
              tabIndex={isInteractive && isBatteryTile ? 0 : undefined}
              onMouseEnter={isInteractive && isBatteryTile ? () => setBatteryHovered(true) : undefined}
              onMouseLeave={isInteractive && isBatteryTile ? () => setBatteryHovered(false) : undefined}
              onFocus={isInteractive && isBatteryTile ? () => setBatteryHovered(true) : undefined}
              onBlur={isInteractive && isBatteryTile ? () => setBatteryHovered(false) : undefined}
              style={tileBoxStyle}
              className={`absolute ${
                isInteractive
                  ? 'pointer-events-auto cursor-default focus-visible:outline-1 focus-visible:outline-[#FF5500]'
                  : 'pointer-events-none'
              }`}
            >
              {tileContent}
            </div>
          );
        })}
      </div>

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
