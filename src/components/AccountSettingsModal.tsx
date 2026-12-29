import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import {
  accountTicketApi,
  getUserIdCooldownDaysRemaining,
} from '../services/accountTicketApi';
import { AuthProviderId, UserIdCheckResult } from '../types/accountTicket';

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const AccountSettingsModal: React.FC = () => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const { user, settingsModalOpen, closeSettingsModal, setAuthenticatedUser, logout } = useAccount();

  const [userIdDraft, setUserIdDraft] = useState('');
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [userIdCheck, setUserIdCheck] = useState<UserIdCheckResult | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Email change flow
  const [editingEmail, setEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailDemoCode, setEmailDemoCode] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  // Provider error
  const [providerError, setProviderError] = useState<string | null>(null);

  // Delete confirmation
  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);

  useEffect(() => {
    if (settingsModalOpen && user) {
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
      setProviderError(null);
      setConfirmDeleteStep(false);
    }
  }, [settingsModalOpen, user]);

  useEffect(() => {
    if (!settingsModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSettingsModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsModalOpen, closeSettingsModal]);

  // Live check userId availability
  useEffect(() => {
    if (!settingsModalOpen || !user) return;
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
  }, [userIdDraft, settingsModalOpen, user]);

  if (!user) return null;

  const cooldownDays = getUserIdCooldownDaysRemaining(user);
  const hasProfileChanges =
    userIdDraft.trim() !== user.userId || displayNameDraft.trim() !== user.displayName;
  const userIdBlocked =
    userIdDraft.trim() !== user.userId && (!userIdCheck || !userIdCheck.valid || !userIdCheck.available);

  const handleSaveProfile = async () => {
    setProfileError(null);
    const res = await accountTicketApi.updateProfile({
      userId: userIdDraft.trim(),
      displayName: displayNameDraft.trim(),
    });
    if (res.error || !res.user) {
      setProfileError(
        isJa ? 'プロフィールを更新できませんでした。入力内容をご確認ください。' : 'Could not update profile.'
      );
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
      setEmailError(isJa ? '正しいメールアドレスを入力してください。' : 'Please enter a valid email address.');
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
    setEditingEmail(false);
    setNewEmail('');
    setEmailCode('');
    setEmailCodeSent(false);
    setEmailDemoCode(null);
  };

  const handleToggleProvider = async (provider: AuthProviderId) => {
    setProviderError(null);
    const linked = user.linkedProviders.includes(provider);
    if (linked) {
      const res = await accountTicketApi.unlinkProvider(provider);
      if (res.error === 'min_one_provider') {
        setProviderError(
          isJa
            ? 'ログイン手段は最低 1 つ以上連携しておく必要があります。'
            : 'You must keep at least one linked sign-in method.'
        );
        return;
      }
      if (res.user) await setAuthenticatedUser(res.user);
    } else {
      const updated = await accountTicketApi.linkProvider(provider);
      if (updated) await setAuthenticatedUser(updated);
    }
  };

  const handleDeleteAccount = async () => {
    await accountTicketApi.deleteAccount();
    await logout();
  };

  const providerRows: Array<{ id: AuthProviderId; label: string }> = [
    { id: 'google', label: 'Google' },
    { id: 'discord', label: 'Discord' },
    { id: 'email', label: isJa ? 'メールアドレス' : 'Email' },
  ];

  const getUserIdStatusMessage = () => {
    if (!userIdCheck) return null;
    if (userIdCheck.valid && userIdCheck.available) {
      return {
        tone: 'text-[#22C55E]',
        text: isJa ? 'このユーザーIDは使用できます。' : 'This User ID is available.',
      };
    }
    if (userIdCheck.reason === 'format') {
      return {
        tone: 'text-[#EF4444]',
        text: isJa
          ? '3〜20文字の半角英数字・_・- で入力してください。'
          : 'Use 3–20 characters: letters, numbers, _ or -.',
      };
    }
    if (userIdCheck.reason === 'reserved') {
      return {
        tone: 'text-[#EF4444]',
        text: isJa ? 'このIDは予約語のため使用できません。' : 'This User ID is reserved.',
      };
    }
    if (userIdCheck.reason === 'cooldown') {
      return {
        tone: 'text-[#F59E0B]',
        text: isJa
          ? `変更クールダウン中です（あと ${userIdCheck.cooldownDaysRemaining} 日）。`
          : `Cooldown active (${userIdCheck.cooldownDaysRemaining}d remaining).`,
      };
    }
    return {
      tone: 'text-[#EF4444]',
      text: isJa ? 'このユーザーIDはすでに使用されています。' : 'This User ID is already taken.',
    };
  };

  const userIdFeedback = getUserIdStatusMessage();

  return (
    <AnimatePresence>
      {settingsModalOpen && (
        <motion.div
          key="account-settings-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-settings-title"
          data-testid="account-settings-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={closeSettingsModal}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 py-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[500px] max-h-[86vh] bg-[#141417] shadow-[0_24px_64px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden"
          >
            {/* Header — top-right X only */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <h2 id="account-settings-title" className="text-sm sm:text-base font-bold text-[#F4F4F6]">
                {isJa ? 'アカウント設定' : 'Account Settings'}
              </h2>
              <button
                type="button"
                data-testid="account-settings-close"
                aria-label={isJa ? '閉じる' : 'Close'}
                onClick={closeSettingsModal}
                className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {/* Profile: User ID & Display Name */}
              <section className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#D4D4D8]">
                      {isJa ? 'ユーザーID' : 'User ID'}
                    </label>
                    {cooldownDays > 0 && (
                      <span className="text-[11px] font-semibold tabular-nums text-[#8E8E96]">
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
                    className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-1.5 text-sm text-[#F4F4F6] disabled:text-[#71717A] focus:outline-none transition-colors"
                  />
                  <p className="text-[11px] text-[#71717A]">
                    {isJa
                      ? '3〜20文字の半角英数字・_・-（変更後7日間は再変更できません）'
                      : '3–20 alphanumeric, _ or - characters (7-day change cooldown).'}
                  </p>
                  {userIdFeedback && <p className={`text-[11px] ${userIdFeedback.tone}`}>{userIdFeedback.text}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? '表示名' : 'Display Name'}
                  </label>
                  <input
                    type="text"
                    value={displayNameDraft}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    maxLength={32}
                    placeholder={user.userId}
                    className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-1.5 text-sm text-[#F4F4F6] placeholder-[#52525B] focus:outline-none transition-colors"
                  />
                  <p className="text-[11px] text-[#71717A]">
                    {isJa
                      ? '日本語も使用できます。未設定の場合はユーザーIDが表示されます。'
                      : 'Optional. Falls back to your User ID when empty.'}
                  </p>
                </div>

                {profileError && <p className="text-xs text-[#EF4444]">{profileError}</p>}

                <div className="flex items-center justify-end gap-3">
                  {profileSaved && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#22C55E]">
                      <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                      <span>{isJa ? '保存しました' : 'Saved'}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!hasProfileChanges || userIdBlocked}
                    onClick={() => void handleSaveProfile()}
                    className="px-4 py-1.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-40 text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isJa ? '変更を保存' : 'Save Changes'}
                  </button>
                </div>
              </section>

              {/* Notification Email */}
              <section className="pt-5 border-t border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? '通知用メールアドレス' : 'Notification Email'}
                  </span>
                  {!editingEmail && (
                    <button
                      type="button"
                      onClick={() => setEditingEmail(true)}
                      className="text-xs text-[#A1A1AA] hover:text-[#FF5500] transition-colors cursor-pointer"
                    >
                      {isJa ? '変更する' : 'Change'}
                    </button>
                  )}
                </div>
                <div className="text-sm text-[#F4F4F6]">{user.email}</div>
                <p className="text-[11px] text-[#71717A]">
                  {isJa
                    ? 'サポートチケット作成時や運営からの返信通知には、このメールアドレスが自動で使用されます。'
                    : 'Used automatically for support tickets and reply notifications.'}
                </p>

                {editingEmail && (
                  <div className="pt-2 space-y-3 pl-3 border-l border-white/[0.1]">
                    {!emailCodeSent ? (
                      <div className="flex items-center gap-3">
                        <input
                          type="email"
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder={isJa ? '新しいメールアドレス' : 'New email address'}
                          className="flex-1 min-w-0 bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-1 text-xs text-[#F4F4F6] placeholder-[#52525B] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSendEmailChange()}
                          className="text-xs font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer shrink-0"
                        >
                          {isJa ? 'コード送信' : 'Send Code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmail(false);
                            setEmailError(null);
                          }}
                          className="text-xs text-[#71717A] hover:text-[#D4D4D8] cursor-pointer shrink-0"
                        >
                          {isJa ? 'キャンセル' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {emailDemoCode && (
                          <p className="text-[11px] text-[#8E8E96]">
                            {isJa ? 'プレビュー用認証コード: ' : 'Preview code: '}
                            <span className="font-semibold tabular-nums text-[#FF5500]">{emailDemoCode}</span>
                          </p>
                        )}
                        <div className="flex items-center gap-3">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={emailCode}
                            onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="6桁コード"
                            className="w-32 bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-1 text-xs font-semibold tabular-nums tracking-widest text-[#F4F4F6] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleConfirmEmailChange()}
                            className="text-xs font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer"
                          >
                            {isJa ? '確定' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmail(false);
                              setEmailCodeSent(false);
                              setEmailError(null);
                            }}
                            className="text-xs text-[#71717A] hover:text-[#D4D4D8] cursor-pointer"
                          >
                            {isJa ? 'キャンセル' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    )}
                    {emailError && <p className="text-[11px] text-[#EF4444]">{emailError}</p>}
                  </div>
                )}
              </section>

              {/* Linked Providers */}
              <section className="pt-5 border-t border-white/[0.08] space-y-3">
                <h3 className="text-xs font-semibold text-[#D4D4D8]">
                  {isJa ? '連携済みログイン手段' : 'Linked Sign-In Methods'}
                </h3>
                <div className="divide-y divide-white/[0.06]">
                  {providerRows.map((row) => {
                    const isLinked = user.linkedProviders.includes(row.id);
                    const isLast = isLinked && user.linkedProviders.length <= 1;
                    return (
                      <div key={row.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isLinked ? 'bg-[#22C55E]' : 'bg-white/[0.18]'
                            }`}
                          />
                          <span className="text-[#D4D4D8] font-medium">{row.label}</span>
                        </div>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => void handleToggleProvider(row.id)}
                          className={`text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            isLinked
                              ? 'text-[#8E8E96] hover:text-[#EF4444]'
                              : 'text-[#FF5500] hover:text-[#FF7733] font-medium'
                          }`}
                        >
                          {isLinked
                            ? isJa
                              ? '連携解除'
                              : 'Unlink'
                            : isJa
                              ? '連携する'
                              : 'Link'}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {providerError && <p className="text-[11px] text-[#EF4444]">{providerError}</p>}
              </section>

              {/* Danger Zone: Delete Account */}
              <section className="pt-5 border-t border-white/[0.08] space-y-2.5">
                <h3 className="text-xs font-semibold text-[#EF4444]">
                  {isJa ? 'アカウント削除' : 'Delete Account'}
                </h3>
                <p className="text-[11px] leading-relaxed text-[#8E8E96]">
                  {isJa
                    ? 'アカウントを削除すると、メールアドレスや外部連携トークンなどの個人情報は完全に削除されます。統計データおよび過去のサポート対応履歴は匿名化した状態で保持されます。'
                    : 'Deleting your account permanently removes personal information (email and OAuth tokens). Aggregated statistics and past support records are retained in anonymized form.'}
                </p>

                {!confirmDeleteStep ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteStep(true)}
                    className="text-xs font-medium text-[#EF4444] hover:text-[#F87171] transition-colors cursor-pointer"
                  >
                    {isJa ? 'アカウントを削除する' : 'Delete my account'}
                  </button>
                ) : (
                  <div className="flex items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleDeleteAccount()}
                      className="px-3.5 py-1.5 bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {isJa ? '削除を確定する' : 'Confirm Deletion'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteStep(false)}
                      className="text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {isJa ? 'キャンセル' : 'Cancel'}
                    </button>
                  </div>
                )}
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
