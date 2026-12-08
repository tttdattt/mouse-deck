import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, X } from 'lucide-react';
import { ColorPresetItem, MouseDimensionsMm } from '../types/mouse';
import { Language, useI18n } from '../i18n';
import { TopDownMouseSilhouette } from './MouseSilhouette';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface HardwareSpecData {
  brand?: string | null;
  displayName?: string | null;
  imageUrl?: string | null;
  editionLabel?: string | null;
  sensor?: string | null;
  maxIps?: number | null;
  maxAccelG?: number | null;
  mcu?: string | null;
  mainSwitch?: string | null;
  encoder?: string | null;
  weightGrams?: number | null;
  weightLabel?: string | null;
  dimensionsMm?: MouseDimensionsMm | null;
  shape?: string | null;
  sizeClass?: string | null;
  shellMaterial?: string | null;
  coating?: string | null;
  feet?: string | null;
  buttonCount?: number | null;
  connectivity?: string[] | null;
  supportsBluetooth?: boolean | null;
  bluetoothVersion?: string | null;
  maxPollingHzWireless?: number | null;
  maxPollingHzWired?: number | null;
  minDpi?: number | null;
  maxDpi?: number | null;
  dpiStep?: number | null;
  batteryCapacityMah?: number | null;
  officialMaxHours1000Hz?: number | null;
  includedDongle?: string | null;
  releaseYear?: number | null;
  bmsCalibrationTier?: 'empirical' | 'spec_baseline' | string | null;
}

export interface SpecRow {
  key: string;
  label: string;
  value: string;
  mono?: boolean;
}

function nonEmpty(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function finitePos(val: number | null | undefined): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

function formatPollingRate(hz: number): string {
  if (hz >= 1000) {
    if (hz % 1000 === 0) {
      return `${hz / 1000}K`;
    }
    return `${Number((hz / 1000).toFixed(1))}K`;
  }
  return `${Math.round(hz)} Hz`;
}

export function formatMouseShape(shape: string | null | undefined, lang: Language): string | null {
  const raw = nonEmpty(shape);
  if (!raw) return null;
  const key = raw.toLowerCase().replace(/[\s_-]+/g, '');
  if (
    key === 'symmetrical' ||
    key === 'symmetric' ||
    key === 'ambidextrous' ||
    key === '左右対称' ||
    key === '対称'
  ) {
    return lang === 'ja' ? '左右対称' : 'Symmetrical';
  }
  if (
    key === 'ergonomic' ||
    key === 'ergo' ||
    key === 'asymmetrical' ||
    key === 'asymmetric' ||
    key === 'righthanded' ||
    key === 'エルゴノミクス' ||
    key === 'エルゴ' ||
    key === '非対称' ||
    key === '右手用'
  ) {
    return lang === 'ja' ? 'エルゴノミクス' : 'Ergonomic';
  }
  if (key === 'fingertip' || key === 'つまみ持ち専用' || key === 'つまみ持ち') {
    return lang === 'ja' ? 'つまみ持ち専用' : 'Fingertip';
  }
  return raw;
}

export function formatMouseSizeClass(
  sizeClass: string | null | undefined,
  lang: Language
): string | null {
  const raw = nonEmpty(sizeClass);
  if (!raw) return null;
  const key = raw.toLowerCase().replace(/[\s_/-]+/g, '');
  if (
    key === 'mini' ||
    key === 'xs' ||
    key === 'extrasmall' ||
    key === 'ultrasmall' ||
    key === '超小型'
  ) {
    return lang === 'ja' ? '超小型' : 'Mini';
  }
  if (key === 'small' || key === 's' || key === 'compact' || key === '小型') {
    return lang === 'ja' ? '小型' : 'Small';
  }
  if (key === 'smallmedium' || key === 'sm' || key === '小中型' || key === '小〜中型') {
    return lang === 'ja' ? '小〜中型' : 'Small–Medium';
  }
  if (key === 'medium' || key === 'm' || key === 'mid' || key === '中型') {
    return lang === 'ja' ? '中型' : 'Medium';
  }
  if (key === 'mediumlarge' || key === 'ml' || key === '中大型' || key === '中〜大型') {
    return lang === 'ja' ? '中〜大型' : 'Medium–Large';
  }
  if (key === 'large' || key === 'l' || key === '大型') {
    return lang === 'ja' ? '大型' : 'Large';
  }
  return raw;
}

export function formatShapeSize(
  shape: string | null | undefined,
  sizeClass: string | null | undefined,
  lang: Language
): string | null {
  const parts = [formatMouseShape(shape, lang), formatMouseSizeClass(sizeClass, lang)].filter(
    (v): v is string => Boolean(v)
  );
  return parts.length > 0 ? parts.join(' / ') : null;
}

/**
 * Given a user search query and a device's variations, return the variation ID
 * that specifically matched the query (by `label` or `officialName`), or `null`
 * if the query only matched the device's base metadata (model/brand/sensor).
 */
export function findMatchingVariationId(
  query: string,
  variations: ColorPresetItem[] | null | undefined,
  baseHaystack?: string
): string | null {
  if (!variations || variations.length === 0) return null;
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const baseLower = (baseHaystack ?? '').toLowerCase();
  const specificTokens = baseLower
    ? tokens.filter((tok) => !baseLower.includes(tok))
    : tokens;

  if (specificTokens.length === 0) return null;

  let bestAllMatch: { id: string; totalMatches: number } | null = null;
  let bestPartialMatch: { id: string; specificMatches: number; totalMatches: number } | null =
    null;

  for (const v of variations) {
    const text = `${v.label} ${v.officialName ?? ''}`.toLowerCase();
    const specificMatches = specificTokens.filter((tok) => text.includes(tok)).length;
    if (specificMatches === 0) continue;

    const totalMatches = tokens.filter((tok) => text.includes(tok)).length;

    if (specificMatches === specificTokens.length) {
      if (!bestAllMatch || totalMatches > bestAllMatch.totalMatches) {
        bestAllMatch = { id: v.id, totalMatches };
      }
    } else if (
      !bestPartialMatch ||
      specificMatches > bestPartialMatch.specificMatches ||
      (specificMatches === bestPartialMatch.specificMatches &&
        totalMatches > bestPartialMatch.totalMatches)
    ) {
      bestPartialMatch = { id: v.id, specificMatches, totalMatches };
    }
  }

  return bestAllMatch?.id ?? bestPartialMatch?.id ?? null;
}

function formatConnectivityValue(
  connectivity: string[] | null | undefined,
  supportsBluetooth: boolean | null | undefined,
  bluetoothVersion: string | null | undefined,
  lang: Language
): string | null {
  const wiredLabel = lang === 'ja' ? '有線' : 'Wired';
  const wirelessLabel = lang === 'ja' ? '2.4GHz 無線' : '2.4GHz Wireless';
  const btVer = nonEmpty(bluetoothVersion);
  const btLabel = btVer ? `Bluetooth ${btVer}` : 'Bluetooth';

  const normalizedSet = new Set<string>();
  const ordered: string[] = [];

  const pushUnique = (token: string) => {
    if (!normalizedSet.has(token)) {
      normalizedSet.add(token);
      ordered.push(token);
    }
  };

  if (Array.isArray(connectivity) && connectivity.length > 0) {
    for (const raw of connectivity) {
      if (typeof raw !== 'string') continue;
      const lower = raw.trim().toLowerCase();
      if (!lower) continue;
      if (lower.includes('bluetooth') || lower === 'bt' || lower === 'ble') {
        pushUnique(btLabel);
      } else if (
        lower.includes('wireless') ||
        lower.includes('2.4') ||
        lower.includes('dongle') ||
        lower.includes('rf') ||
        lower.includes('無線')
      ) {
        pushUnique(wirelessLabel);
      } else if (
        lower === 'wired' ||
        lower.includes('wired') ||
        lower.includes('usb') ||
        lower === '有線'
      ) {
        pushUnique(wiredLabel);
      } else {
        pushUnique(raw.trim());
      }
    }
  }

  if (supportsBluetooth && !ordered.some((v) => v.toLowerCase().includes('bluetooth'))) {
    pushUnique(btLabel);
  }

  return ordered.length > 0 ? ordered.join(' / ') : null;
}

export function buildHardwareSpecRows(
  spec: HardwareSpecData | null | undefined,
  editionLabel: string | null | undefined,
  lang: Language,
  labels: {
    edition: string;
    brand: string;
    sensor: string;
    trackingSpeed: string;
    mcu: string;
    mainSwitch: string;
    encoder: string;
    weight: string;
    dimensions: string;
    shapeSize: string;
    shellMaterial: string;
    coating: string;
    feet: string;
    buttonCount: string;
    connectivity: string;
    maxPolling: string;
    dpiRange: string;
    batteryCapacity: string;
    officialRuntime: string;
    includedDongle: string;
    releaseYear: string;
    wirelessShort: string;
    wiredShort: string;
    dpiStepSuffix: (step: number) => string;
    officialHoursValue: (hours: number) => string;
    buttonCountValue: (count: number) => string;
  }
): SpecRow[] {
  if (!spec && !nonEmpty(editionLabel)) return [];

  const rows: SpecRow[] = [];
  const effectiveEdition = nonEmpty(editionLabel) ?? nonEmpty(spec?.editionLabel);

  if (effectiveEdition) {
    rows.push({ key: 'edition', label: labels.edition, value: effectiveEdition });
  }

  const brand = nonEmpty(spec?.brand);
  if (brand) {
    rows.push({ key: 'brand', label: labels.brand, value: brand });
  }

  const sensor = nonEmpty(spec?.sensor);
  if (sensor) {
    rows.push({ key: 'sensor', label: labels.sensor, value: sensor, mono: true });
  }

  const maxIps = finitePos(spec?.maxIps);
  const maxAccelG = finitePos(spec?.maxAccelG);
  if (maxIps !== null || maxAccelG !== null) {
    const parts: string[] = [];
    if (maxIps !== null) parts.push(`${maxIps} IPS`);
    if (maxAccelG !== null) parts.push(`${maxAccelG} G`);
    rows.push({
      key: 'trackingSpeed',
      label: labels.trackingSpeed,
      value: parts.join(' / '),
      mono: true,
    });
  }

  const mcu = nonEmpty(spec?.mcu);
  if (mcu) {
    rows.push({ key: 'mcu', label: labels.mcu, value: mcu, mono: true });
  }

  const mainSwitch = nonEmpty(spec?.mainSwitch);
  if (mainSwitch) {
    rows.push({ key: 'mainSwitch', label: labels.mainSwitch, value: mainSwitch });
  }

  const encoder = nonEmpty(spec?.encoder);
  if (encoder) {
    rows.push({ key: 'encoder', label: labels.encoder, value: encoder });
  }

  const weightLabel = nonEmpty(spec?.weightLabel);
  const weightGrams = finitePos(spec?.weightGrams);
  if (weightLabel || weightGrams !== null) {
    rows.push({
      key: 'weight',
      label: labels.weight,
      value: weightLabel ?? `${weightGrams} g`,
      mono: true,
    });
  }

  const dims = spec?.dimensionsMm;
  if (
    dims &&
    typeof dims.length === 'number' &&
    Number.isFinite(dims.length) &&
    dims.length > 0 &&
    typeof dims.width === 'number' &&
    Number.isFinite(dims.width) &&
    dims.width > 0 &&
    typeof dims.height === 'number' &&
    Number.isFinite(dims.height) &&
    dims.height > 0
  ) {
    rows.push({
      key: 'dimensions',
      label: labels.dimensions,
      value: `${dims.length} × ${dims.width} × ${dims.height} mm`,
      mono: true,
    });
  }

  const shapeSizeValue = formatShapeSize(spec?.shape, spec?.sizeClass, lang);
  if (shapeSizeValue) {
    rows.push({
      key: 'shapeSize',
      label: labels.shapeSize,
      value: shapeSizeValue,
    });
  }

  const shellMaterial = nonEmpty(spec?.shellMaterial);
  if (shellMaterial) {
    rows.push({ key: 'shellMaterial', label: labels.shellMaterial, value: shellMaterial });
  }

  const coating = nonEmpty(spec?.coating);
  if (coating) {
    rows.push({ key: 'coating', label: labels.coating, value: coating });
  }

  const feet = nonEmpty(spec?.feet);
  if (feet) {
    rows.push({ key: 'feet', label: labels.feet, value: feet });
  }

  const buttonCount = finitePos(spec?.buttonCount);
  if (buttonCount !== null) {
    rows.push({
      key: 'buttonCount',
      label: labels.buttonCount,
      value: labels.buttonCountValue(buttonCount),
      mono: true,
    });
  }

  const connectivityStr = formatConnectivityValue(
    spec?.connectivity,
    spec?.supportsBluetooth,
    spec?.bluetoothVersion,
    lang
  );
  if (connectivityStr) {
    rows.push({ key: 'connectivity', label: labels.connectivity, value: connectivityStr });
  }

  const maxWirelessHz = finitePos(spec?.maxPollingHzWireless);
  const maxWiredHz = finitePos(spec?.maxPollingHzWired);
  if (maxWirelessHz !== null || maxWiredHz !== null) {
    const parts: string[] = [];
    if (maxWirelessHz !== null) {
      parts.push(`${labels.wirelessShort} ${formatPollingRate(maxWirelessHz)}`);
    }
    if (maxWiredHz !== null) {
      parts.push(`${labels.wiredShort} ${formatPollingRate(maxWiredHz)}`);
    }
    rows.push({
      key: 'maxPolling',
      label: labels.maxPolling,
      value: parts.join(' / '),
      mono: true,
    });
  }

  const maxDpi = finitePos(spec?.maxDpi);
  if (maxDpi !== null) {
    const minDpi = finitePos(spec?.minDpi) ?? 50;
    const dpiStep = finitePos(spec?.dpiStep);
    const rangeStr = `${minDpi.toLocaleString('en-US')}–${maxDpi.toLocaleString('en-US')} DPI`;
    rows.push({
      key: 'dpiRange',
      label: labels.dpiRange,
      value: dpiStep !== null ? `${rangeStr} (${labels.dpiStepSuffix(dpiStep)})` : rangeStr,
      mono: true,
    });
  }

  const batteryMah = finitePos(spec?.batteryCapacityMah);
  if (batteryMah !== null) {
    rows.push({
      key: 'batteryCapacity',
      label: labels.batteryCapacity,
      value: `${batteryMah.toLocaleString('en-US')} mAh`,
      mono: true,
    });
  }

  const officialHours = finitePos(spec?.officialMaxHours1000Hz);
  if (officialHours !== null) {
    rows.push({
      key: 'officialRuntime',
      label: labels.officialRuntime,
      value: labels.officialHoursValue(officialHours),
      mono: true,
    });
  }

  const includedDongle = nonEmpty(spec?.includedDongle);
  if (includedDongle) {
    rows.push({ key: 'includedDongle', label: labels.includedDongle, value: includedDongle });
  }

  const releaseYear = finitePos(spec?.releaseYear);
  if (releaseYear !== null) {
    rows.push({
      key: 'releaseYear',
      label: labels.releaseYear,
      value: String(Math.round(releaseYear)),
      mono: true,
    });
  }

  return rows;
}

export interface HardwareSpecsListProps {
  spec: HardwareSpecData | null | undefined;
  editionLabel?: string | null;
  compact?: boolean;
}

export const HardwareSpecsList: React.FC<HardwareSpecsListProps> = ({
  spec,
  editionLabel,
  compact = false,
}) => {
  const { lang, t } = useI18n();
  const rows = buildHardwareSpecRows(spec, editionLabel, lang, t.hardwareSpecs);

  if (rows.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-[#8E8E96]">
        {t.hardwareSpecs.empty}
      </div>
    );
  }

  return (
    <dl
      data-testid="hardware-specs-list"
      className={`grid grid-cols-1 ${
        compact ? 'sm:grid-cols-2 gap-x-8' : 'sm:grid-cols-2 gap-x-8'
      } border-t border-white/[0.06]`}
    >
      {rows.map((row) => (
        <div
          key={row.key}
          className={`flex items-baseline justify-between gap-4 border-b border-white/[0.06] ${
            compact ? 'py-2' : 'py-2.5'
          }`}
        >
          <dt className="text-xs text-[#8E8E96] shrink-0">{row.label}</dt>
          <dd
            title={row.value}
            className={`text-right text-xs text-[#F4F4F6] min-w-0 truncate ${
              row.mono ? 'font-mono tabular-nums' : 'font-medium'
            }`}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
};

export interface DeviceSpecsModalProps {
  open: boolean;
  displayName: string;
  brand?: string | null;
  editionLabel?: string | null;
  imageUrl?: string | null;
  bmsCalibrationTier?: 'empirical' | 'spec_baseline' | string | null;
  spec: HardwareSpecData | null | undefined;
  variations?: ColorPresetItem[] | null;
  initialVariationId?: string | null;
  onClose: () => void;
}

export const DeviceSpecsModal: React.FC<DeviceSpecsModalProps> = ({
  open,
  displayName,
  brand,
  editionLabel,
  imageUrl,
  bmsCalibrationTier,
  spec,
  variations,
  initialVariationId,
  onClose,
}) => {
  const { t } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);
  const [selectedVariationId, setSelectedVariationId] = useState<string | null>(null);

  const effectiveBrand = nonEmpty(brand) ?? nonEmpty(spec?.brand);
  const effectiveEdition = nonEmpty(editionLabel) ?? nonEmpty(spec?.editionLabel);
  const baseImage = nonEmpty(imageUrl) ?? nonEmpty(spec?.imageUrl);
  const effectiveCalibrationTier =
    nonEmpty(bmsCalibrationTier) ?? nonEmpty(spec?.bmsCalibrationTier);
  const isEmpiricalTier = effectiveCalibrationTier === 'empirical';
  const calibrationTierLabel = effectiveCalibrationTier
    ? isEmpiricalTier
      ? t.hardwareSpecs.tierEmpirical
      : t.hardwareSpecs.tierSpecBaseline
    : null;

  const validVariations = useMemo(() => {
    const filtered = Array.isArray(variations)
      ? variations.filter((v) => v && v.id && v.label)
      : [];
    if (filtered.length <= 1) return filtered;

    let defaultIdx = -1;
    if (baseImage) {
      defaultIdx = filtered.findIndex((v) => v.imageUrl === baseImage);
    }
    if (defaultIdx === -1 && effectiveEdition) {
      const target = effectiveEdition.toLowerCase();
      defaultIdx = filtered.findIndex((v) => v.label.trim().toLowerCase() === target);
    }

    if (defaultIdx > 0) {
      return [
        filtered[defaultIdx],
        ...filtered.slice(0, defaultIdx),
        ...filtered.slice(defaultIdx + 1),
      ];
    }
    return filtered;
  }, [variations, baseImage, effectiveEdition]);

  const defaultVariationId = validVariations[0]?.id ?? null;

  // Initialize selected variation when modal opens or device changes
  useEffect(() => {
    if (!open) return;
    if (validVariations.length > 0) {
      const matchedByInitial =
        initialVariationId && validVariations.some((v) => v.id === initialVariationId)
          ? initialVariationId
          : null;
      setSelectedVariationId(matchedByInitial ?? defaultVariationId);
    } else {
      setSelectedVariationId(null);
    }
    setImgFailed(false);
  }, [open, displayName, baseImage, initialVariationId, validVariations, defaultVariationId]);

  const selectedVariation = useMemo(
    () =>
      selectedVariationId
        ? validVariations.find((v) => v.id === selectedVariationId) ?? null
        : null,
    [selectedVariationId, validVariations]
  );

  const activeImage = nonEmpty(selectedVariation?.imageUrl) ?? baseImage;
  const activeVariationLabel = selectedVariation?.label ?? null;
  const activeOfficialName = nonEmpty(selectedVariation?.officialName);
  const activeDisplayName = activeOfficialName ?? displayName;
  const activeImageAlt = activeOfficialName
    ? activeOfficialName
    : activeVariationLabel
      ? `${displayName} — ${activeVariationLabel}`
      : displayName;

  useEffect(() => {
    setImgFailed(false);
  }, [activeImage]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const canResetToDefault = Boolean(
    defaultVariationId && selectedVariationId && selectedVariationId !== defaultVariationId
  );

  const showHeaderSubLabel =
    !activeOfficialName &&
    Boolean(activeVariationLabel || (effectiveEdition && !displayName.includes(effectiveEdition)));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="device-specs-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="device-specs-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            data-testid="device-specs-modal"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[680px] max-h-[86vh] flex flex-col bg-[#18181B] border border-white/[0.12] overflow-hidden"
          >
            <div className="h-[2px] w-full bg-[#FF5500] shrink-0" aria-hidden="true" />

            {/* Modal Header */}
            <div className="px-6 pt-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em]">
                  <span className="text-[#FF5500]">{t.hardwareSpecs.modalKicker}</span>
                  {effectiveBrand && (
                    <>
                      <span className="text-white/20" aria-hidden="true">/</span>
                      <span className="text-[#8E8E96] truncate">{effectiveBrand}</span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
                  <h3
                    id="device-specs-modal-title"
                    title={activeDisplayName}
                    className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6] leading-snug break-words"
                  >
                    {activeDisplayName}
                  </h3>
                  {calibrationTierLabel && (
                    <span
                      data-testid="device-specs-calibration-badge"
                      className={`inline-flex items-center px-2 py-0.5 text-[10px] font-mono tracking-[0.04em] whitespace-nowrap shrink-0 border ${
                        isEmpiricalTier
                          ? 'border-[#FF5500]/45 bg-[#FF5500]/10 text-[#FF5500]'
                          : 'border-white/[0.12] bg-white/[0.03] text-[#A1A1AA]'
                      }`}
                    >
                      {calibrationTierLabel}
                    </span>
                  )}
                </div>
                {showHeaderSubLabel && (
                  <div className="flex items-center gap-2 min-w-0">
                    {selectedVariation?.colorHex && (
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: selectedVariation.colorHex }}
                        aria-hidden="true"
                      />
                    )}
                    <p
                      data-testid="device-specs-active-variation"
                      className="text-xs text-[#A1A1AA] truncate"
                      title={activeVariationLabel ?? effectiveEdition ?? undefined}
                    >
                      {activeVariationLabel ?? effectiveEdition}
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label={t.common.close}
                onClick={onClose}
                className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto subtle-scrollbar px-6 py-5 space-y-5">
              {/* Visual Preview Banner */}
              <div className="relative w-full h-44 sm:h-52 bg-[#111113] border border-white/[0.06] flex flex-col items-center justify-center p-5 overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeImage ?? `silhouette:${selectedVariation?.id ?? 'default'}`}
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="w-full h-full flex items-center justify-center"
                  >
                    {activeImage && !imgFailed ? (
                      <img
                        src={activeImage}
                        alt={activeImageAlt}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        onError={() => setImgFailed(true)}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <TopDownMouseSilhouette
                        online={true}
                        size="compact"
                        tintHex={selectedVariation?.colorHex}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>

                {activeVariationLabel && (
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-center pointer-events-none">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-[#18181B]/90 border border-white/[0.1] text-[11px] font-mono text-[#E4E4E7] max-w-full truncate">
                      {selectedVariation?.colorHex && (
                        <span
                          className="w-2 h-2 rounded-full border border-white/25 shrink-0"
                          style={{ backgroundColor: selectedVariation.colorHex }}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{activeVariationLabel}</span>
                    </span>
                  </div>
                )}
              </div>

              {/* Color / Edition Variations Switcher */}
              {validVariations.length >= 2 && (
                <section
                  data-testid="device-specs-variations"
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <h4 className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#A1A1AA] truncate">
                        {t.hardwareSpecs.variationsTitle}
                      </h4>
                      <span className="font-mono tabular-nums text-[11px] text-[#71717A] shrink-0">
                        ({t.hardwareSpecs.variationsCount(validVariations.length)})
                      </span>
                    </div>

                    {canResetToDefault && (
                      <button
                        type="button"
                        data-testid="device-specs-variation-reset"
                        onClick={() => setSelectedVariationId(defaultVariationId)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                        <span>{t.hardwareSpecs.variationResetToDefault}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto subtle-scrollbar pr-0.5">
                    {validVariations.map((variation) => {
                      const isActive = selectedVariationId === variation.id;
                      return (
                        <button
                          key={variation.id}
                          type="button"
                          data-testid={`device-specs-variation-${variation.id}`}
                          aria-pressed={isActive}
                          title={variation.label}
                          onClick={() => setSelectedVariationId(variation.id)}
                          className={`flex items-center gap-2 px-2.5 py-2 text-left border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                            isActive
                              ? 'border-[#FF5500] bg-[#FF5500]/[0.09] text-[#F4F4F6]'
                              : 'border-white/[0.08] bg-[#111113] text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F6]'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                            style={{ backgroundColor: variation.colorHex || '#52525B' }}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-medium truncate min-w-0">
                            {variation.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Structured Hardware Specifications */}
              <HardwareSpecsList
                spec={spec}
                editionLabel={activeVariationLabel ?? effectiveEdition}
              />
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 border border-white/20 hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer focus-visible:outline-none"
              >
                {t.common.close}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const HardwareSpecsModal = DeviceSpecsModal;
