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
};

function normalizeBrandKey(brand: string | null | undefined): string {
  if (!brand) return '';
  return brand
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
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
