import type { ShiftDisplayStatus } from '@/services/work-shift.service';

export const SHIFT_STATUS_META: Record<
  ShiftDisplayStatus,
  { label: string; variant: 'default' | 'success' | 'warning' | 'destructive' | 'outline' | 'info' }
> = {
  UPCOMING: { label: 'Sắp tới', variant: 'outline' },
  NOT_CHECKED_IN: { label: 'Chưa vào ca', variant: 'warning' },
  IN_PROGRESS: { label: 'Đang làm', variant: 'info' },
  FORGOT_OUT: { label: 'Quên ra ca', variant: 'warning' },
  COMPLETED: { label: 'Hoàn thành', variant: 'success' },
  ABSENT: { label: 'Vắng', variant: 'destructive' },
  CANCELLED: { label: 'Đã huỷ', variant: 'outline' },
};

export const WEEKDAYS = [
  { value: 1, short: 'T2' },
  { value: 2, short: 'T3' },
  { value: 3, short: 'T4' },
  { value: 4, short: 'T5' },
  { value: 5, short: 'T6' },
  { value: 6, short: 'T7' },
  { value: 0, short: 'CN' },
];

/** Thứ Hai 00:00 của tuần chứa ngày d (giờ địa phương) */
export function startOfWeek(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - diff);
  return x;
}

export function addDays(d: Date, days: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

export function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function fmtTime(value: string | Date) {
  return new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export function fmtDay(value: Date) {
  return value.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

export function fmtMinutes(min: number) {
  if (!min) return '0p';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}g${m ? ` ${m}p` : ''}` : `${m}p`;
}

/** yyyy-MM-dd theo giờ địa phương (cho <input type="date">) */
export function toDateInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** yyyy-MM-ddTHH:mm theo giờ địa phương (cho <input type="datetime-local">) */
export function toDateTimeInput(value: string | Date | null) {
  if (!value) return '';
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${toDateInput(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Ghép ngày (yyyy-MM-dd) + giờ (HH:mm) thành Date giờ địa phương */
export function atTime(date: string, time: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}
