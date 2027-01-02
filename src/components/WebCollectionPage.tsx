import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Download, Star } from 'lucide-react';
import { Language, useI18n } from '../i18n';
import { useAccount } from '../context/AccountContext';
import { accountTicketApi } from '../services/accountTicketApi';
import { mouseApi } from '../services/mouseApi';
import { AccountSyncedCollectionItem } from '../types/accountTicket';
import { CollectionDeviceView } from '../types/mouse';
import { WebSiteHeader } from './WebSiteHeader';
import { PresenceIndicator } from './PresenceIndicator';
import { TopDownMouseSilhouette } from './MouseSilhouette';
import { getBrandLogoPath, getBrandLogoScale } from '../utils/brandLogos';

const LazyCollectionExportPage = lazy(() =>
  import('./CollectionExportPage').then((m) => ({ default: m.CollectionExportPage }))
);

export interface WebCollectionPageProps {
  onBackToHome: () => void;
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
}

export const WebCollectionPage: React.FC<WebCollectionPageProps> = ({
  onBackToHome,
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
}) => {
  const { lang, t } = useI18n();
  const isJa = lang === 'ja';
  const { user, openAuthModal } = useAccount();

  const [items, setItems] = useState<AccountSyncedCollectionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [catalogImages, setCatalogImages] = useState<Record<string, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void mouseApi
      .getCollectionState()
      .then((snap) => {
        if (cancelled || !snap) return;
        const map: Record<string, string> = {};
        for (const c of snap.catalog ?? []) {
          if (c.deviceKind && c.imageUrl) {
            map[c.deviceKind] = c.imageUrl;
          }
        }
        for (const d of snap.devices ?? []) {
          if (d.deviceKind && (d.customImageDataUrl || d.spec?.imageUrl)) {
            map[d.deviceKind] = d.customImageDataUrl || d.spec?.imageUrl || '';
          }
        }
        setCatalogImages(map);
      })
      .catch(() => {
        // Fallback to silhouettes
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setExportOpen(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void accountTicketApi
      .listSyncedCollection(user)
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const exportDevices: CollectionDeviceView[] = useMemo(
    () =>
      items.map((item) => {
        const resolvedImg = item.imageUrl || catalogImages[item.deviceKind] || null;
        return {
          deviceKind: item.deviceKind,
          displayName: item.displayName,
          brand: item.brand,
          editionLabel: item.editionLabel ?? null,
          imageUrl: resolvedImg,
          customImageDataUrl: resolvedImg,
          online: item.verifiedHardware,
          connectionMode: item.verifiedHardware ? '2.4GHz' : null,
          bluetoothConnected: false,
          batteryPercent: null,
          virtualBatteryPercent: null,
          isCharging: false,
          isFavorite: Boolean(item.isFavorite),
          isActive: false,
          lastSeenAt: item.lastConnectedAt ?? item.verifiedAt ?? null,
          sensor: null,
          maxDpi: 30000,
          maxPollingHzWireless: 8000,
          spec: {
            id: item.deviceKind,
            brand: item.brand,
            displayName: item.displayName,
            imageUrl: resolvedImg,
            maxDpi: 30000,
            dpiStep: 50,
            wirelessPollingRates: [1000, 4000, 8000],
            wiredPollingRates: [1000],
            maxPollingHzWireless: 8000,
            maxPollingHzWired: 8000,
            supportsHyperMode: false,
            supports20kFps: false,
            supportsLod: true,
            supportsAngleTune: false,
            supportsMotionSync: false,
            supportsBottomDpiSwitch: false,
            profileCount: 1,
            buttonCount: 5,
          },
        };
      }),
    [items, catalogImages]
  );

  if (exportOpen && user && exportDevices.length > 0) {
    return (
      <Suspense fallback={<div className="min-h-screen w-full bg-[#111113]" />}>
        <LazyCollectionExportPage devices={exportDevices} onBack={() => setExportOpen(false)} />
      </Suspense>
    );
  }

  const prefix = isJa ? '/jp' : '/en';

  return (
    <div
      data-testid="web-collection-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col selection:bg-[#FF5500]/30 selection:text-white"
    >
      <WebSiteHeader
        activePage="collection"
        onBackToHome={onBackToHome}
        onOpenDevices={onOpenDevices}
        onOpenFinder={onOpenFinder}
        onOpenCompare={onOpenCompare}
        onOpenGuide={onOpenGuide}
        onEnterDemo={onEnterDemo}
        onOpenAbout={onOpenAbout}
        onSelectLang={onSelectLang}
        onlineCount={onlineCount}
        offlineCount={offlineCount}
      />

      <main className="flex-1 w-full px-5 sm:px-8 lg:px-10 xl:px-12 pt-12 lg:pt-16 pb-20">
        {!user ? (
          <div className="py-16 flex flex-col items-start gap-5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
              {isJa ? 'マイコレクション' : 'My Collection'}
            </h1>
            <button
              type="button"
              data-testid="web-collection-login-btn"
              onClick={() => openAuthModal('login')}
              className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] text-[#09090B] text-xs font-bold transition-colors cursor-pointer"
            >
              {isJa ? 'ログインしてコレクションを表示' : 'Sign in to view your collection'}
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Header Bar */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
              <div className="space-y-1.5">
                <div className="flex items-baseline gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#F4F4F6]">
                    {isJa ? 'マイコレクション' : 'My Collection'}
                  </h1>
                  <span className="text-sm font-semibold tabular-nums text-[#71717A]">
                    ({items.length})
                  </span>
                </div>
                <p className="text-xs text-[#71717A]">
                  {isJa
                    ? 'マウスの追加・削除および実機接続認証は Windows アプリから行えます。'
                    : 'Add, remove, or hardware-verify mice from the Windows desktop app.'}
                </p>
              </div>

              <button
                type="button"
                data-testid="web-collection-export-btn"
                disabled={items.length === 0}
                onClick={() => setExportOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] disabled:bg-white/[0.08] disabled:text-[#52525B] text-[#09090B] text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed self-start sm:self-auto shrink-0"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>{isJa ? '画像として書き出し' : 'Export Image'}</span>
              </button>
            </div>

            {/* Synced Mouse Grid */}
            {loading ? (
              <div className="py-12 text-xs text-[#71717A]">
                {isJa ? '読み込み中...' : 'Loading...'}
              </div>
            ) : items.length === 0 ? (
              <div className="py-12 text-sm text-[#8E8E96]">
                {isJa
                  ? '同期済みのマウスがありません。'
                  : 'No synced mice in your collection yet.'}
              </div>
            ) : (
              <div
                data-testid="web-collection-grid"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
              >
                {items.map((item) => {
                  const imgSrc = item.imageUrl || catalogImages[item.deviceKind] || null;
                  const showImg = Boolean(imgSrc) && !failedImages[item.deviceKind];
                  const logoSrc = getBrandLogoPath(item.brand, 'full');
                  const showLogo = Boolean(logoSrc) && !failedLogos[logoSrc!];
                  const logoHeightPx = Math.min(
                    18,
                    Math.round(14 * getBrandLogoScale(item.brand, 'full'))
                  );

                  return (
                    <div
                      key={item.deviceKind}
                      data-testid={`web-collection-card-${item.deviceKind}`}
                      className="bg-[#18181B] border border-white/[0.08] p-5 flex flex-col justify-between gap-4"
                    >
                      {/* Top Row: Brand + Favorite + VERIFIED */}
                      <div className="flex items-center justify-between gap-2 min-h-[20px]">
                        <div className="flex items-center gap-2 min-w-0">
                          {showLogo && logoSrc ? (
                            <img
                              src={logoSrc}
                              alt={item.brand}
                              loading="lazy"
                              decoding="async"
                              style={{ height: `${logoHeightPx}px`, maxHeight: '18px' }}
                              onError={() =>
                                setFailedLogos((prev) => ({ ...prev, [logoSrc]: true }))
                              }
                              className="max-w-[110px] w-auto object-contain opacity-80 select-none"
                            />
                          ) : (
                            <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#A1A1AA] truncate">
                              {item.brand}
                            </span>
                          )}
                          {item.isFavorite && (
                            <Star
                              className="w-3.5 h-3.5 text-[#FF5500] fill-[#FF5500] shrink-0"
                              strokeWidth={1.75}
                            />
                          )}
                        </div>

                        {item.verifiedHardware && (
                          <span
                            data-testid={`web-collection-verified-${item.deviceKind}`}
                            title={isJa ? '実機接続認証済み' : 'Hardware Verified'}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-[0.06em] uppercase text-[#A1A1AA] shrink-0"
                          >
                            <BadgeCheck className="w-3.5 h-3.5 text-[#22C55E]" strokeWidth={2.1} />
                            <span>VERIFIED</span>
                          </span>
                        )}
                      </div>

                      {/* Center Mouse Image */}
                      <div className="h-44 flex items-center justify-center">
                        {showImg && imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={item.displayName}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [item.deviceKind]: true }))
                            }
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <TopDownMouseSilhouette online={item.verifiedHardware} size="normal" />
                        )}
                      </div>

                      {/* Footer: Model Name */}
                      <div className="pt-2 border-t border-white/[0.06]">
                        <div className="text-sm font-semibold text-[#F4F4F6] truncate">
                          {item.displayName}
                        </div>
                        {(() => {
                          const ed = item.editionLabel?.trim();
                          if (!ed) return null;
                          const nameLower = item.displayName.trim().toLowerCase();
                          if (nameLower.includes(ed.toLowerCase())) return null;
                          return (
                            <div className="text-[11px] text-[#8E8E96] truncate mt-0.5">
                              {ed}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="w-full border-t border-white/[0.08] bg-[#0D0D0F]">
        <div className="w-full px-5 sm:px-8 lg:px-10 xl:px-12 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <PresenceIndicator
            onlineCount={onlineCount}
            offlineCount={offlineCount}
            align="left"
            placement="top"
            testId="web-footer-presence"
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#8E8E96]">
            {onOpenContact && (
              <a
                href={`${prefix}/contact`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenContact();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerContact}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
            {onOpenCommunity && (
              <a
                href={`${prefix}/community`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenCommunity();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerDiscord}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
            {onOpenTerms && (
              <a
                href={`${prefix}/terms`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenTerms();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerTerms}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
            {onOpenPrivacy && (
              <a
                href={`${prefix}/privacy`}
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPrivacy();
                }}
                className="group/link text-[#8E8E96] hover:text-[#F4F4F6] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:text-[#FF5500]"
              >
                <span className="relative inline-block pb-0.5">
                  {t.webLanding.footerPrivacy}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80" />
                </span>
              </a>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
