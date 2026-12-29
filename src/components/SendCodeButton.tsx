import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useI18n } from '../i18n';

export interface SendCodeButtonProps {
  disabled?: boolean;
  busy?: boolean;
  sent: boolean;
  onClick: () => void;
  testId?: string;
  className?: string;
  cooldownSeconds?: number;
}

/**
 * Shared 6-digit email verification code button across all auth, recovery, and account settings screens:
 * - Disabled when target field is empty or invalid
 * - Idle label: "コード送信" / "Send Code"
 * - Sent state: turns green (#22C55E) with check icon and "6桁の認証コードが送信されました" / "6-digit verification code sent"
 * - Built-in quiet 60-second resend countdown
 */
export const SendCodeButton: React.FC<SendCodeButtonProps> = ({
  disabled = false,
  busy = false,
  sent,
  onClick,
  testId,
  className = '',
  cooldownSeconds = 60,
}) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    if (!sent) {
      setRemainingSec(0);
      return;
    }
    setRemainingSec(cooldownSeconds);
  }, [sent, cooldownSeconds]);

  useEffect(() => {
    if (remainingSec <= 0) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [remainingSec]);

  const handleClick = () => {
    if (disabled || busy || (sent && remainingSec > 0)) return;
    if (sent) {
      setRemainingSec(cooldownSeconds);
    }
    onClick();
  };

  if (sent) {
    const locked = disabled || busy || remainingSec > 0;
    return (
      <button
        type="button"
        data-testid={testId}
        disabled={locked}
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#22C55E] hover:bg-[#16A34A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap ${className}`}
      >
        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
        <span>
          {isJa ? '6桁の認証コードが送信されました' : '6-digit verification code sent'}
        </span>
        {remainingSec > 0 && (
          <span className="text-[11px] font-semibold tabular-nums opacity-80">
            ({remainingSec}s)
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled || busy}
      onClick={handleClick}
      className={`inline-flex items-center justify-center px-3.5 py-2 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${className}`}
    >
      <span>{isJa ? 'コード送信' : 'Send Code'}</span>
    </button>
  );
};
