import { CinemaHoldActions } from '../components/CinemaHoldActions';
import { useHoldCountdown } from '../hooks/useHoldCountdown';
import { CinemaVerifyPayment } from '../components/CinemaVerifyPayment';
import { useEffect, useState } from 'react';
import { AlertCircle, Clock3, RotateCcw } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaMutation } from '../hooks/useCinemaMutation.ts';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { BookingSteps, Feedback, CinemaLink, StatusBadge } from '../components/CinemaUi';
import { BookingDetails } from '../components/CinemaBookingUi';
import { isPaid, isUnpaid } from '../utils/cinema-booking.ts';
import { navigate } from '../utils/cinema-routing.ts';

export function CinemaResultPage({ bookingId }: { bookingId: number }) {
  const { token, account, accountKey } = useCinemaAuth();
  const mutation = useCinemaMutation();
  const [final, setFinal] = useState(false);
  const query = useCinemaQuery(`result:${accountKey}:${bookingId}`, (signal) => cinemaApi.booking(bookingId, { token, signal }), final ? 0 : 5000);
  const booking = query.data?.data;
  const clock = useHoldCountdown(booking?.expiresAt, undefined, booking?.remainingSeconds, !!booking && isUnpaid(booking.status));
  const refund = booking?.status === 'CHO_HOAN_TIEN' || booking?.status === 'DA_HOAN_TIEN';
  const title = booking?.status === 'HET_HAN' ? 'Đã hết thời gian giữ ghế' : booking?.status === 'DA_HUY' ? 'Đặt vé đã được hủy' : booking?.status === 'CHO_HOAN_TIEN' ? 'Thanh toán đang được đối soát' : booking?.status === 'DA_HOAN_TIEN' ? 'Giao dịch đã được hoàn tiền' : booking?.status === 'CHO_THANH_TOAN' ? 'Đặt vé đang chờ thanh toán' : 'Thanh toán không thành công';
  useEffect(() => { if (booking && isPaid(booking.status)) navigate(`/cinema/bookings/${bookingId}/payment`, true); }, [booking, bookingId]);
  useEffect(() => {
    if (!booking) return;
    if (['DA_HOAN_TIEN', 'DA_HUY', 'THAT_BAI', 'HET_HAN'].includes(booking.status)) setFinal(true);
    const deadline = setTimeout(() => setFinal(true), 60000);
    return () => clearTimeout(deadline);
  }, [booking?.status]);
  if (booking && isPaid(booking.status)) return <Feedback loading error={null} />;
  return <div className="c-result-page"><BookingSteps step={3} /><Feedback loading={query.loading} error={query.error} onRetry={query.refresh} />
    {booking && <><div className={`c-result-banner ${refund ? 'c-warning' : 'c-failure'}`}><span className="c-result-icon">{refund ? <RotateCcw size={28} /> : booking.status === 'HET_HAN' ? <Clock3 size={28} /> : <AlertCircle size={28} />}</span><div><p className="c-eyebrow">TRẠNG THÁI GIAO DỊCH</p><h1>{title}</h1><p>{booking.failureReason || (refund ? 'Khoản thanh toán đang được xử lý theo trạng thái cập nhật từ hệ thống.' : 'Bạn có thể theo dõi giao dịch hoặc bắt đầu một lượt đặt vé mới.')}</p></div></div>
      <section className="c-card"><div className="c-card-heading"><h2>Thông tin giao dịch</h2><StatusBadge status={booking.status} /></div><BookingDetails booking={booking} />
        {refund && <p className="c-callout">Thanh toán đến sau thời hạn giữ ghế sẽ được đối soát. Giao dịch này không được dùng làm vé vào rạp.</p>}
        {token && booking.payments.some(payment => payment.provider === 'vnpay' && payment.status === 'CHO') &&
          <CinemaVerifyPayment bookingId={bookingId} token={token} refresh={query.refresh} />}
        <Feedback loading={false} error={mutation.error} />
        <div className="c-actions"><CinemaLink href="/cinema" className="c-button">Chọn phim và đặt vé mới →</CinemaLink><CinemaLink href="/cinema/history" className="c-button c-secondary">Lịch sử giao dịch</CinemaLink>{isUnpaid(booking.status) && account?.role === 'CUSTOMER' && <><CinemaLink href={`/cinema/bookings/${bookingId}/payment`} className="c-button c-secondary">Tiếp tục thanh toán</CinemaLink><CinemaHoldActions booking={booking} mutation={mutation} refresh={query.refresh} ready={clock.synchronized && !clock.expired && !query.error && !query.loading} /></>}</div>
      </section></>}
  </div>;
}
