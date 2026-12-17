import { z } from 'zod';
import {
  ticketCheckSchema, ticketLookupSchema, accountSchema, authSchema, bookingSchema, bookingDetailsSchema, cinemaSchema, createdCinemaSchema, createdRoomSchema, dashboardSchema, movieSchema, outboxSchema, paymentSchema, roomSchema,
  paymentStatusSchema, seatMapSchema, showtimeSchema, startPaymentSchema, ticketSchema, transactionStepSchema,
  adminBookingQuerySchema, type AdminBookingQuery, bookingQuerySchema, cinemaInputSchema, holdInputSchema, idempotencyKeySchema, idSchema, bigintIdSchema, loginInputSchema, movieInputSchema, moviePatchSchema, movieQuerySchema,
  outboxQuerySchema, registerInputSchema, roomInputSchema, showtimeInputSchema, showtimeQuerySchema,
  type BookingQuery, type CinemaInput, type HoldInput, type LoginInput, type MovieInput, type MovieQuery, type OutboxQuery, type RegisterInput,
  type RoomInput, type ShowtimeInput, type ShowtimeQuery, type ApiEnvelope,
} from './cinema-schemas.ts';
import { CinemaApiError, cinemaRequest as defaultCinemaRequest, type CinemaApiContext } from './cinema-transport.ts';

function input<T>(schema: z.ZodType<T>, value: object | string | number): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new CinemaApiError('Dữ liệu yêu cầu không hợp lệ. Vui lòng kiểm tra các trường đã nhập.', { kind: 'schema', status: 400 });
  return result.data;
}
function id(value: number): number { return input(idSchema, value); }
function query(values: object): string {
  const parameters = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) if (value !== undefined) parameters.set(name, String(value));
  return parameters.size ? `?${parameters}` : '';
}
async function paginated<T>(operation: Promise<ApiEnvelope<T[]>>): Promise<ApiEnvelope<T[]>> {
  const response = await operation;
  if (!response.pagination) throw new CinemaApiError('API Cinema thiếu thông tin phân trang. Không thể xác nhận đã tải đầy đủ kết quả.', { kind: 'schema', status: 200 });
  return response;
}
export function createCinemaApi(cinemaRequest = defaultCinemaRequest) { return {
  login(value: LoginInput, context: CinemaApiContext = {}) { return cinemaRequest('/cinema/auth/login', authSchema, { ...context, token: undefined, method: 'POST', body: input(loginInputSchema, value) }); },
  register(value: RegisterInput, context: CinemaApiContext = {}) { return cinemaRequest('/cinema/auth/register', authSchema, { ...context, token: undefined, method: 'POST', body: input(registerInputSchema, value) }); },
  me(context: CinemaApiContext = {}) { return cinemaRequest('/cinema/auth/me', accountSchema, context); },
  movies(value: MovieQuery = {}, context: CinemaApiContext = {}) { return paginated(cinemaRequest(`/movies${query(input(movieQuerySchema, value))}`, z.array(movieSchema), { ...context, token: undefined })); },
  movie(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/movies/${id(value)}`, movieSchema, { ...context, token: undefined }); },
  cinemas(context: CinemaApiContext = {}) { return cinemaRequest('/cinemas', z.array(cinemaSchema), { ...context, token: undefined }); },
  rooms(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/cinemas/${id(value)}/rooms`, z.array(roomSchema), { ...context, token: undefined }); },
  showtimes(value: ShowtimeQuery = {}, context: CinemaApiContext = {}) { return paginated(cinemaRequest(`/showtimes${query(input(showtimeQuerySchema, value))}`, z.array(showtimeSchema), { ...context, token: undefined })); },
  showtime(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/showtimes/${id(value)}`, showtimeSchema, { ...context, token: undefined }); },
  seats(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/showtimes/${id(value)}/seats`, seatMapSchema, { ...context, token: undefined }); },
  hold(value: HoldInput, key: string, context: CinemaApiContext = {}) { return cinemaRequest('/bookings/holds', bookingDetailsSchema, { ...context, method: 'POST', body: input(holdInputSchema, value), idempotencyKey: input(idempotencyKeySchema, key) }); },
  history(value: BookingQuery = {}, context: CinemaApiContext = {}) { return paginated(cinemaRequest(`/bookings/my-history${query(input(bookingQuerySchema, value))}`, z.array(bookingSchema), context)); },
  booking(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/bookings/${id(value)}`, bookingDetailsSchema, context); },
  cancel(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/bookings/${id(value)}/cancel`, bookingDetailsSchema, { ...context, method: 'POST' }); },
  startPayment(value: number, key: string, context: CinemaApiContext = {}) { return cinemaRequest(`/bookings/${id(value)}/payments`, startPaymentSchema, { ...context, method: 'POST', idempotencyKey: input(idempotencyKeySchema, key) }); },
  verifyPayment(value: number, context: CinemaApiContext) {
    return cinemaRequest(`/bookings/${id(value)}/payments/verify`, z.object({ paymentReference: z.string(), status: paymentStatusSchema,
      retryAfter: z.number().int().positive().optional(), reconciliationRequired: z.boolean().optional() }), { ...context, method: 'POST' });
  },
  paymentStatus(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/bookings/${id(value)}/payments/status`, z.array(paymentSchema), context); },
  tickets(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/bookings/${id(value)}/tickets`, z.array(ticketSchema), context); },
  ticket(value: string, context: CinemaApiContext = {}) { return cinemaRequest(`/tickets/${input(bigintIdSchema, value)}`, ticketSchema, context); },
  verifyTicket(value: { qrToken: string } | { ticketCode: string }, context: CinemaApiContext = {}) { return cinemaRequest('/cinema/tickets/verify', ticketCheckSchema, { ...context, method: 'POST', body: input(ticketLookupSchema, value) }); },
  checkinTicket(value: { qrToken: string } | { ticketCode: string }, context: CinemaApiContext = {}) { return cinemaRequest('/cinema/tickets/check-in', ticketCheckSchema, { ...context, method: 'POST', body: input(ticketLookupSchema, value) }); },
  dashboard(context: CinemaApiContext = {}) { return cinemaRequest('/admin/dashboard', dashboardSchema, context); },
  adminBookings(value: AdminBookingQuery = {}, context: CinemaApiContext = {}) { return paginated(cinemaRequest(`/admin/bookings${query(input(adminBookingQuerySchema, value))}`, z.array(bookingSchema), context)); },
  adminBooking(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/admin/bookings/${id(value)}`, bookingDetailsSchema, context); },
  transactionSteps(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/admin/bookings/${id(value)}/transaction-steps`, z.array(transactionStepSchema), context); },
  outbox(value: OutboxQuery = {}, context: CinemaApiContext = {}) { return paginated(cinemaRequest(`/admin/outbox${query(input(outboxQuerySchema, value))}`, z.array(outboxSchema), context)); },
  adminSeats(value: number, context: CinemaApiContext = {}) { return cinemaRequest(`/admin/showtimes/${id(value)}/seat-status`, seatMapSchema, context); },
  createMovie(value: MovieInput, context: CinemaApiContext = {}) { return cinemaRequest('/admin/movies', movieSchema, { ...context, method: 'POST', body: input(movieInputSchema, value) }); },
  updateMovie(value: number, patch: Partial<MovieInput>, context: CinemaApiContext = {}) { return cinemaRequest(`/admin/movies/${id(value)}`, movieSchema, { ...context, method: 'PATCH', body: input(moviePatchSchema, patch) }); },
  adminCinemas(context: CinemaApiContext) { return cinemaRequest('/admin/cinemas', z.array(cinemaSchema), context); },
  updateCinema(value: number, patch: Partial<CinemaInput> & { active?: boolean }, context: CinemaApiContext) {
    return cinemaRequest(`/admin/cinemas/${id(value)}`, cinemaSchema, { ...context, method: 'PATCH', body: patch });
  },
  updateRoom(value: number, patch: Partial<Pick<RoomInput, 'name' | 'seats'>> & { active?: boolean }, context: CinemaApiContext) {
    return cinemaRequest(`/admin/rooms/${id(value)}`, roomSchema, { ...context, method: 'PATCH', body: patch });
  },
  adminShowtimes(value: ShowtimeQuery, context: CinemaApiContext = {}) {
    return paginated(cinemaRequest(`/admin/showtimes${query(input(showtimeQuerySchema, value))}`, z.array(showtimeSchema), context));
  },
  updateShowtime(value: number, patch: { startsAt?: string; basePrice?: string; status?: 'MO_BAN' | 'DONG_BAN' }, context: CinemaApiContext) {
    return cinemaRequest(`/admin/showtimes/${id(value)}`, showtimeSchema, { ...context, method: 'PATCH', body: patch });
  },
  queryPayment(value: number, context: CinemaApiContext) {
    return cinemaRequest(`/admin/payments/${id(value)}/query`, z.object({ gatewayStatus: z.string() }), { ...context, method: 'POST' });
  },
  reviewRefund(value: number, receipt: string, context: CinemaApiContext) {
    return cinemaRequest(`/admin/payments/${id(value)}/refund-review`, z.object({ status: z.string(), reconciliationRequired: z.boolean().optional() }), { ...context, method: 'POST', body: { receipt } });
  },
  retryIssue(value: string, context: CinemaApiContext) {
    return cinemaRequest(`/admin/outbox/${input(bigintIdSchema, value)}/retry`, z.object({ scheduled: z.boolean() }), { ...context, method: 'POST' });
  },
  createCinema(value: CinemaInput, context: CinemaApiContext = {}) { return cinemaRequest('/admin/cinemas', createdCinemaSchema, { ...context, method: 'POST', body: input(cinemaInputSchema, value) }); },
  createRoom(value: RoomInput, context: CinemaApiContext = {}) { return cinemaRequest('/admin/rooms', createdRoomSchema, { ...context, method: 'POST', body: input(roomInputSchema, value) }); },
  createShowtime(value: ShowtimeInput, context: CinemaApiContext = {}) { return cinemaRequest('/admin/showtimes', showtimeSchema, { ...context, method: 'POST', body: input(showtimeInputSchema, value) }); },
}; }
export const cinemaApi = createCinemaApi();
export type { CinemaApiContext } from './cinema-transport.ts';
