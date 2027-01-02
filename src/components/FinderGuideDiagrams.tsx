import React from 'react';
import { Check } from 'lucide-react';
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
 * Clean, geometric side-profile line-art option cards for Palm / Claw / Fingertip grip styles.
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
      className="grid grid-cols-3 gap-2 sm:gap-3 w-full"
    >
      {items.map((item) => {
        const active = selectedGrip === item.id;
        const mouseStroke = active ? 'rgba(244,244,246,0.82)' : 'rgba(161,161,170,0.58)';
        const handStroke = active ? '#F4F4F6' : '#B4B4BC';

        return (
          <button
            key={item.id}
            type="button"
            data-testid={`finder-opt-grip-${item.id}`}
            aria-pressed={active}
            onClick={() => onSelect?.(item.id)}
            className={`group relative min-w-0 flex flex-col items-center justify-between gap-2.5 sm:gap-3 px-2 sm:px-4 py-3.5 sm:py-5 transition-[background-color,transform] duration-150 active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FF5500] ${
              active
                ? 'bg-[#FF5500]/[0.14]'
                : 'bg-[#0E0E11] hover:bg-[#1A1A1F]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-2.5 right-2.5 sm:top-3 sm:right-3 w-4 h-4 flex items-center justify-center transition-colors ${
                active
                  ? 'bg-[#FF5500] text-[#0B0B0D]'
                  : 'bg-white/[0.06] group-hover:bg-white/[0.12]'
              }`}
            >
              {active && <Check className="w-3 h-3" strokeWidth={2.5} />}
            </span>

            <svg
              viewBox="0 0 132 68"
              fill="none"
              className="w-full max-w-[152px] h-[68px] sm:h-[78px] mt-1"
              aria-hidden="true"
            >
              {/* Desk surface */}
              <line
                x1="8"
                y1="58"
                x2="124"
                y2="58"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1"
              />

              {/* Mouse body silhouette (rear on left, click front on right) */}
              <path
                d="M 32 58 L 106 58 C 106 47 98 39 87 36 C 77 33 67 32 57 33 C 42 35 33 44 32 58 Z"
                fill="rgba(255,255,255,0.035)"
                stroke={mouseStroke}
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              {/* Subtle scroll wheel notch */}
              <path
                d="M 85 35.8 C 87.5 34.4 90.5 35.2 91.5 37.2"
                stroke={mouseStroke}
                strokeWidth="1.2"
                strokeLinecap="round"
              />

              {item.id === 'palm' && (
                <>
                  {/* Wide continuous orange contact zone from rear hump across top to front click */}
                  <path
                    d="M 35 48 C 40 38 49 34 59 33 C 71 32 82 34 94 39"
                    stroke="#FF5500"
                    strokeOpacity="0.28"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 35 48 C 40 38 49 34 59 33 C 71 32 82 34 94 39"
                    stroke="#FF5500"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  {/* Hand & finger resting flat along entire mouse top */}
                  <path
                    d="M 10 53 C 18 52 25 49 33 43 C 40 33 50 28 62 28 C 75 28 87 32 97 38"
                    stroke={handStroke}
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                  {/* Palm + mid + fingertip contact markers */}
                  <circle cx="40" cy="42" r="2.6" fill="#FF5500" />
                  <circle cx="64" cy="33" r="2.6" fill="#FF5500" />
                  <circle cx="91" cy="38" r="2.6" fill="#FF5500" />
                </>
              )}

              {item.id === 'claw' && (
                <>
                  {/* Contact zone 1: rear lower palm */}
                  <path
                    d="M 33 52 C 35 45 39 40 45 37"
                    stroke="#FF5500"
                    strokeOpacity="0.3"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 33 52 C 35 45 39 40 45 37"
                    stroke="#FF5500"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  {/* Contact zone 2: arched fingertip on click area */}
                  <circle cx="94" cy="40" r="5.2" fill="#FF5500" fillOpacity="0.26" />
                  <circle cx="94" cy="40" r="2.7" fill="#FF5500" />
                  <circle cx="38" cy="44" r="2.6" fill="#FF5500" />

                  {/* Hand silhouette: rear palm touches, knuckles arch high, finger drops steeply */}
                  <path
                    d="M 10 54 C 19 53 27 49 36 42 C 44 31 53 16 66 15 C 77 14 84 22 93 38"
                    stroke={handStroke}
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Clear hollow air-gap indicator under middle arch */}
                  <line
                    x1="64"
                    y1="20"
                    x2="64"
                    y2="29"
                    stroke="rgba(255,255,255,0.28)"
                    strokeWidth="1.1"
                    strokeDasharray="2 2"
                  />
                </>
              )}

              {item.id === 'fingertip' && (
                <>
                  {/* Hand silhouette: entire palm lifted clear away from rear & hump */}
                  <path
                    d="M 10 38 C 24 33 38 22 56 18 C 70 15 80 21 94 38"
                    stroke={handStroke}
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                  {/* Thumb / side finger reaching down to mouse flank */}
                  <path
                    d="M 48 25 C 55 32 61 40 67 47"
                    stroke={handStroke}
                    strokeOpacity="0.72"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  {/* Clear air-gap markers between lifted palm and rear hump */}
                  <line
                    x1="41"
                    y1="28"
                    x2="41"
                    y2="37"
                    stroke="rgba(255,255,255,0.28)"
                    strokeWidth="1.1"
                    strokeDasharray="2 2"
                  />
                  {/* Contact zone 1: fingertips on front click */}
                  <circle cx="95" cy="40" r="5.2" fill="#FF5500" fillOpacity="0.28" />
                  <circle cx="95" cy="40" r="2.7" fill="#FF5500" />
                  {/* Contact zone 2: side fingertip grip pad */}
                  <ellipse cx="67" cy="48" rx="5.5" ry="3.2" fill="#FF5500" fillOpacity="0.26" />
                  <circle cx="67" cy="48" r="2.4" fill="#FF5500" />
                </>
              )}
            </svg>

            <span
              className={`text-xs sm:text-sm font-medium text-center leading-snug sm:whitespace-nowrap transition-colors ${
                active
                  ? 'text-[#FF5500] font-semibold'
                  : 'text-[#F4F4F6] group-hover:text-white'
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
