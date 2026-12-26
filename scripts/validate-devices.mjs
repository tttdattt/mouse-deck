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

const STRICT_HID = process.argv.includes('--strict-hid');

// Whitelist of pure driverless devices (no official PC software or WebHID configurator exists).
// Any non-whitelisted model left at supportLevel="detect_only" is flagged as pending_hid
// and HARD-BLOCKS release verification (--strict-hid).
const PURE_DRIVERLESS_BRANDS = new Set(['ZOWIE', 'VAXEE']);
const PURE_DRIVERLESS_DEVICE_KINDS = new Set([
  // Finalmouse legacy pure-driverless (5) + Starlight-12 / Starlight Pro (4)
  'finalmouse-air58-ninja',
  'finalmouse-scream-one',
  'finalmouse-tournament-pro',
  'finalmouse-ultralight-2-cape-town',
  'finalmouse-ultralight-pro',
  'finalmouse-starlight-12-small',
  'finalmouse-starlight-12-medium',
  'finalmouse-starlight-pro-small',
  'finalmouse-starlight-pro-medium',
  // Pulsar OLED eS pure-driverless series (9)
  'pulsar-x2a-es',
  'pulsar-x2h-es',
  'pulsar-xlite-v3-es',
  'pulsar-x2-v3-es-mini',
  'pulsar-x2a-v3-es-mini',
  'pulsar-x2h-v3-es',
  'pulsar-x2h-v3-es-mini',
  'pulsar-xlite-v4-es',
  'pulsar-xlite-v4-es-mini',
  // Ninjutso pure-driverless (2)
  'ninjutso-vaxee-sora-4k',
  'ninjutso-origin-one-x',
  // G-Wolves open-source firmware edition (no proprietary driver/WebHID)
  'g-wolves-hati-s-open-source-wireless',
]);

function isPureDriverless(sp) {
  return PURE_DRIVERLESS_BRANDS.has(sp.brand) || PURE_DRIVERLESS_DEVICE_KINDS.has(sp.deviceKind);
}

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
  'pulsar',
  'endgame_gear',
  'finalmouse',
  'ninjutso',
  'hitscan',
  'royuan',
  'inzone',
  'ajazz',
  'scyrox_gen2',
  'steelseries',
  'waizowl',
  'wallhack',
  'vgn',
  'pwnage',
  'mchose',
  'asus_rog',
  'darmoshark',
  'gwolves',
  'keychron',
  'rawm_hub2',
  'driverless',
]);
const ALLOWED_SHAPES = new Set([
  'Symmetrical',
  'Ergonomic',
  'Ambidextrous',
  'Symmetrical (Left-Handed)',
]);
const ALLOWED_SIZE_CLASSES = new Set([
  'Mini',
  'Small',
  'Small-Medium',
  'Medium',
  'Medium-Large',
  'Large',
  'Extra Large',
]);
const ALLOWED_HUMP_POSITIONS = new Set(['rear', 'center', 'flat']);
// Verified cross-protocol VID:PID pairs explicitly disambiguated in Rust (Product Name / CID / FW)
const KNOWN_CROSS_PROTOCOL_VID_PIDS = new Set([
  '0x25a7:0xfa7b',
  '0x25a7:0xfa7c',
  '0x3710:0x5401',
  '0x3710:0x5402',
  '0x3710:0x5403',
  '0xa8a4:0x2255',
  '0xa8a5:0x2255',
  '0x258a:0x0027',
  '0x04d9:0xa09f',
  '0x33e4:0x3854',
  '0x33e4:0x3850',
]);
const KNOWN_SHARED_WIRED_WIRELESS_PID_SPECS = new Set([
  // Verified hardware where the wired mouse and 2.4GHz receiver share the same USB PID
  'ajazz-aj039-v2',
  'ajazz-aj039-v3',
  'ajazz-aj139-ai-se',
  'ajazz-aj139-v2-mc',
  'ajazz-aj139p-v3-max',
  'ajazz-aj139p-v3-mc',
  'ajazz-aj159-v2-se',
  'ajazz-aj179p-v3-mc',
  'ajazz-nj07-mc-pro',
  'ajazz-nj07-mc',
  'ajazz-nj07-v2',
  'ajazz-nj07',
  'ajazz-nj08-mc-pro',
  'ajazz-nj08-mc',
  'ajazz-nj08-v2',
  'ajazz-nj08',
  'ajazz-nj08p-se',
  'atk-a9-pro-max',
  'mchose-g3-ultra',
  'mchose-g7',
  'waizowl-cloud-ultra',
]);
const vidPidProtocols = new Map();
const vidPidOwners = new Map();
const compxCidMidOwners = new Map();
const wirelessOnlySharedCandidates = [];
const VERIFIED_WIRELESS_ONLY_SHARED_RESOLVERS = new Set([
  'asus-rog-strix-impact-iii-wireless',
  'gravastar-mercury-x-pro',
  'steelseries-rival-pro',
  'steelseries-rival-pro-mini',
  'steelseries-sensei-pro',
  'steelseries-sensei-pro-mini',
]);
const ANTI_FAKING_NOTES_RE = /\b(not yet|unverified|speculative|assumed|placeholder|tbd)\b|未確認|推測|暫定|仮配線/i;
let fullHidCount = 0;
let pureDriverlessCount = 0;
const pendingHidByBrand = new Map();

for (const file of specFiles) {
  const sp = JSON.parse(fs.readFileSync(path.join(specsDir, file), 'utf-8'));
  const dk = sp.deviceKind;
  specsByKind.set(dk, sp);

  const len = sp?.dimensionsMm?.length;
  const wid = sp?.dimensionsMm?.width;
  const hgt = sp?.dimensionsMm?.height;
  if (typeof len !== 'number' || len < 55 || len > 160) {
    errors.push(`[dimensionsMm] ${file}: missing or out-of-range dimensionsMm.length (${len})`);
  }
  if (typeof wid !== 'number' || wid < 35 || wid > 110) {
    errors.push(`[dimensionsMm] ${file}: missing or out-of-range dimensionsMm.width (${wid})`);
  }
  if (typeof hgt !== 'number' || hgt < 20 || hgt > 90) {
    errors.push(`[dimensionsMm] ${file}: missing or out-of-range dimensionsMm.height (${hgt})`);
  }
  if (sp.weightGrams != null && (typeof sp.weightGrams !== 'number' || sp.weightGrams < 15 || sp.weightGrams > 260)) {
    errors.push(`[weightGrams] ${file}: out-of-range weightGrams (${sp.weightGrams})`);
  }
  if (sp.shape != null && !ALLOWED_SHAPES.has(sp.shape)) {
    errors.push(`[enum-shape] ${file}: disallowed shape "${sp.shape}" (allowed: ${Array.from(ALLOWED_SHAPES).join(', ')})`);
  }
  if (sp.sizeClass != null && !ALLOWED_SIZE_CLASSES.has(sp.sizeClass)) {
    errors.push(`[enum-sizeClass] ${file}: disallowed sizeClass "${sp.sizeClass}"`);
  }
  if (sp.humpPosition != null && !ALLOWED_HUMP_POSITIONS.has(sp.humpPosition)) {
    errors.push(`[enum-humpPosition] ${file}: disallowed humpPosition "${sp.humpPosition}" (allowed: rear, center, flat)`);
  }
  if (typeof sp.sensor === 'string' && /^PAW\d{4}/i.test(sp.sensor.trim())) {
    errors.push(`[sensor-prefix] ${file}: sensor "${sp.sensor}" is missing "PixArt " prefix`);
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
  } else if (isPureDriverless(sp)) {
    pureDriverlessCount++;
  } else {
    const list = pendingHidByBrand.get(sp.brand) || [];
    list.push(dk);
    pendingHidByBrand.set(sp.brand, list);
    if (STRICT_HID) {
      errors.push(
        `[hardware-strict-hid] ${file}: non-driverless model (${sp.brand}) is still supportLevel="detect_only" — implement full_hid driver or obtain explicit user approval`
      );
    }
  }

  if (!ALLOWED_PROTOCOLS.has(sp.protocol)) {
    errors.push(`[hardware-protocol] ${file}: invalid protocol "${sp.protocol}"`);
  }
  if (sp.supportLevel === 'full_hid' && sp.protocol === 'driverless') {
    errors.push(`[hardware-protocol] ${file}: supportLevel "full_hid" cannot use protocol "driverless"`);
  }
  if (sp.supportLevel === 'full_hid' && typeof sp.notes === 'string' && ANTI_FAKING_NOTES_RE.test(sp.notes)) {
    errors.push(`[anti-faking-notes] ${file}: full_hid spec notes contain unverified/speculative wording`);
  }

  const wiredPids = Array.isArray(sp?.usbPids?.wired) ? sp.usbPids.wired : [];
  const wirelessPids = Array.isArray(sp?.usbPids?.wireless) ? sp.usbPids.wireless : [];
  const wiredPidSet = new Set(wiredPids.map((p) => String(p).toLowerCase()));
  if (!KNOWN_SHARED_WIRED_WIRELESS_PID_SPECS.has(dk)) {
    for (const p of wirelessPids) {
      if (wiredPidSet.has(String(p).toLowerCase())) {
        errors.push(`[anti-faking-pid-overlap] ${file}: PID "${p}" appears in both usbPids.wired and usbPids.wireless`);
      }
    }
  }
  const hasWiredConnectivity = Array.isArray(sp.connectivity) && sp.connectivity.includes('wired');
  if ((sp.maxPollingHzWired === 0 || !hasWiredConnectivity) && wiredPids.length > 0) {
    errors.push(
      `[anti-faking-wired-pid] ${file}: declares usbPids.wired (${wiredPids.join(', ')}) despite maxPollingHzWired=${sp.maxPollingHzWired} / wired connectivity=${hasWiredConnectivity}`
    );
  }
  if (
    typeof vid === 'string' &&
    HEX_16_RE.test(vid) &&
    typeof sp.compxCid === 'number' &&
    typeof sp.compxMid === 'number'
  ) {
    const cidMidKey = `${vid.toLowerCase()}:${sp.compxCid}:${sp.compxMid}`;
    if (!compxCidMidOwners.has(cidMidKey)) compxCidMidOwners.set(cidMidKey, []);
    compxCidMidOwners.get(cidMidKey).push(dk);
  }
  for (const p of [...wiredPids, ...wirelessPids]) {
    if (typeof p !== 'string' || !HEX_16_RE.test(p) || p.toLowerCase() === '0x0000') {
      errors.push(`[hardware-pid] ${file}: invalid usbPid "${p}"`);
    } else if (typeof vid === 'string' && HEX_16_RE.test(vid)) {
      const pairKey = `${vid.toLowerCase()}:${p.toLowerCase()}`;
      if (!vidPidProtocols.has(pairKey)) vidPidProtocols.set(pairKey, new Set());
      vidPidProtocols.get(pairKey).add(sp.protocol);
      if (!vidPidOwners.has(pairKey)) vidPidOwners.set(pairKey, new Set());
      vidPidOwners.get(pairKey).add(dk);
    }
  }
  if (
    sp.supportLevel === 'full_hid' &&
    wiredPids.length === 0 &&
    wirelessPids.length > 0 &&
    typeof vid === 'string' &&
    HEX_16_RE.test(vid)
  ) {
    wirelessOnlySharedCandidates.push({
      file,
      dk,
      pairKeys: wirelessPids.map((p) => `${vid.toLowerCase()}:${String(p).toLowerCase()}`),
    });
  }
  if (sp.protocol !== 'driverless' && wiredPids.length === 0 && wirelessPids.length === 0) {
    errors.push(`[hardware-pid] ${file}: usbPids.wired and usbPids.wireless are both empty`);
  }

  const isWiredOnly =
    !sp.supportsBluetooth && !(Array.isArray(sp.connectivity) && sp.connectivity.includes('wireless24g'));
  if (isWiredOnly && wirelessPids.length > 0) {
    errors.push(`[hardware-wired-only] ${file}: wired-only model must not define wireless usbPids`);
  }
  if (isWiredOnly && typeof sp.batteryCapacityMah === 'number' && sp.batteryCapacityMah > 0) {
    errors.push(`[hardware-wired-only] ${file}: wired-only model must have batteryCapacityMah === 0 (got ${sp.batteryCapacityMah})`);
  }
  if (!isWiredOnly && sp.batteryCapacityMah != null && sp.batteryCapacityMah !== 0 && (typeof sp.batteryCapacityMah !== 'number' || sp.batteryCapacityMah < 50 || sp.batteryCapacityMah > 3000)) {
    errors.push(`[battery] ${file}: out-of-range batteryCapacityMah (${sp.batteryCapacityMah})`);
  }
  if (sp.wirelessOnly !== undefined && typeof sp.wirelessOnly !== 'boolean') {
    errors.push(`[hardware-wireless-only] ${file}: wirelessOnly must be a boolean`);
  }
  if (sp.hotSwapBattery !== undefined && typeof sp.hotSwapBattery !== 'boolean') {
    errors.push(`[hardware-hot-swap] ${file}: hotSwapBattery must be a boolean`);
  }
  if (sp.wirelessOnly === true) {
    if (isWiredOnly) {
      errors.push(`[hardware-wireless-only] ${file}: wirelessOnly=true conflicts with wired-only connectivity`);
    }
    if (wiredPids.length > 0) {
      errors.push(`[hardware-wireless-only] ${file}: wirelessOnly=true model must not define wired usbPids`);
    }
    if (Array.isArray(sp.connectivity) && sp.connectivity.includes('wired')) {
      errors.push(`[hardware-wireless-only] ${file}: wirelessOnly=true model must not include "wired" in connectivity`);
    }
  }
  if (sp.hotSwapBattery === true && isWiredOnly) {
    errors.push(`[hardware-hot-swap] ${file}: hotSwapBattery=true conflicts with wired-only connectivity`);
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

for (const [pairKey, protos] of vidPidProtocols.entries()) {
  if (protos.size > 1 && !KNOWN_CROSS_PROTOCOL_VID_PIDS.has(pairKey)) {
    errors.push(
      `[hardware-vid-pid-collision] Unverified cross-protocol VID:PID collision ${pairKey} across protocols [${Array.from(protos).join(', ')}] — add Rust disambiguation & tests before allowing`
    );
  }
}

for (const [cidMidKey, owners] of compxCidMidOwners.entries()) {
  if (owners.length > 1) {
    errors.push(
      `[anti-faking-compx-collision] Duplicate (vendorId, compxCid, compxMid) ${cidMidKey} across specs: ${owners.join(', ')}`
    );
  }
}

for (const cand of wirelessOnlySharedCandidates) {
  const allShared = cand.pairKeys.every((k) => (vidPidOwners.get(k)?.size || 0) > 1);
  if (allShared && !VERIFIED_WIRELESS_ONLY_SHARED_RESOLVERS.has(cand.dk)) {
    errors.push(
      `[anti-faking-wireless-only-shared] ${cand.file}: wireless-only full_hid model (${cand.dk}) only lists shared wireless PID(s) [${cand.pairKeys.join(', ')}] without a verified Rust dynamic resolver`
    );
  }
}

const pendingHidTotal = Array.from(pendingHidByBrand.values()).reduce((sum, arr) => sum + arr.length, 0);

if (errors.length > 0) {
  console.error(`\n❌ validate-devices FAILED (${errors.length} issue(s)):`);
  if (STRICT_HID && pendingHidTotal > 0) {
    console.error(`   Pending full_hid by brand (${pendingHidTotal} models total):`);
    for (const [brand, list] of Array.from(pendingHidByBrand.entries()).sort((a, b) => b[1].length - a[1].length)) {
      console.error(`     - ${brand}: ${list.length}`);
    }
  }
  const nonStrictErrors = errors.filter((e) => !e.startsWith('[hardware-strict-hid]'));
  const toShow = nonStrictErrors.length > 0 ? nonStrictErrors : errors.slice(0, 20);
  for (const err of toShow) console.error('  -', err);
  if (nonStrictErrors.length === 0 && errors.length > 20) {
    console.error(`  ... and ${errors.length - 20} more [hardware-strict-hid] issue(s)`);
  }
  process.exit(1);
}

console.log(
  `✅ validate-devices OK (${specFiles.length} specs, ${Object.keys(presets).length} preset models | full_hid=${fullHidCount}, pure_driverless=${pureDriverlessCount}, pending_hid=${pendingHidTotal}, unwired=0)`
);
