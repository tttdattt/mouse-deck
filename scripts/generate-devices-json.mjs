import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const specsDir = path.join(rootDir, 'specs');
const outFile = path.join(rootDir, 'public', 'devices-fallback.json');

function inferBrand(id, displayName, explicitBrand) {
  if (typeof explicitBrand === 'string' && explicitBrand.trim().length > 0) {
    return explicitBrand.trim();
  }
  const lowId = id.toLowerCase();
  const upName = displayName.trim().toUpperCase();
  if (lowId.startsWith('lamzu-') || upName.startsWith('LAMZU ')) return 'LAMZU';
  if (lowId.startsWith('wlmouse-') || upName.startsWith('WLMOUSE ')) return 'WLMOUSE';
  if (lowId.startsWith('attack-shark-') || upName.startsWith('ATTACK SHARK ')) return 'Attack Shark';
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
      typeof raw.batteryCapacityMah === 'number' && Number.isFinite(raw.batteryCapacityMah)
        ? raw.batteryCapacityMah
        : null;
    const sensor =
      typeof raw.sensor === 'string' && raw.sensor.trim().length > 0 ? raw.sensor.trim() : null;
    const bmsCalibrationTier =
      typeof raw.bmsCalibrationTier === 'string' && raw.bmsCalibrationTier.trim().length > 0
        ? raw.bmsCalibrationTier.trim()
        : 'spec_baseline';

    return {
      id,
      displayName,
      brand: inferBrand(id, displayName, raw.brand),
      sensor,
      maxDpi,
      maxPollingHzWireless,
      maxPollingHzWired,
      batteryCapacityMah,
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
