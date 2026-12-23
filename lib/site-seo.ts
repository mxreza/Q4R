import type { Metadata } from 'next';
import { SHORT_DOMAIN } from './link-utils';

export const SITE_NAME = SHORT_DOMAIN;
export const SITE_TITLE = 'q4r.ir — کوتاه‌کننده لینک حرفه‌ای با QR و آمار کلیک';
export const SITE_DESCRIPTION =
  'لینک‌های طولانی خود را روی دامنه q4r.ir کوتاه کنید؛ با آدرس دلخواه، رمز عبور، تاریخ انقضا، سازنده UTM، گزارش دقیق کلیک و ساخت QR کد.';
export const SITE_KEYWORDS = [
  'کوتاه کننده لینک',
  'کوتاه کردن لینک',
  'لینک کوتاه',
  'لینک کوتاه ایرانی',
  'q4r.ir',
  'q4r',
  'ساخت لینک کوتاه',
  'سازنده QR کد',
  'کیوآرکد لینک',
  'سازنده UTM',
  'لینک کوتاه با رمز',
  'آمار کلیک لینک',
  'کوتاه کننده لینک رایگان',
  'URL shortener',
];

export const OG_IMAGE = {
  url: '/og-image.jpg',
  width: 1200,
  height: 630,
  alt: 'q4r.ir — کوتاه‌کننده لینک حرفه‌ای با آمار کلیک و QR کد',
  type: 'image/jpeg',
} as const;

export function getSiteUrl(): string {
  const explicitAppUrl = process.env.APP_URL?.trim();
  if (explicitAppUrl && explicitAppUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(explicitAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return explicitAppUrl.replace(/\/+$/, '');
      }
    } catch {
      // fall through to canonical custom domain
    }
  }
  return `https://${SHORT_DOMAIN}`;
}

export function buildRootMetadata(): Metadata {
  const siteUrl = getSiteUrl();
  return {
    metadataBase: new URL(siteUrl),
    applicationName: SITE_NAME,
    title: {
      default: SITE_TITLE,
      template: `%s | ${SITE_NAME}`,
    },
    description: SITE_DESCRIPTION,
    keywords: SITE_KEYWORDS,
    authors: [{ name: SITE_NAME, url: siteUrl }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    category: 'productivity',
    alternates: {
      canonical: '/',
    },
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
    openGraph: {
      type: 'website',
      locale: 'fa_IR',
      url: '/',
      siteName: SITE_NAME,
      title: SITE_TITLE,
      description: SITE_DESCRIPTION,
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title: SITE_TITLE,
      description: SITE_DESCRIPTION,
      images: [OG_IMAGE.url],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
      apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  };
}

export function buildStructuredDataJsonLd(): string {
  const siteUrl = getSiteUrl();
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        url: siteUrl,
        name: SITE_NAME,
        alternateName: 'کوتاه‌کننده لینک q4r.ir',
        description: SITE_DESCRIPTION,
        inLanguage: 'fa-IR',
      },
      {
        '@type': 'WebApplication',
        '@id': `${siteUrl}/#webapp`,
        name: SITE_TITLE,
        url: siteUrl,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'All',
        browserRequirements: 'Requires JavaScript',
        inLanguage: 'fa-IR',
        description: SITE_DESCRIPTION,
        image: `${siteUrl}${OG_IMAGE.url}`,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'IRR',
        },
        featureList: [
          'کوتاه کردن لینک روی دامنه q4r.ir',
          'آدرس دلخواه و تصادفی',
          'رمزگذاری روی لینک‌های حساس',
          'تعیین تاریخ انقضای خودکار',
          'سازنده و مدیریت پارامترهای UTM',
          'گزارش دقیق کلیک، دستگاه و مرورگر',
          'ساخت و دانلود QR کد',
        ],
      },
    ],
  };
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}
