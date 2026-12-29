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

function ephemeralReply(content: string): Response {
  return new Response(
    JSON.stringify({
      type: 4, // CHANNEL_MESSAGE_WITH_SOURCE
      data: {
        content,
        flags: 64, // EPHEMERAL: visible ONLY to clicking user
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
      return ephemeralReply(
        'まだ MOUSE DECK アカウントと Discord が連携されていません。\n\n以下の公式サイト（またはアプリ設定）からログインまたは Discord 連携を行い、もう一度このボタンを押してください。\nhttps://mouse-deck.dr3ko.workers.dev/jp'
      );
    }

    if (account.banned_at) {
      return ephemeralReply('このアカウントは現在利用制限（凍結）中のため認証できません。');
    }

    const guildId = String(body.guild_id ?? env.DISCORD_GUILD_ID ?? '');
    const granted: string[] = [];
    if (cfg.memberRoleId) {
      const ok = await grantDiscordRole(env.DISCORD_BOT_TOKEN, guildId, discordUserId, cfg.memberRoleId);
      if (ok) granted.push('`DECK MEMBER`');
    }

    const hasHw = await accountHasVerifiedHardware(env.DB, account.id, account.anon_id);
    if (hasHw && cfg.userRoleId) {
      const ok = await grantDiscordRole(env.DISCORD_BOT_TOKEN, guildId, discordUserId, cfg.userRoleId);
      if (ok) granted.push('`DECK USER`');
    }

    if (granted.length === 0) {
      return ephemeralReply(
        `MOUSE DECK アカウント（\`${account.user_id}\`）の確認は完了しましたが、ロール付与に失敗しました。運営側で Bot のロール位置・権限設定を確認中です。`
      );
    }

    const hwNote = !hasHw && cfg.userRoleId
      ? '\n\n※Windows アプリでログインして実機マウスを接続すると、`DECK USER` ロールも自動で追加付与されます。'
      : '';
    return ephemeralReply(
      `✅ アカウント認証が完了しました！（ID: \`${account.user_id}\`）\n付与されたロール: ${granted.join(' / ')}${hwNote}`
    );
  }

  return ephemeralReply('未対応の操作です。');
}
