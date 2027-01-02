import {
  buildOtpEmail,
  buildSecurityAlertEmail,
  buildTicketAutoResolvedEmail,
  buildTicketCreatedEmail,
  buildUserIdReminderEmail,
  buildWelcomeEmail,
  sendMailViaGas,
  sendTemplatedEmail,
} from './mailer';
import {
  forwardTicketToDiscordContactChannel,
  grantDiscordVerifyRolesForAccount,
  postDiscordVerifyPublicNotice,
  revokeDiscordVerifyRolesForUser,
  sendRichTicketDiscordDm,
  syncDiscordHardwareRoleForAccount,
  verifyDiscordVerifyToken,
} from './discordVerify';
import { parseClientDeviceInfo } from './deviceInfo';

type BgCtx = { waitUntil(promise: Promise<unknown>): void };

function runInBg(ctx: BgCtx | undefined, promise: Promise<unknown>): void {
  const safe = promise.catch(() => undefined);
  if (ctx) ctx.waitUntil(safe);
}

let activeBgCtx: BgCtx | undefined;

export { sendMailViaGas };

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
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
  DISCORD_PUBLIC_KEY?: string;
}

type AuthProviderId = 'email' | 'google' | 'discord';
type TicketCategory = 'bug' | 'device' | 'feature' | 'account' | 'legal' | 'other' | 'admin';
type TicketStatus = 'open' | 'resolved_reopenable' | 'resolved_final';

const ADMIN_USER_ID = 'md_db407c53fb0e';
const SESSION_COOKIE_NAME = 'md_session';
const TRUSTED_DEVICE_COOKIE = 'md_trusted_dev';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TRUSTED_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const USER_ID_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const DELETION_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
const AUTH_LOCK_MS = 15 * 60 * 1000;
const MAX_AUTH_FAILURES = 5;
const DAILY_TICKET_LIMIT = 5;
const REPLY_RATE_WINDOW_MS = 60 * 1000;
const REPLY_RATE_MAX = 5;
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_DATAURL_LEN = 380_000;
const PBKDF2_ITERS = 100_000;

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
  account: 'ACC',
  legal: 'LGL',
  other: 'SUP',
  admin: 'ADM',
};

let schemaReady = false;
let lastSweepMs = 0;

const CLOUD_SAFE_SETTING_KEYS = new Set([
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
]);

function sanitizeCloudAppSettings(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src)) {
    if (CLOUD_SAFE_SETTING_KEYS.has(key) && src[key] !== undefined) {
      out[key] = src[key];
    }
  }
  return out;
}

export function isAccountTicketPath(pathname: string): boolean {
  return (
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/account/collection' ||
    pathname === '/api/account/app-settings' ||
    pathname === '/api/tickets' ||
    pathname.startsWith('/api/tickets/') ||
    pathname.startsWith('/api/notifications/personal')
  );
}

async function tryAlter(db: D1Like, sql: string) {
  try {
    await db.prepare(sql).run();
  } catch {
    // column already exists
  }
}

export async function ensureAccountTicketSchema(db: D1Like): Promise<void> {
  if (schemaReady) return;
  try {
    await db.prepare(`SELECT 1 FROM account_cloud_settings LIMIT 1`).first();
    schemaReady = true;
    return;
  } catch {
    // Fresh DB or missing table; proceed with full schema initialization
  }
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
      session_id TEXT,
      account_id TEXT NOT NULL,
      device_label TEXT,
      platform TEXT NOT NULL DEFAULT 'web',
      reauthenticated_at TEXT,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_account_sessions_account ON account_sessions (account_id)`,
    `CREATE TABLE IF NOT EXISTS account_trusted_devices (
      token_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      device_label TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_trusted_devices_account ON account_trusted_devices (account_id)`,
    `CREATE TABLE IF NOT EXISTS account_backup_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      plain_hint TEXT,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_backup_codes_account ON account_backup_codes (account_id)`,
    `CREATE TABLE IF NOT EXISTS account_security_events (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      label_ja TEXT NOT NULL,
      label_en TEXT NOT NULL,
      device_label TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_security_events_account ON account_security_events (account_id, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS account_collections (
      account_id TEXT NOT NULL,
      device_kind TEXT NOT NULL,
      display_name TEXT NOT NULL,
      brand TEXT NOT NULL,
      edition_label TEXT,
      image_url TEXT,
      verified_hardware INTEGER NOT NULL DEFAULT 0,
      verified_at TEXT,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      last_connected_at TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (account_id, device_kind)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_account_collections_account ON account_collections (account_id, updated_at DESC)`,
    `CREATE TABLE IF NOT EXISTS account_cloud_settings (
      account_id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS account_email_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL,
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
      extra_json TEXT,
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
      category TEXT NOT NULL CHECK (category IN ('bug', 'device', 'feature', 'account', 'legal', 'other', 'admin')),
      subject TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'ja',
      status TEXT NOT NULL CHECK (status IN ('open', 'resolved_reopenable', 'resolved_final')) DEFAULT 'open',
      admin_locked INTEGER NOT NULL DEFAULT 0,
      initiated_by_admin INTEGER NOT NULL DEFAULT 0,
      unread_by_user INTEGER NOT NULL DEFAULT 0,
      unread_by_admin INTEGER NOT NULL DEFAULT 1,
      diagnostics_text TEXT,
      is_ban_appeal INTEGER NOT NULL DEFAULT 0,
      internal_note TEXT,
      internal_note_updated_at TEXT,
      read_by_user_at TEXT,
      read_by_admin_at TEXT,
      last_support_reply_at TEXT,
      auto_resolve_notified INTEGER NOT NULL DEFAULT 0,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      sender TEXT NOT NULL CHECK (sender IN ('user', 'support')),
      sender_label TEXT NOT NULL,
      body TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      read_by_user_at TEXT,
      read_by_admin_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS support_ticket_events (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      label_ja TEXT NOT NULL,
      label_en TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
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
  ];
  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  // Safe idempotent column migrations for existing v1.17.0 production DB
  const alters = [
    `ALTER TABLE accounts ADD COLUMN password_hash TEXT`,
    `ALTER TABLE accounts ADD COLUMN password_salt TEXT`,
    `ALTER TABLE accounts ADD COLUMN password_changed_at TEXT`,
    `ALTER TABLE accounts ADD COLUMN two_factor_enabled INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN passwordless_login_enabled INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN needs_onboarding INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN pref_email_news INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE accounts ADD COLUMN pref_discord_dm INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE accounts ADD COLUMN pref_login_alert INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE accounts ADD COLUMN pref_cloud_settings_sync INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN failed_auth_attempts INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE accounts ADD COLUMN locked_until TEXT`,
    `ALTER TABLE accounts ADD COLUMN banned_at TEXT`,
    `ALTER TABLE accounts ADD COLUMN banned_reason TEXT`,
    `ALTER TABLE accounts ADD COLUMN ban_appeal_text TEXT`,
    `ALTER TABLE accounts ADD COLUMN ban_appeal_at TEXT`,
    `ALTER TABLE accounts ADD COLUMN ban_appeal_ticket_id TEXT`,
    `ALTER TABLE accounts ADD COLUMN deletion_requested_at TEXT`,
    `ALTER TABLE accounts ADD COLUMN deletion_scheduled_at TEXT`,
    `ALTER TABLE accounts ADD COLUMN internal_note TEXT`,
    `ALTER TABLE accounts ADD COLUMN internal_note_updated_at TEXT`,
    `ALTER TABLE account_sessions ADD COLUMN session_id TEXT`,
    `ALTER TABLE account_sessions ADD COLUMN device_label TEXT`,
    `ALTER TABLE account_sessions ADD COLUMN platform TEXT NOT NULL DEFAULT 'web'`,
    `ALTER TABLE account_sessions ADD COLUMN reauthenticated_at TEXT`,
    `ALTER TABLE support_tickets ADD COLUMN is_ban_appeal INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE support_tickets ADD COLUMN internal_note TEXT`,
    `ALTER TABLE support_tickets ADD COLUMN internal_note_updated_at TEXT`,
    `ALTER TABLE support_tickets ADD COLUMN read_by_user_at TEXT`,
    `ALTER TABLE support_tickets ADD COLUMN read_by_admin_at TEXT`,
    `ALTER TABLE support_ticket_messages ADD COLUMN read_by_user_at TEXT`,
    `ALTER TABLE support_ticket_messages ADD COLUMN read_by_admin_at TEXT`,
    `ALTER TABLE account_oauth_states ADD COLUMN extra_json TEXT`,
  ];
  for (const sql of alters) {
    await tryAlter(db, sql);
  }
  schemaReady = true;
}

async function mergeAndWipeOldAnonId(
  db: D1Like,
  targetUserId: string,
  oldAnonId: string | null | undefined,
  accountId: string
): Promise<void> {
  const oldId = String(oldAnonId ?? '').trim();
  const targetId = String(targetUserId ?? '').trim();
  if (!oldId || !targetId || oldId === targetId || oldId.length < 3 || oldId.length > 64) {
    return;
  }
  // Never wipe an ID that belongs to another active account
  const otherAcc = await db
    .prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?) AND id != ? AND deleted_at IS NULL LIMIT 1`)
    .bind(oldId, accountId)
    .first();
  if (otherAcc) return;

  try {
    // Copy/merge users metadata row into targetUserId if oldId existed
    const oldUserRow = await db
      .prepare(`SELECT first_seen_at, last_seen_at, app_version, os_major, language, low_battery_threshold, charge_target_enabled, overlay_enabled, taskbar_enabled, last_device_kind, is_online FROM users WHERE anon_id = ? LIMIT 1`)
      .bind(oldId)
      .first<Record<string, any>>();
    if (oldUserRow) {
      await db
        .prepare(
          `INSERT INTO users (anon_id, first_seen_at, last_seen_at, app_version, os_major, language, low_battery_threshold, charge_target_enabled, overlay_enabled, taskbar_enabled, last_device_kind, is_online)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(anon_id) DO UPDATE SET
             first_seen_at = MIN(users.first_seen_at, excluded.first_seen_at),
             last_seen_at = MAX(users.last_seen_at, excluded.last_seen_at),
             last_device_kind = COALESCE(users.last_device_kind, excluded.last_device_kind)`
        )
        .bind(
          targetId,
          oldUserRow.first_seen_at,
          oldUserRow.last_seen_at,
          oldUserRow.app_version,
          oldUserRow.os_major,
          oldUserRow.language,
          oldUserRow.low_battery_threshold,
          oldUserRow.charge_target_enabled,
          oldUserRow.overlay_enabled,
          oldUserRow.taskbar_enabled,
          oldUserRow.last_device_kind,
          oldUserRow.is_online
        )
        .run();
    }
  } catch { /* users table optional in minimal test env */ }

  try {
    await db
      .prepare(
        `INSERT INTO user_devices (anon_id, device_kind, connection_mode, last_used_at, sample_count)
         SELECT ?, device_kind, connection_mode, last_used_at, sample_count
         FROM user_devices WHERE anon_id = ?
         ON CONFLICT(anon_id, device_kind) DO UPDATE SET
           connection_mode = COALESCE(user_devices.connection_mode, excluded.connection_mode),
           last_used_at = MAX(user_devices.last_used_at, excluded.last_used_at),
           sample_count = user_devices.sample_count + excluded.sample_count`
      )
      .bind(targetId, oldId)
      .run();
    await db.prepare(`DELETE FROM user_devices WHERE anon_id = ?`).bind(oldId).run();
  } catch { /* ignore */ }

  try {
    await db.prepare(`UPDATE samples SET anon_id = ? WHERE anon_id = ?`).bind(targetId, oldId).run();
  } catch { /* ignore */ }
  try {
    await db.prepare(`UPDATE shared_dongle_claims SET anon_id = ? WHERE anon_id = ?`).bind(targetId, oldId).run();
  } catch { /* ignore */ }
  try {
    await db.prepare(`UPDATE shared_dongle_corrections SET anon_id = ? WHERE anon_id = ?`).bind(targetId, oldId).run();
  } catch { /* ignore */ }
  try {
    await db.prepare(`DELETE FROM users WHERE anon_id = ?`).bind(oldId).run();
  } catch { /* ignore */ }
  try {
    await db.prepare(`UPDATE accounts SET anon_id = ?, updated_at = ? WHERE id = ?`).bind(targetId, new Date().toISOString(), accountId).run();
  } catch { /* ignore */ }
}

function buildCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : 'https://mouse-deck.dr3ko.workers.dev';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, X-MD-Trusted-Device, X-MD-Client',
    'Accept-CH': 'Sec-CH-UA, Sec-CH-UA-Platform',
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

function randomBackupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  const s = Array.from(arr, (b) => chars[b % chars.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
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

async function hashPassword(password: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ?? randomHex(16);
  const saltBytes = new Uint8Array(salt.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes as unknown as BufferSource, iterations: PBKDF2_ITERS },
    key,
    256
  );
  const hash = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  return { hash, salt };
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function maskEmail(email: string): string {
  const parts = email.trim().split('@');
  if (parts.length !== 2) return '***';
  const local = parts[0];
  const domain = parts[1];
  const head = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
  return `${head}***@${domain}`;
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

function inferDeviceInfo(request: Request): { label: string; platform: 'app' | 'web' } {
  const info = parseClientDeviceInfo(request);
  return { label: info.label, platform: info.platform };
}

function getLockedMinutesRemaining(lockedUntil: string | null | undefined): number {
  if (!lockedUntil) return 0;
  const ms = Date.parse(lockedUntil) - Date.now();
  return ms > 0 ? Math.max(1, Math.ceil(ms / 60_000)) : 0;
}

async function recordAuthFailure(db: D1Like, accountId: string, currentAttempts: number): Promise<number> {
  const next = currentAttempts + 1;
  if (next >= MAX_AUTH_FAILURES) {
    const until = new Date(Date.now() + AUTH_LOCK_MS).toISOString();
    await db
      .prepare(`UPDATE accounts SET failed_auth_attempts = 0, locked_until = ?, updated_at = ? WHERE id = ?`)
      .bind(until, new Date().toISOString(), accountId)
      .run();
    return 15;
  }
  await db
    .prepare(`UPDATE accounts SET failed_auth_attempts = ?, updated_at = ? WHERE id = ?`)
    .bind(next, new Date().toISOString(), accountId)
    .run();
  return 0;
}

async function clearAuthFailures(db: D1Like, accountId: string): Promise<void> {
  await db
    .prepare(`UPDATE accounts SET failed_auth_attempts = 0, locked_until = NULL WHERE id = ?`)
    .bind(accountId)
    .run();
}

async function logSecurityEvent(
  db: D1Like,
  accountId: string,
  kind: string,
  labelJa: string,
  labelEn: string,
  deviceLabel: string
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO account_security_events (id, account_id, kind, label_ja, label_en, device_label, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(`sec_${randomHex(6)}`, accountId, kind, labelJa, labelEn, deviceLabel, new Date().toISOString())
    .run();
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

  // 1) Open tickets where support replied >= 7 days ago with no newer user reply -> auto resolve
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
    .all<{ id: string; account_id: string; subject: string; language: string; email: string | null }>();

  for (const row of staleOpen.results ?? []) {
    await db
      .prepare(
        `UPDATE support_tickets
         SET status = 'resolved_reopenable', resolved_at = ?, auto_resolve_notified = 1, unread_by_user = 1, updated_at = ?
         WHERE id = ?`
      )
      .bind(nowIso, nowIso, row.id)
      .run();
    await db
      .prepare(
        `INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at)
         VALUES (?, ?, 'auto_resolved', '7日間返信がなかったためシステムが自動で解決済みと判断しました', 'Automatically resolved after 7 days with no reply', ?)`
      )
      .bind(`ev_${randomHex(6)}`, row.id, nowIso)
      .run();
    await db
      .prepare(
        `INSERT INTO personal_notifications (id, account_id, kind, title_ja, title_en, body_ja, body_en, ticket_id, read, created_at)
         VALUES (?, ?, 'ticket_auto_resolved', ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(
        `pn_${randomHex(6)}`,
        row.account_id,
        `チケットが自動で解決済みになりました（${row.id}）`,
        `Ticket auto-resolved (${row.id})`,
        '7日間返信がなかったため自動で解決済みになりました。7日以内であれば再開できます。',
        'Automatically marked as resolved after 7 days without reply. You can reopen within 7 days.',
        row.id,
        nowIso
      )
      .run();
    if (row.email) {
      const lang = row.language === 'en' ? 'en' : 'ja';
      await sendTemplatedEmail(env, row.email, buildTicketAutoResolvedEmail(row.id, row.subject, lang), lang);
    }
    await sendRichTicketDiscordDm(db, env, {
      accountId: row.account_id,
      ticketId: row.id,
      subject: row.subject,
      excerpt:
        row.language === 'en'
          ? 'No reply for 7 days. You can reopen within 7 days.'
          : '7日間返信がなかったため自動で解決済みになりました。7日以内であれば再開できます。',
      eventType: 'auto_resolved',
      lang: row.language === 'en' ? 'en' : 'ja',
    });
  }

  // 2) Reopenable resolved tickets >= 7 days past resolved_at -> resolved_final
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

  // 3) Pending account deletions past 7-day grace period -> purge PII permanently
  const dueDeletions = await db
    .prepare(
      `SELECT id, email FROM accounts
       WHERE deletion_scheduled_at IS NOT NULL
         AND deletion_scheduled_at <= ?
         AND deleted_at IS NULL
       LIMIT 30`
    )
    .bind(nowIso)
    .all<{ id: string; email: string | null }>();

  for (const acc of dueDeletions.results ?? []) {
    const deletedHandle = `deleted_${randomHex(5)}`;
    await db.prepare(`DELETE FROM account_providers WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM account_sessions WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM account_trusted_devices WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM account_backup_codes WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM account_email_codes WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM personal_notifications WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM account_collections WHERE account_id = ?`).bind(acc.id).run();
    await db.prepare(`DELETE FROM account_cloud_settings WHERE account_id = ?`).bind(acc.id).run();
    await db
      .prepare(
        `UPDATE accounts SET user_id = ?, display_name = '', email = NULL, anon_id = NULL, password_hash = NULL, password_salt = NULL, deleted_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(deletedHandle, nowIso, nowIso, acc.id)
      .run();
    if (acc.email) {
      await sendTemplatedEmail(env, acc.email, buildSecurityAlertEmail('deletion_completed', {}, 'ja'), 'ja');
    }
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return map;
}

function extractSessionToken(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const tok = auth.slice(7).trim();
    if (tok) return tok;
  }
  return parseCookies(request.headers.get('Cookie'))[SESSION_COOKIE_NAME] || null;
}

function extractTrustedDeviceToken(request: Request): string | null {
  const hdr = request.headers.get('X-MD-Trusted-Device')?.trim();
  if (hdr) return hdr;
  return parseCookies(request.headers.get('Cookie'))[TRUSTED_DEVICE_COOKIE] || null;
}

function makeSessionCookie(token: string, maxAgeSecs = 30 * 24 * 60 * 60): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSecs}; HttpOnly; Secure; SameSite=Lax`;
}

function makeTrustedCookie(token: string, maxAgeSecs = 30 * 24 * 60 * 60): string {
  return `${TRUSTED_DEVICE_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSecs}; HttpOnly; Secure; SameSite=Lax`;
}

async function isTrustedDeviceForAccount(db: D1Like, request: Request, accountId: string): Promise<boolean> {
  const raw = extractTrustedDeviceToken(request);
  if (!raw) return false;
  const hash = await sha256Hex(raw);
  const row = await db
    .prepare(`SELECT token_hash FROM account_trusted_devices WHERE token_hash = ? AND account_id = ? AND expires_at > ?`)
    .bind(hash, accountId, new Date().toISOString())
    .first();
  return Boolean(row);
}

async function issueTrustedDevice(db: D1Like, accountId: string, deviceLabel: string): Promise<string> {
  const raw = `mdd_${randomHex(20)}`;
  const hash = await sha256Hex(raw);
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + TRUSTED_DEVICE_TTL_MS).toISOString();
  await db
    .prepare(
      `INSERT INTO account_trusted_devices (token_hash, account_id, device_label, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(hash, accountId, deviceLabel, expiresIso, nowIso)
    .run();
  return raw;
}

async function getAuthenticatedAccount(db: D1Like, request: Request) {
  const token = extractSessionToken(request);
  if (!token) return null;
  const hash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT a.*, s.session_id, s.reauthenticated_at, s.device_label AS session_device_label, s.platform AS session_platform
       FROM account_sessions s
       JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND a.deleted_at IS NULL`
    )
    .bind(hash, nowIso)
    .first<Record<string, any>>();
  if (!row) return null;
  const liveDev = inferDeviceInfo(request);
  const storedLabel = String(row.session_device_label ?? '');
  const storedPlatform = String(row.session_platform ?? 'web');
  const shouldHealApp =
    liveDev.platform === 'app' && (storedPlatform !== 'app' || storedLabel !== liveDev.label);
  const shouldHealWeb =
    liveDev.platform === 'web' &&
    storedPlatform === 'web' &&
    liveDev.label !== 'Browser' &&
    !liveDev.label.startsWith('Chrome') &&
    storedLabel.startsWith('Chrome');
  if (shouldHealApp || shouldHealWeb) {
    void db
      .prepare(`UPDATE account_sessions SET last_used_at = ?, device_label = ?, platform = ? WHERE token_hash = ?`)
      .bind(nowIso, liveDev.label, liveDev.platform, hash)
      .run();
  } else {
    void db.prepare(`UPDATE account_sessions SET last_used_at = ? WHERE token_hash = ?`).bind(nowIso, hash).run();
  }
  return { row, tokenHash: hash, sessionId: String(row.session_id ?? hash.slice(0, 16)) };
}

async function formatAccountUser(db: D1Like, accountRow: Record<string, any>, lastReauth?: string | null) {
  const provs = await db
    .prepare(`SELECT provider, provider_email FROM account_providers WHERE account_id = ?`)
    .bind(accountRow.id)
    .all<{ provider: AuthProviderId; provider_email: string | null }>();
  const linkedProviders = Array.from(new Set((provs.results ?? []).map((p) => p.provider)));
  const providerEmails: Partial<Record<AuthProviderId, string>> = {};
  for (const p of provs.results ?? []) {
    if (p.provider_email) providerEmails[p.provider] = p.provider_email;
  }
  const bcRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM account_backup_codes WHERE account_id = ? AND used_at IS NULL`)
    .bind(accountRow.id)
    .first<{ cnt: number }>();

  const suspended = Boolean(accountRow.banned_at);
  const pendingDeletion = Boolean(accountRow.deletion_scheduled_at);

  return {
    id: String(accountRow.id),
    userId: String(accountRow.user_id),
    displayName: String(accountRow.display_name ?? ''),
    email: String(accountRow.email ?? ''),
    linkedProviders,
    providerEmails,
    hasPassword: Boolean(accountRow.password_hash),
    passwordLastChangedAt: accountRow.password_changed_at ? String(accountRow.password_changed_at) : null,
    twoFactorEnabled: Boolean(accountRow.two_factor_enabled),
    passwordlessLoginEnabled: Boolean(accountRow.passwordless_login_enabled),
    emailNewsNotificationsEnabled: accountRow.pref_email_news !== 0,
    preferences: {
      emailNewsNotificationsEnabled: accountRow.pref_email_news !== 0,
      discordTicketDmEnabled: accountRow.pref_discord_dm !== 0,
      newDeviceLoginAlertEnabled: accountRow.pref_login_alert !== 0,
      cloudSettingsSyncEnabled: Boolean(accountRow.pref_cloud_settings_sync),
    },
    userIdLastChangedAt: accountRow.user_id_last_changed_at ? String(accountRow.user_id_last_changed_at) : null,
    createdAt: String(accountRow.created_at),
    lastAuthenticatedAt: lastReauth ?? (accountRow.reauthenticated_at ? String(accountRow.reauthenticated_at) : new Date().toISOString()),
    hasBackupCodes: Number(bcRow?.cnt ?? 0) > 0,
    needsOnboarding: Boolean(accountRow.needs_onboarding),
    suspension: suspended
      ? {
          suspended: true,
          reason: String(accountRow.banned_reason ?? '規約違反'),
          suspendedAt: String(accountRow.banned_at),
          appealSubmitted: Boolean(accountRow.ban_appeal_at),
          appealSubmittedAt: accountRow.ban_appeal_at ? String(accountRow.ban_appeal_at) : null,
          appealText: accountRow.ban_appeal_text ? String(accountRow.ban_appeal_text) : null,
        }
      : null,
    deletion: pendingDeletion
      ? {
          pendingDeletion: true,
          requestedAt: String(accountRow.deletion_requested_at ?? accountRow.deletion_scheduled_at),
          scheduledPurgeAt: String(accountRow.deletion_scheduled_at),
        }
      : null,
    isAdmin:
      Boolean(accountRow.is_admin) ||
      String(accountRow.user_id) === ADMIN_USER_ID ||
      String(accountRow.anon_id ?? '') === ADMIN_USER_ID,
  };
}

async function pickInitialUserId(db: D1Like, preferredAnonId?: string | null): Promise<string> {
  const cand = (preferredAnonId ?? '').trim();
  if (cand && isValidUserIdFormat(cand) && !isReservedUserId(cand)) {
    const exists = await db.prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`).bind(cand).first();
    if (!exists) return cand;
  }
  for (let i = 0; i < 10; i++) {
    const generated = `md_${randomHex(6)}`;
    const exists = await db.prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`).bind(generated).first();
    if (!exists) return generated;
  }
  return `md_${randomHex(8)}`;
}

async function createSessionToken(
  db: D1Like,
  accountId: string,
  deviceInfo: { label: string; platform: 'app' | 'web' }
): Promise<{ token: string; isNewDevice: boolean }> {
  const prior = await db
    .prepare(`SELECT 1 AS hit FROM account_sessions WHERE account_id = ? AND device_label = ? LIMIT 1`)
    .bind(accountId, deviceInfo.label)
    .first();
  const isNewDevice = !prior;

  const token = `mdt_${randomHex(24)}`;
  const hash = await sha256Hex(token);
  const sessionId = `ses_${randomHex(8)}`;
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await db
    .prepare(
      `INSERT INTO account_sessions (token_hash, session_id, account_id, device_label, platform, reauthenticated_at, created_at, expires_at, last_used_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(hash, sessionId, accountId, deviceInfo.label, deviceInfo.platform, nowIso, nowIso, expiresIso, nowIso)
    .run();
  return { token, isNewDevice };
}

async function maybeSendNewDeviceLoginAlert(
  db: D1Like,
  env: AccountTicketEnv,
  accountRow: Record<string, any>,
  deviceLabel: string,
  isNewDevice: boolean
) {
  await logSecurityEvent(db, String(accountRow.id), 'login', 'ログインしました', 'Signed in', deviceLabel);
  if (isNewDevice && accountRow.pref_login_alert !== 0 && accountRow.email) {
    runInBg(
      activeBgCtx,
      sendTemplatedEmail(
        env,
        String(accountRow.email),
        buildSecurityAlertEmail('new_device_login', { deviceLabel }, 'ja'),
        'ja'
      )
    );
  }
}

async function findAccountByIdentifier(db: D1Like, identifier: string): Promise<Record<string, any> | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    // 1) Check provider email in account_providers
    const provAcc = await db
      .prepare(
        `SELECT a.* FROM account_providers ap
         JOIN accounts a ON a.id = ap.account_id
         WHERE LOWER(ap.provider_email) = LOWER(?) AND a.deleted_at IS NULL
         ORDER BY CASE WHEN ap.provider = 'email' THEN 0 ELSE 1 END LIMIT 1`
      )
      .bind(email)
      .first<Record<string, any>>();
    if (provAcc) return provAcc;
    // 2) Fallback: notification email
    return await db
      .prepare(`SELECT * FROM accounts WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL LIMIT 1`)
      .bind(email)
      .first<Record<string, any>>();
  }
  return await db
    .prepare(`SELECT * FROM accounts WHERE LOWER(user_id) = LOWER(?) AND deleted_at IS NULL LIMIT 1`)
    .bind(trimmed)
    .first<Record<string, any>>();
}

async function createAndSendOtp(
  db: D1Like,
  env: AccountTicketEnv,
  email: string,
  purpose:
    | 'signup'
    | 'login'
    | '2fa'
    | 'link_email'
    | 'email_change'
    | 'password_set'
    | 'password_reset'
    | 'recover_id'
    | 'reauth'
    | '2fa_toggle',
  accountId: string | null = null
): Promise<{ ok: boolean; error?: string }> {
  const recent = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM account_email_codes WHERE LOWER(email) = LOWER(?) AND created_at > ?`)
    .bind(email, new Date(Date.now() - 60 * 60 * 1000).toISOString())
    .first<{ cnt: number }>();
  if (Number(recent?.cnt ?? 0) >= 12) {
    return { ok: false, error: 'rate_limited' };
  }
  const code = randomOtp6Digits();
  const codeHash = await sha256Hex(`${email.toLowerCase()}:${purpose}:${code}`);
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + OTP_TTL_MS).toISOString();
  await db
    .prepare(
      `INSERT INTO account_email_codes (email, purpose, account_id, code_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(email.toLowerCase(), purpose, accountId, codeHash, expiresIso, nowIso)
    .run();
  const mailConfigured = Boolean(
    (env.MAIL_GAS_URL || env.CONTACT_GAS_URL || '').trim() &&
      (env.MAIL_GAS_SECRET || env.CONTACT_GAS_SECRET || '').trim()
  );
  if (!mailConfigured) return { ok: false, error: 'mail_not_configured' };
  const sendPromise = sendTemplatedEmail(env, email, buildOtpEmail(purpose, code, 'ja'), 'ja');
  if (activeBgCtx) {
    activeBgCtx.waitUntil(sendPromise);
    return { ok: true };
  }
  const sent = await sendPromise;
  if (!sent) return { ok: false, error: 'mail_not_configured' };
  return { ok: true };
}

async function verifyOtpAnyPurpose(
  db: D1Like,
  email: string,
  code: string,
  allowedPurposes?: string[],
  accountId?: string | null
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const cleaned = code.trim();
  if (!/^\d{6}$/.test(cleaned)) return false;

  const rows = await db
    .prepare(
      `SELECT id, purpose, code_hash, attempts, expires_at, used_at, account_id
       FROM account_email_codes
       WHERE LOWER(email) = LOWER(?) AND used_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC LIMIT 8`
    )
    .bind(normalized, new Date().toISOString())
    .all<{ id: number; purpose: string; code_hash: string; attempts: number; expires_at: string; used_at: string | null; account_id: string | null }>();

  for (const r of rows.results ?? []) {
    if (allowedPurposes && !allowedPurposes.includes(r.purpose)) continue;
    if (accountId && r.account_id && r.account_id !== accountId) continue;
    if (r.attempts >= 5) continue;
    const expected = await sha256Hex(`${normalized}:${r.purpose}:${cleaned}`);
    if (constantTimeEq(expected, r.code_hash)) {
      await db.prepare(`UPDATE account_email_codes SET used_at = ? WHERE id = ?`).bind(new Date().toISOString(), r.id).run();
      return true;
    }
    await db.prepare(`UPDATE account_email_codes SET attempts = attempts + 1 WHERE id = ?`).bind(r.id).run();
  }
  return false;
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

function oauthHtmlResult(ok: boolean, message: string, postPayload?: Record<string, unknown>): Response {
  const safeJson = JSON.stringify({ type: 'md_oauth_done', ok, message, ...(postPayload ?? {}) });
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
        `SELECT id, sender, sender_label, body, attachments_json, read_by_admin_at, created_at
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
      readByAdminAt: m.read_by_admin_at ? String(m.read_by_admin_at) : null,
    };
  });

  const events = (evRes.results ?? []).map((ev) => ({
    id: String(ev.id),
    kind: String(ev.kind),
    labelJa: String(ev.label_ja ?? ''),
    labelEn: String(ev.label_en ?? ''),
    createdAt: String(ev.created_at ?? ''),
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

function daysRemainingUntil(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso) - Date.now();
  return ms > 0 ? Math.max(1, Math.ceil(ms / (24 * 60 * 60 * 1000))) : 0;
}

export async function handleAccountTicketRequest(
  env: AccountTicketEnv,
  request: Request,
  url: URL,
  ctx?: BgCtx
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
  }
  if (!env.DB) {
    return jsonResp(request, { error: 'db_unavailable' }, 503);
  }
  activeBgCtx = ctx;
  const db = env.DB;
  await ensureAccountTicketSchema(db);
  runInBg(ctx, runTicketLifecycleSweep(db, env, false));

  const path = url.pathname;
  const method = request.method;
  const devInfo = inferDeviceInfo(request);

  // --- Session ---
  if (method === 'GET' && path === '/api/auth/session') {
    const auth = await getAuthenticatedAccount(db, request);
    if (!auth) return jsonResp(request, { user: null });
    return jsonResp(request, { user: await formatAccountUser(db, auth.row, auth.row.reauthenticated_at) });
  }

  // --- 1-field login identifier lookup (email or userId) ---
  if (method === 'POST' && path === '/api/auth/lookup-identifier') {
    const body = (await request.json().catch(() => ({}))) as { identifier?: string };
    const raw = String(body.identifier ?? '').trim();
    const kind = raw.includes('@') ? 'email' : 'userId';
    const acc = await findAccountByIdentifier(db, raw);
    if (!acc) {
      return jsonResp(request, {
        exists: false,
        identifierKind: kind,
        linkedProviders: [],
        hasEmailLinked: false,
        hasPassword: false,
        twoFactorEnabled: false,
        passwordlessLoginEnabled: false,
      });
    }
    const provs = await db
      .prepare(`SELECT provider, provider_email FROM account_providers WHERE account_id = ?`)
      .bind(acc.id)
      .all<{ provider: AuthProviderId; provider_email: string | null }>();
    const linked = Array.from(new Set((provs.results ?? []).map((p) => p.provider)));
    const emailProv = (provs.results ?? []).find((p) => p.provider === 'email');
    const resolvedEmail = emailProv?.provider_email || acc.email || null;
    const isTrusted = await isTrustedDeviceForAccount(db, request, String(acc.id));
    const bc = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM account_backup_codes WHERE account_id = ? AND used_at IS NULL`)
      .bind(acc.id)
      .first<{ cnt: number }>();

    return jsonResp(request, {
      exists: true,
      identifierKind: kind,
      resolvedEmail: linked.includes('email') ? resolvedEmail : null,
      maskedEmail: resolvedEmail ? maskEmail(String(resolvedEmail)) : null,
      linkedProviders: linked,
      hasEmailLinked: linked.includes('email'),
      hasPassword: Boolean(acc.password_hash),
      twoFactorEnabled: Boolean(acc.two_factor_enabled),
      passwordlessLoginEnabled: Boolean(acc.passwordless_login_enabled),
      isTrustedDevice: isTrusted,
      hasBackupCodes: Number(bc?.cnt ?? 0) > 0,
      lockedMinutesRemaining: getLockedMinutesRemaining(acc.locked_until),
    });
  }

  // --- Send 6-digit OTP code ---
  if (method === 'POST' && path === '/api/auth/email/send-code') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; purpose?: string };
    let targetEmail = String(body.email ?? '').trim().toLowerCase();
    const purposeRaw = String(body.purpose ?? 'login');
    const allowedPurposes = ['signup', 'login', '2fa', 'link_email', 'email_change', 'password_set', 'password_reset', 'recover_id', 'reauth', '2fa_toggle'];
    const purpose = (allowedPurposes.includes(purposeRaw) ? purposeRaw : 'login') as Parameters<typeof createAndSendOtp>[3];

    let accountId: string | null = null;
    if (!targetEmail.includes('@') && (purpose === 'password_reset' || purpose === '2fa' || purpose === 'login')) {
      const acc = await findAccountByIdentifier(db, targetEmail);
      if (acc) {
        const ep = await db.prepare(`SELECT provider_email FROM account_providers WHERE account_id = ? AND provider = 'email' LIMIT 1`).bind(acc.id).first<{ provider_email: string }>();
        targetEmail = (ep?.provider_email || acc.email || '').toLowerCase();
        accountId = String(acc.id);
      }
    }
    if (!isValidEmail(targetEmail)) {
      return jsonResp(request, { ok: false, error: 'invalid_email' }, 400);
    }

    if (purpose === 'email_change' || purpose === 'link_email' || purpose === 'reauth' || purpose === 'password_set' || purpose === '2fa_toggle') {
      const auth = await getAuthenticatedAccount(db, request);
      if (!auth) return jsonResp(request, { ok: false, error: 'not_authenticated' }, 401);
      accountId = String(auth.row.id);

      // Block linking same email already used by Google/Discord on this account
      if (purpose === 'link_email') {
        const oauthProvs = await db
          .prepare(`SELECT provider_email FROM account_providers WHERE account_id = ? AND provider IN ('google', 'discord')`)
          .bind(accountId)
          .all<{ provider_email: string | null }>();
        if ((oauthProvs.results ?? []).some((p) => (p.provider_email ?? '').toLowerCase() === targetEmail)) {
          return jsonResp(request, { ok: false, error: 'same_as_oauth_email' }, 400);
        }
      }
    }

    const res = await createAndSendOtp(db, env, targetEmail, purpose, accountId);
    if (!res.ok) return jsonResp(request, { ok: false, error: res.error }, res.error === 'rate_limited' ? 429 : 503);
    return jsonResp(request, { ok: true });
  }

  // --- Verify OTP only (without creating session) ---
  if (method === 'POST' && path === '/api/auth/email/verify-code-only') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string };
    const ok = await verifyOtpAnyPurpose(db, String(body.email ?? ''), String(body.code ?? ''));
    return jsonResp(request, { ok, ...(ok ? {} : { error: 'invalid_code' }) }, ok ? 200 : 400);
  }

  // --- Register new account with email + password ---
  if (method === 'POST' && path === '/api/auth/register-email') {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      code?: string;
      password?: string;
      anonId?: string;
    };
    const email = String(body.email ?? '').trim().toLowerCase();
    const code = String(body.code ?? '').trim();
    const password = String(body.password ?? '');
    if (!isValidEmail(email)) return jsonResp(request, { error: 'invalid_email' }, 400);
    if (password.length < 8) return jsonResp(request, { error: 'weak_password' }, 400);

    const existing = await db
      .prepare(`SELECT account_id FROM account_providers WHERE LOWER(provider_email) = LOWER(?) LIMIT 1`)
      .bind(email)
      .first();
    if (existing) return jsonResp(request, { error: 'email_already_registered' }, 409);

    const ok = await verifyOtpAnyPurpose(db, email, code, ['signup', 'login']);
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);

    const accountId = `usr_${randomHex(10)}`;
    const userId = await pickInitialUserId(db, typeof body.anonId === 'string' ? body.anonId : null);
    const { hash, salt } = await hashPassword(password);
    const nowIso = new Date().toISOString();
    const isAdmin = userId === ADMIN_USER_ID || body.anonId === ADMIN_USER_ID ? 1 : 0;

    await db
      .prepare(
        `INSERT INTO accounts (
          id, user_id, display_name, email, anon_id, password_hash, password_salt, password_changed_at,
          two_factor_enabled, passwordless_login_enabled, needs_onboarding, is_admin, created_at, updated_at
        ) VALUES (?, ?, '', ?, ?, ?, ?, ?, 0, 0, 1, ?, ?, ?)`
      )
      .bind(accountId, userId, email, body.anonId?.trim() || null, hash, salt, nowIso, isAdmin, nowIso, nowIso)
      .run();
    await db
      .prepare(
        `INSERT INTO account_providers (account_id, provider, provider_subject, provider_email, created_at)
         VALUES (?, 'email', ?, ?, ?)`
      )
      .bind(accountId, email, email, nowIso)
      .run();

    const { token } = await createSessionToken(db, accountId, devInfo);
    const acc = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accountId).first<Record<string, any>>();
    await logSecurityEvent(db, accountId, 'login', 'メールアカウントを登録しました', 'Registered with email', devInfo.label);
    return jsonResp(
      request,
      { user: await formatAccountUser(db, acc!), sessionToken: token },
      200,
      { 'Set-Cookie': makeSessionCookie(token) }
    );
  }

  // --- Login with email/userId + password ---
  if (method === 'POST' && path === '/api/auth/login-password') {
    const body = (await request.json().catch(() => ({}))) as { identifier?: string; password?: string };
    const acc = await findAccountByIdentifier(db, String(body.identifier ?? ''));
    if (!acc) return jsonResp(request, { error: 'invalid_credentials' }, 401);

    const lockedMins = getLockedMinutesRemaining(acc.locked_until);
    if (lockedMins > 0) return jsonResp(request, { error: 'account_locked', lockedMinutesRemaining: lockedMins }, 429);

    if (!acc.password_hash || !acc.password_salt) {
      return jsonResp(request, { error: 'password_not_set' }, 400);
    }

    const { hash } = await hashPassword(String(body.password ?? ''), String(acc.password_salt));
    if (!constantTimeEq(hash, String(acc.password_hash))) {
      const lock = await recordAuthFailure(db, String(acc.id), Number(acc.failed_auth_attempts ?? 0));
      return jsonResp(
        request,
        { error: lock > 0 ? 'account_locked' : 'invalid_credentials', ...(lock > 0 ? { lockedMinutesRemaining: lock } : {}) },
        lock > 0 ? 429 : 401
      );
    }

    await clearAuthFailures(db, String(acc.id));

    // If 2FA is ON and this device is NOT trusted, require step-2 email code
    if (Boolean(acc.two_factor_enabled) && !(await isTrustedDeviceForAccount(db, request, String(acc.id)))) {
      const ep = await db.prepare(`SELECT provider_email FROM account_providers WHERE account_id = ? AND provider = 'email' LIMIT 1`).bind(acc.id).first<{ provider_email: string }>();
      const resolvedEmail = String(ep?.provider_email || acc.email || '');
      if (resolvedEmail) {
        await createAndSendOtp(db, env, resolvedEmail, '2fa', String(acc.id));
      }
      return jsonResp(request, { requires2FA: true, resolvedEmail });
    }

    const { token, isNewDevice } = await createSessionToken(db, String(acc.id), devInfo);
    await maybeSendNewDeviceLoginAlert(db, env, acc, devInfo.label, isNewDevice);
    const pendingDays = daysRemainingUntil(acc.deletion_scheduled_at);
    return jsonResp(
      request,
      {
        user: await formatAccountUser(db, acc),
        sessionToken: token,
        ...(pendingDays > 0 ? { pendingDeletion: true, daysRemaining: pendingDays } : {}),
      },
      200,
      { 'Set-Cookie': makeSessionCookie(token) }
    );
  }

  // --- Login with email 6-digit code (passwordless or 2FA step 2) ---
  if (method === 'POST' && path === '/api/auth/login-code') {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      code?: string;
      trustDevice?: boolean;
    };
    const email = String(body.email ?? '').trim().toLowerCase();
    const acc = await findAccountByIdentifier(db, email);
    if (!acc) return jsonResp(request, { error: 'invalid_code' }, 400);

    const lockedMins = getLockedMinutesRemaining(acc.locked_until);
    if (lockedMins > 0) return jsonResp(request, { error: 'account_locked', lockedMinutesRemaining: lockedMins }, 429);

    const ok = await verifyOtpAnyPurpose(db, email, String(body.code ?? ''), ['2fa', 'login'], String(acc.id));
    if (!ok) {
      const lock = await recordAuthFailure(db, String(acc.id), Number(acc.failed_auth_attempts ?? 0));
      return jsonResp(
        request,
        { error: lock > 0 ? 'account_locked' : 'invalid_code', ...(lock > 0 ? { lockedMinutesRemaining: lock } : {}) },
        lock > 0 ? 429 : 400
      );
    }

    await clearAuthFailures(db, String(acc.id));
    const { token, isNewDevice } = await createSessionToken(db, String(acc.id), devInfo);
    await maybeSendNewDeviceLoginAlert(db, env, acc, devInfo.label, isNewDevice);
    const headers: Record<string, string> = { 'Set-Cookie': makeSessionCookie(token) };
    let trustedDeviceToken: string | undefined;
    if (body.trustDevice) {
      trustedDeviceToken = await issueTrustedDevice(db, String(acc.id), devInfo.label);
      headers['Set-Cookie'] = `${makeSessionCookie(token)}, ${makeTrustedCookie(trustedDeviceToken)}`;
    }
    const pendingDays = daysRemainingUntil(acc.deletion_scheduled_at);
    return jsonResp(
      request,
      {
        user: await formatAccountUser(db, acc),
        sessionToken: token,
        trustedDeviceToken,
        ...(pendingDays > 0 ? { pendingDeletion: true, daysRemaining: pendingDays } : {}),
      },
      200,
      headers
    );
  }

  // --- Login with single-use emergency backup code ---
  if (method === 'POST' && path === '/api/auth/login-backup-code') {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      backupCode?: string;
      trustDevice?: boolean;
    };
    const acc = await findAccountByIdentifier(db, String(body.email ?? ''));
    if (!acc) return jsonResp(request, { error: 'invalid_backup_code' }, 400);

    const lockedMins = getLockedMinutesRemaining(acc.locked_until);
    if (lockedMins > 0) return jsonResp(request, { error: 'account_locked', lockedMinutesRemaining: lockedMins }, 429);

    const cleanCode = String(body.backupCode ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const formatted = cleanCode.length === 8 ? `${cleanCode.slice(0, 4)}-${cleanCode.slice(4, 8)}` : String(body.backupCode ?? '').trim().toUpperCase();
    const codeHash = await sha256Hex(`${acc.id}:backup:${formatted}`);
    const hit = await db
      .prepare(`SELECT id FROM account_backup_codes WHERE account_id = ? AND code_hash = ? AND used_at IS NULL LIMIT 1`)
      .bind(acc.id, codeHash)
      .first<{ id: number }>();
    if (!hit) {
      const lock = await recordAuthFailure(db, String(acc.id), Number(acc.failed_auth_attempts ?? 0));
      return jsonResp(
        request,
        { error: lock > 0 ? 'account_locked' : 'invalid_backup_code', ...(lock > 0 ? { lockedMinutesRemaining: lock } : {}) },
        lock > 0 ? 429 : 400
      );
    }

    await db.prepare(`UPDATE account_backup_codes SET used_at = ? WHERE id = ?`).bind(new Date().toISOString(), hit.id).run();
    await clearAuthFailures(db, String(acc.id));
    const { token, isNewDevice } = await createSessionToken(db, String(acc.id), devInfo);
    await maybeSendNewDeviceLoginAlert(db, env, acc, devInfo.label, isNewDevice);
    let trustedDeviceToken: string | undefined;
    if (body.trustDevice) {
      trustedDeviceToken = await issueTrustedDevice(db, String(acc.id), devInfo.label);
    }
    const pendingDays = daysRemainingUntil(acc.deletion_scheduled_at);
    return jsonResp(
      request,
      {
        user: await formatAccountUser(db, acc),
        sessionToken: token,
        trustedDeviceToken,
        ...(pendingDays > 0 ? { pendingDeletion: true, daysRemaining: pendingDays } : {}),
      },
      200,
      { 'Set-Cookie': makeSessionCookie(token) }
    );
  }

  // --- Legacy email verify-code compatibility ---
  if (method === 'POST' && path === '/api/auth/email/verify-code') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string; anonId?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const ok = await verifyOtpAnyPurpose(db, email, String(body.code ?? ''), ['login', 'signup']);
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);
    let acc = await findAccountByIdentifier(db, email);
    if (!acc) {
      const accountId = `usr_${randomHex(10)}`;
      const userId = await pickInitialUserId(db, body.anonId ?? null);
      const nowIso = new Date().toISOString();
      await db
        .prepare(`INSERT INTO accounts (id, user_id, display_name, email, anon_id, needs_onboarding, created_at, updated_at) VALUES (?, ?, '', ?, ?, 1, ?, ?)`)
        .bind(accountId, userId, email, body.anonId?.trim() || null, nowIso, nowIso)
        .run();
      await db
        .prepare(`INSERT INTO account_providers (account_id, provider, provider_subject, provider_email, created_at) VALUES (?, 'email', ?, ?, ?)`)
        .bind(accountId, email, email, nowIso)
        .run();
      acc = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accountId).first<Record<string, any>>();
    }
    const { token } = await createSessionToken(db, String(acc!.id), devInfo);
    return jsonResp(
      request,
      { user: await formatAccountUser(db, acc!), sessionToken: token },
      200,
      { 'Set-Cookie': makeSessionCookie(token) }
    );
  }

  // --- OAuth start ---
  const oauthStartMatch = path.match(/^\/api\/auth\/oauth\/(google|discord)\/start$/);
  if (method === 'GET' && oauthStartMatch) {
    const provider = oauthStartMatch[1] as Exclude<AuthProviderId, 'email'>;
    const cfg = getOAuthClientConfig(env, provider);
    if (!cfg.clientId || !cfg.clientSecret) {
      return oauthHtmlResult(false, `${provider} ログインの環境設定が完了していません。`);
    }
    const rawClient = url.searchParams.get('client');
    const clientType = rawClient === 'app' ? 'app' : 'web';
    const rawMode = url.searchParams.get('mode') || 'login';
    const isDiscordVerify =
      rawMode === 'discord_verify' || url.searchParams.get('return_to') === 'discord_verify';
    const reqLang = url.searchParams.get('lang') === 'en' ? 'en' : 'ja';
    const verifyPrefix = `/${reqLang === 'en' ? 'en' : 'jp'}/discord-verify`;
    const verifyToken = (url.searchParams.get('verify_token') || '').trim();
    const mode = rawMode === 'link' ? 'link' : 'login';
    const confirmMerge = url.searchParams.get('confirmMerge') === '1';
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
        linkAccountId = auth ? String(auth.row.id) : null;
      }
      if (!linkAccountId) {
        if (isDiscordVerify) {
          return Response.redirect(`${url.origin}${verifyPrefix}?discord_error=access_denied`, 302);
        }
        return oauthHtmlResult(false, '連携前にログインしてください。');
      }
    }

    const state = randomHex(20);
    const nowIso = new Date().toISOString();
    const expiresIso = new Date(Date.now() + OAUTH_STATE_TTL_MS).toISOString();
    const langField = confirmMerge ? 'merge' : reqLang;
    const extraJson = isDiscordVerify
      ? JSON.stringify({ discordVerify: true, lang: reqLang, verifyToken: verifyToken || null })
      : null;
    await db
      .prepare(
        `INSERT INTO account_oauth_states (state, poll_id, provider, mode, client_type, account_id, anon_id, lang, status, extra_json, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      )
      .bind(state, pollId, provider, mode, clientType, linkAccountId, anonId, langField, extraJson, expiresIso, nowIso)
      .run();

    const redirectUri = `${url.origin}/api/auth/oauth/${provider}/callback`;
    const authUrl = new URL(cfg.authUrl);
    authUrl.searchParams.set('client_id', cfg.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', cfg.scope);
    authUrl.searchParams.set('state', state);
    if (provider === 'google') authUrl.searchParams.set('prompt', 'select_account');
    return Response.redirect(authUrl.toString(), 302);
  }

  // --- OAuth callback ---
  const oauthCbMatch = path.match(/^\/api\/auth\/oauth\/(google|discord)\/callback$/);
  if (method === 'GET' && oauthCbMatch) {
    const provider = oauthCbMatch[1] as Exclude<AuthProviderId, 'email'>;
    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';
    const oauthError = url.searchParams.get('error') || '';
    if (!state) return oauthHtmlResult(false, '認証情報が不足しています。');

    const stRow = await db
      .prepare(`SELECT * FROM account_oauth_states WHERE state = ? AND provider = ? AND status = 'pending' AND expires_at > ?`)
      .bind(state, provider, new Date().toISOString())
      .first<Record<string, any>>();
    if (!stRow) return oauthHtmlResult(false, '認証セッションの有効期限が切れました。もう一度お試しください。');

    let extra: { discordVerify?: boolean; lang?: string; verifyToken?: string | null } | null = null;
    if (stRow.extra_json) {
      try {
        extra = JSON.parse(String(stRow.extra_json));
      } catch {
        extra = null;
      }
    }
    const isDiscordVerify = Boolean(extra?.discordVerify && provider === 'discord');
    const vLang = extra?.lang === 'en' ? 'en' : 'ja';
    const vPrefix = `/${vLang === 'en' ? 'en' : 'jp'}/discord-verify`;
    const redirectVerifyErr = (errCode: string) =>
      Response.redirect(`${url.origin}${vPrefix}?discord_error=${encodeURIComponent(errCode)}`, 302);

    if (oauthError || !code) {
      await db.prepare(`UPDATE account_oauth_states SET status = 'error', result_error = ? WHERE state = ?`).bind(oauthError || 'access_denied', state).run();
      if (isDiscordVerify) return redirectVerifyErr('access_denied');
      return oauthHtmlResult(false, '認証がキャンセルされたか、認証情報が不足しています。');
    }

    let verifyGuildId: string | null = null;
    if (isDiscordVerify && extra?.verifyToken) {
      const secret = (env.DISCORD_PUBLIC_KEY || env.DISCORD_BOT_TOKEN || '').trim();
      const verifiedTok = await verifyDiscordVerifyToken(secret, extra.verifyToken);
      if (!verifiedTok) {
        await db.prepare(`UPDATE account_oauth_states SET status = 'error', result_error = 'expired_token' WHERE state = ?`).bind(state).run();
        return redirectVerifyErr('expired_token');
      }
      verifyGuildId = verifiedTok.guildId || null;
    }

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
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
      });
      const tokJson = (await tokRes.json()) as { access_token?: string };
      accessToken = tokJson.access_token || '';
    } catch {
      accessToken = '';
    }
    if (!accessToken) {
      await db.prepare(`UPDATE account_oauth_states SET status = 'error', result_error = 'token_exchange_failed' WHERE state = ?`).bind(state).run();
      if (isDiscordVerify) return redirectVerifyErr('oauth_failed');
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

    const nowIso = new Date().toISOString();
    const confirmMerge = stRow.lang === 'merge';
    const oauthDevInfo =
      stRow.client_type === 'app'
        ? { label: 'MOUSE DECK アプリ (Windows)', platform: 'app' as const }
        : devInfo;
    let accountId = '';

    // 1) Check if this OAuth provider subject is already linked
    const existingProv = await db
      .prepare(
        `SELECT ap.account_id FROM account_providers ap
         JOIN accounts a ON a.id = ap.account_id
         WHERE ap.provider = ? AND ap.provider_subject = ? AND a.deleted_at IS NULL`
      )
      .bind(provider, subject)
      .first<{ account_id: string }>();

    if (stRow.mode === 'link' && stRow.account_id) {
      const targetId = String(stRow.account_id);
      if (existingProv && existingProv.account_id !== targetId) {
        await db.prepare(`UPDATE account_oauth_states SET status = 'error', result_error = 'provider_already_used' WHERE state = ?`).bind(state).run();
        if (isDiscordVerify) return redirectVerifyErr('discord_already_linked');
        return oauthHtmlResult(false, 'この外部アカウントはすでに別のアカウントに連携されています。');
      }
      // If linking OAuth whose email matches the account's own 'email' slot, prompt merge confirmation!
      const sameEmailSlot = email
        ? await db
            .prepare(`SELECT id FROM account_providers WHERE account_id = ? AND provider = 'email' AND LOWER(provider_email) = LOWER(?) LIMIT 1`)
            .bind(targetId, email)
            .first()
        : null;
      if (sameEmailSlot && !confirmMerge && !isDiscordVerify) {
        const acc = await db.prepare(`SELECT user_id FROM accounts WHERE id = ?`).bind(targetId).first<{ user_id: string }>();
        const payload = JSON.stringify({ mergeRequired: true, provider, email, existingUserId: acc?.user_id ?? '' });
        await db.prepare(`UPDATE account_oauth_states SET status = 'merge_required', result_error = ? WHERE state = ?`).bind(payload, state).run();
        return oauthHtmlResult(true, '統合確認のため、元の画面へお戻りください。', { status: 'merge_required', provider, email });
      }
      if (sameEmailSlot && confirmMerge) {
        await db.prepare(`DELETE FROM account_providers WHERE account_id = ? AND provider = 'email'`).bind(targetId).run();
        await db.prepare(`UPDATE accounts SET password_hash = NULL, password_salt = NULL, two_factor_enabled = 0, passwordless_login_enabled = 0, updated_at = ? WHERE id = ?`).bind(nowIso, targetId).run();
      }
      await db
        .prepare(`INSERT OR REPLACE INTO account_providers (account_id, provider, provider_subject, provider_email, created_at) VALUES (?, ?, ?, ?, ?)`)
        .bind(targetId, provider, subject, email, nowIso)
        .run();
      await logSecurityEvent(db, targetId, sameEmailSlot ? 'provider_linked' : 'provider_linked', `${provider === 'google' ? 'Google' : 'Discord'} を連携しました`, `Linked ${provider}`, oauthDevInfo.label);
      accountId = targetId;
      const targetAcc = await db.prepare(`SELECT email FROM accounts WHERE id = ?`).bind(targetId).first<{ email: string | null }>();
      if (targetAcc?.email) {
        runInBg(
          ctx,
          sendTemplatedEmail(
            env,
            targetAcc.email,
            buildSecurityAlertEmail(sameEmailSlot ? 'provider_merged' : 'provider_linked', { provider: provider === 'google' ? 'Google' : 'Discord' }, vLang),
            vLang
          )
        );
      }
    } else if (existingProv?.account_id) {
      accountId = existingProv.account_id;
      if (stRow.anon_id) {
        await db.prepare(`UPDATE accounts SET anon_id = COALESCE(anon_id, ?), updated_at = ? WHERE id = ?`).bind(String(stRow.anon_id), nowIso, accountId).run();
      }
    } else {
      // Check if an active EMAIL-slot account already exists with this exact email address -> ask merge!
      const emailOwner = email
        ? await db
            .prepare(
              `SELECT a.id, a.user_id, a.email FROM account_providers ap
               JOIN accounts a ON a.id = ap.account_id
               WHERE ap.provider = 'email' AND LOWER(ap.provider_email) = LOWER(?) AND a.deleted_at IS NULL LIMIT 1`
            )
            .bind(email)
            .first<{ id: string; user_id: string; email: string | null }>()
        : null;
      if (emailOwner && !confirmMerge && !isDiscordVerify) {
        const payload = JSON.stringify({ mergeRequired: true, provider, email, existingUserId: emailOwner.user_id });
        await db.prepare(`UPDATE account_oauth_states SET status = 'merge_required', result_error = ? WHERE state = ?`).bind(payload, state).run();
        return oauthHtmlResult(true, '同じメールアドレスのアカウントが見つかりました。元の画面で統合を確認してください。', { status: 'merge_required', provider, email });
      }
      if (emailOwner && (confirmMerge || isDiscordVerify)) {
        accountId = emailOwner.id;
        if (confirmMerge) {
          await db.prepare(`DELETE FROM account_providers WHERE account_id = ? AND provider = 'email'`).bind(accountId).run();
          await db
            .prepare(`UPDATE accounts SET password_hash = NULL, password_salt = NULL, two_factor_enabled = 0, passwordless_login_enabled = 0, updated_at = ? WHERE id = ?`)
            .bind(nowIso, accountId)
            .run();
        }
        await db
          .prepare(`INSERT OR REPLACE INTO account_providers (account_id, provider, provider_subject, provider_email, created_at) VALUES (?, ?, ?, ?, ?)`)
          .bind(accountId, provider, subject, email, nowIso)
          .run();
        await logSecurityEvent(db, accountId, 'provider_linked', `${provider === 'google' ? 'Google' : 'Discord'} へ${confirmMerge ? '統合' : '連携'}しました`, `${confirmMerge ? 'Merged into' : 'Linked'} ${provider}`, oauthDevInfo.label);
        if (email) {
          runInBg(
            ctx,
            sendTemplatedEmail(env, email, buildSecurityAlertEmail(confirmMerge ? 'provider_merged' : 'provider_linked', { provider: provider === 'google' ? 'Google' : 'Discord' }, vLang), vLang)
          );
        }
      } else {
        // Brand-new external account -> NO password required, needs_onboarding = 1
        accountId = `usr_${randomHex(10)}`;
        const userId = await pickInitialUserId(db, stRow.anon_id ? String(stRow.anon_id) : null);
        const isAdmin = userId === ADMIN_USER_ID || String(stRow.anon_id ?? '') === ADMIN_USER_ID ? 1 : 0;
        await db
          .prepare(
            `INSERT INTO accounts (id, user_id, display_name, email, anon_id, needs_onboarding, is_admin, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
          )
          .bind(accountId, userId, (displayName ?? '').trim().slice(0, 32), email, stRow.anon_id ? String(stRow.anon_id) : null, isAdmin, nowIso, nowIso)
          .run();
        await db
          .prepare(`INSERT INTO account_providers (account_id, provider, provider_subject, provider_email, created_at) VALUES (?, ?, ?, ?, ?)`)
          .bind(accountId, provider, subject, email, nowIso)
          .run();
      }
    }

    const { token, isNewDevice } = await createSessionToken(db, accountId, oauthDevInfo);
    if (stRow.mode !== 'link') {
      const loginAcc = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accountId).first<Record<string, any>>();
      if (loginAcc) {
        await maybeSendNewDeviceLoginAlert(db, env, loginAcc, oauthDevInfo.label, isNewDevice);
      }
    }
    await db.prepare(`UPDATE account_oauth_states SET status = 'complete', result_token = ? WHERE state = ?`).bind(token, state).run();
    if (isDiscordVerify) {
      const roleRes = await grantDiscordVerifyRolesForAccount(db, env, accountId, subject, verifyGuildId, null, vLang);
      if (roleRes.ok && roleRes.newlyAddedRoles.length > 0 && roleRes.channelId) {
        runInBg(ctx, postDiscordVerifyPublicNotice(env, roleRes.channelId, subject, roleRes.newlyAddedRoles, vLang));
      }
      const targetUrl =
        roleRes.error === 'not_in_guild'
          ? `${url.origin}${vPrefix}?discord_error=not_in_guild`
          : `${url.origin}${vPrefix}?discord_verified=1&roles=${encodeURIComponent(roleRes.roles.join(','))}`;
      return new Response(null, {
        status: 302,
        headers: {
          Location: targetUrl,
          'Set-Cookie': makeSessionCookie(token),
        },
      });
    }
    return oauthHtmlResult(
      true,
      stRow.client_type === 'app' ? 'このタブを閉じて MOUSE DECK アプリへお戻りください。' : 'ログインしました。',
      { status: 'complete' }
    );
  }

  // --- OAuth polling (app & web popup) ---
  if (method === 'GET' && path === '/api/auth/oauth/poll') {
    const pollId = (url.searchParams.get('pollId') || '').trim();
    if (!pollId) return jsonResp(request, { status: 'pending' });
    const st = await db
      .prepare(`SELECT status, result_token, result_error FROM account_oauth_states WHERE poll_id = ? ORDER BY created_at DESC LIMIT 1`)
      .bind(pollId)
      .first<{ status: string; result_token: string | null; result_error: string | null }>();
    if (!st) return jsonResp(request, { status: 'pending' });
    if (st.status === 'merge_required' && st.result_error) {
      try {
        const info = JSON.parse(st.result_error) as { provider: string; email: string; existingUserId: string };
        return jsonResp(request, { status: 'merge_required', ...info });
      } catch {
        return jsonResp(request, { status: 'error', error: 'merge_failed' });
      }
    }
    if (st.status === 'error') return jsonResp(request, { status: 'error', error: st.result_error || 'oauth_failed' });
    if (st.status === 'complete' && st.result_token) {
      const h = await sha256Hex(st.result_token);
      const row = await db
        .prepare(`SELECT a.*, s.reauthenticated_at FROM account_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ?`)
        .bind(h)
        .first<Record<string, any>>();
      if (!row) return jsonResp(request, { status: 'error', error: 'session_missing' });
      const pendingDays = daysRemainingUntil(row.deletion_scheduled_at);
      return jsonResp(
        request,
        {
          status: pendingDays > 0 ? 'pending_deletion' : 'complete',
          sessionToken: st.result_token,
          user: await formatAccountUser(db, row, row.reauthenticated_at),
          needsOnboarding: Boolean(row.needs_onboarding),
          ...(pendingDays > 0 ? { daysRemaining: pendingDays } : {}),
        },
        200,
        { 'Set-Cookie': makeSessionCookie(st.result_token) }
      );
    }
    return jsonResp(request, { status: 'pending' });
  }

  // --- Recovery: email hint by User ID (unauthenticated) ---
  if (method === 'POST' && path === '/api/auth/recovery/email-hint') {
    const body = (await request.json().catch(() => ({}))) as { userId?: string };
    const acc = await findAccountByIdentifier(db, String(body.userId ?? ''));
    if (!acc) return jsonResp(request, { found: false });
    const provs = await db
      .prepare(`SELECT provider FROM account_providers WHERE account_id = ?`)
      .bind(acc.id)
      .all<{ provider: AuthProviderId }>();
    const oauthProviders = Array.from(new Set((provs.results ?? []).map((p) => p.provider).filter((p) => p !== 'email')));
    const maskedEmail = acc.email ? maskEmail(String(acc.email)) : undefined;
    return jsonResp(request, { found: true, maskedEmail, oauthProviders });
  }

  // --- Recovery: User ID by Email + Code ---
  if (method === 'POST' && path === '/api/auth/recovery/user-id') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const ok = await verifyOtpAnyPurpose(db, email, String(body.code ?? ''), ['recover_id', 'login']);
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);
    const acc = await findAccountByIdentifier(db, email);
    if (!acc) return jsonResp(request, { error: 'not_found' }, 404);
    await sendTemplatedEmail(env, email, buildUserIdReminderEmail(String(acc.user_id), 'ja'), 'ja');
    return jsonResp(request, { userId: String(acc.user_id) });
  }

  // --- Recovery: Reset password with 6-digit code (24h cooldown from last change) ---
  if (method === 'POST' && path === '/api/auth/recovery/reset-password') {
    const body = (await request.json().catch(() => ({}))) as { identifier?: string; code?: string; newPassword?: string };
    const acc = await findAccountByIdentifier(db, String(body.identifier ?? ''));
    if (!acc) return jsonResp(request, { error: 'not_found' }, 404);

    const ep = await db.prepare(`SELECT provider_email FROM account_providers WHERE account_id = ? AND provider = 'email' LIMIT 1`).bind(acc.id).first<{ provider_email: string }>();
    if (!ep?.provider_email) return jsonResp(request, { error: 'oauth_only_account' }, 400);

    if (acc.password_changed_at) {
      const elapsed = Date.now() - Date.parse(String(acc.password_changed_at));
      if (elapsed < PASSWORD_COOLDOWN_MS) {
        const cooldownHours = Math.max(1, Math.ceil((PASSWORD_COOLDOWN_MS - elapsed) / (60 * 60 * 1000)));
        return jsonResp(request, { error: 'password_cooldown', cooldownHours }, 429);
      }
    }
    const newPassword = String(body.newPassword ?? '');
    if (newPassword.length < 8) return jsonResp(request, { error: 'weak_password' }, 400);

    const ok = await verifyOtpAnyPurpose(db, ep.provider_email, String(body.code ?? ''), ['password_reset', 'login'], String(acc.id));
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);

    const { hash, salt } = await hashPassword(newPassword);
    const nowIso = new Date().toISOString();
    await db
      .prepare(`UPDATE accounts SET password_hash = ?, password_salt = ?, password_changed_at = ?, failed_auth_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`)
      .bind(hash, salt, nowIso, nowIso, acc.id)
      .run();
    // Revoke all sessions on password reset for enterprise security
    await db.prepare(`DELETE FROM account_sessions WHERE account_id = ?`).bind(acc.id).run();
    await logSecurityEvent(db, String(acc.id), 'password_changed', 'パスワードを再設定しました', 'Password reset', devInfo.label);
    runInBg(ctx, sendTemplatedEmail(env, ep.provider_email, buildSecurityAlertEmail('password_changed', {}, 'ja'), 'ja'));
    return jsonResp(request, { ok: true });
  }

  // --- Logout ---
  if (method === 'POST' && path === '/api/auth/logout') {
    const auth = await getAuthenticatedAccount(db, request);
    if (auth) await db.prepare(`DELETE FROM account_sessions WHERE token_hash = ?`).bind(auth.tokenHash).run();
    return jsonResp(request, { ok: true }, 200, { 'Set-Cookie': makeSessionCookie('', 0) });
  }

  // --- Check User ID availability ---
  if (method === 'GET' && path === '/api/auth/check-user-id') {
    const candidate = (url.searchParams.get('userId') || '').trim();
    if (!isValidUserIdFormat(candidate)) return jsonResp(request, { valid: false, available: false, reason: 'format' });
    if (isReservedUserId(candidate)) return jsonResp(request, { valid: false, available: false, reason: 'reserved' });
    const auth = await getAuthenticatedAccount(db, request);
    const existing = await db
      .prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`)
      .bind(candidate)
      .first<{ id: string }>();
    if (existing && (!auth || existing.id !== auth.row.id)) {
      return jsonResp(request, { valid: true, available: false, reason: 'taken' });
    }
    if (auth && !auth.row.needs_onboarding && auth.row.user_id_last_changed_at && existing?.id !== auth.row.id) {
      const elapsed = Date.now() - Date.parse(String(auth.row.user_id_last_changed_at));
      if (elapsed < USER_ID_COOLDOWN_MS) {
        return jsonResp(request, {
          valid: true,
          available: false,
          reason: 'cooldown',
          cooldownDaysRemaining: Math.max(1, Math.ceil((USER_ID_COOLDOWN_MS - elapsed) / (24 * 60 * 60 * 1000))),
        });
      }
    }
    return jsonResp(request, { valid: true, available: true });
  }

  // === Authenticated routes below ===
  const auth = await getAuthenticatedAccount(db, request);
  if (!auth) return jsonResp(request, { error: 'not_authenticated' }, 401);
  const accId = String(auth.row.id);

  // --- Cancel 7-day deletion ---
  if (method === 'POST' && path === '/api/auth/cancel-deletion') {
    const nowIso = new Date().toISOString();
    await db
      .prepare(`UPDATE accounts SET deletion_requested_at = NULL, deletion_scheduled_at = NULL, updated_at = ? WHERE id = ?`)
      .bind(nowIso, accId)
      .run();
    await logSecurityEvent(db, accId, 'deletion_cancelled', 'アカウント削除をキャンセルしました', 'Deletion cancelled', devInfo.label);
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Submit suspension appeal (1 time per suspension) ---
  if (method === 'POST' && path === '/api/auth/suspension-appeal') {
    if (!auth.row.banned_at) return jsonResp(request, { error: 'not_suspended' }, 400);
    if (auth.row.ban_appeal_at) return jsonResp(request, { error: 'appeal_already_submitted' }, 409);
    const body = (await request.json().catch(() => ({}))) as { appealText?: string };
    const text = String(body.appealText ?? '').trim().slice(0, 2000);
    if (!text) return jsonResp(request, { error: 'empty_message' }, 400);

    const nowIso = new Date().toISOString();
    const seqRow = await db.prepare(`SELECT COALESCE(MAX(seq_no), 0) + 1 AS next_seq FROM support_tickets`).first<{ next_seq: number }>();
    const ticketId = generateTicketId('other');
    await db
      .prepare(
        `INSERT INTO support_tickets (id, seq_no, account_id, category, subject, language, status, is_ban_appeal, unread_by_user, unread_by_admin, created_at, updated_at)
         VALUES (?, ?, ?, 'other', 'アカウント凍結に対する異議申し立て', 'ja', 'open', 1, 0, 1, ?, ?)`
      )
      .bind(ticketId, Number(seqRow?.next_seq ?? 1), accId, nowIso, nowIso)
      .run();
    await db
      .prepare(`INSERT INTO support_ticket_messages (id, ticket_id, sender, sender_label, body, attachments_json, created_at) VALUES (?, ?, 'user', ?, ?, '[]', ?)`)
      .bind(`msg_${randomHex(6)}`, ticketId, String(auth.row.display_name || auth.row.user_id), text, nowIso)
      .run();
    await db
      .prepare(`UPDATE accounts SET ban_appeal_text = ?, ban_appeal_at = ?, ban_appeal_ticket_id = ?, updated_at = ? WHERE id = ?`)
      .bind(text, nowIso, ticketId, nowIso, accId)
      .run();
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Initial onboarding (does NOT consume 7-day User ID cooldown!) ---
  if (method === 'POST' && path === '/api/auth/onboarding') {
    const body = (await request.json().catch(() => ({}))) as { displayName?: string; userId?: string };
    const nextDisplay = String(body.displayName ?? '').trim().slice(0, 32);
    const nextUserId = String(body.userId ?? auth.row.user_id).trim();
    if (!isValidUserIdFormat(nextUserId)) return jsonResp(request, { error: 'invalid_user_id' }, 400);
    if (isReservedUserId(nextUserId)) return jsonResp(request, { error: 'reserved_user_id' }, 400);

    const existing = await db.prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`).bind(nextUserId).first<{ id: string }>();
    if (existing && existing.id !== accId) return jsonResp(request, { error: 'user_id_taken' }, 409);

    const oldUserId = String(auth.row.user_id);
    const nowIso = new Date().toISOString();
    await db
      .prepare(`UPDATE accounts SET user_id = ?, display_name = ?, needs_onboarding = 0, updated_at = ? WHERE id = ?`)
      .bind(nextUserId, nextDisplay, nowIso, accId)
      .run();
    if (oldUserId !== nextUserId) {
      await mergeAndWipeOldAnonId(db, nextUserId, oldUserId, accId);
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    if (updated?.email) {
      runInBg(ctx, sendTemplatedEmail(env, String(updated.email), buildWelcomeEmail(nextUserId, nextDisplay, 'ja'), 'ja'));
    }
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Reauthenticate (sudo mode for sensitive actions) ---
  if (method === 'POST' && path === '/api/auth/reauthenticate') {
    const body = (await request.json().catch(() => ({}))) as { password?: string; code?: string };
    let ok = false;
    if (body.password && auth.row.password_hash && auth.row.password_salt) {
      const { hash } = await hashPassword(body.password, String(auth.row.password_salt));
      ok = constantTimeEq(hash, String(auth.row.password_hash));
    } else if (body.code && auth.row.email) {
      ok = await verifyOtpAnyPurpose(db, String(auth.row.email), body.code, ['reauth', '2fa', '2fa_toggle', 'login'], accId);
    }
    if (!ok) return jsonResp(request, { error: 'invalid_verification' }, 401);
    const nowIso = new Date().toISOString();
    await db.prepare(`UPDATE account_sessions SET reauthenticated_at = ? WHERE token_hash = ?`).bind(nowIso, auth.tokenHash).run();
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, nowIso) });
  }

  // --- Update profile ---
  if (method === 'PATCH' && path === '/api/auth/profile') {
    const body = (await request.json().catch(() => ({}))) as { userId?: string; displayName?: string };
    let nextUserId = String(auth.row.user_id);
    let nextChangedAt = auth.row.user_id_last_changed_at ? String(auth.row.user_id_last_changed_at) : null;
    const nowIso = new Date().toISOString();

    if (typeof body.userId === 'string' && body.userId.trim() && body.userId.trim() !== nextUserId) {
      const cand = body.userId.trim();
      if (!isValidUserIdFormat(cand) || isReservedUserId(cand)) return jsonResp(request, { error: 'invalid_user_id' }, 400);
      if (nextChangedAt && !auth.row.needs_onboarding) {
        const elapsed = Date.now() - Date.parse(nextChangedAt);
        if (elapsed < USER_ID_COOLDOWN_MS) return jsonResp(request, { error: 'cooldown' }, 429);
      }
      const dup = await db.prepare(`SELECT id FROM accounts WHERE LOWER(user_id) = LOWER(?)`).bind(cand).first<{ id: string }>();
      if (dup && dup.id !== accId) return jsonResp(request, { error: 'user_id_taken' }, 409);
      await db.prepare(`INSERT INTO user_id_history (account_id, old_user_id, new_user_id, changed_at) VALUES (?, ?, ?, ?)`).bind(accId, nextUserId, cand, nowIso).run();
      nextUserId = cand;
      nextChangedAt = nowIso;
    }

    const prevUserId = String(auth.row.user_id);
    const nextDisplay = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 32) : String(auth.row.display_name ?? '');
    await db
      .prepare(`UPDATE accounts SET user_id = ?, display_name = ?, user_id_last_changed_at = ?, updated_at = ? WHERE id = ?`)
      .bind(nextUserId, nextDisplay, nextChangedAt, nowIso, accId)
      .run();
    if (prevUserId !== nextUserId) {
      await mergeAndWipeOldAnonId(db, nextUserId, prevUserId, accId);
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Claim app identity (merge & permanently wipe pre-login temp anon ID into account user_id) ---
  if (method === 'POST' && path === '/api/auth/claim-app-identity') {
    const body = (await request.json().catch(() => ({}))) as { oldAnonId?: string | null };
    const targetUserId = String(auth.row.user_id);
    const oldAnonId = String(body.oldAnonId ?? '').trim();
    const storedAnonId = auth.row.anon_id ? String(auth.row.anon_id).trim() : '';
    if (oldAnonId && oldAnonId !== targetUserId) {
      await mergeAndWipeOldAnonId(db, targetUserId, oldAnonId, accId);
    }
    if (storedAnonId && storedAnonId !== targetUserId) {
      await mergeAndWipeOldAnonId(db, targetUserId, storedAnonId, accId);
    }
    await db.prepare(`UPDATE accounts SET anon_id = ?, updated_at = ? WHERE id = ?`).bind(targetUserId, new Date().toISOString(), accId).run();
    return jsonResp(request, { ok: true, userId: targetUserId });
  }

  // --- Update synced notification & cloud settings preferences ---
  if (method === 'PATCH' && (path === '/api/auth/preferences' || path === '/api/auth/preferences/notifications')) {
    const body = (await request.json().catch(() => ({}))) as {
      emailNewsNotificationsEnabled?: boolean;
      discordTicketDmEnabled?: boolean;
      newDeviceLoginAlertEnabled?: boolean;
      cloudSettingsSyncEnabled?: boolean;
    };
    const news = typeof body.emailNewsNotificationsEnabled === 'boolean' ? (body.emailNewsNotificationsEnabled ? 1 : 0) : (auth.row.pref_email_news !== 0 ? 1 : 0);
    const dm = typeof body.discordTicketDmEnabled === 'boolean' ? (body.discordTicketDmEnabled ? 1 : 0) : (auth.row.pref_discord_dm !== 0 ? 1 : 0);
    const alert = typeof body.newDeviceLoginAlertEnabled === 'boolean' ? (body.newDeviceLoginAlertEnabled ? 1 : 0) : (auth.row.pref_login_alert !== 0 ? 1 : 0);
    const cloudSync = typeof body.cloudSettingsSyncEnabled === 'boolean' ? (body.cloudSettingsSyncEnabled ? 1 : 0) : (auth.row.pref_cloud_settings_sync ? 1 : 0);
    await db
      .prepare(`UPDATE accounts SET pref_email_news = ?, pref_discord_dm = ?, pref_login_alert = ?, pref_cloud_settings_sync = ?, updated_at = ? WHERE id = ?`)
      .bind(news, dm, alert, cloudSync, new Date().toISOString(), accId)
      .run();
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Set notification email from already linked provider ---
  if (method === 'POST' && path === '/api/auth/email/set-from-linked') {
    const body = (await request.json().catch(() => ({}))) as { email?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const prov = await db
      .prepare(`SELECT provider_email FROM account_providers WHERE account_id = ? AND LOWER(provider_email) = LOWER(?) LIMIT 1`)
      .bind(accId, email)
      .first();
    if (!prov) return jsonResp(request, { error: 'email_not_linked' }, 400);
    const oldEmail = auth.row.email ? String(auth.row.email) : null;
    await db.prepare(`UPDATE accounts SET email = ?, updated_at = ? WHERE id = ?`).bind(email, new Date().toISOString(), accId).run();
    if (oldEmail && oldEmail !== email) {
      runInBg(ctx, sendTemplatedEmail(env, oldEmail, buildSecurityAlertEmail('email_changed_old', { newEmail: email }, 'ja'), 'ja'));
      runInBg(ctx, sendTemplatedEmail(env, email, buildSecurityAlertEmail('email_changed_new', {}, 'ja'), 'ja'));
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Notification email change confirm ---
  if (method === 'POST' && path === '/api/auth/email/change-confirm') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!isValidEmail(email)) return jsonResp(request, { error: 'invalid_email' }, 400);
    const ok = await verifyOtpAnyPurpose(db, email, String(body.code ?? ''), ['email_change'], accId);
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);
    const oldEmail = auth.row.email ? String(auth.row.email) : null;
    const nowIso = new Date().toISOString();
    await db.prepare(`UPDATE accounts SET email = ?, updated_at = ? WHERE id = ?`).bind(email, nowIso, accId).run();
    await logSecurityEvent(db, accId, 'email_changed', '通知用メールアドレスを変更しました', 'Notification email changed', devInfo.label);
    if (oldEmail && oldEmail !== email) {
      runInBg(ctx, sendTemplatedEmail(env, oldEmail, buildSecurityAlertEmail('email_changed_old', { newEmail: email }, 'ja'), 'ja'));
    }
    runInBg(ctx, sendTemplatedEmail(env, email, buildSecurityAlertEmail('email_changed_new', {}, 'ja'), 'ja'));
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Link distinct Email provider (automatically enables 2FA!) ---
  if (method === 'POST' && path === '/api/auth/providers/email/link') {
    const body = (await request.json().catch(() => ({}))) as { email?: string; code?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!isValidEmail(email)) return jsonResp(request, { error: 'invalid_email' }, 400);

    const oauthProvs = await db
      .prepare(`SELECT provider_email FROM account_providers WHERE account_id = ? AND provider IN ('google', 'discord')`)
      .bind(accId)
      .all<{ provider_email: string | null }>();
    if ((oauthProvs.results ?? []).some((p) => (p.provider_email ?? '').toLowerCase() === email)) {
      return jsonResp(request, { error: 'same_as_oauth_email' }, 400);
    }

    const dup = await db.prepare(`SELECT account_id FROM account_providers WHERE provider = 'email' AND LOWER(provider_email) = LOWER(?) LIMIT 1`).bind(email).first<{ account_id: string }>();
    if (dup && dup.account_id !== accId) return jsonResp(request, { error: 'email_already_registered' }, 409);

    const ok = await verifyOtpAnyPurpose(db, email, String(body.code ?? ''), ['link_email', 'login'], accId);
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);

    const nowIso = new Date().toISOString();
    await db
      .prepare(`INSERT OR REPLACE INTO account_providers (account_id, provider, provider_subject, provider_email, created_at) VALUES (?, 'email', ?, ?, ?)`)
      .bind(accId, email, email, nowIso)
      .run();
    // Auto-enable 2FA when external account links a separate email
    await db
      .prepare(`UPDATE accounts SET two_factor_enabled = 1, email = COALESCE(email, ?), updated_at = ? WHERE id = ?`)
      .bind(email, nowIso, accId)
      .run();
    await logSecurityEvent(db, accId, 'provider_linked', 'メールアドレスを連携しました（2段階認証ON）', 'Email linked (2FA enabled)', devInfo.label);
    runInBg(ctx, sendTemplatedEmail(env, email, buildSecurityAlertEmail('provider_linked', { provider: 'メールアドレス' }, 'ja'), 'ja'));
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Unlink provider ---
  const unlinkMatch = path.match(/^\/api\/auth\/providers\/(email|google|discord)\/unlink$/);
  if (method === 'POST' && unlinkMatch) {
    const provider = unlinkMatch[1] as AuthProviderId;
    const provs = await db.prepare(`SELECT DISTINCT provider FROM account_providers WHERE account_id = ?`).bind(accId).all<{ provider: string }>();
    const list = (provs.results ?? []).map((p) => p.provider);
    if (list.length <= 1) return jsonResp(request, { error: 'min_one_provider' }, 400);

    let discordSubjectToRevoke: string | null = null;
    if (provider === 'discord') {
      const dRow = await db
        .prepare(`SELECT provider_subject FROM account_providers WHERE account_id = ? AND provider = 'discord' LIMIT 1`)
        .bind(accId)
        .first<{ provider_subject: string }>();
      discordSubjectToRevoke = dRow?.provider_subject ? String(dRow.provider_subject) : null;
    }

    await db.prepare(`DELETE FROM account_providers WHERE account_id = ? AND provider = ?`).bind(accId, provider).run();
    if (provider === 'email') {
      await db.prepare(`UPDATE accounts SET password_hash = NULL, password_salt = NULL, two_factor_enabled = 0, passwordless_login_enabled = 0, updated_at = ? WHERE id = ?`).bind(new Date().toISOString(), accId).run();
    }
    if (discordSubjectToRevoke) {
      runInBg(ctx, revokeDiscordVerifyRolesForUser(db, env, discordSubjectToRevoke));
    }
    const label = provider === 'google' ? 'Google' : provider === 'discord' ? 'Discord' : 'メールアドレス';
    await logSecurityEvent(db, accId, 'provider_unlinked', `${label} の連携を解除しました`, `Unlinked ${label}`, devInfo.label);
    if (auth.row.email) {
      runInBg(ctx, sendTemplatedEmail(env, String(auth.row.email), buildSecurityAlertEmail('provider_unlinked', { provider: label }, 'ja'), 'ja'));
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Set or change password (24h cooldown + revoke other sessions on change) ---
  if (method === 'POST' && path === '/api/auth/password/set-or-change') {
    const body = (await request.json().catch(() => ({}))) as { code?: string; newPassword?: string; targetEmail?: string };
    const newPassword = String(body.newPassword ?? '');
    if (newPassword.length < 8) return jsonResp(request, { error: 'weak_password' }, 400);

    const isChange = Boolean(auth.row.password_hash);
    if (isChange && auth.row.password_changed_at) {
      const elapsed = Date.now() - Date.parse(String(auth.row.password_changed_at));
      if (elapsed < PASSWORD_COOLDOWN_MS) {
        return jsonResp(request, { error: 'password_cooldown', cooldownHours: Math.max(1, Math.ceil((PASSWORD_COOLDOWN_MS - elapsed) / (60 * 60 * 1000))) }, 429);
      }
    }

    const email = String(body.targetEmail || auth.row.email || '').trim().toLowerCase();
    const ok = await verifyOtpAnyPurpose(db, email, String(body.code ?? ''), ['password_set', 'password_reset', 'reauth', 'login'], accId);
    if (!ok) return jsonResp(request, { error: 'invalid_code' }, 400);

    const { hash, salt } = await hashPassword(newPassword);
    const nowIso = new Date().toISOString();
    await db
      .prepare(`UPDATE accounts SET password_hash = ?, password_salt = ?, password_changed_at = ?, updated_at = ? WHERE id = ?`)
      .bind(hash, salt, nowIso, nowIso, accId)
      .run();
    if (isChange) {
      await db.prepare(`DELETE FROM account_sessions WHERE account_id = ? AND token_hash != ?`).bind(accId, auth.tokenHash).run();
    }
    await logSecurityEvent(db, accId, 'password_changed', isChange ? 'パスワードを変更しました' : 'パスワードを設定しました', isChange ? 'Password changed' : 'Password set', devInfo.label);
    if (email) {
      runInBg(ctx, sendTemplatedEmail(env, email, buildSecurityAlertEmail(isChange ? 'password_changed' : 'password_set', {}, 'ja'), 'ja'));
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, nowIso) });
  }

  // --- Toggle 2FA (requires password if turning off; cannot turn off without password set) ---
  if (method === 'POST' && path === '/api/auth/2fa/toggle') {
    const body = (await request.json().catch(() => ({}))) as { enabled?: boolean; verification?: { password?: string; code?: string } };
    const enable = Boolean(body.enabled);
    if (!enable && !auth.row.password_hash) {
      return jsonResp(request, { error: 'password_required_to_disable_2fa' }, 400);
    }
    let verified = false;
    if (body.verification?.code && auth.row.email) {
      verified = await verifyOtpAnyPurpose(db, String(auth.row.email), body.verification.code, ['2fa_toggle', '2fa', 'reauth', 'login'], accId);
    } else if (!enable && body.verification?.password && auth.row.password_hash && auth.row.password_salt) {
      const { hash } = await hashPassword(body.verification.password, String(auth.row.password_salt));
      verified = constantTimeEq(hash, String(auth.row.password_hash));
    }
    if (!verified) return jsonResp(request, { error: 'invalid_verification' }, 401);

    const nowIso = new Date().toISOString();
    await db
      .prepare(`UPDATE accounts SET two_factor_enabled = ?, passwordless_login_enabled = CASE WHEN ? = 0 THEN 0 ELSE passwordless_login_enabled END, updated_at = ? WHERE id = ?`)
      .bind(enable ? 1 : 0, enable ? 1 : 0, nowIso, accId)
      .run();
    await logSecurityEvent(db, accId, enable ? '2fa_enabled' : '2fa_disabled', enable ? '2段階認証を有効にしました' : '2段階認証をオフにしました', enable ? '2FA enabled' : '2FA disabled', devInfo.label);
    if (auth.row.email) {
      runInBg(ctx, sendTemplatedEmail(env, String(auth.row.email), buildSecurityAlertEmail(enable ? '2fa_enabled' : '2fa_disabled', {}, 'ja'), 'ja'));
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, nowIso) });
  }

  // --- Toggle passwordless login (only when 2FA is ON) ---
  if (method === 'POST' && path === '/api/auth/2fa/passwordless') {
    if (!auth.row.two_factor_enabled) return jsonResp(request, { error: 'requires_2fa' }, 400);
    const body = (await request.json().catch(() => ({}))) as { enabled?: boolean };
    await db
      .prepare(`UPDATE accounts SET passwordless_login_enabled = ?, updated_at = ? WHERE id = ?`)
      .bind(body.enabled ? 1 : 0, new Date().toISOString(), accId)
      .run();
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Backup codes ---
  if (method === 'GET' && path === '/api/auth/backup-codes') {
    const rows = await db
      .prepare(`SELECT plain_hint FROM account_backup_codes WHERE account_id = ? AND used_at IS NULL ORDER BY id ASC`)
      .bind(accId)
      .all<{ plain_hint: string | null }>();
    return jsonResp(request, { codes: (rows.results ?? []).map((r) => r.plain_hint ?? '••••-••••') });
  }

  if (method === 'POST' && path === '/api/auth/backup-codes/regenerate') {
    await db.prepare(`DELETE FROM account_backup_codes WHERE account_id = ?`).bind(accId).run();
    const nowIso = new Date().toISOString();
    const codes: string[] = [];
    for (let i = 0; i < 5; i++) {
      const c = randomBackupCode();
      codes.push(c);
      const h = await sha256Hex(`${accId}:backup:${c}`);
      await db
        .prepare(`INSERT INTO account_backup_codes (account_id, code_hash, plain_hint, created_at) VALUES (?, ?, ?, ?)`)
        .bind(accId, h, `${c.slice(0, 4)}-••••`, nowIso)
        .run();
    }
    await logSecurityEvent(db, accId, 'backup_codes_regenerated', '緊急バックアップコードを再発行しました', 'Backup codes regenerated', devInfo.label);
    if (auth.row.email) {
      runInBg(ctx, sendTemplatedEmail(env, String(auth.row.email), buildSecurityAlertEmail('backup_codes_regenerated', {}, 'ja'), 'ja'));
    }
    const updated = await db.prepare(`SELECT * FROM accounts WHERE id = ?`).bind(accId).first<Record<string, any>>();
    return jsonResp(request, { codes, user: await formatAccountUser(db, updated!, auth.row.reauthenticated_at) });
  }

  // --- Active sessions list & revocation ---
  if (method === 'GET' && path === '/api/auth/sessions') {
    const rows = await db
      .prepare(`SELECT token_hash, session_id, device_label, platform, last_used_at FROM account_sessions WHERE account_id = ? AND expires_at > ? ORDER BY last_used_at DESC`)
      .bind(accId, new Date().toISOString())
      .all<{ token_hash: string; session_id: string | null; device_label: string | null; platform: string | null; last_used_at: string }>();
    const sessions = (rows.results ?? []).map((r) => ({
      id: r.session_id || r.token_hash.slice(0, 16),
      deviceLabel: r.device_label || 'Browser',
      platform: r.platform === 'app' ? 'app' : 'web',
      isCurrent: r.token_hash === auth.tokenHash,
      lastActiveAt: r.last_used_at,
    }));
    return jsonResp(request, { sessions });
  }

  if (method === 'POST' && path === '/api/auth/sessions/revoke-others') {
    await db.prepare(`DELETE FROM account_sessions WHERE account_id = ? AND token_hash != ?`).bind(accId, auth.tokenHash).run();
    await logSecurityEvent(db, accId, 'sessions_revoked', '他の端末をすべてログアウトしました', 'Revoked other sessions', devInfo.label);
    const rows = await db
      .prepare(`SELECT token_hash, session_id, device_label, platform, last_used_at FROM account_sessions WHERE account_id = ? AND expires_at > ? ORDER BY last_used_at DESC`)
      .bind(accId, new Date().toISOString())
      .all<{ token_hash: string; session_id: string | null; device_label: string | null; platform: string | null; last_used_at: string }>();
    return jsonResp(request, {
      sessions: (rows.results ?? []).map((r) => ({
        id: r.session_id || r.token_hash.slice(0, 16),
        deviceLabel: r.device_label || 'Browser',
        platform: r.platform === 'app' ? 'app' : 'web',
        isCurrent: r.token_hash === auth.tokenHash,
        lastActiveAt: r.last_used_at,
      })),
    });
  }

  const revokeSesMatch = path.match(/^\/api\/auth\/sessions\/([^/]+)$/);
  if (method === 'DELETE' && revokeSesMatch) {
    const sid = decodeURIComponent(revokeSesMatch[1]);
    await db.prepare(`DELETE FROM account_sessions WHERE account_id = ? AND (session_id = ? OR substr(token_hash, 1, 16) = ?)`).bind(accId, sid, sid).run();
    const rows = await db
      .prepare(`SELECT token_hash, session_id, device_label, platform, last_used_at FROM account_sessions WHERE account_id = ? AND expires_at > ? ORDER BY last_used_at DESC`)
      .bind(accId, new Date().toISOString())
      .all<{ token_hash: string; session_id: string | null; device_label: string | null; platform: string | null; last_used_at: string }>();
    return jsonResp(request, {
      sessions: (rows.results ?? []).map((r) => ({
        id: r.session_id || r.token_hash.slice(0, 16),
        deviceLabel: r.device_label || 'Browser',
        platform: r.platform === 'app' ? 'app' : 'web',
        isCurrent: r.token_hash === auth.tokenHash,
        lastActiveAt: r.last_used_at,
      })),
    });
  }

  // --- Security activity log ---
  if (method === 'GET' && path === '/api/auth/security-history') {
    const rows = await db
      .prepare(`SELECT id, kind, label_ja, label_en, device_label, created_at FROM account_security_events WHERE account_id = ? ORDER BY created_at DESC LIMIT 30`)
      .bind(accId)
      .all<Record<string, unknown>>();
    return jsonResp(request, {
      items: (rows.results ?? []).map((r) => ({
        id: String(r.id),
        kind: String(r.kind),
        labelJa: String(r.label_ja),
        labelEn: String(r.label_en),
        deviceLabel: String(r.device_label),
        createdAt: String(r.created_at),
      })),
    });
  }

  // --- Request account deletion (7-day grace period) ---
  if (method === 'DELETE' && path === '/api/auth/account') {
    const nowIso = new Date().toISOString();
    const scheduledIso = new Date(Date.now() + DELETION_GRACE_MS).toISOString();
    await db
      .prepare(`UPDATE accounts SET deletion_requested_at = ?, deletion_scheduled_at = ?, updated_at = ? WHERE id = ?`)
      .bind(nowIso, scheduledIso, nowIso, accId)
      .run();
    await db.prepare(`DELETE FROM account_sessions WHERE account_id = ?`).bind(accId).run();
    await logSecurityEvent(db, accId, 'deletion_requested', 'アカウント削除を申請しました（7日間猶予）', 'Account deletion scheduled (7-day grace)', devInfo.label);
    if (auth.row.email) {
      runInBg(
        ctx,
        sendTemplatedEmail(
          env,
          String(auth.row.email),
          buildSecurityAlertEmail('deletion_requested', { scheduledAt: scheduledIso.slice(0, 10) }, 'ja'),
          'ja'
        )
      );
    }
    return jsonResp(request, { ok: true, scheduledPurgeAt: scheduledIso }, 200, { 'Set-Cookie': makeSessionCookie('', 0) });
  }

  // --- Synced Collection (Web view & export + Discord DECK USER auto-grant) ---
  if (method === 'GET' && path === '/api/account/collection') {
    const rows = await db
      .prepare(`SELECT * FROM account_collections WHERE account_id = ? ORDER BY is_favorite DESC, last_connected_at DESC, updated_at DESC`)
      .bind(accId)
      .all<Record<string, unknown>>();
    return jsonResp(request, {
      items: (rows.results ?? []).map((r) => ({
        deviceKind: String(r.device_kind),
        displayName: String(r.display_name),
        brand: String(r.brand),
        editionLabel: r.edition_label ? String(r.edition_label) : null,
        imageUrl: r.image_url ? String(r.image_url) : null,
        verifiedHardware: Boolean(r.verified_hardware),
        verifiedAt: r.verified_at ? String(r.verified_at) : null,
        isFavorite: Boolean(r.is_favorite),
        lastConnectedAt: r.last_connected_at ? String(r.last_connected_at) : null,
      })),
    });
  }

  if (method === 'PUT' && path === '/api/account/collection') {
    const body = (await request.json().catch(() => ({}))) as { items?: Array<Record<string, unknown>> };
    const items = Array.isArray(body.items) ? body.items.slice(0, 120) : [];
    const nowIso = new Date().toISOString();
    let anyVerified = false;
    await db.prepare(`DELETE FROM account_collections WHERE account_id = ?`).bind(accId).run();
    for (const item of items) {
      const kind = String(item.deviceKind ?? '').trim().slice(0, 80);
      if (!kind) continue;
      const verified = Boolean(item.verifiedHardware);
      if (verified) anyVerified = true;
      await db
        .prepare(
          `INSERT OR REPLACE INTO account_collections (account_id, device_kind, display_name, brand, edition_label, image_url, verified_hardware, verified_at, is_favorite, last_connected_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          accId,
          kind,
          String(item.displayName ?? kind).slice(0, 100),
          String(item.brand ?? '').slice(0, 60),
          item.editionLabel ? String(item.editionLabel).slice(0, 80) : null,
          item.imageUrl ? String(item.imageUrl).slice(0, 300) : null,
          verified ? 1 : 0,
          item.verifiedAt ? String(item.verifiedAt) : (verified ? nowIso : null),
          item.isFavorite ? 1 : 0,
          item.lastConnectedAt ? String(item.lastConnectedAt) : null,
          nowIso
        )
        .run();
    }
    if (anyVerified) {
      await syncDiscordHardwareRoleForAccount(db, env, accId, auth.row.anon_id ? String(auth.row.anon_id) : null);
    }
    return jsonResp(request, { ok: true, count: items.length });
  }

  // --- Cloud App Settings Auto-Save (app settings + export presets only; excludes mouse hardware settings) ---
  if (method === 'GET' && path === '/api/account/app-settings') {
    const row = await db
      .prepare(`SELECT payload_json, updated_at FROM account_cloud_settings WHERE account_id = ?`)
      .bind(accId)
      .first<{ payload_json: string; updated_at: string }>();
    if (!row?.payload_json) {
      return jsonResp(request, { payload: null });
    }
    try {
      const parsed = JSON.parse(row.payload_json);
      return jsonResp(request, { payload: parsed });
    } catch {
      return jsonResp(request, { payload: null });
    }
  }

  if (method === 'PUT' && path === '/api/account/app-settings') {
    const body = (await request.json().catch(() => ({}))) as { payload?: Record<string, unknown> };
    const rawPayload = body.payload && typeof body.payload === 'object' ? body.payload : {};
    const nowIso = new Date().toISOString();
    const sanitizedSettings = sanitizeCloudAppSettings(rawPayload.settings);
    const rawPresets = Array.isArray(rawPayload.exportPresets) ? rawPayload.exportPresets.slice(0, 100) : [];
    const payload = {
      version: 1,
      updatedAt: nowIso,
      settings: sanitizedSettings,
      exportPresets: rawPresets,
    };
    const serialized = JSON.stringify(payload);
    if (serialized.length > 262_144) {
      return jsonResp(request, { error: 'payload_too_large' }, 413);
    }
    await db
      .prepare(
        `INSERT OR REPLACE INTO account_cloud_settings (account_id, payload_json, updated_at)
         VALUES (?, ?, ?)`
      )
      .bind(accId, serialized, nowIso)
      .run();
    return jsonResp(request, { ok: true, updatedAt: nowIso });
  }

  // --- Support Tickets ---
  if (method === 'GET' && path === '/api/tickets') {
    const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    const usedRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM support_tickets WHERE account_id = ? AND initiated_by_admin = 0 AND created_at >= ?`)
      .bind(accId, startOfDayIso)
      .first<{ cnt: number }>();
    const usedToday = Number(usedRow?.cnt ?? 0);

    const rows = await db
      .prepare(`SELECT * FROM support_tickets WHERE account_id = ? ORDER BY updated_at DESC`)
      .bind(accId)
      .all<Record<string, unknown>>();
    const tickets = await Promise.all((rows.results ?? []).map((r) => hydrateTicket(db, r)));
    return jsonResp(request, {
      tickets,
      quota: { limit: DAILY_TICKET_LIMIT, usedToday, remainingToday: Math.max(0, DAILY_TICKET_LIMIT - usedToday) },
    });
  }

  if (method === 'POST' && path === '/api/tickets') {
    if (auth.row.banned_at) return jsonResp(request, { error: 'account_suspended' }, 403);
    if (auth.row.ticket_blocked) return jsonResp(request, { error: 'ticket_blocked' }, 403);
    const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    const usedRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM support_tickets WHERE account_id = ? AND initiated_by_admin = 0 AND created_at >= ?`)
      .bind(accId, startOfDayIso)
      .first<{ cnt: number }>();
    if (Number(usedRow?.cnt ?? 0) >= DAILY_TICKET_LIMIT) {
      return jsonResp(request, { error: 'daily_limit' }, 429);
    }
    const body = (await request.json().catch(() => ({}))) as {
      category?: string;
      subject?: string;
      body?: string;
      attachments?: unknown;
      includeDiagnostics?: boolean;
      diagnosticsText?: string;
      lang?: string;
    };
    const allowedCats: TicketCategory[] = ['bug', 'device', 'feature', 'account', 'legal', 'other'];
    const category: TicketCategory = allowedCats.includes(body.category as TicketCategory) ? (body.category as TicketCategory) : 'other';
    const subject = String(body.subject ?? '').trim().slice(0, 120);
    const messageBody = String(body.body ?? '').trim().slice(0, 4000);
    if (!subject || !messageBody) return jsonResp(request, { error: 'missing_fields' }, 400);

    const attachments = sanitizeAttachments(body.attachments);
    const nowIso = new Date().toISOString();
    const ticketId = generateTicketId(category);
    const seqRow = await db.prepare(`SELECT COALESCE(MAX(seq_no), 0) + 1 AS next_seq FROM support_tickets`).first<{ next_seq: number }>();
    const diag = body.includeDiagnostics ? String(body.diagnosticsText ?? '').slice(0, 2000) : null;

    await db
      .prepare(
        `INSERT INTO support_tickets (id, seq_no, account_id, category, subject, language, status, unread_by_user, unread_by_admin, diagnostics_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', 0, 1, ?, ?, ?)`
      )
      .bind(ticketId, Number(seqRow?.next_seq ?? 1), accId, category, subject, body.lang === 'en' ? 'en' : 'ja', diag, nowIso, nowIso)
      .run();
    await db
      .prepare(`INSERT INTO support_ticket_messages (id, ticket_id, sender, sender_label, body, attachments_json, created_at) VALUES (?, ?, 'user', ?, ?, ?, ?)`)
      .bind(`msg_${randomHex(6)}`, ticketId, String(auth.row.display_name || auth.row.user_id), messageBody, JSON.stringify(attachments), nowIso)
      .run();
    await db
      .prepare(`INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at) VALUES (?, ?, 'created', 'チケットを作成しました', 'Ticket created', ?)`)
      .bind(`ev_${randomHex(6)}`, ticketId, nowIso)
      .run();

    // Receipt email to user + optional Discord contact channel forward (non-blocking)
    const ticketLang: 'ja' | 'en' = body.lang === 'en' ? 'en' : 'ja';
    if (auth.row.email) {
      runInBg(
        ctx,
        sendTemplatedEmail(
          env,
          String(auth.row.email),
          buildTicketCreatedEmail(ticketId, subject, ticketLang),
          ticketLang
        )
      );
    }
    runInBg(
      ctx,
      forwardTicketToDiscordContactChannel(db, env, {
        ticketId,
        category,
        subject,
        body: messageBody,
        userLabel: String(auth.row.display_name || auth.row.user_id),
        source: devInfo.platform === 'app' ? 'app' : 'web',
        lang: ticketLang,
      })
    );

    // Notify admin app ONLY on new ticket creation
    const adminAcc = await db
      .prepare(`SELECT id FROM accounts WHERE (is_admin = 1 OR user_id = ? OR anon_id = ?) AND deleted_at IS NULL LIMIT 1`)
      .bind(ADMIN_USER_ID, ADMIN_USER_ID)
      .first<{ id: string }>();
    if (adminAcc?.id) {
      await db
        .prepare(
          `INSERT INTO personal_notifications (id, account_id, kind, title_ja, title_en, body_ja, body_en, ticket_id, read, created_at)
           VALUES (?, ?, 'admin_new_ticket', ?, ?, ?, ?, ?, 0, ?)`
        )
        .bind(
          `pn_${randomHex(6)}`,
          adminAcc.id,
          `新規チケットが作成されました（${ticketId}）`,
          `New ticket created (${ticketId})`,
          `${String(auth.row.display_name || auth.row.user_id)}：${subject}`,
          `${String(auth.row.display_name || auth.row.user_id)}: ${subject}`,
          ticketId,
          nowIso
        )
        .run();
    }

    const created = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, created!) }, 201);
  }

  const replyMatch = path.match(/^\/api\/tickets\/([^/]+)\/reply$/);
  if (method === 'POST' && replyMatch) {
    const ticketId = decodeURIComponent(replyMatch[1]);
    const t = await db.prepare(`SELECT * FROM support_tickets WHERE id = ? AND account_id = ?`).bind(ticketId, accId).first<Record<string, any>>();
    if (!t) return jsonResp(request, { error: 'not_found' }, 404);
    if (t.status === 'resolved_final' || t.admin_locked) return jsonResp(request, { error: 'ticket_finalized' }, 400);

    // Rate limit: 5 messages per 60 seconds for users (admin is unlimited)
    const rateCutoff = new Date(Date.now() - REPLY_RATE_WINDOW_MS).toISOString();
    const recentCnt = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM support_ticket_messages m
         JOIN support_tickets tk ON tk.id = m.ticket_id
         WHERE tk.account_id = ? AND m.sender = 'user' AND m.created_at >= ?`
      )
      .bind(accId, rateCutoff)
      .first<{ cnt: number }>();
    if (Number(recentCnt?.cnt ?? 0) >= REPLY_RATE_MAX) {
      return jsonResp(request, { error: 'rate_limited' }, 429);
    }

    const body = (await request.json().catch(() => ({}))) as { body?: string; attachments?: unknown };
    const text = String(body.body ?? '').trim().slice(0, 4000);
    const attachments = sanitizeAttachments(body.attachments);
    if (!text && attachments.length === 0) return jsonResp(request, { error: 'empty_message' }, 400);

    const nowIso = new Date().toISOString();
    const wasReopenable = t.status === 'resolved_reopenable';
    await db
      .prepare(`INSERT INTO support_ticket_messages (id, ticket_id, sender, sender_label, body, attachments_json, created_at) VALUES (?, ?, 'user', ?, ?, ?, ?)`)
      .bind(`msg_${randomHex(6)}`, ticketId, String(auth.row.display_name || auth.row.user_id), text, JSON.stringify(attachments), nowIso)
      .run();
    if (wasReopenable) {
      await db
        .prepare(`INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at) VALUES (?, ?, 'reopened', 'チケットを再開しました', 'Ticket reopened', ?)`)
        .bind(`ev_${randomHex(6)}`, ticketId, nowIso)
        .run();
    }
    await db
      .prepare(`UPDATE support_tickets SET status = 'open', resolved_at = NULL, unread_by_user = 0, unread_by_admin = 1, updated_at = ? WHERE id = ?`)
      .bind(nowIso, ticketId)
      .run();
    const updated = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, updated!) });
  }

  const resolveMatch = path.match(/^\/api\/tickets\/([^/]+)\/resolve$/);
  if (method === 'POST' && resolveMatch) {
    const ticketId = decodeURIComponent(resolveMatch[1]);
    const t = await db.prepare(`SELECT * FROM support_tickets WHERE id = ? AND account_id = ?`).bind(ticketId, accId).first();
    if (!t) return jsonResp(request, { error: 'not_found' }, 404);
    const nowIso = new Date().toISOString();
    await db.prepare(`UPDATE support_tickets SET status = 'resolved_reopenable', resolved_at = ?, unread_by_user = 0, updated_at = ? WHERE id = ?`).bind(nowIso, nowIso, ticketId).run();
    await db.prepare(`INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at) VALUES (?, ?, 'user_resolved', '解決済みに変更しました', 'Marked as resolved', ?)`).bind(`ev_${randomHex(6)}`, ticketId, nowIso).run();
    const updated = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, updated!) });
  }

  const reopenMatch = path.match(/^\/api\/tickets\/([^/]+)\/reopen$/);
  if (method === 'POST' && reopenMatch) {
    const ticketId = decodeURIComponent(reopenMatch[1]);
    const t = await db.prepare(`SELECT * FROM support_tickets WHERE id = ? AND account_id = ?`).bind(ticketId, accId).first<Record<string, any>>();
    if (!t) return jsonResp(request, { error: 'not_found' }, 404);
    if (t.status !== 'resolved_reopenable' || t.admin_locked) return jsonResp(request, { error: 'cannot_reopen' }, 400);
    const nowIso = new Date().toISOString();
    await db.prepare(`UPDATE support_tickets SET status = 'open', resolved_at = NULL, unread_by_user = 0, unread_by_admin = 1, updated_at = ? WHERE id = ?`).bind(nowIso, ticketId).run();
    await db.prepare(`INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at) VALUES (?, ?, 'reopened', 'チケットを再開しました', 'Ticket reopened', ?)`).bind(`ev_${randomHex(6)}`, ticketId, nowIso).run();
    const updated = await db.prepare(`SELECT * FROM support_tickets WHERE id = ?`).bind(ticketId).first<Record<string, unknown>>();
    return jsonResp(request, { ticket: await hydrateTicket(db, updated!) });
  }

  const readMatch = path.match(/^\/api\/tickets\/([^/]+)\/read$/);
  if (method === 'POST' && readMatch) {
    const ticketId = decodeURIComponent(readMatch[1]);
    const nowIso = new Date().toISOString();
    await db.prepare(`UPDATE support_tickets SET unread_by_user = 0, read_by_user_at = ? WHERE id = ? AND account_id = ?`).bind(nowIso, ticketId, accId).run();
    // Stamp read receipt on all support messages so Admin sees "既読"
    await db
      .prepare(`UPDATE support_ticket_messages SET read_by_user_at = COALESCE(read_by_user_at, ?) WHERE ticket_id = ? AND sender = 'support'`)
      .bind(nowIso, ticketId)
      .run();
    return jsonResp(request, { ok: true });
  }

  // --- Personal notifications ---
  if (method === 'GET' && path === '/api/notifications/personal') {
    const rows = await db
      .prepare(
        `SELECT id, kind, title_ja, title_en, body_ja, body_en, ticket_id, link_url, read, created_at
         FROM personal_notifications WHERE account_id = ? ORDER BY created_at DESC LIMIT 80`
      )
      .bind(accId)
      .all<Record<string, unknown>>();
    return jsonResp(request, {
      notifications: (rows.results ?? []).map((n) => ({
        id: String(n.id),
        kind: String(n.kind),
        titleJa: String(n.title_ja ?? ''),
        titleEn: String(n.title_en ?? ''),
        bodyJa: String(n.body_ja ?? ''),
        bodyEn: String(n.body_en ?? ''),
        ticketId: n.ticket_id ? String(n.ticket_id) : null,
        linkUrl: n.link_url ? String(n.link_url) : null,
        createdAt: String(n.created_at ?? ''),
        read: Boolean(n.read),
      })),
    });
  }

  if (method === 'POST' && path === '/api/notifications/personal/read-all') {
    await db.prepare(`UPDATE personal_notifications SET read = 1 WHERE account_id = ?`).bind(accId).run();
    return jsonResp(request, { ok: true });
  }

  const notifReadMatch = path.match(/^\/api\/notifications\/personal\/([^/]+)\/read$/);
  if (method === 'POST' && notifReadMatch) {
    const id = decodeURIComponent(notifReadMatch[1]);
    await db.prepare(`UPDATE personal_notifications SET read = 1 WHERE id = ? AND account_id = ?`).bind(id, accId).run();
    return jsonResp(request, { ok: true });
  }

  return jsonResp(request, { error: 'not_found' }, 404);
}
