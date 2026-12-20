'use client';

import { motion, AnimatePresence } from 'motion/react';
import { Loader2, Trash2 } from 'lucide-react';
import { formatDisplayShortUrl, type ShortLink } from '@/lib/link-utils';

interface DeleteConfirmModalProps {
  link: ShortLink | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmModal({
  link,
  deleting,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  return (
    <AnimatePresence>
      {link && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onClick={onCancel}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#1a1211] border border-stone-200 dark:border-[#342622] rounded-2xl p-6"
          >
            <div className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center mb-4">
              <Trash2 className="w-5 h-5" />
            </div>
            <h2 id="delete-modal-title" className="text-base font-bold text-stone-900 dark:text-white mb-2">
              حذف لینک
            </h2>
            <p className="text-sm text-stone-600 dark:text-[#a89f9b] leading-relaxed mb-6">
              <span dir="ltr" className="font-mono font-semibold text-stone-900 dark:text-white">
                {formatDisplayShortUrl(link.slug)}
              </span>{' '}
              حذف شود؟
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                disabled={deleting}
                className="px-4 py-2 text-sm font-medium text-stone-700 dark:text-[#d4ccc9] bg-stone-100 dark:bg-[#261b18] hover:bg-stone-200 dark:hover:bg-[#332420] rounded-full transition-colors"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={deleting}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-full transition-colors"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>حذف</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
