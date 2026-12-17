import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalMoney, moneyFromMinor, moneyMinor, sumMoney } from '../src/utils/cinema-money.ts';
import { formatVnd } from '../src/utils/cinema-time.ts';
import { amountSchema, requestAmountSchema, bookingSchema, movieSchema, seatTypeSchema, ticketSchema, paymentSchema, outboxSchema, transactionStepSchema, movieStatusSchema, showtimeStatusSchema } from '../src/lib/cinema-schemas.ts';

test('NUMERIC money retains cents and full 18-digit precision without floating point', () => {
  assert.equal(canonicalMoney('9999999999999999.99'), '9999999999999999.99');
  assert.equal(moneyMinor('9999999999999999.99'), 999999999999999999n);
  assert.equal(sumMoney(['75000.10', '75000.20']), '150000.30');
  assert.equal(sumMoney([]), '0.00');
  assert.equal(moneyFromMinor(1n), '0.01');
  assert.equal(formatVnd('9999999999999999.99'), '9.999.999.999.999.999,99 ₫');
  assert.equal(formatVnd('150000.00'), '150.000 ₫');
  assert.throws(() => sumMoney(['9999999999999999.99', '0.01']));
});

test('wire money is canonical text; inputs accept exact legacy numbers but never round', () => {
  assert.equal(amountSchema.parse('75000.00'), '75000.00');
  for (const value of [75000, '75000', '1.1', '01.00', '-1.00', '1e2', '10000000000000000.00']) assert.equal(amountSchema.safeParse(value).success, false);
  assert.equal(requestAmountSchema.parse('75000.1'), '75000.10');
  assert.equal(requestAmountSchema.parse(75000.25), '75000.25');
  for (const value of [1.001, 0.1 + 0.2, Infinity, '0.001', '1000000000.01', 9007199254740991]) assert.equal(requestAmountSchema.safeParse(value).success, false);
});

test('native Neon statuses and nullable metadata survive validation without conversion', () => {
  const movie = movieSchema.parse({ id: 1, title: 'Tên từ cơ sở dữ liệu', description: null, genres: null, director: null, duration: 90, releaseDate: null, posterUrl: null, trailerUrl: null, status: 'SAP_CHIEU' });
  assert.equal(movie.posterUrl, null);
  assert.equal(movie.status, 'SAP_CHIEU');
  assert.equal(movieStatusSchema.parse('NGUNG'), 'NGUNG');
  for (const value of ['DONG_BAN', 'HUY']) assert.equal(showtimeStatusSchema.parse(value), value);
  assert.equal(seatTypeSchema.parse('DOI'), 'DOI');
  const booking = bookingSchema.parse({ bookingId: 1, bookingCode: 'DB-1', showtimeId: 2, selectedSeats: [], totalAmount: '0.00', currency: 'VND', status: 'KHOI_TAO', expiresAt: null, remainingSeconds: 0, createdAt: '2026-11-01T12:00:00Z', failureReason: null });
  assert.equal(booking.expiresAt, null);
  assert.equal(booking.status, 'KHOI_TAO');
  const payment = paymentSchema.parse({ id: 1, bookingId: 1, paymentReference: 'DB-PAY', provider: 'simulator', amount: '1.01', receivedAmount: '1.01', currency: 'VND', status: 'DA_HOAN', transactionId: null, refundReference: null, createdAt: '2026-11-01T12:00:00Z', updatedAt: null });
  assert.equal(payment.status, 'DA_HOAN');
  assert.equal(payment.updatedAt, null);
  const event = outboxSchema.parse({ id: '9007199254740993', eventKey: 'DB-EVENT', bookingId: 1, paymentId: null, type: 'PHAT_HANH_VE', status: 'DANG_XU_LY', attempts: 1, procedureFailures: null, retryAt: '2026-11-01T12:00:00Z', lockedUntil: null, requiresReview: false, lastError: null });
  assert.equal(event.status, 'DANG_XU_LY');
  assert.equal(event.procedureFailures, null);
  assert.equal(transactionStepSchema.parse({ id: '9007199254740993', step: 'GIU_GHE', action: 'THUC_HIEN', status: 'BAT_DAU', message: null, createdAt: '2026-11-01T12:00:00Z' }).status, 'BAT_DAU');
});

test('ticket BIGINT identifiers and used/cancelled statuses are lossless', () => {
  const ticket = { id: '9223372036854775807', bookingId: 1, showtimeId: 2, seatId: 3, ticketCode: 'DB-TICKET', qrToken: 'a'.repeat(64), price: '75000.01', currency: 'VND', status: 'HOP_LE', movieTitle: 'Tên phim', startsAt: '2026-11-01T12:00:00Z', roomName: 'Phòng', cinemaName: 'Rạp', seatName: 'A1' };
  for (const status of ['HOP_LE', 'DA_SU_DUNG', 'DA_HUY']) assert.equal(ticketSchema.parse({ ...ticket, status }).id, '9223372036854775807');
  assert.equal(ticketSchema.safeParse({ ...ticket, id: 9007199254740992 }).success, false);
});
