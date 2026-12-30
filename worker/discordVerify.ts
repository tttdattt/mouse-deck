import { grantDiscordRole } from './mailer';

interface D1Like {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
    };
    run(): Promise<unknown>;
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  };
}

export interface DiscordVerifyEnv {
  DB?: D1Like;
  DISCORD_PUBLIC_KEY?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
}

interface DiscordVerifyConfig {
  enabled: boolean;
  guildId: string;
  channelId: string;
  memberRoleId: string;
  userRoleId: string;
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim();
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyDiscordSignature(
  publicKeyHex: string,
  signatureHex: string,
  timestamp: string,
  rawBody: string
): Promise<boolean> {
  const pubBytes = hexToBytes(publicKeyHex);
  const sigBytes = hexToBytes(signatureHex);
  if (!pubBytes || !sigBytes || pubBytes.length !== 32 || sigBytes.length !== 64) return false;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      pubBytes as unknown as BufferSource,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const data = new TextEncoder().encode(timestamp + rawBody);
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      key,
      sigBytes as unknown as BufferSource,
      data as unknown as BufferSource
    );
  } catch {
    return false;
  }
}

export async function loadDiscordVerifyConfig(db: D1Like): Promise<DiscordVerifyConfig> {
  try {
    const row = await db
      .prepare(`SELECT value FROM discord_settings WHERE key = 'discord_verify_config'`)
      .first<{ value: string }>();
    if (!row?.value) {
      return { enabled: false, guildId: '', channelId: '', memberRoleId: '', userRoleId: '' };
    }
    const parsed = JSON.parse(row.value) as Partial<DiscordVerifyConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      guildId: String(parsed.guildId ?? ''),
      channelId: String(parsed.channelId ?? ''),
      memberRoleId: String(parsed.memberRoleId ?? ''),
      userRoleId: String(parsed.userRoleId ?? ''),
    };
  } catch {
    return { enabled: false, guildId: '', channelId: '', memberRoleId: '', userRoleId: '' };
  }
}

export async function accountHasVerifiedHardware(db: D1Like, accountId: string, anonId?: string | null): Promise<boolean> {
  try {
    const colHit = await db
      .prepare(
        `SELECT 1 AS hit FROM account_collections WHERE account_id = ? AND verified_hardware = 1 LIMIT 1`
      )
      .bind(accountId)
      .first();
    if (colHit) return true;
  } catch {
    // ignore if table not initialized yet
  }
  if (anonId) {
    try {
      const devHit = await db
        .prepare(`SELECT 1 AS hit FROM user_devices WHERE anon_id = ? LIMIT 1`)
        .bind(anonId)
        .first();
      if (devHit) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export async function syncDiscordHardwareRoleForAccount(
  db: D1Like,
  env: DiscordVerifyEnv,
  accountId: string,
  anonId?: string | null
): Promise<void> {
  if (!env.DISCORD_BOT_TOKEN) return;
  const cfg = await loadDiscordVerifyConfig(db);
  if (!cfg.enabled || !cfg.userRoleId) return;
  let guildId = (env.DISCORD_GUILD_ID ?? cfg.guildId ?? '').trim();
  if (!guildId) {
    try {
      const guildsRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
      });
      if (guildsRes.ok) {
        const guilds = (await guildsRes.json()) as Array<{ id?: string }>;
        guildId = String(guilds[0]?.id ?? '').trim();
      }
    } catch {
      return;
    }
  }
  if (!guildId) return;
  const prov = await db
    .prepare(
      `SELECT provider_subject FROM account_providers WHERE account_id = ? AND provider = 'discord' LIMIT 1`
    )
    .bind(accountId)
    .first<{ provider_subject: string }>();
  if (!prov?.provider_subject) return;
  const hasHw = await accountHasVerifiedHardware(db, accountId, anonId);
  if (hasHw) {
    await grantDiscordRole(env.DISCORD_BOT_TOKEN, guildId, prov.provider_subject, cfg.userRoleId);
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export async function createDiscordVerifyToken(
  secret: string,
  payload: { discordUserId: string; guildId: string },
  ttlMs = 15 * 60 * 1000
): Promise<string> {
  const cleanSecret = secret.trim();
  const data = JSON.stringify({
    u: payload.discordUserId,
    g: payload.guildId,
    e: Date.now() + ttlMs,
  });
  const encoded = base64UrlEncode(new TextEncoder().encode(data));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(cleanSecret) as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded) as unknown as BufferSource)
  );
  return `${encoded}.${base64UrlEncode(sig)}`;
}

export async function verifyDiscordVerifyToken(
  secret: string,
  token: string
): Promise<{ discordUserId: string; guildId: string } | null> {
  const cleanSecret = secret.trim();
  if (!cleanSecret || !token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sigB64] = parts;
  const sigBytes = base64UrlDecode(sigB64);
  if (!sigBytes) return null;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(cleanSecret) as unknown as BufferSource,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes as unknown as BufferSource,
      new TextEncoder().encode(encoded) as unknown as BufferSource
    );
    if (!ok) return null;
    const raw = base64UrlDecode(encoded);
    if (!raw) return null;
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as { u?: string; g?: string; e?: number };
    if (!parsed.u || !parsed.e || Date.now() > Number(parsed.e)) return null;
    return { discordUserId: String(parsed.u), guildId: String(parsed.g ?? '') };
  } catch {
    return null;
  }
}

async function resolveGuildId(env: DiscordVerifyEnv, cfg: DiscordVerifyConfig, explicit?: string | null): Promise<string> {
  let gid = String(explicit ?? env.DISCORD_GUILD_ID ?? cfg.guildId ?? '').trim();
  if (!gid && env.DISCORD_BOT_TOKEN) {
    try {
      const guildsRes = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
      });
      if (guildsRes.ok) {
        const guilds = (await guildsRes.json()) as Array<{ id?: string }>;
        gid = String(guilds[0]?.id ?? '').trim();
      }
    } catch {
      return '';
    }
  }
  return gid;
}

async function putDiscordMemberRole(
  botToken: string,
  guildId: string,
  discordUserId: string,
  roleId: string
): Promise<'ok' | 'not_in_guild' | 'failed'> {
  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordUserId}/roles/${roleId}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bot ${botToken}`, 'Content-Length': '0' },
      }
    );
    if (res.status === 204 || res.ok) return 'ok';
    if (res.status === 404) return 'not_in_guild';
    return 'failed';
  } catch {
    return 'failed';
  }
}

async function getDiscordMemberRoleIds(
  botToken: string,
  guildId: string,
  discordUserId: string
): Promise<{ status: 'ok'; roleIds: string[] } | { status: 'not_in_guild' } | { status: 'failed' }> {
  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${guildId}/members/${discordUserId}`,
      {
        method: 'GET',
        headers: { Authorization: `Bot ${botToken}` },
      }
    );
    if (res.status === 404) return { status: 'not_in_guild' };
    if (!res.ok) return { status: 'failed' };
    const member = (await res.json().catch(() => null)) as { roles?: unknown } | null;
    const roleIds = Array.isArray(member?.roles)
      ? member.roles.map((r) => String(r))
      : [];
    return { status: 'ok', roleIds };
  } catch {
    return { status: 'failed' };
  }
}

export async function postDiscordVerifyPublicNotice(
  env: DiscordVerifyEnv,
  channelId: string,
  discordUserId: string,
  roles: string[]
): Promise<boolean> {
  const botToken = (env.DISCORD_BOT_TOKEN ?? '').trim();
  const cleanChannelId = channelId.trim();
  const cleanUserId = discordUserId.trim();
  if (!botToken || !cleanChannelId || !cleanUserId || roles.length === 0) {
    return false;
  }
  const roleText = roles.map((r) => `\`${r}\``).join(' / ');
  try {
    const res = await fetch(`https://discord.com/api/v10/channels/${cleanChannelId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content: `<@${cleanUserId}> さんのアカウント認証が完了しました！\n付与ロール: ${roleText}`,
        allowed_mentions: {
          users: [cleanUserId],
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function formatDiscordVerifyReplyMessage(params: {
  userId: string;
  roles: string[];
  newlyAddedRoles: string[];
  hasHardware: boolean;
  hasUserRoleConfigured: boolean;
}): string {
  const { userId, roles, newlyAddedRoles, hasHardware, hasUserRoleConfigured } = params;
  const roleText = roles.map((r) => `\`${r}\``).join(' / ');
  if (newlyAddedRoles.length === 0) {
    const base = `すでにロールが付与されており、認証は完了しています（ID: \`${userId}\`）\n現在のロール: ${roleText}`;
    if (!hasHardware && hasUserRoleConfigured) {
      return `${base}\n※Windows アプリで実機マウスを接続したあとに再度押すと \`DECK USER\` ロールが追加されます。`;
    }
    return base;
  }
  const base = `認証が完了しました（ID: \`${userId}\`）\n付与ロール: ${roleText}`;
  if (!hasHardware && hasUserRoleConfigured) {
    return `${base}\n※Windows アプリで実機マウスを接続すると \`DECK USER\` ロールも付与されます。`;
  }
  return base;
}

export async function grantDiscordVerifyRolesForAccount(
  db: D1Like,
  env: DiscordVerifyEnv,
  accountId: string,
  discordUserId: string,
  explicitGuildId?: string | null,
  knownExistingRoleIds?: string[] | null
): Promise<{
  ok: boolean;
  roles: string[];
  newlyAddedRoles: string[];
  hasHardware: boolean;
  hasUserRoleConfigured: boolean;
  channelId: string;
  error?: 'disabled' | 'not_in_guild' | 'role_grant_failed';
}> {
  const cfg = await loadDiscordVerifyConfig(db);
  if (!cfg.enabled) {
    return {
      ok: false,
      roles: [],
      newlyAddedRoles: [],
      hasHardware: false,
      hasUserRoleConfigured: Boolean(cfg.userRoleId),
      channelId: cfg.channelId,
      error: 'disabled',
    };
  }
  const botToken = (env.DISCORD_BOT_TOKEN ?? '').trim();
  if (!botToken) {
    return {
      ok: false,
      roles: [],
      newlyAddedRoles: [],
      hasHardware: false,
      hasUserRoleConfigured: Boolean(cfg.userRoleId),
      channelId: cfg.channelId,
      error: 'role_grant_failed',
    };
  }
  const guildId = await resolveGuildId(env, cfg, explicitGuildId);
  if (!guildId) {
    return {
      ok: false,
      roles: [],
      newlyAddedRoles: [],
      hasHardware: false,
      hasUserRoleConfigured: Boolean(cfg.userRoleId),
      channelId: cfg.channelId,
      error: 'role_grant_failed',
    };
  }

  let existingRoleSet: Set<string> | null = null;
  if (Array.isArray(knownExistingRoleIds)) {
    existingRoleSet = new Set(knownExistingRoleIds.map((r) => String(r)));
  } else {
    const memberRes = await getDiscordMemberRoleIds(botToken, guildId, discordUserId);
    if (memberRes.status === 'not_in_guild') {
      return {
        ok: false,
        roles: [],
        newlyAddedRoles: [],
        hasHardware: false,
        hasUserRoleConfigured: Boolean(cfg.userRoleId),
        channelId: cfg.channelId,
        error: 'not_in_guild',
      };
    }
    if (memberRes.status === 'ok') {
      existingRoleSet = new Set(memberRes.roleIds);
    }
  }

  const acc = await db
    .prepare(`SELECT anon_id FROM accounts WHERE id = ? LIMIT 1`)
    .bind(accountId)
    .first<{ anon_id: string | null }>();
  const roles: string[] = [];
  const newlyAddedRoles: string[] = [];
  if (cfg.memberRoleId) {
    const alreadyHad = existingRoleSet ? existingRoleSet.has(cfg.memberRoleId) : false;
    if (alreadyHad) {
      roles.push('DECK MEMBER');
    } else {
      const st = await putDiscordMemberRole(botToken, guildId, discordUserId, cfg.memberRoleId);
      if (st === 'not_in_guild') {
        return {
          ok: false,
          roles: [],
          newlyAddedRoles: [],
          hasHardware: false,
          hasUserRoleConfigured: Boolean(cfg.userRoleId),
          channelId: cfg.channelId,
          error: 'not_in_guild',
        };
      }
      if (st === 'ok') {
        roles.push('DECK MEMBER');
        if (existingRoleSet) newlyAddedRoles.push('DECK MEMBER');
      }
    }
  }
  const hasHw = await accountHasVerifiedHardware(db, accountId, acc?.anon_id);
  if (hasHw && cfg.userRoleId) {
    const alreadyHad = existingRoleSet ? existingRoleSet.has(cfg.userRoleId) : false;
    if (alreadyHad) {
      roles.push('DECK USER');
    } else {
      const st = await putDiscordMemberRole(botToken, guildId, discordUserId, cfg.userRoleId);
      if (st === 'not_in_guild') {
        return {
          ok: false,
          roles,
          newlyAddedRoles,
          hasHardware: hasHw,
          hasUserRoleConfigured: Boolean(cfg.userRoleId),
          channelId: cfg.channelId,
          error: 'not_in_guild',
        };
      }
      if (st === 'ok') {
        roles.push('DECK USER');
        if (existingRoleSet) newlyAddedRoles.push('DECK USER');
      }
    }
  }
  if (roles.length === 0) {
    return {
      ok: false,
      roles: [],
      newlyAddedRoles: [],
      hasHardware: hasHw,
      hasUserRoleConfigured: Boolean(cfg.userRoleId),
      channelId: cfg.channelId,
      error: 'role_grant_failed',
    };
  }
  return {
    ok: true,
    roles,
    newlyAddedRoles,
    hasHardware: hasHw,
    hasUserRoleConfigured: Boolean(cfg.userRoleId),
    channelId: cfg.channelId,
  };
}

function ephemeralReply(content: string, components?: unknown[]): Response {
  return new Response(
    JSON.stringify({
      type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
      data: {
        content,
        flags: 64, // EPHEMERAL: visible ONLY to clicking user
        ...(components ? { components } : {}),
      },
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

export async function handleDiscordInteraction(
  env: DiscordVerifyEnv,
  request: Request
): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  const pubKey = (env.DISCORD_PUBLIC_KEY ?? '').trim();
  const sig = request.headers.get('X-Signature-Ed25519') ?? '';
  const ts = request.headers.get('X-Signature-Timestamp') ?? '';
  const rawBody = await request.text();

  if (!pubKey || !sig || !ts) {
    return new Response('Invalid request signature', { status: 401 });
  }
  const valid = await verifyDiscordSignature(pubKey, sig, ts, rawBody);
  if (!valid) {
    return new Response('Bad signature', { status: 401 });
  }

  let body: Record<string, any> = {};
  try {
    body = JSON.parse(rawBody);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  // PING from Discord Developer Portal endpoint verification
  if (body.type === 1) {
    return new Response(JSON.stringify({ type: 1 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Component button click
  if (body.type === 3 && body.data?.custom_id === 'md_verify_account') {
    if (!env.DB) {
      return ephemeralReply('現在認証サーバーに接続できません。少し時間をおいてお試しください。');
    }
    const discordUserId = String(body.member?.user?.id ?? body.user?.id ?? '').trim();
    if (!discordUserId) {
      return ephemeralReply('Discord ユーザー情報を取得できませんでした。');
    }

    const cfg = await loadDiscordVerifyConfig(env.DB);
    if (!cfg.enabled) {
      return ephemeralReply('現在アカウント認証機能は一時停止中です。');
    }

    const account = await env.DB
      .prepare(
        `SELECT a.id, a.user_id, a.anon_id, a.banned_at
         FROM account_providers ap
         JOIN accounts a ON a.id = ap.account_id
         WHERE ap.provider = 'discord' AND ap.provider_subject = ? AND a.deleted_at IS NULL
         LIMIT 1`
      )
      .bind(discordUserId)
      .first<{ id: string; user_id: string; anon_id: string | null; banned_at: string | null }>();

    if (!account) {
      const signingSecret = (env.DISCORD_PUBLIC_KEY || env.DISCORD_BOT_TOKEN || '').trim();
      const guildId = String(body.guild_id ?? env.DISCORD_GUILD_ID ?? cfg.guildId ?? '');
      const verifyToken = signingSecret
        ? await createDiscordVerifyToken(signingSecret, { discordUserId, guildId })
        : '';
      const verifyUrl = verifyToken
        ? `https://mouse-deck.dr3ko.workers.dev/jp/discord-verify?verify_token=${encodeURIComponent(verifyToken)}`
        : 'https://mouse-deck.dr3ko.workers.dev/jp/discord-verify';
      return ephemeralReply('下のボタンから Discord 連携ページへ進んで認証を完了してください。', [
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 5,
              label: 'Discord 連携ページへ進む',
              url: verifyUrl,
            },
          ],
        },
      ]);
    }

    if (account.banned_at) {
      return ephemeralReply('このアカウントは現在利用制限中のため認証できません。');
    }

    const guildId = String(body.guild_id ?? env.DISCORD_GUILD_ID ?? cfg.guildId ?? '');
    const interactionChannelId = String(body.channel_id ?? cfg.channelId ?? '').trim();
    const knownExistingRoleIds = Array.isArray(body.member?.roles)
      ? body.member.roles.map((r: unknown) => String(r))
      : null;
    const res = await grantDiscordVerifyRolesForAccount(
      env.DB,
      env,
      account.id,
      discordUserId,
      guildId,
      knownExistingRoleIds
    );
    if (!res.ok) {
      return ephemeralReply(
        `アカウント（\`${account.user_id}\`）の確認はできましたが、ロール付与に失敗しました。時間をおいてお試しください。`
      );
    }

    if (res.newlyAddedRoles.length > 0 && interactionChannelId) {
      await postDiscordVerifyPublicNotice(env, interactionChannelId, discordUserId, res.newlyAddedRoles);
    }

    return ephemeralReply(
      formatDiscordVerifyReplyMessage({
        userId: account.user_id,
        roles: res.roles,
        newlyAddedRoles: res.newlyAddedRoles,
        hasHardware: res.hasHardware,
        hasUserRoleConfigured: res.hasUserRoleConfigured,
      })
    );
  }

  return ephemeralReply('未対応の操作です。');
}
