import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import {
  DeviceSettings,
  DpiStage,
  LodValue,
  MouseSpec,
  MouseTelemetry,
  PerformanceConfig,
  PollingRate,
  ProfileConfig,
  ProfileId,
  SleepTimeValue,
  WiredPollingRate,
  WirelessPollingRate,
} from '../types/mouse';
import {
  applyPerformanceInterlock,
  isWiredOnlySpec,
  resolveDeviceSpec,
  STAGE_COLOR_PRESETS,
} from '../services/mouseApi';
import { formatChargeMinutes, formatRemainingHours } from '../utils/formatTime';
import { useI18n } from '../i18n';
import { HelpTooltip } from './HelpTooltip';

interface HomeViewProps {
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  settings: DeviceSettings;
  profile: ProfileConfig;
  activeProfileId?: ProfileId;
  onSelectProfile?: (profileId: ProfileId) => void;
  onUpdateProfile: (updater: (prev: ProfileConfig) => ProfileConfig) => void;
  onNavigateBattery: () => void;
}

const PROFILE_IDS: ProfileId[] = [1, 2, 3];

const STAGE_COUNTS: Array<1 | 2 | 3 | 4 | 5 | 6> = [1, 2, 3, 4, 5, 6];
const LOD_OPTIONS: LodValue[] = ['0.7mm', '1mm', '2mm'];
const DEFAULT_PRECISE_LOD_OPTIONS: LodValue[] = [
  '0.7mm',
  '0.8mm',
  '0.9mm',
  '1.0mm',
  '1.1mm',
  '1.2mm',
  '1.3mm',
  '1.4mm',
  '1.5mm',
  '1.6mm',
  '1.7mm',
];
const SLEEP_VALUES: SleepTimeValue[] = ['10s', '30s', '1min', '5min', '10min', '30min'];
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

function parseLodMm(val: LodValue): number {
  const n = Number.parseFloat(String(val).replace(/mm$/i, ''));
  return Number.isFinite(n) ? n : 1.0;
}

function findNearestLodOption(target: LodValue, options: LodValue[]): LodValue {
  if (options.includes(target)) return target;
  const targetMm = parseLodMm(target);
  let best = options[0];
  let bestDiff = Math.abs(parseLodMm(best) - targetMm);
  for (let i = 1; i < options.length; i++) {
    const diff = Math.abs(parseLodMm(options[i]) - targetMm);
    if (diff < bestDiff) {
      best = options[i];
      bestDiff = diff;
    }
  }
  return best;
}

export const HomeView: React.FC<HomeViewProps> = ({
  telemetry,
  deviceSpec,
  settings,
  profile,
  activeProfileId,
  onSelectProfile,
  onUpdateProfile,
  onNavigateBattery,
}) => {
  const { lang, t } = useI18n();
  const [showHyperConfirm, setShowHyperConfirm] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileDropdownRef = useRef<HTMLDivElement | null>(null);
  const spec = resolveDeviceSpec(telemetry, deviceSpec);
  const profileCount = Math.min(3, Math.max(1, spec.profileCount ?? 3));
  const availableProfiles = PROFILE_IDS.slice(0, profileCount);
  const currentProfileId: ProfileId = activeProfileId ?? profile.id ?? 1;

  useEffect(() => {
    if (profileCount <= 1 && isProfileMenuOpen) {
      setIsProfileMenuOpen(false);
    }
  }, [profileCount, isProfileMenuOpen]);

  useEffect(() => {
    if (!isProfileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileMenuOpen]);
  const wiredOnly = isWiredOnlySpec(spec);
  const dpiStep = spec.dpiStep > 0 ? spec.dpiStep : 50;
  const minDpi = Math.max(1, spec.minDpi ?? 50);
  const maxDpi = Math.max(minDpi, spec.maxDpi);
  const maxDpiStages = Math.min(6, Math.max(1, spec.maxDpiStages ?? 5));
  const availableStageCounts = STAGE_COUNTS.filter((cnt) => cnt <= maxDpiStages);
  const supportsXyIndependent = spec.supportsXyIndependent ?? true;
  const lodOptions: LodValue[] =
    spec.lodOptions && spec.lodOptions.length > 0 ? spec.lodOptions : LOD_OPTIONS;
  const supportsPreciseLod = spec.supportsPreciseLod === true;
  const preciseLodOptions: LodValue[] =
    spec.preciseLodOptions && spec.preciseLodOptions.length > 0
      ? spec.preciseLodOptions
      : DEFAULT_PRECISE_LOD_OPTIONS;
  const debounceMinMs = spec.debounceMinMs ?? 0;
  const debounceMaxMs = Math.max(debounceMinMs, spec.debounceMaxMs ?? 15);
  const debounceStepMs = spec.debounceStepMs && spec.debounceStepMs > 0 ? spec.debounceStepMs : 1;
  const sleepOptions: SleepTimeValue[] =
    spec.sleepTimeOptions && spec.sleepTimeOptions.length > 0
      ? spec.sleepTimeOptions
      : SLEEP_VALUES;
  const supportsRippleControl = spec.supportsRippleControl ?? true;
  const supportsAngleSnap = spec.supportsAngleSnap ?? true;
  const supportsButtonCombinations = spec.supportsButtonCombinations === true;

  const clampDpi = (raw: number): number => {
    const safeVal = Number.isFinite(raw) ? raw : 800;
    const clamped = Math.min(maxDpi, Math.max(minDpi, safeVal));
    const snapped = Math.round((clamped - minDpi) / dpiStep) * dpiStep + minDpi;
    return Math.min(maxDpi, Math.max(minDpi, snapped));
  };

  const isFiniteNum = (v: number | null | undefined): v is number =>
    typeof v === 'number' && Number.isFinite(v);

  // --- 1. Battery Overview calculations (exact parity with BatteryView) ---
  const isChargeMode =
    telemetry.isCharging || (telemetry.wiredConnected && telemetry.chargeStatus === 'Done');

  const remainingHoursText = isFiniteNum(telemetry.remainingHours)
    ? formatRemainingHours(telemetry.remainingHours, { spaced: true, lang })
    : t.common.measuring;
  const activeContinuousText = isFiniteNum(telemetry.remainingHoursActive)
    ? formatRemainingHours(telemetry.remainingHoursActive, { spaced: true, lang })
    : '--';

  const targetPct = Math.min(99, Math.max(50, Math.round(settings.chargeTargetPct ?? 80)));
  let mainChargeText = t.common.measuringEllipsis;
  if (telemetry.chargeStatus === 'Done') {
    mainChargeText = t.battery.chargeDone;
  } else if (telemetry.chargeStatus === 'Finishing' && telemetry.estimatedChargeMinutes === 0) {
    mainChargeText = t.battery.chargeFinishingSoon;
  } else if (
    telemetry.chargeStatus === 'Paused' &&
    telemetry.chargePauseReason === 'NotCharging'
  ) {
    mainChargeText = t.battery.chargePaused;
  } else if (isFiniteNum(telemetry.estimatedChargeMinutes)) {
    mainChargeText = formatChargeMinutes(telemetry.estimatedChargeMinutes, lang);
  }

  let subChargeText: string;
  if (settings.chargeTargetEnabled) {
    if (telemetry.estimatedChargeMinutesToTarget === 0) {
      subChargeText = t.battery.chargeTargetReached(targetPct);
    } else if (isFiniteNum(telemetry.estimatedChargeMinutesToTarget)) {
      subChargeText = t.battery.chargeTargetUntil(
        targetPct,
        formatChargeMinutes(telemetry.estimatedChargeMinutesToTarget, lang)
      );
    } else {
      subChargeText = t.battery.chargeTargetUntil(targetPct, t.common.measuringEllipsis);
    }
  } else {
    subChargeText = t.battery.chargeFullSub;
  }

  const hasRawBatteryPercent = isFiniteNum(telemetry.batteryPercent);
  const displayBatteryPercentText = hasRawBatteryPercent ? `${telemetry.batteryPercent}%` : '--%';
  const rawVirtualBatteryPercent = isFiniteNum(telemetry.virtualBatteryPercent)
    ? telemetry.virtualBatteryPercent
    : hasRawBatteryPercent
      ? telemetry.batteryPercent
      : null;
  const virtualBatteryPercent =
    rawVirtualBatteryPercent === null
      ? null
      : telemetry.chargeStatus === 'Done' &&
          hasRawBatteryPercent &&
          telemetry.batteryPercent >= 100
        ? 100
        : telemetry.chargeStatus === 'Finishing'
          ? Math.min(rawVirtualBatteryPercent, 99.9)
          : rawVirtualBatteryPercent;
  const virtualBatteryPercentText = isFiniteNum(virtualBatteryPercent)
    ? `${virtualBatteryPercent.toFixed(2)}%`
    : '--%';

  // --- 2. DPI state & handlers ---
  const effectiveStageCount = Math.min(profile.stageCount, maxDpiStages);
  const effectiveXyIndependent = supportsXyIndependent && profile.xyIndependent;
  const paddedStages: DpiStage[] =
    profile.stages.length >= effectiveStageCount
      ? profile.stages
      : [
          ...profile.stages,
          ...Array.from({ length: effectiveStageCount - profile.stages.length }, (_, offset) => {
            const idx = profile.stages.length + offset;
            return {
              id: idx + 1,
              x: clampDpi(idx === 5 ? 12800 : 6400),
              y: clampDpi(idx === 5 ? 12800 : 6400),
              color: STAGE_COLOR_PRESETS[idx % STAGE_COLOR_PRESETS.length],
            };
          }),
        ];
  const visibleStages = paddedStages.slice(0, effectiveStageCount);
  const safeActiveIdx = Math.min(profile.activeStageIndex, Math.max(0, effectiveStageCount - 1));
  const activeStage = visibleStages[safeActiveIdx] || visibleStages[0];

  const [dpiXInput, setDpiXInput] = useState<string>(() => String(activeStage.x));
  const [dpiYInput, setDpiYInput] = useState<string>(() => String(activeStage.y));

  useEffect(() => {
    setDpiXInput(String(activeStage.x));
  }, [profile.id, safeActiveIdx, activeStage.x]);

  useEffect(() => {
    setDpiYInput(String(activeStage.y));
  }, [profile.id, safeActiveIdx, activeStage.y]);

  const handleStageCountChange = (count: 1 | 2 | 3 | 4 | 5 | 6) => {
    const clampedCount = Math.min(maxDpiStages, count) as 1 | 2 | 3 | 4 | 5 | 6;
    onUpdateProfile((prev) => {
      const nextStages = [...prev.stages];
      while (nextStages.length < clampedCount) {
        const idx = nextStages.length;
        const defaultDpi = clampDpi(idx === 5 ? 12800 : 6400);
        nextStages.push({
          id: idx + 1,
          x: defaultDpi,
          y: defaultDpi,
          color: STAGE_COLOR_PRESETS[idx % STAGE_COLOR_PRESETS.length],
        });
      }
      return {
        ...prev,
        stageCount: clampedCount,
        stages: nextStages,
        activeStageIndex: Math.min(prev.activeStageIndex, clampedCount - 1),
      };
    });
  };

  const handleToggleXyIndependent = () => {
    if (!supportsXyIndependent) return;
    onUpdateProfile((prev) => {
      const nextXy = !prev.xyIndependent;
      const syncedStages = nextXy
        ? prev.stages
        : prev.stages.map((s) => ({ ...s, y: s.x }));
      return {
        ...prev,
        xyIndependent: nextXy,
        stages: syncedStages,
      };
    });
  };

  const handleSelectActiveStage = (index: number) => {
    onUpdateProfile((prev) => ({
      ...prev,
      activeStageIndex: index,
    }));
  };

  const handleUpdateStageDpi = (index: number, axis: 'x' | 'y' | 'both', rawValue: number) => {
    const normalized = clampDpi(rawValue);
    onUpdateProfile((prev) => {
      const nextStages = prev.stages.map((s, idx) => {
        if (idx !== index) return s;
        if (axis === 'both' || !effectiveXyIndependent) {
          return { ...s, x: normalized, y: normalized };
        }
        return { ...s, [axis]: normalized };
      });
      return {
        ...prev,
        stages: nextStages,
      };
    });
  };

  const commitDpiInput = (axis: 'x' | 'y') => {
    const rawStr = (axis === 'x' ? dpiXInput : dpiYInput).trim();
    const fallbackVal = axis === 'x' ? activeStage.x : activeStage.y;
    const parsed = rawStr === '' ? Number.NaN : Number(rawStr);
    const normalized = Number.isFinite(parsed) ? clampDpi(parsed) : fallbackVal;

    if (axis === 'x') {
      setDpiXInput(String(normalized));
      const isUnchanged = effectiveXyIndependent
        ? normalized === activeStage.x
        : normalized === activeStage.x && normalized === activeStage.y;
      if (!isUnchanged) {
        handleUpdateStageDpi(safeActiveIdx, effectiveXyIndependent ? 'x' : 'both', normalized);
      }
    } else {
      setDpiYInput(String(normalized));
      if (normalized !== activeStage.y) {
        handleUpdateStageDpi(safeActiveIdx, 'y', normalized);
      }
    }
  };

  const handleStepDpi = (index: number, axis: 'x' | 'y' | 'both', delta: number) => {
    onUpdateProfile((prev) => {
      const targetStage = prev.stages[index];
      if (!targetStage) return prev;
      const base = axis === 'y' ? targetStage.y : targetStage.x;
      const normalized = clampDpi(base + delta);
      const nextStages = prev.stages.map((s, idx) => {
        if (idx !== index) return s;
        if (axis === 'both' || !effectiveXyIndependent) {
          return { ...s, x: normalized, y: normalized };
        }
        return { ...s, [axis]: normalized };
      });
      return {
        ...prev,
        stages: nextStages,
      };
    });
  };

  const handleUpdateStageColor = (index: number, color: string) => {
    onUpdateProfile((prev) => ({
      ...prev,
      stages: prev.stages.map((s, idx) => (idx === index ? { ...s, color } : s)),
    }));
  };

  // --- 3. Performance & Sensor state & handlers ---
  const perf = profile.performance;
  const connectionMode = telemetry.connectionMode;
  const pollingOptions: PollingRate[] =
    connectionMode === '2.4GHz' ? spec.wirelessPollingRates : spec.wiredPollingRates;
  const activePollingRate: PollingRate =
    connectionMode === '2.4GHz' ? perf.pollingRateWireless : perf.pollingRateWired;

  const updatePerformance = (patch: Partial<PerformanceConfig>) => {
    onUpdateProfile((prev) => ({
      ...prev,
      performance: applyPerformanceInterlock(prev.performance, patch),
    }));
  };

  const handleSelectPollingRate = (rate: PollingRate) => {
    if (connectionMode === '2.4GHz') {
      updatePerformance({ pollingRateWireless: rate as WirelessPollingRate });
    } else {
      updatePerformance({ pollingRateWired: rate as WiredPollingRate });
    }
  };

  const handleToggleHyperMode = () => {
    if (!perf.hyperMode) {
      setShowHyperConfirm(true);
    } else {
      // Interlock rule: turning HyperMode OFF automatically disables 20K FPS
      updatePerformance({ hyperMode: false, fps20k: false });
    }
  };

  const confirmEnableHyperMode = () => {
    updatePerformance({ hyperMode: true });
    setShowHyperConfirm(false);
  };

  const currentSleepLabel = t.performance.sleepLabels[perf.sleepTime] || perf.sleepTime;

  return (
    <section className="min-h-[calc(100vh-110px)] flex flex-col justify-center py-6 xl:py-8 2xl:py-10">
      {/* ========================================================================= */}
      {/* Full-Height 2-Column Workspace                                            */}
      {/* Left (5 cols): Battery Overview + DPI Control                             */}
      {/* Right (7 cols): Performance & Sensor Control                              */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-10 lg:gap-y-0 items-stretch">
        {/* ----------------------------------------------------------------------- */}
        {/* LEFT COLUMN: Top = Battery Overview / Bottom = DPI Control              */}
        {/* ----------------------------------------------------------------------- */}
        <div className="lg:col-span-5 lg:pr-8 xl:pr-10 2xl:pr-16 flex flex-col justify-between gap-6 xl:gap-8 2xl:gap-10">
          {/* Block 1: Battery Overview (Hidden for wired-only mice) */}
          {!wiredOnly && (
            <div className="bg-white/[0.02] border border-white/[0.08] px-5 py-4 2xl:px-7 2xl:py-6">
              <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/[0.07]">
                <span className="text-xs font-medium text-[#A1A1AA]">{t.home.batteryOverview}</span>
                <button
                  type="button"
                  onClick={onNavigateBattery}
                  className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {t.home.batteryDetailsLink} →
                </button>
              </div>

              <div className="pt-4 2xl:pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 2xl:gap-8">
                {/* Left Metric: Est. Remaining Runtime / Est. Time to Full */}
                <div className="space-y-1 2xl:space-y-1.5 min-w-0">
                  <div className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
                    {isChargeMode ? t.home.chargeTimeToFull : t.battery.remainingRuntime}
                  </div>
                  <div className="tabular-nums text-2xl 2xl:text-3xl font-semibold text-[#F4F4F6] tracking-tight whitespace-nowrap">
                    {isChargeMode ? mainChargeText : remainingHoursText}
                  </div>
                  <div className="tabular-nums text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
                    {isChargeMode
                      ? subChargeText
                      : `${t.home.activeContinuous}: ${activeContinuousText}`}
                  </div>
                </div>

                {/* Right Metric: Precision Battery Level */}
                <div className="sm:border-l sm:border-white/[0.08] sm:pl-4 2xl:pl-8 space-y-1 2xl:space-y-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA]">
                    <span className="whitespace-nowrap">{t.battery.precisionBattery}</span>
                    <HelpTooltip
                      text={t.battery.help.precisionBattery}
                      label={t.battery.precisionBattery}
                    />
                  </div>
                  <div className="tabular-nums text-2xl 2xl:text-3xl font-semibold text-[#F4F4F6] tracking-tight whitespace-nowrap">
                    {virtualBatteryPercentText}
                  </div>
                  <div className="tabular-nums text-xs font-medium text-[#A1A1AA] whitespace-nowrap">
                    {t.home.hardwareReported}: {displayBatteryPercentText}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Block 2: DPI Control */}
          <div className="space-y-6 xl:space-y-7">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
              <h2 className="text-sm font-semibold text-[#F4F4F6]">{t.home.dpiSectionTitle}</h2>
              <div className="flex items-center gap-2 text-xs font-medium tabular-nums text-[#A1A1AA]">
                <span>{t.dpi.stageLabel(safeActiveIdx + 1)}</span>
                <span
                  className="inline-block w-2.5 h-2.5 shrink-0 transition-colors duration-200"
                  style={{ backgroundColor: activeStage.color }}
                  title={t.dpi.stageColorTitle(activeStage.color)}
                />
              </div>
            </div>

            {/* Active DPI Hero Readout */}
            <div className="flex items-baseline tabular-nums min-h-[56px]">
              <AnimatePresence initial={false}>
                {effectiveXyIndependent && (
                  <motion.span
                    key="home-x-label"
                    initial={{ width: 0, opacity: 0, marginRight: 0 }}
                    animate={{ width: 'auto', opacity: 1, marginRight: 8 }}
                    exit={{ width: 0, opacity: 0, marginRight: 0 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="inline-block overflow-hidden whitespace-nowrap text-xs font-medium text-[#A1A1AA]"
                  >
                    {t.dpi.xAxis}
                  </motion.span>
                )}
              </AnimatePresence>

              <span
                data-testid="active-dpi-readout"
                className="inline-block min-w-[3ch] text-left tabular-nums text-5xl xl:text-6xl font-semibold tracking-tight text-[#F4F4F6] leading-none"
              >
                {activeStage.x}
              </span>

              <AnimatePresence initial={false}>
                {effectiveXyIndependent && (
                  <motion.div
                    key="home-y-split"
                    initial={{ width: 0, opacity: 0, x: -12 }}
                    animate={{ width: 'auto', opacity: 1, x: 0 }}
                    exit={{ width: 0, opacity: 0, x: -12 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="flex items-baseline overflow-hidden whitespace-nowrap"
                  >
                    <span className="text-2xl text-white/20 font-normal mx-3">/</span>
                    <span className="text-xs font-medium text-[#A1A1AA] mr-2">{t.dpi.yAxis}</span>
                    <span className="inline-block min-w-[3ch] text-left tabular-nums text-5xl xl:text-6xl font-semibold tracking-tight text-[#F4F4F6] leading-none">
                      {activeStage.y}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              <span className="text-xs font-semibold text-[#A1A1AA] ml-3 shrink-0">DPI</span>
            </div>

            {/* One-Click Stage Switcher Strip */}
            <div
              role="radiogroup"
              aria-label={t.dpi.activeSensitivity}
              className={`grid ${visibleStages.length >= 6 ? 'gap-1.5' : 'gap-2'}`}
              style={{
                gridTemplateColumns: `repeat(${visibleStages.length}, minmax(0, 1fr))`,
              }}
            >
              {visibleStages.map((stage: DpiStage, idx: number) => {
                const isCurrent = idx === safeActiveIdx;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    role="radio"
                    aria-checked={isCurrent}
                    onClick={() => handleSelectActiveStage(idx)}
                    className={`relative pt-3 pb-2.5 ${
                      visibleStages.length >= 6 ? 'px-1.5' : 'px-2.5'
                    } text-left border transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                      isCurrent
                        ? 'border-white/25 bg-white/[0.04]'
                        : 'border-white/[0.08] bg-white/[0.01] hover:border-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0 left-0 right-0 transition-opacity duration-150 ${
                        isCurrent ? 'h-[2.5px] opacity-100' : 'h-[2px] opacity-45'
                      }`}
                      style={{ backgroundColor: stage.color }}
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-1 text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                      <span>0{idx + 1}</span>
                      {isCurrent && visibleStages.length <= 5 && (
                        <span className="font-semibold text-[#FF5500] truncate">{t.dpi.inUse}</span>
                      )}
                    </div>
                    <div
                      className={`mt-1 tabular-nums ${
                        visibleStages.length >= 6 ? 'text-xs' : 'text-sm'
                      } font-semibold truncate transition-colors ${
                        isCurrent ? 'text-[#F4F4F6]' : 'text-[#A1A1AA]'
                      }`}
                    >
                      {effectiveXyIndependent && stage.x !== stage.y
                        ? `${stage.x}/${stage.y}`
                        : stage.x}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Stage DPI Slider & Numeric Controls */}
            <div className="space-y-4 border-t border-white/[0.08] pt-4">
              {/* X (or Synced) Slider + Numeric Input */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-3">
                  <AnimatePresence initial={false}>
                    {effectiveXyIndependent && (
                      <motion.span
                        key="active-x-axis-label"
                        initial={{ width: 0, opacity: 0 }}
                        animate={{ width: 22, opacity: 1 }}
                        exit={{ width: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="text-xs font-semibold text-[#A1A1AA] overflow-hidden whitespace-nowrap shrink-0"
                      >
                        {t.dpi.xAxis}
                      </motion.span>
                    )}
                  </AnimatePresence>

                  <input
                    type="range"
                    min={minDpi}
                    max={maxDpi}
                    step={dpiStep}
                    value={Math.min(maxDpi, Math.max(minDpi, activeStage.x))}
                    aria-label={t.dpi.sliderAria(
                      safeActiveIdx + 1,
                      effectiveXyIndependent ? 'x' : undefined
                    )}
                    onChange={(e) =>
                      handleUpdateStageDpi(
                        safeActiveIdx,
                        effectiveXyIndependent ? 'x' : 'both',
                        Number(e.target.value)
                      )
                    }
                    className="industrial-slider flex-1"
                  />

                  <div className="flex items-center gap-1 tabular-nums shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleStepDpi(
                          safeActiveIdx,
                          effectiveXyIndependent ? 'x' : 'both',
                          -dpiStep
                        )
                      }
                      aria-label={t.dpi.stepDownAria(safeActiveIdx + 1)}
                      className="w-6 py-1 text-center text-xs font-semibold text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={minDpi}
                      max={maxDpi}
                      step={dpiStep}
                      aria-label={t.dpi.inputAria(
                        safeActiveIdx + 1,
                        effectiveXyIndependent ? 'x' : undefined
                      )}
                      value={dpiXInput}
                      onChange={(e) => setDpiXInput(e.target.value)}
                      onBlur={() => commitDpiInput('x')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitDpiInput('x');
                        } else if (e.key === 'Escape') {
                          setDpiXInput(String(activeStage.x));
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-[72px] bg-transparent border-b border-white/20 focus:border-[#FF5500] py-1 text-right font-semibold tabular-nums text-base text-[#F4F4F6] transition-colors focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleStepDpi(
                          safeActiveIdx,
                          effectiveXyIndependent ? 'x' : 'both',
                          dpiStep
                        )
                      }
                      aria-label={t.dpi.stepUpAria(safeActiveIdx + 1)}
                      className="w-6 py-1 text-center text-xs font-semibold text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Y Axis Slider (only when xyIndependent is ON and supported) */}
                <AnimatePresence initial={false}>
                  {effectiveXyIndependent && (
                    <motion.div
                      key="active-y-axis-row"
                      initial={{ height: 0, opacity: 0, y: -8 }}
                      animate={{ height: 'auto', opacity: 1, y: 0 }}
                      exit={{ height: 0, opacity: 0, y: -8 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="overflow-hidden"
                    >
                      <div className="pt-1 flex items-center gap-3">
                        <span className="text-xs font-semibold text-[#A1A1AA] w-[22px] shrink-0">
                          {t.dpi.yAxis}
                        </span>
                        <input
                          type="range"
                          min={minDpi}
                          max={maxDpi}
                          step={dpiStep}
                          value={Math.min(maxDpi, Math.max(minDpi, activeStage.y))}
                          aria-label={t.dpi.sliderAria(safeActiveIdx + 1, 'y')}
                          onChange={(e) =>
                            handleUpdateStageDpi(safeActiveIdx, 'y', Number(e.target.value))
                          }
                          className="industrial-slider flex-1"
                        />
                        <div className="flex items-center gap-1 tabular-nums shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStepDpi(safeActiveIdx, 'y', -dpiStep)}
                            aria-label={t.dpi.stepDownAria(safeActiveIdx + 1, 'y')}
                            className="w-6 py-1 text-center text-xs font-semibold text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={minDpi}
                            max={maxDpi}
                            step={dpiStep}
                            aria-label={t.dpi.inputAria(safeActiveIdx + 1, 'y')}
                            value={dpiYInput}
                            onChange={(e) => setDpiYInput(e.target.value)}
                            onBlur={() => commitDpiInput('y')}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitDpiInput('y');
                              } else if (e.key === 'Escape') {
                                setDpiYInput(String(activeStage.y));
                                e.currentTarget.blur();
                              }
                            }}
                            className="w-[72px] bg-transparent border-b border-white/20 focus:border-[#FF5500] py-1 text-right font-semibold tabular-nums text-base text-[#F4F4F6] transition-colors focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleStepDpi(safeActiveIdx, 'y', dpiStep)}
                            aria-label={t.dpi.stepUpAria(safeActiveIdx + 1, 'y')}
                            className="w-6 py-1 text-center text-xs font-semibold text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                  <span>{minDpi.toLocaleString('en-US')} DPI</span>
                  <span>{maxDpi.toLocaleString('en-US')} DPI</span>
                </div>
              </div>

              {/* Active Stage Color Swatches + Custom Color Picker */}
              <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs font-medium text-[#A1A1AA]">{t.home.stageColorLabel}</span>
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-2">
                    {STAGE_COLOR_PRESETS.map((preset) => {
                      const isColorSelected =
                        activeStage.color.toLowerCase() === preset.toLowerCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleUpdateStageColor(safeActiveIdx, preset)}
                          aria-label={t.dpi.colorPresetAria(safeActiveIdx + 1, preset)}
                          className={`relative w-3.5 h-3.5 shrink-0 transition-opacity duration-150 cursor-pointer ${
                            isColorSelected ? 'opacity-100' : 'opacity-60 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: preset }}
                        >
                          {isColorSelected && (
                            <span
                              className="absolute -inset-[3px] border border-white/75 pointer-events-none"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <span aria-hidden="true" className="text-white/15 mx-0.5">|</span>
                  <label className="relative flex items-center gap-1.5 text-xs font-medium tabular-nums text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer">
                    <input
                      type="color"
                      value={activeStage.color}
                      aria-label={t.dpi.customColorAria(safeActiveIdx + 1)}
                      onChange={(e) => handleUpdateStageColor(safeActiveIdx, e.target.value)}
                      className="sr-only"
                    />
                    <span
                      className="w-3 h-3 shrink-0 border border-white/30 transition-colors"
                      style={{ backgroundColor: activeStage.color }}
                    />
                    <span className="inline-block w-[60px] text-left">
                      {activeStage.color.toUpperCase()}
                    </span>
                  </label>
                </div>
              </div>

              {/* Stage Count & X/Y Independent Toggle */}
              <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-5">
                <div>
                  <div className="text-xs font-medium text-[#A1A1AA] mb-2">
                    {t.dpi.stageCountTitleMax(maxDpiStages)}
                  </div>
                  <div
                    role="group"
                    aria-label={t.dpi.stageCountAria}
                    className="flex items-center gap-3.5 tabular-nums text-xs"
                  >
                    {availableStageCounts.map((cnt) => {
                      const selected = effectiveStageCount === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => handleStageCountChange(cnt)}
                          aria-label={t.dpi.stageCountOptionAria(cnt)}
                          className={`relative w-5 py-1 text-center font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                            selected
                              ? 'text-[#FF5500]'
                              : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                          }`}
                        >
                          0{cnt}
                          {selected && (
                            <motion.span
                              layoutId="home-dpi-stage-count-underline"
                              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                              className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {supportsXyIndependent && (
                  <div>
                    <div className="text-xs font-medium text-[#A1A1AA] mb-2">{t.dpi.xyIndependentTitle}</div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={effectiveXyIndependent}
                      onClick={handleToggleXyIndependent}
                      className="group flex items-center gap-2.5 py-1 text-xs tabular-nums cursor-pointer focus-visible:outline-none"
                    >
                      <span
                        className={`block w-9 h-4 relative transition-colors duration-200 border shrink-0 ${
                          effectiveXyIndependent
                            ? 'border-[#FF5500] bg-[#FF5500]'
                            : 'border-white/25 bg-white/[0.04]'
                        }`}
                      >
                        <span
                          className={`block absolute left-0 top-[2px] w-2.5 h-2.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            effectiveXyIndependent
                              ? 'translate-x-[21px] bg-white'
                              : 'translate-x-[2px] bg-[#71717A]'
                          }`}
                        />
                      </span>
                      <span
                        className={`font-medium transition-colors whitespace-nowrap ${
                          effectiveXyIndependent ? 'text-[#F4F4F6]' : 'text-[#8E8E96]'
                        }`}
                      >
                        {effectiveXyIndependent ? t.dpi.xyIndependentOn : t.dpi.xyIndependentOff}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ----------------------------------------------------------------------- */}
        {/* RIGHT COLUMN: Full Top-to-Bottom Performance & Sensor Control           */}
        {/* ----------------------------------------------------------------------- */}
        <div className="lg:col-span-7 lg:border-l lg:border-white/10 lg:pl-8 xl:pl-10 2xl:pl-16 flex flex-col justify-between gap-6 xl:gap-7 2xl:gap-9">
          {/* Header + Profile selector directly below top divider */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
              <h2 className="text-sm font-semibold text-[#F4F4F6]">
                {t.home.performanceSectionTitle}
              </h2>
              <span
                data-testid="home-connection-mode-label"
                className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap"
              >
                {connectionMode === 'Bluetooth'
                  ? t.performance.bluetoothMode
                  : connectionMode === '2.4GHz'
                    ? spec.maxPollingHzWireless >= 2000
                      ? t.performance.wireless8kMode
                      : t.performance.wireless24gMode
                    : t.performance.wired1kMode}
              </span>
            </div>

            {profileCount >= 2 && typeof onSelectProfile === 'function' && (
              <div className="flex items-center justify-end">
                <div ref={profileDropdownRef} className="relative">
                  <button
                    type="button"
                    data-testid="home-profile-trigger"
                    aria-haspopup="listbox"
                    aria-expanded={isProfileMenuOpen}
                    aria-label={t.header.profile.menuAriaLabel}
                    onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 py-0.5 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                      isProfileMenuOpen
                        ? 'text-[#F4F4F6]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <span className="tabular-nums">{t.header.profile.label(currentProfileId)}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        isProfileMenuOpen ? 'rotate-180 text-[#FF5500]' : 'text-[#71717A]'
                      }`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>

                  <AnimatePresence>
                    {isProfileMenuOpen && (
                      <motion.div
                        key="home-profile-dropdown"
                        role="listbox"
                        data-testid="home-profile-dropdown"
                        aria-label={t.header.profile.listAriaLabel}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.14, ease: 'easeOut' }}
                        className="absolute right-0 top-full pt-1.5 z-40"
                      >
                        <div className="min-w-[144px] py-1 flex flex-col gap-0.5 bg-[#141417]/95 backdrop-blur-md shadow-[0_14px_34px_rgba(0,0,0,0.65)]">
                          {availableProfiles.map((pid, idx) => {
                            const isSelected = currentProfileId === pid;
                            return (
                              <motion.button
                                key={pid}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                initial={{ opacity: 0, y: -6 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{
                                  duration: 0.18,
                                  delay: idx * 0.03,
                                  ease: 'easeOut',
                                }}
                                onClick={() => {
                                  onSelectProfile(pid);
                                  setIsProfileMenuOpen(false);
                                }}
                                className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                                  isSelected
                                    ? 'text-[#FF5500] bg-white/[0.03]'
                                    : 'text-[#D4D4D8] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
                                }`}
                              >
                                <span className="tabular-nums">{t.header.profile.label(pid)}</span>
                                <span
                                  className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                                    isSelected ? 'bg-[#FF5500] opacity-100' : 'opacity-0'
                                  }`}
                                />
                              </motion.button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            )}
          </div>

          {/* Primary Control 1: Polling Rate (spacious horizontal strip) */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-[#A1A1AA]">{t.performance.pollingRate}</div>
            <div
              role="radiogroup"
              aria-label={t.performance.pollingRateAria}
              className="flex items-stretch border-t border-white/[0.08]"
            >
              <AnimatePresence initial={false} mode="popLayout">
                {pollingOptions.map((hz) => {
                  const isSelected = activePollingRate === hz;
                  const intervalMs = (1000 / hz)
                    .toFixed(hz >= 2000 ? 3 : 2)
                    .replace(/\.?0+$/, '');
                  return (
                    <motion.button
                      layout
                      key={hz}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      onClick={() => handleSelectPollingRate(hz)}
                      className={`flex-1 pt-4 pb-2 px-2 text-left transition-colors duration-150 relative cursor-pointer focus-visible:outline-none ${
                        isSelected ? 'text-[#F4F4F6]' : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="home-polling-rate-indicator"
                          transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                          className="absolute top-0 left-2 w-7 h-[2px] bg-[#FF5500] pointer-events-none"
                        />
                      )}
                      <div className="tabular-nums text-2xl font-semibold tracking-tight">
                        {hz}
                      </div>
                      <div className="text-[11px] font-medium tabular-nums text-[#A1A1AA] mt-0.5 whitespace-nowrap">
                        {intervalMs}ms
                      </div>
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>

          {/* Primary Control 2: Hyper Mode & 20K FPS */}
          {(spec.supportsHyperMode || spec.supports20kFps) && (() => {
            const isHyperModeOn = Boolean(perf.hyperMode);
            const isFps20kOn = isHyperModeOn && Boolean(perf.fps20k);

            return (
              <div
                className={`grid grid-cols-1 ${
                  spec.supportsHyperMode && spec.supports20kFps ? 'xl:grid-cols-2' : ''
                } gap-4 xl:gap-5`}
              >
                {/* Hyper Mode Card */}
                {spec.supportsHyperMode && (
                  <div className="bg-white/[0.02] border border-white/[0.08] px-5 py-4 xl:px-6 xl:py-5 flex flex-col justify-between gap-3.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-[#F4F4F6] truncate">
                        {t.performance.hyperMode}
                      </span>
                      <HelpTooltip
                        text={t.performance.help.hyperMode}
                        label={t.performance.hyperMode}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 min-h-[20px]">
                      {isHyperModeOn ? (
                        <span
                          data-testid="home-hypermode-active-label"
                          className="text-xs font-medium truncate text-[#FF5500]"
                        >
                          {t.performance.hyperModeActive}
                        </span>
                      ) : (
                        <span aria-hidden="true" />
                      )}

                      <button
                        type="button"
                        role="switch"
                        data-testid="home-hypermode-switch"
                        aria-label={t.performance.hyperMode}
                        aria-checked={isHyperModeOn}
                        onClick={handleToggleHyperMode}
                        className="shrink-0 flex items-center gap-2.5 font-semibold text-xs cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          className={`inline-block w-8 text-right ${
                            isHyperModeOn ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                          }`}
                        >
                          {isHyperModeOn ? t.common.on : t.common.off}
                        </span>
                        <span
                          className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                            isHyperModeOn
                              ? 'border-[#FF5500] bg-[#FF5500]'
                              : 'border-white/25 bg-white/[0.04]'
                          }`}
                        >
                          <span
                            className={`block absolute left-0 top-[2px] w-2.5 h-2.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              isHyperModeOn
                                ? 'translate-x-[21px] bg-white'
                                : 'translate-x-[2px] bg-[#71717A]'
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* 20K FPS Card (strictly interlocked with Hyper Mode) */}
                {spec.supports20kFps && (
                  <div
                    className={`bg-white/[0.02] border border-white/[0.08] px-5 py-4 xl:px-6 xl:py-5 flex flex-col justify-between gap-3.5 transition-opacity duration-200 ${
                      isHyperModeOn ? 'opacity-100' : 'opacity-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-[#F4F4F6] truncate">
                        {t.performance.fps20k}
                      </span>
                      <HelpTooltip text={t.performance.help.fps20k} label={t.performance.fps20k} />
                    </div>

                    <div className="flex items-center justify-between gap-3 min-h-[20px]">
                      <span className="text-xs font-medium text-[#A1A1AA] truncate">
                        {isHyperModeOn
                          ? t.performance.fps20kAvailable
                          : t.performance.fps20kRequiresHyper}
                      </span>

                      <button
                        type="button"
                        role="switch"
                        data-testid="home-fps20k-switch"
                        aria-label={t.performance.fps20k}
                        aria-checked={isFps20kOn}
                        disabled={!isHyperModeOn}
                        onClick={() => {
                          if (isHyperModeOn) {
                            updatePerformance({ fps20k: !isFps20kOn });
                          }
                        }}
                        className={`shrink-0 flex items-center gap-2.5 font-semibold text-xs focus-visible:outline-none ${
                          isHyperModeOn ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <span
                          className={`inline-block w-8 text-right ${
                            isFps20kOn ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                          }`}
                        >
                          {isFps20kOn ? t.common.on : t.common.off}
                        </span>
                        <span
                          className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                            isFps20kOn
                              ? 'border-[#FF5500] bg-[#FF5500]'
                              : 'border-white/25 bg-white/[0.04]'
                          }`}
                        >
                          <span
                            className={`block absolute left-0 top-[2px] w-2.5 h-2.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              isFps20kOn
                                ? 'translate-x-[21px] bg-white'
                                : 'translate-x-[2px] bg-[#71717A]'
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Sensor & Switch Tuning (Spacious 2-column grid + comfortable toggle rows) */}
          <div className="space-y-6 xl:space-y-7 pt-1">
            <div className="text-xs font-semibold text-[#A1A1AA]">{t.home.fineSensorTuning}</div>

            {/* Sliders / Selectors driven by deviceSpec capabilities */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 xl:gap-x-12 gap-y-7">
              {/* LOD */}
              {/* LOD (Standard + Spec-Driven Precise 0.1mm Mode) */}
              {spec.supportsLod && lodOptions.length > 0 && (() => {
                const isPreciseActive = supportsPreciseLod && Boolean(perf.preciseLodMode);
                const resolvedPreciseLod = findNearestLodOption(perf.lod, preciseLodOptions);
                const preciseIndex = Math.max(0, preciseLodOptions.indexOf(resolvedPreciseLod));
                const resolvedStandardLod = findNearestLodOption(perf.lod, lodOptions);

                return (
                  <div className="space-y-3" data-testid="home-lod-control">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-[#8E8E96] min-w-0">
                        <span className="truncate">{t.performance.lod}</span>
                        <HelpTooltip
                          text={
                            isPreciseActive
                              ? t.performance.help.preciseLod
                              : t.performance.help.lod
                          }
                          label={t.performance.lod}
                        />
                      </div>

                      {supportsPreciseLod && (
                        <div
                          role="group"
                          aria-label={t.performance.lod}
                          className="inline-flex items-center gap-3 text-xs shrink-0"
                        >
                          <button
                            type="button"
                            data-testid="lod-mode-standard-btn"
                            onClick={() =>
                              updatePerformance({
                                preciseLodMode: false,
                                lod: findNearestLodOption(perf.lod, lodOptions),
                              })
                            }
                            className={`transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                              !isPreciseActive
                                ? 'text-[#FF5500] font-semibold'
                                : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                            }`}
                          >
                            {t.performance.lodModeStandard}
                          </button>
                          <span aria-hidden="true" className="text-white/15">
                            /
                          </span>
                          <button
                            type="button"
                            data-testid="lod-mode-precise-btn"
                            onClick={() =>
                              updatePerformance({
                                preciseLodMode: true,
                                lod: findNearestLodOption(perf.lod, preciseLodOptions),
                              })
                            }
                            className={`transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                              isPreciseActive
                                ? 'text-[#FF5500] font-semibold'
                                : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                            }`}
                          >
                            {t.performance.lodModePrecise}
                          </button>
                        </div>
                      )}
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                      {isPreciseActive ? (
                        <motion.div
                          key="precise-lod-slider"
                          data-testid="home-precise-lod-panel"
                          initial={{ opacity: 0, y: 3 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -3 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="border-t border-white/[0.08] pt-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="tabular-nums text-base font-semibold text-[#F4F4F6]">
                              {resolvedPreciseLod.replace('mm', '')}
                              <span className="text-xs font-medium text-[#A1A1AA] ml-0.5">mm</span>
                            </span>

                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <button
                                type="button"
                                disabled={preciseIndex <= 0}
                                onClick={() =>
                                  updatePerformance({
                                    preciseLodMode: true,
                                    lod: preciseLodOptions[Math.max(0, preciseIndex - 1)],
                                  })
                                }
                                className="w-6 py-0.5 text-center border border-white/15 hover:border-white/35 text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-35 transition-colors cursor-pointer"
                              >
                                -
                              </button>
                              <button
                                type="button"
                                disabled={preciseIndex >= preciseLodOptions.length - 1}
                                onClick={() =>
                                  updatePerformance({
                                    preciseLodMode: true,
                                    lod: preciseLodOptions[
                                      Math.min(preciseLodOptions.length - 1, preciseIndex + 1)
                                    ],
                                  })
                                }
                                className="w-6 py-0.5 text-center border border-white/15 hover:border-white/35 text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-35 transition-colors cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                              {preciseLodOptions[0]}
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={preciseLodOptions.length - 1}
                              step={1}
                              aria-label={t.performance.preciseLodAria}
                              value={preciseIndex}
                              onChange={(e) => {
                                const nextIdx = Math.min(
                                  preciseLodOptions.length - 1,
                                  Math.max(0, Number(e.target.value))
                                );
                                updatePerformance({
                                  preciseLodMode: true,
                                  lod: preciseLodOptions[nextIdx],
                                });
                              }}
                              className="industrial-slider flex-1"
                            />
                            <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                              {preciseLodOptions[preciseLodOptions.length - 1]}
                            </span>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="standard-lod-radio"
                          initial={{ opacity: 0, y: 3 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -3 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          role="radiogroup"
                          aria-label={t.performance.lodAria}
                          className="grid border-t border-white/[0.08]"
                          style={{
                            gridTemplateColumns: `repeat(${lodOptions.length}, minmax(0, 1fr))`,
                          }}
                        >
                          {lodOptions.map((lodVal) => {
                            const isSelected = resolvedStandardLod === lodVal;
                            return (
                              <button
                                key={lodVal}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                onClick={() =>
                                  updatePerformance({ lod: lodVal, preciseLodMode: false })
                                }
                                className={`pt-3 pb-1 px-1.5 text-left transition-colors duration-150 relative cursor-pointer focus-visible:outline-none ${
                                  isSelected
                                    ? 'text-[#F4F4F6]'
                                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                                }`}
                              >
                                {isSelected && (
                                  <motion.span
                                    layoutId="home-lod-active-indicator"
                                    transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                                    className="absolute top-0 left-1.5 w-5 h-[2px] bg-[#FF5500] pointer-events-none"
                                  />
                                )}
                                <span className="tabular-nums text-base font-semibold">
                                  {lodVal.replace('mm', '')}
                                </span>
                                <span className="text-[11px] font-medium text-[#A1A1AA] ml-0.5">
                                  mm
                                </span>
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })()}

              {/* Sleep Timer */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-[#A1A1AA]">{t.performance.sleepTime}</span>
                  <span className="font-semibold tabular-nums text-sm text-[#F4F4F6]">
                    {currentSleepLabel}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label={t.performance.sleepTimeAria}
                  className="grid border-t border-white/[0.08] pt-2.5 tabular-nums text-xs"
                  style={{
                    gridTemplateColumns: `repeat(${Math.min(6, sleepOptions.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {sleepOptions.map((sleepVal) => {
                    const selected = perf.sleepTime === sleepVal;
                    return (
                      <button
                        key={sleepVal}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => updatePerformance({ sleepTime: sleepVal })}
                        className={`relative py-1 text-center font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                          selected
                            ? 'text-[#FF5500]'
                            : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {t.performance.sleepLabels[sleepVal]}
                        {selected && (
                          <motion.span
                            layoutId="home-sleep-time-indicator"
                            transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-[1.5px] bg-[#FF5500] pointer-events-none"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Debounce (dynamic min–max ms) */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-[#A1A1AA]">{t.performance.debounce}</span>
                  <span className="font-semibold tabular-nums text-base text-[#F4F4F6]">
                    {Math.min(debounceMaxMs, Math.max(debounceMinMs, perf.debounceMs))}
                    <span className="text-xs font-medium text-[#A1A1AA] ml-0.5">ms</span>
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                    {debounceMinMs}
                  </span>
                  <input
                    type="range"
                    min={debounceMinMs}
                    max={debounceMaxMs}
                    step={debounceStepMs}
                    aria-label={t.performance.debounceAria}
                    value={Math.min(debounceMaxMs, Math.max(debounceMinMs, perf.debounceMs))}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const clamped = Math.min(debounceMaxMs, Math.max(debounceMinMs, raw));
                      updatePerformance({ debounceMs: clamped });
                    }}
                    className="industrial-slider flex-1"
                  />
                  <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">
                    {debounceMaxMs}
                  </span>
                </div>
              </div>

              {/* Angle Tune (-30° to +30°) */}
              {spec.supportsAngleTune && (
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-[#A1A1AA]">{t.performance.angleTune}</span>
                    <div className="flex items-baseline gap-2.5">
                      <button
                        type="button"
                        onClick={() => updatePerformance({ angleTuneDeg: 0 })}
                        className={`text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-opacity duration-150 cursor-pointer ${
                          perf.angleTuneDeg !== 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        }`}
                      >
                        {t.performance.resetToZero}
                      </button>
                      <span className="font-semibold tabular-nums text-base text-[#F4F4F6]">
                        {perf.angleTuneDeg > 0 ? `+${perf.angleTuneDeg}` : perf.angleTuneDeg}°
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">-30°</span>
                    <input
                      type="range"
                      min={-30}
                      max={30}
                      step={1}
                      aria-label={t.performance.angleTuneAria}
                      value={perf.angleTuneDeg}
                      onChange={(e) => updatePerformance({ angleTuneDeg: Number(e.target.value) })}
                      className="industrial-slider flex-1"
                    />
                    <span className="text-[11px] font-medium tabular-nums text-[#A1A1AA]">+30°</span>
                  </div>
                </div>
              )}
            </div>

            {/* Row 3: Motion Sync / Ripple Control / Angle Snapping / Button Combinations (spec-driven) */}
            {(() => {
              const visibleSensorToggles = (
                [
                  {
                    key: 'motionSync',
                    label: t.performance.motionSync,
                    help: t.performance.help.motionSync,
                    checked: perf.motionSync,
                    supported: spec.supportsMotionSync,
                  },
                  {
                    key: 'rippleControl',
                    label: t.performance.rippleControl,
                    help: t.performance.help.rippleControl,
                    checked: perf.rippleControl,
                    supported: supportsRippleControl,
                  },
                  {
                    key: 'angleSnap',
                    label: t.performance.angleSnap,
                    help: t.performance.help.angleSnap,
                    checked: perf.angleSnap,
                    supported: supportsAngleSnap,
                  },
                  {
                    key: 'buttonCombinations',
                    label: t.performance.buttonCombinations,
                    help: t.performance.help.buttonCombinations,
                    checked: Boolean(perf.buttonCombinations),
                    supported: supportsButtonCombinations,
                  },
                ] as const
              ).filter((toggle) => toggle.supported);

              if (visibleSensorToggles.length === 0) return null;

              return (
                <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
                  {visibleSensorToggles.map((toggle) => (
                    <div
                      key={toggle.key}
                      className="py-3.5 xl:py-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-[#F4F4F6]">{toggle.label}</span>
                        <HelpTooltip text={toggle.help} label={toggle.label} />
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label={toggle.label}
                        aria-checked={toggle.checked}
                        onClick={() => updatePerformance({ [toggle.key]: !toggle.checked })}
                        className="shrink-0 flex items-center gap-2.5 font-semibold text-xs cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          className={`inline-block w-8 text-right ${
                            toggle.checked ? 'text-[#FF5500]' : 'text-[#8E8E96]'
                          }`}
                        >
                          {toggle.checked ? t.common.on : t.common.off}
                        </span>
                        <span
                          className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                            toggle.checked
                              ? 'border-[#FF5500] bg-[#FF5500]'
                              : 'border-white/25 bg-white/[0.04]'
                          }`}
                        >
                          <span
                            className={`block absolute left-0 top-[2px] w-2.5 h-2.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              toggle.checked
                                ? 'translate-x-[21px] bg-white'
                                : 'translate-x-[2px] bg-[#71717A]'
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {/* HyperMode Activation Confirmation Dialog */}
      <AnimatePresence>
        {spec.supportsHyperMode && showHyperConfirm && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hypermode-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="w-full max-w-md bg-[#161619] border border-white/15 p-8 space-y-6"
            >
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#FF5500]">
                  {t.performance.hyperDialog.kicker}
                </div>
                <h3 id="hypermode-dialog-title" className="text-lg font-semibold text-[#F4F4F6]">
                  {t.performance.hyperDialog.title}
                </h3>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  {t.performance.hyperDialog.body}
                </p>
              </div>

              <div className="flex items-center justify-end gap-6 pt-4 border-t border-white/[0.08] text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setShowHyperConfirm(false)}
                  className="py-2 px-3 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={confirmEnableHyperMode}
                  className="py-2 px-5 bg-[#FF5500] text-[#111113] font-semibold hover:bg-[#FF6B22] transition-colors cursor-pointer"
                >
                  {t.performance.hyperDialog.confirm}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
