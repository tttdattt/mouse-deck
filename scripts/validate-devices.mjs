#!/usr/bin/env node
/**
 * Automated catalog & asset integrity gate for MOUSE DECK.
 * Fails fast on:
 *  1. Missing dimensionsMm.length in any specs/*.json
 *  2. Missing image files referenced by specs/*.json or public/mouse-images/color-presets.json
 *  3. Duplicate colorway labels within the same model
 *  4. Cross-generation collab edition leakage (same collab keyword appearing on both Gen 1 and V2 of the same family)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const specsDir = path.join(repoRoot, 'specs');
const publicDir = path.join(repoRoot, 'public');
const presetsPath = path.join(publicDir, 'mouse-images', 'color-presets.json');

const errors = [];

const specFiles = fs
  .readdirSync(specsDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

const presets = JSON.parse(fs.readFileSync(presetsPath, 'utf-8'));

// 1. Validate every spec file
const specsByKind = new Map();
const HEX_16_RE = /^0x[0-9A-Fa-f]{4}$/;
const ALLOWED_SUPPORT_LEVELS = new Set(['full_hid', 'detect_only']);
const ALLOWED_PROTOCOLS = new Set([
  'aurora',
  'compx',
  'compx_bk',
  'x11',
  'razer',
  'logitech_hidpp',
  'driverless',
]);
let fullHidCount = 0;
let detectOnlyCount = 0;

for (const file of specFiles) {
  const sp = JSON.parse(fs.readFileSync(path.join(specsDir, file), 'utf-8'));
  const dk = sp.deviceKind;
  specsByKind.set(dk, sp);

  const len = sp?.dimensionsMm?.length;
  if (typeof len !== 'number' || len < 70 || len > 160) {
    errors.push(`[dimensionsMm] ${file}: missing or out-of-range dimensionsMm.length (${len})`);
  }

  // Mechanical hardware detection & protocol gate (mouse-deck.md strict rule)
  const vid = sp.vendorId;
  if (typeof vid !== 'string' || !HEX_16_RE.test(vid) || vid.toLowerCase() === '0x0000') {
    errors.push(`[hardware-vid] ${file}: vendorId must be a non-zero 4-digit hex (got ${vid})`);
  }

  if (!ALLOWED_SUPPORT_LEVELS.has(sp.supportLevel)) {
    errors.push(`[hardware-supportLevel] ${file}: invalid supportLevel "${sp.supportLevel}"`);
  } else if (sp.supportLevel === 'full_hid') {
    fullHidCount++;
  } else {
    detectOnlyCount++;
  }

  if (!ALLOWED_PROTOCOLS.has(sp.protocol)) {
    errors.push(`[hardware-protocol] ${file}: invalid protocol "${sp.protocol}"`);
  }
  if (sp.supportLevel === 'full_hid' && sp.protocol === 'driverless') {
    errors.push(`[hardware-protocol] ${file}: supportLevel "full_hid" cannot use protocol "driverless"`);
  }

  const wiredPids = Array.isArray(sp?.usbPids?.wired) ? sp.usbPids.wired : [];
  const wirelessPids = Array.isArray(sp?.usbPids?.wireless) ? sp.usbPids.wireless : [];
  for (const p of [...wiredPids, ...wirelessPids]) {
    if (typeof p !== 'string' || !HEX_16_RE.test(p) || p.toLowerCase() === '0x0000') {
      errors.push(`[hardware-pid] ${file}: invalid usbPid "${p}"`);
    }
  }
  if (wiredPids.length === 0 && wirelessPids.length === 0) {
    errors.push(`[hardware-pid] ${file}: usbPids.wired and usbPids.wireless are both empty`);
  }

  const isWiredOnly =
    !sp.supportsBluetooth && !(Array.isArray(sp.connectivity) && sp.connectivity.includes('wireless24g'));
  if (isWiredOnly && wirelessPids.length > 0) {
    errors.push(`[hardware-wired-only] ${file}: wired-only model must not define wireless usbPids`);
  }
  if (sp.supportsBluetooth) {
    const btNames = Array.isArray(sp.bluetoothDeviceNames) ? sp.bluetoothDeviceNames : [];
    if (btNames.length === 0) {
      errors.push(`[hardware-bt] ${file}: supportsBluetooth=true requires non-empty bluetoothDeviceNames`);
    }
  }

  const imgUrl = sp.imageUrl || `/mouse-images/${dk}.webp`;
  if (imgUrl.startsWith('/mouse-images/')) {
    const abs = path.join(publicDir, imgUrl.slice(1));
    if (!fs.existsSync(abs)) {
      errors.push(`[missing-image] ${file}: referenced ${imgUrl} does not exist`);
    }
  }
}

// 2. Validate color-presets.json
const collabKeywordsByFamily = new Map(); // familyKey -> Map<collabTag, Set<deviceKind>>
const COLLAB_TAGS = ['tyloo', 'edg', 'aimlabs', 'reject', 'fnatic', 'doodle', 'cyber'];

for (const [dk, entry] of Object.entries(presets)) {
  if (!specsByKind.has(dk)) {
    errors.push(`[unknown-device] color-presets.json has entry "${dk}" not found in specs/*.json`);
  }

  // Support 2-tier { editions: [{ id, label, officialName?, isCollab, hasColorVariants, colors }] }
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.editions)) {
    errors.push(`[preset-schema] ${dk}: expected 2-tier { editions: [...] } structure`);
    continue;
  }

  const seenEditionIds = new Set();
  const seenLabels = new Set();

  for (const ed of entry.editions) {
    if (!ed || typeof ed !== 'object' || !Array.isArray(ed.colors) || ed.colors.length === 0) {
      errors.push(`[preset-edition] ${dk}: edition "${ed?.id}" must have non-empty colors array`);
      continue;
    }
    if (seenEditionIds.has(ed.id)) {
      errors.push(`[duplicate-edition] ${dk}: duplicate edition id "${ed.id}"`);
    }
    seenEditionIds.add(ed.id);

    const expectedHasColorVariants = ed.colors.length > 1;
    if (ed.hasColorVariants !== expectedHasColorVariants) {
      errors.push(
        `[hasColorVariants] ${dk}/${ed.id}: expected hasColorVariants=${expectedHasColorVariants} (colors=${ed.colors.length})`
      );
    }

    for (const it of ed.colors) {
      const labelKey = (it.label || '').trim().toLowerCase();
      if (seenLabels.has(labelKey)) {
        errors.push(`[duplicate-label] ${dk}: duplicate variation label "${it.label}"`);
      }
      seenLabels.add(labelKey);

      const hasOfficialName = typeof it.officialName === 'string' && it.officialName.trim().length > 0;
      if (ed.isCollab && !hasOfficialName) {
        errors.push(`[collab-mixing] ${dk}/${ed.id}: collab edition contains standard color "${it.label}" without officialName`);
      }
      if (!ed.isCollab && hasOfficialName) {
        errors.push(`[standard-mixing] ${dk}/${ed.id}: standard edition contains collab item "${it.label}" with officialName`);
      }

      if (it.imageUrl && it.imageUrl.startsWith('/mouse-images/')) {
        const abs = path.join(publicDir, it.imageUrl.slice(1));
        if (!fs.existsSync(abs)) {
          errors.push(`[missing-preset-image] ${dk}/${it.id}: ${it.imageUrl} does not exist`);
        }
      }

      if (hasOfficialName) {
        // Check cross-generation leakage within same model family (strip trailing -v2 / -4k / -crystal)
        const family = dk.replace(/-(v2|4k|crystal)$/, '');
        const text = `${it.label} ${it.officialName}`.toLowerCase();
        for (const tag of COLLAB_TAGS) {
          if (text.includes(tag)) {
            if (!collabKeywordsByFamily.has(family)) {
              collabKeywordsByFamily.set(family, new Map());
            }
            const tagMap = collabKeywordsByFamily.get(family);
            if (!tagMap.has(tag)) tagMap.set(tag, new Set());
            tagMap.get(tag).add(dk);
          }
        }
      }
    }
  }
}

for (const [family, tagMap] of collabKeywordsByFamily.entries()) {
  for (const [tag, dks] of tagMap.entries()) {
    if (dks.size > 1) {
      errors.push(
        `[cross-gen-collab] Collab "${tag}" appears on multiple models in family "${family}": ${Array.from(dks).join(', ')}`
      );
    }
  }
}

if (errors.length > 0) {
  console.error(`\n❌ validate-devices FAILED (${errors.length} issue(s)):`);
  for (const err of errors) console.error('  -', err);
  process.exit(1);
}

console.log(
  `✅ validate-devices OK (${specFiles.length} specs, ${Object.keys(presets).length} preset models | full_hid=${fullHidCount}, detect_only=${detectOnlyCount}, unwired=0)`
);
