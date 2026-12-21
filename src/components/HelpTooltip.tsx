import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

interface HelpTooltipProps {
  text: string;
  label?: string;
  className?: string;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
  arrowLeft: number;
}

const VIEWPORT_MARGIN = 12;
const TOOLTIP_GAP = 8;
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const HelpTooltip: React.FC<HelpTooltipProps> = ({ text, label, className = '' }) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipId = useId();

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tooltip = tooltipRef.current;
    if (!trigger || !tooltip) return;

    const triggerRect = trigger.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const tooltipWidth = tooltip.offsetWidth || tooltipRect.width;
    const tooltipHeight = tooltip.offsetHeight || tooltipRect.height;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const triggerCenterX = triggerRect.left + triggerRect.width / 2;

    // Prefer placing above the icon; flip below if insufficient vertical space above
    const fitsAbove = triggerRect.top >= tooltipHeight + TOOLTIP_GAP + VIEWPORT_MARGIN;
    const fitsBelow =
      vh - triggerRect.bottom >= tooltipHeight + TOOLTIP_GAP + VIEWPORT_MARGIN;
    const placement: 'top' | 'bottom' = fitsAbove || !fitsBelow ? 'top' : 'bottom';

    const rawTop =
      placement === 'top'
        ? triggerRect.top - tooltipHeight - TOOLTIP_GAP
        : triggerRect.bottom + TOOLTIP_GAP;
    const clampedTop = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vh - tooltipHeight - VIEWPORT_MARGIN, rawTop)
    );

    const rawLeft = triggerCenterX - tooltipWidth / 2;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vw - tooltipWidth - VIEWPORT_MARGIN, rawLeft)
    );

    const arrowLeft = Math.max(
      12,
      Math.min(tooltipWidth - 12, triggerCenterX - clampedLeft)
    );

    setCoords({
      top: clampedTop,
      left: clampedLeft,
      placement,
      arrowLeft,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, text, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleScrollOrResize = () => {
      updatePosition();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, updatePosition]);

  return (
    <span className={`inline-flex items-center align-middle ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label ? `${label} — Help` : 'Help'}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="w-4 h-4 rounded-full border border-white/20 text-[#8E8E96] hover:text-[#F4F4F6] hover:border-white/45 focus-visible:outline-none focus-visible:border-[#FF5500] focus-visible:text-[#FF5500] inline-flex items-center justify-center shrink-0 transition-colors duration-150 cursor-help select-none"
      >
        <svg
          width="9"
          height="9"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className="block"
        >
          <path
            d="M4.3 4.4C4.5 3.4 5.2 2.9 6.1 2.9C7.1 2.9 7.8 3.5 7.8 4.4C7.8 5.2 7.2 5.6 6.6 6.0C6.1 6.3 5.9 6.6 5.9 7.2V7.4"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <circle cx="5.95" cy="9.3" r="0.75" fill="currentColor" />
        </svg>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={tooltipRef}
                id={tooltipId}
                role="tooltip"
                initial={{
                  opacity: 0,
                  scale: 0.96,
                  y: coords?.placement === 'bottom' ? -4 : 4,
                }}
                animate={{
                  opacity: coords ? 1 : 0,
                  scale: 1,
                  y: 0,
                }}
                exit={{
                  opacity: 0,
                  scale: 0.96,
                  y: coords?.placement === 'bottom' ? -3 : 3,
                }}
                transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                style={{
                  position: 'fixed',
                  top: coords ? `${coords.top}px` : '-9999px',
                  left: coords ? `${coords.left}px` : '-9999px',
                  transformOrigin: coords
                    ? `${coords.arrowLeft}px ${coords.placement === 'top' ? '100%' : '0%'}`
                    : 'center',
                }}
                className="z-[60] pointer-events-none max-w-xs px-3 py-2.5 bg-[#18181C] border border-white/15 text-[#D4D4D8] text-xs leading-relaxed font-sans font-normal tracking-normal [word-break:auto-phrase] shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
              >
                {text}
                {coords && (
                  <span
                    aria-hidden="true"
                    style={{ left: `${coords.arrowLeft}px` }}
                    className={`absolute -translate-x-1/2 w-2 h-2 rotate-45 bg-[#18181C] border-white/15 ${
                      coords.placement === 'top'
                        ? '-bottom-[5px] border-r border-b'
                        : '-top-[5px] border-l border-t'
                    }`}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </span>
  );
};
