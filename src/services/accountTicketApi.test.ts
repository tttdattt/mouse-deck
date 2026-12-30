import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCloudSafeAppSettings,
  computeEffectiveTicketStatus,
  generateTicketId,
  getDeletionDaysRemaining,
  getPasswordCooldownHoursRemaining,
  getReopenDaysRemaining,
  getUserIdCooldownDaysRemaining,
  maskEmailAddress,
} from './accountTicketApi';
import type { AccountUser, SupportTicket } from '../types/accountTicket';
import { formatDiscordVerifyReplyMessage } from '../../worker/discordVerify';

function makeTicket(overrides: Partial<SupportTicket> = {}): SupportTicket {
  return {
    id: 'MD-BUG-202612-ABCDEF',
    category: 'bug',
    subject: 'Test',
    status: 'open',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    resolvedAt: null,
    unreadByUser: false,
    messages: [],
    events: [],
    ...overrides,
  };
}

function makeUser(overrides: Partial<AccountUser> = {}): AccountUser {
  return {
    id: 'usr_1',
    userId: 'md_test',
    displayName: '',
    email: 'a@example.com',
    linkedProviders: ['email'],
    hasPassword: true,
    passwordLastChangedAt: null,
    twoFactorEnabled: false,
    passwordlessLoginEnabled: false,
    emailNewsNotificationsEnabled: true,
    preferences: {
      emailNewsNotificationsEnabled: true,
      discordTicketDmEnabled: true,
      newDeviceLoginAlertEnabled: true,
    },
    userIdLastChangedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('generateTicketId builds MD-<CAT>-<YYYYMM>-<6CHARS> format', () => {
  const d = new Date('2026-12-29T00:00:00.000Z');
  assert.match(generateTicketId('bug', d), /^MD-BUG-202612-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(generateTicketId('device', d), /^MD-DEV-202612-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(generateTicketId('feature', d), /^MD-REQ-202612-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(generateTicketId('account', d), /^MD-ACC-202612-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(generateTicketId('legal', d), /^MD-LGL-202612-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(generateTicketId('other', d), /^MD-SUP-202612-[A-HJ-NP-Z2-9]{6}$/);
  assert.match(generateTicketId('admin', d), /^MD-ADM-202612-[A-HJ-NP-Z2-9]{6}$/);
});

test('computeEffectiveTicketStatus enforces 7-day reopen window and adminLocked', () => {
  const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
  assert.equal(computeEffectiveTicketStatus(makeTicket({ status: 'open' }), nowMs), 'open');

  const twoDaysAgo = new Date(nowMs - 2 * 24 * 60 * 60 * 1000).toISOString();
  const reopenable = makeTicket({ status: 'resolved_reopenable', resolvedAt: twoDaysAgo });
  assert.equal(computeEffectiveTicketStatus(reopenable, nowMs), 'resolved_reopenable');
  assert.equal(getReopenDaysRemaining(reopenable, nowMs), 5);

  const locked = makeTicket({
    status: 'resolved_reopenable',
    resolvedAt: twoDaysAgo,
    adminLocked: true,
  });
  assert.equal(computeEffectiveTicketStatus(locked, nowMs), 'resolved_final');
  assert.equal(getReopenDaysRemaining(locked, nowMs), 0);

  const eightDaysAgo = new Date(nowMs - 8 * 24 * 60 * 60 * 1000).toISOString();
  const expired = makeTicket({ status: 'resolved_reopenable', resolvedAt: eightDaysAgo });
  assert.equal(computeEffectiveTicketStatus(expired, nowMs), 'resolved_final');
  assert.equal(getReopenDaysRemaining(expired, nowMs), 0);
});

test('getUserIdCooldownDaysRemaining computes remaining 7-day cooldown accurately', () => {
  const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
  assert.equal(getUserIdCooldownDaysRemaining(makeUser(), nowMs), 0);

  const threeDaysAgo = new Date(nowMs - 3 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(getUserIdCooldownDaysRemaining(makeUser({ userIdLastChangedAt: threeDaysAgo }), nowMs), 4);

  const tenDaysAgo = new Date(nowMs - 10 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(getUserIdCooldownDaysRemaining(makeUser({ userIdLastChangedAt: tenDaysAgo }), nowMs), 0);
});

test('maskEmailAddress, password cooldown, and deletion countdown helpers work accurately', () => {
  assert.equal(maskEmailAddress('datto0318@icloud.com'), 'd***@icloud.com');
  assert.equal(maskEmailAddress('invalid'), '***');

  const nowMs = Date.parse('2026-12-29T12:00:00.000Z');
  const fiveHoursAgo = new Date(nowMs - 5 * 60 * 60 * 1000).toISOString();
  assert.equal(getPasswordCooldownHoursRemaining(makeUser({ passwordLastChangedAt: fiveHoursAgo }), nowMs), 19);

  const purgeInFourDays = new Date(nowMs + 4 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(
    getDeletionDaysRemaining(
      makeUser({
        deletion: {
          pendingDeletion: true,
          requestedAt: new Date(nowMs - 3 * 24 * 60 * 60 * 1000).toISOString(),
          scheduledPurgeAt: purgeInFourDays,
        },
      }),
      nowMs
    ),
    4
  );
});

test('buildCloudSafeAppSettings keeps only app settings and strips hardware/identity fields', () => {
  const sanitized = buildCloudSafeAppSettings({
    language: 'ja',
    lowBatteryThreshold: 25,
    collectionGalleryMode: true,
    overlay: { enabled: true, opacity: 0.85 },
    anonId: 'md_secret123',
    previousAnonId: 'md_old',
    anonIdCustom: true,
    mouseFwVersion: '1.2.3',
    dongleFwVersion: '4.5.6',
    bmsLogDir: 'C:\\Users\\test\\Logs',
    profiles: [{ id: 1, dpi: 800 }],
    macros: [{ slotId: 1 }],
    buttons: { main: {} },
  });
  assert.deepEqual(sanitized, {
    language: 'ja',
    lowBatteryThreshold: 25,
    collectionGalleryMode: true,
    overlay: { enabled: true, opacity: 0.85 },
  });
  assert.equal('anonId' in sanitized, false);
  assert.equal('mouseFwVersion' in sanitized, false);
  assert.equal('dongleFwVersion' in sanitized, false);
  assert.equal('profiles' in sanitized, false);
  assert.equal('macros' in sanitized, false);
  assert.equal('buttons' in sanitized, false);
  assert.equal('bmsLogDir' in sanitized, false);
});

test('formatDiscordVerifyReplyMessage distinguishes newly granted vs already verified roles', () => {
  const newly = formatDiscordVerifyReplyMessage({
    userId: 'dr3ko_',
    roles: ['DECK MEMBER'],
    newlyAddedRoles: ['DECK MEMBER'],
    hasHardware: false,
    hasUserRoleConfigured: true,
  });
  assert.ok(newly.includes('認証が完了しました'));
  assert.ok(newly.includes('DECK MEMBER'));
  assert.ok(newly.includes('DECK USER'));

  const already = formatDiscordVerifyReplyMessage({
    userId: 'dr3ko_',
    roles: ['DECK MEMBER', 'DECK USER'],
    newlyAddedRoles: [],
    hasHardware: true,
    hasUserRoleConfigured: true,
  });
  assert.ok(already.includes('すでにロールが付与されており、認証は完了しています'));
  assert.equal(already.includes('認証が完了しました'), false);
  assert.equal(already.includes('実機マウスを接続'), false);

  const alreadyMemberOnly = formatDiscordVerifyReplyMessage({
    userId: 'dr3ko_',
    roles: ['DECK MEMBER'],
    newlyAddedRoles: [],
    hasHardware: false,
    hasUserRoleConfigured: true,
  });
  assert.ok(alreadyMemberOnly.includes('すでにロールが付与されており、認証は完了しています'));
  assert.ok(alreadyMemberOnly.includes('DECK USER'));
});
