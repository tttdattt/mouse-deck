interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface CloudflareCacheStorage {
  default: Cache;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<unknown>;
}

interface D1DatabaseBinding {
  prepare(query: string): D1PreparedStatement;
}

interface CloudflareRequestCf {
  country?: string;
  region?: string;
  colo?: string;
}

interface Env {
  DB?: D1DatabaseBinding;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

interface GitHubAsset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface GitHubRelease {
  tag_name: string;
  published_at?: string;
  assets?: GitHubAsset[];
}

interface LatestReleaseInfo {
  version: string;
  tagName: string;
  assetName: string;
  size: number;
  sizeBytes: number;
  publishedAt: string | null;
  downloadUrl: string;
  directAssetUrl: string;
}

const GITHUB_LATEST_API = 'https://api.github.com/repos/tttdattt/mouse-deck/releases/latest';
const GITHUB_RELEASES_FALLBACK = 'https://github.com/tttdattt/mouse-deck/releases/latest';
const GITHUB_DEVICES_RAW_FALLBACK =
  'https://raw.githubusercontent.com/tttdattt/mouse-deck/main/public/devices-fallback.json';
const CACHE_KEY_URL = 'https://mouse-deck.internal/cache/latest-release-v1';
const DEVICES_CACHE_KEY_URL = 'https://mouse-deck.internal/cache/supported-devices-v9';
const CACHE_TTL_SECONDS = 300;
const DEVICES_CACHE_TTL_SECONDS = 600;

interface DimensionsMm {
  length: number;
  width: number;
  height: number;
}

interface DeviceVariationItem {
  id: string;
  label: string;
  officialName?: string;
  colorHex: string;
  imageUrl: string;
  autoDetected?: boolean;
}

interface SupportedDeviceItem {
  id: string;
  displayName: string;
  brand: string;
  imageUrl: string;
  variations?: DeviceVariationItem[];
  sensor: string | null;
  mcu?: string | null;
  maxIps?: number | null;
  maxAccelG?: number | null;
  mainSwitch?: string | null;
  sideSwitch?: string | null;
  encoder?: string | null;
  weightGrams?: number | null;
  weightLabel?: string | null;
  dimensionsMm?: DimensionsMm | null;
  shape?: string | null;
  sizeClass?: string | null;
  shellMaterial?: string | null;
  coating?: string | null;
  feet?: string | null;
  buttonCount?: number | null;
  connectivity?: string[];
  supportsBluetooth?: boolean;
  bluetoothVersion?: string | null;
  includedDongle?: string | null;
  releaseYear?: number | null;
  maxDpi: number;
  dpiStep?: number | null;
  maxPollingHzWireless: number;
  maxPollingHzWired: number | null;
  batteryCapacityMah: number | null;
  officialMaxHours1000Hz?: number | null;
  bmsCalibrationTier: string;
}

interface SupportedDevicesResponse {
  devices: SupportedDeviceItem[];
  updatedAt: string;
}

function inferBrand(id: string, displayName: string, explicitBrand?: unknown): string {
  if (typeof explicitBrand === 'string' && explicitBrand.trim().length > 0) {
    return explicitBrand.trim();
  }
  const lowId = id.toLowerCase();
  const upName = displayName.trim().toUpperCase();
  if (lowId.startsWith('lamzu-') || upName.startsWith('LAMZU ')) return 'LAMZU';
  if (lowId.startsWith('wlmouse-') || upName.startsWith('WLMOUSE ')) return 'WLMOUSE';
  if (lowId.startsWith('attack-shark-') || upName.startsWith('ATTACK SHARK ')) return 'Attack Shark';
  const firstToken = displayName.trim().split(/\s+/)[0];
  return firstToken || 'Other';
}

async function fetchSupportedDevices(
  env: Env,
  ctx: WorkerExecutionContext
): Promise<SupportedDevicesResponse | null> {
  const cache = (caches as unknown as CloudflareCacheStorage).default;
  const cacheReq = new Request(DEVICES_CACHE_KEY_URL);
  const cached = await cache.match(cacheReq);
  if (cached) {
    try {
      return (await cached.json()) as SupportedDevicesResponse;
    } catch {
      // Refresh on corrupted cache
    }
  }

  let payload: SupportedDevicesResponse | null = null;

  // Tier 1: Bundled edge-local devices-fallback.json (always complete, 0 subrequests, avoids Cloudflare's 50-subrequest limit)
  try {
    const assetRes = await env.ASSETS.fetch(new Request('https://assets.local/devices-fallback.json'));
    if (assetRes.ok) {
      const parsed = (await assetRes.json()) as SupportedDevicesResponse;
      if (Array.isArray(parsed.devices) && parsed.devices.length > 0) {
        payload = parsed;
      }
    }
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: GitHub raw devices-fallback.json (single subrequest CDN fallback)
  if (!payload) {
    try {
      const rawRes = await fetch(GITHUB_DEVICES_RAW_FALLBACK, {
        headers: { 'User-Agent': 'MOUSE-DECK-Web/1.0' },
      });
      if (rawRes.ok) {
        const parsed = (await rawRes.json()) as SupportedDevicesResponse;
        if (Array.isArray(parsed.devices) && parsed.devices.length > 0) {
          payload = parsed;
        }
      }
    } catch {
      // Nothing left
    }
  }

  if (!payload) return null;

  const toCache = new Response(JSON.stringify(payload), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${DEVICES_CACHE_TTL_SECONDS}`,
    },
  });
  ctx.waitUntil(cache.put(cacheReq, toCache));
  return payload;
}

async function fetchLatestRelease(ctx: WorkerExecutionContext): Promise<LatestReleaseInfo | null> {
  const cache = (caches as unknown as CloudflareCacheStorage).default;
  const cacheReq = new Request(CACHE_KEY_URL);
  const cached = await cache.match(cacheReq);
  if (cached) {
    try {
      return (await cached.json()) as LatestReleaseInfo;
    } catch {
      // Fall through to refresh
    }
  }

  let info: LatestReleaseInfo | null = null;

  // Tier 1: GitHub Releases API (returns tag, exact asset name, size, direct download URL)
  try {
    const res = await fetch(GITHUB_LATEST_API, {
      headers: {
        'User-Agent': 'MOUSE-DECK-Web/1.0',
        Accept: 'application/vnd.github+json',
      },
    });
    if (res.ok) {
      const data = (await res.json()) as GitHubRelease;
      const exe = (data.assets ?? []).find((a) => /\.exe$/i.test(a.name));
      if (data.tag_name && exe?.browser_download_url) {
        info = {
          version: data.tag_name,
          tagName: data.tag_name,
          assetName: exe.name,
          size: exe.size,
          sizeBytes: exe.size,
          publishedAt: data.published_at ?? null,
          downloadUrl: '/api/download/latest',
          directAssetUrl: exe.browser_download_url,
        };
      }
    }
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: GitHub web redirect (immune to GitHub REST API 60 req/hr unauthenticated rate limit)
  if (!info) {
    try {
      const redir = await fetch(GITHUB_RELEASES_FALLBACK, {
        redirect: 'manual',
        headers: { 'User-Agent': 'MOUSE-DECK-Web/1.0' },
      });
      const loc = redir.headers.get('location') ?? '';
      const match = loc.match(/\/releases\/tag\/(v?[^/?#]+)/i);
      if (match?.[1]) {
        const tag = match[1];
        const assetName = `MOUSE-DECK-${tag}-win-x64.exe`;
        const directAssetUrl = `https://github.com/tttdattt/mouse-deck/releases/download/${encodeURIComponent(tag)}/${assetName}`;
        let size = 0;
        try {
          const head = await fetch(directAssetUrl, {
            method: 'HEAD',
            headers: { 'User-Agent': 'MOUSE-DECK-Web/1.0' },
          });
          const len = Number(head.headers.get('content-length') ?? '0');
          if (Number.isFinite(len) && len > 0) size = len;
        } catch {
          // Size is optional
        }
        info = {
          version: tag,
          tagName: tag,
          assetName,
          size,
          sizeBytes: size,
          publishedAt: null,
          downloadUrl: '/api/download/latest',
          directAssetUrl,
        };
      }
    } catch {
      // Fall through
    }
  }

  if (!info) return null;

  const toCache = new Response(JSON.stringify(info), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
    },
  });
  ctx.waitUntil(cache.put(cacheReq, toCache));
  return info;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/devices') {
      const payload = await fetchSupportedDevices(env, ctx);
      if (!payload) {
        return withSecurityHeaders(
          new Response(JSON.stringify({ error: 'Unable to fetch supported devices' }), {
            status: 502,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          })
        );
      }
      return withSecurityHeaders(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${DEVICES_CACHE_TTL_SECONDS}`,
          },
        })
      );
    }

    if (url.pathname === '/api/latest-release') {
      const info = await fetchLatestRelease(ctx);
      if (!info) {
        return withSecurityHeaders(
          new Response(JSON.stringify({ error: 'Unable to fetch latest release' }), {
            status: 502,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          })
        );
      }
      const { directAssetUrl: _hidden, ...publicInfo } = info;
      return withSecurityHeaders(
        new Response(JSON.stringify(publicInfo), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
          },
        })
      );
    }

function parseBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Brave/i.test(ua)) return 'Brave';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Other';
}

function parseOs(ua: string): string {
  if (/Windows NT/i.test(ua)) return 'Windows';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Other';
}

function parseLanguage(request: Request, url: URL, referer: string): string {
  const qLang = url.searchParams.get('lang')?.trim().toLowerCase();
  if (qLang === 'ja' || qLang === 'jp') return 'ja';
  if (qLang === 'en') return 'en';
  if (/\/jp(\/|$|\?)/i.test(referer)) return 'ja';
  if (/\/en(\/|$|\?)/i.test(referer)) return 'en';
  const accept = request.headers.get('accept-language') ?? '';
  const primary = accept.split(',')[0]?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!primary) return 'unknown';
  return primary.split('-')[0]?.slice(0, 12) || 'unknown';
}

function parseRefererHost(referer: string): string {
  if (!referer) return 'direct';
  try {
    const host = new URL(referer).hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host === 'mouse-deck.dr3ko.workers.dev') return 'site';
    return host.slice(0, 80);
  } catch {
    return 'direct';
  }
}

async function recordDownloadEvent(
  env: Env,
  request: Request,
  url: URL,
  info: LatestReleaseInfo | null
): Promise<void> {
  if (!env.DB) return;
  try {
    const cf = (request as Request & { cf?: CloudflareRequestCf }).cf;
    const country = (cf?.country ?? 'unknown').slice(0, 16);
    const region = (cf?.region ?? '').slice(0, 64);
    const colo = (cf?.colo ?? '').slice(0, 16);
    const referer = request.headers.get('referer') ?? '';
    const ua = request.headers.get('user-agent') ?? '';
    const lang = parseLanguage(request, url, referer);
    const refererHost = parseRefererHost(referer);
    const browser = parseBrowser(ua);
    const os = parseOs(ua);
    const version = (info?.version ?? 'unknown').slice(0, 32);
    const assetName = (info?.assetName ?? 'MOUSE-DECK-latest-win-x64.exe').slice(0, 128);

    await env.DB.prepare(
      `INSERT INTO downloads (
        received_at, version, asset_name, lang, country, region, colo, referer_host, browser, os
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        new Date().toISOString(),
        version,
        assetName,
        lang,
        country,
        region,
        colo,
        refererHost,
        browser,
        os
      )
      .run();
  } catch {
    // Never fail user download if analytics insert fails
  }
}

    if (url.pathname === '/api/download/latest') {
      const info = await fetchLatestRelease(ctx);
      if (request.method === 'GET') {
        ctx.waitUntil(recordDownloadEvent(env, request, url, info));
      }
      const target = info?.directAssetUrl ?? GITHUB_RELEASES_FALLBACK;
      return withSecurityHeaders(
        new Response(null, {
          status: 302,
          headers: {
            Location: target,
            'Cache-Control': 'no-store',
          },
        })
      );
    }

    const assetRes = await env.ASSETS.fetch(request);
    return withSecurityHeaders(assetRes);
  },
};
