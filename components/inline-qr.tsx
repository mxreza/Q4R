'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatShortUrl } from '@/lib/link-utils';

interface InlineQrProps {
  slug: string;
  isDark: boolean;
  onClick: () => void;
}

export function InlineQr({ slug, isDark, onClick }: InlineQrProps) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(formatShortUrl(slug), {
      width: 96,
      margin: 1,
      color: {
        dark: isDark ? '#ece6e3' : '#1c1917',
        light: '#00000000',
      },
      errorCorrectionLevel: 'L',
    })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc('');
      });
    return () => {
      active = false;
    };
  }, [slug, isDark]);

  return (
    <button
      type="button"
      onClick={onClick}
      title="نمایش و دانلود کیوآرکد"
      aria-label={`کیوآرکد ${slug}`}
      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-transparent hover:border-orange-300 dark:hover:border-[#f97316]/50 hover:bg-orange-50 dark:hover:bg-[#291d1a] transition-colors shrink-0"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`QR ${slug}`} className="w-7 h-7 object-contain" />
      ) : (
        <span className="w-7 h-7 rounded bg-stone-200 dark:bg-[#261b18] animate-pulse" />
      )}
    </button>
  );
}
