import { z } from 'zod';
const intentSchema = z.object({ key: z.string().min(1).max(128), showtimeId: z.number().int().positive(), seatIds: z.array(z.number().int().positive()).min(1) });
export type HoldIntent = z.infer<typeof intentSchema>;
export function holdIntentKey(accountId: number, showtimeId: number): string { return `troond.cinema.hold.${accountId}.${showtimeId}`; }
export function readHoldIntent(accountId: number, showtimeId: number): HoldIntent | null {
  try {
    const value = intentSchema.safeParse(JSON.parse(sessionStorage.getItem(holdIntentKey(accountId, showtimeId)) || 'null'));
    return value.success && value.data.showtimeId === showtimeId ? value.data : null;
  } catch { return null; }
}
export function saveHoldIntent(accountId: number, intent: HoldIntent): void {
  try { sessionStorage.setItem(holdIntentKey(accountId, intent.showtimeId), JSON.stringify(intent)); } catch { /* hook retains in memory */ }
}
export function clearHoldIntent(accountId: number, showtimeId: number): void {
  try { sessionStorage.removeItem(holdIntentKey(accountId, showtimeId)); } catch { /* optional storage */ }
}
const paymentKeySchema = z.string().uuid();
export function getPaymentIntent(accountId: number, bookingId: number): string {
  const key = `troond.cinema.payment.${accountId}.${bookingId}`;
  try {
    const stored = paymentKeySchema.safeParse(sessionStorage.getItem(key));
    if (stored.success) return stored.data;
  } catch { /* optional storage */ }
  const value = crypto.randomUUID();
  try { sessionStorage.setItem(key, value); } catch { /* caller retains in memory */ }
  return value;
}
