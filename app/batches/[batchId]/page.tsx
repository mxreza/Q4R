import type { Metadata } from 'next';
import { BatchReportClient } from '@/components/batch-report-client';

export const metadata: Metadata = {
  title: 'گزارش گروه لینک‌ها | q4r.ir',
  description: 'آمار و گزارش کامل گروه لینک‌های کوتاه‌شده در q4r.ir',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function BatchReportPage({
  params,
}: {
  params: Promise<{ batchId: string }>;
}) {
  const { batchId } = await params;
  return <BatchReportClient batchId={batchId} />;
}
