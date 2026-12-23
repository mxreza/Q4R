export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getFriendlyErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (!message) {
    return 'خطایی رخ داد. لطفاً دوباره تلاش کنید.';
  }
  if (message.includes('Failed to fetch') || message.includes('NetworkError')) {
    return 'اتصال به سرور برقرار نشد. لطفاً دوباره تلاش کنید.';
  }
  return message.length <= 180 ? message : 'خطایی رخ داد. لطفاً دوباره تلاش کنید.';
}
