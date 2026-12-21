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

  const svgDeviceLabel = (
    deviceSpec?.shortDisplayName ||
    deviceSpec?.displayName ||
    (telemetry ? spec.shortDisplayName || spec.displayName || telemetry.deviceName : '') ||
    'MOUSE DECK'
  )
    .trim()
    .toUpperCase();
  const svgLabelFontSize =
    svgDeviceLabel.length > 24
      ? '6.6'
      : svgDeviceLabel.length > 18
        ? '7.4'
        : svgDeviceLabel.length > 12
          ? '8.5'
          : '10';
  const svgLabelLetterSpacing =
    svgDeviceLabel.length > 24
      ? '0.5'
      : svgDeviceLabel.length > 18
        ? '1.0'
        : svgDeviceLabel.length > 12
          ? '1.8'
          : '3.2';
  const svgLabelMaxWidth = svgDeviceLabel.length > 18 ? 124 : undefined;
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
                <motion.svg
                  key="mouse-top-svg"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  viewBox="0 0 380 390"
                  className="w-full max-w-[370px] xl:max-w-[430px] h-auto select-none"
                  role="img"
                  aria-label={t.buttons.topSvgAria}
                >
                  {/*
                    LAMZU MAYA 実機上面アウトライン（添付シルエットから23点計測した精密 Catmull-Rom ベジェ曲線）：
                    - 中心 X = 190, 上端 Y = 40.0, 下端 Y = 346.2
                    - フロントの丸み → 中央のゆるやかなくびれ (X=113.5 / 266.5) → リア側のふくよかな膨らみ (Y=258.1 で X=109.8 / 270.2) と丸みのあるボトム
                  */}
                  <path
                    d="M 190.0 40.3
                       C 192.8 40.3, 196.8 40.3, 198.5 40.3
                       C 200.3 40.3, 198.0 39.8, 200.5 40.0
                       C 203.0 40.3, 209.8 41.0, 213.7 41.8
                       C 217.6 42.6, 220.2 43.7, 224.1 44.9
                       C 228.0 46.1, 232.6 47.5, 237.0 49.2
                       C 241.4 51.0, 246.8 52.8, 250.6 55.4
                       C 254.4 58.0, 257.4 61.0, 259.8 64.6
                       C 262.2 68.2, 263.6 71.8, 264.7 76.9
                       C 265.8 82.0, 266.1 88.1, 266.5 95.3
                       C 266.9 102.5, 267.2 111.2, 267.2 119.9
                       C 267.2 128.6, 266.6 138.3, 266.5 147.5
                       C 266.4 156.7, 266.5 166.0, 266.5 175.2
                       C 266.5 184.4, 266.1 193.6, 266.5 202.8
                       C 266.9 212.0, 268.4 221.3, 269.0 230.5
                       C 269.6 239.7, 270.5 249.4, 270.2 258.1
                       C 269.9 266.8, 268.8 275.5, 267.2 282.7
                       C 265.6 289.9, 263.3 295.5, 260.4 301.1
                       C 257.5 306.7, 253.9 311.9, 250.0 316.5
                       C 246.1 321.1, 241.6 325.2, 237.0 328.8
                       C 232.4 332.4, 227.1 335.6, 222.3 338.0
                       C 217.5 340.4, 213.6 342.1, 208.2 343.5
                       C 202.8 344.9, 196.1 346.2, 190.0 346.2
                       C 183.9 346.2, 177.2 344.9, 171.8 343.5
                       C 166.4 342.1, 162.5 340.4, 157.7 338.0
                       C 152.9 335.6, 147.6 332.4, 143.0 328.8
                       C 138.4 325.2, 133.9 321.1, 130.0 316.5
                       C 126.1 311.9, 122.5 306.7, 119.6 301.1
                       C 116.7 295.5, 114.4 289.9, 112.8 282.7
                       C 111.2 275.5, 110.1 266.8, 109.8 258.1
                       C 109.5 249.4, 110.4 239.7, 111.0 230.5
                       C 111.6 221.3, 113.1 212.0, 113.5 202.8
                       C 113.9 193.6, 113.5 184.4, 113.5 175.2
                       C 113.5 166.0, 113.6 156.7, 113.5 147.5
                       C 113.4 138.3, 112.8 128.6, 112.8 119.9
                       C 112.8 111.2, 113.1 102.5, 113.5 95.3
                       C 113.9 88.1, 114.2 82.0, 115.3 76.9
                       C 116.4 71.8, 117.8 68.2, 120.2 64.6
                       C 122.5 61.0, 125.6 58.0, 129.4 55.4
                       C 133.2 52.8, 138.6 51.0, 143.0 49.2
                       C 147.4 47.5, 152.0 46.1, 155.9 44.9
                       C 159.8 43.7, 162.4 42.6, 166.3 41.8
                       C 170.2 41.0, 177.0 40.3, 179.5 40.0
                       C 182.0 39.8, 179.8 40.3, 181.5 40.3
                       C 183.3 40.3, 188.6 40.3, 190.0 40.3
                       Z"
                    fill="#16161A"
                    stroke="rgba(255,255,255,0.44)"
                    strokeWidth="1.75"
                  />

                  {/* 上部サイドシェルの薄い外縁リムライン */}
                  <path
                    d="M 117.5 69 C 115.2 88, 115.0 122, 115.5 156"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                  />
                  <path
                    d="M 262.5 69 C 264.8 88, 265.0 122, 264.5 156"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                  />

                  {/* 左右クリックプレートと後部シェルのU字型分割ライン */}
                  <path
                    d="M 113.5 156.5 C 138 172, 164 179, 190 179 C 216 179, 242 172, 266.5 156.5"
                    fill="none"
                    stroke="rgba(255,255,255,0.28)"
                    strokeWidth="1.35"
                  />

                  {/* 左右クリック間の細くシャープなスリット ＆ ホイール開口部 */}
                  <path
                    d="M 188.5 40.3 L 188.5 66
                       M 191.5 40.3 L 191.5 66
                       M 178 75 C 178 69, 183 66, 190 66 C 197 66, 202 69, 202 75 L 202 121 C 202 127, 197 130, 190 130 C 183 130, 178 127, 178 121 Z"
                    fill="#111113"
                    stroke="rgba(255,255,255,0.26)"
                    strokeWidth="1.15"
                  />
                  {/* ホイール下からU字境界線の中央までのシャープな単一スリット線 */}
                  <line
                    x1="190"
                    y1="130"
                    x2="190"
                    y2="179"
                    stroke="rgba(255,255,255,0.32)"
                    strokeWidth="1.3"
                  />

                  {/* 01: 左クリック領域（新しい外枠パスに100%完全一致） */}
                  <g
                    onClick={() => handleSelectTargetButton('btnLeft')}
                    className="cursor-pointer"
                  >
                    <path
                      d="M 188.5 40.3
                         L 181.5 40.3
                         C 179.8 40.3, 182.0 39.8, 179.5 40.0
                         C 177.0 40.3, 170.2 41.0, 166.3 41.8
                         C 162.4 42.6, 159.8 43.7, 155.9 44.9
                         C 152.0 46.1, 147.4 47.5, 143.0 49.2
                         C 138.6 51.0, 133.2 52.8, 129.4 55.4
                         C 125.6 58.0, 122.5 61.0, 120.2 64.6
                         C 117.8 68.2, 116.4 71.8, 115.3 76.9
                         C 114.2 82.0, 113.9 88.1, 113.5 95.3
                         C 113.1 102.5, 112.8 111.2, 112.8 119.9
                         C 112.8 128.6, 113.4 138.3, 113.5 147.5
                         L 113.5 156.5
                         C 138 172, 164 178.8, 189 179
                         L 189 130
                         C 182.5 129.5, 178 126.5, 178 121
                         L 178 75
                         C 178 69.5, 182.5 66.5, 188.5 66
                         Z"
                      fill={effectiveTarget === 'btnLeft' ? 'rgba(255,85,0,0.16)' : 'transparent'}
                      stroke={effectiveTarget === 'btnLeft' ? '#FF5500' : 'transparent'}
                      strokeWidth="1.3"
                    />
                    <circle
                      cx="146"
                      cy="106"
                      r="4.5"
                      fill={effectiveTarget === 'btnLeft' ? '#FF5500' : '#111113'}
                      stroke={effectiveTarget === 'btnLeft' ? '#FF5500' : 'rgba(255,255,255,0.65)'}
                      strokeWidth="1.4"
                    />
                    <line
                      x1="141"
                      y1="106"
                      x2="82"
                      y2="106"
                      stroke={effectiveTarget === 'btnLeft' ? '#FF5500' : 'rgba(255,255,255,0.22)'}
                      strokeWidth="1"
                    />
                    <text
                      x="12"
                      y="110"
                      fill={effectiveTarget === 'btnLeft' ? '#FF5500' : '#A1A1AA'}
                      fontSize="11"
                    >
                      {t.buttons.svgLabels.btnLeft}
                    </text>
                  </g>

                  {/* 02: 右クリック領域（新しい外枠パスに100%完全一致） */}
                  <g
                    onClick={() => handleSelectTargetButton('btnRight')}
                    className="cursor-pointer"
                  >
                    <path
                      d="M 191.5 40.3
                         L 198.5 40.3
                         C 200.3 40.3, 198.0 39.8, 200.5 40.0
                         C 203.0 40.3, 209.8 41.0, 213.7 41.8
                         C 217.6 42.6, 220.2 43.7, 224.1 44.9
                         C 228.0 46.1, 232.6 47.5, 237.0 49.2
                         C 241.4 51.0, 246.8 52.8, 250.6 55.4
                         C 254.4 58.0, 257.4 61.0, 259.8 64.6
                         C 262.2 68.2, 263.6 71.8, 264.7 76.9
                         C 265.8 82.0, 266.1 88.1, 266.5 95.3
                         C 266.9 102.5, 267.2 111.2, 267.2 119.9
                         C 267.2 128.6, 266.6 138.3, 266.5 147.5
                         L 266.5 156.5
                         C 242 172, 216 178.8, 191 179
                         L 191 130
                         C 197.5 129.5, 202 126.5, 202 121
                         L 202 75
                         C 202 69.5, 197.5 66.5, 191.5 66
                         Z"
                      fill={effectiveTarget === 'btnRight' ? 'rgba(255,85,0,0.16)' : 'transparent'}
                      stroke={effectiveTarget === 'btnRight' ? '#FF5500' : 'transparent'}
                      strokeWidth="1.3"
                    />
                    <circle
                      cx="234"
                      cy="106"
                      r="4.5"
                      fill={effectiveTarget === 'btnRight' ? '#FF5500' : '#111113'}
                      stroke={effectiveTarget === 'btnRight' ? '#FF5500' : 'rgba(255,255,255,0.65)'}
                      strokeWidth="1.4"
                    />
                    <line
                      x1="239"
                      y1="106"
                      x2="294"
                      y2="106"
                      stroke={effectiveTarget === 'btnRight' ? '#FF5500' : 'rgba(255,255,255,0.22)'}
                      strokeWidth="1"
                    />
                    <text
                      x="300"
                      y="110"
                      fill={effectiveTarget === 'btnRight' ? '#FF5500' : '#A1A1AA'}
                      fontSize="11"
                    >
                      {t.buttons.svgLabels.btnRight}
                    </text>
                  </g>

                  {/* 03: スリムでコンパクトなスクロールホイール */}
                  <g
                    onClick={() => handleSelectTargetButton('btnMiddle')}
                    className="cursor-pointer"
                  >
                    <rect
                      x="180.5"
                      y="69"
                      width="19"
                      height="57"
                      rx="6.5"
                      fill={effectiveTarget === 'btnMiddle' ? 'rgba(255,85,0,0.24)' : '#202026'}
                      stroke={effectiveTarget === 'btnMiddle' ? '#FF5500' : 'rgba(255,255,255,0.72)'}
                      strokeWidth="1.35"
                    />
                    {/* 実機ラバーホイールの緩やかなトレッドパターン */}
                    <path d="M 183.5 79 Q 190 81, 196.5 79" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1" />
                    <path d="M 183.5 88 Q 190 90, 196.5 88" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1" />
                    <path d="M 183.5 97 Q 190 99, 196.5 97" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1" />
                    <path d="M 183.5 106 Q 190 108, 196.5 106" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1" />
                    <path d="M 183.5 115 Q 190 117, 196.5 115" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1" />
                    <line
                      x1="199.5"
                      y1="82"
                      x2="294"
                      y2="60"
                      stroke={effectiveTarget === 'btnMiddle' ? '#FF5500' : 'rgba(255,255,255,0.22)'}
                      strokeWidth="1"
                    />
                    <text
                      x="300"
                      y="64"
                      fill={effectiveTarget === 'btnMiddle' ? '#FF5500' : '#A1A1AA'}
                      fontSize="11"
                    >
                      {t.buttons.svgLabels.btnMiddle}
                    </text>
                  </g>

                  {/* 04: 進むボタン（添付シルエットの左サイド Y=131.5〜174.5 の突起に完全一致） */}
                  <g
                    onClick={() => handleSelectTargetButton('btnForward')}
                    className="cursor-pointer"
                  >
                    <path
                      d="M 113.1 131.5
                         L 110.2 132.8
                         C 109.4 134.5, 109.4 148, 109.8 161
                         C 110.0 168, 110.4 172, 111.3 173.4
                         L 113.5 174.5
                         Z"
                      fill={effectiveTarget === 'btnForward' ? '#FF5500' : '#A1A1AA'}
                      stroke={effectiveTarget === 'btnForward' ? '#FF5500' : 'rgba(255,255,255,0.6)'}
                      strokeWidth="1"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="109.5"
                      y1="153"
                      x2="82"
                      y2="168"
                      stroke={effectiveTarget === 'btnForward' ? '#FF5500' : 'rgba(255,255,255,0.22)'}
                      strokeWidth="1"
                    />
                    <text
                      x="12"
                      y="172"
                      fill={effectiveTarget === 'btnForward' ? '#FF5500' : '#A1A1AA'}
                      fontSize="11"
                    >
                      {t.buttons.svgLabels.btnForward}
                    </text>
                  </g>

                  {/* 05: 戻るボタン（添付シルエットの左サイド Y=179〜216.5 の突起に完全一致） */}
                  <g
                    onClick={() => handleSelectTargetButton('btnBack')}
                    className="cursor-pointer"
                  >
                    <path
                      d="M 113.5 179.0
                         L 111.2 180.5
                         C 110.7 183, 110.7 196, 111.0 207
                         C 111.2 212, 111.5 214.5, 112.1 215.6
                         L 113.1 216.8
                         Z"
                      fill={effectiveTarget === 'btnBack' ? '#FF5500' : '#A1A1AA'}
                      stroke={effectiveTarget === 'btnBack' ? '#FF5500' : 'rgba(255,255,255,0.6)'}
                      strokeWidth="1"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="110.8"
                      y1="198"
                      x2="82"
                      y2="212"
                      stroke={effectiveTarget === 'btnBack' ? '#FF5500' : 'rgba(255,255,255,0.22)'}
                      strokeWidth="1"
                    />
                    <text
                      x="12"
                      y="216"
                      fill={effectiveTarget === 'btnBack' ? '#FF5500' : '#A1A1AA'}
                      fontSize="11"
                    >
                      {t.buttons.svgLabels.btnBack}
                    </text>
                  </g>

                  <text
                    x="190"
                    y="302"
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.16)"
                    fontSize={svgLabelFontSize}
                    letterSpacing={svgLabelLetterSpacing}
                    textLength={svgLabelMaxWidth}
                    lengthAdjust={svgLabelMaxWidth ? 'spacingAndGlyphs' : undefined}
                    fontFamily="'Plus Jakarta Sans', 'Noto Sans JP', sans-serif"
                    fontWeight="600"
                    data-testid="buttons-svg-device-label"
                  >
                    {svgDeviceLabel}
                  </text>
                </motion.svg>
              ) : (
                <motion.svg
                  key="mouse-bottom-svg"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  viewBox="0 0 380 390"
                  className="w-full max-w-[370px] xl:max-w-[430px] h-auto select-none"
                  role="img"
                  aria-label={t.buttons.bottomSvgAria}
                >
                  {/* 底面ビュー：表面と完全一致する実機シルエット */}
                  <path
                    d="M 190.0 40.3
                       C 192.8 40.3, 196.8 40.3, 198.5 40.3
                       C 200.3 40.3, 198.0 39.8, 200.5 40.0
                       C 203.0 40.3, 209.8 41.0, 213.7 41.8
                       C 217.6 42.6, 220.2 43.7, 224.1 44.9
                       C 228.0 46.1, 232.6 47.5, 237.0 49.2
                       C 241.4 51.0, 246.8 52.8, 250.6 55.4
                       C 254.4 58.0, 257.4 61.0, 259.8 64.6
                       C 262.2 68.2, 263.6 71.8, 264.7 76.9
                       C 265.8 82.0, 266.1 88.1, 266.5 95.3
                       C 266.9 102.5, 267.2 111.2, 267.2 119.9
                       C 267.2 128.6, 266.6 138.3, 266.5 147.5
                       C 266.4 156.7, 266.5 166.0, 266.5 175.2
                       C 266.5 184.4, 266.1 193.6, 266.5 202.8
                       C 266.9 212.0, 268.4 221.3, 269.0 230.5
                       C 269.6 239.7, 270.5 249.4, 270.2 258.1
                       C 269.9 266.8, 268.8 275.5, 267.2 282.7
                       C 265.6 289.9, 263.3 295.5, 260.4 301.1
                       C 257.5 306.7, 253.9 311.9, 250.0 316.5
                       C 246.1 321.1, 241.6 325.2, 237.0 328.8
                       C 232.4 332.4, 227.1 335.6, 222.3 338.0
                       C 217.5 340.4, 213.6 342.1, 208.2 343.5
                       C 202.8 344.9, 196.1 346.2, 190.0 346.2
                       C 183.9 346.2, 177.2 344.9, 171.8 343.5
                       C 166.4 342.1, 162.5 340.4, 157.7 338.0
                       C 152.9 335.6, 147.6 332.4, 143.0 328.8
                       C 138.4 325.2, 133.9 321.1, 130.0 316.5
                       C 126.1 311.9, 122.5 306.7, 119.6 301.1
                       C 116.7 295.5, 114.4 289.9, 112.8 282.7
                       C 111.2 275.5, 110.1 266.8, 109.8 258.1
                       C 109.5 249.4, 110.4 239.7, 111.0 230.5
                       C 111.6 221.3, 113.1 212.0, 113.5 202.8
                       C 113.9 193.6, 113.5 184.4, 113.5 175.2
                       C 113.5 166.0, 113.6 156.7, 113.5 147.5
                       C 113.4 138.3, 112.8 128.6, 112.8 119.9
                       C 112.8 111.2, 113.1 102.5, 113.5 95.3
                       C 113.9 88.1, 114.2 82.0, 115.3 76.9
                       C 116.4 71.8, 117.8 68.2, 120.2 64.6
                       C 122.5 61.0, 125.6 58.0, 129.4 55.4
                       C 133.2 52.8, 138.6 51.0, 143.0 49.2
                       C 147.4 47.5, 152.0 46.1, 155.9 44.9
                       C 159.8 43.7, 162.4 42.6, 166.3 41.8
                       C 170.2 41.0, 177.0 40.3, 179.5 40.0
                       C 182.0 39.8, 179.8 40.3, 181.5 40.3
                       C 183.3 40.3, 188.6 40.3, 190.0 40.3
                       Z"
                    fill="#16161A"
                    stroke="rgba(255,255,255,0.44)"
                    strokeWidth="1.75"
                  />

                  {/* 上部 PTFE ソール */}
                  <path
                    d="M 126 68 C 144 48, 236 48, 254 68 C 257 76, 251 85, 237 85 L 143 85 C 129 85, 123 76, 126 68 Z"
                    fill="rgba(255,255,255,0.06)"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1.1"
                  />

                  {/* 下部 PTFE ソール */}
                  <path
                    d="M 131 294 L 249 294 C 250 314, 228 335, 190 335 C 152 335, 130 314, 131 294 Z"
                    fill="rgba(255,255,255,0.06)"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1.1"
                  />

                  {/* 中央センサーリング (PAW3950) */}
                  <rect
                    x="171"
                    y="168"
                    width="38"
                    height="50"
                    rx="19"
                    fill="#111113"
                    stroke="rgba(255,255,255,0.28)"
                    strokeWidth="1.2"
                  />
                  <rect
                    x="182"
                    y="181"
                    width="16"
                    height="24"
                    rx="3"
                    fill="none"
                    stroke="rgba(255,255,255,0.24)"
                    strokeWidth="1"
                  />

                  {/* 電源スイッチ */}
                  <rect
                    x="224"
                    y="181"
                    width="11"
                    height="24"
                    rx="3"
                    fill="#111113"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                  />

                  {/* 底面 DPI ボタン */}
                  <g
                    onClick={() => handleSelectTargetButton('btnDPI')}
                    className="cursor-pointer"
                  >
                    <circle
                      cx="190"
                      cy="132"
                      r="9.5"
                      fill={effectiveTarget === 'btnDPI' ? 'rgba(255,85,0,0.24)' : '#202026'}
                      stroke={effectiveTarget === 'btnDPI' ? '#FF5500' : 'rgba(255,255,255,0.7)'}
                      strokeWidth="1.6"
                    />
                    <circle
                      cx="190"
                      cy="132"
                      r="3.2"
                      fill={effectiveTarget === 'btnDPI' ? '#FF5500' : '#A1A1AA'}
                    />
                    <line
                      x1="200"
                      y1="132"
                      x2="285"
                      y2="132"
                      stroke="#FF5500"
                      strokeWidth="1.1"
                    />
                    <text
                      x="292"
                      y="136"
                      fill="#FF5500"
                      fontSize="11"
                    >
                      {t.buttons.svgLabels.btnDPI}
                    </text>
                  </g>
                </motion.svg>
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
