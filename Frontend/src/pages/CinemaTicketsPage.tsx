import { useEffect, useState } from 'react';
import { Check, TicketCheck } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { BookingSteps, PageHeading, Feedback, CinemaLink, MoviePoster } from '../components/CinemaUi';
import { IssuedTicket } from '../components/CinemaBookingUi';
import { canShowTicket, isTerminalFailure } from '../utils/cinema-booking.ts';
import { navigate } from '../utils/cinema-routing.ts';

export function CinemaTicketsPage({ bookingId }: { bookingId: number }) {
  const { token, accountKey } = useCinemaAuth();
  const [complete, setComplete] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setComplete(true), 60000);
    return () => clearTimeout(timer);
  }, [bookingId]);
  const query = useCinemaQuery(`tickets:${accountKey}:${bookingId}`, async (signal) => {
    const booking = await cinemaApi.booking(bookingId, { token, signal });
    const tickets = await cinemaApi.tickets(bookingId, { token, signal });
    return { booking: booking.data, tickets: tickets.data };
  }, complete ? 0 : 2000);
  const data = query.data;
  const payment = data?.booking.payments.find((item) => item.status === 'THANH_CONG');
  const movie = useCinemaQuery(`ticket-poster:${data?.booking.showtimeId}`, async signal => {
    if (!data) return null;
    const showtime = await cinemaApi.showtime(data.booking.showtimeId, { signal });
    return (await cinemaApi.movie(showtime.data.movieId, { signal })).data;
  });
  const issued = !!data && canShowTicket(data.booking.status, data.tickets.length);
  useEffect(() => {
    if (!data) return;
    if (isTerminalFailure(data.booking.status)) navigate(`/cinema/bookings/${bookingId}/result`, true);
    if (issued) setComplete(true);
  }, [data, issued, bookingId]);
  return <div className="c-ticket-page"><BookingSteps step={4} />
    <Feedback error={query.error} loading={query.loading} onRetry={query.refresh} />
    {issued && data ? <>
      <div className="c-result-banner c-success"><span className="c-result-icon"><Check size={30} /></span><div><p className="c-eyebrow">ĐẶT VÉ THÀNH CÔNG</p><h1>Vé điện tử đã được phát hành</h1><p>Thanh toán đã được xác nhận. Hẹn gặp bạn tại TROOND Cinema.</p></div></div>
      <div className="c-ticket-film">{movie.data && <MoviePoster movie={movie.data} />}<p>Mã đặt vé: <strong>{data.booking.bookingCode}</strong></p>{payment && <p>Mã giao dịch: <strong>{payment.transactionId ?? payment.paymentReference}</strong></p>}</div><div className="c-stack">{data.tickets.map((ticket) => <IssuedTicket key={ticket.id} ticket={ticket} />)}</div>
      <div className="c-actions c-align-end"><CinemaLink href="/cinema/history" className="c-button c-secondary">Lịch sử vé</CinemaLink><CinemaLink href="/cinema" className="c-button">Về trang chủ</CinemaLink></div>
    </> : data && <section className="c-card c-empty"><TicketCheck size={38} /><PageHeading eyebrow="VÉ ĐIỆN TỬ" title={data.booking.status === 'DA_THANH_TOAN' ? 'Thanh toán thành công, đang phát hành vé' : 'Vé chưa được phát hành'} description="Vui lòng theo dõi trạng thái thanh toán và phát hành vé của đặt vé này." /><CinemaLink href={`/cinema/bookings/${bookingId}/payment`} className="c-button">Theo dõi đặt vé</CinemaLink><button className="c-button c-secondary" onClick={query.refresh}>Kiểm tra trạng thái</button></section>}
  </div>;
}
