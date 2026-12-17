import test from 'node:test';
import assert from 'node:assert/strict';
import { isCinemaPath, matchCinemaRoute, routeId, safeReturnTo, hasCinemaAccess, routeAccess } from '../src/utils/cinema-routing.ts';
import { vietnamDayRange, utcDatesForVietnamDay, isOnVietnamDay, vietnamToday, remainingSeconds } from '../src/utils/cinema-time.ts';
import { bookingDestination, canShowTicket, sameHoldIntent, retryDelay, preserveHoldAfterError } from '../src/utils/cinema-booking.ts';

test('Cinema namespace matching rejects lookalike URLs', () => {
  assert.equal(isCinemaPath('/'), false); assert.equal(isCinemaPath('/cinema-other'), false);
  assert.equal(isCinemaPath('/cinema'), true); assert.equal(isCinemaPath('/cinema/history'), true);
  assert.equal(matchCinemaRoute('/cinema/movies/19/showtimes').page, 'schedule');
  assert.equal(matchCinemaRoute('/cinema/bookings/42/tickets').page, 'tickets');
  assert.equal(matchCinemaRoute('/cinema/admin/bookings').page, 'admin-bookings');
  assert.equal(matchCinemaRoute('/cinema/movies/2147483648').page, 'not-found');
  assert.equal(routeId('9007199254740992'), null); assert.equal(routeId('1e2'), null); assert.equal(routeId('01'), null);
});
test('return URL rejects open redirects, traversal, auth loops and prefix lookalikes', () => {
  for (const value of ['https://evil.test/cinema', '//evil.test/cinema', '/cinema-other', '/cinema/../outside', '/cinema/auth', '/cinema\\evil', '/cinema\n']) assert.equal(safeReturnTo(value), '/cinema');
  assert.equal(safeReturnTo('/cinema/bookings/1/payment?source=history'), '/cinema/bookings/1/payment?source=history');
});
test('roles protect ADMIN and CUSTOMER operations independently', () => {
  assert.equal(hasCinemaAccess('CUSTOMER', 'ADMIN'), false);
  assert.equal(hasCinemaAccess('ADMIN', 'CUSTOMER'), false);
  assert.equal(hasCinemaAccess(null, 'AUTHENTICATED'), false);
  assert.equal(hasCinemaAccess('ADMIN', 'AUTHENTICATED'), true);
  assert.equal(routeAccess(matchCinemaRoute('/cinema/admin')), 'ADMIN');
  assert.equal(routeAccess(matchCinemaRoute('/cinema/showtimes/4/seats')), 'CUSTOMER');
});
test('Vietnam day spans two UTC dates and excludes the end boundary', () => {
  const range = vietnamDayRange('2026-11-01');
  assert.equal(new Date(range.start).toISOString(), '2026-10-31T17:00:00.000Z');
  assert.equal(new Date(range.end).toISOString(), '2026-11-01T17:00:00.000Z');
  assert.deepEqual(utcDatesForVietnamDay('2026-11-01'), ['2026-10-31', '2026-11-01']);
  assert.equal(isOnVietnamDay('2026-10-31T17:00:00Z', '2026-11-01'), true);
  assert.equal(isOnVietnamDay('2026-11-01T17:00:00Z', '2026-11-01'), false);
  assert.equal(vietnamToday(Date.parse('2026-10-31T18:00:00Z')), '2026-11-01');
  assert.throws(() => vietnamDayRange('2026-02-30'));
});
test('countdown uses a server anchor and elapsed monotonic time', () => {
  const deadline = '2026-11-01T12:07:00Z';
  const server = Date.parse('2026-11-01T12:00:00Z');
  assert.equal(remainingSeconds(deadline, server, 100, 100), 420);
  assert.equal(remainingSeconds(deadline, server, 100, 30100), 390);
  assert.equal(remainingSeconds(deadline, server, 100, 900100), 0);
});
test('late payment/refund/failure cannot expose a successful ticket', () => {
  for (const status of ['CHO_THANH_TOAN','THAT_BAI','HET_HAN','DA_HUY','CHO_HOAN_TIEN','DA_HOAN_TIEN']) assert.equal(canShowTicket(status, 1), false);
  assert.equal(canShowTicket('DA_THANH_TOAN', 0), false);
  assert.equal(canShowTicket('HOAN_TAT', 1), true);
  assert.equal(bookingDestination(5, 'DA_THANH_TOAN', 0), '/cinema/bookings/5/payment');
  assert.equal(bookingDestination(5, 'CHO_HOAN_TIEN', 0), '/cinema/bookings/5/result');
});
test('retries retain an immutable hold intention and respect rate limiting', () => {
  const intent = {key:'same-key', showtimeId:4, seatIds:[6,7]};
  assert.equal(sameHoldIntent(intent, 4, [7,6]), true);
  assert.equal(sameHoldIntent(intent, 4, [6,8]), false);
  assert.equal(sameHoldIntent(intent, 5, [6,7]), false);
  assert.equal(retryDelay(2000, 1), 2000);
  assert.equal(retryDelay(2000, 9), 30000);
  assert.equal(retryDelay(2000, 1, 120000), 120000);
});
test('recovering an uncertain hold retains the same key even after 401/403/409', () => {
  for (const status of [0,200,400,401,403,404,409,422,429,500,503]) assert.equal(preserveHoldAfterError(true, status), true);
  assert.equal(preserveHoldAfterError(false, 409), false);
  assert.equal(preserveHoldAfterError(false, 503), true);
  assert.equal(preserveHoldAfterError(false, 401), true);
});
