import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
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

  const [mode, setMode] = useState<'list' | 'create' | 'detail'>(() =>
    initialTicketId ? 'detail' : 'list'
  );
  const [activeTicketId, setActiveTicketId] = useState<string | null>(initialTicketId);

  // Create form state
  const [category, setCategory] = useState<Exclude<TicketCategory, 'admin'>>('bug');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [diagPreviewOpen, setDiagPreviewOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reply form state
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<TicketAttachment[]>([]);
  const [replyBusy, setReplyBusy] = useState(false);

  // Copy Ticket ID & Lightbox
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const createFileInputRef = useRef<HTMLInputElement | null>(null);
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync deep-linked initialTicketId
  useEffect(() => {
    if (initialTicketId) {
      setActiveTicketId(initialTicketId);
      setMode('detail');
      void markTicketRead(initialTicketId);
    }
  }, [initialTicketId, markTicketRead]);

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSrc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSrc]);

  const activeTicket: SupportTicket | null = useMemo(() => {
    if (!activeTicketId) return null;
    return tickets.find((t) => t.id === activeTicketId) ?? null;
  }, [tickets, activeTicketId]);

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

  const renderStatusIndicator = (ticket: SupportTicket) => {
    const eff = computeEffectiveTicketStatus(ticket);
    if (eff === 'open') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F4F6]">
          <span className="w-2 h-2 rounded-full bg-[#FF5500] shrink-0" />
          <span>{isJa ? '対応中' : 'Open'}</span>
        </span>
      );
    }
    if (eff === 'resolved_reopenable') {
      const days = getReopenDaysRemaining(ticket);
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D8]">
          <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />
          <span>{isJa ? '解決済み（再開可能）' : 'Resolved (Reopenable)'}</span>
          <span className="text-[11px] font-semibold tabular-nums text-[#8E8E96]">
            {isJa ? `あと ${days} 日再開可能` : `${days}d left to reopen`}
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E8E96]">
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

  const handleAddFiles = async (
    files: FileList | File[],
    target: 'create' | 'reply'
  ) => {
    if (target === 'create') {
      const next = await readImageFilesAsAttachments(files, attachments.length);
      if (next.length > 0) setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    } else {
      const next = await readImageFilesAsAttachments(files, replyAttachments.length);
      if (next.length > 0) setReplyAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    }
  };

  const handlePasteImages = async (
    e: React.ClipboardEvent,
    target: 'create' | 'reply'
  ) => {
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
            ? '本日のチケット作成上限（5件）に達しました。明日あらためてお試しください。'
            : 'Daily ticket limit (5 per day) reached. Please try again tomorrow.'
        );
        return;
      }
      if (res.ticket) {
        setSubject('');
        setBody('');
        setAttachments([]);
        setActiveTicketId(res.ticket.id);
        setMode('detail');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || (!replyBody.trim() && replyAttachments.length === 0) || replyBusy) return;
    setReplyBusy(true);
    try {
      await replyToTicket(activeTicket.id, replyBody.trim(), replyAttachments);
      setReplyBody('');
      setReplyAttachments([]);
    } finally {
      setReplyBusy(false);
    }
  };

  // Merge messages and system events into chronological timeline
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
    <div data-testid="support-ticket-workspace" className="space-y-6">
      {/* Top Workspace Tabs (List vs Create) when not in Detail */}
      {mode !== 'detail' && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-6">
            <button
              type="button"
              data-testid="tickets-tab-list"
              onClick={() => setMode('list')}
              className={`relative pb-1 text-sm font-semibold transition-colors cursor-pointer ${
                mode === 'list' ? 'text-[#F4F4F6]' : 'text-[#8E8E96] hover:text-[#D4D4D8]'
              }`}
            >
              <span>
                {isJa ? 'マイチケット' : 'My Tickets'}
                <span className="ml-1.5 text-xs font-semibold tabular-nums text-[#8E8E96]">
                  ({tickets.length})
                </span>
              </span>
              {mode === 'list' && (
                <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#FF5500]" />
              )}
            </button>

            <button
              type="button"
              data-testid="tickets-tab-create"
              onClick={() => setMode('create')}
              className={`relative pb-1 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'create' ? 'text-[#F4F4F6]' : 'text-[#8E8E96] hover:text-[#D4D4D8]'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={2} />
              <span>{isJa ? '新しいチケットを作成' : 'New Ticket'}</span>
              {mode === 'create' && (
                <span className="absolute left-0 right-0 -bottom-[13px] h-[2px] bg-[#FF5500]" />
              )}
            </button>
          </div>

          <span className="text-xs text-[#71717A] tabular-nums">
            {isJa
              ? `1日5件まで作成可能（本日残り ${quota.remainingToday} 件）`
              : `Up to 5/day (${quota.remainingToday} remaining today)`}
          </span>
        </div>
      )}

      {/* VIEW 1: TICKET LIST */}
      {mode === 'list' && (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-[#8E8E96]">
                {isJa ? '作成済みのサポートチケットはまだありません。' : 'You have no support tickets yet.'}
              </p>
              <button
                type="button"
                onClick={() => setMode('create')}
                className="px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer"
              >
                {isJa ? '新しいチケットを作成' : 'Create a Ticket'}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {tickets.map((ticket, idx) => (
                <motion.button
                  key={ticket.id}
                  type="button"
                  data-testid={`ticket-row-${ticket.id}`}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16, delay: Math.min(idx * 0.025, 0.2), ease: 'easeOut' }}
                  onClick={() => {
                    setActiveTicketId(ticket.id);
                    setMode('detail');
                    void markTicketRead(ticket.id);
                  }}
                  className="w-full py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <span className="font-semibold tabular-nums text-[#8E8E96]">{ticket.id}</span>
                      <span className="text-[#71717A]">·</span>
                      <span className="text-[#A1A1AA]">{categoryLabels[ticket.category]}</span>
                      {ticket.unreadByUser && (
                        <span className="w-2 h-2 rounded-full bg-[#FF5500]" aria-label="Unread" />
                      )}
                    </div>
                    <div className="text-sm sm:text-[15px] font-semibold text-[#F4F4F6] truncate">
                      {ticket.subject}
                    </div>
                  </div>
                  <div className="flex flex-col sm:items-end gap-1 shrink-0">
                    {renderStatusIndicator(ticket)}
                    <span className="text-[11px] tabular-nums text-[#71717A]">
                      {formatDateTime(ticket.updatedAt, isJa)}
                    </span>
                  </div>
                </motion.button>
              ))}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-[#71717A] pt-2">
            {isJa
              ? '対応中のチケットは最終メッセージから7日間返信がないと自動で解決済みに切り替わります。解決済みから7日以内であればいつでも再開できます。'
              : 'Open tickets auto-resolve after 7 days without a reply, and can be reopened within 7 days of resolution.'}
          </p>
        </div>
      )}

      {/* VIEW 2: CREATE NEW TICKET */}
      {mode === 'create' && (
        <form onSubmit={handleCreateSubmit} className="space-y-6" data-testid="ticket-create-form">
          {/* Account notification email notice (NO email input field) */}
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-b border-white/[0.06] text-xs">
            <div className="text-[#A1A1AA]">
              {isJa ? '通知先メールアドレス：' : 'Notification email: '}
              <span className="text-[#F4F4F6] font-medium">{user.email}</span>
            </div>
            <button
              type="button"
              onClick={openSettingsModal}
              className="text-xs text-[#8E8E96] hover:text-[#FF5500] transition-colors cursor-pointer"
            >
              {isJa ? '変更' : 'Change'}
            </button>
          </div>

          {/* 5 Categories */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#D4D4D8]">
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
            <span className="text-xs font-semibold text-[#D4D4D8]">{isJa ? '件名' : 'Subject'}</span>
            <input
              type="text"
              required
              maxLength={120}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={isJa ? 'お問い合わせの概要を入力' : 'Brief summary of your issue or request'}
              className="w-full bg-transparent border-b border-white/[0.16] focus:border-[#FF5500] py-2 text-sm text-[#F4F4F6] placeholder-[#52525B] focus:outline-none transition-colors"
            />
          </label>

          {/* Body with Ctrl+V & Drag-and-Drop support */}
          <div
            className="space-y-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) void handleAddFiles(e.dataTransfer.files, 'create');
            }}
          >
            <label className="block text-xs font-semibold text-[#D4D4D8]">
              {isJa ? 'お問い合わせ内容' : 'Message'}
            </label>
            <textarea
              required
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onPaste={(e) => void handlePasteImages(e, 'create')}
              placeholder={
                isJa
                  ? '状況や再現手順などを詳しくご記入ください（スクリーンショットは Ctrl+V またはドラッグ&ドロップで最大3枚まで添付可能）'
                  : 'Describe the issue or request (paste screenshots with Ctrl+V or drag & drop, up to 3 images)'
              }
              className="w-full bg-white/[0.02] border border-white/[0.1] focus:border-[#FF5500] p-3 text-sm text-[#F4F4F6] placeholder-[#52525B] focus:outline-none transition-colors resize-y"
            />

            {/* Image attachments bar */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <input
                ref={createFileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleAddFiles(e.target.files, 'create');
                  e.target.value = '';
                }}
              />
              {attachments.length < MAX_ATTACHMENTS && (
                <button
                  type="button"
                  onClick={() => createFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    {isJa
                      ? `画像を添付（${attachments.length} / ${MAX_ATTACHMENTS}）`
                      : `Attach images (${attachments.length} / ${MAX_ATTACHMENTS})`}
                  </span>
                </button>
              )}

              {attachments.map((att) => (
                <div key={att.id} className="relative group w-14 h-14 bg-black/40 overflow-hidden">
                  <img
                    src={att.dataUrl}
                    alt={att.name}
                    onClick={() => setLightboxSrc(att.dataUrl)}
                    className="w-full h-full object-cover cursor-pointer"
                  />
                  <button
                    type="button"
                    aria-label={isJa ? '添付を削除' : 'Remove attachment'}
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/80 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" strokeWidth={2} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* MOUSE DECK Diagnostics Toggle (Solid fill + white thumb, default ON) */}
          <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#D4D4D8]">
                  {isJa ? 'MOUSE DECK Diagnostics（診断情報）を添付' : 'Attach MOUSE DECK Diagnostics'}
                </div>
                <p className="text-[11px] text-[#71717A]">
                  {isJa
                    ? 'アプリバージョン・接続デバイス・OS情報を含めると原因調査がスムーズになります。'
                    : 'Includes app version, connected device, and OS details for faster troubleshooting.'}
                </p>
              </div>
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
            </div>

            {includeDiagnostics && (
              <div>
                <button
                  type="button"
                  onClick={() => setDiagPreviewOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#8E8E96] hover:text-[#D4D4D8] transition-colors cursor-pointer"
                >
                  <span>{isJa ? '添付される診断情報を確認' : 'Preview diagnostics'}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${diagPreviewOpen ? 'rotate-180' : ''}`}
                    strokeWidth={1.75}
                  />
                </button>
                {diagPreviewOpen && (
                  <pre className="mt-2 p-3 bg-[#0C0C0E] text-[11px] font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap">
                    {diagnosticsPreviewText}
                  </pre>
                )}
              </div>
            )}
          </div>

          {createError && <p className="text-xs text-[#EF4444]">{createError}</p>}

          <div className="flex items-center justify-between gap-4 pt-2">
            <span className="text-xs text-[#71717A] tabular-nums">
              {isJa
                ? `1日5件まで作成可能（本日残り ${quota.remainingToday} 件）`
                : `Up to 5/day (${quota.remainingToday} remaining today)`}
            </span>
            <button
              type="submit"
              data-testid="ticket-create-submit"
              disabled={submitting || quota.remainingToday <= 0 || !subject.trim() || !body.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-40 text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" strokeWidth={2} />
              <span>{isJa ? 'チケットを送信' : 'Submit Ticket'}</span>
            </button>
          </div>
        </form>
      )}

      {/* VIEW 3: TICKET DETAIL (CHAT THREAD) */}
      {mode === 'detail' && activeTicket && (
        <div data-testid="ticket-detail-view" className="space-y-6">
          {/* Header */}
          <div className="pb-4 border-b border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode('list');
                  setActiveTicketId(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{isJa ? 'チケット一覧へ戻る' : 'Back to Tickets'}</span>
              </button>

              {renderStatusIndicator(activeTicket)}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#8E8E96]">
                <span className="font-semibold tabular-nums text-[#D4D4D8]">{activeTicket.id}</span>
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
                <span>·</span>
                <span>{categoryLabels[activeTicket.category]}</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#F4F4F6]">{activeTicket.subject}</h2>
            </div>
          </div>

          {/* Timeline: Messages + Subtle 1-line System Events */}
          <div className="space-y-5">
            {timelineItems.map((item) => {
              if (item.kind === 'event') {
                return (
                  <div
                    key={item.data.id}
                    className="flex items-center gap-3 text-[11px] text-[#71717A] py-0.5"
                  >
                    <span className="h-px flex-1 bg-white/[0.06]" />
                    <span>
                      {isJa ? item.data.labelJa : item.data.labelEn} ·{' '}
                      <span className="tabular-nums">{formatDateTime(item.data.createdAt, isJa)}</span>
                    </span>
                    <span className="h-px flex-1 bg-white/[0.06]" />
                  </div>
                );
              }

              const msg = item.data;
              const isSupport = msg.sender === 'support';
              return (
                <div
                  key={msg.id}
                  className={`pl-4 border-l-2 space-y-2 ${
                    isSupport ? 'border-[#FF5500]' : 'border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold ${isSupport ? 'text-[#FF5500]' : 'text-[#F4F4F6]'}`}>
                        {isSupport ? 'MOUSE DECK Support' : isJa ? 'あなた' : 'You'}
                      </span>
                      {isSupport && (
                        <span className="text-[10px] font-semibold text-[#FF5500]/90">
                          {isJa ? '公式サポート' : 'Official'}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] tabular-nums text-[#71717A]">
                      {formatDateTime(msg.createdAt, isJa)}
                    </span>
                  </div>

                  {msg.body && (
                    <p className="text-sm leading-relaxed text-[#D4D4D8] whitespace-pre-wrap">
                      {msg.body}
                    </p>
                  )}

                  {msg.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      {msg.attachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => setLightboxSrc(att.dataUrl)}
                          className="w-24 h-24 bg-black/40 overflow-hidden cursor-pointer hover:opacity-90 transition-opacity"
                        >
                          <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Attached Diagnostics Preview if present */}
          {activeTicket.diagnosticsText && (
            <details className="pt-2 border-t border-white/[0.06] text-xs">
              <summary className="text-[#8E8E96] hover:text-[#D4D4D8] cursor-pointer select-none">
                {isJa ? '添付された MOUSE DECK Diagnostics' : 'Attached MOUSE DECK Diagnostics'}
              </summary>
              <pre className="mt-2 p-3 bg-[#0C0C0E] text-[11px] font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap">
                {activeTicket.diagnosticsText}
              </pre>
            </details>
          )}

          {/* Reply / Resolve / Reopen Actions */}
          {(() => {
            const eff = computeEffectiveTicketStatus(activeTicket);
            if (eff === 'resolved_final') {
              return (
                <div className="pt-4 border-t border-white/[0.08] text-xs text-[#8E8E96]">
                  {isJa
                    ? 'このチケットは解決済み（完了）のため、返信および再開はできません。新たに確認したい事項がある場合は新しいチケットを作成してください。'
                    : 'This ticket is permanently resolved and read-only. Please open a new ticket for further inquiries.'}
                </div>
              );
            }

            return (
              <form
                onSubmit={handleSendReply}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) void handleAddFiles(e.dataTransfer.files, 'reply');
                }}
                className="pt-4 border-t border-white/[0.08] space-y-3"
              >
                {eff === 'resolved_reopenable' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                    <span>
                      {isJa
                        ? `現在解決済みです（あと ${getReopenDaysRemaining(activeTicket)} 日以内であれば返信またはボタンから再開できます）。`
                        : `Resolved (${getReopenDaysRemaining(activeTicket)}d left to reopen via reply or button).`}
                    </span>
                    <button
                      type="button"
                      data-testid="ticket-reopen-btn"
                      onClick={() => void reopenTicket(activeTicket.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF5500] hover:text-[#FF7733] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{isJa ? 'チケットを再開する' : 'Reopen Ticket'}</span>
                    </button>
                  </div>
                )}

                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  onPaste={(e) => void handlePasteImages(e, 'reply')}
                  placeholder={
                    isJa
                      ? '返信を入力（画像は Ctrl+V またはドラッグ&ドロップで最大3枚添付可能）'
                      : 'Write a reply (paste or drop up to 3 images)'
                  }
                  className="w-full bg-white/[0.02] border border-white/[0.1] focus:border-[#FF5500] p-3 text-sm text-[#F4F4F6] placeholder-[#52525B] focus:outline-none transition-colors resize-y"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={replyFileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) void handleAddFiles(e.target.files, 'reply');
                        e.target.value = '';
                      }}
                    />
                    {replyAttachments.length < MAX_ATTACHMENTS && (
                      <button
                        type="button"
                        onClick={() => replyFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>
                          {isJa
                            ? `画像 (${replyAttachments.length}/${MAX_ATTACHMENTS})`
                            : `Images (${replyAttachments.length}/${MAX_ATTACHMENTS})`}
                        </span>
                      </button>
                    )}

                    {replyAttachments.map((att) => (
                      <div key={att.id} className="relative w-10 h-10 bg-black/40 overflow-hidden">
                        <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setReplyAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                          className="absolute top-0 right-0 w-4 h-4 bg-black/80 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" strokeWidth={2} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-4">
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

                    <button
                      type="submit"
                      data-testid="ticket-reply-submit"
                      disabled={replyBusy || (!replyBody.trim() && replyAttachments.length === 0)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#FF661A] disabled:opacity-40 text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Send className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>{eff === 'resolved_reopenable' ? (isJa ? '再開して送信' : 'Reopen & Send') : isJa ? '返信を送信' : 'Send Reply'}</span>
                    </button>
                  </div>
                </div>
              </form>
            );
          })()}

          <p className="text-[11px] leading-relaxed text-[#71717A]">
            {isJa
              ? '※ 7日間返信がない場合は自動で解決済みに切り替わり、解決済みから7日以内であればいつでも再開できます。'
              : '* Tickets auto-resolve after 7 days of inactivity and can be reopened within 7 days of resolution.'}
          </p>
        </div>
      )}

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
