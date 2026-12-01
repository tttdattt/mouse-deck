import React, { useCallback, useEffect, useState } from 'react';
import {
  DeviceSettings,
  MouseHubState,
  MouseTelemetry,
  ProfileConfig,
  ProfileId,
} from '../types/mouse';
import {
  applyPerformanceInterlock,
  isTauriRuntime,
  listenTauriEvent,
  mouseApi,
  WIRED_POLLING_RATES,
  WIRELESS_POLLING_RATES,
} from '../services/mouseApi';
import { getEnabledTilesBounds, normalizeOverlayConfig } from '../utils/overlayLayout';
import { DesktopOverlay } from './DesktopOverlay';

const OVERLAY_VIEWPORT_MARGIN = 16;

export const OverlayWindowRoot: React.FC = () => {
  const isTauri = isTauriRuntime();
  const [hubState, setHubState] = useState<MouseHubState>(() => mouseApi.loadState());
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const handleResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Hydrate & listen to live state updates (Tauri IPC events or browser localStorage sync)
  useEffect(() => {
    if (!isTauri) {
      const handleStorage = () => {
        setHubState(mouseApi.loadState());
      };
      window.addEventListener('storage', handleStorage);
      return () => window.removeEventListener('storage', handleStorage);
    }

    let cancelled = false;
    const unlisteners: Array<() => void> = [];

    const setup = async () => {
      const results = await Promise.allSettled([
        listenTauriEvent<MouseTelemetry>('telemetry-updated', (telemetry) => {
          if (cancelled) return;
          setHubState((prev) => ({ ...prev, telemetry }));
        }),
        listenTauriEvent<ProfileConfig>('profile-updated', (profile) => {
          if (cancelled || !profile || !profile.id) return;
          setHubState((prev) => ({
            ...prev,
            activeProfileId: profile.id,
            profiles: { ...prev.profiles, [profile.id]: profile },
          }));
        }),
        listenTauriEvent<{ profileId: ProfileId; activeStageIndex: number }>(
          'active-dpi-changed',
          ({ profileId, activeStageIndex }) => {
            if (cancelled) return;
            setHubState((prev) => {
              const target = prev.profiles[profileId];
              if (!target) return { ...prev, activeProfileId: profileId };
              return {
                ...prev,
                activeProfileId: profileId,
                profiles: {
                  ...prev.profiles,
                  [profileId]: { ...target, activeStageIndex },
                },
              };
            });
          }
        ),
        listenTauriEvent<DeviceSettings>('settings-updated', (settings) => {
          if (cancelled) return;
          setHubState((prev) => ({ ...prev, settings }));
        }),
      ]);

      for (const res of results) {
        if (res.status === 'fulfilled') {
          if (cancelled) {
            try {
              res.value();
            } catch {
              // ignore
            }
          } else {
            unlisteners.push(res.value);
          }
        }
      }

      if (cancelled) return;
      try {
        const fresh = await mouseApi.fetchHubState();
        if (!cancelled) {
          setHubState(fresh);
        }
      } catch {
        // Wait for live Tauri events
      }
    };

    void setup();

    return () => {
      cancelled = true;
      for (const unlisten of unlisteners) {
        try {
          unlisten();
        } catch {
          // ignore
        }
      }
    };
  }, [isTauri]);

  const commitProfileUpdate = useCallback(
    (updater: (prev: ProfileConfig) => ProfileConfig) => {
      setHubState((prev) => {
        const pid = prev.activeProfileId;
        const nextProfile = updater(prev.profiles[pid]);
        const nextState: MouseHubState = {
          ...prev,
          profiles: {
            ...prev.profiles,
            [pid]: nextProfile,
          },
        };
        if (isTauri) {
          void mouseApi.syncProfileToDevice(nextProfile).catch(() => {});
        } else {
          mouseApi.saveState(nextState);
        }
        return nextState;
      });
    },
    [isTauri]
  );

  const handleCycleDpi = useCallback(() => {
    commitProfileUpdate((prev) => ({
      ...prev,
      activeStageIndex: (prev.activeStageIndex + 1) % Math.max(1, prev.stageCount),
    }));
  }, [commitProfileUpdate]);

  const handleCyclePolling = useCallback(() => {
    setHubState((prev) => {
      const pid = prev.activeProfileId;
      const curr = prev.profiles[pid];
      const isWireless = prev.telemetry.connectionMode === '2.4GHz';
      const isX11 =
        /x11/i.test(prev.telemetry.deviceName || '') ||
        prev.telemetry.deviceKind === 'attack-shark-x11';
      const rates = isWireless && !isX11 ? WIRELESS_POLLING_RATES : WIRED_POLLING_RATES;
      const currentRate = isWireless
        ? curr.performance.pollingRateWireless
        : curr.performance.pollingRateWired;
      const idx = rates.indexOf(currentRate as never);
      const nextRate = rates[(idx + 1) % rates.length];
      const nextProfile: ProfileConfig = {
        ...curr,
        performance: applyPerformanceInterlock(
          curr.performance,
          isWireless
            ? { pollingRateWireless: nextRate as ProfileConfig['performance']['pollingRateWireless'] }
            : { pollingRateWired: nextRate as ProfileConfig['performance']['pollingRateWired'] }
        ),
      };
      const nextState: MouseHubState = {
        ...prev,
        profiles: {
          ...prev.profiles,
          [pid]: nextProfile,
        },
      };
      if (isTauri) {
        void mouseApi.syncProfileToDevice(nextProfile).catch(() => {});
      } else {
        mouseApi.saveState(nextState);
      }
      return nextState;
    });
  }, [isTauri]);

  const handleCycleMode = useCallback(() => {
    commitProfileUpdate((prev) => {
      const isHyper = prev.performance.hyperMode;
      const is20k = prev.performance.fps20k;
      const nextPatch = !isHyper
        ? { hyperMode: true, fps20k: false }
        : !is20k
          ? { hyperMode: true, fps20k: true }
          : { hyperMode: false, fps20k: false };
      return {
        ...prev,
        performance: applyPerformanceInterlock(prev.performance, nextPatch),
      };
    });
  }, [commitProfileUpdate]);

  const handleCycleProfile = useCallback(() => {
    setHubState((prev) => {
      const nextPid: ProfileId =
        prev.activeProfileId === 1 ? 2 : prev.activeProfileId === 2 ? 3 : 1;
      const nextState: MouseHubState = {
        ...prev,
        activeProfileId: nextPid,
      };
      const targetProfile = nextState.profiles[nextPid];
      if (isTauri) {
        void mouseApi.syncProfileToDevice(targetProfile).catch(() => {});
      } else {
        mouseApi.saveState(nextState);
      }
      return nextState;
    });
  }, [isTauri]);

  const overlay = normalizeOverlayConfig(hubState.settings.overlay);
  const activeProfile = hubState.profiles[hubState.activeProfileId];

  const tightBounds = getEnabledTilesBounds(overlay.tiles);
  const scaledW = Math.round(tightBounds.width * overlay.scale);
  const scaledH = Math.round(tightBounds.height * overlay.scale);
  // Use comfortable edge padding only when viewport is larger than a tight Tauri overlay window
  const hasMarginRoom = viewport.w > scaledW + 64 && viewport.h > scaledH + 64;
  const edgeOffset = hasMarginRoom ? OVERLAY_VIEWPORT_MARGIN : 0;

  const anchorPositionStyle: React.CSSProperties = (() => {
    switch (overlay.anchor) {
      case 'top-left':
        return { top: `${edgeOffset}px`, left: `${edgeOffset}px` };
      case 'top-right':
        return { top: `${edgeOffset}px`, right: `${edgeOffset}px` };
      case 'bottom-left':
        return { bottom: `${edgeOffset}px`, left: `${edgeOffset}px` };
      case 'bottom-right':
        return { bottom: `${edgeOffset}px`, right: `${edgeOffset}px` };
      case 'custom':
      default: {
        const px = Math.min(100, Math.max(0, overlay.posX));
        const py = Math.min(100, Math.max(0, overlay.posY));
        return {
          left: `${px}%`,
          top: `${py}%`,
          transform: `translate(${-px}%, ${-py}%)`,
        };
      }
    }
  })();

  return (
    <div className="fixed inset-0 bg-transparent overflow-hidden pointer-events-none">
      <div
        data-testid="overlay-window-anchor"
        className="fixed pointer-events-none"
        style={anchorPositionStyle}
      >
        <DesktopOverlay
          overlay={overlay}
          telemetry={hubState.telemetry}
          settings={hubState.settings}
          profile={activeProfile}
          activeProfileId={hubState.activeProfileId}
          onCycleDpi={handleCycleDpi}
          onCyclePolling={handleCyclePolling}
          onCycleMode={handleCycleMode}
          onCycleProfile={handleCycleProfile}
        />
      </div>
    </div>
  );
};
