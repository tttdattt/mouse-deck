import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
import { isTauriRuntime, listenTauriEvent, mouseApi } from '../services/mouseApi';

export interface AccountContextValue {
  user: AccountUser | null;
  loading: boolean;
  tickets: SupportTicket[];
  quota: DailyTicketQuota;
  personalNotifications: PersonalNotification[];
  unreadPersonalCount: number;

  authModalOpen: boolean;
  authModalInitialMode: AccountAuthInitialMode;
  settingsModalOpen: boolean;
  settingsModalInitialTab: AccountSettingsTab;
  openAuthModal: (initialMode?: AccountAuthInitialMode) => void;
  closeAuthModal: () => void;
  openSettingsModal: (initialTab?: AccountSettingsTab) => void;
  closeSettingsModal: () => void;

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
  onNavigateToCollection?: () => void;
  onNavigateToTickets?: (ticketId?: string | null) => void;
  onNavigateToContact?: (options?: { openEmailForm?: boolean }) => void;
}> = ({ children, onNavigateToCollection, onNavigateToTickets, onNavigateToContact }) => {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [quota, setQuota] = useState<DailyTicketQuota>({ limit: 5, usedToday: 0, remainingToday: 5 });
  const [personalNotifications, setPersonalNotifications] = useState<PersonalNotification[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalInitialMode, setAuthModalInitialMode] = useState<AccountAuthInitialMode>('login');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsModalInitialTab, setSettingsModalInitialTab] =
    useState<AccountSettingsTab>('settings');

  const loadUserData = useCallback(async (activeUser: AccountUser | null) => {
    if (!activeUser) {
      setTickets([]);
      setPersonalNotifications([]);
      setQuota({ limit: 5, usedToday: 0, remainingToday: 5 });
      return;
    }
    const [nextTickets, nextQuota, nextNotifs] = await Promise.all([
      accountTicketApi.listTickets(),
      accountTicketApi.getDailyTicketQuota(),
      accountTicketApi.listPersonalNotifications(activeUser),
    ]);
    setTickets(nextTickets);
    setQuota(nextQuota);
    setPersonalNotifications(nextNotifs);
  }, []);

  const refreshAll = useCallback(async () => {
    const session = await accountTicketApi.getSession();
    setUser(session);
    await loadUserData(session);
    setLoading(false);
  }, [loadUserData]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!user) return;
    const handleFocus = () => {
      void loadUserData(user);
    };
    window.addEventListener('focus', handleFocus);
    let unlisten: (() => void) | null = null;
    if (isTauriRuntime()) {
      void listenTauriEvent('personal-notifications-updated', () => {
        void loadUserData(user);
      }).then((fn) => {
        unlisten = fn;
      });
    }
    return () => {
      window.removeEventListener('focus', handleFocus);
      if (unlisten) unlisten();
    };
  }, [user, loadUserData]);

  useEffect(() => {
    if (!isTauriRuntime() || !user?.userId) return;
    let active = true;
    void (async () => {
      const oldId = await mouseApi.syncAccountUserId(user.userId);
      if (!active) return;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('md-anon-id-updated', { detail: { anonId: user.userId } }));
      }
      await accountTicketApi.claimAppIdentity(oldId);
    })();
    return () => {
      active = false;
    };
  }, [user?.userId]);

  const setAuthenticatedUser = useCallback(
    async (nextUser: AccountUser | null) => {
      setUser(nextUser);
      await loadUserData(nextUser);
    },
    [loadUserData]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<AccountPreferences>): Promise<AccountUser | null> => {
      const res = await accountTicketApi.updatePreferences(patch);
      if (res.user) {
        setUser(res.user);
        return res.user;
      }
      return null;
    },
    []
  );

  const signInWithProvider = useCallback(
    async (
      provider: Exclude<AuthProviderId, 'email'>,
      options?: { signal?: AbortSignal; confirmMerge?: boolean; oauthEmailHint?: string }
    ) => {
      const res = await accountTicketApi.signInWithProvider(provider, options);
      if (res.status === 'authenticated') {
        setUser(res.user);
        await loadUserData(res.user);
      }
      return res;
    },
    [loadUserData]
  );

  const logout = useCallback(async () => {
    await accountTicketApi.logout();
    if (isTauriRuntime()) {
      const nextAnon = await mouseApi.rotateLoggedOutAnonId();
      if (nextAnon && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('md-anon-id-updated', { detail: { anonId: nextAnon } }));
      }
    }
    setUser(null);
    setTickets([]);
    setPersonalNotifications([]);
    setSettingsModalOpen(false);
  }, []);

  const createTicket = useCallback(async (payload: CreateTicketPayload) => {
    const res = await accountTicketApi.createTicket(payload);
    if (res.ticket) {
      const [nextTickets, nextQuota] = await Promise.all([
        accountTicketApi.listTickets(),
        accountTicketApi.getDailyTicketQuota(),
      ]);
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

  const openAuthModal = useCallback((initialMode: AccountAuthInitialMode = 'login') => {
    setAuthModalInitialMode(initialMode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const openSettingsModal = useCallback((initialTab: AccountSettingsTab = 'settings') => {
    setSettingsModalInitialTab(initialTab);
    setSettingsModalOpen(true);
  }, []);

  const closeSettingsModal = useCallback(() => {
    setSettingsModalOpen(false);
  }, []);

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
      authModalOpen,
      authModalInitialMode,
      settingsModalOpen,
      settingsModalInitialTab,
      openAuthModal,
      closeAuthModal,
      openSettingsModal,
      closeSettingsModal,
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
      authModalOpen,
      authModalInitialMode,
      settingsModalOpen,
      settingsModalInitialTab,
      openAuthModal,
      closeAuthModal,
      openSettingsModal,
      closeSettingsModal,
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
