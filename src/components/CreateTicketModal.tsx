import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, ImagePlus, Plus, Send, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { SupportTicket, TicketAttachment, TicketCategory } from '../types/accountTicket';

const MAX_ATTACHMENTS = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const TICKET_CREATE_CATEGORIES: ReadonlyArray<Exclude<TicketCategory, 'admin'>> = [
  'bug',
  'device',
  'feature',
  'account',
  'legal',
  'other',
] as const;

export function getTicketCategoryLabels(isJa: boolean): Record<TicketCategory, string> {
  return {
    bug: isJa ? '不具合報告' : 'Bug Report',
    device: isJa ? '対応デバイス追加リクエスト' : 'Device Request',
    feature: isJa ? '機能要望' : 'Feature Request',
    account: isJa ? 'アカウント・ログイン' : 'Account & Sign-In',
    legal: isJa ? '権利・法的事項' : 'Legal & Rights',
    other: isJa ? 'その他' : 'Other',
    admin: isJa ? '運営からの連絡' : 'From Support',
  };
}

export async function readImageFilesAsTicketAttachments(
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

export interface CreateTicketModalProps {
  open: boolean;
  onClose: () => void;
  diagnosticsPreviewText: string;
  onCreated?: (ticket: SupportTicket) => void;
}

export const CreateTicketModal: React.FC<CreateTicketModalProps> = ({
  open,
  onClose,
  diagnosticsPreviewText,
  onCreated,
}) => {
  const { lang } = useI18n();
  const isJa = lang === 'ja';
  const { user, quota, openAccountSettings, createTicket } = useAccount();

  const [category, setCategory] = useState<Exclude<TicketCategory, 'admin'>>('bug');
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [diagPreviewOpen, setDiagPreviewOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusRef = useRef<HTMLDivElement | null>(null);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);
  const categoryTriggerRef = useRef<HTMLButtonElement | null>(null);

  const categoryLabels = useMemo(() => getTicketCategoryLabels(isJa), [isJa]);

  // Reset transient UI state whenever modal opens
  useEffect(() => {
    if (open) {
      setError(null);
      setPlusOpen(false);
      setCategoryDropdownOpen(false);
      setDiagPreviewOpen(false);
    }
  }, [open]);

  // Outside click / Escape for dropdown & plus menu
  useEffect(() => {
    if (!plusOpen && !categoryDropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (plusOpen && plusRef.current && !plusRef.current.contains(e.target as Node)) {
        setPlusOpen(false);
      }
      if (
        categoryDropdownOpen &&
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(e.target as Node)
      ) {
        setCategoryDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (categoryDropdownOpen) {
          setCategoryDropdownOpen(false);
          categoryTriggerRef.current?.focus();
        }
        if (plusOpen) {
          setPlusOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [plusOpen, categoryDropdownOpen]);

  // Escape closes lightbox or modal
  useEffect(() => {
    if (!open && !lightboxSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxSrc) {
        setLightboxSrc(null);
      } else if (open && !submitting && !categoryDropdownOpen && !plusOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, lightboxSrc, submitting, categoryDropdownOpen, plusOpen, onClose]);

  const handleAddFiles = async (files: FileList | File[]) => {
    const next = await readImageFilesAsTicketAttachments(files, attachments.length);
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    }
  };

  const handlePasteImages = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleAddFiles(imageFiles);
    }
  };

  const handleCategoryTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (submitting) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = TICKET_CREATE_CATEGORIES.indexOf(category);
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const nextIdx =
        (idx + delta + TICKET_CREATE_CATEGORIES.length) % TICKET_CREATE_CATEGORIES.length;
      setCategory(TICKET_CREATE_CATEGORIES[nextIdx]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setCategoryDropdownOpen((prev) => !prev);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim() || submitting) return;
    setError(null);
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
      if (res.error === 'daily_limit' || res.error === 'daily_limit_reached') {
        setError(
          isJa
            ? '本日のチケット作成上限（1日5件）に達しました。時間をおいて再度お試しください。'
            : "You have reached today's ticket limit (5 per day). Please try again later."
        );
        return;
      }
      if (res.error === 'ticket_blocked') {
        setError(
          isJa
            ? '現在このアカウントからの新規チケット作成は制限されています。'
            : 'Creating new support tickets is currently restricted for this account.'
        );
        return;
      }
      if (res.ticket) {
        setSubject('');
        setBody('');
        setAttachments([]);
        setCategory('bug');
        setCategoryDropdownOpen(false);
        onClose();
        onCreated?.(res.ticket);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) return null;

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            key="ticket-create-modal-backdrop"
            role="dialog"
            aria-modal="true"
            data-testid="ticket-create-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            onClick={() => !submitting && onClose()}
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
              {/* Header — top-right X only */}
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <h2 className="text-base font-semibold text-[#F4F4F6]">
                  {isJa ? '新しいチケットを作成' : 'New Ticket'}
                </h2>
                <button
                  type="button"
                  aria-label={isJa ? '閉じる' : 'Close'}
                  disabled={submitting}
                  onClick={onClose}
                  className="p-1 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              <form
                onSubmit={handleSubmit}
                data-testid="ticket-create-form"
                className="flex-1 overflow-y-auto subtle-scrollbar px-6 py-5 space-y-5"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) {
                    void handleAddFiles(e.dataTransfer.files);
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
                      onClose();
                      openAccountSettings('account');
                    }}
                    className="text-xs text-[#8E8E96] hover:text-[#FF5500] transition-colors cursor-pointer shrink-0"
                  >
                    {isJa ? '変更' : 'Change'}
                  </button>
                </div>

                {/* Category Dropdown */}
                <div className="space-y-1.5" ref={categoryDropdownRef}>
                  <label
                    id="ticket-category-label"
                    htmlFor="ticket-category-trigger"
                    className="block text-xs font-semibold text-[#D4D4D8]"
                  >
                    {isJa ? 'カテゴリー' : 'Category'}
                  </label>
                  <div className="relative">
                    <button
                      ref={categoryTriggerRef}
                      id="ticket-category-trigger"
                      type="button"
                      disabled={submitting}
                      aria-haspopup="listbox"
                      aria-expanded={categoryDropdownOpen}
                      aria-labelledby="ticket-category-label ticket-category-trigger"
                      data-testid="ticket-create-category-select"
                      onClick={() => setCategoryDropdownOpen((prev) => !prev)}
                      onKeyDown={handleCategoryTriggerKeyDown}
                      className={`w-full h-10 px-3 bg-[#111113] border text-sm text-[#F4F4F6] flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer disabled:opacity-50 focus:outline-none ${
                        categoryDropdownOpen
                          ? 'border-[#FF5500]'
                          : 'border-white/[0.12] hover:border-white/25 focus:border-[#FF5500]'
                      }`}
                    >
                      <span className="truncate">{categoryLabels[category]}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#8E8E96] shrink-0 transition-transform duration-150 ${
                          categoryDropdownOpen ? 'rotate-180 text-[#FF5500]' : ''
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>

                    <AnimatePresence>
                      {categoryDropdownOpen && (
                        <motion.ul
                          key="ticket-category-listbox"
                          role="listbox"
                          aria-labelledby="ticket-category-label"
                          data-testid="ticket-create-category-listbox"
                          initial={{ opacity: 0, scale: 0.97, y: -4 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.97, y: -4 }}
                          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                          className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 border border-white/[0.14] bg-[#141417] shadow-2xl py-1 origin-top"
                        >
                          {TICKET_CREATE_CATEGORIES.map((cat, idx) => {
                            const selected = category === cat;
                            return (
                              <motion.li
                                key={cat}
                                role="presentation"
                                initial={{ opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                  duration: 0.14,
                                  delay: idx * 0.025,
                                  ease: EASE_OUT_EXPO,
                                }}
                              >
                                <button
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  data-testid={`ticket-create-category-${cat}`}
                                  onClick={() => {
                                    setCategory(cat);
                                    setCategoryDropdownOpen(false);
                                    categoryTriggerRef.current?.focus();
                                  }}
                                  className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-3 transition-colors duration-100 cursor-pointer focus-visible:outline-none focus-visible:bg-white/[0.06] ${
                                    selected
                                      ? 'bg-[#FF5500]/12 text-[#FF5500] font-medium'
                                      : 'text-[#E4E4E7] hover:bg-white/[0.05] hover:text-white'
                                  }`}
                                >
                                  <span className="truncate">{categoryLabels[cat]}</span>
                                  {selected && (
                                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                                  )}
                                </button>
                              </motion.li>
                            );
                          })}
                        </motion.ul>
                      )}
                    </AnimatePresence>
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
                    className="w-full h-10 bg-[#111113] border border-white/[0.12] focus:border-[#FF5500] px-3 text-sm text-[#F4F4F6] focus:outline-none transition-colors"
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
                    onPaste={(e) => void handlePasteImages(e)}
                    className="w-full bg-[#111113] border border-white/[0.12] focus:border-[#FF5500] p-3 text-sm text-[#F4F4F6] focus:outline-none transition-colors resize-y"
                  />

                  {/* Attachment + Button & Thumbnails */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    <div ref={plusRef} className="relative">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            void handleAddFiles(e.target.files);
                          }
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        data-testid="ticket-create-plus-btn"
                        disabled={attachments.length >= MAX_ATTACHMENTS}
                        aria-label={isJa ? '添付' : 'Attach'}
                        onClick={() => setPlusOpen((prev) => !prev)}
                        className="w-8 h-8 flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.06] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" strokeWidth={2} />
                      </button>

                      <AnimatePresence>
                        {plusOpen && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.97, y: 4 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.97, y: 4 }}
                            transition={{ duration: 0.15, ease: EASE_OUT_EXPO }}
                            className="absolute left-0 top-full mt-1.5 z-30 min-w-[168px] bg-[#18181C] border border-white/[0.12] py-1 shadow-xl origin-top-left"
                          >
                            <motion.button
                              type="button"
                              data-testid="ticket-create-upload-image-btn"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.14, delay: 0.025, ease: EASE_OUT_EXPO }}
                              onClick={() => {
                                setPlusOpen(false);
                                fileInputRef.current?.click();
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

                  <AnimatePresence initial={false}>
                    {includeDiagnostics && diagPreviewOpen && (
                      <motion.div
                        key="create-ticket-diag-preview"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="overflow-hidden"
                      >
                        <pre className="p-3 bg-[#0C0C0E] text-[11px] font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap">
                          {diagnosticsPreviewText}
                        </pre>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {error && <p className="text-xs text-[#EF4444]">{error}</p>}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span
                    data-testid="ticket-create-quota"
                    className="text-xs text-[#A1A1AA] tabular-nums"
                  >
                    {isJa
                      ? `1日${quota.limit}件まで作成可能（本日残り ${quota.remainingToday} 件）`
                      : `Up to ${quota.limit}/day (${quota.remainingToday} remaining today)`}
                  </span>
                  <button
                    type="submit"
                    data-testid="ticket-create-submit"
                    disabled={
                      submitting || quota.remainingToday <= 0 || !subject.trim() || !body.trim()
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.97] disabled:opacity-40 text-[#09090B] text-xs font-bold transition-[background-color,transform] duration-150 cursor-pointer disabled:cursor-not-allowed shrink-0"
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

      {/* Lightbox for attached images */}
      <AnimatePresence>
        {lightboxSrc && (
          <motion.div
            key="create-ticket-image-lightbox"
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
    </>
  );
};
