import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Download,
  GripVertical,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { CollectionDeviceView } from '../types/mouse';
import { mouseApi } from '../services/mouseApi';
import { useI18n } from '../i18n';
import {
  COLOR_PRESETS,
  DEFAULT_EXPORT_CONFIG,
  EdgeRimSides,
  ExportLabelAlign,
  ExportLayoutPresetId,
  ExportLightingMode,
  ExportPatternId,
  ExportStudioConfig,
  ExportTemplateId,
  ExportTextColorMode,
  GradientStyle,
  normalizeHex,
  PatternBrandStyle,
  PatternColorMode,
  renderCollectionExportCanvas,
  SpotlightPosition,
  TEMPLATES,
} from '../utils/collectionExportRenderer';

type MouseApiWithSavePng = typeof mouseApi & {
  savePngFile?: (filename: string, blob: Blob) => Promise<'saved' | 'cancelled' | string | void>;
};

export interface CollectionExportPageProps {
  devices: CollectionDeviceView[];
  onBack: () => void;
}

type StudioTabId = 'layout' | 'color' | 'lighting' | 'pattern';

interface SavedExportPreset {
  id: string;
  name: string;
  config: ExportStudioConfig;
  createdAt: string;
}

const MAX_SELECTED_MICE = 24;
const INITIAL_SELECTED_MICE = 12;
const PRESETS_STORAGE_KEY = 'mouse_deck_export_presets_v1';

const BRAND_PATTERNS: ExportPatternId[] = ['watermark', 'symbol', 'typo'];
const GEO_PATTERNS: ExportPatternId[] = [
  'dots',
  'blueprint',
  'diagonal',
  'contour',
  'honeycomb',
  'radial_rings',
  'iso_grid',
];
const FRAME_PATTERNS: ExportPatternId[] = ['crosshair', 'corner_frame', 'micro_ruler'];

function loadSavedPresets(): SavedExportPreset[] {
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.config);
  } catch {
    return [];
  }
}

function persistSavedPresets(presets: SavedExportPreset[]) {
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
    window.dispatchEvent(new CustomEvent('md-export-presets-local-updated'));
  } catch {
    // Ignore storage quota errors
  }
}

/** Calm subtractive slider: thin neutral gray by default, #FF5500 only on hover/active */
const StudioSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue: string;
  onChange: (next: number) => void;
}> = ({ label, value, min, max, step = 1, displayValue, onChange }) => {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div className="group/slider flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#A1A1AA] group-hover/slider:text-[#D4D4D8] transition-colors">{label}</span>
        <span className="font-semibold tabular-nums text-[#D4D4D8] group-hover/slider:text-[#F4F4F6] transition-colors">
          {displayValue}
        </span>
      </div>
      <div className="relative flex items-center h-4">
        <div className="w-full h-[2px] bg-white/[0.12] overflow-hidden">
          <div
            className="h-full bg-[#71717A] group-hover/slider:bg-[#FF5500] group-focus-within/slider:bg-[#FF5500] transition-colors duration-150"
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label={label}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#D4D4D8] group-hover/slider:bg-[#FF5500] group-focus-within/slider:bg-[#FF5500] transition-colors duration-150"
          style={{ left: `${Math.max(0, Math.min(100, pct))}%` }}
        />
      </div>
    </div>
  );
};

/** Solid fill + white thumb toggle switch */
const SolidToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex items-center w-9 h-5 rounded-full transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
      checked ? 'bg-[#FF5500]' : 'bg-white/[0.16]'
    }`}
  >
    <span
      className={`inline-block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
        checked ? 'translate-x-[19px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

export const CollectionExportPage: React.FC<CollectionExportPageProps> = ({ devices, onBack }) => {
  const { t, lang } = useI18n();
  const isJa = lang === 'ja';

  const [config, setConfig] = useState<ExportStudioConfig>(DEFAULT_EXPORT_CONFIG);
  const [activeTab, setActiveTab] = useState<StudioTabId>('layout');
  const [selectedKinds, setSelectedKinds] = useState<string[]>(() =>
    devices.slice(0, Math.min(INITIAL_SELECTED_MICE, devices.length)).map((d) => d.deviceKind)
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(DEFAULT_EXPORT_CONFIG.bgHex);

  // My Presets dropdown
  const [presets, setPresets] = useState<SavedExportPreset[]>(() => loadSavedPresets());
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const presetMenuRef = useRef<HTMLDivElement | null>(null);

  // Export actions
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderSeqRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Sync selectedKinds if devices prop changes
  useEffect(() => {
    const valid = new Set(devices.map((d) => d.deviceKind));
    setSelectedKinds((prev) => {
      const kept = prev.filter((k) => valid.has(k));
      if (kept.length > 0 || prev.length === 0) return kept;
      return devices.slice(0, Math.min(INITIAL_SELECTED_MICE, devices.length)).map((d) => d.deviceKind);
    });
  }, [devices]);

  const deviceByKind = useMemo(() => {
    const map = new Map<string, CollectionDeviceView>();
    devices.forEach((d) => map.set(d.deviceKind, d));
    return map;
  }, [devices]);

  const selectedDevices = useMemo(
    () =>
      selectedKinds
        .map((k) => deviceByKind.get(k))
        .filter((d): d is CollectionDeviceView => Boolean(d))
        .slice(0, MAX_SELECTED_MICE),
    [selectedKinds, deviceByKind]
  );

  const unselectedDevices = useMemo(() => {
    const set = new Set(selectedKinds);
    return devices.filter((d) => !set.has(d.deviceKind));
  }, [devices, selectedKinds]);

  const updateConfig = useCallback(<K extends keyof ExportStudioConfig>(key: K, value: ExportStudioConfig[K]) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Close preset dropdown on outside click / Esc
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (presetMenuOpen) setPresetMenuOpen(false);
        else onBack();
      }
    };
    const handlePointer = (e: MouseEvent) => {
      if (presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handlePointer);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handlePointer);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, [onBack, presetMenuOpen]);

  // Live render canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const seq = ++renderSeqRef.current;
    const timer = window.setTimeout(() => {
      if (seq !== renderSeqRef.current) return;
      void renderCollectionExportCanvas(
        canvas,
        selectedDevices,
        config,
        t.collection.exportDialog.emptyNotice
      );
    }, 16);
    return () => window.clearTimeout(timer);
  }, [config, selectedDevices, t.collection.exportDialog.emptyNotice]);

  const handleSavePreset = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const next: SavedExportPreset = {
      id: `preset_${Date.now()}`,
      name: trimmed,
      config: { ...config, gradientColors: [...config.gradientColors] as [string, string, string, string] },
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...presets].slice(0, 16);
    setPresets(updated);
    persistSavedPresets(updated);
    setNewPresetName('');
  };

  const handleApplyPreset = (preset: SavedExportPreset) => {
    setConfig({ ...DEFAULT_EXPORT_CONFIG, ...preset.config });
    setHexDraft(preset.config.bgHex);
    setPresetMenuOpen(false);
  };

  const handleDeletePreset = (id: string) => {
    const updated = presets.filter((p) => p.id !== id);
    setPresets(updated);
    persistSavedPresets(updated);
  };

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isSaving) return;
    setIsSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
      if (!blob) return;
      const filename = `mouse-deck-collection-${config.templateId}-${config.bgPresetId}.png`;
      const api = mouseApi as MouseApiWithSavePng;
      let didSave = false;
      if (typeof api.savePngFile === 'function') {
        const res = await api.savePngFile(filename, blob);
        if (res === 'saved') didSave = true;
      } else {
        const url = URL.createObjectURL(blob);
        try {
          const link = document.createElement('a');
          link.download = filename;
          link.href = url;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          didSave = true;
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      }
      if (didSave) {
        setSaveStatus('saved');
        if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = window.setTimeout(() => setSaveStatus('idle'), 2000);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
      if (!blob) return;
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopyStatus('copied');
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopyStatus('idle'), 1800);
      }
    } catch {
      // Clipboard write unavailable in restricted context
    }
  };

  const handleReorderDrop = (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) return;
    setSelectedKinds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setDragIndex(null);
  };

  const currentSpec = TEMPLATES[config.templateId];

  const ratioOptions: Array<{ id: ExportTemplateId; label: string; sub: string }> = [
    { id: 'x', label: isJa ? 'X投稿' : 'X Post', sub: '16:9' },
    { id: 'wallpaper', label: isJa ? '壁紙' : 'Wallpaper', sub: '16:9' },
    { id: 'header', label: isJa ? 'Xヘッダー' : 'X Header', sub: '3:1' },
    { id: 'square', label: isJa ? '正方形' : 'Square', sub: '1:1' },
    { id: 'portrait', label: isJa ? 'ポートレート' : 'Portrait', sub: '4:5' },
    { id: 'story', label: isJa ? 'ストーリー' : 'Story', sub: '9:16' },
  ];

  const layoutOptions: Array<{ id: ExportLayoutPresetId; label: string }> = [
    { id: 'standard', label: isJa ? '標準' : 'Standard' },
    { id: 'gallery', label: isJa ? 'ギャラリー' : 'Gallery' },
    { id: 'showcase', label: isJa ? 'ショーケース' : 'Showcase' },
    { id: 'true_scale', label: isJa ? '実物サイズ比' : 'True Scale' },
  ];

  const lightingOptions: Array<{ id: ExportLightingMode; label: string }> = [
    { id: 'none', label: isJa ? 'なし' : 'None' },
    { id: 'spotlight', label: isJa ? 'スポットライト' : 'Spotlight' },
    { id: 'edge_rim', label: isJa ? 'エッジリム' : 'Edge Rim' },
    { id: 'gradient', label: isJa ? 'グラデーション' : 'Gradient' },
    { id: 'dual_glow', label: isJa ? 'デュアルグロー' : 'Dual Glow' },
    { id: 'mouse_halo', label: isJa ? 'マウス背面ハロー' : 'Mouse Halo' },
    { id: 'horizon', label: isJa ? 'ホライゾン' : 'Horizon' },
  ];

  const patternOptions: Array<{ id: ExportPatternId; label: string }> = [
    { id: 'none', label: isJa ? 'なし' : 'None' },
    { id: 'watermark', label: isJa ? '透かしロゴ' : 'Watermark' },
    { id: 'symbol', label: isJa ? 'シンボル' : 'Symbol' },
    { id: 'dots', label: isJa ? 'ドット' : 'Dots' },
    { id: 'blueprint', label: isJa ? 'ブループリント' : 'Blueprint' },
    { id: 'diagonal', label: isJa ? '斜線' : 'Diagonal' },
    { id: 'typo', label: isJa ? 'タイポ' : 'Typo' },
    { id: 'contour', label: isJa ? '等高線' : 'Contour' },
    { id: 'honeycomb', label: isJa ? 'ハニカム' : 'Honeycomb' },
    { id: 'crosshair', label: isJa ? 'クロスヘア' : 'Crosshair' },
    { id: 'radial_rings', label: isJa ? '同心円' : 'Radial Rings' },
    { id: 'iso_grid', label: isJa ? 'アイソメ' : 'Iso Grid' },
    { id: 'corner_frame', label: isJa ? 'コーナー枠' : 'Corner Frame' },
    { id: 'micro_ruler', label: isJa ? 'ルーラー' : 'Micro Ruler' },
  ];

  const studioTabs: Array<{ id: StudioTabId; label: string }> = [
    { id: 'layout', label: isJa ? 'マウス・配置' : 'Mice & Layout' },
    { id: 'color', label: isJa ? 'カラー' : 'Color' },
    { id: 'lighting', label: isJa ? 'ライティング' : 'Lighting' },
    { id: 'pattern', label: isJa ? 'パターン' : 'Pattern' },
  ];

  const isBrandPattern = BRAND_PATTERNS.includes(config.patternId);
  const isGeoPattern = GEO_PATTERNS.includes(config.patternId);
  const isFramePattern = FRAME_PATTERNS.includes(config.patternId);

  return (
    <div
      data-testid="collection-export-page"
      className="min-h-screen w-full bg-[#111113] text-[#F4F4F6] flex flex-col"
    >
      {/* Top Studio Header */}
      <header className="w-full h-14 px-5 sm:px-7 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0 bg-[#111113]">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            data-testid="collection-export-back"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:text-[#FF5500]"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            <span>{isJa ? '戻る' : 'Back'}</span>
          </button>
          <span className="h-3.5 w-px bg-white/[0.12] shrink-0" aria-hidden="true" />
          <h1 className="text-sm font-semibold text-[#F4F4F6] truncate">
            {isJa ? 'コレクション画像を出力' : 'Export Collection Image'}
          </h1>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          {/* My Presets Dropdown */}
          <div ref={presetMenuRef} className="relative">
            <button
              type="button"
              data-testid="export-presets-trigger"
              onClick={() => setPresetMenuOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500] ${
                presetMenuOpen ? 'text-[#F4F4F6]' : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isJa ? 'マイプリセット' : 'My Presets'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  presetMenuOpen ? 'rotate-180 text-[#FF5500]' : 'text-[#71717A]'
                }`}
                strokeWidth={1.75}
              />
            </button>

            <AnimatePresence>
              {presetMenuOpen && (
                <motion.div
                  key="export-presets-dropdown"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                  className="absolute right-0 top-full pt-2 z-40"
                >
                  <div className="w-72 bg-[#16161A]/95 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.68)] py-3 px-3.5 flex flex-col gap-3">
                    <div className="flex items-center gap-2 border-b border-white/[0.08] pb-2.5">
                      <input
                        type="text"
                        value={newPresetName}
                        onChange={(e) => setNewPresetName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSavePreset();
                        }}
                        placeholder={isJa ? '現在の設定に名前を付けて保存' : 'Save current setup as...'}
                        className="flex-1 min-w-0 bg-transparent text-xs text-[#F4F4F6] placeholder-[#71717A] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleSavePreset}
                        disabled={!newPresetName.trim()}
                        className="text-xs font-semibold text-[#FF5500] disabled:text-[#52525B] hover:text-[#FF7733] transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                      >
                        {isJa ? '保存' : 'Save'}
                      </button>
                    </div>

                    {presets.length === 0 ? (
                      <p className="text-[11px] text-[#71717A] py-1">
                        {isJa ? '保存済みのプリセットはまだありません。' : 'No saved presets yet.'}
                      </p>
                    ) : (
                      <div className="flex flex-col max-h-56 overflow-y-auto">
                        {presets.map((preset, idx) => (
                          <motion.div
                            key={preset.id}
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, delay: Math.min(idx * 0.025, 0.2), ease: 'easeOut' }}
                            className="flex items-center justify-between gap-2 py-1.5"
                          >
                            <button
                              type="button"
                              onClick={() => handleApplyPreset(preset)}
                              className="group/item flex-1 min-w-0 text-left text-xs text-[#D4D4D8] hover:text-[#F4F4F6] transition-colors cursor-pointer truncate focus-visible:outline-none"
                            >
                              <span className="relative inline-block pb-0.5 truncate max-w-full">
                                {preset.name}
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute left-0 right-0 bottom-0 h-px origin-left scale-x-0 group-hover/item:scale-x-100 transition-transform duration-200 ease-out bg-[#F4F4F6]/80"
                                />
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-label={isJa ? '削除' : 'Delete'}
                              onClick={() => handleDeletePreset(preset.id)}
                              className="p-1 text-[#71717A] hover:text-[#EF4444] transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          </motion.div>
                        ))}
                      </div>
                    )}

                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setConfig(DEFAULT_EXPORT_CONFIG);
                          setHexDraft(DEFAULT_EXPORT_CONFIG.bgHex);
                          setPresetMenuOpen(false);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                        <span>{isJa ? '初期設定に戻す' : 'Reset to Default'}</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <span className="h-3.5 w-px bg-white/[0.12] shrink-0 hidden sm:inline-block" aria-hidden="true" />
          <span
            data-testid="export-resolution-label"
            className="text-xs font-semibold tabular-nums text-[#8E8E96] hidden sm:inline-block"
          >
            {currentSpec.width} × {currentSpec.height}
          </span>
        </div>
      </header>

      {/* Main 2-Column Studio Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left: Live Canvas Preview */}
        <main className="flex-1 min-w-0 bg-[#0B0B0D] flex items-center justify-center p-5 sm:p-8 lg:p-10 overflow-hidden">
          <div className="w-full h-full max-w-[1040px] max-h-[calc(100vh-120px)] flex items-center justify-center">
            <canvas
              ref={canvasRef}
              data-testid="collection-export-canvas"
              className="max-w-full max-h-[calc(100vh-140px)] w-auto h-auto object-contain shadow-[0_24px_72px_rgba(0,0,0,0.65)]"
            />
          </div>
        </main>

        {/* Right: 4-Tab Studio Control Sidebar */}
        <aside className="w-full lg:w-[400px] xl:w-[410px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#111113] flex flex-col lg:h-[calc(100vh-56px)]">
          {/* 4 Underline Tabs */}
          <nav
            role="tablist"
            className="px-5 pt-2 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0"
          >
            {studioTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`export-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none ${
                    active ? 'text-[#F4F4F6] font-semibold' : 'text-[#8E8E96] hover:text-[#D4D4D8]'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <motion.span
                      layoutId="export-studio-tab-underline"
                      className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#FF5500]"
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Scrollable Tab Content */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
            {/* TAB 1: MICE & LAYOUT */}
            {activeTab === 'layout' && (
              <>
                {/* Aspect Ratios */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-[#D4D4D8]">
                      {isJa ? '比率・サイズ' : 'Aspect Ratio'}
                    </h2>
                    <span className="text-[11px] font-semibold tabular-nums text-[#71717A]">
                      {currentSpec.width} × {currentSpec.height}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-x-3 gap-y-2">
                    {ratioOptions.map((opt) => {
                      const active = config.templateId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateConfig('templateId', opt.id)}
                          className={`text-left py-1.5 border-b transition-colors cursor-pointer ${
                            active
                              ? 'border-[#FF5500] text-[#F4F4F6]'
                              : 'border-white/[0.08] text-[#8E8E96] hover:text-[#D4D4D8] hover:border-white/[0.2]'
                          }`}
                        >
                          <div className="text-xs font-medium truncate">{opt.label}</div>
                          <div className="text-[10px] font-semibold tabular-nums text-[#71717A]">{opt.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Layout Presets */}
                <section className="pt-4 border-t border-white/[0.06] space-y-2.5">
                  <h2 className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? 'レイアウト' : 'Layout'}
                  </h2>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {layoutOptions.map((opt) => {
                      const active = config.layoutPreset === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateConfig('layoutPreset', opt.id)}
                          className={`text-left py-1.5 text-xs border-b transition-colors cursor-pointer ${
                            active
                              ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                              : 'border-white/[0.08] text-[#8E8E96] hover:text-[#D4D4D8]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Mouse Selection & Drag Reorder */}
                <section className="pt-4 border-t border-white/[0.06] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-[#D4D4D8]">
                      {isJa ? '表示するマウス' : 'Selected Mice'}
                      <span className="ml-2 font-semibold tabular-nums text-[#8E8E96]">
                        {selectedDevices.length} / {MAX_SELECTED_MICE}
                      </span>
                    </h2>
                    <div className="flex items-center gap-3 text-[11px]">
                      {devices.length >= 13 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedKinds(
                              devices
                                .slice(0, Math.min(INITIAL_SELECTED_MICE, devices.length))
                                .map((d) => d.deviceKind)
                            )
                          }
                          className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                        >
                          {isJa ? '先頭12台に戻す' : 'First 12'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedKinds([])}
                        className="text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        {isJa ? '全解除' : 'Clear'}
                      </button>
                    </div>
                  </div>

                  {selectedDevices.length > 0 && (
                    <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                      {selectedDevices.map((dev, idx) => (
                        <motion.div
                          key={dev.deviceKind}
                          layout
                          draggable
                          onDragStart={() => setDragIndex(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => handleReorderDrop(idx)}
                          onDragEnd={() => setDragIndex(null)}
                          className={`flex items-center justify-between gap-2 py-1.5 px-1.5 text-xs transition-colors cursor-grab active:cursor-grabbing ${
                            dragIndex === idx ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <GripVertical className="w-3.5 h-3.5 text-[#52525B] shrink-0" strokeWidth={1.75} />
                            <span className="text-[11px] font-semibold tabular-nums text-[#71717A] w-4 shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-[#D4D4D8] truncate">{dev.displayName}</span>
                          </div>
                          <button
                            type="button"
                            aria-label={isJa ? '外す' : 'Remove'}
                            onClick={() =>
                              setSelectedKinds((prev) => prev.filter((k) => k !== dev.deviceKind))
                            }
                            className="p-0.5 text-[#71717A] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </motion.div>
                      ))}
                    </div>
                  )}

                  {unselectedDevices.length > 0 && selectedDevices.length < MAX_SELECTED_MICE && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowAddPicker((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.75} />
                        <span>
                          {isJa
                            ? `コレクションから追加（残り ${unselectedDevices.length} 台）`
                            : `Add from collection (${unselectedDevices.length} more)`}
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {showAddPicker && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.16 }}
                            className="overflow-hidden mt-2 pl-2 border-l border-white/[0.08] space-y-1 max-h-36 overflow-y-auto"
                          >
                            {unselectedDevices.map((dev) => (
                              <button
                                key={dev.deviceKind}
                                type="button"
                                onClick={() => {
                                  if (selectedKinds.length >= MAX_SELECTED_MICE) return;
                                  setSelectedKinds((prev) => [...prev, dev.deviceKind]);
                                }}
                                className="w-full text-left py-1 text-xs text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer truncate flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{dev.displayName}</span>
                                <Plus className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              </button>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </section>

                {/* Overall Scale + Collapsible Fine-Tune */}
                <section className="pt-4 border-t border-white/[0.06] space-y-4">
                  <StudioSlider
                    label={isJa ? '全体の大きさ' : 'Overall Scale'}
                    value={Math.round(config.overallScale * 100)}
                    min={65}
                    max={135}
                    displayValue={`${Math.round(config.overallScale * 100)}%`}
                    onChange={(v) => {
                      const next = v / 100;
                      setConfig((prev) => ({
                        ...prev,
                        overallScale: next,
                        ...(prev.detailUnlocked
                          ? {}
                          : { mouseScale: next, logoScale: next, labelScale: next }),
                      }));
                    }}
                  />

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      data-testid="export-detail-expand-label"
                      aria-expanded={detailPanelOpen}
                      onClick={() => setDetailPanelOpen((prev) => !prev)}
                      className="text-left text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {isJa ? '詳細カスタム' : 'Fine-Tune'}
                    </button>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <SolidToggle
                        checked={config.detailUnlocked}
                        onChange={(v) =>
                          setConfig((prev) => ({
                            ...prev,
                            detailUnlocked: v,
                            ...(v
                              ? {}
                              : {
                                  mouseScale: prev.overallScale,
                                  logoScale: prev.overallScale,
                                  labelScale: prev.overallScale,
                                }),
                          }))
                        }
                        label={isJa ? '詳細カスタム' : 'Fine-Tune'}
                      />
                      <button
                        type="button"
                        data-testid="export-detail-toggle"
                        aria-expanded={detailPanelOpen}
                        aria-label={isJa ? '詳細カスタムを展開' : 'Expand Fine-Tune'}
                        onClick={() => setDetailPanelOpen((prev) => !prev)}
                        className="p-0.5 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-150 ${
                            detailPanelOpen ? 'rotate-180 text-[#FF5500]' : ''
                          }`}
                          strokeWidth={1.75}
                        />
                      </button>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {detailPanelOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden space-y-4 pl-3 border-l border-white/[0.08]"
                      >
                        <StudioSlider
                          label={isJa ? 'マウスの大きさ' : 'Mouse Size'}
                          value={Math.round(config.mouseScale * 100)}
                          min={65}
                          max={135}
                          displayValue={`${Math.round(config.mouseScale * 100)}%`}
                          onChange={(v) =>
                            setConfig((prev) => ({
                              ...prev,
                              detailUnlocked: true,
                              mouseScale: v / 100,
                            }))
                          }
                        />

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#A1A1AA]">
                            {isJa ? 'メーカーロゴを表示' : 'Show Brand Logo'}
                          </span>
                          <SolidToggle
                            checked={config.showBrandLogo}
                            onChange={(v) => updateConfig('showBrandLogo', v)}
                            label={isJa ? 'メーカーロゴを表示' : 'Show Brand Logo'}
                          />
                        </div>

                        {config.showBrandLogo && (
                          <StudioSlider
                            label={isJa ? 'ロゴの大きさ' : 'Logo Size'}
                            value={Math.round(config.logoScale * 100)}
                            min={65}
                            max={140}
                            displayValue={`${Math.round(config.logoScale * 100)}%`}
                            onChange={(v) =>
                              setConfig((prev) => ({
                                ...prev,
                                detailUnlocked: true,
                                logoScale: v / 100,
                              }))
                            }
                          />
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#A1A1AA]">
                            {isJa ? 'モデル名・エディションを表示' : 'Show Model & Edition'}
                          </span>
                          <SolidToggle
                            checked={config.showLabels}
                            onChange={(v) => updateConfig('showLabels', v)}
                            label={isJa ? 'モデル名・エディションを表示' : 'Show Model & Edition'}
                          />
                        </div>

                        {config.showLabels && (
                          <StudioSlider
                            label={isJa ? '文字の大きさ' : 'Label Size'}
                            value={Math.round(config.labelScale * 100)}
                            min={70}
                            max={135}
                            displayValue={`${Math.round(config.labelScale * 100)}%`}
                            onChange={(v) =>
                              setConfig((prev) => ({
                                ...prev,
                                detailUnlocked: true,
                                labelScale: v / 100,
                              }))
                            }
                          />
                        )}

                        <div className="space-y-1.5">
                          <span className="text-xs text-[#A1A1AA]">{isJa ? 'ラベル配置' : 'Label Alignment'}</span>
                          <div className="flex items-center gap-4">
                            {(
                              [
                                { id: 'center', label: isJa ? '中央揃え' : 'Center' },
                                { id: 'left', label: isJa ? '左揃え' : 'Left' },
                                { id: 'photo_only', label: isJa ? '写真のみ' : 'Photo Only' },
                              ] as Array<{ id: ExportLabelAlign; label: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateConfig('labelAlign', opt.id)}
                                className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                                  config.labelAlign === opt.id
                                    ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                    : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <StudioSlider
                          label={isJa ? '間隔' : 'Spacing'}
                          value={Math.round(config.spacingScale * 100)}
                          min={60}
                          max={150}
                          displayValue={`${Math.round(config.spacingScale * 100)}%`}
                          onChange={(v) => updateConfig('spacingScale', v / 100)}
                        />

                        <StudioSlider
                          label={isJa ? 'ドロップシャドウの強さ' : 'Drop Shadow'}
                          value={config.shadowIntensity}
                          min={0}
                          max={100}
                          displayValue={`${config.shadowIntensity}%`}
                          onChange={(v) => updateConfig('shadowIntensity', v)}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              </>
            )}

            {/* TAB 2: COLOR */}
            {activeTab === 'color' && (
              <>
                <section className="space-y-3">
                  <h2 className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? 'ベースカラー' : 'Base Surface Color'}
                  </h2>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {COLOR_PRESETS.map((preset) => {
                      const active = config.bgPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setConfig((prev) => ({ ...prev, bgPresetId: preset.id, bgHex: preset.hex }));
                            setHexDraft(preset.hex);
                          }}
                          className={`flex items-center gap-2.5 py-1.5 border-b text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                              : 'border-white/[0.06] text-[#A1A1AA] hover:text-[#F4F4F6]'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-white/20"
                            style={{ backgroundColor: preset.hex }}
                          />
                          <span className="text-xs truncate">{isJa ? preset.labelJa : preset.labelEn}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="pt-4 border-t border-white/[0.06] space-y-3">
                  <h2 className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? 'カスタムカラー' : 'Custom Color'}
                  </h2>
                  <div className="flex items-center gap-3">
                    <label className="relative w-7 h-7 rounded-full overflow-hidden ring-1 ring-white/20 cursor-pointer shrink-0">
                      <input
                        type="color"
                        value={normalizeHex(config.bgHex)}
                        onChange={(e) => {
                          const v = e.target.value.toUpperCase();
                          setHexDraft(v);
                          setConfig((prev) => ({ ...prev, bgPresetId: 'custom', bgHex: v }));
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        aria-label={isJa ? '背景色を選択' : 'Pick custom color'}
                      />
                      <span
                        className="block w-full h-full"
                        style={{ backgroundColor: normalizeHex(config.bgHex) }}
                      />
                    </label>
                    <input
                      type="text"
                      value={hexDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setHexDraft(raw);
                        const cleaned = raw.trim().replace(/^#/, '');
                        if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
                          setConfig((prev) => ({
                            ...prev,
                            bgPresetId: 'custom',
                            bgHex: `#${cleaned.toUpperCase()}`,
                          }));
                        }
                      }}
                      maxLength={7}
                      className="w-28 bg-transparent border-b border-white/[0.15] focus:border-[#FF5500] py-1 text-xs font-semibold tabular-nums text-[#F4F4F6] uppercase focus:outline-none"
                      placeholder="#111113"
                    />
                  </div>
                </section>

                <section className="pt-4 border-t border-white/[0.06] space-y-2.5">
                  <h2 className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? '文字・ロゴの色' : 'Text & Logo Tone'}
                  </h2>
                  <div className="flex items-center gap-5">
                    {(
                      [
                        { id: 'auto', label: isJa ? '自動' : 'Auto' },
                        { id: 'white', label: isJa ? '白' : 'White' },
                        { id: 'black', label: isJa ? '黒' : 'Black' },
                      ] as Array<{ id: ExportTextColorMode; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateConfig('textColorMode', opt.id)}
                        className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                          config.textColorMode === opt.id
                            ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                            : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* TAB 3: LIGHTING */}
            {activeTab === 'lighting' && (
              <>
                <section className="space-y-2.5">
                  <h2 className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? 'ライティングモード' : 'Lighting Mode'}
                  </h2>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {lightingOptions.map((opt) => {
                      const active = config.lightingMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateConfig('lightingMode', opt.id)}
                          className={`text-left py-1.5 text-xs border-b transition-colors cursor-pointer ${
                            active
                              ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                              : 'border-white/[0.08] text-[#8E8E96] hover:text-[#D4D4D8]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Mode-specific Lighting Controls */}
                {config.lightingMode === 'spotlight' && (
                  <section className="pt-4 border-t border-white/[0.06] space-y-4">
                    <div className="space-y-1.5">
                      <span className="text-xs text-[#A1A1AA]">{isJa ? '光源の位置' : 'Position'}</span>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {(
                          [
                            { id: 'top', label: isJa ? '上' : 'Top' },
                            { id: 'center', label: isJa ? '中央' : 'Center' },
                            { id: 'top_left', label: isJa ? '左上' : 'Top Left' },
                            { id: 'top_right', label: isJa ? '右上' : 'Top Right' },
                            { id: 'bottom', label: isJa ? '下' : 'Bottom' },
                          ] as Array<{ id: SpotlightPosition; label: string }>
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => updateConfig('spotlightPos', p.id)}
                            className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                              config.spotlightPos === p.id
                                ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#A1A1AA]">{isJa ? '光の色' : 'Light Color'}</span>
                      <input
                        type="color"
                        value={config.spotlightColor}
                        onChange={(e) => updateConfig('spotlightColor', e.target.value)}
                        className="w-6 h-6 bg-transparent cursor-pointer"
                      />
                    </div>
                    <StudioSlider
                      label={isJa ? '強さ' : 'Intensity'}
                      value={config.spotlightIntensity}
                      min={0}
                      max={100}
                      displayValue={`${config.spotlightIntensity}%`}
                      onChange={(v) => updateConfig('spotlightIntensity', v)}
                    />
                    <StudioSlider
                      label={isJa ? '広がり' : 'Spread'}
                      value={config.spotlightSpread}
                      min={20}
                      max={100}
                      displayValue={`${config.spotlightSpread}%`}
                      onChange={(v) => updateConfig('spotlightSpread', v)}
                    />
                  </section>
                )}

                {config.lightingMode === 'edge_rim' && (
                  <section className="pt-4 border-t border-white/[0.06] space-y-4">
                    <div className="space-y-1.5">
                      <span className="text-xs text-[#A1A1AA]">{isJa ? '発光する辺' : 'Rim Sides'}</span>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {(
                          [
                            { id: 'lr', label: isJa ? '左右' : 'Left & Right' },
                            { id: 'left', label: isJa ? '左のみ' : 'Left' },
                            { id: 'right', label: isJa ? '右のみ' : 'Right' },
                            { id: 'tb', label: isJa ? '上下' : 'Top & Bottom' },
                            { id: 'all', label: isJa ? '4辺すべて' : 'All 4' },
                          ] as Array<{ id: EdgeRimSides; label: string }>
                        ).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => updateConfig('edgeSides', s.id)}
                            className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                              config.edgeSides === s.id
                                ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#A1A1AA]">{isJa ? '主色' : 'Primary'}</span>
                        <input
                          type="color"
                          value={config.edgePrimaryColor}
                          onChange={(e) => updateConfig('edgePrimaryColor', e.target.value)}
                          className="w-6 h-6 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#A1A1AA]">{isJa ? '副色' : 'Secondary'}</span>
                        <input
                          type="color"
                          value={config.edgeSecondaryColor}
                          onChange={(e) => updateConfig('edgeSecondaryColor', e.target.value)}
                          className="w-6 h-6 bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>
                    <StudioSlider
                      label={isJa ? '幅' : 'Width'}
                      value={config.edgeWidth}
                      min={10}
                      max={100}
                      displayValue={`${config.edgeWidth}%`}
                      onChange={(v) => updateConfig('edgeWidth', v)}
                    />
                    <StudioSlider
                      label={isJa ? '強さ' : 'Intensity'}
                      value={config.edgeIntensity}
                      min={0}
                      max={100}
                      displayValue={`${config.edgeIntensity}%`}
                      onChange={(v) => updateConfig('edgeIntensity', v)}
                    />
                  </section>
                )}

                {config.lightingMode === 'gradient' && (
                  <section className="pt-4 border-t border-white/[0.06] space-y-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      {(
                        [
                          { id: 'linear', label: isJa ? 'リニア' : 'Linear' },
                          { id: 'diagonal', label: isJa ? '対角' : 'Diagonal' },
                          { id: 'radial', label: isJa ? '放射' : 'Radial' },
                          { id: 'aurora', label: isJa ? 'オーロラ' : 'Aurora' },
                        ] as Array<{ id: GradientStyle; label: string }>
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => updateConfig('gradientStyle', g.id)}
                          className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                            config.gradientStyle === g.id
                              ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                              : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#A1A1AA]">{isJa ? '色数' : 'Color Stops'}</span>
                      <div className="flex items-center gap-3">
                        {([2, 3, 4] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => updateConfig('gradientStopCount', cnt)}
                            className={`text-xs font-semibold tabular-nums pb-0.5 border-b cursor-pointer ${
                              config.gradientStopCount === cnt
                                ? 'border-[#FF5500] text-[#F4F4F6]'
                                : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {Array.from({ length: config.gradientStopCount }).map((_, idx) => (
                        <input
                          key={idx}
                          type="color"
                          value={config.gradientColors[idx]}
                          onChange={(e) => {
                            const next = [...config.gradientColors] as [string, string, string, string];
                            next[idx] = e.target.value;
                            updateConfig('gradientColors', next);
                          }}
                          className="w-7 h-7 bg-transparent cursor-pointer"
                          aria-label={`Color stop ${idx + 1}`}
                        />
                      ))}
                    </div>

                    {(config.gradientStyle === 'linear' || config.gradientStyle === 'diagonal') && (
                      <>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold tabular-nums">
                          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              onClick={() => updateConfig('gradientAngle', deg)}
                              className={`pb-0.5 border-b cursor-pointer ${
                                config.gradientAngle === deg
                                  ? 'border-[#FF5500] text-[#F4F4F6]'
                                  : 'border-transparent text-[#71717A] hover:text-[#D4D4D8]'
                              }`}
                            >
                              {deg}°
                            </button>
                          ))}
                        </div>
                        <StudioSlider
                          label={isJa ? '角度' : 'Angle'}
                          value={config.gradientAngle}
                          min={0}
                          max={360}
                          displayValue={`${config.gradientAngle}°`}
                          onChange={(v) => updateConfig('gradientAngle', v)}
                        />
                      </>
                    )}

                    <StudioSlider
                      label={isJa ? '強さ' : 'Intensity'}
                      value={config.gradientIntensity}
                      min={5}
                      max={100}
                      displayValue={`${config.gradientIntensity}%`}
                      onChange={(v) => updateConfig('gradientIntensity', v)}
                    />
                  </section>
                )}

                {config.lightingMode === 'dual_glow' && (
                  <section className="pt-4 border-t border-white/[0.06] space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          value={config.dualColor1}
                          onChange={(e) => updateConfig('dualColor1', e.target.value)}
                          className="w-6 h-6 bg-transparent cursor-pointer"
                        />
                        <input
                          type="color"
                          value={config.dualColor2}
                          onChange={(e) => updateConfig('dualColor2', e.target.value)}
                          className="w-6 h-6 bg-transparent cursor-pointer"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => updateConfig('dualFlipped', !config.dualFlipped)}
                        className="text-xs text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                      >
                        {isJa ? '左右反転' : 'Flip Sides'}
                      </button>
                    </div>
                    <StudioSlider
                      label={isJa ? '強さ' : 'Intensity'}
                      value={config.dualIntensity}
                      min={0}
                      max={100}
                      displayValue={`${config.dualIntensity}%`}
                      onChange={(v) => updateConfig('dualIntensity', v)}
                    />
                  </section>
                )}

                {config.lightingMode === 'mouse_halo' && (
                  <section className="pt-4 border-t border-white/[0.06] space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#A1A1AA]">{isJa ? 'ハロー色' : 'Halo Color'}</span>
                      <input
                        type="color"
                        value={config.haloColor}
                        onChange={(e) => updateConfig('haloColor', e.target.value)}
                        className="w-6 h-6 bg-transparent cursor-pointer"
                      />
                    </div>
                    <StudioSlider
                      label={isJa ? '強さ' : 'Intensity'}
                      value={config.haloIntensity}
                      min={0}
                      max={100}
                      displayValue={`${config.haloIntensity}%`}
                      onChange={(v) => updateConfig('haloIntensity', v)}
                    />
                    <StudioSlider
                      label={isJa ? '広がり' : 'Spread'}
                      value={config.haloSpread}
                      min={25}
                      max={100}
                      displayValue={`${config.haloSpread}%`}
                      onChange={(v) => updateConfig('haloSpread', v)}
                    />
                  </section>
                )}

                {config.lightingMode === 'horizon' && (
                  <section className="pt-4 border-t border-white/[0.06] space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#A1A1AA]">{isJa ? 'フロア光の色' : 'Horizon Color'}</span>
                      <input
                        type="color"
                        value={config.horizonColor}
                        onChange={(e) => updateConfig('horizonColor', e.target.value)}
                        className="w-6 h-6 bg-transparent cursor-pointer"
                      />
                    </div>
                    <StudioSlider
                      label={isJa ? '高さ' : 'Height'}
                      value={config.horizonHeight}
                      min={15}
                      max={75}
                      displayValue={`${config.horizonHeight}%`}
                      onChange={(v) => updateConfig('horizonHeight', v)}
                    />
                    <StudioSlider
                      label={isJa ? '強さ' : 'Intensity'}
                      value={config.horizonIntensity}
                      min={0}
                      max={100}
                      displayValue={`${config.horizonIntensity}%`}
                      onChange={(v) => updateConfig('horizonIntensity', v)}
                    />
                  </section>
                )}

                {/* Independent Vignette */}
                <section className="pt-4 border-t border-white/[0.06]">
                  <StudioSlider
                    label={isJa ? 'ビネット（周辺減光）' : 'Vignette'}
                    value={config.vignetteIntensity}
                    min={0}
                    max={100}
                    displayValue={`${config.vignetteIntensity}%`}
                    onChange={(v) => updateConfig('vignetteIntensity', v)}
                  />
                </section>
              </>
            )}

            {/* TAB 4: PATTERN */}
            {activeTab === 'pattern' && (
              <>
                <section className="space-y-2.5">
                  <h2 className="text-xs font-semibold text-[#D4D4D8]">
                    {isJa ? '背景パターン' : 'Background Pattern'}
                  </h2>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {patternOptions.map((opt) => {
                      const active = config.patternId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              patternId: opt.id,
                              patternAngle:
                                opt.id === 'symbol'
                                  ? 0
                                  : prev.patternId === 'symbol' && prev.patternAngle === 0
                                    ? -18
                                    : prev.patternAngle,
                            }))
                          }
                          className={`text-left py-1.5 text-xs border-b transition-colors cursor-pointer ${
                            active
                              ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                              : 'border-white/[0.08] text-[#8E8E96] hover:text-[#D4D4D8]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {config.patternId !== 'none' && (
                  <>
                    {/* Common Pattern Controls */}
                    <section className="pt-4 border-t border-white/[0.06] space-y-4">
                      <StudioSlider
                        label={isJa ? '濃さ' : 'Opacity'}
                        value={config.patternOpacity}
                        min={5}
                        max={100}
                        displayValue={`${config.patternOpacity}%`}
                        onChange={(v) => updateConfig('patternOpacity', v)}
                      />
                      <StudioSlider
                        label={isJa ? 'スケール' : 'Scale'}
                        value={Math.round(config.patternScale * 100)}
                        min={50}
                        max={200}
                        displayValue={`${Math.round(config.patternScale * 100)}%`}
                        onChange={(v) => updateConfig('patternScale', v / 100)}
                      />

                      <div className="space-y-2">
                        <span className="text-xs text-[#A1A1AA]">{isJa ? 'パターン色' : 'Pattern Color'}</span>
                        <div className="flex items-center gap-4">
                          {(
                            [
                              { id: 'auto', label: isJa ? '自動' : 'Auto' },
                              { id: 'accent', label: isJa ? 'オレンジ' : 'Orange' },
                              { id: 'custom', label: isJa ? 'カスタム' : 'Custom' },
                            ] as Array<{ id: PatternColorMode; label: string }>
                          ).map((cm) => (
                            <button
                              key={cm.id}
                              type="button"
                              onClick={() => updateConfig('patternColorMode', cm.id)}
                              className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                                config.patternColorMode === cm.id
                                  ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                  : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                              }`}
                            >
                              {cm.label}
                            </button>
                          ))}
                          {config.patternColorMode === 'custom' && (
                            <input
                              type="color"
                              value={config.patternCustomColor}
                              onChange={(e) => updateConfig('patternCustomColor', e.target.value)}
                              className="w-5 h-5 bg-transparent cursor-pointer"
                            />
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#A1A1AA]">
                          {isJa ? 'マウス背面の自動フェード' : 'Auto-Fade Behind Mice'}
                        </span>
                        <SolidToggle
                          checked={config.patternMouseFade}
                          onChange={(v) => updateConfig('patternMouseFade', v)}
                          label={isJa ? 'マウス背面の自動フェード' : 'Auto-Fade Behind Mice'}
                        />
                      </div>
                    </section>

                    {/* Pattern-group-specific options */}
                    {isBrandPattern && (
                      <section className="pt-4 border-t border-white/[0.06] space-y-4">
                        <div className="space-y-1.5">
                          <span className="text-xs text-[#A1A1AA]">{isJa ? '描画スタイル' : 'Style'}</span>
                          <div className="flex items-center gap-4">
                            {(
                              [
                                { id: 'fill', label: isJa ? '塗り' : 'Fill' },
                                { id: 'outline', label: isJa ? 'アウトライン' : 'Outline' },
                                { id: 'outline_glow', label: isJa ? 'グロー枠' : 'Glow Outline' },
                              ] as Array<{ id: PatternBrandStyle; label: string }>
                            ).map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => updateConfig('patternBrandStyle', st.id)}
                                className={`text-xs pb-1 border-b transition-colors cursor-pointer ${
                                  config.patternBrandStyle === st.id
                                    ? 'border-[#FF5500] text-[#F4F4F6] font-semibold'
                                    : 'border-transparent text-[#8E8E96] hover:text-[#D4D4D8]'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <StudioSlider
                          label={isJa ? '回転角度' : 'Angle'}
                          value={config.patternAngle}
                          min={-45}
                          max={45}
                          displayValue={`${config.patternAngle}°`}
                          onChange={(v) => updateConfig('patternAngle', v)}
                        />
                      </section>
                    )}

                    {isGeoPattern && (
                      <section className="pt-4 border-t border-white/[0.06] space-y-4">
                        <StudioSlider
                          label={isJa ? '線の太さ' : 'Line Thickness'}
                          value={config.patternLineWidth}
                          min={0.5}
                          max={3}
                          step={0.5}
                          displayValue={`${config.patternLineWidth.toFixed(1)}px`}
                          onChange={(v) => updateConfig('patternLineWidth', v)}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#A1A1AA]">
                            {isJa ? 'アクセント線を強調' : 'Accent Highlight'}
                          </span>
                          <SolidToggle
                            checked={config.patternHighlightAccent}
                            onChange={(v) => updateConfig('patternHighlightAccent', v)}
                            label={isJa ? 'アクセント線を強調' : 'Accent Highlight'}
                          />
                        </div>
                      </section>
                    )}

                    {isFramePattern && (
                      <section className="pt-4 border-t border-white/[0.06] space-y-4">
                        <StudioSlider
                          label={isJa ? '余白オフセット' : 'Margin Offset'}
                          value={config.patternMarginOffset}
                          min={0}
                          max={100}
                          displayValue={`${config.patternMarginOffset}%`}
                          onChange={(v) => updateConfig('patternMarginOffset', v)}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#A1A1AA]">
                            {isJa ? '目盛りにオレンジを使用' : 'Orange Tick Accent'}
                          </span>
                          <SolidToggle
                            checked={config.patternTickAccent}
                            onChange={(v) => updateConfig('patternTickAccent', v)}
                            label={isJa ? '目盛りにオレンジを使用' : 'Orange Tick Accent'}
                          />
                        </div>
                      </section>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          {/* Bottom Studio Action Bar: Single Solid Orange CTA + Borderless Copy */}
          <div className="px-5 py-4 border-t border-white/[0.08] bg-[#111113] flex items-center justify-between gap-4 shrink-0">
            <button
              type="button"
              data-testid="collection-export-copy"
              onClick={handleCopyPng}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#FF5500]"
            >
              {copyStatus === 'copied' ? (
                <Check className="w-4 h-4 text-[#22C55E]" strokeWidth={2.2} />
              ) : (
                <Copy className="w-4 h-4" strokeWidth={1.75} />
              )}
              <span>{isJa ? 'コピー' : 'Copy'}</span>
            </button>

            <button
              type="button"
              data-testid="collection-export-download"
              onClick={handleDownloadPng}
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#FF661A] active:scale-[0.99] text-[#09090B] text-xs sm:text-[13px] font-bold transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none"
            >
              {saveStatus === 'saved' ? (
                <Check className="w-4 h-4" strokeWidth={2.2} />
              ) : (
                <Download className="w-4 h-4" strokeWidth={2} />
              )}
              <span>{isJa ? '画像を保存' : 'Save Image'}</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
