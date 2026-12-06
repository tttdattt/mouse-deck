export type ReleaseNoteLang = 'ja' | 'en';

export const LAST_SEEN_VERSION_STORAGE_KEY = 'mouse-deck-last-seen-version';

interface ParsedSection {
  heading: string;
  body: string;
}

function parseMarkdownSections(raw: string): ParsedSection[] {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const sections: ParsedSection[] = [];
  let currentHeading = '';
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body.length > 0) {
      sections.push({ heading: currentHeading, body });
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{2,3}\s+(.+?)\s*$/);
    if (headingMatch) {
      flush();
      currentHeading = headingMatch[1].trim();
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      continue;
    }
    buffer.push(line);
  }
  flush();
  return sections;
}

function cleanMarkdownForDisplay(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const trimmed = line.trimEnd();
      if (!trimmed) return '';
      return trimmed
        .replace(/^\s*[-*]\s+/, '• ')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1');
    })
    .filter((line, idx, arr) => !(line === '' && (idx === 0 || arr[idx - 1] === '')))
    .join('\n')
    .trim();
}

function truncateText(text: string, maxChars: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, maxChars).join('').trimEnd()}...`;
}

/**
 * Extract the Japanese or English section from a bilingual GitHub Release body.
 * Falls back cleanly to the full release body if bilingual headings are absent.
 */
export function extractLocalizedReleaseNotes(
  raw: string | null | undefined,
  lang: ReleaseNoteLang,
  maxChars = 900,
): string {
  if (!raw || !raw.trim()) return '';

  const sections = parseMarkdownSections(raw);
  const jaRegex = /(日本語|主な変更点|変更点|アップデート内容|新機能)/i;
  const enRegex = /(highlights|what's new|english|changes|release notes)/i;
  const ignoreRegex = /^(download|ダウンロード|checksum|sha-?256)/i;

  const usable = sections.filter((s) => !ignoreRegex.test(s.heading));
  const preferred =
    lang === 'ja'
      ? usable.find((s) => jaRegex.test(s.heading))
      : usable.find((s) => enRegex.test(s.heading));

  const fallback =
    preferred ??
    (lang === 'ja'
      ? usable.find((s) => enRegex.test(s.heading))
      : usable.find((s) => jaRegex.test(s.heading))) ??
    usable[0];

  const source = fallback ? fallback.body : raw;
  return truncateText(cleanMarkdownForDisplay(source), maxChars);
}

export interface PostUpdateTransition {
  previousVersion: string;
  currentVersion: string;
}

function normalizeVer(v: string): string {
  return v.trim().replace(/^v/i, '');
}

export interface PostUpdateTransitionOptions {
  /**
   * When true, a missing storage key (e.g. upgrading from an older version before
   * LAST_SEEN_VERSION_STORAGE_KEY existed) is treated as an update with unknown previousVersion.
   */
  treatMissingAsLegacyUpdate?: boolean;
}

/**
 * Detect whether the app was just updated from a previous version.
 * - First-ever launch (treatMissingAsLegacyUpdate=false): records `currentVersion` and returns `null`.
 * - Legacy upgrade (treatMissingAsLegacyUpdate=true & missing key): returns `{ previousVersion: '', currentVersion }`.
 * - Same version: returns `null`.
 * - Different version: returns `{ previousVersion, currentVersion }`.
 */
export function detectPostUpdateTransition(
  currentVersion: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
  options?: PostUpdateTransitionOptions,
): PostUpdateTransition | null {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return null;

  const curr = normalizeVer(currentVersion);
  if (!curr) return null;

  try {
    const prevRaw = store.getItem(LAST_SEEN_VERSION_STORAGE_KEY);
    if (!prevRaw) {
      if (options?.treatMissingAsLegacyUpdate) {
        return {
          previousVersion: '',
          currentVersion: curr,
        };
      }
      store.setItem(LAST_SEEN_VERSION_STORAGE_KEY, curr);
      return null;
    }
    const prev = normalizeVer(prevRaw);
    if (!prev || prev === curr) {
      return null;
    }
    return {
      previousVersion: prev,
      currentVersion: curr,
    };
  } catch {
    return null;
  }
}

export function markUpdateNoticeSeen(
  currentVersion: string,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  const curr = normalizeVer(currentVersion);
  if (!curr) return;
  try {
    store.setItem(LAST_SEEN_VERSION_STORAGE_KEY, curr);
  } catch {
    // ignore storage errors
  }
}
