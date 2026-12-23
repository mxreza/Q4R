import type { Metadata } from 'next';
import { AdminDashboard } from '@/components/admin-dashboard';

export const metadata: Metadata = {
  title: 'پنل مدیریت',
  description: 'مدیریت کاربران، لینک‌ها و گزارشات جامع سیستم کوتاه‌کننده لینک q4r.ir',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  return <AdminDashboard />;
}
