import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronDown,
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
import {
  computeEffectiveTicketStatus,
  getReopenDaysRemaining,
} from '../services/accountTicketApi';
import {
  SupportTicket,
  TicketAttachment,
  TicketCategory,
  TicketMessage,
  TicketSystemEvent,
} from '../types/accountTicket';

const MAX_ATTACHMENTS = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface SupportTicketWorkspaceProps {
  initialTicketId?: string | null;
  diagnosticsPreviewText: string;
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

async function readImageFilesAsAttachments(
  files: FileList | File[],
  existingCount: number
): Promise<TicketAttachment[]> {
  const slots = Math.max(0, MAX_ATTACHMENTS - existingCount);
  const picked = Array.from(files)
    .filter((f) => f.type.startsWith('image/') && f.size <= MAX_IMAGE_BYTES)
    .slice(0, slots);

  const results = await Promise.all(
    picked.map(
      (file) =>
        new Promise<TicketAttachment | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              resolve({
                id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                name: file.name || 'image.png',
                dataUrl: reader.result,
                sizeBytes: file.size,
              });
            } else {
              resolve(null);
            }
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        })
    )
  );
  return results.filter((item): item is TicketAttachment => Boolean(item));
}

export const SupportTicketWorkspace: React.FC<SupportTicketWorkspaceProps> = ({
  initialTicketId = null,
  diagnosticsPreviewText,
}) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const {
    user,
    tickets,
    quota,
    openSettingsModal,
    createTicket,
    replyToTicket,
    markTicketResolved,
    reopenTicket,
    markTicketRead,
  } = useAccount();

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    () => initialTicketId ?? tickets[0]?.id ?? null
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean>(() => Boolean(initialTicketId));
  const [createModalOpen, setCreateModalOpen] = useState(false);

  // Create modal state
  const [category, setCategory] = useState<Exclude<TicketCategory, 'admin'>>('bug');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [diagPreviewOpen, setDiagPreviewOpen] = useState(false);
  const [createPlusOpen, setCreatePlusOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reply composer state
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<TicketAttachment[]>([]);
  const [replyPlusOpen, setReplyPlusOpen] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  // Copy & Lightbox
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const createFileInputRef = useRef<HTMLInputElement | null>(null);
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);
  const createPlusRef = useRef<HTMLDivElement | null>(null);
  const replyPlusRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Sync deep-linked initialTicketId
  useEffect(() => {
    if (initialTicketId) {
      setSelectedTicketId(initialTicketId);
      setMobileDetailOpen(true);
      void markTicketRead(initialTicketId);
    }
  }, [initialTicketId, markTicketRead]);

  // Ensure a ticket is selected on desktop when tickets exist
  useEffect(() => {
    if (tickets.length === 0) {
      setSelectedTicketId(null);
      setMobileDetailOpen(false);
      return;
    }
    if (!selectedTicketId || !tickets.some((t) => t.id === selectedTicketId)) {
      setSelectedTicketId(tickets[0].id);
    }
  }, [tickets, selectedTicketId]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!createPlusOpen && !replyPlusOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (createPlusOpen && createPlusRef.current && !createPlusRef.current.contains(e.target as Node)) {
        setCreatePlusOpen(false);
      }
      if (replyPlusOpen && replyPlusRef.current && !replyPlusRef.current.contains(e.target as Node)) {
        setReplyPlusOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreatePlusOpen(false);
        setReplyPlusOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [createPlusOpen, replyPlusOpen]);

  // Escape closes create modal / lightbox
  useEffect(() => {
    if (!lightboxSrc && !createModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxSrc) {
        setLightboxSrc(null);
      } else if (createModalOpen && !submitting) {
        setCreateModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSrc, createModalOpen, submitting]);

  const activeTicket: SupportTicket | null = useMemo(() => {
    if (!selectedTicketId) return null;
    return tickets.find((t) => t.id === selectedTicketId) ?? null;
  }, [tickets, selectedTicketId]);

  // Auto-scroll chat to bottom when switching tickets or receiving new messages
  const activeMessageCount = activeTicket
    ? activeTicket.messages.length + activeTicket.events.length
    : 0;
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [activeTicket?.id, activeMessageCount]);

  const categoryLabels: Record<TicketCategory, string> = useMemo(
    () => ({
      bug: isJa ? '不具合報告' : 'Bug Report',
      device: isJa ? '対応デバイス追加リクエスト' : 'Device Request',
      feature: isJa ? '機能要望' : 'Feature Request',
      legal: isJa ? '権利・法的事項' : 'Legal & Rights',
      other: isJa ? 'その他' : 'Other',
      admin: isJa ? '運営からの連絡' : 'From Support',
    }),
    [isJa]
  );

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

  const renderStatusBadge = (ticket: SupportTicket) => {
    const eff = computeEffectiveTicketStatus(ticket);
    if (eff === 'open') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F4F6] whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-[#FF5500] shrink-0" />
          <span>{isJa ? '対応中' : 'Open'}</span>
        </span>
      );
    }
    if (eff === 'resolved_reopenable') {
      const days = getReopenDaysRemaining(ticket);
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D8] whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />
          <span>{isJa ? '解決済み' : 'Resolved'}</span>
          <span className="text-[11px] font-semibold tabular-nums text-[#8E8E96]">
            {isJa ? `あと ${days} 日再開可能` : `${days}d left`}
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E8E96] whitespace-nowrap">
        <span className="w-2 h-2 rounded-full bg-[#71717A] shrink-0" />
        <span>{isJa ? '解決済み（完了）' : 'Resolved'}</span>
      </span>
    );
  };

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

  const handleAddFiles = async (files: FileList | File[], target: 'create' | 'reply') => {
    if (target === 'create') {
      const next = await readImageFilesAsAttachments(files, attachments.length);
      if (next.length > 0) setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    } else {
      const next = await readImageFilesAsAttachments(files, replyAttachments.length);
      if (next.length > 0) {
        setReplyAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
      }
    }
  };

  const handlePasteImages = async (e: React.ClipboardEvent, target: 'create' | 'reply') => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleAddFiles(imageFiles, target);
    }
  };

  const openCreateModal = () => {
    setCreateError(null);
    setCreatePlusOpen(false);
    setDiagPreviewOpen(false);
    setCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim() || submitting) return;
    setCreateError(null);
    setSubmitting(true);
    try {
      const res = await createTicket({
        category,
        subject: subject.trim(),
        body: body.trim(),
        attachments,
        includeDiagnostics,
        diagnosticsText: includeDiagnostics ? diagnosticsPreviewText : null,
      });
      if (res.error === 'daily_limit_reached') {
        setCreateError(
          isJa
            ? '本日のチケット作成上限（5件）に達しました。'
            : 'Daily ticket limit (5/day) reached.'
        );
        return;
      }
      if (res.ticket) {
        setSubject('');
        setBody('');
        setAttachments([]);
        setCreateModalOpen(false);
        setSelectedTicketId(res.ticket.id);
        setMobileDetailOpen(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitReply = async () => {
    if (!activeTicket || (!replyBody.trim() && replyAttachments.length === 0) || replyBusy) return;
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

  const quotaLabel = isJa
    ? `1日5件まで作成可能（本日残り ${quota.remainingToday} 件）`
    : `Up to 5/day (${quota.remainingToday} remaining today)`;

  return (
    <div data-testid="support-ticket-workspace" className="space-y-5">
      {/* 0 Tickets: No prose, ONLY Create button + single quota text right beside it */}
      {tickets.length === 0 ? (
        <div className="flex flex-wrap items-center gap-4 py-2">
          <button
            type="button"
            data-testid="ticket-open-create-modal-btn"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
            <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
          </button>
          <span className="text-xs text-[#71717A] tabular-nums">{quotaLabel}</span>
        </div>
      ) : (
        <>
          {/* Top Bar: My Tickets + Create button + single quota text right beside it */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#F4F4F6]">
                {isJa ? 'マイチケット' : 'My Tickets'}
              </h2>
              <span className="text-xs font-semibold tabular-nums text-[#8E8E96]">
                ({tickets.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                data-testid="ticket-open-create-modal-btn"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
              </button>
              <span className="text-xs text-[#71717A] tabular-nums">{quotaLabel}</span>
            </div>
          </div>

          {/* 2-Pane Ticket List + Chat Bubble View */}
          <div className="border border-white/[0.09] bg-[#141417]/75 lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:h-[600px] overflow-hidden">
            {/* LEFT PANE: Ticket List */}
            <div
              className={`${
                mobileDetailOpen ? 'hidden lg:flex' : 'flex'
              } flex-col lg:border-r border-white/[0.08] overflow-y-auto subtle-scrollbar divide-y divide-white/[0.08]`}
            >
              {tickets.map((ticket) => {
                const isSelected = activeTicket?.id === ticket.id;
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    data-testid={`ticket-row-${ticket.id}`}
                    onClick={() => {
                      setSelectedTicketId(ticket.id);
                      setMobileDetailOpen(true);
                      setReplyError(null);
                      void markTicketRead(ticket.id);
                    }}
                    className={`group/ticket relative w-full px-4 py-3.5 text-left transition-colors duration-150 cursor-pointer border-l-2 ${
                      isSelected
                        ? 'border-l-[#FF5500] bg-white/[0.045]'
                        : 'border-l-transparent hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="relative inline-block pb-0.5 text-sm font-semibold tabular-nums text-[#F4F4F6]">
                        {ticket.id}
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left bg-[#F4F4F6]/80 transition-transform duration-200 ease-out ${
                            isSelected
                              ? 'scale-x-100 bg-[#FF5500]'
                              : 'scale-x-0 group-hover/ticket:scale-x-100'
                          }`}
                        />
                      </span>

                      <div className="flex items-center gap-2 shrink-0">
                        {ticket.unreadByUser && (
                          <span className="w-2 h-2 rounded-full bg-[#FF5500]" aria-label="Unread" />
                        )}
                        {renderStatusDot(ticket)}
                      </div>
                    </div>

                    <div className="mt-1.5 text-xs text-[#A1A1AA] truncate">{ticket.subject}</div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
                      <span className="truncate">{categoryLabels[ticket.category]}</span>
                      <span className="tabular-nums shrink-0">
                        {formatDateTime(ticket.updatedAt, isJa)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* RIGHT PANE: Chat Thread */}
            <div
              data-testid="ticket-detail-view"
              className={`${
                mobileDetailOpen ? 'flex' : 'hidden lg:flex'
              } flex-col min-w-0 min-h-[480px] lg:min-h-0 h-full bg-[#111113]/60`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.length && activeTicket) {
                  const eff = computeEffectiveTicketStatus(activeTicket);
                  if (eff !== 'resolved_final') {
                    void handleAddFiles(e.dataTransfer.files, 'reply');
                  }
                }
              }}
            >
              {activeTicket ? (
                <>
                  {/* Chat Header */}
                  <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#141417]/80 shrink-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setMobileDetailOpen(false)}
                          aria-label={isJa ? '一覧へ戻る' : 'Back to list'}
                          className="lg:hidden p-1 -ml-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                        <span className="text-sm font-semibold tabular-nums text-[#F4F4F6]">
                          {activeTicket.id}
                        </span>
                        <button
                          type="button"
                          aria-label={isJa ? 'チケット番号をコピー' : 'Copy ticket ID'}
                          onClick={() => void handleCopyTicketId(activeTicket.id)}
                          className="p-0.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                        >
                          {copiedId === activeTicket.id ? (
                            <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.2} />
                          ) : (
                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                        </button>
                        <span className="text-[#52525B]">·</span>
                        <span className="text-xs text-[#A1A1AA] truncate">
                          {categoryLabels[activeTicket.category]}
                        </span>
                      </div>

                      <div className="flex items-center gap-3.5 shrink-0">
                        <button
                          type="button"
                          data-testid="ticket-save-transcript-btn"
                          onClick={() => handleSaveTranscript(activeTicket)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3 h-3 shrink-0" strokeWidth={1.85} />
                          <span>{isJa ? '履歴を保存' : 'Save Log'}</span>
                        </button>
                        {renderStatusBadge(activeTicket)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-[#E4E4E7] truncate">
                        {activeTicket.subject}
                      </h3>
                      {activeTicket.diagnosticsText && (
                        <details className="relative shrink-0">
                          <summary className="text-[11px] text-[#8E8E96] hover:text-[#D4D4D8] cursor-pointer select-none list-none">
                            {isJa ? '診断情報' : 'Diagnostics'}
                          </summary>
                          <div className="absolute right-0 top-6 z-20 w-[320px] sm:w-[400px] max-w-[85vw] p-3 bg-[#0C0C0E] border border-white/[0.12] shadow-2xl">
                            <pre className="text-[11px] font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap max-h-48">
                              {activeTicket.diagnosticsText}
                            </pre>
                          </div>
                        </details>
                      )}
                    </div>
                  </div>

                  {/* Chat Message Area */}
                  <div
                    ref={chatScrollRef}
                    className="flex-1 overflow-y-auto subtle-scrollbar px-5 py-5 space-y-4"
                  >
                    {timelineItems.map((item) => {
                      if (item.kind === 'event') {
                        return (
                          <div
                            key={item.data.id}
                            className="flex items-center gap-3 text-[11px] text-[#71717A] py-1"
                          >
                            <span className="h-px flex-1 bg-white/[0.06]" />
                            <span className="whitespace-nowrap">
                              {isJa ? item.data.labelJa : item.data.labelEn} ·{' '}
                              <span className="tabular-nums">
                                {formatDateTime(item.data.createdAt, isJa)}
                              </span>
                            </span>
                            <span className="h-px flex-1 bg-white/[0.06]" />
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
                              <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
                                <span className="font-semibold text-[#FF5500]">
                                  MOUSE DECK Support
                                </span>
                                <span
                                  data-testid="ticket-official-badge"
                                  className="inline-flex items-center gap-0.5 text-[10px] font-bold tracking-[0.06em] uppercase text-[#FF5500]"
                                >
                                  <BadgeCheck className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                                  <span>OFFICIAL</span>
                                </span>
                                <span className="tabular-nums text-[#71717A]">
                                  {formatDateTime(msg.createdAt, isJa)}
                                </span>
                              </div>
                              <div className="bg-[#1B1B20] border border-white/[0.08] px-3.5 py-2.5 rounded-2xl rounded-tl-sm space-y-2">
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
                            <div className="bg-[#FF5500]/14 border border-[#FF5500]/30 px-3.5 py-2.5 rounded-2xl rounded-tr-sm space-y-2">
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
                            <div className="flex items-center justify-end gap-2 text-[11px] tabular-nums text-[#71717A]">
                              {msg.readByAdminAt && (
                                <span
                                  data-testid={`ticket-msg-read-${msg.id}`}
                                  className="text-[10px] font-medium text-[#8E8E96]"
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
                    if (eff === 'resolved_final') {
                      return (
                        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#141417]/60 text-xs text-[#8E8E96] shrink-0">
                          {isJa ? '解決済み（完了）' : 'Resolved (Closed)'}
                        </div>
                      );
                    }

                    return (
                      <form
                        onSubmit={handleSendReply}
                        className="px-4 py-3 border-t border-white/[0.08] bg-[#141417]/80 space-y-2.5 shrink-0"
                      >
                        {replyError && (
                          <p className="text-xs text-[#EF4444]" data-testid="ticket-reply-error">
                            {replyError}
                          </p>
                        )}

                        {replyAttachments.length > 0 && (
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

                        <div className="flex items-end gap-2.5">
                          {/* Left + Button with Upload Image Popover */}
                          <div ref={replyPlusRef} className="relative shrink-0">
                            <input
                              ref={replyFileInputRef}
                              type="file"
                              accept="image/*"
                              multiple
                              className="hidden"
                              onChange={(e) => {
                                if (e.target.files?.length) {
                                  void handleAddFiles(e.target.files, 'reply');
                                }
                                e.target.value = '';
                              }}
                            />
                            <button
                              type="button"
                              data-testid="ticket-reply-plus-btn"
                              disabled={replyAttachments.length >= MAX_ATTACHMENTS}
                              aria-label={isJa ? '添付' : 'Attach'}
                              onClick={() => setReplyPlusOpen((prev) => !prev)}
                              className="w-9 h-9 flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Plus className="w-4 h-4" strokeWidth={2} />
                            </button>

                            <AnimatePresence>
                              {replyPlusOpen && (
                                <motion.div
                                  initial={{ opacity: 0, y: 4 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: 4 }}
                                  transition={{ duration: 0.12 }}
                                  className="absolute left-0 bottom-full mb-2 z-30 min-w-[168px] bg-[#18181C] border border-white/[0.12] py-1 shadow-xl"
                                >
                                  <button
                                    type="button"
                                    data-testid="ticket-reply-upload-image-btn"
                                    onClick={() => {
                                      setReplyPlusOpen(false);
                                      replyFileInputRef.current?.click();
                                    }}
                                    className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                                  >
                                    <ImagePlus className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.85} />
                                    <span>{isJa ? '画像をアップロード' : 'Upload Image'}</span>
                                  </button>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>

                          {/* Center Textarea (Enter = newline, Ctrl/Cmd+Enter = send) */}
                          <textarea
                            rows={2}
                            data-testid="ticket-reply-textarea"
                            value={replyBody}
                            onChange={(e) => {
                              setReplyBody(e.target.value);
                              if (replyError) setReplyError(null);
                            }}
                            onPaste={(e) => void handlePasteImages(e, 'reply')}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                e.preventDefault();
                                void submitReply();
                              }
                            }}
                            className="flex-1 min-w-0 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] px-3 py-2 text-sm text-[#F4F4F6] focus:outline-none transition-colors resize-none leading-relaxed"
                          />

                          {/* Right Send Button */}
                          <button
                            type="submit"
                            data-testid="ticket-reply-submit"
                            disabled={
                              replyBusy || (!replyBody.trim() && replyAttachments.length === 0)
                            }
                            aria-label={isJa ? '送信' : 'Send'}
                            className="h-9 px-3.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-40 text-[#09090B] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" strokeWidth={2} />
                            <span>{isJa ? '送信' : 'Send'}</span>
                          </button>
                        </div>

                        {/* Quiet Status Action Row */}
                        <div className="flex items-center justify-end gap-4 pt-0.5">
                          {eff === 'open' && (
                            <button
                              type="button"
                              data-testid="ticket-mark-resolved-btn"
                              onClick={() => void markTicketResolved(activeTicket.id)}
                              className="text-xs font-medium text-[#8E8E96] hover:text-[#22C55E] transition-colors cursor-pointer"
                            >
                              {isJa ? '解決しました' : 'Mark as Resolved'}
                            </button>
                          )}
                          {eff === 'resolved_reopenable' && (
                            <button
                              type="button"
                              data-testid="ticket-reopen-btn"
                              onClick={() => void reopenTicket(activeTicket.id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#FF5500] hover:text-[#FF7733] transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" strokeWidth={1.8} />
                              <span>{isJa ? 'チケットを再開する' : 'Reopen Ticket'}</span>
                            </button>
                          )}
                        </div>
                      </form>
                    );
                  })()}
                </>
              ) : null}
            </div>
          </div>
        </>
      )}

      {/* Create New Ticket Modal (top-right X only) */}
      <AnimatePresence>
        {createModalOpen && (
          <motion.div
            key="ticket-create-modal-backdrop"
            role="dialog"
            aria-modal="true"
            data-testid="ticket-create-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => !submitting && setCreateModalOpen(false)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-4 py-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[580px] max-h-[88vh] flex flex-col bg-[#141417] border border-white/[0.12] shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <h2 className="text-base font-semibold text-[#F4F4F6]">
                  {isJa ? '新しいチケットを作成' : 'New Ticket'}
                </h2>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  disabled={submitting}
                  onClick={() => setCreateModalOpen(false)}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <form
                onSubmit={handleCreateSubmit}
                data-testid="ticket-create-form"
                className="flex-1 overflow-y-auto subtle-scrollbar px-6 py-5 space-y-5"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) {
                    void handleAddFiles(e.dataTransfer.files, 'create');
                  }
                }}
              >
                {/* Notification Email Row */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06] text-xs">
                  <div className="text-[#A1A1AA] truncate">
                    {isJa ? '通知先：' : 'Notify: '}
                    <span className="text-[#F4F4F6] font-medium">{user.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCreateModalOpen(false);
                      openSettingsModal('account');
                    }}
                    className="text-xs text-[#8E8E96] hover:text-[#FF5500] transition-colors cursor-pointer shrink-0"
                  >
                    {isJa ? '変更' : 'Change'}
                  </button>
                </div>

                {/* Category */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? 'カテゴリー' : 'Category'}
                  </label>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    {(['bug', 'device', 'feature', 'legal', 'other'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`pb-1 text-xs border-b transition-colors cursor-pointer ${
                          category === cat
                            ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                            : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {categoryLabels[cat]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Subject */}
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? '件名' : 'Subject'}
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    data-testid="ticket-create-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full bg-[#111113] border border-white/[0.12] focus:border-[#FF5500] px-3 py-2 text-sm text-[#F4F4F6] focus:outline-none transition-colors"
                  />
                </label>

                {/* Body */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? 'お問い合わせ内容' : 'Message'}
                  </label>
                  <textarea
                    required
                    rows={5}
                    data-testid="ticket-create-body"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    onPaste={(e) => void handlePasteImages(e, 'create')}
                    className="w-full bg-[#111113] border border-white/[0.12] focus:border-[#FF5500] p-3 text-sm text-[#F4F4F6] focus:outline-none transition-colors resize-y"
                  />

                  {/* Simple + Button -> Upload Image Popover + Thumbnails */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    <div ref={createPlusRef} className="relative">
                      <input
                        ref={createFileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            void handleAddFiles(e.target.files, 'create');
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        data-testid="ticket-create-plus-btn"
                        disabled={attachments.length >= MAX_ATTACHMENTS}
                        aria-label={isJa ? '添付' : 'Attach'}
                        onClick={() => setCreatePlusOpen((prev) => !prev)}
                        className="w-8 h-8 flex items-center justify-center border border-white/[0.12] hover:border-white/30 text-[#A1A1AA] hover:text-[#F4F4F6] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" strokeWidth={2} />
                      </button>

                      <AnimatePresence>
                        {createPlusOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 4 }}
                            transition={{ duration: 0.12 }}
                            className="absolute left-0 top-full mt-1.5 z-30 min-w-[168px] bg-[#18181C] border border-white/[0.12] py-1 shadow-xl"
                          >
                            <button
                              type="button"
                              data-testid="ticket-create-upload-image-btn"
                              onClick={() => {
                                setCreatePlusOpen(false);
                                createFileInputRef.current?.click();
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                            >
                              <ImagePlus className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.85} />
                              <span>{isJa ? '画像をアップロード' : 'Upload Image'}</span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {attachments.map((att) => (
                      <div key={att.id} className="relative w-12 h-12 bg-black/40 overflow-hidden">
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
                            setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                          }
                          className="absolute top-0 right-0 w-4 h-4 bg-black/80 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" strokeWidth={2} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Diagnostics Inline Row: Label -> Solid Toggle -> Preview Link */}
                <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-semibold text-[#D4D4D8]">
                      {isJa ? '診断情報を添付' : 'Attach Diagnostics'}
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeDiagnostics}
                      data-testid="ticket-diagnostics-toggle"
                      onClick={() => setIncludeDiagnostics((prev) => !prev)}
                      className={`relative inline-flex items-center w-9 h-5 rounded-full transition-colors duration-150 cursor-pointer shrink-0 ${
                        includeDiagnostics ? 'bg-[#FF5500]' : 'bg-white/[0.16]'
                      }`}
                    >
                      <span
                        className={`inline-block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                          includeDiagnostics ? 'translate-x-[19px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </button>

                    {includeDiagnostics && (
                      <button
                        type="button"
                        data-testid="ticket-diagnostics-preview-btn"
                        onClick={() => setDiagPreviewOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 text-[11px] text-[#8E8E96] hover:text-[#D4D4D8] transition-colors cursor-pointer"
                      >
                        <span>
                          {isJa ? '添付される診断情報を確認' : 'Preview diagnostics'}
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform duration-150 ${
                            diagPreviewOpen ? 'rotate-180' : ''
                          }`}
                          strokeWidth={1.75}
                        />
                      </button>
                    )}
                  </div>

                  {includeDiagnostics && diagPreviewOpen && (
                    <pre className="p-3 bg-[#0C0C0E] text-[11px] font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap">
                      {diagnosticsPreviewText}
                    </pre>
                  )}
                </div>

                {createError && <p className="text-xs text-[#EF4444]">{createError}</p>}

                <div className="flex items-center justify-end pt-2">
                  <button
                    type="submit"
                    data-testid="ticket-create-submit"
                    disabled={
                      submitting || quota.remainingToday <= 0 || !subject.trim() || !body.trim()
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-40 text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Send className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>{isJa ? 'チケットを送信' : 'Submit Ticket'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
