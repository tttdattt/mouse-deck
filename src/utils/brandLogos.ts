export type BrandLogoVariant = 'full' | 'wordmark';

interface BrandLogoEntry {
  full: string;
  wordmark: string;
}

const BRAND_LOGO_MAP: Record<string, BrandLogoEntry> = {
  lamzu: {
    full: '/brand-logos/lamzu.webp',
    wordmark: '/brand-logos/lamzu-wordmark.webp',
  },
  attackshark: {
    full: '/brand-logos/attack-shark.webp',
    wordmark: '/brand-logos/attack-shark-wordmark.webp',
  },
  wlmouse: {
    full: '/brand-logos/wlmouse.svg',
    wordmark: '/brand-logos/wlmouse-wordmark.svg',
  },
  endgamegear: {
    full: '/brand-logos/endgame-gear.webp',
    wordmark: '/brand-logos/endgame-gear-wordmark.webp',
  },
  atk: {
    full: '/brand-logos/atk.webp',
    wordmark: '/brand-logos/atk-wordmark.webp',
  },
  vxe: {
    full: '/brand-logos/vxe.webp',
    wordmark: '/brand-logos/vxe-wordmark.webp',
  },
  hitscan: {
    full: '/brand-logos/hitscan.svg',
    wordmark: '/brand-logos/hitscan-wordmark.svg',
  },
  aim1: {
    full: '/brand-logos/aim1.svg',
    wordmark: '/brand-logos/aim1-wordmark.svg',
  },
  ninjutso: {
    full: '/brand-logos/ninjutso.webp',
    wordmark: '/brand-logos/ninjutso-wordmark.webp',
  },
  logitechg: {
    full: '/brand-logos/logitech-g.svg',
    wordmark: '/brand-logos/logitech-g-wordmark.svg',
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
