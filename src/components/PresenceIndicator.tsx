import React from 'react';
import { useI18n } from '../i18n';

export interface PresenceIndicatorProps {
  /** Number of currently active/online users (wired later by backend telemetry). */
  onlineCount?: number | null;
  /** Number of offline/idle users (wired later by backend telemetry). */
  offlineCount?: number | null;
  align?: 'left' | 'right';
  placement?: 'bottom' | 'top';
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
  placement = 'bottom',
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

  const tooltipTitleOnline = lang === 'ja' ? 'オンライン' : 'Online';
  const tooltipDescOnline =
    lang === 'ja'
      ? '現在アプリを起動して利用中のユーザー'
      : 'Users currently running the app';
  const tooltipTitleOffline = lang === 'ja' ? 'オフライン' : 'Offline';
  const tooltipDescOffline =
    lang === 'ja'
      ? '直近でアプリを利用したオフライン中のユーザー'
      : 'Recent app users currently offline';

  return (
    <div
      data-testid={testId}
      tabIndex={0}
      className={`group relative inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-[#71717A] hover:text-[#A1A1AA] transition-colors select-none whitespace-nowrap cursor-default focus-visible:outline-none focus-visible:text-[#A1A1AA] ${
        align === 'right' ? 'justify-end' : 'justify-start'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full bg-[#22C55E]/80 animate-pulse shrink-0"
      />
      <span>{label}</span>

      {/* Quiet Dark Hover / Focus Popover */}
      <div
        role="tooltip"
        data-testid={`${testId}-tooltip`}
        className={`pointer-events-none opacity-0 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-[opacity,transform] duration-150 absolute z-50 w-64 px-3.5 py-2.5 bg-[#16161A] border border-white/[0.12] shadow-[0_12px_32px_rgba(0,0,0,0.65)] text-left whitespace-normal ${
          placement === 'top'
            ? 'bottom-full mb-2 -translate-y-1'
            : 'top-full mt-2 translate-y-1'
        } ${align === 'right' ? 'right-0' : 'left-0'}`}
      >
        <dl className="space-y-2 text-[11px] leading-relaxed">
          <div className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#22C55E] shrink-0"
            />
            <div className="min-w-0">
              <dt className="font-semibold text-[#E4E4E7]">{tooltipTitleOnline}</dt>
              <dd className="text-[#8E8E96]">{tooltipDescOnline}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#71717A] shrink-0"
            />
            <div className="min-w-0">
              <dt className="font-semibold text-[#D4D4D8]">{tooltipTitleOffline}</dt>
              <dd className="text-[#8E8E96]">{tooltipDescOffline}</dd>
            </div>
          </div>
        </dl>
      </div>
    </div>
  );
};
