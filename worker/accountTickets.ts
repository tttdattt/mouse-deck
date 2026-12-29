export interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  run(): Promise<unknown>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

export interface D1Like {
  prepare(query: string): D1Prepared;
}

export interface AccountTicketEnv {
  DB?: D1Like;
  MAIL_GAS_URL?: string;
  MAIL_GAS_SECRET?: string;
  CONTACT_GAS_URL?: string;
  CONTACT_GAS_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
}

type AuthProviderId = 'email' | 'google' | 'discord';
type TicketCategory = 'bug' | 'device' | 'feature' | 'legal' | 'other' | 'admin';
type TicketStatus = 'open' | 'resolved_reopenable' | 'resolved_final';

const ADMIN_USER_ID = 'md_db407c53fb0e';
const SESSION_COOKIE_NAME = 'md_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const USER_ID_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const DAILY_TICKET_LIMIT = 5;
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_DATAURL_LEN = 380_000;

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

const ALLOWED_ORIGINS = new Set([
  'https://mouse-deck.dr3ko.workers.dev',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

const CATEGORY_PREFIX: Record<TicketCategory, string> = {
  bug: 'BUG',
  device: 'DEV',
  feature: 'REQ',
  legal: 'LGL',
  other: 'SUP',
  admin: 'ADM',
};

let schemaReady = false;
let lastSweepMs = 0;

export function isAccountTicketPath(pathname: string): boolean {
  return (
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/tickets' ||
    pathname.startsWith('/api/tickets/') ||
    pathname.startsWith('/api/notifications/personal')
  );
}

export async function ensureAccountTicketSchema(db: D1Like): Promise<void> {
  if (schemaReady) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      email TEXT,
      anon_id TEXT,
      is_admin INTEGER NOT NULL DEFAULT 0,
      ticket_blocked INTEGER NOT NULL DEFAULT 0,
      ticket_blocked_reason TEXT,
      user_id_last_changed_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_accounts_anon_id ON accounts (anon_id)`,
    `CREATE INDEX IF NOT EXISTS idx_accounts_email ON accounts (email)`,
    `CREATE TABLE IF NOT EXISTS account_providers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      provider TEXT NOT NULL CHECK (provider IN ('email', 'google', 'discord')),
      provider_subject TEXT NOT NULL,
      provider_email TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (provider, provider_subject)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_account_providers_account ON account_providers (account_id)`,
    `CREATE TABLE IF NOT EXISTS account_sessions (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_account_sessions_account ON account_sessions (account_id)`,
    `CREATE TABLE IF NOT EXISTS account_email_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('login', 'email_change')),
      account_id TEXT,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_email_codes_lookup ON account_email_codes (email, purpose, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS account_oauth_states (
      state TEXT PRIMARY KEY,
      poll_id TEXT,
      provider TEXT NOT NULL CHECK (provider IN ('google', 'discord')),
      mode TEXT NOT NULL CHECK (mode IN ('login', 'link')),
      client_type TEXT NOT NULL CHECK (client_type IN ('web', 'app')),
      account_id TEXT,
      anon_id TEXT,
      lang TEXT NOT NULL DEFAULT 'ja',
      status TEXT NOT NULL DEFAULT 'pending',
      result_token TEXT,
      result_error TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_oauth_states_poll ON account_oauth_states (poll_id)`,
    `CREATE TABLE IF NOT EXISTS user_id_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      old_user_id TEXT NOT NULL,
      new_user_id TEXT NOT NULL,
      changed_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_user_id_history_account ON user_id_history (account_id, changed_at DESC)`,
    `CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      seq_no INTEGER NOT NULL UNIQUE,
      account_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('bug', 'device', 'feature', 'legal', 'other', 'admin')),
      subject TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'ja',
      status TEXT NOT NULL CHECK (status IN ('open', 'resolved_reopenable', 'resolved_final')) DEFAULT 'open',
      admin_locked INTEGER NOT NULL DEFAULT 0,
      initiated_by_admin INTEGER NOT NULL DEFAULT 0,
      unread_by_user INTEGER NOT NULL DEFAULT 0,
      unread_by_admin INTEGER NOT NULL DEFAULT 1,
      diagnostics_text TEXT,
      last_support_reply_at TEXT,
      auto_resolve_notified INTEGER NOT NULL DEFAULT 0,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_tickets_account ON support_tickets (account_id, updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_tickets_status_updated ON support_tickets (status, updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_tickets_auto_resolve ON support_tickets (status, admin_locked, last_support_reply_at)`,
    `CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      sender TEXT NOT NULL CHECK (sender IN ('user', 'support')),
      sender_label TEXT NOT NULL,
      body TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ticket_msgs_ticket ON support_ticket_messages (ticket_id, created_at ASC)`,
    `CREATE TABLE IF NOT EXISTS support_ticket_events (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      label_ja TEXT NOT NULL,
      label_en TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ticket_events_ticket ON support_ticket_events (ticket_id, created_at ASC)`,
    `CREATE TABLE IF NOT EXISTS personal_notifications (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('direct_notice', 'admin_ticket', 'ticket_reply', 'ticket_auto_resolved', 'admin_new_ticket')),
      title_ja TEXT NOT NULL,
      title_en TEXT NOT NULL,
      body_ja TEXT NOT NULL,
      body_en TEXT NOT NULL,
      link_url TEXT,
      ticket_id TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_personal_notifs_account ON personal_notifications (account_id, read, created_at DESC)`,
  ];
  for (const sql of statements) {
    await db.prepare(sql).run();
  }
  schemaReady = true;
}

function buildCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : 'https://mouse-deck.dr3ko.workers.dev';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
    Vary: 'Origin',
  };
}

function jsonResp(request: Request, data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request),
      ...(extraHeaders ?? {}),
    },
  });
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomCode6Alnum(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

function randomOtp6Digits(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function isReservedUserId(userId: string): boolean {
  const lower = userId.toLowerCase();
  return (
    RESERVED_USER_IDS.has(lower) ||
    lower.startsWith('admin_') ||
    lower.startsWith('official_') ||
    lower.startsWith('deleted_')
  );
}

function isValidUserIdFormat(userId: string): boolean {
  return /^[a-zA-Z0-9_-]{3,20}$/.test(userId);
}

function generateTicketId(category: TicketCategory, now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `MD-${CATEGORY_PREFIX[category]}-${yyyy}${mm}-${randomCode6Alnum()}`;
}

export async function sendMailViaGas(
  env: AccountTicketEnv,
  payload: Record<string, unknown>
): Promise<boolean> {
  const url = (env.MAIL_GAS_URL || env.CONTACT_GAS_URL || '').trim();
  const secret = (env.MAIL_GAS_SECRET || env.CONTACT_GAS_SECRET || '').trim();
  if (!url || !secret) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...payload, secret }),
    });
    if (!res.ok) return false;
    const text = await res.text();
    const parsed = JSON.parse(text) as { ok?: boolean };
    return Boolean(parsed?.ok);
  } catch {
    return false;
  }
}

export async function runTicketLifecycleSweep(
  db: D1Like,
  env: AccountTicketEnv,
  force = false
): Promise<void> {
  const nowMs = Date.now();
  if (!force && nowMs - lastSweepMs < 5 * 60 * 1000) return;
  lastSweepMs = nowMs;

  await ensureAccountTicketSchema(db);
  const cutoffIso = new Date(nowMs - REOPEN_WINDOW_MS).toISOString();
  const nowIso = new Date(nowMs).toISOString();

  // 1) Open tickets where support replied >= 7 days ago with no newer user reply -> auto resolve (reopenable for 7 more days)
  const staleOpen = await db
    .prepare(
      `SELECT t.id, t.account_id, t.subject, t.language, t.last_support_reply_at, a.email
       FROM support_tickets t
       JOIN accounts a ON a.id = t.account_id
       WHERE t.status = 'open'
         AND t.admin_locked = 0
         AND t.last_support_reply_at IS NOT NULL
         AND t.last_support_reply_at <= ?
         AND NOT EXISTS (
           SELECT 1 FROM support_ticket_messages m
           WHERE m.ticket_id = t.id
             AND m.sender = 'user'
             AND m.created_at > t.last_support_reply_at
         )
       LIMIT 50`
    )
    .bind(cutoffIso)
    .all<{
      id: string;
      account_id: string;
      subject: string;
      language: string;
      email: string | null;
    }>();

  for (const row of staleOpen.results ?? []) {
    await db
      .prepare(
        `UPDATE support_tickets
         SET status = 'resolved_reopenable', resolved_at = ?, auto_resolve_notified = 1,
             unread_by_user = 1, updated_at = ?
         WHERE id = ? AND status = 'open'`
      )
      .bind(nowIso, nowIso, row.id)
      .run();
    await db
      .prepare(
        `INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at)
         VALUES (?, ?, 'auto_resolved', ?, ?, ?)`
      )
      .bind(
        `ev_${randomHex(6)}`,
        row.id,
        '7日間返信がなかったため自動で解決済みに変更されました',
        'Automatically resolved after 7 days without reply',
        nowIso
      )
      .run();
    await db
      .prepare(
        `INSERT INTO personal_notifications (
          id, account_id, kind, title_ja, title_en, body_ja, body_en, ticket_id, read, created_at
        ) VALUES (?, ?, 'ticket_auto_resolved', ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(
        `pnotif_${randomHex(8)}`,
        row.account_id,
        'チケットが自動で解決済みになりました',
        'Ticket automatically resolved',
        `${row.id}「${row.subject}」は運営返信から7日間返信がなかったため解決済みになりました（7日以内なら再開可能です）。`,
        `${row.id} "${row.subject}" was automatically resolved after 7 days without reply (reopenable for 7 days).`,
        row.id,
        nowIso
      )
      .run();
    if (row.email) {
      await sendMailViaGas(env, {
        type: 'ticket_auto_resolved',
        toEmail: row.email,
        ticketId: row.id,
        subject: row.subject,
        lang: row.language === 'en' ? 'en' : 'ja',
      });
    }
  }

  // 2) Reopenable resolved tickets older than 7 days -> resolved_final (locked)
  await db
    .prepare(
      `UPDATE support_tickets
       SET status = 'resolved_final', updated_at = ?
       WHERE status = 'resolved_reopenable'
         AND resolved_at IS NOT NULL
         AND resolved_at <= ?`
    )
    .bind(nowIso, cutoffIso)
    .run();
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    map[k] = decodeURIComponent(v);
  }
  return map;
}

function extractSessionToken(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const tok = auth.slice(7).trim();
    if (tok) return tok;
  }
  const cookies = parseCookies(request.headers.get('Cookie'));
  return cookies[SESSION_COOKIE_NAME] || null;
}

function makeSessionCookie(token: string, maxAgeSecs = 30 * 24 * 60 * 60): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSecs}; HttpOnly; Secure; SameSite=Lax`;
}

async function getAuthenticatedAccount(db: D1Like, request: Request) {
  const token = extractSessionToken(request);
  if (!token) return null;
  const hash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT a.id, a.user_id, a.display_name, a.email, a.anon_id, a.is_admin,
              a.ticket_blocked, a.ticket_blocked_reason, a.user_id_last_changed_at, a.created_at
       FROM account_sessions s
       JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND a.deleted_at IS NULL`
    )
    .bind(hash, nowIso)
    .first<{
      id: string;
      user_id: string;
      display_name: string;
      email: string | null;
      anon_id: string | null;
      is_admin: number;
      ticket_blocked: number;
      ticket_blocked_reason: string | null;
      user_id_last_changed_at: string | null;
      created_at: string;
    }>();
  if (!row) return null;
  return { row, tokenHash: hash };
}

async function formatAccountUser(db: D1Like, accountRow: {
  id: string;
  user_id: string;
  display_name: string;
  email: string | null;
  anon_id: string | null;
  is_admin: number;
  user_id_last_changed_at: string | null;
  created_at: string;
}) {
  const provs = await db
    .prepare(`SELECT provider FROM account_providers WHERE account_id = ?`)
    .bind(accountRow.id)
    .all<{ provider: AuthProviderId }>();
  const linkedProviders = Array.from(new Set((provs.results ?? []).map((p) => p.provider)));
  return {
    id: accountRow.id,
    userId: accountRow.user_id,
    displayName: accountRow.display_name ?? '',
    email: accountRow.email ?? '',
    linkedProviders,
    userIdLastChangedAt: accountRow.user_id_last_changed_at,
    createdAt: accountRow.created_at,
    isAdmin: Boolean(accountRow.is_admin) || accountRow.user_id === ADMIN_USER_ID || accountRow.anon_id === ADMIN_USER_ID,
  };
}

async function pickInitialUserId(db: D1Like, preferredAnonId?: string | null): Promise<string> {
  const cand = (preferredAnonId ?? '').trim();
  if (cand && isValidUserIdFormat(cand) && !isReservedUserId(cand)) {
    const exists = await db
      .prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`)
      .bind(cand)
      .first();
    if (!exists) return cand;
  }
  for (let i = 0; i < 10; i++) {
    const generated = `md_${randomHex(6)}`;
    const exists = await db
      .prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`)
      .bind(generated)
      .first();
    if (!exists) return generated;
  }
  return `md_${randomHex(8)}`;
}

async function createSessionToken(db: D1Like, accountId: string): Promise<string> {
  const token = `mdt_${randomHex(24)}`;
  const hash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await db
    .prepare(
      `INSERT INTO account_sessions (token_hash, account_id, created_at, expires_at, last_used_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(hash, accountId, nowIso, expiresIso, nowIso)
    .run();
  return token;
}

async function findOrCreateAccountForProvider(
  db: D1Like,
  opts: {
    provider: AuthProviderId;
    subject: string;
    email: string | null;
    displayName?: string | null;
    anonId?: string | null;
    linkToAccountId?: string | null;
  }
): Promise<string> {
  const nowIso = new Date().toISOString();
  if (opts.linkToAccountId) {
    await db
      .prepare(
        `INSERT OR REPLACE INTO account_providers (account_id, provider, provider_subject, provider_email, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(opts.linkToAccountId, opts.provider, opts.subject, opts.email, nowIso)
      .run();
    if (opts.anonId) {
      await db
        .prepare(`UPDATE accounts SET anon_id = COALESCE(anon_id, ?), updated_at = ? WHERE id = ?`)
        .bind(opts.anonId, nowIso, opts.linkToAccountId)
        .run();
    }
    return opts.linkToAccountId;
  }

  const existingProv = await db
    .prepare(
      `SELECT ap.account_id FROM account_providers ap
       JOIN accounts a ON a.id = ap.account_id
       WHERE ap.provider = ? AND ap.provider_subject = ? AND a.deleted_at IS NULL`
    )
    .bind(opts.provider, opts.subject)
    .first<{ account_id: string }>();

  if (existingProv?.account_id) {
    if (opts.anonId === ADMIN_USER_ID) {
      await db
        .prepare(`UPDATE accounts SET is_admin = 1, anon_id = COALESCE(anon_id, ?), updated_at = ? WHERE id = ?`)
        .bind(opts.anonId, nowIso, existingProv.account_id)
        .run();
    } else if (opts.anonId) {
      await db
        .prepare(`UPDATE accounts SET anon_id = COALESCE(anon_id, ?), updated_at = ? WHERE id = ?`)
        .bind(opts.anonId, nowIso, existingProv.account_id)
        .run();
    }
    return existingProv.account_id;
  }

  // Merge by verified email if an active account already uses it
  if (opts.email) {
    const byEmail = await db
      .prepare(`SELECT id FROM accounts WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL`)
      .bind(opts.email)
      .first<{ id: string }>();
    if (byEmail?.id) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO account_providers (account_id, provider, provider_subject, provider_email, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(byEmail.id, opts.provider, opts.subject, opts.email, nowIso)
        .run();
      if (opts.anonId === ADMIN_USER_ID) {
        await db
          .prepare(`UPDATE accounts SET is_admin = 1, anon_id = COALESCE(anon_id, ?), updated_at = ? WHERE id = ?`)
          .bind(opts.anonId, nowIso, byEmail.id)
          .run();
      }
      return byEmail.id;
    }
  }

  const accountId = `usr_${randomHex(10)}`;
  const userId = await pickInitialUserId(db, opts.anonId);
  const isAdmin = userId === ADMIN_USER_ID || opts.anonId === ADMIN_USER_ID ? 1 : 0;
  await db
    .prepare(
      `INSERT INTO accounts (
        id, user_id, display_name, email, anon_id, is_admin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      accountId,
      userId,
      (opts.displayName ?? '').trim().slice(0, 32),
      opts.email,
      opts.anonId ?? null,
      isAdmin,
      nowIso,
      nowIso
    )
    .run();
  await db
    .prepare(
      `INSERT INTO account_providers (account_id, provider, provider_subject, provider_email, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(accountId, opts.provider, opts.subject, opts.email, nowIso)
    .run();
  return accountId;
}

function sanitizeAttachments(raw: unknown): Array<{ id: string; name: string; dataUrl: string; sizeBytes: number }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ id: string; name: string; dataUrl: string; sizeBytes: number }> = [];
  for (const item of raw.slice(0, MAX_ATTACHMENTS)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl : '';
    if (!/^data:image\/(webp|png|jpeg|jpg|gif);base64,/i.test(dataUrl)) continue;
    if (dataUrl.length > MAX_ATTACHMENT_DATAURL_LEN) continue;
    out.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id.slice(0, 48) : `att_${randomHex(6)}`,
      name: typeof obj.name === 'string' && obj.name ? obj.name.slice(0, 120) : 'image.webp',
      dataUrl,
      sizeBytes: typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) ? Math.max(0, Math.round(obj.sizeBytes)) : dataUrl.length,
    });
  }
  return out;
}

async function hydrateTicket(db: D1Like, ticketRow: Record<string, unknown>) {
  const id = String(ticketRow.id);
  const [msgsRes, evRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, sender, sender_label, body, attachments_json, created_at
         FROM support_ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC`
      )
      .bind(id)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, kind, label_ja, label_en, created_at
         FROM support_ticket_events WHERE ticket_id = ? ORDER BY created_at ASC`
      )
      .bind(id)
      .all<Record<string, unknown>>(),
  ]);

  const messages = (msgsRes.results ?? []).map((m) => {
    let attachments: unknown[] = [];
    try {
      attachments = JSON.parse(String(m.attachments_json ?? '[]'));
    } catch {
      attachments = [];
    }
    return {
      id: String(m.id),
      sender: String(m.sender) === 'support' ? 'support' : 'user',
      senderLabel: String(m.sender_label ?? ''),
      body: String(m.body ?? ''),
      attachments,
      createdAt: String(m.created_at ?? ''),
    };
  });

  const events = (evRes.results ?? []).map((e) => ({
    id: String(e.id),
    kind: String(e.kind),
    labelJa: String(e.label_ja ?? ''),
    labelEn: String(e.label_en ?? ''),
    createdAt: String(e.created_at ?? ''),
  }));

  return {
    id,
    category: String(ticketRow.category) as TicketCategory,
    subject: String(ticketRow.subject ?? ''),
    status: String(ticketRow.status) as TicketStatus,
    createdAt: String(ticketRow.created_at ?? ''),
    updatedAt: String(ticketRow.updated_at ?? ''),
    resolvedAt: ticketRow.resolved_at ? String(ticketRow.resolved_at) : null,
    adminLocked: Boolean(ticketRow.admin_locked),
    unreadByUser: Boolean(ticketRow.unread_by_user),
    diagnosticsText: ticketRow.diagnostics_text ? String(ticketRow.diagnostics_text) : null,
    initiatedByAdmin: Boolean(ticketRow.initiated_by_admin),
    messages,
    events,
  };
}

function oauthHtmlResult(ok: boolean, message: string, payload?: Record<string, unknown>): Response {
  const safeJson = JSON.stringify({ type: 'md_oauth_result', ok, ...(payload ?? {}) }).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>MOUSE DECK</title>
<style>body{background:#111113;color:#f4f4f6;font-family:'Plus Jakarta Sans','Noto Sans JP',sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center}
.box{padding:32px;max-width:420px}h1{font-size:18px;margin:0 0 10px}p{font-size:13px;color:#a1a1aa;margin:0;line-height:1.6}</style></head>
<body><div class="box"><h1>${ok ? '認証が完了しました' : '認証できませんでした'}</h1><p>${message.replace(/</g, '&lt;')}</p></div>
<script>try{if(window.opener){window.opener.postMessage(${safeJson},'*');setTimeout(function(){window.close();},400);}}catch(e){}</script></body></html>`;
  return new Response(html, {
    status: ok ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function getOAuthClientConfig(env: AccountTicketEnv, provider: Exclude<AuthProviderId, 'email'>) {
  if (provider === 'google') {
    return {
      clientId: env.GOOGLE_CLIENT_ID?.trim() || '',
      clientSecret: env.GOOGLE_CLIENT_SECRET?.trim() || '',
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scope: 'openid email profile',
    };
  }
  return {
    clientId: env.DISCORD_CLIENT_ID?.trim() || '',
    clientSecret: env.DISCORD_CLIENT_SECRET?.trim() || '',
    authUrl: 'https://discord.com/api/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    scope: 'identify email',
  };
}

export async function handleAccountTicketRequest(
  env: AccountTicketEnv,
  request: Request,
  url: URL
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
  }
  if (!env.DB) {
    return jsonResp(request, { error: 'db_unavailable' }, 503);
  }
  const db = env.DB;
  await ensureAccountTicketSchema(db);
  await runTicketLifecycleSweep(db, env, false);

  const path = url.pathname;
  const method = request.method;

  // --- Session ---
  if (method === 'GET' && path === '/api/auth/session') {
    const auth = await getAuthenticatedAccount(db, request);
    if (!auth) return jsonResp(request, { user: null });
    return jsonResp(request, { user: await formatAccountUser(db, auth.row) });
  }

  // --- Email OTP send ---
  if (method === 'POST' && path === '/api/auth/email/send-code') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; purpose?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const purpose = body.purpose === 'email_change' ? 'email_change' : 'login';
    if (!isValidEmail(email)) return jsonResp(request, { ok: false, error: 'invalid_email' }, 400);

    const auth = purpose === 'email_change' ? await getAuthenticatedAccount(db, request) : null;
    if (purpose === 'email_change' && !auth) {
      return jsonResp(request, { ok: false, error: 'not_authenticated' }, 401);
    }

    const recent = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM account_email_codes WHERE email = ? AND created_at > ?`)
      .bind(email, new Date(Date.now() - 60 * 60 * 1000).toISOString())
      .first<{ cnt: number }>();
    if (Number(recent?.cnt ?? 0) >= 8) {
      return jsonResp(request, { ok: false, error: 'rate_limited' }, 429);
    }

    const code = randomOtp6Digits();
    const codeHash = await sha256Hex(`${email}:${purpose}:${code}`);
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + OTP_TTL_MS).toISOString();
    await db
      .prepare(
        `INSERT INTO account_email_codes (email, purpose, account_id, code_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(email, purpose, auth?.row.id ?? null, codeHash, expiresIso, nowIso)
      .run();

    const sent = await sendMailViaGas(env, {
      type: purpose === 'email_change' ? 'otp_email_change' : 'otp_login',
      toEmail: email,
      code,
      lang: 'ja',
    });
    if (!sent) {
      return jsonResp(request, { ok: false, error: 'mail_not_configured' }, 503);
    }
    return jsonResp(request, { ok: true });
  }

  // --- Email OTP verify (login/signup) ---
  if (method === 'POST' && path === '/api/auth/email/verify-code') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string; anonId?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const code = String(body.code ?? '').trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return jsonResp(request, { error: 'invalid_code' }, 400);
    }
    const row = await db
      .prepare(
        `SELECT id, code_hash, attempts, expires_at, used_at
         FROM account_email_codes
         WHERE email = ? AND purpose = 'login'
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(email)
      .first<{ id: number; code_hash: string; attempts: number; expires_at: string; used_at: string | null }>();
    if (!row || row.used_at || row.expires_at < new Date().toISOString() || row.attempts >= 5) {
      return jsonResp(request, { error: 'invalid_code' }, 400);
    }
    const expectedHash = await sha256Hex(`${email}:login:${code}`);
    if (expectedHash !== row.code_hash) {
      await db.prepare(`UPDATE account_email_codes SET attempts = attempts + 1 WHERE id = ?`).bind(row.id).run();
      return jsonResp(request, { error: 'invalid_code' }, 400);
    }
    await db.prepare(`UPDATE account_email_codes SET used_at = ? WHERE id = ?`).bind(new Date().toISOString(), row.id).run();

    const accountId = await findOrCreateAccountForProvider(db, {
      provider: 'email',
      subject: email,
      email,
      anonId: typeof body.anonId === 'string' ? body.anonId.trim() : null,
    });
    const account = await db
      .prepare(`SELECT id, user_id, display_name, email, anon_id, is_admin, user_id_last_changed_at, created_at FROM accounts WHERE id = ?`)
      .bind(accountId)
      .first<any>();
    const sessionToken = await createSessionToken(db, accountId);
    return jsonResp(
      request,
      { user: await formatAccountUser(db, account), sessionToken },
      200,
      { 'Set-Cookie': makeSessionCookie(sessionToken) }
    );
  }

  // --- Email change confirm ---
  if (method === 'POST' && path === '/api/auth/email/change-confirm') {
    const auth = await getAuthenticatedAccount(db, request);
    if (!auth) return jsonResp(request, { error: 'not_authenticated' }, 401);
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const code = String(body.code ?? '').trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return jsonResp(request, { error: 'invalid_code' }, 400);
    }
    const row = await db
      .prepare(
        `SELECT id, code_hash, attempts, expires_at, used_at
         FROM account_email_codes
         WHERE email = ? AND purpose = 'email_change' AND account_id = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .bind(email, auth.row.id)
      .first<{ id: number; code_hash: string; attempts: number; expires_at: string; used_at: string | null }>();
    if (!row || row.used_at || row.expires_at < new Date().toISOString() || row.attempts >= 5) {
      return jsonResp(request, { error: 'invalid_code' }, 400);
    }
    if ((await sha256Hex(`${email}:email_change:${code}`)) !== row.code_hash) {
      await db.prepare(`UPDATE account_email_codes SET attempts = attempts + 1 WHERE id = ?`).bind(row.id).run();
      return jsonResp(request, { error: 'invalid_code' }, 400);
    }
    const nowIso = new Date().toISOString();
    await db.prepare(`UPDATE account_email_codes SET used_at = ? WHERE id = ?`).bind(nowIso, row.id).run();
    await db.prepare(`UPDATE accounts SET email = ?, updated_at = ? WHERE id = ?`).bind(email, nowIso, auth.row.id).run();
    const updated = await db
      .prepare(`SELECT id, user_id, display_name, email, anon_id, is_admin, user_id_last_changed_at, created_at FROM accounts WHERE id = ?`)
      .bind(auth.row.id)
      .first<any>();
    return jsonResp(request, { user: await formatAccountUser(db, updated) });
  }

  // --- OAuth start ---
  const oauthStartMatch = path.match(/^\/api\/auth\/oauth\/(google|discord)\/start$/);
  if (method === 'GET' && oauthStartMatch) {
    const provider = oauthStartMatch[1] as Exclude<AuthProviderId, 'email'>;
    const cfg = getOAuthClientConfig(env, provider);
    if (!cfg.clientId || !cfg.clientSecret) {
      return oauthHtmlResult(false, `${provider} ログインの環境設定がまだ完了していません（管理者がキーを登録すると有効になります）。`);
    }
    const clientType = url.searchParams.get('client') === 'app' ? 'app' : 'web';
    const mode = url.searchParams.get('mode') === 'link' ? 'link' : 'login';
    const pollId = (url.searchParams.get('pollId') || randomHex(12)).slice(0, 64);
    const anonId = (url.searchParams.get('anonId') || '').trim() || null;
    let linkAccountId: string | null = null;
    if (mode === 'link') {
      const linkToken = url.searchParams.get('token');
      if (linkToken) {
        const h = await sha256Hex(linkToken);
        const s = await db.prepare(`SELECT account_id FROM account_sessions WHERE token_hash = ? AND expires_at > ?`).bind(h, new Date().toISOString()).first<{ account_id: string }>();
        linkAccountId = s?.account_id ?? null;
      } else {
        const auth = await getAuthenticatedAccount(db, request);
        linkAccountId = auth?.row.id ?? null;
      }
      if (!linkAccountId) return oauthHtmlResult(false, '連携前にログインしてください。');
    }

    const state = randomHex(20);
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + OAUTH_STATE_TTL_MS).toISOString();
    await db
      .prepare(
        `INSERT INTO account_oauth_states (state, poll_id, provider, mode, client_type, account_id, anon_id, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
      .bind(state, pollId, provider, mode, clientType, linkAccountId, anonId, expiresIso, nowIso)
      .run();

    const redirectUri = `${url.origin}/api/auth/oauth/${provider}/callback`;
    const authUrl = new URL(cfg.authUrl);
    authUrl.searchParams.set('client_id', cfg.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', cfg.scope);
    authUrl.searchParams.set('state', state);
    if (provider === 'google') {
      authUrl.searchParams.set('prompt', 'select_account');
    }
    return Response.redirect(authUrl.toString(), 302);
  }

  // --- OAuth callback ---
  const oauthCbMatch = path.match(/^\/api\/auth\/oauth\/(google|discord)\/callback$/);
  if (method === 'GET' && oauthCbMatch) {
    const provider = oauthCbMatch[1] as Exclude<AuthProviderId, 'email'>;
    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';
    if (!code || !state) return oauthHtmlResult(false, '認証情報が不足しています。');
    const stRow = await db
      .prepare(`SELECT * FROM account_oauth_states WHERE state = ? AND provider = ? AND status = 'pending' AND expires_at > ?`)
      .bind(state, provider, new Date().toISOString())
      .first<any>();
    if (!stRow) return oauthHtmlResult(false, '認証セッションの有効期限が切れました。もう一度お試しください。');

    const cfg = getOAuthClientConfig(env, provider);
    const redirectUri = `${url.origin}/api/auth/oauth/${provider}/callback`;
    let accessToken = '';
    try {
      const form = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });
      const tokRes = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
      });
      const tokJson = (await tokRes.json()) as { access_token?: string };
      accessToken = tokJson.access_token || '';
    } catch {
      accessToken = '';
    }
    if (!accessToken) {
      await db.prepare(`UPDATE account_oauth_states SET status = 'error', result_error = 'token_exchange_failed' WHERE state = ?`).bind(state).run();
      return oauthHtmlResult(false, '外部サービスとの認証確認に失敗しました。');
    }

    let subject = '';
    let email: string | null = null;
    let displayName: string | null = null;
    try {
      if (provider === 'google') {
        const uRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const u = (await uRes.json()) as { sub?: string; email?: string; name?: string };
        subject = u.sub || '';
        email = u.email ? u.email.toLowerCase() : null;
        displayName = u.name || null;
      } else {
        const uRes = await fetch('https://discord.com/api/v10/users/@me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const u = (await uRes.json()) as { id?: string; email?: string; global_name?: string; username?: string };
        subject = u.id || '';
        email = u.email ? u.email.toLowerCase() : null;
        displayName = u.global_name || u.username || null;
      }
    } catch {
      subject = '';
    }

    if (!subject) {
      await db.prepare(`UPDATE account_oauth_states SET status = 'error', result_error = 'profile_fetch_failed' WHERE state = ?`).bind(state).run();
      return oauthHtmlResult(false, 'ユーザー情報の取得に失敗しました。');
    }

    const accountId = await findOrCreateAccountForProvider(db, {
      provider,
      subject,
      email,
      displayName,
      anonId: stRow.anon_id ? String(stRow.anon_id) : null,
      linkToAccountId: stRow.mode === 'link' ? String(stRow.account_id) : null,
    });
    const sessionToken = await createSessionToken(db, accountId);
    await db
      .prepare(`UPDATE account_oauth_states SET status = 'complete', result_token = ? WHERE state = ?`)
      .bind(sessionToken, state)
      .run();

    const resp = oauthHtmlResult(
      true,
      stRow.client_type === 'app'
        ? 'このタブを閉じて MOUSE DECK アプリへお戻りください。'
        : 'ログインが完了しました。このウィンドウは自動で閉じます。',
      { pollId: stRow.poll_id }
    );
    if (stRow.client_type === 'web') {
      resp.headers.append('Set-Cookie', makeSessionCookie(sessionToken));
    }
    return resp;
  }

  // --- OAuth poll (for Tauri app & web popup) ---
  if (method === 'GET' && path === '/api/auth/oauth/poll') {
    const pollId = (url.searchParams.get('pollId') || '').trim();
    if (!pollId) return jsonResp(request, { status: 'error' }, 400);
    const stRow = await db
      .prepare(`SELECT state, status, result_token, result_error FROM account_oauth_states WHERE poll_id = ? ORDER BY created_at DESC LIMIT 1`)
      .bind(pollId)
      .first<any>();
    if (!stRow) return jsonResp(request, { status: 'not_found' }, 404);
    if (stRow.status === 'pending') return jsonResp(request, { status: 'pending' });
    if (stRow.status === 'error') {
      return jsonResp(request, { status: 'error', error: stRow.result_error || 'oauth_failed' });
    }
    if (!stRow.result_token) return jsonResp(request, { status: 'consumed' });
    const token = String(stRow.result_token);
    await db.prepare(`UPDATE account_oauth_states SET result_token = NULL, status = 'consumed' WHERE state = ?`).bind(stRow.state).run();
    const h = await sha256Hex(token);
    const acc = await db
      .prepare(
        `SELECT a.id, a.user_id, a.display_name, a.email, a.anon_id, a.is_admin, a.user_id_last_changed_at, a.created_at
         FROM account_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ?`
      )
      .bind(h)
      .first<any>();
    if (!acc) return jsonResp(request, { status: 'error' }, 500);
    return jsonResp(
      request,
      { status: 'complete', sessionToken: token, user: await formatAccountUser(db, acc) },
      200,
      { 'Set-Cookie': makeSessionCookie(token) }
    );
  }

  // --- Logout ---
  if (method === 'POST' && path === '/api/auth/logout') {
    const auth = await getAuthenticatedAccount(db, request);
    if (auth) {
      await db.prepare(`DELETE FROM account_sessions WHERE token_hash = ?`).bind(auth.tokenHash).run();
    }
    return jsonResp(request, { ok: true }, 200, { 'Set-Cookie': makeSessionCookie('', 0) });
  }

  // --- Check User ID ---
  if (method === 'GET' && path === '/api/auth/check-user-id') {
    const candidate = (url.searchParams.get('userId') || '').trim();
    const auth = await getAuthenticatedAccount(db, request);
    if (auth && candidate === auth.row.user_id) return jsonResp(request, { valid: true, available: true });
    if (!isValidUserIdFormat(candidate)) return jsonResp(request, { valid: false, available: false, reason: 'format' });
    if (isReservedUserId(candidate)) return jsonResp(request, { valid: false, available: false, reason: 'reserved' });
    if (auth?.row.user_id_last_changed_at) {
      const elapsed = Date.now() - new Date(auth.row.user_id_last_changed_at).getTime();
      if (elapsed < USER_ID_COOLDOWN_MS) {
        return jsonResp(request, {
          valid: false,
          available: false,
          reason: 'cooldown',
          cooldownDaysRemaining: Math.max(1, Math.ceil((USER_ID_COOLDOWN_MS - elapsed) / (24 * 60 * 60 * 1000))),
        });
      }
    }
    const existing = await db.prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`).bind(candidate).first();
    if (existing) return jsonResp(request, { valid: true, available: false, reason: 'taken' });
    return jsonResp(request, { valid: true, available: true });
  }

  // --- Update profile ---
  if (method === 'PATCH' && path === '/api/auth/profile') {
    const auth = await getAuthenticatedAccount(db, request);
    if (!auth) return jsonResp(request, { error: 'not_authenticated' }, 401);
    const body = (await request.json().catch(() => ({}))) as { userId?: string; displayName?: string };
    const nowIso = new Date().toISOString();
    let nextDisplay = auth.row.display_name;
    let nextUserId = auth.row.user_id;
    let nextChangedAt = auth.row.user_id_last_changed_at;

    if (typeof body.displayName === 'string') {
      nextDisplay = body.displayName.trim().slice(0, 32);
    }
    if (typeof body.userId === 'string' && body.userId.trim() !== auth.row.user_id) {
      const cand = body.userId.trim();
      if (!isValidUserIdFormat(cand)) return jsonResp(request, { error: 'format' }, 400);
      if (isReservedUserId(cand)) return jsonResp(request, { error: 'reserved' }, 400);
      if (auth.row.user_id_last_changed_at) {
        const elapsed = Date.now() - new Date(auth.row.user_id_last_changed_at).getTime();
        if (elapsed < USER_ID_COOLDOWN_MS) return jsonResp(request, { error: 'cooldown' }, 429);
      }
      const existing = await db
        .prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?) AND id != ?`)
        .bind(cand, auth.row.id)
        .first();
      if (existing) return jsonResp(request, { error: 'taken' }, 409);
      await db
        .prepare(`INSERT INTO user_id_history (account_id, old_user_id, new_user_id, changed_at) VALUES (?, ?, ?, ?)`)
        .bind(auth.row.id, auth.row.user_id, cand, nowIso)
        .run();
      nextUserId = cand;
      nextChangedAt = nowIso;
    }
    await db
      .prepare(`UPDATE accounts SET user_id = ?, display_name = ?, user_id_last_changed_at = ?, updated_at = ? WHERE id = ?`)
      .bind(nextUserId, nextDisplay, nextChangedAt, nowIso, auth.row.id)
      .run();
    const updated = await db
      .prepare(`SELECT id, user_id, display_name, email, anon_id, is_admin, user_id_last_changed_at, created_at FROM accounts WHERE id = ?`)
      .bind(auth.row.id)
      .first<any>();
    return jsonResp(request, { user: await formatAccountUser(db, updated) });
  }

  // --- Unlink provider ---
  const unlinkMatch = path.match(/^\/api\/auth\/providers\/(email|google|discord)\/unlink$/);
  if (method === 'POST' && unlinkMatch) {
    const auth = await getAuthenticatedAccount(db, request);
    if (!auth) return jsonResp(request, { error: 'not_authenticated' }, 401);
    const provider = unlinkMatch[1] as AuthProviderId;
    const provs = await db.prepare(`SELECT DISTINCT provider FROM account_providers WHERE account_id = ?`).bind(auth.row.id).all<{ provider: string }>();
    const list = (provs.results ?? []).map((p) => p.provider);
    if (list.length <= 1) return jsonResp(request, { error: 'min_one_provider' }, 400);
    await db.prepare(`DELETE FROM account_providers WHERE account_id = ? AND provider = ?`).bind(auth.row.id, provider).run();
    const updated = await db
      .prepare(`SELECT id, user_id, display_name, email, anon_id, is_admin, user_id_last_changed_at, created_at FROM accounts WHERE id = ?`)
      .bind(auth.row.id)
      .first<any>();
    return jsonResp(request, { user: await formatAccountUser(db, updated) });
  }

  // --- Delete account (anonymize retained records, purge PII) ---
  if (method === 'DELETE' && path === '/api/auth/account') {
    const auth = await getAuthenticatedAccount(db, request);
    if (!auth) return jsonResp(request, { error: 'not_authenticated' }, 401);
    const nowIso = new Date().toISOString();
    const deletedHandle = `deleted_${randomHex(5)}`;
    await db.prepare(`DELETE FROM account_providers WHERE account_id = ?`).bind(auth.row.id).run();
    await db.prepare(`DELETE FROM account_sessions WHERE account_id = ?`).bind(auth.row.id).run();
    await db.prepare(`DELETE FROM account_email_codes WHERE account_id = ?`).bind(auth.row.id).run();
    await db.prepare(`DELETE FROM personal_notifications WHERE account_id = ?`).bind(auth.row.id).run();
    await db
      .prepare(
        `UPDATE accounts SET user_id = ?, display_name = '', email = NULL, anon_id = NULL, deleted_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(deletedHandle, nowIso, nowIso, auth.row.id)
      .run();
    return jsonResp(request, { ok: true }, 200, { 'Set-Cookie': makeSessionCookie('', 0) });
  }

  // --- Tickets: require auth below ---
  const auth = await getAuthenticatedAccount(db, request);
  if (!auth) return jsonResp(request, { error: 'not_authenticated' }, 401);

  if (method === 'GET' && path === '/api/tickets/quota') {
    if (auth.row.ticket_blocked) {
      return jsonResp(request, { limit: DAILY_TICKET_LIMIT, usedToday: DAILY_TICKET_LIMIT, remainingToday: 0, blocked: true });
    }
    const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const row = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM support_tickets WHERE account_id = ? AND initiated_by_admin = 0 AND created_at >= ?`)
      .bind(auth.row.id, dayStart)
      .first<{ cnt: number }>();
    const usedToday = Number(row?.cnt ?? 0);
    return jsonResp(request, {
      limit: DAILY_TICKET_LIMIT,
      usedToday,
      remainingToday: Math.max(0, DAILY_TICKET_LIMIT - usedToday),
    });
  }

  if (method === 'GET' && path === '/api/tickets') {
    const rows = await db
      .prepare(`SELECT * FROM support_tickets WHERE account_id = ? ORDER BY updated_at DESC LIMIT 100`)
      .bind(auth.row.id)
      .all<Record<string, unknown>>();
    const tickets = await Promise.all((rows.results ?? []).map((r) => hydrateTicket(db, r)));
    return jsonResp(request, { tickets });
  }

  if (method === 'POST' && path === '/api/tickets') {
    if (auth.row.ticket_blocked) {
      return jsonResp(request, { error: 'ticket_blocked' }, 403);
    }
    const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const cntRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM support_tickets WHERE account_id = ? AND initiated_by_admin = 0 AND created_at >= ?`)
      .bind(auth.row.id, dayStart)
      .first<{ cnt: number }>();
    if (Number(cntRow?.cnt ?? 0) >= DAILY_TICKET_LIMIT) {
      return jsonResp(request, { error: 'daily_limit_reached' }, 429);
    }
    const body = (await request.json().catch(() => ({}))) as {
      category?: string;
      subject?: string;
      body?: string;
      attachments?: unknown;
      includeDiagnostics?: boolean;
      diagnosticsText?: string | null;
      lang?: string;
    };
    const allowedCats: Array<Exclude<TicketCategory, 'admin'>> = ['bug', 'device', 'feature', 'legal', 'other'];
    const category = allowedCats.includes(body.category as any)
      ? (body.category as Exclude<TicketCategory, 'admin'>)
      : 'other';
    const subject = String(body.subject ?? '').trim().slice(0, 200);
    const messageBody = String(body.body ?? '').trim().slice(0, 4000);
    if (!subject || !messageBody) return jsonResp(request, { error: 'missing_fields' }, 400);
    const attachments = sanitizeAttachments(body.attachments);
    const diag = body.includeDiagnostics && typeof body.diagnosticsText === 'string'
      ? body.diagnosticsText.slice(0, 4000)
      : null;

    const seqRow = await db.prepare(`SELECT COALESCE(MAX(seq_no), 0) AS m FROM support_tickets`).first<{ m: number }>();
    const nextSeq = Number(seqRow?.m ?? 0) + 1;
    const ticketId = generateTicketId(category);
    const nowIso = new Date().toISOString();
    const lang = body.lang === 'en' ? 'en' : 'ja';

    await db
      .prepare(
        `INSERT INTO support_tickets (
          id, seq_no, account_id, category, subject, language, status,
          admin_locked, initiated_by_admin, unread_by_user, unread_by_admin,
          diagnostics_text, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'open', 0, 0, 0, 1, ?, ?, ?)`
      )
      .bind(ticketId, nextSeq, auth.row.id, category, subject, lang, diag, nowIso, nowIso)
      .run();
    await db
      .prepare(
        `INSERT INTO support_ticket_messages (id, ticket_id, sender, sender_label, body, attachments_json, created_at)
         VALUES (?, ?, 'user', ?, ?, ?, ?)`
      )
      .bind(
        `msg_${randomHex(6)}`,
        ticketId,
        auth.row.display_name || auth.row.user_id,
        messageBody,
        JSON.stringify(attachments),
        nowIso
      )
      .run();
    await db
      .prepare(
        `INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at)
         VALUES (?, ?, 'created', 'チケットを作成しました', 'Ticket created', ?)`
      )
      .bind(`ev_${randomHex(6)}`, ticketId, nowIso)
      .run();

    // Notify ONLY admin account(s) on NEW ticket creation (never on reopen).
    const admins = await db
      .prepare(
        `SELECT id FROM accounts WHERE (is_admin = 1 OR user_id = ? OR anon_id = ?) AND deleted_at IS NULL`
      )
      .bind(ADMIN_USER_ID, ADMIN_USER_ID)
      .all<{ id: string }>();
    for (const adm of admins.results ?? []) {
      await db
        .prepare(
          `INSERT INTO personal_notifications (
            id, account_id, kind, title_ja, title_en, body_ja, body_en, ticket_id, read, created_at
          ) VALUES (?, ?, 'admin_new_ticket', ?, ?, ?, ?, ?, 0, ?)`
        )
        .bind(
          `pnotif_${randomHex(8)}`,
          adm.id,
          `新規チケットを受信しました（${ticketId}）`,
          `New ticket received (${ticketId})`,
          `[${CATEGORY_PREFIX[category]}] ${subject}（${auth.row.display_name || auth.row.user_id}）`,
          `[${CATEGORY_PREFIX[category]}] ${subject} (${auth.row.display_name || auth.row.user_id})`,
          ticketId,
          nowIso
        )
        .run();
    }

    const row = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, row!) }, 201);
  }

  const msgMatch = path.match(/^\/api\/tickets\/([^/]+)\/messages$/);
  if (method === 'POST' && msgMatch) {
    const ticketId = decodeURIComponent(msgMatch[1]);
    const t = await db.prepare(`SELECT * FROM support_tickets WHERE id = ? AND account_id = ?`).bind(ticketId, auth.row.id).first<any>();
    if (!t) return jsonResp(request, { error: 'not_found' }, 404);
    if (t.status === 'resolved_final' || t.admin_locked) {
      return jsonResp(request, { error: 'ticket_final' }, 400);
    }
    const body = (await request.json().catch(() => ({}))) as { body?: string; attachments?: unknown };
    const text = String(body.body ?? '').trim().slice(0, 4000);
    const attachments = sanitizeAttachments(body.attachments);
    if (!text && attachments.length === 0) return jsonResp(request, { error: 'empty_message' }, 400);

    const nowIso = new Date().toISOString();
    const wasReopenable = t.status === 'resolved_reopenable';
    await db
      .prepare(
        `INSERT INTO support_ticket_messages (id, ticket_id, sender, sender_label, body, attachments_json, created_at)
         VALUES (?, ?, 'user', ?, ?, ?, ?)`
      )
      .bind(
        `msg_${randomHex(6)}`,
        ticketId,
        auth.row.display_name || auth.row.user_id,
        text,
        JSON.stringify(attachments),
        nowIso
      )
      .run();
    if (wasReopenable) {
      await db
        .prepare(
          `INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at)
           VALUES (?, ?, 'reopened', 'チケットを再開しました', 'Ticket reopened', ?)`
        )
        .bind(`ev_${randomHex(6)}`, ticketId, nowIso)
        .run();
    }
    await db
      .prepare(
        `UPDATE support_tickets
         SET status = 'open', resolved_at = NULL, unread_by_user = 0, unread_by_admin = 1, updated_at = ?
         WHERE id = ?`
      )
      .bind(nowIso, ticketId)
      .run();
    const updated = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, updated!) });
  }

  const resolveMatch = path.match(/^\/api\/tickets\/([^/]+)\/resolve$/);
  if (method === 'POST' && resolveMatch) {
    const ticketId = decodeURIComponent(resolveMatch[1]);
    const t = await db.prepare(`SELECT * FROM support_tickets WHERE id = ? AND account_id = ?`).bind(ticketId, auth.row.id).first<any>();
    if (!t) return jsonResp(request, { error: 'not_found' }, 404);
    const nowIso = new Date().toISOString();
    await db
      .prepare(`UPDATE support_tickets SET status = 'resolved_reopenable', resolved_at = ?, unread_by_user = 0, updated_at = ? WHERE id = ?`)
      .bind(nowIso, nowIso, ticketId)
      .run();
    await db
      .prepare(
        `INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at)
         VALUES (?, ?, 'user_resolved', '解決済みに変更しました', 'Marked as resolved', ?)`
      )
      .bind(`ev_${randomHex(6)}`, ticketId, nowIso)
      .run();
    const updated = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, updated!) });
  }

  const reopenMatch = path.match(/^\/api\/tickets\/([^/]+)\/reopen$/);
  if (method === 'POST' && reopenMatch) {
    const ticketId = decodeURIComponent(reopenMatch[1]);
    const t = await db.prepare(`SELECT * FROM support_tickets WHERE id = ? AND account_id = ?`).bind(ticketId, auth.row.id).first<any>();
    if (!t) return jsonResp(request, { error: 'not_found' }, 404);
    if (t.status !== 'resolved_reopenable' || t.admin_locked) {
      return jsonResp(request, { error: 'cannot_reopen' }, 400);
    }
    const nowIso = new Date().toISOString();
    // Reopen emits NO admin notification by design.
    await db
      .prepare(`UPDATE support_tickets SET status = 'open', resolved_at = NULL, unread_by_user = 0, unread_by_admin = 1, updated_at = ? WHERE id = ?`)
      .bind(nowIso, ticketId)
      .run();
    await db
      .prepare(
        `INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at)
         VALUES (?, ?, 'reopened', 'チケットを再開しました', 'Ticket reopened', ?)`
      )
      .bind(`ev_${randomHex(6)}`, ticketId, nowIso)
      .run();
    const updated = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, updated!) });
  }

  const readMatch = path.match(/^\/api\/tickets\/([^/]+)\/read$/);
  if (method === 'POST' && readMatch) {
    const ticketId = decodeURIComponent(readMatch[1]);
    await db
      .prepare(`UPDATE support_tickets SET unread_by_user = 0 WHERE id = ? AND account_id = ?`)
      .bind(ticketId, auth.row.id)
      .run();
    return jsonResp(request, { ok: true });
  }

  // --- Personal notifications ---
  if (method === 'GET' && path === '/api/notifications/personal') {
    const rows = await db
      .prepare(
        `SELECT id, kind, title_ja, title_en, body_ja, body_en, ticket_id, read, created_at
         FROM personal_notifications WHERE account_id = ? ORDER BY created_at DESC LIMIT 80`
      )
      .bind(auth.row.id)
      .all<Record<string, unknown>>();
    const notifications = (rows.results ?? []).map((n) => ({
      id: String(n.id),
      kind: String(n.kind),
      titleJa: String(n.title_ja ?? ''),
      titleEn: String(n.title_en ?? ''),
      bodyJa: String(n.body_ja ?? ''),
      bodyEn: String(n.body_en ?? ''),
      ticketId: n.ticket_id ? String(n.ticket_id) : null,
      createdAt: String(n.created_at ?? ''),
      read: Boolean(n.read),
    }));
    return jsonResp(request, { notifications });
  }

  if (method === 'POST' && path === '/api/notifications/personal/read-all') {
    await db.prepare(`UPDATE personal_notifications SET read = 1 WHERE account_id = ?`).bind(auth.row.id).run();
    return jsonResp(request, { ok: true });
  }

  const notifReadMatch = path.match(/^\/api\/notifications\/personal\/([^/]+)\/read$/);
  if (method === 'POST' && notifReadMatch) {
    const id = decodeURIComponent(notifReadMatch[1]);
    await db
      .prepare(`UPDATE personal_notifications SET read = 1 WHERE id = ? AND account_id = ?`)
      .bind(id, auth.row.id)
      .run();
    return jsonResp(request, { ok: true });
  }

  return jsonResp(request, { error: 'not_found' }, 404);
}
