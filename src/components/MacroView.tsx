import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CustomDelaySubMode,
  KeyActionState,
  MacroDelayMode,
  MacroEvent,
  MacroSlot,
} from '../types/mouse';
import { applyMacroDelayMode, moveMacroEvent } from '../services/mouseApi';
import { useI18n } from '../i18n';

interface MacroViewProps {
  macros: MacroSlot[];
  onUpdateMacro: (slotId: number, updater: (prev: MacroSlot) => MacroSlot) => void;
}

const DELAY_MODE_VALUES: MacroDelayMode[] = ['RecordDelay', 'CustomDelay'];
const CUSTOM_DELAY_SUB_MODE_VALUES: CustomDelaySubMode[] = ['Fixed', 'Minimum', 'Individual'];

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const MacroView: React.FC<MacroViewProps> = ({ macros, onUpdateMacro }) => {
  const { t } = useI18n();
  const [selectedSlotId, setSelectedSlotId] = useState<number>(1);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [draftEvents, setDraftEvents] = useState<MacroEvent[] | null>(null);
  const [confirmAction, setConfirmAction] = useState<'clearEvents' | 'deleteSlot' | null>(null);
  const lastEventTimeRef = useRef<number | null>(null);

  const draftEventsRef = useRef<MacroEvent[] | null>(null);
  const draftModifiedRef = useRef<boolean>(false);
  const recordingSlotIdRef = useRef<number | null>(null);
  const recordingMetaRef = useRef<{
    delayMode: MacroDelayMode;
    customSubMode: CustomDelaySubMode;
    customFixedDelayMs: number;
  }>({
    delayMode: 'RecordDelay',
    customSubMode: 'Fixed',
    customFixedDelayMs: 50,
  });
  const onUpdateMacroRef = useRef(onUpdateMacro);
  onUpdateMacroRef.current = onUpdateMacro;

  // 手動イベント挿入用ステート
  const [manualDelayMs, setManualDelayMs] = useState<number>(50);
  const [manualMouseKey, setManualMouseKey] = useState<string>('LeftClick');
  const [manualMouseAction, setManualMouseAction] = useState<KeyActionState>('Click');
  const [manualKbKey, setManualKbKey] = useState<string>('Space');
  const [manualKbAction, setManualKbAction] = useState<KeyActionState>('Down');

  const currentMacro = macros.find((m) => m.slotId === selectedSlotId) || macros[0];
  const displayedEvents =
    isRecording && draftEvents !== null ? draftEvents : currentMacro.events;

  const commitAndStopRecording = (shouldSave: boolean) => {
    const slotId = recordingSlotIdRef.current;
    const finalEvents = draftEventsRef.current;
    const wasModified = draftModifiedRef.current;

    recordingSlotIdRef.current = null;
    draftEventsRef.current = null;
    draftModifiedRef.current = false;
    lastEventTimeRef.current = null;
    setDraftEvents(null);
    setIsRecording(false);

    if (shouldSave && wasModified && slotId !== null && finalEvents !== null) {
      onUpdateMacroRef.current(slotId, (prev) => ({
        ...prev,
        created: true,
        events: finalEvents,
      }));
    }
  };

  const startRecording = () => {
    const baseEvents = [...currentMacro.events];
    recordingSlotIdRef.current = currentMacro.slotId;
    recordingMetaRef.current = {
      delayMode: currentMacro.delayMode,
      customSubMode: currentMacro.customSubMode,
      customFixedDelayMs: currentMacro.customFixedDelayMs,
    };
    draftEventsRef.current = baseEvents;
    draftModifiedRef.current = false;
    lastEventTimeRef.current = null;
    setDraftEvents(baseEvents);
    setIsRecording(true);
  };

  useEffect(() => {
    return () => {
      if (
        recordingSlotIdRef.current !== null &&
        draftModifiedRef.current &&
        draftEventsRef.current !== null
      ) {
        const slotId = recordingSlotIdRef.current;
        const finalEvents = draftEventsRef.current;
        recordingSlotIdRef.current = null;
        draftEventsRef.current = null;
        draftModifiedRef.current = false;
        onUpdateMacroRef.current(slotId, (prev) => ({
          ...prev,
          created: true,
          events: finalEvents,
        }));
      }
    };
  }, []);

  useEffect(() => {
    if (!confirmAction) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmAction(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [confirmAction]);

  useEffect(() => {
    if (!isRecording) {
      lastEventTimeRef.current = null;
      return;
    }

    const appendBufferedEvent = (
      keyName: string,
      action: 'Down' | 'Up',
      fallbackElapsed: number
    ) => {
      const now = performance.now();
      const elapsed = lastEventTimeRef.current
        ? Math.max(5, Math.round(now - lastEventTimeRef.current))
        : fallbackElapsed;
      lastEventTimeRef.current = now;

      const meta = recordingMetaRef.current;
      const isMinMode = meta.delayMode === 'CustomDelay' && meta.customSubMode === 'Minimum';
      const isFixedMode = meta.delayMode === 'CustomDelay' && meta.customSubMode === 'Fixed';
      const baseEvents = draftEventsRef.current ?? [];
      const nextEvents = [...baseEvents];

      if (elapsed > 0 && !isMinMode) {
        nextEvents.push({
          id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-d`,
          type: 'Delay',
          delayMs: isFixedMode ? meta.customFixedDelayMs || 50 : elapsed,
        });
      }
      nextEvents.push({
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-k`,
        type: 'KeyboardKey',
        keyOrButton: keyName,
        action,
      });

      draftEventsRef.current = nextEvents;
      draftModifiedRef.current = true;
      setDraftEvents(nextEvents);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      e.preventDefault();
      const keyName = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      appendBufferedEvent(keyName, 'Down', 0);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      const keyName = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
      appendBufferedEvent(keyName, 'Up', 15);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isRecording]);

  const handleCreateOrResetSlot = (slotId: number) => {
    commitAndStopRecording(false);
    onUpdateMacro(slotId, (prev) => ({
      ...prev,
      created: true,
      name: prev.created ? prev.name : t.macro.defaultMacroName(slotId),
      events: prev.created ? prev.events : [],
    }));
  };

  const handleConfirmClearAllEvents = () => {
    commitAndStopRecording(false);
    onUpdateMacro(currentMacro.slotId, (prev) => ({
      ...prev,
      events: [],
    }));
    setConfirmAction(null);
  };

  const handleConfirmDeleteSlot = () => {
    commitAndStopRecording(false);
    onUpdateMacro(currentMacro.slotId, (prev) => ({
      ...prev,
      created: false,
      name: t.macro.defaultMacroName(currentMacro.slotId),
      events: [],
    }));
    setConfirmAction(null);
  };

  const handleChangeDelayMode = (mode: MacroDelayMode) => {
    onUpdateMacro(selectedSlotId, (prev) => {
      const subMode = prev.customSubMode || 'Fixed';
      const fixedMs = prev.customFixedDelayMs || 50;
      return {
        ...prev,
        delayMode: mode,
        customSubMode: subMode,
        customFixedDelayMs: fixedMs,
        events: applyMacroDelayMode(prev.events, mode, subMode, fixedMs),
      };
    });
  };

  const handleChangeCustomSubMode = (subMode: CustomDelaySubMode) => {
    onUpdateMacro(selectedSlotId, (prev) => {
      const fixedMs = prev.customFixedDelayMs || 50;
      return {
        ...prev,
        delayMode: 'CustomDelay',
        customSubMode: subMode,
        customFixedDelayMs: fixedMs,
        events: applyMacroDelayMode(prev.events, 'CustomDelay', subMode, fixedMs),
      };
    });
  };

  const handleChangeCustomFixedDelayMs = (rawMs: number) => {
    const clamped = Math.min(10000, Math.max(1, Math.round(rawMs || 1)));
    onUpdateMacro(selectedSlotId, (prev) => ({
      ...prev,
      delayMode: 'CustomDelay',
      customSubMode: 'Fixed',
      customFixedDelayMs: clamped,
      events: applyMacroDelayMode(prev.events, 'CustomDelay', 'Fixed', clamped),
    }));
  };

  const handleInsertManualEvent = (event: MacroEvent) => {
    onUpdateMacro(selectedSlotId, (prev) => ({
      ...prev,
      created: true,
      events: [...prev.events, event],
    }));
  };

  const handleMoveEvent = (index: number, direction: 'up' | 'down') => {
    onUpdateMacro(selectedSlotId, (prev) => ({
      ...prev,
      events: moveMacroEvent(prev.events, index, direction),
    }));
  };

  const handleRemoveEvent = (id: string) => {
    onUpdateMacro(selectedSlotId, (prev) => ({
      ...prev,
      events: prev.events.filter((e) => e.id !== id),
    }));
  };

  const handleEditDelayValue = (id: string, ms: number) => {
    const clamped = Math.min(10000, Math.max(1, Math.round(ms)));
    onUpdateMacro(selectedSlotId, (prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, delayMs: clamped } : e)),
    }));
  };

  return (
    <section className="min-h-[calc(100vh-110px)] py-10 xl:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-10 lg:gap-y-0 items-start">
        {/* 左カラム：最大30スロット管理（スクロールバー完全非表示） */}
        <div className="lg:col-span-4 xl:col-span-3 lg:pr-8 xl:pr-10 space-y-4">
          <div className="flex items-baseline justify-between border-b border-white/[0.08] pb-3">
            <span className="text-xs font-medium text-[#A1A1AA]">{t.macro.slotListHeader}</span>
            <span className="inline-block min-w-[84px] text-right text-xs font-semibold tabular-nums text-[#FF5500]">
              {t.macro.registeredCount(macros.filter((m) => m.created).length)}
            </span>
          </div>

          <div className="max-h-[540px] lg:max-h-[calc(100vh-220px)] overflow-y-auto subtle-scrollbar pr-1 divide-y divide-white/[0.06]">
            {macros.map((slot) => {
              const isSelected = slot.slotId === selectedSlotId;
              return (
                <button
                  key={slot.slotId}
                  type="button"
                  onClick={() => {
                    if (isRecording) {
                      commitAndStopRecording(true);
                    }
                    setSelectedSlotId(slot.slotId);
                  }}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left group cursor-pointer focus-visible:outline-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-1.5 h-3.5 shrink-0 transition-colors duration-150 ${
                        isSelected ? 'bg-[#FF5500]' : 'bg-white/10 group-hover:bg-white/30'
                      }`}
                    />
                    <span className="tabular-nums text-xs font-medium text-[#A1A1AA] shrink-0">
                      #{String(slot.slotId).padStart(2, '0')}
                    </span>
                    <span
                      className={`text-xs font-medium truncate transition-colors ${
                        isSelected
                          ? 'text-[#F4F4F6]'
                          : slot.created
                            ? 'text-[#F4F4F6]/85'
                            : 'text-[#8E8E96]/60'
                      }`}
                    >
                      {slot.name}
                    </span>
                  </div>

                  <span className="inline-block min-w-[44px] text-right tabular-nums text-[11px] font-medium text-[#A1A1AA] shrink-0">
                    {slot.slotId === currentMacro.slotId && isRecording && draftEvents !== null
                      ? t.macro.stepsShort(draftEvents.length)
                      : slot.created
                        ? t.macro.stepsShort(slot.events.length)
                        : t.macro.emptySlot}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 右カラム：選択中スロットのマクロ編集 */}
        <div className="lg:col-span-8 xl:col-span-9 lg:border-l lg:border-white/[0.08] lg:pl-10 xl:pl-14 space-y-11">
          {/* スロットヘッダー：名前変更（下線が文字の長さにぴったり追従）・作成・録画・削除 */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div className="space-y-2">
              <div className="text-xs font-medium tabular-nums text-[#A1A1AA]">
                {t.macro.slotMeta(String(currentMacro.slotId).padStart(2, '0'), currentMacro.created)}
              </div>
              <div className="relative inline-grid items-center max-w-full">
                {/* 文字幅計測用の非表示ミラー要素（入力文字の長さに下線幅を一致させる） */}
                <span
                  aria-hidden="true"
                  className="col-start-1 row-start-1 invisible whitespace-pre py-1.5 pr-1 text-2xl font-semibold pointer-events-none select-none"
                >
                  {currentMacro.name || t.macro.defaultMacroName(currentMacro.slotId)}
                </span>
                <input
                  type="text"
                  aria-label={t.macro.macroNameAria}
                  size={1}
                  maxLength={28}
                  value={currentMacro.name}
                  onChange={(e) =>
                    onUpdateMacro(currentMacro.slotId, (prev) => ({
                      ...prev,
                      created: true,
                      name: e.target.value,
                    }))
                  }
                  placeholder={t.macro.defaultMacroName(currentMacro.slotId)}
                  className="col-start-1 row-start-1 w-full min-w-[4ch] bg-transparent border-b border-white/25 focus:border-[#FF5500] py-1.5 pr-1 text-2xl font-semibold text-[#F4F4F6] focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center gap-6 text-xs shrink-0">
              {!currentMacro.created ? (
                <button
                  type="button"
                  onClick={() => handleCreateOrResetSlot(currentMacro.slotId)}
                  className="py-2 px-4 bg-[#FF5500] text-[#111113] font-medium hover:bg-[#FF6B22] transition-colors cursor-pointer"
                >
                  {t.macro.createNew}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (isRecording) {
                        commitAndStopRecording(true);
                      } else {
                        startRecording();
                      }
                    }}
                    className={`w-[112px] py-2 text-center border font-medium transition-colors cursor-pointer ${
                      isRecording
                        ? 'border-[#FF5500] bg-[#FF5500] text-[#111113]'
                        : 'border-white/25 text-[#F4F4F6] hover:border-[#FF5500]'
                    }`}
                  >
                    {isRecording ? t.macro.stopRecord : t.macro.startRecord}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isRecording) {
                        commitAndStopRecording(true);
                      }
                      setConfirmAction('clearEvents');
                    }}
                    className="py-2 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                  >
                    {t.macro.clearAll}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isRecording) {
                        commitAndStopRecording(true);
                      }
                      setConfirmAction('deleteSlot');
                    }}
                    className="py-2 text-[#8E8E96] hover:text-[#FF5500] transition-colors cursor-pointer"
                  >
                    {t.macro.deleteSlot}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* ディレイモード切替：文字幅に合わせたタブレール＋連続展開サブ設定 */}
          <div className="space-y-3">
            <div className="text-xs font-medium text-[#A1A1AA]">{t.macro.delayModeTitle}</div>
            <div className="inline-flex items-center gap-8 border-b border-white/[0.08] text-xs">
              {DELAY_MODE_VALUES.map((dmVal) => {
                const active = currentMacro.delayMode === dmVal;
                return (
                  <button
                    key={dmVal}
                    type="button"
                    onClick={() => handleChangeDelayMode(dmVal)}
                    className={`relative py-2.5 font-medium transition-colors cursor-pointer ${
                      active ? 'text-[#FF5500]' : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {t.macro.delayModes[dmVal]}
                    {active && (
                      <motion.span
                        layoutId="macro-delay-mode-indicator"
                        transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                        className="absolute -bottom-[1px] left-0 right-0 h-[2px] bg-[#FF5500] pointer-events-none"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* 「カスタムディレイ」選択時のみ、その下から滑らかに展開してくるカスタム設定エリア */}
            <AnimatePresence initial={false}>
              {currentMacro.delayMode === 'CustomDelay' && (
                <motion.div
                  key="custom-delay-subpanel"
                  initial={{ opacity: 0, height: 0, y: -8 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pt-4 space-y-5">
                    <div className="flex flex-wrap items-center gap-8">
                      {CUSTOM_DELAY_SUB_MODE_VALUES.map((subVal) => {
                        const isSubActive = (currentMacro.customSubMode || 'Fixed') === subVal;
                        return (
                          <button
                            key={subVal}
                            type="button"
                            onClick={() => handleChangeCustomSubMode(subVal)}
                            className={`pt-2.5 pb-1 text-left font-medium relative transition-colors cursor-pointer ${
                              isSubActive
                                ? 'text-[#FF5500]'
                                : 'text-[#8E8E96] hover:text-[#F4F4F6]'
                            }`}
                          >
                            <span
                              className={`block w-6 h-[1.5px] mb-2 transition-colors ${
                                isSubActive ? 'bg-[#FF5500]' : 'bg-white/15'
                              }`}
                            />
                            <span className="text-xs">{t.macro.customSubModes[subVal]}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 「固定（任意ms）」選択時のみ、任意のms一括指定欄が滑らかに展開 */}
                    <AnimatePresence initial={false}>
                      {(currentMacro.customSubMode || 'Fixed') === 'Fixed' && (
                        <motion.div
                          key="custom-fixed-ms-input"
                          initial={{ opacity: 0, height: 0, y: -4 }}
                          animate={{ opacity: 1, height: 'auto', y: 0 }}
                          exit={{ opacity: 0, height: 0, y: -4 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="pt-1 flex flex-wrap items-center gap-4 text-xs">
                            <span className="text-[#A1A1AA]">{t.macro.fixedDelayLabel}</span>
                            <div className="flex items-center gap-2 tabular-nums">
                              <input
                                type="number"
                                min={1}
                                max={10000}
                                aria-label={t.macro.fixedDelayAria}
                                value={currentMacro.customFixedDelayMs ?? 50}
                                onChange={(e) =>
                                  handleChangeCustomFixedDelayMs(Number(e.target.value))
                                }
                                className="w-16 bg-transparent border-b border-[#FF5500] py-0.5 text-right text-base font-semibold text-[#F4F4F6] focus:outline-none"
                              />
                              <span className="text-[#A1A1AA] font-medium">ms</span>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 手動イベント挿入バー */}
          <div className="space-y-4">
            <div className="text-xs font-medium text-[#A1A1AA]">{t.macro.manualInsertTitle}</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {/* 1. 待機時間 (Delay) */}
              <div className="space-y-2.5">
                <div className="text-xs text-[#F4F4F6] font-medium">{t.macro.manualDelayLabel}</div>
                <div className="flex items-center gap-2.5 tabular-nums text-xs">
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    aria-label={t.macro.manualDelayAria}
                    value={manualDelayMs}
                    onChange={(e) => setManualDelayMs(Math.max(1, Number(e.target.value) || 10))}
                    className="w-14 bg-transparent border-b border-white/25 py-1 text-right font-semibold text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                  />
                  <span className="text-[#A1A1AA] font-medium">ms</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleInsertManualEvent({
                        id: `ev-${Date.now()}-md`,
                        type: 'Delay',
                        delayMs: manualDelayMs,
                      })
                    }
                    className="ml-3 text-[#FF5500] hover:underline active:scale-[0.97] transition-transform cursor-pointer"
                  >
                    {t.common.add}
                  </button>
                </div>
              </div>

              {/* 2. マウス操作 (MouseKey) */}
              <div className="space-y-2.5">
                <div className="text-xs text-[#F4F4F6] font-medium">{t.macro.manualMouseLabel}</div>
                <div className="flex items-center gap-2.5 text-xs">
                  <select
                    aria-label={t.macro.manualMouseBtnAria}
                    value={manualMouseKey}
                    onChange={(e) => setManualMouseKey(e.target.value)}
                    className="bg-[#111113] border-b border-white/25 py-1 text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                  >
                    <option value="LeftClick">{t.macro.mouseKeys.LeftClick}</option>
                    <option value="RightClick">{t.macro.mouseKeys.RightClick}</option>
                    <option value="MiddleClick">{t.macro.mouseKeys.MiddleClick}</option>
                    <option value="Forward">{t.macro.mouseKeys.Forward}</option>
                    <option value="Back">{t.macro.mouseKeys.Back}</option>
                  </select>
                  <select
                    aria-label={t.macro.manualMouseActionAria}
                    value={manualMouseAction}
                    onChange={(e) => setManualMouseAction(e.target.value as KeyActionState)}
                    className="bg-[#111113] border-b border-white/25 py-1 text-[#8E8E96] focus:border-[#FF5500] focus:outline-none"
                  >
                    <option value="Click">{t.macro.actionsShort.Click}</option>
                    <option value="Down">{t.macro.actionsShort.Down}</option>
                    <option value="Up">{t.macro.actionsShort.Up}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      handleInsertManualEvent({
                        id: `ev-${Date.now()}-mm`,
                        type: 'MouseKey',
                        keyOrButton: manualMouseKey,
                        action: manualMouseAction,
                      })
                    }
                    className="ml-2 font-medium text-[#FF5500] hover:underline active:scale-[0.97] transition-transform cursor-pointer whitespace-nowrap"
                  >
                    {t.common.add}
                  </button>
                </div>
              </div>

              {/* 3. キーボード入力 (KeyboardKey) */}
              <div className="space-y-2.5">
                <div className="text-xs text-[#F4F4F6] font-medium">{t.macro.manualKbLabel}</div>
                <div className="flex items-center gap-2.5 text-xs">
                  <div className="relative inline-grid items-center">
                    <span
                      aria-hidden="true"
                      className="col-start-1 row-start-1 invisible whitespace-pre py-1 px-0.5 font-mono font-medium pointer-events-none select-none"
                    >
                      {manualKbKey || 'Space'}
                    </span>
                    <input
                      type="text"
                      size={1}
                      maxLength={10}
                      aria-label={t.macro.manualKbKeyAria}
                      value={manualKbKey}
                      onChange={(e) => setManualKbKey(e.target.value || 'Space')}
                      className="col-start-1 row-start-1 w-full min-w-[2ch] bg-transparent border-b border-white/25 py-1 px-0.5 font-mono font-medium text-[#F4F4F6] focus:border-[#FF5500] focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label={t.macro.manualKbActionAria}
                    value={manualKbAction}
                    onChange={(e) => setManualKbAction(e.target.value as KeyActionState)}
                    className="bg-[#111113] border-b border-white/25 py-1 text-[#A1A1AA] focus:border-[#FF5500] focus:outline-none"
                  >
                    <option value="Down">{t.macro.actionsShort.Down}</option>
                    <option value="Up">{t.macro.actionsShort.Up}</option>
                    <option value="Click">{t.macro.actionsShort.Click}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      handleInsertManualEvent({
                        id: `ev-${Date.now()}-mk`,
                        type: 'KeyboardKey',
                        keyOrButton: manualKbKey,
                        action: manualKbAction,
                      })
                    }
                    className="ml-2 font-medium text-[#FF5500] hover:underline active:scale-[0.97] transition-transform cursor-pointer whitespace-nowrap"
                  >
                    {t.common.add}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 登録イベントシーケンス一覧 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-medium text-[#A1A1AA]">
              <span>{t.macro.eventListTitle(displayedEvents.length)}</span>
              {isRecording && <span className="text-[#FF5500] font-semibold">{t.macro.recordingNow}</span>}
            </div>

            {displayedEvents.length === 0 ? (
              <div className="py-10 border-t border-white/[0.08] text-left">
                <p className="text-xs text-[#8E8E96]">{t.macro.emptyEvents}</p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08] border-t border-white/[0.08]">
                <AnimatePresence initial={false}>
                  {displayedEvents.map((ev, index) => (
                    <motion.div
                      key={ev.id}
                      layout
                      initial={{ opacity: 0, height: 0, y: -4 }}
                      animate={{ opacity: 1, height: 'auto', y: 0 }}
                      exit={{ opacity: 0, height: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="py-3 flex items-center justify-between gap-4 text-xs">
                        <div className="flex items-center gap-5">
                          <span className="tabular-nums font-medium text-[#A1A1AA] w-6">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span
                            className={`w-24 ${
                              ev.type === 'Delay' ? 'text-[#A1A1AA]' : 'text-[#F4F4F6] font-medium'
                            }`}
                          >
                            {t.macro.eventType[ev.type]}
                          </span>

                          {ev.type === 'Delay' ? (
                            <div className="flex items-center gap-1.5 tabular-nums">
                              <input
                                type="number"
                                min={1}
                                max={10000}
                                aria-label={t.macro.stepDelayAria(index + 1)}
                                value={ev.delayMs ?? 50}
                                onChange={(e) =>
                                  handleEditDelayValue(ev.id, Number(e.target.value))
                                }
                                className="w-14 bg-transparent border-b border-white/20 focus:border-[#FF5500] py-0.5 text-right font-semibold text-[#FF5500] focus:outline-none"
                              />
                              <span className="text-[#A1A1AA] font-medium">ms</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-3">
                              <span
                                className={
                                  ev.type === 'KeyboardKey'
                                    ? 'font-mono font-medium text-[#F4F4F6]'
                                    : 'font-medium text-[#F4F4F6]'
                                }
                              >
                                {ev.type === 'MouseKey'
                                  ? t.macro.mouseKeys[ev.keyOrButton || 'LeftClick'] ||
                                    ev.keyOrButton
                                  : ev.keyOrButton}
                              </span>
                              <span className="text-[#8E8E96]">·</span>
                              <span className="text-[#A1A1AA]">
                                {ev.action ? t.macro.actions[ev.action] : ''}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-4 font-medium text-[#A1A1AA]">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveEvent(index, 'up')}
                            aria-label={t.macro.moveUpAria(index + 1)}
                            className="hover:text-[#F4F4F6] disabled:opacity-25 cursor-pointer"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={index === displayedEvents.length - 1}
                            onClick={() => handleMoveEvent(index, 'down')}
                            aria-label={t.macro.moveDownAria(index + 1)}
                            className="hover:text-[#F4F4F6] disabled:opacity-25 cursor-pointer"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveEvent(ev.id)}
                            aria-label={t.macro.removeStepAria(index + 1)}
                            className="hover:text-[#FF5500] cursor-pointer"
                          >
                            {t.common.delete}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 「すべて消去」／「スロット削除」確認モーダル */}
      <AnimatePresence>
        {confirmAction && (
          <motion.div
            key={confirmAction}
            role="dialog"
            aria-modal="true"
            aria-labelledby="macro-confirm-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            onClick={() => setConfirmAction(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#161619] border border-white/15 p-8 space-y-6"
            >
              {confirmAction === 'clearEvents' ? (
                <>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#FF5500]">
                      {t.macro.clearDialog.kicker}
                    </div>
                    <h3
                      id="macro-confirm-dialog-title"
                      className="text-lg font-semibold text-[#F4F4F6]"
                    >
                      {t.macro.clearDialog.title}
                    </h3>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      {t.macro.clearDialog.body(
                        String(currentMacro.slotId).padStart(2, '0'),
                        currentMacro.name,
                        currentMacro.events.length
                      )}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-6 pt-4 border-t border-white/[0.08] text-xs">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="py-2 px-3 font-medium text-[#A1A1AA] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClearAllEvents}
                      className="py-2 px-5 bg-[#FF5500] text-[#111113] font-semibold hover:bg-[#FF6B22] transition-colors cursor-pointer"
                    >
                      {t.macro.clearDialog.confirm}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#FF5500]">
                      {t.macro.deleteDialog.kicker}
                    </div>
                    <h3
                      id="macro-confirm-dialog-title"
                      className="text-lg font-semibold text-[#F4F4F6]"
                    >
                      {t.macro.deleteDialog.title}
                    </h3>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      {t.macro.deleteDialog.body(
                        String(currentMacro.slotId).padStart(2, '0'),
                        currentMacro.name
                      )}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-6 pt-4 border-t border-white/[0.08] text-xs">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="py-2 px-3 text-[#8E8E96] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDeleteSlot}
                      className="py-2 px-5 bg-[#FF5500] text-[#111113] font-semibold hover:bg-[#FF6B22] transition-colors cursor-pointer"
                    >
                      {t.macro.deleteDialog.confirm}
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
