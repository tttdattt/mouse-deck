import React from 'react';

export interface TopDownMouseSilhouetteProps {
  online?: boolean;
  size?: 'hero' | 'normal' | 'compact' | 'thumb';
  tintHex?: string;
  className?: string;
}

/**
 * Clean, neutral top-down gaming mouse SVG silhouette (~1:1.72 realistic proportions)
 * used as a graceful fallback whenever official photography is unavailable.
 */
export const TopDownMouseSilhouette: React.FC<TopDownMouseSilhouetteProps> = ({
  online = true,
  size = 'normal',
  tintHex,
  className = '',
}) => {
  const sizeClass =
    size === 'hero'
      ? 'h-48 sm:h-56'
      : size === 'compact'
        ? 'h-28 sm:h-32'
        : size === 'thumb'
          ? 'h-20'
          : 'h-36 sm:h-44';

  const shellStroke = tintHex
    ? tintHex
    : online
      ? 'rgba(244, 244, 246, 0.28)'
      : 'rgba(244, 244, 246, 0.14)';

  const accentStroke = tintHex
    ? tintHex
    : online
      ? '#FF5500'
      : 'rgba(244, 244, 246, 0.24)';

  return (
    <svg
      viewBox="0 0 140 190"
      fill="none"
      aria-hidden="true"
      className={`${sizeClass} w-auto select-none transition-transform duration-300 ease-out group-hover:-translate-y-1 ${className}`}
    >
      {/* Subtle ambient footprint */}
      <ellipse
        cx="70"
        cy="98"
        rx="50"
        ry="78"
        fill={
          tintHex
            ? 'rgba(255, 255, 255, 0.03)'
            : online
              ? 'rgba(255, 85, 0, 0.045)'
              : 'rgba(255, 255, 255, 0.018)'
        }
      />

      {/* Sculpted neutral mouse shell */}
      <path
        d="M70 15C45 15 27 30 25 57C24 75 28 91 27 110C25 144 40 175 70 175C100 175 115 144 113 110C112 91 116 75 115 57C113 30 95 15 70 15Z"
        fill="#1D1D22"
        stroke={shellStroke}
        strokeOpacity={tintHex ? 0.65 : 1}
        strokeWidth="1.6"
      />

      {/* Subtle inner contour highlight */}
      <path
        d="M70 21C49 21 34 34 32 58C31 74 34 90 33 109C32 139 45 168 70 168C95 168 108 139 107 109C106 90 109 74 108 58C106 34 91 21 70 21Z"
        fill={tintHex ? tintHex : 'none'}
        fillOpacity={tintHex ? 0.08 : 0}
        stroke="rgba(255, 255, 255, 0.06)"
        strokeWidth="1"
      />

      {/* Primary M1 / M2 split & deck seam */}
      <line
        x1="70"
        y1="16"
        x2="70"
        y2="74"
        stroke="rgba(244, 244, 246, 0.20)"
        strokeWidth="1.25"
      />
      <path
        d="M26 73C44 68 96 68 114 73"
        stroke="rgba(244, 244, 246, 0.14)"
        strokeWidth="1.2"
      />

      {/* Scroll wheel well & wheel */}
      <rect
        x="63"
        y="33"
        width="14"
        height="29"
        rx="6.5"
        fill="#111113"
        stroke="rgba(244, 244, 246, 0.16)"
        strokeWidth="1"
      />
      <rect
        x="65.5"
        y="36.5"
        width="9"
        height="22"
        rx="4.2"
        fill="#18181B"
        stroke={accentStroke}
        strokeWidth="1.35"
      />
      <line
        x1="70"
        y1="40.5"
        x2="70"
        y2="54.5"
        stroke={accentStroke}
        strokeWidth="1.1"
        strokeDasharray="2 2.2"
      />

      {/* Recessed left side thumb buttons */}
      <rect x="22.5" y="76" width="3" height="16" rx="1.4" fill="rgba(244, 244, 246, 0.34)" />
      <rect x="22.5" y="96" width="3" height="16" rx="1.4" fill="rgba(244, 244, 246, 0.34)" />

      {/* Rear hump contour & subtle LED emblem */}
      <path
        d="M49 131C58 136 82 136 91 131"
        stroke="rgba(244, 244, 246, 0.15)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="70" cy="147" r="2.6" fill={accentStroke} />
    </svg>
  );
};
