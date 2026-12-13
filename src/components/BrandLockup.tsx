import React, { useState } from 'react';

export interface BrandLockupProps {
  size?: 'sm' | 'md' | 'hero';
  className?: string;
}

const WORDMARK_SRC = '/brand/mouse-deck-wordmark.svg';
const ICON_SRC = '/brand/mouse-deck-icon.png';

/**
 * Unified MOUSE DECK brand lockup:
 * Bold "MOUSE DECK" wordmark on the left + app icon on the right.
 */
export const BrandLockup: React.FC<BrandLockupProps> = ({ size = 'md', className = '' }) => {
  const [wordmarkFailed, setWordmarkFailed] = useState(false);
  const [iconFailed, setIconFailed] = useState(false);

  const sizeConfig =
    size === 'hero'
      ? {
          gap: 'gap-3.5 sm:gap-5',
          wordmarkH: 'h-9 sm:h-14',
          textClass: 'text-4xl sm:text-6xl font-extrabold tracking-[-0.03em] leading-[1.04]',
          iconSize: 'w-10 h-10 sm:w-14 sm:h-14 rounded-xl',
        }
      : size === 'sm'
        ? {
            gap: 'gap-2',
            wordmarkH: 'h-[15px]',
            textClass: 'text-sm font-extrabold tracking-[0.04em] leading-none',
            iconSize: 'w-5 h-5 rounded-[5px]',
          }
        : {
            gap: 'gap-2.5',
            wordmarkH: 'h-[18px] sm:h-5',
            textClass: 'text-[15px] sm:text-base font-extrabold tracking-[0.04em] leading-none',
            iconSize: 'w-6 h-6 sm:w-7 sm:h-7 rounded-[6px]',
          };

  return (
    <span className={`inline-flex items-center ${sizeConfig.gap} select-none ${className}`}>
      {!wordmarkFailed ? (
        <img
          src={WORDMARK_SRC}
          alt="MOUSE DECK"
          draggable={false}
          onError={() => setWordmarkFailed(true)}
          className={`${sizeConfig.wordmarkH} w-auto object-contain shrink-0 block`}
        />
      ) : (
        <span className={`${sizeConfig.textClass} text-[#F4F4F6] uppercase whitespace-nowrap`}>
          MOUSE DECK
        </span>
      )}

      {!iconFailed && (
        <img
          src={ICON_SRC}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setIconFailed(true)}
          className={`${sizeConfig.iconSize} object-contain shrink-0 block`}
        />
      )}
    </span>
  );
};
