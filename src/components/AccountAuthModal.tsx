import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Mail, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { accountTicketApi } from '../services/accountTicketApi';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const AccountAuthModal: React.FC = () => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const { authModalOpen, closeAuthModal, setAuthenticatedUser, signInWithProvider } = useAccount();

  const [step, setStep] = useState<'choose' | 'verify'>('choose');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [demoHintCode, setDemoHintCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!authModalOpen) {
      setStep('choose');
      setEmail('');
      setCode('');
      setDemoHintCode(null);
      setError(null);
      setBusy(false);
    }
  }, [authModalOpen]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen, closeAuthModal]);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.sendEmailCode(email);
      if (!res.ok) {
        setError(isJa ? '正しいメールアドレスを入力してください。' : 'Please enter a valid email address.');
        return;
      }
      setDemoHintCode(res.demoCode ?? null);
      setStep('verify');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await accountTicketApi.verifyEmailCode(email, code);
      if (!res.user) {
        setError(
          isJa
            ? '認証コードが正しくないか、有効期限が切れています。'
            : 'Invalid or expired verification code.'
        );
        return;
      }
      await setAuthenticatedUser(res.user);
      closeAuthModal();
    } finally {
      setBusy(false);
    }
  };

  const handleProvider = async (provider: 'google' | 'discord') => {
    setError(null);
    setBusy(true);
    try {
      await signInWithProvider(provider);
      closeAuthModal();
    } finally {
      setBusy(false);
    }
  };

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
          onClick={closeAuthModal}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
          >
            {/* Header — top-right X only */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <h2 id="account-auth-title" className="text-sm sm:text-base font-bold text-[#F4F4F6]">
                {isJa ? 'MOUSE DECK アカウント' : 'MOUSE DECK Account'}
              </h2>
              <button
                type="button"
                data-testid="account-auth-close"
                aria-label={isJa ? '閉じる' : 'Close'}
                onClick={closeAuthModal}
                className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="px-6 py-6 space-y-6">
              <p className="text-xs leading-relaxed text-[#A1A1AA]">
                {isJa
                  ? 'Web・アプリ共通のアカウントでログインすると、サポートチケットの作成・履歴管理や個別通知の受け取りができます。'
                  : 'Sign in with a shared Web & App account to manage support tickets and receive personal updates.'}
              </p>

              {step === 'choose' ? (
                <>
                  {/* Email 6-digit code */}
                  <form onSubmit={handleSendCode} className="space-y-3">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#D4D4D8]">
                        {isJa ? 'メールアドレスで続行' : 'Continue with Email'}
                      </span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] placeholder-[#52525B] focus:outline-none transition-colors"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busy || !email.trim()}
                      className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-50 text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      <Mail className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>{isJa ? '6桁の認証コードを送信' : 'Send 6-Digit Code'}</span>
                    </button>
                  </form>

                  <div className="flex items-center gap-3 text-[11px] text-[#71717A]">
                    <span className="h-px flex-1 bg-white/[0.08]" />
                    <span>{isJa ? 'または外部アカウントで続行' : 'or continue with'}</span>
                    <span className="h-px flex-1 bg-white/[0.08]" />
                  </div>

                  {/* 2 OAuth Providers: Google, Discord (NO Apple, NO GitHub) */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="auth-provider-google"
                      onClick={() => void handleProvider('google')}
                      className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#EA4335"
                          d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                        />
                      </svg>
                      <span>{isJa ? 'Google で続行' : 'Continue with Google'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      data-testid="auth-provider-discord"
                      onClick={() => void handleProvider('discord')}
                      className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                    >
                      <svg className="w-4 h-4 shrink-0 fill-[#5865F2]" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M20.3 4.4A19.7 19.7 0 0 0 15.4 3c-.2.4-.4.9-.6 1.3a18.2 18.2 0 0 0-5.6 0C9 3.9 8.8 3.4 8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 .1 13.5.3 17.9a19.9 19.9 0 0 0 6 3c.5-.6.9-1.3 1.3-2-.7-.3-1.4-.6-2-1 .2-.1.3-.3.5-.4 3.9 1.8 8.2 1.8 12.1 0 .2.1.3.3.5.4-.6.4-1.3.7-2 1 .4.7.8 1.4 1.3 2a19.9 19.9 0 0 0 6-3c.4-5.1-.7-9.6-3.7-13.5zM8.5 15.2c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4z" />
                      </svg>
                      <span>{isJa ? 'Discord で続行' : 'Continue with Discord'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <form onSubmit={handleVerifyCode} className="space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#D4D4D8]">
                      {isJa
                        ? `${email} 宛てに 6 桁の認証コードを送信しました。`
                        : `We sent a 6-digit verification code to ${email}.`}
                    </p>
                    {demoHintCode && (
                      <p className="text-[11px] text-[#8E8E96]">
                        {isJa ? 'プレビュー用認証コード: ' : 'Preview code: '}
                        <span className="font-semibold tabular-nums text-[#FF5500]">{demoHintCode}</span>
                      </p>
                    )}
                  </div>

                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full bg-transparent border-b border-white/[0.18] focus:border-[#FF5500] py-2 text-lg font-semibold tabular-nums tracking-[0.28em] text-[#F4F4F6] placeholder-[#52525B] focus:outline-none"
                  />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStep('choose');
                        setCode('');
                        setError(null);
                      }}
                      className="text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {isJa ? 'メールアドレスを変更' : 'Change email'}
                    </button>
                    <button
                      type="submit"
                      disabled={busy || code.length !== 6}
                      className="px-5 py-2 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-50 text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isJa ? '認証してログイン' : 'Verify & Sign In'}
                    </button>
                  </div>
                </form>
              )}

              {error && <p className="text-xs text-[#EF4444]">{error}</p>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
