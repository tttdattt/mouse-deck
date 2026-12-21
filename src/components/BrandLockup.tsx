import React, { useState } from 'react';

export interface BrandLockupProps {
  size?: 'sm' | 'md' | 'hero';
  className?: string;
}

const WORDMARK_SRC = '/brand/mouse-deck-wordmark.png';
const SYMBOL_SRC = '/brand/mouse-deck-symbol.svg';

/**
 * Unified MOUSE DECK brand lockup:
 * Official custom "MOUSE DECK" transparent wordmark on the left + transparent 2-wing symbol on the right.
 */
export const BrandLockup: React.FC<BrandLockupProps> = ({ size = 'md', className = '' }) => {
  const [wordmarkFailed, setWordmarkFailed] = useState(false);
  const [symbolFailed, setSymbolFailed] = useState(false);

  const sizeConfig =
    size === 'hero'
      ? {
          gap: 'gap-3.5 sm:gap-5',
          wordmarkH: 'h-7 sm:h-11',
          symbolH: 'h-10 sm:h-[60px]',
          fallbackTextClass: 'text-4xl sm:text-[54px] tracking-[-0.025em]',
        }
      : size === 'sm'
        ? {
            gap: 'gap-2',
            wordmarkH: 'h-[12px]',
            symbolH: 'h-[17px]',
            fallbackTextClass: 'text-[13px] tracking-[0.04em]',
          }
        : {
            gap: 'gap-2.5',
            wordmarkH: 'h-[15px] sm:h-[17px]',
            symbolH: 'h-[21px] sm:h-[24px]',
            fallbackTextClass: 'text-[16px] sm:text-[18px] tracking-[0.035em]',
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
        <span
          className={`font-['Plus_Jakarta_Sans','Noto_Sans_JP',sans-serif] font-extrabold text-[#F4F4F6] uppercase leading-none whitespace-nowrap ${sizeConfig.fallbackTextClass}`}
        >
          MOUSE DECK
        </span>
      )}

      {!symbolFailed && (
        <img
          src={SYMBOL_SRC}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setSymbolFailed(true)}
          className={`${sizeConfig.symbolH} w-auto object-contain shrink-0 block`}
        />
      )}
    </span>
  );
};
