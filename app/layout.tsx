import type { Metadata } from 'next';
import './globals.css';
import { ErrorBoundary } from '@/components/error-boundary';
import { FirebaseProvider } from '@/components/firebase-provider';

export const metadata: Metadata = {
  title: 'q4r.ir — کوتاه‌کننده لینک',
  description: 'کوتاه‌کننده لینک q4r.ir',
  openGraph: {
    title: 'q4r.ir — کوتاه‌کننده لینک',
    description: 'کوتاه‌کننده لینک q4r.ir',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'q4r.ir — کوتاه‌کننده لینک',
    description: 'کوتاه‌کننده لینک q4r.ir',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Vazirmatn:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="font-sans bg-[#fffaf7] dark:bg-[#0f0a0a] text-stone-900 dark:text-[#d4ccc9] antialiased transition-colors duration-200"
      >
        <ErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
