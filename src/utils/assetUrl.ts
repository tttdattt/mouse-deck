/**
 * Asset URL resolver supporting optional Cloudflare R2 / CDN offload via
 * `VITE_MOUSE_IMAGE_CDN_BASE` (e.g. "https://assets.mouse-deck.example").
 * Falls back cleanly to local `/mouse-images/...` paths when unset.
 */

const rawBase =
  typeof import.meta !== 'undefined' &&
  typeof (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_MOUSE_IMAGE_CDN_BASE ===
    'string'
    ? (import.meta as { env?: Record<string, string | undefined> }).env!.VITE_MOUSE_IMAGE_CDN_BASE!.trim()
    : '';

export const MOUSE_IMAGE_CDN_BASE = rawBase.replace(/\/+$/, '');

export function resolveMouseImageUrl(url: string | null | undefined, cdnBase: string = MOUSE_IMAGE_CDN_BASE): string {
  if (!url) return '';
  if (!cdnBase) return url;
  if (url.startsWith('/mouse-images/')) {
    return `${cdnBase.replace(/\/+$/, '')}${url}`;
  }
  return url;
}
