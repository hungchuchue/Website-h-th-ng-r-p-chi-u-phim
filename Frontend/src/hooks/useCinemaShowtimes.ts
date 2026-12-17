import { useEffect, useRef, useState } from 'react';
import { loadVietnamShowtimes, type VietnamShowtimes } from '../lib/cinema-showtimes.ts';
import { useCinemaQuery } from './useCinemaQuery.ts';

export function useCinemaShowtimes(movieId: number, date: string, cinemaId?: number) {
  const [cursorData, setCursorData] = useState<VietnamShowtimes | null>(null);
  const [more, setMore] = useState(false);
  const [extraError, setExtraError] = useState<Error | null>(null);
  const query = useCinemaQuery(`schedule:${movieId}:${cinemaId}:${date}`, (signal) => loadVietnamShowtimes({ movieId, cinemaId, date }, { signal }));
  const continuation = useRef<AbortController | null>(null);
  useEffect(() => () => continuation.current?.abort(), []);
  const data = cursorData ?? query.data;
  const items = data?.items ?? [];
  const loadMore = async () => {
    if (!data || more) return;
    const controller = new AbortController(); continuation.current = controller; setMore(true); setExtraError(null);
    try {
      const response = await loadVietnamShowtimes({ movieId, cinemaId, date, cursors: data.cursors }, { signal: controller.signal });
      if (!controller.signal.aborted) setCursorData({ ...response, items: [...new Map([...data.items, ...response.items].map((item) => [item.id, item])).values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)) });
    } catch (failure) { if (!controller.signal.aborted) setExtraError(failure instanceof Error ? failure : new Error('Không thể tải thêm suất chiếu.')); }
    finally { if (!controller.signal.aborted) setMore(false); }
  };
  const retry = () => { continuation.current?.abort(); setMore(false); setExtraError(null); setCursorData(null); query.refresh(); };
  return { query, items, hasMore: data?.hasMore, more, loadMore, extraError, retry };
}
