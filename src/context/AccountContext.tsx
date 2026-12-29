import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AccountUser,
  AuthProviderId,
  CreateTicketPayload,
  DailyTicketQuota,
  PersonalNotification,
  SupportTicket,
  TicketAttachment,
} from '../types/accountTicket';
import { accountTicketApi } from '../services/accountTicketApi';
import { isTauriRuntime, listenTauriEvent } from '../services/mouseApi';

export interface AccountContextValue {
  user: AccountUser | null;
  loading: boolean;
  tickets: SupportTicket[];
  quota: DailyTicketQuota;
  personalNotifications: PersonalNotification[];
  unreadPersonalCount: number;

  authModalOpen: boolean;
  settingsModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  openSettingsModal: () => void;
  closeSettingsModal: () => void;

  /** Trigger navigating to My Tickets / specific Ticket ID (wired by App.tsx) */
  openTicketsView: (ticketId?: string | null) => void;

  refreshAll: () => Promise<void>;
  setAuthenticatedUser: (user: AccountUser | null) => Promise<void>;
  logout: () => Promise<void>;
  createTicket: (payload: CreateTicketPayload) => Promise<{ ticket?: SupportTicket; error?: string }>;
  replyToTicket: (ticketId: string, body: string, attachments: TicketAttachment[]) => Promise<SupportTicket | null>;
  markTicketResolved: (ticketId: string) => Promise<SupportTicket | null>;
  reopenTicket: (ticketId: string) => Promise<SupportTicket | null>;
  markTicketRead: (ticketId: string) => Promise<void>;
  markPersonalNotificationRead: (id: string) => Promise<void>;
  markAllPersonalNotificationsRead: () => Promise<void>;
  signInWithProvider: (provider: Exclude<AuthProviderId, 'email'>) => Promise<AccountUser>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export const AccountProvider: React.FC<{
  children: React.ReactNode;
  onNavigateToTickets?: (ticketId?: string | null) => void;
}> = ({ children, onNavigateToTickets }) => {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [quota, setQuota] = useState<DailyTicketQuota>({ limit: 5, usedToday: 0, remainingToday: 5 });
  const [personalNotifications, setPersonalNotifications] = useState<PersonalNotification[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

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

  const setAuthenticatedUser = useCallback(
    async (nextUser: AccountUser | null) => {
      setUser(nextUser);
      await loadUserData(nextUser);
    },
    [loadUserData]
  );

  const signInWithProvider = useCallback(
    async (provider: Exclude<AuthProviderId, 'email'>) => {
      const nextUser = await accountTicketApi.signInWithProvider(provider);
      setUser(nextUser);
      await loadUserData(nextUser);
      return nextUser;
    },
    [loadUserData]
  );

  const logout = useCallback(async () => {
    await accountTicketApi.logout();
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
      const updated = await accountTicketApi.replyToTicket(ticketId, body, attachments);
      if (updated) {
        setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
      }
      return updated;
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

  const openTicketsView = useCallback(
    (ticketId?: string | null) => {
      onNavigateToTickets?.(ticketId);
    },
    [onNavigateToTickets]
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
      settingsModalOpen,
      openAuthModal: () => setAuthModalOpen(true),
      closeAuthModal: () => setAuthModalOpen(false),
      openSettingsModal: () => setSettingsModalOpen(true),
      closeSettingsModal: () => setSettingsModalOpen(false),
      openTicketsView,
      refreshAll,
      setAuthenticatedUser,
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
      settingsModalOpen,
      openTicketsView,
      refreshAll,
      setAuthenticatedUser,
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
