export function isUnpaid(status: string): boolean { return status === 'CHO_THANH_TOAN'; }
export function isPaid(status: string): boolean { return status === 'DA_THANH_TOAN' || status === 'HOAN_TAT'; }
export function isTerminalFailure(status: string): boolean {
  return ['THAT_BAI', 'HET_HAN', 'DA_HUY', 'CHO_HOAN_TIEN', 'DA_HOAN_TIEN'].includes(status);
}
export function bookingDestination(bookingId: number, status: string, issuedTickets: number): string {
  const base = `/cinema/bookings/${bookingId}`;
  if (isTerminalFailure(status)) return `${base}/result`;
  if (isPaid(status) && issuedTickets > 0) return `${base}/tickets`;
  return `${base}/payment`;
}
export function canShowTicket(status: string, count: number): boolean { return isPaid(status) && count > 0; }
export interface BookingIntent { key: string; showtimeId: number; seatIds: number[]; }
export function sameHoldIntent(intent: BookingIntent, showtimeId: number, seatIds: number[]): boolean {
  return intent.showtimeId === showtimeId && [...intent.seatIds].sort((a, b) => a - b).join(',') === [...seatIds].sort((a, b) => a - b).join(',');
}
export function retryDelay(baseMs: number, failures: number, retryAfterMs = 0): number {
  return Math.max(Math.min(30000, baseMs * 2 ** Math.min(5, Math.max(0, failures - 1))), retryAfterMs);
}
export function preserveHoldAfterError(previousAttempt: boolean, status: number): boolean {
  // A response to a replay cannot establish what happened to the earlier POST.
  // A first, definitive validation/conflict rejection has no earlier request to recover.
  return previousAttempt || ![400, 404, 409, 422].includes(status);
}
