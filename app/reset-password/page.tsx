import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Loader2 } from 'lucide-react';
import { ResetPasswordClient } from '@/components/reset-password-client';

export const metadata: Metadata = {
  title: 'تنظیم رمز عبور جدید',
  description: 'بازنشانی رمز عبور حساب کاربری در کوتاه‌کننده لینک q4r.ir',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0f19]">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </main>
      }
    >
      <ResetPasswordClient />
    </Suspense>
  );
}
