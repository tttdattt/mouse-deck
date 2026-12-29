import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useI18n } from '../i18n';

export interface PasswordInputFieldProps {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  autoComplete?: string;
  disabled?: boolean;
  showStrength?: boolean;
  testId?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
}

function evaluatePasswordStrength(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^a-zA-Z0-9]/.test(pw)) score += 1;
  return Math.min(4, Math.max(pw.length > 0 ? 1 : 0, score)) as 0 | 1 | 2 | 3 | 4;
}

const STRENGTH_COLORS: Record<number, string> = {
  1: '#EF4444',
  2: '#F59E0B',
  3: '#FF5500',
  4: '#22C55E',
};

/**
 * Shared password input with visibility toggle, CapsLock warning, and optional quiet strength bar.
 * Note: Only 8+ characters is enforced as the requirement; character-class mixing is never forced.
 */
export const PasswordInputField: React.FC<PasswordInputFieldProps> = ({
  label,
  value,
  onChange,
  autoComplete = 'current-password',
  disabled = false,
  showStrength = false,
  testId,
  ariaLabel,
  autoFocus = false,
}) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const [visible, setVisible] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const strength = showStrength ? evaluatePasswordStrength(value) : 0;

  return (
    <div className="space-y-1.5">
      {label && <span className="block text-xs font-medium text-[#D4D4D8]">{label}</span>}
      <div className="relative flex items-center">
        <input
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          disabled={disabled}
          data-testid={testId}
          aria-label={ariaLabel ?? label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyEvent}
          onKeyUp={handleKeyEvent}
          onBlur={() => setCapsLockOn(false)}
          className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 pr-8 text-sm text-[#F4F4F6] focus:outline-none transition-colors disabled:opacity-50"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={
            visible
              ? isJa
                ? 'パスワードを隠す'
                : 'Hide password'
              : isJa
                ? 'パスワードを表示'
                : 'Show password'
          }
          onClick={() => setVisible((prev) => !prev)}
          className="absolute right-0 p-1.5 text-[#71717A] hover:text-[#D4D4D8] transition-colors cursor-pointer"
        >
          {visible ? (
            <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
          ) : (
            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {capsLockOn && (
        <p className="text-[11px] text-[#F59E0B]">
          {isJa ? 'CapsLock がオンになっています' : 'CapsLock is on'}
        </p>
      )}

      {showStrength && value.length > 0 && (
        <div className="flex items-center gap-1 pt-0.5" aria-hidden="true">
          {[1, 2, 3, 4].map((seg) => (
            <span
              key={seg}
              className="h-[2px] flex-1 transition-colors duration-200"
              style={{
                backgroundColor:
                  seg <= strength ? STRENGTH_COLORS[strength] : 'rgba(255,255,255,0.1)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
