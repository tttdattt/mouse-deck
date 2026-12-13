import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const specsDir = path.join(rootDir, 'specs');
const presetsFile = path.join(rootDir, 'public', 'mouse-images', 'color-presets.json');
const outFile = path.join(rootDir, 'public', 'devices-fallback.json');
const colorPresets = fs.existsSync(presetsFile)
  ? JSON.parse(fs.readFileSync(presetsFile, 'utf8'))
  : {};

function inferBrand(id, displayName, explicitBrand) {
  if (typeof explicitBrand === 'string' && explicitBrand.trim().length > 0) {
    return explicitBrand.trim();
  }
  const lowId = id.toLowerCase();
  const upName = displayName.trim().toUpperCase();
  if (lowId.startsWith('lamzu-') || upName.startsWith('LAMZU ')) return 'LAMZU';
  if (lowId.startsWith('wlmouse-') || upName.startsWith('WLMOUSE ')) return 'WLMOUSE';
  if (lowId.startsWith('attack-shark-') || upName.startsWith('ATTACK SHARK ')) return 'Attack Shark';
  if (lowId.startsWith('egg-') || upName.startsWith('ENDGAME GEAR ')) return 'Endgame Gear';
  if (lowId.startsWith('atk-') || upName.startsWith('ATK ')) return 'ATK';
  if (lowId.startsWith('vxe-') || upName.startsWith('VXE ')) return 'VXE';
  const firstToken = displayName.trim().split(/\s+/)[0];
  return firstToken || 'Other';
}

const files = fs
  .readdirSync(specsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const devices = files
  .map((file) => {
    const raw = JSON.parse(fs.readFileSync(path.join(specsDir, file), 'utf8'));
    const id =
      typeof raw.deviceKind === 'string' && raw.deviceKind.trim()
        ? raw.deviceKind.trim()
        : typeof raw.id === 'string' && raw.id.trim()
          ? raw.id.trim()
          : file.replace(/\.json$/i, '');
    const displayName =
      typeof raw.displayName === 'string' && raw.displayName.trim() ? raw.displayName.trim() : id;
    const maxDpi = typeof raw.maxDpi === 'number' && Number.isFinite(raw.maxDpi) ? raw.maxDpi : 0;
    const maxPollingHzWireless =
      typeof raw.maxPollingHzWireless === 'number' && Number.isFinite(raw.maxPollingHzWireless)
        ? raw.maxPollingHzWireless
        : 1000;
    const maxPollingHzWired =
      typeof raw.maxPollingHzWired === 'number' && Number.isFinite(raw.maxPollingHzWired)
        ? raw.maxPollingHzWired
        : Array.isArray(raw.wiredPollingRates) && raw.wiredPollingRates.length > 0
          ? Math.max(...raw.wiredPollingRates.filter((n) => typeof n === 'number'))
          : 1000;
    const batteryCapacityMah =
      typeof raw.batteryCapacityMah === 'number' &&
      Number.isFinite(raw.batteryCapacityMah) &&
      raw.batteryCapacityMah > 0
        ? raw.batteryCapacityMah
        : null;
    const sensor =
      typeof raw.sensor === 'string' && raw.sensor.trim().length > 0 ? raw.sensor.trim() : null;
    const bmsCalibrationTier =
      typeof raw.bmsCalibrationTier === 'string' && raw.bmsCalibrationTier.trim().length > 0
        ? raw.bmsCalibrationTier.trim()
        : 'spec_baseline';

    const strOrNull = (v) => (typeof v === 'string' && v.trim().length > 0 ? v.trim() : null);
    const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const rawDim = raw.dimensionsMm;
    const dimensionsMm =
      rawDim &&
      typeof rawDim.length === 'number' &&
      typeof rawDim.width === 'number' &&
      typeof rawDim.height === 'number'
        ? { length: rawDim.length, width: rawDim.width, height: rawDim.height }
        : null;
    const connectivity = Array.isArray(raw.connectivity)
      ? raw.connectivity.filter((x) => typeof x === 'string')
      : ['wired', 'wireless24g'];
    const imageUrl = strOrNull(raw.imageUrl) ?? `/mouse-images/${id}.webp`;
    const editionKeys = new Set(
      raw.editions && typeof raw.editions === 'object' ? Object.keys(raw.editions) : []
    );
    const rawPresetEntry = colorPresets[id];
    const flatPresetItems = Array.isArray(rawPresetEntry)
      ? rawPresetEntry
      : rawPresetEntry && Array.isArray(rawPresetEntry.editions)
        ? rawPresetEntry.editions.flatMap((ed) => (Array.isArray(ed.colors) ? ed.colors : []))
        : [];
    const variations = flatPresetItems.map((v) => ({
      id: String(v.id ?? ''),
      label: String(v.label ?? ''),
      ...(typeof v.officialName === 'string' && v.officialName.trim()
        ? { officialName: v.officialName.trim() }
        : {}),
      colorHex: String(v.colorHex ?? '#8E8E96'),
      imageUrl: String(v.imageUrl ?? imageUrl),
      autoDetected:
        typeof v.id === 'string' &&
        v.id.startsWith('eid') &&
        editionKeys.has(v.id.slice(3)),
    }));
    const editions =
      rawPresetEntry && Array.isArray(rawPresetEntry.editions)
        ? rawPresetEntry.editions.map((ed) => ({
            id: String(ed.id ?? 'standard'),
            label: String(ed.label ?? 'Standard'),
            ...(typeof ed.officialName === 'string' && ed.officialName.trim()
              ? { officialName: ed.officialName.trim() }
              : {}),
            isCollab: Boolean(ed.isCollab),
            hasColorVariants: Boolean(ed.hasColorVariants),
            colors: Array.isArray(ed.colors)
              ? ed.colors.map((v) => ({
                  id: String(v.id ?? ''),
                  label: String(v.label ?? ''),
                  ...(typeof v.officialName === 'string' && v.officialName.trim()
                    ? { officialName: v.officialName.trim() }
                    : {}),
                  colorHex: String(v.colorHex ?? '#8E8E96'),
                  imageUrl: String(v.imageUrl ?? imageUrl),
                  autoDetected:
                    typeof v.id === 'string' &&
                    v.id.startsWith('eid') &&
                    editionKeys.has(v.id.slice(3)),
                }))
              : [],
          }))
        : [];

    return {
      id,
      displayName,
      brand: inferBrand(id, displayName, raw.brand),
      imageUrl,
      variations,
      editions,
      sensor,
      mcu: strOrNull(raw.mcu),
      maxIps: numOrNull(raw.maxIps),
      maxAccelG: numOrNull(raw.maxAccelG),
      mainSwitch: strOrNull(raw.mainSwitch),
      sideSwitch: strOrNull(raw.sideSwitch),
      encoder: strOrNull(raw.encoder),
      weightGrams: numOrNull(raw.weightGrams),
      weightLabel: strOrNull(raw.weightLabel),
      dimensionsMm,
      shape: strOrNull(raw.shape),
      sizeClass: strOrNull(raw.sizeClass),
      shellMaterial: strOrNull(raw.shellMaterial),
      coating: strOrNull(raw.coating),
      feet: strOrNull(raw.feet),
      buttonCount: numOrNull(raw.buttonCount),
      connectivity,
      supportsBluetooth: Boolean(raw.supportsBluetooth),
      bluetoothVersion: strOrNull(raw.bluetoothVersion),
      includedDongle: strOrNull(raw.includedDongle),
      releaseYear: numOrNull(raw.releaseYear),
      maxDpi,
      dpiStep: numOrNull(raw.dpiStep),
      maxPollingHzWireless,
      maxPollingHzWired,
      batteryCapacityMah,
      officialMaxHours1000Hz: numOrNull(raw.officialMaxHours1000Hz),
      bmsCalibrationTier,
    };
  })
  .sort((a, b) => {
    const aEmp = a.bmsCalibrationTier === 'empirical' ? 0 : 1;
    const bEmp = b.bmsCalibrationTier === 'empirical' ? 0 : 1;
    if (aEmp !== bEmp) return aEmp - bEmp;
    const brandCmp = a.brand.localeCompare(b.brand);
    if (brandCmp !== 0) return brandCmp;
    return a.displayName.localeCompare(b.displayName);
  });

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(
  outFile,
  JSON.stringify({ devices, updatedAt: new Date().toISOString() }, null, 2) + '\n',
  'utf8'
);
console.log(`Generated ${outFile} (${devices.length} devices)`);
