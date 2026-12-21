import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Link2, X } from 'lucide-react';
import { ColorPresetItem, MouseDimensionsMm } from '../types/mouse';
import { Language, useI18n } from '../i18n';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import {
  DeviceEditionItem,
  buildEditionsFromVariations,
  normalizeEditions,
} from '../utils/expandDevices';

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
  const lower = raw.toLowerCase();
  const key = lower.replace(/[\s_()（）\-/・]+/g, '');

  const hasLeft =
    lower.includes('left') ||
    lower.includes('左手') ||
    /(?:^|[\s_(（\-/])lh(?:$|[\s_)）\-/])/.test(lower);
  const hasAsymOrErgo =
    lower.includes('ergo') ||
    lower.includes('asymmetr') ||
    lower.includes('エルゴ') ||
    lower.includes('非対称');
  const hasSymm =
    (lower.includes('symmetr') && !lower.includes('asymmetr')) ||
    lower.includes('左右対称') ||
    key === '対称';
  const hasAmbi =
    key === 'ambidextrous' ||
    key === 'ambi' ||
    lower.includes('ambidextrous') ||
    lower.includes('両手') ||
    lower.includes('両利き');

  // Left-handed symmetrical (e.g. "Symmetrical (Left-Handed)")
  if ((hasSymm || hasAmbi) && hasLeft) {
    return lang === 'ja' ? '左右対称（左手用）' : 'Symmetrical (Left)';
  }

  // Left-handed ergonomic / asymmetrical
  if (hasAsymOrErgo && hasLeft) {
    return lang === 'ja' ? 'エルゴノミクス（左手用）' : 'Ergonomic (Left)';
  }

  // Ambidextrous
  if (hasAmbi) {
    return lang === 'ja' ? '両手対応' : 'Ambidextrous';
  }

  // Fingertip-dedicated shapes
  if (lower.includes('fingertip') || lower.includes('つまみ')) {
    return lang === 'ja' ? 'つまみ持ち専用' : 'Fingertip';
  }

  // Symmetrical
  if (hasSymm) {
    return lang === 'ja' ? '左右対称' : 'Symmetrical';
  }

  // Vertical ergonomic
  if (lower.includes('vertical') || lower.includes('縦型')) {
    return lang === 'ja' ? 'エルゴノミクス（縦型）' : 'Vertical Ergonomic';
  }

  // Ergonomic / asymmetrical / right-handed
  if (
    hasAsymOrErgo ||
    lower.includes('right-handed') ||
    lower.includes('righthanded') ||
    lower.includes('right hand') ||
    lower.includes('右手')
  ) {
    return lang === 'ja' ? 'エルゴノミクス' : 'Ergonomic';
  }

  // Standalone left-handed
  if (hasLeft) {
    return lang === 'ja' ? '左手用' : 'Left-Handed';
  }

  // Hybrid / partial-match fallbacks so raw English never leaks into Japanese mode
  if (lower.includes('hybrid') || lower.includes('ハイブリッド')) {
    return lang === 'ja' ? 'ハイブリッド' : 'Hybrid';
  }
  if (lang === 'ja' && /[a-zA-Z]/.test(raw)) {
    if (lower.includes('claw')) return 'つかみ持ち向け';
    if (lower.includes('palm')) return 'かぶせ持ち向け';
    if (lower.includes('trackball')) return 'トラックボール';
    return 'その他';
  }

  return raw;
}

export type ObjectiveSizeKey = 'xs' | 's' | 'm' | 'l';

/**
 * Derive an objective mouse size classification from physical length (mm):
 * - < 112 mm       -> 'xs' (超小型 / Ultra Small (XS))
 * - 112 – 118.9 mm -> 's'  (小型   / Small (S))
 * - 119 – 125.9 mm -> 'm'  (中型   / Medium (M))
 * - >= 126 mm      -> 'l'  (大型   / Large (L))
 * Falls back to legacy sizeClass string only when dimensionsMm.length is unavailable.
 */
export function getObjectiveSizeKey(
  dimensionsMm: MouseDimensionsMm | null | undefined,
  fallbackSizeClass?: string | null
): ObjectiveSizeKey | null {
  const len = finitePos(dimensionsMm?.length);
  if (len !== null) {
    if (len < 112) return 'xs';
    if (len < 119) return 's';
    if (len < 126) return 'm';
    return 'l';
  }

  const raw = nonEmpty(fallbackSizeClass);
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const key = lower.replace(/[\s_()（）/・\-]+/g, '');
  if (
    key === 'mini' ||
    key === 'xs' ||
    key === 'xxs' ||
    key === 'extrasmall' ||
    key === 'ultrasmall' ||
    key === '超小型' ||
    lower.includes('extra small') ||
    lower.includes('ultra small') ||
    lower.includes('extrasmall') ||
    lower.includes('ultrasmall') ||
    lower.includes('mini') ||
    lower.includes('micro') ||
    lower.includes('tiny') ||
    lower.includes('超小型')
  ) {
    return 'xs';
  }
  if (
    key === 'xl' ||
    key === 'xxl' ||
    key === 'extralarge' ||
    key === 'verylarge' ||
    key === '特大' ||
    key === '超大型' ||
    lower.includes('extra large') ||
    lower.includes('extralarge') ||
    lower.includes('extra-large') ||
    lower.includes('very large') ||
    /(?:^|[\s_(（\-/])x{1,2}l(?:$|[\s_)）\-/])/.test(lower)
  ) {
    return 'l';
  }
  if (
    key === 'small' ||
    key === 's' ||
    key === 'compact' ||
    key === '小型' ||
    key === 'smallmedium' ||
    key === 'sm' ||
    key === '小中型' ||
    key === '小〜中型' ||
    lower.includes('small') ||
    lower.includes('compact') ||
    lower.includes('小型') ||
    lower.includes('小中') ||
    lower.includes('小〜中')
  ) {
    return 's';
  }
  if (
    key === 'medium' ||
    key === 'm' ||
    key === 'mid' ||
    key === 'standard' ||
    key === 'regular' ||
    key === '中型' ||
    key === 'mediumlarge' ||
    key === 'ml' ||
    key === '中大型' ||
    key === '中〜大型' ||
    lower.includes('medium') ||
    lower.includes('mid') ||
    lower.includes('standard') ||
    lower.includes('regular') ||
    lower.includes('中型') ||
    lower.includes('中大') ||
    lower.includes('中〜大')
  ) {
    return 'm';
  }
  if (
    key === 'large' ||
    key === 'l' ||
    key === 'big' ||
    key === '大型' ||
    lower.includes('large') ||
    lower.includes('big') ||
    lower.includes('大型')
  ) {
    return 'l';
  }
  return null;
}

export function formatObjectiveSizeKey(
  sizeKey: ObjectiveSizeKey,
  lang: Language,
  options?: { shortEn?: boolean }
): string {
  if (lang === 'ja') {
    switch (sizeKey) {
      case 'xs':
        return '超小型';
      case 's':
        return '小型';
      case 'm':
        return '中型';
      case 'l':
        return '大型';
    }
  }
  if (options?.shortEn) {
    switch (sizeKey) {
      case 'xs':
        return 'Ultra Small';
      case 's':
        return 'Small';
      case 'm':
        return 'Medium';
      case 'l':
        return 'Large';
    }
  }
  switch (sizeKey) {
    case 'xs':
      return 'Ultra Small (XS)';
    case 's':
      return 'Small (S)';
    case 'm':
      return 'Medium (M)';
    case 'l':
      return 'Large (L)';
  }
}

export function formatObjectiveSizeClass(
  dimensionsMm: MouseDimensionsMm | null | undefined,
  fallbackSizeClass: string | null | undefined,
  lang: Language,
  options?: { shortEn?: boolean }
): string | null {
  const key = getObjectiveSizeKey(dimensionsMm, fallbackSizeClass);
  if (key) {
    return formatObjectiveSizeKey(key, lang, options);
  }
  return formatMouseSizeClass(fallbackSizeClass, lang);
}

export function formatMouseSizeClass(
  sizeClass: string | null | undefined,
  lang: Language
): string | null {
  const raw = nonEmpty(sizeClass);
  if (!raw) return null;
  const parsedKey = getObjectiveSizeKey(null, raw);
  if (parsedKey) {
    return formatObjectiveSizeKey(parsedKey, lang);
  }
  if (lang === 'ja' && /[a-zA-Z]/.test(raw)) {
    return null;
  }
  return raw;
}

export function formatShapeSize(
  shape: string | null | undefined,
  sizeClass: string | null | undefined,
  lang: Language,
  dimensionsMm?: MouseDimensionsMm | null
): string | null {
  const parts = [
    formatMouseShape(shape, lang),
    formatObjectiveSizeClass(dimensionsMm, sizeClass, lang),
  ].filter((v): v is string => Boolean(v));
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

/**
 * Given a user search query and a device's 2-tier `editions`, return the matched
 * `{ editionId, colorId }` when the query specifically matches an edition or color
 * (by `label` or `officialName`), or `{ editionId: null, colorId: null }` if the
 * query only matched the device's base metadata (model/brand/sensor).
 */
export function findMatchingEditionAndColor(
  query: string,
  editions: DeviceEditionItem[] | null | undefined,
  baseHaystack?: string
): { editionId: string | null; colorId: string | null } {
  if (!editions || editions.length === 0) {
    return { editionId: null, colorId: null };
  }
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) {
    return { editionId: null, colorId: null };
  }

  const baseLower = (baseHaystack ?? '').toLowerCase();
  const specificTokens = baseLower
    ? tokens.filter((tok) => !baseLower.includes(tok))
    : tokens;

  if (specificTokens.length === 0) {
    return { editionId: null, colorId: null };
  }

  interface ScoredCandidate {
    editionId: string;
    colorId: string | null;
    allSpecific: boolean;
    specificMatches: number;
    totalMatches: number;
    colorSpecificMatches: number;
    editionSpecificMatches: number;
  }

  let best: ScoredCandidate | null = null;

  const isBetter = (cand: ScoredCandidate, current: ScoredCandidate | null): boolean => {
    if (!current) return true;
    if (cand.allSpecific !== current.allSpecific) return cand.allSpecific;
    if (cand.specificMatches !== current.specificMatches) {
      return cand.specificMatches > current.specificMatches;
    }
    if (cand.totalMatches !== current.totalMatches) {
      return cand.totalMatches > current.totalMatches;
    }
    if (cand.colorSpecificMatches !== current.colorSpecificMatches) {
      return cand.colorSpecificMatches > current.colorSpecificMatches;
    }
    if (cand.editionSpecificMatches !== current.editionSpecificMatches) {
      return cand.editionSpecificMatches > current.editionSpecificMatches;
    }
    return false;
  };

  for (const ed of editions) {
    const edText = `${ed.label} ${ed.officialName ?? ''} ${ed.id}`.toLowerCase();
    const edSpecificMatches = specificTokens.filter((tok) => edText.includes(tok)).length;

    if (ed.colors.length === 0) {
      if (edSpecificMatches === 0) continue;
      const cand: ScoredCandidate = {
        editionId: ed.id,
        colorId: null,
        allSpecific: edSpecificMatches === specificTokens.length,
        specificMatches: edSpecificMatches,
        totalMatches: tokens.filter((tok) => edText.includes(tok)).length,
        colorSpecificMatches: 0,
        editionSpecificMatches: edSpecificMatches,
      };
      if (isBetter(cand, best)) best = cand;
      continue;
    }

    for (const color of ed.colors) {
      const colorText = `${color.label} ${color.officialName ?? ''} ${color.id}`.toLowerCase();
      const combined = `${edText} ${colorText}`;
      const specificMatches = specificTokens.filter((tok) => combined.includes(tok)).length;
      if (specificMatches === 0) continue;

      const colorSpecificMatches = specificTokens.filter((tok) => colorText.includes(tok)).length;
      const totalMatches = tokens.filter((tok) => combined.includes(tok)).length;

      const cand: ScoredCandidate = {
        editionId: ed.id,
        colorId: colorSpecificMatches > 0 ? color.id : ed.colors[0]?.id ?? color.id,
        allSpecific: specificMatches === specificTokens.length,
        specificMatches,
        totalMatches,
        colorSpecificMatches,
        editionSpecificMatches: edSpecificMatches,
      };
      if (isBetter(cand, best)) best = cand;
    }
  }

  return best
    ? { editionId: best.editionId, colorId: best.colorId }
    : { editionId: null, colorId: null };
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
    const dimText = `${dims.length} × ${dims.width} × ${dims.height} mm`;
    const objectiveSize = formatObjectiveSizeClass(dims, spec?.sizeClass, lang, { shortEn: true });
    const dimValue = objectiveSize
      ? lang === 'ja'
        ? `${objectiveSize}（${dimText}）`
        : `${objectiveSize} (${dimText})`
      : dimText;
    rows.push({
      key: 'dimensions',
      label: labels.dimensions,
      value: dimValue,
      mono: true,
    });
  }

  const shapeSizeValue = formatShapeSize(spec?.shape, spec?.sizeClass, lang, spec?.dimensionsMm);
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
          <dt className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap shrink-0">
            {row.label}
          </dt>
          <dd
            title={row.value}
            className={`text-right text-xs text-[#F4F4F6] min-w-0 truncate ${
              row.mono ? 'font-semibold tabular-nums' : 'font-semibold'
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
  editions?: DeviceEditionItem[] | null;
  variations?: ColorPresetItem[] | null;
  isEdition?: boolean;
  initialEditionId?: string | null;
  initialVariationId?: string | null;
  shareUrl?: string | null;
  onClose: () => void;
}

function reorderColorsForDefault(
  colors: ColorPresetItem[],
  baseImage: string | null,
  effectiveEdition: string | null
): ColorPresetItem[] {
  if (colors.length <= 1) return colors;
  let defaultIdx = -1;
  if (baseImage) {
    defaultIdx = colors.findIndex((c) => c.imageUrl === baseImage);
  }
  if (defaultIdx === -1 && effectiveEdition) {
    const target = effectiveEdition.toLowerCase();
    defaultIdx = colors.findIndex((c) => c.label.trim().toLowerCase() === target);
  }
  if (defaultIdx > 0) {
    return [colors[defaultIdx], ...colors.slice(0, defaultIdx), ...colors.slice(defaultIdx + 1)];
  }
  return colors;
}

export const DeviceSpecsModal: React.FC<DeviceSpecsModalProps> = ({
  open,
  displayName,
  brand,
  editionLabel,
  imageUrl,
  spec,
  editions,
  variations,
  initialEditionId,
  initialVariationId,
  shareUrl,
  onClose,
}) => {
  const { t } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);
  const [selectedEditionId, setSelectedEditionId] = useState<string | null>(null);
  const [selectedColorId, setSelectedColorId] = useState<string | null>(null);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setCopiedShareUrl(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [open, shareUrl]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyShareUrl = useCallback(async () => {
    if (!shareUrl) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = shareUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedShareUrl(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedShareUrl(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Clipboard access denied
    }
  }, [shareUrl]);

  const effectiveBrand = nonEmpty(brand) ?? nonEmpty(spec?.brand);
  const effectiveEdition = nonEmpty(editionLabel) ?? nonEmpty(spec?.editionLabel);
  const baseImage = nonEmpty(imageUrl) ?? nonEmpty(spec?.imageUrl);

  const orderedEditions = useMemo<DeviceEditionItem[]>(() => {
    const normalized =
      normalizeEditions(editions) ?? buildEditionsFromVariations(variations, displayName) ?? [];
    if (normalized.length === 0) return [];

    // Identify default edition (prefer standard edition containing default photo)
    let defaultEdIdx = -1;
    if (baseImage) {
      defaultEdIdx = normalized.findIndex(
        (ed) => !ed.isCollab && ed.colors.some((c) => c.imageUrl === baseImage)
      );
      if (defaultEdIdx === -1) {
        defaultEdIdx = normalized.findIndex((ed) => ed.colors.some((c) => c.imageUrl === baseImage));
      }
    }
    if (defaultEdIdx === -1) {
      defaultEdIdx = normalized.findIndex((ed) => !ed.isCollab);
    }
    if (defaultEdIdx === -1 && effectiveEdition) {
      const target = effectiveEdition.toLowerCase();
      defaultEdIdx = normalized.findIndex(
        (ed) =>
          ed.label.trim().toLowerCase() === target ||
          (ed.officialName?.trim().toLowerCase() ?? '') === target
      );
    }
    if (defaultEdIdx === -1) defaultEdIdx = 0;

    const reordered =
      defaultEdIdx > 0
        ? [
            normalized[defaultEdIdx],
            ...normalized.slice(0, defaultEdIdx),
            ...normalized.slice(defaultEdIdx + 1),
          ]
        : normalized;

    return reordered.map((ed, idx) => ({
      ...ed,
      colors:
        idx === 0
          ? reorderColorsForDefault(ed.colors, baseImage, effectiveEdition)
          : reorderColorsForDefault(ed.colors, baseImage, null),
    }));
  }, [editions, variations, displayName, baseImage, effectiveEdition]);

  // Initialize selected edition & color when modal opens or target device changes
  useEffect(() => {
    if (!open) return;
    if (orderedEditions.length > 0) {
      let targetEdition: DeviceEditionItem | null = null;
      if (initialEditionId) {
        targetEdition = orderedEditions.find((ed) => ed.id === initialEditionId) ?? null;
      }
      if (!targetEdition && initialVariationId) {
        targetEdition =
          orderedEditions.find((ed) => ed.colors.some((c) => c.id === initialVariationId)) ?? null;
      }
      if (!targetEdition) {
        targetEdition = orderedEditions[0];
      }

      const matchedColor =
        initialVariationId && targetEdition.colors.some((c) => c.id === initialVariationId)
          ? initialVariationId
          : targetEdition.colors[0]?.id ?? null;

      setSelectedEditionId(targetEdition.id);
      setSelectedColorId(matchedColor);
    } else {
      setSelectedEditionId(null);
      setSelectedColorId(null);
    }
    setImgFailed(false);
  }, [open, displayName, baseImage, initialEditionId, initialVariationId, orderedEditions]);

  const selectedEdition = useMemo(() => {
    if (orderedEditions.length === 0) return null;
    if (selectedEditionId) {
      const found = orderedEditions.find((ed) => ed.id === selectedEditionId);
      if (found) return found;
    }
    return orderedEditions[0] ?? null;
  }, [selectedEditionId, orderedEditions]);

  const selectedColor = useMemo(() => {
    if (!selectedEdition || selectedEdition.colors.length === 0) return null;
    if (selectedColorId) {
      const found = selectedEdition.colors.find((c) => c.id === selectedColorId);
      if (found) return found;
    }
    return selectedEdition.colors[0] ?? null;
  }, [selectedEdition, selectedColorId]);

  const activeImage = nonEmpty(selectedColor?.imageUrl) ?? baseImage;

  const activeOfficialName = useMemo(() => {
    const colorOfficial = nonEmpty(selectedColor?.officialName);
    const colorLabelLower = selectedColor?.label.trim().toLowerCase() ?? '';
    const editionOfficial = nonEmpty(selectedEdition?.officialName);

    if (colorOfficial && colorOfficial.toLowerCase() !== colorLabelLower) {
      return colorOfficial;
    }
    if (editionOfficial) {
      return editionOfficial;
    }
    if (selectedEdition?.isCollab && colorOfficial) {
      return colorOfficial;
    }
    return null;
  }, [selectedColor, selectedEdition]);

  const activeDisplayName = activeOfficialName ?? displayName;
  const showEditionTier = orderedEditions.length >= 2;
  const showColorTier = Boolean(selectedEdition && selectedEdition.colors.length >= 2);

  const headerSubLabel = useMemo(() => {
    if (showColorTier && selectedColor) {
      return selectedColor.label;
    }
    if (selectedEdition && !activeOfficialName && selectedColor) {
      return selectedColor.label;
    }
    if (
      selectedEdition &&
      selectedEdition.isCollab &&
      selectedColor &&
      !activeDisplayName.toLowerCase().includes(selectedColor.label.trim().toLowerCase()) &&
      selectedColor.label.trim().toLowerCase() !== selectedEdition.label.trim().toLowerCase()
    ) {
      return selectedColor.label;
    }
    if (!selectedEdition && effectiveEdition && !displayName.includes(effectiveEdition)) {
      return effectiveEdition;
    }
    return null;
  }, [
    showColorTier,
    selectedColor,
    selectedEdition,
    activeOfficialName,
    activeDisplayName,
    effectiveEdition,
    displayName,
  ]);

  const specRowEditionLabel = useMemo(() => {
    if (selectedEdition?.isCollab) {
      if (selectedEdition.colors.length >= 2 && selectedColor) {
        return `${selectedEdition.label} / ${selectedColor.label}`;
      }
      return selectedEdition.label;
    }
    if (selectedColor) {
      return selectedColor.label;
    }
    return effectiveEdition;
  }, [selectedEdition, selectedColor, effectiveEdition]);

  const activeImageAlt = headerSubLabel
    ? `${activeDisplayName} — ${headerSubLabel}`
    : activeDisplayName;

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
                {effectiveBrand && (
                  <div className="text-xs font-medium text-[#A1A1AA] truncate">
                    {effectiveBrand}
                  </div>
                )}
                <h3
                  id="device-specs-modal-title"
                  title={activeDisplayName}
                  className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6] leading-snug break-words"
                >
                  {activeDisplayName}
                </h3>
                {headerSubLabel && (
                  <div className="flex items-center gap-2 min-w-0">
                    {selectedColor?.colorHex && (
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: selectedColor.colorHex }}
                        aria-hidden="true"
                      />
                    )}
                    <p
                      data-testid="device-specs-active-variation"
                      className="text-xs text-[#A1A1AA] truncate"
                      title={headerSubLabel}
                    >
                      {headerSubLabel}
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
              <div className="relative w-full h-56 sm:h-72 bg-[#111113] border border-white/[0.06] flex items-center justify-center p-2.5 sm:p-3 overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={
                      activeImage ??
                      `silhouette:${selectedEdition?.id ?? 'default'}:${selectedColor?.id ?? 'default'}`
                    }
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
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <TopDownMouseSilhouette
                        online={true}
                        size="compact"
                        tintHex={selectedColor?.colorHex}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* 2-Tier Edition -> Color Switcher */}
              {(showEditionTier || showColorTier) && (
                <section
                  data-testid="device-specs-variations"
                  className="space-y-4"
                >
                  {/* Tier 1: Edition / Variation Selector (hidden when only 1 edition) */}
                  {showEditionTier && (
                    <div data-testid="device-specs-editions" className="space-y-2">
                      <h4
                        data-testid="device-specs-editions-heading"
                        className="text-xs font-semibold uppercase tracking-[0.06em] text-[#A1A1AA]"
                      >
                        {t.hardwareSpecs.variationsEditionTitle}
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {orderedEditions.map((ed) => {
                          const isActive = selectedEdition?.id === ed.id;
                          return (
                            <button
                              key={ed.id}
                              type="button"
                              data-testid={`device-specs-edition-${ed.id}`}
                              aria-pressed={isActive}
                              title={ed.officialName || ed.label}
                              onClick={() => {
                                setSelectedEditionId(ed.id);
                                setSelectedColorId(ed.colors[0]?.id ?? null);
                              }}
                              className={`px-3 py-1.5 text-xs font-medium border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                                isActive
                                  ? 'border-[#FF5500] bg-[#FF5500]/[0.09] text-[#F4F4F6]'
                                  : 'border-white/[0.08] bg-[#111113] text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F6]'
                              }`}
                            >
                              {ed.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Tier 2: Color Selector for Selected Edition ONLY (shown only when >= 2 colors) */}
                  <AnimatePresence mode="wait" initial={false}>
                    {showColorTier && selectedEdition && (
                      <motion.div
                        key={selectedEdition.id}
                        data-testid="device-specs-colors"
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                        className="space-y-2"
                      >
                        <h4
                          data-testid="device-specs-variations-heading"
                          className="text-xs font-semibold uppercase tracking-[0.06em] text-[#A1A1AA]"
                        >
                          {t.hardwareSpecs.variationsColorTitle}
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto subtle-scrollbar pr-0.5">
                          {selectedEdition.colors.map((color) => {
                            const isActive = selectedColor?.id === color.id;
                            return (
                              <button
                                key={color.id}
                                type="button"
                                data-testid={`device-specs-variation-${color.id}`}
                                aria-pressed={isActive}
                                title={color.label}
                                onClick={() => setSelectedColorId(color.id)}
                                className={`flex items-center gap-2 px-2.5 py-2 text-left border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500] ${
                                  isActive
                                    ? 'border-[#FF5500] bg-[#FF5500]/[0.09] text-[#F4F4F6]'
                                    : 'border-white/[0.08] bg-[#111113] text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F6]'
                                }`}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                                  style={{ backgroundColor: color.colorHex || '#52525B' }}
                                  aria-hidden="true"
                                />
                                <span className="text-xs font-medium truncate min-w-0">
                                  {color.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              )}

              {/* Structured Hardware Specifications */}
              <HardwareSpecsList
                spec={spec}
                editionLabel={specRowEditionLabel}
              />
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#141417] flex items-center justify-between gap-3 shrink-0">
              {shareUrl ? (
                <button
                  type="button"
                  data-testid="device-specs-copy-link"
                  onClick={handleCopyShareUrl}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                    copiedShareUrl
                      ? 'text-[#22C55E]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  {copiedShareUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                      <span>{t.hardwareSpecs.linkCopied}</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{t.hardwareSpecs.copyLink}</span>
                    </>
                  )}
                </button>
              ) : (
                <span />
              )}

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
