'use client';

import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'qrcode';
import { Check, Copy, Download, X } from 'lucide-react';
import {
  formatDisplayShortUrl,
  formatDisplayShortUrlWithUtm,
  formatShortUrl,
  formatShortUrlWithUtm,
} from '@/lib/link-utils';

interface QrModalProps {
  link: { slug: string; title: string; originalUrl: string; utmId?: string } | null;
  onClose: () => void;
}

const COLOR_PRESETS = [
  { id: 'dark', label: 'مشکی', value: '#0f172a' },
  { id: 'blue', label: 'آبی', value: '#2563eb' },
  { id: 'teal', label: 'سبز آبی', value: '#0f766e' },
  { id: 'slate', label: 'خاکستری', value: '#334155' },
] as const;

export function QrModal({ link, onClose }: QrModalProps) {
  const [color, setColor] = useState<string>('#0f172a');
  const [mode, setMode] = useState<'domain' | 'preview'>('domain');
  const [dataUrl, setDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const displayShort = link
    ? link.utmId
      ? formatDisplayShortUrlWithUtm(link.slug, link.utmId)
      : formatDisplayShortUrl(link.slug)
    : '';

  const targetValue = link
    ? mode === 'domain'
      ? link.utmId
        ? formatShortUrlWithUtm(link.slug, link.utmId)
        : formatShortUrl(link.slug)
      : typeof window !== 'undefined'
        ? `${window.location.origin}/${link.slug}${link.utmId ? `?u=${encodeURIComponent(link.utmId)}` : ''}`
        : link.utmId
          ? formatShortUrlWithUtm(link.slug, link.utmId)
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
            className="w-full max-w-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 id="qr-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  کیوآرکد
                </h2>
                <p dir="ltr" className="text-xs font-mono text-blue-600 dark:text-blue-400 truncate mt-0.5">
                  {displayShort}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0f1623] border border-slate-200 dark:border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMode('domain')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === 'domain'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  q4r.ir
                </button>
                <button
                  type="button"
                  onClick={() => setMode('preview')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === 'preview'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  لینک تست
                </button>
              </div>

              <div className="flex flex-col items-center">
                <div className="w-52 h-52 p-3 bg-white border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-center">
                  {dataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={dataUrl}
                      alt={`کیوآرکد ${displayShort}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-100 rounded-lg animate-pulse" />
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2 max-w-full">
                  <span dir="ltr" className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate">
                    {targetValue}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded transition-colors shrink-0"
                    title="کپی"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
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
                        ? 'border-blue-600 dark:border-white scale-110'
                        : 'border-slate-200 dark:border-slate-700'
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
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  disabled={!svgMarkup}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 disabled:opacity-50 rounded-lg transition-colors"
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
