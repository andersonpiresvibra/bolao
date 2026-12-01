import React from 'react';
import volantIconArt from '../assets/images/volant_app_icon_1796158784095.jpg';

interface VolantLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tagline?: string;
}

export const VolantLogo: React.FC<VolantLogoProps> = ({
  variant = 'dark',
  size = 'md',
  showTagline = false,
  tagline = 'Bolões, volantes e Pix auditado',
}) => {
  const isLightOnDark = variant === 'light';

  const iconBox =
    size === 'sm'
      ? 'w-7 h-7 rounded-[8px]'
      : size === 'lg'
      ? 'w-11 h-11 rounded-[14px]'
      : 'w-9 h-9 rounded-[11px]';

  const wordmarkSize =
    size === 'sm'
      ? 'text-[15px]'
      : size === 'lg'
      ? 'text-[24px]'
      : 'text-[18px]';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} relative overflow-hidden shrink-0 bg-[#061511] ring-1 ring-inset ${
          isLightOnDark
            ? 'ring-emerald-300/35 shadow-[0_8px_20px_-6px_rgba(16,185,129,0.45)]'
            : 'ring-emerald-900/20 shadow-[0_6px_16px_-6px_rgba(6,21,17,0.45)]'
        }`}
      >
        <img
          src={volantIconArt}
          alt="Volant"
          className="w-full h-full object-cover scale-[1.12]"
        />
      </div>

      <div className="min-w-0 leading-none">
        <div className="flex items-baseline gap-0.5">
          <span
            className={`font-display font-extrabold tracking-[-0.03em] ${wordmarkSize} ${
              isLightOnDark ? 'text-white' : 'text-[#071814]'
            }`}
          >
            volant
          </span>
          <span
            className={`inline-block rounded-full ${
              size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2'
            } bg-gradient-to-tr from-[#059669] via-[#10B981] to-[#F5C96B]`}
          />
        </div>
        {showTagline && (
          <p
            className={`mt-1 text-[11px] font-medium leading-tight ${
              isLightOnDark ? 'text-emerald-100/80' : 'text-[#4B635C]'
            }`}
          >
            {tagline}
          </p>
        )}
      </div>
    </div>
  );
};
