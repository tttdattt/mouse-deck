export type AuthProviderId = 'email' | 'google' | 'discord';

export interface AccountUser {
  id: string;
  userId: string; // e.g. md_xxxx (3-20 chars, [a-zA-Z0-9_-])
  displayName: string; // Japanese allowed; empty falls back to userId
  email: string; // Notification & ticket email
  linkedProviders: AuthProviderId[];
  userIdLastChangedAt: string | null;
  createdAt: string;
  isAdmin?: boolean;
}

export type TicketCategory = 'bug' | 'device' | 'feature' | 'legal' | 'other' | 'admin';

/** Strict 3-state model (no "Closed" state) */
export type TicketStatus = 'open' | 'resolved_reopenable' | 'resolved_final';

export interface TicketAttachment {
  id: string;
  name: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface TicketMessage {
  id: string;
  sender: 'user' | 'support';
  senderLabel: string;
  body: string;
  attachments: TicketAttachment[];
  createdAt: string;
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
