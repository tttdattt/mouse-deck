import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MouseSpec, MouseTelemetry } from '../types/mouse';
import { APP_VERSION, mouseApi } from '../services/mouseApi';
import { Language, useI18n } from '../i18n';

export const CONFIRMED_DEVICES_STORAGE_KEY = 'mouse_deck_confirmed_devices_v1';

export function getConfirmedDeviceKinds(): string[] {
  try {
    const raw = window.localStorage.getItem(CONFIRMED_DEVICES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveConfirmedDeviceKinds(kinds: string[]): void {
  try {
    const unique = Array.from(
      new Set(kinds.map((k) => k.trim()).filter((k) => k.length > 0))
    );
    window.localStorage.setItem(CONFIRMED_DEVICES_STORAGE_KEY, JSON.stringify(unique));
  } catch {
    // Ignore storage write errors (e.g., restricted environments)
  }
}

export function addConfirmedDeviceKind(kind: string): string[] {
  const trimmed = kind.trim();
  const current = getConfirmedDeviceKinds();
  if (!trimmed) return current;
  if (current.includes(trimmed)) return current;
  const next = [...current, trimmed];
  saveConfirmedDeviceKinds(next);
  return next;
}

export function isDeviceKindConfirmed(kind: string, confirmedList?: string[]): boolean {
  const list = confirmedList ?? getConfirmedDeviceKinds();
  return list.includes(kind);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function formatHexId(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 'N/A';
  }
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

export interface ConnectionGateProps {
  mode: 'waiting' | 'confirm';
  telemetry: MouseTelemetry;
  deviceSpec: MouseSpec;
  anonId?: string;
  onConnect: () => Promise<boolean>;
  onConfirmDevice: () => void;
  onEnterDemo: () => void;
}

const LANG_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'EN' },
];

const DEVELOPER_X_URL = 'https://x.com/3koN0u9a';
const DEVELOPER_X_HANDLE = '@3koN0u9a';
const DEVELOPER_DISCORD_ID = 'dr.3ko_';

export const ConnectionGate: React.FC<ConnectionGateProps> = ({
  mode,
  telemetry,
  deviceSpec,
  anonId,
  onConnect,
  onConfirmDevice,
  onEnterDemo,
}) => {
  const { lang, setLang, t } = useI18n();
  const [isConnecting, setIsConnecting] = useState(false);
  const [notFoundVisible, setNotFoundVisible] = useState(false);
  const [modalView, setModalView] = useState<'confirm' | 'misdetect'>('confirm');
  const [copiedDiagnostics, setCopiedDiagnostics] = useState(false);
  const [copiedDiscord, setCopiedDiscord] = useState(false);

  const diagTimerRef = useRef<number | null>(null);
  const discordTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (diagTimerRef.current !== null) window.clearTimeout(diagTimerRef.current);
      if (discordTimerRef.current !== null) window.clearTimeout(discordTimerRef.current);
    };
  }, []);

  // Reset modal internal state whenever mode switches to confirm
  useEffect(() => {
    if (mode === 'confirm') {
      setNotFoundVisible(false);
      setModalView('confirm');
    }
  }, [mode]);

  const handleConnectClick = useCallback(async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    setNotFoundVisible(false);
    try {
      const found = await onConnect();
      if (!mountedRef.current) return;
      if (!found) {
        setNotFoundVisible(true);
      } else if (modalView === 'misdetect') {
        setModalView('confirm');
      }
    } finally {
      if (mountedRef.current) {
        setIsConnecting(false);
      }
    }
  }, [isConnecting, onConnect, modalView]);

  const handleCopyDiagnostics = useCallback(async () => {
    const userId = anonId?.trim() || 'N/A';
    const diagnostics = `MOUSE DECK Diagnostics | App: ${APP_VERSION} | User ID: ${userId} | Device: ${telemetry.deviceName} | Kind: ${telemetry.deviceKind ?? 'unknown'} | Mode: ${telemetry.connectionMode} | VID: ${formatHexId(telemetry.vid)} | PID: ${formatHexId(telemetry.pid)}`;
    const ok = await copyTextToClipboard(diagnostics);
    if (!ok || !mountedRef.current) return;
    setCopiedDiagnostics(true);
    if (diagTimerRef.current !== null) window.clearTimeout(diagTimerRef.current);
    diagTimerRef.current = window.setTimeout(() => {
      diagTimerRef.current = null;
      if (mountedRef.current) setCopiedDiagnostics(false);
    }, 2200);
  }, [anonId, telemetry]);

  const handleCopyDiscord = useCallback(async () => {
    const ok = await copyTextToClipboard(DEVELOPER_DISCORD_ID);
    if (!ok || !mountedRef.current) return;
    setCopiedDiscord(true);
    if (discordTimerRef.current !== null) window.clearTimeout(discordTimerRef.current);
    discordTimerRef.current = window.setTimeout(() => {
      discordTimerRef.current = null;
      if (mountedRef.current) setCopiedDiscord(false);
    }, 2200);
  }, []);

  const displayModelName = (deviceSpec.displayName || telemetry.deviceName || 'Unknown Mouse').trim();
  const connectionModeLabel =
    telemetry.connectionMode === '2.4GHz'
      ? t.connectionGate.confirm.modeWireless
      : t.connectionGate.confirm.modeWired;
  const maxPollingHz = Math.max(
    deviceSpec.maxPollingHzWireless ?? 0,
    deviceSpec.maxPollingHzWired ?? 0
  );
  const maxSpecSummary = `${deviceSpec.maxDpi.toLocaleString()} DPI / ${maxPollingHz.toLocaleString()} Hz`;

  return (
    <div
      data-testid="connection-gate"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] relative flex flex-col items-center justify-center px-6 py-12 select-none overflow-hidden"
    >
      {/* Top-right compact language switcher */}
      <div className="fixed top-5 right-6 z-40">
        <div
          role="group"
          aria-label={t.connectionGate.langSwitchAria}
          className="inline-flex items-center border border-white/[0.08] bg-[#18181B] p-0.5"
        >
          {LANG_OPTIONS.map((opt) => {
            const active = lang === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => setLang(opt.value)}
                className={`relative px-2.5 py-1 text-[11px] font-mono tracking-wide transition-colors duration-150 cursor-pointer focus-visible:outline-none ${
                  active ? 'text-[#F4F4F6]' : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="gate-lang-active"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 bg-white/[0.08]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Waiting Canvas */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: mode === 'confirm' ? 0.25 : 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden={mode === 'confirm'}
        className="w-full max-w-[520px] flex flex-col items-center text-center"
      >
        <div className="inline-flex items-center gap-2.5 mb-8">
          <span className="w-4 h-[1px] bg-[#FF5500]" aria-hidden="true" />
          <span className="font-mono text-[11px] tracking-[0.28em] text-[#8E8E96] uppercase">
            {t.connectionGate.brand}
          </span>
          <span className="w-4 h-[1px] bg-white/15" aria-hidden="true" />
        </div>

        <h1 className="text-2xl sm:text-[28px] font-bold tracking-[-0.02em] text-[#F4F4F6] leading-tight">
          {t.connectionGate.waitingTitle}
        </h1>
        <p className="mt-3 text-sm text-[#8E8E96] max-w-[44ch] leading-relaxed">
          {t.connectionGate.waitingSub}
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={isConnecting || mode === 'confirm'}
            onClick={() => void handleConnectClick()}
            className="inline-flex items-center justify-center gap-2 min-w-[144px] px-6 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm font-medium transition-colors duration-150 active:scale-[0.97] disabled:opacity-65 cursor-pointer disabled:cursor-wait focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
          >
            {isConnecting ? (
              <>
                <svg
                  className="w-3.5 h-3.5 animate-spin shrink-0"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="8"
                    cy="8"
                    r="6"
                    stroke="currentColor"
                    strokeOpacity="0.3"
                    strokeWidth="2"
                  />
                  <path
                    d="M14 8a6 6 0 0 0-6-6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <span>{t.connectionGate.connectingBtn}</span>
              </>
            ) : (
              <span>{t.connectionGate.connectBtn}</span>
            )}
          </button>

          <button
            type="button"
            disabled={isConnecting || mode === 'confirm'}
            onClick={onEnterDemo}
            className="inline-flex items-center justify-center min-w-[144px] px-6 py-2.5 border border-white/[0.12] hover:border-white/25 hover:bg-white/[0.04] text-[#F4F4F6] text-sm font-medium transition-colors duration-150 active:scale-[0.97] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30"
          >
            {t.connectionGate.tryDemoBtn}
          </button>
        </div>

        {/* Fixed-height inline feedback area to prevent layout shift */}
        <div className="mt-5 min-h-[24px] flex items-center justify-center">
          <AnimatePresence mode="wait">
            {notFoundVisible && mode === 'waiting' && (
              <motion.p
                key="not-found-notice"
                role="status"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="text-xs text-[#A1A1AA] max-w-[46ch] leading-relaxed"
              >
                {t.connectionGate.notFoundNotice}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      {/* Confirmation & Misdetection Support Modal */}
      <AnimatePresence>
        {mode === 'confirm' && (
          <motion.div
            key="connection-confirm-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center px-4 py-6"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="connection-gate-modal-title"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-[460px] bg-[#18181B] border border-white/[0.1] shadow-2xl overflow-hidden"
            >
              {/* Top precision orange accent bar */}
              <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />

              <AnimatePresence mode="wait" initial={false}>
                {modalView === 'confirm' ? (
                  <motion.div
                    key="modal-view-confirm"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="p-6"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 w-7 h-7 flex items-center justify-center border border-[#FF5500]/40 bg-[#FF5500]/10 text-[#FF5500] shrink-0"
                        aria-hidden="true"
                      >
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                          <path
                            d="M2.5 7.2L5.6 10.3L11.5 3.8"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="square"
                          />
                        </svg>
                      </span>
                      <div className="min-w-0">
                        <h2
                          id="connection-gate-modal-title"
                          className="text-base font-bold tracking-[-0.015em] text-[#F4F4F6]"
                        >
                          {t.connectionGate.confirm.title}
                        </h2>
                        <p className="mt-1 text-xs text-[#8E8E96]">
                          {t.connectionGate.confirm.subtitle}
                        </p>
                      </div>
                    </div>

                    {/* Flat spec table (no nested card) */}
                    <dl className="mt-5 border-y border-white/[0.08] divide-y divide-white/[0.06] bg-[#111113]/50">
                      <div className="px-4 py-3 flex items-center justify-between gap-4">
                        <dt className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E96] shrink-0">
                          {t.connectionGate.confirm.fieldModel}
                        </dt>
                        <dd className="text-sm font-semibold text-[#F4F4F6] text-right truncate">
                          {displayModelName}
                        </dd>
                      </div>

                      <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E96] shrink-0">
                          {t.connectionGate.confirm.fieldConnection}
                        </dt>
                        <dd className="text-xs font-mono text-[#E4E4E7] text-right tabular-nums">
                          {connectionModeLabel}
                        </dd>
                      </div>

                      {deviceSpec.sensor && (
                        <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E96] shrink-0">
                            {t.connectionGate.confirm.fieldSensor}
                          </dt>
                          <dd className="text-xs font-mono text-[#E4E4E7] text-right">
                            {deviceSpec.sensor}
                          </dd>
                        </div>
                      )}

                      <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E96] shrink-0">
                          {t.connectionGate.confirm.fieldSpecs}
                        </dt>
                        <dd className="text-xs font-mono text-[#E4E4E7] text-right tabular-nums">
                          {maxSpecSummary}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-6 flex flex-col sm:flex-row-reverse gap-2.5">
                      <button
                        type="button"
                        onClick={onConfirmDevice}
                        className="flex-1 px-4 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm font-medium transition-colors duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500]"
                      >
                        {t.connectionGate.confirm.yesBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalView('misdetect')}
                        className="flex-1 px-4 py-2.5 border border-white/[0.12] hover:border-white/25 hover:bg-white/[0.04] text-[#D4D4D8] hover:text-[#F4F4F6] text-sm font-medium transition-colors duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30"
                      >
                        {t.connectionGate.confirm.noBtn}
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="modal-view-misdetect"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="p-6"
                  >
                    <h2
                      id="connection-gate-modal-title"
                      className="text-base font-bold tracking-[-0.015em] text-[#F4F4F6]"
                    >
                      {t.connectionGate.misdetect.title}
                    </h2>
                    <p className="mt-2 text-xs text-[#A1A1AA] leading-relaxed">
                      {t.connectionGate.misdetect.message}
                    </p>

                    {/* Copy Diagnostics action */}
                    <div className="mt-5">
                      <button
                        type="button"
                        onClick={() => void handleCopyDiagnostics()}
                        className={`w-full px-4 py-2.5 border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-none ${
                          copiedDiagnostics
                            ? 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#4ADE80]'
                            : 'border-white/[0.12] bg-[#111113]/60 hover:border-white/25 hover:bg-white/[0.04] text-[#F4F4F6]'
                        }`}
                      >
                        {copiedDiagnostics ? (
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 14 14"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path
                              d="M2.5 7.2L5.6 10.3L11.5 3.8"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="square"
                            />
                          </svg>
                        ) : (
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                            className="shrink-0 text-[#8E8E96]"
                          >
                            <rect
                              x="5.5"
                              y="5.5"
                              width="8"
                              height="8"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                            <path
                              d="M10.5 5.5V2.5H2.5V10.5H5.5"
                              stroke="currentColor"
                              strokeWidth="1.3"
                            />
                          </svg>
                        )}
                        <span>
                          {copiedDiagnostics
                            ? t.connectionGate.misdetect.copied
                            : t.connectionGate.misdetect.copyDiagnostics}
                        </span>
                      </button>
                    </div>

                    {/* Developer contact section */}
                    <div className="mt-5">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[#8E8E96] mb-2">
                        {t.connectionGate.misdetect.contactTitle}
                      </div>
                      <div className="border-y border-white/[0.08] divide-y divide-white/[0.06] bg-[#111113]/50">
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-xs text-[#8E8E96] shrink-0">
                            {t.connectionGate.misdetect.xLabel}
                          </span>
                          <a
                            href={DEVELOPER_X_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.preventDefault();
                              void mouseApi.openExternalUrl(DEVELOPER_X_URL);
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#F4F4F6] hover:text-[#FF5500] transition-colors duration-150"
                          >
                            <span>{DEVELOPER_X_HANDLE}</span>
                            <svg
                              width="11"
                              height="11"
                              viewBox="0 0 12 12"
                              fill="none"
                              aria-hidden="true"
                              className="shrink-0 opacity-75"
                            >
                              <path
                                d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                                stroke="currentColor"
                                strokeWidth="1.3"
                                strokeLinecap="square"
                              />
                            </svg>
                          </a>
                        </div>

                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <span className="text-xs text-[#8E8E96] shrink-0">
                            {t.connectionGate.misdetect.discordLabel}
                          </span>
                          <div className="inline-flex items-center gap-2">
                            <span className="text-xs font-mono text-[#F4F4F6]">
                              {DEVELOPER_DISCORD_ID}
                            </span>
                            <button
                              type="button"
                              aria-label={t.connectionGate.misdetect.copyDiscordAria}
                              onClick={() => void handleCopyDiscord()}
                              className={`px-2 py-0.5 border text-[11px] font-mono transition-colors duration-150 active:scale-[0.96] cursor-pointer focus-visible:outline-none ${
                                copiedDiscord
                                  ? 'border-[#22C55E]/50 text-[#4ADE80] bg-[#22C55E]/10'
                                  : 'border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25'
                              }`}
                            >
                              {copiedDiscord
                                ? t.connectionGate.misdetect.copied
                                : lang === 'ja'
                                  ? 'コピー'
                                  : 'Copy'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom actions: Back + Retry */}
                    <div className="mt-6 flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={isConnecting}
                        onClick={() => setModalView('confirm')}
                        className="flex-1 px-4 py-2.5 border border-white/[0.12] hover:border-white/25 hover:bg-white/[0.04] text-[#D4D4D8] hover:text-[#F4F4F6] text-sm font-medium transition-colors duration-150 active:scale-[0.97] disabled:opacity-50 cursor-pointer focus-visible:outline-none"
                      >
                        {t.connectionGate.misdetect.backBtn}
                      </button>
                      <button
                        type="button"
                        disabled={isConnecting}
                        onClick={() => void handleConnectClick()}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm font-medium transition-colors duration-150 active:scale-[0.97] disabled:opacity-65 cursor-pointer disabled:cursor-wait focus-visible:outline-none"
                      >
                        {isConnecting ? (
                          <>
                            <svg
                              className="w-3.5 h-3.5 animate-spin shrink-0"
                              viewBox="0 0 16 16"
                              fill="none"
                              aria-hidden="true"
                            >
                              <circle
                                cx="8"
                                cy="8"
                                r="6"
                                stroke="currentColor"
                                strokeOpacity="0.3"
                                strokeWidth="2"
                              />
                              <path
                                d="M14 8a6 6 0 0 0-6-6"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                              />
                            </svg>
                            <span>{t.connectionGate.misdetect.retryingBtn}</span>
                          </>
                        ) : (
                          <span>{t.connectionGate.misdetect.retryBtn}</span>
                        )}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
