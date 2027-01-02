import React, { useState } from 'react';

export interface BrandLockupProps {
  size?: 'sm' | 'md' | 'hero';
  className?: string;
}

const WORDMARK_SRC = '/brand/mouse-deck-wordmark.png';
const SYMBOL_SRC = '/brand/mouse-deck-symbol.svg';

/**
 * Unified MOUSE DECK brand lockup:
 * Official wordmark image on the left (with Plus Jakarta Sans + Noto Sans JP fallback)
 * + 2-wing brand symbol on the right.
 */
export const BrandLockup: React.FC<BrandLockupProps> = ({ size = 'md', className = '' }) => {
  const [wordmarkFailed, setWordmarkFailed] = useState(false);
  const [symbolFailed, setSymbolFailed] = useState(false);

  const sizeConfig =
    size === 'hero'
      ? {
          gap: 'gap-3.5 sm:gap-5',
          wordmarkHeight: 'h-7 sm:h-11',
          symbolHeight: 'h-10 sm:h-[60px]',
          textClass: 'text-4xl sm:text-[54px] tracking-[-0.025em]',
        }
      : size === 'sm'
        ? {
            gap: 'gap-2',
            wordmarkHeight: 'h-[12px]',
            symbolHeight: 'h-[17px]',
            textClass: 'text-[13px] tracking-[0.04em]',
          }
        : {
            gap: 'gap-1.5 sm:gap-2.5',
            wordmarkHeight: 'h-[12px] sm:h-[17px]',
            symbolHeight: 'h-[17px] sm:h-[24px]',
            textClass: 'text-[13px] sm:text-[18px] tracking-[0.035em]',
          };

  return (
    <span className={`inline-flex items-center ${sizeConfig.gap} select-none ${className}`}>
      {!wordmarkFailed ? (
        <img
          src={WORDMARK_SRC}
          alt="MOUSE DECK"
          draggable={false}
          onError={() => setWordmarkFailed(true)}
          className={`${sizeConfig.wordmarkHeight} w-auto object-contain shrink-0 block`}
        />
      ) : (
        <span
          className={`font-['Plus_Jakarta_Sans','Noto_Sans_JP',sans-serif] font-extrabold text-[#F4F4F6] uppercase leading-none whitespace-nowrap ${sizeConfig.textClass}`}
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
          className={`${sizeConfig.symbolHeight} w-auto object-contain shrink-0 block`}
        />
      )}
    </span>
  );
};
