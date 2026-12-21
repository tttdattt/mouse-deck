import React from 'react';
import { GripStyle } from '../utils/mouseFinderEngine';

interface GripGuideDiagramProps {
  selectedGrip: GripStyle;
  labels: {
    palm: string;
    claw: string;
    fingertip: string;
  };
  onSelect?: (grip: 'palm' | 'claw' | 'fingertip') => void;
}

/**
 * Clean, geometric side-profile line-art diagrams for Palm / Claw / Fingertip grip styles.
 * Zero overlapping text, minimal strokes, orange highlights strictly at hand-to-mouse contact points.
 */
export const GripGuideDiagram: React.FC<GripGuideDiagramProps> = ({
  selectedGrip,
  labels,
  onSelect,
}) => {
  const items: Array<{ id: 'palm' | 'claw' | 'fingertip'; label: string }> = [
    { id: 'palm', label: labels.palm },
    { id: 'claw', label: labels.claw },
    { id: 'fingertip', label: labels.fingertip },
  ];

  return (
    <div
      data-testid="finder-grip-guide-diagram"
      className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1"
    >
      {items.map((item) => {
        const active = selectedGrip === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect?.(item.id)}
            className={`group flex flex-col items-center gap-2 px-2.5 py-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
              active ? 'bg-[#FF5500]/[0.09]' : 'bg-[#0E0E11] hover:bg-white/[0.04]'
            }`}
          >
            <svg
              viewBox="0 0 120 56"
              fill="none"
              className="w-full max-w-[116px] h-[52px]"
              aria-hidden="true"
            >
              {/* Desk baseline */}
              <line
                x1="10"
                y1="48"
                x2="110"
                y2="48"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1"
              />
              {/* Symmetrical side-profile mouse silhouette */}
              <path
                d="M 24 48 L 96 48 C 96 36 82 26 60 26 C 40 26 26 35 24 48 Z"
                stroke={active ? 'rgba(244,244,246,0.72)' : 'rgba(161,161,170,0.48)'}
                strokeWidth="1.5"
                strokeLinejoin="round"
              />

              {item.id === 'palm' && (
                <>
                  <path
                    d="M 14 44 C 22 33 38 22 60 22 C 74 22 86 27 93 34"
                    stroke={active ? '#FF5500' : '#D4D4D8'}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <circle cx="38" cy="30" r="2.2" fill="#FF5500" />
                  <circle cx="60" cy="25" r="2.2" fill="#FF5500" />
                  <circle cx="84" cy="32" r="2.2" fill="#FF5500" />
                </>
              )}

              {item.id === 'claw' && (
                <>
                  <path
                    d="M 14 44 C 22 35 30 28 38 26 C 48 15 66 13 76 19 C 82 23 86 28 89 34"
                    stroke={active ? '#FF5500' : '#D4D4D8'}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="36" cy="30" r="2.3" fill="#FF5500" />
                  <circle cx="88" cy="35" r="2.3" fill="#FF5500" />
                </>
              )}

              {item.id === 'fingertip' && (
                <>
                  <path
                    d="M 14 34 C 28 24 46 15 66 16 C 76 17 84 25 89 34"
                    stroke={active ? '#FF5500' : '#D4D4D8'}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="36"
                    y1="25"
                    x2="36"
                    y2="31"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                  <circle cx="88" cy="35" r="2.4" fill="#FF5500" />
                </>
              )}
            </svg>

            <span
              className={`text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                active ? 'text-[#FF5500] font-semibold' : 'text-[#A1A1AA] group-hover:text-[#F4F4F6]'
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

interface HandMeasureDiagramProps {
  tipLabel: string;
  wristLabel: string;
  hintText: string;
  subHintText?: string;
}

/**
 * Clean architectural hand-length measurement guide:
 * Geometric palm & finger line-art + orange vertical measurement caliper,
 * with crisp HTML typography beside the SVG so text never overlaps or clips.
 */
export const HandMeasureDiagram: React.FC<HandMeasureDiagramProps> = ({
  tipLabel,
  wristLabel,
  hintText,
  subHintText,
}) => {
  return (
    <div
      data-testid="finder-hand-measure-diagram"
      className="flex items-center gap-4 sm:gap-5 px-4 py-3 bg-[#0E0E11]"
    >
      <svg
        viewBox="0 0 88 92"
        fill="none"
        className="w-[68px] h-[72px] shrink-0"
        aria-hidden="true"
      >
        {/* Minimal geometric open hand */}
        <path
          d="M 30 74 L 24 55 L 17 45 C 15.5 43 17.5 40 20 41.5 L 27 47 L 27 24 C 27 21.5 31 21.5 31 24 L 31 40 L 34 15 C 34 12.5 38.5 12.5 38.5 15 L 38.5 39 L 42 19 C 42 16.5 46 16.5 46 19 L 46 41 L 49.5 27 C 49.5 24.8 53 24.8 53 27 L 53 56 C 53 64 49 70 46 74"
          stroke="rgba(228,228,231,0.58)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* First wrist crease */}
        <line
          x1="27"
          y1="74"
          x2="49"
          y2="74"
          stroke="#FF5500"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Horizontal guide ticks connecting middle fingertip & wrist crease to caliper */}
        <line
          x1="41"
          y1="13.5"
          x2="66"
          y2="13.5"
          stroke="rgba(255,85,0,0.45)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1="51"
          y1="74"
          x2="66"
          y2="74"
          stroke="rgba(255,85,0,0.45)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {/* Vertical measurement arrow */}
        <line x1="70" y1="15" x2="70" y2="72.5" stroke="#FF5500" strokeWidth="1.5" />
        <path
          d="M 66.5 18.5 L 70 14 L 73.5 18.5"
          stroke="#FF5500"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 66.5 69 L 70 73.5 L 73.5 69"
          stroke="#FF5500"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="min-w-0 space-y-1.5">
        <p
          data-testid="finder-handsize-measure-hint"
          className="text-xs font-medium text-[#E4E4E7] leading-relaxed [word-break:auto-phrase]"
        >
          {hintText}
        </p>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#A1A1AA]">
          <span className="whitespace-nowrap text-[#D4D4D8]">{tipLabel}</span>
          <span className="text-[#FF5500]" aria-hidden="true">
            ↔
          </span>
          <span className="whitespace-nowrap text-[#D4D4D8]">{wristLabel}</span>
        </div>
        {subHintText && (
          <p className="text-[11px] text-[#8E8E96] leading-relaxed [word-break:auto-phrase]">
            {subHintText}
          </p>
        )}
      </div>
    </div>
  );
};

interface HandWidthDiagramProps {
  hintText: string;
  subHintText: string;
}

/**
 * Clean geometric hand-width measurement guide:
 * Shows palm width measured across the knuckle line (excluding the thumb)
 * with a horizontal orange caliper and clean HTML prose beside it.
 */
export const HandWidthDiagram: React.FC<HandWidthDiagramProps> = ({
  hintText,
  subHintText,
}) => {
  return (
    <div
      data-testid="finder-hand-width-diagram"
      className="flex items-center gap-4 sm:gap-5 px-4 py-3 bg-[#0E0E11]"
    >
      <svg
        viewBox="0 0 88 92"
        fill="none"
        className="w-[68px] h-[72px] shrink-0"
        aria-hidden="true"
      >
        {/* Minimal geometric open hand (thumb faded slightly to show it is excluded) */}
        <path
          d="M 30 74 L 25 56 L 17 45 C 15.5 43 17.5 40 20 41.5 L 27 47"
          stroke="rgba(161,161,170,0.34)"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Four fingers & main palm width zone */}
        <path
          d="M 27 47 L 27 24 C 27 21.5 31 21.5 31 24 L 31 40 L 34 15 C 34 12.5 38.5 12.5 38.5 15 L 38.5 39 L 42 19 C 42 16.5 46 16.5 46 19 L 46 41 L 49.5 27 C 49.5 24.8 53 24.8 53 27 L 53 56 C 53 64 49 70 46 74"
          stroke="rgba(228,228,231,0.62)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Vertical guide ticks marking index knuckle edge & pinky edge (excluding thumb) */}
        <line
          x1="27"
          y1="43"
          x2="27"
          y2="61"
          stroke="rgba(255,85,0,0.45)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1="53"
          y1="43"
          x2="53"
          y2="61"
          stroke="rgba(255,85,0,0.45)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {/* Horizontal width measurement arrow across the 4-finger knuckle line */}
        <line x1="28.5" y1="50" x2="51.5" y2="50" stroke="#FF5500" strokeWidth="1.6" />
        <path
          d="M 32 46.8 L 27.8 50 L 32 53.2"
          stroke="#FF5500"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 48 46.8 L 52.2 50 L 48 53.2"
          stroke="#FF5500"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium text-[#E4E4E7] leading-relaxed [word-break:auto-phrase]">
          {hintText}
        </p>
        <p className="text-[11px] text-[#8E8E96] leading-relaxed [word-break:auto-phrase]">
          {subHintText}
        </p>
      </div>
    </div>
  );
};
