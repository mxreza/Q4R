'use client';

import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  theme: 'dark' | 'light';
  onChange: (next: 'dark' | 'light') => void;
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  return (
    <div
      className="fixed left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 hidden md:flex flex-col items-center gap-1 p-1 rounded-full border border-stone-200 dark:border-[#3f2e29] bg-white/90 dark:bg-[#1f1614]/90 backdrop-blur-sm shadow-sm"
      role="group"
      aria-label="تغییر پوسته"
    >
      <button
        type="button"
        onClick={() => onChange('light')}
        title="حالت روشن"
        aria-label="حالت روشن"
        className={`flex flex-col items-center justify-center gap-1.5 px-2 py-3 rounded-full text-[11px] font-medium transition-all ${
          theme === 'light'
            ? 'bg-gradient-to-b from-[#ef4444] to-[#f97316] text-white shadow-[0_0_14px_rgba(249,115,22,0.45)]'
            : 'text-stone-500 hover:text-stone-900 dark:text-[#a89f9b] dark:hover:text-white'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
        <span className="[writing-mode:vertical-rl] rotate-180 leading-none">روشن</span>
      </button>

      <button
        type="button"
        onClick={() => onChange('dark')}
        title="حالت تاریک"
        aria-label="حالت تاریک"
        className={`flex flex-col items-center justify-center gap-1.5 px-2 py-3 rounded-full text-[11px] font-medium transition-all ${
          theme === 'dark'
            ? 'bg-gradient-to-b from-[#ef4444] to-[#f97316] text-white shadow-[0_0_14px_rgba(249,115,22,0.45)]'
            : 'text-stone-500 hover:text-stone-900 dark:text-[#a89f9b] dark:hover:text-white'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
        <span className="[writing-mode:vertical-rl] rotate-180 leading-none">تاریک</span>
      </button>
    </div>
  );
}
