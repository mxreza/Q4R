import { NextResponse } from 'next/server';
import { DatabaseNotConfiguredError } from './db';

export function handleApiError(error: unknown, fallback = 'خطایی در پردازش درخواست رخ داد.') {
  if (error instanceof DatabaseNotConfiguredError) {
    return NextResponse.json(
      { error: 'دیتابیس هنوز متصل نشده است. لطفاً DATABASE_URL را تنظیم کنید.' },
      { status: 503 }
    );
  }
  console.error('API Error:', error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
