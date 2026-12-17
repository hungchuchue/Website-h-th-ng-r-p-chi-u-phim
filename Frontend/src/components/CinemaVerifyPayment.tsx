import { useEffect, useState } from 'react';
import { useCinemaMutation } from '../hooks/useCinemaMutation';
import { cinemaApi } from '../lib/cinema-api';
import { CinemaApiError } from '../lib/cinema-transport';
import { Feedback } from './CinemaUi';

export function CinemaVerifyPayment({ bookingId, token, refresh }: { bookingId: number; token: string; refresh: () => void }) {
  const mutation = useCinemaMutation();
  const [retryAt, setRetryAt] = useState(0);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setRetryAt(0), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  const verify = async () => {
    try {
      const { data } = await mutation.run(signal => cinemaApi.verifyPayment(bookingId, { token, signal }));
      if (data.retryAfter) setRetryAt(Date.now() + data.retryAfter * 1000);
      setMessage(data.reconciliationRequired ? 'Giao dịch cần đối soát.' : data.status === 'CHO' ? 'Đang chờ xác nhận thanh toán.' : '');
    } catch (error) {
      if (error instanceof CinemaApiError && error.retryAfterMs > 0) setRetryAt(Date.now() + error.retryAfterMs);
      setMessage('');
    } finally {
      refresh();
    }
  };

  return <><button type="button" className="c-button c-secondary" onClick={() => void verify()} disabled={mutation.busy || retryAt > Date.now()}>
    {mutation.busy ? 'Đang xác minh với VNPAY…' : 'Kiểm tra trạng thái'}
  </button><Feedback loading={false} error={mutation.error} />
    {(message || retryAt > 0) && <p className="c-muted" role="status">{message} {retryAt > 0 && `Có thể tra cứu lại lúc ${new Date(retryAt).toLocaleTimeString('vi-VN')}.`}</p>}
  </>;
}
