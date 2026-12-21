var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/index.ts
var GITHUB_LATEST_API = "https://api.github.com/repos/tttdattt/mouse-deck/releases/latest";
var GITHUB_RELEASES_FALLBACK = "https://github.com/tttdattt/mouse-deck/releases/latest";
var GITHUB_DEVICES_RAW_FALLBACK = "https://raw.githubusercontent.com/tttdattt/mouse-deck/main/public/devices-fallback.json";
var CACHE_KEY_URL = "https://mouse-deck.internal/cache/latest-release-v1";
var DEVICES_CACHE_KEY_URL = "https://mouse-deck.internal/cache/supported-devices-v14";
var CACHE_TTL_SECONDS = 300;
var DEVICES_CACHE_TTL_SECONDS = 600;
var DEVICES_CLIENT_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=3600";
var isolateDevicesSnapshot = null;
async function computeWeakEtag(body) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 8; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return `"${hex}"`;
}
__name(computeWeakEtag, "computeWeakEtag");
function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === "*") return true;
  const normalizeTag = /* @__PURE__ */ __name((tag) => tag.trim().replace(/^W\//i, ""), "normalizeTag");
  const target = normalizeTag(etag);
  return trimmed.split(",").some((candidate) => normalizeTag(candidate) === target);
}
__name(etagMatches, "etagMatches");
function buildDevicesSummary(parsed) {
  const brands = /* @__PURE__ */ new Map();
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
__name(buildDevicesSummary, "buildDevicesSummary");
function parseDevicesBody(body) {
  try {
    const parsed = JSON.parse(body);
    if (Array.isArray(parsed.devices) && parsed.devices.length > 0) {
      return parsed;
    }
  } catch {
  }
  return null;
}
__name(parseDevicesBody, "parseDevicesBody");
async function fetchSupportedDevicesSnapshot(env, ctx) {
  const now = Date.now();
  if (isolateDevicesSnapshot && now - isolateDevicesSnapshot.fetchedAt < DEVICES_CACHE_TTL_SECONDS * 1e3) {
    return isolateDevicesSnapshot;
  }
  const cache = caches.default;
  const cacheReq = new Request(DEVICES_CACHE_KEY_URL);
  const cached = await cache.match(cacheReq);
  if (cached) {
    try {
      const body = await cached.text();
      const parsed2 = parseDevicesBody(body);
      if (parsed2) {
        const etag2 = cached.headers.get("ETag") ?? await computeWeakEtag(body);
        const snapshot2 = {
          body,
          etag: etag2,
          fetchedAt: now,
          summary: buildDevicesSummary(parsed2)
        };
        isolateDevicesSnapshot = snapshot2;
        return snapshot2;
      }
    } catch {
    }
  }
  let rawBody = null;
  let parsed = null;
  try {
    const assetRes = await env.ASSETS.fetch(new Request("https://assets.local/devices-fallback.json"));
    if (assetRes.ok) {
      const text = await assetRes.text();
      const candidate = parseDevicesBody(text);
      if (candidate) {
        rawBody = text;
        parsed = candidate;
      }
    }
  } catch {
  }
  if (!rawBody || !parsed) {
    try {
      const rawRes = await fetch(GITHUB_DEVICES_RAW_FALLBACK, {
        headers: { "User-Agent": "MOUSE-DECK-Web/1.0" }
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
    }
  }
  if (!rawBody || !parsed) return null;
  const etag = await computeWeakEtag(rawBody);
  const snapshot = {
    body: rawBody,
    etag,
    fetchedAt: now,
    summary: buildDevicesSummary(parsed)
  };
  isolateDevicesSnapshot = snapshot;
  const toCache = new Response(rawBody, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${DEVICES_CACHE_TTL_SECONDS}`,
      ETag: etag
    }
  });
  ctx.waitUntil(cache.put(cacheReq, toCache));
  return snapshot;
}
__name(fetchSupportedDevicesSnapshot, "fetchSupportedDevicesSnapshot");
async function fetchLatestRelease(ctx) {
  const cache = caches.default;
  const cacheReq = new Request(CACHE_KEY_URL);
  const cached = await cache.match(cacheReq);
  if (cached) {
    try {
      return await cached.json();
    } catch {
    }
  }
  let info = null;
  try {
    const res = await fetch(GITHUB_LATEST_API, {
      headers: {
        "User-Agent": "MOUSE-DECK-Web/1.0",
        Accept: "application/vnd.github+json"
      }
    });
    if (res.ok) {
      const data = await res.json();
      const exe = (data.assets ?? []).find((a) => /\.exe$/i.test(a.name));
      if (data.tag_name && exe?.browser_download_url) {
        info = {
          version: data.tag_name,
          tagName: data.tag_name,
          assetName: exe.name,
          size: exe.size,
          sizeBytes: exe.size,
          publishedAt: data.published_at ?? null,
          downloadUrl: "/api/download/latest",
          directAssetUrl: exe.browser_download_url
        };
      }
    }
  } catch {
  }
  if (!info) {
    try {
      const redir = await fetch(GITHUB_RELEASES_FALLBACK, {
        redirect: "manual",
        headers: { "User-Agent": "MOUSE-DECK-Web/1.0" }
      });
      const loc = redir.headers.get("location") ?? "";
      const match = loc.match(/\/releases\/tag\/(v?[^/?#]+)/i);
      if (match?.[1]) {
        const tag = match[1];
        const assetName = `MOUSE-DECK-${tag}-win-x64.exe`;
        const directAssetUrl = `https://github.com/tttdattt/mouse-deck/releases/download/${encodeURIComponent(tag)}/${assetName}`;
        let size = 0;
        try {
          const head = await fetch(directAssetUrl, {
            method: "HEAD",
            headers: { "User-Agent": "MOUSE-DECK-Web/1.0" }
          });
          const len = Number(head.headers.get("content-length") ?? "0");
          if (Number.isFinite(len) && len > 0) size = len;
        } catch {
        }
        info = {
          version: tag,
          tagName: tag,
          assetName,
          size,
          sizeBytes: size,
          publishedAt: null,
          downloadUrl: "/api/download/latest",
          directAssetUrl
        };
      }
    } catch {
    }
  }
  if (!info) return null;
  const toCache = new Response(JSON.stringify(info), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`
    }
  });
  ctx.waitUntil(cache.put(cacheReq, toCache));
  return info;
}
__name(fetchLatestRelease, "fetchLatestRelease");
var SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};
function withSecurityHeaders(res) {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}
__name(withSecurityHeaders, "withSecurityHeaders");
var index_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api/devices") {
      const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
      if (!snapshot) {
        return withSecurityHeaders(
          new Response(JSON.stringify({ error: "Unable to fetch supported devices" }), {
            status: 502,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store"
            }
          })
        );
      }
      const cacheHeaders = {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": DEVICES_CLIENT_CACHE_CONTROL,
        ETag: snapshot.etag,
        Vary: "Accept-Encoding"
      };
      if (etagMatches(request.headers.get("If-None-Match"), snapshot.etag)) {
        return withSecurityHeaders(
          new Response(null, {
            status: 304,
            headers: cacheHeaders
          })
        );
      }
      return withSecurityHeaders(
        new Response(request.method === "HEAD" ? null : snapshot.body, {
          status: 200,
          headers: cacheHeaders
        })
      );
    }
    if (url.pathname === "/api/latest-release") {
      const info = await fetchLatestRelease(ctx);
      if (!info) {
        return withSecurityHeaders(
          new Response(JSON.stringify({ error: "Unable to fetch latest release" }), {
            status: 502,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store"
            }
          })
        );
      }
      const { directAssetUrl: _hidden, ...publicInfo } = info;
      return withSecurityHeaders(
        new Response(JSON.stringify(publicInfo), {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${CACHE_TTL_SECONDS}`
          }
        })
      );
    }
    function parseBrowser(ua) {
      if (/Edg\//i.test(ua)) return "Edge";
      if (/OPR\/|Opera/i.test(ua)) return "Opera";
      if (/Firefox\//i.test(ua)) return "Firefox";
      if (/Brave/i.test(ua)) return "Brave";
      if (/Chrome\//i.test(ua)) return "Chrome";
      if (/Safari\//i.test(ua)) return "Safari";
      return "Other";
    }
    __name(parseBrowser, "parseBrowser");
    function parseOs(ua) {
      if (/Windows NT/i.test(ua)) return "Windows";
      if (/Android/i.test(ua)) return "Android";
      if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
      if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
      if (/Linux/i.test(ua)) return "Linux";
      return "Other";
    }
    __name(parseOs, "parseOs");
    function parseLanguage(request2, url2, referer) {
      const qLang = url2.searchParams.get("lang")?.trim().toLowerCase();
      if (qLang === "ja" || qLang === "jp") return "ja";
      if (qLang === "en") return "en";
      if (/\/jp(\/|$|\?)/i.test(referer)) return "ja";
      if (/\/en(\/|$|\?)/i.test(referer)) return "en";
      const accept = request2.headers.get("accept-language") ?? "";
      const primary = accept.split(",")[0]?.split(";")[0]?.trim().toLowerCase() ?? "";
      if (!primary) return "unknown";
      return primary.split("-")[0]?.slice(0, 12) || "unknown";
    }
    __name(parseLanguage, "parseLanguage");
    function parseRefererHost(referer) {
      if (!referer) return "direct";
      try {
        const host = new URL(referer).hostname.toLowerCase().replace(/^www\./, "");
        if (!host || host === "mouse-deck.dr3ko.workers.dev") return "site";
        return host.slice(0, 80);
      } catch {
        return "direct";
      }
    }
    __name(parseRefererHost, "parseRefererHost");
    async function recordDownloadEvent(env2, request2, url2, info) {
      if (!env2.DB) return;
      try {
        const cf = request2.cf;
        const country = (cf?.country ?? "unknown").slice(0, 16);
        const region = (cf?.region ?? "").slice(0, 64);
        const colo = (cf?.colo ?? "").slice(0, 16);
        const referer = request2.headers.get("referer") ?? "";
        const ua = request2.headers.get("user-agent") ?? "";
        const lang = parseLanguage(request2, url2, referer);
        const refererHost = parseRefererHost(referer);
        const browser = parseBrowser(ua);
        const os = parseOs(ua);
        const version = (info?.version ?? "unknown").slice(0, 32);
        const assetName = (info?.assetName ?? "MOUSE-DECK-latest-win-x64.exe").slice(0, 128);
        await env2.DB.prepare(
          `INSERT INTO downloads (
        received_at, version, asset_name, lang, country, region, colo, referer_host, browser, os
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          (/* @__PURE__ */ new Date()).toISOString(),
          version,
          assetName,
          lang,
          country,
          region,
          colo,
          refererHost,
          browser,
          os
        ).run();
      } catch {
      }
    }
    __name(recordDownloadEvent, "recordDownloadEvent");
    if (url.pathname === "/api/announcements") {
      return withSecurityHeaders(await handleAnnouncementsRequest(env, request, url));
    }
    if (url.pathname === "/api/contact") {
      return withSecurityHeaders(await handleContactRequest(env, request));
    }
    if (url.pathname === "/api/download/latest") {
      const info = await fetchLatestRelease(ctx);
      if (request.method === "GET") {
        ctx.waitUntil(recordDownloadEvent(env, request, url, info));
      }
      const target = info?.directAssetUrl ?? GITHUB_RELEASES_FALLBACK;
      return withSecurityHeaders(
        new Response(null, {
          status: 302,
          headers: {
            Location: target,
            "Cache-Control": "no-store"
          }
        })
      );
    }
    const assetRes = await env.ASSETS.fetch(request);
    const contentType = assetRes.headers.get("content-type") ?? "";
    if ((request.method === "GET" || request.method === "HEAD") && contentType.toLowerCase().includes("text/html")) {
      const rewritten = await rewriteHtmlOgp(assetRes, url, env, ctx, request.method === "HEAD");
      return withSecurityHeaders(rewritten);
    }
    return withSecurityHeaders(assetRes);
  }
};
var KNOWN_OG_BRAND_SLUGS = /* @__PURE__ */ new Set([
  "lamzu",
  "attackshark",
  "wlmouse",
  "endgamegear",
  "atk",
  "vxe",
  "hitscan",
  "aim1",
  "ninjutso",
  "logitechg",
  "razer",
  "pulsar",
  "finalmouse",
  "zowie",
  "gravastar",
  "vaxee",
  "sonyinzone",
  "ajazz",
  "scyrox",
  "steelseries",
  "wallhack",
  "waizowl"
]);
var BRAND_DISPLAY_FALLBACK = {
  lamzu: "LAMZU",
  attackshark: "Attack Shark",
  wlmouse: "WLMOUSE",
  endgamegear: "Endgame Gear",
  atk: "ATK",
  vxe: "VXE",
  hitscan: "HITSCAN",
  aim1: "AIM1",
  ninjutso: "Ninjutso",
  logitechg: "Logitech G",
  razer: "Razer",
  pulsar: "Pulsar",
  finalmouse: "Finalmouse",
  zowie: "ZOWIE",
  gravastar: "GravaStar",
  vaxee: "VAXEE",
  sonyinzone: "SONY INZONE",
  ajazz: "AJAZZ",
  scyrox: "Scyrox",
  steelseries: "SteelSeries",
  wallhack: "WALLHACK",
  waizowl: "Waizowl"
};
function toBrandSlugWorker(brand) {
  if (!brand) return "";
  return brand.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}
__name(toBrandSlugWorker, "toBrandSlugWorker");
function escapeHtmlAttr(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
__name(escapeHtmlAttr, "escapeHtmlAttr");
function replaceMetaContent(html, attrName, key, content) {
  const escaped = escapeHtmlAttr(content);
  const pattern = new RegExp(
    `(<meta\\s+${attrName}="${key}"\\s+content=")([^"]*)(")`,
    "i"
  );
  return html.replace(pattern, `$1${escaped}$3`);
}
__name(replaceMetaContent, "replaceMetaContent");
async function rewriteHtmlOgp(assetRes, url, env, ctx, isHead) {
  const pathname = url.pathname;
  const origin = url.origin;
  const isJa = /^\/jp(\/|$)/i.test(pathname);
  const canonicalUrl = `${origin}${pathname}`;
  let title = "MOUSE DECK";
  let description = isJa ? "\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u5411\u3051\u306E\u8EFD\u91CF Windows \u30C7\u30B9\u30AF\u30C8\u30C3\u30D7\u30CF\u30D6\u3002USB HID \u76F4\u63A5\u901A\u4FE1\u30FB\u30AB\u30B9\u30BF\u30E0\u30AA\u30FC\u30D0\u30FC\u30EC\u30A4\u30FB\u30D0\u30FC\u30C1\u30E3\u30EB BMS \u5BFE\u5FDC\u306E\u5358\u4F53 .exe \u30A2\u30D7\u30EA\u3002" : "Lightweight Windows desktop hub, customizable overlay & Virtual BMS for gaming mice. Direct USB HID, portable single .exe.";
  let ogImage = `${origin}/og/default.png`;
  const finderMatch = /^\/(?:(?:jp|en)\/)?(?:devices\/)?finder\/?$/i.test(pathname);
  const brandMatch = !finderMatch ? pathname.match(/^\/(?:(?:jp|en)\/)?devices\/([a-z0-9-]+)\/?$/i) : null;
  const devicesRootMatch = !finderMatch && !brandMatch && /^\/(?:(?:jp|en)\/)?devices\/?$/i.test(pathname);
  if (finderMatch) {
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const total = snapshot?.summary.total ?? 0;
    title = isJa ? "\u81EA\u5206\u306B\u5408\u3063\u305F\u30E2\u30C7\u30EB\u3092\u63A2\u3059 \u2014 MOUSE DECK" : "Find Your Gaming Mouse \u2014 MOUSE DECK";
    description = isJa ? total > 0 ? `\u6301\u3061\u65B9\u30FB\u624B\u306E\u30B5\u30A4\u30BA\u30FB\u91CD\u3055\u30FB\u5F62\u72B6\u306A\u3069\u306E\u8CEA\u554F\u304B\u3089\u5168${total}\u6A5F\u7A2E\u3088\u308A\u6700\u9069\u306A\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u3092\u8A3A\u65AD\u3057\u3001\u5B9F\u5BF8\uFF083.2 px/mm\uFF09\u306E\u91CD\u306D\u5408\u308F\u305B\u6BD4\u8F03\u3082\u3067\u304D\u307E\u3059\u3002` : "\u6301\u3061\u65B9\u30FB\u624B\u306E\u30B5\u30A4\u30BA\u30FB\u91CD\u3055\u30FB\u5F62\u72B6\u306A\u3069\u306E\u8CEA\u554F\u304B\u3089\u6700\u9069\u306A\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u3092\u8A3A\u65AD\u3057\u3001\u5B9F\u5BF8\uFF083.2 px/mm\uFF09\u306E\u91CD\u306D\u5408\u308F\u305B\u6BD4\u8F03\u3082\u3067\u304D\u307E\u3059\u3002" : total > 0 ? `Find your ideal gaming mouse across ${total} models by grip, hand size, weight, and shape \u2014 with real-size (3.2 px/mm) top-down shape comparison.` : "Find your ideal gaming mouse by grip, hand size, weight, and shape \u2014 with real-size (3.2 px/mm) top-down shape comparison.";
  } else if (brandMatch) {
    const slug = toBrandSlugWorker(brandMatch[1]);
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const matched = snapshot?.summary.brands.get(slug);
    const brandName = matched?.name || BRAND_DISPLAY_FALLBACK[slug] || "";
    if (brandName) {
      const count = matched?.count ?? 0;
      title = isJa ? `${brandName} \u5BFE\u5FDC\u30DE\u30A6\u30B9\u4E00\u89A7 \u2014 MOUSE DECK` : `${brandName} Supported Mice \u2014 MOUSE DECK`;
      description = isJa ? count > 0 ? `MOUSE DECK \u304C\u5BFE\u5FDC\u3059\u308B ${brandName} \u88FD\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u4E00\u89A7\uFF08${count}\u6A5F\u7A2E\uFF09\u3002\u30BB\u30F3\u30B5\u30FC\u30FB\u91CD\u91CF\u30FB\u30B5\u30A4\u30BA\u306A\u3069\u306E\u8A73\u7D30\u30B9\u30DA\u30C3\u30AF\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002` : `MOUSE DECK \u304C\u5BFE\u5FDC\u3059\u308B ${brandName} \u88FD\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u4E00\u89A7\u3002\u30BB\u30F3\u30B5\u30FC\u30FB\u91CD\u91CF\u30FB\u30B5\u30A4\u30BA\u306A\u3069\u306E\u8A73\u7D30\u30B9\u30DA\u30C3\u30AF\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002` : count > 0 ? `Browse ${count} supported ${brandName} gaming mice on MOUSE DECK with full hardware specs, sensor details, and real-size comparisons.` : `Browse supported ${brandName} gaming mice on MOUSE DECK with full hardware specs, sensor details, and real-size comparisons.`;
      if (KNOWN_OG_BRAND_SLUGS.has(slug)) {
        ogImage = `${origin}/og/brand-${slug}.png`;
      }
    }
  } else if (devicesRootMatch) {
    const snapshot = await fetchSupportedDevicesSnapshot(env, ctx);
    const total = snapshot?.summary.total ?? 0;
    title = isJa ? "\u5BFE\u5FDC\u30DE\u30A6\u30B9\u4E00\u89A7 \u2014 MOUSE DECK" : "Supported Mice \u2014 MOUSE DECK";
    description = isJa ? total > 0 ? `MOUSE DECK \u304C\u5BFE\u5FDC\u3059\u308B\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u4E00\u89A7\uFF08\u5168${total}\u6A5F\u7A2E\uFF09\u3002\u30E1\u30FC\u30AB\u30FC\u5225\u30FB\u30BB\u30F3\u30B5\u30FC\u30FB\u91CD\u91CF\u30FB\u5F62\u72B6\u3067\u7D5E\u308A\u8FBC\u307F\u691C\u7D22\u3067\u304D\u307E\u3059\u3002` : "MOUSE DECK \u304C\u5BFE\u5FDC\u3059\u308B\u30B2\u30FC\u30DF\u30F3\u30B0\u30DE\u30A6\u30B9\u4E00\u89A7\u3002\u30E1\u30FC\u30AB\u30FC\u5225\u30FB\u30BB\u30F3\u30B5\u30FC\u30FB\u91CD\u91CF\u30FB\u5F62\u72B6\u3067\u7D5E\u308A\u8FBC\u307F\u691C\u7D22\u3067\u304D\u307E\u3059\u3002" : total > 0 ? `Browse all ${total} supported gaming mice on MOUSE DECK. Filter by brand, sensor, weight, shape, and polling rate.` : "Browse all supported gaming mice on MOUSE DECK. Filter by brand, sensor, weight, shape, and polling rate.";
  }
  let html = await assetRes.text();
  html = html.replace(/<html\s+lang="[^"]*"/i, `<html lang="${isJa ? "ja" : "en"}"`);
  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
  html = replaceMetaContent(html, "name", "description", description);
  html = replaceMetaContent(html, "property", "og:title", title);
  html = replaceMetaContent(html, "property", "og:description", description);
  html = replaceMetaContent(html, "property", "og:image", ogImage);
  html = replaceMetaContent(html, "property", "og:url", canonicalUrl);
  html = replaceMetaContent(html, "name", "twitter:title", title);
  html = replaceMetaContent(html, "name", "twitter:description", description);
  html = replaceMetaContent(html, "name", "twitter:image", ogImage);
  const headers = new Headers(assetRes.headers);
  headers.delete("content-length");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return new Response(isHead ? null : html, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers
  });
}
__name(rewriteHtmlOgp, "rewriteHtmlOgp");
var VALID_ANNOUNCEMENT_CATEGORIES = /* @__PURE__ */ new Set([
  "upcoming_update",
  "upcoming_device",
  "changelog"
]);
var announcementsTableEnsured = false;
async function ensureAnnouncementsTable(db) {
  if (announcementsTableEnsured) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS announcements (
        id TEXT PRIMARY KEY,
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
  ).run();
  await db.prepare(
    `CREATE INDEX IF NOT EXISTS idx_announcements_pub
       ON announcements (published, pinned DESC, published_at DESC)`
  ).run();
  announcementsTableEnsured = true;
}
__name(ensureAnnouncementsTable, "ensureAnnouncementsTable");
async function handleAnnouncementsRequest(env, request, url) {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" }
    });
  }
  if (!env.DB) {
    return new Response(JSON.stringify({ announcements: [] }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60"
      }
    });
  }
  try {
    await ensureAnnouncementsTable(env.DB);
    const rawCat = (url.searchParams.get("category") ?? "").trim();
    const limitParam = Number(url.searchParams.get("limit") ?? 30);
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, Math.trunc(limitParam))) : 30;
    const result = rawCat && VALID_ANNOUNCEMENT_CATEGORIES.has(rawCat) ? await env.DB.prepare(
      `SELECT id, category, title_ja, title_en, body_ja, body_en, link_url, pinned, published_at, updated_at
             FROM announcements
             WHERE published = 1 AND category = ?
             ORDER BY pinned DESC, published_at DESC, updated_at DESC, id DESC
             LIMIT ?`
    ).bind(rawCat, limit).all() : await env.DB.prepare(
      `SELECT id, category, title_ja, title_en, body_ja, body_en, link_url, pinned, published_at, updated_at
             FROM announcements
             WHERE published = 1
             ORDER BY pinned DESC, published_at DESC, updated_at DESC, id DESC
             LIMIT ?`
    ).bind(limit).all();
    const rows = result?.results ?? [];
    const announcements = rows.map((row) => ({
      id: row.id,
      category: row.category,
      titleJa: row.title_ja,
      titleEn: row.title_en,
      bodyJa: row.body_ja,
      bodyEn: row.body_en,
      linkUrl: row.link_url || null,
      pinned: Boolean(row.pinned),
      publishedAt: row.published_at,
      updatedAt: row.updated_at || null
    }));
    return new Response(JSON.stringify({ announcements }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=120"
      }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        announcements: [],
        error: err instanceof Error ? err.message : "Failed to load announcements"
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      }
    );
  }
}
__name(handleAnnouncementsRequest, "handleAnnouncementsRequest");
var CONTACT_CATEGORY_LABELS_JA = {
  bug: "\u4E0D\u5177\u5408\u5831\u544A",
  feature: "\u6A5F\u80FD\u8981\u671B",
  device: "\u5BFE\u5FDC\u30C7\u30D0\u30A4\u30B9\u306E\u8FFD\u52A0\u8981\u671B",
  legal: "\u898F\u7D04\u30FB\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC",
  other: "\u305D\u306E\u4ED6"
};
var CONTACT_CATEGORY_LABELS_EN = {
  bug: "Bug Report",
  feature: "Feature Request",
  device: "Device Support Request",
  legal: "Terms & Privacy",
  other: "Other"
};
function buildContactEmails(params) {
  const isEn = params.lang.startsWith("en");
  const categoryLabel = isEn ? CONTACT_CATEGORY_LABELS_EN[params.category] ?? "Other" : CONTACT_CATEGORY_LABELS_JA[params.category] ?? "\u305D\u306E\u4ED6";
  if (isEn) {
    const adminSubject2 = params.subject ? `[MOUSE DECK] ${categoryLabel}: ${params.subject}` : `[MOUSE DECK] ${categoryLabel}${params.name ? ` \u2014 ${params.name}` : ""}`;
    const adminLines2 = [
      ...params.name ? [`Name: ${params.name}`] : [],
      `Email: ${params.email}`,
      `Category: ${categoryLabel}`,
      ...params.subject ? [`Subject: ${params.subject}`] : [],
      "",
      "Message:",
      params.message
    ];
    if (params.diagnostics) {
      adminLines2.push("", "--- Diagnostics ---", params.diagnostics);
    }
    const greeting = params.name ? `Hi ${params.name},` : "Hi there,";
    const userLines2 = [
      greeting,
      "",
      "Thank you for contacting MOUSE DECK.",
      "We have received your inquiry with the details below.",
      "",
      "We typically review and reply in order within 48 hours.",
      "",
      "----------------------------------------",
      `Category: ${categoryLabel}`,
      ...params.subject ? [`Subject: ${params.subject}`] : [],
      "Message:",
      params.message,
      "----------------------------------------",
      "",
      "* This is an automated confirmation email.",
      "* If you have any additional details to share, you can reply directly to this email.",
      "* If you did not submit this inquiry, please disregard this message.",
      "",
      "--",
      "MOUSE DECK",
      "https://mouse-deck.dr3ko.workers.dev"
    ];
    return {
      adminSubject: adminSubject2,
      adminBody: adminLines2.join("\n"),
      userSubject: "[MOUSE DECK] We have received your inquiry",
      userBody: userLines2.join("\n")
    };
  }
  const adminSubject = params.subject ? `[MOUSE DECK] ${categoryLabel}\uFF1A${params.subject}` : `[MOUSE DECK] ${categoryLabel}${params.name ? `\uFF08${params.name}\uFF09` : ""}`;
  const adminLines = [
    ...params.name ? [`\u304A\u540D\u524D\uFF1A${params.name}`] : [],
    `\u30E1\u30FC\u30EB\u30A2\u30C9\u30EC\u30B9\uFF1A${params.email}`,
    `\u30AB\u30C6\u30B4\u30EA\uFF1A${categoryLabel}`,
    ...params.subject ? [`\u4EF6\u540D\uFF1A${params.subject}`] : [],
    "",
    "\u304A\u554F\u3044\u5408\u308F\u305B\u5185\u5BB9\uFF1A",
    params.message
  ];
  if (params.diagnostics) {
    adminLines.push("", "--- \u8A3A\u65AD\u60C5\u5831 ---", params.diagnostics);
  }
  const userLines = [
    ...params.name ? [`${params.name} \u69D8`, ""] : [],
    "MOUSE DECK \u3078\u304A\u554F\u3044\u5408\u308F\u305B\u3044\u305F\u3060\u304D\u3042\u308A\u304C\u3068\u3046\u3054\u3056\u3044\u307E\u3059\u3002",
    "\u4EE5\u4E0B\u306E\u5185\u5BB9\u3067\u304A\u554F\u3044\u5408\u308F\u305B\u3092\u53D7\u3051\u4ED8\u3051\u307E\u3057\u305F\u3002",
    "",
    "\u5185\u5BB9\u3092\u78BA\u8A8D\u306E\u3046\u3048\u3001\u901A\u5E3848\u6642\u9593\u4EE5\u5185\u306B\u9806\u6B21\u3054\u8FD4\u4FE1\u3044\u305F\u3057\u307E\u3059\u3002",
    "\u4ECA\u3057\u3070\u3089\u304F\u304A\u5F85\u3061\u304F\u3060\u3055\u3044\u307E\u3059\u3088\u3046\u304A\u9858\u3044\u3044\u305F\u3057\u307E\u3059\u3002",
    "",
    "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
    `\u30AB\u30C6\u30B4\u30EA\uFF1A${categoryLabel}`,
    ...params.subject ? [`\u4EF6\u540D\uFF1A${params.subject}`] : [],
    "\u304A\u554F\u3044\u5408\u308F\u305B\u5185\u5BB9\uFF1A",
    params.message,
    "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
    "",
    "\u203B \u3053\u306E\u30E1\u30FC\u30EB\u306F\u81EA\u52D5\u9001\u4FE1\u3055\u308C\u3066\u3044\u307E\u3059\u3002",
    "\u203B \u8FFD\u52A0\u3067\u304A\u4F1D\u3048\u3057\u305F\u3044\u3053\u3068\u304C\u3042\u308B\u5834\u5408\u306F\u3001\u3053\u306E\u307E\u307E\u3054\u8FD4\u4FE1\u3044\u305F\u3060\u3051\u307E\u3059\u3002",
    "\u203B \u304A\u5FC3\u5F53\u305F\u308A\u306E\u306A\u3044\u5834\u5408\u306F\u3001\u304A\u624B\u6570\u3067\u3059\u304C\u672C\u30E1\u30FC\u30EB\u3092\u7834\u68C4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    "",
    "--",
    "MOUSE DECK",
    "https://mouse-deck.dr3ko.workers.dev"
  ];
  return {
    adminSubject,
    adminBody: adminLines.join("\n"),
    userSubject: "[MOUSE DECK] \u304A\u554F\u3044\u5408\u308F\u305B\u3092\u53D7\u3051\u4ED8\u3051\u307E\u3057\u305F",
    userBody: userLines.join("\n")
  };
}
__name(buildContactEmails, "buildContactEmails");
async function sha256ShortHex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(sha256ShortHex, "sha256ShortHex");
var CONTACT_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
function jsonError(status, code, message) {
  return new Response(JSON.stringify({ ok: false, code, error: message }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CONTACT_CORS_HEADERS
    }
  });
}
__name(jsonError, "jsonError");
async function handleContactRequest(env, request) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        Allow: "POST, OPTIONS",
        "Cache-Control": "no-store",
        ...CONTACT_CORS_HEADERS
      }
    });
  }
  if (request.method !== "POST") {
    return jsonError(405, "method_not_allowed", "Method not allowed");
  }
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 24e3) {
      return jsonError(413, "payload_too_large", "Message payload is too large.");
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError(400, "invalid_json", "Invalid request body.");
    }
    body = parsed;
  } catch {
    return jsonError(400, "invalid_json", "Invalid JSON body.");
  }
  const honeypot = typeof body.website === "string" ? body.website.trim() : "";
  if (honeypot.length > 0) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...CONTACT_CORS_HEADERS
      }
    });
  }
  const name = (typeof body.name === "string" ? body.name : "").trim().slice(0, 100);
  const email = (typeof body.email === "string" ? body.email : "").trim().slice(0, 200);
  const subject = (typeof body.subject === "string" ? body.subject : "").trim().slice(0, 300);
  const categoryRaw = (typeof body.category === "string" ? body.category : "other").trim().toLowerCase().slice(0, 40);
  const category = CONTACT_CATEGORY_LABELS_JA[categoryRaw] ? categoryRaw : "other";
  const message = (typeof body.message === "string" ? body.message : "").trim();
  const diagnostics = (typeof body.diagnostics === "string" ? body.diagnostics : "").trim().slice(0, 8e3);
  const source = body.source === "app" ? "app" : "web";
  const lang = (typeof body.lang === "string" ? body.lang : "ja").trim().toLowerCase().slice(0, 10) || "ja";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError(400, "invalid_email", "Please enter a valid email address.");
  }
  if (message.length < 5) {
    return jsonError(400, "message_too_short", "Please enter at least 5 characters.");
  }
  if (message.length > 5e3) {
    return jsonError(400, "message_too_long", "Message must be 5000 characters or fewer.");
  }
  const cf = request.cf;
  const country = (cf?.country ?? "unknown").slice(0, 16);
  const clientIp = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipHash = await sha256ShortHex(`mouse-deck-contact:${clientIp}`);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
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
      const tenMinAgoIso = new Date(Date.now() - 10 * 60 * 1e3).toISOString();
      const rateRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM contact_messages WHERE ip_hash = ? AND received_at >= ?`
      ).bind(ipHash, tenMinAgoIso).first();
      if (typeof rateRow?.cnt === "number" && rateRow.cnt >= 5) {
        return jsonError(
          429,
          "rate_limited",
          "Too many submissions. Please wait a few minutes and try again."
        );
      }
    } catch {
    }
  }
  const emails = buildContactEmails({
    lang,
    category,
    name,
    email,
    subject,
    message,
    diagnostics
  });
  let deliveredEmail = false;
  const gasUrl = env.CONTACT_GAS_URL?.trim();
  const gasSecret = env.CONTACT_GAS_SECRET?.trim();
  const accessKey = env.WEB3FORMS_ACCESS_KEY?.trim();
  const hasEmailProvider = Boolean(gasUrl && gasSecret || accessKey);
  if (gasUrl && gasSecret) {
    try {
      const res = await fetch(gasUrl, {
        method: "POST",
        redirect: "follow",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          secret: gasSecret,
          adminSubject: emails.adminSubject,
          adminBody: emails.adminBody,
          replyTo: email,
          userEmail: email,
          userSubject: emails.userSubject,
          userBody: emails.userBody
        })
      });
      if (res.ok) {
        const text = await res.text();
        try {
          const data = JSON.parse(text);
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
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          access_key: accessKey,
          from_name: "MOUSE DECK",
          subject: emails.adminSubject,
          name: name || "Anonymous",
          email,
          replyto: email,
          message: emails.adminBody
        })
      });
      if (res.ok) {
        const data = await res.json();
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
        ...subject ? [`[Subject] ${subject}`] : [],
        message,
        ...diagnostics ? ["", "[Diagnostics]", diagnostics] : []
      ].join("\n");
      await env.DB.prepare(
        `INSERT INTO contact_messages (
          received_at, ip_hash, name, email, category, message, lang, country, delivered_email
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        nowIso,
        ipHash,
        name || "Anonymous",
        email,
        category,
        storedMessage,
        `${lang}:${source}`,
        country,
        deliveredEmail ? 1 : 0
      ).run();
      savedToDb = true;
    } catch {
      savedToDb = false;
    }
  }
  if (hasEmailProvider && !deliveredEmail) {
    return jsonError(
      502,
      "delivery_failed",
      "Failed to send email notification. Please try again or email mousedeck.app@gmail.com directly."
    );
  }
  if (!hasEmailProvider && !savedToDb) {
    return jsonError(500, "storage_unavailable", "Contact service is temporarily unavailable.");
  }
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CONTACT_CORS_HEADERS
    }
  });
}
__name(handleContactRequest, "handleContactRequest");
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
