import { cinemaApi } from './cinema-api.ts';
import { paginationSchema, type ApiEnvelope, type Showtime, type ShowtimeQuery } from './cinema-schemas.ts';
import { CinemaApiError, type CinemaApiContext } from './cinema-transport.ts';
import { isOnVietnamDay, utcDatesForVietnamDay } from '../utils/cinema-time.ts';
export interface ShowtimeCursor { date: string; page: number; }
export interface VietnamShowtimes { items: Showtime[]; cursors: ShowtimeCursor[]; hasMore: boolean; }
export interface VietnamShowtimeInput { movieId: number; cinemaId?: number; date: string; cursors?: ShowtimeCursor[] }
export type ShowtimePageFetcher = (query: ShowtimeQuery, context?: CinemaApiContext) => Promise<ApiEnvelope<Showtime[]>>;
export function createVietnamShowtimeLoader(fetchPage: ShowtimePageFetcher) {
  return async function loadVietnamShowtimes(input: VietnamShowtimeInput, ctx: CinemaApiContext = {}): Promise<VietnamShowtimes> {
    const items = new Map<number, Showtime>();
    const cursors: ShowtimeCursor[] = [];
    const allowedDates = utcDatesForVietnamDay(input.date);
    const initial = input.cursors ?? allowedDates.map((date) => ({ date, page: 1 }));
    const visitedDates = new Set<string>();
    for (const cursor of initial) {
      if (!allowedDates.includes(cursor.date) || visitedDates.has(cursor.date) || !Number.isInteger(cursor.page) || cursor.page < 1 || cursor.page > 100000) {
        throw new CinemaApiError('Con trỏ lịch chiếu không hợp lệ. Vui lòng tải lại danh sách.', { kind: 'schema', status: 400 });
      }
      visitedDates.add(cursor.date);
      let page = cursor.page;
      for (let count = 0; count < 10; count += 1) {
        ctx.signal?.throwIfAborted();
        const response = await fetchPage({ movieId: input.movieId, cinemaId: input.cinemaId, date: cursor.date, page, limit: 100 }, ctx);
        ctx.signal?.throwIfAborted();
        const parsed = paginationSchema.safeParse(response.pagination);
        if (!parsed.success || parsed.data.page !== page || parsed.data.limit !== 100 || response.data.length > 100) {
          throw new CinemaApiError('API Cinema thiếu hoặc trả sai thông tin phân trang lịch chiếu. Vui lòng tải lại.', { kind: 'schema', status: 200 });
        }
        for (const showtime of response.data) if (isOnVietnamDay(showtime.startsAt, input.date)) items.set(showtime.id, showtime);
        const complete = page * parsed.data.limit >= parsed.data.total || response.data.length === 0;
        if (complete) break;
        if (page === 100000) throw new CinemaApiError('Có quá nhiều suất chiếu để tải đầy đủ. Vui lòng chọn lại bộ lọc lịch chiếu.', { kind: 'schema', status: 400 });
        page += 1;
        if (count === 9) cursors.push({ date: cursor.date, page });
      }
    }
    return { items: [...items.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id - b.id), cursors, hasMore: cursors.length > 0 };
  };
}
export const loadVietnamShowtimes = createVietnamShowtimeLoader(cinemaApi.showtimes);
