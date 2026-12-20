'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'qrcode';
import { Check, Copy, Download, X } from 'lucide-react';
import { formatDisplayShortUrl, formatShortUrl } from '@/lib/link-utils';

interface QrModalProps {
  link: { slug: string; title: string; originalUrl: string } | null;
  onClose: () => void;
}

const COLOR_PRESETS = [
  { id: 'orange', label: 'نارنجی', value: '#ea580c' },
  { id: 'red', label: 'قرمز', value: '#ef4444' },
  { id: 'crimson', label: 'زرشکی', value: '#be123c' },
  { id: 'dark', label: 'مشکی', value: '#1c1917' },
] as const;

export function QrModal({ link, onClose }: QrModalProps) {
  const [color, setColor] = useState<string>('#ea580c');
  const [mode, setMode] = useState<'domain' | 'preview'>('domain');
  const [dataUrl, setDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const targetValue = link
    ? mode === 'domain'
      ? formatShortUrl(link.slug)
      : typeof window !== 'undefined'
        ? `${window.location.origin}/${link.slug}`
        : formatShortUrl(link.slug)
    : '';

  useEffect(() => {
    if (!targetValue) return;
    let active = true;

    Promise.all([
      QRCode.toDataURL(targetValue, {
        width: 512,
        margin: 2,
        color: { dark: color, light: '#ffffff' },
        errorCorrectionLevel: 'M',
      }),
      QRCode.toString(targetValue, {
        type: 'svg',
        width: 512,
        margin: 2,
        color: { dark: color, light: '#ffffff' },
        errorCorrectionLevel: 'M',
      }),
    ])
      .then(([png, svg]) => {
        if (!active) return;
        setDataUrl(png);
        setSvgMarkup(svg);
      })
      .catch(() => {
        if (!active) return;
        setDataUrl('');
        setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [targetValue, color]);

  const handleDownloadPng = useCallback(() => {
    if (!dataUrl || !link) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `q4r-${link.slug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [dataUrl, link]);

  const handleDownloadSvg = useCallback(() => {
    if (!svgMarkup || !link) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `q4r-${link.slug}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [svgMarkup, link]);

  const handleCopy = async () => {
    if (!targetValue) return;
    try {
      await navigator.clipboard.writeText(targetValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <AnimatePresence>
      {link && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#1a1211] border border-stone-200 dark:border-[#342622] rounded-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2c1f1c] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 id="qr-modal-title" className="text-base font-bold text-stone-900 dark:text-white">
                  کیوآرکد
                </h2>
                <p dir="ltr" className="text-xs font-mono text-[#ea580c] dark:text-orange-400 truncate mt-0.5">
                  {formatDisplayShortUrl(link.slug)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="p-1.5 text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-[#291d1a] rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#120c0b] border border-stone-200 dark:border-[#2c1f1c] rounded-full">
                <button
                  type="button"
                  onClick={() => setMode('domain')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-full transition-colors ${
                    mode === 'domain'
                      ? 'bg-gradient-to-l from-[#ef4444] to-[#f97316] text-white'
                      : 'text-stone-600 dark:text-[#a89f9b] hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  q4r.ir
                </button>
                <button
                  type="button"
                  onClick={() => setMode('preview')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-full transition-colors ${
                    mode === 'preview'
                      ? 'bg-gradient-to-l from-[#ef4444] to-[#f97316] text-white'
                      : 'text-stone-600 dark:text-[#a89f9b] hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  لینک تست
                </button>
              </div>

              <div className="flex flex-col items-center">
                <div className="w-52 h-52 p-3 bg-white border border-stone-200 dark:border-[#3f2e29] rounded-2xl flex items-center justify-center">
                  {dataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={dataUrl}
                      alt={`کیوآرکد ${formatDisplayShortUrl(link.slug)}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="w-full h-full bg-stone-100 rounded-xl animate-pulse" />
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2 max-w-full">
                  <span dir="ltr" className="text-xs font-mono text-stone-600 dark:text-[#a89f9b] truncate">
                    {targetValue}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="p-1 text-stone-400 hover:text-stone-900 dark:hover:text-white rounded transition-colors shrink-0"
                    title="کپی"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2.5">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setColor(preset.value)}
                    title={preset.label}
                    aria-label={preset.label}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${
                      color === preset.value
                        ? 'border-[#ea580c] dark:border-white scale-110'
                        : 'border-stone-200 dark:border-[#3f2e29]'
                    }`}
                    style={{ backgroundColor: preset.value }}
                  />
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={!dataUrl}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white linkly-btn-glow disabled:opacity-50 rounded-full transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  disabled={!svgMarkup}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-800 dark:text-[#ece6e3] bg-stone-100 dark:bg-[#261b18] hover:bg-stone-200 dark:hover:bg-[#332420] border border-stone-200 dark:border-[#3f2e29] disabled:opacity-50 rounded-full transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>SVG</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
