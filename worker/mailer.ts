export interface MailerEnv {
  MAIL_GAS_URL?: string;
  MAIL_GAS_SECRET?: string;
  CONTACT_GAS_URL?: string;
  CONTACT_GAS_SECRET?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
}

export interface RenderedEmail {
  subject: string;
  textBody: string;
  senderName?: string;
  legacyType?: string;
  legacyExtra?: Record<string, unknown>;
}

const SITE_JA = 'https://mouse-deck.dr3ko.workers.dev/jp';
const SITE_EN = 'https://mouse-deck.dr3ko.workers.dev/en';

export async function sendMailViaGas(
  env: MailerEnv,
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

export async function sendTemplatedEmail(
  env: MailerEnv,
  toEmail: string | null | undefined,
  email: RenderedEmail,
  lang: 'ja' | 'en' = 'ja'
): Promise<boolean> {
  const clean = (toEmail ?? '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return false;
  return sendMailViaGas(env, {
    type: email.legacyType ?? 'generic',
    toEmail: clean,
    lang,
    subject: email.subject,
    textBody: email.textBody,
    senderName: email.senderName ?? 'MOUSE DECK',
    ...(email.legacyExtra ?? {}),
  });
}

export function buildOtpEmail(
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
  code: string,
  lang: 'ja' | 'en' = 'ja'
): RenderedEmail {
  const isEn = lang === 'en';
  const labels: Record<string, { ja: string; en: string }> = {
    signup: { ja: '新規アカウント登録の認証コード', en: 'Sign-up verification code' },
    login: { ja: 'ログイン認証コード', en: 'Sign-in verification code' },
    '2fa': { ja: '2段階認証コード', en: 'Two-factor authentication code' },
    link_email: { ja: 'メールアドレス連携の確認コード', en: 'Email linking verification code' },
    email_change: { ja: '通知用メールアドレス変更の確認コード', en: 'Email change verification code' },
    password_set: { ja: 'パスワード設定の確認コード', en: 'Password setup verification code' },
    password_reset: { ja: 'パスワード再設定の確認コード', en: 'Password reset verification code' },
    recover_id: { ja: 'ユーザーID確認の認証コード', en: 'User ID recovery verification code' },
    reauth: { ja: '本人確認コード', en: 'Identity verification code' },
    '2fa_toggle': { ja: '2段階認証設定変更の確認コード', en: 'Two-factor setting verification code' },
  };
  const label = labels[purpose] ?? labels.login;
  return {
    subject: isEn
      ? `[MOUSE DECK] ${label.en}: ${code}`
      : `【MOUSE DECK】${label.ja}：${code}`,
    textBody: isEn
      ? `${label.en}:\n\n${code}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.`
      : `${label.ja}です。\n\n${code}\n\n有効期限は 10 分間です。心当たりがない場合は、このメールを破棄してください。`,
    legacyType: purpose === 'email_change' ? 'otp_email_change' : 'otp_login',
    legacyExtra: { code },
  };
}

export function buildWelcomeEmail(userId: string, displayName: string, lang: 'ja' | 'en' = 'ja'): RenderedEmail {
  const name = displayName.trim() || userId;
  if (lang === 'en') {
    return {
      subject: '[MOUSE DECK] Welcome to MOUSE DECK',
      textBody: `Hello ${name},\n\nYour MOUSE DECK account is ready.\nUser ID: ${userId}\n\nYou can manage support tickets, notification preferences, and view your synced mouse collection at:\n${SITE_EN}`,
    };
  }
  return {
    subject: '【MOUSE DECK】アカウント作成が完了しました',
    textBody: `${name} 様\n\nMOUSE DECK アカウントの作成が完了しました。\nユーザーID: ${userId}\n\nサポートチケットの作成・履歴確認や通知設定、同期されたマイコレクションの閲覧は以下の公式サイトおよびアプリからご利用いただけます。\n${SITE_JA}`,
  };
}

export function buildSecurityAlertEmail(
  kind:
    | 'password_changed'
    | 'password_set'
    | '2fa_enabled'
    | '2fa_disabled'
    | 'provider_linked'
    | 'provider_merged'
    | 'provider_unlinked'
    | 'backup_codes_regenerated'
    | 'new_device_login'
    | 'email_changed_old'
    | 'email_changed_new'
    | 'deletion_requested'
    | 'deletion_completed'
    | 'account_banned'
    | 'account_unbanned',
  detail: { provider?: string; deviceLabel?: string; newEmail?: string; scheduledAt?: string; reason?: string; userId?: string },
  lang: 'ja' | 'en' = 'ja'
): RenderedEmail {
  const isEn = lang === 'en';
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const footer = isEn
    ? `\n\nIf you did not perform this action, please secure your account or contact support: ${SITE_EN}/contact`
    : `\n\nこの操作に心当たりがない場合は、直ちにアカウント設定をご確認のうえお問い合わせください：${SITE_JA}/contact`;

  switch (kind) {
    case 'password_set':
      return {
        subject: isEn ? '[MOUSE DECK] Password has been set' : '【MOUSE DECK】パスワードが設定されました',
        textBody: isEn
          ? `A password was set for your MOUSE DECK account at ${nowStr}.${footer}`
          : `${nowStr} に MOUSE DECK アカウントへパスワードが設定されました。${footer}`,
      };
    case 'password_changed':
      return {
        subject: isEn ? '[MOUSE DECK] Password changed' : '【MOUSE DECK】パスワードが変更されました',
        textBody: isEn
          ? `Your MOUSE DECK password was changed at ${nowStr}. All other signed-in devices have been signed out for security.${footer}`
          : `${nowStr} に MOUSE DECK のパスワードが変更されました。安全のため、他の端末のログイン状態は自動で解除されました。${footer}`,
      };
    case '2fa_enabled':
      return {
        subject: isEn ? '[MOUSE DECK] Two-factor authentication enabled' : '【MOUSE DECK】2段階認証が有効になりました',
        textBody: isEn
          ? `Two-factor authentication (2FA) was enabled on your account at ${nowStr}.${footer}`
          : `${nowStr} にアカウントの2段階認証が有効になりました。${footer}`,
      };
    case '2fa_disabled':
      return {
        subject: isEn ? '[MOUSE DECK] Two-factor authentication disabled' : '【MOUSE DECK】2段階認証がオフになりました',
        textBody: isEn
          ? `Two-factor authentication (2FA) was turned off on your account at ${nowStr}.${footer}`
          : `${nowStr} にアカウントの2段階認証がオフになりました。${footer}`,
      };
    case 'provider_linked':
      return {
        subject: isEn ? `[MOUSE DECK] ${detail.provider ?? 'Sign-in method'} linked` : `【MOUSE DECK】${detail.provider ?? 'ログイン手段'} を連携しました`,
        textBody: isEn
          ? `${detail.provider ?? 'A new sign-in method'} was linked to your MOUSE DECK account at ${nowStr}.${footer}`
          : `${nowStr} に ${detail.provider ?? '新しいログイン手段'} がアカウントへ連携されました。${footer}`,
      };
    case 'provider_merged':
      return {
        subject: isEn ? `[MOUSE DECK] Account merged with ${detail.provider ?? 'external login'}` : `【MOUSE DECK】${detail.provider ?? '外部ログイン'} への統合が完了しました`,
        textBody: isEn
          ? `Your account was merged into ${detail.provider ?? 'external sign-in'} at ${nowStr}. Your separate email slot is now available if you wish to link another email address.${footer}`
          : `${nowStr} にアカウントが ${detail.provider ?? '外部ログイン'} へ統合されました。メール連携枠は空いた状態になっており、別のメールアドレスを連携することも可能です。${footer}`,
      };
    case 'provider_unlinked':
      return {
        subject: isEn ? `[MOUSE DECK] ${detail.provider ?? 'Sign-in method'} unlinked` : `【MOUSE DECK】${detail.provider ?? 'ログイン手段'} の連携を解除しました`,
        textBody: isEn
          ? `${detail.provider ?? 'A sign-in method'} was unlinked from your MOUSE DECK account at ${nowStr}.${footer}`
          : `${nowStr} に ${detail.provider ?? 'ログイン手段'} の連携が解除されました。${footer}`,
      };
    case 'backup_codes_regenerated':
      return {
        subject: isEn ? '[MOUSE DECK] Emergency backup codes regenerated' : '【MOUSE DECK】緊急バックアップコードが再発行されました',
        textBody: isEn
          ? `New emergency backup codes were generated at ${nowStr}. Previous codes are no longer valid.${footer}`
          : `${nowStr} に緊急バックアップコードが再発行されました。以前のコードはすべて無効になっています。${footer}`,
      };
    case 'new_device_login':
      return {
        subject: isEn ? '[MOUSE DECK] New sign-in detected' : '【MOUSE DECK】新しい端末からのログインを検知しました',
        textBody: isEn
          ? `A sign-in to your MOUSE DECK account was detected at ${nowStr}.\nDevice: ${detail.deviceLabel ?? 'Unknown device'}${footer}`
          : `${nowStr} に新しい端末またはブラウザからログインがありました。\n端末情報: ${detail.deviceLabel ?? '不明な端末'}${footer}`,
      };
    case 'email_changed_old':
      return {
        subject: isEn ? '[MOUSE DECK] Notification email address changed' : '【MOUSE DECK】通知用メールアドレスが変更されました',
        textBody: isEn
          ? `Your notification email was changed to ${detail.newEmail ?? 'a new address'} at ${nowStr}.${footer}`
          : `${nowStr} に通知用メールアドレスが ${detail.newEmail ?? '新しいアドレス'} へ変更されました。${footer}`,
      };
    case 'email_changed_new':
      return {
        subject: isEn ? '[MOUSE DECK] Notification email updated' : '【MOUSE DECK】通知用メールアドレスに設定されました',
        textBody: isEn
          ? `This address is now set as the notification email for your MOUSE DECK account (${nowStr}).${footer}`
          : `${nowStr} にこのメールアドレスが MOUSE DECK アカウントの通知先に設定されました。${footer}`,
      };
    case 'deletion_requested':
      return {
        subject: isEn ? '[MOUSE DECK] Account deletion scheduled (7-day grace period)' : '【MOUSE DECK】アカウント削除の申請を受け付けました（7日間復元可能）',
        textBody: isEn
          ? `Your account deletion request was received at ${nowStr}. Your account will be permanently deleted after 7 days (${detail.scheduledAt ?? ''}). Simply sign back in within 7 days to cancel deletion and restore your account.${footer}`
          : `${nowStr} にアカウント削除の申請を受け付けました。7日間の猶予期間（${detail.scheduledAt ?? ''} まで）は再ログインすることで削除をキャンセルして復元できます。7日経過後に個人情報は完全に消去されます。${footer}`,
      };
    case 'deletion_completed':
      return {
        subject: isEn ? '[MOUSE DECK] Account deletion completed' : '【MOUSE DECK】アカウントの完全削除が完了しました',
        textBody: isEn
          ? `The 7-day grace period has ended and your MOUSE DECK personal information has been permanently removed. Thank you for using MOUSE DECK.`
          : `7日間の猶予期間が終了し、MOUSE DECK の個人情報削除が完了しました。ご利用ありがとうございました。`,
      };
    case 'account_banned':
      return {
        subject: isEn ? '[MOUSE DECK] Account suspended' : '【MOUSE DECK】アカウント利用制限（凍結）のお知らせ',
        textBody: isEn
          ? `Your MOUSE DECK account has been suspended.\nReason: ${detail.reason ?? 'Policy violation'}\n\nYou may submit one appeal from the sign-in screen.`
          : `MOUSE DECK アカウントの利用が一時停止（凍結）されました。\n理由: ${detail.reason ?? '規約違反'}\n\n心当たりがない場合は、ログイン画面から1回のみ異議申し立てを送信できます。`,
      };
    case 'account_unbanned':
      return {
        subject: isEn ? '[MOUSE DECK] Account suspension lifted' : '【MOUSE DECK】アカウント凍結が解除されました',
        textBody: isEn
          ? `Your MOUSE DECK account suspension has been lifted. You can now sign in and use all features normally.`
          : `MOUSE DECK アカウントの利用制限（凍結）が解除されました。通常通りログインしてご利用いただけます。`,
      };
  }
}

export function buildUserIdReminderEmail(userId: string, lang: 'ja' | 'en' = 'ja'): RenderedEmail {
  if (lang === 'en') {
    return {
      subject: '[MOUSE DECK] Your User ID',
      textBody: `Your current MOUSE DECK User ID is:\n\n${userId}\n\nYou can use this ID or your registered email to sign in.`,
    };
  }
  return {
    subject: '【MOUSE DECK】ユーザーIDのご案内',
    textBody: `現在ご利用中の MOUSE DECK ユーザーID は以下の通りです。\n\n${userId}\n\nログイン画面ではこのユーザーIDまたはメールアドレスからログインできます。`,
  };
}

export function buildTicketCreatedEmail(ticketId: string, subject: string, lang: 'ja' | 'en' = 'ja'): RenderedEmail {
  if (lang === 'en') {
    return {
      subject: `[MOUSE DECK Support] Ticket received (${ticketId})`,
      textBody: `We have received your support ticket.\n\nTicket ID: ${ticketId}\nSubject: ${subject}\n\nCheck progress and replies at:\n${SITE_EN}/contact`,
      senderName: 'MOUSE DECK Support',
    };
  }
  return {
    subject: `【MOUSE DECK】サポートチケットを受け付けました（${ticketId}）`,
    textBody: `サポートチケットを受け付けました。\n\nチケット番号: ${ticketId}\n件名: ${subject}\n\nアプリまたは公式サイトから返信・進捗をご確認いただけます：\n${SITE_JA}/tickets`,
    senderName: 'MOUSE DECK Support',
  };
}

export function buildTicketAutoResolvedEmail(ticketId: string, subject: string, lang: 'ja' | 'en' = 'ja'): RenderedEmail {
  if (lang === 'en') {
    return {
      subject: `[MOUSE DECK Support] Ticket automatically resolved (${ticketId})`,
      textBody: `Because 7 days passed without a reply after our last message, your ticket was automatically marked as resolved.\n\nTicket ID: ${ticketId}\nSubject: ${subject}\n\nYou can reopen this ticket within the next 7 days at ${SITE_EN}/tickets.`,
      senderName: 'MOUSE DECK Support',
      legacyType: 'ticket_auto_resolved',
      legacyExtra: { ticketId, subject },
    };
  }
  return {
    subject: `【MOUSE DECK】チケットが自動で解決済みになりました（${ticketId}）`,
    textBody: `運営からの返信後、7日間ご返信がなかったためシステムが自動で解決済みと判断しました。\n\nチケット番号: ${ticketId}\n件名: ${subject}\n\n7日以内であれば、アプリまたは公式サイト（${SITE_JA}/tickets）からいつでも再開できます。`,
    senderName: 'MOUSE DECK Support',
    legacyType: 'ticket_auto_resolved',
    legacyExtra: { ticketId, subject },
  };
}

export function buildReleaseEmail(
  title: string,
  body: string,
  linkUrl?: string | null,
  lang: 'ja' | 'en' = 'ja'
): RenderedEmail {
  if (lang === 'en') {
    return {
      subject: `[MOUSE DECK] ${title}`,
      textBody: `${title}\n\n${body}${linkUrl ? `\n\nDetails: ${linkUrl}` : ''}\n\n* You received this email because Release & News Email Alerts are enabled. You can turn this off anytime in Account Settings.`,
      senderName: 'MOUSE DECK',
    };
  }
  return {
    subject: `【MOUSE DECK】${title}`,
    textBody: `${title}\n\n${body}${linkUrl ? `\n\n詳細：${linkUrl}` : ''}\n\n※このメールは「お知らせメール」設定がオンの方に送信されています。公式サイトまたはアプリの「アカウント設定」からいつでもオフにできます。`,
    senderName: 'MOUSE DECK',
  };
}

export async function sendReleaseEmailsToSubscribers(
  env: MailerEnv,
  subscribers: Array<{ email: string; lang?: 'ja' | 'en' }>,
  params: { titleJa: string; titleEn?: string; bodyJa: string; bodyEn?: string; linkUrl?: string | null }
): Promise<number> {
  let sent = 0;
  for (const sub of subscribers) {
    const lang = sub.lang === 'en' ? 'en' : 'ja';
    const rendered = buildReleaseEmail(
      lang === 'en' ? params.titleEn || params.titleJa : params.titleJa,
      lang === 'en' ? params.bodyEn || params.bodyJa : params.bodyJa,
      params.linkUrl,
      lang
    );
    const ok = await sendTemplatedEmail(env, sub.email, rendered, lang);
    if (ok) sent += 1;
  }
  return sent;
}

export async function sendDiscordDm(
  botToken: string | undefined,
  discordUserId: string | null | undefined,
  content: string
): Promise<boolean> {
  return sendDiscordDmPayload(botToken, discordUserId, { content: content.slice(0, 1900) });
}

export async function sendDiscordDmPayload(
  botToken: string | undefined,
  discordUserId: string | null | undefined,
  payload: Record<string, unknown>
): Promise<boolean> {
  const token = (botToken ?? '').trim();
  const uid = (discordUserId ?? '').trim();
  if (!token || !uid || !/^\d{5,30}$/.test(uid)) return false;
  try {
    const chRes = await fetch('https://discord.com/api/v10/users/@me/channels', {
      method: 'POST',
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'MOUSE-DECK/1.0',
      },
      body: JSON.stringify({ recipient_id: uid }),
    });
    if (!chRes.ok) return false;
    const ch = (await chRes.json()) as { id?: string };
    if (!ch?.id) return false;
    const msgRes = await fetch(`https://discord.com/api/v10/channels/${ch.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'MOUSE-DECK/1.0',
      },
      body: JSON.stringify(payload),
    });
    return msgRes.ok;
  } catch {
    return false;
  }
}

export async function removeDiscordRole(
  botToken: string | undefined,
  guildId: string | undefined,
  discordUserId: string,
  roleId: string
): Promise<boolean> {
  const token = (botToken ?? '').trim();
  const gid = (guildId ?? '').trim();
  if (!token || !gid || !/^\d{5,30}$/.test(discordUserId) || !/^\d{5,30}$/.test(roleId)) {
    return false;
  }
  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${gid}/members/${discordUserId}/roles/${roleId}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bot ${token}`,
          'User-Agent': 'MOUSE-DECK/1.0',
        },
      }
    );
    return res.ok || res.status === 204 || res.status === 404;
  } catch {
    return false;
  }
}

export async function grantDiscordRole(
  botToken: string | undefined,
  guildId: string | undefined,
  discordUserId: string,
  roleId: string
): Promise<boolean> {
  const token = (botToken ?? '').trim();
  const gid = (guildId ?? '').trim();
  if (!token || !gid || !/^\d{5,30}$/.test(discordUserId) || !/^\d{5,30}$/.test(roleId)) {
    return false;
  }
  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${gid}/members/${discordUserId}/roles/${roleId}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${token}`,
          'User-Agent': 'MOUSE-DECK/1.0',
        },
      }
    );
    return res.ok || res.status === 204;
  } catch {
    return false;
  }
}
