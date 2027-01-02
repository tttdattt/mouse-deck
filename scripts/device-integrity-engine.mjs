#!/usr/bin/env node
/**
 * Unified Device Integrity Engine for MOUSE DECK.
 * Consolidates catalog/schema validation, 11 anti-faking hardware gates,
 * Rust protocol wiring & reachability checks, and machine-generated HID evidence tables.
 *
 * Modes:
 *   node scripts/device-integrity-engine.mjs --check [--strict-hid]
 *   node scripts/device-integrity-engine.mjs --summary
 *   node scripts/device-integrity-engine.mjs --unverified-report
 *   node scripts/device-integrity-engine.mjs --brand "<Brand>"
 *   node scripts/device-integrity-engine.mjs --diff [git_ref]
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const specsDir = path.join(repoRoot, 'specs');
const unverifiedSharedDonglesPath = path.join(specsDir, 'unverified-shared-dongles.json');
const publicDir = path.join(repoRoot, 'public');
const presetsPath = path.join(publicDir, 'mouse-images', 'color-presets.json');
const srcTauriSrcDir = path.join(repoRoot, 'src-tauri', 'src');
const protocolsDir = path.join(srcTauriSrcDir, 'protocols');
const mouseSpecsRsPath = path.join(srcTauriSrcDir, 'mouse_specs.rs');
const gwolvesRsPath = path.join(protocolsDir, 'gwolves_protocol.rs');
const commandsRsPath = path.join(srcTauriSrcDir, 'commands.rs');
const collectionRsPath = path.join(srcTauriSrcDir, 'collection.rs');

const args = process.argv.slice(2);
const STRICT_HID = args.includes('--strict-hid');
const IS_CHECK = args.includes('--check') || STRICT_HID;
const IS_SUMMARY = args.includes('--summary');
const IS_UNVERIFIED_REPORT = args.includes('--unverified-report');
const diffIdx = args.indexOf('--diff');
const IS_DIFF = diffIdx >= 0;
const DIFF_REF = IS_DIFF && args[diffIdx + 1] && !args[diffIdx + 1].startsWith('--') ? args[diffIdx + 1] : null;
const brandIdx = args.indexOf('--brand');
const BRAND_FILTER = brandIdx >= 0 && args[brandIdx + 1] ? args[brandIdx + 1].toLowerCase() : null;

const HEX_16_RE = /^0x[0-9A-Fa-f]{4}$/;
const ANTI_FAKING_NOTES_RE = /\b(not yet|unverified|speculative|assumed|placeholder|tbd)\b|未確認|推測|暫定|仮配線/i;

const PURE_DRIVERLESS_BRANDS = new Set(['ZOWIE', 'VAXEE']);
const PURE_DRIVERLESS_DEVICE_KINDS = new Set([
  'finalmouse-air58-ninja',
  'finalmouse-scream-one',
  'finalmouse-tournament-pro',
  'finalmouse-ultralight-2-cape-town',
  'finalmouse-ultralight-pro',
  'finalmouse-starlight-12-small',
  'finalmouse-starlight-12-medium',
  'finalmouse-starlight-pro-small',
  'finalmouse-starlight-pro-medium',
  'pulsar-x2a-es',
  'pulsar-x2h-es',
  'pulsar-xlite-v3-es',
  'pulsar-x2-v3-es-mini',
  'pulsar-x2a-v3-es-mini',
  'pulsar-x2h-v3-es',
  'pulsar-x2h-v3-es-mini',
  'pulsar-xlite-v4-es',
  'pulsar-xlite-v4-es-mini',
  'ninjutso-vaxee-sora-4k',
  'ninjutso-origin-one-x',
  'g-wolves-hati-s-open-source-wireless',
]);

const ALLOWED_SUPPORT_LEVELS = new Set(['full_hid', 'detect_only']);
const ALLOWED_PROTOCOLS = new Set([
  'aurora', 'compx', 'compx_bk', 'x11', 'razer', 'logitech_hidpp', 'pulsar',
  'endgame_gear', 'finalmouse', 'ninjutso', 'hitscan', 'royuan', 'inzone',
  'ajazz', 'scyrox_gen2', 'steelseries', 'waizowl', 'wallhack', 'vgn',
  'pwnage', 'mchose', 'asus_rog', 'darmoshark', 'gwolves', 'keychron',
  'rawm_hub2', 'driverless',
]);
const ALLOWED_SHAPES = new Set(['Symmetrical', 'Ergonomic', 'Ambidextrous', 'Symmetrical (Left-Handed)']);
const ALLOWED_SIZE_CLASSES = new Set(['Mini', 'Small', 'Small-Medium', 'Medium', 'Medium-Large', 'Large', 'Extra Large']);
const ALLOWED_HUMP_POSITIONS = new Set(['rear', 'center', 'flat']);

const KNOWN_CROSS_PROTOCOL_VID_PIDS = new Set([
  '0x25a7:0xfa7b', '0x25a7:0xfa7c', '0x3710:0x5401', '0x3710:0x5402',
  '0x3710:0x5403', '0xa8a4:0x2255', '0xa8a5:0x2255', '0x258a:0x0027',
  '0x04d9:0xa09f', '0x33e4:0x3854', '0x33e4:0x3850',
]);

const KNOWN_SHARED_WIRED_WIRELESS_PID_SPECS = new Set([
  'ajazz-aj039-v2', 'ajazz-aj039-v3', 'ajazz-aj139-ai-se', 'ajazz-aj139-v2-mc',
  'ajazz-aj139p-v3-max', 'ajazz-aj139p-v3-mc', 'ajazz-aj159-v2-se', 'ajazz-aj179p-v3-mc',
  'ajazz-nj07-mc-pro', 'ajazz-nj07-mc', 'ajazz-nj07-v2', 'ajazz-nj07',
  'ajazz-nj08-mc-pro', 'ajazz-nj08-mc', 'ajazz-nj08-v2', 'ajazz-nj08', 'ajazz-nj08p-se',
  'atk-a9-pro-max', 'mchose-g3-ultra', 'mchose-k7-ultra', 'mchose-l7-pro',
  'mchose-g7', 'waizowl-cloud-ultra',
]);

const VERIFIED_WIRELESS_ONLY_SHARED_RESOLVERS = new Set([
  'asus-rog-strix-impact-iii-wireless',
  'gravastar-mercury-x-pro',
  'steelseries-rival-pro',
  'steelseries-rival-pro-mini',
  'steelseries-sensei-pro',
  'steelseries-sensei-pro-mini',
]);

// Single-SKU-PID brands where >2 models sharing the exact same wired PID indicates a cloned PID bug
const SINGLE_SKU_WIRED_PID_BRANDS = new Set([
  'Razer', 'SteelSeries', 'Keychron', 'Lemokey', 'RAWM',
  'HITSCAN', 'Waizowl', 'WALLHACK', 'SONY INZONE', 'Endgame Gear',
]);

const PROTOCOL_RUST_SYMBOLS = {
  aurora: ['HidDeviceClient', '"aurora"'],
  compx: ['CompxHidClient', '"compx"'],
  compx_bk: ['CompxHidClient', '"compx_bk"'],
  x11: ['X11HidClient', '"x11"'],
  keychron: ['keychron_protocol', '"keychron"'],
};

function isPureDriverless(sp) {
  return PURE_DRIVERLESS_BRANDS.has(sp.brand) || PURE_DRIVERLESS_DEVICE_KINDS.has(sp.deviceKind);
}

function loadUnverifiedSharedDongles(filePath) {
  const set = new Set();
  const entries = [];
  if (!fs.existsSync(filePath)) return { set, entries };
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.models) ? raw.models : Object.values(raw || {}));
  for (const entry of list) {
    entries.push(entry);
    if (typeof entry === 'string') set.add(entry);
    else if (entry && typeof entry.deviceKind === 'string') set.add(entry.deviceKind);
  }
  return { set, entries };
}

function isNonGitHubHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const isGitHub =
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'raw.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com');
    return !isGitHub;
  } catch {
    return false;
  }
}

function collectRsFiles(dir) {
  const res = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) res.push(...collectRsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.rs')) res.push(full);
  }
  return res;
}

function stripRustTestsAndComments(src) {
  function skipRawString(text, start) {
    let idx = start;
    if (text[idx] === 'b') idx++;
    if (text[idx] !== 'r') return -1;
    idx++;
    let hashes = 0;
    while (text[idx] === '#') {
      hashes++;
      idx++;
    }
    if (text[idx] !== '"') return -1;
    const closer = '"' + '#'.repeat(hashes);
    const end = text.indexOf(closer, idx + 1);
    return end === -1 ? text.length : end + closer.length;
  }
  function skipCharOrStr(text, idx) {
    if ((text[idx] === 'r' || (text[idx] === 'b' && text[idx + 1] === 'r')) && (text[idx + 1] === '"' || text[idx + 1] === '#' || text[idx + 2] === '"' || text[idx + 2] === '#')) {
      const rEnd = skipRawString(text, idx);
      if (rEnd !== -1) return rEnd;
    }
    if (text[idx] === '"') {
      let j = idx + 1;
      while (j < text.length) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '"') return j + 1;
        j++;
      }
      return text.length;
    }
    if (text[idx] === '\'' && text[idx + 1] === '\\') {
      const close = text.indexOf('\'', idx + 2);
      if (close !== -1 && close - idx <= 10) return close + 1;
    } else if (text[idx] === '\'' && text[idx + 2] === '\'' && text[idx + 1] !== '\n') {
      return idx + 3;
    }
    return -1;
  }

  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('#[cfg(test)]', i)) {
      let j = i + '#[cfg(test)]'.length;
      let depth = 0;
      let seenBrace = false;
      while (j < src.length) {
        const nextLit = skipCharOrStr(src, j);
        if (nextLit !== -1) { j = nextLit; continue; }
        if (src[j] === '/' && src[j + 1] === '*') {
          const end = src.indexOf('*/', j + 2);
          j = end === -1 ? src.length : end + 2;
          continue;
        }
        if (src[j] === '/' && src[j + 1] === '/') {
          while (j < src.length && src[j] !== '\n') j++;
          continue;
        }
        const ch = src[j];
        if (ch === '{') {
          depth++;
          seenBrace = true;
        } else if (ch === '}') {
          depth--;
          if (seenBrace && depth === 0) {
            j++;
            break;
          }
        } else if (ch === ';' && !seenBrace) {
          j++;
          break;
        }
        j++;
      }
      i = j;
      continue;
    }
    const nextLit = skipCharOrStr(src, i);
    if (nextLit !== -1) {
      out += src.slice(i, nextLit);
      i = nextLit;
      continue;
    }
    out += src[i];
    i++;
  }
  // Strip /* ... */ and // ... comments outside string/char literals
  let clean = '';
  let k = 0;
  while (k < out.length) {
    const nextLit = skipCharOrStr(out, k);
    if (nextLit !== -1) {
      clean += out.slice(k, nextLit);
      k = nextLit;
      continue;
    }
    if (out[k] === '/' && out[k + 1] === '*') {
      const end = out.indexOf('*/', k + 2);
      k = end === -1 ? out.length : end + 2;
      continue;
    }
    if (out[k] === '/' && out[k + 1] === '/') {
      while (k < out.length && out[k] !== '\n') k++;
      continue;
    }
    clean += out[k];
    k++;
  }
  return clean;
}

function extractRustFnBody(text, fnPattern) {
  const m = fnPattern.exec(text);
  if (!m) return '';
  const braceStart = text.indexOf('{', m.index);
  if (braceStart < 0) return '';
  let depth = 0;
  for (let i = braceStart; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) return text.slice(braceStart, i + 1);
    }
  }
  return '';
}

const { set: unverifiedSharedDongles, entries: unverifiedSharedDongleEntries } = loadUnverifiedSharedDongles(unverifiedSharedDonglesPath);
const specFiles = fs
  .readdirSync(specsDir)
  .filter((f) => f.endsWith('.json') && f !== 'unverified-shared-dongles.json')
  .sort();
const allSpecs = specFiles.map((f) => ({
  file: f,
  sp: JSON.parse(fs.readFileSync(path.join(specsDir, f), 'utf-8')),
}));
const presets = JSON.parse(fs.readFileSync(presetsPath, 'utf-8'));
const mouseSpecsRs = fs.readFileSync(mouseSpecsRsPath, 'utf-8');
const gwolvesRs = fs.readFileSync(gwolvesRsPath, 'utf-8');
const commandsRs = fs.readFileSync(commandsRsPath, 'utf-8');
const collectionRs = fs.readFileSync(collectionRsPath, 'utf-8');
const allRsNonTest = collectRsFiles(srcTauriSrcDir).map((file) => ({
  file,
  rel: path.relative(repoRoot, file).replace(/\\/g, '/'),
  text: stripRustTestsAndComments(fs.readFileSync(file, 'utf-8')),
}));
const protoRsNonTest = allRsNonTest.filter((r) => r.file.startsWith(protocolsDir + path.sep));
const combinedProtoNonTest = protoRsNonTest.map((r) => r.text).join('\n');

const errors = [];
const specsByKind = new Map();
const vidPidProtocols = new Map();
const vidPidOwners = new Map();
const wirelessVidPidOwners = new Map();
const wiredPidOwnersByBrand = new Map();
const compxCidMidOwners = new Map();
const wirelessOnlySharedCandidates = [];
const usedFullHidProtocols = new Set();
const pendingHidByBrand = new Map();
let fullHidCount = 0;
let pureDriverlessCount = 0;
let unverifiedSharedDongleCount = 0;

// Layer 1 & Layer 2: Catalog, Schema, Anti-Faking
for (const { file, sp } of allSpecs) {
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
    errors.push(`[enum-shape] ${file}: disallowed shape "${sp.shape}"`);
  }
  if (sp.sizeClass != null && !ALLOWED_SIZE_CLASSES.has(sp.sizeClass)) {
    errors.push(`[enum-sizeClass] ${file}: disallowed sizeClass "${sp.sizeClass}"`);
  }
  if (sp.humpPosition != null && !ALLOWED_HUMP_POSITIONS.has(sp.humpPosition)) {
    errors.push(`[enum-humpPosition] ${file}: disallowed humpPosition "${sp.humpPosition}"`);
  }
  if (typeof sp.sensor === 'string' && /^PAW\d{4}/i.test(sp.sensor.trim())) {
    errors.push(`[sensor-prefix] ${file}: sensor "${sp.sensor}" is missing "PixArt " prefix`);
  }

  const vid = sp.vendorId;
  if (typeof vid !== 'string' || !HEX_16_RE.test(vid) || vid.toLowerCase() === '0x0000') {
    errors.push(`[hardware-vid] ${file}: vendorId must be a non-zero 4-digit hex (got ${vid})`);
  }

  if (!ALLOWED_SUPPORT_LEVELS.has(sp.supportLevel)) {
    errors.push(`[hardware-supportLevel] ${file}: invalid supportLevel "${sp.supportLevel}"`);
  } else if (sp.supportLevel === 'full_hid') {
    fullHidCount++;
    usedFullHidProtocols.add(sp.protocol);
  } else if (isPureDriverless(sp)) {
    pureDriverlessCount++;
  } else {
    const list = pendingHidByBrand.get(sp.brand) || [];
    list.push(dk);
    pendingHidByBrand.set(sp.brand, list);
    if (STRICT_HID) {
      errors.push(`[hardware-strict-hid] ${file}: non-driverless model (${sp.brand}) is still supportLevel="detect_only"`);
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
    errors.push(`[anti-faking-wired-pid] ${file}: declares usbPids.wired despite wired connectivity=${hasWiredConnectivity} / maxPollingHzWired=${sp.maxPollingHzWired}`);
  }
  if (typeof vid === 'string' && HEX_16_RE.test(vid) && typeof sp.compxCid === 'number') {
    const midList = [];
    if (typeof sp.compxMid === 'number') midList.push(sp.compxMid);
    if (Array.isArray(sp.compxMids)) {
      for (const mv of sp.compxMids) {
        if (typeof mv === 'number' && !midList.includes(mv)) midList.push(mv);
      }
    }
    for (const mv of midList) {
      const cidMidKey = `${vid.toLowerCase()}:${sp.compxCid}:${mv}`;
      if (!compxCidMidOwners.has(cidMidKey)) compxCidMidOwners.set(cidMidKey, []);
      compxCidMidOwners.get(cidMidKey).push(dk);
    }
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
  if (sp.supportLevel === 'full_hid' && typeof vid === 'string' && HEX_16_RE.test(vid)) {
    for (const p of wiredPids) {
      const bKey = `${sp.brand}|${vid.toLowerCase()}:${String(p).toLowerCase()}`;
      if (!wiredPidOwnersByBrand.has(bKey)) wiredPidOwnersByBrand.set(bKey, []);
      wiredPidOwnersByBrand.get(bKey).push(dk);
    }
    for (const p of wirelessPids) {
      const wKey = `${vid.toLowerCase()}:${String(p).toLowerCase()}`;
      if (!wirelessVidPidOwners.has(wKey)) wirelessVidPidOwners.set(wKey, new Set());
      wirelessVidPidOwners.get(wKey).add(dk);
    }
  }
  if (sp.supportLevel === 'full_hid' && wiredPids.length === 0 && wirelessPids.length > 0 && typeof vid === 'string' && HEX_16_RE.test(vid)) {
    wirelessOnlySharedCandidates.push({
      file,
      dk,
      pairKeys: wirelessPids.map((p) => `${vid.toLowerCase()}:${String(p).toLowerCase()}`),
    });
  }
  if (sp.protocol !== 'driverless' && wiredPids.length === 0 && wirelessPids.length === 0) {
    errors.push(`[hardware-pid] ${file}: usbPids.wired and usbPids.wireless are both empty`);
  }

  const isWiredOnly = !sp.supportsBluetooth && !(Array.isArray(sp.connectivity) && sp.connectivity.includes('wireless24g'));
  if (isWiredOnly && wirelessPids.length > 0) {
    errors.push(`[hardware-wired-only] ${file}: wired-only model must not define wireless usbPids`);
  }
  if (isWiredOnly && typeof sp.batteryCapacityMah === 'number' && sp.batteryCapacityMah > 0) {
    errors.push(`[hardware-wired-only] ${file}: wired-only model must have batteryCapacityMah === 0`);
  }
  if (!isWiredOnly && sp.batteryCapacityMah != null && sp.batteryCapacityMah !== 0 && (typeof sp.batteryCapacityMah !== 'number' || sp.batteryCapacityMah < 50 || sp.batteryCapacityMah > 3000)) {
    errors.push(`[battery] ${file}: out-of-range batteryCapacityMah (${sp.batteryCapacityMah})`);
  }
  if (sp.supportsBluetooth && (!Array.isArray(sp.bluetoothDeviceNames) || sp.bluetoothDeviceNames.length === 0)) {
    errors.push(`[hardware-bt] ${file}: supportsBluetooth=true requires non-empty bluetoothDeviceNames`);
  }

  const imgUrl = sp.imageUrl || `/mouse-images/${dk}.webp`;
  if (imgUrl.startsWith('/mouse-images/') && !fs.existsSync(path.join(publicDir, imgUrl.slice(1)))) {
    errors.push(`[missing-image] ${file}: referenced ${imgUrl} does not exist`);
  }
}

// Color presets validation
const collabKeywordsByFamily = new Map();
const COLLAB_TAGS = ['tyloo', 'edg', 'aimlabs', 'reject', 'fnatic', 'doodle', 'cyber'];
for (const [dk, entry] of Object.entries(presets)) {
  if (!specsByKind.has(dk)) errors.push(`[unknown-device] color-presets.json has "${dk}" not in specs/*.json`);
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.editions)) {
    errors.push(`[preset-schema] ${dk}: expected 2-tier { editions: [...] }`);
    continue;
  }
  const seenEditionIds = new Set();
  const seenLabels = new Set();
  for (const ed of entry.editions) {
    if (!ed || typeof ed !== 'object' || !Array.isArray(ed.colors) || ed.colors.length === 0) {
      errors.push(`[preset-edition] ${dk}: edition "${ed?.id}" must have non-empty colors array`);
      continue;
    }
    if (seenEditionIds.has(ed.id)) errors.push(`[duplicate-edition] ${dk}: duplicate edition id "${ed.id}"`);
    seenEditionIds.add(ed.id);
    const expectedVariants = ed.colors.length > 1;
    if (ed.hasColorVariants !== expectedVariants) {
      errors.push(`[hasColorVariants] ${dk}/${ed.id}: expected ${expectedVariants}`);
    }
    for (const it of ed.colors) {
      const labelKey = (it.label || '').trim().toLowerCase();
      if (seenLabels.has(labelKey)) errors.push(`[duplicate-label] ${dk}: duplicate variation "${it.label}"`);
      seenLabels.add(labelKey);
      const hasOfficialName = typeof it.officialName === 'string' && it.officialName.trim().length > 0;
      if (ed.isCollab && !hasOfficialName) errors.push(`[collab-mixing] ${dk}/${ed.id}: missing officialName`);
      if (!ed.isCollab && hasOfficialName) errors.push(`[standard-mixing] ${dk}/${ed.id}: unexpected officialName`);
      if (it.imageUrl && it.imageUrl.startsWith('/mouse-images/') && !fs.existsSync(path.join(publicDir, it.imageUrl.slice(1)))) {
        errors.push(`[missing-preset-image] ${dk}/${it.id}: ${it.imageUrl} does not exist`);
      }
      if (hasOfficialName) {
        const family = dk.replace(/-(v2|4k|crystal)$/, '');
        const text = `${it.label} ${it.officialName}`.toLowerCase();
        for (const tag of COLLAB_TAGS) {
          if (text.includes(tag)) {
            if (!collabKeywordsByFamily.has(family)) collabKeywordsByFamily.set(family, new Map());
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
    if (dks.size > 1) errors.push(`[cross-gen-collab] "${tag}" appears across ${Array.from(dks).join(', ')} in "${family}"`);
  }
}

// Cross-spec anti-faking gates
for (const [pairKey, protos] of vidPidProtocols.entries()) {
  if (protos.size > 1 && !KNOWN_CROSS_PROTOCOL_VID_PIDS.has(pairKey)) {
    errors.push(`[hardware-vid-pid-collision] Unverified VID:PID collision ${pairKey} across [${Array.from(protos).join(', ')}]`);
  }
}
for (const [cidMidKey, owners] of compxCidMidOwners.entries()) {
  if (owners.length > 1) {
    errors.push(`[anti-faking-compx-collision] Duplicate (vendorId, compxCid, compxMid) ${cidMidKey}: ${owners.join(', ')}`);
  }
}
for (const cand of wirelessOnlySharedCandidates) {
  if (cand.pairKeys.every((k) => (vidPidOwners.get(k)?.size || 0) > 1) && !VERIFIED_WIRELESS_ONLY_SHARED_RESOLVERS.has(cand.dk)) {
    errors.push(`[anti-faking-wireless-only-shared] ${cand.file}: wireless-only full_hid (${cand.dk}) only lists shared wireless PID(s) [${cand.pairKeys.join(', ')}]`);
  }
}
for (const [bKey, dks] of wiredPidOwnersByBrand.entries()) {
  const [brand, vidPid] = bKey.split('|');
  if (SINGLE_SKU_WIRED_PID_BRANDS.has(brand) && dks.length > 2) {
    errors.push(`[anti-faking-wired-clone] ${brand} has ${dks.length} full_hid models cloning wired PID ${vidPid}: ${dks.join(', ')}`);
  }
}
for (const proto of usedFullHidProtocols) {
  const syms = PROTOCOL_RUST_SYMBOLS[proto] || [`"${proto}"`];
  if (!syms.some((s) => commandsRs.includes(s))) {
    errors.push(`[anti-faking-rust-wiring] Protocol "${proto}" is not wired in src-tauri/src/commands.rs`);
  }
  if (!syms.some((s) => collectionRs.includes(s))) {
    errors.push(`[anti-faking-rust-wiring] Protocol "${proto}" is not wired in src-tauri/src/collection.rs`);
  }
}

// Gate 9: Shared Wireless Dongle Disambiguation Gate
function hasRealSharedWirelessDisambiguationKey(sp) {
  const dk = sp.deviceKind;
  if (sp.compxCid != null && sp.compxMid != null) return true;
  if (sp.compxCid != null && Array.isArray(sp.compxMids) && sp.compxMids.length > 0) return true;
  if (combinedProtoNonTest.includes(`"${dk}"`)) return true;
  return false;
}

for (const { file, sp } of allSpecs) {
  if (sp.supportLevel !== 'full_hid') continue;
  const dk = sp.deviceKind;
  const vid = String(sp.vendorId || '').toLowerCase();
  const wirelessArr = Array.isArray(sp?.usbPids?.wireless) ? sp.usbPids.wireless : [];
  const sharedWirelessKeys = wirelessArr
    .map((p) => `${vid}:${String(p).toLowerCase()}`)
    .filter((k) => (wirelessVidPidOwners.get(k)?.size || 0) >= 2);
  if (sharedWirelessKeys.length === 0) continue;

  if (unverifiedSharedDongles.has(dk)) {
    unverifiedSharedDongleCount++;
  } else if (!hasRealSharedWirelessDisambiguationKey(sp)) {
    errors.push(
      `[anti-faking-shared-wireless-disambiguation] ${file}: ${dk} (${sp.protocol}) shares wireless VID:PID [${sharedWirelessKeys.join(', ')}] with 2+ full_hid models but lacks compxCid+compxMid, a Rust protocol resolver, or an entry in specs/unverified-shared-dongles.json`
    );
  }
}

// Gate 10: Non-test resolve_* Wiring Check
for (const { rel, text } of protoRsNonTest) {
  const fnRe = /pub\s+fn\s+(resolve_[a-zA-Z0-9_]+)/g;
  let m;
  while ((m = fnRe.exec(text)) !== null) {
    const fnName = m[1];
    const wordRe = new RegExp(`\\b${fnName}\\b`, 'g');
    let refs = 0;
    for (const rsFile of allRsNonTest) {
      const hits = rsFile.text.match(wordRe);
      if (hits) refs += hits.length;
    }
    if (refs < 2) {
      errors.push(`[anti-faking-unused-resolver] ${rel}: pub fn ${fnName} is not referenced in non-test Rust code`);
    }
  }
}

// Gate 11: Unverified Shared Dongles Official Driver Verification Gate
// Gate 12: 4-Stage Waterfall Proof Gate (research -> web_driver -> desktop_driver -> protocol_oss)
// Gate 13: Ceiling Lock on Unverified Shared Dongles
// Gate 15: Real Downloaded Artifact SHA-256 Proof Gate
const REQUIRED_UNVERIFIED_STAGES = ['research', 'web_driver', 'desktop_driver', 'protocol_oss'];
const MAX_APPROVED_UNVERIFIED_SHARED_DONGLES = 19;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;
const ARTIFACT_EXT_RE = /\.(exe|zip|rar|7z|js|mjs|ts|json|ini|cfg|xml|c|h|py)$/i;

for (let idx = 0; idx < unverifiedSharedDongleEntries.length; idx++) {
  const entry = unverifiedSharedDongleEntries[idx];
  const label =
    typeof entry === 'string'
      ? entry
      : (entry && typeof entry.deviceKind === 'string' ? entry.deviceKind : `entry[${idx}]`);
  if (!entry || typeof entry !== 'object' || entry.officialDriverChecked !== true) {
    errors.push(
      `[anti-faking-unverified-official-driver-required] specs/unverified-shared-dongles.json: "${label}" must set officialDriverChecked: true (公式ドライバを直接確認せずに未取得・判別不可とすることは絶対禁止)`
    );
  }
  const searchedUrls = entry && typeof entry === 'object' && Array.isArray(entry.searchedUrls) ? entry.searchedUrls : [];
  if (!searchedUrls.some(isNonGitHubHttpUrl)) {
    errors.push(
      `[anti-faking-unverified-official-driver-required] specs/unverified-shared-dongles.json: "${label}" must include at least one non-GitHub official vendor driver/web-driver URL in searchedUrls (github.com-only is forbidden)`
    );
  }
  const stages = entry && typeof entry === 'object' && Array.isArray(entry.stagesChecked) ? entry.stagesChecked : [];
  const missingStages = REQUIRED_UNVERIFIED_STAGES.filter((s) => !stages.includes(s));
  if (missingStages.length > 0) {
    errors.push(
      `[anti-faking-unverified-4stage-proof] specs/unverified-shared-dongles.json: "${label}" is missing stagesChecked [${missingStages.join(', ')}] (4段階貫通調査が必須)`
    );
  }
  const art = entry && typeof entry === 'object' ? entry.inspectedArtifact : null;
  const sha = art && typeof art.sha256 === 'string' ? art.sha256.trim() : '';
  const isDummySha = !sha || new Set(sha.toLowerCase()).size < 6;
  if (
    !art ||
    typeof art !== 'object' ||
    typeof art.file !== 'string' ||
    !ARTIFACT_EXT_RE.test(art.file.trim()) ||
    typeof art.url !== 'string' ||
    !/^https?:\/\//i.test(art.url.trim()) ||
    !SHA256_HEX_RE.test(sha) ||
    isDummySha ||
    typeof art.finding !== 'string' ||
    art.finding.trim().length < 10
  ) {
    errors.push(
      `[anti-faking-unverified-artifact-sha256] specs/unverified-shared-dongles.json: "${label}" must provide inspectedArtifact { file (with extension), url, real 64-hex sha256, finding }`
    );
  }
  // Gate 17: Per-Stage Proof + Not-Found Reason + Non-Existence Basis Gate
  const spObj = entry && typeof entry === 'object' ? entry.stageProofs : null;
  for (const stage of REQUIRED_UNVERIFIED_STAGES) {
    const st = spObj && typeof spObj === 'object' ? spObj[stage] : null;
    if (
      !st ||
      typeof st !== 'object' ||
      typeof st.location !== 'string' ||
      st.location.trim().length < 5 ||
      typeof st.result !== 'string' ||
      st.result.trim().length < 10
    ) {
      errors.push(
        `[anti-faking-unverified-stage-proofs] specs/unverified-shared-dongles.json: "${label}" is missing stageProofs.${stage} { location (>=5 chars), result (>=10 chars) }`
      );
    }
  }
  if (
    !entry ||
    typeof entry !== 'object' ||
    typeof entry.notFoundReason !== 'string' ||
    entry.notFoundReason.trim().length < 15 ||
    typeof entry.nonExistenceBasis !== 'string' ||
    entry.nonExistenceBasis.trim().length < 15
  ) {
    errors.push(
      `[anti-faking-unverified-stage-proofs] specs/unverified-shared-dongles.json: "${label}" must provide notFoundReason and nonExistenceBasis (>=15 chars each)`
    );
  }
}

// Gate 13: Ceiling Lock on Unverified Shared Dongles (prevents dumping new models here to pass CI)
if (unverifiedSharedDongleEntries.length > MAX_APPROVED_UNVERIFIED_SHARED_DONGLES) {
  errors.push(
    `[anti-faking-unverified-ceiling-lock] specs/unverified-shared-dongles.json has ${unverifiedSharedDongleEntries.length} entries, exceeding approved ceiling ${MAX_APPROVED_UNVERIFIED_SHARED_DONGLES} (未確定リストへの無断・独断追加は全面禁止)`
  );
}

// Gate 14: Abolish matches[0] Fallback Guard in src-tauri/src/mouse_specs.rs
{
  const mouseSpecsNonTest = stripRustTestsAndComments(mouseSpecsRs);
  const fnBody = extractRustFnBody(mouseSpecsNonTest, /pub\s+fn\s+find_spec_for_usb_device\b/);
  const multiIdx = fnBody.indexOf('if let Some(pname)');
  const multiTail = multiIdx >= 0 ? fnBody.slice(multiIdx) : '';
  if (!fnBody || !multiTail || multiTail.includes('matches[0]')) {
    errors.push(
      `[anti-faking-matches0-fallback] src-tauri/src/mouse_specs.rs::find_spec_for_usb_device must NOT fall back to matches[0] when matches.len() > 1`
    );
  }
}

// Gate 16: Ban wildcard _ => "..." / _ => Some("...") fallbacks in protocol resolvers
for (const { rel, text } of protoRsNonTest) {
  const fnStartRe = /pub(?:\([^)]*\))?\s+fn\s+(resolve_[a-zA-Z0-9_]+|[a-zA-Z0-9_]+_from_(?:cid_)?mid)\b/g;
  let m;
  while ((m = fnStartRe.exec(text)) !== null) {
    const fnName = m[1];
    const braceStart = text.indexOf('{', m.index);
    if (braceStart < 0) continue;
    let depth = 0;
    let end = braceStart;
    for (; end < text.length; end++) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    const body = text.slice(braceStart, end + 1);
    if (/\b_\s*=>\s*(?:Some\s*\(\s*)?"[a-z0-9-]+"/.test(body) || /\|\s*_\s*=>\s*(?:Some\s*\(\s*)?"[a-z0-9-]+"/.test(body)) {
      errors.push(
        `[anti-faking-protocol-wildcard-fallback] ${rel}::${fnName} has a wildcard _ => "..." fallback instead of returning None`
      );
    }
  }
}

// Gate 17 / Layer 3: Evidence Classification
// Gate 18: Single-Owner USB Dispatch & Zero Unresponsive Shared-Receiver Guessing
{
  const colNonTest = stripRustTestsAndComments(collectionRs);
  const mouseSpecsNonTest = stripRustTestsAndComments(mouseSpecsRs);
  if (
    !/fn\s+is_dedicated_enumerator_usb_device/.test(colNonTest) ||
    !colNonTest.includes('is_aurora_usb_device') ||
    !colNonTest.includes('is_compx_managed_usb_device') ||
    !colNonTest.includes('is_spec_dedicated_wireless_usb_device') ||
    !colNonTest.includes('ASUS_ROG_VID') ||
    !colNonTest.includes('X11_VENDOR_ID')
  ) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] collection.rs must gate the generic USB loop via is_dedicated_enumerator_usb_device including spec-driven is_spec_dedicated_wireless_usb_device'
    );
  }
  if (!mouseSpecsNonTest.includes('struct WirelessReceiverIndex') || !mouseSpecsNonTest.includes('is_spec_shared_wireless_receiver')) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] mouse_specs.rs must build spec-driven WirelessReceiverIndex for 32nd+ brand wireless protection'
    );
  }
  const compxNonTest = protoRsNonTest.find((f) => f.rel.endsWith('compx_protocol.rs'))?.text || '';
  if (!compxNonTest.includes('is_pulsar_only_compx_vid_pid')) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] compx_protocol.rs must exclude Pulsar-only Nordic 0x3554 PIDs via is_pulsar_only_compx_vid_pid'
    );
  }
  if (!compxNonTest.includes('parse_compx_cid_mid_0x10_reply') || !compxNonTest.includes('parse_bitmouse_cid_mid_reply')) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] compx_protocol.rs must implement both CompX 0x10 GetMouseCIDMID and ATK Bitmouse 0x4A CID/MID probing'
    );
  }
  if (/fn\s+default_kind_for_vid_pid/.test(compxNonTest)) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] compx_protocol.rs must NOT contain default_kind_for_vid_pid guessing fallback'
    );
  }
  const logiNonTest = protoRsNonTest.find((f) => f.rel.endsWith('logitech_protocol.rs'))?.text || '';
  if (/resolve_logitech_device_name\(\s*""/.test(logiNonTest)) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] logitech_protocol.rs must NOT fall back to resolve_logitech_device_name("", pid) when a receiver does not reply'
    );
  }
  const ssNonTest = protoRsNonTest.find((f) => f.rel.endsWith('steelseries_protocol.rs'))?.text || '';
  if (/detect_uwb_model\(\)\s*\.map\([^)]+\)\s*\.unwrap_or\(/.test(ssNonTest)) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] steelseries_protocol.rs must NOT unwrap_or a default model when detect_uwb_model() returns None'
    );
  }
  const hidNonTest = protoRsNonTest.find((f) => f.rel.endsWith('hid_protocol.rs'))?.text || '';
  if (/shared_dongle\.map\(\|\(_, _, fallback\)\|/.test(hidNonTest)) {
    errors.push(
      '[anti-faking-single-owner-usb-dispatch] hid_protocol.rs must NOT fall back to a hardcoded Aurora shared-dongle model'
    );
  }
}

// Gate 19: Catalog, Telemetry Admin Baseline, and README Count Sync
{
  const fallbackPath = path.join(repoRoot, 'public', 'devices-fallback.json');
  if (!fs.existsSync(fallbackPath)) {
    errors.push('[anti-faking-catalog-and-admin-sync] public/devices-fallback.json is missing');
  } else {
    const fb = JSON.parse(fs.readFileSync(fallbackPath, 'utf-8'));
    const fbDevs = Array.isArray(fb?.devices) ? fb.devices : [];
    if (fbDevs.length !== allSpecs.length) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] public/devices-fallback.json has ${fbDevs.length} devices, expected ${allSpecs.length}`
      );
    }
    if (fbDevs.some((d) => d?.id === 'unverified-shared-dongles')) {
      errors.push(
        '[anti-faking-catalog-and-admin-sync] public/devices-fallback.json contains bogus unverified-shared-dongles entry'
      );
    }
  }

  const adminBaselinePath = path.resolve(
    repoRoot,
    '..',
    'データ管理サイト',
    'mouse-deck-telemetry-admin',
    'worker',
    'unverifiedSharedDongles.ts'
  );
  if (fs.existsSync(adminBaselinePath)) {
    const adminText = fs.readFileSync(adminBaselinePath, 'utf-8');
    const adminBlocks = [...adminText.matchAll(/\{[^{}]*"deviceKind"\s*:\s*"([^"]+)"[^{}]*\}/gs)];
    const adminMap = new Map();
    for (const m of adminBlocks) {
      const block = m[0];
      const dk = m[1];
      const brand = (block.match(/"brand"\s*:\s*"([^"]+)"/) || [])[1] || '';
      const sharedPidsMatch = block.match(/"sharedPids"\s*:\s*\[([^\]]*)\]/);
      const sharedPids = sharedPidsMatch
        ? [...sharedPidsMatch[1].matchAll(/"([^"]+)"/g)].map((pm) => pm[1].toUpperCase()).sort()
        : [];
      adminMap.set(dk, { brand, sharedPids });
    }
    const missingInAdmin = [...unverifiedSharedDongles].filter((k) => !adminMap.has(k));
    const extraInAdmin = [...adminMap.keys()].filter((k) => !unverifiedSharedDongles.has(k));
    if (missingInAdmin.length > 0 || extraInAdmin.length > 0) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] Admin unverifiedSharedDongles.ts out of sync (missing=[${missingInAdmin.join(',')}], extra=[${extraInAdmin.join(',')}])`
      );
    }
    for (const entry of unverifiedSharedDongleEntries) {
      const dk = entry.deviceKind;
      const a = adminMap.get(dk);
      if (!a) continue;
      if (entry.brand && a.brand && a.brand !== entry.brand) {
        errors.push(`[anti-faking-catalog-and-admin-sync] Admin unverifiedSharedDongles.ts brand mismatch for ${dk}: ${a.brand} !== ${entry.brand}`);
      }
      const expectedPids = Array.isArray(entry.sharedPids)
        ? entry.sharedPids.map((p) => String(p).toUpperCase()).sort()
        : [];
      if (expectedPids.length > 0 && a.sharedPids.join(',') !== expectedPids.join(',')) {
        errors.push(`[anti-faking-catalog-and-admin-sync] Admin unverifiedSharedDongles.ts sharedPids mismatch for ${dk}: [${a.sharedPids.join(',')}] !== [${expectedPids.join(',')}]`);
      }
    }
  }

  const adminDisplayNamesPath = path.resolve(
    repoRoot,
    '..',
    'データ管理サイト',
    'mouse-deck-telemetry-admin',
    'worker',
    'deviceDisplayNames.ts'
  );
  if (fs.existsSync(adminDisplayNamesPath)) {
    const dnText = fs.readFileSync(adminDisplayNamesPath, 'utf-8');
    const dnKeys = new Set([...dnText.matchAll(/"([a-z0-9-]+)"\s*:/g)].map((m) => m[1]));
    const missingDn = allSpecs.map(({ sp }) => sp.deviceKind).filter((dk) => !dnKeys.has(dk));
    if (missingDn.length > 0) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] Admin worker/deviceDisplayNames.ts missing ${missingDn.length} model(s), e.g. ${missingDn.slice(0, 5).join(', ')}`
      );
    }
  }

  const handoffPath = path.resolve(repoRoot, '..', '運用マニュアル', 'プロジェクト現在地_引き継ぎ.md');
  if (fs.existsSync(handoffPath)) {
    const ht = fs.readFileSync(handoffPath, 'utf-8');
    if (!ht.includes(`**${allSpecs.length} 機種**`) && !ht.includes(`/ ${allSpecs.length} 機種`)) {
      errors.push(`[anti-faking-catalog-and-admin-sync] プロジェクト現在地_引き継ぎ.md missing current model count ${allSpecs.length}`);
    }
  }

  const readmePath = path.join(repoRoot, 'README.md');
  if (fs.existsSync(readmePath)) {
    const readmeText = fs.readFileSync(readmePath, 'utf-8');
    const brandCount = new Set(allSpecs.map(({ sp }) => sp.brand)).size;
    if (!readmeText.includes(`${brandCount} brands / ${allSpecs.length} models`)) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] README.md missing exact English count "${brandCount} brands / ${allSpecs.length} models"`
      );
    }
    if (!readmeText.includes(`${brandCount} メーカー / ${allSpecs.length} 機種`)) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] README.md missing exact Japanese count "${brandCount} メーカー / ${allSpecs.length} 機種"`
      );
    }
    if (!readmeText.includes(`Full HID Control (\`${fullHidCount}\` models)`)) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] README.md missing exact full_hid count ${fullHidCount}`
      );
    }
    if (!readmeText.includes(`Pure Driverless Hardware Detection (\`${pureDriverlessCount}\` models)`)) {
      errors.push(
        `[anti-faking-catalog-and-admin-sync] README.md missing exact pure_driverless count ${pureDriverlessCount}`
      );
    }
  }
}

// Gate 20: Ban silent "lamzu-maya" fallbacks & hardcoded BMS Raw Input VID lists
{
  const cmdNonTest = stripRustTestsAndComments(commandsRs);
  const syncBody = extractRustFnBody(cmdNonTest, /pub\s+async\s+fn\s+sync_profile_to_device\b/);
  if (syncBody.includes('"lamzu-maya"')) {
    errors.push('[anti-faking-no-silent-maya-fallback] commands.rs::sync_profile_to_device must NOT fall back to "lamzu-maya"');
  }
  const specCmdBody = extractRustFnBody(cmdNonTest, /pub\s+async\s+fn\s+get_device_spec\b/);
  if (specCmdBody.includes('"lamzu-maya"')) {
    errors.push('[anti-faking-no-silent-maya-fallback] commands.rs::get_device_spec must NOT fall back to "lamzu-maya"');
  }
  const telemetryRsPath = path.join(repoRoot, 'src-tauri', 'src', 'telemetry_upload.rs');
  if (fs.existsSync(telemetryRsPath)) {
    const telNonTest = stripRustTestsAndComments(fs.readFileSync(telemetryRsPath, 'utf-8'));
    if (telNonTest.includes('"lamzu-maya"')) {
      errors.push('[anti-faking-no-silent-maya-fallback] telemetry_upload.rs must NOT fall back to "lamzu-maya"');
    }
  }
  const bmsRsPath = path.join(repoRoot, 'src-tauri', 'src', 'bms.rs');
  if (fs.existsSync(bmsRsPath)) {
    const bmsNonTest = stripRustTestsAndComments(fs.readFileSync(bmsRsPath, 'utf-8'));
    const enrichBody = extractRustFnBody(bmsNonTest, /pub\s+fn\s+enrich_telemetry_with_bms_ex\b/);
    if (enrichBody.includes('"lamzu-maya"')) {
      errors.push('[anti-faking-no-silent-maya-fallback] bms.rs::enrich_telemetry_with_bms_ex must NOT fall back to "lamzu-maya"');
    }
    const rawVidBody = extractRustFnBody(bmsNonTest, /fn\s+is_supported_raw_input_device_name\b/);
    if (!rawVidBody.includes('all_registered_usb_vendor_ids')) {
      errors.push('[anti-faking-no-silent-maya-fallback] bms.rs::is_supported_raw_input_device_name must use all_registered_usb_vendor_ids()');
    }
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
  const sharesWirelessDongle =
    sp.supportLevel === 'full_hid' &&
    wirelessArr.some((p) => (wirelessVidPidOwners.get(`${vid}:${String(p).toLowerCase()}`)?.size || 0) >= 2);
  const hasUniquePid =
    !sharesWirelessDongle &&
    [...wiredArr, ...wirelessArr].some((p) => (vidPidOwners.get(`${vid}:${String(p).toLowerCase()}`)?.size || 0) === 1);

  let disambiguationKey = 'NONE';
  if (sp.supportLevel === 'detect_only') disambiguationKey = 'DRIVERLESS';
  else if (sp.compxCid != null && sp.compxMid != null) disambiguationKey = `CID:${sp.compxCid}/MID:${sp.compxMid}`;
  else if (gwolvesRs.includes(`"${dk}"`)) disambiguationKey = 'GWOLVES_MID';
  else if (sp.protocol === 'steelseries' && wirelessArr.some((p) => ['0x1880', '0x1882'].includes(String(p).toLowerCase()))) disambiguationKey = 'UWB_0xC4';
  else if (sp.protocol === 'logitech_hidpp' && wirelessArr.some((p) => ['0xc53f', '0xc547', '0xc539'].includes(String(p).toLowerCase()))) disambiguationKey = 'HIDPP_0x0005';
  else if (sharesWirelessDongle && combinedProtoNonTest.includes(`"${dk}"`)) disambiguationKey = `${sp.protocol.toUpperCase()}_RESOLVER`;
  else if (sharesWirelessDongle && unverifiedSharedDongles.has(dk)) disambiguationKey = 'UNVERIFIED_SHARED_DONGLE';
  else if (hasUniquePid) disambiguationKey = 'UNIQUE_PID';
  else if (!sharesWirelessDongle && Array.isArray(sp.usbProductNameHints) && sp.usbProductNameHints.length > 0) disambiguationKey = `NAME_HINTS(${sp.usbProductNameHints[0]})`;

  const rustReachability = inRustSpecs
    ? (sp.supportLevel === 'detect_only' ? 'DRIVERLESS' : (disambiguationKey !== 'NONE' ? 'REACHABLE' : 'UNREACHABLE'))
    : 'UNREACHABLE';

  return { dk, brand: sp.brand, supportLevel: sp.supportLevel, protocol: sp.protocol, primarySource, wiredPid, wirelessPid, disambiguationKey, rustReachability };
}

const evidenceRows = allSpecs.map(({ sp }) => classifyEvidence(sp));

function printUnverifiedReport(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return;
  const groups = new Map();
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const key = `${e.brand}|${e.notFoundReason || ''}`;
    if (!groups.has(key)) {
      groups.set(key, {
        brand: e.brand,
        models: [],
        stageProofs: e.stageProofs || {},
        notFoundReason: e.notFoundReason || '',
        nonExistenceBasis: e.nonExistenceBasis || '',
        artifact: e.inspectedArtifact || {},
      });
    }
    groups.get(key).models.push(e.deviceKind);
  }
  console.log('\n📋 未確定共有ドングル 自動レポート（探した場所・見つからない理由・存在しない根拠）:');
  console.log('brand (count) | models | searched_4_stages | not_found_reason | non_existence_basis | verified_artifact');
  console.log('--- | --- | --- | --- | --- | ---');
  for (const g of groups.values()) {
    const stagesStr = REQUIRED_UNVERIFIED_STAGES
      .map((s) => `${s}: ${g.stageProofs?.[s]?.location || 'N/A'}`)
      .join(' / ');
    const artStr = g.artifact?.file ? `${g.artifact.file} (${String(g.artifact.sha256 || '').slice(0, 12)}...)` : 'N/A';
    console.log(
      `${g.brand} (${g.models.length}) | ${g.models.join(', ')} | ${stagesStr} | ${g.notFoundReason} | ${g.nonExistenceBasis} | ${artStr}`
    );
  }
}

if (IS_UNVERIFIED_REPORT) {
  if (errors.length > 0) {
    console.error(`\n❌ device-integrity-engine FAILED (${errors.length} issue(s)):`);
    for (const err of errors.slice(0, 25)) console.error('  -', err);
    process.exit(1);
  }
  printUnverifiedReport(unverifiedSharedDongleEntries);
  process.exit(0);
}

if (IS_CHECK) {
  for (const r of evidenceRows) {
    if (r.rustReachability === 'UNREACHABLE') errors.push(`[audit-hid-evidence] UNREACHABLE: ${r.dk} (${r.brand})`);
    if (r.primarySource === 'MISSING') errors.push(`[audit-hid-evidence] MISSING_SOURCE: ${r.dk} (${r.brand})`);
  }
  const pendingHidTotal = Array.from(pendingHidByBrand.values()).reduce((sum, arr) => sum + arr.length, 0);
  if (errors.length > 0) {
    console.error(`\n❌ device-integrity-engine FAILED (${errors.length} issue(s)):`);
    for (const err of errors.slice(0, 25)) console.error('  -', err);
    if (errors.length > 25) console.error(`  ... and ${errors.length - 25} more`);
    process.exit(1);
  }
  if (unverifiedSharedDongleCount > 0) {
    console.warn(`⚠️  unverified-shared-dongles: ${unverifiedSharedDongleCount} model(s) listed in specs/unverified-shared-dongles.json (tracked for Phase 2 Telemetry Admin auto-learning)`);
    printUnverifiedReport(unverifiedSharedDongleEntries);
  }
  console.log(
    `✅ device-integrity-engine OK (${allSpecs.length} specs, ${Object.keys(presets).length} presets | full_hid=${fullHidCount}, pure_driverless=${pureDriverlessCount}, pending_hid=${pendingHidTotal}, unverified_shared_dongles=${unverifiedSharedDongleCount}, 0 UNREACHABLE, 0 MISSING_SOURCE)`
  );
  process.exit(0);
}

let outputRows = evidenceRows;
if (BRAND_FILTER) {
  outputRows = outputRows.filter((r) => String(r.brand || '').toLowerCase() === BRAND_FILTER);
}
if (IS_DIFF) {
  let ref = DIFF_REF;
  if (!ref) {
    try {
      ref = execSync('git describe --tags --abbrev=0', { cwd: repoRoot, encoding: 'utf-8' }).trim();
    } catch {
      ref = 'HEAD~1';
    }
  }
  const changed = execSync(`git diff --name-only ${ref}`, { cwd: repoRoot, encoding: 'utf-8' })
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('specs/') && l.endsWith('.json'))
    .map((l) => path.basename(l, '.json'));
  const changedSet = new Set(changed);
  outputRows = outputRows.filter((r) => changedSet.has(r.dk));
}

if (IS_SUMMARY) {
  const byBrand = new Map();
  let tFull = 0;
  let tDet = 0;
  for (const r of outputRows) {
    if (!byBrand.has(r.brand)) byBrand.set(r.brand, { total: 0, fullHid: 0, detectOnly: 0, protocols: new Set() });
    const e = byBrand.get(r.brand);
    e.total++;
    if (r.supportLevel === 'full_hid') { e.fullHid++; tFull++; } else { e.detectOnly++; tDet++; }
    e.protocols.add(r.protocol);
  }
  console.log('brand | total | full_hid | detect_only | protocols');
  console.log('--- | ---: | ---: | ---: | ---');
  for (const [brand, e] of Array.from(byBrand.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`${brand} | ${e.total} | ${e.fullHid} | ${e.detectOnly} | ${Array.from(e.protocols).sort().join(', ')}`);
  }
  console.log(`TOTAL | ${outputRows.length} | ${tFull} | ${tDet} | ${byBrand.size} brands`);
} else {
  console.log('deviceKind | primarySource | wiredPid | wirelessPid | disambiguationKey | rustReachability');
  console.log('--- | --- | --- | --- | --- | ---');
  for (const r of outputRows) {
    console.log(`${r.dk} | ${r.primarySource} | ${r.wiredPid} | ${r.wirelessPid} | ${r.disambiguationKey} | ${r.rustReachability}`);
  }
}
