'use client';

import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Application Error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center bg-[#fffaf7] dark:bg-[#0f0a0a] p-6"
          dir="rtl"
        >
          <div className="max-w-sm w-full bg-white dark:bg-[#1a1211] border border-stone-200 dark:border-[#342622] rounded-2xl p-8 text-center">
            <div className="mx-auto w-11 h-11 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center mb-4">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-stone-900 dark:text-white mb-5">
              خطا در نمایش صفحه
            </h2>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white linkly-btn-glow rounded-full transition-all"
            >
              <RotateCcw className="w-4 h-4" />
              <span>بارگذاری مجدد</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
