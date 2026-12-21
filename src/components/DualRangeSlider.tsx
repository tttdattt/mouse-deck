import React, { useCallback, useRef, useState } from 'react';

export interface DualRangeSliderProps {
  min: number;
  max: number;
  step?: number;
  value: [number, number];
  onChange: (next: [number, number]) => void;
  formatValue?: (val: number) => string;
  minAriaLabel: string;
  maxAriaLabel: string;
  testIdPrefix?: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function snapToStep(raw: number, min: number, max: number, step: number): number {
  if (max <= min) return min;
  const clamped = clamp(raw, min, max);
  // Allow exact boundary values even if (max - min) is not evenly divisible by step
  if (Math.abs(clamped - max) <= step * 0.35) return max;
  if (Math.abs(clamped - min) <= step * 0.35) return min;
  const snapped = min + Math.round((clamped - min) / step) * step;
  return clamp(snapped, min, max);
}

export const DualRangeSlider: React.FC<DualRangeSliderProps> = ({
  min,
  max,
  step = 1,
  value,
  onChange,
  formatValue = (v) => String(v),
  minAriaLabel,
  maxAriaLabel,
  testIdPrefix,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeThumb, setActiveThumb] = useState<'min' | 'max' | null>(null);
  const draggingRef = useRef<{
    thumb: 'min' | 'max';
    pointerId: number;
  } | null>(null);

  const isDisabled = !Number.isFinite(min) || !Number.isFinite(max) || max <= min;
  const safeMin = isDisabled ? min : clamp(value[0], min, max);
  const safeMax = isDisabled ? max : clamp(Math.max(safeMin, value[1]), min, max);

  const span = Math.max(1, max - min);
  const minPct = isDisabled ? 0 : ((safeMin - min) / span) * 100;
  const maxPct = isDisabled ? 100 : ((safeMax - min) / span) * 100;

  const clientXToValue = useCallback(
    (clientX: number): number => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return min;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      const raw = min + ratio * (max - min);
      return snapToStep(raw, min, max, step);
    },
    [min, max, step]
  );

  const updateThumb = useCallback(
    (thumb: 'min' | 'max', rawVal: number) => {
      if (isDisabled) return;
      if (thumb === 'min') {
        const nextMin = Math.min(rawVal, safeMax);
        if (nextMin !== safeMin) {
          onChange([nextMin, safeMax]);
        }
      } else {
        const nextMax = Math.max(rawVal, safeMin);
        if (nextMax !== safeMax) {
          onChange([safeMin, nextMax]);
        }
      }
    },
    [isDisabled, onChange, safeMin, safeMax]
  );

  const startDrag = useCallback(
    (thumb: 'min' | 'max', e: React.PointerEvent) => {
      if (isDisabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      draggingRef.current = { thumb, pointerId: e.pointerId };
      setActiveThumb(thumb);
      try {
        trackRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
      const nextVal = clientXToValue(e.clientX);
      updateThumb(thumb, nextVal);
    },
    [isDisabled, clientXToValue, updateThumb]
  );

  const handleTrackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDisabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const clickedVal = clientXToValue(e.clientX);
      const distMin = Math.abs(clickedVal - safeMin);
      const distMax = Math.abs(clickedVal - safeMax);

      let chosen: 'min' | 'max';
      if (safeMin === safeMax) {
        chosen = clickedVal >= safeMax ? 'max' : 'min';
      } else if (distMin <= distMax) {
        chosen = 'min';
      } else {
        chosen = 'max';
      }

      startDrag(chosen, e);
    },
    [isDisabled, clientXToValue, safeMin, safeMax, startDrag]
  );

  const handleTrackPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = draggingRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const nextVal = clientXToValue(e.clientX);
      updateThumb(drag.thumb, nextVal);
    },
    [clientXToValue, updateThumb]
  );

  const handleTrackPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    draggingRef.current = null;
    setActiveThumb(null);
    try {
      if (trackRef.current?.hasPointerCapture(e.pointerId)) {
        trackRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  }, []);

  const handleThumbKeyDown = useCallback(
    (thumb: 'min' | 'max', e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (isDisabled) return;
      const current = thumb === 'min' ? safeMin : safeMax;
      const bigStep = Math.max(step, Math.round((max - min) / 10 / step) * step || step);
      let next: number | null = null;

      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        next = snapToStep(current + step, min, max, step);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        next = snapToStep(current - step, min, max, step);
      } else if (e.key === 'PageUp') {
        next = snapToStep(current + bigStep, min, max, step);
      } else if (e.key === 'PageDown') {
        next = snapToStep(current - bigStep, min, max, step);
      } else if (e.key === 'Home') {
        next = thumb === 'min' ? min : safeMin;
      } else if (e.key === 'End') {
        next = thumb === 'max' ? max : safeMax;
      }

      if (next !== null) {
        e.preventDefault();
        updateThumb(thumb, next);
      }
    },
    [isDisabled, safeMin, safeMax, step, min, max, updateThumb]
  );

  // When both thumbs sit near the right edge, elevate min thumb so user can pull it left
  const minZIndex =
    activeThumb === 'min' ? 'z-30' : safeMin >= max - span * 0.15 ? 'z-20' : 'z-10';
  const maxZIndex = activeThumb === 'max' ? 'z-30' : 'z-10';

  return (
    <div
      data-testid={testIdPrefix ? `${testIdPrefix}-slider` : undefined}
      className="space-y-3 select-none"
    >
      {/* Numeric Readout */}
      <div className="flex items-center justify-between gap-2 font-semibold tabular-nums text-xs">
        <span
          data-testid={testIdPrefix ? `${testIdPrefix}-min-readout` : undefined}
          className="px-2 py-0.5 bg-[#111113] border border-white/[0.08] text-[#F4F4F6]"
        >
          {formatValue(safeMin)}
        </span>
        <span className="text-[#52525B]" aria-hidden="true">
          —
        </span>
        <span
          data-testid={testIdPrefix ? `${testIdPrefix}-max-readout` : undefined}
          className="px-2 py-0.5 bg-[#111113] border border-white/[0.08] text-[#F4F4F6]"
        >
          {formatValue(safeMax)}
        </span>
      </div>

      {/* Track + Two Thumbs */}
      <div
        ref={trackRef}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerUp}
        onPointerCancel={handleTrackPointerUp}
        className={`relative h-7 flex items-center touch-none ${
          isDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {/* Rail */}
        <div className="relative w-full h-[3px] bg-white/[0.12]">
          {/* Active Range Fill */}
          <div
            className="absolute top-0 bottom-0 bg-[#FF5500]"
            style={{
              left: `${minPct}%`,
              width: `${Math.max(0, maxPct - minPct)}%`,
            }}
          />
        </div>

        {/* Min Thumb */}
        <button
          type="button"
          role="slider"
          disabled={isDisabled}
          aria-label={minAriaLabel}
          aria-valuemin={min}
          aria-valuemax={safeMax}
          aria-valuenow={safeMin}
          aria-valuetext={formatValue(safeMin)}
          data-testid={testIdPrefix ? `${testIdPrefix}-thumb-min` : undefined}
          onPointerDown={(e) => startDrag('min', e)}
          onKeyDown={(e) => handleThumbKeyDown('min', e)}
          style={{ left: `${minPct}%` }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center ${minZIndex} cursor-grab active:cursor-grabbing focus-visible:outline-none group`}
        >
          <span
            className={`w-3.5 h-3.5 rounded-full border-2 border-[#FF5500] bg-[#111113] transition-transform duration-100 ${
              activeThumb === 'min'
                ? 'scale-115 bg-[#FF5500]'
                : 'group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-[#FF5500]/60'
            }`}
          />
        </button>

        {/* Max Thumb */}
        <button
          type="button"
          role="slider"
          disabled={isDisabled}
          aria-label={maxAriaLabel}
          aria-valuemin={safeMin}
          aria-valuemax={max}
          aria-valuenow={safeMax}
          aria-valuetext={formatValue(safeMax)}
          data-testid={testIdPrefix ? `${testIdPrefix}-thumb-max` : undefined}
          onPointerDown={(e) => startDrag('max', e)}
          onKeyDown={(e) => handleThumbKeyDown('max', e)}
          style={{ left: `${maxPct}%` }}
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center ${maxZIndex} cursor-grab active:cursor-grabbing focus-visible:outline-none group`}
        >
          <span
            className={`w-3.5 h-3.5 rounded-full border-2 border-[#FF5500] bg-[#111113] transition-transform duration-100 ${
              activeThumb === 'max'
                ? 'scale-115 bg-[#FF5500]'
                : 'group-hover:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-[#FF5500]/60'
            }`}
          />
        </button>
      </div>

      {/* Min / Max Boundary Labels */}
      <div className="flex items-center justify-between font-medium tabular-nums text-[11px] text-[#A1A1AA]">
        <span>{formatValue(min)}</span>
        <span>{formatValue(max)}</span>
      </div>
    </div>
  );
};
