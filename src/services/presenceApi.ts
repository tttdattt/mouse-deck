import { useEffect, useState } from 'react';
import { isTauriRuntime } from './mouseApi';

export interface PresenceCounts {
  onlineCount: number | null;
  offlineCount: number | null;
}

const PRESENCE_POLL_INTERVAL_MS = 15_000;
const REMOTE_PRESENCE_URL = 'https://mouse-deck.dr3ko.workers.dev/api/presence';

async function fetchPresenceCounts(): Promise<PresenceCounts> {
  const url = isTauriRuntime() ? REMOTE_PRESENCE_URL : '/api/presence';
  try {
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return { onlineCount: null, offlineCount: null };
    const data = (await res.json()) as {
      onlineCount?: unknown;
      offlineCount?: unknown;
    };
    const onlineCount =
      typeof data.onlineCount === 'number' && Number.isFinite(data.onlineCount)
        ? Math.max(0, Math.round(data.onlineCount))
        : null;
    const offlineCount =
      typeof data.offlineCount === 'number' && Number.isFinite(data.offlineCount)
        ? Math.max(0, Math.round(data.offlineCount))
        : null;
    return { onlineCount, offlineCount };
  } catch {
    return { onlineCount: null, offlineCount: null };
  }
}

/**
 * Polls anonymous online/offline presence counts from `/api/presence`.
 * Fails silently to `{ onlineCount: null, offlineCount: null }` when offline or unreachable.
 */
export function usePresenceCounts(): PresenceCounts {
  const [counts, setCounts] = useState<PresenceCounts>({
    onlineCount: null,
    offlineCount: null,
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      const next = await fetchPresenceCounts();
      if (active) setCounts(next);
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, PRESENCE_POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return counts;
}
