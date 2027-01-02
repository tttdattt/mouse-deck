import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { accountTicketApi, SIMPLE_EMAIL_REGEX } from '../services/accountTicketApi';
import {
  AccountAuthInitialMode,
  AccountUser,
  AuthProviderId,
  LoginIdentifierLookupResult,
  RecoveryTab,
  UserIdCheckResult,
} from '../types/accountTicket';
import { SendCodeButton } from './SendCodeButton';
import { OtpCodeInput } from './OtpCodeInput';
import { PasswordInputField } from './PasswordInputField';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';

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

export interface WebLoginPageProps {
  mode?: 'web' | 'app';
  initialMode?: AccountAuthInitialMode;
  onComplete?: () => void;
  onBack?: () => void;
  onBackToHome?: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenAbout?: () => void;
  onOpenCommunity?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
}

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

function mapInitialStep(initialMode: AccountAuthInitialMode): AuthStep {
  if (initialMode === 'signup') return 'signup_email';
  if (initialMode === 'recovery') return 'recovery';
  return 'login_identifier';
}

export const WebLoginPage: React.FC<WebLoginPageProps> = ({
  mode = 'web',
  initialMode = 'login',
  onComplete,
  onBack,
  onBackToHome,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onEnterDemo,
  onOpenAbout,
  onOpenCommunity,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
}) => {
  const { lang, t } = useI18n();
  const isJa = lang === 'ja';
  const isAppMode = mode === 'app';
  const {
    user,
    closeAuthModal,
    setAuthenticatedUser,
    signInWithProvider,
    openAccountSettings,
    openContactView,
  } = useAccount();

  const [step, setStep] = useState<AuthStep>(() => mapInitialStep(initialMode));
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

  const finishAuthFlow = () => {
    oauthAbortRef.current?.abort();
    oauthAbortRef.current = null;
    setOauthWaitingProvider(null);
    if (onComplete) {
      onComplete();
    } else {
      closeAuthModal();
    }
  };

  const formatLockoutError = (mins?: number) => {
    const m = mins && mins > 0 ? mins : 15;
    return isJa
      ? `ログインが一時ロックされています（残り ${m} 分）`
      : `Sign-in temporarily locked (${m} min left)`;
  };

  useEffect(() => {
    setStep(mapInitialStep(initialMode));
    setError(null);
  }, [initialMode]);

  useEffect(() => {
    return () => {
      oauthAbortRef.current?.abort();
      oauthAbortRef.current = null;
    };
  }, []);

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
        finishAuthFlow();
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

      if (!res.hasEmailLinked) {
        setStep('login_oauth_only');
        return;
      }

      if (!res.twoFactorEnabled) {
        setStep('login_password');
        return;
      }

      if (!res.hasPassword) {
        setUseBackupCode(false);
        setStep('login_2fa_code');
        return;
      }
      if (res.passwordlessLoginEnabled && !res.isTrustedDevice) {
        setStep('login_2fa_choice');
        return;
      }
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
        finishAuthFlow();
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
      finishAuthFlow();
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
      finishAuthFlow();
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
      finishAuthFlow();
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
    handleCancelOAuth();
    openContactView({ openEmailForm: true });
  };

  const pageTitle = (() => {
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

  const showAlreadySignedInState =
    Boolean(user) &&
    step !== 'onboarding' &&
    step !== 'pending_deletion' &&
    !onboardingUser &&
    step !== 'recovery';

  const authContent = showAlreadySignedInState && user ? (
    <div className="w-full max-w-[400px] mx-auto space-y-6" data-testid="web-login-already-signed-in">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
          {isJa ? 'ログイン済みです' : 'Signed In'}
        </h1>
        <p className="text-sm text-[#A1A1AA] truncate">
          {user.displayName?.trim() ? `${user.displayName} (@${user.userId})` : `@${user.userId}`}
        </p>
      </div>
      <div className="flex items-center gap-4 pt-1">
        <button
          type="button"
          onClick={() => openAccountSettings('account')}
          className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
        >
          {isJa ? 'アカウント設定へ' : 'Account Settings'}
        </button>
        <button
          type="button"
          onClick={() => (onBack ? onBack() : onBackToHome?.())}
          className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
        >
          {isJa ? '戻る' : 'Back'}
        </button>
      </div>
    </div>
  ) : (
    <div className="w-full max-w-[400px] mx-auto space-y-7" data-testid="web-login-form-container">
      <h1
        id="account-auth-title"
        className="text-2xl sm:text-[26px] font-bold tracking-[-0.025em] text-[#F4F4F6]"
      >
        {pageTitle}
      </h1>

      {/* External OAuth Cancellable Waiting Banner */}
      <AnimatePresence initial={false}>
        {oauthWaitingProvider && (
          <motion.div
            key="oauth-waiting-banner"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            className="py-3 px-3.5 bg-white/[0.04] flex items-center justify-between gap-3 text-xs"
          >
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
              className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {isJa ? 'キャンセル' : 'Cancel'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait" initial={false}>
        {/* STEP 1: 1-FIELD LOGIN IDENTIFIER */}
        {step === 'login_identifier' && (
          <motion.div
            key="step-login-identifier"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-6"
          >
            <form onSubmit={handleContinueIdentifier} className="space-y-5">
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
                  className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2.5 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
                />
              </label>

              <button
                type="submit"
                data-testid="auth-continue-btn"
                disabled={busy || !identifier.trim()}
                className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
              >
                {isJa ? '続行' : 'Continue'}
              </button>
            </form>

            <div>
              <button
                type="button"
                data-testid="auth-switch-recovery"
                onClick={() => {
                  setError(null);
                  setStep('recovery');
                }}
                className="text-left text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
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

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={Boolean(oauthWaitingProvider)}
                data-testid="auth-provider-google"
                onClick={() => void handleOAuthProvider('google')}
                className="w-full py-3 px-4 bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100 text-xs font-medium text-[#F4F4F6] transition-[background-color,transform] duration-150 cursor-pointer flex items-center justify-center gap-2.5 focus-visible:outline-none"
              >
                <GoogleIcon />
                <span>{isJa ? 'Google で続行' : 'Continue with Google'}</span>
              </button>

              <button
                type="button"
                disabled={Boolean(oauthWaitingProvider)}
                data-testid="auth-provider-discord"
                onClick={() => void handleOAuthProvider('discord')}
                className="w-full py-3 px-4 bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100 text-xs font-medium text-[#F4F4F6] transition-[background-color,transform] duration-150 cursor-pointer flex items-center justify-center gap-2.5 focus-visible:outline-none"
              >
                <DiscordIcon />
                <span>{isJa ? 'Discord で続行' : 'Continue with Discord'}</span>
              </button>
            </div>

            <div className="pt-2 text-center">
              <button
                type="button"
                data-testid="auth-switch-signup"
                onClick={() => {
                  setError(null);
                  setStep('signup_email');
                }}
                className="text-xs font-medium text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {isJa ? '新規登録' : 'Create an account'}
              </button>
            </div>
          </motion.div>
        )}

        {/* BRANCH 1: OAUTH-ONLY ACCOUNT */}
        {step === 'login_oauth_only' && (
          <motion.div
            key="step-login-oauth-only"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-5"
          >
            <p className="text-xs leading-relaxed text-[#D4D4D8]">
              {oauthOnlyProviders.length === 1
                ? isJa
                  ? `このアカウントは ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'} で登録されています。このまま ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'} でログインしますか？`
                  : `This account is registered with ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'}. Continue with ${oauthOnlyProviders[0] === 'google' ? 'Google' : 'Discord'}?`
                : isJa
                  ? 'このアカウントは外部アカウント（Google / Discord）で登録されています。連携済みのアカウントからログインしてください。'
                  : 'This account is registered with external accounts (Google / Discord). Please sign in with a linked provider.'}
            </p>

            <div className="space-y-2.5">
              {oauthOnlyProviders.includes('google') && (
                <button
                  type="button"
                  disabled={Boolean(oauthWaitingProvider)}
                  onClick={() =>
                    void handleOAuthProvider('google', false, resolvedEmail || undefined)
                  }
                  className="w-full py-3 px-4 bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.97] text-xs font-medium text-[#F4F4F6] transition-[background-color,transform] duration-150 cursor-pointer flex items-center justify-center gap-2.5 focus-visible:outline-none"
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
                  className="w-full py-3 px-4 bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.97] text-xs font-medium text-[#F4F4F6] transition-[background-color,transform] duration-150 cursor-pointer flex items-center justify-center gap-2.5 focus-visible:outline-none"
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
              className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isJa ? '戻る' : 'Back'}</span>
            </button>
          </motion.div>
        )}

        {/* BRANCH 2: PASSWORD INPUT */}
        {step === 'login_password' && (
          <motion.form
            key="step-login-password"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onSubmit={handlePasswordLogin}
            className="space-y-5"
          >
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
              className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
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
                className="inline-flex items-center gap-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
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
                className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {isJa ? 'パスワードを忘れた場合' : 'Forgot password?'}
              </button>
            </div>
          </motion.form>
        )}

        {/* BRANCH 3A: 2FA + PASSWORDLESS CHOICE */}
        {step === 'login_2fa_choice' && (
          <motion.div
            key="step-login-2fa-choice"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-3.5"
          >
            <div className="text-xs text-[#8E8E96] truncate">{identifier}</div>
            <button
              type="button"
              data-testid="auth-choice-password-2fa"
              onClick={() => {
                setError(null);
                setStep('login_password');
              }}
              className="w-full py-3 px-4 bg-white/[0.05] hover:bg-white/[0.09] active:scale-[0.97] text-xs font-medium text-[#F4F4F6] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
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
              className="w-full py-3 px-4 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
            >
              {isJa ? '認証コードでログイン' : 'Sign in with code'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('login_identifier');
              }}
              className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer pt-1 focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isJa ? '戻る' : 'Back'}</span>
            </button>
          </motion.div>
        )}

        {/* BRANCH 3B: EMAIL 6-DIGIT CODE OR EMERGENCY BACKUP CODE */}
        {step === 'login_2fa_code' && (
          <motion.form
            key="step-login-2fa-code"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onSubmit={handleLoginCodeVerify}
            className="space-y-5"
          >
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
                  className="w-full bg-transparent border-b border-white/[0.18] focus:border-[#FF5500] py-2 text-sm font-semibold tabular-nums tracking-[0.14em] text-[#F4F4F6] focus:outline-none focus-visible:outline-none"
                />
              </label>
            )}

            <label className="flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="auth-trust-device-checkbox"
                checked={trustDevice}
                onChange={(e) => setTrustDevice(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#FF5500] cursor-pointer focus-visible:outline-none"
              />
              <span>
                {isJa ? 'この端末を30日間信頼する' : 'Trust this device for 30 days'}
              </span>
            </label>

            <div>
              <button
                type="button"
                data-testid="auth-toggle-backup-code"
                onClick={() => {
                  setError(null);
                  setUseBackupCode((prev) => !prev);
                }}
                className="text-[11px] text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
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
                className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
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
                className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
              >
                {isJa ? 'ログイン' : 'Sign In'}
              </button>
            </div>
          </motion.form>
        )}

        {/* 7-DAY PENDING DELETION RESTORATION SCREEN */}
        {step === 'pending_deletion' && pendingDeletion && (
          <motion.div
            key="step-pending-deletion"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-6"
            data-testid="auth-pending-deletion-view"
          >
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
                className="text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="auth-restore-account-btn"
                disabled={busy}
                onClick={() => void handleRestorePendingDeletion()}
                className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
              >
                {isJa ? '復元してログイン' : 'Restore & Sign In'}
              </button>
            </div>
          </motion.div>
        )}

        {/* SIGNUP WITH EMAIL */}
        {step === 'signup_email' && (
          <motion.form
            key="step-signup-email"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onSubmit={handleSignupSubmit}
            className="space-y-5"
          >
            <div className="space-y-3">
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
                  className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2.5 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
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
                  className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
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
              className="inline-flex items-center gap-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isJa ? 'ログインへ戻る' : 'Back to Sign In'}</span>
            </button>
          </motion.form>
        )}

        {/* COMMON INITIAL PROFILE SETUP (EMAIL & OAUTH) */}
        {step === 'onboarding' && onboardingUser && (
          <motion.form
            key="step-onboarding"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onSubmit={handleCompleteOnboarding}
            className="space-y-5"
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
                className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2.5 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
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
                  className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2.5 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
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
              className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
            >
              {isJa ? '完了' : 'Done'}
            </button>
          </motion.form>
        )}

        {/* SAME-EMAIL OAUTH MERGE CONFIRMATION */}
        {step === 'merge_confirm' && pendingMerge && (
          <motion.div
            key="step-merge-confirm"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-6"
            data-testid="auth-merge-confirm"
          >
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
                className="text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleOAuthProvider(pendingMerge.provider, true, pendingMerge.email)
                }
                className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
              >
                {isJa ? '統合してログイン' : 'Merge & Sign In'}
              </button>
            </div>
          </motion.div>
        )}

        {/* RECOVERY: PASSWORD / USER ID / EMAIL */}
        {step === 'recovery' && (
          <motion.div
            key="step-recovery"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="space-y-5"
            data-testid="auth-recovery-view"
          >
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
                    className={`relative pb-2.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none ${
                      active
                        ? 'text-[#F4F4F6] font-semibold'
                        : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <motion.span
                        layoutId="login-recovery-tab-underline"
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#FF5500]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: PASSWORD RESET */}
            {recoveryTab === 'password' && (
              <div className="space-y-4">
                {recPwDone ? (
                  <div className="space-y-4">
                    <p className="text-xs text-[#22C55E]">
                      {isJa ? 'パスワードを再設定しました。' : 'Your password has been reset.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRecPwDone(false);
                        setStep('login_identifier');
                      }}
                      className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                    >
                      {isJa ? 'ログインへ' : 'Sign In'}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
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
                        className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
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
                              className="text-xs font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer focus-visible:outline-none"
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
                          className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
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
              <form onSubmit={handleRecoverUserIdSubmit} className="space-y-4">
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
                    className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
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
                      className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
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
              <form onSubmit={handleLookupEmailHint} className="space-y-4">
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
                    className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] focus:outline-none focus-visible:outline-none transition-colors"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy || !recEmailUserId.trim()}
                  className="w-full py-3 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:bg-white/[0.08] disabled:text-[#52525B] disabled:active:scale-100 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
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

            <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('login_identifier');
                }}
                className="inline-flex items-center gap-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{isJa ? '戻る' : 'Back'}</span>
              </button>
              <button
                type="button"
                data-testid="recovery-contact-link"
                onClick={goContactFromRecovery}
                className="text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {isJa ? '解決しない場合はお問い合わせへ' : 'Still need help? Contact us'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && <p className="text-xs text-[#EF4444]">{error}</p>}
    </div>
  );

  if (isAppMode) {
    return (
      <div
        data-testid="app-login-page"
        className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
      >
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
          <div className="w-full px-5 sm:px-8 lg:px-10 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              data-testid="app-login-back-btn"
              onClick={() => {
                handleCancelOAuth();
                if (onBack) {
                  onBack();
                } else {
                  closeAuthModal();
                }
              }}
              className="inline-flex items-center gap-2 py-1 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.97] transition-[color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{isJa ? '戻る' : 'Back'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full px-5 sm:px-8 py-12 sm:py-16 flex items-center justify-center">
          {authContent}
        </main>
      </div>
    );
  }

  const prefix = isJa ? '/jp' : '/en';

  return (
    <div
      data-testid="web-login-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="login"
        onBackToHome={onBackToHome}
        onOpenDevices={onOpenDevices}
        onOpenFinder={onOpenFinder}
        onOpenCompare={onOpenCompare}
        onOpenGuide={onOpenGuide}
        onEnterDemo={onEnterDemo}
        onOpenAbout={onOpenAbout}
        onSelectLang={onSelectLang}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
      />

      <main className="flex-1 w-full px-5 sm:px-8 py-14 sm:py-20 flex items-center justify-center">
        {authContent}
      </main>

      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <PresenceIndicator
            onlineCount={onlineCount}
            offlineCount={offlineCount}
            align="left"
            placement="top"
            testId="web-footer-presence"
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#8E8E96]">
            {onOpenContact && (
              <a
                href={`${prefix}/contact`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenContact();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerContact}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
            {onOpenCommunity && (
              <a
                href={`${prefix}/community`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenCommunity();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerDiscord}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
            {onOpenTerms && (
              <a
                href={`${prefix}/terms`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenTerms();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerTerms}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
            {onOpenPrivacy && (
              <a
                href={`${prefix}/privacy`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPrivacy();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerPrivacy}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
