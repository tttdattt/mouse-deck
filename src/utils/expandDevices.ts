import {
  ColorPresetItem,
  ModelEditionPreset,
  MouseDimensionsMm,
  SupportedDeviceCatalogItem,
} from '../types/mouse';

export interface DeviceEditionItem {
  id: string;
  label: string;
  officialName?: string;
  isCollab: boolean;
  hasColorVariants: boolean;
  colors: ColorPresetItem[];
}

export interface SupportedDeviceItem {
  id: string;
  displayName: string;
  brand: string;
  imageUrl?: string | null;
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
  humpPosition?: 'rear' | 'center' | 'flat' | null;
  shellMaterial?: string | null;
  coating?: string | null;
  feet?: string | null;
  buttonCount?: number | null;
  connectivity?: string[] | null;
  supportsBluetooth?: boolean | null;
  bluetoothVersion?: string | null;
  minDpi?: number | null;
  maxDpi: number;
  dpiStep?: number | null;
  maxPollingHzWireless: number;
  maxPollingHzWired?: number | null;
  batteryCapacityMah?: number | null;
  officialMaxHours1000Hz?: number | null;
  includedDongle?: string | null;
  releaseYear?: number | null;
  bmsCalibrationTier?: 'empirical' | 'spec_baseline' | string;
  supportLevel?: string | null;
  variations?: ColorPresetItem[];
  editions?: DeviceEditionItem[];
  isEdition?: boolean;
}

export type ConnectivityFilterKey = 'wired' | 'wireless' | 'bluetooth';

function trimOrNull(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isStandardEditionIdentifier(id: string, label: string): boolean {
  const idLower = id.trim().toLowerCase();
  const labelLower = label.trim().toLowerCase();
  return (
    idLower === 'standard' ||
    idLower === 'default' ||
    idLower === 'base' ||
    labelLower === 'standard' ||
    labelLower === 'standard edition' ||
    labelLower === '通常版' ||
    labelLower === 'スタンダード'
  );
}

export function normalizeColorPresetsList(raw: unknown): ColorPresetItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: ColorPresetItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = trimOrNull(obj.id);
    const label = trimOrNull(obj.label);
    const imageUrl = trimOrNull(obj.imageUrl);
    if (!id || !label || !imageUrl) continue;
    const colorHex = trimOrNull(obj.colorHex) ?? '#52525B';
    const autoDetected = typeof obj.autoDetected === 'boolean' ? obj.autoDetected : undefined;
    const officialName = trimOrNull(obj.officialName);
    const eid = typeof obj.eid === 'number' && Number.isFinite(obj.eid) ? obj.eid : undefined;
    items.push({
      id,
      label,
      colorHex,
      imageUrl,
      ...(autoDetected !== undefined ? { autoDetected } : {}),
      ...(officialName ? { officialName } : {}),
      ...(eid !== undefined ? { eid } : {}),
    });
  }
  return items.length > 0 ? items : undefined;
}

/**
 * Normalizes a 2-tier `editions` array from `/api/devices`, `devices-fallback.json`,
 * `color-presets.json`, or `ModelEditionPreset[]` into canonical `DeviceEditionItem[]`.
 */
export function normalizeEditions(raw: unknown): DeviceEditionItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const editions: DeviceEditionItem[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = trimOrNull(obj.id);
    const label = trimOrNull(obj.label);
    const colors = normalizeColorPresetsList(obj.colors);
    if (!id || !label || !colors || colors.length === 0) continue;

    const officialName = trimOrNull(obj.officialName) ?? undefined;
    const isCollab =
      typeof obj.isCollab === 'boolean'
        ? obj.isCollab
        : !isStandardEditionIdentifier(id, label);
    const hasColorVariants =
      typeof obj.hasColorVariants === 'boolean' ? obj.hasColorVariants : colors.length >= 2;

    editions.push({
      id,
      label,
      ...(officialName ? { officialName } : {}),
      isCollab,
      hasColorVariants,
      colors,
    });
  }

  return editions.length > 0 ? editions : undefined;
}

function deriveEditionLabelFromOfficialName(
  officialName: string,
  firstColorLabel: string,
  baseDisplayName?: string
): string {
  const base = trimOrNull(baseDisplayName);
  if (base) {
    const officialLower = officialName.toLowerCase();
    const baseLower = base.toLowerCase();
    if (officialLower.startsWith(baseLower)) {
      const remainder = officialName
        .slice(base.length)
        .replace(/^[\s\-—–/:|]+/, '')
        .trim();
      if (remainder.length > 0) {
        return remainder;
      }
    }
  }
  return firstColorLabel || officialName;
}

/**
 * Fallback builder that derives a 2-tier `DeviceEditionItem[]` structure from a flat
 * `ColorPresetItem[]` list when pre-structured `editions` metadata is not present.
 */
export function buildEditionsFromVariations(
  variations: ColorPresetItem[] | null | undefined,
  baseDisplayName?: string
): DeviceEditionItem[] | undefined {
  const valid = Array.isArray(variations)
    ? variations.filter((v): v is ColorPresetItem => Boolean(v && v.id && v.label))
    : [];
  if (valid.length === 0) return undefined;

  const baseLower = trimOrNull(baseDisplayName)?.toLowerCase() ?? null;
  const standardColors: ColorPresetItem[] = [];
  const collabGroups = new Map<string, { officialName: string; items: ColorPresetItem[] }>();

  for (const variation of valid) {
    const officialName = trimOrNull(variation.officialName);
    if (!officialName || (baseLower && officialName.toLowerCase() === baseLower)) {
      standardColors.push(variation);
    } else {
      const groupKey = officialName.toLowerCase();
      const existing = collabGroups.get(groupKey);
      if (existing) {
        existing.items.push(variation);
      } else {
        collabGroups.set(groupKey, { officialName, items: [variation] });
      }
    }
  }

  const editions: DeviceEditionItem[] = [];

  if (standardColors.length > 0) {
    editions.push({
      id: 'standard',
      label: 'Standard',
      isCollab: false,
      hasColorVariants: standardColors.length >= 2,
      colors: standardColors,
    });
  }

  for (const group of collabGroups.values()) {
    const first = group.items[0];
    if (!first) continue;
    const label =
      group.items.length === 1
        ? first.label
        : deriveEditionLabelFromOfficialName(group.officialName, first.label, baseDisplayName);
    editions.push({
      id: first.id,
      label,
      officialName: group.officialName,
      isCollab: true,
      hasColorVariants: group.items.length >= 2,
      colors: group.items,
    });
  }

  return editions.length > 0 ? editions : undefined;
}

export function flattenEditionsToVariations(
  editions: DeviceEditionItem[] | null | undefined
): ColorPresetItem[] | undefined {
  if (!Array.isArray(editions) || editions.length === 0) return undefined;
  const flattened: ColorPresetItem[] = [];
  const seen = new Set<string>();
  for (const ed of editions) {
    for (const color of ed.colors) {
      const dedupKey = `${ed.id}::${color.id}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      flattened.push({
        ...color,
        ...(ed.isCollab && ed.officialName && !color.officialName
          ? { officialName: ed.officialName }
          : {}),
      });
    }
  }
  return flattened.length > 0 ? flattened : undefined;
}

/**
 * Unifies each supported mouse into a single base-model card while preserving its full
 * 2-tier `editions` structure (Standard + special/collaboration editions).
 * Never splits collaboration or special editions into separate cards.
 */
export function expandDevicesWithEditions(
  devices: SupportedDeviceItem[]
): SupportedDeviceItem[] {
  const unified: SupportedDeviceItem[] = [];

  for (const device of devices) {
    const rawVariations = Array.isArray(device.variations)
      ? device.variations.filter((v): v is ColorPresetItem => Boolean(v && v.id && v.label))
      : [];

    const normalizedEditions =
      normalizeEditions(device.editions) ??
      buildEditionsFromVariations(rawVariations, device.displayName);

    const standardEdition =
      normalizedEditions?.find((ed) => !ed.isCollab) ?? normalizedEditions?.[0];

    const baseImageUrl =
      trimOrNull(device.imageUrl) ??
      trimOrNull(standardEdition?.colors[0]?.imageUrl) ??
      trimOrNull(rawVariations[0]?.imageUrl) ??
      null;

    const mergedVariations =
      rawVariations.length > 0
        ? rawVariations
        : flattenEditionsToVariations(normalizedEditions);

    unified.push({
      ...device,
      imageUrl: baseImageUrl,
      supportsBluetooth: Boolean(device.supportsBluetooth),
      bmsCalibrationTier: device.bmsCalibrationTier ?? 'spec_baseline',
      variations: mergedVariations,
      editions: normalizedEditions,
      isEdition: false,
    });
  }

  return unified;
}

function extractEntryPresetsAndEditions(
  deviceKind: string,
  presetsMap: Record<string, unknown> | undefined,
  editionPresetsMap?: Record<string, ModelEditionPreset[] | DeviceEditionItem[]>
): { variations?: ColorPresetItem[]; editions?: DeviceEditionItem[] } {
  const rawEntry = presetsMap?.[deviceKind];

  // Case 1: color-presets.json entry is an object carrying `editions` (and optional `colors`/`variations`/`presets`)
  if (rawEntry && typeof rawEntry === 'object' && !Array.isArray(rawEntry)) {
    const obj = rawEntry as Record<string, unknown>;
    const embeddedEditions = normalizeEditions(obj.editions);
    const embeddedVariations =
      normalizeColorPresetsList(obj.variations) ??
      normalizeColorPresetsList(obj.colors) ??
      normalizeColorPresetsList(obj.presets) ??
      flattenEditionsToVariations(embeddedEditions);
    if (embeddedEditions) {
      return { variations: embeddedVariations, editions: embeddedEditions };
    }
    if (embeddedVariations) {
      return { variations: embeddedVariations, editions: undefined };
    }
  }

  // Case 2: color-presets.json has a top-level `editions` map keyed by deviceKind
  const topLevelEditionsMap =
    presetsMap &&
    typeof presetsMap === 'object' &&
    typeof presetsMap.editions === 'object' &&
    presetsMap.editions !== null &&
    !Array.isArray(presetsMap.editions)
      ? (presetsMap.editions as Record<string, unknown>)
      : undefined;
  const topLevelEditions = normalizeEditions(topLevelEditionsMap?.[deviceKind]);

  // Case 3: standard flat ColorPresetItem[] array in presetsMap
  const flatPresets = normalizeColorPresetsList(rawEntry);

  // Case 4: dedicated editionPresetsMap (e.g. from mouseApi.loadEditionPresets())
  const externalEditions = normalizeEditions(editionPresetsMap?.[deviceKind]);

  const resolvedEditions = topLevelEditions ?? externalEditions;
  const resolvedVariations = flatPresets ?? flattenEditionsToVariations(resolvedEditions);

  return {
    variations: resolvedVariations,
    editions: resolvedEditions,
  };
}

/**
 * Normalizes a raw `color-presets.json` payload into a flat `Record<string, ColorPresetItem[]>`
 * so 1-tier pickers work identically whether entries are flat arrays or `{ editions, colors }` objects.
 */
export function normalizeFlatPresetsMap(
  raw: Record<string, unknown> | null | undefined
): Record<string, ColorPresetItem[]> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, ColorPresetItem[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === 'editions' && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [edKey, edVal] of Object.entries(value as Record<string, unknown>)) {
        if (result[edKey]) continue;
        const flattened = flattenEditionsToVariations(normalizeEditions(edVal));
        if (flattened && flattened.length > 0) {
          result[edKey] = flattened;
        }
      }
      continue;
    }
    const direct = normalizeColorPresetsList(value);
    if (direct && direct.length > 0) {
      result[key] = direct;
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const obj = value as Record<string, unknown>;
      const extracted =
        normalizeColorPresetsList(obj.variations) ??
        normalizeColorPresetsList(obj.colors) ??
        normalizeColorPresetsList(obj.presets) ??
        flattenEditionsToVariations(normalizeEditions(obj.editions));
      if (extracted && extracted.length > 0) {
        result[key] = extracted;
      }
    }
  }
  return result;
}

/**
 * Converts a desktop app SupportedDeviceCatalogItem + color/edition preset maps into a full
 * SupportedDeviceItem so App mode and Web mode share the exact same 2-tier UI and search.
 */
export function catalogItemToSupportedDevice(
  item: SupportedDeviceCatalogItem,
  presetsMap: Record<string, ColorPresetItem[]>,
  editionPresetsMap?: Record<string, ModelEditionPreset[] | DeviceEditionItem[]>
): SupportedDeviceItem {
  const spec = item.spec ?? null;
  const itemEditions = normalizeEditions(
    (item as SupportedDeviceCatalogItem & { editions?: unknown }).editions
  );
  const extracted = extractEntryPresetsAndEditions(
    item.deviceKind,
    presetsMap as Record<string, unknown>,
    editionPresetsMap
  );
  const resolvedEditions =
    itemEditions ??
    extracted.editions ??
    buildEditionsFromVariations(extracted.variations, item.displayName);
  const resolvedVariations =
    extracted.variations ?? flattenEditionsToVariations(resolvedEditions);

  return {
    id: item.deviceKind,
    displayName: item.displayName,
    brand: trimOrNull(item.brand) ?? trimOrNull(spec?.brand) ?? 'Other',
    imageUrl: trimOrNull(item.imageUrl) ?? trimOrNull(spec?.imageUrl) ?? null,
    sensor: trimOrNull(spec?.sensor) ?? trimOrNull(item.sensor) ?? null,
    maxIps: spec?.maxIps ?? null,
    maxAccelG: spec?.maxAccelG ?? null,
    mcu: trimOrNull(spec?.mcu),
    mainSwitch: trimOrNull(spec?.mainSwitch),
    encoder: trimOrNull(spec?.encoder),
    weightGrams: spec?.weightGrams ?? null,
    weightLabel: trimOrNull(spec?.weightLabel),
    dimensionsMm: spec?.dimensionsMm ?? null,
    shape: trimOrNull(spec?.shape),
    sizeClass: trimOrNull(spec?.sizeClass),
    shellMaterial: trimOrNull(spec?.shellMaterial),
    coating: trimOrNull(spec?.coating),
    feet: trimOrNull(spec?.feet),
    buttonCount: spec?.buttonCount ?? null,
    connectivity: spec?.connectivity ?? null,
    supportsBluetooth: spec?.supportsBluetooth ?? null,
    bluetoothVersion: trimOrNull(spec?.bluetoothVersion),
    minDpi: spec?.minDpi ?? null,
    maxDpi: spec?.maxDpi ?? item.maxDpi ?? 0,
    dpiStep: spec?.dpiStep ?? null,
    maxPollingHzWireless: spec?.maxPollingHzWireless ?? item.maxPollingHzWireless ?? 0,
    maxPollingHzWired: spec?.maxPollingHzWired ?? item.maxPollingHzWired ?? null,
    batteryCapacityMah: spec?.batteryCapacityMah ?? null,
    officialMaxHours1000Hz: spec?.officialMaxHours1000Hz ?? null,
    includedDongle: trimOrNull(spec?.includedDongle),
    releaseYear: spec?.releaseYear ?? null,
    bmsCalibrationTier: spec?.bmsCalibrationTier ?? undefined,
    supportLevel: trimOrNull(spec?.supportLevel),
    variations: resolvedVariations,
    editions: resolvedEditions,
  };
}

/**
 * Normalizes a device's connectivity strings into canonical keys ('wired' | 'wireless' | 'bluetooth').
 * Evaluates Bluetooth -> Wireless -> Wired in strict order so "wireless24g" never matches "wire".
 */
export function extractConnectivityModes(
  device: Pick<SupportedDeviceItem, 'connectivity' | 'supportsBluetooth'>
): ConnectivityFilterKey[] {
  const found = new Set<ConnectivityFilterKey>();

  if (Array.isArray(device.connectivity)) {
    for (const raw of device.connectivity) {
      if (typeof raw !== 'string') continue;
      const lower = raw.trim().toLowerCase();
      if (!lower) continue;

      if (lower.includes('bluetooth') || lower === 'bt' || lower === 'ble') {
        found.add('bluetooth');
      } else if (
        lower.includes('wireless') ||
        lower.includes('2.4') ||
        lower.includes('dongle') ||
        lower.includes('rf') ||
        lower.includes('無線')
      ) {
        found.add('wireless');
      } else if (
        lower === 'wired' ||
        lower.includes('wired') ||
        lower.includes('usb') ||
        lower === '有線'
      ) {
        found.add('wired');
      }
    }
  }

  if (device.supportsBluetooth) {
    found.add('bluetooth');
  }

  const ordered: ConnectivityFilterKey[] = [];
  if (found.has('wired')) ordered.push('wired');
  if (found.has('wireless')) ordered.push('wireless');
  if (found.has('bluetooth')) ordered.push('bluetooth');
  return ordered;
}
