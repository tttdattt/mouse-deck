import React, { useCallback, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { accountTicketApi } from '../services/accountTicketApi';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';

export interface WebDiscordVerifyPageProps {
  onBackToHome: () => void;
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

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

const DiscordMarkIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
);

function mapDiscordVerifyError(rawCode: string, isJa: boolean): string {
  const code = rawCode.trim().toLowerCase();
  switch (code) {
    case 'discord_already_linked':
    case 'already_linked':
      return isJa
        ? 'この Discord アカウントはすでに別の MOUSE\u00A0DECK アカウントに連携されています。'
        : 'This Discord account is already linked to another MOUSE\u00A0DECK account.';
    case 'invalid_token':
    case 'expired_token':
    case 'token_expired':
      return isJa
        ? '認証リンクの有効期限が切れています。Discord からもう一度開いてください。'
        : 'This verification link has expired. Please open a new link from Discord.';
    case 'access_denied':
    case 'cancelled':
      return isJa
        ? 'Discord 認証がキャンセルされました。'
        : 'Discord authorization was cancelled.';
    case 'not_in_guild':
    case 'guild_member_not_found':
      return isJa
        ? '公式 Discord サーバーへの参加が確認できませんでした。'
        : 'Could not confirm membership in the official Discord server.';
    case 'rate_limited':
      return isJa
        ? 'リクエストが集中しています。しばらく待ってから再度お試しください。'
        : 'Too many requests. Please wait a moment and try again.';
    default:
      return isJa
        ? 'Discord との連携に失敗しました。もう一度お試しください。'
        : 'Could not link your Discord account. Please try again.';
  }
}

export const WebDiscordVerifyPage: React.FC<WebDiscordVerifyPageProps> = ({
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
  const { user, openAuthModal, logout } = useAccount();

  const initialQuery = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        verifyToken: null as string | null,
        verified: false,
        roles: [] as string[],
        errorCode: null as string | null,
      };
    }
    const params = new URLSearchParams(window.location.search);
    const verifyToken =
      params.get('verify_token')?.trim() || params.get('token')?.trim() || null;
    const verified = params.get('discord_verified') === '1';
    const rawRoles = params.get('roles') ?? '';
    const roles = rawRoles
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const errorCode = params.get('discord_error')?.trim() || null;
    return { verifyToken, verified, roles, errorCode };
  }, []);

  const [dismissedError, setDismissedError] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);

  const activeErrorCode = dismissedError ? null : initialQuery.errorCode;

  const viewState: 'completed' | 'error' | 'logged_in' | 'logged_out' = initialQuery.verified
    ? 'completed'
    : activeErrorCode
      ? 'error'
      : user
        ? 'logged_in'
        : 'logged_out';

  const handleStartDiscordLink = useCallback(
    (mode: 'discord_verify' | 'link') => {
      if (redirecting) return;
      setRedirecting(true);
      accountTicketApi.startDiscordVerifyOAuth({
        mode,
        lang,
        verifyToken: initialQuery.verifyToken,
      });
    },
    [redirecting, lang, initialQuery.verifyToken]
  );

  const handleSwitchAccount = useCallback(async () => {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    try {
      await logout();
      openAuthModal('login');
    } finally {
      setSwitchingAccount(false);
    }
  }, [switchingAccount, logout, openAuthModal]);

  const handleRetryFromError = useCallback(() => {
    setDismissedError(true);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.delete('discord_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const prefix = isJa ? '/jp' : '/en';

  return (
    <div
      data-testid="web-discord-verify-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="discord-verify"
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

      <main className="flex-1 w-full px-5 sm:px-8 py-16 flex items-center justify-center">
        <div
          data-testid="discord-verify-card"
          className="w-full max-w-[420px] bg-[#141417] border border-white/[0.08] p-8 sm:p-10 text-center"
        >
          {/* Brand × Discord Lockup */}
          <div className="flex items-center justify-center gap-4 mb-7">
            <img
              src="/brand/mouse-deck-symbol.svg"
              alt="MOUSE DECK"
              draggable={false}
              className="h-9 w-auto select-none"
            />
            <X className="w-4 h-4 text-[#52525B] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <DiscordMarkIcon className="w-9 h-9 text-[#5865F2] shrink-0" />
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {viewState === 'completed' ? (
              <motion.div
                key="discord-verify-completed"
                data-testid="discord-verify-state-completed"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="space-y-6"
              >
                <div className="flex flex-col items-center gap-3">
                  <CheckCircle2
                    className="w-10 h-10 text-[#22C55E]"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <h1 className="text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                    {isJa ? '連携が完了しました' : 'Discord Linked'}
                  </h1>
                </div>

                {initialQuery.roles.length > 0 && (
                  <div
                    data-testid="discord-verify-roles"
                    className="flex flex-wrap items-center justify-center gap-2"
                  >
                    {initialQuery.roles.map((role) => (
                      <span
                        key={role}
                        className="px-2.5 py-1 bg-[#FF5500]/12 text-[#FF5500] text-[11px] font-semibold tracking-[0.06em] uppercase whitespace-nowrap"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs text-[#A1A1AA]">
                  {isJa ? 'このまま Discord に戻れます' : 'You can return to Discord now.'}
                </p>

                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="discord-verify-home-link"
                    onClick={onBackToHome}
                    className="text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                  >
                    {isJa ? 'ホームへ戻る' : 'Back to Home'}
                  </button>
                </div>
              </motion.div>
            ) : viewState === 'error' ? (
              <motion.div
                key="discord-verify-error"
                data-testid="discord-verify-state-error"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="space-y-6"
              >
                <div className="flex flex-col items-center gap-3">
                  <AlertCircle
                    className="w-9 h-9 text-[#EF4444]"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <h1 className="text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                    {isJa ? 'Discord アカウント連携' : 'Link Discord Account'}
                  </h1>
                  <p className="text-xs text-[#F87171] leading-relaxed">
                    {mapDiscordVerifyError(activeErrorCode ?? '', isJa)}
                  </p>
                </div>

                <div className="space-y-4">
                  <button
                    type="button"
                    data-testid="discord-verify-retry-btn"
                    onClick={handleRetryFromError}
                    className="w-full h-11 px-5 rounded-none bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                  >
                    {isJa ? 'もう一度試す' : 'Try Again'}
                  </button>

                  {onOpenContact && (
                    <div>
                      <button
                        type="button"
                        data-testid="discord-verify-contact-link"
                        onClick={onOpenContact}
                        className="text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                      >
                        {isJa ? 'お問い合わせ' : 'Contact Support'}
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            ) : viewState === 'logged_in' && user ? (
              <motion.div
                key="discord-verify-logged-in"
                data-testid="discord-verify-state-logged-in"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="space-y-6"
              >
                <div className="space-y-3">
                  <h1 className="text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                    {isJa ? 'Discord アカウント連携' : 'Link Discord Account'}
                  </h1>

                  <div className="pt-1 space-y-0.5" data-testid="discord-verify-current-account">
                    <div className="text-sm font-semibold text-[#F4F4F6] truncate">
                      {user.displayName?.trim() || `@${user.userId}`}
                    </div>
                    {user.displayName?.trim() && (
                      <div className="text-xs text-[#8E8E96] font-mono truncate">
                        @{user.userId}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <button
                    type="button"
                    disabled={redirecting || switchingAccount}
                    data-testid="discord-verify-link-btn"
                    onClick={() => handleStartDiscordLink('link')}
                    className="w-full h-11 px-5 rounded-none bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-60 text-[#09090B] text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
                  >
                    {redirecting ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <DiscordMarkIcon className="w-4 h-4 shrink-0" />
                    )}
                    <span>{isJa ? 'Discord と連携' : 'Link with Discord'}</span>
                  </button>

                  <div>
                    <button
                      type="button"
                      disabled={redirecting || switchingAccount}
                      data-testid="discord-verify-switch-account-btn"
                      onClick={() => void handleSwitchAccount()}
                      className="text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-50 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      {isJa ? '別のアカウントに切り替える' : 'Switch to another account'}
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="discord-verify-logged-out"
                data-testid="discord-verify-state-logged-out"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                className="space-y-6"
              >
                <h1 className="text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                  {isJa ? 'Discord アカウント連携' : 'Link Discord Account'}
                </h1>

                <div className="space-y-4">
                  <button
                    type="button"
                    disabled={redirecting}
                    data-testid="discord-verify-primary-btn"
                    onClick={() => handleStartDiscordLink('discord_verify')}
                    className="w-full h-11 px-5 rounded-none bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-60 text-[#09090B] text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none"
                  >
                    {redirecting ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <DiscordMarkIcon className="w-4 h-4 shrink-0" />
                    )}
                    <span>{isJa ? 'Discord と連携' : 'Link with Discord'}</span>
                  </button>

                  <div>
                    <button
                      type="button"
                      disabled={redirecting}
                      data-testid="discord-verify-login-existing-btn"
                      onClick={() => openAuthModal('login')}
                      className="text-xs font-medium text-[#8E8E96] hover:text-[#F4F4F6] disabled:opacity-50 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                    >
                      {isJa
                        ? '既存のアカウントにログインして連携する'
                        : 'Sign in to an existing account to link'}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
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
