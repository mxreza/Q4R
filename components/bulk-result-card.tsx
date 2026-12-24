'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import {
  formatDisplayShortUrl,
  formatNumberFa,
  formatShortUrl,
  type ShortLink,
} from '@/lib/link-utils';
import { downloadLinksCsv, downloadLinksExcel } from '@/lib/export-links';

interface BulkResultCardProps {
  links: ShortLink[];
  filePrefix?: string;
  batchId?: string;
}

export function BulkResultCard({ links, filePrefix = '', batchId = '' }: BulkResultCardProps) {
  const [exportingExcel, setExportingExcel] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const fileBase = filePrefix ? `q4r-${filePrefix}` : 'q4r-bulk-links';

  const handleDownloadExcel = async () => {
    setExportingExcel(true);
    try {
      await downloadLinksExcel(links, fileBase);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadCsv = () => {
    downloadLinksCsv(links, fileBase);
  };

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(
        links.map((item) => formatShortUrl(item.slug)).join('\n')
      );
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyOne = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(formatShortUrl(slug));
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((curr) => (curr === slug ? null : curr)), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="mt-5 p-4 sm:p-5 bg-white dark:bg-[#111827] border border-blue-200 dark:border-blue-900/70 rounded-xl space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {formatNumberFa(links.length)} لینک کوتاه ساخته شد
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              خروجی اکسل یا CSV را دانلود کنید یا همه لینک‌ها را کپی بگیرید.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {batchId && (
            <Link
              href={`/batches/${encodeURIComponent(batchId)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>مشاهده گزارش گروه</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleDownloadExcel()}
            disabled={exportingExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {exportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>دانلود اکسل (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>دانلود CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-900/60 rounded-lg transition-colors whitespace-nowrap"
          >
            {copiedAll ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedAll ? 'کپی شد' : 'کپی همه'}</span>
          </button>
        </div>
      </div>

      <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
        {links.map((item, idx) => {
          const isCopied = copiedSlug === item.slug;
          return (
            <div
              key={item.slug}
              className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50/60 dark:bg-[#0f1623] hover:bg-slate-100/70 dark:hover:bg-[#151e30] transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 w-6 text-center shrink-0">
                  {formatNumberFa(idx + 1)}
                </span>
                <div className="min-w-0">
                  <a
                    href={`/${item.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className="text-xs font-mono font-medium text-blue-600 dark:text-blue-400 hover:underline block truncate"
                  >
                    {formatDisplayShortUrl(item.slug)}
                  </a>
                  {(item.title || item.utmContent) && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {[item.title, item.utmContent ? `utm_content: ${item.utmContent}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyOne(item.slug)}
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 transition-colors"
                  title="کپی"
                  aria-label="کپی"
                >
                  {isCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <a
                  href={`/${item.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 transition-colors"
                  title="باز کردن"
                  aria-label="باز کردن"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}
