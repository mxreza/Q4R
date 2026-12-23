import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { ResetPasswordClient } from '@/components/reset-password-client';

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
