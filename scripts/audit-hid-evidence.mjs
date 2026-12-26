#!/usr/bin/env node
/**
 * Machine-generated HID evidence table & reachability gate for MOUSE DECK specs.
 * Usage:
 *   node scripts/audit-hid-evidence.mjs [--brand <name>] [--summary] [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const specsDir = path.join(repoRoot, 'specs');
const mouseSpecsRsPath = path.join(repoRoot, 'src-tauri', 'src', 'mouse_specs.rs');
const gwolvesRsPath = path.join(repoRoot, 'src-tauri', 'src', 'protocols', 'gwolves_protocol.rs');

const args = process.argv.slice(2);
const isSummary = args.includes('--summary');
const isCheck = args.includes('--check');
const brandIdx = args.indexOf('--brand');
const brandFilter = brandIdx >= 0 && args[brandIdx + 1] ? args[brandIdx + 1].toLowerCase() : null;

const mouseSpecsRs = fs.readFileSync(mouseSpecsRsPath, 'utf-8');
const gwolvesRs = fs.readFileSync(gwolvesRsPath, 'utf-8');

const specFiles = fs
  .readdirSync(specsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const allSpecs = specFiles.map((f) => JSON.parse(fs.readFileSync(path.join(specsDir, f), 'utf-8')));

const vidPidOwners = new Map();
for (const sp of allSpecs) {
  const vid = String(sp.vendorId || '').toLowerCase();
  const pids = [
    ...(Array.isArray(sp?.usbPids?.wired) ? sp.usbPids.wired : []),
    ...(Array.isArray(sp?.usbPids?.wireless) ? sp.usbPids.wireless : []),
  ];
  for (const pid of pids) {
    const key = `${vid}:${String(pid).toLowerCase()}`;
    if (!vidPidOwners.has(key)) vidPidOwners.set(key, new Set());
    vidPidOwners.get(key).add(sp.deviceKind);
  }
}

function classifyEvidence(sp) {
  const dk = sp.deviceKind;
  const primarySource = String(sp.calibrationSource || '').trim() || 'MISSING';
  const wiredArr = Array.isArray(sp?.usbPids?.wired) ? sp.usbPids.wired : [];
  const wirelessArr = Array.isArray(sp?.usbPids?.wireless) ? sp.usbPids.wireless : [];
  const wiredPid = wiredArr.length > 0 ? wiredArr.join(',') : '-';
  const wirelessPid = wirelessArr.length > 0 ? wirelessArr.join(',') : '-';
  const vid = String(sp.vendorId || '').toLowerCase();
  const inRustSpecs = mouseSpecsRs.includes(`"${dk}"`);

  const hasUniquePid = [...wiredArr, ...wirelessArr].some(
    (p) => (vidPidOwners.get(`${vid}:${String(p).toLowerCase()}`)?.size || 0) === 1
  );

  let disambiguationKey = 'NONE';
  if (sp.supportLevel === 'detect_only') {
    disambiguationKey = 'DRIVERLESS';
  } else if (sp.compxCid != null && sp.compxMid != null) {
    disambiguationKey = `CID:${sp.compxCid}/MID:${sp.compxMid}`;
  } else if (gwolvesRs.includes(`"${dk}"`)) {
    disambiguationKey = 'GWOLVES_MID';
  } else if (sp.protocol === 'steelseries' && wirelessArr.some((p) => ['0x1880', '0x1882'].includes(String(p).toLowerCase()))) {
    disambiguationKey = 'UWB_0xC4';
  } else if (sp.protocol === 'logitech_hidpp' && wirelessArr.some((p) => ['0xc53f', '0xc547', '0xc539'].includes(String(p).toLowerCase()))) {
    disambiguationKey = 'HIDPP_0x0005';
  } else if (hasUniquePid) {
    disambiguationKey = 'UNIQUE_PID';
  } else if (Array.isArray(sp.usbProductNameHints) && sp.usbProductNameHints.length > 0) {
    disambiguationKey = `NAME_HINTS(${sp.usbProductNameHints[0]})`;
  }

  let rustReachability = 'UNREACHABLE';
  if (inRustSpecs) {
    if (sp.supportLevel === 'detect_only') {
      rustReachability = 'DRIVERLESS';
    } else if (disambiguationKey !== 'NONE') {
      rustReachability = 'REACHABLE';
    }
  }

  return { dk, brand: sp.brand, supportLevel: sp.supportLevel, protocol: sp.protocol, primarySource, wiredPid, wirelessPid, disambiguationKey, rustReachability };
}

const filteredSpecs = allSpecs.filter(
  (sp) => !brandFilter || String(sp.brand || '').toLowerCase() === brandFilter
);
const rows = filteredSpecs.map(classifyEvidence);

if (isCheck) {
  const unreachable = rows.filter((r) => r.rustReachability === 'UNREACHABLE');
  const missingSource = rows.filter((r) => r.primarySource === 'MISSING');
  if (unreachable.length > 0 || missingSource.length > 0) {
    for (const r of unreachable) {
      console.error(`❌ [audit-hid-evidence] UNREACHABLE: ${r.dk} (${r.brand})`);
    }
    for (const r of missingSource) {
      console.error(`❌ [audit-hid-evidence] MISSING_SOURCE: ${r.dk} (${r.brand})`);
    }
    process.exit(1);
  }
  console.log(`✅ audit-hid-evidence OK (${rows.length} models checked | 0 UNREACHABLE | 0 MISSING_SOURCE)`);
} else if (isSummary) {
  const byBrand = new Map();
  let totalFullHid = 0;
  let totalDetectOnly = 0;
  for (const r of rows) {
    if (!byBrand.has(r.brand)) {
      byBrand.set(r.brand, { total: 0, fullHid: 0, detectOnly: 0, protocols: new Set() });
    }
    const entry = byBrand.get(r.brand);
    entry.total++;
    if (r.supportLevel === 'full_hid') {
      entry.fullHid++;
      totalFullHid++;
    } else {
      entry.detectOnly++;
      totalDetectOnly++;
    }
    entry.protocols.add(r.protocol);
  }
  console.log('brand | total | full_hid | detect_only | protocols');
  console.log('--- | ---: | ---: | ---: | ---');
  for (const [brand, entry] of Array.from(byBrand.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(
      `${brand} | ${entry.total} | ${entry.fullHid} | ${entry.detectOnly} | ${Array.from(entry.protocols).sort().join(', ')}`
    );
  }
  console.log(`TOTAL | ${rows.length} | ${totalFullHid} | ${totalDetectOnly} | ${byBrand.size} brands`);
} else {
  console.log('deviceKind | primarySource | wiredPid | wirelessPid | disambiguationKey | rustReachability');
  console.log('--- | --- | --- | --- | --- | ---');
  for (const r of rows) {
    console.log(`${r.dk} | ${r.primarySource} | ${r.wiredPid} | ${r.wirelessPid} | ${r.disambiguationKey} | ${r.rustReachability}`);
  }
}
