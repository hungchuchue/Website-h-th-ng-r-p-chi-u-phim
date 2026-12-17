import { z } from 'zod';
import { canonicalMoney, moneyMinor } from '../utils/cinema-money.ts';

export const idSchema = z.number().int().min(1).max(2147483647);
export const bigintIdSchema = z.string().regex(/^[1-9]\d*$/).refine((value) => BigInt(value) <= 9223372036854775807n);
const countSchema = z.number().int().nonnegative().safe();
export const amountSchema = z.string().regex(/^(?:0|[1-9]\d{0,15})\.\d{2}$/);
export const requestAmountSchema = z.union([z.string(), z.number()]).transform((value, ctx) => {
  try { return canonicalMoney(value); }
  catch { ctx.addIssue({ code: 'custom', message: 'Số tiền phải là số thập phân chính xác với tối đa hai chữ số sau dấu chấm.' }); return z.NEVER; }
}).refine((value) => moneyMinor(value) <= 100000000000n, 'Số tiền không được vượt quá 1.000.000.000 VND.');
export const timestampSchema = z.iso.datetime({ offset: true });
export const calendarDateSchema = z.iso.date();
const httpUrlSchema = z.url({ protocol: /^https?$/ }).max(2048);
const text = (maximum: number) => z.string().trim().min(1).max(maximum);

export const roleSchema = z.enum(['CUSTOMER', 'ADMIN']);
export const movieStatusSchema = z.enum(['DANG_CHIEU', 'SAP_CHIEU', 'NGUNG', 'NGUNG_CHIEU']);
export const showtimeStatusSchema = z.enum(['MO_BAN', 'DONG_BAN', 'HUY', 'DONG']);
export const seatTypeSchema = z.enum(['THUONG', 'VIP', 'DOI']);
export const seatStatusSchema = z.enum(['TRONG', 'DANG_GIU', 'DA_BAN']);
export const bookingStatusSchema = z.enum(['KHOI_TAO', 'CHO_THANH_TOAN', 'DA_THANH_TOAN', 'HOAN_TAT', 'THAT_BAI', 'HET_HAN', 'DA_HUY', 'CHO_HOAN_TIEN', 'DA_HOAN_TIEN']);
export const paymentStatusSchema = z.enum(['CHO', 'THANH_CONG', 'THAT_BAI', 'CHO_HOAN_TIEN', 'DA_HOAN', 'DA_HOAN_TIEN']);
export const outboxStatusSchema = z.enum(['CHO', 'DANG_XU_LY', 'THAT_BAI', 'HOAN_TAT']);
export const paginationSchema = z.object({ page: countSchema.positive(), limit: countSchema.positive().max(100), total: countSchema });

export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
  pagination?: Pagination;
}
export function apiEnvelopeSchema<T>(data: z.ZodType<T>) {
  return z.object({ code: z.number().int(), message: z.string(), data, pagination: paginationSchema.optional() });
}

export const accountSchema = z.discriminatedUnion('role', [
  z.object({ id: idSchema, email: z.email(), displayName: z.string(), role: z.literal('CUSTOMER') }),
  z.object({ username: text(254), displayName: z.string(), role: z.literal('ADMIN') }),
]);
export const authSchema = z.object({ accessToken: z.string().min(1), tokenType: z.literal('Bearer'), expiresIn: countSchema.positive(), user: accountSchema });
export const movieSchema = z.object({
  id: idSchema, title: z.string(), description: z.string().nullable(), genres: z.string().nullable(), director: z.string().nullable(), duration: countSchema.positive(),
  releaseDate: calendarDateSchema.nullable(), posterUrl: httpUrlSchema.nullable(), trailerUrl: httpUrlSchema.nullable(), status: movieStatusSchema,
});
export const cinemaSchema = z.object({ id: idSchema, name: z.string(), address: z.string(), city: z.string().nullable(), active: z.boolean() });
export const createdCinemaSchema = cinemaSchema.omit({ active: true });
export const physicalSeatSchema = z.object({ id: idSchema, row: z.string(), number: countSchema.positive(), name: z.string(), type: seatTypeSchema, surcharge: amountSchema });
export const createdPhysicalSeatSchema = physicalSeatSchema.omit({ id: true });
export const roomSchema = z.object({ id: idSchema, cinemaId: idSchema, name: z.string(), active: z.boolean(), seats: z.array(physicalSeatSchema) });
export const createdRoomSchema = roomSchema.omit({ active: true, seats: true }).extend({ seats: z.array(createdPhysicalSeatSchema) });
export const showtimeSchema = z.object({
  id: idSchema, movieId: idSchema, roomId: idSchema, cinemaId: idSchema.optional(), startsAt: timestampSchema, endsAt: timestampSchema,
  basePrice: amountSchema, currency: z.literal('VND'), status: showtimeStatusSchema,
  availableSeats: countSchema.optional(), totalSeats: countSchema.optional(),
  movieTitle: z.string().optional(), roomName: z.string().optional(), cinemaName: z.string().optional(),
});
export const seatSchema = z.object({ seatId: idSchema, seatName: z.string(), row: z.string(), number: countSchema.positive(), type: seatTypeSchema, price: amountSchema, status: seatStatusSchema, expiresAt: timestampSchema.nullable() });
export const seatMapSchema = z.object({ showtime: showtimeSchema, serverTime: timestampSchema, seats: z.array(seatSchema) });
export const paymentSchema = z.object({
  id: idSchema, bookingId: idSchema, paymentReference: z.string(), provider: z.string(), paymentUrl: z.string().nullable().optional(), amount: amountSchema, receivedAmount: amountSchema.nullable(),
  currency: z.string(), status: paymentStatusSchema, transactionId: z.string().nullable(), refundReference: z.string().nullable(), createdAt: timestampSchema, updatedAt: timestampSchema.nullable(),
});
export const startPaymentSchema = paymentSchema.extend({ simulationRequired: z.boolean(), paymentUrl: httpUrlSchema.nullable(), expiresAt: timestampSchema.nullable() });
export const bookingSchema = z.object({
  bookingId: idSchema, bookingCode: z.string(), showtimeId: idSchema,
  selectedSeats: z.array(z.object({ seatId: idSchema, seatName: z.string(), price: amountSchema })), totalAmount: amountSchema, currency: z.literal('VND'),
  status: bookingStatusSchema, expiresAt: timestampSchema.nullable(), remainingSeconds: countSchema, paymentStatus: paymentStatusSchema.nullable().optional(),
  issuedTicketCount: countSchema.optional(), createdAt: timestampSchema, failureReason: z.string().nullable(), movieTitle: z.string().optional(),
  startsAt: timestampSchema.optional(), roomName: z.string().optional(), cinemaName: z.string().optional(), payments: z.array(paymentSchema).optional(), customerId: idSchema.optional(),
});
export const bookingDetailsSchema = bookingSchema.extend({ payments: z.array(paymentSchema) });
export const ticketSchema = z.object({
  id: bigintIdSchema, bookingId: idSchema, showtimeId: idSchema, seatId: idSchema, ticketCode: z.string().min(1), qrToken: z.string().regex(/^[A-Fa-f0-9]{64}$/),
  price: amountSchema, currency: z.literal('VND'), status: z.enum(['HOP_LE', 'DA_SU_DUNG', 'DA_HUY']), movieTitle: z.string(), startsAt: timestampSchema, roomName: z.string(), cinemaName: z.string(), seatName: z.string(),
});
export const dashboardSchema = z.object({ statistics: z.object({
  movies: countSchema, cinemas: countSchema, rooms: countSchema, showtimes: countSchema,
  sandboxRevenue: amountSchema, simulatorRevenue: amountSchema,
  paymentsByStatus: z.array(z.object({ status: paymentStatusSchema, count: countSchema })),
}).optional(), bookingsByStatus: z.array(z.object({ status: bookingStatusSchema, count: countSchema })), revenue: amountSchema, currency: z.string(), issuedTickets: countSchema, failedOutboxEvents: countSchema });
export const transactionStepSchema = z.object({ id: bigintIdSchema, step: z.string(), action: z.enum(['THUC_HIEN', 'BU_TRU']), status: z.enum(['BAT_DAU', 'CHO', 'THANH_CONG', 'THAT_BAI']), message: z.string().nullable(), createdAt: timestampSchema });
export const outboxSchema = z.object({
  id: bigintIdSchema, eventKey: z.string(), bookingId: idSchema, paymentId: idSchema.nullable(), type: z.enum(['PHAT_HANH_VE', 'HOAN_TIEN']), status: outboxStatusSchema,
  attempts: countSchema, procedureFailures: countSchema.nullable(), retryAt: timestampSchema, lockedUntil: timestampSchema.nullable(), requiresReview: z.boolean(), lastError: z.string().nullable(),
});

const emailSchema = z.string().trim().max(254).email().transform((value) => value.toLowerCase());
export const loginInputSchema = z.union([
  z.strictObject({ email: emailSchema, password: z.string().min(1).max(128), accountType: z.literal('CUSTOMER').optional() }),
  z.strictObject({ email: text(254), password: z.string().min(1).max(128), accountType: z.literal('ADMIN') }),
]);
export const registerInputSchema = z.strictObject({ email: emailSchema, password: z.string().min(12).max(128), displayName: text(120).optional() });
export const movieInputSchema = z.strictObject({ title: text(200), description: text(20000).nullable(), genres: text(200).nullable(), director: text(200).nullable(), duration: z.number().int().min(1).max(600), releaseDate: calendarDateSchema.nullable(), posterUrl: httpUrlSchema.nullable(), trailerUrl: httpUrlSchema.nullable().optional(), status: movieStatusSchema.optional() });
export const moviePatchSchema = movieInputSchema.partial().refine((value) => Object.values(value).some((item) => item !== undefined), 'Cần ít nhất một trường cập nhật.');
export const cinemaInputSchema = z.strictObject({ name: text(200), address: text(500), city: text(120) });
export const physicalSeatInputSchema = z.strictObject({ row: z.string().trim().regex(/^[A-Za-z]{1,4}$/).transform((value) => value.toUpperCase()), number: z.number().int().min(1).max(1000), name: text(10).optional(), type: seatTypeSchema.optional(), surcharge: requestAmountSchema.optional() });
export const roomInputSchema = z.strictObject({ cinemaId: idSchema, name: text(60), seats: z.array(physicalSeatInputSchema).min(1).max(1000) }).superRefine((value, ctx) => {
  const positions = new Set<string>();
  const names = new Set<string>();
  value.seats.forEach((seat, index) => {
    const position = `${seat.row}:${seat.number}`;
    const name = seat.name ?? `${seat.row}${seat.number}`;
    if (positions.has(position) || names.has(name)) ctx.addIssue({ code: 'custom', message: 'Ghế bị trùng vị trí hoặc tên.', path: ['seats', index] });
    positions.add(position); names.add(name);
  });
});
export const showtimeInputSchema = z.strictObject({ movieId: idSchema, roomId: idSchema, startsAt: timestampSchema, basePrice: requestAmountSchema });
export const holdInputSchema = z.strictObject({ showtimeId: idSchema, seatIds: z.array(idSchema).min(1).max(1000).refine((ids) => new Set(ids).size === ids.length, 'Không được chọn ghế trùng.') });
export const idempotencyKeySchema = z.string().min(1).max(128).regex(/^[\x21-\x7e]+$/);
const pageQueryFields = { page: z.number().int().min(1).max(100000).optional(), limit: z.number().int().min(1).max(100).optional() };
export const movieQuerySchema = z.strictObject({ ...pageQueryFields, status: movieStatusSchema.optional(), search: text(200).optional() });
export const showtimeQuerySchema = z.strictObject({ ...pageQueryFields, movieId: idSchema.optional(), cinemaId: idSchema.optional(), date: calendarDateSchema.optional() });
export const bookingQuerySchema = z.strictObject({ ...pageQueryFields, status: bookingStatusSchema.optional() });
export const outboxQuerySchema = z.strictObject({ ...pageQueryFields, status: outboxStatusSchema.optional() });

export type Movie = z.infer<typeof movieSchema>;
export type Cinema = z.infer<typeof cinemaSchema>;
export type CreatedCinema = z.infer<typeof createdCinemaSchema>;
export type Room = z.infer<typeof roomSchema>;
export type CreatedRoom = z.infer<typeof createdRoomSchema>;
export type Showtime = z.infer<typeof showtimeSchema>;
export type Seat = z.infer<typeof seatSchema>;
export type SeatMap = z.infer<typeof seatMapSchema>;
export type Booking = z.infer<typeof bookingSchema>;
export type Payment = z.infer<typeof paymentSchema>;
export type StartPayment = z.infer<typeof startPaymentSchema>;
export type Ticket = z.infer<typeof ticketSchema>;
export type Account = z.infer<typeof accountSchema>;
export type Auth = z.infer<typeof authSchema>;
export type Dashboard = z.infer<typeof dashboardSchema>;
export type TransactionStep = z.infer<typeof transactionStepSchema>;
export type Outbox = z.infer<typeof outboxSchema>;
export type Pagination = z.infer<typeof paginationSchema>;
export type MovieInput = z.input<typeof movieInputSchema>;
export type CinemaInput = z.input<typeof cinemaInputSchema>;
export type RoomInput = z.input<typeof roomInputSchema>;
export type ShowtimeInput = z.input<typeof showtimeInputSchema>;
export type HoldInput = z.input<typeof holdInputSchema>;
export type LoginInput = z.input<typeof loginInputSchema>;
export type RegisterInput = z.input<typeof registerInputSchema>;
export type MovieQuery = z.input<typeof movieQuerySchema>;
export type ShowtimeQuery = z.input<typeof showtimeQuerySchema>;
export const adminBookingQuerySchema = bookingQuerySchema.extend({ reference: text(128).optional() });
export type AdminBookingQuery = z.input<typeof adminBookingQuerySchema>;
export type BookingQuery = z.input<typeof bookingQuerySchema>;
export type OutboxQuery = z.input<typeof outboxQuerySchema>;
export type BookingStatus = z.infer<typeof bookingStatusSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;
export type SeatStatus = z.infer<typeof seatStatusSchema>;
export type Role = z.infer<typeof roleSchema>;

export const ticketLookupSchema = z.union([
  z.strictObject({ qrToken: z.string().regex(/^[a-fA-F0-9]{64}$/) }),
  z.strictObject({ ticketCode: z.string().regex(/^VE-[a-fA-F0-9]{32}$/) }),
]);
export const ticketCheckSchema = z.object({ ticketId: bigintIdSchema, ticketCode: z.string(), bookingCode: z.string(), movieTitle: z.string(), cinemaName: z.string(), roomName: z.string(), seatName: z.string(), startsAt: timestampSchema, endsAt: timestampSchema, status: z.enum(['HOP_LE','DA_SU_DUNG','DA_HUY']), eligible: z.boolean(), reason: z.enum(['VALID','USED','CANCELLED','UNPAID','INVALID_SCREENING','OUTSIDE_WINDOW']), message: z.string() });
export type TicketCheck = z.infer<typeof ticketCheckSchema>;
