import React from 'react';

export interface TopDownMouseSilhouetteProps {
  online?: boolean;
  size?: 'hero' | 'normal' | 'compact' | 'thumb';
  tintHex?: string;
  className?: string;
}

/**
 * Subtle MOUSE DECK brand symbol placeholder used whenever an individual mouse
 * photo is unavailable or the collection is empty.
 */
export const TopDownMouseSilhouette: React.FC<TopDownMouseSilhouetteProps> = ({
  online = true,
  size = 'normal',
  tintHex,
  className = '',
}) => {
  const sizeClass =
    size === 'hero'
      ? 'h-24 w-24 sm:h-28 sm:w-28'
      : size === 'compact'
        ? 'h-14 w-14 sm:h-16 sm:w-16'
        : size === 'thumb'
          ? 'h-10 w-10'
          : 'h-20 w-20 sm:h-24 sm:w-24';

  const opacityClass = online ? 'opacity-[0.22]' : 'opacity-[0.16]';
  const fillColor = tintHex || '#F4F4F6';

  return (
    <span
      aria-hidden="true"
      className={`inline-block ${sizeClass} ${opacityClass} shrink-0 select-none transition-transform duration-300 ease-out group-hover:-translate-y-0.5 ${className}`}
      style={{
        backgroundColor: fillColor,
        maskImage: 'url(/brand/mouse-deck-symbol.svg)',
        WebkitMaskImage: 'url(/brand/mouse-deck-symbol.svg)',
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
      }}
    />
  );
};
