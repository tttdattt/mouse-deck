import {
  ColorPresetItem,
  MouseDimensionsMm,
  SupportedDeviceCatalogItem,
} from '../types/mouse';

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
  variations?: ColorPresetItem[];
  isEdition?: boolean;
}

export type ConnectivityFilterKey = 'wired' | 'wireless' | 'bluetooth';

function trimOrNull(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Purely data-driven separation of normal colorways and official special/collaboration editions.
 * - Normal model card retains ONLY variations without `officialName`.
 * - Variations with `officialName` are grouped by `officialName` and emitted as independent
 *   device cards inheriting all hardware specifications from the base device.
 */
export function expandDevicesWithEditions(
  devices: SupportedDeviceItem[]
): SupportedDeviceItem[] {
  const expanded: SupportedDeviceItem[] = [];

  for (const device of devices) {
    const rawVariations = Array.isArray(device.variations)
      ? device.variations.filter((v): v is ColorPresetItem => Boolean(v && v.id && v.label))
      : [];

    const standardVariations: ColorPresetItem[] = [];
    const editionGroups = new Map<string, { officialName: string; items: ColorPresetItem[] }>();

    for (const variation of rawVariations) {
      const officialName = trimOrNull(variation.officialName);
      if (!officialName) {
        standardVariations.push(variation);
      } else {
        const groupKey = officialName.toLowerCase();
        const existing = editionGroups.get(groupKey);
        if (existing) {
          existing.items.push(variation);
        } else {
          editionGroups.set(groupKey, {
            officialName,
            items: [variation],
          });
        }
      }
    }

    // 1. Normal model card (special/collab editions completely excluded)
    const baseImageUrl =
      trimOrNull(device.imageUrl) ?? trimOrNull(standardVariations[0]?.imageUrl) ?? null;

    expanded.push({
      ...device,
      imageUrl: baseImageUrl,
      variations: standardVariations.length > 0 ? standardVariations : undefined,
      isEdition: false,
    });

    // 2. Independent cards for each officialName group
    for (const group of editionGroups.values()) {
      const first = group.items[0];
      if (!first) continue;
      expanded.push({
        ...device,
        id: `${device.id}::${first.id}`,
        displayName: group.officialName,
        imageUrl: trimOrNull(first.imageUrl) ?? baseImageUrl,
        variations: group.items,
        isEdition: true,
      });
    }
  }

  return expanded;
}

/**
 * Converts a desktop app SupportedDeviceCatalogItem + colorPresetsMap into a full
 * SupportedDeviceItem so App mode and Web mode share the exact same UI, filtering, and expansion.
 */
export function catalogItemToSupportedDevice(
  item: SupportedDeviceCatalogItem,
  presetsMap: Record<string, ColorPresetItem[]>
): SupportedDeviceItem {
  const spec = item.spec ?? null;
  const presets = presetsMap[item.deviceKind];
  const validPresets =
    Array.isArray(presets) && presets.length > 0
      ? presets.filter((v): v is ColorPresetItem => Boolean(v && v.id && v.label))
      : undefined;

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
    variations: validPresets,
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
