import { useEffect, useRef, useState } from 'react';
export function useCinemaMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    const stop = () => active.current?.abort();
    window.addEventListener('cinema:session-ended', stop);
    return () => { stop(); window.removeEventListener('cinema:session-ended', stop); };
  }, []);
  const run = async <T,>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    if (active.current && !active.current.signal.aborted) throw new Error('Yêu cầu trước đang được xử lý.');
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setError(null);
    try {
      const result = await operation(controller.signal);
      controller.signal.throwIfAborted();
      return result;
    }
    catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure : new Error('Thao tác chưa hoàn tất. Vui lòng thử lại.'));
      throw failure;
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (active.current === controller) active.current = null;
    }
  };
  return { run, busy, error, clearError: () => setError(null) };
}
