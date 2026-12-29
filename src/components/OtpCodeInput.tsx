import React, { useEffect, useRef } from 'react';

export interface OtpCodeInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  testId?: string;
  ariaLabel?: string;
}

const LENGTH = 6;

/**
 * 6-cell individual focus OTP input supporting single-digit entry, Backspace/Arrow navigation,
 * and Ctrl+V paste filling all 6 boxes in one shot.
 */
export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  testId,
  ariaLabel = '6-digit verification code',
}) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const updateAt = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = digits.slice();
      next[index] = '';
      onChange(next.join('').slice(0, LENGTH));
      return;
    }

    if (cleaned.length > 1) {
      const next = digits.slice();
      for (let i = 0; i < cleaned.length && index + i < LENGTH; i++) {
        next[index + i] = cleaned[i];
      }
      const joined = next.join('').slice(0, LENGTH);
      onChange(joined);
      const focusIdx = Math.min(LENGTH - 1, index + cleaned.length);
      inputsRef.current[focusIdx]?.focus();
      return;
    }

    const next = digits.slice();
    next[index] = cleaned;
    onChange(next.join('').slice(0, LENGTH));
    if (index < LENGTH - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = digits.slice();
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        e.preventDefault();
        const next = digits.slice();
        next[index - 1] = '';
        onChange(next.join(''));
        inputsRef.current[index - 1]?.focus();
      }
      return;
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
      return;
    }
    if (e.key === 'ArrowRight' && index < LENGTH - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const cleaned = text.replace(/\D/g, '').slice(0, LENGTH);
    if (!cleaned) return;
    e.preventDefault();
    onChange(cleaned);
    const focusIdx = Math.min(LENGTH - 1, cleaned.length - 1);
    window.requestAnimationFrame(() => {
      inputsRef.current[Math.max(0, focusIdx)]?.focus();
    });
  };

  return (
    <div
      className="flex items-center gap-2"
      role="group"
      aria-label={ariaLabel}
      data-testid={testId}
    >
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`${ariaLabel} ${idx + 1}`}
          data-testid={testId ? `${testId}-${idx}` : undefined}
          onChange={(e) => updateAt(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className="w-10 h-11 text-center text-base font-semibold tabular-nums text-[#F4F4F6] bg-[#111113] border border-white/[0.14] focus:border-[#FF5500] focus:outline-none transition-colors disabled:opacity-50"
        />
      ))}
    </div>
  );
};
