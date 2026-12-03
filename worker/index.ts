interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface CloudflareCacheStorage {
  default: Cache;
}

interface Env {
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
const CACHE_KEY_URL = 'https://mouse-deck.internal/cache/latest-release-v1';
const CACHE_TTL_SECONDS = 300;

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

  const res = await fetch(GITHUB_LATEST_API, {
    headers: {
      'User-Agent': 'MOUSE-DECK-Web/1.0',
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) return null;

  const data = (await res.json()) as GitHubRelease;
  const exe = (data.assets ?? []).find((a) => /\.exe$/i.test(a.name));
  if (!data.tag_name || !exe?.browser_download_url) return null;

  const info: LatestReleaseInfo = {
    version: data.tag_name,
    tagName: data.tag_name,
    assetName: exe.name,
    size: exe.size,
    sizeBytes: exe.size,
    publishedAt: data.published_at ?? null,
    downloadUrl: '/api/download/latest',
    directAssetUrl: exe.browser_download_url,
  };

  const toCache = new Response(JSON.stringify(info), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
    },
  });
  ctx.waitUntil(cache.put(cacheReq, toCache));
  return info;
}

export default {
  async fetch(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/latest-release') {
      const info = await fetchLatestRelease(ctx);
      if (!info) {
        return new Response(JSON.stringify({ error: 'Unable to fetch latest release' }), {
          status: 502,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        });
      }
      const { directAssetUrl: _hidden, ...publicInfo } = info;
      return new Response(JSON.stringify(publicInfo), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}`,
        },
      });
    }

    if (url.pathname === '/api/download/latest') {
      const info = await fetchLatestRelease(ctx);
      const target = info?.directAssetUrl ?? GITHUB_RELEASES_FALLBACK;
      return new Response(null, {
        status: 302,
        headers: {
          Location: target,
          'Cache-Control': 'no-store',
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
