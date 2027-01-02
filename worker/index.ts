import {
  handleAccountTicketRequest,
  isAccountTicketPath,
  runTicketLifecycleSweep,
} from './accountTickets';
import { handleDiscordInteraction, loadDiscordContactConfig } from './discordVerify';
import { parseClientDeviceInfo } from './deviceInfo';

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface CloudflareCacheStorage {
  default: Cache;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<unknown>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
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
  WEB3FORMS_ACCESS_KEY?: string;
  CONTACT_GAS_URL?: string;
  CONTACT_GAS_SECRET?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_PUBLIC_KEY?: string;
  DISCORD_GUILD_ID?: string;
  DISCORD_CONTACT_CHANNEL_ID?: string;
  DISCORD_CONTACT_WEBHOOK_URL?: string;
  MAIL_GAS_URL?: string;
  MAIL_GAS_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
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
  body?: string;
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
  releaseNotes?: string | null;
  downloadUrl: string;
  directAssetUrl: string;
  assetDownloadUrl?: string;
}

const GITHUB_LATEST_API = 'https://api.github.com/repos/tttdattt/mouse-deck/releases/latest';
const GITHUB_RELEASES_FALLBACK = 'https://github.com/tttdattt/mouse-deck/releases/latest';
const GITHUB_DEVICES_RAW_FALLBACK =
  'https://raw.githubusercontent.com/tttdattt/mouse-deck/main/public/devices-fallback.json';
const CACHE_KEY_URL = 'https://mouse-deck.internal/cache/latest-release-v1';
const DEVICES_CACHE_KEY_URL = 'https://mouse-deck.internal/cache/supported-devices-v16';
const CACHE_TTL_SECONDS = 300;
const DEVICES_CACHE_TTL_SECONDS = 600;
const DEVICES_CLIENT_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=3600';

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
  supportLevel?: string | null;
}

interface SupportedDevicesResponse {
  devices: SupportedDeviceItem[];
  updatedAt: string;
}

interface DevicesBrandSummary {
  total: number;
  brands: Map<string, { name: string; count: number }>;
}

interface CachedDevicesSnapshot {
  body: string;
  etag: string;
  fetchedAt: number;
  summary: DevicesBrandSummary;
}

let isolateDevicesSnapshot: CachedDevicesSnapshot | null = null;

async function computeWeakEtag(body: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 8; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `"${hex}"`;
}

function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === '*') return true;
  const normalizeTag = (tag: string) => tag.trim().replace(/^W\//i, '');
  const target = normalizeTag(etag);
  return trimmed.split(',').some((candidate) => normalizeTag(candidate) === target);
}

function buildDevicesSummary(parsed: SupportedDevicesResponse): DevicesBrandSummary {
  const brands = new Map<string, { name: string; count: number }>();
  for (const device of parsed.devices) {
    const slug = toBrandSlugWorker(device.brand);
    const existing = brands.get(slug);
    if (existing) {
      existing.count += 1;
    } else {
      brands.set(slug, { name: device.brand, count: 1 });
    }
  }
  return { total: parsed.devices.length, brands };
}

function parseDevicesBody(body: string): SupportedDevicesResponse | null {
  try {
    const parsed = JSON.parse(body) as SupportedDevicesResponse;
    if (Array.isArray(parsed.devices) && parsed.devices.length > 0) {
      return parsed;
    }
  } catch {
    // Invalid JSON
  }
  return null;
}

async function fetchSupportedDevicesSnapshot(
  env: Env,
  ctx: WorkerExecutionContext
): Promise<CachedDevicesSnapshot | null> {
  const now = Date.now();
  if (
    isolateDevicesSnapshot &&
    now - isolateDevicesSnapshot.fetchedAt < DEVICES_CACHE_TTL_SECONDS * 1000
  ) {
    return isolateDevicesSnapshot;
  }

  const cache = (caches as unknown as CloudflareCacheStorage).default;
  const cacheReq = new Request(DEVICES_CACHE_KEY_URL);
  const cached = await cache.match(cacheReq);
  if (cached) {
    try {
      const body = await cached.text();
      const parsed = parseDevicesBody(body);
      if (parsed) {
        const etag = cached.headers.get('ETag') ?? (await computeWeakEtag(body));
        const snapshot: CachedDevicesSnapshot = {
          body,
          etag,
          fetchedAt: now,
          summary: buildDevicesSummary(parsed),
        };
        isolateDevicesSnapshot = snapshot;
        return snapshot;
      }
    } catch {
      // Refresh on corrupted cache
    }
  }

  let rawBody: string | null = null;
  let parsed: SupportedDevicesResponse | null = null;

  // Tier 1: Bundled edge-local devices-fallback.json (always complete, 0 subrequests, avoids Cloudflare's 50-subrequest limit)
  try {
    const assetRes = await env.ASSETS.fetch(new Request('https://assets.local/devices-fallback.json'));
    if (assetRes.ok) {
      const text = await assetRes.text();
      const candidate = parseDevicesBody(text);
      if (candidate) {
        rawBody = text;
        parsed = candidate;
      }
    }
  } catch {
    // Fall through to Tier 2
  }

  // Tier 2: GitHub raw devices-fallback.json (single subrequest CDN fallback)
  if (!rawBody || !parsed) {
    try {
      const rawRes = await fetch(GITHUB_DEVICES_RAW_FALLBACK, {
        headers: { 'User-Agent': 'MOUSE-DECK-Web/1.0' },
      });
      if (rawRes.ok) {
        const text = await rawRes.text();
        const candidate = parseDevicesBody(text);
        if (candidate) {
          rawBody = text;
          parsed = candidate;
        }
      }
    } catch {
      // Nothing left
    }
  }

  if (!rawBody || !parsed) return null;

  const etag = await computeWeakEtag(rawBody);
  const snapshot: CachedDevicesSnapshot = {
    body: rawBody,
    etag,
    fetchedAt: now,
    summary: buildDevicesSummary(parsed),
  };
  isolateDevicesSnapshot = snapshot;

  const toCache = new Response(rawBody, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${DEVICES_CACHE_TTL_SECONDS}`,
      ETag: etag,
    },
  });
  ctx.waitUntil(cache.put(cacheReq, toCache));
  return snapshot;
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
          releaseNotes: typeof data.body === 'string' ? data.body.slice(0, 6000) : null,
          downloadUrl: '/api/download/latest',
          directAssetUrl: exe.browser_download_url,
          assetDownloadUrl: exe.browser_download_url,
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
          releaseNotes: null,
          downloadUrl: '/api/download/latest',
          directAssetUrl,
          assetDownloadUrl: directAssetUrl,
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

let downloadsDeviceTypeChecked = false;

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
    const lang = parseLanguage(request, url, referer);
    const refererHost = parseRefererHost(referer);
    const dev = parseClientDeviceInfo(request);
    const version = (info?.version ?? 'unknown').slice(0, 32);
    const assetName = (info?.assetName ?? 'MOUSE-DECK-latest-win-x64.exe').slice(0, 128);

    if (!downloadsDeviceTypeChecked) {
      downloadsDeviceTypeChecked = true;
      try {
        await env.DB.prepare('ALTER TABLE downloads ADD COLUMN device_type TEXT').run();
      } catch {
        // column already exists
      }
    }

    await env.DB.prepare(
      `INSERT INTO downloads (
        received_at, version, asset_name, lang, country, region, colo, referer_host, browser, os, device_type
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        dev.browser,
        dev.os,
        dev.deviceType
      )
      .run();
  } catch {
    // Never fail user download if analytics insert fails
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/devices') {
      const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
      if (!snapshot) {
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
      const cacheHeaders = {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': DEVICES_CLIENT_CACHE_CONTROL,
        ETag: snapshot.etag,
        Vary: 'Accept-Encoding',
      };
      if (etagMatches(request.headers.get('If-None-Match'), snapshot.etag)) {
        return withSecurityHeaders(
          new Response(null, {
            status: 304,
            headers: cacheHeaders,
          })
        );
      }
      return withSecurityHeaders(
        new Response(request.method === 'HEAD' ? null : snapshot.body, {
          status: 200,
          headers: cacheHeaders,
        })
      );
    }

    if (url.pathname === '/api/presence') {
      let onlineCount: number | null = null;
      let offlineCount: number | null = null;
      try {
        if (env.DB) {
          const row = await env.DB.prepare(
            `SELECT COUNT(*) AS total,
                    SUM(CASE WHEN is_online = 1 AND datetime(last_seen_at) >= datetime('now', '-10 minutes') THEN 1 ELSE 0 END) AS online
             FROM users`
          ).first<{ total: number | null; online: number | null }>();
          const total = typeof row?.total === 'number' ? Math.max(0, row.total) : 0;
          const online = typeof row?.online === 'number' ? Math.max(0, row.online) : 0;
          onlineCount = online;
          offlineCount = Math.max(0, total - online);
        }
      } catch (err) {
        console.error('[presence] D1 query failed:', err);
        onlineCount = null;
        offlineCount = null;
      }
      return withSecurityHeaders(
        new Response(JSON.stringify({ onlineCount, offlineCount }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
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

    if (url.pathname === '/api/announcements') {
      return withSecurityHeaders(await handleAnnouncementsRequest(env, request, url));
    }

    if (url.pathname === '/api/discord/interactions') {
      return await handleDiscordInteraction(env, request, ctx);
    }

    if (isAccountTicketPath(url.pathname)) {
      return await handleAccountTicketRequest(env, request, url, ctx);
    }

    if (url.pathname === '/api/contact') {
      return withSecurityHeaders(await handleContactRequest(env, request, ctx));
    }

    if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') {
      const seoAsset = await env.ASSETS.fetch(request);
      const headers = new Headers(seoAsset.headers);
      headers.set(
        'Content-Type',
        url.pathname === '/sitemap.xml' ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8'
      );
      headers.set('Cache-Control', 'public, max-age=3600');
      return withSecurityHeaders(new Response(request.method === 'HEAD' ? null : seoAsset.body, { status: seoAsset.status, headers }));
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
    const contentType = assetRes.headers.get('content-type') ?? '';
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      contentType.toLowerCase().includes('text/html')
    ) {
      const rewritten = await rewriteHtmlOgp(assetRes, url, env, ctx, request.method === 'HEAD');
      return withSecurityHeaders(rewritten);
    }
    return withSecurityHeaders(assetRes);
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.DB) return;
    try {
      await runTicketLifecycleSweep(env.DB, env, true);
    } catch (err) {
      console.error('[scheduled ticket-sweep]', err);
    }
  },
};

const BRAND_DISPLAY_FALLBACK: Record<string, string> = {
  lamzu: 'LAMZU',
  attackshark: 'Attack Shark',
  wlmouse: 'WLMOUSE',
  endgamegear: 'Endgame Gear',
  atk: 'ATK',
  vxe: 'VXE',
  hitscan: 'HITSCAN',
  aim1: 'AIM1',
  ninjutso: 'Ninjutso',
  logitechg: 'Logitech G',
  razer: 'Razer',
  pulsar: 'Pulsar',
  finalmouse: 'Finalmouse',
  zowie: 'ZOWIE',
  gravastar: 'GravaStar',
  vaxee: 'VAXEE',
  sonyinzone: 'SONY INZONE',
  ajazz: 'AJAZZ',
  scyrox: 'Scyrox',
  steelseries: 'SteelSeries',
  wallhack: 'WALLHACK',
  waizowl: 'Waizowl',
  vgn: 'VGN',
  pwnage: 'Pwnage',
  mchose: 'MCHOSE',
  asusrog: 'ASUS ROG',
  darmoshark: 'Darmoshark',
  gwolves: 'G-Wolves',
  keychron: 'Keychron',
  lemokey: 'Lemokey',
  rawm: 'RAWM',
};

const KNOWN_OG_BRAND_SLUGS = new Set(Object.keys(BRAND_DISPLAY_FALLBACK));

function toBrandSlugWorker(brand: string | null | undefined): string {
  if (!brand) return '';
  return brand
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function replaceMetaContent(html: string, attrName: 'name' | 'property', key: string, content: string): string {
  const escaped = escapeHtmlAttr(content);
  const patternForward = new RegExp(
    `(<meta\\s+[^>]*?${attrName}="${key}"[^>]*?\\scontent=")([^"]*)(")`,
    'i'
  );
  if (patternForward.test(html)) {
    return html.replace(patternForward, `$1${escaped}$3`);
  }
  const patternReverse = new RegExp(
    `(<meta\\s+[^>]*?content=")([^"]*)("[^>]*?\\s${attrName}="${key}")`,
    'i'
  );
  return html.replace(patternReverse, `$1${escaped}$3`);
}

function replaceCanonicalHref(html: string, canonicalUrl: string): string {
  const escaped = escapeHtmlAttr(canonicalUrl);
  const forward = /(<link\s+[^>]*?rel="canonical"[^>]*?\shref=")([^"]*)(")/i;
  if (forward.test(html)) {
    return html.replace(forward, `$1${escaped}$3`);
  }
  const reverse = /(<link\s+[^>]*?href=")([^"]*)("[^>]*?\srel="canonical")/i;
  return html.replace(reverse, `$1${escaped}$3`);
}

async function rewriteHtmlOgp(
  assetRes: Response,
  url: URL,
  env: Env,
  ctx: WorkerExecutionContext,
  isHead: boolean
): Promise<Response> {
  const pathname = url.pathname;
  const origin = url.origin;
  const isJa = /^\/jp(\/|$)/i.test(pathname);
  const canonicalUrl = `${origin}${pathname}`;

  let title = isJa
    ? 'MOUSE DECK｜ゲーミングマウス設定・バッテリー管理アプリ'
    : 'MOUSE DECK | Gaming Mouse Settings & Battery Hub';
  let description = isJa
    ? 'ゲーミングマウス向けの軽量 Windows デスクトップハブ。USB HID 直接通信・カスタムオーバーレイ・バーチャル BMS 対応の単体 .exe アプリ。'
    : 'Lightweight Windows desktop hub, customizable overlay & Virtual BMS for gaming mice. Direct USB HID, portable single .exe.';
  let ogImage = `${origin}/og/default.png`;

  const finderMatch = /^\/(?:(?:jp|en)\/)?(?:devices\/)?finder\/?$/i.test(pathname);
  const compareMatch = !finderMatch && /^\/(?:(?:jp|en)\/)?compare\/?$/i.test(pathname);
  const guideMatch =
    !finderMatch && !compareMatch && /^\/(?:(?:jp|en)\/)?guide\/?$/i.test(pathname);
  const ticketsMatch =
    !finderMatch && !compareMatch && !guideMatch && /^\/(?:(?:jp|en)\/)?tickets\/?$/i.test(pathname);
  const discordVerifyMatch =
    !finderMatch &&
    !compareMatch &&
    !guideMatch &&
    !ticketsMatch &&
    /^\/(?:(?:jp|en)\/)?discord-verify\/?$/i.test(pathname);
  const accountMatch =
    !finderMatch &&
    !compareMatch &&
    !guideMatch &&
    !ticketsMatch &&
    !discordVerifyMatch &&
    /^\/(?:(?:jp|en)\/)?account\/?$/i.test(pathname);
  const loginMatch =
    !finderMatch &&
    !compareMatch &&
    !guideMatch &&
    !ticketsMatch &&
    !discordVerifyMatch &&
    !accountMatch &&
    /^\/(?:(?:jp|en)\/)?login\/?$/i.test(pathname);
  const brandMatch =
    !finderMatch && !compareMatch && !guideMatch && !ticketsMatch && !discordVerifyMatch && !accountMatch && !loginMatch
      ? pathname.match(/^\/(?:(?:jp|en)\/)?devices\/([a-z0-9-]+)\/?$/i)
      : null;
  const devicesRootMatch =
    !finderMatch &&
    !compareMatch &&
    !guideMatch &&
    !ticketsMatch &&
    !discordVerifyMatch &&
    !accountMatch &&
    !loginMatch &&
    !brandMatch &&
    /^\/(?:(?:jp|en)\/)?devices\/?$/i.test(pathname);

  if (loginMatch) {
    title = isJa ? 'ログイン — MOUSE DECK' : 'Sign In — MOUSE DECK';
    description = isJa
      ? 'MOUSE DECK アカウントへログインして、マイコレクション・設定同期・サポートチケットを利用できます。'
      : 'Sign in to your MOUSE DECK account to access My Collection, setting sync, and support tickets.';
  } else if (accountMatch) {
    title = isJa ? 'アカウント設定 — MOUSE DECK' : 'Account Settings — MOUSE DECK';
    description = isJa
      ? 'MOUSE DECK アカウントの設定・連携・セキュリティ管理を行えます。'
      : 'Manage your MOUSE DECK account settings, linked providers, and security.';
  } else if (discordVerifyMatch) {
    title = isJa ? 'Discord アカウント連携 — MOUSE DECK' : 'Link Discord Account — MOUSE DECK';
    description = isJa
      ? 'MOUSE DECK アカウントと Discord を連携してサーバーロール認証を完了できます。'
      : 'Link your Discord account with MOUSE DECK to complete server role verification.';
  } else if (ticketsMatch) {
    title = isJa ? 'マイチケット — MOUSE DECK' : 'My Tickets — MOUSE DECK';
    description = isJa
      ? 'MOUSE DECK のサポートチケット一覧とチャット履歴を確認できます。'
      : 'View your MOUSE DECK support tickets and conversation history.';
  } else if (guideMatch) {
    title = isJa
      ? 'アプリガイド — MOUSE DECK'
      : 'App Guide — MOUSE DECK';
    description = isJa
      ? 'MOUSE DECK でできることの全体像から、ダウンロード後の初回起動手順・設定・バッテリー学習・内蔵ツールの使い方までわかりやすく解説します。'
      : 'Explore everything MOUSE DECK can do, along with step-by-step setup, onboard tuning, battery learning, and built-in mouse tools.';
  } else if (finderMatch) {
    ogImage = `${origin}/og/finder.png`;
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const total = snapshot?.summary.total ?? 0;
    title = isJa
      ? '自分に合ったモデルを探す — MOUSE DECK'
      : 'Find Your Gaming Mouse — MOUSE DECK';
    description = isJa
      ? total > 0
        ? `持ち方・手のサイズ・重さ・形状などの質問から全${total}機種より最適なゲーミングマウスを診断し、実寸（3.2 px/mm）の重ね合わせ比較もできます。`
        : '持ち方・手のサイズ・重さ・形状などの質問から最適なゲーミングマウスを診断し、実寸（3.2 px/mm）の重ね合わせ比較もできます。'
      : total > 0
        ? `Find your ideal gaming mouse across ${total} models by grip, hand size, weight, and shape — with real-size (3.2 px/mm) top-down shape comparison.`
        : 'Find your ideal gaming mouse by grip, hand size, weight, and shape — with real-size (3.2 px/mm) top-down shape comparison.';
  } else if (compareMatch) {
    ogImage = `${origin}/og/finder.png`;
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const total = snapshot?.summary.total ?? 0;
    title = isJa
      ? 'マウス比較 — MOUSE DECK'
      : 'Mouse Compare — MOUSE DECK';
    description = isJa
      ? total > 0
        ? `全${total}機種から最大6台のゲーミングマウスを並べて、実寸サイズ・形状・スペックを比較できます。`
        : '最大6台のゲーミングマウスを並べて、実寸サイズ・形状・スペックを比較できます。'
      : total > 0
        ? `Compare up to 6 gaming mice out of ${total} models — true-scale size, shape, and full hardware specs.`
        : 'Compare up to 6 gaming mice — true-scale size, shape, and full hardware specs.';
  } else if (brandMatch) {
    const slug = toBrandSlugWorker(brandMatch[1]);
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const matched = snapshot?.summary.brands.get(slug);
    const brandName = matched?.name || BRAND_DISPLAY_FALLBACK[slug] || '';

    if (brandName) {
      const count = matched?.count ?? 0;
      title = isJa
        ? `${brandName} 対応マウス一覧 — MOUSE DECK`
        : `${brandName} Supported Mice — MOUSE DECK`;
      description = isJa
        ? count > 0
          ? `MOUSE DECK が対応する ${brandName} 製ゲーミングマウス一覧（${count}機種）。センサー・重量・サイズなどの詳細スペックを確認できます。`
          : `MOUSE DECK が対応する ${brandName} 製ゲーミングマウス一覧。センサー・重量・サイズなどの詳細スペックを確認できます。`
        : count > 0
          ? `Browse ${count} supported ${brandName} gaming mice on MOUSE DECK with full hardware specs, sensor details, and real-size comparisons.`
          : `Browse supported ${brandName} gaming mice on MOUSE DECK with full hardware specs, sensor details, and real-size comparisons.`;
      if (KNOWN_OG_BRAND_SLUGS.has(slug)) {
        ogImage = `${origin}/og/brand-${slug}.png`;
      }
    }
  } else if (devicesRootMatch) {
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const total = snapshot?.summary.total ?? 0;
    title = isJa ? '対応マウス一覧 — MOUSE DECK' : 'Supported Mice — MOUSE DECK';
    description = isJa
      ? total > 0
        ? `MOUSE DECK が対応するゲーミングマウス一覧（全${total}機種）。メーカー別・センサー・重量・形状で絞り込み検索できます。`
        : 'MOUSE DECK が対応するゲーミングマウス一覧。メーカー別・センサー・重量・形状で絞り込み検索できます。'
      : total > 0
        ? `Browse all ${total} supported gaming mice on MOUSE DECK. Filter by brand, sensor, weight, shape, and polling rate.`
        : 'Browse all supported gaming mice on MOUSE DECK. Filter by brand, sensor, weight, shape, and polling rate.';
  }

  let html = await assetRes.text();
  html = html.replace(/<html\s+lang="[^"]*"/i, `<html lang="${isJa ? 'ja' : 'en'}"`);
  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
  if (!/name=["']google-site-verification["']/i.test(html)) {
    html = html.replace(
      /<\/head>/i,
      '    <meta name="google-site-verification" content="htK31ZQ3Vd65VVIOm89b0USf8PnPBlfKKa2da0fPrkY" />\n  </head>'
    );
  }
  html = replaceMetaContent(html, 'name', 'description', description);
  html = replaceMetaContent(html, 'property', 'og:title', title);
  html = replaceMetaContent(html, 'property', 'og:description', description);
  html = replaceMetaContent(html, 'property', 'og:image', ogImage);
  html = replaceMetaContent(html, 'property', 'og:url', canonicalUrl);
  html = replaceMetaContent(html, 'name', 'twitter:title', title);
  html = replaceMetaContent(html, 'name', 'twitter:description', description);
  html = replaceMetaContent(html, 'name', 'twitter:image', ogImage);
  html = replaceCanonicalHref(html, canonicalUrl);

  const headers = new Headers(assetRes.headers);
  headers.delete('content-length');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');

  return new Response(isHead ? null : html, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers,
  });
}

const VALID_ANNOUNCEMENT_CATEGORIES = new Set([
  'upcoming_update',
  'upcoming_device',
  'changelog',
]);

interface AnnouncementRow {
  id: string;
  seq_no: number | null;
  category: string;
  title_ja: string;
  title_en: string;
  body_ja: string;
  body_en: string;
  link_url: string | null;
  pinned: number;
  published_at: string;
  updated_at: string;
}

let announcementsTableEnsured = false;

async function ensureAnnouncementsTable(db: D1DatabaseBinding): Promise<void> {
  if (!announcementsTableEnsured) {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS announcements (
          id TEXT PRIMARY KEY,
          seq_no INTEGER,
          category TEXT NOT NULL CHECK (category IN ('upcoming_update', 'upcoming_device', 'changelog')),
          title_ja TEXT NOT NULL,
          title_en TEXT NOT NULL,
          body_ja TEXT NOT NULL,
          body_en TEXT NOT NULL,
          link_url TEXT,
          pinned INTEGER NOT NULL DEFAULT 0,
          published INTEGER NOT NULL DEFAULT 1,
          published_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`
      )
      .run();
    try {
      await db.prepare('ALTER TABLE announcements ADD COLUMN seq_no INTEGER').run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/duplicate column/i.test(msg)) {
        throw err;
      }
    }
    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_announcements_pub
         ON announcements (published, pinned DESC, published_at DESC)`
      )
      .run();
    announcementsTableEnsured = true;
  }

  // Safely backfill any NULL seq_no rows sequentially ordered by published_at ASC, id ASC
  const nullCheck = await db
    .prepare('SELECT COUNT(*) AS cnt FROM announcements WHERE seq_no IS NULL')
    .first<{ cnt?: number }>();
  if (Number(nullCheck?.cnt ?? 0) > 0) {
    const allRows = await db
      .prepare('SELECT id, seq_no FROM announcements ORDER BY published_at ASC, id ASC')
      .all<{ id: string; seq_no: number | null }>();
    let nextSeq = 0;
    for (const r of allRows.results ?? []) {
      if (typeof r.seq_no === 'number' && Number.isFinite(r.seq_no) && r.seq_no > nextSeq) {
        nextSeq = Math.trunc(r.seq_no);
      }
    }
    for (const r of allRows.results ?? []) {
      if (r.seq_no === null || r.seq_no === undefined) {
        nextSeq += 1;
        await db
          .prepare('UPDATE announcements SET seq_no = ? WHERE id = ? AND seq_no IS NULL')
          .bind(nextSeq, r.id)
          .run();
      }
    }
  }
}

async function handleAnnouncementsRequest(
  env: Env,
  request: Request,
  url: URL
): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  if (!env.DB) {
    return new Response(JSON.stringify({ announcements: [] }), {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    });
  }

  try {
    await ensureAnnouncementsTable(env.DB);
    const rawCat = (url.searchParams.get('category') ?? '').trim();
    const limitParam = Number(url.searchParams.get('limit') ?? 30);
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, Math.trunc(limitParam))) : 30;

    const result =
      rawCat && VALID_ANNOUNCEMENT_CATEGORIES.has(rawCat)
        ? await env.DB.prepare(
            `SELECT id, seq_no, category, title_ja, title_en, body_ja, body_en, link_url, pinned, published_at, updated_at
             FROM announcements
             WHERE published = 1 AND category = ?
             ORDER BY pinned DESC, published_at DESC, COALESCE(seq_no, 0) DESC, updated_at DESC, id DESC
             LIMIT ?`
          )
            .bind(rawCat, limit)
            .all<AnnouncementRow>()
        : await env.DB.prepare(
            `SELECT id, seq_no, category, title_ja, title_en, body_ja, body_en, link_url, pinned, published_at, updated_at
             FROM announcements
             WHERE published = 1
             ORDER BY pinned DESC, published_at DESC, COALESCE(seq_no, 0) DESC, updated_at DESC, id DESC
             LIMIT ?`
          )
            .bind(limit)
            .all<AnnouncementRow>();

    const isAppClient = (request.headers.get('X-MD-Client') ?? '').trim().toLowerCase() === 'app';
    let allowChangelog = true;
    try {
      const cfgRow = await env.DB.prepare(
        `SELECT value FROM discord_settings WHERE key = 'release_notify_config'`
      ).first<{ value?: string }>();
      if (cfgRow?.value) {
        const cfg = JSON.parse(cfgRow.value) as {
          enabled?: boolean;
          channels?: { app?: boolean; web?: boolean };
        };
        if (cfg.enabled !== false && cfg.channels) {
          allowChangelog = isAppClient ? cfg.channels.app !== false : cfg.channels.web !== false;
        }
      }
    } catch {
      allowChangelog = true;
    }

    const rows = (result?.results ?? []).filter((row) =>
      row.category === 'changelog' ? allowChangelog : true
    );
    const announcements = rows.map((row) => {
      const seqNo =
        typeof row.seq_no === 'number' && Number.isFinite(row.seq_no) && row.seq_no > 0
          ? Math.trunc(row.seq_no)
          : 0;
      return {
        id: row.id,
        seqNo,
        code: String(seqNo).padStart(3, '0'),
        category: row.category,
        titleJa: row.title_ja,
        titleEn: row.title_en,
        bodyJa: row.body_ja,
        bodyEn: row.body_en,
        linkUrl: row.link_url || null,
        pinned: Boolean(row.pinned),
        publishedAt: row.published_at,
        updatedAt: row.updated_at || null,
      };
    });

    return new Response(JSON.stringify({ announcements }), {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=120',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        announcements: [],
        error: err instanceof Error ? err.message : 'Failed to load announcements',
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}

const CONTACT_CATEGORY_LABELS_JA: Record<string, string> = {
  bug: '不具合報告',
  feature: '機能要望',
  device: '対応デバイスの追加要望',
  account: 'アカウント・ログイン',
  legal: '規約・プライバシー',
  other: 'その他',
};

const CONTACT_CATEGORY_LABELS_EN: Record<string, string> = {
  bug: 'Bug Report',
  feature: 'Feature Request',
  device: 'Device Support Request',
  account: 'Account & Sign-In',
  legal: 'Terms & Privacy',
  other: 'Other',
};

function buildContactEmails(params: {
  lang: string;
  category: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  diagnostics: string;
}): {
  adminSubject: string;
  adminBody: string;
  userSubject: string;
  userBody: string;
} {
  const isEn = params.lang.startsWith('en');
  const categoryLabel = isEn
    ? (CONTACT_CATEGORY_LABELS_EN[params.category] ?? 'Other')
    : (CONTACT_CATEGORY_LABELS_JA[params.category] ?? 'その他');

  if (isEn) {
    const adminSubject = params.subject
      ? `[MOUSE DECK] ${categoryLabel}: ${params.subject}`
      : `[MOUSE DECK] ${categoryLabel}${params.name ? ` — ${params.name}` : ''}`;

    const adminLines = [
      ...(params.name ? [`Name: ${params.name}`] : []),
      `Email: ${params.email}`,
      `Category: ${categoryLabel}`,
      ...(params.subject ? [`Subject: ${params.subject}`] : []),
      '',
      'Message:',
      params.message,
    ];
    if (params.diagnostics) {
      adminLines.push('', '--- Diagnostics ---', params.diagnostics);
    }

    const greeting = params.name ? `Hi ${params.name},` : 'Hi there,';
    const userLines = [
      greeting,
      '',
      'Thank you for contacting MOUSE DECK.',
      'We have received your inquiry with the details below.',
      '',
      'We typically review and reply in order within 48 hours.',
      '',
      '----------------------------------------',
      `Category: ${categoryLabel}`,
      ...(params.subject ? [`Subject: ${params.subject}`] : []),
      'Message:',
      params.message,
      '----------------------------------------',
      '',
      '* This is an automated confirmation email.',
      '* If you have any additional details to share, you can reply directly to this email.',
      '* If you did not submit this inquiry, please disregard this message.',
      '',
      '--',
      'MOUSE DECK',
      'https://mouse-deck.dr3ko.workers.dev',
    ];

    return {
      adminSubject,
      adminBody: adminLines.join('\n'),
      userSubject: '[MOUSE DECK] We have received your inquiry',
      userBody: userLines.join('\n'),
    };
  }

  // Japanese
  const adminSubject = params.subject
    ? `[MOUSE DECK] ${categoryLabel}：${params.subject}`
    : `[MOUSE DECK] ${categoryLabel}${params.name ? `（${params.name}）` : ''}`;

  const adminLines = [
    ...(params.name ? [`お名前：${params.name}`] : []),
    `メールアドレス：${params.email}`,
    `カテゴリ：${categoryLabel}`,
    ...(params.subject ? [`件名：${params.subject}`] : []),
    '',
    'お問い合わせ内容：',
    params.message,
  ];
  if (params.diagnostics) {
    adminLines.push('', '--- 診断情報 ---', params.diagnostics);
  }

  const userLines = [
    ...(params.name ? [`${params.name} 様`, ''] : []),
    'MOUSE DECK へお問い合わせいただきありがとうございます。',
    '以下の内容でお問い合わせを受け付けました。',
    '',
    '内容を確認のうえ、通常48時間以内に順次ご返信いたします。',
    '今しばらくお待ちくださいますようお願いいたします。',
    '',
    '────────────────────────',
    `カテゴリ：${categoryLabel}`,
    ...(params.subject ? [`件名：${params.subject}`] : []),
    'お問い合わせ内容：',
    params.message,
    '────────────────────────',
    '',
    '※ このメールは自動送信されています。',
    '※ 追加でお伝えしたいことがある場合は、このままご返信いただけます。',
    '※ お心当たりのない場合は、お手数ですが本メールを破棄してください。',
    '',
    '--',
    'MOUSE DECK',
    'https://mouse-deck.dr3ko.workers.dev',
  ];

  return {
    adminSubject,
    adminBody: adminLines.join('\n'),
    userSubject: '[MOUSE DECK] お問い合わせを受け付けました',
    userBody: userLines.join('\n'),
  };
}

async function sha256ShortHex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const CONTACT_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_SNOWFLAKE_RE = /^\d{5,30}$/;

async function forwardContactToDiscord(
  env: Env,
  params: {
    category: string;
    name: string;
    email: string;
    subject: string;
    message: string;
    diagnostics: string;
    source: string;
    lang: string;
    country: string;
    nowIso: string;
  }
): Promise<void> {
  const token = env.DISCORD_BOT_TOKEN?.trim() ?? '';
  const webhookUrl = env.DISCORD_CONTACT_WEBHOOK_URL?.trim() ?? '';
  let targetChannelId = env.DISCORD_CONTACT_CHANNEL_ID?.trim() ?? '';

  if (token && !targetChannelId && env.DB) {
    const contactCfg = await loadDiscordContactConfig(env.DB);
    if (contactCfg.enabled && contactCfg.channelId) {
      targetChannelId = contactCfg.channelId;
    } else if (!contactCfg.enabled) {
      return;
    }
  }

  const useBot = Boolean(token && DISCORD_SNOWFLAKE_RE.test(targetChannelId));
  const useWebhook = Boolean(!useBot && webhookUrl && /^https:\/\/discord\.com\/api\/webhooks\//i.test(webhookUrl));
  if (!useBot && !useWebhook) return;

  const categoryLabel = CONTACT_CATEGORY_LABELS_JA[params.category] ?? 'その他';
  const color =
    params.category === 'bug'
      ? 0xef4444
      : params.category === 'device'
        ? 0x3b82f6
        : 0xff5500;
  const title = params.subject
    ? `[お問い合わせ] ${categoryLabel}：${params.subject}`.slice(0, 256)
    : `[お問い合わせ] ${categoryLabel}`.slice(0, 256);

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: 'お名前', value: (params.name || '未入力').slice(0, 256), inline: true },
    { name: '送信元 / 言語', value: `${params.source} / ${params.lang} (${params.country})`.slice(0, 256), inline: true },
    { name: 'メールアドレス', value: params.email.slice(0, 256), inline: false },
  ];
  if (params.diagnostics) {
    fields.push({
      name: '診断情報',
      value: `\`\`\`\n${params.diagnostics.slice(0, 950)}\n\`\`\``,
      inline: false,
    });
  }

  const payload = {
    embeds: [
      {
        title,
        description: params.message.slice(0, 3800),
        color,
        fields,
        timestamp: params.nowIso,
      },
    ],
  };

  try {
    const res = useBot
      ? await fetch(`${DISCORD_API_BASE}/channels/${targetChannelId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bot ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'MOUSE-DECK-Site/1.0',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5000),
        })
      : await fetch(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5000),
        });
    if (!res.ok) {
      console.error(`[contact-discord] forward failed with HTTP ${res.status}`);
    }
  } catch (err) {
    console.error('[contact-discord] forward error:', err instanceof Error ? err.message : String(err));
  }
}

function jsonError(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ ok: false, code, error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CONTACT_CORS_HEADERS,
    },
  });
}

async function handleContactRequest(env: Env, request: Request, ctx?: WorkerExecutionContext): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: 'POST, OPTIONS',
        'Cache-Control': 'no-store',
        ...CONTACT_CORS_HEADERS,
      },
    });
  }

  if (request.method !== 'POST') {
    return jsonError(405, 'method_not_allowed', 'Method not allowed');
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 24_000) {
      return jsonError(413, 'payload_too_large', 'Message payload is too large.');
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonError(400, 'invalid_json', 'Invalid request body.');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonError(400, 'invalid_json', 'Invalid JSON body.');
  }

  // Silent honeypot check for spam bots
  const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
  if (honeypot.length > 0) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...CONTACT_CORS_HEADERS,
      },
    });
  }

  const name = (typeof body.name === 'string' ? body.name : '').trim().slice(0, 100);
  const email = (typeof body.email === 'string' ? body.email : '').trim().slice(0, 200);
  const subject = (typeof body.subject === 'string' ? body.subject : '').trim().slice(0, 300);
  const categoryRaw = (typeof body.category === 'string' ? body.category : 'other')
    .trim()
    .toLowerCase()
    .slice(0, 40);
  const category = CONTACT_CATEGORY_LABELS_JA[categoryRaw] ? categoryRaw : 'other';
  const message = (typeof body.message === 'string' ? body.message : '').trim();
  const diagnostics = (typeof body.diagnostics === 'string' ? body.diagnostics : '')
    .trim()
    .slice(0, 8000);
  const source = body.source === 'app' ? 'app' : 'web';
  const lang = (typeof body.lang === 'string' ? body.lang : 'ja').trim().toLowerCase().slice(0, 10) || 'ja';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError(400, 'invalid_email', 'Please enter a valid email address.');
  }
  if (message.length < 5) {
    return jsonError(400, 'message_too_short', 'Please enter at least 5 characters.');
  }
  if (message.length > 5000) {
    return jsonError(400, 'message_too_long', 'Message must be 5000 characters or fewer.');
  }

  const cf = (request as Request & { cf?: CloudflareRequestCf }).cf;
  const country = (cf?.country ?? 'unknown').slice(0, 16);
  const clientIp =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  const ipHash = await sha256ShortHex(`mouse-deck-contact:${clientIp}`);
  const nowIso = new Date().toISOString();

  // Ensure table & check per-IP rate limit (max 5 submissions per 10 minutes)
  if (env.DB) {
    try {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS contact_messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          received_at TEXT NOT NULL,
          ip_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          category TEXT NOT NULL,
          message TEXT NOT NULL,
          lang TEXT NOT NULL,
          country TEXT NOT NULL,
          delivered_email INTEGER NOT NULL DEFAULT 0
        )`
      ).run();

      const tenMinAgoIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const rateRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM contact_messages WHERE ip_hash = ? AND received_at >= ?`
      )
        .bind(ipHash, tenMinAgoIso)
        .first<{ cnt?: number }>();

      if (typeof rateRow?.cnt === 'number' && rateRow.cnt >= 5) {
        return jsonError(
          429,
          'rate_limited',
          'Too many submissions. Please wait a few minutes and try again.'
        );
      }
    } catch {
      // Continue even if D1 rate check fails
    }
  }

  const emails = buildContactEmails({
    lang,
    category,
    name,
    email,
    subject,
    message,
    diagnostics,
  });

  let deliveredEmail = false;
  const gasUrl = env.CONTACT_GAS_URL?.trim();
  const gasSecret = env.CONTACT_GAS_SECRET?.trim();
  const accessKey = env.WEB3FORMS_ACCESS_KEY?.trim();
  const hasEmailProvider = Boolean((gasUrl && gasSecret) || accessKey);

  if (gasUrl && gasSecret) {
    try {
      const res = await fetch(gasUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          secret: gasSecret,
          adminSubject: emails.adminSubject,
          adminBody: emails.adminBody,
          replyTo: email,
          userEmail: email,
          userSubject: emails.userSubject,
          userBody: emails.userBody,
        }),
      });
      if (res.ok) {
        const text = await res.text();
        try {
          const data = JSON.parse(text) as { ok?: boolean };
          deliveredEmail = Boolean(data?.ok);
        } catch {
          deliveredEmail = false;
        }
      }
    } catch {
      deliveredEmail = false;
    }
  } else if (accessKey) {
    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: accessKey,
          from_name: 'MOUSE DECK',
          subject: emails.adminSubject,
          name: name || 'Anonymous',
          email,
          replyto: email,
          message: emails.adminBody,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { success?: boolean };
        deliveredEmail = Boolean(data?.success);
      }
    } catch {
      deliveredEmail = false;
    }
  }

  let savedToDb = false;
  if (env.DB) {
    try {
      const storedMessage = [
        ...(subject ? [`[Subject] ${subject}`] : []),
        message,
        ...(diagnostics ? ['', '[Diagnostics]', diagnostics] : []),
      ].join('\n');
      await env.DB.prepare(
        `INSERT INTO contact_messages (
          received_at, ip_hash, name, email, category, message, lang, country, delivered_email
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          nowIso,
          ipHash,
          name || 'Anonymous',
          email,
          category,
          storedMessage,
          `${lang}:${source}`,
          country,
          deliveredEmail ? 1 : 0
        )
        .run();
      savedToDb = true;
    } catch {
      savedToDb = false;
    }
  }

  if (hasEmailProvider && !deliveredEmail) {
    return jsonError(
      502,
      'delivery_failed',
      'Failed to send email notification. Please try again or email mousedeck.app@gmail.com directly.'
    );
  }
  if (!hasEmailProvider && !savedToDb) {
    return jsonError(500, 'storage_unavailable', 'Contact service is temporarily unavailable.');
  }

  const fwdPromise = forwardContactToDiscord(env, {
    category,
    name,
    email,
    subject,
    message,
    diagnostics,
    source,
    lang,
    country,
    nowIso,
  });
  if (ctx) ctx.waitUntil(fwdPromise);
  else await fwdPromise;

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CONTACT_CORS_HEADERS,
    },
  });
}
