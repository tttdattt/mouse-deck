import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { DISCORD_INVITE_URL, handleExternalLinkClick } from '../constants/links';
import { isTauriRuntime } from '../services/mouseApi';
import { WebLegalLayout } from './WebLegalLayout';

export interface WebContactPageProps {
  mode?: 'web' | 'app';
  onBackToHome?: () => void;
  onBack?: () => void;
  onOpenDevices?: () => void;
  onOpenFinder?: () => void;
  onOpenCompare?: () => void;
  onOpenGuide?: () => void;
  onEnterDemo?: () => void;
  onOpenAbout?: () => void;
  onOpenCommunity?: () => void;
  onOpenContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onSelectLang?: (nextLang: Language) => void;
  onlineCount?: number | null;
  offlineCount?: number | null;
  appDiagnosticsText?: string;
}

type ContactCategory = 'bug' | 'device' | 'feature' | 'legal' | 'other';
type DeviceConnectivityChoice = '' | '2.4ghz' | 'bluetooth' | 'wired' | 'trimode';
type ContactErrorCode =
  | 'invalid_email'
  | 'subject_required'
  | 'subject_too_long'
  | 'message_too_short'
  | 'message_too_long'
  | 'diagnostics_too_long'
  | 'rate_limited'
  | 'delivery_failed'
  | 'network_error'
  | 'unknown';

interface ContactDraft {
  category: ContactCategory;
  name: string;
  email: string;
  subject: string;
  message: string;
  diagnostics: string;
  deviceBrand: string;
  deviceModel: string;
  deviceConnectivity: DeviceConnectivityChoice;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const WEB_CONTACT_API_URL = '/api/contact';
const APP_CONTACT_API_URL = 'https://mouse-deck.dr3ko.workers.dev/api/contact';
const DEVELOPER_X_URL = 'https://x.com/3koN0u9a';
const DEVELOPER_X_HANDLE = '@3koN0u9a';
const DEVELOPER_DISCORD_HANDLE = 'dr.3ko_';
const CONTACT_EMAIL = 'mousedeck.app@gmail.com';
const CONTACT_EMAIL_MAILTO = `mailto:${CONTACT_EMAIL}`;

const NAME_MAX_LEN = 100;
const EMAIL_MAX_LEN = 200;
const SUBJECT_MAX_LEN = 300;
const MESSAGE_MIN_LEN = 5;
const MESSAGE_MAX_LEN = 2000;
const DIAGNOSTICS_MAX_LEN = 4000;
const DEVICE_FIELD_MAX_LEN = 120;

const CATEGORY_KEYS: readonly ContactCategory[] = [
  'bug',
  'device',
  'feature',
  'legal',
  'other',
] as const;

const DEVICE_CONNECTIVITY_OPTIONS: ReadonlyArray<{
  value: Exclude<DeviceConnectivityChoice, ''>;
  ja: string;
  en: string;
}> = [
  { value: '2.4ghz', ja: '2.4GHz 無線', en: '2.4GHz Wireless' },
  { value: 'bluetooth', ja: 'Bluetooth', en: 'Bluetooth' },
  { value: 'wired', ja: 'USB 有線', en: 'USB Wired' },
  { value: 'trimode', ja: 'トライモード', en: 'Tri-Mode' },
];

const DIAGNOSTICS_CATEGORIES: readonly ContactCategory[] = ['bug', 'other'] as const;

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getDraftStorageKey(mode: 'web' | 'app'): string {
  return `mouse_deck_contact_draft_v1_${mode}`;
}

function isContactCategory(val: unknown): val is ContactCategory {
  return typeof val === 'string' && (CATEGORY_KEYS as readonly string[]).includes(val);
}

function isDeviceConnectivityChoice(val: unknown): val is DeviceConnectivityChoice {
  return (
    val === '' ||
    val === '2.4ghz' ||
    val === 'bluetooth' ||
    val === 'wired' ||
    val === 'trimode'
  );
}

function loadDraft(mode: 'web' | 'app'): ContactDraft {
  const empty: ContactDraft = {
    category: 'bug',
    name: '',
    email: '',
    subject: '',
    message: '',
    diagnostics: '',
    deviceBrand: '',
    deviceModel: '',
    deviceConnectivity: '',
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.sessionStorage.getItem(getDraftStorageKey(mode));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Record<keyof ContactDraft, unknown>>;
    return {
      category: isContactCategory(parsed.category) ? parsed.category : 'bug',
      name: typeof parsed.name === 'string' ? parsed.name.slice(0, NAME_MAX_LEN) : '',
      email: typeof parsed.email === 'string' ? parsed.email.slice(0, EMAIL_MAX_LEN) : '',
      subject: typeof parsed.subject === 'string' ? parsed.subject.slice(0, SUBJECT_MAX_LEN) : '',
      message: typeof parsed.message === 'string' ? parsed.message.slice(0, MESSAGE_MAX_LEN) : '',
      diagnostics:
        typeof parsed.diagnostics === 'string'
          ? parsed.diagnostics.slice(0, DIAGNOSTICS_MAX_LEN)
          : '',
      deviceBrand:
        typeof parsed.deviceBrand === 'string'
          ? parsed.deviceBrand.slice(0, DEVICE_FIELD_MAX_LEN)
          : '',
      deviceModel:
        typeof parsed.deviceModel === 'string'
          ? parsed.deviceModel.slice(0, DEVICE_FIELD_MAX_LEN)
          : '',
      deviceConnectivity: isDeviceConnectivityChoice(parsed.deviceConnectivity)
        ? parsed.deviceConnectivity
        : '',
    };
  } catch {
    return empty;
  }
}

function saveDraft(mode: 'web' | 'app', draft: ContactDraft): void {
  if (typeof window === 'undefined') return;
  try {
    const hasAnyContent =
      draft.name.length > 0 ||
      draft.email.length > 0 ||
      draft.subject.length > 0 ||
      draft.message.length > 0 ||
      draft.diagnostics.length > 0 ||
      draft.deviceBrand.length > 0 ||
      draft.deviceModel.length > 0 ||
      draft.deviceConnectivity.length > 0 ||
      draft.category !== 'bug';
    if (!hasAnyContent) {
      window.sessionStorage.removeItem(getDraftStorageKey(mode));
    } else {
      window.sessionStorage.setItem(getDraftStorageKey(mode), JSON.stringify(draft));
    }
  } catch {
    // Ignore storage quota / security errors
  }
}

function clearDraft(mode: 'web' | 'app'): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getDraftStorageKey(mode));
  } catch {
    // Ignore storage errors
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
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

function normalizeServerErrorCode(rawCode: unknown, status: number): ContactErrorCode {
  if (typeof rawCode === 'string') {
    const normalized = rawCode.trim().toLowerCase();
    if (
      normalized === 'invalid_email' ||
      normalized === 'subject_required' ||
      normalized === 'subject_too_long' ||
      normalized === 'message_too_short' ||
      normalized === 'message_too_long' ||
      normalized === 'diagnostics_too_long' ||
      normalized === 'rate_limited' ||
      normalized === 'delivery_failed'
    ) {
      return normalized;
    }
  }
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'delivery_failed';
  if (status === 404 || status === 405) return 'network_error';
  return 'unknown';
}

export const WebContactPage: React.FC<WebContactPageProps> = ({
  mode = 'web',
  onBackToHome,
  onBack,
  onOpenDevices,
  onOpenFinder,
  onOpenCompare,
  onOpenGuide,
  onEnterDemo,
  onOpenAbout,
  onOpenCommunity,
  onOpenContact,
  onOpenTerms,
  onOpenPrivacy,
  onSelectLang,
  onlineCount = null,
  offlineCount = null,
  appDiagnosticsText = '',
}) => {
  const { lang, t } = useI18n();
  const contact = t.webContact;
  const isAppMode = mode === 'app';

  const [initialDraft] = useState<ContactDraft>(() => loadDraft(mode));
  const [category, setCategory] = useState<ContactCategory>(initialDraft.category);
  const [name, setName] = useState<string>(initialDraft.name);
  const [email, setEmail] = useState<string>(initialDraft.email);
  const [subject, setSubject] = useState<string>(initialDraft.subject);
  const [message, setMessage] = useState<string>(initialDraft.message);
  const [diagnostics, setDiagnostics] = useState<string>(initialDraft.diagnostics);
  const [deviceBrand, setDeviceBrand] = useState<string>(initialDraft.deviceBrand);
  const [deviceModel, setDeviceModel] = useState<string>(initialDraft.deviceModel);
  const [deviceConnectivity, setDeviceConnectivity] = useState<DeviceConnectivityChoice>(
    initialDraft.deviceConnectivity
  );
  const [website, setWebsite] = useState<string>('');

  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState<boolean>(false);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);
  const categoryTriggerRef = useRef<HTMLButtonElement | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitState, setSubmitState] = useState<
    { kind: 'idle' } | { kind: 'success' } | { kind: 'error'; code: ContactErrorCode }
  >({ kind: 'idle' });

  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [showLeaveModal, setShowLeaveModal] = useState<boolean>(false);
  const [copiedDiscord, setCopiedDiscord] = useState<boolean>(false);
  const [copiedDiscordInvite, setCopiedDiscordInvite] = useState<boolean>(false);
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);

  const discordTimerRef = useRef<number | null>(null);
  const discordInviteTimerRef = useRef<number | null>(null);
  const emailTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (discordTimerRef.current !== null) {
        window.clearTimeout(discordTimerRef.current);
      }
      if (discordInviteTimerRef.current !== null) {
        window.clearTimeout(discordInviteTimerRef.current);
      }
      if (emailTimerRef.current !== null) {
        window.clearTimeout(emailTimerRef.current);
      }
    };
  }, []);

  // Persist draft in sessionStorage so users can leave and resume seamlessly
  useEffect(() => {
    saveDraft(mode, {
      category,
      name,
      email,
      subject,
      message,
      diagnostics,
      deviceBrand,
      deviceModel,
      deviceConnectivity,
    });
  }, [
    mode,
    category,
    name,
    email,
    subject,
    message,
    diagnostics,
    deviceBrand,
    deviceModel,
    deviceConnectivity,
  ]);

  // Close category dropdown on outside click or Escape
  useEffect(() => {
    if (!categoryDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(e.target as Node)
      ) {
        setCategoryDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCategoryDropdownOpen(false);
        categoryTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [categoryDropdownOpen]);

  // Escape key closes the leave-confirmation modal
  useEffect(() => {
    if (!showLeaveModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLeaveModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLeaveModal]);

  const showDiagnosticsSection = (DIAGNOSTICS_CATEGORIES as readonly string[]).includes(category);
  const showDeviceRequestFields = category === 'device';
  const hasAppDiagnosticsAttached = diagnostics.trim().length > 0;
  const hasDraftInput =
    name.trim().length > 0 ||
    email.trim().length > 0 ||
    subject.trim().length > 0 ||
    message.trim().length > 0 ||
    diagnostics.trim().length > 0 ||
    deviceBrand.trim().length > 0 ||
    deviceModel.trim().length > 0 ||
    deviceConnectivity.length > 0;

  const resetFormAndDraft = useCallback(() => {
    clearDraft(mode);
    setCategory('bug');
    setName('');
    setEmail('');
    setSubject('');
    setMessage('');
    setDiagnostics('');
    setDeviceBrand('');
    setDeviceModel('');
    setDeviceConnectivity('');
    setWebsite('');
    setCategoryDropdownOpen(false);
  }, [mode]);

  const handleSelectCategory = useCallback(
    (nextCat: ContactCategory) => {
      setCategory(nextCat);
      setCategoryDropdownOpen(false);
      if (submitState.kind === 'success') setSubmitState({ kind: 'idle' });
      categoryTriggerRef.current?.focus();
    },
    [submitState.kind]
  );

  const handleCategoryTriggerKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (isSubmitting) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = CATEGORY_KEYS.indexOf(category);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = (curIdx + delta + CATEGORY_KEYS.length) % CATEGORY_KEYS.length;
        setCategory(CATEGORY_KEYS[nextIdx]);
        if (submitState.kind === 'success') setSubmitState({ kind: 'idle' });
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setCategoryDropdownOpen((prev) => !prev);
      }
    },
    [isSubmitting, category, submitState.kind]
  );

  const handleRequestAppBack = useCallback(() => {
    if (hasDraftInput) {
      setShowLeaveModal(true);
      return;
    }
    onBack?.();
  }, [hasDraftInput, onBack]);

  const handleLeaveKeepDraft = useCallback(() => {
    saveDraft(mode, {
      category,
      name,
      email,
      subject,
      message,
      diagnostics,
      deviceBrand,
      deviceModel,
      deviceConnectivity,
    });
    setShowLeaveModal(false);
    onBack?.();
  }, [
    mode,
    category,
    name,
    email,
    subject,
    message,
    diagnostics,
    deviceBrand,
    deviceModel,
    deviceConnectivity,
    onBack,
  ]);

  const handleLeaveDiscardDraft = useCallback(() => {
    resetFormAndDraft();
    setShowLeaveModal(false);
    onBack?.();
  }, [resetFormAndDraft, onBack]);

  const handleToggleAppDiagnostics = useCallback(() => {
    if (hasAppDiagnosticsAttached) {
      setDiagnostics('');
    } else {
      setDiagnostics(appDiagnosticsText.trim().slice(0, DIAGNOSTICS_MAX_LEN));
    }
    if (submitState.kind === 'success') {
      setSubmitState({ kind: 'idle' });
    }
  }, [hasAppDiagnosticsAttached, appDiagnosticsText, submitState.kind]);

  const handleCopyDiscord = useCallback(async () => {
    const ok = await copyTextToClipboard(DEVELOPER_DISCORD_HANDLE);
    if (!ok || !mountedRef.current) return;
    setCopiedDiscord(true);
    if (discordTimerRef.current !== null) {
      window.clearTimeout(discordTimerRef.current);
    }
    discordTimerRef.current = window.setTimeout(() => {
      discordTimerRef.current = null;
      if (mountedRef.current) setCopiedDiscord(false);
    }, 2200);
  }, []);

  const handleCopyDiscordInvite = useCallback(async () => {
    const ok = await copyTextToClipboard(DISCORD_INVITE_URL);
    if (!ok || !mountedRef.current) return;
    setCopiedDiscordInvite(true);
    if (discordInviteTimerRef.current !== null) {
      window.clearTimeout(discordInviteTimerRef.current);
    }
    discordInviteTimerRef.current = window.setTimeout(() => {
      discordInviteTimerRef.current = null;
      if (mountedRef.current) setCopiedDiscordInvite(false);
    }, 2200);
  }, []);

  const handleCopyEmail = useCallback(async () => {
    const ok = await copyTextToClipboard(CONTACT_EMAIL);
    if (!ok || !mountedRef.current) return;
    setCopiedEmail(true);
    if (emailTimerRef.current !== null) {
      window.clearTimeout(emailTimerRef.current);
    }
    emailTimerRef.current = window.setTimeout(() => {
      emailTimerRef.current = null;
      if (mountedRef.current) setCopiedEmail(false);
    }, 2200);
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (isSubmitting) return;

      const trimmedName = name.trim();
      const trimmedEmail = email.trim();
      const trimmedSubject = subject.trim();
      const trimmedMessage = message.trim();
      const effectiveDiagnostics = showDiagnosticsSection ? diagnostics.trim() : '';
      const trimmedBrand = showDeviceRequestFields ? deviceBrand.trim() : '';
      const trimmedModel = showDeviceRequestFields ? deviceModel.trim() : '';
      const effectiveConn = showDeviceRequestFields ? deviceConnectivity : '';

      const deviceLines: string[] = [];
      if (showDeviceRequestFields) {
        if (trimmedBrand) {
          deviceLines.push(`${lang === 'ja' ? 'メーカー' : 'Brand'}: ${trimmedBrand}`);
        }
        if (trimmedModel) {
          deviceLines.push(`${lang === 'ja' ? 'モデル名' : 'Model'}: ${trimmedModel}`);
        }
        if (effectiveConn) {
          const opt = DEVICE_CONNECTIVITY_OPTIONS.find((item) => item.value === effectiveConn);
          const connLabel = opt ? (lang === 'ja' ? opt.ja : opt.en) : effectiveConn;
          deviceLines.push(`${lang === 'ja' ? '接続方式' : 'Connection'}: ${connLabel}`);
        }
      }

      const serializedMessage =
        deviceLines.length > 0
          ? `[${lang === 'ja' ? '対象デバイス情報' : 'Device Details'}]\n${deviceLines.join('\n')}\n\n${trimmedMessage}`
          : trimmedMessage;

      if (
        !trimmedEmail ||
        trimmedEmail.length > EMAIL_MAX_LEN ||
        !SIMPLE_EMAIL_RE.test(trimmedEmail)
      ) {
        setSubmitState({ kind: 'error', code: 'invalid_email' });
        return;
      }

      if (trimmedSubject.length === 0) {
        setSubmitState({ kind: 'error', code: 'subject_required' });
        return;
      }

      if (trimmedSubject.length > SUBJECT_MAX_LEN) {
        setSubmitState({ kind: 'error', code: 'subject_too_long' });
        return;
      }

      if (trimmedMessage.length < MESSAGE_MIN_LEN) {
        setSubmitState({ kind: 'error', code: 'message_too_short' });
        return;
      }

      if (trimmedMessage.length > MESSAGE_MAX_LEN) {
        setSubmitState({ kind: 'error', code: 'message_too_long' });
        return;
      }

      if (effectiveDiagnostics.length > DIAGNOSTICS_MAX_LEN) {
        setSubmitState({ kind: 'error', code: 'diagnostics_too_long' });
        return;
      }

      const endpointUrl =
        isAppMode && isTauriRuntime() ? APP_CONTACT_API_URL : WEB_CONTACT_API_URL;

      setIsSubmitting(true);
      setCategoryDropdownOpen(false);
      setSubmitState({ kind: 'idle' });

      try {
        const res = await fetch(endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmedName,
            email: trimmedEmail,
            category,
            subject: trimmedSubject,
            message: serializedMessage.slice(0, MESSAGE_MAX_LEN),
            diagnostics: effectiveDiagnostics,
            ...(showDeviceRequestFields && (trimmedBrand || trimmedModel || effectiveConn)
              ? {
                  deviceRequest: {
                    brand: trimmedBrand,
                    model: trimmedModel,
                    connectivity: effectiveConn,
                  },
                }
              : {}),
            source: mode,
            lang,
            website,
          }),
        });

        let data: { ok?: boolean; error?: unknown; code?: unknown } | null = null;
        try {
          const contentType = res.headers.get('content-type') ?? '';
          if (contentType.includes('application/json')) {
            data = (await res.json()) as { ok?: boolean; error?: unknown; code?: unknown };
          }
        } catch {
          data = null;
        }

        if (!mountedRef.current) return;

        if (res.ok && data && data.ok === true) {
          resetFormAndDraft();
          setSubmitState({ kind: 'success' });
        } else {
          const errorCode = normalizeServerErrorCode(data?.error ?? data?.code, res.status);
          setSubmitState({ kind: 'error', code: errorCode });
        }
      } catch {
        if (!mountedRef.current) return;
        setSubmitState({ kind: 'error', code: 'network_error' });
      } finally {
        if (mountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [
      isSubmitting,
      name,
      email,
      subject,
      message,
      diagnostics,
      deviceBrand,
      deviceModel,
      deviceConnectivity,
      showDiagnosticsSection,
      showDeviceRequestFields,
      isAppMode,
      category,
      mode,
      lang,
      website,
      resetFormAndDraft,
    ]
  );

  const activeErrorMessage =
    submitState.kind === 'error' ? contact.errors[submitState.code] : null;

  const formContent = (
    <div className="space-y-5">
      {!isFormOpen && (
        <div>
          <button
            type="button"
            data-testid="contact-expand-form-btn"
            aria-expanded={isFormOpen}
            onClick={() => setIsFormOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#FF5500] hover:bg-[#ff661a] text-white text-sm font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
          >
            <span>{lang === 'ja' ? '問い合わせる' : 'Contact Us'}</span>
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {isFormOpen && (
          <motion.div
            key="contact-form-collapsible"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="overflow-hidden space-y-5"
          >
      {/* Success Feedback */}
      {submitState.kind === 'success' && (
        <div
          role="status"
          data-testid="contact-form-success"
          className="border border-[#22C55E]/35 bg-[#22C55E]/[0.07] p-5 space-y-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#4ADE80]">
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>{contact.successTitle}</span>
          </div>
          <p className="text-xs sm:text-[13px] text-[#D4D4D8] leading-relaxed">
            {contact.successBody}
          </p>
        </div>
      )}

      {/* Error Feedback */}
      {submitState.kind === 'error' && activeErrorMessage && (
        <div
          role="alert"
          data-testid="contact-form-error"
          className="border border-[#EF4444]/40 bg-[#EF4444]/[0.08] p-5 space-y-2"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F87171]">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>{contact.errorTitle}</span>
          </div>
          <p className="text-xs sm:text-[13px] text-[#F4F4F6] leading-relaxed">
            {activeErrorMessage}
          </p>
          <p className="text-xs text-[#A1A1AA] leading-relaxed pt-1">
            {contact.errorDirectEmailNote}{' '}
            <a
              href={CONTACT_EMAIL_MAILTO}
              className="font-semibold text-[#F4F4F6] underline decoration-white/30 underline-offset-4 hover:text-[#FF5500] hover:decoration-[#FF5500] transition-colors"
            >
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
      )}

      <form
        noValidate
        data-testid="contact-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="relative border border-white/[0.08] bg-[#141417]/75 p-6 sm:p-7 space-y-6"
      >
        {/* Invisible Honeypot Field for Anti-Spam */}
        <div
          aria-hidden="true"
          className="absolute -left-[9999px] top-auto w-px h-px overflow-hidden opacity-0 pointer-events-none"
        >
          <label htmlFor="contact-website-hp">Website</label>
          <input
            id="contact-website-hp"
            type="text"
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        {/* 1. Category Dropdown */}
        <div className="space-y-2" ref={categoryDropdownRef}>
          <label
            id="contact-category-label"
            htmlFor="contact-category-trigger"
            className="block text-xs sm:text-[13px] font-medium text-[#E4E4E7]"
          >
            {contact.fieldCategoryLabel}
          </label>
          <div className="relative">
            <button
              ref={categoryTriggerRef}
              id="contact-category-trigger"
              type="button"
              disabled={isSubmitting}
              aria-haspopup="listbox"
              aria-expanded={categoryDropdownOpen}
              aria-labelledby="contact-category-label contact-category-trigger"
              data-testid="contact-category-select"
              onClick={() => setCategoryDropdownOpen((prev) => !prev)}
              onKeyDown={handleCategoryTriggerKeyDown}
              className={`w-full h-11 px-3.5 bg-[#111113] border text-sm text-[#F4F4F6] flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none ${
                categoryDropdownOpen
                  ? 'border-[#FF5500]'
                  : 'border-white/[0.1] hover:border-white/25 focus:border-[#FF5500]'
              }`}
            >
              <span className="truncate">{contact.categories[category]}</span>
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
                  key="contact-category-listbox"
                  role="listbox"
                  aria-labelledby="contact-category-label"
                  data-testid="contact-category-listbox"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                  className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 border border-white/[0.14] bg-[#141417] shadow-2xl py-1"
                >
                  {CATEGORY_KEYS.map((catKey) => {
                    const selected = category === catKey;
                    return (
                      <li key={catKey} role="presentation">
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          data-testid={`contact-category-${catKey}`}
                          onClick={() => handleSelectCategory(catKey)}
                          className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-3 transition-colors duration-100 cursor-pointer focus-visible:outline-none focus-visible:bg-white/[0.06] ${
                            selected
                              ? 'bg-[#FF5500]/12 text-[#FF5500] font-medium'
                              : 'text-[#E4E4E7] hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          <span className="truncate">{contact.categories[catKey]}</span>
                          {selected && (
                            <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* 1b. Structured Device Request Fields (shown ONLY when category === 'device') */}
        <AnimatePresence initial={false}>
          {showDeviceRequestFields && (
            <motion.div
              key="contact-device-request-fields"
              data-testid="contact-device-request-fields"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="overflow-hidden"
            >
              <div className="pt-4 pb-1 border-t border-white/[0.08] space-y-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F4F4F6]">
                    {lang === 'ja' ? '希望デバイスの情報' : 'Requested Mouse Details'}
                  </span>
                  <span className="text-xs text-[#A1A1AA]">
                    {lang === 'ja' ? '任意・分かる範囲で' : 'Optional'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="contact-device-brand"
                      className="block text-xs font-medium text-[#E4E4E7]"
                    >
                      {lang === 'ja' ? 'メーカー名' : 'Brand'}
                    </label>
                    <input
                      id="contact-device-brand"
                      name="deviceBrand"
                      type="text"
                      maxLength={DEVICE_FIELD_MAX_LEN}
                      disabled={isSubmitting}
                      data-testid="contact-input-device-brand"
                      value={deviceBrand}
                      onChange={(e) => {
                        setDeviceBrand(e.target.value);
                        if (submitState.kind === 'success') setSubmitState({ kind: 'idle' });
                      }}
                      placeholder={
                        lang === 'ja'
                          ? '例: Logicool / Razer / Pulsar'
                          : 'e.g. Logitech / Razer / Pulsar'
                      }
                      className="w-full h-10 px-3 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#52525B] transition-colors duration-150 focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="contact-device-model"
                      className="block text-xs font-medium text-[#E4E4E7]"
                    >
                      {lang === 'ja' ? 'モデル名' : 'Model Name'}
                    </label>
                    <input
                      id="contact-device-model"
                      name="deviceModel"
                      type="text"
                      maxLength={DEVICE_FIELD_MAX_LEN}
                      disabled={isSubmitting}
                      data-testid="contact-input-device-model"
                      value={deviceModel}
                      onChange={(e) => {
                        setDeviceModel(e.target.value);
                        if (submitState.kind === 'success') setSubmitState({ kind: 'idle' });
                      }}
                      placeholder={
                        lang === 'ja'
                          ? '例: PRO X SUPERLIGHT 2'
                          : 'e.g. PRO X SUPERLIGHT 2'
                      }
                      className="w-full h-10 px-3 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#52525B] transition-colors duration-150 focus:outline-none disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#E4E4E7]">
                    {lang === 'ja' ? '接続方式' : 'Connection Type'}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {DEVICE_CONNECTIVITY_OPTIONS.map((opt) => {
                      const active = deviceConnectivity === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isSubmitting}
                          aria-pressed={active}
                          data-testid={`contact-device-conn-${opt.value}`}
                          onClick={() => {
                            setDeviceConnectivity((prev) =>
                              prev === opt.value ? '' : opt.value
                            );
                            if (submitState.kind === 'success') setSubmitState({ kind: 'idle' });
                          }}
                          className={`px-3 py-1.5 border text-xs font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            active
                              ? 'border-[#FF5500] bg-[#FF5500]/12 text-[#FF5500]'
                              : 'border-white/[0.12] bg-[#111113] text-[#D4D4D8] hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {lang === 'ja' ? opt.ja : opt.en}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 2. Name / Handle (Optional) */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="contact-name"
              className="text-xs sm:text-[13px] font-medium text-[#E4E4E7]"
            >
              {contact.fieldNameLabel}
            </label>
            <span className="text-xs font-medium text-[#A1A1AA]">
              {contact.fieldNameOptional}
            </span>
          </div>
          <input
            id="contact-name"
            name="name"
            type="text"
            maxLength={NAME_MAX_LEN}
            autoComplete="name"
            disabled={isSubmitting}
            data-testid="contact-input-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (submitState.kind === 'success') setSubmitState({ kind: 'idle' });
            }}
            placeholder={contact.fieldNamePlaceholder}
            className="w-full h-11 px-3.5 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#52525B] transition-colors duration-150 focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* 3. Reply Email (Required) */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="contact-email"
              className="text-xs sm:text-[13px] font-medium text-[#E4E4E7]"
            >
              {contact.fieldEmailLabel}
            </label>
            <span className="text-xs font-semibold text-[#FF5500]">
              {contact.fieldEmailRequired}
            </span>
          </div>
          <input
            id="contact-email"
            name="email"
            type="email"
            required
            maxLength={EMAIL_MAX_LEN}
            autoComplete="email"
            disabled={isSubmitting}
            data-testid="contact-input-email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (submitState.kind !== 'idle') setSubmitState({ kind: 'idle' });
            }}
            placeholder={contact.fieldEmailPlaceholder}
            className="w-full h-11 px-3.5 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#52525B] transition-colors duration-150 focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* 4. Subject (Required, max 300 chars) */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="contact-subject"
              className="text-xs sm:text-[13px] font-medium text-[#E4E4E7]"
            >
              {contact.fieldSubjectLabel}
            </label>
            <span className="text-xs font-semibold text-[#FF5500]">
              {contact.fieldSubjectRequired}
            </span>
          </div>
          <input
            id="contact-subject"
            name="subject"
            type="text"
            required
            maxLength={SUBJECT_MAX_LEN}
            disabled={isSubmitting}
            data-testid="contact-input-subject"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              if (submitState.kind !== 'idle') setSubmitState({ kind: 'idle' });
            }}
            placeholder={contact.fieldSubjectPlaceholder}
            className="w-full h-11 px-3.5 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#52525B] transition-colors duration-150 focus:outline-none disabled:opacity-50"
          />
          <div className="flex items-center justify-end text-xs text-[#A1A1AA]">
            <span
              data-testid="contact-subject-count"
              className={`font-medium tabular-nums ${
                subject.length > SUBJECT_MAX_LEN ? 'text-[#F87171]' : 'text-[#A1A1AA]'
              }`}
            >
              {subject.length} / {SUBJECT_MAX_LEN}
            </span>
          </div>
        </div>

        {/* 5. Message Body (Required, 5–2000 chars) */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="contact-message"
              className="text-xs sm:text-[13px] font-medium text-[#E4E4E7]"
            >
              {contact.fieldMessageLabel}
            </label>
            <span className="text-xs font-semibold text-[#FF5500]">
              {contact.fieldMessageRequired}
            </span>
          </div>
          <textarea
            id="contact-message"
            name="message"
            required
            minLength={MESSAGE_MIN_LEN}
            maxLength={MESSAGE_MAX_LEN}
            rows={6}
            disabled={isSubmitting}
            data-testid="contact-input-message"
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (submitState.kind !== 'idle') setSubmitState({ kind: 'idle' });
            }}
            placeholder={contact.fieldMessagePlaceholder}
            className="w-full px-3.5 py-3 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-sm text-[#F4F4F6] placeholder:text-[#52525B] leading-relaxed resize-y min-h-[144px] transition-colors duration-150 focus:outline-none disabled:opacity-50"
          />
          <div className="flex items-center justify-between gap-3 text-xs text-[#A1A1AA]">
            <span>{contact.fieldMessageHint}</span>
            <span
              data-testid="contact-message-count"
              className={`font-medium tabular-nums shrink-0 ${
                message.length > MESSAGE_MAX_LEN ? 'text-[#F87171]' : 'text-[#A1A1AA]'
              }`}
            >
              {message.length.toLocaleString('en-US')} / {MESSAGE_MAX_LEN.toLocaleString('en-US')}
            </span>
          </div>
        </div>

        {/* 6. Diagnostics Field (shown ONLY for Bug Report & Other) */}
        <AnimatePresence initial={false}>
          {showDiagnosticsSection && (
            <motion.div
              key="contact-diagnostics-section"
              data-testid="contact-diagnostics-section"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="overflow-hidden"
            >
              <div className="pt-1 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2">
                    <label
                      htmlFor={isAppMode && !hasAppDiagnosticsAttached ? undefined : 'contact-diagnostics'}
                      className="text-xs sm:text-[13px] font-medium text-[#E4E4E7]"
                    >
                      {contact.fieldDiagnosticsLabel}
                    </label>
                    <span className="text-xs font-medium text-[#A1A1AA]">
                      {contact.fieldDiagnosticsOptional}
                    </span>
                  </div>

                  {isAppMode && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      aria-pressed={hasAppDiagnosticsAttached}
                      data-testid="contact-toggle-diagnostics-btn"
                      onClick={handleToggleAppDiagnostics}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 border text-xs font-medium transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
                        hasAppDiagnosticsAttached
                          ? 'border-white/[0.14] bg-white/[0.03] text-[#D4D4D8] hover:border-[#EF4444]/60 hover:text-[#F87171]'
                          : 'border-[#FF5500]/60 bg-[#FF5500]/10 text-[#FF5500] hover:bg-[#FF5500]/18 hover:border-[#FF5500]'
                      }`}
                    >
                      {hasAppDiagnosticsAttached ? (
                        <>
                          <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>{contact.removeDiagnosticsBtn}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                          <span>{contact.addDiagnosticsBtn}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {isAppMode ? (
                  <>
                    <AnimatePresence initial={false}>
                      {hasAppDiagnosticsAttached && (
                        <motion.div
                          key="app-diagnostics-preview"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                          className="overflow-hidden"
                        >
                          <textarea
                            id="contact-diagnostics"
                            name="diagnostics"
                            readOnly
                            rows={3}
                            data-testid="contact-input-diagnostics"
                            value={diagnostics}
                            className="w-full px-3.5 py-2.5 bg-[#0D0D0F] border border-white/[0.14] text-xs font-mono font-medium text-[#D4D4D8] leading-relaxed resize-none focus:outline-none select-text cursor-default"
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      {hasAppDiagnosticsAttached
                        ? contact.fieldDiagnosticsAppHint
                        : contact.fieldDiagnosticsAppIdleHint}
                    </p>
                  </>
                ) : (
                  <>
                    <textarea
                      id="contact-diagnostics"
                      name="diagnostics"
                      maxLength={DIAGNOSTICS_MAX_LEN}
                      rows={3}
                      disabled={isSubmitting}
                      data-testid="contact-input-diagnostics"
                      value={diagnostics}
                      onChange={(e) => {
                        setDiagnostics(e.target.value);
                        if (submitState.kind !== 'idle') setSubmitState({ kind: 'idle' });
                      }}
                      placeholder={contact.fieldDiagnosticsWebPlaceholder}
                      className="w-full px-3.5 py-2.5 bg-[#111113] border border-white/[0.1] focus:border-[#FF5500] text-xs font-mono font-medium text-[#F4F4F6] placeholder:text-[#52525B] leading-relaxed resize-y min-h-[84px] transition-colors duration-150 focus:outline-none disabled:opacity-50"
                    />
                    <div className="flex items-center justify-between gap-3 text-xs text-[#A1A1AA]">
                      <span>{contact.fieldDiagnosticsWebHint}</span>
                      <span
                        data-testid="contact-diagnostics-count"
                        className={`font-medium tabular-nums shrink-0 ${
                          diagnostics.length > DIAGNOSTICS_MAX_LEN
                            ? 'text-[#F87171]'
                            : 'text-[#A1A1AA]'
                        }`}
                      >
                        {diagnostics.length.toLocaleString('en-US')} /{' '}
                        {DIAGNOSTICS_MAX_LEN.toLocaleString('en-US')}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Submit Button */}
        <div className="pt-1 flex items-center justify-end gap-4">
          <button
            type="button"
            onClick={() => setIsFormOpen(false)}
            className="px-2 py-2 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
          >
            {t.common.close}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            data-testid="contact-submit-btn"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#FF5500] hover:bg-[#ff661a] disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5500]/60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>{contact.submittingBtn}</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>{contact.submitBtn}</span>
              </>
            )}
          </button>
        </div>
      </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (isAppMode) {
    return (
      <div
        data-testid="app-contact-page"
        className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
      >
        {/* App-Mode Simple Sticky Top Bar (Back to Settings only) */}
        <header className="sticky top-0 z-30 w-full border-b border-white/[0.08] bg-[#111113]/95 backdrop-blur-sm">
          <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              data-testid="app-contact-back-btn"
              onClick={handleRequestAppBack}
              className="inline-flex items-center gap-2 px-3 py-1.5 border border-white/[0.12] hover:border-[#FF5500] text-xs sm:text-[13px] font-medium text-[#E4E4E7] hover:text-[#FF5500] active:scale-[0.97] transition-[border-color,color,transform] duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:border-[#FF5500]"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>{contact.backToSettings}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full">
          <section className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-8 lg:pt-10 pb-14 space-y-6">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            >
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] leading-[1.15] text-[#F4F4F6]">
                {contact.title}
              </h1>
              <p className="mt-2.5 text-xs sm:text-sm text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
                {lang === 'ja' ? (
                  <>
                    不具合の報告、対応デバイスの追加要望、機能要望、規約やプライバシーに関するご質問はこちらからお送りください。
                    <br className="hidden sm:inline" />
                    （通常48時間以内に、内容を確認のうえ順次ご返信いたします）
                  </>
                ) : (
                  contact.subtitle
                )}
              </p>
            </motion.div>

            {formContent}
          </section>
        </main>

        {/* Unsent Draft Leave Confirmation Modal */}
        <AnimatePresence>
          {showLeaveModal && (
            <motion.div
              key="contact-leave-confirm-backdrop"
              role="dialog"
              aria-modal="true"
              aria-labelledby="contact-leave-confirm-title"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
              onClick={() => setShowLeaveModal(false)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
            >
              <motion.div
                data-testid="contact-leave-confirm-modal"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 6 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[420px] bg-[#18181B] border border-white/[0.12] overflow-hidden"
              >
                <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
                <div className="p-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <h3
                        id="contact-leave-confirm-title"
                        className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                      >
                        {contact.leaveConfirm.title}
                      </h3>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        {contact.leaveConfirm.body}
                      </p>
                    </div>

                    <button
                      type="button"
                      aria-label={t.common.close}
                      data-testid="contact-leave-close-btn"
                      onClick={() => setShowLeaveModal(false)}
                      className="w-7 h-7 flex items-center justify-center text-[#8E8E96] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0 focus-visible:outline-none"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
                    <button
                      type="button"
                      data-testid="contact-leave-discard-btn"
                      onClick={handleLeaveDiscardDraft}
                      className="px-4 py-2 border border-white/[0.12] hover:border-[#EF4444]/60 text-xs font-medium text-[#D4D4D8] hover:text-[#F87171] active:scale-[0.97] transition-[border-color,color,transform] duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none"
                    >
                      {contact.leaveConfirm.discardBtn}
                    </button>
                    <button
                      type="button"
                      data-testid="contact-leave-back-btn"
                      onClick={handleLeaveKeepDraft}
                      className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none"
                    >
                      {contact.leaveConfirm.backBtn}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <WebLegalLayout
      pageId="contact"
      kicker={contact.kicker}
      title={contact.title}
      subtitle={
        lang === 'ja' ? (
          <>
            不具合の報告、対応デバイスの追加要望、機能要望、規約やプライバシーに関するご質問はこちらからお送りください。
            <br className="hidden sm:inline" />
            （通常48時間以内に、内容を確認のうえ順次ご返信いたします）
          </>
        ) : (
          contact.subtitle
        )
      }
      subtitleClassName="max-w-none [word-break:auto-phrase]"
      backToHomeLabel={contact.backToHome}
      headerMaxWidthClass=""
      headerBottomPaddingClass="pb-7"
      onBackToHome={onBackToHome ?? (() => onBack?.())}
      onOpenDevices={onOpenDevices}
      onOpenFinder={onOpenFinder}
      onOpenCompare={onOpenCompare}
      onOpenGuide={onOpenGuide}
      onEnterDemo={onEnterDemo}
      onOpenAbout={onOpenAbout}
      onOpenCommunity={onOpenCommunity}
      onOpenContact={onOpenContact}
      onOpenTerms={onOpenTerms}
      onOpenPrivacy={onOpenPrivacy}
      onSelectLang={onSelectLang}
      onlineCount={onlineCount}
      offlineCount={offlineCount}
    >
      {/* Primary Contact Channel: Official Discord Server */}
      <section
        id="discord"
        data-testid="contact-primary-discord"
        className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pb-12"
      >
        <div className="border-t border-white/[0.08] pt-9 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="w-5 h-5 text-[#8B95FF] shrink-0"
              >
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
              </svg>
              <h2 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-[#F4F4F6] [word-break:auto-phrase]">
                {lang === 'ja' ? '公式 Discord サーバー' : 'Official Discord Server'}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed max-w-2xl [word-break:auto-phrase]">
              {lang === 'ja'
                ? '質問・不具合報告・対応マウスの追加要望は、公式 Discord サーバーでのやり取りが最もスムーズです。'
                : 'For the fastest support on questions, bug reports, or new mouse requests, join our official Discord server.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <a
              href={DISCORD_INVITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="contact-join-discord-btn"
              onClick={(e) => handleExternalLinkClick(e, DISCORD_INVITE_URL)}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 bg-[#5865F2] hover:bg-[#4752C4] text-white text-sm font-semibold tracking-tight transition-[background-color,transform] duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]/60"
            >
              <span>{lang === 'ja' ? 'Discord サーバーに参加' : 'Join Discord Server'}</span>
              <ExternalLink className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            </a>

            <button
              type="button"
              data-testid="contact-copy-discord-invite-btn"
              aria-label={lang === 'ja' ? '招待URLをコピー' : 'Copy invite URL'}
              onClick={() => void handleCopyDiscordInvite()}
              className="inline-flex items-center gap-2 py-2 text-xs sm:text-sm font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 active:scale-[0.97] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:text-[#8B95FF]"
            >
              {copiedDiscordInvite ? (
                <Check
                  className="w-4 h-4 text-[#22C55E] shrink-0"
                  strokeWidth={2.25}
                  aria-hidden="true"
                />
              ) : (
                <Copy className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{lang === 'ja' ? '招待URLをコピー' : 'Copy invite URL'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Contact Form (Collapsed by default) */}
      <section id="form" className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pb-12">
        <div className="border-t border-white/[0.08] pt-9 space-y-5">
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {lang === 'ja' ? 'お問い合わせフォーム' : 'Contact Form'}
            </h2>
            <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed [word-break:auto-phrase]">
              {lang === 'ja'
                ? 'メールでの返信が必要な方や Discord を使わない方はこちらのフォームから送信できます。'
                : 'If you need an email reply or prefer not to use Discord, you can submit your inquiry using the form below.'}
            </p>
          </div>
          {formContent}
        </div>
      </section>

      {/* Direct Channels (Web Mode Only: X / Discord / Email) */}
      <section id="direct" className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 pb-16">
        <div className="border-t border-white/[0.08] pt-10 space-y-5">
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-[#F4F4F6]">
              {contact.directHeading}
            </h2>
            <p className="text-xs sm:text-[13px] text-[#A1A1AA] leading-relaxed">
              {contact.directLead}
            </p>
          </div>

          <div
            data-testid="contact-direct-list"
            className="border border-white/[0.08] bg-[#18181B]/60 divide-y divide-white/[0.08] text-xs"
          >
            {/* X (Twitter) */}
            <a
              href={DEVELOPER_X_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="contact-direct-x"
              className="px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors duration-150 group focus-visible:outline-none focus-visible:bg-white/[0.04]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-medium text-[#A1A1AA] w-24 shrink-0">{contact.directXLabel}</span>
                <span className="font-semibold text-[#F4F4F6] group-hover:text-[#FF5500] transition-colors truncate">
                  {DEVELOPER_X_HANDLE}
                </span>
              </div>
              <svg
                width="11"
                height="11"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className="shrink-0 text-[#A1A1AA] group-hover:text-[#FF5500] transition-colors"
              >
                <path
                  d="M4.5 2.5H9.5V7.5M9.5 2.5L2.5 9.5"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="square"
                />
              </svg>
            </a>

            {/* Developer Personal Discord (dr.3ko_ + icon-only copy button) */}
            <div
              data-testid="contact-direct-discord"
              className="px-5 py-4 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-medium text-[#A1A1AA] w-24 shrink-0">
                  {contact.directDiscordLabel}
                </span>
                <span className="font-semibold text-[#F4F4F6] truncate">
                  {DEVELOPER_DISCORD_HANDLE}
                </span>
              </div>
              <button
                type="button"
                data-testid="contact-copy-discord-btn"
                aria-label={lang === 'ja' ? 'Discord ID をコピー' : 'Copy Discord username'}
                onClick={() => void handleCopyDiscord()}
                className="inline-flex items-center justify-center p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 active:scale-[0.94] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {copiedDiscord ? (
                  <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.25} aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Email (mailto link + icon copy button) */}
            <div
              data-testid="contact-direct-email"
              className="px-5 py-4 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-medium text-[#A1A1AA] w-24 shrink-0">{contact.directEmailLabel}</span>
                <a
                  href={CONTACT_EMAIL_MAILTO}
                  data-testid="contact-direct-email-link"
                  className="font-semibold text-[#F4F4F6] hover:text-[#FF5500] transition-colors truncate focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  {CONTACT_EMAIL}
                </a>
              </div>
              <button
                type="button"
                data-testid="contact-copy-email-btn"
                aria-label={contact.copyEmailAria}
                onClick={() => void handleCopyEmail()}
                className="inline-flex items-center justify-center p-1.5 text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors duration-150 active:scale-[0.94] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                {copiedEmail ? (
                  <Check className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.25} aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>
    </WebLegalLayout>
  );
};
