import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Số nguyên có dấu chấm phân cách: 5000 → "5.000" */
export function formatNumber(value: number | string): string {
  const num = typeof value === 'string' ? parseFloat(value) : value;
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(num || 0);
}

/** Số tiền: 5000 → "5.000 VND" (khoảng trắng không ngắt dòng) */
export function formatCurrency(amount: number | string): string {
  return `${formatNumber(amount)}\u00a0VND`;
}

export function formatDate(dateString: string | Date | null | undefined): string {
  if (!dateString) return '--';
  const d = new Date(dateString);
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(dateString: string | Date | null | undefined): string {
  if (!dateString) return '--';
  const d = new Date(dateString);
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTime(dateString: string | Date | null | undefined): string {
  if (!dateString) return '--';
  const d = new Date(dateString);
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

/** Định dạng thời lượng phút thành "1h45m" hoặc "45p" */
export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '--';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0) return `${h}h${m > 0 ? `${m}m` : ''}`;
  return `${m}p`;
}
