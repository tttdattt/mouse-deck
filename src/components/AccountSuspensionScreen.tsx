import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { accountTicketApi } from '../services/accountTicketApi';

/**
 * Full-screen account suspension lock screen.
 * Displays the suspension reason, a single-use appeal form (or "Under Review" once submitted),
 * and a Sign Out action while blocking normal app/web operations.
 */
export const AccountSuspensionScreen: React.FC = () => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const { user, setAuthenticatedUser, logout } = useAccount();

  const [appealText, setAppealText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user?.suspension?.suspended) return null;

  const { reason, appealSubmitted } = user.suspension;

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appealText.trim() || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await accountTicketApi.submitSuspensionAppeal(appealText);
      if (res.error || !res.user) {
        setError(isJa ? '送信できませんでした。' : 'Failed to submit appeal.');
        return;
      }
      await setAuthenticatedUser(res.user);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="account-suspension-screen"
      className="fixed inset-0 z-[90] bg-[#111113] text-[#F4F4F6] flex items-center justify-center px-5 py-10 overflow-y-auto"
    >
      <div className="w-full max-w-[460px] bg-[#141417] border border-white/[0.08] p-7 space-y-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" strokeWidth={1.75} />
          <div className="space-y-1">
            <h1 className="text-base font-bold text-[#F4F4F6]">
              {isJa ? 'アカウントは凍結されています' : 'Account Suspended'}
            </h1>
            <p className="text-xs text-[#8E8E96]">@{user.userId}</p>
          </div>
        </div>

        <div className="pt-4 border-t border-white/[0.08] space-y-1.5">
          <div className="text-xs font-semibold text-[#A1A1AA]">
            {isJa ? '凍結理由' : 'Reason'}
          </div>
          <p className="text-sm text-[#F4F4F6] leading-relaxed whitespace-pre-wrap">{reason}</p>
        </div>

        <div className="pt-4 border-t border-white/[0.08] space-y-3">
          <div className="text-xs font-semibold text-[#D4D4D8]">
            {isJa ? '異議申し立て' : 'Appeal'}
          </div>

          {appealSubmitted ? (
            <div className="py-2.5 px-3.5 bg-white/[0.04] text-xs font-medium text-[#FF5500]">
              {isJa ? '審査中' : 'Under Review'}
            </div>
          ) : (
            <form onSubmit={handleSubmitAppeal} className="space-y-3">
              <textarea
                rows={4}
                maxLength={1000}
                data-testid="suspension-appeal-input"
                value={appealText}
                onChange={(e) => {
                  setAppealText(e.target.value);
                  setError(null);
                }}
                className="w-full bg-[#111113] border border-white/[0.14] focus:border-[#FF5500] p-3 text-xs text-[#F4F4F6] focus:outline-none resize-none"
              />
              {error && <p className="text-xs text-[#EF4444]">{error}</p>}
              <button
                type="submit"
                data-testid="suspension-appeal-submit"
                disabled={submitting || !appealText.trim()}
                className="w-full py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {isJa ? '異議申し立てを送信' : 'Submit Appeal'}
              </button>
            </form>
          )}
        </div>

        <div className="pt-3 border-t border-white/[0.08] flex justify-end">
          <button
            type="button"
            data-testid="suspension-logout-btn"
            onClick={() => void logout()}
            className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
          >
            {isJa ? 'ログアウト' : 'Sign Out'}
          </button>
        </div>
      </div>
    </div>
  );
};
