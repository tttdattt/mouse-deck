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
for (const file of specFiles) {
  const sp = JSON.parse(fs.readFileSync(path.join(specsDir, file), 'utf-8'));
  const dk = sp.deviceKind;
  specsByKind.set(dk, sp);

  const len = sp?.dimensionsMm?.length;
  if (typeof len !== 'number' || len < 70 || len > 160) {
    errors.push(`[dimensionsMm] ${file}: missing or out-of-range dimensionsMm.length (${len})`);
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

for (const [dk, items] of Object.entries(presets)) {
  if (!specsByKind.has(dk)) {
    errors.push(`[unknown-device] color-presets.json has entry "${dk}" not found in specs/*.json`);
  }
  const seenLabels = new Set();
  for (const it of items) {
    const labelKey = (it.label || '').trim().toLowerCase();
    if (seenLabels.has(labelKey)) {
      errors.push(`[duplicate-label] ${dk}: duplicate variation label "${it.label}"`);
    }
    seenLabels.add(labelKey);

    if (it.imageUrl && it.imageUrl.startsWith('/mouse-images/')) {
      const abs = path.join(publicDir, it.imageUrl.slice(1));
      if (!fs.existsSync(abs)) {
        errors.push(`[missing-preset-image] ${dk}/${it.id}: ${it.imageUrl} does not exist`);
      }
    }

    if (it.officialName) {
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

console.log(`✅ validate-devices OK (${specFiles.length} specs, ${Object.keys(presets).length} preset models)`);
