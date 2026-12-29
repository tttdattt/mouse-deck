import { invoke } from '@tauri-apps/api/core';
import {
  AccountUser,
  AuthProviderId,
  CreateTicketPayload,
  DailyTicketQuota,
  PersonalNotification,
  SupportTicket,
  TicketAttachment,
  TicketCategory,
  TicketStatus,
  UserIdCheckResult,
} from '../types/accountTicket';
import { isTauriRuntime } from './mouseApi';

const SESSION_KEY = 'mouse_deck_account_session_v1';
const TOKEN_KEY = 'mouse_deck_account_token_v1';
const TICKETS_KEY = 'mouse_deck_support_tickets_v1';
const NOTIFS_KEY = 'mouse_deck_personal_notifs_v1';
const QUOTA_KEY = 'mouse_deck_ticket_quota_v1';

const ADMIN_USER_ID = 'md_db407c53fb0e';
const DAILY_TICKET_LIMIT = 5;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const USER_ID_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const PROD_ACCOUNT_API_BASE = 'https://mouse-deck.dr3ko.workers.dev';

const RESERVED_USER_IDS = new Set([
  'admin',
  'administrator',
  'official',
  'support',
  'mousedeck',
  'mouse_deck',
  'mouse-deck',
  'staff',
  'moderator',
  'mod',
  'system',
  'root',
  'help',
  'security',
  'owner',
  'developer',
  'dev',
]);

const TAKEN_DEMO_USER_IDS = new Set(['md_demo_taken', 'mousedeck_fan', 'pro_aim_01']);

function resolveApiBase(): string {
  const envBase =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_ACCOUNT_API_BASE
      : undefined;
  if (envBase && envBase.trim()) {
    return envBase.trim().replace(/\/$/, '');
  }
  if (isTauriRuntime()) {
    return PROD_ACCOUNT_API_BASE;
  }
  return '';
}

function isDemoRoute(): boolean {
  if (isTauriRuntime() || typeof window === 'undefined') return false;
  return /\/demo(\/|$)/.test(window.location.pathname);
}

function getStoredToken(): string | null {
  try {
    const val = window.localStorage.getItem(TOKEN_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

async function setStoredToken(token: string | null): Promise<void> {
  try {
    if (token && token.trim()) {
      window.localStorage.setItem(TOKEN_KEY, token.trim());
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
  if (isTauriRuntime()) {
    try {
      await invoke('set_account_session_token', { token: token ? token.trim() : null });
    } catch {
      // ignore if older backend
    }
  }
}

async function readLocalAnonId(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    const state = await invoke<{ settings?: { anonId?: string } }>('get_hub_state');
    const id = state?.settings?.anonId?.trim();
    return id || null;
  } catch {
    return null;
  }
}

const pendingEmailCodes = new Map<string, { code: string; expiresAt: number }>();

type RemoteResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error?: string };

async function remoteJson<T>(path: string, init?: RequestInit): Promise<RemoteResult<T>> {
  const base = resolveApiBase();
  const token = getStoredToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
      const errCode =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as { error?: unknown }).error ?? '')
          : undefined;
      return { ok: false, status: res.status, error: errCode };
    }
    return { ok: true, status: res.status, data: (parsed ?? {}) as T };
  } catch {
    return { ok: false, status: 0, error: 'network_error' };
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage errors
  }
}

function randomHex(len: number): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomAlnumUpper(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function getTicketCategoryPrefix(category: TicketCategory): string {
  switch (category) {
    case 'bug':
      return 'BUG';
    case 'device':
      return 'DEV';
    case 'feature':
      return 'REQ';
    case 'legal':
      return 'LGL';
    case 'admin':
      return 'ADM';
    default:
      return 'SUP';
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
  if (computeEffectiveTicketStatus(ticket, nowMs) !== 'resolved_reopenable' || !ticket.resolvedAt) {
    return 0;
  }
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

function seedDemoTicketsIfEmpty(): SupportTicket[] {
  const existing = readJson<SupportTicket[] | null>(TICKETS_KEY, null);
  if (existing && Array.isArray(existing)) {
    return existing.map((t) => ({ ...t, status: computeEffectiveTicketStatus(t) }));
  }
  const now = Date.now();
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const sixHoursAgo = new Date(now - 6 * 60 * 60 * 1000).toISOString();
  const seeded: SupportTicket[] = [
    {
      id: 'MD-BUG-202612-8K4P2M',
      category: 'bug',
      subject: '8000Hz 切り替え後のバッテリー残量更新について',
      status: 'open',
      createdAt: sixHoursAgo,
      updatedAt: twoHoursAgo,
      resolvedAt: null,
      unreadByUser: true,
      diagnosticsText: 'App: MOUSE DECK Demo',
      messages: [
        {
          id: 'msg_seed_1',
          sender: 'user',
          senderLabel: 'あなた',
          body: 'ポーリングレートを 8000Hz に切り替えた直後、バッテリー残量の表示が数十秒間更新されないことがあります。',
          attachments: [],
          createdAt: sixHoursAgo,
        },
        {
          id: 'msg_seed_2',
          sender: 'support',
          senderLabel: 'MOUSE DECK Support',
          body: 'ご報告ありがとうございます。8000Hz 切替直後の応答待機タイムアウトを確認中です。',
          attachments: [],
          createdAt: twoHoursAgo,
        },
      ],
      events: [
        { id: 'ev_seed_1', kind: 'created', labelJa: 'チケットを作成しました', labelEn: 'Ticket created', createdAt: sixHoursAgo },
        { id: 'ev_seed_2', kind: 'support_replied', labelJa: '運営が返信しました', labelEn: 'Support replied', createdAt: twoHoursAgo },
      ],
    },
  ];
  writeJson(TICKETS_KEY, seeded);
  return seeded;
}

function seedDemoPersonalNotificationsIfEmpty(user: AccountUser): PersonalNotification[] {
  const existing = readJson<PersonalNotification[] | null>(NOTIFS_KEY, null);
  if (existing && Array.isArray(existing)) return existing;
  const items: PersonalNotification[] = [
    {
      id: 'pnotif_demo_1',
      kind: 'direct_notice',
      titleJa: 'MOUSE DECK アカウントへようこそ',
      titleEn: 'Welcome to MOUSE DECK Account',
      bodyJa: 'お問い合わせチケットの履歴管理や運営からの個別連絡を、Webとアプリの両方から確認できます。',
      bodyEn: 'You can track support tickets and receive direct updates across Web and App.',
      ticketId: null,
      createdAt: new Date().toISOString(),
      read: user.userId !== ADMIN_USER_ID,
    },
  ];
  writeJson(NOTIFS_KEY, items);
  return items;
}

function getTodayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function runOAuthFlow(
  provider: Exclude<AuthProviderId, 'email'>,
  mode: 'login' | 'link'
): Promise<{ user?: AccountUser; error?: string }> {
  const base = resolveApiBase() || (typeof window !== 'undefined' ? window.location.origin : PROD_ACCOUNT_API_BASE);
  const pollId = `poll_${randomHex(16)}`;
  const anonId = await readLocalAnonId();
  const token = getStoredToken();
  const params = new URLSearchParams({
    client: isTauriRuntime() ? 'app' : 'web',
    mode,
    pollId,
  });
  if (anonId) params.set('anonId', anonId);
  if (mode === 'link' && token) params.set('token', token);

  const startUrl = `${base}/api/auth/oauth/${provider}/start?${params.toString()}`;

  if (isTauriRuntime()) {
    await invoke('open_external_url', { url: startUrl });
  } else if (typeof window !== 'undefined') {
    window.open(startUrl, 'md_oauth', 'width=520,height=680,menubar=no,toolbar=no,status=no');
  }

  const deadline = Date.now() + 2 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => window.setTimeout(r, 1500));
    const poll = await remoteJson<{
      status: string;
      sessionToken?: string;
      user?: AccountUser;
      error?: string;
    }>(`/api/auth/oauth/poll?pollId=${encodeURIComponent(pollId)}`);
    if (!poll.ok) continue;
    if (poll.data.status === 'complete' && poll.data.user) {
      if (poll.data.sessionToken) {
        await setStoredToken(poll.data.sessionToken);
      }
      writeJson(SESSION_KEY, poll.data.user);
      return { user: poll.data.user };
    }
    if (poll.data.status === 'error') {
      return { error: poll.data.error || 'oauth_failed' };
    }
  }
  return { error: 'oauth_timeout' };
}

export const accountTicketApi = {
  async getSession(): Promise<AccountUser | null> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ user: AccountUser | null }>('/api/auth/session');
      if (res.ok) {
        if (res.data.user) {
          writeJson(SESSION_KEY, res.data.user);
          const storedToken = getStoredToken();
          if (storedToken && isTauriRuntime()) {
            void invoke('set_account_session_token', { token: storedToken }).catch(() => {});
          }
        } else {
          try { window.localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
        }
        return res.data.user;
      }
      if (res.status !== 0 && res.status !== 404) {
        return null;
      }
    }
    return readJson<AccountUser | null>(SESSION_KEY, null);
  },

  async sendEmailCode(email: string): Promise<{ ok: boolean; demoCode?: string; error?: string }> {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return { ok: false, error: 'invalid_email' };
    }
    if (!isDemoRoute()) {
      const res = await remoteJson<{ ok: boolean; error?: string }>('/api/auth/email/send-code', {
        method: 'POST',
        body: JSON.stringify({ email: normalized, purpose: 'login' }),
      });
      if (res.ok && res.data.ok) return { ok: true };
      if (res.status !== 0 && res.status !== 404) {
        return { ok: false, error: (!res.ok ? res.error : res.data.error) || 'mail_not_configured' };
      }
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    pendingEmailCodes.set(normalized, { code, expiresAt: Date.now() + 10 * 60 * 1000 });
    return { ok: true, demoCode: code };
  },

  async verifyEmailCode(email: string, code: string): Promise<{ user?: AccountUser; error?: string }> {
    const normalized = email.trim().toLowerCase();
    const cleanedCode = code.trim();
    if (!isDemoRoute()) {
      const anonId = await readLocalAnonId();
      const res = await remoteJson<{ user: AccountUser; sessionToken?: string }>(
        '/api/auth/email/verify-code',
        {
          method: 'POST',
          body: JSON.stringify({ email: normalized, code: cleanedCode, anonId }),
        }
      );
      if (res.ok && res.data.user) {
        if (res.data.sessionToken) {
          await setStoredToken(res.data.sessionToken);
        }
        writeJson(SESSION_KEY, res.data.user);
        return { user: res.data.user };
      }
      if (res.status !== 0 && res.status !== 404) {
        return { error: (!res.ok ? res.error : undefined) || 'invalid_code' };
      }
    }

    const entry = pendingEmailCodes.get(normalized);
    if (!entry || entry.expiresAt < Date.now() || entry.code !== cleanedCode) {
      return { error: 'invalid_code' };
    }
    pendingEmailCodes.delete(normalized);
    const user: AccountUser = {
      id: `usr_${randomHex(12)}`,
      userId: `md_${randomHex(8)}`,
      displayName: '',
      email: normalized,
      linkedProviders: ['email'],
      userIdLastChangedAt: null,
      createdAt: new Date().toISOString(),
    };
    writeJson(SESSION_KEY, user);
    seedDemoTicketsIfEmpty();
    seedDemoPersonalNotificationsIfEmpty(user);
    return { user };
  },

  async signInWithProvider(provider: Exclude<AuthProviderId, 'email'>): Promise<AccountUser> {
    if (!isDemoRoute()) {
      const result = await runOAuthFlow(provider, 'login');
      if (result.user) return result.user;
      throw new Error(result.error || 'oauth_failed');
    }
    const providerLabel = provider === 'google' ? 'Google' : 'Discord';
    const user: AccountUser = {
      id: `usr_${randomHex(12)}`,
      userId: `md_${randomHex(8)}`,
      displayName: `${providerLabel} User`,
      email: `user.${provider}@example.com`,
      linkedProviders: [provider],
      userIdLastChangedAt: null,
      createdAt: new Date().toISOString(),
    };
    writeJson(SESSION_KEY, user);
    seedDemoTicketsIfEmpty();
    seedDemoPersonalNotificationsIfEmpty(user);
    return user;
  },

  async logout(): Promise<void> {
    if (!isDemoRoute()) {
      await remoteJson('/api/auth/logout', { method: 'POST' });
    }
    await setStoredToken(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  },

  async checkUserIdAvailability(candidate: string, currentUser: AccountUser | null): Promise<UserIdCheckResult> {
    const trimmed = candidate.trim();
    if (currentUser && trimmed === currentUser.userId) {
      return { valid: true, available: true };
    }
    if (!/^[a-zA-Z0-9_-]{3,20}$/.test(trimmed)) {
      return { valid: false, available: false, reason: 'format' };
    }
    const lower = trimmed.toLowerCase();
    if (RESERVED_USER_IDS.has(lower) || lower.startsWith('admin_') || lower.startsWith('official_')) {
      return { valid: false, available: false, reason: 'reserved' };
    }
    const cooldownDays = getUserIdCooldownDaysRemaining(currentUser);
    if (cooldownDays > 0) {
      return { valid: false, available: false, reason: 'cooldown', cooldownDaysRemaining: cooldownDays };
    }
    if (!isDemoRoute()) {
      const res = await remoteJson<UserIdCheckResult>(
        `/api/auth/check-user-id?userId=${encodeURIComponent(trimmed)}`
      );
      if (res.ok) return res.data;
    }
    if (TAKEN_DEMO_USER_IDS.has(lower)) {
      return { valid: true, available: false, reason: 'taken' };
    }
    return { valid: true, available: true };
  },

  async updateProfile(updates: { userId?: string; displayName?: string }): Promise<{ user?: AccountUser; error?: string }> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ user: AccountUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      if (res.ok && res.data.user) {
        writeJson(SESSION_KEY, res.data.user);
        return { user: res.data.user };
      }
      if (res.status !== 0 && res.status !== 404) {
        return { error: (!res.ok ? res.error : undefined) || 'update_failed' };
      }
    }
    const current = readJson<AccountUser | null>(SESSION_KEY, null);
    if (!current) return { error: 'not_authenticated' };
    const nextUser: AccountUser = { ...current };
    if (typeof updates.displayName === 'string') nextUser.displayName = updates.displayName.trim().slice(0, 32);
    if (typeof updates.userId === 'string' && updates.userId.trim() !== current.userId) {
      const check = await this.checkUserIdAvailability(updates.userId, current);
      if (!check.valid || !check.available) return { error: check.reason || 'invalid_user_id' };
      nextUser.userId = updates.userId.trim();
      nextUser.userIdLastChangedAt = new Date().toISOString();
    }
    writeJson(SESSION_KEY, nextUser);
    return { user: nextUser };
  },

  async requestEmailChangeCode(newEmail: string): Promise<{ ok: boolean; demoCode?: string; error?: string }> {
    const normalized = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return { ok: false, error: 'invalid_email' };
    }
    if (!isDemoRoute()) {
      const res = await remoteJson<{ ok: boolean; error?: string }>('/api/auth/email/send-code', {
        method: 'POST',
        body: JSON.stringify({ email: normalized, purpose: 'email_change' }),
      });
      if (res.ok && res.data.ok) return { ok: true };
      if (res.status !== 0 && res.status !== 404) {
        return { ok: false, error: (!res.ok ? res.error : res.data.error) || 'mail_not_configured' };
      }
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    pendingEmailCodes.set(normalized, { code, expiresAt: Date.now() + 10 * 60 * 1000 });
    return { ok: true, demoCode: code };
  },

  async confirmEmailChange(newEmail: string, code: string): Promise<{ user?: AccountUser; error?: string }> {
    const normalized = newEmail.trim().toLowerCase();
    const cleaned = code.trim();
    if (!isDemoRoute()) {
      const res = await remoteJson<{ user: AccountUser }>('/api/auth/email/change-confirm', {
        method: 'POST',
        body: JSON.stringify({ email: normalized, code: cleaned }),
      });
      if (res.ok && res.data.user) {
        writeJson(SESSION_KEY, res.data.user);
        return { user: res.data.user };
      }
      if (res.status !== 0 && res.status !== 404) {
        return { error: (!res.ok ? res.error : undefined) || 'invalid_code' };
      }
    }
    const entry = pendingEmailCodes.get(normalized);
    if (!entry || entry.expiresAt < Date.now() || entry.code !== cleaned) return { error: 'invalid_code' };
    pendingEmailCodes.delete(normalized);
    const current = readJson<AccountUser | null>(SESSION_KEY, null);
    if (!current) return { error: 'not_authenticated' };
    const nextUser: AccountUser = { ...current, email: normalized };
    writeJson(SESSION_KEY, nextUser);
    return { user: nextUser };
  },

  async linkProvider(provider: AuthProviderId): Promise<AccountUser | null> {
    if (!isDemoRoute() && provider !== 'email') {
      const res = await runOAuthFlow(provider, 'link');
      return res.user ?? null;
    }
    const current = readJson<AccountUser | null>(SESSION_KEY, null);
    if (!current) return null;
    if (current.linkedProviders.includes(provider)) return current;
    const next: AccountUser = { ...current, linkedProviders: [...current.linkedProviders, provider] };
    writeJson(SESSION_KEY, next);
    return next;
  },

  async unlinkProvider(provider: AuthProviderId): Promise<{ user?: AccountUser; error?: string }> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ user: AccountUser }>(`/api/auth/providers/${provider}/unlink`, {
        method: 'POST',
      });
      if (res.ok && res.data.user) {
        writeJson(SESSION_KEY, res.data.user);
        return { user: res.data.user };
      }
      if (res.status !== 0 && res.status !== 404) {
        return { error: (!res.ok ? res.error : undefined) || 'unlink_failed' };
      }
    }
    const current = readJson<AccountUser | null>(SESSION_KEY, null);
    if (!current) return { error: 'not_authenticated' };
    if (current.linkedProviders.length <= 1) return { error: 'min_one_provider' };
    const next: AccountUser = { ...current, linkedProviders: current.linkedProviders.filter((p) => p !== provider) };
    writeJson(SESSION_KEY, next);
    return { user: next };
  },

  async deleteAccount(): Promise<void> {
    if (!isDemoRoute()) {
      await remoteJson('/api/auth/account', { method: 'DELETE' });
    }
    await setStoredToken(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
      window.localStorage.removeItem(NOTIFS_KEY);
    } catch {
      // ignore
    }
  },

  async getDailyTicketQuota(): Promise<DailyTicketQuota> {
    if (!isDemoRoute()) {
      const res = await remoteJson<DailyTicketQuota>('/api/tickets/quota');
      if (res.ok) return res.data;
    }
    const today = getTodayDateKey();
    const record = readJson<{ date: string; count: number }>(QUOTA_KEY, { date: today, count: 0 });
    const usedToday = record.date === today ? record.count : 0;
    return { limit: DAILY_TICKET_LIMIT, usedToday, remainingToday: Math.max(0, DAILY_TICKET_LIMIT - usedToday) };
  },

  async listTickets(): Promise<SupportTicket[]> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ tickets: SupportTicket[] }>('/api/tickets');
      if (res.ok && Array.isArray(res.data.tickets)) {
        return res.data.tickets.map((t) => ({ ...t, status: computeEffectiveTicketStatus(t) }));
      }
    }
    const list = seedDemoTicketsIfEmpty();
    return [...list].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  async createTicket(payload: CreateTicketPayload): Promise<{ ticket?: SupportTicket; error?: string }> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ ticket: SupportTicket }>('/api/tickets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.ok && res.data.ticket) return { ticket: res.data.ticket };
      if (res.status !== 0 && res.status !== 404) {
        return { error: (!res.ok ? res.error : undefined) || 'create_failed' };
      }
    }
    const quota = await this.getDailyTicketQuota();
    if (quota.remainingToday <= 0) return { error: 'daily_limit_reached' };
    const nowIso = new Date().toISOString();
    const id = generateTicketId(payload.category);
    const ticket: SupportTicket = {
      id,
      category: payload.category,
      subject: payload.subject.trim(),
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
      resolvedAt: null,
      unreadByUser: false,
      diagnosticsText: payload.includeDiagnostics ? payload.diagnosticsText ?? null : null,
      messages: [
        { id: `msg_${randomHex(8)}`, sender: 'user', senderLabel: 'あなた', body: payload.body.trim(), attachments: payload.attachments.slice(0, 3), createdAt: nowIso },
      ],
      events: [{ id: `ev_${randomHex(8)}`, kind: 'created', labelJa: 'チケットを作成しました', labelEn: 'Ticket created', createdAt: nowIso }],
    };
    writeJson(TICKETS_KEY, [ticket, ...seedDemoTicketsIfEmpty()]);
    writeJson(QUOTA_KEY, { date: getTodayDateKey(), count: quota.usedToday + 1 });
    return { ticket };
  },

  async replyToTicket(ticketId: string, body: string, attachments: TicketAttachment[]): Promise<SupportTicket | null> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ ticket: SupportTicket }>(`/api/tickets/${encodeURIComponent(ticketId)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, attachments }),
      });
      if (res.ok && res.data.ticket) return res.data.ticket;
      if (res.status !== 0 && res.status !== 404) return null;
    }
    const list = seedDemoTicketsIfEmpty();
    const nowIso = new Date().toISOString();
    let updatedTicket: SupportTicket | null = null;
    const nextList = list.map((t) => {
      if (t.id !== ticketId) return t;
      const eff = computeEffectiveTicketStatus(t);
      if (eff === 'resolved_final') return t;
      const nextEvents = [...t.events];
      if (eff === 'resolved_reopenable') {
        nextEvents.push({ id: `ev_${randomHex(8)}`, kind: 'reopened', labelJa: 'チケットを再開しました', labelEn: 'Ticket reopened', createdAt: nowIso });
      }
      updatedTicket = {
        ...t,
        status: 'open',
        resolvedAt: null,
        updatedAt: nowIso,
        unreadByUser: false,
        messages: [...t.messages, { id: `msg_${randomHex(8)}`, sender: 'user', senderLabel: 'あなた', body: body.trim(), attachments: attachments.slice(0, 3), createdAt: nowIso }],
        events: nextEvents,
      };
      return updatedTicket;
    });
    writeJson(TICKETS_KEY, nextList);
    return updatedTicket;
  },

  async markTicketResolved(ticketId: string): Promise<SupportTicket | null> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ ticket: SupportTicket }>(`/api/tickets/${encodeURIComponent(ticketId)}/resolve`, { method: 'POST' });
      if (res.ok && res.data.ticket) return res.data.ticket;
      if (res.status !== 0 && res.status !== 404) return null;
    }
    const list = seedDemoTicketsIfEmpty();
    const nowIso = new Date().toISOString();
    let updatedTicket: SupportTicket | null = null;
    writeJson(
      TICKETS_KEY,
      list.map((t) => {
        if (t.id !== ticketId) return t;
        updatedTicket = {
          ...t,
          status: 'resolved_reopenable',
          resolvedAt: nowIso,
          updatedAt: nowIso,
          unreadByUser: false,
          events: [...t.events, { id: `ev_${randomHex(8)}`, kind: 'user_resolved', labelJa: '解決済みに変更しました', labelEn: 'Marked as resolved', createdAt: nowIso }],
        };
        return updatedTicket;
      })
    );
    return updatedTicket;
  },

  async reopenTicket(ticketId: string): Promise<SupportTicket | null> {
    if (!isDemoRoute()) {
      const res = await remoteJson<{ ticket: SupportTicket }>(`/api/tickets/${encodeURIComponent(ticketId)}/reopen`, { method: 'POST' });
      if (res.ok && res.data.ticket) return res.data.ticket;
      if (res.status !== 0 && res.status !== 404) return null;
    }
    const list = seedDemoTicketsIfEmpty();
    const nowIso = new Date().toISOString();
    let updatedTicket: SupportTicket | null = null;
    writeJson(
      TICKETS_KEY,
      list.map((t) => {
        if (t.id !== ticketId || computeEffectiveTicketStatus(t) !== 'resolved_reopenable') return t;
        updatedTicket = {
          ...t,
          status: 'open',
          resolvedAt: null,
          updatedAt: nowIso,
          unreadByUser: false,
          events: [...t.events, { id: `ev_${randomHex(8)}`, kind: 'reopened', labelJa: 'チケットを再開しました', labelEn: 'Ticket reopened', createdAt: nowIso }],
        };
        return updatedTicket;
      })
    );
    return updatedTicket;
  },

  async markTicketRead(ticketId: string): Promise<void> {
    if (!isDemoRoute()) {
      await remoteJson(`/api/tickets/${encodeURIComponent(ticketId)}/read`, { method: 'POST' });
    }
    writeJson(TICKETS_KEY, seedDemoTicketsIfEmpty().map((t) => (t.id === ticketId ? { ...t, unreadByUser: false } : t)));
  },

  async listPersonalNotifications(user: AccountUser | null): Promise<PersonalNotification[]> {
    if (!user) return [];
    if (!isDemoRoute()) {
      const res = await remoteJson<{ notifications: PersonalNotification[] }>('/api/notifications/personal');
      if (res.ok && Array.isArray(res.data.notifications)) return res.data.notifications;
    }
    return seedDemoPersonalNotificationsIfEmpty(user);
  },

  async markPersonalNotificationRead(id: string): Promise<void> {
    if (!isDemoRoute()) {
      await remoteJson(`/api/notifications/personal/${encodeURIComponent(id)}/read`, { method: 'POST' });
    }
    writeJson(NOTIFS_KEY, readJson<PersonalNotification[]>(NOTIFS_KEY, []).map((n) => (n.id === id ? { ...n, read: true } : n)));
  },

  async markAllPersonalNotificationsRead(): Promise<void> {
    if (!isDemoRoute()) {
      await remoteJson('/api/notifications/personal/read-all', { method: 'POST' });
    }
    writeJson(NOTIFS_KEY, readJson<PersonalNotification[]>(NOTIFS_KEY, []).map((n) => ({ ...n, read: true })));
  },
};
