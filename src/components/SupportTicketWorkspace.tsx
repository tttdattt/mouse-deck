import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Copy,
  Download,
  Headset,
  ImagePlus,
  Plus,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { computeEffectiveTicketStatus } from '../services/accountTicketApi';
import {
  SupportTicket,
  TicketAttachment,
  TicketMessage,
  TicketSystemEvent,
} from '../types/accountTicket';
import {
  CreateTicketModal,
  getTicketCategoryLabels,
  readImageFilesAsTicketAttachments,
} from './CreateTicketModal';

const MAX_ATTACHMENTS = 3;
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface SupportTicketWorkspaceProps {
  initialTicketId?: string | null;
  selectedTicketId?: string | null;
  onSelectedTicketIdChange?: (ticketId: string | null) => void;
  diagnosticsPreviewText: string;
  /** Controlled create modal trigger when header lives in WebTicketsPage */
  createModalOpen?: boolean;
  onCreateModalOpenChange?: (open: boolean) => void;
  /** Hide the workspace's own top bar when the parent page already renders the title + New Ticket CTA */
  hideHeaderBar?: boolean;
  /** Hide the Back to Tickets button inside the chat header when parent renders it above the chat */
  hideBackButtonInChat?: boolean;
}

function formatDateTime(iso: string, isJa: boolean): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat(isJa ? 'ja-JP' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

function formatMonthDayTime(msOrIso: number | string, isJa: boolean): string | null {
  const ms = typeof msOrIso === 'number' ? msOrIso : new Date(msOrIso).getTime();
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (isJa) {
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
  }
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d);
  return `${monthLabel} ${d.getDate()}, ${hh}:${mm}`;
}

function sanitizeSystemEventLabel(label: string): string {
  return label
    .replace(/[（(]\s*7日間再開可\s*[）)]/g, '')
    .replace(/[（(]\s*reopenable\s+for\s+7\s+days\s*[）)]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatReopenDeadlineNotice(resolvedAtIso: string, isJa: boolean): string | null {
  const resolvedMs = new Date(resolvedAtIso).getTime();
  if (!Number.isFinite(resolvedMs)) return null;
  const formatted = formatMonthDayTime(resolvedMs + REOPEN_WINDOW_MS, isJa);
  if (!formatted) return null;
  return isJa ? `${formatted} まで再開可能` : `Reopenable until ${formatted}`;
}

function formatClosedDateTimeLabel(resolvedAtIso: string, isJa: boolean): string | null {
  const formatted = formatMonthDayTime(resolvedAtIso, isJa);
  if (!formatted) return null;
  return isJa ? `${formatted} にクローズ` : `Closed ${formatted}`;
}

export const SupportTicketWorkspace: React.FC<SupportTicketWorkspaceProps> = ({
  initialTicketId = null,
  selectedTicketId: controlledSelectedTicketId,
  onSelectedTicketIdChange,
  diagnosticsPreviewText,
  createModalOpen: controlledCreateModalOpen,
  onCreateModalOpenChange,
  hideHeaderBar = false,
  hideBackButtonInChat = false,
}) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const {
    user,
    tickets,
    replyToTicket,
    markTicketResolved,
    reopenTicket,
    markTicketRead,
  } = useAccount();

  const [uncontrolledSelectedTicketId, setUncontrolledSelectedTicketId] = useState<string | null>(
    () => initialTicketId ?? null
  );
  const isSelectedControlled = controlledSelectedTicketId !== undefined;
  const selectedTicketId = isSelectedControlled
    ? controlledSelectedTicketId
    : uncontrolledSelectedTicketId;
  const setSelectedTicketId = useCallback(
    (next: string | null) => {
      if (isSelectedControlled) {
        onSelectedTicketIdChange?.(next);
      } else {
        setUncontrolledSelectedTicketId(next);
      }
    },
    [isSelectedControlled, onSelectedTicketIdChange]
  );

  const [pendingOpenTicket, setPendingOpenTicket] = useState<SupportTicket | null>(null);
  const [uncontrolledCreateOpen, setUncontrolledCreateOpen] = useState(false);

  const isCreateControlled = typeof controlledCreateModalOpen === 'boolean';
  const createModalOpen = isCreateControlled ? controlledCreateModalOpen : uncontrolledCreateOpen;
  const setCreateModalOpen = useCallback(
    (next: boolean) => {
      if (isCreateControlled) {
        onCreateModalOpenChange?.(next);
      } else {
        setUncontrolledCreateOpen(next);
      }
    },
    [isCreateControlled, onCreateModalOpenChange]
  );

  // Reply composer state
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<TicketAttachment[]>([]);
  const [replyPlusOpen, setReplyPlusOpen] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  // Diagnostics popover in chat header
  const [diagPopoverOpen, setDiagPopoverOpen] = useState(false);
  const diagPopoverRef = useRef<HTMLDivElement | null>(null);

  // Copy & Lightbox
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const replyFileInputRef = useRef<HTMLInputElement | null>(null);
  const replyPlusRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Sync deep-linked initialTicketId
  useEffect(() => {
    if (initialTicketId) {
      setPendingOpenTicket(null);
      setSelectedTicketId(initialTicketId);
      setDiagPopoverOpen(false);
      void markTicketRead(initialTicketId);
    }
  }, [initialTicketId, markTicketRead]);

  // Clear selection if the currently selected ticket no longer exists
  useEffect(() => {
    if (tickets.length === 0) {
      setSelectedTicketId(null);
      setPendingOpenTicket(null);
      return;
    }
    if (selectedTicketId && !tickets.some((t) => t.id === selectedTicketId)) {
      setSelectedTicketId(null);
    }
  }, [tickets, selectedTicketId]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!replyPlusOpen && !diagPopoverOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (replyPlusOpen && replyPlusRef.current && !replyPlusRef.current.contains(e.target as Node)) {
        setReplyPlusOpen(false);
      }
      if (
        diagPopoverOpen &&
        diagPopoverRef.current &&
        !diagPopoverRef.current.contains(e.target as Node)
      ) {
        setDiagPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReplyPlusOpen(false);
        setDiagPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [replyPlusOpen, diagPopoverOpen]);

  // Escape closes lightbox or open-confirm modal
  useEffect(() => {
    if (!lightboxSrc && !pendingOpenTicket) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxSrc) setLightboxSrc(null);
        else if (pendingOpenTicket) setPendingOpenTicket(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSrc, pendingOpenTicket]);

  const activeTicket: SupportTicket | null = useMemo(() => {
    if (!selectedTicketId) return null;
    return tickets.find((t) => t.id === selectedTicketId) ?? null;
  }, [tickets, selectedTicketId]);

  // Auto-scroll chat to bottom when opening a ticket or receiving new messages
  const activeMessageCount = activeTicket
    ? activeTicket.messages.length + activeTicket.events.length
    : 0;
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [activeTicket?.id, activeMessageCount]);

  const categoryLabels = useMemo(() => getTicketCategoryLabels(isJa), [isJa]);

  const renderStatusDot = (ticket: SupportTicket) => {
    const eff = computeEffectiveTicketStatus(ticket);
    if (eff === 'open') {
      return <span className="w-2 h-2 rounded-full bg-[#FF5500] shrink-0" />;
    }
    if (eff === 'resolved_reopenable') {
      return <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />;
    }
    return <span className="w-2 h-2 rounded-full bg-[#71717A] shrink-0" />;
  };

  const handleConfirmOpenTicket = useCallback(() => {
    if (!pendingOpenTicket) return;
    const targetId = pendingOpenTicket.id;
    setPendingOpenTicket(null);
    setSelectedTicketId(targetId);
    setDiagPopoverOpen(false);
    setReplyError(null);
    void markTicketRead(targetId);
  }, [pendingOpenTicket, markTicketRead]);

  const handleBackToList = useCallback(() => {
    setSelectedTicketId(null);
    setDiagPopoverOpen(false);
    setReplyPlusOpen(false);
    setReplyError(null);
  }, []);

  const handleCopyTicketId = useCallback(async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore
    }
  }, []);

  const handleSaveTranscript = useCallback(
    (ticket: SupportTicket) => {
      const lines: string[] = [
        `MOUSE DECK Support Ticket`,
        `Ticket ID: ${ticket.id}`,
        `Category: ${categoryLabels[ticket.category]}`,
        `Subject: ${ticket.subject}`,
        `Created: ${ticket.createdAt}`,
        `Updated: ${ticket.updatedAt}`,
        '----------------------------------------',
      ];
      const merged = [
        ...ticket.messages.map((m) => ({
          ts: new Date(m.createdAt).getTime(),
          text: `[${m.createdAt}] ${
            m.sender === 'support' ? 'MOUSE DECK Support [OFFICIAL]' : isJa ? 'あなた' : 'You'
          }${m.sender === 'user' && m.readByAdminAt ? (isJa ? ' (既読)' : ' (Read)') : ''}\n${m.body}`,
        })),
        ...ticket.events.map((ev) => ({
          ts: new Date(ev.createdAt).getTime(),
          text: `[${ev.createdAt}] --- ${isJa ? ev.labelJa : ev.labelEn} ---`,
        })),
      ].sort((a, b) => a.ts - b.ts);

      for (const item of merged) {
        lines.push(item.text, '');
      }

      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${ticket.id}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    [categoryLabels, isJa]
  );

  const handleAddReplyFiles = async (files: FileList | File[]) => {
    const next = await readImageFilesAsTicketAttachments(files, replyAttachments.length);
    if (next.length > 0) {
      setReplyAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    }
  };

  const handlePasteReplyImages = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleAddReplyFiles(imageFiles);
    }
  };

  const submitReply = async () => {
    if (
      !activeTicket ||
      computeEffectiveTicketStatus(activeTicket) !== 'open' ||
      (!replyBody.trim() && replyAttachments.length === 0) ||
      replyBusy
    ) {
      return;
    }
    setReplyError(null);
    setReplyBusy(true);
    try {
      const res = await replyToTicket(activeTicket.id, replyBody.trim(), replyAttachments);
      if (res.error === 'rate_limited') {
        setReplyError(
          isJa
            ? '送信間隔が短すぎます。少し待ってから送信してください'
            : 'You are sending messages too quickly. Please wait a moment.'
        );
        return;
      }
      setReplyBody('');
      setReplyAttachments([]);
    } finally {
      setReplyBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitReply();
  };

  const timelineItems = useMemo(() => {
    if (!activeTicket) return [];
    type Entry =
      | { kind: 'message'; data: TicketMessage; ts: number }
      | { kind: 'event'; data: TicketSystemEvent; ts: number };
    const entries: Entry[] = [
      ...activeTicket.messages.map((m) => ({
        kind: 'message' as const,
        data: m,
        ts: new Date(m.createdAt).getTime(),
      })),
      ...activeTicket.events.map((ev) => ({
        kind: 'event' as const,
        data: ev,
        ts: new Date(ev.createdAt).getTime(),
      })),
    ];
    entries.sort((a, b) => a.ts - b.ts);
    return entries;
  }, [activeTicket]);

  if (!user) return null;

  return (
    <div data-testid="support-ticket-workspace" className="space-y-5">
      {tickets.length === 0 ? (
        hideHeaderBar ? (
          <div className="py-12 text-xs text-[#8E8E96]">
            {isJa ? 'チケットはありません' : 'No tickets yet'}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4 py-2">
            <button
              type="button"
              data-testid="ticket-open-create-modal-btn"
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
              <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
            </button>
          </div>
        )
      ) : (
        <>
          {!hideHeaderBar && !activeTicket && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#F4F4F6]">
                  {isJa ? 'マイチケット' : 'My Tickets'}
                </h2>
                <span className="text-xs font-semibold tabular-nums text-[#8E8E96]">
                  ({tickets.length})
                </span>
              </div>

              <button
                type="button"
                data-testid="ticket-open-create-modal-btn"
                onClick={() => setCreateModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
              </button>
            </div>
          )}

          <AnimatePresence mode="wait" initial={false}>
            {!activeTicket ? (
              /* LIST VIEW */
              <motion.div
                key="ticket-list-view"
                data-testid="ticket-list-view"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className="border border-white/[0.09] bg-[#141417]/75 overflow-hidden divide-y divide-white/[0.08]"
              >
                {tickets.map((ticket) => {
                  const eff = computeEffectiveTicketStatus(ticket);
                  const closedLabel =
                    (eff === 'resolved_reopenable' || eff === 'resolved_final') && ticket.resolvedAt
                      ? formatClosedDateTimeLabel(ticket.resolvedAt, isJa)
                      : null;

                  return (
                    <button
                      key={ticket.id}
                      type="button"
                      data-testid={`ticket-row-${ticket.id}`}
                      onClick={() => setPendingOpenTicket(ticket)}
                      className="group/ticket relative w-full px-5 py-4 text-left transition-colors duration-150 cursor-pointer hover:bg-white/[0.03]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="relative inline-block pb-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                          {ticket.id}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left bg-[#F4F4F6]/80 scale-x-0 group-hover/ticket:scale-x-100 transition-transform duration-200 ease-out"
                          />
                        </span>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {closedLabel ? (
                            <span
                              data-testid={`ticket-row-closed-${ticket.id}`}
                              className="text-xs tabular-nums text-[#8E8E96]"
                            >
                              {closedLabel}
                            </span>
                          ) : (
                            <span className="text-xs tabular-nums text-[#8E8E96]">
                              {formatDateTime(ticket.updatedAt, isJa)}
                            </span>
                          )}
                          {ticket.unreadByUser && (
                            <span className="w-2 h-2 rounded-full bg-[#FF5500]" aria-label="Unread" />
                          )}
                          {renderStatusDot(ticket)}
                        </div>
                      </div>

                      <div className="mt-1.5 text-sm text-[#D4D4D8] truncate">{ticket.subject}</div>
                    </button>
                  );
                })}
              </motion.div>
            ) : (
              /* DEDICATED FULL-WIDTH CHAT VIEW */
              <motion.div
                key={`ticket-chat-view-${activeTicket.id}`}
                data-testid="ticket-detail-view"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 14 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                className="border border-white/[0.09] bg-[#141417]/75 flex flex-col min-w-0 h-[calc(100vh-190px)] min-h-[520px] overflow-hidden"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length && activeTicket) {
                    const eff = computeEffectiveTicketStatus(activeTicket);
                    if (eff === 'open') {
                      void handleAddReplyFiles(e.dataTransfer.files);
                    }
                  }
                }}
              >
                {/* Chat Header */}
                <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#141417] shrink-0 space-y-2">
                  {!hideBackButtonInChat ? (
                    <>
                      <div className="flex items-center justify-between gap-4">
                        <button
                          type="button"
                          data-testid="ticket-back-to-list-btn"
                          onClick={handleBackToList}
                          className="group/back inline-flex items-center gap-1.5 py-0.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
                        >
                          <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                          <span className="relative inline-block pb-0.5">
                            {isJa ? 'チケット一覧に戻る' : 'Back to Tickets'}
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/back:scale-x-100 group-focus-visible/back:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80"
                            />
                          </span>
                        </button>

                        <div className="flex items-center gap-4 shrink-0">
                          {activeTicket.diagnosticsText && (
                            <div ref={diagPopoverRef} className="relative shrink-0">
                              <button
                                type="button"
                                onClick={() => setDiagPopoverOpen((prev) => !prev)}
                                className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer select-none"
                              >
                                {isJa ? '診断情報' : 'Diagnostics'}
                              </button>
                              <AnimatePresence>
                                {diagPopoverOpen && (
                                  <motion.div
                                    initial={{ opacity: 0, y: -4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -4 }}
                                    transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                                    className="absolute right-0 top-6 z-20 w-[320px] sm:w-[400px] max-w-[85vw] p-3 bg-[#0C0C0E] border border-white/[0.12] shadow-2xl"
                                  >
                                    <pre className="text-xs font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap max-h-48">
                                      {activeTicket.diagnosticsText}
                                    </pre>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          )}

                          <button
                            type="button"
                            data-testid="ticket-save-transcript-btn"
                            onClick={() => handleSaveTranscript(activeTicket)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                            <span>{isJa ? '履歴を保存' : 'Save Log'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold tabular-nums text-[#F4F4F6] shrink-0">
                          {activeTicket.id}
                        </span>
                        <button
                          type="button"
                          aria-label={isJa ? 'チケット番号をコピー' : 'Copy ticket ID'}
                          onClick={() => void handleCopyTicketId(activeTicket.id)}
                          className="p-0.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                        >
                          {copiedId === activeTicket.id ? (
                            <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.2} />
                          ) : (
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                        <span className="text-[#52525B] shrink-0">·</span>
                        <h3 className="text-sm font-semibold text-[#E4E4E7] truncate">
                          {activeTicket.subject}
                        </h3>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold tabular-nums text-[#F4F4F6] shrink-0">
                          {activeTicket.id}
                        </span>
                        <button
                          type="button"
                          aria-label={isJa ? 'チケット番号をコピー' : 'Copy ticket ID'}
                          onClick={() => void handleCopyTicketId(activeTicket.id)}
                          className="p-0.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                        >
                          {copiedId === activeTicket.id ? (
                            <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.2} />
                          ) : (
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                        <span className="text-[#52525B] shrink-0">·</span>
                        <h3 className="text-sm font-semibold text-[#E4E4E7] truncate">
                          {activeTicket.subject}
                        </h3>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        {activeTicket.diagnosticsText && (
                          <div ref={diagPopoverRef} className="relative shrink-0">
                            <button
                              type="button"
                              onClick={() => setDiagPopoverOpen((prev) => !prev)}
                              className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer select-none"
                            >
                              {isJa ? '診断情報' : 'Diagnostics'}
                            </button>
                            <AnimatePresence>
                              {diagPopoverOpen && (
                                <motion.div
                                  initial={{ opacity: 0, y: -4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -4 }}
                                  transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                                  className="absolute right-0 top-6 z-20 w-[320px] sm:w-[400px] max-w-[85vw] p-3 bg-[#0C0C0E] border border-white/[0.12] shadow-2xl"
                                >
                                  <pre className="text-xs font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap max-h-48">
                                    {activeTicket.diagnosticsText}
                                  </pre>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        )}

                        <button
                          type="button"
                          data-testid="ticket-save-transcript-btn"
                          onClick={() => handleSaveTranscript(activeTicket)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                          <span>{isJa ? '履歴を保存' : 'Save Log'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Chat Message Area */}
                <div
                  ref={chatScrollRef}
                  className="flex-1 overflow-y-auto subtle-scrollbar px-5 py-5 space-y-4 bg-[#111113]/60"
                >
                  {timelineItems.map((item) => {
                    if (item.kind === 'event') {
                      const isResolvedEvent =
                        item.data.kind === 'user_resolved' || item.data.kind === 'auto_resolved';
                      const cleanedLabel = sanitizeSystemEventLabel(
                        isJa ? item.data.labelJa : item.data.labelEn
                      );
                      const reopenNotice = isResolvedEvent
                        ? formatReopenDeadlineNotice(item.data.createdAt, isJa)
                        : null;

                      return (
                        <div key={item.data.id} className="py-1.5 space-y-1.5">
                          <div className="flex items-center gap-3 text-xs text-[#8E8E96]">
                            <span className="h-px flex-1 bg-white/[0.06]" />
                            <span className="whitespace-nowrap">
                              {cleanedLabel} ·{' '}
                              <span className="tabular-nums">
                                {formatDateTime(item.data.createdAt, isJa)}
                              </span>
                            </span>
                            <span className="h-px flex-1 bg-white/[0.06]" />
                          </div>
                          {reopenNotice && (
                            <p
                              data-testid="ticket-reopen-deadline-notice"
                              className="text-center text-xs text-[#A1A1AA] tabular-nums"
                            >
                              {reopenNotice}
                            </p>
                          )}
                        </div>
                      );
                    }

                    const msg = item.data;
                    const isSupport = msg.sender === 'support';

                    if (isSupport) {
                      return (
                        <div key={msg.id} className="flex items-start gap-2.5 max-w-[82%]">
                          <div
                            aria-hidden="true"
                            className="w-7 h-7 rounded-full bg-[#FF5500]/15 border border-[#FF5500]/35 flex items-center justify-center text-[#FF5500] shrink-0 mt-0.5"
                          >
                            <Headset className="w-3.5 h-3.5" strokeWidth={1.9} />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs flex-wrap">
                              <span className="font-semibold text-[#FF5500]">
                                MOUSE DECK Support
                              </span>
                              <span
                                data-testid="ticket-official-badge"
                                className="inline-flex items-center gap-0.5 text-[11px] font-bold tracking-[0.06em] uppercase text-[#FF5500]"
                              >
                                <BadgeCheck className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                                <span>OFFICIAL</span>
                              </span>
                              <span className="tabular-nums text-[#8E8E96]">
                                {formatDateTime(msg.createdAt, isJa)}
                              </span>
                            </div>
                            <div className="bg-[#1B1B20] px-3.5 py-2.5 rounded-2xl rounded-tl-sm space-y-2">
                              {msg.body && (
                                <p className="text-[13px] leading-relaxed text-[#E4E4E7] whitespace-pre-wrap break-words">
                                  {msg.body}
                                </p>
                              )}
                              {msg.attachments.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {msg.attachments.map((att) => (
                                    <button
                                      key={att.id}
                                      type="button"
                                      onClick={() => setLightboxSrc(att.dataUrl)}
                                      className="w-24 h-24 bg-black/40 overflow-hidden cursor-pointer hover:opacity-90 transition-opacity"
                                    >
                                      <img
                                        src={att.dataUrl}
                                        alt={att.name}
                                        className="w-full h-full object-cover"
                                      />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={msg.id} className="flex flex-col items-end">
                        <div className="max-w-[80%] space-y-1">
                          <div className="bg-[#FF5500]/14 px-3.5 py-2.5 rounded-2xl rounded-tr-sm space-y-2">
                            {msg.body && (
                              <p className="text-[13px] leading-relaxed text-[#F4F4F6] whitespace-pre-wrap break-words">
                                {msg.body}
                              </p>
                            )}
                            {msg.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-2 justify-end">
                                {msg.attachments.map((att) => (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={() => setLightboxSrc(att.dataUrl)}
                                    className="w-24 h-24 bg-black/40 overflow-hidden cursor-pointer hover:opacity-90 transition-opacity"
                                  >
                                    <img
                                      src={att.dataUrl}
                                      alt={att.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-2 text-xs tabular-nums text-[#8E8E96]">
                            {msg.readByAdminAt && (
                              <span
                                data-testid={`ticket-msg-read-${msg.id}`}
                                className="text-xs font-medium text-[#A1A1AA]"
                              >
                                {isJa ? '既読' : 'Read'}
                              </span>
                            )}
                            <span>{formatDateTime(msg.createdAt, isJa)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Chat Input Bar */}
                {(() => {
                  const eff = computeEffectiveTicketStatus(activeTicket);
                  const isClosed = eff !== 'open';

                  return (
                    <form
                      onSubmit={handleSendReply}
                      className="px-4 py-3.5 border-t border-white/[0.08] bg-[#141417] space-y-3 shrink-0"
                    >
                      {eff === 'resolved_reopenable' && (
                        <div className="flex justify-center pt-0.5 pb-1">
                          <button
                            type="button"
                            data-testid="ticket-reopen-btn"
                            onClick={() => void reopenTicket(activeTicket.id)}
                            className="inline-flex items-center justify-center gap-2 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] font-bold px-8 py-3 text-sm rounded-none transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                          >
                            <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                            <span>{isJa ? 'チケットを再開する' : 'Reopen Ticket'}</span>
                          </button>
                        </div>
                      )}

                      {eff === 'resolved_final' && (
                        <p
                          data-testid="ticket-closed-final-notice"
                          className="text-center text-xs text-[#8E8E96] py-0.5"
                        >
                          {isJa ? 'クローズ済み（再開不可）' : 'Closed (cannot be reopened)'}
                        </p>
                      )}

                      {replyError && !isClosed && (
                        <p className="text-xs text-[#EF4444]" data-testid="ticket-reply-error">
                          {replyError}
                        </p>
                      )}

                      {!isClosed && replyAttachments.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          {replyAttachments.map((att) => (
                            <div
                              key={att.id}
                              className="relative w-12 h-12 bg-black/40 overflow-hidden"
                            >
                              <img
                                src={att.dataUrl}
                                alt={att.name}
                                onClick={() => setLightboxSrc(att.dataUrl)}
                                className="w-full h-full object-cover cursor-pointer"
                              />
                              <button
                                type="button"
                                aria-label={isJa ? '削除' : 'Remove'}
                                onClick={() =>
                                  setReplyAttachments((prev) =>
                                    prev.filter((a) => a.id !== att.id)
                                  )
                                }
                                className="absolute top-0 right-0 w-4 h-4 bg-black/80 text-white flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-2.5 h-2.5" strokeWidth={2} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        className={`flex items-end gap-2.5 transition-opacity duration-150 ${
                          isClosed ? 'opacity-40 pointer-events-none select-none' : ''
                        }`}
                      >
                        {/* Left + Button with Upload Image Popover */}
                        <div ref={replyPlusRef} className="relative shrink-0">
                          <input
                            ref={replyFileInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            disabled={isClosed}
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files?.length) {
                                void handleAddReplyFiles(e.target.files);
                              }
                              e.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            data-testid="ticket-reply-plus-btn"
                            disabled={isClosed || replyAttachments.length >= MAX_ATTACHMENTS}
                            aria-label={isJa ? '添付' : 'Attach'}
                            onClick={() => setReplyPlusOpen((prev) => !prev)}
                            className="w-9 h-9 flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Plus className="w-4 h-4" strokeWidth={2} />
                          </button>

                          <AnimatePresence>
                            {!isClosed && replyPlusOpen && (
                              <motion.div
                                initial={{ opacity: 0, scale: 0.97, y: 4 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.97, y: 4 }}
                                transition={{ duration: 0.15, ease: EASE_OUT_EXPO }}
                                className="absolute left-0 bottom-full mb-2 z-30 min-w-[168px] bg-[#18181C] border border-white/[0.12] py-1 shadow-xl origin-bottom-left"
                              >
                                <motion.button
                                  type="button"
                                  data-testid="ticket-reply-upload-image-btn"
                                  initial={{ opacity: 0, y: -4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.14, delay: 0.025, ease: EASE_OUT_EXPO }}
                                  onClick={() => {
                                    setReplyPlusOpen(false);
                                    replyFileInputRef.current?.click();
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                                >
                                  <ImagePlus className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.85} />
                                  <span>{isJa ? '画像をアップロード' : 'Upload Image'}</span>
                                </motion.button>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* Center Textarea (Enter = newline, Ctrl/Cmd+Enter = send) */}
                        <textarea
                          rows={2}
                          disabled={isClosed}
                          data-testid="ticket-reply-textarea"
                          value={replyBody}
                          onChange={(e) => {
                            setReplyBody(e.target.value);
                            if (replyError) setReplyError(null);
                          }}
                          onPaste={(e) => {
                            if (!isClosed) void handlePasteReplyImages(e);
                          }}
                          onKeyDown={(e) => {
                            if (!isClosed && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                              e.preventDefault();
                              void submitReply();
                            }
                          }}
                          className="flex-1 min-w-0 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] px-3 py-2 text-sm text-[#F4F4F6] focus:outline-none transition-colors resize-none leading-relaxed disabled:cursor-not-allowed"
                        />

                        {/* Right Send Button */}
                        <button
                          type="submit"
                          data-testid="ticket-reply-submit"
                          disabled={
                            isClosed ||
                            replyBusy ||
                            (!replyBody.trim() && replyAttachments.length === 0)
                          }
                          aria-label={isJa ? '送信' : 'Send'}
                          className="h-9 px-3.5 bg-[#FF5500] hover:bg-[#FF661A] rounded-none active:scale-[0.97] disabled:opacity-40 text-[#09090B] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" strokeWidth={2} />
                          <span>{isJa ? '送信' : 'Send'}</span>
                        </button>
                      </div>

                      {/* Quiet Status Action Row (only while open) */}
                      {eff === 'open' && (
                        <div className="flex items-center justify-end gap-4 pt-0.5">
                          <button
                            type="button"
                            data-testid="ticket-mark-resolved-btn"
                            onClick={() => void markTicketResolved(activeTicket.id)}
                            className="text-xs font-medium text-[#A1A1AA] hover:text-[#22C55E] transition-colors cursor-pointer"
                          >
                            {isJa ? '解決しました' : 'Mark as Resolved'}
                          </button>
                        </div>
                      )}
                    </form>
                  );
                })()}
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {/* Confirm Open Ticket Modal */}
      <AnimatePresence>
        {pendingOpenTicket && (
          <motion.div
            key="ticket-open-confirm-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-open-confirm-title"
            data-testid="ticket-open-confirm-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setPendingOpenTicket(null)}
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 px-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] bg-[#18181B] shadow-[0_24px_64px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
                <h3
                  id="ticket-open-confirm-title"
                  className="text-sm font-bold text-[#F4F4F6]"
                >
                  {isJa ? 'チケットを開く' : 'Open Ticket'}
                </h3>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  onClick={() => setPendingOpenTicket(null)}
                  className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <div className="p-5 space-y-5">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold tabular-nums text-[#A1A1AA]">
                    {pendingOpenTicket.id}
                  </div>
                  <div className="text-sm font-medium text-[#F4F4F6] leading-relaxed break-words">
                    {pendingOpenTicket.subject}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-5 pt-1">
                  <button
                    type="button"
                    data-testid="ticket-open-confirm-cancel"
                    onClick={() => setPendingOpenTicket(null)}
                    className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    {isJa ? 'キャンセル' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    data-testid="ticket-open-confirm-submit"
                    onClick={handleConfirmOpenTicket}
                    className="px-5 py-2 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer"
                  >
                    {isJa ? '開く' : 'Open'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Create Ticket Modal */}
      <CreateTicketModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        diagnosticsPreviewText={diagnosticsPreviewText}
        onCreated={(created) => {
          setPendingOpenTicket(null);
          setSelectedTicketId(created.id);
        }}
      />

      {/* Image Lightbox — top-right X only */}
      <AnimatePresence>
        {lightboxSrc && (
          <motion.div
            key="ticket-image-lightbox"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => setLightboxSrc(null)}
            className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center p-6"
          >
            <button
              type="button"
              aria-label={isJa ? '閉じる' : 'Close'}
              onClick={() => setLightboxSrc(null)}
              className="absolute top-5 right-5 p-2 text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
            <img
              src={lightboxSrc}
              alt=""
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[88vh] object-contain"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
