import { CinemaHoldActions } from '../components/CinemaHoldActions';
import { CinemaVerifyPayment } from '../components/CinemaVerifyPayment';
import { useEffect, useRef, useState } from 'react';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { getPaymentIntent } from '../lib/cinema-intents.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaMutation } from '../hooks/useCinemaMutation.ts';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { useHoldCountdown } from '../hooks/useHoldCountdown.ts';
import { BookingSteps, PageHeading, Feedback, StatusBadge, CinemaLink } from '../components/CinemaUi';
import { BookingDetails, HoldCountdown } from '../components/CinemaBookingUi';
import { isPaid, isTerminalFailure, isUnpaid } from '../utils/cinema-booking.ts';
import { navigate } from '../utils/cinema-routing.ts';
import { CinemaPaymentQr } from '../components/CinemaPaymentQr';
import { paymentQrUrl } from '../utils/cinema-payment-qr.ts';

export function CinemaPaymentPage({ bookingId }: { bookingId: number }) {
  const { token, account, accountKey } = useCinemaAuth();
  const mutation = useCinemaMutation();
  const key = useRef('');
  const [simulation, setSimulation] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [watching, setWatching] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setWatching(false), 15 * 60 * 1000);
    return () => clearTimeout(timer);
  }, [bookingId]);
  const query = useCinemaQuery(`payment:${accountKey}:${bookingId}`, async (signal) => {
    const booking = await cinemaApi.booking(bookingId, { token, signal });
    const bookingReceived = performance.now();
    const payments = await cinemaApi.paymentStatus(bookingId, { token, signal });
    const tickets = isPaid(booking.data.status) ? await cinemaApi.tickets(bookingId, { token, signal }) : null;
    const serverNow = booking.data.expiresAt ? new Date(Date.parse(booking.data.expiresAt) - booking.data.remainingSeconds * 1000 + performance.now() - bookingReceived).toISOString() : undefined;
    return { booking: booking.data, payments: payments.data, tickets: tickets?.data ?? [], serverNow };
  }, watching ? 2000 : 0);
  const booking = query.data?.booking;
  const clock = useHoldCountdown(booking?.expiresAt, query.data?.serverNow, booking?.remainingSeconds, !!booking && isUnpaid(booking.status));
  const expiredRefresh = useRef(false);
  useEffect(() => {
    if (clock.expired && !expiredRefresh.current) { expiredRefresh.current = true; query.refresh(); }
    if (!clock.expired) expiredRefresh.current = false;
  }, [clock.expired]);
  useEffect(() => {
    if (!booking || mutation.busy) return;
    if (isTerminalFailure(booking.status)) navigate(`/cinema/bookings/${bookingId}/result`, true);
    else if (isPaid(booking.status) && query.data?.tickets.length) navigate(`/cinema/bookings/${bookingId}/tickets`, true);
  }, [booking, query.data?.tickets.length, bookingId, mutation.busy]);
  const start = async () => {
    if (account?.role !== 'CUSTOMER' || !booking || clock.expired || !clock.synchronized) return;
    key.current ||= getPaymentIntent(account.id, bookingId);
    try {
      const result = await mutation.run((signal) => cinemaApi.startPayment(bookingId, key.current, { token, signal }));
      setSimulation(result.data.simulationRequired); setPaymentUrl(result.data.paymentUrl); query.refresh();
    } catch { query.refresh(); }
  };
  const activePayment = query.data?.payments.find((payment) => payment.status === 'CHO');
  const simulated = activePayment ? activePayment.provider === 'simulator' : simulation;
  const paymentActive = !!booking && isUnpaid(booking.status) && clock.synchronized && !clock.expired;
  const checkoutUrl = activePayment?.paymentUrl ?? paymentUrl;
  const safePaymentUrl = paymentQrUrl(checkoutUrl, simulated, paymentActive);
  return <><BookingSteps step={3} /><PageHeading eyebrow="BƯỚC 3 / 4" title="Thanh toán đặt vé" description="Vé điện tử được phát hành sau khi hệ thống xác nhận thanh toán thành công." />
    <Feedback error={query.error} loading={query.loading} onRetry={query.refresh} />
    {booking && <div className="c-payment-layout"><section className="c-card"><div className="c-card-heading"><h2>Chi tiết đơn hàng</h2><StatusBadge status={booking.status} /></div><BookingDetails booking={booking} />
      {isUnpaid(booking.status) && booking.expiresAt && <HoldCountdown seconds={clock.seconds} synchronized={clock.synchronized} />}
      {isPaid(booking.status) ? <div className="c-callout c-success" role="status"><ShieldCheck size={20} /><div><strong>Đã thanh toán · Đang phát hành vé</strong><p>Vé đang được chuẩn bị. Trang sẽ cập nhật khi vé sẵn sàng.</p></div></div> : <>
        {isUnpaid(booking.status) && !booking.expiresAt && <p className="c-callout" role="status">Đặt vé chưa có thời hạn giữ ghế được xác nhận. Chưa thể bắt đầu thanh toán.</p>}
        {clock.expired && <p className="c-callout" role="status">Thời gian giữ ghế đã kết thúc. Đang kiểm tra trạng thái đặt vé.</p>}
        <Feedback error={mutation.error} loading={false} />
        {(!activePayment || (!safePaymentUrl && !simulated)) && <button className="c-button" onClick={() => void start()} disabled={mutation.busy || clock.expired || !clock.synchronized || !isUnpaid(booking.status)}><CreditCard size={17} />{mutation.busy ? 'Đang xử lý…' : activePayment ? 'Mở lại phiên thanh toán' : 'Bắt đầu thanh toán'}</button>}
        {!activePayment && !paymentUrl && !simulation && <CinemaHoldActions booking={booking} allowReselect mutation={mutation} refresh={query.refresh} ready={paymentActive && !query.loading && !query.error && query.data?.payments.length === 0} />}
        {activePayment && <p className="c-callout" role="status">Yêu cầu thanh toán đang chờ xác nhận. Không cần tạo yêu cầu mới.</p>}
      </>}
      {query.data?.payments.map((payment) => <div className="c-payment-row" key={payment.id}><span>Mã thanh toán: {payment.paymentReference}</span><StatusBadge status={payment.status} /></div>)}
      <CinemaLink href="/cinema/history" className="c-text-link">Xem lịch sử đặt vé →</CinemaLink>
    </section><aside className="c-card c-payment-aside"><p className="c-eyebrow">THANH TOÁN AN TOÀN</p>{isPaid(booking.status) && <div className="c-payment-symbol"><ShieldCheck size={58} /></div>}<h2>{isPaid(booking.status) ? 'Thanh toán đã xác nhận' : 'Chờ xác nhận thanh toán'}</h2><p className="c-muted">Trạng thái thanh toán được cập nhật tự động từ hệ thống.</p>
      {simulated && <p className="c-callout">Thanh toán đang ở môi trường thử nghiệm. Hãy chờ xác nhận từ hệ thống.</p>}
      {!isPaid(booking.status) && <CinemaPaymentQr url={checkoutUrl} simulation={simulated} active={paymentActive} bookingCode={booking.bookingCode} />}
      {safePaymentUrl && <a className="c-button" href={safePaymentUrl} rel="noopener noreferrer">Mở trang thanh toán</a>}
      {activePayment?.provider === 'vnpay' && token ? <CinemaVerifyPayment bookingId={bookingId} token={token} refresh={query.refresh} /> :
        <button className="c-button c-secondary" onClick={query.refresh}>Kiểm tra trạng thái</button>}
    </aside></div>}
  </>;
}
