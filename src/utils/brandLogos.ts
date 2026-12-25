export type BrandLogoVariant = 'full' | 'wordmark';

export interface BrandLogoEntry {
  full: string;
  wordmark: string;
  wordmarkScale?: number;
  fullScale?: number;
}

const BRAND_LOGO_MAP: Record<string, BrandLogoEntry> = {
  lamzu: {
    full: '/brand-logos/lamzu.webp',
    wordmark: '/brand-logos/lamzu-wordmark.webp',
    wordmarkScale: 1.0,
    fullScale: 0.60,
  },
  attackshark: {
    full: '/brand-logos/attack-shark.webp',
    wordmark: '/brand-logos/attack-shark-wordmark.webp',
    wordmarkScale: 1.05,
    fullScale: 0.68,
  },
  wlmouse: {
    full: '/brand-logos/wlmouse.svg',
    wordmark: '/brand-logos/wlmouse-wordmark.svg',
    wordmarkScale: 0.96,
    fullScale: 0.49,
  },
  endgamegear: {
    full: '/brand-logos/endgame-gear.webp',
    wordmark: '/brand-logos/endgame-gear-wordmark.webp',
    wordmarkScale: 1.05,
    fullScale: 0.60,
  },
  atk: {
    full: '/brand-logos/atk.webp',
    wordmark: '/brand-logos/atk-wordmark.webp',
    wordmarkScale: 1.12,
    fullScale: 0.74,
  },
  vxe: {
    full: '/brand-logos/vxe.webp',
    wordmark: '/brand-logos/vxe-wordmark.webp',
    wordmarkScale: 0.96,
    fullScale: 0.69,
  },
  hitscan: {
    full: '/brand-logos/hitscan.svg',
    wordmark: '/brand-logos/hitscan-wordmark.svg',
    wordmarkScale: 1.24,
    fullScale: 0.60,
  },
  aim1: {
    full: '/brand-logos/aim1.svg',
    wordmark: '/brand-logos/aim1-wordmark.svg',
    wordmarkScale: 0.88,
    fullScale: 0.46,
  },
  ninjutso: {
    full: '/brand-logos/ninjutso.webp',
    wordmark: '/brand-logos/ninjutso-wordmark.webp',
    wordmarkScale: 1.28,
    fullScale: 0.70,
  },
  logitechg: {
    full: '/brand-logos/logitech-g.svg',
    wordmark: '/brand-logos/logitech-g-wordmark.svg',
    wordmarkScale: 1.57,
    fullScale: 0.70,
  },
  razer: {
    full: '/brand-logos/razer.svg',
    wordmark: '/brand-logos/razer-wordmark.svg',
    wordmarkScale: 0.96,
    fullScale: 0.65,
  },
  pulsar: {
    full: '/brand-logos/pulsar.svg',
    wordmark: '/brand-logos/pulsar-wordmark.svg',
    wordmarkScale: 1.48,
    fullScale: 0.76,
  },
  finalmouse: {
    full: '/brand-logos/finalmouse.svg',
    wordmark: '/brand-logos/finalmouse-wordmark.svg',
    wordmarkScale: 1.2,
    fullScale: 0.54,
  },
  zowie: {
    full: '/brand-logos/zowie.svg',
    wordmark: '/brand-logos/zowie-wordmark.svg',
    wordmarkScale: 1.10,
    fullScale: 0.67,
  },
  gravastar: {
    full: '/brand-logos/gravastar.webp',
    wordmark: '/brand-logos/gravastar-wordmark.webp',
    wordmarkScale: 0.88,
    fullScale: 0.54,
  },
  vaxee: {
    full: '/brand-logos/vaxee.webp',
    wordmark: '/brand-logos/vaxee-wordmark.webp',
    wordmarkScale: 1.08,
    fullScale: 0.60,
  },
  sonyinzone: {
    full: '/brand-logos/sony-inzone.svg',
    wordmark: '/brand-logos/sony-inzone-wordmark.svg',
    wordmarkScale: 1.28,
    fullScale: 0.68,
  },
  ajazz: {
    full: '/brand-logos/ajazz.webp',
    wordmark: '/brand-logos/ajazz-wordmark.webp',
    wordmarkScale: 1.14,
    fullScale: 0.79,
  },
  scyrox: {
    full: '/brand-logos/scyrox.webp',
    wordmark: '/brand-logos/scyrox-wordmark.webp',
    wordmarkScale: 1.52,
    fullScale: 0.80,
  },
  steelseries: {
    full: '/brand-logos/steelseries.svg',
    wordmark: '/brand-logos/steelseries-wordmark.svg',
    wordmarkScale: 1.22,
    fullScale: 0.52,
  },
  wallhack: {
    full: '/brand-logos/wallhack.svg',
    wordmark: '/brand-logos/wallhack-wordmark.svg',
    wordmarkScale: 1.05,
    fullScale: 0.45,
  },
  waizowl: {
    full: '/brand-logos/waizowl.webp?v=2',
    wordmark: '/brand-logos/waizowl-wordmark.webp',
    wordmarkScale: 1.1,
    fullScale: 0.56,
  },
  vgn: {
    full: '/brand-logos/vgn.webp',
    wordmark: '/brand-logos/vgn-wordmark.webp',
    wordmarkScale: 1.0,
    fullScale: 0.67,
  },
  pwnage: {
    full: '/brand-logos/pwnage.svg',
    wordmark: '/brand-logos/pwnage-wordmark.svg?v=2',
    wordmarkScale: 1.55,
    fullScale: 1.00,
  },
  mchose: {
    full: '/brand-logos/mchose.webp?v=2',
    wordmark: '/brand-logos/mchose-wordmark.webp',
    wordmarkScale: 1.18,
    fullScale: 0.54,
  },
  asusrog: {
    full: '/brand-logos/asus-rog.svg',
    wordmark: '/brand-logos/asus-rog-wordmark.svg',
    wordmarkScale: 0.94,
    fullScale: 0.60,
  },
  darmoshark: {
    full: '/brand-logos/darmoshark.webp',
    wordmark: '/brand-logos/darmoshark-wordmark.webp',
    wordmarkScale: 1.0,
    fullScale: 0.88,
  },
  gwolves: {
    full: '/brand-logos/g-wolves.webp',
    wordmark: '/brand-logos/g-wolves-wordmark.webp',
    wordmarkScale: 1.10,
    fullScale: 0.92,
  },
  keychron: {
    full: '/brand-logos/keychron.svg',
    wordmark: '/brand-logos/keychron-wordmark.svg',
    wordmarkScale: 1.10,
    fullScale: 0.64,
  },
  lemokey: {
    full: '/brand-logos/lemokey.svg',
    wordmark: '/brand-logos/lemokey-wordmark.svg',
    wordmarkScale: 1.10,
    fullScale: 0.65,
  },
  rawm: {
    full: '/brand-logos/rawm.webp',
    wordmark: '/brand-logos/rawm-wordmark.webp',
    wordmarkScale: 0.95,
    fullScale: 0.65,
  },
};

export function toBrandSlug(brand: string | null | undefined): string {
  if (!brand) return '';
  return brand
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeBrandKey(brand: string | null | undefined): string {
  return toBrandSlug(brand);
}

/**
 * Resolve a pre-bundled transparent brand logo asset path for the given brand name.
 * Returns null for unsupported brands so callers can cleanly fall back to text.
 */
export function getBrandLogoPath(
  brand: string | null | undefined,
  variant: BrandLogoVariant = 'full'
): string | null {
  const key = normalizeBrandKey(brand);
  if (!key) return null;
  const entry = BRAND_LOGO_MAP[key];
  return entry ? entry[variant] : null;
}

/**
 * Resolve the optical size scale factor for a brand logo variant (default 1.0).
 */
export function getBrandLogoScale(
  brand: string | null | undefined,
  variant: BrandLogoVariant = 'full'
): number {
  const key = normalizeBrandKey(brand);
  if (!key) return 1.0;
  const entry = BRAND_LOGO_MAP[key];
  if (!entry) return 1.0;
  const scale = variant === 'wordmark' ? entry.wordmarkScale : entry.fullScale;
  return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1.0;
}
