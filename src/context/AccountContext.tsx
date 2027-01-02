import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccountAuthInitialMode,
  AccountPreferences,
  AccountSettingsTab,
  AccountUser,
  AuthProviderId,
  CreateTicketPayload,
  DailyTicketQuota,
  OAuthSignInResult,
  PersonalNotification,
  SupportTicket,
  TicketAttachment,
} from '../types/accountTicket';
import { accountTicketApi } from '../services/accountTicketApi';
import * as mouseApiModule from '../services/mouseApi';

const mouseApi = mouseApiModule.mouseApi;

type OptionalAccountFastApi = {
  getCachedSession?: () => AccountUser | null;
  getCachedTickets?: () => SupportTicket[];
  getCachedPersonalNotifications?: () => PersonalNotification[];
  hasStoredSessionToken?: () => boolean;
  listTicketsWithQuota?: () => Promise<{ tickets: SupportTicket[]; quota: DailyTicketQuota }>;
  prefetchAccountSecurityData?: () => Promise<void>;
  claimAppIdentity?: (oldAnonId: string) => Promise<boolean>;
};

type OptionalMouseExtApi = {
  syncAccountUserId?: (userId: string) => Promise<string | null>;
  rotateLoggedOutAnonId?: () => Promise<string | null>;
  setTaskbarUnreadBadge?: (count: number) => Promise<void>;
};

const extAccountApi = accountTicketApi as typeof accountTicketApi & OptionalAccountFastApi;
const extMouseApi = mouseApi as typeof mouseApi & OptionalMouseExtApi;

const checkIsTauri = (): boolean =>
  typeof (mouseApiModule as { isTauriRuntime?: () => boolean }).isTauriRuntime === 'function' &&
  Boolean((mouseApiModule as { isTauriRuntime: () => boolean }).isTauriRuntime());

const subscribeTauriEvent = <T,>(
  eventName: string,
  handler: (payload: T) => void
): Promise<() => void> =>
  typeof (
    mouseApiModule as {
      listenTauriEvent?: <U>(e: string, h: (p: U) => void) => Promise<() => void>;
    }
  ).listenTauriEvent === 'function'
    ? (
        mouseApiModule as {
          listenTauriEvent: <U>(e: string, h: (p: U) => void) => Promise<() => void>;
        }
      ).listenTauriEvent<T>(eventName, handler)
    : Promise.resolve(() => {});

const fetchTicketsWithQuotaCompat = async (): Promise<{
  tickets: SupportTicket[];
  quota: DailyTicketQuota;
}> => {
  if (typeof extAccountApi.listTicketsWithQuota === 'function') {
    return await extAccountApi.listTicketsWithQuota();
  }
  const [t, q] = await Promise.all([
    accountTicketApi.listTickets(),
    accountTicketApi.getDailyTicketQuota(),
  ]);
  return { tickets: t, quota: q };
};

export interface AccountContextValue {
  user: AccountUser | null;
  loading: boolean;
  tickets: SupportTicket[];
  quota: DailyTicketQuota;
  personalNotifications: PersonalNotification[];
  unreadPersonalCount: number;
  unreadTicketCount: number;

  authModalOpen: boolean;
  authModalInitialMode: AccountAuthInitialMode;
  openAuthModal: (initialMode?: AccountAuthInitialMode) => void;
  closeAuthModal: () => void;

  /** Trigger navigating to dedicated Account & Settings view (wired by App.tsx) */
  openAccountSettings: (initialTab?: AccountSettingsTab) => void;
  /** Trigger navigating to My Collection (wired by App.tsx) */
  openCollectionView: () => void;
  /** Trigger navigating to My Tickets / specific Ticket ID (wired by App.tsx) */
  openTicketsView: (ticketId?: string | null) => void;
  /** Trigger navigating to Contact page (optionally opening the Email Form Modal directly) */
  openContactView: (options?: { openEmailForm?: boolean }) => void;

  refreshAll: () => Promise<void>;
  setAuthenticatedUser: (user: AccountUser | null) => Promise<void>;
  updatePreferences: (patch: Partial<AccountPreferences>) => Promise<AccountUser | null>;
  logout: () => Promise<void>;
  createTicket: (payload: CreateTicketPayload) => Promise<{ ticket?: SupportTicket; error?: string }>;
  replyToTicket: (
    ticketId: string,
    body: string,
    attachments: TicketAttachment[]
  ) => Promise<{ ticket?: SupportTicket; error?: string }>;
  markTicketResolved: (ticketId: string) => Promise<SupportTicket | null>;
  reopenTicket: (ticketId: string) => Promise<SupportTicket | null>;
  markTicketRead: (ticketId: string) => Promise<void>;
  markPersonalNotificationRead: (id: string) => Promise<void>;
  markAllPersonalNotificationsRead: () => Promise<void>;
  signInWithProvider: (
    provider: Exclude<AuthProviderId, 'email'>,
    options?: { signal?: AbortSignal; confirmMerge?: boolean; oauthEmailHint?: string }
  ) => Promise<OAuthSignInResult>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export const AccountProvider: React.FC<{
  children: React.ReactNode;
  onNavigateToLogin?: (initialMode?: AccountAuthInitialMode) => void;
  onCloseLogin?: () => void;
  onNavigateToAccount?: (initialTab?: AccountSettingsTab) => void;
  onNavigateToCollection?: () => void;
  onNavigateToTickets?: (ticketId?: string | null) => void;
  onNavigateToContact?: (options?: { openEmailForm?: boolean }) => void;
}> = ({
  children,
  onNavigateToLogin,
  onCloseLogin,
  onNavigateToAccount,
  onNavigateToCollection,
  onNavigateToTickets,
  onNavigateToContact,
}) => {
  const [user, setUser] = useState<AccountUser | null>(
    () => extAccountApi.getCachedSession?.() ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () => !(extAccountApi.getCachedSession?.() ?? null)
  );
  const [tickets, setTickets] = useState<SupportTicket[]>(() =>
    extAccountApi.getCachedSession?.() ? (extAccountApi.getCachedTickets?.() ?? []) : []
  );
  const [quota, setQuota] = useState<DailyTicketQuota>({ limit: 5, usedToday: 0, remainingToday: 5 });
  const [personalNotifications, setPersonalNotifications] = useState<PersonalNotification[]>(() =>
    extAccountApi.getCachedSession?.()
      ? (extAccountApi.getCachedPersonalNotifications?.() ?? [])
      : []
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialMode, setAuthModalInitialMode] = useState<AccountAuthInitialMode>('login');
  const lastSyncedUserIdRef = useRef<string | null>(null);

  const syncSignedInAppIdentity = useCallback(async (activeUser: AccountUser | null) => {
    if (!activeUser?.userId) return;
    if (lastSyncedUserIdRef.current === activeUser.userId) return;
    lastSyncedUserIdRef.current = activeUser.userId;
    try {
      const oldId = await extMouseApi.syncAccountUserId?.(activeUser.userId);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('md-anon-id-updated', {
            detail: { anonId: activeUser.userId },
          })
        );
      }
      if (oldId !== null && oldId !== undefined) {
        await extAccountApi.claimAppIdentity?.(oldId);
      }
    } catch {
      // Keep auth state resilient if IPC or remote claim fails
    }
  }, []);

  const loadUserData = useCallback(async (activeUser: AccountUser | null) => {
    if (!activeUser) {
      setTickets([]);
      setPersonalNotifications([]);
      setQuota({ limit: 5, usedToday: 0, remainingToday: 5 });
      return;
    }
    const [{ tickets: nextTickets, quota: nextQuota }, nextNotifs] = await Promise.all([
      fetchTicketsWithQuotaCompat(),
      accountTicketApi.listPersonalNotifications(activeUser),
    ]);
    setTickets(nextTickets);
    setQuota(nextQuota);
    setPersonalNotifications(nextNotifs);
    void extAccountApi.prefetchAccountSecurityData?.();
  }, []);

  const refreshAll = useCallback(async () => {
    const cached = extAccountApi.getCachedSession?.() ?? null;
    if (cached && Boolean(extAccountApi.hasStoredSessionToken?.())) {
      const [session, ticketBundle, nextNotifs] = await Promise.all([
        accountTicketApi.getSession(),
        fetchTicketsWithQuotaCompat(),
        accountTicketApi.listPersonalNotifications(cached),
      ]);
      setUser(session);
      if (session) {
        void syncSignedInAppIdentity(session);
        void extAccountApi.prefetchAccountSecurityData?.();
        setTickets(ticketBundle.tickets);
        setQuota(ticketBundle.quota);
        setPersonalNotifications(nextNotifs);
      } else {
        lastSyncedUserIdRef.current = null;
        setTickets([]);
        setPersonalNotifications([]);
        setQuota({ limit: 5, usedToday: 0, remainingToday: 5 });
      }
      setLoading(false);
      return;
    }
    const session = await accountTicketApi.getSession();
    setUser(session);
    if (session) {
      void syncSignedInAppIdentity(session);
      await loadUserData(session);
    } else {
      lastSyncedUserIdRef.current = null;
      await loadUserData(null);
    }
    setLoading(false);
  }, [loadUserData, syncSignedInAppIdentity]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!checkIsTauri()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void subscribeTauriEvent<unknown>('personal-notifications-updated', () => {
      if (!active) return;
      void refreshAll();
    })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // Ignore Tauri event subscription errors
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [refreshAll]);

  const setAuthenticatedUser = useCallback(
    async (nextUser: AccountUser | null) => {
      setUser(nextUser);
      if (nextUser) {
        void syncSignedInAppIdentity(nextUser);
      } else {
        lastSyncedUserIdRef.current = null;
      }
      await loadUserData(nextUser);
    },
    [loadUserData, syncSignedInAppIdentity]
  );

  const updatePreferences = useCallback(async (patch: Partial<AccountPreferences>) => {
    const res = await accountTicketApi.updatePreferences(patch);
    if (res.user) {
      setUser(res.user);
      return res.user;
    }
    return null;
  }, []);

  const signInWithProvider = useCallback(
    async (
      provider: Exclude<AuthProviderId, 'email'>,
      options?: { signal?: AbortSignal; confirmMerge?: boolean; oauthEmailHint?: string }
    ) => {
      const res = await accountTicketApi.signInWithProvider(provider, options);
      if (res.status === 'authenticated') {
        setUser(res.user);
        void syncSignedInAppIdentity(res.user);
        await loadUserData(res.user);
      }
      return res;
    },
    [loadUserData, syncSignedInAppIdentity]
  );

  const logout = useCallback(async () => {
    lastSyncedUserIdRef.current = null;
    await accountTicketApi.logout();
    try {
      const nextAnonId = await extMouseApi.rotateLoggedOutAnonId?.();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('md-anon-id-updated', {
            detail: { anonId: nextAnonId },
          })
        );
      }
    } catch {
      // Ignore identity rotation errors on logout
    }
    setUser(null);
    setTickets([]);
    setPersonalNotifications([]);
  }, []);

  const createTicket = useCallback(async (payload: CreateTicketPayload) => {
    const res = await accountTicketApi.createTicket(payload);
    if (res.ticket) {
      const { tickets: nextTickets, quota: nextQuota } = await fetchTicketsWithQuotaCompat();
      setTickets(nextTickets);
      setQuota(nextQuota);
    }
    return res;
  }, []);

  const replyToTicket = useCallback(
    async (ticketId: string, body: string, attachments: TicketAttachment[]) => {
      const res = await accountTicketApi.replyToTicket(ticketId, body, attachments);
      if (res.ticket) {
        const updated = res.ticket;
        setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
      }
      return res;
    },
    []
  );

  const markTicketResolved = useCallback(async (ticketId: string) => {
    const updated = await accountTicketApi.markTicketResolved(ticketId);
    if (updated) {
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
    }
    return updated;
  }, []);

  const reopenTicket = useCallback(async (ticketId: string) => {
    const updated = await accountTicketApi.reopenTicket(ticketId);
    if (updated) {
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
    }
    return updated;
  }, []);

  const markTicketRead = useCallback(async (ticketId: string) => {
    await accountTicketApi.markTicketRead(ticketId);
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, unreadByUser: false } : t)));
  }, []);

  const markPersonalNotificationRead = useCallback(async (id: string) => {
    await accountTicketApi.markPersonalNotificationRead(id);
    setPersonalNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllPersonalNotificationsRead = useCallback(async () => {
    await accountTicketApi.markAllPersonalNotificationsRead();
    setPersonalNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const unreadPersonalCount = useMemo(
    () => personalNotifications.filter((n) => !n.read).length,
    [personalNotifications]
  );

  const unreadTicketCount = useMemo(
    () => tickets.filter((t) => t.unreadByUser).length,
    [tickets]
  );

  useEffect(() => {
    if (!checkIsTauri()) return;
    const total = user ? unreadTicketCount + unreadPersonalCount : 0;
    void extMouseApi.setTaskbarUnreadBadge?.(total);
  }, [user, unreadTicketCount, unreadPersonalCount]);

  const openAuthModal = useCallback(
    (initialMode: AccountAuthInitialMode = 'login') => {
      setAuthModalInitialMode(initialMode);
      setAuthModalOpen(true);
      onNavigateToLogin?.(initialMode);
    },
    [onNavigateToLogin]
  );

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    onCloseLogin?.();
  }, [onCloseLogin]);

  const openAccountSettings = useCallback(
    (initialTab: AccountSettingsTab = 'settings') => {
      onNavigateToAccount?.(initialTab);
    },
    [onNavigateToAccount]
  );

  const openCollectionView = useCallback(() => {
    onNavigateToCollection?.();
  }, [onNavigateToCollection]);

  const openTicketsView = useCallback(
    (ticketId?: string | null) => {
      onNavigateToTickets?.(ticketId);
    },
    [onNavigateToTickets]
  );

  const openContactView = useCallback(
    (options?: { openEmailForm?: boolean }) => {
      onNavigateToContact?.(options);
    },
    [onNavigateToContact]
  );

  const value = useMemo<AccountContextValue>(
    () => ({
      user,
      loading,
      tickets,
      quota,
      personalNotifications,
      unreadPersonalCount,
      unreadTicketCount,
      authModalOpen,
      authModalInitialMode,
      openAuthModal,
      closeAuthModal,
      openAccountSettings,
      openCollectionView,
      openTicketsView,
      openContactView,
      refreshAll,
      setAuthenticatedUser,
      updatePreferences,
      logout,
      createTicket,
      replyToTicket,
      markTicketResolved,
      reopenTicket,
      markTicketRead,
      markPersonalNotificationRead,
      markAllPersonalNotificationsRead,
      signInWithProvider,
    }),
    [
      user,
      loading,
      tickets,
      quota,
      personalNotifications,
      unreadPersonalCount,
      unreadTicketCount,
      authModalOpen,
      authModalInitialMode,
      openAuthModal,
      closeAuthModal,
      openAccountSettings,
      openCollectionView,
      openTicketsView,
      openContactView,
      refreshAll,
      setAuthenticatedUser,
      updatePreferences,
      logout,
      createTicket,
      replyToTicket,
      markTicketResolved,
      reopenTicket,
      markTicketRead,
      markPersonalNotificationRead,
      markAllPersonalNotificationsRead,
      signInWithProvider,
    ]
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
};

export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) {
    throw new Error('useAccount must be used within AccountProvider');
  }
  return ctx;
}
