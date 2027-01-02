import {
  buildTicketCreatedEmail,
  grantDiscordRole,
  MailerEnv,
  removeDiscordRole,
  sendDiscordDmPayload,
  sendTemplatedEmail,
} from './mailer';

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

export interface DiscordVerifyEnv extends MailerEnv {
  DB?: D1Like;
  DISCORD_PUBLIC_KEY?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
  DISCORD_CONTACT_CHANNEL_ID?: string;
  DISCORD_CONTACT_WEBHOOK_URL?: string;
}

interface DiscordLanguagePanelConfig {
  channelId: string;
  jpRoleId: string;
  enRoleId: string;
}

interface DiscordCommunityPanelsConfig {
  language: DiscordLanguagePanelConfig;
  support: {
    channelId: string;
    jpChannelId: string;
    enChannelId: string;
  };
}

interface DiscordContactConfig {
  enabled: boolean;
  channelId: string;
}

interface DiscordVerifyConfig {
  enabled: boolean;
  guildId: string;
  channelId: string;
  jpChannelId: string;
  enChannelId: string;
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
      return { enabled: false, guildId: '', channelId: '', jpChannelId: '', enChannelId: '', memberRoleId: '', userRoleId: '' };
    }
    const parsed = JSON.parse(row.value) as Partial<DiscordVerifyConfig>;
    const jpChannelId = String(parsed.jpChannelId ?? parsed.channelId ?? '').trim();
    const enChannelId = String(parsed.enChannelId ?? '').trim();
    return {
      enabled: Boolean(parsed.enabled),
      guildId: String(parsed.guildId ?? ''),
      channelId: jpChannelId || String(parsed.channelId ?? ''),
      jpChannelId,
      enChannelId,
      memberRoleId: String(parsed.memberRoleId ?? ''),
      userRoleId: String(parsed.userRoleId ?? ''),
    };
  } catch {
    return { enabled: false, guildId: '', channelId: '', jpChannelId: '', enChannelId: '', memberRoleId: '', userRoleId: '' };
  }
}

export async function loadDiscordCommunityPanelsConfig(db: D1Like): Promise<DiscordCommunityPanelsConfig> {
  const empty: DiscordCommunityPanelsConfig = {
    language: { channelId: '', jpRoleId: '', enRoleId: '' },
    support: { channelId: '', jpChannelId: '', enChannelId: '' },
  };
  try {
    const row = await db
      .prepare(`SELECT value FROM discord_settings WHERE key = 'discord_community_panels'`)
      .first<{ value: string }>();
    if (!row?.value) return empty;
    const parsed = JSON.parse(row.value) as Partial<DiscordCommunityPanelsConfig>;
    const jpSupportCh = String(parsed.support?.jpChannelId ?? parsed.support?.channelId ?? '').trim();
    const enSupportCh = String(parsed.support?.enChannelId ?? '').trim();
    return {
      language: {
        channelId: String(parsed.language?.channelId ?? ''),
        jpRoleId: String(parsed.language?.jpRoleId ?? ''),
        enRoleId: String(parsed.language?.enRoleId ?? ''),
      },
      support: {
        channelId: jpSupportCh || String(parsed.support?.channelId ?? ''),
        jpChannelId: jpSupportCh,
        enChannelId: enSupportCh,
      },
    };
  } catch {
    return empty;
  }
}

export async function loadDiscordContactConfig(db: D1Like): Promise<DiscordContactConfig> {
  try {
    const row = await db
      .prepare(`SELECT value FROM discord_settings WHERE key = 'discord_contact_config'`)
      .first<{ value: string }>();
    if (row?.value) {
      const parsed = JSON.parse(row.value) as Partial<DiscordContactConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        channelId: String(parsed.channelId ?? '').trim(),
      };
    }
    const legacy = await db
      .prepare(`SELECT value FROM discord_settings WHERE key = 'contact_channel_id'`)
      .first<{ value: string }>();
    const ch = String(legacy?.value ?? '').trim();
    return { enabled: Boolean(ch), channelId: ch };
  } catch {
    return { enabled: false, channelId: '' };
  }
}

export async function forwardTicketToDiscordContactChannel(
  db: D1Like,
  env: DiscordVerifyEnv,
  params: {
    ticketId: string;
    category: string;
    subject: string;
    body: string;
    userLabel: string;
    source: 'web' | 'app' | 'discord';
    lang: 'ja' | 'en';
  }
): Promise<boolean> {
  const token = (env.DISCORD_BOT_TOKEN ?? '').trim();
  const cfg = await loadDiscordContactConfig(db);
  const channelId = cfg.enabled ? cfg.channelId : (env.DISCORD_CONTACT_CHANNEL_ID ?? '').trim();
  const webhookUrl = (env.DISCORD_CONTACT_WEBHOOK_URL ?? '').trim();
  const useBot = Boolean(token && /^\d{5,30}$/.test(channelId));
  const useWebhook = Boolean(!useBot && webhookUrl && /^https:\/\/discord\.com\/api\/webhooks\//i.test(webhookUrl));
  if (!useBot && !useWebhook) return false;

  const color =
    params.category === 'bug' ? 0xef4444 : params.category === 'device' ? 0x3b82f6 : 0xff5500;
  const excerpt = params.body.trim().slice(0, 800) || '(no body)';
  const payload = {
    embeds: [
      {
        title: `[新規チケット] ${params.ticketId} — ${params.subject}`.slice(0, 256),
        description: excerpt,
        color,
        fields: [
          { name: 'ユーザー', value: params.userLabel.slice(0, 128), inline: true },
          { name: 'カテゴリ / 経路', value: `${params.category} / ${params.source} (${params.lang})`, inline: true },
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  };

  try {
    const res = useBot
      ? await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bot ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'MOUSE-DECK-Site/1.0',
          },
          body: JSON.stringify(payload),
        })
      : await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
    return res.ok;
  } catch {
    return false;
  }
}

export async function revokeDiscordVerifyRolesForUser(
  db: D1Like,
  env: DiscordVerifyEnv,
  discordUserId: string
): Promise<boolean> {
  const token = (env.DISCORD_BOT_TOKEN ?? '').trim();
  const uid = discordUserId.trim();
  if (!token || !/^\d{5,30}$/.test(uid)) return false;
  const cfg = await loadDiscordVerifyConfig(db);
  const guildId = await resolveGuildId(env, cfg);
  if (!guildId) return false;
  let ok = true;
  if (cfg.memberRoleId) {
    ok = (await removeDiscordRole(token, guildId, uid, cfg.memberRoleId)) && ok;
  }
  if (cfg.userRoleId) {
    ok = (await removeDiscordRole(token, guildId, uid, cfg.userRoleId)) && ok;
  }
  return ok;
}

export async function sendRichTicketDiscordDm(
  db: D1Like,
  env: DiscordVerifyEnv,
  params: {
    accountId: string;
    ticketId: string;
    subject: string;
    excerpt?: string;
    eventType: 'reply' | 'admin_ticket' | 'resolved' | 'auto_resolved' | 'locked';
    lang?: 'ja' | 'en';
  }
): Promise<boolean> {
  const token = (env.DISCORD_BOT_TOKEN ?? '').trim();
  if (!token) return false;
  try {
    const prefRow = await db
      .prepare(
        `SELECT a.pref_discord_dm, ap.provider_subject
         FROM accounts a
         JOIN account_providers ap ON ap.account_id = a.id
         WHERE a.id = ? AND ap.provider = 'discord'
         LIMIT 1`
      )
      .bind(params.accountId)
      .first<{ pref_discord_dm: number | null; provider_subject: string }>();
    if (!prefRow?.provider_subject || prefRow.pref_discord_dm === 0) return false;

    const isEn = params.lang === 'en';
    const ticketsUrl = isEn
      ? 'https://mouse-deck.dr3ko.workers.dev/en/tickets'
      : 'https://mouse-deck.dr3ko.workers.dev/jp/tickets';
    const headingMap: Record<typeof params.eventType, { ja: string; en: string; color: number }> = {
      reply: { ja: 'サポートから返信がありました', en: 'Support replied to your ticket', color: 0xff5500 },
      admin_ticket: { ja: '運営から新しいチケットが届きました', en: 'Support opened a ticket for you', color: 0x3b82f6 },
      resolved: { ja: 'チケットが解決済みになりました', en: 'Your ticket was marked resolved', color: 0x22c55e },
      auto_resolved: { ja: 'チケットが自動で解決済みになりました', en: 'Your ticket was auto-resolved', color: 0x22c55e },
      locked: { ja: 'チケットが完了しました', en: 'Your ticket has been finalized', color: 0x71717a },
    };
    const meta = headingMap[params.eventType];
    const cleanExcerpt = (params.excerpt ?? '').trim().slice(0, 300);
    const descriptionLines = [
      `**${params.subject.slice(0, 120)}**`,
      ...(cleanExcerpt ? ['', cleanExcerpt] : []),
    ];

    return await sendDiscordDmPayload(token, prefRow.provider_subject, {
      embeds: [
        {
          title: meta[isEn ? 'en' : 'ja'],
          description: descriptionLines.join('\n'),
          color: meta.color,
          fields: [
            { name: isEn ? 'Ticket ID' : 'チケットID', value: `\`${params.ticketId}\``, inline: true },
          ],
          timestamp: new Date().toISOString(),
        },
      ],
      components: [
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 5,
              label: isEn ? 'Open Ticket ↗' : 'チケットを開く ↗',
              url: ticketsUrl,
            },
          ],
        },
      ],
    });
  } catch {
    return false;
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
  roles: string[],
  lang: 'ja' | 'en' = 'ja'
): Promise<boolean> {
  const botToken = (env.DISCORD_BOT_TOKEN ?? '').trim();
  const cleanChannelId = channelId.trim();
  const cleanUserId = discordUserId.trim();
  if (!botToken || !cleanChannelId || !cleanUserId || roles.length === 0) {
    return false;
  }
  const roleText = roles.map((r) => `\`${r}\``).join(' / ');
  const content =
    lang === 'en'
      ? `<@${cleanUserId}> has completed account verification!\nAssigned roles: ${roleText}`
      : `<@${cleanUserId}> さんのアカウント認証が完了しました！\n付与ロール: ${roleText}`;
  try {
    const res = await fetch(`https://discord.com/api/v10/channels/${cleanChannelId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${botToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        content,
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
  lang?: 'ja' | 'en';
}): string {
  const { userId, roles, newlyAddedRoles, hasHardware, hasUserRoleConfigured, lang = 'ja' } = params;
  const roleText = roles.map((r) => `\`${r}\``).join(' / ');
  if (lang === 'en') {
    if (newlyAddedRoles.length === 0) {
      const base = `Your account is already verified (ID: \`${userId}\`).\nCurrent roles: ${roleText}`;
      if (!hasHardware && hasUserRoleConfigured) {
        return `${base}\nConnect a physical mouse in the Windows app and press Verify again to receive \`DECK\u00A0USER\`.`;
      }
      return base;
    }
    const base = `Verification complete (ID: \`${userId}\`).\nAssigned roles: ${roleText}`;
    if (!hasHardware && hasUserRoleConfigured) {
      return `${base}\nConnect a physical mouse in the Windows app to also receive \`DECK\u00A0USER\`.`;
    }
    return base;
  }
  if (newlyAddedRoles.length === 0) {
    const base = `すでにロールが付与されており、認証は完了しています（ID: \`${userId}\`）\n現在のロール: ${roleText}`;
    if (!hasHardware && hasUserRoleConfigured) {
      return `${base}\n※Windows アプリで実機マウスを接続したあとに再度押すと \`DECK\u00A0USER\` ロールが追加されます。`;
    }
    return base;
  }
  const base = `認証が完了しました（ID: \`${userId}\`）\n付与ロール: ${roleText}`;
  if (!hasHardware && hasUserRoleConfigured) {
    return `${base}\n※Windows アプリで実機マウスを接続すると \`DECK\u00A0USER\` ロールも付与されます。`;
  }
  return base;
}

export async function grantDiscordVerifyRolesForAccount(
  db: D1Like,
  env: DiscordVerifyEnv,
  accountId: string,
  discordUserId: string,
  explicitGuildId?: string | null,
  knownExistingRoleIds?: string[] | null,
  preferredLang: 'ja' | 'en' = 'ja'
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
  const resolvedChannelId =
    preferredLang === 'en'
      ? cfg.enChannelId || cfg.jpChannelId || cfg.channelId
      : cfg.jpChannelId || cfg.channelId || cfg.enChannelId;
  if (!cfg.enabled) {
    return {
      ok: false,
      roles: [],
      newlyAddedRoles: [],
      hasHardware: false,
      hasUserRoleConfigured: Boolean(cfg.userRoleId),
      channelId: resolvedChannelId,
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
    channelId: resolvedChannelId,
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

function detectInteractionLang(
  body: Record<string, any>,
  panelsCfg?: DiscordCommunityPanelsConfig,
  verifyCfg?: DiscordVerifyConfig
): 'ja' | 'en' {
  const customId = String(body.data?.custom_id ?? '');
  if (customId.endsWith('_en')) return 'en';
  if (customId.endsWith('_ja')) return 'ja';
  const chId = String(body.channel_id ?? '').trim();
  if (chId) {
    if (
      (verifyCfg?.enChannelId && chId === verifyCfg.enChannelId) ||
      (panelsCfg?.support?.enChannelId && chId === panelsCfg.support.enChannelId)
    ) {
      return 'en';
    }
    if (
      (verifyCfg?.jpChannelId && chId === verifyCfg.jpChannelId) ||
      (panelsCfg?.support?.jpChannelId && chId === panelsCfg.support.jpChannelId)
    ) {
      return 'ja';
    }
  }
  const memberRoles = Array.isArray(body.member?.roles)
    ? body.member.roles.map((r: unknown) => String(r))
    : [];
  if (panelsCfg?.language?.enRoleId && memberRoles.includes(panelsCfg.language.enRoleId)) return 'en';
  if (panelsCfg?.language?.jpRoleId && memberRoles.includes(panelsCfg.language.jpRoleId)) return 'ja';
  const locale = String(body.locale ?? body.guild_locale ?? '').toLowerCase();
  if (locale.startsWith('ja')) return 'ja';
  if (locale) return 'en';
  return 'ja';
}

function generateDiscordTicketId(category: string): string {
  const prefixMap: Record<string, string> = {
    bug: 'BUG',
    device: 'DEV',
    feature: 'FEA',
    account: 'ACC',
    legal: 'LEG',
    other: 'OTH',
  };
  const now = new Date();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[buf[i] % chars.length];
  return `MD-${prefixMap[category] ?? 'OTH'}-${ym}-${code}`;
}

export async function handleDiscordInteraction(
  env: DiscordVerifyEnv,
  request: Request,
  ctx?: { waitUntil(promise: Promise<unknown>): void }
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

  const customId = String(body.data?.custom_id ?? '');
  const [panelsCfg, verifyCfgLoaded] = env.DB
    ? await Promise.all([
        loadDiscordCommunityPanelsConfig(env.DB),
        loadDiscordVerifyConfig(env.DB),
      ])
    : [undefined, undefined];
  const lang = detectInteractionLang(body, panelsCfg, verifyCfgLoaded);
  const isEn = lang === 'en';
  const discordUserId = String(body.member?.user?.id ?? body.user?.id ?? '').trim();
  const guildIdFromBody = String(body.guild_id ?? env.DISCORD_GUILD_ID ?? '').trim();

  // --- Language selector buttons (JP / EN) ---
  if (body.type === 3 && (customId === 'md_lang_jp' || customId === 'md_lang_en')) {
    if (!env.DB || !env.DISCORD_BOT_TOKEN || !discordUserId) {
      return ephemeralReply(
        customId === 'md_lang_en'
          ? 'Could not update language role right now.'
          : '現在言語ロールを更新できません。少し時間をおいてお試しください。'
      );
    }
    const targetRoleId = customId === 'md_lang_en' ? panelsCfg?.language.enRoleId : panelsCfg?.language.jpRoleId;
    const otherRoleId = customId === 'md_lang_en' ? panelsCfg?.language.jpRoleId : panelsCfg?.language.enRoleId;
    if (!targetRoleId) {
      return ephemeralReply(
        customId === 'md_lang_en'
          ? 'The English role is not configured yet.'
          : '日本語ロールがまだ設定されていません。'
      );
    }
    const verifyCfg = await loadDiscordVerifyConfig(env.DB);
    const guildId = guildIdFromBody || (await resolveGuildId(env, verifyCfg));
    if (!guildId) {
      return ephemeralReply('Server ID not configured.');
    }
    await putDiscordMemberRole(env.DISCORD_BOT_TOKEN.trim(), guildId, discordUserId, targetRoleId);
    if (otherRoleId && otherRoleId !== targetRoleId) {
      await removeDiscordRole(env.DISCORD_BOT_TOKEN.trim(), guildId, discordUserId, otherRoleId);
    }
    return ephemeralReply(
      customId === 'md_lang_en'
        ? 'Language set to **English**. Announcements and support replies will be shown in English.'
        : '言語を **日本語** に設定しました。今後の案内は日本語で表示されます。'
    );
  }

  // --- Legacy self-help quick answer buttons -> redirect concisely to App Guide ---
  if (
    body.type === 3 &&
    (customId === 'md_help_connection' ||
      customId === 'md_help_battery' ||
      customId === 'md_help_account')
  ) {
    const guideUrl = `https://mouse-deck.dr3ko.workers.dev/${isEn ? 'en' : 'jp'}/guide`;
    return ephemeralReply(
      isEn
        ? `Please check the App Guide: ${guideUrl}`
        : `アプリガイドをご確認ください：${guideUrl}`
    );
  }

  // --- Support ticket creation button -> open Modal (or verify link if unlinked) ---
  if (
    body.type === 3 &&
    (customId === 'md_support_create_ticket' ||
      customId === 'md_support_create_ticket_ja' ||
      customId === 'md_support_create_ticket_en')
  ) {
    if (!env.DB || !discordUserId) {
      return ephemeralReply(
        isEn ? 'Support server is temporarily unavailable.' : '現在サポートサーバーに接続できません。'
      );
    }
    const account = await env.DB
      .prepare(
        `SELECT a.id, a.user_id, a.banned_at, a.ticket_blocked
         FROM account_providers ap
         JOIN accounts a ON a.id = ap.account_id
         WHERE ap.provider = 'discord' AND ap.provider_subject = ? AND a.deleted_at IS NULL
         LIMIT 1`
      )
      .bind(discordUserId)
      .first<{ id: string; user_id: string; banned_at: string | null; ticket_blocked: number | null }>();

    if (!account) {
      const cfg = await loadDiscordVerifyConfig(env.DB);
      const signingSecret = (env.DISCORD_PUBLIC_KEY || env.DISCORD_BOT_TOKEN || '').trim();
      const guildId = guildIdFromBody || cfg.guildId || '';
      const verifyToken = signingSecret
        ? await createDiscordVerifyToken(signingSecret, { discordUserId, guildId })
        : '';
      const verifyUrl = verifyToken
        ? `https://mouse-deck.dr3ko.workers.dev/${isEn ? 'en' : 'jp'}/discord-verify?verify_token=${encodeURIComponent(verifyToken)}`
        : `https://mouse-deck.dr3ko.workers.dev/${isEn ? 'en' : 'jp'}/discord-verify`;
      return ephemeralReply(
        isEn
          ? 'Link your MOUSE DECK account first to create a support ticket from Discord.'
          : 'Discord からチケットを作成するには、先に MOUSE DECK アカウントとの連携が必要です。',
        [{ type: 1, components: [{ type: 2, style: 5, label: isEn ? 'Link Discord Account' : 'Discord 連携ページへ進む', url: verifyUrl }] }]
      );
    }
    if (account.banned_at || account.ticket_blocked) {
      return ephemeralReply(
        isEn
          ? 'Creating new support tickets is currently restricted for this account.'
          : '現在このアカウントからの新規チケット作成は制限されています。'
      );
    }
    const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    const usedRow = await env.DB
      .prepare(`SELECT COUNT(*) AS cnt FROM support_tickets WHERE account_id = ? AND initiated_by_admin = 0 AND created_at >= ?`)
      .bind(account.id, startOfDayIso)
      .first<{ cnt: number }>();
    if (Number(usedRow?.cnt ?? 0) >= 5) {
      return ephemeralReply(
        isEn
          ? 'You have reached today\'s ticket limit (5 per day). Please try again later.'
          : '本日のチケット作成上限（1日5件）に達しました。時間をおいて再度お試しください。'
      );
    }

    return new Response(
      JSON.stringify({
        type: 9, // MODAL
        data: {
          custom_id: 'md_modal_create_ticket',
          title: isEn ? 'Create Support Ticket' : 'サポートチケットを作成',
          components: [
            {
              type: 1,
              components: [
                {
                  type: 4,
                  custom_id: 'category',
                  style: 1,
                  label: isEn ? 'Category (bug / device / feature / account / other)' : 'カテゴリ（bug / device / feature / account / other）',
                  placeholder: 'bug',
                  required: false,
                  max_length: 20,
                },
              ],
            },
            {
              type: 1,
              components: [
                {
                  type: 4,
                  custom_id: 'subject',
                  style: 1,
                  label: isEn ? 'Subject' : '件名',
                  required: true,
                  min_length: 2,
                  max_length: 100,
                },
              ],
            },
            {
              type: 1,
              components: [
                {
                  type: 4,
                  custom_id: 'body',
                  style: 2,
                  label: isEn ? 'Details' : 'お問い合わせ内容',
                  required: true,
                  min_length: 5,
                  max_length: 2000,
                },
              ],
            },
          ],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // --- Modal submit: create support ticket ---
  if (body.type === 5 && customId === 'md_modal_create_ticket') {
    if (!env.DB || !discordUserId) {
      return ephemeralReply(
        isEn ? 'Failed to create ticket.' : 'チケットの作成に失敗しました。'
      );
    }
    const account = await env.DB
      .prepare(
        `SELECT a.id, a.user_id, a.display_name, a.email, a.banned_at, a.ticket_blocked
         FROM account_providers ap
         JOIN accounts a ON a.id = ap.account_id
         WHERE ap.provider = 'discord' AND ap.provider_subject = ? AND a.deleted_at IS NULL
         LIMIT 1`
      )
      .bind(discordUserId)
      .first<{ id: string; user_id: string; display_name: string; email: string | null; banned_at: string | null; ticket_blocked: number | null }>();
    if (!account) {
      return ephemeralReply(
        isEn ? 'Linked account not found.' : '連携済みアカウントが見つかりませんでした。'
      );
    }
    if (account.banned_at || account.ticket_blocked) {
      return ephemeralReply(
        isEn
          ? 'Creating new support tickets is currently restricted for this account.'
          : '現在このアカウントからの新規チケット作成は制限されています。'
      );
    }
    const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
    const usedRow = await env.DB
      .prepare(`SELECT COUNT(*) AS cnt FROM support_tickets WHERE account_id = ? AND initiated_by_admin = 0 AND created_at >= ?`)
      .bind(account.id, startOfDayIso)
      .first<{ cnt: number }>();
    if (Number(usedRow?.cnt ?? 0) >= 5) {
      return ephemeralReply(
        isEn
          ? 'You have reached today\'s ticket limit (5 per day).'
          : '本日のチケット作成上限（1日5件）に達しました。'
      );
    }

    const values: Record<string, string> = {};
    for (const row of Array.isArray(body.data?.components) ? body.data.components : []) {
      for (const comp of Array.isArray(row?.components) ? row.components : []) {
        if (comp?.custom_id && typeof comp?.value === 'string') {
          values[String(comp.custom_id)] = comp.value.trim();
        }
      }
    }
    const allowedCats = new Set(['bug', 'device', 'feature', 'account', 'legal', 'other']);
    const catRaw = (values.category ?? 'other').toLowerCase();
    const category = allowedCats.has(catRaw) ? catRaw : 'other';
    const subject = (values.subject ?? '').slice(0, 120);
    const msgBody = (values.body ?? '').slice(0, 4000);
    if (!subject || !msgBody) {
      return ephemeralReply(
        isEn ? 'Subject and details are required.' : '件名とお問い合わせ内容は必須です。'
      );
    }

    const nowIso = new Date().toISOString();
    const ticketId = generateDiscordTicketId(category);
    const seqRow = await env.DB
      .prepare(`SELECT COALESCE(MAX(seq_no), 0) + 1 AS next_seq FROM support_tickets`)
      .first<{ next_seq: number }>();
    const senderLabel = String(account.display_name || account.user_id);
    const randSuffix = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);

    await env.DB
      .prepare(
        `INSERT INTO support_tickets (id, seq_no, account_id, category, subject, language, status, unread_by_user, unread_by_admin, diagnostics_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', 0, 1, NULL, ?, ?)`
      )
      .bind(ticketId, Number(seqRow?.next_seq ?? 1), account.id, category, subject, lang, nowIso, nowIso)
      .run();
    await env.DB
      .prepare(`INSERT INTO support_ticket_messages (id, ticket_id, sender, sender_label, body, attachments_json, created_at) VALUES (?, ?, 'user', ?, ?, '[]', ?)`)
      .bind(`msg_${randSuffix()}`, ticketId, senderLabel, msgBody, nowIso)
      .run();
    await env.DB
      .prepare(`INSERT INTO support_ticket_events (id, ticket_id, kind, label_ja, label_en, created_at) VALUES (?, ?, 'created', 'Discord からチケットを作成しました', 'Ticket created from Discord', ?)`)
      .bind(`ev_${randSuffix()}`, ticketId, nowIso)
      .run();

    const sideTasks: Promise<unknown>[] = [
      forwardTicketToDiscordContactChannel(env.DB, env, {
        ticketId,
        category,
        subject,
        body: msgBody,
        userLabel: senderLabel,
        source: 'discord',
        lang,
      }),
    ];
    if (account.email) {
      sideTasks.push(
        sendTemplatedEmail(env, account.email, buildTicketCreatedEmail(ticketId, subject, lang), lang)
      );
    }
    const bgPromise = Promise.allSettled(sideTasks);
    if (ctx) ctx.waitUntil(bgPromise);
    else void bgPromise;

    const ticketsUrl = `https://mouse-deck.dr3ko.workers.dev/${isEn ? 'en' : 'jp'}/tickets`;
    return ephemeralReply(
      isEn
        ? `Ticket **\`${ticketId}\`** created.\nSubject: **${subject}**\nYou can view and continue the conversation on My Tickets.`
        : `チケット **\`${ticketId}\`** を作成しました。\n件名：**${subject}**\nマイチケットページまたはアプリでやり取りを確認できます。`,
      [{ type: 1, components: [{ type: 2, style: 5, label: isEn ? 'Open My Tickets ↗' : 'マイチケットを開く ↗', url: ticketsUrl }] }]
    );
  }

  // Component button click: role verification
  if (
    body.type === 3 &&
    (customId === 'md_verify_account' ||
      customId === 'md_verify_account_ja' ||
      customId === 'md_verify_account_en')
  ) {
    if (!env.DB) {
      return ephemeralReply(
        isEn
          ? 'Verification server is temporarily unavailable.'
          : '現在認証サーバーに接続できません。少し時間をおいてお試しください。'
      );
    }
    if (!discordUserId) {
      return ephemeralReply(
        isEn ? 'Could not retrieve Discord user info.' : 'Discord ユーザー情報を取得できませんでした。'
      );
    }

    const cfg = await loadDiscordVerifyConfig(env.DB);
    if (!cfg.enabled) {
      return ephemeralReply(
        isEn ? 'Account verification is temporarily paused.' : '現在アカウント認証機能は一時停止中です。'
      );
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
      const guildId = guildIdFromBody || cfg.guildId || '';
      const verifyToken = signingSecret
        ? await createDiscordVerifyToken(signingSecret, { discordUserId, guildId })
        : '';
      const verifyUrl = verifyToken
        ? `https://mouse-deck.dr3ko.workers.dev/${isEn ? 'en' : 'jp'}/discord-verify?verify_token=${encodeURIComponent(verifyToken)}`
        : `https://mouse-deck.dr3ko.workers.dev/${isEn ? 'en' : 'jp'}/discord-verify`;
      return ephemeralReply(
        isEn
          ? 'Click below to link your Discord account and complete role verification.'
          : '下のボタンから Discord 連携ページへ進んで認証を完了してください。',
        [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 5,
                label: isEn ? 'Link Discord Account' : 'Discord 連携ページへ進む',
                url: verifyUrl,
              },
            ],
          },
        ]
      );
    }

    if (account.banned_at) {
      return ephemeralReply(
        isEn
          ? 'This account is currently suspended and cannot be verified.'
          : 'このアカウントは現在利用制限中のため認証できません。'
      );
    }

    const guildId = guildIdFromBody || cfg.guildId || '';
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
      knownExistingRoleIds,
      lang
    );
    if (!res.ok) {
      return ephemeralReply(
        isEn
          ? `Verified account (\`${account.user_id}\`), but failed to assign roles. Please try again later.`
          : `アカウント（\`${account.user_id}\`）の確認はできましたが、ロール付与に失敗しました。時間をおいてお試しください。`
      );
    }

    if (res.newlyAddedRoles.length > 0 && interactionChannelId) {
      await postDiscordVerifyPublicNotice(env, interactionChannelId, discordUserId, res.newlyAddedRoles, lang);
    }

    return ephemeralReply(
      formatDiscordVerifyReplyMessage({
        userId: account.user_id,
        roles: res.roles,
        newlyAddedRoles: res.newlyAddedRoles,
        hasHardware: res.hasHardware,
        hasUserRoleConfigured: res.hasUserRoleConfigured,
        lang,
      })
    );
  }

  return ephemeralReply(isEn ? 'Unsupported action.' : '未対応の操作です。');
}
