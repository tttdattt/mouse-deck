import React, { useState } from 'react';

export interface BrandLockupProps {
  size?: 'sm' | 'md' | 'hero';
  className?: string;
}

const ICON_SRC = '/brand/mouse-deck-icon.png';

/**
 * Unified MOUSE DECK brand lockup:
 * Official Plus Jakarta Sans ExtraBold "MOUSE DECK" wordmark on the left + app icon on the right.
 */
export const BrandLockup: React.FC<BrandLockupProps> = ({ size = 'md', className = '' }) => {
  const [iconFailed, setIconFailed] = useState(false);

  const sizeConfig =
    size === 'hero'
      ? {
          gap: 'gap-3 sm:gap-4',
          textClass: 'text-4xl sm:text-[54px] tracking-[-0.025em]',
          iconSize: 'w-10 h-10 sm:w-[54px] sm:h-[54px] rounded-[11px] sm:rounded-[13px]',
        }
      : size === 'sm'
        ? {
            gap: 'gap-1.5',
            textClass: 'text-[13px] tracking-[0.04em]',
            iconSize: 'w-[18px] h-[18px] rounded-[4px]',
          }
        : {
            gap: 'gap-2',
            textClass: 'text-[16px] sm:text-[18px] tracking-[0.035em]',
            iconSize: 'w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-[6px]',
          };

  return (
    <span className={`inline-flex items-center ${sizeConfig.gap} select-none ${className}`}>
      <span
        className={`font-['Plus_Jakarta_Sans',sans-serif] font-extrabold text-[#F4F4F6] uppercase leading-none whitespace-nowrap ${sizeConfig.textClass}`}
      >
        MOUSE DECK
      </span>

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
