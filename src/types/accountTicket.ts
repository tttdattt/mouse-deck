export type AuthProviderId = 'email' | 'google' | 'discord';

export type AccountSettingsTab = 'settings' | 'account';
export type AccountAuthInitialMode = 'login' | 'signup' | 'recovery';
export type RecoveryTab = 'password' | 'userId' | 'email';

export interface AccountPreferences {
  emailNewsNotificationsEnabled: boolean;
  discordTicketDmEnabled: boolean;
  newDeviceLoginAlertEnabled: boolean;
  cloudSettingsSyncEnabled?: boolean;
}

export interface CloudSyncedAppSettingsPayload {
  version: number;
  updatedAt: string;
  settings: Record<string, unknown>;
  exportPresets?: unknown[];
}

export interface AccountSuspensionInfo {
  suspended: boolean;
  reason: string;
  suspendedAt: string;
  appealSubmitted: boolean;
  appealSubmittedAt?: string | null;
  appealText?: string | null;
}

export interface AccountDeletionInfo {
  pendingDeletion: boolean;
  requestedAt: string;
  scheduledPurgeAt: string;
}

export interface AccountSessionDevice {
  id: string;
  deviceLabel: string;
  platform: 'app' | 'web';
  isCurrent: boolean;
  lastActiveAt: string;
  trustedUntil?: string | null;
}

export type SecurityActivityKind =
  | 'login'
  | 'password_changed'
  | '2fa_enabled'
  | '2fa_disabled'
  | 'backup_codes_regenerated'
  | 'provider_linked'
  | 'provider_unlinked'
  | 'email_changed'
  | 'sessions_revoked'
  | 'deletion_requested'
  | 'deletion_cancelled';

export interface SecurityActivityItem {
  id: string;
  kind: SecurityActivityKind;
  labelJa: string;
  labelEn: string;
  deviceLabel: string;
  createdAt: string;
}

export interface AccountUser {
  id: string;
  userId: string; // e.g. md_xxxx (3-20 chars, [a-zA-Z0-9_-])
  displayName: string; // Japanese allowed; empty falls back to userId
  email: string; // Active notification & ticket email
  linkedProviders: AuthProviderId[];
  /** Distinct email address per linked provider (Google / Discord / Email slot kept separate) */
  providerEmails?: Partial<Record<AuthProviderId, string>>;
  hasPassword: boolean;
  passwordLastChangedAt: string | null;
  twoFactorEnabled: boolean;
  passwordlessLoginEnabled: boolean;
  emailNewsNotificationsEnabled: boolean;
  preferences: AccountPreferences;
  userIdLastChangedAt: string | null;
  createdAt: string;
  lastAuthenticatedAt?: string | null;
  hasBackupCodes?: boolean;
  suspension?: AccountSuspensionInfo | null;
  deletion?: AccountDeletionInfo | null;
  isAdmin?: boolean;
}

export interface LoginIdentifierLookupResult {
  exists: boolean;
  identifierKind: 'email' | 'userId';
  resolvedEmail?: string | null;
  maskedEmail?: string | null;
  linkedProviders: AuthProviderId[];
  hasEmailLinked: boolean;
  hasPassword: boolean;
  twoFactorEnabled: boolean;
  passwordlessLoginEnabled: boolean;
  isTrustedDevice?: boolean;
  hasBackupCodes?: boolean;
  lockedMinutesRemaining?: number;
}

export type OAuthSignInResult =
  | {
      status: 'authenticated';
      user: AccountUser;
      needsOnboarding?: boolean;
    }
  | {
      status: 'pending_deletion';
      user: AccountUser;
      daysRemaining: number;
    }
  | {
      status: 'merge_required';
      provider: Exclude<AuthProviderId, 'email'>;
      email: string;
      existingUserId: string;
    }
  | {
      status: 'cancelled';
    };

export type TicketCategory = 'bug' | 'device' | 'feature' | 'account' | 'legal' | 'other' | 'admin';

/** Strict 3-state model (no "Closed" state) */
export type TicketStatus = 'open' | 'resolved_reopenable' | 'resolved_final';

export interface TicketAttachment {
  id: string;
  name: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface AccountSyncedCollectionItem {
  deviceKind: string;
  displayName: string;
  brand: string;
  editionLabel?: string | null;
  imageUrl?: string | null;
  verifiedHardware: boolean;
  verifiedAt?: string | null;
  isFavorite?: boolean;
  lastConnectedAt?: string | null;
}

export interface TicketMessage {
  id: string;
  sender: 'user' | 'support';
  senderLabel: string;
  body: string;
  attachments: TicketAttachment[];
  createdAt: string;
  readByAdminAt?: string | null;
}

export type TicketSystemEventKind =
  | 'created'
  | 'support_replied'
  | 'auto_resolved'
  | 'user_resolved'
  | 'reopened'
  | 'admin_initiated';

export interface TicketSystemEvent {
  id: string;
  kind: TicketSystemEventKind;
  labelJa: string;
  labelEn: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string; // MD-<CAT>-<YYYYMM>-<6CHARS>
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  adminLocked?: boolean;
  unreadByUser: boolean;
  diagnosticsText?: string | null;
  initiatedByAdmin?: boolean;
  messages: TicketMessage[];
  events: TicketSystemEvent[];
}

export type PersonalNotificationKind =
  | 'direct_notice'
  | 'admin_ticket'
  | 'ticket_reply'
  | 'ticket_auto_resolved'
  | 'admin_new_ticket';

export interface PersonalNotification {
  id: string;
  kind: PersonalNotificationKind;
  titleJa: string;
  titleEn: string;
  bodyJa: string;
  bodyEn: string;
  ticketId?: string | null;
  linkUrl?: string | null;
  createdAt: string;
  read: boolean;
}

export interface DailyTicketQuota {
  limit: number;
  usedToday: number;
  remainingToday: number;
}

export interface UserIdCheckResult {
  valid: boolean;
  available: boolean;
  reason?: 'format' | 'reserved' | 'taken' | 'cooldown';
  cooldownDaysRemaining?: number;
}

export interface CreateTicketPayload {
  category: Exclude<TicketCategory, 'admin'>;
  subject: string;
  body: string;
  attachments: TicketAttachment[];
  includeDiagnostics: boolean;
  diagnosticsText?: string | null;
}
