import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Copy, Mail, RefreshCw, X } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import {
  accountTicketApi,
  formatPasswordUpdatedAt,
  getPasswordCooldownHoursRemaining,
  getUserIdCooldownDaysRemaining,
  isRecentAuthValid,
  SIMPLE_EMAIL_REGEX,
} from '../services/accountTicketApi';
import {
  AccountPreferences,
  AccountSessionDevice,
  AccountSettingsTab,
  AuthProviderId,
  SecurityActivityItem,
  UserIdCheckResult,
} from '../types/accountTicket';
import { SendCodeButton } from './SendCodeButton';
import { OtpCodeInput } from './OtpCodeInput';
import { PasswordInputField } from './PasswordInputField';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const GoogleProviderIcon = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

const DiscordProviderIcon = () => (
  <svg className="w-4 h-4 shrink-0 fill-[#5865F2]" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20.3 4.4A19.7 19.7 0 0 0 15.4 3c-.2.4-.4.9-.6 1.3a18.2 18.2 0 0 0-5.6 0C9 3.9 8.8 3.4 8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 .1 13.5.3 17.9a19.9 19.9 0 0 0 6 3c.5-.6.9-1.3 1.3-2-.7-.3-1.4-.6-2-1 .2-.1.3-.3.5-.4 3.9 1.8 8.2 1.8 12.1 0 .2.1.3.3.5.4-.6.4-1.3.7-2 1 .4.7.8 1.4 1.3 2a19.9 19.9 0 0 0 6-3c.4-5.1-.7-9.6-3.7-13.5zM8.5 15.2c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4z" />
  </svg>
);

const SolidToggle: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
  testId?: string;
}> = ({ checked, disabled = false, onToggle, label, testId }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    data-testid={testId}
    disabled={disabled}
    onClick={onToggle}
    className={`relative inline-flex items-center w-10 h-5 rounded-full transition-colors duration-150 cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
      checked ? 'bg-[#FF5500]' : 'bg-white/[0.16]'
    }`}
  >
    <span
      className={`inline-block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
        checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

export interface AccountSettingsPanelProps {
  activeTab: AccountSettingsTab;
  /** When used inside the desktop App's Settings screen, show account notification toggles inline on the Account tab */
  includeNotificationsInAccountTab?: boolean;
  /** Optional language selector callback (used on Web so URL prefix stays synced) */
  onSelectLang?: (nextLang: Language) => void;
}

export const AccountSettingsPanel: React.FC<AccountSettingsPanelProps> = ({
  activeTab,
  includeNotificationsInAccountTab = false,
  onSelectLang,
}) => {
  const { lang, setLang } = useI18n();
  const isJa = lang === 'ja';
  const { user, openAuthModal, setAuthenticatedUser, logout } = useAccount();

  // Profile
  const [userIdDraft, setUserIdDraft] = useState('');
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [userIdCheck, setUserIdCheck] = useState<UserIdCheckResult | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Notification Email change
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailDemoCode, setEmailDemoCode] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  // Linking Email slot separately from Google/Discord
  const [linkingEmailOpen, setLinkingEmailOpen] = useState(false);
  const [linkEmailInput, setLinkEmailInput] = useState('');
  const [linkEmailSent, setLinkEmailSent] = useState(false);
  const [linkEmailDemoCode, setLinkEmailDemoCode] = useState<string | null>(null);
  const [linkEmailCode, setLinkEmailCode] = useState('');
  const [providerError, setProviderError] = useState<string | null>(null);

  // OAuth merge confirmation
  const [pendingOAuthMerge, setPendingOAuthMerge] = useState<{
    provider: Exclude<AuthProviderId, 'email'>;
    email: string;
  } | null>(null);

  // Unlink provider confirmation
  const [pendingUnlinkProvider, setPendingUnlinkProvider] = useState<AuthProviderId | null>(null);

  // Password setup / change
  const [passwordEditOpen, setPasswordEditOpen] = useState(false);
  const [pwCodeSent, setPwCodeSent] = useState(false);
  const [pwDemoCode, setPwDemoCode] = useState<string | null>(null);
  const [pwCode, setPwCode] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  // 2FA verification prompt
  const [twoFaPrompt, setTwoFaPrompt] = useState<'enable' | 'disable' | null>(null);
  const [twoFaVerifyMethod, setTwoFaVerifyMethod] = useState<'password' | 'code'>('password');
  const [twoFaPassword, setTwoFaPassword] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaCodeSent, setTwoFaCodeSent] = useState(false);
  const [twoFaDemoCode, setTwoFaDemoCode] = useState<string | null>(null);
  const [twoFaError, setTwoFaError] = useState<string | null>(null);

  // Backup codes dialog
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [backupCopied, setBackupCopied] = useState(false);

  // Sessions & security history
  const [sessions, setSessions] = useState<AccountSessionDevice[]>([]);
  const [securityHistory, setSecurityHistory] = useState<SecurityActivityItem[]>([]);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  // Re-authentication lock dialog
  const [reauthAction, setReauthAction] = useState<(() => void) | null>(null);
  const [reauthMethod, setReauthMethod] = useState<'password' | 'code'>('password');
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthCode, setReauthCode] = useState('');
  const [reauthCodeSent, setReauthCodeSent] = useState(false);
  const [reauthDemoCode, setReauthDemoCode] = useState<string | null>(null);
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthBusy, setReauthBusy] = useState(false);

  // Delete confirmation dialog
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const refreshSessionsAndHistory = async () => {
    const [sess, hist] = await Promise.all([
      accountTicketApi.listSessions(),
      accountTicketApi.listSecurityHistory(),
    ]);
    setSessions(sess);
    setSecurityHistory(hist);
  };

  useEffect(() => {
    if (!user) return;
    setUserIdDraft(user.userId);
    setDisplayNameDraft(user.displayName);
    setUserIdCheck(null);
    setProfileSaved(false);
    setProfileError(null);
    setEditingEmail(false);
    setNewEmail('');
    setEmailCodeSent(false);
    setEmailDemoCode(null);
    setEmailCode('');
    setEmailError(null);
    setLinkingEmailOpen(false);
    setLinkEmailInput('');
    setLinkEmailSent(false);
    setLinkEmailDemoCode(null);
    setLinkEmailCode('');
    setProviderError(null);
    setPendingOAuthMerge(null);
    setPasswordEditOpen(false);
    setPwCodeSent(false);
    setPwDemoCode(null);
    setPwCode('');
    setPwNew('');
    setPwError(null);
    setTwoFaPrompt(null);
    setTwoFaPassword('');
    setTwoFaCode('');
    setTwoFaCodeSent(false);
    setTwoFaDemoCode(null);
    setTwoFaError(null);
    setBackupModalOpen(false);
    setBackupCopied(false);
    setHistoryExpanded(false);
    setReauthAction(null);
    setReauthError(null);
    setDeleteConfirmOpen(false);
    void refreshSessionsAndHistory();
  }, [user?.id]);

  useEffect(() => {
    if (!reauthAction && !backupModalOpen && !deleteConfirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reauthAction) setReauthAction(null);
        else if (backupModalOpen) setBackupModalOpen(false);
        else if (deleteConfirmOpen) setDeleteConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteConfirmOpen, backupModalOpen, reauthAction]);

  useEffect(() => {
    if (!user) return;
    const trimmed = userIdDraft.trim();
    if (!trimmed || trimmed === user.userId) {
      setUserIdCheck(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const res = await accountTicketApi.checkUserIdAvailability(trimmed, user);
      if (!cancelled) setUserIdCheck(res);
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userIdDraft, user]);

  if (!user) return null;

  const cooldownDays = getUserIdCooldownDaysRemaining(user);
  const pwCooldownHours = getPasswordCooldownHoursRemaining(user);
  const emailLinked = user.linkedProviders.includes('email');
  const discordLinked = user.linkedProviders.includes('discord');
  const oauthEmails = [user.providerEmails?.google, user.providerEmails?.discord]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.toLowerCase());

  const prefs: AccountPreferences = user.preferences ?? {
    emailNewsNotificationsEnabled: user.emailNewsNotificationsEnabled,
    discordTicketDmEnabled: false,
    newDeviceLoginAlertEnabled: true,
  };

  const hasProfileChanges =
    userIdDraft.trim() !== user.userId || displayNameDraft.trim() !== user.displayName;
  const userIdBlocked =
    userIdDraft.trim() !== user.userId &&
    (!userIdCheck || !userIdCheck.valid || !userIdCheck.available);

  const handleLanguageChange = (nextLang: Language) => {
    if (onSelectLang) {
      onSelectLang(nextLang);
    } else {
      setLang(nextLang);
    }
  };

  const requireReauth = (action: () => void) => {
    if (isRecentAuthValid(user)) {
      action();
      return;
    }
    setReauthMethod(user.hasPassword ? 'password' : 'code');
    setReauthPassword('');
    setReauthCode('');
    setReauthCodeSent(false);
    setReauthDemoCode(null);
    setReauthError(null);
    setReauthAction(() => action);
  };

  const handleSendReauthCode = async () => {
    setReauthError(null);
    const target = user.providerEmails?.email || user.email;
    const res = await accountTicketApi.sendEmailCode(target);
    if (res.ok) {
      setReauthCodeSent(true);
      setReauthDemoCode(res.demoCode ?? null);
    }
  };

  const handleConfirmReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthAction || reauthBusy) return;
    setReauthError(null);
    setReauthBusy(true);
    try {
      const res = await accountTicketApi.reauthenticate(
        reauthMethod === 'password' ? { password: reauthPassword } : { code: reauthCode }
      );
      if (res.error === 'account_locked') {
        const mins = res.lockedMinutesRemaining ?? 15;
        setReauthError(
          isJa
            ? `一時ロック中です（残り ${mins} 分）。`
            : `Temporarily locked (${mins}m remaining).`
        );
        return;
      }
      if (res.error || !res.user) {
        setReauthError(isJa ? '本人確認に失敗しました。' : 'Verification failed.');
        return;
      }
      await setAuthenticatedUser(res.user);
      const pending = reauthAction;
      setReauthAction(null);
      pending();
    } finally {
      setReauthBusy(false);
    }
  };

  const handleTogglePreference = async (key: keyof AccountPreferences) => {
    const nextVal = !prefs[key];
    const res = await accountTicketApi.updatePreferences({ [key]: nextVal });
    if (res.user) await setAuthenticatedUser(res.user);
  };

  const handleSaveProfile = async () => {
    setProfileError(null);
    const res = await accountTicketApi.updateProfile({
      userId: userIdDraft.trim(),
      displayName: displayNameDraft.trim(),
    });
    if (res.error || !res.user) {
      setProfileError(isJa ? '更新できませんでした。' : 'Could not update profile.');
      return;
    }
    await setAuthenticatedUser(res.user);
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 1800);
  };

  const handleSendEmailChange = async () => {
    setEmailError(null);
    const res = await accountTicketApi.requestEmailChangeCode(newEmail);
    if (!res.ok) {
      setEmailError(isJa ? '正しいメールアドレスを入力してください。' : 'Enter a valid email.');
      return;
    }
    setEmailDemoCode(res.demoCode ?? null);
    setEmailCodeSent(true);
  };

  const handleConfirmEmailChange = async () => {
    setEmailError(null);
    const res = await accountTicketApi.confirmEmailChange(newEmail, emailCode);
    if (!res.user) {
      setEmailError(isJa ? '認証コードが正しくありません。' : 'Invalid verification code.');
      return;
    }
    await setAuthenticatedUser(res.user);
    void refreshSessionsAndHistory();
    setEditingEmail(false);
    setNewEmail('');
    setEmailCode('');
    setEmailCodeSent(false);
    setEmailDemoCode(null);
  };

  const handleSendLinkEmailCode = async () => {
    setProviderError(null);
    const normalized = linkEmailInput.trim().toLowerCase();
    if (!SIMPLE_EMAIL_REGEX.test(normalized)) return;
    if (oauthEmails.includes(normalized)) {
      setProviderError(
        isJa
          ? 'すでに外部ログインで使用中のアドレスです。別のメールアドレスを入力してください'
          : 'This email is already used by an external sign-in. Please enter a different email address.'
      );
      return;
    }
    const res = await accountTicketApi.sendEmailCode(normalized);
    if (res.ok) {
      setLinkEmailSent(true);
      setLinkEmailDemoCode(res.demoCode ?? null);
    }
  };

  const handleConfirmLinkEmail = async () => {
    setProviderError(null);
    const res = await accountTicketApi.linkEmailProvider(linkEmailInput, linkEmailCode);
    if (res.error === 'same_as_oauth_email') {
      setProviderError(
        isJa
          ? 'すでに外部ログインで使用中のアドレスです。別のメールアドレスを入力してください'
          : 'This email is already used by an external sign-in. Please enter a different email address.'
      );
      return;
    }
    if (res.error || !res.user) {
      setProviderError(isJa ? '認証コードが正しくありません。' : 'Invalid verification code.');
      return;
    }
    await setAuthenticatedUser(res.user);
    void refreshSessionsAndHistory();
    setLinkingEmailOpen(false);
    setLinkEmailInput('');
    setLinkEmailCode('');
    setLinkEmailSent(false);
    setLinkEmailDemoCode(null);
  };

  const handleToggleProvider = async (provider: AuthProviderId) => {
    setProviderError(null);
    const linked = user.linkedProviders.includes(provider);
    if (linked) {
      if (user.linkedProviders.length <= 1) {
        setProviderError(
          isJa ? 'ログイン手段は最低1つ必要です。' : 'Keep at least one linked sign-in method.'
        );
        return;
      }
      setPendingUnlinkProvider(provider);
      return;
    }

    if (provider === 'email') {
      setLinkingEmailOpen(true);
      setLinkEmailInput('');
      setLinkEmailCode('');
      setLinkEmailSent(false);
      setLinkEmailDemoCode(null);
      return;
    }

    const res = await accountTicketApi.linkOAuthProvider(provider);
    if (res.status === 'merge_required') {
      setPendingOAuthMerge({ provider: res.provider, email: res.email });
      return;
    }
    if (res.status === 'linked') {
      await setAuthenticatedUser(res.user);
      void refreshSessionsAndHistory();
    }
  };

  const handleConfirmUnlinkProvider = () => {
    const provider = pendingUnlinkProvider;
    if (!provider) return;
    setPendingUnlinkProvider(null);
    requireReauth(async () => {
      const res = await accountTicketApi.unlinkProvider(provider);
      if (res.error === 'min_one_provider') {
        setProviderError(
          isJa ? 'ログイン手段は最低1つ必要です。' : 'Keep at least one linked sign-in method.'
        );
        return;
      }
      if (res.user) {
        await setAuthenticatedUser(res.user);
        void refreshSessionsAndHistory();
      }
    });
  };

  const handleConfirmOAuthMerge = async () => {
    if (!pendingOAuthMerge) return;
    const res = await accountTicketApi.linkOAuthProvider(pendingOAuthMerge.provider, {
      confirmMerge: true,
      oauthEmailHint: pendingOAuthMerge.email,
    });
    if (res.status === 'linked') {
      await setAuthenticatedUser(res.user);
      void refreshSessionsAndHistory();
    }
    setPendingOAuthMerge(null);
  };

  const handleSendPasswordCode = async () => {
    setPwError(null);
    const target = user.providerEmails?.email || user.email;
    const res = await accountTicketApi.sendEmailCode(target);
    if (res.ok) {
      setPwCodeSent(true);
      setPwDemoCode(res.demoCode ?? null);
    }
  };

  const handleSavePassword = async () => {
    setPwError(null);
    if (pwNew.length < 8) {
      setPwError(isJa ? '8文字以上で入力してください。' : 'Minimum 8 characters.');
      return;
    }
    const res = await accountTicketApi.setOrChangePassword({
      code: pwCode,
      newPassword: pwNew,
    });
    if (res.error === 'password_cooldown') {
      setPwError(
        isJa
          ? `変更クールタイム中です（あと ${res.cooldownHours ?? 24} 時間）`
          : `Cooldown active (${res.cooldownHours ?? 24}h remaining)`
      );
      return;
    }
    if (res.error || !res.user) {
      setPwError(isJa ? '認証コードが正しくありません。' : 'Invalid verification code.');
      return;
    }
    await setAuthenticatedUser(res.user);
    void refreshSessionsAndHistory();
    setPasswordEditOpen(false);
    setPwCode('');
    setPwNew('');
    setPwCodeSent(false);
    setPwDemoCode(null);
  };

  const handleToggleTwoFactor = () => {
    setTwoFaError(null);
    if (user.twoFactorEnabled) {
      if (!user.hasPassword) {
        setTwoFaError(
          isJa
            ? '2段階認証をオフにするには、先にパスワードを設定してください'
            : 'Please set a password before turning off two-factor authentication.'
        );
        return;
      }
      requireReauth(() => {
        setTwoFaPrompt('disable');
        setTwoFaVerifyMethod('password');
        setTwoFaPassword('');
        setTwoFaCode('');
        setTwoFaCodeSent(false);
        setTwoFaDemoCode(null);
      });
    } else {
      setTwoFaPrompt('enable');
      setTwoFaCode('');
      setTwoFaCodeSent(false);
      setTwoFaDemoCode(null);
    }
  };

  const handleSendTwoFaCode = async () => {
    setTwoFaError(null);
    const target = user.providerEmails?.email || user.email;
    const res = await accountTicketApi.sendEmailCode(target);
    if (res.ok) {
      setTwoFaCodeSent(true);
      setTwoFaDemoCode(res.demoCode ?? null);
    }
  };

  const handleConfirmTwoFaChange = async () => {
    if (!twoFaPrompt) return;
    setTwoFaError(null);
    const res = await accountTicketApi.setTwoFactorEnabled(
      twoFaPrompt === 'enable',
      twoFaPrompt === 'disable' && twoFaVerifyMethod === 'password'
        ? { password: twoFaPassword }
        : { code: twoFaCode }
    );
    if (res.error === 'password_required_to_disable_2fa') {
      setTwoFaError(
        isJa
          ? '2段階認証をオフにするには、先にパスワードを設定してください'
          : 'Please set a password before turning off two-factor authentication.'
      );
      return;
    }
    if (res.error || !res.user) {
      setTwoFaError(isJa ? '本人確認に失敗しました。' : 'Verification failed.');
      return;
    }
    await setAuthenticatedUser(res.user);
    void refreshSessionsAndHistory();
    setTwoFaPrompt(null);
  };

  const handleTogglePasswordless = async () => {
    const res = await accountTicketApi.setPasswordlessLoginEnabled(!user.passwordlessLoginEnabled);
    if (res.user) await setAuthenticatedUser(res.user);
  };

  const handleOpenBackupCodes = async () => {
    const codes = await accountTicketApi.getBackupCodes();
    setBackupCodes(codes);
    setBackupCopied(false);
    setBackupModalOpen(true);
  };

  const handleCopyBackupCodes = async () => {
    if (backupCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'));
      setBackupCopied(true);
      window.setTimeout(() => setBackupCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRegenerateBackupCodes = () => {
    requireReauth(async () => {
      const res = await accountTicketApi.regenerateBackupCodes();
      setBackupCodes(res.codes);
      if (res.user) await setAuthenticatedUser(res.user);
      void refreshSessionsAndHistory();
    });
  };

  const handleRevokeSession = async (sessionId: string) => {
    const next = await accountTicketApi.revokeSession(sessionId);
    setSessions(next);
    void refreshSessionsAndHistory();
  };

  const handleRevokeOtherSessions = async () => {
    const next = await accountTicketApi.revokeOtherSessions();
    setSessions(next);
    void refreshSessionsAndHistory();
  };

  const handleDeleteAccount = async () => {
    await accountTicketApi.deleteAccount();
    setDeleteConfirmOpen(false);
    await logout();
  };

  const providerRows: Array<{ id: AuthProviderId; label: string; email?: string }> = [
    { id: 'google', label: 'Google', email: user.providerEmails?.google },
    { id: 'discord', label: 'Discord', email: user.providerEmails?.discord },
    {
      id: 'email',
      label: isJa ? 'メールアドレス' : 'Email',
      email: user.providerEmails?.email,
    },
  ];

  const otherSessionCount = sessions.filter((s) => !s.isCurrent).length;

  const notificationToggleRows = (
    <div className="divide-y divide-white/[0.08]">
      {/* News & Updates Email */}
      <div className="py-5 first:pt-1 flex items-center justify-between gap-6">
        <span className="text-sm font-medium text-[#F4F4F6]">
          {isJa ? 'お知らせメール' : 'News & update emails'}
        </span>
        <SolidToggle
          checked={prefs.emailNewsNotificationsEnabled}
          onToggle={() => void handleTogglePreference('emailNewsNotificationsEnabled')}
          label={isJa ? 'お知らせメール' : 'News & update emails'}
          testId="settings-email-news-toggle"
        />
      </div>

      {/* Ticket Updates via Discord DM */}
      <div className="py-5 space-y-1.5">
        <div className="flex items-center justify-between gap-6">
          <span
            className={`text-sm font-medium ${
              discordLinked ? 'text-[#F4F4F6]' : 'text-[#8E8E96]'
            }`}
          >
            {isJa ? 'チケット更新の Discord DM' : 'Ticket updates via Discord DM'}
          </span>
          <SolidToggle
            checked={discordLinked && prefs.discordTicketDmEnabled}
            disabled={!discordLinked}
            onToggle={() => void handleTogglePreference('discordTicketDmEnabled')}
            label={isJa ? 'チケット更新の Discord DM' : 'Ticket updates via Discord DM'}
            testId="settings-discord-dm-toggle"
          />
        </div>
        {!discordLinked && (
          <p className="text-xs text-[#8E8E96]">
            {isJa ? 'Discord連携時のみ有効' : 'Available when Discord is linked'}
          </p>
        )}
      </div>

      {/* New Device Login Alert */}
      <div className="py-5 flex items-center justify-between gap-6">
        <span className="text-sm font-medium text-[#F4F4F6]">
          {isJa ? '新しい端末のログイン通知' : 'New-device login alerts'}
        </span>
        <SolidToggle
          checked={prefs.newDeviceLoginAlertEnabled}
          onToggle={() => void handleTogglePreference('newDeviceLoginAlertEnabled')}
          label={isJa ? '新しい端末のログイン通知' : 'New-device login alerts'}
          testId="settings-new-device-alert-toggle"
        />
      </div>
    </div>
  );

  return (
    <div
      data-testid="account-settings-panel"
      className="w-full [&_button]:focus:outline-none [&_button]:focus-visible:outline-none [&_input]:focus:outline-none [&_input]:focus-visible:outline-none"
    >
      <AnimatePresence mode="wait" initial={false}>
        {activeTab === 'settings' ? (
          <motion.div
            key="account-panel-settings"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-12"
          >
            {/* Display Language */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? '表示言語' : 'Language'}
                </h2>
              </div>
              <div className="lg:col-span-8">
                <div className="pt-1 pb-5 flex items-center gap-6 text-sm font-medium">
                  {(
                    [
                      { code: 'ja', label: '日本語' },
                      { code: 'en', label: 'English' },
                    ] as Array<{ code: Language; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleLanguageChange(opt.code)}
                      className={`pb-1 border-b-2 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:outline-none ${
                        lang === opt.code
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Notifications */}
            <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? '通知' : 'Notifications'}
                </h2>
              </div>
              <div className="lg:col-span-8">{notificationToggleRows}</div>
            </section>
          </motion.div>
        ) : (
          <motion.div
            key="account-panel-account"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-12"
          >
            {/* 1. Profile: User ID & Display Name */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? 'プロフィール' : 'Profile'}
                </h2>
              </div>

              <div className="lg:col-span-8 space-y-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#D4D4D8]">
                      {isJa ? 'ユーザーID' : 'User ID'}
                    </label>
                    {cooldownDays > 0 && (
                      <span className="text-xs font-medium tabular-nums text-[#A1A1AA]">
                        {isJa ? `変更可能まであと ${cooldownDays} 日` : `${cooldownDays}d cooldown`}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={userIdDraft}
                    disabled={cooldownDays > 0}
                    onChange={(e) => setUserIdDraft(e.target.value)}
                    maxLength={20}
                    className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] disabled:text-[#71717A] focus:outline-none transition-colors"
                  />
                  {userIdCheck && (
                    <p
                      className={`text-xs ${
                        userIdCheck.valid && userIdCheck.available
                          ? 'text-[#22C55E]'
                          : 'text-[#EF4444]'
                      }`}
                    >
                      {userIdCheck.valid && userIdCheck.available
                        ? isJa
                          ? '使用できます'
                          : 'Available'
                        : userIdCheck.reason === 'format'
                          ? isJa
                            ? '3〜20文字の半角英数字・_・- で入力してください'
                            : '3–20 alphanumeric, _ or - only'
                          : userIdCheck.reason === 'reserved'
                            ? isJa
                              ? '予約語のため使用できません'
                              : 'Reserved ID'
                            : userIdCheck.reason === 'cooldown'
                              ? isJa
                                ? `変更クールダウン中（あと ${userIdCheck.cooldownDaysRemaining} 日）`
                                : `Cooldown (${userIdCheck.cooldownDaysRemaining}d)`
                              : isJa
                                ? 'すでに使用されています'
                                : 'Already taken'}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? '表示名' : 'Display Name'}
                  </label>
                  <input
                    type="text"
                    value={displayNameDraft}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    maxLength={32}
                    className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none transition-colors"
                  />
                </div>

                {profileError && <p className="text-xs text-[#EF4444]">{profileError}</p>}

                <div className="flex items-center justify-end gap-3 pt-1">
                  {profileSaved && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#22C55E]">
                      <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!hasProfileChanges || userIdBlocked}
                    onClick={() => void handleSaveProfile()}
                    className="px-5 py-2 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isJa ? '保存' : 'Save'}
                  </button>
                </div>
              </div>
            </section>

            {/* 2. Notification Email (Strictly 1 registered email displayed) */}
            <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? '通知用メールアドレス' : 'Notification Email'}
                </h2>
              </div>

              <div className="lg:col-span-8 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div
                    data-testid="account-notification-email-value"
                    className="text-sm font-medium text-[#F4F4F6] truncate"
                  >
                    {user.email}
                  </div>
                  {!editingEmail && (
                    <button
                      type="button"
                      data-testid="account-change-email-btn"
                      onClick={() => requireReauth(() => setEditingEmail(true))}
                      className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer shrink-0"
                    >
                      {isJa ? 'アドレスを変更' : 'Change email'}
                    </button>
                  )}
                </div>

                <AnimatePresence initial={false}>
                  {editingEmail && (
                    <motion.div
                      key="editing-email-form"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2 space-y-3 pl-4 border-l border-white/[0.12]">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="email"
                            value={newEmail}
                            onChange={(e) => {
                              setNewEmail(e.target.value);
                              setEmailCodeSent(false);
                              setEmailDemoCode(null);
                            }}
                            className="flex-1 min-w-0 bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-1.5 text-sm text-[#F4F4F6] focus:outline-none"
                          />
                          <SendCodeButton
                            disabled={!SIMPLE_EMAIL_REGEX.test(newEmail.trim())}
                            sent={emailCodeSent}
                            onClick={() => void handleSendEmailChange()}
                            testId="settings-email-change-send"
                          />
                        </div>

                        {emailDemoCode && (
                          <div className="text-xs font-semibold tabular-nums text-[#FF5500]">
                            {emailDemoCode}
                          </div>
                        )}

                        {emailCodeSent && (
                          <div className="space-y-3">
                            <OtpCodeInput
                              value={emailCode}
                              onChange={setEmailCode}
                              autoFocus
                              testId="settings-email-change-otp"
                            />
                            <button
                              type="button"
                              disabled={emailCode.length !== 6}
                              onClick={() => void handleConfirmEmailChange()}
                              className="text-xs font-semibold text-[#FF5500] disabled:text-[#52525B] cursor-pointer"
                            >
                              {isJa ? '確定' : 'Confirm'}
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmail(false);
                            setEmailError(null);
                          }}
                          className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                        >
                          {isJa ? 'キャンセル' : 'Cancel'}
                        </button>
                        {emailError && <p className="text-xs text-[#EF4444]">{emailError}</p>}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </section>

            {/* Optional Notification Preferences inline for App Settings' Account tab */}
            {includeNotificationsInAccountTab && (
              <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
                <div className="lg:col-span-4 pt-1">
                  <h2 className="text-base font-medium text-[#F4F4F6]">
                    {isJa ? 'アカウント通知' : 'Account Notifications'}
                  </h2>
                </div>
                <div className="lg:col-span-8">
                  {notificationToggleRows}
                </div>
              </section>
            )}

            {/* 3. Linked Accounts */}
            <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? 'アカウント連携' : 'Linked Accounts'}
                </h2>
              </div>

              <div className="lg:col-span-8 space-y-4">
                <div className="divide-y divide-white/[0.08]">
                  {providerRows.map((row) => {
                    const isLinked = user.linkedProviders.includes(row.id);
                    const isLast = isLinked && user.linkedProviders.length <= 1;
                    return (
                      <div
                        key={row.id}
                        className="py-3.5 first:pt-1 flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isLinked ? 'bg-[#22C55E]' : 'bg-white/[0.18]'
                            }`}
                          />
                          {row.id === 'google' ? (
                            <GoogleProviderIcon />
                          ) : row.id === 'discord' ? (
                            <DiscordProviderIcon />
                          ) : (
                            <Mail className="w-4 h-4 text-[#A1A1AA] shrink-0" strokeWidth={1.75} />
                          )}
                          <span className="text-[#F4F4F6] font-medium shrink-0">{row.label}</span>
                          {isLinked && row.email && (
                            <span className="text-xs text-[#A1A1AA] truncate">{row.email}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isLast}
                          data-testid={`settings-provider-toggle-${row.id}`}
                          onClick={() => void handleToggleProvider(row.id)}
                          className={`text-xs transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:outline-none ${
                            isLinked
                              ? 'text-[#A1A1AA] hover:text-[#EF4444]'
                              : 'text-[#FF5500] hover:text-[#FF7733] font-medium'
                          }`}
                        >
                          {isLinked
                            ? isJa
                              ? '解除'
                              : 'Unlink'
                            : isJa
                              ? '連携'
                              : 'Link'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Email slot link inline flow */}
                <AnimatePresence initial={false}>
                  {linkingEmailOpen && (
                    <motion.div
                      key="linking-email-flow"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2 space-y-3 pl-4 border-l border-white/[0.12]">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="email"
                            data-testid="settings-link-email-input"
                            value={linkEmailInput}
                            onChange={(e) => {
                              setLinkEmailInput(e.target.value);
                              setLinkEmailSent(false);
                              setLinkEmailDemoCode(null);
                              setProviderError(null);
                            }}
                            className="flex-1 min-w-0 bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-1.5 text-sm text-[#F4F4F6] focus:outline-none"
                          />
                          <SendCodeButton
                            disabled={!SIMPLE_EMAIL_REGEX.test(linkEmailInput.trim())}
                            sent={linkEmailSent}
                            onClick={() => void handleSendLinkEmailCode()}
                            testId="settings-link-email-send"
                          />
                        </div>
                        {linkEmailDemoCode && (
                          <div className="text-xs font-semibold tabular-nums text-[#FF5500]">
                            {linkEmailDemoCode}
                          </div>
                        )}
                        {linkEmailSent && (
                          <div className="space-y-3">
                            <OtpCodeInput
                              value={linkEmailCode}
                              onChange={setLinkEmailCode}
                              autoFocus
                              testId="settings-link-email-otp"
                            />
                            <button
                              type="button"
                              disabled={linkEmailCode.length !== 6}
                              onClick={() => void handleConfirmLinkEmail()}
                              className="text-xs font-semibold text-[#FF5500] disabled:text-[#52525B] cursor-pointer"
                            >
                              {isJa ? '連携' : 'Link'}
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setLinkingEmailOpen(false);
                            setProviderError(null);
                          }}
                          className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                        >
                          {isJa ? 'キャンセル' : 'Cancel'}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Same-email OAuth merge prompt */}
                {pendingOAuthMerge && (
                  <div className="pt-2 space-y-2.5 pl-4 border-l border-[#FF5500]/60 text-xs">
                    <p className="text-[#D4D4D8] leading-relaxed">
                      {isJa
                        ? `このアカウントはすでに同じメールアドレスが登録されています。${pendingOAuthMerge.provider === 'google' ? 'Google' : 'Discord'} ログインに統合しますか？`
                        : `This account already uses the same email address. Merge into ${pendingOAuthMerge.provider === 'google' ? 'Google' : 'Discord'} sign-in?`}
                    </p>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => void handleConfirmOAuthMerge()}
                        className="font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer"
                      >
                        {isJa ? '統合する' : 'Merge'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingOAuthMerge(null)}
                        className="text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                      >
                        {isJa ? 'キャンセル' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}

                {providerError && <p className="text-xs text-[#EF4444]">{providerError}</p>}
              </div>
            </section>

            {/* 4. Security: Password, 2FA, Passwordless, Backup Codes */}
            <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? 'セキュリティ' : 'Security'}
                </h2>
              </div>

              <div className="lg:col-span-8 divide-y divide-white/[0.08]">
                {/* Password */}
                <div className="pt-1 pb-5 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-sm font-medium text-[#F4F4F6]">
                        {isJa ? 'パスワード' : 'Password'}
                      </div>
                      <div className="text-xs text-[#A1A1AA] tabular-nums">
                        {user.hasPassword
                          ? `${isJa ? '最終変更：' : 'Last changed: '}${formatPasswordUpdatedAt(
                              user.passwordLastChangedAt
                            )}`
                          : isJa
                            ? 'パスワードはまだ設定されていません'
                            : 'Password not set yet'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={user.hasPassword && pwCooldownHours > 0}
                      onClick={() => {
                        setPasswordEditOpen((prev) => !prev);
                        setPwError(null);
                      }}
                      className="text-xs font-medium text-[#FF5500] hover:text-[#FF7733] disabled:text-[#52525B] cursor-pointer disabled:cursor-not-allowed shrink-0"
                    >
                      {user.hasPassword
                        ? isJa
                          ? '変更する'
                          : 'Change'
                        : isJa
                          ? '設定する'
                          : 'Set Password'}
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {passwordEditOpen && (
                      <motion.div
                        key="password-edit-flow"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="overflow-hidden"
                      >
                        <div className="pt-2 space-y-3 pl-4 border-l border-white/[0.12]">
                          <SendCodeButton
                            disabled={!user.email}
                            sent={pwCodeSent}
                            onClick={() => void handleSendPasswordCode()}
                            testId="settings-pw-send-code"
                          />
                          {pwDemoCode && (
                            <div className="text-xs font-semibold tabular-nums text-[#FF5500]">
                              {pwDemoCode}
                            </div>
                          )}
                          {pwCodeSent && (
                            <div className="space-y-3">
                              <OtpCodeInput
                                value={pwCode}
                                onChange={setPwCode}
                                autoFocus
                                testId="settings-pw-otp"
                                ariaLabel={isJa ? '6桁の認証コード' : '6-digit code'}
                              />
                              <PasswordInputField
                                label={
                                  isJa ? '新しいパスワード（8文字以上）' : 'New password (8+ chars)'
                                }
                                value={pwNew}
                                onChange={setPwNew}
                                autoComplete="new-password"
                                showStrength
                                testId="settings-pw-new"
                              />
                              <div className="flex items-center gap-4">
                                <button
                                  type="button"
                                  disabled={pwCode.length !== 6 || pwNew.length < 8}
                                  onClick={() => void handleSavePassword()}
                                  className="text-xs font-semibold text-[#FF5500] disabled:text-[#52525B] cursor-pointer"
                                >
                                  {isJa ? '保存' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPasswordEditOpen(false)}
                                  className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                                >
                                  {isJa ? 'キャンセル' : 'Cancel'}
                                </button>
                              </div>
                            </div>
                          )}
                          {pwError && <p className="text-xs text-[#EF4444]">{pwError}</p>}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* 2FA, Passwordless Login & Backup Codes */}
                {emailLinked && (
                  <div className="py-5 space-y-5">
                    <div className="flex items-center justify-between gap-6">
                      <span className="text-sm font-medium text-[#F4F4F6]">
                        {isJa ? '2段階認証' : 'Two-Factor Authentication'}
                      </span>
                      <SolidToggle
                        checked={user.twoFactorEnabled}
                        onToggle={handleToggleTwoFactor}
                        label={isJa ? '2段階認証' : 'Two-Factor Authentication'}
                        testId="settings-2fa-toggle"
                      />
                    </div>

                    {twoFaPrompt && (
                      <div className="space-y-3 pl-4 border-l border-white/[0.12]">
                        {twoFaPrompt === 'disable' && (
                          <div className="flex items-center gap-4 text-xs">
                            <button
                              type="button"
                              onClick={() => setTwoFaVerifyMethod('password')}
                              className={`pb-0.5 border-b cursor-pointer ${
                                twoFaVerifyMethod === 'password'
                                  ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                  : 'border-transparent text-[#8E8E96]'
                              }`}
                            >
                              {isJa ? '現在のパスワード' : 'Current Password'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setTwoFaVerifyMethod('code')}
                              className={`pb-0.5 border-b cursor-pointer ${
                                twoFaVerifyMethod === 'code'
                                  ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                  : 'border-transparent text-[#8E8E96]'
                              }`}
                            >
                              {isJa ? 'メール認証コード' : 'Email Code'}
                            </button>
                          </div>
                        )}

                        {twoFaPrompt === 'disable' && twoFaVerifyMethod === 'password' ? (
                          <PasswordInputField
                            value={twoFaPassword}
                            onChange={setTwoFaPassword}
                            autoComplete="current-password"
                            testId="settings-2fa-password"
                          />
                        ) : (
                          <div className="space-y-2.5">
                            <SendCodeButton
                              disabled={!user.email}
                              sent={twoFaCodeSent}
                              onClick={() => void handleSendTwoFaCode()}
                              testId="settings-2fa-send-code"
                            />
                            {twoFaDemoCode && (
                              <div className="text-xs font-semibold tabular-nums text-[#FF5500]">
                                {twoFaDemoCode}
                              </div>
                            )}
                            {twoFaCodeSent && (
                              <OtpCodeInput
                                value={twoFaCode}
                                onChange={setTwoFaCode}
                                autoFocus
                                testId="settings-2fa-otp"
                              />
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-4 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleConfirmTwoFaChange()}
                            className="font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer"
                          >
                            {isJa ? '確定' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setTwoFaPrompt(null)}
                            className="text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                          >
                            {isJa ? 'キャンセル' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    )}

                    {twoFaError && <p className="text-xs text-[#EF4444]">{twoFaError}</p>}

                    {user.twoFactorEnabled && (
                      <>
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between gap-6">
                            <span className="text-sm font-medium text-[#F4F4F6]">
                              {isJa ? 'パスワードなしでログイン' : 'Sign in without password'}
                            </span>
                            <SolidToggle
                              checked={user.passwordlessLoginEnabled}
                              onToggle={() => void handleTogglePasswordless()}
                              label={
                                isJa ? 'パスワードなしでログイン' : 'Sign in without password'
                              }
                              testId="settings-passwordless-toggle"
                            />
                          </div>
                          <p className="text-xs text-[#A1A1AA]">
                            {isJa
                              ? 'オンにすると、ログイン時にメール認証コードのみでもログインできます'
                              : 'Allow signing in with an email verification code instead of your password.'}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-6 pt-1">
                          <span className="text-sm font-medium text-[#F4F4F6]">
                            {isJa ? 'バックアップコード' : 'Backup Codes'}
                          </span>
                          <button
                            type="button"
                            data-testid="settings-open-backup-codes"
                            onClick={() => void handleOpenBackupCodes()}
                            className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                          >
                            {isJa ? '表示' : 'View'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* 5. Active Devices & Recent Login History */}
            <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? 'ログイン中の端末' : 'Active Devices'}
                </h2>
              </div>

              <div className="lg:col-span-8 space-y-5">
                {otherSessionCount > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="settings-revoke-other-sessions"
                      onClick={() => void handleRevokeOtherSessions()}
                      className="text-xs text-[#A1A1AA] hover:text-[#EF4444] transition-colors cursor-pointer"
                    >
                      {isJa ? '他の端末をすべてログアウト' : 'Sign out other devices'}
                    </button>
                  </div>
                )}

                <div className="divide-y divide-white/[0.08]">
                  {sessions.map((sess) => (
                    <div
                      key={sess.id}
                      className="py-3 first:pt-1 flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2.5">
                          <span className="text-[#F4F4F6] font-medium truncate">
                            {sess.deviceLabel}
                          </span>
                          {sess.isCurrent && (
                            <span className="text-xs font-medium text-[#22C55E] shrink-0">
                              {isJa ? 'この端末' : 'This device'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#A1A1AA] tabular-nums">
                          {formatPasswordUpdatedAt(sess.lastActiveAt)}
                        </div>
                      </div>
                      {!sess.isCurrent && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeSession(sess.id)}
                          className="text-xs text-[#A1A1AA] hover:text-[#EF4444] transition-colors cursor-pointer shrink-0"
                        >
                          {isJa ? 'ログアウト' : 'Sign Out'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Collapsible Recent Login History */}
                <div className="pt-2">
                  <button
                    type="button"
                    data-testid="settings-security-history-toggle"
                    onClick={() => setHistoryExpanded((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    <span>{isJa ? '最近のログイン履歴' : 'Recent Login History'}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#8E8E96] transition-transform duration-150 ${
                        historyExpanded ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.75}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {historyExpanded && (
                      <motion.div
                        key="security-history-list"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 divide-y divide-white/[0.06]">
                          {securityHistory.slice(0, 10).map((item) => (
                            <div
                              key={item.id}
                              className="py-2.5 flex items-center justify-between gap-4 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="text-[#D4D4D8] truncate">
                                  {isJa ? item.labelJa : item.labelEn}
                                </div>
                                <div className="text-[#8E8E96] truncate">{item.deviceLabel}</div>
                              </div>
                              <span className="text-[#A1A1AA] tabular-nums shrink-0">
                                {formatPasswordUpdatedAt(item.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </section>

            {/* 6. Account Deletion & Recovery */}
            <section className="pt-12 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 pt-1">
                <h2 className="text-base font-medium text-[#F4F4F6]">
                  {isJa ? 'アカウント管理' : 'Account Actions'}
                </h2>
              </div>

              <div className="lg:col-span-8 flex flex-wrap items-center justify-between gap-4">
                <button
                  type="button"
                  data-testid="settings-delete-account-btn"
                  onClick={() => requireReauth(() => setDeleteConfirmOpen(true))}
                  className="px-4 py-2 bg-[#EF4444] hover:bg-[#DC2626] active:scale-[0.97] text-white text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer"
                >
                  {isJa ? 'アカウントを削除する' : 'Delete Account'}
                </button>
                <button
                  type="button"
                  data-testid="settings-open-recovery-link"
                  onClick={() => openAuthModal('recovery')}
                  className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  {isJa
                    ? 'パスワード または ID / メールアドレスを忘れた場合'
                    : 'Forgot password, User ID, or email?'}
                </button>
              </div>
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Emergency Backup Codes Dialog */}
      <AnimatePresence>
        {backupModalOpen && (
          <motion.div
            key="backup-codes-backdrop"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setBackupModalOpen(false)}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 px-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] bg-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F4F4F6]">
                  {isJa ? 'バックアップコード' : 'Backup Codes'}
                </h3>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  onClick={() => setBackupModalOpen(false)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 gap-1.5 font-mono text-xs text-[#F4F4F6] tabular-nums bg-[#111113] p-3.5">
                  {backupCodes.length > 0 ? (
                    backupCodes.map((c) => <div key={c}>{c}</div>)
                  ) : (
                    <div className="text-[#8E8E96]">
                      {isJa ? '残りのコードがありません' : 'No remaining codes'}
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleRegenerateBackupCodes}
                    className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{isJa ? '再生成' : 'Regenerate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyBackupCodes()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    {backupCopied ? (
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.4} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    <span>{isJa ? 'コピー' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Re-authentication Gate Dialog */}
      <AnimatePresence>
        {reauthAction && (
          <motion.div
            key="reauth-backdrop"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setReauthAction(null)}
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 px-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[390px] bg-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F4F4F6]">
                  {isJa ? '本人確認' : 'Verify Your Identity'}
                </h3>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  onClick={() => setReauthAction(null)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <form onSubmit={handleConfirmReauth} className="p-5 space-y-4">
                {user.hasPassword && (
                  <div className="flex items-center gap-4 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setReauthMethod('password');
                        setReauthError(null);
                      }}
                      className={`pb-0.5 border-b cursor-pointer ${
                        reauthMethod === 'password'
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96]'
                      }`}
                    >
                      {isJa ? 'パスワード' : 'Password'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReauthMethod('code');
                        setReauthError(null);
                      }}
                      className={`pb-0.5 border-b cursor-pointer ${
                        reauthMethod === 'code'
                          ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                          : 'border-transparent text-[#8E8E96]'
                      }`}
                    >
                      {isJa ? 'メール認証コード' : 'Email Code'}
                    </button>
                  </div>
                )}

                {reauthMethod === 'password' && user.hasPassword ? (
                  <PasswordInputField
                    label={isJa ? '現在のパスワード' : 'Current Password'}
                    value={reauthPassword}
                    onChange={setReauthPassword}
                    autoComplete="current-password"
                    autoFocus
                    testId="reauth-password-input"
                  />
                ) : (
                  <div className="space-y-3">
                    <SendCodeButton
                      disabled={!user.email}
                      sent={reauthCodeSent}
                      onClick={() => void handleSendReauthCode()}
                      testId="reauth-send-code"
                      className="w-full"
                    />
                    {reauthDemoCode && (
                      <div className="text-xs font-semibold tabular-nums text-[#FF5500]">
                        {reauthDemoCode}
                      </div>
                    )}
                    {reauthCodeSent && (
                      <OtpCodeInput
                        value={reauthCode}
                        onChange={setReauthCode}
                        autoFocus
                        testId="reauth-otp"
                      />
                    )}
                  </div>
                )}

                {reauthError && <p className="text-xs text-[#EF4444]">{reauthError}</p>}

                <div className="flex items-center justify-end gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => setReauthAction(null)}
                    className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    {isJa ? 'キャンセル' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={
                      reauthBusy ||
                      (reauthMethod === 'password' && user.hasPassword
                        ? !reauthPassword
                        : reauthCode.length !== 6)
                    }
                    className="px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isJa ? '続行' : 'Continue'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Account Confirmation Dialog (7-day grace period) */}
      <AnimatePresence>
        {deleteConfirmOpen && (
          <motion.div
            key="delete-account-confirm-backdrop"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setDeleteConfirmOpen(false)}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 px-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[390px] bg-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F4F4F6]">
                  {isJa ? 'アカウント削除の確認' : 'Confirm Account Deletion'}
                </h3>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <div className="p-5 space-y-5">
                <p className="text-xs leading-relaxed text-[#A1A1AA]">
                  {isJa
                    ? '申請後7日間は再ログインすることで削除をキャンセル・復元できます。7日経過後に個人情報（メールアドレス・外部連携情報）は完全消去され、過去のサポート対応履歴は匿名化されます。'
                    : 'You can cancel and restore your account by signing back in within 7 days. After 7 days, personal information (email and linked provider tokens) will be permanently deleted and past support records will be anonymized.'}
                </p>
                <div className="flex items-center justify-end gap-4">
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(false)}
                    className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    {isJa ? 'キャンセル' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    data-testid="settings-delete-account-confirm"
                    onClick={() => void handleDeleteAccount()}
                    className="px-4 py-2 bg-[#EF4444] hover:bg-[#DC2626] active:scale-[0.97] text-white text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer"
                  >
                    {isJa ? '削除を申請する' : 'Request Deletion'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Unlink Linked Account Confirmation Dialog */}
      <AnimatePresence>
        {pendingUnlinkProvider && (
          <motion.div
            key="unlink-provider-confirm-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="unlink-provider-confirm-title"
            data-testid="unlink-provider-confirm-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setPendingUnlinkProvider(null)}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 px-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[390px] bg-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h3
                  id="unlink-provider-confirm-title"
                  className="text-sm font-bold text-[#F4F4F6]"
                >
                  {isJa ? '連携解除の確認' : 'Confirm Unlink'}
                </h3>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  onClick={() => setPendingUnlinkProvider(null)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer focus:outline-none focus-visible:outline-none"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <div className="p-5 space-y-5">
                <div className="space-y-2 text-xs leading-relaxed text-[#D4D4D8]">
                  <p>
                    {(() => {
                      const label =
                        pendingUnlinkProvider === 'google'
                          ? 'Google'
                          : pendingUnlinkProvider === 'discord'
                            ? 'Discord'
                            : isJa
                              ? 'メールアドレス'
                              : 'Email';
                      return isJa
                        ? `${label} との連携を解除しますか？`
                        : `Unlink ${label} from your account?`;
                    })()}
                  </p>
                  {pendingUnlinkProvider === 'discord' && (
                    <p className="text-[#A1A1AA]">
                      {isJa
                        ? '公式 Discord サーバーのロール（DECK\u00A0MEMBER / DECK\u00A0USER）も自動で解除されます。'
                        : 'Your official Discord server roles (DECK\u00A0MEMBER / DECK\u00A0USER) will also be removed automatically.'}
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-end gap-4">
                  <button
                    type="button"
                    data-testid="unlink-provider-cancel-btn"
                    onClick={() => setPendingUnlinkProvider(null)}
                    className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer focus:outline-none focus-visible:outline-none"
                  >
                    {isJa ? 'キャンセル' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    data-testid="unlink-provider-confirm-btn"
                    onClick={handleConfirmUnlinkProvider}
                    className="px-4 py-2 bg-[#EF4444] hover:bg-[#DC2626] active:scale-[0.97] text-white text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer focus:outline-none focus-visible:outline-none"
                  >
                    {isJa ? '解除' : 'Unlink'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
