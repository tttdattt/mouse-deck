#!/usr/bin/env node
/**
 * Machine-generated HID evidence table for MOUSE DECK specs.
 * Usage:
 *   node scripts/audit-hid-evidence.mjs [--brand <name>] [--summary]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const specsDir = path.join(repoRoot, 'specs');

const args = process.argv.slice(2);
const isSummary = args.includes('--summary');
const brandIdx = args.indexOf('--brand');
const brandFilter = brandIdx >= 0 && args[brandIdx + 1] ? args[brandIdx + 1].toLowerCase() : null;

const specFiles = fs
  .readdirSync(specsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const specs = specFiles
  .map((f) => JSON.parse(fs.readFileSync(path.join(specsDir, f), 'utf-8')))
  .filter((sp) => !brandFilter || String(sp.brand || '').toLowerCase() === brandFilter);

if (isSummary) {
  const byBrand = new Map();
  let totalFullHid = 0;
  let totalDetectOnly = 0;
  for (const sp of specs) {
    const brand = sp.brand || 'UNKNOWN';
    if (!byBrand.has(brand)) {
      byBrand.set(brand, { total: 0, fullHid: 0, detectOnly: 0, protocols: new Set() });
    }
    const entry = byBrand.get(brand);
    entry.total++;
    if (sp.supportLevel === 'full_hid') {
      entry.fullHid++;
      totalFullHid++;
    } else {
      entry.detectOnly++;
      totalDetectOnly++;
    }
    entry.protocols.add(sp.protocol);
  }
  console.log('brand | total | full_hid | detect_only | protocols');
  console.log('--- | ---: | ---: | ---: | ---');
  for (const [brand, entry] of Array.from(byBrand.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(
      `${brand} | ${entry.total} | ${entry.fullHid} | ${entry.detectOnly} | ${Array.from(entry.protocols).sort().join(', ')}`
    );
  }
  console.log(`TOTAL | ${specs.length} | ${totalFullHid} | ${totalDetectOnly} | ${byBrand.size} brands`);
} else {
  console.log('deviceKind | brand | supportLevel | protocol | wired | wireless | cid/mid');
  console.log('--- | --- | --- | --- | --- | --- | ---');
  for (const sp of specs) {
    const wired = Array.isArray(sp?.usbPids?.wired) && sp.usbPids.wired.length > 0 ? sp.usbPids.wired.join(',') : '-';
    const wireless =
      Array.isArray(sp?.usbPids?.wireless) && sp.usbPids.wireless.length > 0 ? sp.usbPids.wireless.join(',') : '-';
    const cidMid =
      sp.compxCid != null || sp.compxMid != null ? `${sp.compxCid ?? '-'}/${sp.compxMid ?? '-'}` : '-';
    console.log(`${sp.deviceKind} | ${sp.brand} | ${sp.supportLevel} | ${sp.protocol} | ${wired} | ${wireless} | ${cidMid}`);
  }
}
