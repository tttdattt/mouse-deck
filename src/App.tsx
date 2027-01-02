import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import {
  AmbiguousDonglePrompt,
  CollectionSnapshot,
  DeviceSettings,
  DongleCorrectionPayload,
  MacroSlot,
  MouseHubState,
  MouseSpec,
  MouseTelemetry,
  ProfileConfig,
  ProfileId,
  SaveStatus,
  SharedDongleCandidate,
  SupportedDeviceCatalogItem,
  TabId,
} from './types/mouse';
import {
  APP_VERSION,
  AppUpdateInfo,
  getDemoHubStateForDevice,
  isTauriRuntime,
  isWiredOnlySpec,
  listenTauriEvent,
  mouseApi,
  resolveDeviceKind,
  resolveDeviceSpec,
} from './services/mouseApi';
import { usePresenceCounts } from './services/presenceApi';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { BatteryView } from './components/BatteryView';
import { ButtonsView } from './components/ButtonsView';
import { MacroView } from './components/MacroView';
import { SettingsView } from './components/SettingsView';
import { AppUpdateViewState, UpdateConfirmModal } from './components/UpdateConfirmModal';
import { UpdateCompletedModal } from './components/UpdateCompletedModal';
import { AnnouncementsModal, useAnnouncements } from './components/AnnouncementsModal';
import {
  WelcomeModal,
  hasCompletedOnboarding,
  markOnboardingCompleted,
} from './components/WelcomeModal';
import {
  LanguageWelcomeModal,
  hasSelectedInitialLanguage,
} from './components/LanguageWelcomeModal';
import { UserGuideModal } from './components/UserGuideModal';
import { DongleCandidateModal } from './components/DongleCandidateModal';
import { ConnectionGate } from './components/ConnectionGate';
import { AccountProvider, useAccount } from './context/AccountContext';
import { AccountSuspensionScreen } from './components/AccountSuspensionScreen';
import { AccountAuthInitialMode, AccountSettingsTab } from './types/accountTicket';
import { applyUnreadTabBadge } from './utils/unreadTabBadge';
import {
  accountTicketApi,
  buildCloudSafeAppSettings,
  readLocalExportPresets,
  writeLocalExportPresetsFromCloud,
} from './services/accountTicketApi';

const WebLandingPage = lazy(() =>
  import('./components/WebLandingPage').then((m) => ({ default: m.WebLandingPage }))
);
const WebDevicesPage = lazy(() =>
  import('./components/WebDevicesPage').then((m) => ({ default: m.WebDevicesPage }))
);
const MouseFinderPage = lazy(() =>
  import('./components/MouseFinderPage').then((m) => ({ default: m.MouseFinderPage }))
);
const WebComparePage = lazy(() =>
  import('./components/WebComparePage').then((m) => ({ default: m.WebComparePage }))
);
const WebGuidePage = lazy(() =>
  import('./components/WebGuidePage').then((m) => ({ default: m.WebGuidePage }))
);
const WebAboutPage = lazy(() =>
  import('./components/WebAboutPage').then((m) => ({ default: m.WebAboutPage }))
);
const WebCommunityPage = lazy(() =>
  import('./components/WebCommunityPage').then((m) => ({ default: m.WebCommunityPage }))
);
const WebTermsPage = lazy(() =>
  import('./components/WebTermsPage').then((m) => ({ default: m.WebTermsPage }))
);
const WebPrivacyPage = lazy(() =>
  import('./components/WebPrivacyPage').then((m) => ({ default: m.WebPrivacyPage }))
);
const WebContactPage = lazy(() =>
  import('./components/WebContactPage').then((m) => ({ default: m.WebContactPage }))
);
const WebTicketsPage = lazy(() =>
  import('./components/WebTicketsPage').then((m) => ({ default: m.WebTicketsPage }))
);
const WebDiscordVerifyPage = lazy(() =>
  import('./components/WebDiscordVerifyPage').then((m) => ({ default: m.WebDiscordVerifyPage }))
);
const WebCollectionPage = lazy(() =>
  import('./components/WebCollectionPage').then((m) => ({ default: m.WebCollectionPage }))
);
const WebAccountPage = lazy(() =>
  import('./components/WebAccountPage').then((m) => ({ default: m.WebAccountPage }))
);
const WebLoginPage = lazy(() =>
  import('./components/WebLoginPage').then((m) => ({ default: m.WebLoginPage }))
);
const AccountSettingsPanel = lazy(() =>
  import('./components/AccountSettingsPanel').then((m) => ({ default: m.AccountSettingsPanel }))
);
const CollectionExportPage = lazy(() =>
  import('./components/CollectionExportPage').then((m) => ({ default: m.CollectionExportPage }))
);
const DemoGuidedTour = lazy(() =>
  import('./components/DemoGuidedTour').then((m) => ({ default: m.DemoGuidedTour }))
);
import { Language, useI18n } from './i18n';
import { buildAppDiagnostics } from './utils/diagnostics';
import { toBrandSlug } from './utils/brandLogos';
import { extractLocalizedReleaseNotes } from './utils/releaseNotes';

const PROFILE_SYNC_DEBOUNCE_MS = 50;
const SETTINGS_SYNC_DEBOUNCE_MS = 150;
const HYDRATION_RETRY_MS = 2500;
const LAST_SEEN_VERSION_KEY = 'mouse_deck_last_seen_version';
const PENDING_UPDATE_META_KEY = 'mouse_deck_pending_update_meta';

function normalizeSemver(version: string | null | undefined): string {
  return (version ?? '').trim().replace(/^v/i, '');
}

function formatClockHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function resolvePreviewDeviceName(
  prevTelemetry: MouseTelemetry,
  prevSpec: MouseSpec | null | undefined
): string {
  const existing = prevTelemetry.deviceName?.trim();
  if (existing && !/\b(receiver|wired)\b/i.test(existing)) {
    return existing;
  }
  const spec = resolveDeviceSpec(prevTelemetry, prevSpec);
  const baseName = (spec.displayName || 'MOUSE DECK').trim();
  const edition = prevTelemetry.editionLabel?.trim();
  return edition ? `${baseName} — ${edition}` : baseName;
}

function normalizeAppUpdatePayload(raw: unknown): AppUpdateInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const latestRaw =
    typeof data.latestVersion === 'string'
      ? data.latestVersion
      : typeof data.latest_version === 'string'
      ? data.latest_version
      : typeof data.version === 'string'
      ? data.version
      : null;
  const currentRaw =
    typeof data.currentVersion === 'string'
      ? data.currentVersion
      : typeof data.current_version === 'string'
      ? data.current_version
      : APP_VERSION;
  const notesRaw =
    typeof data.releaseNotes === 'string'
      ? data.releaseNotes
      : typeof data.release_notes === 'string'
      ? data.release_notes
      : typeof data.body === 'string'
      ? data.body
      : null;
  const currentVersion = currentRaw || APP_VERSION;
  const available =
    typeof data.available === 'boolean' ? data.available : Boolean(latestRaw);
  return {
    available,
    currentVersion,
    latestVersion: latestRaw || currentVersion,
    releaseNotes: notesRaw,
  };
}

type WebRoute =
  | 'landing'
  | 'devices'
  | 'finder'
  | 'compare'
  | 'guide'
  | 'about'
  | 'community'
  | 'contact'
  | 'tickets'
  | 'discord-verify'
  | 'collection'
  | 'account'
  | 'login'
  | 'terms'
  | 'privacy'
  | 'demo';

interface ParsedWebUrl {
  route: WebRoute;
  lang: Language | null;
  canonicalNeeded: boolean;
  brandSlug?: string | null;
}

function langToUrlSegment(language: Language): 'jp' | 'en' {
  return language === 'ja' ? 'jp' : 'en';
}

function routePreservesSearch(route: WebRoute): boolean {
  return (
    route === 'devices' ||
    route === 'finder' ||
    route === 'compare' ||
    route === 'tickets' ||
    route === 'discord-verify'
  );
}

function buildWebPath(language: Language, route: WebRoute, brandSlug?: string | null): string {
  const seg = langToUrlSegment(language);
  if (route === 'demo') return `/${seg}/demo`;
  if (route === 'finder') return `/${seg}/finder`;
  if (route === 'compare') return `/${seg}/compare`;
  if (route === 'devices') {
    const normalizedSlug = brandSlug ? toBrandSlug(brandSlug) : '';
    return normalizedSlug ? `/${seg}/devices/${normalizedSlug}` : `/${seg}/devices`;
  }
  if (route === 'guide') return `/${seg}/guide`;
  if (route === 'about') return `/${seg}/about`;
  if (route === 'community') return `/${seg}/community`;
  if (route === 'contact') return `/${seg}/contact`;
  if (route === 'tickets') return `/${seg}/tickets`;
  if (route === 'discord-verify') return `/${seg}/discord-verify`;
  if (route === 'collection') return `/${seg}/collection`;
  if (route === 'account') return `/${seg}/account`;
  if (route === 'login') return `/${seg}/login`;
  if (route === 'terms') return `/${seg}/terms`;
  if (route === 'privacy') return `/${seg}/privacy`;
  return `/${seg}`;
}

function parseBrandSlugSegment(rawSegment: string | undefined): {
  slug: string | null;
  changed: boolean;
} {
  if (!rawSegment) return { slug: null, changed: false };
  let decoded = rawSegment;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    decoded = rawSegment;
  }
  const normalized = toBrandSlug(decoded);
  if (!normalized) {
    return { slug: null, changed: true };
  }
  return { slug: normalized, changed: rawSegment !== normalized };
}

function parseWebPathname(pathname: string): ParsedWebUrl {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const parts = normalized.split('/').filter(Boolean);

  if (parts.length === 0) {
    return { route: 'landing', lang: null, canonicalNeeded: true };
  }

  const first = parts[0].toLowerCase();
  if (first === 'jp' || first === 'en') {
    const urlLang: Language = first === 'jp' ? 'ja' : 'en';
    const second = parts[1]?.toLowerCase();
    if (!second || second === 'download') {
      return { route: 'landing', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'finder') {
      return {
        route: 'finder',
        lang: urlLang,
        brandSlug: null,
        canonicalNeeded: parts.length > 2,
      };
    }
    if (second === 'compare') {
      return {
        route: 'compare',
        lang: urlLang,
        brandSlug: null,
        canonicalNeeded: parts.length > 2,
      };
    }
    if (second === 'devices') {
      if (parts[2]?.toLowerCase() === 'finder') {
        return {
          route: 'finder',
          lang: urlLang,
          brandSlug: null,
          canonicalNeeded: true,
        };
      }
      const { slug, changed } = parseBrandSlugSegment(parts[2]);
      return {
        route: 'devices',
        lang: urlLang,
        brandSlug: slug,
        canonicalNeeded: changed || parts.length > 3,
      };
    }
    if (second === 'guide') {
      return { route: 'guide', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'about') {
      return { route: 'about', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'community') {
      return { route: 'community', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'contact') {
      return { route: 'contact', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'tickets') {
      return { route: 'tickets', lang: urlLang, canonicalNeeded: parts.length > 2 };
    }
    if (second === 'discord-verify') {
      return { route: 'discord-verify', lang: urlLang, canonicalNeeded: parts.length > 2 };
    }
    if (second === 'collection') {
      return { route: 'collection', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'account') {
      return { route: 'account', lang: urlLang, canonicalNeeded: parts.length > 2 };
    }
    if (second === 'login') {
      return { route: 'login', lang: urlLang, canonicalNeeded: parts.length > 2 };
    }
    if (second === 'terms') {
      return { route: 'terms', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'privacy') {
      return { route: 'privacy', lang: urlLang, canonicalNeeded: false };
    }
    if (second === 'legal') {
      return { route: 'terms', lang: urlLang, canonicalNeeded: true };
    }
    if (second === 'demo') {
      return { route: 'demo', lang: urlLang, canonicalNeeded: false };
    }
    return { route: 'landing', lang: urlLang, canonicalNeeded: true };
  }

  if (first === 'finder') {
    return { route: 'finder', lang: null, brandSlug: null, canonicalNeeded: true };
  }

  if (first === 'compare') {
    return { route: 'compare', lang: null, brandSlug: null, canonicalNeeded: true };
  }

  if (first === 'devices') {
    if (parts[1]?.toLowerCase() === 'finder') {
      return { route: 'finder', lang: null, brandSlug: null, canonicalNeeded: true };
    }
    const { slug } = parseBrandSlugSegment(parts[1]);
    return { route: 'devices', lang: null, brandSlug: slug, canonicalNeeded: true };
  }

  if (first === 'guide') {
    return { route: 'guide', lang: null, canonicalNeeded: true };
  }

  if (first === 'about') {
    return { route: 'about', lang: null, canonicalNeeded: true };
  }

  if (first === 'community') {
    return { route: 'community', lang: null, canonicalNeeded: true };
  }

  if (first === 'contact') {
    return { route: 'contact', lang: null, canonicalNeeded: true };
  }

  if (first === 'tickets') {
    return { route: 'tickets', lang: null, canonicalNeeded: true };
  }

  if (first === 'discord-verify') {
    return { route: 'discord-verify', lang: null, canonicalNeeded: true };
  }

  if (first === 'collection') {
    return { route: 'collection', lang: null, canonicalNeeded: true };
  }

  if (first === 'account') {
    return { route: 'account', lang: null, canonicalNeeded: true };
  }

  if (first === 'login') {
    return { route: 'login', lang: null, canonicalNeeded: true };
  }

  if (first === 'terms' || first === 'legal') {
    return { route: 'terms', lang: null, canonicalNeeded: true };
  }

  if (first === 'privacy') {
    return { route: 'privacy', lang: null, canonicalNeeded: true };
  }

  if (first === 'demo') {
    return { route: 'demo', lang: null, canonicalNeeded: true };
  }

  if (first === 'download') {
    return { route: 'landing', lang: null, canonicalNeeded: true };
  }

  return { route: 'landing', lang: null, canonicalNeeded: true };
}

export interface AppProps {
  onDongleCandidateSelected?: (payload: DongleCorrectionPayload) => void | Promise<void>;
  onDongleCorrectionSubmitted?: (payload: DongleCorrectionPayload) => void | Promise<void>;
}

interface DongleModalState {
  open: boolean;
  mode: 'select' | 'correct';
  vid?: number;
  pid?: number;
  dongleKey?: string | null;
  identificationSource?: MouseTelemetry['identificationSource'];
  candidates: SharedDongleCandidate[];
}

function buildAmbiguousDongleSignature(prompt: {
  vid?: number;
  pid?: number;
  dongleKey?: string | null;
  candidates: SharedDongleCandidate[];
}): string {
  const kinds = prompt.candidates
    .map((c) => c.deviceKind)
    .sort()
    .join(',');
  return `${prompt.dongleKey ?? ''}:${prompt.vid ?? ''}:${prompt.pid ?? ''}:${kinds}`;
}

function enrichDongleCandidates(
  candidates: SharedDongleCandidate[],
  catalog?: SupportedDeviceCatalogItem[] | null
): SharedDongleCandidate[] {
  const byKind = new Map<string, SupportedDeviceCatalogItem>();
  if (Array.isArray(catalog)) {
    for (const item of catalog) {
      byKind.set(item.deviceKind, item);
    }
  }
  const seen = new Set<string>();
  const result: SharedDongleCandidate[] = [];
  for (const cand of candidates) {
    if (!cand?.deviceKind || seen.has(cand.deviceKind)) continue;
    seen.add(cand.deviceKind);
    const catalogMatch = byKind.get(cand.deviceKind);
    result.push({
      deviceKind: cand.deviceKind,
      displayName: cand.displayName || catalogMatch?.displayName || cand.deviceKind,
      brand: cand.brand ?? catalogMatch?.brand ?? null,
      imageUrl: cand.imageUrl ?? catalogMatch?.imageUrl ?? null,
    });
  }
  return result;
}

function AppContent(
  props: AppProps & {
    registerLoginNavigator: (fn: (initialMode?: AccountAuthInitialMode) => void) => void;
    registerLoginCloser: (fn: () => void) => void;
    registerAccountNavigator: (fn: (initialTab?: AccountSettingsTab) => void) => void;
    registerTicketNavigator: (fn: (ticketId?: string | null) => void) => void;
    registerContactNavigator: (fn: (opts?: { openEmailForm?: boolean }) => void) => void;
    registerCollectionNavigator: (fn: () => void) => void;
  }
) {
  const {
    onDongleCandidateSelected,
    onDongleCorrectionSubmitted,
    registerLoginNavigator,
    registerLoginCloser,
    registerAccountNavigator,
    registerTicketNavigator,
    registerContactNavigator,
    registerCollectionNavigator,
  } = props;
  const { lang, setLang, t } = useI18n();
  const { unreadPersonalCount, unreadTicketCount, user: accountUser, openAuthModal } = useAccount();
  const [activeSupportTicketId, setActiveSupportTicketId] = useState<string | null>(null);
  const [contactAutoOpenEmailForm, setContactAutoOpenEmailForm] = useState<boolean>(false);
  const [webAccountInitialTab, setWebAccountInitialTab] = useState<AccountSettingsTab>('settings');
  const [loginInitialMode, setLoginInitialMode] = useState<AccountAuthInitialMode>('login');
  const [showAppLoginScreen, setShowAppLoginScreen] = useState<boolean>(false);
  const loginReturnRouteRef = useRef<{
    route: WebRoute;
    brandSlug: string | null;
    search: string;
  } | null>(null);
  const [appSettingsTab, setAppSettingsTab] = useState<'app' | 'account'>('app');
  const isTauri = isTauriRuntime();
  const { onlineCount, offlineCount } = usePresenceCounts();
  const [webRoute, setWebRoute] = useState<WebRoute>(() =>
    isTauri ? 'demo' : parseWebPathname(window.location.pathname).route
  );
  const [webDevicesBrandSlug, setWebDevicesBrandSlug] = useState<string | null>(() =>
    isTauri ? null : (parseWebPathname(window.location.pathname).brandSlug ?? null)
  );
  const webUrlInitializedRef = useRef<boolean>(false);
  const pendingUrlLangRef = useRef<Language | null>(null);
  const [hubState, setHubState] = useState<MouseHubState>(() => mouseApi.loadState());
  const [isHydrated, setIsHydrated] = useState<boolean>(() => !isTauri);
  const [hasRealTelemetry, setHasRealTelemetry] = useState<boolean>(() => !isTauri);

  const isHydratedRef = useRef<boolean>(!isTauri);
  isHydratedRef.current = isHydrated;

  const activeProfileIdRef = useRef<ProfileId>(hubState.activeProfileId);
  activeProfileIdRef.current = hubState.activeProfileId;

  const mountedRef = useRef<boolean>(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [activeTab, setActiveTab] = useState<TabId>('Home');
  const [collectionSnapshot, setCollectionSnapshot] = useState<CollectionSnapshot | null>(null);
  const [collectionLoaded, setCollectionLoaded] = useState<boolean>(false);
  const prevInCollectionRef = useRef<boolean | null>(null);
  const [showReturnCollectionModal, setShowReturnCollectionModal] = useState<boolean>(false);
  const [isReturningToCollection, setIsReturningToCollection] = useState<boolean>(false);
  const [showAppDevicesScreen, setShowAppDevicesScreen] = useState<boolean>(false);
  const [showAppFinderScreen, setShowAppFinderScreen] = useState<boolean>(false);
  const [showAppCompareScreen, setShowAppCompareScreen] = useState<boolean>(false);
  const [showAppExportScreen, setShowAppExportScreen] = useState<boolean>(false);
  const [appCompareInitialIds, setAppCompareInitialIds] = useState<string[] | undefined>(undefined);
  const [appFinderReturnTo, setAppFinderReturnTo] = useState<'collection' | 'devices' | 'hub'>('devices');
  const [appCompareReturnTo, setAppCompareReturnTo] = useState<'collection' | 'devices' | 'finder' | 'hub'>('devices');
  const [webCompareInitialIds, setWebCompareInitialIds] = useState<string[] | undefined>(undefined);
  const [showAppContactScreen, setShowAppContactScreen] = useState<boolean>(false);
  const [showAppTicketsScreen, setShowAppTicketsScreen] = useState<boolean>(false);
  const [showAppSettingsScreen, setShowAppSettingsScreen] = useState<boolean>(false);
  const [pendingDonglePrompt, setPendingDonglePrompt] = useState<AmbiguousDonglePrompt | null>(null);
  const [dongleModal, setDongleModal] = useState<DongleModalState>({
    open: false,
    mode: 'select',
    candidates: [],
  });
  const [isSubmittingDongleChoice, setIsSubmittingDongleChoice] = useState<boolean>(false);
  const dismissedAmbiguousKeyRef = useRef<string | null>(null);
  const dongleSelectCallbackRef = useRef(onDongleCandidateSelected);
  dongleSelectCallbackRef.current = onDongleCandidateSelected;
  const dongleCorrectionCallbackRef = useRef(onDongleCorrectionSubmitted);
  dongleCorrectionCallbackRef.current = onDongleCorrectionSubmitted;

  const [showLanguageWelcomeModal, setShowLanguageWelcomeModal] = useState<boolean>(
    () => isTauri && !hasSelectedInitialLanguage()
  );
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(
    () => isTauri && !hasCompletedOnboarding()
  );

  // Browser-only initial URL normalization (/ -> /jp or /en, /devices/<brand> -> /jp/devices/<brand>, explicit /jp|/en syncs app language)
  useEffect(() => {
    if (isTauri) return;

    const parsed = parseWebPathname(window.location.pathname);
    const effectiveLang = parsed.lang ?? lang;
    const effectiveBrandSlug = parsed.route === 'devices' ? (parsed.brandSlug ?? null) : null;
    setWebRoute(parsed.route);
    setWebDevicesBrandSlug(effectiveBrandSlug);

    if (parsed.lang && parsed.lang !== lang) {
      pendingUrlLangRef.current = parsed.lang;
      setLang(parsed.lang);
    }

    if (parsed.canonicalNeeded) {
      const targetPath = buildWebPath(effectiveLang, parsed.route, effectiveBrandSlug);
      if (window.location.pathname !== targetPath) {
        const searchSuffix = routePreservesSearch(parsed.route) ? window.location.search : '';
        window.history.replaceState({}, '', `${targetPath}${searchSuffix}${window.location.hash}`);
      }
    }

    webUrlInitializedRef.current = true;

    const handlePopState = () => {
      const nextParsed = parseWebPathname(window.location.pathname);
      setWebRoute(nextParsed.route);
      setWebDevicesBrandSlug(nextParsed.route === 'devices' ? (nextParsed.brandSlug ?? null) : null);
      if (nextParsed.lang) {
        pendingUrlLangRef.current = nextParsed.lang;
        setLang(nextParsed.lang);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
    // Run once on mount; lang updates afterward are handled by the sync effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTauri]);

  // Keep URL language prefix synchronized whenever language is changed (including from SettingsView)
  useEffect(() => {
    if (isTauri || !webUrlInitializedRef.current) return;
    if (pendingUrlLangRef.current !== null) {
      if (lang === pendingUrlLangRef.current) {
        pendingUrlLangRef.current = null;
      }
      return;
    }
    const parsed = parseWebPathname(window.location.pathname);
    const activeBrandSlug = webRoute === 'devices' ? webDevicesBrandSlug : null;
    const parsedBrandSlug = parsed.route === 'devices' ? (parsed.brandSlug ?? null) : null;
    if (
      parsed.lang !== lang ||
      parsed.route !== webRoute ||
      parsedBrandSlug !== activeBrandSlug
    ) {
      const targetPath = buildWebPath(lang, webRoute, activeBrandSlug);
      if (window.location.pathname !== targetPath) {
        const searchSuffix = routePreservesSearch(webRoute) ? window.location.search : '';
        window.history.pushState({}, '', `${targetPath}${searchSuffix}${window.location.hash}`);
      }
    }
  }, [isTauri, lang, webRoute, webDevicesBrandSlug]);

  const handleSelectWebLang = useCallback(
    (nextLang: Language) => {
      if (isTauri) return;
      pendingUrlLangRef.current = null;
      setLang(nextLang);
      const activeBrandSlug = webRoute === 'devices' ? webDevicesBrandSlug : null;
      const targetPath = buildWebPath(nextLang, webRoute, activeBrandSlug);
      if (window.location.pathname !== targetPath) {
        const searchSuffix = routePreservesSearch(webRoute) ? window.location.search : '';
        window.history.pushState({}, '', `${targetPath}${searchSuffix}${window.location.hash}`);
      }
    },
    [isTauri, setLang, webRoute, webDevicesBrandSlug]
  );

  const handleSelectWebDevicesBrandSlug = useCallback(
    (slug: string | null, options?: { replace?: boolean }) => {
      if (isTauri) return;
      const normalizedSlug = slug ? toBrandSlug(slug) || null : null;
      const targetPath = buildWebPath(lang, 'devices', normalizedSlug);
      if (window.location.pathname !== targetPath) {
        const targetUrl = `${targetPath}${window.location.search}${window.location.hash}`;
        if (options?.replace) {
          window.history.replaceState({}, '', targetUrl);
        } else {
          window.history.pushState({}, '', targetUrl);
        }
      }
      setWebDevicesBrandSlug(normalizedSlug);
    },
    [isTauri, lang]
  );

  const navigateToWebDemo = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'demo');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('demo');
    void mouseApi.returnToCollection().then((snap) => {
      if (mountedRef.current) {
        prevInCollectionRef.current = snap.inCollectionView;
        setCollectionSnapshot(snap);
        setCollectionLoaded(true);
      }
    });
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebLanding = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'landing');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('landing');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebDevices = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'devices', null);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('devices');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebFinder = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'finder');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('finder');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebCompare = useCallback(
    (deviceIds?: string[]) => {
      if (isTauri) return;
      const targetPath = buildWebPath(lang, 'compare');
      const cleaned = Array.isArray(deviceIds)
        ? deviceIds.map((id) => id.trim()).filter(Boolean).slice(0, 6)
        : [];
      const query = cleaned.length > 0 ? `?models=${encodeURIComponent(cleaned.join(','))}` : '';
      const targetUrl = `${targetPath}${query}`;
      if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
        window.history.pushState({}, '', targetUrl);
      }
      setWebCompareInitialIds(cleaned.length > 0 ? cleaned : undefined);
      setWebDevicesBrandSlug(null);
      setWebRoute('compare');
      window.scrollTo(0, 0);
    },
    [isTauri, lang]
  );

  const navigateToWebGuide = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'guide');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('guide');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebAbout = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'about');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('about');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebCommunity = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'community');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('community');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebContact = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'contact');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('contact');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebTerms = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'terms');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('terms');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebPrivacy = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'privacy');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('privacy');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebTickets = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'tickets');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('tickets');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebCollection = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'collection');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('collection');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebAccount = useCallback(() => {
    if (isTauri) return;
    const targetPath = buildWebPath(lang, 'account');
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setWebDevicesBrandSlug(null);
    setWebRoute('account');
    window.scrollTo(0, 0);
  }, [isTauri, lang]);

  const navigateToWebLogin = useCallback(
    (initialMode: AccountAuthInitialMode = 'login') => {
      if (isTauri) return;
      setLoginInitialMode(initialMode);
      const targetPath = buildWebPath(lang, 'login');
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      setWebDevicesBrandSlug(null);
      setWebRoute('login');
      window.scrollTo(0, 0);
    },
    [isTauri, lang]
  );
  const [showGuideModal, setShowGuideModal] = useState<boolean>(false);
  const [guideInitialLang, setGuideInitialLang] = useState<Language | undefined>(undefined);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [savePulseKey, setSavePulseKey] = useState<number>(1);
  const saveTimerRef = useRef<number | null>(null);
  const saveRequestIdRef = useRef<number>(0);

  const [appUpdate, setAppUpdate] = useState<AppUpdateViewState>({
    status: 'idle',
    info: null,
    lastCheckedAt: null,
    upToDateAnimKey: 0,
  });
  const [showUpdateConfirmModal, setShowUpdateConfirmModal] = useState<boolean>(false);
  const [updateCompletedInfo, setUpdateCompletedInfo] = useState<{
    previousVersion: string;
    currentVersion: string;
    rawReleaseNotes: string;
  } | null>(null);
  const [showAnnouncementsModal, setShowAnnouncementsModal] = useState<boolean>(false);

  // Detect completed desktop app update on Tauri launch and show What's New modal once
  useEffect(() => {
    if (!isTauri) return;
    try {
      const currentNorm = normalizeSemver(APP_VERSION);
      const lastSeenRaw = window.localStorage.getItem(LAST_SEEN_VERSION_KEY);
      const lastSeenNorm = normalizeSemver(lastSeenRaw);

      if (!lastSeenNorm) {
        window.localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
        return;
      }

      if (currentNorm && lastSeenNorm !== currentNorm) {
        let rawReleaseNotes = '';
        let previousVersion = lastSeenRaw || lastSeenNorm;
        const pendingRaw = window.localStorage.getItem(PENDING_UPDATE_META_KEY);
        if (pendingRaw) {
          try {
            const parsed = JSON.parse(pendingRaw) as {
              previousVersion?: unknown;
              releaseNotes?: unknown;
            };
            if (typeof parsed.previousVersion === 'string' && parsed.previousVersion.trim()) {
              previousVersion = parsed.previousVersion.trim();
            }
            if (typeof parsed.releaseNotes === 'string') {
              rawReleaseNotes = parsed.releaseNotes;
            }
          } catch {
            // Ignore malformed metadata
          }
          window.localStorage.removeItem(PENDING_UPDATE_META_KEY);
        }
        setUpdateCompletedInfo({
          previousVersion,
          currentVersion: APP_VERSION,
          rawReleaseNotes,
        });
      }
    } catch {
      // Ignore storage access errors
    }
  }, [isTauri]);

  const handleCloseUpdateCompleted = useCallback(() => {
    setUpdateCompletedInfo(null);
    try {
      window.localStorage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
      window.localStorage.removeItem(PENDING_UPDATE_META_KEY);
    } catch {
      // Ignore storage access errors
    }
  }, []);
  const {
    items: announcementItems,
    unreadCount: unreadAnnouncementCount,
    markAllRead: markAllAnnouncementsRead,
  } = useAnnouncements();
  const totalUnreadNotificationCount =
    unreadAnnouncementCount + unreadPersonalCount + unreadTicketCount;
  const webUnreadSupportCount = unreadTicketCount + unreadPersonalCount;

  // Update browser tab title prefix and dynamic Canvas favicon badge on Web
  useEffect(() => {
    if (isTauri) return;
    applyUnreadTabBadge(webUnreadSupportCount);
  }, [isTauri, webUnreadSupportCount, webRoute, lang]);

  // Allow WebSiteHeader notification bell to open global AnnouncementsModal
  useEffect(() => {
    const onOpenAnnouncementsEvent = () => {
      setShowAnnouncementsModal(true);
    };
    window.addEventListener('md-open-announcements', onOpenAnnouncementsEvent);
    return () => {
      window.removeEventListener('md-open-announcements', onOpenAnnouncementsEvent);
    };
  }, []);
  const appUpdateInfoRef = useRef<AppUpdateInfo | null>(null);
  const runAppUpdateCheckRef = useRef<((options?: { manual?: boolean }) => Promise<void>) | null>(
    null
  );
  appUpdateInfoRef.current = appUpdate.info;

  // Sync trigger states (incremented only by local user actions, never by Tauri events)
  const [profileSyncSignal, setProfileSyncSignal] = useState<{
    seq: number;
    immediate: boolean;
    profileId?: ProfileId;
  }>({ seq: 0, immediate: false });
  const [macroSyncSignal, setMacroSyncSignal] = useState<{ seq: number; slotId: number }>({
    seq: 0,
    slotId: 0,
  });
  const [settingsSyncSeq, setSettingsSyncSeq] = useState<number>(0);

  const lastHandledProfileSeqRef = useRef<number>(0);
  const lastHandledMacroSeqRef = useRef<number>(0);
  const lastHandledSettingsSeqRef = useRef<number>(0);

  // Debounce + single-flight serialization refs for syncProfileToDevice
  const profileDebounceTimerRef = useRef<number | null>(null);
  const profileSyncInFlightRef = useRef<boolean>(false);
  const pendingProfileToSyncRef = useRef<ProfileConfig | null>(null);

  // Debounce + single-flight serialization refs for updateDeviceSettings
  const settingsDebounceTimerRef = useRef<number | null>(null);
  const settingsSyncInFlightRef = useRef<boolean>(false);
  const pendingSettingsToSyncRef = useRef<DeviceSettings | null>(null);

  // Monotonic state revision counters to prevent stale fetchHubState() / fetchTelemetry() overwrites
  const stateRevisionRef = useRef<number>(0);
  const sliceRevisionRef = useRef<{
    telemetry: number;
    activeProfileId: number;
    macros: number;
    settings: number;
    profiles: Record<ProfileId, number>;
  }>({
    telemetry: 0,
    activeProfileId: 0,
    macros: 0,
    settings: 0,
    profiles: { 1: 0, 2: 0, 3: 0 },
  });

  // Hydration dedupe + reconnect detection refs
  const hydrateInFlightRef = useRef<Promise<boolean> | null>(null);
  const prevConnectedRef = useRef<boolean | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  const activeProfile = hubState.profiles[hubState.activeProfileId];
  const deviceSpec = resolveDeviceSpec(hubState.telemetry, hubState.deviceSpec);
  const isWiredOnlyDevice = isWiredOnlySpec(deviceSpec);
  const isCompletelyDisconnected =
    !hubState.telemetry.dongleConnected &&
    !hubState.telemetry.wiredConnected &&
    !hubState.telemetry.bluetoothConnected;

  // Redirect away from Battery tab if switched to a wired-only model
  useEffect(() => {
    if (activeTab === 'Battery' && isWiredOnlyDevice) {
      setActiveTab('Home');
    }
  }, [activeTab, isWiredOnlyDevice]);

  useEffect(() => {
    if (!isTauri) {
      mouseApi.saveState(hubState);
    }
  }, [hubState, isTauri]);

  // Browser Web Live Demo: initialize 3-brand My Mouse Collection snapshot
  useEffect(() => {
    if (isTauri) return;
    let cancelled = false;
    void mouseApi.getCollectionState().then((snap) => {
      if (!cancelled && mountedRef.current) {
        prevInCollectionRef.current = snap.inCollectionView;
        setCollectionSnapshot(snap);
        setCollectionLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isTauri]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (profileDebounceTimerRef.current !== null) {
        window.clearTimeout(profileDebounceTimerRef.current);
      }
      if (settingsDebounceTimerRef.current !== null) {
        window.clearTimeout(settingsDebounceTimerRef.current);
      }
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
    };
  }, []);

  const hydrateFromDevice = useCallback(
    async (options?: { scheduleRetryOnError?: boolean }): Promise<boolean> => {
      if (!isTauri) return true;
      if (hydrateInFlightRef.current) {
        return hydrateInFlightRef.current;
      }

      const task = (async () => {
        const rev = stateRevisionRef.current;
        const snapRevs = {
          telemetry: sliceRevisionRef.current.telemetry,
          activeProfileId: sliceRevisionRef.current.activeProfileId,
          macros: sliceRevisionRef.current.macros,
          settings: sliceRevisionRef.current.settings,
          profiles: { ...sliceRevisionRef.current.profiles },
        };

        try {
          const freshState = await mouseApi.fetchHubState();
          if (!mountedRef.current) return false;

          if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current);
            retryTimerRef.current = null;
          }

          isHydratedRef.current = true;
          setHasRealTelemetry(true);
          setIsHydrated(true);

          if (stateRevisionRef.current === rev) {
            prevConnectedRef.current = Boolean(
              freshState.telemetry.dongleConnected || freshState.telemetry.wiredConnected
            );
            setHubState(freshState);
          } else {
            // Merge only slices that have not received newer events or local edits while fetchHubState() was in flight
            const curRevs = sliceRevisionRef.current;
            const telemetryUnchanged = curRevs.telemetry === snapRevs.telemetry;
            if (telemetryUnchanged) {
              prevConnectedRef.current = Boolean(
                freshState.telemetry.dongleConnected || freshState.telemetry.wiredConnected
              );
            }
            setHubState((prev) => ({
              telemetry: telemetryUnchanged ? freshState.telemetry : prev.telemetry,
              deviceSpec: telemetryUnchanged
                ? freshState.deviceSpec
                : (prev.deviceSpec ?? freshState.deviceSpec),
              activeProfileId:
                curRevs.activeProfileId === snapRevs.activeProfileId
                  ? freshState.activeProfileId
                  : prev.activeProfileId,
              profiles: {
                1:
                  curRevs.profiles[1] === snapRevs.profiles[1]
                    ? freshState.profiles[1]
                    : prev.profiles[1],
                2:
                  curRevs.profiles[2] === snapRevs.profiles[2]
                    ? freshState.profiles[2]
                    : prev.profiles[2],
                3:
                  curRevs.profiles[3] === snapRevs.profiles[3]
                    ? freshState.profiles[3]
                    : prev.profiles[3],
              },
              macros: curRevs.macros === snapRevs.macros ? freshState.macros : prev.macros,
              settings: curRevs.settings === snapRevs.settings ? freshState.settings : prev.settings,
            }));
          }
          return true;
        } catch {
          if (!mountedRef.current) return false;

          try {
            const telemetry = await mouseApi.fetchTelemetry();
            if (
              mountedRef.current &&
              telemetry &&
              sliceRevisionRef.current.telemetry === snapRevs.telemetry
            ) {
              prevConnectedRef.current = Boolean(
                telemetry.dongleConnected || telemetry.wiredConnected
              );
              setHasRealTelemetry(true);
              setHubState((prev) => ({
                ...prev,
                telemetry,
              }));
            }
          } catch {
            // Keep waiting for telemetry event or next retry
          }

          if (
            options?.scheduleRetryOnError &&
            mountedRef.current &&
            !isHydratedRef.current
          ) {
            if (retryTimerRef.current !== null) {
              window.clearTimeout(retryTimerRef.current);
            }
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              if (mountedRef.current && !isHydratedRef.current) {
                void hydrateFromDevice({ scheduleRetryOnError: true });
              }
            }, HYDRATION_RETRY_MS);
          }

          return false;
        } finally {
          hydrateInFlightRef.current = null;
        }
      })();

      hydrateInFlightRef.current = task;
      return task;
    },
    [isTauri]
  );

  // Tauri startup: register all 4 event listeners via Promise.allSettled BEFORE fetchHubState()
  useEffect(() => {
    if (!isTauri) return;

    let cancelled = false;
    const unlisteners: Array<() => void> = [];

    const setupTauriBridge = async () => {
      const results = await Promise.allSettled([
        listenTauriEvent<MouseTelemetry>('telemetry-updated', (telemetry) => {
          if (cancelled || !mountedRef.current) return;
          stateRevisionRef.current += 1;
          sliceRevisionRef.current.telemetry += 1;
          const nowConnected = Boolean(
            telemetry.dongleConnected ||
              telemetry.wiredConnected ||
              telemetry.bluetoothConnected
          );
          const wasConnected = prevConnectedRef.current;
          prevConnectedRef.current = nowConnected;
          setHasRealTelemetry(true);
          setHubState((prev) => ({
            ...prev,
            telemetry,
          }));

          if (
            (wasConnected === false && nowConnected) ||
            (!isHydratedRef.current && nowConnected)
          ) {
            void hydrateFromDevice({ scheduleRetryOnError: true });
          }
        }),
        listenTauriEvent<ProfileConfig>('profile-updated', (profile) => {
          if (cancelled || !mountedRef.current || !profile || !profile.id) return;
          activeProfileIdRef.current = profile.id;
          stateRevisionRef.current += 1;
          sliceRevisionRef.current.activeProfileId += 1;
          sliceRevisionRef.current.profiles[profile.id] =
            (sliceRevisionRef.current.profiles[profile.id] ?? 0) + 1;
          setHubState((prev) => ({
            ...prev,
            activeProfileId: profile.id,
            profiles: {
              ...prev.profiles,
              [profile.id]: profile,
            },
          }));
        }),
        listenTauriEvent<{ profileId: ProfileId; activeStageIndex: number }>(
          'active-dpi-changed',
          ({ profileId, activeStageIndex }) => {
            if (cancelled || !mountedRef.current) return;
            activeProfileIdRef.current = profileId;
            stateRevisionRef.current += 1;
            sliceRevisionRef.current.activeProfileId += 1;
            sliceRevisionRef.current.profiles[profileId] =
              (sliceRevisionRef.current.profiles[profileId] ?? 0) + 1;
            setHubState((prev) => {
              const target = prev.profiles[profileId];
              if (!target) {
                return {
                  ...prev,
                  activeProfileId: profileId,
                };
              }
              return {
                ...prev,
                activeProfileId: profileId,
                profiles: {
                  ...prev.profiles,
                  [profileId]: {
                    ...target,
                    activeStageIndex,
                  },
                },
              };
            });
          }
        ),
        listenTauriEvent<DeviceSettings>('settings-updated', (settings) => {
          if (cancelled || !mountedRef.current) return;
          stateRevisionRef.current += 1;
          sliceRevisionRef.current.settings += 1;
          setHubState((prev) => ({
            ...prev,
            settings,
          }));
        }),
        listenTauriEvent<CollectionSnapshot>('collection-updated', (snap) => {
          if (cancelled || !mountedRef.current || !snap) return;
          const wasInCollection = prevInCollectionRef.current;
          prevInCollectionRef.current = snap.inCollectionView;
          setCollectionSnapshot(snap);
          setCollectionLoaded(true);
          if (wasInCollection === true && !snap.inCollectionView) {
            void hydrateFromDevice({ scheduleRetryOnError: true });
          }
        }),
        listenTauriEvent<unknown>('app-update-available', (payload) => {
          if (cancelled || !mountedRef.current) return;
          const info = normalizeAppUpdatePayload(payload);
          if (!info) return;
          const checkedAt = formatClockHHMM();
          if (info.available) {
            setAppUpdate((prev) => ({
              ...prev,
              status: 'available',
              info,
              lastCheckedAt: checkedAt,
            }));
          } else {
            setAppUpdate((prev) => ({
              ...prev,
              status: 'up-to-date',
              info,
              lastCheckedAt: checkedAt,
            }));
          }
        }),
        listenTauriEvent<unknown>('navigate-to-app-update', (payload) => {
          if (cancelled || !mountedRef.current) return;
          const info = normalizeAppUpdatePayload(payload);
          if (info) {
            const checkedAt = formatClockHHMM();
            setAppUpdate((prev) => ({
              ...prev,
              status: info.available ? 'available' : prev.status,
              info,
              lastCheckedAt: checkedAt,
            }));
          } else if (!appUpdateInfoRef.current) {
            void runAppUpdateCheckRef.current?.({ manual: true });
          }
          setShowUpdateConfirmModal(true);
        }),
        listenTauriEvent<AmbiguousDonglePrompt>('dongle-candidates-required', (prompt) => {
          if (cancelled || !mountedRef.current) return;
          if (!prompt || !Array.isArray(prompt.candidates) || prompt.candidates.length === 0) return;
          dismissedAmbiguousKeyRef.current = null;
          setPendingDonglePrompt(prompt);
          setDongleModal({
            open: true,
            mode: 'select',
            vid: prompt.vid,
            pid: prompt.pid,
            dongleKey: prompt.dongleKey,
            identificationSource: 'ambiguous',
            candidates: prompt.candidates,
          });
        }),
        listenTauriEvent<AmbiguousDonglePrompt>('ambiguous-dongle-detected', (prompt) => {
          if (cancelled || !mountedRef.current) return;
          if (!prompt || !Array.isArray(prompt.candidates) || prompt.candidates.length === 0) return;
          dismissedAmbiguousKeyRef.current = null;
          setPendingDonglePrompt(prompt);
          setDongleModal({
            open: true,
            mode: 'select',
            vid: prompt.vid,
            pid: prompt.pid,
            dongleKey: prompt.dongleKey,
            identificationSource: 'ambiguous',
            candidates: prompt.candidates,
          });
        }),
      ]);

      for (const result of results) {
        if (result.status === 'fulfilled') {
          if (cancelled) {
            try {
              result.value();
            } catch {
              // Ignore unlisten errors on teardown
            }
          } else {
            unlisteners.push(result.value);
          }
        }
      }

      if (cancelled) return;
      let snap: CollectionSnapshot | null = null;
      try {
        snap = await mouseApi.getCollectionState();
        if (!cancelled && mountedRef.current && snap) {
          prevInCollectionRef.current = snap.inCollectionView;
          setCollectionSnapshot(snap);
        }
      } catch {
        // Fallback if backend does not support collection state yet
      } finally {
        if (!cancelled && mountedRef.current) {
          setCollectionLoaded(true);
        }
      }

      if (cancelled) return;
      try {
        const pendingPrompt = await mouseApi.getPendingDongleCandidates();
        if (
          !cancelled &&
          mountedRef.current &&
          pendingPrompt &&
          Array.isArray(pendingPrompt.candidates) &&
          pendingPrompt.candidates.length > 0
        ) {
          dismissedAmbiguousKeyRef.current = null;
          setPendingDonglePrompt(pendingPrompt);
          setDongleModal({
            open: true,
            mode: 'select',
            vid: pendingPrompt.vid,
            pid: pendingPrompt.pid,
            dongleKey: pendingPrompt.dongleKey,
            identificationSource: 'ambiguous',
            candidates: pendingPrompt.candidates,
          });
        }
      } catch {
        // Optional backend command; ignore if unavailable
      }

      if (cancelled) return;
      await hydrateFromDevice({ scheduleRetryOnError: !snap?.inCollectionView });
    };

    void setupTauriBridge();

    return () => {
      cancelled = true;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      for (const unlisten of unlisteners) {
        try {
          unlisten();
        } catch {
          // Ignore unlisten errors on teardown
        }
      }
    };
  }, [isTauri, hydrateFromDevice]);

  const triggerSaveFeedback = useCallback(
    <T,>(
      syncPromise: Promise<T>,
      options?: { rollbackOnError?: boolean }
    ): Promise<boolean> => {
      const reqId = ++saveRequestIdRef.current;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      setSaveStatus('saving');
      setSavePulseKey((k) => k + 1);

      return syncPromise
        .then((result) => {
          const isOkFalse =
            typeof result === 'object' &&
            result !== null &&
            'ok' in result &&
            (result as { ok?: unknown }).ok === false;

          if (isOkFalse) {
            if (mountedRef.current && reqId === saveRequestIdRef.current) {
              setSaveStatus('error');
              setSavePulseKey((k) => k + 1);
            }
            if (
              options?.rollbackOnError &&
              isTauri &&
              mountedRef.current &&
              reqId === saveRequestIdRef.current
            ) {
              void hydrateFromDevice({ scheduleRetryOnError: false });
            }
            return false;
          }

          if (mountedRef.current && reqId === saveRequestIdRef.current) {
            saveTimerRef.current = window.setTimeout(() => {
              saveTimerRef.current = null;
              if (mountedRef.current && reqId === saveRequestIdRef.current) {
                setSaveStatus('saved');
                setSavePulseKey((k) => k + 1);
              }
            }, 320);
          }
          return true;
        })
        .catch(() => {
          if (mountedRef.current && reqId === saveRequestIdRef.current) {
            setSaveStatus('error');
            setSavePulseKey((k) => k + 1);
          }
          if (
            options?.rollbackOnError &&
            isTauri &&
            mountedRef.current &&
            reqId === saveRequestIdRef.current
          ) {
            void hydrateFromDevice({ scheduleRetryOnError: false });
          }
          return false;
        });
    },
    [isTauri, hydrateFromDevice]
  );

  // Single-flight serialized sender for syncProfileToDevice
  const flushProfileSync = useCallback(async () => {
    if (profileSyncInFlightRef.current) return;

    const nextProfile = pendingProfileToSyncRef.current;
    if (!nextProfile) return;

    pendingProfileToSyncRef.current = null;
    profileSyncInFlightRef.current = true;

    try {
      await triggerSaveFeedback(mouseApi.syncProfileToDevice(nextProfile), {
        rollbackOnError: true,
      });
    } finally {
      profileSyncInFlightRef.current = false;
      if (mountedRef.current && pendingProfileToSyncRef.current !== null) {
        void flushProfileSync();
      }
    }
  }, [triggerSaveFeedback]);

  const scheduleProfileSync = useCallback(
    (profile: ProfileConfig, immediate: boolean) => {
      pendingProfileToSyncRef.current = profile;

      if (profileDebounceTimerRef.current !== null) {
        window.clearTimeout(profileDebounceTimerRef.current);
        profileDebounceTimerRef.current = null;
      }

      if (immediate) {
        void flushProfileSync();
      } else {
        profileDebounceTimerRef.current = window.setTimeout(() => {
          profileDebounceTimerRef.current = null;
          void flushProfileSync();
        }, PROFILE_SYNC_DEBOUNCE_MS);
      }
    },
    [flushProfileSync]
  );

  // Single-flight serialized sender for updateDeviceSettings
  const flushSettingsSync = useCallback(async () => {
    if (settingsSyncInFlightRef.current) return;

    const nextSettings = pendingSettingsToSyncRef.current;
    if (!nextSettings) return;

    pendingSettingsToSyncRef.current = null;
    settingsSyncInFlightRef.current = true;

    try {
      await triggerSaveFeedback(mouseApi.updateDeviceSettings(nextSettings), {
        rollbackOnError: true,
      });
    } finally {
      settingsSyncInFlightRef.current = false;
      if (mountedRef.current && pendingSettingsToSyncRef.current !== null) {
        void flushSettingsSync();
      }
    }
  }, [triggerSaveFeedback]);

  const scheduleSettingsSync = useCallback(
    (settings: DeviceSettings) => {
      pendingSettingsToSyncRef.current = settings;

      if (settingsDebounceTimerRef.current !== null) {
        window.clearTimeout(settingsDebounceTimerRef.current);
        settingsDebounceTimerRef.current = null;
      }

      settingsDebounceTimerRef.current = window.setTimeout(() => {
        settingsDebounceTimerRef.current = null;
        void flushSettingsSync();
      }, SETTINGS_SYNC_DEBOUNCE_MS);
    },
    [flushSettingsSync]
  );

  // Effect-driven sync after pure functional state commits
  useEffect(() => {
    if (
      profileSyncSignal.seq === 0 ||
      profileSyncSignal.seq === lastHandledProfileSeqRef.current
    ) {
      return;
    }
    lastHandledProfileSeqRef.current = profileSyncSignal.seq;
    const targetPid = profileSyncSignal.profileId ?? hubState.activeProfileId;
    const targetProfile = hubState.profiles[targetPid];
    if (targetProfile) {
      scheduleProfileSync(targetProfile, profileSyncSignal.immediate);
    }
  }, [profileSyncSignal, hubState.activeProfileId, hubState.profiles, scheduleProfileSync]);

  useEffect(() => {
    if (
      macroSyncSignal.seq === 0 ||
      macroSyncSignal.seq === lastHandledMacroSeqRef.current
    ) {
      return;
    }
    lastHandledMacroSeqRef.current = macroSyncSignal.seq;
    const updatedSlot = hubState.macros.find((m) => m.slotId === macroSyncSignal.slotId);
    if (updatedSlot) {
      void triggerSaveFeedback(mouseApi.syncMacroSlot(updatedSlot), {
        rollbackOnError: true,
      });
    }
  }, [macroSyncSignal, hubState.macros, triggerSaveFeedback]);

  useEffect(() => {
    if (settingsSyncSeq === 0 || settingsSyncSeq === lastHandledSettingsSeqRef.current) {
      return;
    }
    lastHandledSettingsSeqRef.current = settingsSyncSeq;
    scheduleSettingsSync(hubState.settings);
  }, [settingsSyncSeq, hubState.settings, scheduleSettingsSync]);

  const handleCycleSaveStatusPreview = useCallback(() => {
    if (isTauri) return;
    setSaveStatus((prev) => {
      const next: SaveStatus =
        prev === 'saved' ? 'saving' : prev === 'saving' ? 'error' : 'saved';
      return next;
    });
    setSavePulseKey((k) => k + 1);
  }, [isTauri]);

  const handleUpdateProfile = useCallback(
    (updater: (prev: ProfileConfig) => ProfileConfig) => {
      if (isTauri && !isHydratedRef.current) return;
      const targetPid = activeProfileIdRef.current;
      stateRevisionRef.current += 1;
      sliceRevisionRef.current.profiles[targetPid] =
        (sliceRevisionRef.current.profiles[targetPid] ?? 0) + 1;
      setHubState((prev) => {
        const pid = prev.activeProfileId;
        const updatedProfile = updater(prev.profiles[pid]);
        return {
          ...prev,
          profiles: {
            ...prev.profiles,
            [pid]: updatedProfile,
          },
        };
      });
      setProfileSyncSignal((prev) => ({
        seq: prev.seq + 1,
        immediate: false,
      }));
    },
    [isTauri]
  );

  const handleSelectProfile = useCallback(
    (profileId: ProfileId) => {
      if (isTauri && !isHydratedRef.current) return;
      activeProfileIdRef.current = profileId;
      stateRevisionRef.current += 1;
      sliceRevisionRef.current.activeProfileId += 1;
      setHubState((prev) => ({
        ...prev,
        activeProfileId: profileId,
      }));
      setProfileSyncSignal((prev) => ({
        seq: prev.seq + 1,
        immediate: true,
        profileId,
      }));
    },
    [isTauri]
  );

  const handleUpdateTelemetryHardware = useCallback(
    (
      patch: Partial<
        Pick<MouseTelemetry, 'dongleConnected' | 'wiredConnected' | 'batteryPercent' | 'isCharging'>
      >
    ) => {
      if (isTauri) return;
      stateRevisionRef.current += 1;
      sliceRevisionRef.current.telemetry += 1;
      setHubState((prev) => {
        const nextTelemetry: MouseTelemetry = {
          ...prev.telemetry,
          ...patch,
        };
        // ハードウェア仕様に基づく自動接続モード判定（USBケーブル接続状態とレシーバー状態から自動切替）
        if (patch.wiredConnected === true && !prev.telemetry.wiredConnected) {
          nextTelemetry.connectionMode = 'Wired';
          nextTelemetry.isCharging = true;
        } else if (patch.wiredConnected === false && nextTelemetry.dongleConnected) {
          nextTelemetry.connectionMode = '2.4GHz';
          nextTelemetry.isCharging = false;
        } else if (
          patch.dongleConnected === false &&
          prev.telemetry.connectionMode === '2.4GHz' &&
          nextTelemetry.wiredConnected
        ) {
          nextTelemetry.connectionMode = 'Wired';
          nextTelemetry.isCharging = true;
        } else if (
          patch.dongleConnected === true &&
          !nextTelemetry.wiredConnected
        ) {
          nextTelemetry.connectionMode = '2.4GHz';
          nextTelemetry.isCharging = false;
        }

        nextTelemetry.deviceName = resolvePreviewDeviceName(
          prev.telemetry,
          prev.deviceSpec
        );

        if (nextTelemetry.isCharging) {
          const currentPct = nextTelemetry.virtualBatteryPercent ?? nextTelemetry.batteryPercent;
          const targetPct = Math.min(99, Math.max(50, Math.round(prev.settings.chargeTargetPct ?? 80)));
          nextTelemetry.chargeStatus = currentPct >= 100 ? 'Done' : 'Estimating';
          nextTelemetry.estimatedChargeMinutes =
            currentPct >= 100 ? 0 : Math.max(1, Math.round((100 - currentPct) * 1.75));
          nextTelemetry.estimatedChargeMinutesToTarget =
            currentPct >= targetPct ? 0 : Math.max(1, Math.round((targetPct - currentPct) * 1.75));
        } else {
          nextTelemetry.chargeStatus = 'Inactive';
        }

        return {
          ...prev,
          telemetry: nextTelemetry,
        };
      });
    },
    [isTauri]
  );

  const handleToggleDongleConnected = useCallback(() => {
    if (isTauri) return;
    stateRevisionRef.current += 1;
    sliceRevisionRef.current.telemetry += 1;
    setHubState((prev) => {
      const nextDongle = !prev.telemetry.dongleConnected;
      const nextTelemetry: MouseTelemetry = {
        ...prev.telemetry,
        dongleConnected: nextDongle,
      };

      if (!nextDongle && prev.telemetry.connectionMode === '2.4GHz' && nextTelemetry.wiredConnected) {
        nextTelemetry.connectionMode = 'Wired';
        nextTelemetry.isCharging = true;
      } else if (nextDongle && !nextTelemetry.wiredConnected) {
        nextTelemetry.connectionMode = '2.4GHz';
        nextTelemetry.isCharging = false;
      }

      nextTelemetry.deviceName = resolvePreviewDeviceName(
        prev.telemetry,
        prev.deviceSpec
      );

      if (nextTelemetry.isCharging) {
        const currentPct = nextTelemetry.virtualBatteryPercent ?? nextTelemetry.batteryPercent;
        const targetPct = Math.min(99, Math.max(50, Math.round(prev.settings.chargeTargetPct ?? 80)));
        nextTelemetry.chargeStatus = currentPct >= 100 ? 'Done' : 'Estimating';
        nextTelemetry.estimatedChargeMinutes =
          currentPct >= 100 ? 0 : Math.max(1, Math.round((100 - currentPct) * 1.75));
        nextTelemetry.estimatedChargeMinutesToTarget =
          currentPct >= targetPct ? 0 : Math.max(1, Math.round((targetPct - currentPct) * 1.75));
      } else {
        nextTelemetry.chargeStatus = 'Inactive';
      }

      return {
        ...prev,
        telemetry: nextTelemetry,
      };
    });
  }, [isTauri]);

  const handleUpdateMacro = useCallback(
    (slotId: number, updater: (prev: MacroSlot) => MacroSlot) => {
      if (isTauri && !isHydratedRef.current) return;
      stateRevisionRef.current += 1;
      sliceRevisionRef.current.macros += 1;
      setHubState((prev) => ({
        ...prev,
        macros: prev.macros.map((m) => (m.slotId === slotId ? updater(m) : m)),
      }));
      setMacroSyncSignal((prev) => ({
        seq: prev.seq + 1,
        slotId,
      }));
    },
    [isTauri]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<DeviceSettings>) => {
      if (isTauri && !isHydratedRef.current) return;
      stateRevisionRef.current += 1;
      sliceRevisionRef.current.settings += 1;
      setHubState((prev) => {
        const nextSettings: DeviceSettings = {
          ...prev.settings,
          ...patch,
        };
        if (typeof nextSettings.lowBatteryThreshold === 'number') {
          nextSettings.lowBatteryThreshold = Math.min(
            99,
            Math.max(1, Math.round(nextSettings.lowBatteryThreshold))
          );
        }
        if (typeof nextSettings.chargeTargetPct === 'number') {
          nextSettings.chargeTargetPct = Math.min(
            99,
            Math.max(50, Math.round(nextSettings.chargeTargetPct))
          );
        }

        let nextTelemetry = prev.telemetry;
        if (!isTauri) {
          const currentPct = prev.telemetry.virtualBatteryPercent ?? prev.telemetry.batteryPercent;
          const targetPct = nextSettings.chargeTargetPct ?? 80;
          nextTelemetry = {
            ...prev.telemetry,
            estimatedChargeMinutesToTarget:
              currentPct >= targetPct
                ? 0
                : Math.max(1, Math.round((targetPct - currentPct) * 1.75)),
          };
        }

        return {
          ...prev,
          telemetry: nextTelemetry,
          settings: nextSettings,
        };
      });
      setSettingsSyncSeq((s) => s + 1);
    },
    [isTauri]
  );

  const handleSelectInitialLanguage = useCallback(
    (nextLang: Language) => {
      setLang(nextLang);
      handleUpdateSettings({ language: nextLang });
    },
    [setLang, handleUpdateSettings]
  );

  const handleConfirmInitialLanguage = useCallback(
    (nextLang: Language) => {
      setLang(nextLang);
      handleUpdateSettings({ language: nextLang });
      setShowLanguageWelcomeModal(false);
    },
    [setLang, handleUpdateSettings]
  );

  const handleFactoryReset = useCallback(async () => {
    if (isTauri && !isHydratedRef.current) return;

    // Cancel any pending debounced profile/settings syncs before factory reset
    if (profileDebounceTimerRef.current !== null) {
      window.clearTimeout(profileDebounceTimerRef.current);
      profileDebounceTimerRef.current = null;
    }
    pendingProfileToSyncRef.current = null;

    if (settingsDebounceTimerRef.current !== null) {
      window.clearTimeout(settingsDebounceTimerRef.current);
      settingsDebounceTimerRef.current = null;
    }
    pendingSettingsToSyncRef.current = null;

    stateRevisionRef.current += 1;
    sliceRevisionRef.current.telemetry += 1;
    sliceRevisionRef.current.activeProfileId += 1;
    sliceRevisionRef.current.macros += 1;
    sliceRevisionRef.current.settings += 1;
    sliceRevisionRef.current.profiles[1] += 1;
    sliceRevisionRef.current.profiles[2] += 1;
    sliceRevisionRef.current.profiles[3] += 1;

    const p = mouseApi.factoryResetDevice();
    void triggerSaveFeedback(p, { rollbackOnError: false });
    try {
      const resetState = await p;
      if (mountedRef.current) {
        if (profileDebounceTimerRef.current !== null) {
          window.clearTimeout(profileDebounceTimerRef.current);
          profileDebounceTimerRef.current = null;
        }
        pendingProfileToSyncRef.current = null;
        if (settingsDebounceTimerRef.current !== null) {
          window.clearTimeout(settingsDebounceTimerRef.current);
          settingsDebounceTimerRef.current = null;
        }
        pendingSettingsToSyncRef.current = null;

        stateRevisionRef.current += 1;
        sliceRevisionRef.current.telemetry += 1;
        sliceRevisionRef.current.activeProfileId += 1;
        sliceRevisionRef.current.macros += 1;
        sliceRevisionRef.current.settings += 1;
        sliceRevisionRef.current.profiles[1] += 1;
        sliceRevisionRef.current.profiles[2] += 1;
        sliceRevisionRef.current.profiles[3] += 1;
        setHubState(resetState);
      }
    } catch {
      // Save feedback handles error status; prevent unhandled rejection
    }
  }, [isTauri, triggerSaveFeedback]);

  const handleCloseWelcome = useCallback(() => {
    markOnboardingCompleted();
    setShowWelcomeModal(false);
  }, []);

  const handleOpenFullGuideFromWelcome = useCallback((preferredLang: Language) => {
    markOnboardingCompleted();
    setShowWelcomeModal(false);
    setGuideInitialLang(preferredLang);
    setShowGuideModal(true);
  }, []);

  const runAppUpdateCheck = useCallback(async (options?: { manual?: boolean }) => {
    const manual = Boolean(options?.manual);
    if (manual) {
      setAppUpdate((prev) => ({ ...prev, status: 'checking' }));
    }
    try {
      const info = await mouseApi.checkAppUpdate();
      if (!mountedRef.current) return;
      const checkedAt = formatClockHHMM();
      if (info.available) {
        setAppUpdate((prev) => ({
          ...prev,
          status: 'available',
          info,
          lastCheckedAt: checkedAt,
        }));
      } else {
        setAppUpdate((prev) => ({
          status: 'up-to-date',
          info,
          lastCheckedAt: checkedAt,
          upToDateAnimKey: manual ? prev.upToDateAnimKey + 1 : prev.upToDateAnimKey,
        }));
      }
    } catch {
      if (!mountedRef.current) return;
      if (manual) {
        setAppUpdate((prev) => ({ ...prev, status: 'error' }));
      }
    }
  }, []);

  runAppUpdateCheckRef.current = runAppUpdateCheck;

  const handleInstallAppUpdate = useCallback(async () => {
    setAppUpdate((prev) => ({ ...prev, status: 'installing' }));
    try {
      try {
        window.localStorage.setItem(
          PENDING_UPDATE_META_KEY,
          JSON.stringify({
            previousVersion: appUpdateInfoRef.current?.currentVersion || APP_VERSION,
            targetVersion: appUpdateInfoRef.current?.latestVersion || '',
            releaseNotes: appUpdateInfoRef.current?.releaseNotes || '',
          })
        );
      } catch {
        // Ignore storage errors
      }
      const res = await mouseApi.installAppUpdate();
      if (!mountedRef.current) return;
      setAppUpdate((prev) => ({
        ...prev,
        status: res.ok ? 'done' : 'error',
      }));
    } catch {
      if (!mountedRef.current) return;
      setAppUpdate((prev) => ({ ...prev, status: 'error' }));
    }
  }, []);

  const handleOpenUpdateModal = useCallback(() => {
    if (!appUpdateInfoRef.current) {
      void runAppUpdateCheck({ manual: true });
    }
    setShowUpdateConfirmModal(true);
  }, [runAppUpdateCheck]);

  const hasUpdateAvailable =
    appUpdate.status === 'available' ||
    (Boolean(appUpdate.info?.available) &&
      (appUpdate.status === 'installing' || appUpdate.status === 'error'));

  const activeDeviceKind = resolveDeviceKind(hubState.telemetry);

  const handleSelectCollectionDevice = useCallback(
    async (deviceKind: string) => {
      const nextSnap = await mouseApi.selectCollectionDevice(deviceKind);
      if (!mountedRef.current) return;
      prevInCollectionRef.current = nextSnap.inCollectionView;
      if (isTauri) {
        await hydrateFromDevice({ scheduleRetryOnError: true });
        if (!mountedRef.current) return;
      } else {
        const picked = nextSnap.devices.find((d) => d.deviceKind === deviceKind);
        setHubState((prev) => {
          const demo = getDemoHubStateForDevice(deviceKind, prev.settings);
          if (!picked) return demo;
          return {
            ...demo,
            deviceSpec: picked.spec ?? demo.deviceSpec,
            telemetry: {
              ...demo.telemetry,
              deviceName: picked.displayName || demo.telemetry.deviceName,
              editionLabel: picked.editionLabel ?? demo.telemetry.editionLabel ?? null,
              connectionMode: picked.connectionMode ?? demo.telemetry.connectionMode,
              bluetoothConnected:
                picked.bluetoothConnected ?? picked.connectionMode === 'Bluetooth',
            },
          };
        });
      }
      setActiveTab('Home');
      setCollectionSnapshot(nextSnap);
    },
    [isTauri, hydrateFromDevice]
  );

  const handleReturnToCollection = useCallback(async () => {
    const nextSnap = await mouseApi.returnToCollection();
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleRequestReturnToCollection = useCallback(() => {
    setShowReturnCollectionModal(true);
  }, []);

  const handleConfirmReturnToCollection = useCallback(async () => {
    if (isReturningToCollection) return;
    setIsReturningToCollection(true);
    try {
      await handleReturnToCollection();
      if (mountedRef.current) {
        setShowReturnCollectionModal(false);
      }
    } finally {
      if (mountedRef.current) {
        setIsReturningToCollection(false);
      }
    }
  }, [isReturningToCollection, handleReturnToCollection]);

  useEffect(() => {
    if (!showReturnCollectionModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isReturningToCollection) {
        setShowReturnCollectionModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showReturnCollectionModal, isReturningToCollection]);

  const handleRescanCollection = useCallback(async () => {
    const nextSnap = await mouseApi.rescanCollectionDevices();
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleSetFavoriteDevice = useCallback(async (deviceKind: string | null) => {
    const nextSnap = await mouseApi.setFavoriteDevice(deviceKind);
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleAddCollectionDevice = useCallback(async (deviceKind: string) => {
    const nextSnap = await mouseApi.addCollectionDevice(deviceKind);
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleRemoveCollectionDevice = useCallback(async (deviceKind: string) => {
    const nextSnap = await mouseApi.removeCollectionDevice(deviceKind);
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handlePickCollectionImage = useCallback(async (deviceKind: string) => {
    const nextSnap = await mouseApi.pickCollectionDeviceImage(deviceKind);
    if (!mountedRef.current || !nextSnap) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleClearCollectionImage = useCallback(async (deviceKind: string) => {
    const nextSnap = await mouseApi.clearCollectionDeviceImage(deviceKind);
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleSetPresetImage = useCallback(
    async (
      deviceKind: string,
      eid: number | null | undefined,
      presetImageUrl: string | null,
      presetLabel?: string | null
    ) => {
      const nextSnap = await mouseApi.setCollectionDevicePresetImage(
        deviceKind,
        eid,
        presetImageUrl,
        presetLabel
      );
      if (!mountedRef.current) return;
      prevInCollectionRef.current = nextSnap.inCollectionView;
      setCollectionSnapshot(nextSnap);
    },
    []
  );

  const handleScanUnregisteredDevices = useCallback(async () => {
    return await mouseApi.scanUnregisteredDevices();
  }, []);

  const handleRegisterDetectedDevice = useCallback(
    async (
      deviceKind: string,
      eid: number | null | undefined,
      presetImageUrl: string | null,
      presetLabel: string | null
    ) => {
      const nextSnap = await mouseApi.registerDetectedDevice(
        deviceKind,
        eid,
        presetImageUrl,
        presetLabel
      );
      if (!mountedRef.current) return;
      prevInCollectionRef.current = nextSnap.inCollectionView;
      setCollectionSnapshot(nextSnap);
    },
    []
  );

  const handleDevAddModels = useCallback(async (deviceKinds: string[]) => {
    const nextSnap = await mouseApi.devAddModelsToCollection(deviceKinds);
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleDevAddAllModels = useCallback(async () => {
    const nextSnap = await mouseApi.devAddAllModelsToCollection();
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const handleDevResetCollection = useCallback(async () => {
    const nextSnap = await mouseApi.devResetCollection();
    if (!mountedRef.current) return;
    prevInCollectionRef.current = nextSnap.inCollectionView;
    setCollectionSnapshot(nextSnap);
  }, []);

  const isWebLanding = !isTauri && webRoute === 'landing';
  const isWebDevices = !isTauri && webRoute === 'devices';
  const isWebFinder = !isTauri && webRoute === 'finder';
  const isWebCompare = !isTauri && webRoute === 'compare';
  const isWebGuide = !isTauri && webRoute === 'guide';
  const isWebAbout = !isTauri && webRoute === 'about';
  const isWebCommunity = !isTauri && webRoute === 'community';
  const isWebContact = !isTauri && webRoute === 'contact';
  const isWebTickets = !isTauri && webRoute === 'tickets';
  const isWebDiscordVerify = !isTauri && webRoute === 'discord-verify';
  const isWebCollection = !isTauri && webRoute === 'collection';
  const isWebAccount = !isTauri && webRoute === 'account';
  const isWebLogin = !isTauri && webRoute === 'login';
  const isWebTerms = !isTauri && webRoute === 'terms';
  const isWebPrivacy = !isTauri && webRoute === 'privacy';
  const isWebDemo = !isTauri && webRoute === 'demo';
  const isAnyPublicWebPage =
    isWebLanding ||
    isWebDevices ||
    isWebFinder ||
    isWebCompare ||
    isWebGuide ||
    isWebAbout ||
    isWebCommunity ||
    isWebContact ||
    isWebTickets ||
    isWebDiscordVerify ||
    isWebCollection ||
    isWebAccount ||
    isWebLogin ||
    isWebTerms ||
    isWebPrivacy;
  const effectiveDemoMode = isWebDemo;

  // Sync desktop collection metadata & VERIFIED status to signed-in MOUSE DECK Account
  useEffect(() => {
    if (!accountUser || !collectionSnapshot?.devices || collectionSnapshot.devices.length === 0) {
      return;
    }
    if (!isTauri && !isWebDemo) return;
    void accountTicketApi.syncCollectionSnapshot(
      collectionSnapshot.devices.map((d) => ({
        deviceKind: d.deviceKind,
        displayName: d.displayName,
        brand: d.brand ?? '',
        editionLabel: d.editionLabel ?? null,
        imageUrl: d.imageUrl ?? null,
        verifiedHardware: Boolean(d.online || d.lastSeenAt),
        verifiedAt: d.lastSeenAt ?? null,
        isFavorite: Boolean(d.isFavorite),
        lastConnectedAt: d.lastSeenAt ?? null,
      }))
    );
  }, [accountUser, collectionSnapshot?.devices, isTauri, isWebDemo]);

  // Keep local anonId state aligned when logout rotates the anonymous ID
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAnonIdUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ anonId?: string | null }>;
      const nextAnonId =
        typeof custom.detail?.anonId === 'string' && custom.detail.anonId.trim()
          ? custom.detail.anonId.trim()
          : undefined;
      setHubState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          userId: undefined,
          ...(nextAnonId ? { anonId: nextAnonId } : {}),
        },
      }));
    };
    window.addEventListener('md-anon-id-updated', handleAnonIdUpdated as EventListener);
    return () => {
      window.removeEventListener('md-anon-id-updated', handleAnonIdUpdated as EventListener);
    };
  }, []);

  // Cloud App Settings Auto-Save: startup / login restore & 600ms debounced save (opt-in only)
  const cloudSyncEnabled = accountUser?.preferences?.cloudSettingsSyncEnabled === true;
  const cloudSyncAccountId = accountUser?.id ?? null;
  const latestHubSettingsRef = useRef<DeviceSettings>(hubState.settings);
  latestHubSettingsRef.current = hubState.settings;
  const cloudRestoredAccountRef = useRef<string | null>(null);
  const cloudLastSnapshotRef = useRef<string | null>(null);
  const cloudDebounceTimerRef = useRef<number | null>(null);
  const [cloudRestoreReadyAccountId, setCloudRestoreReadyAccountId] = useState<string | null>(null);
  const [localExportPresetsSeq, setLocalExportPresetsSeq] = useState<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onExportPresetsUpdated = () => setLocalExportPresetsSeq((n) => n + 1);
    window.addEventListener('md-export-presets-local-updated', onExportPresetsUpdated);
    return () => {
      window.removeEventListener('md-export-presets-local-updated', onExportPresetsUpdated);
    };
  }, []);

  useEffect(() => {
    if (!accountUser || !cloudSyncEnabled) {
      cloudRestoredAccountRef.current = null;
      cloudLastSnapshotRef.current = null;
      setCloudRestoreReadyAccountId(null);
      return;
    }
    if (isTauri && !isHydrated) return;
    if (cloudRestoredAccountRef.current === accountUser.id) return;

    let cancelled = false;
    cloudRestoredAccountRef.current = accountUser.id;

    void accountTicketApi
      .getSyncedAppSettings(accountUser)
      .then((payload) => {
        if (cancelled) return;
        if (payload?.settings && typeof payload.settings === 'object') {
          const safeRestored = buildCloudSafeAppSettings(payload.settings);
          const mergedSettings: DeviceSettings = {
            ...latestHubSettingsRef.current,
            ...safeRestored,
          };
          if (Object.keys(safeRestored).length > 0) {
            if (safeRestored.language === 'ja' || safeRestored.language === 'en') {
              setLang(safeRestored.language);
            }
            setHubState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                ...safeRestored,
              },
            }));
            scheduleSettingsSync(mergedSettings);
          }
          if (Array.isArray(payload.exportPresets)) {
            writeLocalExportPresetsFromCloud(payload.exportPresets);
          }
          cloudLastSnapshotRef.current = JSON.stringify({
            settings: buildCloudSafeAppSettings(mergedSettings),
            exportPresets: Array.isArray(payload.exportPresets)
              ? payload.exportPresets
              : readLocalExportPresets(),
          });
        }
        setCloudRestoreReadyAccountId(accountUser.id);
      })
      .catch(() => {
        if (!cancelled) {
          setCloudRestoreReadyAccountId(accountUser.id);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accountUser, cloudSyncEnabled, isHydrated, isTauri, scheduleSettingsSync, setLang]);

  useEffect(() => {
    if (cloudDebounceTimerRef.current !== null) {
      window.clearTimeout(cloudDebounceTimerRef.current);
      cloudDebounceTimerRef.current = null;
    }
    if (!cloudSyncAccountId || !cloudSyncEnabled) return;
    if (isTauri && !isHydrated) return;
    if (cloudRestoreReadyAccountId !== cloudSyncAccountId) return;

    const safeSettings = buildCloudSafeAppSettings(hubState.settings);
    const exportPresets = readLocalExportPresets();
    const serialized = JSON.stringify({ settings: safeSettings, exportPresets });
    if (serialized === cloudLastSnapshotRef.current) return;

    cloudDebounceTimerRef.current = window.setTimeout(() => {
      cloudDebounceTimerRef.current = null;
      cloudLastSnapshotRef.current = serialized;
      void accountTicketApi.syncAppSettings({
        version: 1,
        updatedAt: new Date().toISOString(),
        settings: safeSettings as Record<string, unknown>,
        exportPresets,
      });
    }, 600);

    return () => {
      if (cloudDebounceTimerRef.current !== null) {
        window.clearTimeout(cloudDebounceTimerRef.current);
        cloudDebounceTimerRef.current = null;
      }
    };
  }, [
    cloudRestoreReadyAccountId,
    cloudSyncAccountId,
    cloudSyncEnabled,
    hubState.settings,
    isHydrated,
    isTauri,
    localExportPresetsSeq,
  ]);

  const handleOpenSupportTicket = useCallback(
    (ticketId?: string | null) => {
      setActiveSupportTicketId(ticketId ?? null);
      if (isAnyPublicWebPage && !isTauri) {
        navigateToWebTickets();
      } else {
        setShowAppContactScreen(false);
        setShowAppSettingsScreen(false);
        setShowAppDevicesScreen(false);
        setShowAppFinderScreen(false);
        setShowAppCompareScreen(false);
        setShowAppExportScreen(false);
        setShowAppTicketsScreen(true);
      }
    },
    [isAnyPublicWebPage, isTauri, navigateToWebTickets]
  );

  const handleOpenContactFromAccount = useCallback(
    (opts?: { openEmailForm?: boolean }) => {
      setActiveSupportTicketId(null);
      if (opts?.openEmailForm) {
        setContactAutoOpenEmailForm(true);
      }
      if (isAnyPublicWebPage && !isTauri) {
        navigateToWebContact();
      } else {
        setShowAppTicketsScreen(false);
        setShowAppSettingsScreen(false);
        setShowAppDevicesScreen(false);
        setShowAppFinderScreen(false);
        setShowAppCompareScreen(false);
        setShowAppExportScreen(false);
        setShowAppContactScreen(true);
      }
    },
    [isAnyPublicWebPage, isTauri, navigateToWebContact]
  );

  const handleOpenCollectionFromAccount = useCallback(() => {
    if (!isTauri) {
      navigateToWebCollection();
    } else {
      setShowAppTicketsScreen(false);
      setShowAppContactScreen(false);
      setShowAppSettingsScreen(false);
      setShowAppDevicesScreen(false);
      setShowAppFinderScreen(false);
      setShowAppCompareScreen(false);
      setShowAppExportScreen(false);
    }
  }, [isTauri, navigateToWebCollection]);

  const handleOpenAccountFromAccount = useCallback(
    (initialTab: AccountSettingsTab = 'settings') => {
      if (isAnyPublicWebPage && !isTauri) {
        setWebAccountInitialTab(initialTab);
        navigateToWebAccount();
      } else {
        setShowAppTicketsScreen(false);
        setShowAppContactScreen(false);
        setShowAppDevicesScreen(false);
        setShowAppFinderScreen(false);
        setShowAppCompareScreen(false);
        setShowAppExportScreen(false);
        setAppSettingsTab(initialTab === 'account' ? 'account' : 'app');
        setShowAppSettingsScreen(true);
      }
    },
    [isAnyPublicWebPage, isTauri, navigateToWebAccount]
  );

  const handleOpenLoginFromAccount = useCallback(
    (initialMode: AccountAuthInitialMode = 'login') => {
      setLoginInitialMode(initialMode);
      if (isAnyPublicWebPage && !isTauri) {
        if (webRoute !== 'login') {
          loginReturnRouteRef.current = {
            route: webRoute,
            brandSlug: webRoute === 'devices' ? webDevicesBrandSlug : null,
            search: typeof window !== 'undefined' ? window.location.search : '',
          };
        }
        navigateToWebLogin(initialMode);
      } else {
        setShowAppLoginScreen(true);
      }
    },
    [isAnyPublicWebPage, isTauri, webRoute, webDevicesBrandSlug, navigateToWebLogin]
  );

  const handleCloseLoginFromAccount = useCallback(() => {
    setShowAppLoginScreen(false);
    if (!isTauri && webRoute === 'login') {
      const returnTo = loginReturnRouteRef.current;
      loginReturnRouteRef.current = null;
      if (returnTo && returnTo.route !== 'login') {
        const targetPath = buildWebPath(lang, returnTo.route, returnTo.brandSlug);
        const searchSuffix = routePreservesSearch(returnTo.route) ? returnTo.search : '';
        const nextUrl = `${targetPath}${searchSuffix}`;
        if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
          window.history.pushState({}, '', nextUrl);
        }
        setWebDevicesBrandSlug(returnTo.route === 'devices' ? returnTo.brandSlug : null);
        setWebRoute(returnTo.route);
        window.scrollTo(0, 0);
      } else {
        navigateToWebLanding();
      }
    }
  }, [isTauri, webRoute, lang, navigateToWebLanding]);

  useEffect(() => {
    registerLoginNavigator(handleOpenLoginFromAccount);
  }, [registerLoginNavigator, handleOpenLoginFromAccount]);

  useEffect(() => {
    registerLoginCloser(handleCloseLoginFromAccount);
  }, [registerLoginCloser, handleCloseLoginFromAccount]);

  useEffect(() => {
    registerAccountNavigator(handleOpenAccountFromAccount);
  }, [registerAccountNavigator, handleOpenAccountFromAccount]);

  useEffect(() => {
    registerTicketNavigator(handleOpenSupportTicket);
  }, [registerTicketNavigator, handleOpenSupportTicket]);

  useEffect(() => {
    registerContactNavigator(handleOpenContactFromAccount);
  }, [registerContactNavigator, handleOpenContactFromAccount]);

  useEffect(() => {
    registerCollectionNavigator(handleOpenCollectionFromAccount);
  }, [registerCollectionNavigator, handleOpenCollectionFromAccount]);

  const showInitialHydrationLoading =
    (isTauri &&
      !(collectionSnapshot?.inCollectionView === true) &&
      (!collectionLoaded || (!isHydrated && !(hasRealTelemetry && isCompletelyDisconnected)))) ||
    (isWebDemo && !collectionLoaded);

  const showConnectionGate =
    !isAnyPublicWebPage &&
    !showInitialHydrationLoading &&
    Boolean(collectionSnapshot?.inCollectionView);

  const handleDemoTourSelectTab = useCallback(
    async (tab: TabId) => {
      if (showConnectionGate && collectionSnapshot) {
        const firstConnected =
          collectionSnapshot.devices.find((d) => d.online) ??
          collectionSnapshot.devices[0];
        if (firstConnected) {
          await handleSelectCollectionDevice(firstConnected.deviceKind);
          if (!mountedRef.current) return;
        }
      }
      setActiveTab(tab);
    },
    [showConnectionGate, collectionSnapshot, handleSelectCollectionDevice]
  );

  useEffect(() => {
    if (isAnyPublicWebPage) {
      if (showAppLoginScreen) setShowAppLoginScreen(false);
      if (showAppContactScreen) setShowAppContactScreen(false);
      if (showAppTicketsScreen) setShowAppTicketsScreen(false);
      if (showAppSettingsScreen) setShowAppSettingsScreen(false);
      if (showAppDevicesScreen) setShowAppDevicesScreen(false);
      if (showAppFinderScreen) setShowAppFinderScreen(false);
      if (showAppCompareScreen) setShowAppCompareScreen(false);
      if (showAppExportScreen) setShowAppExportScreen(false);
    }
  }, [
    isAnyPublicWebPage,
    showAppLoginScreen,
    showAppContactScreen,
    showAppTicketsScreen,
    showAppSettingsScreen,
    showAppDevicesScreen,
    showAppFinderScreen,
    showAppCompareScreen,
    showAppExportScreen,
  ]);

  // Auto-open candidate picker when telemetry reports an unresolved shared dongle
  useEffect(() => {
    const tel = hubState.telemetry;
    const telCandidates = tel.sharedDongleCandidates;
    if (
      tel.identificationSource === 'ambiguous' &&
      Array.isArray(telCandidates) &&
      telCandidates.length > 0
    ) {
      const prompt: AmbiguousDonglePrompt = {
        vid: tel.vid ?? 0,
        pid: tel.pid ?? 0,
        dongleKey: tel.sharedDongleKey,
        candidates: telCandidates,
      };
      const sig = buildAmbiguousDongleSignature(prompt);
      if (dismissedAmbiguousKeyRef.current !== sig) {
        setPendingDonglePrompt(prompt);
        setDongleModal({
          open: true,
          mode: 'select',
          vid: tel.vid,
          pid: tel.pid,
          dongleKey: tel.sharedDongleKey,
          identificationSource: 'ambiguous',
          candidates: telCandidates,
        });
      }
    } else if (tel.identificationSource !== 'ambiguous') {
      dismissedAmbiguousKeyRef.current = null;
    }
  }, [
    hubState.telemetry.identificationSource,
    hubState.telemetry.sharedDongleCandidates,
    hubState.telemetry.sharedDongleKey,
    hubState.telemetry.vid,
    hubState.telemetry.pid,
  ]);

  const showWrongMouseLink = Boolean(
    !isCompletelyDisconnected &&
      (hubState.telemetry.sharedDongle ||
        hubState.telemetry.identificationSource === 'shared_dongle_server' ||
        hubState.telemetry.identificationSource === 'shared_dongle_local' ||
        hubState.telemetry.identificationSource === 'shared_dongle_user' ||
        (Array.isArray(hubState.telemetry.sharedDongleCandidates) &&
          hubState.telemetry.sharedDongleCandidates.length > 1) ||
        Boolean(pendingDonglePrompt && pendingDonglePrompt.candidates.length > 1))
  );

  const enrichedDongleModalCandidates = useMemo(
    () => enrichDongleCandidates(dongleModal.candidates, collectionSnapshot?.catalog),
    [dongleModal.candidates, collectionSnapshot?.catalog]
  );

  const handleCloseDongleModal = useCallback(() => {
    if (dongleModal.mode === 'select' && dongleModal.candidates.length > 0) {
      dismissedAmbiguousKeyRef.current = buildAmbiguousDongleSignature({
        vid: dongleModal.vid,
        pid: dongleModal.pid,
        dongleKey: dongleModal.dongleKey,
        candidates: dongleModal.candidates,
      });
    }
    setDongleModal((prev) => ({ ...prev, open: false }));
  }, [dongleModal]);

  const handleOpenWrongMouseModal = useCallback(async () => {
    const tel = hubState.telemetry;
    let rawCandidates: SharedDongleCandidate[] =
      Array.isArray(tel.sharedDongleCandidates) && tel.sharedDongleCandidates.length > 0
        ? tel.sharedDongleCandidates
        : pendingDonglePrompt && pendingDonglePrompt.candidates.length > 0
          ? pendingDonglePrompt.candidates
          : [];

    if (rawCandidates.length === 0) {
      try {
        rawCandidates = await mouseApi.getSharedDongleCandidates(
          tel.vid,
          tel.pid,
          tel.sharedDongleKey
        );
      } catch {
        rawCandidates = [];
      }
    }

    if (!mountedRef.current) return;
    setDongleModal({
      open: true,
      mode: 'correct',
      vid: tel.vid ?? pendingDonglePrompt?.vid,
      pid: tel.pid ?? pendingDonglePrompt?.pid,
      dongleKey: tel.sharedDongleKey ?? pendingDonglePrompt?.dongleKey,
      identificationSource: tel.identificationSource ?? 'shared_dongle_server',
      candidates: rawCandidates,
    });
  }, [hubState.telemetry, pendingDonglePrompt]);

  const handleConfirmDongleCandidate = useCallback(
    async (candidate: SharedDongleCandidate) => {
      if (isSubmittingDongleChoice) return;
      const isCorrection = dongleModal.mode === 'correct';
      const payload: DongleCorrectionPayload = {
        vid: dongleModal.vid ?? hubState.telemetry.vid ?? 0,
        pid: dongleModal.pid ?? hubState.telemetry.pid ?? 0,
        dongleKey: dongleModal.dongleKey ?? hubState.telemetry.sharedDongleKey,
        previousDeviceKind: isCorrection ? activeDeviceKind : null,
        selectedDeviceKind: candidate.deviceKind,
        identificationSource:
          dongleModal.identificationSource ?? hubState.telemetry.identificationSource,
        isCorrection,
      };

      const catalogMatch = collectionSnapshot?.catalog?.find(
        (item) => item.deviceKind === candidate.deviceKind
      );
      const nextCandidates =
        dongleModal.candidates.length > 0
          ? dongleModal.candidates
          : hubState.telemetry.sharedDongleCandidates;

      // Immediately reflect the chosen model in local UI without waiting on network/HID
      setIsSubmittingDongleChoice(true);
      setDongleModal((prev) => ({ ...prev, open: false }));
      setPendingDonglePrompt(null);
      dismissedAmbiguousKeyRef.current = null;

      setHubState((prev) => {
        const nextTelemetry: MouseTelemetry = {
          ...prev.telemetry,
          deviceKind: candidate.deviceKind,
          deviceName: candidate.displayName || catalogMatch?.displayName || prev.telemetry.deviceName,
          sharedDongle: true,
          identificationSource: 'shared_dongle_user',
          sharedDongleKey: payload.dongleKey ?? prev.telemetry.sharedDongleKey,
          sharedDongleCandidates: nextCandidates,
        };
        const nextSpec =
          catalogMatch?.spec ?? resolveDeviceSpec(nextTelemetry, prev.deviceSpec);

        if (!isTauri) {
          const demo = getDemoHubStateForDevice(candidate.deviceKind, prev.settings);
          return {
            ...demo,
            deviceSpec: catalogMatch?.spec ?? demo.deviceSpec ?? nextSpec,
            telemetry: {
              ...demo.telemetry,
              vid: nextTelemetry.vid,
              pid: nextTelemetry.pid,
              deviceKind: candidate.deviceKind,
              deviceName: candidate.displayName || catalogMatch?.displayName || demo.telemetry.deviceName,
              sharedDongle: true,
              identificationSource: 'shared_dongle_user',
              sharedDongleKey: nextTelemetry.sharedDongleKey,
              sharedDongleCandidates: nextCandidates,
            },
          };
        }

        return {
          ...prev,
          deviceSpec: nextSpec,
          telemetry: nextTelemetry,
        };
      });

      setCollectionSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          activeDeviceKind: candidate.deviceKind,
          inCollectionView: false,
        };
      });

      try {
        const apiResult = isCorrection
          ? await mouseApi.reportDongleCorrection(payload)
          : await mouseApi.selectDongleCandidate(payload);

        if (isCorrection) {
          await dongleCorrectionCallbackRef.current?.(payload);
        } else {
          await dongleSelectCallbackRef.current?.(payload);
        }

        if (!mountedRef.current) return;
        if (apiResult?.snapshot) {
          prevInCollectionRef.current = apiResult.snapshot.inCollectionView;
          setCollectionSnapshot(apiResult.snapshot);
        }
        if (isTauri) {
          void hydrateFromDevice({ scheduleRetryOnError: false });
        }
      } catch {
        // Local UI is already updated; ignore optional backend errors
      } finally {
        if (mountedRef.current) {
          setIsSubmittingDongleChoice(false);
        }
      }
    },
    [
      isSubmittingDongleChoice,
      dongleModal,
      hubState.telemetry,
      activeDeviceKind,
      collectionSnapshot?.catalog,
      isTauri,
      hydrateFromDevice,
    ]
  );

  // Provide realistic display telemetry when browsing Demo mode with no physical mouse attached
  const viewTelemetry: MouseTelemetry =
    effectiveDemoMode && isCompletelyDisconnected
      ? {
          ...hubState.telemetry,
          dongleConnected: true,
          connectionMode: '2.4GHz',
          batteryPercent:
            hubState.telemetry.batteryPercent > 0 ? hubState.telemetry.batteryPercent : 82,
          deviceName:
            hubState.telemetry.deviceName?.trim() ||
            resolvePreviewDeviceName(hubState.telemetry, hubState.deviceSpec),
        }
      : hubState.telemetry;

  const activeMouseImageUrl = useMemo(() => {
    const match = collectionSnapshot?.devices.find((d) => d.deviceKind === activeDeviceKind);
    return (
      match?.customImageDataUrl ||
      match?.presetImageUrl ||
      match?.imageUrl ||
      deviceSpec?.imageUrl ||
      null
    );
  }, [collectionSnapshot, activeDeviceKind, deviceSpec?.imageUrl]);

  return (
    <div className="min-h-screen bg-[#111113] text-[#F4F4F6] flex flex-col">
      <Suspense fallback={<div className="min-h-screen w-full bg-[#111113]" />}>
      <AnimatePresence mode="wait" initial={false}>
        {isWebLanding ? (
          <motion.div
            key="web-landing-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebLandingPage
              onEnterDemo={navigateToWebDemo}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebDevices ? (
          <motion.div
            key="web-devices-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebDevicesPage
              mode="web"
              selectedBrandSlug={webDevicesBrandSlug}
              onSelectBrandSlug={handleSelectWebDevicesBrandSlug}
              onBackToHome={navigateToWebLanding}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={navigateToWebCompare}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebFinder ? (
          <motion.div
            key="web-finder-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <MouseFinderPage
              mode="web"
              onBack={navigateToWebDevices}
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenCompare={navigateToWebCompare}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebCompare ? (
          <motion.div
            key="web-compare-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebComparePage
              mode="web"
              initialModelIds={webCompareInitialIds}
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebGuide ? (
          <motion.div
            key="web-guide-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebGuidePage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebAbout ? (
          <motion.div
            key="web-about-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebAboutPage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebCommunity ? (
          <motion.div
            key="web-community-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebCommunityPage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebContact ? (
          <motion.div
            key="web-contact-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebContactPage
              mode="web"
              initialOpenEmailForm={contactAutoOpenEmailForm}
              onConsumedInitialOpenEmailForm={() => setContactAutoOpenEmailForm(false)}
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebTickets ? (
          <motion.div
            key="web-tickets-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebTicketsPage
              mode="web"
              initialTicketId={activeSupportTicketId}
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebDiscordVerify ? (
          <motion.div
            key="web-discord-verify-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebDiscordVerifyPage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebCollection ? (
          <motion.div
            key="web-collection-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebCollectionPage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebAccount ? (
          <motion.div
            key="web-account-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebAccountPage
              initialTab={webAccountInitialTab}
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebLogin ? (
          <motion.div
            key="web-login-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebLoginPage
              mode="web"
              initialMode={loginInitialMode}
              onComplete={handleCloseLoginFromAccount}
              onBack={handleCloseLoginFromAccount}
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebTerms ? (
          <motion.div
            key="web-terms-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebTermsPage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : isWebPrivacy ? (
          <motion.div
            key="web-privacy-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebPrivacyPage
              onBackToHome={navigateToWebLanding}
              onOpenDevices={navigateToWebDevices}
              onOpenFinder={navigateToWebFinder}
              onOpenCompare={() => navigateToWebCompare()}
              onOpenGuide={navigateToWebGuide}
              onEnterDemo={navigateToWebDemo}
              onOpenAbout={navigateToWebAbout}
              onOpenCommunity={navigateToWebCommunity}
              onOpenContact={navigateToWebContact}
              onOpenTerms={navigateToWebTerms}
              onOpenPrivacy={navigateToWebPrivacy}
              onSelectLang={handleSelectWebLang}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : showInitialHydrationLoading ? (
          <motion.div
            key="device-hydrating-screen"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full flex flex-col items-center justify-center px-6 text-center select-none"
          >
            <div className="text-sm font-medium tracking-wide text-[#F4F4F6]">
              {t.app.loadingTitle}
            </div>
            <p className="mt-2 text-xs text-[#A1A1AA]">
              {t.app.loadingSub}
            </p>
          </motion.div>
        ) : showAppLoginScreen ? (
          <motion.div
            key="app-login-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebLoginPage
              mode="app"
              initialMode={loginInitialMode}
              onComplete={handleCloseLoginFromAccount}
              onBack={handleCloseLoginFromAccount}
            />
          </motion.div>
        ) : showAppTicketsScreen ? (
          <motion.div
            key="app-tickets-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebTicketsPage
              mode="app"
              initialTicketId={activeSupportTicketId}
              appDiagnosticsText={buildAppDiagnostics(viewTelemetry, hubState.settings)}
              onBack={() => {
                setActiveSupportTicketId(null);
                setShowAppTicketsScreen(false);
              }}
            />
          </motion.div>
        ) : showAppContactScreen ? (
          <motion.div
            key="app-contact-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebContactPage
              mode="app"
              initialOpenEmailForm={contactAutoOpenEmailForm}
              onConsumedInitialOpenEmailForm={() => setContactAutoOpenEmailForm(false)}
              appDiagnosticsText={buildAppDiagnostics(viewTelemetry, hubState.settings)}
              onBack={() => {
                setActiveSupportTicketId(null);
                setContactAutoOpenEmailForm(false);
                setShowAppContactScreen(false);
              }}
            />
          </motion.div>
        ) : showAppSettingsScreen ? (
          <motion.div
            key="app-settings-screen"
            data-testid="app-settings-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full flex flex-col bg-[#111113]"
          >
            <header className="sticky top-0 z-20 w-full border-b border-white/[0.08] bg-[#111113]">
              <div className="w-full px-6 md:px-10 h-14 flex items-center justify-between gap-4">
                <button
                  type="button"
                  data-testid="app-settings-back-btn"
                  onClick={() => setShowAppSettingsScreen(false)}
                  className="inline-flex items-center gap-2 py-1 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] active:scale-[0.98] transition-[color,transform] duration-150 cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {collectionSnapshot?.inCollectionView
                      ? lang === 'ja'
                        ? 'コレクションに戻る'
                        : 'Back to Collection'
                      : lang === 'ja'
                        ? '戻る'
                        : 'Back'}
                  </span>
                </button>

                <div
                  role="tablist"
                  aria-label={lang === 'ja' ? '設定切替' : 'Settings sections'}
                  className="flex items-center gap-6 h-full"
                >
                  {(
                    [
                      { id: 'app' as const, label: lang === 'ja' ? 'アプリ設定' : 'App Settings' },
                      {
                        id: 'account' as const,
                        label: lang === 'ja' ? 'アカウント設定' : 'Account Settings',
                      },
                    ]
                  ).map((tab) => {
                    const selected = appSettingsTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        data-testid={`app-settings-tab-${tab.id}`}
                        onClick={() => setAppSettingsTab(tab.id)}
                        className={`relative h-full inline-flex items-center text-xs sm:text-[13px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none ${
                          selected
                            ? 'text-[#F4F4F6] font-semibold'
                            : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {tab.label}
                        {selected && (
                          <motion.span
                            layoutId="app-settings-tab-underline"
                            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#FF5500]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </header>

            <main className="flex-1 w-full px-6 md:px-10 py-8 md:py-10">
              <AnimatePresence mode="wait" initial={false}>
                {appSettingsTab === 'app' ? (
                  <motion.div
                    key="app-settings-tab-content-app"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <SettingsView
                      settings={hubState.settings}
                      telemetry={viewTelemetry}
                      deviceSpec={deviceSpec}
                      profile={activeProfile}
                      activeProfileId={hubState.activeProfileId}
                      onUpdateProfile={handleUpdateProfile}
                      onUpdateSettings={handleUpdateSettings}
                      onUpdateTelemetryHardware={handleUpdateTelemetryHardware}
                      onFactoryReset={handleFactoryReset}
                      onOpenWelcome={() => setShowWelcomeModal(true)}
                      onOpenGuide={() => {
                        setGuideInitialLang(undefined);
                        setShowGuideModal(true);
                      }}
                      onOpenContact={() => setShowAppContactScreen(true)}
                      isWebDemo={isWebDemo}
                      hasConnectedDevice={!collectionSnapshot?.inCollectionView}
                      onNavigateDownload={isWebDemo ? navigateToWebLanding : undefined}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="app-settings-tab-content-account"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="w-full max-w-3xl mx-auto">
                      {accountUser ? (
                        <AccountSettingsPanel
                          activeTab="account"
                          includeNotificationsInAccountTab
                        />
                      ) : (
                        <div className="py-12 flex flex-col items-start gap-5">
                          <h2 className="text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
                            {lang === 'ja' ? 'アカウント設定' : 'Account Settings'}
                          </h2>
                          <button
                            type="button"
                            data-testid="app-account-settings-login-btn"
                            onClick={() => openAuthModal('login')}
                            className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer focus-visible:outline-none"
                          >
                            {lang === 'ja' ? 'ログイン' : 'Sign In'}
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </main>
          </motion.div>
        ) : showAppExportScreen ? (
          <motion.div
            key="app-export-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <CollectionExportPage
              devices={collectionSnapshot?.devices ?? []}
              onBack={() => setShowAppExportScreen(false)}
            />
          </motion.div>
        ) : showAppCompareScreen ? (
          <motion.div
            key="app-compare-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebComparePage
              mode="app"
              initialModelIds={appCompareInitialIds}
              appCatalogItems={collectionSnapshot?.catalog ?? []}
              onBack={() => {
                setShowAppCompareScreen(false);
                if (appCompareReturnTo === 'finder') {
                  setShowAppFinderScreen(true);
                } else if (appCompareReturnTo === 'devices') {
                  setShowAppDevicesScreen(true);
                }
              }}
            />
          </motion.div>
        ) : showAppFinderScreen ? (
          <motion.div
            key="app-finder-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <MouseFinderPage
              mode="app"
              appCatalogItems={collectionSnapshot?.catalog ?? []}
              onBack={() => {
                setShowAppFinderScreen(false);
                if (appFinderReturnTo === 'devices') {
                  setShowAppDevicesScreen(true);
                }
              }}
              onOpenCompare={(ids) => {
                setAppCompareReturnTo('finder');
                setAppCompareInitialIds(ids);
                setShowAppCompareScreen(true);
              }}
            />
          </motion.div>
        ) : showAppDevicesScreen ? (
          <motion.div
            key="app-devices-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <WebDevicesPage
              mode="app"
              appCatalogItems={collectionSnapshot?.catalog ?? []}
              onBack={() => setShowAppDevicesScreen(false)}
              onOpenFinder={() => {
                setAppFinderReturnTo('devices');
                setShowAppFinderScreen(true);
              }}
              onOpenCompare={(ids) => {
                setAppCompareReturnTo('devices');
                setAppCompareInitialIds(ids);
                setShowAppCompareScreen(true);
              }}
            />
          </motion.div>
        ) : showConnectionGate && collectionSnapshot ? (
          <motion.div
            key="connection-gate-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-h-screen w-full"
          >
            <ConnectionGate
              snapshot={collectionSnapshot}
              settings={hubState.settings}
              isWebDemo={isWebDemo}
              hasUpdateAvailable={hasUpdateAvailable}
              onOpenUpdateModal={handleOpenUpdateModal}
              onOpenSupportedDevices={() => setShowAppDevicesScreen(true)}
              onOpenFinder={() => {
                setAppFinderReturnTo('collection');
                setShowAppFinderScreen(true);
              }}
              onOpenCompare={() => {
                setAppCompareReturnTo('collection');
                setAppCompareInitialIds(undefined);
                setShowAppCompareScreen(true);
              }}
              onOpenExport={() => setShowAppExportScreen(true)}
              onNavigateLanding={isWebDemo ? navigateToWebLanding : undefined}
              onUpdateSettings={handleUpdateSettings}
              onSelectDevice={handleSelectCollectionDevice}
              onRescan={handleRescanCollection}
              onSetFavorite={handleSetFavoriteDevice}
              onAddDevice={handleAddCollectionDevice}
              onRemoveDevice={handleRemoveCollectionDevice}
              onPickImage={handlePickCollectionImage}
              onClearImage={handleClearCollectionImage}
              onSetPresetImage={handleSetPresetImage}
              onScanUnregisteredDevices={handleScanUnregisteredDevices}
              onRegisterDetectedDevice={handleRegisterDetectedDevice}
              unreadAnnouncementCount={totalUnreadNotificationCount}
              onOpenAnnouncements={() => setShowAnnouncementsModal(true)}
              onOpenSettings={() => {
                setAppSettingsTab('app');
                setShowAppSettingsScreen(true);
              }}
              onDevAddModels={handleDevAddModels}
              onDevAddAllModels={handleDevAddAllModels}
              onDevResetCollection={handleDevResetCollection}
              onlineCount={onlineCount}
              offlineCount={offlineCount}
            />
          </motion.div>
        ) : !effectiveDemoMode && isCompletelyDisconnected ? (
          <motion.div
            key="device-disconnected-screen"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={
              isTauri
                ? undefined
                : () =>
                    handleUpdateTelemetryHardware({
                      dongleConnected: true,
                      wiredConnected: true,
                    })
            }
            title={isTauri ? undefined : t.app.simulateReconnectTitle}
            className={`flex-1 min-h-screen w-full flex flex-col items-center justify-center px-6 text-center select-none ${
              isTauri ? 'cursor-default' : 'cursor-pointer'
            }`}
          >
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F4F6]">
              {t.app.disconnectedTitle}
            </h1>
            <p className="mt-3 text-sm text-[#8E8E96]">
              {t.app.disconnectedSub}
            </p>
            {collectionSnapshot && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleReturnToCollection();
                }}
                className="mt-6 h-9 px-4 border border-white/15 bg-white/[0.03] hover:border-[#FF5500] hover:text-[#FF5500] text-xs font-medium text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer"
              >
                {t.header.backToCollectionTooltip}
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="device-connected-hub"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="h-screen flex flex-col overflow-hidden"
          >
            <Header
              telemetry={viewTelemetry}
              deviceSpec={deviceSpec}
              lowBatteryThreshold={hubState.settings.lowBatteryThreshold}
              activeTab={activeTab}
              activeProfileId={hubState.activeProfileId}
              saveStatus={saveStatus}
              savePulseKey={savePulseKey}
              onSelectTab={setActiveTab}
              onSelectProfile={handleSelectProfile}
              onToggleDongleConnected={isTauri ? undefined : handleToggleDongleConnected}
              onCycleSaveStatusPreview={isTauri ? undefined : handleCycleSaveStatusPreview}
              hasUpdateAvailable={hasUpdateAvailable}
              onOpenUpdateModal={handleOpenUpdateModal}
              isWebDemo={isWebDemo}
              onNavigateDownload={isWebDemo ? navigateToWebLanding : undefined}
              onReturnToCollection={
                collectionSnapshot ? handleRequestReturnToCollection : undefined
              }
              onOpenFinder={() => {
                setAppFinderReturnTo('hub');
                setShowAppFinderScreen(true);
              }}
              onOpenCompare={() => {
                setAppCompareReturnTo('hub');
                setAppCompareInitialIds(undefined);
                setShowAppCompareScreen(true);
              }}
              onOpenDevices={() => setShowAppDevicesScreen(true)}
              onOpenExport={() => setShowAppExportScreen(true)}
              unreadAnnouncementCount={totalUnreadNotificationCount}
              onOpenAnnouncements={() => setShowAnnouncementsModal(true)}
              onCorrectMouseModel={showWrongMouseLink ? handleOpenWrongMouseModal : undefined}
            />

            <main className="flex-1 min-h-0 w-full px-8 xl:px-14 overflow-x-hidden overflow-y-auto subtle-scrollbar">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeTab === 'Home' && (
                    <HomeView
                      telemetry={viewTelemetry}
                      deviceSpec={deviceSpec}
                      settings={hubState.settings}
                      profile={activeProfile}
                      activeProfileId={hubState.activeProfileId}
                      onSelectProfile={handleSelectProfile}
                      onUpdateProfile={handleUpdateProfile}
                      onNavigateBattery={() => setActiveTab('Battery')}
                    />
                  )}

                  {activeTab === 'Battery' && (
                    <BatteryView
                      telemetry={viewTelemetry}
                      deviceSpec={deviceSpec}
                      settings={hubState.settings}
                      onUpdateSettings={handleUpdateSettings}
                    />
                  )}

                  {activeTab === 'Buttons' && (
                    <ButtonsView
                      profile={activeProfile}
                      macros={hubState.macros}
                      telemetry={viewTelemetry}
                      deviceSpec={deviceSpec}
                      mouseImageUrl={activeMouseImageUrl}
                      onUpdateProfile={handleUpdateProfile}
                    />
                  )}

                  {activeTab === 'Macro' && (
                    <MacroView macros={hubState.macros} onUpdateMacro={handleUpdateMacro} />
                  )}

                  {activeTab === 'Settings' && (
                    <SettingsView
                      settings={hubState.settings}
                      telemetry={viewTelemetry}
                      deviceSpec={deviceSpec}
                      profile={activeProfile}
                      activeProfileId={hubState.activeProfileId}
                      onUpdateProfile={handleUpdateProfile}
                      onUpdateSettings={handleUpdateSettings}
                      onUpdateTelemetryHardware={handleUpdateTelemetryHardware}
                      onFactoryReset={handleFactoryReset}
                      onDisconnectToGate={
                        collectionSnapshot
                          ? handleRequestReturnToCollection
                          : navigateToWebLanding
                      }
                      onOpenWelcome={() => setShowWelcomeModal(true)}
                      onOpenGuide={() => {
                        setGuideInitialLang(undefined);
                        setShowGuideModal(true);
                      }}
                      onOpenContact={() => setShowAppContactScreen(true)}
                      isWebDemo={isWebDemo}
                      onNavigateDownload={isWebDemo ? navigateToWebLanding : undefined}
                      onCorrectMouseModel={
                        showWrongMouseLink ? handleOpenWrongMouseModal : undefined
                      }
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {isWebDemo &&
        !showInitialHydrationLoading &&
        !showAppLoginScreen &&
        !showAppDevicesScreen &&
        !showAppFinderScreen &&
        !showAppCompareScreen &&
        !showAppExportScreen &&
        !showAppSettingsScreen &&
        !showAppContactScreen &&
        !showAppTicketsScreen && (
          <DemoGuidedTour
            onSelectTab={handleDemoTourSelectTab}
            onExitDemo={navigateToWebLanding}
          />
        )}

      <LanguageWelcomeModal
        open={
          showLanguageWelcomeModal &&
          !isAnyPublicWebPage &&
          !showAppLoginScreen &&
          !showInitialHydrationLoading
        }
        onSelectLanguage={handleSelectInitialLanguage}
        onConfirm={handleConfirmInitialLanguage}
      />

      <WelcomeModal
        open={
          showWelcomeModal &&
          !showLanguageWelcomeModal &&
          !isAnyPublicWebPage &&
          !showAppLoginScreen &&
          !showInitialHydrationLoading &&
          (!showConnectionGate || showAppSettingsScreen) &&
          !showAppExportScreen &&
          !showAppContactScreen &&
          !showAppTicketsScreen
        }
        deviceKind={activeDeviceKind}
        deviceSpec={deviceSpec}
        isDisconnected={!effectiveDemoMode && isCompletelyDisconnected}
        onClose={handleCloseWelcome}
        onOpenFullGuide={handleOpenFullGuideFromWelcome}
      />

      <UserGuideModal
        open={showGuideModal}
        initialLang={guideInitialLang}
        deviceKind={activeDeviceKind}
        deviceSpec={deviceSpec}
        onClose={() => setShowGuideModal(false)}
      />

      <UpdateConfirmModal
        open={showUpdateConfirmModal}
        updateState={appUpdate}
        onInstall={handleInstallAppUpdate}
        onClose={() => setShowUpdateConfirmModal(false)}
      />

      <UpdateCompletedModal
        open={
          Boolean(updateCompletedInfo) &&
          !showLanguageWelcomeModal &&
          !showWelcomeModal &&
          !showInitialHydrationLoading
        }
        previousVersion={updateCompletedInfo?.previousVersion ?? ''}
        currentVersion={updateCompletedInfo?.currentVersion ?? APP_VERSION}
        releaseNotes={extractLocalizedReleaseNotes(updateCompletedInfo?.rawReleaseNotes, lang)}
        onClose={handleCloseUpdateCompleted}
      />

      <AnnouncementsModal
        open={showAnnouncementsModal}
        items={announcementItems}
        globalUnreadCount={unreadAnnouncementCount}
        onClose={() => setShowAnnouncementsModal(false)}
        onMarkAllRead={markAllAnnouncementsRead}
        onOpenTicket={(ticketId) => {
          setShowAnnouncementsModal(false);
          handleOpenSupportTicket(ticketId);
        }}
      />

      <AccountSuspensionScreen />

      <DongleCandidateModal
        open={
          dongleModal.open &&
          !isAnyPublicWebPage &&
          !showLanguageWelcomeModal
        }
        mode={dongleModal.mode}
        candidates={enrichedDongleModalCandidates}
        currentDeviceKind={activeDeviceKind}
        isSubmitting={isSubmittingDongleChoice}
        onSelectCandidate={handleConfirmDongleCandidate}
        onClose={handleCloseDongleModal}
        onOpenContact={isTauri ? () => setShowAppContactScreen(true) : navigateToWebContact}
        onOpenCommunity={isTauri ? undefined : navigateToWebCommunity}
      />

      {/* Return to Collection Confirmation Modal */}
      <AnimatePresence>
        {showReturnCollectionModal && (
          <motion.div
            key="return-collection-confirm-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-collection-confirm-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => !isReturningToCollection && setShowReturnCollectionModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6"
          >
            <motion.div
              data-testid="return-collection-confirm-modal"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] bg-[#18181B] border border-white/[0.12] overflow-hidden"
            >
              <div className="h-[2px] w-full bg-[#FF5500]" aria-hidden="true" />
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#FF5500]">
                    {t.collection.returnConfirmDialog.kicker}
                  </div>
                  <h3
                    id="return-collection-confirm-title"
                    className="text-base font-semibold tracking-[-0.015em] text-[#F4F4F6]"
                  >
                    {t.collection.returnConfirmDialog.title}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    {t.collection.returnConfirmDialog.body}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    data-testid="return-collection-cancel-btn"
                    disabled={isReturningToCollection}
                    onClick={() => setShowReturnCollectionModal(false)}
                    className="px-4 py-2 border border-white/[0.12] hover:border-white/25 text-xs font-medium text-[#D4D4D8] hover:text-[#F4F4F6] active:scale-[0.97] transition-[border-color,color,transform] duration-150 cursor-pointer disabled:opacity-50"
                  >
                    {t.collection.returnConfirmDialog.cancel}
                  </button>
                  <button
                    type="button"
                    data-testid="return-collection-confirm-btn"
                    disabled={isReturningToCollection}
                    onClick={() => void handleConfirmReturnToCollection()}
                    className="px-4 py-2 bg-[#FF5500] hover:bg-[#ff661a] text-xs font-semibold text-[#111113] active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer disabled:opacity-60"
                  >
                    {t.collection.returnConfirmDialog.confirm}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </Suspense>
    </div>
  );
}

export default function App(props: AppProps = {}) {
  const loginNavRef = useRef<((initialMode?: AccountAuthInitialMode) => void) | null>(null);
  const loginCloseRef = useRef<(() => void) | null>(null);
  const accountNavRef = useRef<((initialTab?: AccountSettingsTab) => void) | null>(null);
  const ticketNavRef = useRef<((ticketId?: string | null) => void) | null>(null);
  const contactNavRef = useRef<((opts?: { openEmailForm?: boolean }) => void) | null>(null);
  const collectionNavRef = useRef<(() => void) | null>(null);

  const handleNavigateToLogin = useCallback((initialMode?: AccountAuthInitialMode) => {
    loginNavRef.current?.(initialMode);
  }, []);

  const handleCloseLogin = useCallback(() => {
    loginCloseRef.current?.();
  }, []);

  const handleNavigateToAccount = useCallback((initialTab?: AccountSettingsTab) => {
    accountNavRef.current?.(initialTab);
  }, []);

  const handleNavigateToTickets = useCallback((ticketId?: string | null) => {
    ticketNavRef.current?.(ticketId);
  }, []);

  const handleNavigateToContact = useCallback((opts?: { openEmailForm?: boolean }) => {
    contactNavRef.current?.(opts);
  }, []);

  const handleNavigateToCollection = useCallback(() => {
    collectionNavRef.current?.();
  }, []);

  const registerLoginNavigator = useCallback(
    (fn: (initialMode?: AccountAuthInitialMode) => void) => {
      loginNavRef.current = fn;
    },
    []
  );

  const registerLoginCloser = useCallback((fn: () => void) => {
    loginCloseRef.current = fn;
  }, []);

  const registerAccountNavigator = useCallback(
    (fn: (initialTab?: AccountSettingsTab) => void) => {
      accountNavRef.current = fn;
    },
    []
  );

  const registerTicketNavigator = useCallback(
    (fn: (ticketId?: string | null) => void) => {
      ticketNavRef.current = fn;
    },
    []
  );

  const registerContactNavigator = useCallback(
    (fn: (opts?: { openEmailForm?: boolean }) => void) => {
      contactNavRef.current = fn;
    },
    []
  );

  const registerCollectionNavigator = useCallback((fn: () => void) => {
    collectionNavRef.current = fn;
  }, []);

  return (
    <AccountProvider
      onNavigateToLogin={handleNavigateToLogin}
      onCloseLogin={handleCloseLogin}
      onNavigateToAccount={handleNavigateToAccount}
      onNavigateToTickets={handleNavigateToTickets}
      onNavigateToContact={handleNavigateToContact}
      onNavigateToCollection={handleNavigateToCollection}
    >
      <AppContent
        {...props}
        registerLoginNavigator={registerLoginNavigator}
        registerLoginCloser={registerLoginCloser}
        registerAccountNavigator={registerAccountNavigator}
        registerTicketNavigator={registerTicketNavigator}
        registerContactNavigator={registerContactNavigator}
        registerCollectionNavigator={registerCollectionNavigator}
      />
    </AccountProvider>
  );
}
