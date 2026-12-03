import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  resolveDeviceSpec,
} from '../services/mouseApi';
import { normalizeOverlayConfig } from '../utils/overlayLayout';
import { DesktopOverlay } from './DesktopOverlay';

const HYDRATION_RETRY_MS = 1500;

export const OverlayWindowRoot: React.FC = () => {
  const isTauri = isTauriRuntime();
  const [hubState, setHubState] = useState<MouseHubState>(() => mouseApi.loadState());
  const [hydrated, setHydrated] = useState<boolean>(() => !isTauri);
  const hydratedRef = useRef<boolean>(!isTauri);
  hydratedRef.current = hydrated;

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
    let retryTimer: number | null = null;
    const unlisteners: Array<() => void> = [];

    const hydrateOnce = async () => {
      if (cancelled) return;
      try {
        const fresh = await mouseApi.fetchHubState();
        if (cancelled) return;
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }
        setHubState(fresh);
        hydratedRef.current = true;
        setHydrated(true);
      } catch {
        if (!cancelled && !hydratedRef.current) {
          if (retryTimer !== null) {
            window.clearTimeout(retryTimer);
          }
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            void hydrateOnce();
          }, HYDRATION_RETRY_MS);
        }
      }
    };

    const setup = async () => {
      const results = await Promise.allSettled([
        listenTauriEvent<MouseTelemetry>('telemetry-updated', (telemetry) => {
          if (cancelled) return;
          setHubState((prev) => ({ ...prev, telemetry }));
          if (!hydratedRef.current) {
            void hydrateOnce();
          }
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
      await hydrateOnce();
    };

    void setup();

    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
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
      const spec = resolveDeviceSpec(prev.telemetry, prev.deviceSpec);
      const isWireless = prev.telemetry.connectionMode === '2.4GHz';
      const rates = isWireless ? spec.wirelessPollingRates : spec.wiredPollingRates;
      if (!rates || rates.length === 0) return prev;
      const currentRate = isWireless
        ? curr.performance.pollingRateWireless
        : curr.performance.pollingRateWired;
      const idx = rates.indexOf(currentRate);
      const nextRate = rates[(idx + 1) % rates.length];
      const nextProfile: ProfileConfig = {
        ...curr,
        performance: applyPerformanceInterlock(
          curr.performance,
          isWireless
            ? { pollingRateWireless: nextRate }
            : { pollingRateWired: nextRate },
          spec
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
    setHubState((prev) => {
      const spec = resolveDeviceSpec(prev.telemetry, prev.deviceSpec);
      if (!spec.supportsHyperMode) {
        return prev;
      }
      const pid = prev.activeProfileId;
      const curr = prev.profiles[pid];
      const isHyper = curr.performance.hyperMode;
      const is20k = curr.performance.fps20k;
      const nextPatch = !isHyper
        ? { hyperMode: true, fps20k: false }
        : spec.supports20kFps && !is20k
          ? { hyperMode: true, fps20k: true }
          : { hyperMode: false, fps20k: false };
      const nextProfile: ProfileConfig = {
        ...curr,
        performance: applyPerformanceInterlock(curr.performance, nextPatch, spec),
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

  const handleCycleProfile = useCallback(() => {
    setHubState((prev) => {
      const spec = resolveDeviceSpec(prev.telemetry, prev.deviceSpec);
      const maxProfiles = Math.min(3, Math.max(1, spec.profileCount ?? 3));
      if (maxProfiles <= 1) return prev;
      const nextPid = (
        prev.activeProfileId >= maxProfiles ? 1 : prev.activeProfileId + 1
      ) as ProfileId;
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

  // Never render mock/default overlay before Tauri hydration completes or while mouse is disconnected
  if (!hydrated) {
    return null;
  }

  const isDisconnected =
    !hubState.telemetry.dongleConnected && !hubState.telemetry.wiredConnected;
  if (isDisconnected) {
    return null;
  }

  const overlay = normalizeOverlayConfig(hubState.settings.overlay);
  const activeProfile = hubState.profiles[hubState.activeProfileId];
  const deviceSpec = resolveDeviceSpec(hubState.telemetry, hubState.deviceSpec);

  const anchorPositionStyle: React.CSSProperties = (() => {
    switch (overlay.anchor) {
      case 'top-left':
        return { top: '0px', left: '0px' };
      case 'top-right':
        return { top: '0px', right: '0px' };
      case 'bottom-left':
        return { bottom: '0px', left: '0px' };
      case 'bottom-right':
        return { bottom: '0px', right: '0px' };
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
          deviceSpec={deviceSpec}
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
