import { canonicalMoney, moneyMinor } from './cinema-money.ts';
const zone = 'Asia/Ho_Chi_Minh';
export function formatVnd(amount: string | number): string {
  const minor = moneyMinor(canonicalMoney(amount));
  const whole = new Intl.NumberFormat('vi-VN').format(minor / 100n);
  const fraction = minor % 100n;
  return `${whole}${fraction ? `,${fraction.toString().padStart(2, '0')}` : ''} ₫`;
}
export function formatDate(iso: string | null): string {
  if (iso === null) return 'Chưa cập nhật';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
}
export function formatTime(iso: string | null): string {
  if (iso === null) return '—';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}
export function vietnamToday(now = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function vietnamDates(days = 7, today = vietnamToday()): string[] {
  return Array.from({ length: days }, (_, index) => new Date(Date.parse(`${today}T12:00:00Z`) + index * 86400000).toISOString().slice(0, 10));
}
export function vietnamDayRange(date: string): { start: number; end: number } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('Ngày chiếu không hợp lệ.');
  const start = Date.parse(`${date}T00:00:00+07:00`);
  return { start, end: start + 86400000 };
}
export function utcDatesForVietnamDay(date: string): string[] {
  const { start, end } = vietnamDayRange(date);
  return [...new Set([new Date(start).toISOString().slice(0, 10), new Date(end - 1).toISOString().slice(0, 10)])];
}
export function isOnVietnamDay(iso: string, date: string): boolean {
  const { start, end } = vietnamDayRange(date);
  const value = Date.parse(iso);
  return value >= start && value < end;
}
export function remainingSeconds(expiresAt: string, serverAtReceipt: number, receiptMonotonic: number, monotonicNow: number): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - serverAtReceipt - Math.max(0, monotonicNow - receiptMonotonic)) / 1000));
}
export function countdownLabel(seconds: number): string {
  return `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2, '0')}:${Math.floor(Math.max(0, seconds) % 60).toString().padStart(2, '0')}`;
}
