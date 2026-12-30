import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { accountTicketApi, SIMPLE_EMAIL_REGEX } from '../services/accountTicketApi';
import {
  AccountUser,
  AuthProviderId,
  LoginIdentifierLookupResult,
  RecoveryTab,
  UserIdCheckResult,
} from '../types/accountTicket';
import { SendCodeButton } from './SendCodeButton';
import { OtpCodeInput } from './OtpCodeInput';
import { PasswordInputField } from './PasswordInputField';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

type AuthStep =
  | 'login_identifier'
  | 'login_oauth_only'
  | 'login_password'
  | 'login_2fa_code'
  | 'login_2fa_choice'
  | 'pending_deletion'
  | 'signup_email'
  | 'onboarding'
  | 'merge_confirm'
  | 'recovery';

const GoogleIcon = () => (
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

const DiscordIcon = () => (
  <svg className="w-4 h-4 shrink-0 fill-[#5865F2]" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20.3 4.4A19.7 19.7 0 0 0 15.4 3c-.2.4-.4.9-.6 1.3a18.2 18.2 0 0 0-5.6 0C9 3.9 8.8 3.4 8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 .1 13.5.3 17.9a19.9 19.9 0 0 0 6 3c.5-.6.9-1.3 1.3-2-.7-.3-1.4-.6-2-1 .2-.1.3-.3.5-.4 3.9 1.8 8.2 1.8 12.1 0 .2.1.3.3.5.4-.6.4-1.3.7-2 1 .4.7.8 1.4 1.3 2a19.9 19.9 0 0 0 6-3c.4-5.1-.7-9.6-3.7-13.5zM8.5 15.2c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4z" />
  </svg>
);

export const AccountAuthModal: React.FC = () => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const {
    authModalOpen,
    authModalInitialMode,
    closeAuthModal,
    setAuthenticatedUser,
    signInWithProvider,
    openContactView,
  } = useAccount();

  const [step, setStep] = useState<AuthStep>('login_identifier');
  const [identifier, setIdentifier] = useState('');
  const [lookup, setLookup] = useState<LoginIdentifierLookupResult | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [resolvedEmail, setResolvedEmail] = useState('');
  const [trustDevice, setTrustDevice] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [backupCodeInput, setBackupCodeInput] = useState('');

  // Pending deletion restore
  const [pendingDeletion, setPendingDeletion] = useState<{
    user: AccountUser;
    daysRemaining: number;
  } | null>(null);

  // Signup
  const [signupEmail, setSignupEmail] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [signupCodeSent, setSignupCodeSent] = useState(false);
  const [signupDemoCode, setSignupDemoCode] = useState<string | null>(null);
  const [signupPassword, setSignupPassword] = useState('');

  // Common initial onboarding
  const [onboardingUser, setOnboardingUser] = useState<AccountUser | null>(null);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [userIdDraft, setUserIdDraft] = useState('');
  const [userIdCheck, setUserIdCheck] = useState<UserIdCheckResult | null>(null);

  // Merge confirm
  const [pendingMerge, setPendingMerge] = useState<{
    provider: Exclude<AuthProviderId, 'email'>;
    email: string;
  } | null>(null);

  // OAuth cancellable wait
  const [oauthWaitingProvider, setOauthWaitingProvider] = useState<
    Exclude<AuthProviderId, 'email'> | null
  >(null);
  const oauthAbortRef = useRef<AbortController | null>(null);

  // Recovery
  const [recoveryTab, setRecoveryTab] = useState<RecoveryTab>('password');
  const [recPwIdentifier, setRecPwIdentifier] = useState('');
  const [recPwResolvedEmail, setRecPwResolvedEmail] = useState('');
  const [recPwCode, setRecPwCode] = useState('');
  const [recPwCodeSent, setRecPwCodeSent] = useState(false);
  const [recPwDemoCode, setRecPwDemoCode] = useState<string | null>(null);
  const [recPwNew, setRecPwNew] = useState('');
  const [recPwDone, setRecPwDone] = useState(false);
  const [recPwOAuthHint, setRecPwOAuthHint] = useState<Exclude<AuthProviderId, 'email'>[]>([]);

  const [recIdEmail, setRecIdEmail] = useState('');
  const [recIdCode, setRecIdCode] = useState('');
  const [recIdCodeSent, setRecIdCodeSent] = useState(false);
  const [recIdDemoCode, setRecIdDemoCode] = useState<string | null>(null);
  const [recoveredUserId, setRecoveredUserId] = useState<string | null>(null);

  const [recEmailUserId, setRecEmailUserId] = useState('');
  const [emailHintResult, setEmailHintResult] = useState<{
    maskedEmail?: string;
    oauthProviders?: Exclude<AuthProviderId, 'email'>[];
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const formatLockoutError = (mins?: number) => {
    const m = mins && mins > 0 ? mins : 15;
    return isJa
      ? `ログインが一時ロックされています（残り ${m} 分）`
      : `Sign-in temporarily locked (${m} min left)`;
  };

  const resetAll = (initialMode: 'login' | 'signup' | 'recovery') => {
    oauthAbortRef.current?.abort();
    oauthAbortRef.current = null;
    setOauthWaitingProvider(null);
    setStep(
      initialMode === 'signup'
        ? 'signup_email'
        : initialMode === 'recovery'
          ? 'recovery'
          : 'login_identifier'
    );
    setIdentifier('');
    setLookup(null);
    setPassword('');
    setCode('');
    setCodeSent(false);
    setDemoCode(null);
    setResolvedEmail('');
    setTrustDevice(false);
    setUseBackupCode(false);
    setBackupCodeInput('');
    setPendingDeletion(null);
    setSignupEmail('');
    setSignupCode('');
    setSignupCodeSent(false);
    setSignupDemoCode(null);
    setSignupPassword('');
    setOnboardingUser(null);
    setDisplayNameDraft('');
    setUserIdDraft('');
    setUserIdCheck(null);
    setPendingMerge(null);
    setRecoveryTab('password');
    setRecPwIdentifier('');
    setRecPwResolvedEmail('');
    setRecPwCode('');
    setRecPwCodeSent(false);
    setRecPwDemoCode(null);
    setRecPwNew('');
    setRecPwDone(false);
    setRecPwOAuthHint([]);
    setRecIdEmail('');
    setRecIdCode('');
    setRecIdCodeSent(false);
    setRecIdDemoCode(null);
    setRecoveredUserId(null);
    setRecEmailUserId('');
    setEmailHintResult(null);
    setError(null);
    setBusy(false);
  };

  useEffect(() => {
    if (authModalOpen) {
      resetAll(authModalInitialMode);
    } else {
      oauthAbortRef.current?.abort();
      oauthAbortRef.current = null;
      setOauthWaitingProvider(null);
    }
  }, [authModalOpen, authModalInitialMode]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (oauthWaitingProvider) {
          oauthAbortRef.current?.abort();
          setOauthWaitingProvider(null);
        } else {
          closeAuthModal();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen, oauthWaitingProvider, closeAuthModal]);

  // Live check userId during onboarding
  useEffect(() => {
    if (step !== 'onboarding' || !onboardingUser) return;
    const trimmed = userIdDraft.trim();
    if (!trimmed) {
      setUserIdCheck(null);
      return;
    }
    if (trimmed === onboardingUser.userId) {
      setUserIdCheck({ valid: true, available: true });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const res = await accountTicketApi.checkUserIdAvailability(trimmed, onboardingUser);
      if (!cancelled) setUserIdCheck(res);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [step, userIdDraft, onboardingUser]);

  const handleCancelOAuth = () => {
    oauthAbortRef.current?.abort();
    oauthAbortRef.current = null;
    setOauthWaitingProvider(null);
    setBusy(false);
  };

  const handleOAuthProvider = async (
    provider: Exclude<AuthProviderId, 'email'>,
    confirmMerge = false,
    oauthEmailHint?: string
  ) => {
    setError(null);
    const controller = new AbortController();
    oauthAbortRef.current = controller;
    setOauthWaitingProvider(provider);
    setBusy(true);
    try {
      const res = await signInWithProvider(provider, {
        signal: controller.signal,
        confirmMerge,
        oauthEmailHint,
      });
      if (res.status === 'cancelled') return;
      if (res.status === 'pending_deletion') {
        setPendingDeletion({ user: res.user, daysRemaining: res.daysRemaining });
        setStep('pending_deletion');
        return;
      }
      if (res.status === 'merge_required') {
        setPendingMerge({ provider: res.provider, email: res.email });
        setStep('merge_confirm');
        return;
      }
      if (res.needsOnboarding) {
        setOnboardingUser(res.user);
        setDisplayNameDraft(res.user.displayName);
        setUserIdDraft(res.user.userId);
        setStep('onboarding');
      } else {
        closeAuthModal();
      }
    } finally {
      setOauthWaitingProvider(null);
      oauthAbortRef.current = null;
      setBusy(false);
    }
  };

  const handleContinueIdentifier = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.lookupLoginIdentifier(trimmed);
      setLookup(res);
      setResolvedEmail(res.resolvedEmail ?? '');

      if (!res.exists) {
        setError(isJa ? 'アカウントが見つかりませんでした。' : 'Account not found.');
        return;
      }

      if (res.lockedMinutesRemaining && res.lockedMinutesRemaining > 0) {
        setError(formatLockoutError(res.lockedMinutesRemaining));
        return;
      }

      // 1. OAuth-only (no email linked)
      if (!res.hasEmailLinked) {
        setStep('login_oauth_only');
        return;
      }

      // 2. 2FA OFF (password set)
      if (!res.twoFactorEnabled) {
        setStep('login_password');
        return;
      }

      // 3. 2FA ON
      if (!res.hasPassword) {
        setUseBackupCode(false);
        setStep('login_2fa_code');
        return;
      }
      if (res.passwordlessLoginEnabled && !res.isTrustedDevice) {
        setStep('login_2fa_choice');
        return;
      }
      // Password + 2FA code (or password only if trusted device)
      setStep('login_password');
    } finally {
      setBusy(false);
    }
  };

  const handleSendLoginCode = async () => {
    if (!resolvedEmail) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.sendEmailCode(resolvedEmail);
      if (!res.ok) {
        setError(isJa ? 'コードを送信できませんでした。' : 'Failed to send code.');
        return;
      }
      setCodeSent(true);
      setDemoCode(res.demoCode ?? null);
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.loginWithPassword(identifier.trim(), password);
      if (res.error === 'account_locked') {
        setError(formatLockoutError(res.lockedMinutesRemaining));
        return;
      }
      if (res.error) {
        setError(isJa ? 'パスワードが正しくありません。' : 'Incorrect password.');
        return;
      }
      if (res.requires2FA) {
        const target = res.resolvedEmail || resolvedEmail;
        setResolvedEmail(target);
        setCode('');
        setCodeSent(false);
        setDemoCode(null);
        setUseBackupCode(false);
        setBackupCodeInput('');
        setStep('login_2fa_code');
        return;
      }
      if (res.pendingDeletion && res.user) {
        setPendingDeletion({ user: res.user, daysRemaining: res.daysRemaining ?? 7 });
        setStep('pending_deletion');
        return;
      }
      if (res.user) {
        await setAuthenticatedUser(res.user);
        closeAuthModal();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLoginCodeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = useBackupCode
        ? await accountTicketApi.loginWithBackupCode(resolvedEmail, backupCodeInput, {
            trustDevice,
          })
        : await accountTicketApi.loginWithEmailCode(resolvedEmail, code, {
            trustDevice,
          });

      if (res.error === 'account_locked') {
        setError(formatLockoutError(res.lockedMinutesRemaining));
        return;
      }
      if (res.pendingDeletion && res.user) {
        setPendingDeletion({ user: res.user, daysRemaining: res.daysRemaining ?? 7 });
        setStep('pending_deletion');
        return;
      }
      if (res.error || !res.user) {
        setError(
          useBackupCode
            ? isJa
              ? 'バックアップコードが正しくありません。'
              : 'Invalid backup code.'
            : isJa
              ? '認証コードが正しくありません。'
              : 'Invalid verification code.'
        );
        return;
      }
      await setAuthenticatedUser(res.user);
      closeAuthModal();
    } finally {
      setBusy(false);
    }
  };

  const handleRestorePendingDeletion = async () => {
    if (!pendingDeletion || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.cancelAccountDeletion(pendingDeletion.user.id);
      if (res.error || !res.user) {
        setError(isJa ? 'アカウントを復元できませんでした。' : 'Could not restore account.');
        return;
      }
      await setAuthenticatedUser(res.user);
      closeAuthModal();
    } finally {
      setBusy(false);
    }
  };

  const handleSendSignupCode = async () => {
    if (!SIMPLE_EMAIL_REGEX.test(signupEmail.trim())) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.sendEmailCode(signupEmail);
      if (!res.ok) {
        setError(isJa ? '正しいメールアドレスを入力してください。' : 'Enter a valid email address.');
        return;
      }
      setSignupCodeSent(true);
      setSignupDemoCode(res.demoCode ?? null);
    } finally {
      setBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (signupPassword.length < 8) {
      setError(
        isJa
          ? 'パスワードは8文字以上で入力してください。'
          : 'Password must be at least 8 characters.'
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.registerWithEmail({
        email: signupEmail,
        code: signupCode,
        password: signupPassword,
      });
      if (res.error === 'account_locked') {
        setError(formatLockoutError(res.lockedMinutesRemaining));
        return;
      }
      if (res.error === 'email_already_registered') {
        setError(
          isJa
            ? 'このメールアドレスはすでに登録されています。'
            : 'This email is already registered.'
        );
        return;
      }
      if (res.error || !res.user) {
        setError(isJa ? '認証コードが正しくありません。' : 'Invalid verification code.');
        return;
      }
      await setAuthenticatedUser(res.user);
      setOnboardingUser(res.user);
      setDisplayNameDraft(res.user.displayName);
      setUserIdDraft(res.user.userId);
      setStep('onboarding');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardingUser || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.completeInitialOnboarding({
        displayName: displayNameDraft.trim(),
        userId: userIdDraft.trim(),
      });
      if (res.error || !res.user) {
        setError(isJa ? 'ユーザーIDを確認してください。' : 'Please check your User ID.');
        return;
      }
      await setAuthenticatedUser(res.user);
      closeAuthModal();
    } finally {
      setBusy(false);
    }
  };

  // --- Recovery handlers ---
  const handleSendRecPwCode = async () => {
    const trimmed = recPwIdentifier.trim();
    if (!trimmed) return;
    setError(null);
    setRecPwOAuthHint([]);
    setBusy(true);
    try {
      const resLookup = await accountTicketApi.lookupLoginIdentifier(trimmed);
      if (!resLookup.exists) {
        setError(isJa ? 'アカウントが見つかりませんでした。' : 'Account not found.');
        return;
      }
      if (!resLookup.hasEmailLinked) {
        const oauths = resLookup.linkedProviders.filter(
          (p): p is Exclude<AuthProviderId, 'email'> => p !== 'email'
        );
        setRecPwOAuthHint(oauths);
        return;
      }
      const targetEmail = resLookup.resolvedEmail || trimmed;
      const sendRes = await accountTicketApi.sendEmailCode(targetEmail);
      if (!sendRes.ok) {
        setError(isJa ? 'コードを送信できませんでした。' : 'Could not send code.');
        return;
      }
      setRecPwResolvedEmail(targetEmail);
      setRecPwCodeSent(true);
      setRecPwDemoCode(sendRes.demoCode ?? null);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recPwNew.length < 8) {
      setError(
        isJa
          ? 'パスワードは8文字以上で入力してください。'
          : 'Password must be at least 8 characters.'
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.resetPasswordWithCode(
        recPwResolvedEmail || recPwIdentifier,
        recPwCode,
        recPwNew
      );
      if (res.error === 'account_locked') {
        setError(formatLockoutError(res.lockedMinutesRemaining));
        return;
      }
      if (res.error === 'password_cooldown') {
        setError(
          isJa
            ? `パスワード変更のクールタイム中です（あと ${res.cooldownHours ?? 24} 時間）。`
            : `Password change cooldown active (${res.cooldownHours ?? 24}h left).`
        );
        return;
      }
      if (res.error || !res.ok) {
        setError(isJa ? '認証コードが正しくありません。' : 'Invalid verification code.');
        return;
      }
      setRecPwDone(true);
    } finally {
      setBusy(false);
    }
  };

  const handleSendRecIdCode = async () => {
    if (!SIMPLE_EMAIL_REGEX.test(recIdEmail.trim())) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.sendEmailCode(recIdEmail);
      if (res.ok) {
        setRecIdCodeSent(true);
        setRecIdDemoCode(res.demoCode ?? null);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverUserIdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.recoverUserIdByEmail(recIdEmail, recIdCode);
      if (res.error === 'account_locked') {
        setError(formatLockoutError(res.lockedMinutesRemaining));
        return;
      }
      if (res.error || !res.userId) {
        setError(
          res.error === 'account_not_found'
            ? isJa
              ? '一致するアカウントが見つかりませんでした。'
              : 'No matching account found.'
            : isJa
              ? '認証コードが正しくありません。'
              : 'Invalid verification code.'
        );
        return;
      }
      setRecoveredUserId(res.userId);
    } finally {
      setBusy(false);
    }
  };

  const handleLookupEmailHint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recEmailUserId.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.lookupEmailHintByUserId(recEmailUserId);
      if (!res.found) {
        setEmailHintResult(null);
        setError(isJa ? 'アカウントが見つかりませんでした。' : 'Account not found.');
        return;
      }
      setEmailHintResult({
        maskedEmail: res.maskedEmail,
        oauthProviders: res.oauthProviders,
      });
    } finally {
      setBusy(false);
    }
  };

  const goContactFromRecovery = () => {
    closeAuthModal();
    openContactView({ openEmailForm: true });
  };

  const modalTitle = (() => {
    if (step === 'signup_email') return isJa ? '新規登録' : 'Create Account';
    if (step === 'onboarding') return isJa ? 'アカウント初期設定' : 'Initial Profile Setup';
    if (step === 'merge_confirm') return isJa ? 'アカウント統合の確認' : 'Confirm Account Merge';
    if (step === 'pending_deletion') return isJa ? 'アカウントの復元' : 'Restore Account';
    if (step === 'recovery') return isJa ? 'アカウントの復元' : 'Account Recovery';
    return isJa ? 'ログイン' : 'Sign In';
  })();

  const oauthOnlyProviders = (lookup?.linkedProviders ?? []).filter(
    (p): p is Exclude<AuthProviderId, 'email'> => p !== 'email'
  );

  const onboardingIdBlocked =
    !userIdDraft.trim() ||
    (onboardingUser !== null &&
      userIdDraft.trim() !== onboardingUser.userId &&
      (!userIdCheck || !userIdCheck.valid || !userIdCheck.available));

  return (
    <AnimatePresence>
      {authModalOpen && (
        <motion.div
          key="account-auth-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-auth-title"
          data-testid="account-auth-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => {
            if (!oauthWaitingProvider) closeAuthModal();
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Header — top-right X only */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <h2 id="account-auth-title" className="text-sm sm:text-base font-bold text-[#F4F4F6]">
                {modalTitle}
              </h2>
              <button
                type="button"
                data-testid="account-auth-close"
                aria-label={isJa ? '閉じる' : 'Close'}
                onClick={() => {
                  handleCancelOAuth();
                  closeAuthModal();
                }}
                className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="px-6 py-6 space-y-5">
              {/* External OAuth Cancellable Waiting Banner */}
              {oauthWaitingProvider && (
                <div className="py-3 px-3.5 bg-white/[0.04] flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-[#D4D4D8]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5500]" />
                    <span>
                      {isJa
                        ? `${oauthWaitingProvider === 'google' ? 'Google' : 'Discord'} の認証を待機中...`
                        : `Waiting for ${oauthWaitingProvider === 'google' ? 'Google' : 'Discord'}...`}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="auth-oauth-cancel-btn"
                    onClick={handleCancelOAuth}
                    className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    {isJa ? 'キャンセル' : 'Cancel'}
                  </button>
                </div>
              )}

              {/* STEP 1: 1-FIELD LOGIN IDENTIFIER */}
              {step === 'login_identifier' && (
                <>
                  <form onSubmit={handleContinueIdentifier} className="space-y-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#D4D4D8]">
                        {isJa ? 'メールアドレス または ユーザーID' : 'Email or User ID'}
                      </span>
                      <input
                        type="text"
                        data-testid="auth-identifier-input"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          setError(null);
                        }}
                        className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none transition-colors"
                      />
                    </label>
                    <button
                      type="submit"
                      data-testid="auth-continue-btn"
                      disabled={busy || !identifier.trim()}
                      className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isJa ? '続行' : 'Continue'}
                    </button>
                  </form>

                  <div className="flex flex-col gap-2 text-xs">
                    <button
                      type="button"
                      data-testid="auth-switch-signup"
                      onClick={() => {
                        setError(null);
                        setStep('signup_email');
                      }}
                      className="text-left text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {isJa ? '新規登録' : 'Create an account'}
                    </button>
                    <button
                      type="button"
                      data-testid="auth-switch-recovery"
                      onClick={() => {
                        setError(null);
                        setStep('recovery');
                      }}
                      className="text-left text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {isJa
                        ? 'パスワード または ID / メールアドレスを忘れた場合'
                        : 'Forgot password, User ID, or email?'}
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-[#71717A]">
                    <span className="h-px flex-1 bg-white/[0.08]" />
                    <span>{isJa ? 'または' : 'or'}</span>
                    <span className="h-px flex-1 bg-white/[0.08]" />
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={Boolean(oauthWaitingProvider)}
                      data-testid="auth-provider-google"
                      onClick={() => void handleOAuthProvider('google')}
                      className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                    >
                      <GoogleIcon />
                      <span>{isJa ? 'Google で続行' : 'Continue with Google'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(oauthWaitingProvider)}
                      data-testid="auth-provider-discord"
                      onClick={() => void handleOAuthProvider('discord')}
                      className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                    >
                      <DiscordIcon />
                      <span>{isJa ? 'Discord で続行' : 'Continue with Discord'}</span>
                    </button>
                  </div>
                </>
              )}

              {/* BRANCH 1: OAUTH-ONLY ACCOUNT */}
              {step === 'login_oauth_only' && (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    {oauthOnlyProviders.length === 1
                      ? isJa
                        ? `このアカウントは ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'} で登録されています。このまま ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'} でログインしますか？`
                        : `This account is registered with ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'}. Continue with ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'}?`
                      : isJa
                        ? 'このアカウントは外部アカウント（Google / Discord）で登録されています。連携済みのアカウントからログインしてください。'
                        : 'This account is registered with external accounts (Google / Discord). Please sign in with a linked provider.'}
                  </p>

                  <div className="space-y-2">
                    {oauthOnlyProviders.includes('google') && (
                      <button
                        type="button"
                        disabled={Boolean(oauthWaitingProvider)}
                        onClick={() =>
                          void handleOAuthProvider('google', false, resolvedEmail || undefined)
                        }
                        className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                      >
                        <GoogleIcon />
                        <span>{isJa ? 'Google でログイン' : 'Sign in with Google'}</span>
                      </button>
                    )}
                    {oauthOnlyProviders.includes('discord') && (
                      <button
                        type="button"
                        disabled={Boolean(oauthWaitingProvider)}
                        onClick={() =>
                          void handleOAuthProvider('discord', false, resolvedEmail || undefined)
                        }
                        className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                      >
                        <DiscordIcon />
                        <span>{isJa ? 'Discord でログイン' : 'Sign in with Discord'}</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep('login_identifier');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{isJa ? '戻る' : 'Back'}</span>
                  </button>
                </div>
              )}

              {/* BRANCH 2: PASSWORD INPUT */}
              {step === 'login_password' && (
                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div className="text-xs text-[#8E8E96] truncate">{identifier}</div>
                  <PasswordInputField
                    label={isJa ? 'パスワード' : 'Password'}
                    value={password}
                    onChange={(next) => {
                      setPassword(next);
                      setError(null);
                    }}
                    autoComplete="current-password"
                    autoFocus
                    testId="auth-password-input"
                  />
                  <button
                    type="submit"
                    disabled={busy || !password}
                    className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {lookup?.twoFactorEnabled && !lookup?.isTrustedDevice
                      ? isJa
                        ? '次へ（2段階認証）'
                        : 'Next (2FA)'
                      : isJa
                        ? 'ログイン'
                        : 'Sign In'}
                  </button>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPassword('');
                        setError(null);
                        setStep('login_identifier');
                      }}
                      className="inline-flex items-center gap-1 text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{isJa ? '戻る' : 'Back'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setRecoveryTab('password');
                        setStep('recovery');
                      }}
                      className="text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                    >
                      {isJa ? 'パスワードを忘れた場合' : 'Forgot password?'}
                    </button>
                  </div>
                </form>
              )}

              {/* BRANCH 3A: 2FA + PASSWORDLESS CHOICE */}
              {step === 'login_2fa_choice' && (
                <div className="space-y-3">
                  <div className="text-xs text-[#8E8E96] truncate">{identifier}</div>
                  <button
                    type="button"
                    data-testid="auth-choice-password-2fa"
                    onClick={() => {
                      setError(null);
                      setStep('login_password');
                    }}
                    className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    {isJa ? 'パスワードでログイン' : 'Sign in with password'}
                  </button>
                  <button
                    type="button"
                    data-testid="auth-choice-email-code"
                    onClick={() => {
                      setError(null);
                      setCode('');
                      setCodeSent(false);
                      setDemoCode(null);
                      setUseBackupCode(false);
                      setBackupCodeInput('');
                      setStep('login_2fa_code');
                    }}
                    className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer"
                  >
                    {isJa ? '認証コードでログイン' : 'Sign in with code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep('login_identifier');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer pt-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{isJa ? '戻る' : 'Back'}</span>
                  </button>
                </div>
              )}

              {/* BRANCH 3B: EMAIL 6-DIGIT CODE OR EMERGENCY BACKUP CODE */}
              {step === 'login_2fa_code' && (
                <form onSubmit={handleLoginCodeVerify} className="space-y-4">
                  {!useBackupCode ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#A1A1AA] truncate">
                          {lookup?.maskedEmail || resolvedEmail}
                        </span>
                        <SendCodeButton
                          disabled={!resolvedEmail}
                          busy={busy}
                          sent={codeSent}
                          onClick={() => void handleSendLoginCode()}
                          testId="auth-2fa-send-code"
                        />
                      </div>

                      {demoCode && (
                        <div className="text-[11px] font-semibold tabular-nums text-[#FF5500]">
                          {demoCode}
                        </div>
                      )}

                      <div className="space-y-2">
                        <span className="block text-xs font-medium text-[#D4D4D8]">
                          {isJa ? '6桁の認証コード' : '6-Digit Verification Code'}
                        </span>
                        <OtpCodeInput
                          value={code}
                          onChange={(next) => {
                            setCode(next);
                            setError(null);
                          }}
                          autoFocus={codeSent}
                          testId="auth-2fa-otp"
                          ariaLabel={isJa ? '6桁の認証コード' : '6-Digit Verification Code'}
                        />
                      </div>
                    </>
                  ) : (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#D4D4D8]">
                        {isJa ? 'バックアップコード' : 'Backup Code'}
                      </span>
                      <input
                        type="text"
                        autoFocus
                        data-testid="auth-backup-code-input"
                        value={backupCodeInput}
                        onChange={(e) => {
                          setBackupCodeInput(e.target.value.toUpperCase());
                          setError(null);
                        }}
                        className="w-full bg-transparent border-b border-white/[0.18] focus:border-[#FF5500] py-2 text-sm font-semibold tabular-nums tracking-[0.14em] text-[#F4F4F6] focus:outline-none"
                      />
                    </label>
                  )}

                  {/* 30-day trusted device checkbox */}
                  <label className="flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      data-testid="auth-trust-device-checkbox"
                      checked={trustDevice}
                      onChange={(e) => setTrustDevice(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#FF5500] cursor-pointer"
                    />
                    <span>
                      {isJa ? 'この端末を30日間信頼する' : 'Trust this device for 30 days'}
                    </span>
                  </label>

                  {/* Switch between Email Code & Emergency Backup Code */}
                  <div>
                    <button
                      type="button"
                      data-testid="auth-toggle-backup-code"
                      onClick={() => {
                        setError(null);
                        setUseBackupCode((prev) => !prev);
                      }}
                      className="text-[11px] text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {useBackupCode
                        ? isJa
                          ? '認証コードを使用'
                          : 'Use verification code'
                        : isJa
                          ? 'バックアップコードを使用'
                          : 'Use backup code'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setUseBackupCode(false);
                        setStep('login_identifier');
                      }}
                      className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{isJa ? '戻る' : 'Back'}</span>
                    </button>
                    <button
                      type="submit"
                      data-testid="auth-2fa-submit"
                      disabled={
                        busy ||
                        (useBackupCode ? backupCodeInput.trim().length < 6 : code.length !== 6)
                      }
                      className="px-5 py-2 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isJa ? 'ログイン' : 'Sign In'}
                    </button>
                  </div>
                </form>
              )}

              {/* 7-DAY PENDING DELETION RESTORATION SCREEN */}
              {step === 'pending_deletion' && pendingDeletion && (
                <div className="space-y-5" data-testid="auth-pending-deletion-view">
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    {isJa
                      ? `削除予定のアカウントです（完全削除まで残り ${pendingDeletion.daysRemaining} 日）。削除をキャンセルしてアカウントを復元しますか？`
                      : `This account is scheduled for deletion (${pendingDeletion.daysRemaining} days remaining). Cancel deletion and restore your account?`}
                  </p>
                  <div className="flex items-center justify-end gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDeletion(null);
                        setStep('login_identifier');
                      }}
                      className="text-xs text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                    >
                      {isJa ? 'キャンセル' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      data-testid="auth-restore-account-btn"
                      disabled={busy}
                      onClick={() => void handleRestorePendingDeletion()}
                      className="px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer"
                    >
                      {isJa ? '復元してログイン' : 'Restore & Sign In'}
                    </button>
                  </div>
                </div>
              )}

              {/* SIGNUP WITH EMAIL */}
              {step === 'signup_email' && (
                <form onSubmit={handleSignupSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#D4D4D8]">
                        {isJa ? 'メールアドレス' : 'Email'}
                      </span>
                      <input
                        type="email"
                        data-testid="signup-email-input"
                        value={signupEmail}
                        onChange={(e) => {
                          setSignupEmail(e.target.value);
                          setSignupCodeSent(false);
                          setSignupDemoCode(null);
                          setError(null);
                        }}
                        className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none transition-colors"
                      />
                    </label>
                    <SendCodeButton
                      disabled={!SIMPLE_EMAIL_REGEX.test(signupEmail.trim())}
                      busy={busy}
                      sent={signupCodeSent}
                      onClick={() => void handleSendSignupCode()}
                      testId="signup-send-code"
                      className="w-full"
                    />
                  </div>

                  {signupDemoCode && (
                    <div className="text-[11px] font-semibold tabular-nums text-[#FF5500]">
                      {signupDemoCode}
                    </div>
                  )}

                  {signupCodeSent && (
                    <>
                      <div className="space-y-2">
                        <span className="block text-xs font-medium text-[#D4D4D8]">
                          {isJa ? '6桁の認証コード' : '6-Digit Code'}
                        </span>
                        <OtpCodeInput
                          value={signupCode}
                          onChange={(next) => {
                            setSignupCode(next);
                            setError(null);
                          }}
                          autoFocus
                          testId="signup-code-input"
                          ariaLabel={isJa ? '6桁の認証コード' : '6-Digit Code'}
                        />
                      </div>

                      <PasswordInputField
                        label={isJa ? 'パスワード（8文字以上）' : 'Password (8+ characters)'}
                        value={signupPassword}
                        onChange={(next) => {
                          setSignupPassword(next);
                          setError(null);
                        }}
                        autoComplete="new-password"
                        showStrength
                        testId="signup-password-input"
                      />

                      <button
                        type="submit"
                        data-testid="signup-submit-btn"
                        disabled={busy || signupCode.length !== 6 || signupPassword.length < 8}
                        className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isJa ? '次へ' : 'Next'}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setStep('login_identifier');
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{isJa ? 'ログインへ戻る' : 'Back to Sign In'}</span>
                  </button>
                </form>
              )}

              {/* COMMON INITIAL PROFILE SETUP (EMAIL & OAUTH) */}
              {step === 'onboarding' && onboardingUser && (
                <form
                  onSubmit={handleCompleteOnboarding}
                  className="space-y-4"
                  data-testid="auth-onboarding-form"
                >
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-[#D4D4D8]">
                      {isJa ? '表示名' : 'Display Name'}
                    </span>
                    <input
                      type="text"
                      maxLength={32}
                      data-testid="onboarding-display-name"
                      value={displayNameDraft}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#D4D4D8]">
                        {isJa
                          ? 'ユーザーID（3〜20文字 半角英数字・_・-）'
                          : 'User ID (3–20 alphanumeric, _ or -)'}
                      </span>
                      <input
                        type="text"
                        maxLength={20}
                        data-testid="onboarding-user-id"
                        value={userIdDraft}
                        onChange={(e) => setUserIdDraft(e.target.value)}
                        className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none"
                      />
                    </label>
                    {userIdCheck && (
                      <p
                        className={`text-[11px] ${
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
                              : isJa
                                ? 'すでに使用されています'
                                : 'Already taken'}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    data-testid="onboarding-complete-btn"
                    disabled={busy || onboardingIdBlocked}
                    className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isJa ? '完了' : 'Done'}
                  </button>
                </form>
              )}

              {/* SAME-EMAIL OAUTH MERGE CONFIRMATION */}
              {step === 'merge_confirm' && pendingMerge && (
                <div className="space-y-5" data-testid="auth-merge-confirm">
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    {isJa
                      ? `このアカウントはすでに同じメールアドレスが登録されています。${pendingMerge.provider === 'google' ? 'Google' : 'Discord'} ログインに統合しますか？`
                      : `An account with this email is already registered. Merge it into ${pendingMerge.provider === 'google' ? 'Google' : 'Discord'} sign-in?`}
                  </p>
                  <div className="flex items-center justify-end gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingMerge(null);
                        setStep('login_identifier');
                      }}
                      className="text-xs text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                    >
                      {isJa ? 'キャンセル' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleOAuthProvider(pendingMerge.provider, true, pendingMerge.email)
                      }
                      className="px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold cursor-pointer"
                    >
                      {isJa ? '統合してログイン' : 'Merge & Sign In'}
                    </button>
                  </div>
                </div>
              )}

              {/* RECOVERY: PASSWORD / USER ID / EMAIL */}
              {step === 'recovery' && (
                <div className="space-y-5" data-testid="auth-recovery-view">
                  <div className="flex items-center gap-5 border-b border-white/[0.08]">
                    {(
                      [
                        { id: 'password', label: isJa ? 'パスワード' : 'Password' },
                        { id: 'userId', label: isJa ? 'ユーザーID' : 'User ID' },
                        { id: 'email', label: isJa ? 'メールアドレス' : 'Email' },
                      ] as Array<{ id: RecoveryTab; label: string }>
                    ).map((tab) => {
                      const active = recoveryTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setRecoveryTab(tab.id);
                            setError(null);
                          }}
                          className={`relative pb-2 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'text-[#F4F4F6] font-semibold'
                              : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                          }`}
                        >
                          {tab.label}
                          {active && (
                            <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#FF5500]" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* TAB 1: PASSWORD RESET */}
                  {recoveryTab === 'password' && (
                    <div className="space-y-4">
                      {recPwDone ? (
                        <div className="space-y-3">
                          <p className="text-xs text-[#22C55E]">
                            {isJa ? 'パスワードを再設定しました。' : 'Your password has been reset.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setRecPwDone(false);
                              setStep('login_identifier');
                            }}
                            className="w-full py-2 bg-[#FF5500] text-[#09090B] text-xs font-bold cursor-pointer"
                          >
                            {isJa ? 'ログインへ' : 'Sign In'}
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5">
                          <label className="block space-y-1.5">
                            <span className="text-xs font-medium text-[#D4D4D8]">
                              {isJa ? 'メールアドレス または ユーザーID' : 'Email or User ID'}
                            </span>
                            <input
                              type="text"
                              value={recPwIdentifier}
                              onChange={(e) => {
                                setRecPwIdentifier(e.target.value);
                                setRecPwCodeSent(false);
                                setRecPwDemoCode(null);
                                setRecPwOAuthHint([]);
                                setError(null);
                              }}
                              className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none"
                            />
                          </label>

                          <SendCodeButton
                            disabled={!recPwIdentifier.trim()}
                            busy={busy}
                            sent={recPwCodeSent}
                            onClick={() => void handleSendRecPwCode()}
                            testId="recovery-pw-send-code"
                            className="w-full"
                          />

                          {recPwOAuthHint.length > 0 && (
                            <div className="space-y-2 pt-1">
                              <p className="text-xs text-[#D4D4D8]">
                                {isJa
                                  ? 'このアカウントは外部ログインで登録されています。連携済みの外部アカウントからログインしてください。'
                                  : 'This account uses external sign-in. Please sign in with your linked provider.'}
                              </p>
                              <div className="flex items-center gap-3">
                                {recPwOAuthHint.map((p) => (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => void handleOAuthProvider(p)}
                                    className="text-xs font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer"
                                  >
                                    {p === 'google' ? 'Google' : 'Discord'}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {recPwDemoCode && (
                            <div className="text-[11px] font-semibold tabular-nums text-[#FF5500]">
                              {recPwDemoCode}
                            </div>
                          )}

                          {recPwCodeSent && (
                            <>
                              <div className="space-y-2">
                                <span className="block text-xs font-medium text-[#D4D4D8]">
                                  {isJa ? '6桁の認証コード' : '6-Digit Code'}
                                </span>
                                <OtpCodeInput
                                  value={recPwCode}
                                  onChange={setRecPwCode}
                                  autoFocus
                                  testId="recovery-pw-otp"
                                  ariaLabel={isJa ? '6桁の認証コード' : '6-Digit Code'}
                                />
                              </div>
                              <PasswordInputField
                                label={
                                  isJa ? '新しいパスワード（8文字以上）' : 'New Password (8+ chars)'
                                }
                                value={recPwNew}
                                onChange={setRecPwNew}
                                autoComplete="new-password"
                                showStrength
                                testId="recovery-pw-new-input"
                              />
                              <button
                                type="submit"
                                disabled={busy || recPwCode.length !== 6 || recPwNew.length < 8}
                                className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                              >
                                {isJa ? 'パスワードを再設定' : 'Reset Password'}
                              </button>
                            </>
                          )}
                        </form>
                      )}
                    </div>
                  )}

                  {/* TAB 2: USER ID RECOVERY */}
                  {recoveryTab === 'userId' && (
                    <form onSubmit={handleRecoverUserIdSubmit} className="space-y-3.5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#D4D4D8]">
                          {isJa ? 'メールアドレス' : 'Email'}
                        </span>
                        <input
                          type="email"
                          value={recIdEmail}
                          onChange={(e) => {
                            setRecIdEmail(e.target.value);
                            setRecIdCodeSent(false);
                            setRecIdDemoCode(null);
                            setRecoveredUserId(null);
                            setError(null);
                          }}
                          className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none"
                        />
                      </label>

                      <SendCodeButton
                        disabled={!SIMPLE_EMAIL_REGEX.test(recIdEmail.trim())}
                        busy={busy}
                        sent={recIdCodeSent}
                        onClick={() => void handleSendRecIdCode()}
                        testId="recovery-id-send-code"
                        className="w-full"
                      />

                      {recIdDemoCode && (
                        <div className="text-[11px] font-semibold tabular-nums text-[#FF5500]">
                          {recIdDemoCode}
                        </div>
                      )}

                      {recIdCodeSent && (
                        <>
                          <div className="space-y-2">
                            <span className="block text-xs font-medium text-[#D4D4D8]">
                              {isJa ? '6桁の認証コード' : '6-Digit Code'}
                            </span>
                            <OtpCodeInput
                              value={recIdCode}
                              onChange={setRecIdCode}
                              autoFocus
                              testId="recovery-id-otp"
                              ariaLabel={isJa ? '6桁の認証コード' : '6-Digit Code'}
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={busy || recIdCode.length !== 6}
                            className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                          >
                            {isJa ? 'ユーザーIDを確認' : 'Show User ID'}
                          </button>
                        </>
                      )}

                      {recoveredUserId && (
                        <div className="py-2.5 px-3 bg-white/[0.04] text-xs text-[#F4F4F6] flex items-center justify-between">
                          <span className="text-[#A1A1AA]">
                            {isJa ? '現在のユーザーID' : 'User ID'}
                          </span>
                          <span className="font-semibold">@{recoveredUserId}</span>
                        </div>
                      )}
                    </form>
                  )}

                  {/* TAB 3: EMAIL HINT BY USER ID */}
                  {recoveryTab === 'email' && (
                    <form onSubmit={handleLookupEmailHint} className="space-y-3.5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#D4D4D8]">
                          {isJa ? 'ユーザーID' : 'User ID'}
                        </span>
                        <input
                          type="text"
                          value={recEmailUserId}
                          onChange={(e) => {
                            setRecEmailUserId(e.target.value);
                            setEmailHintResult(null);
                            setError(null);
                          }}
                          className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busy || !recEmailUserId.trim()}
                        className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isJa ? 'ヒントを確認' : 'Check Hint'}
                      </button>

                      {emailHintResult && (
                        <div className="py-2.5 px-3 bg-white/[0.04] space-y-1.5 text-xs">
                          {emailHintResult.maskedEmail && (
                            <div className="text-[#F4F4F6] font-semibold">
                              {emailHintResult.maskedEmail}
                            </div>
                          )}
                          {emailHintResult.oauthProviders &&
                            emailHintResult.oauthProviders.length > 0 && (
                              <div className="text-[#A1A1AA]">
                                {isJa
                                  ? `連携中の外部ログイン: ${emailHintResult.oauthProviders
                                      .map((p) => (p === 'google' ? 'Google' : 'Discord'))
                                      .join(' / ')}`
                                  : `Linked sign-in: ${emailHintResult.oauthProviders
                                      .map((p) => (p === 'google' ? 'Google' : 'Discord'))
                                      .join(' / ')}`}
                              </div>
                            )}
                        </div>
                      )}
                    </form>
                  )}

                  {/* Footer of Recovery: Back + Contact Link */}
                  <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setStep('login_identifier');
                      }}
                      className="inline-flex items-center gap-1 text-[#8E8E96] hover:text-[#F4F4F6] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{isJa ? '戻る' : 'Back'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="recovery-contact-link"
                      onClick={goContactFromRecovery}
                      className="text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                    >
                      {isJa ? '解決しない場合はお問い合わせへ' : 'Still need help? Contact us'}
                    </button>
                  </div>
                </div>
              )}

              {error && <p className="text-xs text-[#EF4444]">{error}</p>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
