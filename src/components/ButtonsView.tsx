import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BottomDpiBtnFunc,
  ButtonAssignment,
  ButtonCategory,
  DpiOpType,
  MacroExecMode,
  MacroSlot,
  MainButtonId,
  MediaFuncType,
  MouseFuncType,
  MouseSpec,
  MouseTelemetry,
  ProfileConfig,
  ShortCutFuncType,
} from '../types/mouse';
import {
  resolveDeviceSpec,
  validateMainButtonAssignment,
} from '../services/mouseApi';
import { Language, translations, useI18n } from '../i18n';
import { HelpTooltip } from './HelpTooltip';

interface ButtonsViewProps {
  telemetry?: MouseTelemetry;
  deviceSpec?: MouseSpec;
  mouseImageUrl?: string | null;
  profile: ProfileConfig;
  macros: MacroSlot[];
  onUpdateProfile: (updater: (prev: ProfileConfig) => ProfileConfig) => void;
}

const MAIN_BUTTON_IDS: Array<{ id: MainButtonId; indexLabel: string }> = [
  { id: 'btnLeft', indexLabel: '01' },
  { id: 'btnRight', indexLabel: '02' },
  { id: 'btnMiddle', indexLabel: '03' },
  { id: 'btnForward', indexLabel: '04' },
  { id: 'btnBack', indexLabel: '05' },
];

const CATEGORY_VALUES: ButtonCategory[] = [
  'Mouse',
  'XClick',
  'Keyboard',
  'Media',
  'ShortCut',
  'DPI',
  'Macro',
  'Disable',
];

const MOUSE_FUNC_VALUES: MouseFuncType[] = [
  'LeftClick',
  'RightClick',
  'MiddleClick',
  'Forward',
  'Back',
  'ScrollUp',
  'ScrollDown',
];

const MEDIA_FUNC_VALUES: MediaFuncType[] = [
  'PlayPause',
  'Stop',
  'NextTrack',
  'PrevTrack',
  'VolumeUp',
  'VolumeDown',
  'Mute',
];

const SHORTCUT_FUNC_VALUES: ShortCutFuncType[] = [
  'Calculator',
  'MyComputer',
  'Browser',
  'Mail',
  'Search',
  'ShowDesktop',
];

const DPI_OP_VALUES: DpiOpType[] = ['DPILoop', 'DPIUp', 'DPIDown', 'DPILock'];

const BOTTOM_DPI_VALUES: BottomDpiBtnFunc[] = ['DPILoop', 'LOD', 'PollingRate', 'GameMode'];

export function formatAssignmentSummary(
  b: ButtonAssignment,
  macros: MacroSlot[],
  lang: Language = 'ja'
): string {
  const tb = translations[lang].buttons;
  switch (b.category) {
    case 'Mouse':
      return tb.mouseFuncs[b.mouseFunc || 'LeftClick'] || tb.mouseFuncs.LeftClick;
    case 'XClick':
      return tb.summary.xClick(b.xClickCount ?? 3, b.xClickIntervalMs ?? 10);
    case 'Keyboard': {
      const mods: string[] = [];
      if (b.keyboardModifiers?.ctrl) mods.push('CTRL');
      if (b.keyboardModifiers?.shift) mods.push('SHIFT');
      if (b.keyboardModifiers?.alt) mods.push('ALT');
      if (b.keyboardModifiers?.win) mods.push('WIN');
      mods.push((b.keyboardKey || 'E').toUpperCase());
      return tb.summary.keyboard(mods.join(' + '));
    }
    case 'Media':
      return tb.summary.media(tb.mediaFuncs[b.mediaFunc || 'PlayPause'] || tb.mediaFuncs.PlayPause);
    case 'ShortCut':
      return tb.summary.shortcut(
        tb.shortcutFuncs[b.shortCutFunc || 'Calculator'] || tb.shortcutFuncs.Calculator
      );
    case 'DPI':
      if (b.dpiOp === 'DPILock') {
        return tb.summary.dpiLock(b.dpiLockValue ?? 400);
      }
      return tb.dpiOps[b.dpiOp || 'DPILoop'] || tb.dpiOps.DPILoop;
    case 'Macro': {
      const slot = macros.find((m) => m.slotId === (b.macroSlotId ?? 1));
      const slotLabel = slot
        ? `#${slot.slotId} ${slot.name}`
        : tb.summary.macroDefaultName(b.macroSlotId ?? 1);
      const modeLabel =
        b.macroExecMode === 'Hold'
          ? tb.summary.macroHold
          : b.macroExecMode === 'Toggle'
            ? tb.summary.macroToggle
            : tb.summary.macroCount(b.macroRepeatCount ?? 1);
      return `${slotLabel} · ${modeLabel}`;
    }
    case 'Disable':
      return tb.summary.disabled;
  }
}

export const ButtonsView: React.FC<ButtonsViewProps> = ({
  telemetry,
  deviceSpec,
  mouseImageUrl,
  profile,
  macros,
  onUpdateProfile,
}) => {
  const { lang, t } = useI18n();

  const spec = resolveDeviceSpec(telemetry, deviceSpec);
  const dpiStep = spec.dpiStep > 0 ? spec.dpiStep : 50;
  const minDpi = Math.max(1, spec.minDpi ?? 50);
  const maxDpi = Math.max(minDpi, spec.maxDpi);
  const clampDpi = (raw: number): number => {
    const safeVal = Number.isFinite(raw) ? raw : 400;
    const clamped = Math.min(maxDpi, Math.max(minDpi, safeVal));
    const snapped = Math.round(clamped / dpiStep) * dpiStep;
    return Math.min(maxDpi, Math.max(minDpi, snapped));
  };
  const supportsBottomDpi = spec.supportsBottomDpiSwitch;
  const availableCategories: ButtonCategory[] =
    spec.assignableCategories && spec.assignableCategories.length > 0
      ? CATEGORY_VALUES.filter((cat) => spec.assignableCategories!.includes(cat))
      : CATEGORY_VALUES;
  const availableBottomDpiValues: BottomDpiBtnFunc[] =
    spec.bottomDpiOptions && spec.bottomDpiOptions.length > 0
      ? spec.bottomDpiOptions.filter((val): val is BottomDpiBtnFunc =>
          BOTTOM_DPI_VALUES.includes(val)
        )
      : BOTTOM_DPI_VALUES.filter((val) => {
          if (val === 'LOD') return spec.supportsLod;
          if (val === 'GameMode') return spec.supportsHyperMode;
          return true;
        });

  const resolvedMouseImage = mouseImageUrl || spec.imageUrl || null;
  const [failedImageSrc, setFailedImageSrc] = useState<string | null>(null);
  const showMousePhoto = Boolean(resolvedMouseImage) && failedImageSrc !== resolvedMouseImage;

  const [selectedTarget, setSelectedTarget] = useState<MainButtonId | 'btnDPI'>('btnLeft');
  const [mouseViewSide, setMouseViewSide] = useState<'top' | 'bottom'>('top');
  const [hasConstraintError, setHasConstraintError] = useState<boolean>(false);

  useEffect(() => {
    if (!supportsBottomDpi) {
      setMouseViewSide('top');
      setSelectedTarget((prev) => (prev === 'btnDPI' ? 'btnLeft' : prev));
    }
  }, [supportsBottomDpi]);

  const effectiveTarget: MainButtonId | 'btnDPI' =
    !supportsBottomDpi && selectedTarget === 'btnDPI' ? 'btnLeft' : selectedTarget;
  const effectiveMouseViewSide: 'top' | 'bottom' = !supportsBottomDpi ? 'top' : mouseViewSide;

  const mainButtons = profile.buttons.main;
  const activeAssignment: ButtonAssignment | null =
    effectiveTarget === 'btnDPI' ? null : mainButtons[effectiveTarget];

  const handleSelectTargetButton = (target: MainButtonId | 'btnDPI') => {
    if (!supportsBottomDpi && target === 'btnDPI') return;
    setSelectedTarget(target);
    setHasConstraintError(false);
    if (target === 'btnDPI') {
      setMouseViewSide('bottom');
    } else {
      setMouseViewSide('top');
    }
  };

  const applyMainAssignment = (target: MainButtonId, nextAssignment: ButtonAssignment) => {
    const check = validateMainButtonAssignment(mainButtons, target, nextAssignment);
    if (!check.valid) {
      setHasConstraintError(true);
      return;
    }
    setHasConstraintError(false);
    onUpdateProfile((prev) => ({
      ...prev,
      buttons: {
        ...prev.buttons,
        main: {
          ...prev.buttons.main,
          [target]: nextAssignment,
        },
      },
    }));
  };

  const handleSelectCategory = (cat: ButtonCategory) => {
    if (effectiveTarget === 'btnDPI' || !activeAssignment) return;
    const base: ButtonAssignment = {
      ...activeAssignment,
      category: cat,
      mouseFunc: activeAssignment.mouseFunc || 'LeftClick',
      xClickCount: activeAssignment.xClickCount ?? 3,
      xClickIntervalMs: Math.max(10, activeAssignment.xClickIntervalMs ?? 15),
      keyboardModifiers: activeAssignment.keyboardModifiers || {
        ctrl: false,
        shift: false,
        alt: false,
        win: false,
      },
      keyboardKey: activeAssignment.keyboardKey || 'E',
      mediaFunc: activeAssignment.mediaFunc || 'PlayPause',
      shortCutFunc: activeAssignment.shortCutFunc || 'Calculator',
      dpiOp: activeAssignment.dpiOp || 'DPILoop',
      dpiLockValue: activeAssignment.dpiLockValue ?? 400,
      macroSlotId: activeAssignment.macroSlotId ?? 1,
      macroExecMode: activeAssignment.macroExecMode || 'Count',
      macroRepeatCount: activeAssignment.macroRepeatCount ?? 1,
    };
    applyMainAssignment(effectiveTarget, base);
  };

  const handleUpdateBottomDpi = (func: BottomDpiBtnFunc) => {
    setHasConstraintError(false);
    onUpdateProfile((prev) => ({
      ...prev,
      buttons: {
        ...prev.buttons,
        btnDPI: func,
      },
    }));
  };

  const currentCategoryLabel = activeAssignment
    ? t.buttons.categories[activeAssignment.category]
    : '';

  return (
    <section className="min-h-[calc(100vh-110px)] py-10 xl:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-12 lg:gap-y-0 items-start">
        {/* 左カラム：自然な比率のゲーミングマウス SVG イラスト */}
        <div className="lg:col-span-5 lg:pr-10 xl:pr-14 space-y-6 lg:sticky lg:top-10">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA]">
              <span>{t.buttons.mouseViewSwitch}</span>
              <HelpTooltip
                label={t.buttons.mouseViewSwitch}
                text={t.buttons.universalShapeHelp}
              />
            </div>
            <div className="inline-flex items-center gap-6 border-b border-white/[0.08] text-xs">
              <button
                type="button"
                onClick={() => {
                  setMouseViewSide('top');
                  if (effectiveTarget === 'btnDPI') setSelectedTarget('btnLeft');
                }}
                className={`relative py-2 font-medium cursor-pointer transition-colors ${
                  effectiveMouseViewSide === 'top'
                    ? 'text-[#FF5500]'
                    : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                }`}
              >
                {t.buttons.topSideTab}
                {effectiveMouseViewSide === 'top' && (
                  <motion.span
                    layoutId="mouse-view-side-indicator"
                    transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                    className="absolute -bottom-[1px] left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                  />
                )}
              </button>
              {supportsBottomDpi && (
                <button
                  type="button"
                  onClick={() => {
                    setMouseViewSide('bottom');
                    setSelectedTarget('btnDPI');
                  }}
                  className={`relative py-2 font-medium cursor-pointer transition-colors ${
                    effectiveMouseViewSide === 'bottom'
                      ? 'text-[#FF5500]'
                      : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                  }`}
                >
                  {t.buttons.bottomSideTab}
                  {effectiveMouseViewSide === 'bottom' && (
                    <motion.span
                      layoutId="mouse-view-side-indicator"
                      transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                      className="absolute -bottom-[1px] left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                    />
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="py-2 flex flex-col items-center">
            <AnimatePresence mode="wait" initial={false}>
              {effectiveMouseViewSide === 'top' ? (
                <motion.div
                  key="mouse-top-visual"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="relative w-full max-w-[380px] xl:max-w-[430px] aspect-[380/390] select-none flex items-center justify-center"
                >
                  {/* 実機透過マウス画像（未取得時は薄い MOUSE DECK シンボルロゴ） */}
                  {showMousePhoto && resolvedMouseImage ? (
                    <img
                      src={resolvedMouseImage}
                      alt={spec.displayName || telemetry?.deviceName || 'Mouse'}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      onError={() => setFailedImageSrc(resolvedMouseImage)}
                      className="w-[50%] h-[78%] object-contain pointer-events-none select-none drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
                    />
                  ) : (
                    <img
                      src="/brand/mouse-deck-symbol.svg"
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="w-24 h-24 object-contain opacity-20 pointer-events-none select-none"
                    />
                  )}

                  {/* コールアウトドット ＋ 水平引き出し線 ＋ ラベル */}
                  <svg
                    viewBox="0 0 380 390"
                    className="absolute inset-0 w-full h-full"
                    role="img"
                    aria-label={t.buttons.topSvgAria}
                  >
                    {/* 01: 左クリック */}
                    <g
                      onClick={() => handleSelectTargetButton('btnLeft')}
                      className="cursor-pointer group"
                    >
                      <rect x="0" y="92" width="166" height="32" fill="transparent" />
                      <line
                        x1="152"
                        y1="108"
                        x2="82"
                        y2="108"
                        stroke={effectiveTarget === 'btnLeft' ? '#FF5500' : 'rgba(255,255,255,0.28)'}
                        strokeWidth="1"
                      />
                      <circle
                        cx="154"
                        cy="108"
                        r="4.5"
                        fill={effectiveTarget === 'btnLeft' ? '#FF5500' : '#111113'}
                        stroke={effectiveTarget === 'btnLeft' ? '#FF5500' : 'rgba(255,255,255,0.75)'}
                        strokeWidth="1.4"
                      />
                      <text
                        x="6"
                        y="112"
                        fill={effectiveTarget === 'btnLeft' ? '#FF5500' : '#A1A1AA'}
                        fontSize="11"
                        fontWeight={effectiveTarget === 'btnLeft' ? '600' : '500'}
                      >
                        {t.buttons.svgLabels.btnLeft}
                      </text>
                    </g>

                    {/* 02: 右クリック */}
                    <g
                      onClick={() => handleSelectTargetButton('btnRight')}
                      className="cursor-pointer group"
                    >
                      <rect x="214" y="92" width="166" height="32" fill="transparent" />
                      <line
                        x1="228"
                        y1="108"
                        x2="294"
                        y2="108"
                        stroke={effectiveTarget === 'btnRight' ? '#FF5500' : 'rgba(255,255,255,0.28)'}
                        strokeWidth="1"
                      />
                      <circle
                        cx="226"
                        cy="108"
                        r="4.5"
                        fill={effectiveTarget === 'btnRight' ? '#FF5500' : '#111113'}
                        stroke={effectiveTarget === 'btnRight' ? '#FF5500' : 'rgba(255,255,255,0.75)'}
                        strokeWidth="1.4"
                      />
                      <text
                        x="300"
                        y="112"
                        fill={effectiveTarget === 'btnRight' ? '#FF5500' : '#A1A1AA'}
                        fontSize="11"
                        fontWeight={effectiveTarget === 'btnRight' ? '600' : '500'}
                      >
                        {t.buttons.svgLabels.btnRight}
                      </text>
                    </g>

                    {/* 03: ホイールクリック */}
                    <g
                      onClick={() => handleSelectTargetButton('btnMiddle')}
                      className="cursor-pointer group"
                    >
                      <rect x="176" y="48" width="204" height="34" fill="transparent" />
                      <line
                        x1="194"
                        y1="72"
                        x2="294"
                        y2="72"
                        stroke={effectiveTarget === 'btnMiddle' ? '#FF5500' : 'rgba(255,255,255,0.28)'}
                        strokeWidth="1"
                      />
                      <circle
                        cx="190"
                        cy="72"
                        r="4.5"
                        fill={effectiveTarget === 'btnMiddle' ? '#FF5500' : '#111113'}
                        stroke={effectiveTarget === 'btnMiddle' ? '#FF5500' : 'rgba(255,255,255,0.75)'}
                        strokeWidth="1.4"
                      />
                      <text
                        x="300"
                        y="76"
                        fill={effectiveTarget === 'btnMiddle' ? '#FF5500' : '#A1A1AA'}
                        fontSize="11"
                        fontWeight={effectiveTarget === 'btnMiddle' ? '600' : '500'}
                      >
                        {t.buttons.svgLabels.btnMiddle}
                      </text>
                    </g>

                    {/* 04: 進むボタン */}
                    <g
                      onClick={() => handleSelectTargetButton('btnForward')}
                      className="cursor-pointer group"
                    >
                      <rect x="0" y="146" width="140" height="32" fill="transparent" />
                      <line
                        x1="120"
                        y1="162"
                        x2="82"
                        y2="162"
                        stroke={effectiveTarget === 'btnForward' ? '#FF5500' : 'rgba(255,255,255,0.28)'}
                        strokeWidth="1"
                      />
                      <circle
                        cx="124"
                        cy="162"
                        r="4.5"
                        fill={effectiveTarget === 'btnForward' ? '#FF5500' : '#111113'}
                        stroke={effectiveTarget === 'btnForward' ? '#FF5500' : 'rgba(255,255,255,0.75)'}
                        strokeWidth="1.4"
                      />
                      <text
                        x="6"
                        y="166"
                        fill={effectiveTarget === 'btnForward' ? '#FF5500' : '#A1A1AA'}
                        fontSize="11"
                        fontWeight={effectiveTarget === 'btnForward' ? '600' : '500'}
                      >
                        {t.buttons.svgLabels.btnForward}
                      </text>
                    </g>

                    {/* 05: 戻るボタン */}
                    <g
                      onClick={() => handleSelectTargetButton('btnBack')}
                      className="cursor-pointer group"
                    >
                      <rect x="0" y="192" width="140" height="32" fill="transparent" />
                      <line
                        x1="120"
                        y1="208"
                        x2="82"
                        y2="208"
                        stroke={effectiveTarget === 'btnBack' ? '#FF5500' : 'rgba(255,255,255,0.28)'}
                        strokeWidth="1"
                      />
                      <circle
                        cx="124"
                        cy="208"
                        r="4.5"
                        fill={effectiveTarget === 'btnBack' ? '#FF5500' : '#111113'}
                        stroke={effectiveTarget === 'btnBack' ? '#FF5500' : 'rgba(255,255,255,0.75)'}
                        strokeWidth="1.4"
                      />
                      <text
                        x="6"
                        y="212"
                        fill={effectiveTarget === 'btnBack' ? '#FF5500' : '#A1A1AA'}
                        fontSize="11"
                        fontWeight={effectiveTarget === 'btnBack' ? '600' : '500'}
                      >
                        {t.buttons.svgLabels.btnBack}
                      </text>
                    </g>
                  </svg>
                </motion.div>
              ) : (
                <motion.div
                  key="mouse-bottom-visual"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="relative w-full max-w-[380px] xl:max-w-[430px] aspect-[380/390] select-none flex items-center justify-center"
                >
                  {/* 裏面：同一実機透過画像を CSS mask-image で濃いグレー単色シルエット化 ＋ 左右反転 */}
                  {showMousePhoto && resolvedMouseImage ? (
                    <div
                      aria-hidden="true"
                      className="w-[50%] h-[78%] pointer-events-none select-none"
                      style={{
                        backgroundColor: '#2C2C33',
                        transform: 'scaleX(-1)',
                        WebkitMaskImage: `url("${resolvedMouseImage}")`,
                        maskImage: `url("${resolvedMouseImage}")`,
                        WebkitMaskRepeat: 'no-repeat',
                        maskRepeat: 'no-repeat',
                        WebkitMaskPosition: 'center',
                        maskPosition: 'center',
                        WebkitMaskSize: 'contain',
                        maskSize: 'contain',
                      }}
                    />
                  ) : (
                    <img
                      src="/brand/mouse-deck-symbol.svg"
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="w-24 h-24 object-contain opacity-15 pointer-events-none select-none"
                      style={{ transform: 'scaleX(-1)' }}
                    />
                  )}

                  {/* 底面 DPI ボタン コールアウト */}
                  <svg
                    viewBox="0 0 380 390"
                    className="absolute inset-0 w-full h-full"
                    role="img"
                    aria-label={t.buttons.bottomSvgAria}
                  >
                    <g
                      onClick={() => handleSelectTargetButton('btnDPI')}
                      className="cursor-pointer"
                    >
                      <rect x="172" y="116" width="208" height="36" fill="transparent" />
                      <line
                        x1="199"
                        y1="134"
                        x2="286"
                        y2="134"
                        stroke="#FF5500"
                        strokeWidth="1.1"
                      />
                      <circle
                        cx="190"
                        cy="134"
                        r="6.5"
                        fill={effectiveTarget === 'btnDPI' ? 'rgba(255,85,0,0.22)' : '#18181B'}
                        stroke="#FF5500"
                        strokeWidth="1.5"
                      />
                      <circle cx="190" cy="134" r="2.6" fill="#FF5500" />
                      <text
                        x="292"
                        y="138"
                        fill="#FF5500"
                        fontSize="11"
                        fontWeight="600"
                      >
                        {t.buttons.svgLabels.btnDPI}
                      </text>
                    </g>
                  </svg>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* 右カラム：ボタン割り当てリスト ＆ 詳細設定パネル */}
        <div className="lg:col-span-7 lg:border-l lg:border-white/[0.08] lg:pl-10 xl:pl-14 space-y-10">
          {/* 左クリック最低1つ制約のアラート（滑らかに展開・収納） */}
          <AnimatePresence initial={false}>
            {hasConstraintError && (
              <motion.div
                key="constraint-alert"
                initial={{ opacity: 0, height: 0, y: -6 }}
                animate={{ opacity: 1, height: 'auto', y: 0 }}
                exit={{ opacity: 0, height: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div
                  role="alert"
                  className="py-3 px-4 border border-[#FF5500] bg-[#FF5500]/10 flex items-center justify-between gap-4 text-xs text-[#F4F4F6]"
                >
                  <span>{t.buttons.leftClickRequiredError}</span>
                  <button
                    type="button"
                    onClick={() => setHasConstraintError(false)}
                    className="text-[#FF5500] hover:underline shrink-0 cursor-pointer"
                  >
                    {t.common.close}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 主要5ボタン ＋ 底面DPIボタン一覧 */}
          <div>
            <div className="text-xs text-[#8E8E96] pb-3 border-b border-white/[0.08]">
              {t.buttons.listHeader}
            </div>
            <div className="divide-y divide-white/[0.08]">
              {MAIN_BUTTON_IDS.map((item) => {
                const isSelected = effectiveTarget === item.id;
                const currentAssign = mainButtons[item.id];
                const meta = t.buttons.mainButtons[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTargetButton(item.id)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left group cursor-pointer focus-visible:outline-none active:scale-[0.995] transition-transform"
                  >
                    <div className="flex items-center gap-4">
                      <span
                        className={`w-1.5 h-4 transition-colors duration-150 ${
                          isSelected ? 'bg-[#FF5500]' : 'bg-white/10 group-hover:bg-white/30'
                        }`}
                      />
                      <span className="tabular-nums text-xs font-medium text-[#A1A1AA]">
                        {item.indexLabel}
                      </span>
                      <div>
                        <div
                          className={`text-sm font-medium transition-colors ${
                            isSelected ? 'text-[#F4F4F6]' : 'text-[#F4F4F6]/85'
                          }`}
                        >
                          {meta.name}
                        </div>
                        <div className="text-xs text-[#A1A1AA]">{meta.sub}</div>
                      </div>
                    </div>

                    <div
                      className={`tabular-nums text-xs text-right ${
                        currentAssign.category === 'Keyboard'
                          ? 'font-mono font-medium'
                          : 'font-semibold'
                      }`}
                    >
                      <span
                        className={`transition-colors ${isSelected ? 'text-[#FF5500]' : 'text-[#F4F4F6]'}`}
                      >
                        {formatAssignmentSummary(currentAssign, macros, lang)}
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* 底面 DPI ボタン行 */}
              {supportsBottomDpi && (
                <button
                  type="button"
                  onClick={() => handleSelectTargetButton('btnDPI')}
                  className="w-full py-4 flex items-center justify-between gap-4 text-left group cursor-pointer focus-visible:outline-none active:scale-[0.995] transition-transform"
                >
                  <div className="flex items-center gap-4">
                    <span
                      className={`w-1.5 h-4 transition-colors duration-150 ${
                        effectiveTarget === 'btnDPI' ? 'bg-[#FF5500]' : 'bg-white/10 group-hover:bg-white/30'
                      }`}
                    />
                    <span className="text-xs font-medium text-[#A1A1AA]">
                      {t.buttons.bottomBadge}
                    </span>
                    <div>
                      <div
                        className={`text-sm font-medium transition-colors ${
                          effectiveTarget === 'btnDPI' ? 'text-[#F4F4F6]' : 'text-[#F4F4F6]/85'
                        }`}
                      >
                        {t.buttons.bottomDpiName}
                      </div>
                      <div className="text-xs text-[#A1A1AA]">{t.buttons.bottomDpiSub}</div>
                    </div>
                  </div>

                  <div className="font-semibold tabular-nums text-xs text-right">
                    <span
                      className={`transition-colors ${effectiveTarget === 'btnDPI' ? 'text-[#FF5500]' : 'text-[#F4F4F6]'}`}
                    >
                      {t.buttons.bottomDpiOptions[profile.buttons.btnDPI]?.label ||
                        profile.buttons.btnDPI}
                    </span>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* 選択中ボタンの詳細設定パネル（連続アニメーションで切替・展開） */}
          <div className="pt-2">
            <AnimatePresence mode="wait" initial={false}>
              {effectiveTarget === 'btnDPI' ? (
                <motion.div
                  key="bottom-dpi-panel"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-4"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="text-sm font-medium text-[#F4F4F6]">
                      {t.buttons.bottomDpiPanelTitle}
                    </h3>
                    <span className="text-xs text-[#8E8E96]">{t.buttons.bottomDpiPanelSub}</span>
                  </div>
                  <div
                    className={`grid border-t border-white/[0.08] ${
                      availableBottomDpiValues.length <= 2
                        ? 'grid-cols-2'
                        : availableBottomDpiValues.length === 3
                          ? 'grid-cols-3'
                          : 'grid-cols-2 sm:grid-cols-4'
                    }`}
                  >
                    {availableBottomDpiValues.map((val) => {
                      const opt = t.buttons.bottomDpiOptions[val];
                      const active = profile.buttons.btnDPI === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleUpdateBottomDpi(val)}
                          className={`pt-4 pb-2 px-3 text-left font-medium relative cursor-pointer transition-colors ${
                            active ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="bottom-dpi-active-indicator"
                              transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                              className="absolute top-0 left-3 w-6 h-[2px] bg-[#FF5500] pointer-events-none"
                            />
                          )}
                          <div className="text-sm">{opt.label}</div>
                          <div className="text-[11px] text-[#8E8E96] mt-0.5 font-normal">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              ) : (
                activeAssignment && (
                  <motion.div
                    key="main-button-panel"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-7"
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="text-sm font-medium text-[#F4F4F6]">
                        {t.buttons.assignPanelTitle(t.buttons.mainButtons[effectiveTarget].name)}
                      </h3>
                      <span className="inline-block min-w-[140px] text-right text-xs text-[#8E8E96]">
                        {t.buttons.categoryPrefix}: {currentCategoryLabel}
                      </span>
                    </div>

                    {/* 割り当て種別タブ（タブ全体の文字幅に合わせた下線レール） */}
                    <div className="inline-flex flex-wrap items-center gap-6 border-b border-white/[0.08] text-xs">
                      {availableCategories.map((cat) => {
                        const isCat = activeAssignment.category === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handleSelectCategory(cat)}
                            className={`relative py-2 font-medium transition-colors cursor-pointer ${
                              isCat
                                ? 'text-[#FF5500]'
                                : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                            }`}
                          >
                            {t.buttons.categories[cat]}
                            {isCat && (
                              <motion.span
                                layoutId="button-category-tab-indicator"
                                transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                                className="absolute -bottom-[1px] left-0 right-0 h-[2px] bg-[#FF5500] pointer-events-none"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* 種別ごとの詳細設定（ガクッとズレない連続アニメーション） */}
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={activeAssignment.category}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      >
                        {activeAssignment.category === 'Mouse' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 divide-y divide-white/[0.08]">
                            {MOUSE_FUNC_VALUES.map((mfVal) => {
                              const selected =
                                (activeAssignment.mouseFunc || 'LeftClick') === mfVal;
                              return (
                                <button
                                  key={mfVal}
                                  type="button"
                                  onClick={() =>
                                    applyMainAssignment(effectiveTarget, {
                                      ...activeAssignment,
                                      category: 'Mouse',
                                      mouseFunc: mfVal,
                                    })
                                  }
                                  className={`py-3.5 flex items-center justify-between text-xs font-medium cursor-pointer transition-colors ${
                                    selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                                  }`}
                                >
                                  <span>{t.buttons.mouseFuncs[mfVal]}</span>
                                  <span
                                    className={`w-14 text-right ${selected ? 'opacity-100' : 'opacity-0'}`}
                                  >
                                    {t.common.selected}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {activeAssignment.category === 'XClick' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-10 pt-2">
                            <div className="space-y-3">
                              <div className="flex justify-between items-center text-xs">
                                <span className="text-[#A1A1AA]">{t.buttons.xClickCount}</span>
                                <span className="inline-block min-w-[56px] text-right font-semibold tabular-nums text-[#F4F4F6]">
                                  {activeAssignment.xClickCount ?? 3}
                                  {lang === 'ja' ? ' 回' : 'x'}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={2}
                                max={20}
                                step={1}
                                aria-label={t.buttons.xClickCount}
                                value={activeAssignment.xClickCount ?? 3}
                                onChange={(e) =>
                                  applyMainAssignment(effectiveTarget, {
                                    ...activeAssignment,
                                    xClickCount: Number(e.target.value),
                                  })
                                }
                                className="industrial-slider w-full"
                              />
                            </div>

                            <div className="space-y-3">
                              <div className="flex justify-between text-xs">
                                <span className="text-[#A1A1AA]">{t.buttons.xClickInterval}</span>
                                <span className="inline-block min-w-[64px] text-right font-semibold tabular-nums text-[#F4F4F6]">
                                  {activeAssignment.xClickIntervalMs ?? 10} ms
                                </span>
                              </div>
                              <input
                                type="range"
                                min={10}
                                max={200}
                                step={5}
                                aria-label={t.buttons.xClickInterval}
                                value={Math.max(10, activeAssignment.xClickIntervalMs ?? 10)}
                                onChange={(e) =>
                                  applyMainAssignment(effectiveTarget, {
                                    ...activeAssignment,
                                    xClickIntervalMs: Math.max(10, Number(e.target.value)),
                                  })
                                }
                                className="industrial-slider w-full"
                              />
                            </div>
                          </div>
                        )}

                        {activeAssignment.category === 'Keyboard' && (
                          <div className="space-y-6 pt-2">
                            <div className="space-y-2">
                              <div className="text-xs text-[#A1A1AA]">
                                {t.buttons.modifiersLabel}
                              </div>
                              <div className="flex items-center gap-6 font-mono font-medium text-xs">
                                {(['ctrl', 'shift', 'alt', 'win'] as const).map((modKey) => {
                                  const currentMods = activeAssignment.keyboardModifiers || {
                                    ctrl: false,
                                    shift: false,
                                    alt: false,
                                    win: false,
                                  };
                                  const isModActive = currentMods[modKey];
                                  return (
                                    <button
                                      key={modKey}
                                      type="button"
                                      onClick={() =>
                                        applyMainAssignment(effectiveTarget, {
                                          ...activeAssignment,
                                          keyboardModifiers: {
                                            ...currentMods,
                                            [modKey]: !isModActive,
                                          },
                                        })
                                      }
                                      className={`py-1.5 px-3 border transition-colors cursor-pointer uppercase ${
                                        isModActive
                                          ? 'border-[#FF5500] text-[#FF5500] bg-[#FF5500]/10'
                                          : 'border-white/15 text-[#A1A1AA] hover:text-[#F4F4F6]'
                                      }`}
                                    >
                                      {modKey}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <label className="block text-xs text-[#A1A1AA]">
                                {t.buttons.assignedKeyLabel}
                              </label>
                              <div className="relative inline-grid items-center">
                                <span
                                  aria-hidden="true"
                                  className="col-start-1 row-start-1 invisible whitespace-pre py-1.5 px-1 font-mono font-medium text-base pointer-events-none select-none"
                                >
                                  {activeAssignment.keyboardKey || 'E'}
                                </span>
                                <input
                                  type="text"
                                  size={1}
                                  maxLength={12}
                                  value={activeAssignment.keyboardKey || 'E'}
                                  onChange={(e) =>
                                    applyMainAssignment(effectiveTarget, {
                                      ...activeAssignment,
                                      keyboardKey: e.target.value.toUpperCase() || 'E',
                                    })
                                  }
                                  className="col-start-1 row-start-1 w-full min-w-[2.5ch] bg-transparent border-b border-white/25 focus:border-[#FF5500] py-1.5 px-1 text-center font-mono font-medium text-base text-[#F4F4F6] focus:outline-none transition-colors"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {activeAssignment.category === 'Media' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 divide-y divide-white/[0.08]">
                            {MEDIA_FUNC_VALUES.map((medVal) => {
                              const selected =
                                (activeAssignment.mediaFunc || 'PlayPause') === medVal;
                              return (
                                <button
                                  key={medVal}
                                  type="button"
                                  onClick={() =>
                                    applyMainAssignment(effectiveTarget, {
                                      ...activeAssignment,
                                      mediaFunc: medVal,
                                    })
                                  }
                                  className={`py-3.5 flex items-center justify-between text-xs font-medium cursor-pointer transition-colors ${
                                    selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                                  }`}
                                >
                                  <span>{t.buttons.mediaFuncs[medVal]}</span>
                                  <span
                                    className={`w-14 text-right ${selected ? 'opacity-100' : 'opacity-0'}`}
                                  >
                                    {t.common.selected}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {activeAssignment.category === 'ShortCut' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 divide-y divide-white/[0.08]">
                            {SHORTCUT_FUNC_VALUES.map((scVal) => {
                              const selected =
                                (activeAssignment.shortCutFunc || 'Calculator') === scVal;
                              return (
                                <button
                                  key={scVal}
                                  type="button"
                                  onClick={() =>
                                    applyMainAssignment(effectiveTarget, {
                                      ...activeAssignment,
                                      shortCutFunc: scVal,
                                    })
                                  }
                                  className={`py-3.5 flex items-center justify-between text-xs font-medium cursor-pointer transition-colors ${
                                    selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                                  }`}
                                >
                                  <span>{t.buttons.shortcutFuncs[scVal]}</span>
                                  <span
                                    className={`w-14 text-right ${selected ? 'opacity-100' : 'opacity-0'}`}
                                  >
                                    {t.common.selected}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {activeAssignment.category === 'DPI' && (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 divide-y divide-white/[0.08]">
                              {DPI_OP_VALUES.map((opVal) => {
                                const selected = (activeAssignment.dpiOp || 'DPILoop') === opVal;
                                return (
                                  <button
                                    key={opVal}
                                    type="button"
                                    onClick={() =>
                                      applyMainAssignment(effectiveTarget, {
                                        ...activeAssignment,
                                        dpiOp: opVal,
                                      })
                                    }
                                    className={`py-3.5 flex items-center justify-between text-xs font-medium cursor-pointer transition-colors ${
                                      selected ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                                    }`}
                                  >
                                    <span>{t.buttons.dpiOps[opVal]}</span>
                                    <span
                                      className={`w-14 text-right ${selected ? 'opacity-100' : 'opacity-0'}`}
                                    >
                                      {t.common.selected}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* DPIロック選択時のみ目標DPIスライダーが滑らかに展開 */}
                            <AnimatePresence initial={false}>
                              {activeAssignment.dpiOp === 'DPILock' && (
                                <motion.div
                                  key="dpi-lock-slider"
                                  initial={{ opacity: 0, height: 0, y: -6 }}
                                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                                  exit={{ opacity: 0, height: 0, y: -6 }}
                                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                                  className="overflow-hidden"
                                >
                                  <div className="space-y-3 pt-3">
                                    <div className="flex justify-between text-xs tabular-nums">
                                      <span className="text-[#A1A1AA]">
                                        {t.buttons.dpiLockValueLabel(maxDpi)}
                                      </span>
                                        <span className="inline-block min-w-[92px] text-right font-semibold text-[#FF5500]">
                                          {Math.min(
                                            maxDpi,
                                            Math.max(minDpi, activeAssignment.dpiLockValue ?? 400)
                                          )}{' '}
                                          DPI
                                        </span>
                                      </div>
                                      <input
                                        type="range"
                                        min={minDpi}
                                        max={maxDpi}
                                        step={dpiStep}
                                        value={Math.min(
                                          maxDpi,
                                          Math.max(minDpi, activeAssignment.dpiLockValue ?? 400)
                                        )}
                                        onChange={(e) =>
                                          applyMainAssignment(effectiveTarget, {
                                            ...activeAssignment,
                                            dpiLockValue: clampDpi(Number(e.target.value)),
                                          })
                                        }
                                        className="industrial-slider w-full"
                                      />
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        )}

                        {activeAssignment.category === 'Macro' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-2">
                            <div className="space-y-2">
                              <label className="block text-xs text-[#8E8E96]">
                                {t.buttons.macroSlotSelectLabel}
                              </label>
                              <select
                                aria-label={t.buttons.macroSlotSelectAria}
                                value={activeAssignment.macroSlotId ?? 1}
                                onChange={(e) =>
                                  applyMainAssignment(effectiveTarget, {
                                    ...activeAssignment,
                                    macroSlotId: Number(e.target.value),
                                  })
                                }
                                className="w-fit max-w-full bg-[#111113] border-b border-white/25 py-2 pr-2 font-medium tabular-nums text-xs text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                              >
                                {macros.map((m) => (
                                  <option key={m.slotId} value={m.slotId}>
                                    {t.buttons.macroSlotOption(
                                      String(m.slotId).padStart(2, '0'),
                                      m.name,
                                      m.created,
                                      m.events.length
                                    )}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-3">
                              <div className="text-xs text-[#8E8E96]">
                                {t.buttons.macroExecModeLabel}
                              </div>
                              <div className="flex items-center gap-5 text-xs">
                                {(['Count', 'Hold', 'Toggle'] as MacroExecMode[]).map((mode) => {
                                  const selected =
                                    (activeAssignment.macroExecMode || 'Count') === mode;
                                  return (
                                    <button
                                      key={mode}
                                      type="button"
                                      onClick={() =>
                                        applyMainAssignment(effectiveTarget, {
                                          ...activeAssignment,
                                          macroExecMode: mode,
                                        })
                                      }
                                      className={`relative py-1 font-medium cursor-pointer transition-colors ${
                                        selected
                                          ? 'text-[#FF5500]'
                                          : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                                      }`}
                                    >
                                      {t.buttons.macroExecModes[mode]}
                                      {selected && (
                                        <motion.span
                                          layoutId="macro-exec-mode-indicator"
                                          transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                                          className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#FF5500] pointer-events-none"
                                        />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                              <AnimatePresence initial={false}>
                                {(activeAssignment.macroExecMode || 'Count') === 'Count' && (
                                  <motion.div
                                    key="macro-repeat-count"
                                    initial={{ opacity: 0, height: 0, y: -4 }}
                                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                                    exit={{ opacity: 0, height: 0, y: -4 }}
                                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                                    className="overflow-hidden"
                                  >
                                    <div className="flex items-center gap-4 pt-2">
                                      <span className="text-xs text-[#8E8E96]">
                                        {t.buttons.macroRepeatLabel}
                                      </span>
                                      <input
                                        type="number"
                                        min={1}
                                        max={99}
                                        value={activeAssignment.macroRepeatCount ?? 1}
                                        onChange={(e) =>
                                          applyMainAssignment(effectiveTarget, {
                                            ...activeAssignment,
                                            macroRepeatCount: Math.min(
                                              99,
                                              Math.max(1, Number(e.target.value) || 1)
                                            ),
                                          })
                                        }
                                        className="w-16 bg-transparent border-b border-white/25 font-semibold tabular-nums text-sm text-right text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                                      />
                                      <span className="text-xs font-medium text-[#A1A1AA]">
                                        {t.common.times}
                                      </span>
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        )}

                        {activeAssignment.category === 'Disable' && (
                          <div className="py-4 text-xs text-[#8E8E96]">
                            {t.buttons.disabledNotice}
                          </div>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </motion.div>
                )
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
};
