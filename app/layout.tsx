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
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          href="https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@v3.4.0/dist/font-face.css"
          rel="stylesheet"
          type="text/css"
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="font-sans bg-slate-50 dark:bg-[#0b101b] text-slate-900 dark:text-slate-100 antialiased transition-colors duration-150"
      >
        <ErrorBoundary>
          <FirebaseProvider>{children}</FirebaseProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
