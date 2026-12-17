import test from 'node:test';
import assert from 'node:assert/strict';
import { apiEnvelopeSchema, bookingSchema, bigintIdSchema, idSchema, movieSchema, cinemaSchema, createdCinemaSchema, roomSchema, createdRoomSchema, roomInputSchema, holdInputSchema, moviePatchSchema, registerInputSchema, timestampSchema } from '../src/lib/cinema-schemas.ts';

const movie = { id: 7, title: 'Phim', description: 'Nội dung', genres: 'Gia đình', director: 'Đạo diễn', duration: 120, releaseDate: '2026-11-01', posterUrl: 'https://example.com/poster.png', trailerUrl: null, status: 'DANG_CHIEU' };
test('wire envelopes preserve Cinema pagination and ignore additive response fields', () => {
  const response = apiEnvelopeSchema(movieSchema.array()).parse({ code: 200, message: 'Success.', data: [{ ...movie, newServerField: true }], pagination: { page: 2, limit: 20, total: 24 }, additive: true });
  assert.deepEqual(response.pagination, { page: 2, limit: 20, total: 24 });
  assert.equal(response.data[0].newServerField, undefined);
  assert.equal(movieSchema.safeParse({ ...movie, id: '7' }).success, false);
});
test('IDs and timestamps retain their actual wire representation', () => {
  assert.equal(bigintIdSchema.parse('9223372036854775807'), '9223372036854775807');
  for (const invalid of ['9223372036854775808', 9007199254740992, '0']) assert.equal(bigintIdSchema.safeParse(invalid).success, false);
  assert.equal(idSchema.safeParse(2147483648).success, false);
  assert.equal(timestampSchema.parse('2026-11-01T19:30:00+07:00'), '2026-11-01T19:30:00+07:00');
  assert.equal(timestampSchema.safeParse('2026-11-01T19:30:00').success, false);
});
test('create and GET cinema/room contracts validate their distinct fields', () => {
  const createdCinema = { id: 2, name: 'TROOND', address: 'Địa chỉ', city: 'Hà Nội' };
  assert.deepEqual(createdCinemaSchema.parse(createdCinema), createdCinema);
  assert.equal(cinemaSchema.safeParse(createdCinema).success, false);
  assert.equal(cinemaSchema.parse({ ...createdCinema, active: true }).active, true);
  const createdRoom = { id: 1, cinemaId: 2, name: 'Phòng 1', seats: [{ row: 'A', number: 1, name: 'A1', type: 'THUONG', surcharge: '0.00' }] };
  assert.deepEqual(createdRoomSchema.parse(createdRoom), createdRoom);
  assert.equal(roomSchema.safeParse(createdRoom).success, false);
  assert.equal(roomSchema.safeParse({ ...createdRoom, active: true }).success, false);
  assert.equal(roomSchema.parse({ ...createdRoom, active: true, seats: [{ ...createdRoom.seats[0], id: 10 }] }).seats[0].id, 10);
  assert.equal(createdRoomSchema.safeParse({ ...createdRoom, seats: [{ row: 'A', number: 1 }] }).success, false);
});
test('booking history accepts absent detail-only fields and nullable payment status', () => {
  const result = bookingSchema.parse({ bookingId: 1, bookingCode: 'DH-1', showtimeId: 2, selectedSeats: [], totalAmount: '0.00', currency: 'VND', status: 'DA_THANH_TOAN', expiresAt: '2026-11-01T12:00:00Z', remainingSeconds: 0, paymentStatus: null, createdAt: '2026-11-01T11:53:00Z', failureReason: null });
  assert.equal(result.payments, undefined);
  assert.equal(result.status, 'DA_THANH_TOAN');
});
test('request validation rejects duplicate seats, stale invented fields and short registration passwords', () => {
  assert.equal(holdInputSchema.safeParse({ showtimeId: 1, seatIds: [2, 2] }).success, false);
  assert.equal(holdInputSchema.safeParse({ showtimeId: 1, seatIds: [2], totalAmount: 1 }).success, false);
  assert.equal(registerInputSchema.safeParse({ email: 'customer@example.com', password: 'short' }).success, false);
  assert.equal(moviePatchSchema.safeParse({}).success, false);
  const duplicateRoom = { cinemaId: 1, name: 'Phòng', seats: [{ row: 'a', number: 1 }, { row: 'A', number: 1 }] };
  assert.equal(roomInputSchema.safeParse(duplicateRoom).success, false);
});

test('room and seat names reject values exceeding the existing Neon column limits', () => {
  const room = { cinemaId: 1, name: 'R'.repeat(60), seats: [{ row: 'A', number: 1, name: 'S'.repeat(10) }] };
  assert.equal(roomInputSchema.safeParse(room).success, true);
  assert.equal(roomInputSchema.safeParse({ ...room, name: 'R'.repeat(61) }).success, false);
  assert.equal(roomInputSchema.safeParse({ ...room, seats: [{ ...room.seats[0], name: 'S'.repeat(11) }] }).success, false);
});
