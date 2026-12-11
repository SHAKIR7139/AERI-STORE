import React, { useEffect, useState } from 'react';
import { MediaImg } from './MediaImg';

interface AeriStoreLogoProps {
  variant?: 'header' | 'footer' | 'home';
  logoUrl?: string;
  storeName?: string;
  className?: string;
}

const isSafeLogoUrl = (url?: string): boolean => {
  const trimmed = (url || '').trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  );
};

export const AeriStoreLogo: React.FC<AeriStoreLogoProps> = ({
  variant = 'header',
  logoUrl,
  storeName,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const variantClasses =
    variant === 'footer'
      ? 'text-indigo-400 text-lg sm:text-xl'
      : variant === 'home'
      ? 'text-indigo-600 text-lg sm:text-xl'
      : 'text-indigo-600 text-base sm:text-2xl tracking-tighter';

  const trimmedLogo = (logoUrl || '').trim();
  const showLogoImg = Boolean(trimmedLogo && isSafeLogoUrl(trimmedLogo) && !imgFailed);
  const displayTitle = (storeName || 'AERI STORE').trim().toUpperCase();

  return (
    <span className={`inline-flex items-center gap-1.5 sm:gap-2 select-none min-w-0 ${className}`}>
      {showLogoImg && (
        <MediaImg
          src={trimmedLogo}
          alt={storeName || 'Aeri Store'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg object-contain bg-white border border-slate-200/80 p-0.5 shrink-0"
        />
      )}
      <span
        className={`inline-block font-logo font-black uppercase tracking-tight leading-none whitespace-nowrap ${variantClasses}`}
      >
        {displayTitle}
      </span>
    </span>
  );
};
