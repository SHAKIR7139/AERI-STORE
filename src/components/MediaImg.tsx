import React, { useEffect, useRef, useState } from 'react';
import { extractMediaId, resolveMediaDataUrl } from '../utils/mediaUrl';

export interface MediaImgProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
}

export const MediaImg: React.FC<MediaImgProps> = ({ src, onError, ...rest }) => {
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(src);
  const attemptedFallbackRef = useRef<string | null>(null);

  useEffect(() => {
    setResolvedSrc(src);
    attemptedFallbackRef.current = null;
  }, [src]);

  const handleImgError = async (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    const mediaId = extractMediaId(src);
    if (mediaId && attemptedFallbackRef.current !== mediaId) {
      attemptedFallbackRef.current = mediaId;
      const dataUrl = await resolveMediaDataUrl(mediaId);
      if (dataUrl) {
        setResolvedSrc(dataUrl);
        return;
      }
    }
    onError?.(e);
  };

  return <img {...rest} src={resolvedSrc} onError={handleImgError} />;
};
