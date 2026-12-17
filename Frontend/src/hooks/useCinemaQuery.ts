import { useEffect, useRef, useState } from 'react';
import { createCinemaQueryRetryPolicy } from '../utils/cinema-query-retry.ts';

export function useCinemaQuery<T>(key: string, load: (signal: AbortSignal) => Promise<T>, intervalMs = 0) {
  const loader = useRef(load);
  loader.current = load;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string; data: T | null; error: Error | null; loading: boolean }>({ key, data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    const retryPolicy = createCinemaQueryRetryPolicy(intervalMs);
    let running = false;
    let rerun = false;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState((s) => ({ key, data: s.key === key ? s.data : null, error: null, loading: true }));
    const schedule = (wait: number | null) => {
      clearTimeout(timer);
      if (alive && !document.hidden && wait !== null) timer = setTimeout(() => void tick(), wait);
    };
    const tick = async () => {
      if (!alive || document.hidden) return;
      const delay = retryPolicy.delayBeforeAttempt();
      if (delay === null) return;
      if (delay > 0) { schedule(delay); return; }
      if (running) { rerun = true; return; }
      running = true;
      controller = new AbortController();
      let wait: number | null = null;
      try {
        const data = await loader.current(controller.signal);
        if (alive && !controller.signal.aborted) {
          wait = retryPolicy.succeeded();
          setState({ key, data, error: null, loading: false });
        }
      } catch (error) {
        if (alive && !controller.signal.aborted) {
          const normalized = error instanceof Error ? error : new Error('Không thể tải dữ liệu.');
          setState((s) => ({ key, data: s.key === key ? s.data : null, error: normalized, loading: false }));
          wait = retryPolicy.failed(normalized);
        }
      } finally {
        running = false;
        if (alive && !document.hidden) {
          if (rerun) { rerun = false; void tick(); }
          else schedule(wait);
        }
      }
    };
    const visibility = () => {
      clearTimeout(timer);
      if (document.hidden) controller?.abort();
      else void tick();
    };
    document.addEventListener('visibilitychange', visibility);
    void tick();
    return () => { alive = false; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visibility); };
  }, [key, revision, intervalMs]);
  return { data: state.key === key ? state.data : null, error: state.key === key ? state.error : null, loading: state.key !== key || state.loading, refresh: () => setRevision((r) => r + 1) };
}
