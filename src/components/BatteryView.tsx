import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BmsUsageSnapshot,
  DeviceSettings,
  MouseSpec,
  MouseTelemetry,
} from '../types/mouse';
import { mouseApi, resolveDeviceSpec } from '../services/mouseApi';
import {
  formatChargeMinutes,
  formatDurationHms,
  formatRemainingHours,
} from '../utils/formatTime';
import { useI18n } from '../i18n';
import { HelpTooltip } from './HelpTooltip';

interface BatteryViewProps {
  telemetry: MouseTelemetry;
  deviceSpec?: MouseSpec;
  settings: DeviceSettings;
  onUpdateSettings: (patch: Partial<DeviceSettings>) => void;
}

export const BatteryView: React.FC<BatteryViewProps> = ({
  telemetry,
  deviceSpec,
  settings,
  onUpdateSettings,
}) => {
  const { lang, t } = useI18n();
  const [snapshot, setSnapshot] = useState<BmsUsageSnapshot | null>(null);
  const spec = resolveDeviceSpec(telemetry, deviceSpec);
  const supportsHighPolling = spec.maxPollingHzWireless > 1000;
  const supportsHyperMode = spec.supportsHyperMode;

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

  const remainingHoursText = isFiniteNum(telemetry.remainingHours)
    ? formatRemainingHours(telemetry.remainingHours, { spaced: true, lang })
    : t.common.measuring;
  const rawPredictedHoursText = isFiniteNum(telemetry.remainingHoursActive)
    ? formatRemainingHours(telemetry.remainingHoursActive, { spaced: true, lang })
    : '--';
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
  const currentDrawMaText = isFiniteNum(telemetry.currentDrawMa)
    ? `${telemetry.currentDrawMa.toFixed(2)} mA`
    : '--';
  const rawSensorPowerState =
    typeof telemetry.sensorPowerState === 'string' && telemetry.sensorPowerState.trim().length > 0
      ? telemetry.sensorPowerState.trim()
      : '';
  const sensorPowerStateText = rawSensorPowerState
    ? !supportsHighPolling && !supportsHyperMode
      ? rawSensorPowerState.replace(/\s*(8K|20K|HYPER|·)+/gi, '').trim() || '--'
      : rawSensorPowerState
    : '--';
  const batteryHealthPct = telemetry.batteryHealthPct;
  const batteryHealthStatus = telemetry.batteryHealthStatus ?? 'Uncalibrated';
  const hasValidSoh =
    isFiniteNum(batteryHealthPct) && batteryHealthStatus !== 'Uncalibrated';
  const batteryHealthValueText = hasValidSoh ? `${batteryHealthPct.toFixed(1)}%` : '--';
  const batteryHealthStatusLabel =
    batteryHealthStatus === 'Calibrated'
      ? t.battery.sohStatus.Calibrated
      : batteryHealthStatus === 'Provisional'
        ? t.battery.sohStatus.Provisional
        : t.battery.sohStatus.Uncalibrated;
  const estimatedCapacityMahText = isFiniteNum(telemetry.estimatedCapacityMah)
    ? `${telemetry.estimatedCapacityMah} mAh`
    : '--';
  const internalResistanceMohmText = isFiniteNum(telemetry.internalResistanceMohm)
    ? `${telemetry.internalResistanceMohm} mΩ`
    : '--';
  const bmsConfidence = telemetry.bmsConfidence;

  const confidenceMeta =
    bmsConfidence === 'Low'
      ? {
          colorHex: '#EF4444',
          label: t.battery.confidence.Low,
          help: t.battery.help.confidenceLow,
        }
      : bmsConfidence === 'Calibrating'
        ? {
            colorHex: '#22C55E',
            label: t.battery.confidence.Calibrating,
            help: t.battery.help.confidenceCalibrating,
          }
        : bmsConfidence === 'Locked'
          ? {
              colorHex: '#22C55E',
              label: t.battery.confidence.Locked,
              help: t.battery.help.confidenceLocked,
            }
          : {
              colorHex: '#8E8E96',
              label: t.battery.confidence.Unknown,
              help: t.battery.help.confidenceUnknown,
            };

  const clampedAccuracyPct = isFiniteNum(snapshot?.accuracyPct)
    ? Math.min(100, Math.max(0, Math.round(snapshot!.accuracyPct!)))
    : null;

  const dPredPct = isFiniteNum(snapshot?.dPred) ? Math.round(snapshot!.dPred * 100) : null;
  const dShortPct = isFiniteNum(snapshot?.dShort) ? Math.round(snapshot!.dShort * 100) : null;
  const dLongPct = isFiniteNum(snapshot?.dLong) ? Math.round(snapshot!.dLong * 100) : null;
  const fSleepPct = isFiniteNum(snapshot?.fSleep) ? Math.round(snapshot!.fSleep * 100) : null;
  const iEwmaMaText = isFiniteNum(snapshot?.iEwmaMa)
    ? `${snapshot!.iEwmaMa.toFixed(2)} mA`
    : '--';
  const unplugGuardRemSec = isFiniteNum(snapshot?.unplugGuardRemSec)
    ? snapshot!.unplugGuardRemSec
    : 0;

  const liveActiveSecText = isFiniteNum(snapshot?.cumActiveSec)
    ? formatDurationHms(snapshot!.cumActiveSec, lang)
    : '--';
  const livePktsText = isFiniteNum(snapshot?.cumPkts)
    ? `${snapshot!.cumPkts.toLocaleString()} pkts`
    : '--';
  const liveL1CountsText = isFiniteNum(snapshot?.cumL1Counts)
    ? snapshot!.cumL1Counts.toLocaleString()
    : '--';
  const liveClicksText = isFiniteNum(snapshot?.cumClicks)
    ? snapshot!.cumClicks.toLocaleString()
    : '--';
  const liveScrollsText = isFiniteNum(snapshot?.cumScrolls)
    ? snapshot!.cumScrolls.toLocaleString()
    : '--';
  const idleGapSecText = isFiniteNum(snapshot?.idleGapSec)
    ? `${snapshot!.idleGapSec.toFixed(1)}${lang === 'ja' ? ' 秒' : 's'}`
    : '--';
  const activeDpiText = isFiniteNum(snapshot?.activeDpi) ? String(snapshot!.activeDpi) : '--';
  const pollingRateSummaryText =
    snapshot && isFiniteNum(snapshot.cfgHz)
      ? supportsHyperMode
        ? `${snapshot.cfgHz} Hz · ${
            snapshot.fps20k && spec.supports20kFps
              ? t.battery.pollingModeTag.fps20k
              : snapshot.hyperMode
                ? t.battery.pollingModeTag.hyper
                : t.battery.pollingModeTag.normal
          }`
        : `${snapshot.cfgHz} Hz`
      : '--';

  const currentLogFileText = snapshot?.currentDate
    ? `bms_ticks_${snapshot.currentDate}.csv`
    : '--';
  const logDirText = snapshot?.logDir || '--';
  const rawBands = snapshot?.bands ?? [];
  const bands = rawBands.filter((b) => {
    if (b.key === 'LowHzComp') return supportsHyperMode;
    if (b.key === 'HighHzStd') return supportsHighPolling;
    if (b.key === 'HighHzComp') return supportsHighPolling && supportsHyperMode;
    return true;
  });

  return (
    <section className="py-10 xl:py-12 space-y-14 xl:space-y-16">
      {/* セクション1：バッテリー診断 (Virtual BMS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1 space-y-3">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.battery.sectionDiagnostics}
          </h2>

          <div className="pt-1 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono tabular-nums text-xs">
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

              <div className="inline-flex items-center gap-1.5 text-[#8E8E96]">
                <span>
                  {t.battery.accuracyLabel}{' '}
                  <span className="text-[#F4F4F6]">
                    {clampedAccuracyPct !== null ? `${clampedAccuracyPct}%` : '--%'}
                  </span>
                </span>
                <HelpTooltip
                  text={t.battery.help.accuracy}
                  label={t.battery.accuracyLabel}
                />
              </div>
            </div>

            {unplugGuardRemSec > 0 && (
              <div className="font-mono tabular-nums text-xs text-[#FF5500] pt-0.5">
                {t.battery.unplugGuard(unplugGuardRemSec)}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-x-10 xl:gap-x-12 gap-y-8 pt-1">
          {/* 1) 推定残り駆動時間 / 推定残り充電時間 */}
          {(() => {
            const isChargeMode =
              telemetry.isCharging ||
              (telemetry.wiredConnected && telemetry.chargeStatus === 'Done');

            if (!isChargeMode) {
              return (
                <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
                  <div className="text-xs text-[#8E8E96]">{t.battery.remainingRuntime}</div>
                  <div className="font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                    {remainingHoursText}
                  </div>
                  <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
                    {t.battery.rawPrediction}: {rawPredictedHoursText}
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
                <div className="text-xs text-[#8E8E96]">{t.battery.remainingChargeTime}</div>
                <div className="font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                  {mainChargeText}
                </div>
                <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
                  {subChargeText}
                </div>
              </div>
            );
          })()}

          {/* 2) 精密バッテリー残量 */}
          <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs text-[#8E8E96]">
              <span>{t.battery.precisionBattery}</span>
              <HelpTooltip
                text={t.battery.help.precisionBattery}
                label={t.battery.precisionBattery}
              />
            </div>
            <div className="font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
              {virtualBatteryPercentText}
            </div>
            <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
              {t.battery.deviceReported}: {displayBatteryPercentText}
            </div>
          </div>

          {/* 3) リアルタイム消費電流 */}
          <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
            <div className="text-xs text-[#8E8E96]">{t.battery.realtimeDraw}</div>
            <div className="font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
              {currentDrawMaText}
            </div>
            <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
              {t.battery.powerState}: {sensorPowerStateText} · {t.battery.averageDraw} {iEwmaMaText}
            </div>
          </div>

          {/* 4) バッテリー寿命 (SOH) */}
          <div className="pb-6 border-b border-white/[0.08] space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#8E8E96]">
              <div className="flex items-center gap-1.5">
                <span>{t.battery.batteryHealth}</span>
                <HelpTooltip
                  text={t.battery.help.batteryHealth}
                  label={t.battery.batteryHealth}
                />
              </div>
              <span className="font-mono tabular-nums text-[11px] text-[#8E8E96]">
                {batteryHealthStatusLabel}
              </span>
            </div>
            <div className="font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
              {batteryHealthValueText}
            </div>
            <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
              {t.battery.effectiveCapacity}: {estimatedCapacityMahText} ·{' '}
              {t.battery.internalResistance}: {internalResistanceMohmText}
            </div>
          </div>
        </div>
      </div>

      {/* セクション2：マウスの使用状況 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1 space-y-3">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.battery.sectionUsage}
          </h2>
          <div className="pt-1 space-y-1.5 font-mono tabular-nums text-[11px] text-white/40 leading-relaxed">
            <div>
              {t.battery.todayLog}: {currentLogFileText}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="break-all">
                {t.battery.logDir}: {logDirText}
              </span>
              <button
                type="button"
                onClick={() => void handleChangeLogDir()}
                className="text-[11px] font-mono px-2 py-0.5 border border-white/15 text-white/65 hover:text-[#FF5500] hover:border-[#FF5500]/60 transition-colors cursor-pointer shrink-0 focus-visible:outline-none"
              >
                {t.common.change}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 space-y-10 pt-1">
          {/* マウスの稼働率プログレスバー */}
          <div className="pb-6 border-b border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div className="flex items-baseline gap-3">
                <span className="text-xs text-[#8E8E96]">{t.battery.activityRate}</span>
                <span className="font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                  {dPredPct !== null ? `${dPredPct}%` : '--%'}
                </span>
              </div>
              <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
                {t.battery.shortTerm}: {dShortPct !== null ? `${dShortPct}%` : '--%'} /{' '}
                {t.battery.longTerm}: {dLongPct !== null ? `${dLongPct}%` : '--%'}
              </div>
            </div>
            <div className="w-full h-1.5 bg-white/[0.08] overflow-hidden">
              <motion.div
                initial={false}
                animate={{ width: `${Math.min(100, Math.max(0, dPredPct ?? 0))}%` }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="h-full bg-[#FF5500]"
              />
            </div>
          </div>

          {/* ライブセッション統計（3項目グリッド） */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-6 pb-6 border-b border-white/[0.08]">
            <div className="space-y-1.5">
              <div className="text-xs text-[#8E8E96]">{t.battery.sessionActiveTime}</div>
              <div className="font-mono tabular-nums text-lg font-light text-[#F4F4F6]">
                {liveActiveSecText}
              </div>
              <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
                {t.battery.clicksAndScrolls(liveClicksText, liveScrollsText)}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-[#8E8E96]">{t.battery.packetsLabel}</div>
              <div className="font-mono tabular-nums text-lg font-light text-[#F4F4F6]">
                {livePktsText}
              </div>
              <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
                {t.battery.movementCounts}: {liveL1CountsText} · DPI {activeDpiText}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-[#8E8E96]">{t.battery.currentPollingRate}</div>
              <div className="font-mono tabular-nums text-lg font-light text-[#F4F4F6]">
                {pollingRateSummaryText}
              </div>
              <div className="font-mono tabular-nums text-xs text-[#8E8E96]">
                {t.battery.idleAndSleep(
                  idleGapSecText,
                  fSleepPct !== null ? `${fSleepPct}%` : '--%'
                )}
              </div>
            </div>
          </div>

          {/* モード別の学習状況：全4行の縦列がピシッと揃う12カラム固定比率グリッド */}
          <div className="space-y-2">
            <div className="text-xs text-[#8E8E96]">{t.battery.perModeLearning}</div>
            {bands.length === 0 ? (
              <div className="py-4 border-b border-white/[0.08] font-mono text-xs text-[#8E8E96]">
                {t.battery.learningEmpty}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] border-b border-white/[0.08]">
                {bands.map((band) => {
                  const localizedBandLabel = t.battery.bandLabels[band.key] ?? band.label;
                  return (
                    <div
                      key={band.key}
                      className="py-3 grid grid-cols-12 items-center gap-4 text-xs"
                    >
                      <div className="col-span-4 flex items-center gap-2.5 whitespace-nowrap min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            band.active ? 'bg-[#FF5500]' : 'bg-white/15'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-[#F4F4F6] truncate">{localizedBandLabel}</span>
                        {band.active && (
                          <span className="font-mono text-[10px] text-[#FF5500] shrink-0">
                            {t.battery.bandInUse}
                          </span>
                        )}
                      </div>

                      <div className="col-span-3 font-mono tabular-nums text-right text-[#F4F4F6] whitespace-nowrap">
                        {t.battery.bandCapacity}{' '}
                        {isFiniteNum(band.qEffMah) ? `${band.qEffMah.toFixed(1)} mAh` : '--'}
                      </div>

                      <div className="col-span-3 font-mono tabular-nums text-right text-[#8E8E96] whitespace-nowrap">
                        {t.battery.bandTraffic}{' '}
                        {isFiniteNum(band.rho) ? `${(band.rho * 100).toFixed(1)}%` : '--%'}
                      </div>

                      <div className="col-span-2 font-mono tabular-nums text-right text-[#8E8E96] whitespace-nowrap">
                        {t.battery.bandUpdates(
                          isFiniteNum(band.updateCount) ? String(band.updateCount) : '--'
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* セクション3：バッテリー通知設定 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
        <div className="lg:col-span-4 xl:col-span-3 pt-1">
          <h2 className="text-base font-medium text-[#F4F4F6]">
            {t.battery.sectionNotifications}
          </h2>
        </div>

        <div className="lg:col-span-8 xl:col-span-9 divide-y divide-white/[0.08]">
          {/* バッテリー低下時の Windows 通知 */}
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
                className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`inline-block w-8 text-right ${
                    settings.lowBatteryNotify ? 'text-[#FF5500]' : 'text-[#8E8E96]'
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

            {/* 通知しきい値スライダー (1%〜99% 自由設定) */}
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
                      <div className="text-xs text-[#8E8E96]">
                        {t.battery.lowBatteryThreshold}
                      </div>
                      <div className="inline-block min-w-[4ch] font-mono tabular-nums text-2xl font-light text-[#F4F4F6]">
                        {Math.min(99, Math.max(1, settings.lowBatteryThreshold))}%
                      </div>
                    </div>

                    <div className="flex-1 max-w-xl flex items-center gap-3 font-mono tabular-nums text-xs text-[#8E8E96]">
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

          {/* 充電完了時の Windows 通知（100% 到達時） */}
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
              className="shrink-0 flex items-center gap-3 font-mono text-xs cursor-pointer focus-visible:outline-none"
            >
              <span
                className={`inline-block w-8 text-right ${
                  settings.fullBatteryNotify ? 'text-[#FF5500]' : 'text-[#8E8E96]'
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
    </section>
  );
};
