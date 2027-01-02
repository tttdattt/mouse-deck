import { invoke } from '@tauri-apps/api/core';
import {
  AccountPreferences,
  AccountSessionDevice,
  AccountSyncedCollectionItem,
  AccountUser,
  AuthProviderId,
  CloudSyncedAppSettingsPayload,
  CreateTicketPayload,
  DailyTicketQuota,
  LoginIdentifierLookupResult,
  OAuthSignInResult,
  PersonalNotification,
  SecurityActivityItem,
  SupportTicket,
  TicketAttachment,
  TicketCategory,
  TicketStatus,
  UserIdCheckResult,
} from '../types/accountTicket';
import { isTauriRuntime } from './mouseApi';

const SESSION_KEY = 'mouse_deck_account_session_v2';
const TOKEN_KEY = 'mouse_deck_account_token_v1';
const TRUSTED_TOKEN_KEY = 'mouse_deck_trusted_device_token_v1';
const SYNCED_COLLECTION_KEY = 'mouse_deck_synced_collection_v1';
const SYNCED_APP_SETTINGS_KEY = 'mouse_deck_synced_app_settings_v1';
export const EXPORT_PRESETS_STORAGE_KEY = 'mouse_deck_export_presets_v1';
const TICKETS_KEY = 'mouse_deck_support_tickets_v1';
const NOTIFS_KEY = 'mouse_deck_personal_notifs_v1';
const SESSIONS_KEY = 'mouse_deck_account_sessions_v1';
const SEC_HISTORY_KEY = 'mouse_deck_security_history_v1';
const SECURITY_CACHE_TTL_MS = 30_000;

let sessionsMemCache: AccountSessionDevice[] | null = null;
let sessionsCacheAt = 0;
let sessionsInFlight: Promise<AccountSessionDevice[]> | null = null;
let historyMemCache: SecurityActivityItem[] | null = null;
let historyCacheAt = 0;
let historyInFlight: Promise<SecurityActivityItem[]> | null = null;

function clearSecurityCaches(): void {
  sessionsMemCache = null;
  sessionsCacheAt = 0;
  sessionsInFlight = null;
  historyMemCache = null;
  historyCacheAt = 0;
  historyInFlight = null;
  try {
    window.localStorage.removeItem(SESSIONS_KEY);
    window.localStorage.removeItem(SEC_HISTORY_KEY);
  } catch {
    // ignore
  }
}

function writeSessionsCache(list: AccountSessionDevice[]): void {
  sessionsMemCache = list;
  sessionsCacheAt = Date.now();
  writeJson(SESSIONS_KEY, list);
}

function writeHistoryCache(list: SecurityActivityItem[]): void {
  historyMemCache = list;
  historyCacheAt = Date.now();
  writeJson(SEC_HISTORY_KEY, list);
}

function readSessionsCache(): AccountSessionDevice[] | null {
  if (sessionsMemCache) return sessionsMemCache;
  try {
    const raw = window.localStorage.getItem(SESSIONS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      sessionsMemCache = parsed as AccountSessionDevice[];
      return sessionsMemCache;
    }
  } catch {
    // ignore
  }
  return null;
}

function readHistoryCache(): SecurityActivityItem[] | null {
  if (historyMemCache) return historyMemCache;
  try {
    const raw = window.localStorage.getItem(SEC_HISTORY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      historyMemCache = parsed as SecurityActivityItem[];
      return historyMemCache;
    }
  } catch {
    // ignore
  }
  return null;
}

function fetchSessionsRemote(): Promise<AccountSessionDevice[]> {
  if (sessionsInFlight) return sessionsInFlight;
  sessionsInFlight = remoteJson<{ sessions: AccountSessionDevice[] }>('/api/auth/sessions')
    .then((res) => {
      if (res.ok && Array.isArray(res.data.sessions)) {
        writeSessionsCache(res.data.sessions);
        return res.data.sessions;
      }
      return readSessionsCache() ?? [];
    })
    .finally(() => {
      sessionsInFlight = null;
    });
  return sessionsInFlight;
}

function fetchHistoryRemote(): Promise<SecurityActivityItem[]> {
  if (historyInFlight) return historyInFlight;
  historyInFlight = remoteJson<{ items: SecurityActivityItem[] }>('/api/auth/security-history')
    .then((res) => {
      if (res.ok && Array.isArray(res.data.items)) {
        writeHistoryCache(res.data.items);
        return res.data.items;
      }
      return readHistoryCache() ?? [];
    })
    .finally(() => {
      historyInFlight = null;
    });
  return historyInFlight;
}

export const CLOUD_SAFE_SETTING_KEYS = [
  'lowBatteryNotify',
  'lowBatteryThreshold',
  'fullBatteryNotify',
  'trayResidentMode',
  'taskbarShowBattery',
  'taskbarShowDpi',
  'taskbarShowPolling',
  'taskbarClickThrough',
  'osdEnabled',
  'autoStart',
  'autoStartMode',
  'chargeTargetEnabled',
  'chargeTargetPct',
  'updateNotify',
  'updateNotifyEnabled',
  'supportDesktopNotify',
  'telemetryOptIn',
  'language',
  'startupBehavior',
  'collectionGrayOffline',
  'collectionHideOffline',
  'collectionGalleryMode',
  'overlay',
] as const;

export function buildCloudSafeAppSettings(
  raw: object | null | undefined
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const rec = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of CLOUD_SAFE_SETTING_KEYS) {
    if (Object.prototype.hasOwnProperty.call(rec, key) && rec[key] !== undefined) {
      out[key] = rec[key];
    }
  }
  return out;
}

let suppressPresetHook = false;
let presetStorageHookInstalled = false;

function ensureExportPresetStorageHook(): void {
  if (
    presetStorageHookInstalled ||
    typeof window === 'undefined' ||
    typeof Storage === 'undefined' ||
    !Storage.prototype?.setItem
  ) {
    return;
  }
  presetStorageHookInstalled = true;
  const origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function patchedSetItem(this: Storage, key: string, value: string): void {
    origSetItem.call(this, key, value);
    if (this === window.localStorage && key === EXPORT_PRESETS_STORAGE_KEY && !suppressPresetHook) {
      window.dispatchEvent(new CustomEvent('md-export-presets-changed'));
      window.dispatchEvent(new CustomEvent('md-export-presets-local-updated'));
    }
  };
}

ensureExportPresetStorageHook();

export function readLocalExportPresets(): unknown[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(EXPORT_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalExportPresetsFromCloud(presets: unknown[]): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(presets);
  let prev: string | null = null;
  try {
    suppressPresetHook = true;
    prev = window.localStorage.getItem(EXPORT_PRESETS_STORAGE_KEY);
    window.localStorage.setItem(EXPORT_PRESETS_STORAGE_KEY, serialized);
  } catch {
    // ignore storage errors
  } finally {
    suppressPresetHook = false;
  }
  window.dispatchEvent(new CustomEvent('md-export-presets-synced'));
  window.dispatchEvent(new CustomEvent('md-export-presets-changed'));
  try {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: EXPORT_PRESETS_STORAGE_KEY,
        oldValue: prev,
        newValue: serialized,
        storageArea: window.localStorage,
      })
    );
  } catch {
    // Ignore environments where StorageEvent construction is restricted
  }
}

const DAILY_TICKET_LIMIT = 5;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const USER_ID_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const RECENT_AUTH_WINDOW_MS = 15 * 60 * 1000;
export const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PROD_ACCOUNT_API_BASE = 'https://mouse-deck.dr3ko.workers.dev';

function resolveApiBase(): string {
  const envBase =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ACCOUNT_API_BASE
      : undefined;
  if (envBase && envBase.trim()) return envBase.trim().replace(/\/$/, '');
  if (isTauriRuntime()) return PROD_ACCOUNT_API_BASE;
  return '';
}

function isDemoRoute(): boolean {
  if (isTauriRuntime() || typeof window === 'undefined') return false;
  return /\/demo(\/|$)/.test(window.location.pathname);
}

function getStoredToken(key = TOKEN_KEY): string | null {
  try {
    const val = window.localStorage.getItem(key);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

async function setStoredToken(token: string | null): Promise<void> {
  try {
    if (token && token.trim()) window.localStorage.setItem(TOKEN_KEY, token.trim());
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
  if (isTauriRuntime()) {
    try {
      await invoke('set_account_session_token', { token: token ? token.trim() : null });
    } catch {
      // ignore
    }
  }
}

function setTrustedToken(token: string | null | undefined) {
  try {
    if (token && token.trim()) window.localStorage.setItem(TRUSTED_TOKEN_KEY, token.trim());
  } catch {
    // ignore
  }
}

async function readLocalAnonId(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    const id = await invoke<string>('get_anon_id');
    return id?.trim() || null;
  } catch {
    return null;
  }
}

type RemoteResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error?: string; data?: Record<string, unknown> };

async function remoteJson<T>(path: string, init?: RequestInit): Promise<RemoteResult<T>> {
  const base = resolveApiBase();
  const token = getStoredToken(TOKEN_KEY);
  const trusted = getStoredToken(TRUSTED_TOKEN_KEY);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...(isTauriRuntime() ? { 'X-MD-Client': 'app' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(trusted ? { 'X-MD-Trusted-Device': trusted } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  try {
    const res = await fetch(`${base}${path}`, {
      credentials: 'include',
      ...init,
      headers,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
      return {
        ok: false,
        status: res.status,
        error: obj && 'error' in obj ? String(obj.error ?? '') : undefined,
        data: obj,
      };
    }
    return { ok: true, status: res.status, data: (parsed ?? {}) as T };
  } catch {
    return { ok: false, status: 0, error: 'network_error' };
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function randomHex(len: number): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function randomAlnumUpper(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

export function formatPasswordUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
  } catch {
    return iso;
  }
}

export function getPasswordCooldownHoursRemaining(
  user: AccountUser | null,
  nowMs = Date.now()
): number {
  if (!user?.passwordLastChangedAt) return 0;
  const elapsed = nowMs - new Date(user.passwordLastChangedAt).getTime();
  if (elapsed >= PASSWORD_COOLDOWN_MS) return 0;
  return Math.max(1, Math.ceil((PASSWORD_COOLDOWN_MS - elapsed) / (60 * 60 * 1000)));
}

export function getDeletionDaysRemaining(
  user: AccountUser | null,
  nowMs = Date.now()
): number {
  if (!user?.deletion?.pendingDeletion || !user.deletion.scheduledPurgeAt) return 0;
  const remainMs = new Date(user.deletion.scheduledPurgeAt).getTime() - nowMs;
  if (remainMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainMs / (24 * 60 * 60 * 1000)));
}

export function isRecentAuthValid(
  user: AccountUser | null,
  nowMs = Date.now()
): boolean {
  if (!user?.lastAuthenticatedAt) return false;
  return nowMs - new Date(user.lastAuthenticatedAt).getTime() < RECENT_AUTH_WINDOW_MS;
}

export function getTicketCategoryPrefix(category: TicketCategory): string {
  switch (category) {
    case 'bug': return 'BUG';
    case 'device': return 'DEV';
    case 'feature': return 'REQ';
    case 'account': return 'ACC';
    case 'legal': return 'LGL';
    case 'admin': return 'ADM';
    default: return 'SUP';
  }
}

export function generateTicketId(category: TicketCategory, now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `MD-${getTicketCategoryPrefix(category)}-${yyyy}${mm}-${randomAlnumUpper(6)}`;
}

export function computeEffectiveTicketStatus(ticket: SupportTicket, nowMs = Date.now()): TicketStatus {
  if (ticket.status === 'open') return 'open';
  if (ticket.adminLocked || ticket.status === 'resolved_final') return 'resolved_final';
  if (!ticket.resolvedAt) return 'resolved_final';
  const elapsed = nowMs - new Date(ticket.resolvedAt).getTime();
  return elapsed <= REOPEN_WINDOW_MS ? 'resolved_reopenable' : 'resolved_final';
}

export function getReopenDaysRemaining(ticket: SupportTicket, nowMs = Date.now()): number {
  if (computeEffectiveTicketStatus(ticket, nowMs) !== 'resolved_reopenable' || !ticket.resolvedAt) return 0;
  const remainMs = REOPEN_WINDOW_MS - (nowMs - new Date(ticket.resolvedAt).getTime());
  return Math.max(1, Math.ceil(remainMs / (24 * 60 * 60 * 1000)));
}

export function getUserDisplayLabel(user: AccountUser | null): string {
  if (!user) return '';
  return user.displayName.trim() || user.userId;
}

export function getUserIdCooldownDaysRemaining(user: AccountUser | null, nowMs = Date.now()): number {
  if (!user?.userIdLastChangedAt) return 0;
  const elapsed = nowMs - new Date(user.userIdLastChangedAt).getTime();
  if (elapsed >= USER_ID_COOLDOWN_MS) return 0;
  return Math.max(1, Math.ceil((USER_ID_COOLDOWN_MS - elapsed) / (24 * 60 * 60 * 1000)));
}

export function getLinkedNotificationEmailChoices(user: AccountUser): string[] {
  const set = new Set<string>();
  if (user.email) set.add(user.email.toLowerCase());
  const pe = user.providerEmails ?? {};
  for (const val of Object.values(pe)) {
    if (val && SIMPLE_EMAIL_REGEX.test(val)) set.add(val.toLowerCase());
  }
  return Array.from(set);
}

function getOrCreateCachedSession(): AccountUser | null {
  return readJson<AccountUser | null>(SESSION_KEY, null);
}

async function runOAuthFlow(
  provider: Exclude<AuthProviderId, 'email'>,
  mode: 'login' | 'link',
  options?: { signal?: AbortSignal; confirmMerge?: boolean }
): Promise<OAuthSignInResult | { status: 'error'; error: string }> {
  const base = resolveApiBase() || (typeof window !== 'undefined' ? window.location.origin : PROD_ACCOUNT_API_BASE);
  const pollId = `poll_${randomHex(16)}`;
  const anonId = await readLocalAnonId();
  const token = getStoredToken(TOKEN_KEY);
  const params = new URLSearchParams({
    client: isTauriRuntime() ? 'app' : 'web',
    mode,
    pollId,
  });
  if (anonId) params.set('anonId', anonId);
  if (options?.confirmMerge) params.set('confirmMerge', '1');
  if (mode === 'link' && token) params.set('token', token);

  const startUrl = `${base}/api/auth/oauth/${provider}/start?${params.toString()}`;
  if (isTauriRuntime()) {
    try {
      await invoke('open_external_url', { url: startUrl });
    } catch (err) {
      return { status: 'error', error: String(err || 'browser_open_failed') };
    }
  } else if (typeof window !== 'undefined') {
    window.open(startUrl, 'md_oauth', 'width=520,height=680,menubar=no,toolbar=no,status=no');
  }

  const deadline = Date.now() + 2 * 60 * 1000;
  while (Date.now() < deadline) {
    if (options?.signal?.aborted) return { status: 'cancelled' };
    await new Promise<void>((resolve) => {
      const t = window.setTimeout(resolve, 1500);
      options?.signal?.addEventListener(
        'abort',
        () => {
          window.clearTimeout(t);
          resolve();
        },
        { once: true }
      );
    });
    if (options?.signal?.aborted) return { status: 'cancelled' };

    const poll = await remoteJson<{
      status: string;
      sessionToken?: string;
      user?: AccountUser;
      needsOnboarding?: boolean;
      daysRemaining?: number;
      provider?: Exclude<AuthProviderId, 'email'>;
      email?: string;
      existingUserId?: string;
      error?: string;
    }>(`/api/auth/oauth/poll?pollId=${encodeURIComponent(pollId)}`);
    if (!poll.ok) continue;

    if (poll.data.status === 'merge_required' && poll.data.email && poll.data.provider) {
      return {
        status: 'merge_required',
        provider: poll.data.provider,
        email: poll.data.email,
        existingUserId: poll.data.existingUserId ?? '',
      };
    }
    if (poll.data.status === 'pending_deletion' && poll.data.user) {
      if (poll.data.sessionToken) await setStoredToken(poll.data.sessionToken);
      writeJson(SESSION_KEY, poll.data.user);
      return { status: 'pending_deletion', user: poll.data.user, daysRemaining: poll.data.daysRemaining ?? 7 };
    }
    if (poll.data.status === 'complete' && poll.data.user) {
      if (poll.data.sessionToken) await setStoredToken(poll.data.sessionToken);
      writeJson(SESSION_KEY, poll.data.user);
      return { status: 'authenticated', user: poll.data.user, needsOnboarding: Boolean(poll.data.needsOnboarding) };
    }
    if (poll.data.status === 'error') {
      return { status: 'error', error: poll.data.error || 'oauth_failed' };
    }
  }
  return { status: 'cancelled' };
}

export const accountTicketApi = {
  async getSession(): Promise<AccountUser | null> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ user: AccountUser | null }>('/api/auth/session');
      if (res.ok) {
        if (res.data.user) {
          writeJson(SESSION_KEY, res.data.user);
          const tok = getStoredToken(TOKEN_KEY);
          if (tok && isTauriRuntime()) void invoke('set_account_session_token', { token: tok }).catch(() => {});
        } else {
          try { window.localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
          clearSecurityCaches();
        }
        return res.data.user;
      }
      if (res.status !== 0 && res.status !== 404) return null;
    }
    return getOrCreateCachedSession();
  },

  async lookupLoginIdentifier(identifier: string): Promise<LoginIdentifierLookupResult> {
    const clean = identifier.trim();
    const res = await remoteJson<LoginIdentifierLookupResult>('/api/auth/lookup-identifier', {
      method: 'POST',
      body: JSON.stringify({ identifier: clean }),
    });
    if (res.ok) return res.data;
    return {
      exists: false,
      identifierKind: clean.includes('@') ? 'email' : 'userId',
      linkedProviders: [],
      hasEmailLinked: false,
      hasPassword: false,
      twoFactorEnabled: false,
      passwordlessLoginEnabled: false,
    };
  },

  async sendEmailCode(email: string, purpose = 'login'): Promise<{ ok: boolean; demoCode?: string; error?: string }> {
    const clean = email.trim().toLowerCase();
    if (!clean) return { ok: false, error: 'invalid_email' };
    const res = await remoteJson<{ ok: boolean; error?: string }>('/api/auth/email/send-code', {
      method: 'POST',
      body: JSON.stringify({ email: clean, purpose }),
    });
    if (res.ok && res.data.ok) return { ok: true };
    return { ok: false, error: (!res.ok ? res.error : res.data.error) || 'send_failed' };
  },

  async verifyCodeOnly(email: string, code: string): Promise<{ ok: boolean; error?: string }> {
    const res = await remoteJson<{ ok: boolean; error?: string }>('/api/auth/email/verify-code-only', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
    });
    if (res.ok && res.data.ok) return { ok: true };
    return { ok: false, error: (!res.ok ? res.error : res.data.error) || 'invalid_code' };
  },

  async registerWithEmail(payload: {
    email: string;
    code: string;
    password: string;
  }): Promise<{ user?: AccountUser; error?: string; lockedMinutesRemaining?: number }> {
    const anonId = await readLocalAnonId();
    const res = await remoteJson<{ user: AccountUser; sessionToken?: string }>('/api/auth/register-email', {
      method: 'POST',
      body: JSON.stringify({ ...payload, anonId }),
    });
    if (res.ok && res.data.user) {
      if (res.data.sessionToken) await setStoredToken(res.data.sessionToken);
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return {
      error: (!res.ok ? res.error : undefined) || 'register_failed',
      lockedMinutesRemaining: !res.ok && res.data?.lockedMinutesRemaining ? Number(res.data.lockedMinutesRemaining) : undefined,
    };
  },

  async loginWithPassword(
    identifier: string,
    password: string
  ): Promise<{
    user?: AccountUser;
    requires2FA?: boolean;
    resolvedEmail?: string;
    pendingDeletion?: boolean;
    daysRemaining?: number;
    error?: string;
    lockedMinutesRemaining?: number;
  }> {
    const res = await remoteJson<{
      user?: AccountUser;
      sessionToken?: string;
      requires2FA?: boolean;
      resolvedEmail?: string;
      pendingDeletion?: boolean;
      daysRemaining?: number;
    }>('/api/auth/login-password', {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier.trim(), password }),
    });
    if (res.ok) {
      if (res.data.sessionToken) await setStoredToken(res.data.sessionToken);
      if (res.data.user) writeJson(SESSION_KEY, res.data.user);
      return res.data;
    }
    return {
      error: res.error || 'invalid_credentials',
      lockedMinutesRemaining: res.data?.lockedMinutesRemaining ? Number(res.data.lockedMinutesRemaining) : undefined,
    };
  },

  async loginWithEmailCode(
    email: string,
    code: string,
    options?: { trustDevice?: boolean }
  ): Promise<{
    user?: AccountUser;
    pendingDeletion?: boolean;
    daysRemaining?: number;
    error?: string;
    lockedMinutesRemaining?: number;
  }> {
    const res = await remoteJson<{
      user: AccountUser;
      sessionToken?: string;
      trustedDeviceToken?: string;
      pendingDeletion?: boolean;
      daysRemaining?: number;
    }>('/api/auth/login-code', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim(), trustDevice: Boolean(options?.trustDevice) }),
    });
    if (res.ok && res.data.user) {
      if (res.data.sessionToken) await setStoredToken(res.data.sessionToken);
      setTrustedToken(res.data.trustedDeviceToken);
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user, pendingDeletion: res.data.pendingDeletion, daysRemaining: res.data.daysRemaining };
    }
    return {
      error: (!res.ok ? res.error : undefined) || 'invalid_code',
      lockedMinutesRemaining: !res.ok && res.data?.lockedMinutesRemaining ? Number(res.data.lockedMinutesRemaining) : undefined,
    };
  },

  async loginWithBackupCode(
    email: string,
    backupCode: string,
    options?: { trustDevice?: boolean }
  ): Promise<{
    user?: AccountUser;
    pendingDeletion?: boolean;
    daysRemaining?: number;
    error?: string;
    lockedMinutesRemaining?: number;
  }> {
    const res = await remoteJson<{
      user: AccountUser;
      sessionToken?: string;
      trustedDeviceToken?: string;
      pendingDeletion?: boolean;
      daysRemaining?: number;
    }>('/api/auth/login-backup-code', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), backupCode: backupCode.trim(), trustDevice: Boolean(options?.trustDevice) }),
    });
    if (res.ok && res.data.user) {
      if (res.data.sessionToken) await setStoredToken(res.data.sessionToken);
      setTrustedToken(res.data.trustedDeviceToken);
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user, pendingDeletion: res.data.pendingDeletion, daysRemaining: res.data.daysRemaining };
    }
    return {
      error: (!res.ok ? res.error : undefined) || 'invalid_backup_code',
      lockedMinutesRemaining: !res.ok && res.data?.lockedMinutesRemaining ? Number(res.data.lockedMinutesRemaining) : undefined,
    };
  },

  async signInWithProvider(
    provider: Exclude<AuthProviderId, 'email'>,
    options?: { signal?: AbortSignal; confirmMerge?: boolean; oauthEmailHint?: string }
  ): Promise<OAuthSignInResult> {
    const res = await runOAuthFlow(provider, 'login', options);
    if (res.status === 'error') return { status: 'cancelled' };
    return res;
  },

  async cancelAccountDeletion(_userIdOrId: string): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/cancel-deletion', { method: 'POST' });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'cancel_failed' };
  },

  async submitSuspensionAppeal(appealText: string): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/suspension-appeal', {
      method: 'POST',
      body: JSON.stringify({ appealText }),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'appeal_failed' };
  },

  async completeInitialOnboarding(payload: {
    displayName: string;
    userId: string;
  }): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/onboarding', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'onboarding_failed' };
  },

  async logout(): Promise<void> {
    if (!isDemoRoute()) {
      await remoteJson('/api/auth/logout', { method: 'POST' });
    }
    await setStoredToken(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
      window.localStorage.removeItem(TICKETS_KEY);
      window.localStorage.removeItem(NOTIFS_KEY);
    } catch {
      // ignore
    }
    clearSecurityCaches();
  },

  async reauthenticate(verification: {
    password?: string;
    code?: string;
  }): Promise<{ user?: AccountUser; error?: string; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/reauthenticate', {
      method: 'POST',
      body: JSON.stringify(verification),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'invalid_verification' };
  },

  async checkUserIdAvailability(candidate: string, _currentUser: AccountUser | null): Promise<UserIdCheckResult> {
    const res = await remoteJson<UserIdCheckResult>(
      `/api/auth/check-user-id?userId=${encodeURIComponent(candidate.trim())}`
    );
    if (res.ok) return res.data;
    return { valid: false, available: false, reason: 'format' };
  },

  async updateProfile(updates: {
    userId?: string;
    displayName?: string;
  }): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'update_failed' };
  },

  async updatePreferences(patch: Partial<AccountPreferences>): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'update_failed' };
  },

  async setNotificationEmailFromLinked(email: string): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/email/set-from-linked', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'update_failed' };
  },

  async requestEmailChangeCode(newEmail: string): Promise<{ ok: boolean; demoCode?: string; error?: string }> {
    return this.sendEmailCode(newEmail, 'email_change');
  },

  async confirmEmailChange(
    newEmail: string,
    code: string
  ): Promise<{ user?: AccountUser; error?: string; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/email/change-confirm', {
      method: 'POST',
      body: JSON.stringify({ email: newEmail.trim().toLowerCase(), code: code.trim() }),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'invalid_code' };
  },

  async linkEmailProvider(
    email: string,
    code: string
  ): Promise<{ user?: AccountUser; error?: string; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/providers/email/link', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      historyCacheAt = 0;
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'link_failed' };
  },

  async linkOAuthProvider(
    provider: Exclude<AuthProviderId, 'email'>,
    options?: { confirmMerge?: boolean; oauthEmailHint?: string }
  ): Promise<
    | { status: 'linked'; user: AccountUser }
    | { status: 'merge_required'; provider: Exclude<AuthProviderId, 'email'>; email: string }
    | { status: 'cancelled' }
  > {
    const res = await runOAuthFlow(provider, 'link', { confirmMerge: options?.confirmMerge });
    if (res.status === 'merge_required') {
      return { status: 'merge_required', provider: res.provider, email: res.email };
    }
    if (res.status === 'authenticated') {
      return { status: 'linked', user: res.user };
    }
    return { status: 'cancelled' };
  },

  async unlinkProvider(provider: AuthProviderId): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>(`/api/auth/providers/${provider}/unlink`, {
      method: 'POST',
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      historyCacheAt = 0;
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'unlink_failed' };
  },

  async setOrChangePassword(payload: {
    code: string;
    newPassword: string;
    targetEmail?: string;
  }): Promise<{ user?: AccountUser; error?: string; cooldownHours?: number; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/password/set-or-change', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      sessionsCacheAt = 0;
      historyCacheAt = 0;
      return { user: res.data.user };
    }
    return {
      error: (!res.ok ? res.error : undefined) || 'password_update_failed',
      cooldownHours: !res.ok && res.data?.cooldownHours ? Number(res.data.cooldownHours) : undefined,
    };
  },

  async setTwoFactorEnabled(
    enabled: boolean,
    verification: { password?: string; code?: string }
  ): Promise<{ user?: AccountUser; error?: string; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/2fa/toggle', {
      method: 'POST',
      body: JSON.stringify({ enabled, verification }),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      historyCacheAt = 0;
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'invalid_verification' };
  },

  async setPasswordlessLoginEnabled(enabled: boolean): Promise<{ user?: AccountUser; error?: string }> {
    const res = await remoteJson<{ user: AccountUser }>('/api/auth/2fa/passwordless', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    });
    if (res.ok && res.data.user) {
      writeJson(SESSION_KEY, res.data.user);
      return { user: res.data.user };
    }
    return { error: (!res.ok ? res.error : undefined) || 'update_failed' };
  },

  async setEmailNewsNotificationsEnabled(enabled: boolean): Promise<{ user?: AccountUser; error?: string }> {
    return this.updatePreferences({ emailNewsNotificationsEnabled: enabled });
  },

  async getBackupCodes(): Promise<string[]> {
    const res = await remoteJson<{ codes: string[] }>('/api/auth/backup-codes');
    return res.ok && Array.isArray(res.data.codes) ? res.data.codes : [];
  },

  async regenerateBackupCodes(): Promise<{ codes: string[]; user?: AccountUser }> {
    const res = await remoteJson<{ codes: string[]; user?: AccountUser }>('/api/auth/backup-codes/regenerate', {
      method: 'POST',
    });
    if (res.ok) {
      if (res.data.user) writeJson(SESSION_KEY, res.data.user);
      historyCacheAt = 0;
      return { codes: res.data.codes ?? [], user: res.data.user };
    }
    return { codes: [] };
  },

  invalidateAccountSecurityCache(): void {
    clearSecurityCaches();
  },

  async prefetchAccountSecurityData(): Promise<void> {
    if (isDemoRoute()) return;
    await Promise.allSettled([fetchSessionsRemote(), fetchHistoryRemote()]);
  },

  async listSessions(): Promise<AccountSessionDevice[]> {
    const cached = readSessionsCache();
    if (cached) {
      if (Date.now() - sessionsCacheAt >= SECURITY_CACHE_TTL_MS) {
        void fetchSessionsRemote();
      }
      return cached;
    }
    return fetchSessionsRemote();
  },

  async revokeSession(sessionId: string): Promise<AccountSessionDevice[]> {
    const res = await remoteJson<{ sessions: AccountSessionDevice[] }>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
    if (res.ok && Array.isArray(res.data.sessions)) {
      writeSessionsCache(res.data.sessions);
      return res.data.sessions;
    }
    return readSessionsCache() ?? [];
  },

  async revokeOtherSessions(): Promise<AccountSessionDevice[]> {
    const res = await remoteJson<{ sessions: AccountSessionDevice[] }>('/api/auth/sessions/revoke-others', {
      method: 'POST',
    });
    if (res.ok && Array.isArray(res.data.sessions)) {
      writeSessionsCache(res.data.sessions);
      historyCacheAt = 0;
      return res.data.sessions;
    }
    return readSessionsCache() ?? [];
  },

  async listSecurityHistory(): Promise<SecurityActivityItem[]> {
    const cached = readHistoryCache();
    if (cached) {
      if (Date.now() - historyCacheAt >= SECURITY_CACHE_TTL_MS) {
        void fetchHistoryRemote();
      }
      return cached;
    }
    return fetchHistoryRemote();
  },

  async resetPasswordWithCode(
    identifier: string,
    code: string,
    newPassword: string
  ): Promise<{ ok?: boolean; error?: string; cooldownHours?: number; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ ok: boolean }>('/api/auth/recovery/reset-password', {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier.trim(), code: code.trim(), newPassword }),
    });
    if (res.ok) return { ok: true };
    return {
      error: res.error || 'reset_failed',
      cooldownHours: res.data?.cooldownHours ? Number(res.data.cooldownHours) : undefined,
    };
  },

  async recoverUserIdByEmail(
    email: string,
    code: string
  ): Promise<{ userId?: string; error?: string; lockedMinutesRemaining?: number }> {
    const res = await remoteJson<{ userId: string }>('/api/auth/recovery/user-id', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
    });
    if (res.ok && res.data.userId) return { userId: res.data.userId };
    return { error: (!res.ok ? res.error : undefined) || 'invalid_code' };
  },

  async lookupEmailHintByUserId(userId: string): Promise<{
    found: boolean;
    maskedEmail?: string;
    oauthProviders?: Exclude<AuthProviderId, 'email'>[];
  }> {
    const res = await remoteJson<{
      found: boolean;
      maskedEmail?: string;
      oauthProviders?: Exclude<AuthProviderId, 'email'>[];
    }>('/api/auth/recovery/email-hint', {
      method: 'POST',
      body: JSON.stringify({ userId: userId.trim() }),
    });
    return res.ok ? res.data : { found: false };
  },

  async deleteAccount(): Promise<void> {
    await remoteJson('/api/auth/account', { method: 'DELETE' });
    await setStoredToken(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
      window.localStorage.removeItem(TICKETS_KEY);
      window.localStorage.removeItem(NOTIFS_KEY);
    } catch {
      // ignore
    }
    clearSecurityCaches();
  },

  getCachedSession(): AccountUser | null {
    return readJson<AccountUser | null>(SESSION_KEY, null);
  },

  getCachedTickets(): SupportTicket[] {
    return readJson<SupportTicket[]>(TICKETS_KEY, []);
  },

  getCachedPersonalNotifications(): PersonalNotification[] {
    return readJson<PersonalNotification[]>(NOTIFS_KEY, []);
  },

  hasStoredSessionToken(): boolean {
    return Boolean(getStoredToken(TOKEN_KEY));
  },

  async listTicketsWithQuota(): Promise<{ tickets: SupportTicket[]; quota: DailyTicketQuota }> {
    const res = await remoteJson<{ tickets?: SupportTicket[]; quota?: DailyTicketQuota }>('/api/tickets');
    if (res.ok && Array.isArray(res.data.tickets)) {
      writeJson(TICKETS_KEY, res.data.tickets);
      return {
        tickets: res.data.tickets,
        quota: res.data.quota ?? { limit: DAILY_TICKET_LIMIT, usedToday: 0, remainingToday: DAILY_TICKET_LIMIT },
      };
    }
    return {
      tickets: readJson<SupportTicket[]>(TICKETS_KEY, []),
      quota: { limit: DAILY_TICKET_LIMIT, usedToday: 0, remainingToday: DAILY_TICKET_LIMIT },
    };
  },

  async getDailyTicketQuota(): Promise<DailyTicketQuota> {
    const { quota } = await this.listTicketsWithQuota();
    return quota;
  },

  async listTickets(): Promise<SupportTicket[]> {
    const { tickets } = await this.listTicketsWithQuota();
    return tickets;
  },

  async createTicket(payload: CreateTicketPayload): Promise<{ ticket?: SupportTicket; error?: string }> {
    const res = await remoteJson<{ ticket: SupportTicket }>('/api/tickets', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        lang: typeof navigator !== 'undefined' && navigator.language?.startsWith('en') ? 'en' : 'ja',
      }),
    });
    if (res.ok && res.data.ticket) return { ticket: res.data.ticket };
    return { error: (!res.ok ? res.error : undefined) || 'create_failed' };
  },

  async replyToTicket(
    ticketId: string,
    body: string,
    attachments: TicketAttachment[]
  ): Promise<{ ticket?: SupportTicket; error?: string }> {
    const res = await remoteJson<{ ticket: SupportTicket }>(`/api/tickets/${encodeURIComponent(ticketId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body, attachments }),
    });
    if (res.ok && res.data.ticket) return { ticket: res.data.ticket };
    return { error: (!res.ok ? res.error : undefined) || 'reply_failed' };
  },

  async markTicketResolved(ticketId: string): Promise<SupportTicket | null> {
    const res = await remoteJson<{ ticket: SupportTicket }>(`/api/tickets/${encodeURIComponent(ticketId)}/resolve`, {
      method: 'POST',
    });
    return res.ok ? res.data.ticket : null;
  },

  async reopenTicket(ticketId: string): Promise<SupportTicket | null> {
    const res = await remoteJson<{ ticket: SupportTicket }>(`/api/tickets/${encodeURIComponent(ticketId)}/reopen`, {
      method: 'POST',
    });
    return res.ok ? res.data.ticket : null;
  },

  async markTicketRead(ticketId: string): Promise<void> {
    await remoteJson(`/api/tickets/${encodeURIComponent(ticketId)}/read`, { method: 'POST' });
  },

  async listPersonalNotifications(user: AccountUser | null): Promise<PersonalNotification[]> {
    if (!user) return [];
    const res = await remoteJson<{ notifications: PersonalNotification[] }>('/api/notifications/personal');
    if (res.ok && Array.isArray(res.data.notifications)) {
      writeJson(NOTIFS_KEY, res.data.notifications);
      return res.data.notifications;
    }
    return readJson<PersonalNotification[]>(NOTIFS_KEY, []);
  },

  async markPersonalNotificationRead(id: string): Promise<void> {
    await remoteJson(`/api/notifications/personal/${encodeURIComponent(id)}/read`, { method: 'POST' });
  },

  async markAllPersonalNotificationsRead(): Promise<void> {
    await remoteJson('/api/notifications/personal/read-all', { method: 'POST' });
  },

  async listSyncedCollection(user: AccountUser | null): Promise<AccountSyncedCollectionItem[]> {
    if (!user) return [];
    const res = await remoteJson<{ items: AccountSyncedCollectionItem[] }>('/api/account/collection');
    if (res.ok && Array.isArray(res.data.items)) {
      writeJson(SYNCED_COLLECTION_KEY, res.data.items);
      return res.data.items;
    }
    return readJson<AccountSyncedCollectionItem[]>(SYNCED_COLLECTION_KEY, []);
  },

  async syncCollectionSnapshot(items: AccountSyncedCollectionItem[]): Promise<void> {
    writeJson(SYNCED_COLLECTION_KEY, items);
    if (!isDemoRoute()) {
      await remoteJson('/api/account/collection', {
        method: 'PUT',
        body: JSON.stringify({ items }),
      });
    }
  },

  startDiscordVerifyOAuth(params: {
    mode: 'discord_verify' | 'link';
    lang: 'ja' | 'en';
    verifyToken?: string | null;
  }): void {
    const base = resolveApiBase();
    const qs = new URLSearchParams();
    qs.set('mode', params.mode);
    qs.set('lang', params.lang);
    qs.set('return_to', 'discord_verify');
    if (params.verifyToken && params.verifyToken.trim()) {
      qs.set('verify_token', params.verifyToken.trim());
    }
    if (params.mode === 'link') {
      const token = getStoredToken(TOKEN_KEY);
      if (token) qs.set('token', token);
    }
    if (typeof window !== 'undefined') {
      window.location.assign(`${base}/api/auth/oauth/discord/start?${qs.toString()}`);
    }
  },

  async claimAppIdentity(oldAnonId?: string | null): Promise<void> {
    if (isDemoRoute()) return;
    try {
      await remoteJson('/api/auth/claim-app-identity', {
        method: 'POST',
        body: JSON.stringify({ oldAnonId: oldAnonId?.trim() || null }),
      });
    } catch {
      // ignore network failures cleanly
    }
  },

  async getSyncedAppSettings(
    user: AccountUser | null
  ): Promise<CloudSyncedAppSettingsPayload | null> {
    if (!user) return null;
    if (isDemoRoute()) {
      const map = readJson<Record<string, CloudSyncedAppSettingsPayload>>(SYNCED_APP_SETTINGS_KEY, {});
      return map[user.id] ?? null;
    }
    const res = await remoteJson<{ payload?: CloudSyncedAppSettingsPayload | null }>(
      '/api/account/app-settings'
    );
    return res.ok ? (res.data.payload ?? null) : null;
  },

  async syncAppSettings(payload: CloudSyncedAppSettingsPayload): Promise<boolean> {
    const sanitized: CloudSyncedAppSettingsPayload = {
      version: 1,
      updatedAt: payload.updatedAt || new Date().toISOString(),
      settings: buildCloudSafeAppSettings(payload.settings),
      exportPresets: Array.isArray(payload.exportPresets)
        ? payload.exportPresets
        : readLocalExportPresets(),
    };
    if (isDemoRoute()) {
      const current = readJson<AccountUser | null>(SESSION_KEY, null);
      if (!current) return false;
      const map = readJson<Record<string, CloudSyncedAppSettingsPayload>>(SYNCED_APP_SETTINGS_KEY, {});
      map[current.id] = sanitized;
      writeJson(SYNCED_APP_SETTINGS_KEY, map);
      return true;
    }
    const res = await remoteJson<{ ok?: boolean }>('/api/account/app-settings', {
      method: 'PUT',
      body: JSON.stringify({ payload: sanitized }),
    });
    return Boolean(res.ok && res.data.ok !== false);
  },
};
