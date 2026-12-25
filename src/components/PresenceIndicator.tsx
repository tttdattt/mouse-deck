import React from 'react';
import { useI18n } from '../i18n';

export interface PresenceIndicatorProps {
  /** Number of currently active/online users (wired later by backend telemetry). */
  onlineCount?: number | null;
  /** Number of offline/idle users (wired later by backend telemetry). */
  offlineCount?: number | null;
  align?: 'left' | 'right';
  className?: string;
  testId?: string;
}

/**
 * Quiet, borderless live presence indicator (subtle pulsing dot + muted text).
 * Accepts optional numeric props so backend telemetry can be wired without layout changes.
 */
export const PresenceIndicator: React.FC<PresenceIndicatorProps> = ({
  onlineCount = null,
  offlineCount = null,
  align = 'right',
  className = '',
  testId = 'presence-indicator',
}) => {
  const { lang } = useI18n();

  const onlineText =
    typeof onlineCount === 'number' && Number.isFinite(onlineCount)
      ? Math.max(0, Math.round(onlineCount)).toLocaleString('en-US')
      : '—';

  const offlineText =
    typeof offlineCount === 'number' && Number.isFinite(offlineCount)
      ? Math.max(0, Math.round(offlineCount)).toLocaleString('en-US')
      : '—';

  const label =
    lang === 'ja'
      ? `オンライン ${onlineText} · オフライン ${offlineText}`
      : `${onlineText} online · ${offlineText} offline`;

  return (
    <div
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-[#71717A] select-none whitespace-nowrap ${
        align === 'right' ? 'justify-end' : 'justify-start'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full bg-[#22C55E]/80 animate-pulse shrink-0"
      />
      <span>{label}</span>
    </div>
  );
};
