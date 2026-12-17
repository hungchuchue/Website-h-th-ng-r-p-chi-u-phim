import { Armchair, CircleX } from 'lucide-react';
import { useCinemaAuth } from '../hooks/useCinemaAuth';
import type { useCinemaMutation } from '../hooks/useCinemaMutation';
import { cinemaApi } from '../lib/cinema-api';
import { clearHoldIntent } from '../lib/cinema-intents';
import type { Booking } from '../lib/cinema-schemas';
import { CinemaApiError } from '../lib/cinema-transport';
import { isUnpaid } from '../utils/cinema-booking';
import { navigate } from '../utils/cinema-routing';

interface HoldActionsProps {
  booking: Booking;
  ready: boolean;
  mutation: ReturnType<typeof useCinemaMutation>;
  refresh: () => void;
  allowReselect?: boolean;
}

export function CinemaHoldActions({ booking, ready, mutation, refresh, allowReselect }: HoldActionsProps) {
  const { account, token } = useCinemaAuth();
  if (account?.role !== 'CUSTOMER' || !token || !isUnpaid(booking.status) || booking.payments?.length !== 0) return null;

  const cancel = async (reselect: boolean) => {
    if (!ready || mutation.busy) return;
    const message = reselect
      ? 'Hủy lượt giữ hiện tại để chọn lại ghế cho cùng suất chiếu? Sau khi trả ghế, khách khác có thể đặt các ghế này.'
      : 'Hủy đặt vé và trả các ghế đang giữ? Bạn vẫn có thể xem đơn đã hủy trong lịch sử đặt vé.';
    if (!window.confirm(message)) return;
    try {
      await mutation.run(async (signal) => {
        const context = { token, signal };
        let response;
        try {
          response = await cinemaApi.cancel(booking.bookingId, context);
        } catch (error) {
          if (!(error instanceof CinemaApiError) || !['network', 'timeout'].includes(error.kind)) throw error;
          // The cancellation may have committed before its response was lost.
          response = await cinemaApi.booking(booking.bookingId, context);
          if (response.data.status !== 'DA_HUY') throw error;
        }
        if (response.data.status !== 'DA_HUY') throw new Error('Hệ thống chưa xác nhận hủy đặt vé.');
      });
      if (reselect) {
        clearHoldIntent(account.id, booking.showtimeId);
        navigate(`/cinema/showtimes/${booking.showtimeId}/seats`, true);
      } else {
        navigate('/cinema/history', true, { cancelledBooking: booking.bookingCode });
      }
    } catch { refresh(); }
  };

  return <div className="c-hold-actions">
    {allowReselect && <button className="c-button c-secondary" disabled={!ready || mutation.busy} onClick={() => void cancel(true)}><Armchair size={17} />Đổi / thêm ghế</button>}
    <button className="c-button c-secondary c-cancel-hold" disabled={!ready || mutation.busy} onClick={() => void cancel(false)}><CircleX size={17} />Hủy đặt vé</button>
  </div>;
}
