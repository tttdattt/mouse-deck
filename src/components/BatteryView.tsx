import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FolderOpen } from 'lucide-react';
import {
  BmsDailyHistoryItem,
  BmsUsageSnapshot,
  DeviceSettings,
  MouseSpec,
  MouseTelemetry,
} from '../types/mouse';
import { mouseApi, resolveDeviceSpec } from '../services/mouseApi';
import { formatChargeMinutes, formatRemainingHours } from '../utils/formatTime';
import { useI18n } from '../i18n';
import { HelpTooltip } from './HelpTooltip';

interface BatteryViewProps {
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  settings: DeviceSettings;
  onUpdateSettings: (patch: Partial<DeviceSettings>) => void;
}

type WeeklyChartMetric = 'usage' | 'drain';

export const BatteryView: React.FC<BatteryViewProps> = ({
  telemetry,
  deviceSpec,
  settings,
  onUpdateSettings,
}) => {
  const { lang, t } = useI18n();
  const [snapshot, setSnapshot] = useState<BmsUsageSnapshot | null>(null);
  const [weeklyMetric, setWeeklyMetric] = useState<WeeklyChartMetric>('usage');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [logDirChangedToast, setLogDirChangedToast] = useState(false);

  const spec = resolveDeviceSpec(telemetry, deviceSpec);

  useEffect(() => {
    let mounted = true;

    const fetchSnapshot = async () => {
      try {
        const res = await mouseApi.getBmsUsageSnapshot();
        if (mounted && res) {
          setSnapshot(res);
        }
      } catch {
        // Ignore transient polling failures so the view never crashes
      }
    };

    void fetchSnapshot();
    const timer = window.setInterval(() => {
      void fetchSnapshot();
    }, 1500);

    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, []);

  const handleChangeLogDir = async () => {
    try {
      const newDir = await mouseApi.selectBmsLogDir();
      if (newDir) {
        setSnapshot((prev) => (prev ? { ...prev, logDir: newDir } : prev));
        setLogDirChangedToast(true);
        window.setTimeout(() => setLogDirChangedToast(false), 2400);
        const latest = await mouseApi.getBmsUsageSnapshot();
        if (latest) {
          setSnapshot(latest);
        }
      }
    } catch {
      // Prevent unhandled rejection when directory picker fails/cancels
    }
  };

  const isFiniteNum = (v: number | null | undefined): v is number =>
    typeof v === 'number' && Number.isFinite(v);

  const formatDurationShort = (seconds: number | null | undefined): string => {
    if (!isFiniteNum(seconds) || seconds < 0) return '--';
    const totalMins = Math.floor(seconds / 60);
    if (totalMins >= 60) {
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      return lang === 'ja' ? `${hrs}時間 ${mins}分` : `${hrs}h ${mins}m`;
    }
    return lang === 'ja' ? `${totalMins}分` : `${totalMins}m`;
  };

  const formatHzShort = (hz: number | null | undefined): string => {
    if (!isFiniteNum(hz) || hz <= 0) return '--';
    if (hz >= 1000) {
      const k = hz / 1000;
      return Number.isInteger(k) ? `${k}K Hz` : `${hz} Hz`;
    }
    return `${hz} Hz`;
  };

  const formatShortDateLabel = (dateStr: string): string => {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const month = Number(parts[1]);
      const day = Number(parts[2]);
      if (Number.isFinite(month) && Number.isFinite(day)) {
        return `${month}/${day}`;
      }
    }
    return dateStr;
  };

  const formatLastFullCharge = (iso: string | null | undefined): string => {
    if (!iso || typeof iso !== 'string' || iso.trim().length === 0) {
      return t.battery.unrecorded;
    }
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      return iso;
    }
    try {
      return new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(parsed);
    } catch {
      return `${parsed.getMonth() + 1}/${parsed.getDate()}`;
    }
  };

  const remainingHoursText = isFiniteNum(telemetry.remainingHours)
    ? formatRemainingHours(telemetry.remainingHours, { spaced: true, lang })
    : t.common.measuring;

  const hasRawBatteryPercent = isFiniteNum(telemetry.batteryPercent);
  const displayBatteryPercentText = hasRawBatteryPercent
    ? `${telemetry.batteryPercent}%`
    : '--%';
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

  const todayUsageText = formatDurationShort(telemetry.todayUsageSeconds);
  const todayDrainValueText =
    !isFiniteNum(telemetry.todayBatteryDrainPct) || telemetry.todayBatteryDrainPct < 0
      ? '--'
      : telemetry.todayBatteryDrainPct === 0 ||
          Number(telemetry.todayBatteryDrainPct.toFixed(1)) === 0
        ? '0%'
        : `-${telemetry.todayBatteryDrainPct.toFixed(1)}%`;
  const todayDrainText = t.battery.todayDrain(todayDrainValueText);

  const bmsConfidence = telemetry.bmsConfidence;
  const confidenceMeta =
    bmsConfidence === 'Low'
      ? {
          colorHex: '#EF4444',
          label: t.battery.confidence.Low,
        }
      : bmsConfidence === 'Calibrating'
        ? {
            colorHex: '#22C55E',
            label: t.battery.confidence.Calibrating,
          }
        : bmsConfidence === 'Locked'
          ? {
              colorHex: '#22C55E',
              label: t.battery.confidence.Locked,
            }
          : {
              colorHex: '#8E8E96',
              label: t.battery.confidence.Unknown,
            };

  const clampedAccuracyPct = isFiniteNum(snapshot?.accuracyPct)
    ? Math.min(100, Math.max(0, Math.round(snapshot!.accuracyPct!)))
    : null;
  const unplugGuardRemSec = isFiniteNum(snapshot?.unplugGuardRemSec)
    ? snapshot!.unplugGuardRemSec
    : 0;

  // Estimate basis derivation
  const basis = snapshot?.estimateBasis;
  const basisPollingHz = basis?.pollingHz ?? snapshot?.cfgHz ?? null;
  const basisModeLabel =
    basis?.modeLabel ||
    (snapshot?.fps20k && spec.supports20kFps
      ? t.battery.pollingModeTag.fps20k
      : snapshot?.hyperMode && spec.supportsHyperMode
        ? t.battery.pollingModeTag.hyper
        : t.battery.pollingModeTag.normal);
  const basisOfficial1k = basis?.officialMaxHours1000hz ?? spec.officialMaxHours1000Hz ?? null;
  const basisExpectedAtHz = basis?.expectedHoursAtCurrentHz ?? null;
  const basisActiveDutyPct =
    basis?.activeDutyPct ?? (isFiniteNum(snapshot?.dPred) ? Math.round(snapshot!.dPred * 100) : null);

  // Weekly history chart data (last 7 days)
  const weeklyHistory: BmsDailyHistoryItem[] = Array.isArray(snapshot?.weeklyHistory)
    ? snapshot!.weeklyHistory.slice(-7)
    : [];
  const totalWeeklyUsageSec = weeklyHistory.reduce(
    (sum, item) => sum + (isFiniteNum(item.usageSeconds) ? Math.max(0, item.usageSeconds) : 0),
    0
  );
  const totalWeeklyDrainPct = weeklyHistory.reduce(
    (sum, item) => sum + (isFiniteNum(item.batteryDrainPct) ? Math.max(0, item.batteryDrainPct) : 0),
    0
  );
  const maxWeeklyValue = weeklyHistory.reduce((maxVal, item) => {
    const val =
      weeklyMetric === 'usage'
        ? Math.max(0, item.usageSeconds || 0)
        : Math.max(0, item.batteryDrainPct || 0);
    return Math.max(maxVal, val);
  }, 0);

  // Charge cycles & last full charge
  const chargeCyclesValue =
    isFiniteNum(snapshot?.chargeCycles) && snapshot!.chargeCycles >= 0
      ? snapshot!.chargeCycles
      : isFiniteNum(telemetry.equivalentCycles) && telemetry.equivalentCycles >= 0
        ? telemetry.equivalentCycles
        : null;
  const chargeCyclesText =
    chargeCyclesValue !== null
      ? `${chargeCyclesValue.toFixed(1)} ${t.battery.chargeCyclesUnit}`
      : t.battery.unrecorded;
  const lastFullChargeText = formatLastFullCharge(snapshot?.lastFullChargeAt);

  return (
    <section className="py-10 xl:py-12 space-y-14 xl:space-y-16">
      {/* Section 1: Battery Diagnostics (Virtual BMS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1 space-y-3">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.battery.sectionDiagnostics}
          </h2>

          <div className="pt-1 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-medium tabular-nums text-xs">
              <div className="inline-flex items-center gap-2 text-[#F4F4F6]">
                <span
                  className="relative inline-flex items-center justify-center w-2 h-2 shrink-0"
                  aria-hidden="true"
                >
                  <span
                    className="absolute inset-0 rounded-full pointer-events-none animate-bms-dot-ripple"
                    style={{ backgroundColor: confidenceMeta.colorHex }}
                  />
                  <span
                    className="relative block w-2 h-2 rounded-full"
                    style={{ backgroundColor: confidenceMeta.colorHex }}
                  />
                </span>
                <span>{confidenceMeta.label}</span>
              </div>

              <div className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
                <span>
                  {t.battery.accuracyLabel}{' '}
                  <span className="font-semibold text-[#F4F4F6]">
                    {clampedAccuracyPct !== null ? `${clampedAccuracyPct}%` : '--%'}
                  </span>
                </span>
                <HelpTooltip text={t.battery.help.accuracy} label={t.battery.accuracyLabel} />
              </div>
            </div>

            {unplugGuardRemSec > 0 && (
              <div className="font-semibold tabular-nums text-xs text-[#FF5500] pt-0.5">
                {t.battery.unplugGuard(unplugGuardRemSec)}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 space-y-8 pt-1">
          {/* Core 3 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-10 xl:gap-x-12 gap-y-8">
            {/* 1) Estimated Remaining Runtime / Remaining Charge Time */}
            {(() => {
              const isChargeMode =
                telemetry.isCharging ||
                (telemetry.wiredConnected && telemetry.chargeStatus === 'Done');

              if (!isChargeMode) {
                return (
                  <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
                    <div className="text-xs font-medium text-[#A1A1AA]">{t.battery.remainingRuntime}</div>
                    <div className="tabular-nums text-2xl font-semibold tracking-tight text-[#F4F4F6]">
                      {remainingHoursText}
                    </div>
                  </div>
                );
              }

              const chargeStatus = telemetry.chargeStatus;
              const chargePauseReason = telemetry.chargePauseReason;
              const estFullMins = telemetry.estimatedChargeMinutes;
              const estTargetMins = telemetry.estimatedChargeMinutesToTarget;
              const targetPct = Math.min(
                99,
                Math.max(50, Math.round(settings.chargeTargetPct ?? 80))
              );

              let mainChargeText: string;
              if (chargeStatus === 'Done') {
                mainChargeText = t.battery.chargeDone;
              } else if (chargeStatus === 'Finishing' && estFullMins === 0) {
                mainChargeText = t.battery.chargeFinishingSoon;
              } else if (chargeStatus === 'Paused' && chargePauseReason === 'NotCharging') {
                mainChargeText = t.battery.chargePaused;
              } else if (estFullMins != null && Number.isFinite(estFullMins)) {
                mainChargeText = formatChargeMinutes(estFullMins, lang);
              } else {
                mainChargeText = t.common.measuringEllipsis;
              }

              let subChargeText: string;
              if (settings.chargeTargetEnabled) {
                if (estTargetMins === 0) {
                  subChargeText = t.battery.chargeTargetReached(targetPct);
                } else if (estTargetMins != null && Number.isFinite(estTargetMins)) {
                  subChargeText = t.battery.chargeTargetUntil(
                    targetPct,
                    formatChargeMinutes(estTargetMins, lang)
                  );
                } else {
                  subChargeText = t.battery.chargeTargetUntil(
                    targetPct,
                    t.common.measuringEllipsis
                  );
                }
              } else {
                subChargeText = t.battery.chargeFullSub;
              }

              return (
                <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
                  <div className="text-xs font-medium text-[#A1A1AA]">{t.battery.remainingChargeTime}</div>
                  <div className="tabular-nums text-2xl font-semibold tracking-tight text-[#F4F4F6]">
                    {mainChargeText}
                  </div>
                  <div className="tabular-nums text-xs font-medium text-[#A1A1AA]">
                    {subChargeText}
                  </div>
                </div>
              );
            })()}

            {/* 2) Precision Battery Level */}
            <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA]">
                <span>{t.battery.precisionBattery}</span>
                <HelpTooltip
                  text={t.battery.help.precisionBattery}
                  label={t.battery.precisionBattery}
                />
              </div>
              <div className="tabular-nums text-2xl font-semibold tracking-tight text-[#F4F4F6]">
                {virtualBatteryPercentText}
              </div>
              <div className="tabular-nums text-xs font-medium text-[#A1A1AA]">
                {t.battery.deviceReported}: {displayBatteryPercentText}
              </div>
            </div>

            {/* 3) Today's Usage & Drain */}
            <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA]">
                <span>{t.battery.todayUsage}</span>
                <HelpTooltip text={t.battery.help.todayUsage} label={t.battery.todayUsage} />
              </div>
              <div className="tabular-nums text-2xl font-semibold tracking-tight text-[#F4F4F6]">
                {todayUsageText}
              </div>
              <div className="tabular-nums text-xs font-medium text-[#A1A1AA]">{todayDrainText}</div>
            </div>
          </div>

          {/* Estimate Basis Card */}
          <div
            data-testid="battery-estimate-basis-card"
            className="border border-white/[0.08] bg-white/[0.02] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-[#D4D4D8]">
                {t.battery.estimateBasisTitle}
              </span>
              <span className="text-xs font-medium text-[#A1A1AA] tabular-nums">
                {formatHzShort(basisPollingHz)} · {basisModeLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-white/[0.06]">
              <div className="space-y-1">
                <div className="text-xs font-medium text-[#A1A1AA]">
                  {t.battery.estimateBasisPollingMode}
                </div>
                <div className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                  {formatHzShort(basisPollingHz)} · {basisModeLabel}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium text-[#A1A1AA]">
                  {t.battery.estimateBasisOfficial1k}
                </div>
                <div className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                  {isFiniteNum(basisOfficial1k)
                    ? formatRemainingHours(basisOfficial1k, { spaced: true, lang })
                    : '--'}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium text-[#A1A1AA]">
                  {t.battery.estimateBasisExpectedAtHz}
                </div>
                <div className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                  {isFiniteNum(basisExpectedAtHz)
                    ? formatRemainingHours(basisExpectedAtHz, { spaced: true, lang })
                    : '--'}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium text-[#A1A1AA]">
                  {t.battery.estimateBasisActiveDuty}
                </div>
                <div className="tabular-nums text-sm font-semibold text-[#F4F4F6]">
                  {isFiniteNum(basisActiveDutyPct) ? `${Math.round(basisActiveDutyPct)}%` : '--%'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: 7-Day Usage & Drain Chart + Charge Cycles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1 space-y-2">
          <h2 className="text-base font-medium text-[#F4F4F6]">{t.battery.weeklyTitle}</h2>
          {weeklyHistory.length > 0 && (
            <div className="pt-1 space-y-1 tabular-nums text-xs font-medium text-[#A1A1AA]">
              <div>
                {t.battery.weeklyTotalUsage}:{' '}
                <span className="font-semibold text-[#F4F4F6]">{formatDurationShort(totalWeeklyUsageSec)}</span>
              </div>
              <div>
                {t.battery.weeklyTotalDrain}:{' '}
                <span className="font-semibold text-[#F4F4F6]">-{totalWeeklyDrainPct.toFixed(1)}%</span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 xl:col-span-9 space-y-8 pt-1">
          {/* Weekly Bar Chart */}
          <div
            data-testid="battery-weekly-chart-card"
            className="border border-white/[0.08] bg-white/[0.02] p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center border border-white/[0.1] bg-[#111113]">
                <button
                  type="button"
                  data-testid="weekly-metric-usage-btn"
                  aria-pressed={weeklyMetric === 'usage'}
                  onClick={() => setWeeklyMetric('usage')}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    weeklyMetric === 'usage'
                      ? 'bg-[#FF5500] text-[#111113]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  {t.battery.weeklyModeUsage}
                </button>
                <button
                  type="button"
                  data-testid="weekly-metric-drain-btn"
                  aria-pressed={weeklyMetric === 'drain'}
                  onClick={() => setWeeklyMetric('drain')}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    weeklyMetric === 'drain'
                      ? 'bg-[#FF5500] text-[#111113]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  {t.battery.weeklyModeDrain}
                </button>
              </div>

              {/* Active/hovered day detail readout */}
              <div className="tabular-nums text-xs font-medium text-[#A1A1AA] min-h-[18px]">
                {hoveredDayIdx !== null && weeklyHistory[hoveredDayIdx] ? (
                  <span>
                    <span className="font-semibold text-[#F4F4F6] mr-2">
                      {weeklyHistory[hoveredDayIdx].date}
                    </span>
                    {t.battery.weeklyTooltipUsage(
                      formatDurationShort(weeklyHistory[hoveredDayIdx].usageSeconds)
                    )}{' '}
                    ·{' '}
                    {t.battery.weeklyTooltipDrain(
                      `${(weeklyHistory[hoveredDayIdx].batteryDrainPct || 0).toFixed(1)}%`
                    )}
                  </span>
                ) : null}
              </div>
            </div>

            {weeklyHistory.length === 0 ? (
              <div className="py-12 text-center text-xs font-medium text-[#A1A1AA]">
                {t.battery.weeklyNoData}
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-3 sm:gap-4 items-end h-44 pt-6">
                {weeklyHistory.map((item, idx) => {
                  const val =
                    weeklyMetric === 'usage'
                      ? Math.max(0, item.usageSeconds || 0)
                      : Math.max(0, item.batteryDrainPct || 0);
                  const heightPct =
                    maxWeeklyValue > 0 ? Math.max(6, Math.round((val / maxWeeklyValue) * 100)) : 4;
                  const isToday = idx === weeklyHistory.length - 1;
                  const isHovered = hoveredDayIdx === idx;
                  const valueLabel =
                    weeklyMetric === 'usage'
                      ? item.usageSeconds >= 3600
                        ? `${(item.usageSeconds / 3600).toFixed(1)}h`
                        : `${Math.round(item.usageSeconds / 60)}m`
                      : `${(item.batteryDrainPct || 0).toFixed(1)}%`;

                  return (
                    <button
                      key={item.date}
                      type="button"
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onMouseLeave={() => setHoveredDayIdx((prev) => (prev === idx ? null : prev))}
                      onFocus={() => setHoveredDayIdx(idx)}
                      onBlur={() => setHoveredDayIdx((prev) => (prev === idx ? null : prev))}
                      className="group h-full flex flex-col items-center justify-end gap-2 cursor-pointer focus-visible:outline-none"
                    >
                      <span
                        className={`tabular-nums text-[11px] font-semibold transition-colors ${
                          isHovered || isToday ? 'text-[#F4F4F6]' : 'text-[#A1A1AA]'
                        }`}
                      >
                        {valueLabel}
                      </span>
                      <div className="w-full flex-1 flex items-end justify-center bg-white/[0.03] border border-white/[0.05] overflow-hidden">
                        <motion.div
                          initial={false}
                          animate={{ height: `${heightPct}%` }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          className={`w-full transition-colors ${
                            isHovered
                              ? 'bg-[#FF5500]'
                              : isToday
                                ? 'bg-[#FF5500]/85'
                                : 'bg-white/25 group-hover:bg-[#FF5500]/70'
                          }`}
                        />
                      </div>
                      <span
                        className={`tabular-nums text-[11px] ${
                          isToday ? 'text-[#FF5500] font-semibold' : 'font-medium text-[#A1A1AA]'
                        }`}
                      >
                        {formatShortDateLabel(item.date)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Charge Cycles & Last Full Charge Summary Card */}
          <div
            data-testid="battery-charge-history-card"
            className="grid grid-cols-1 sm:grid-cols-2 gap-6 border border-white/[0.08] bg-white/[0.02] p-5"
          >
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">{t.battery.chargeCyclesLabel}</div>
              <div className="tabular-nums text-xl font-semibold tracking-tight text-[#F4F4F6]">
                {chargeCyclesText}
              </div>
            </div>

            <div className="sm:border-l sm:border-white/[0.08] sm:pl-6 space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">{t.battery.lastFullChargeLabel}</div>
              <div className="tabular-nums text-xl font-semibold tracking-tight text-[#F4F4F6]">
                {lastFullChargeText}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Battery Notification Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.battery.sectionNotifications}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* Low Battery Windows Notification */}
          <div className="pt-1 pb-5">
            <div className="flex items-center justify-between gap-8">
              <span className="text-base font-medium text-[#F4F4F6]">
                {t.battery.lowBatteryNotify}
              </span>
              <button
                type="button"
                role="switch"
                aria-label={t.battery.lowBatteryNotify}
                aria-checked={settings.lowBatteryNotify}
                onClick={() => onUpdateSettings({ lowBatteryNotify: !settings.lowBatteryNotify })}
                className="shrink-0 flex items-center gap-3 font-semibold text-xs cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`inline-block w-8 text-right ${
                    settings.lowBatteryNotify ? 'text-[#FF5500]' : 'text-[#A1A1AA]'
                  }`}
                >
                  {settings.lowBatteryNotify ? t.common.on : t.common.off}
                </span>
                <span
                  className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                    settings.lowBatteryNotify
                      ? 'border-[#FF5500] bg-[#FF5500]/15'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{
                      x: settings.lowBatteryNotify ? 20 : 3,
                      backgroundColor: settings.lowBatteryNotify ? '#FF5500' : '#8E8E96',
                    }}
                    transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                    className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                  />
                </span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {settings.lowBatteryNotify && (
                <motion.div
                  key="low-battery-threshold-panel"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-[#A1A1AA]">
                        {t.battery.lowBatteryThreshold}
                      </div>
                      <div className="inline-block min-w-[4ch] tabular-nums text-2xl font-semibold tracking-tight text-[#F4F4F6]">
                        {Math.min(99, Math.max(1, settings.lowBatteryThreshold))}%
                      </div>
                    </div>

                    <div className="flex-1 max-w-xl flex items-center gap-3 font-medium tabular-nums text-xs text-[#A1A1AA]">
                      <span>1%</span>
                      <input
                        type="range"
                        min={1}
                        max={99}
                        step={1}
                        aria-label={t.battery.lowBatteryThresholdAria}
                        value={Math.min(99, Math.max(1, settings.lowBatteryThreshold))}
                        onChange={(e) =>
                          onUpdateSettings({
                            lowBatteryThreshold: Math.min(99, Math.max(1, Number(e.target.value))),
                          })
                        }
                        className="industrial-slider flex-1"
                      />
                      <span>99%</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Full Charge Windows Notification */}
          <div className="py-5 flex items-center justify-between gap-8">
            <span className="text-base font-medium text-[#F4F4F6]">
              {t.battery.fullBatteryNotify}
            </span>
            <button
              type="button"
              role="switch"
              aria-label={t.battery.fullBatteryNotify}
              aria-checked={settings.fullBatteryNotify}
              onClick={() => onUpdateSettings({ fullBatteryNotify: !settings.fullBatteryNotify })}
              className="shrink-0 flex items-center gap-3 font-semibold text-xs cursor-pointer focus-visible:outline-none"
            >
              <span
                className={`inline-block w-8 text-right ${
                  settings.fullBatteryNotify ? 'text-[#FF5500]' : 'text-[#A1A1AA]'
                }`}
              >
                {settings.fullBatteryNotify ? t.common.on : t.common.off}
              </span>
              <span
                className={`block w-9 h-4 relative border transition-colors duration-200 shrink-0 ${
                  settings.fullBatteryNotify
                    ? 'border-[#FF5500] bg-[#FF5500]/15'
                    : 'border-white/25 bg-transparent'
                }`}
              >
                <motion.span
                  initial={false}
                  animate={{
                    x: settings.fullBatteryNotify ? 20 : 3,
                    backgroundColor: settings.fullBatteryNotify ? '#FF5500' : '#8E8E96',
                  }}
                  transition={{ type: 'spring', stiffness: 520, damping: 35 }}
                  className="block absolute left-0 top-[2px] w-2.5 h-2.5"
                />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Subtle footer link for changing BMS log folder */}
      <div className="pt-4 border-t border-white/[0.06] flex items-center justify-end gap-3">
        {logDirChangedToast && (
          <span className="text-xs font-medium text-[#22C55E]">{t.battery.logFolderUpdated}</span>
        )}
        <button
          type="button"
          data-testid="battery-change-log-dir-link"
          onClick={() => void handleChangeLogDir()}
          className="inline-flex items-center gap-1.5 text-xs text-[#71717A] hover:text-[#D4D4D8] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>{t.battery.changeLogFolderLink}</span>
        </button>
      </div>
    </section>
  );
};
