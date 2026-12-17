import { useEffect, useState } from 'react';
import { LockKeyhole, ArrowRight } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { CinemaApiError } from '../lib/cinema-transport.ts';
import { clearHoldIntent, readHoldIntent, saveHoldIntent, type HoldIntent } from '../lib/cinema-intents.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { useCinemaMutation } from '../hooks/useCinemaMutation.ts';
import { BookingSteps, PageHeading, Feedback, SeatMapView, CinemaLink } from '../components/CinemaUi';
import { formatDate, formatTime, formatVnd } from '../utils/cinema-time.ts';
import { sumMoney } from '../utils/cinema-money.ts';
import { navigate } from '../utils/cinema-routing.ts';
import { preserveHoldAfterError } from '../utils/cinema-booking.ts';

export function CinemaSeatsPage({ showtimeId }: { showtimeId: number }) {
  const { account, token } = useCinemaAuth();
  const [intent, setIntent] = useState<HoldIntent | null>(() => account?.role === 'CUSTOMER' ? readHoldIntent(account.id, showtimeId) : null);
  const [selected, setSelected] = useState<number[]>(intent?.seatIds ?? []);
  const [notice, setNotice] = useState('');
  const mutation = useCinemaMutation();
  const query = useCinemaQuery(`seats:${showtimeId}`, (signal) => cinemaApi.seats(showtimeId, { signal }), 3000);
  const locations = useCinemaQuery('seat-cinema-addresses', (signal) => cinemaApi.cinemas({ signal }));
  const map = query.data?.data;
  const location = locations.data?.data.find((cinema) => cinema.id === map?.showtime.cinemaId);
  const prices = [...new Set(map?.seats.map((seat) => seat.price) ?? [])];
  useEffect(() => {
    if (!map || intent) return;
    setSelected((previous) => previous.filter((id) => map.seats.some((seat) => seat.seatId === id && seat.status === 'TRONG')));
  }, [map, intent]);
  const seats = map?.seats.filter((seat) => selected.includes(seat.seatId)) ?? [];
  const toggle = (id: number) => { if (intent || mutation.busy) return; setSelected((old) => old.includes(id) ? old.filter((s) => s !== id) : [...old, id]); };
  const reserve = async () => {
    if (account?.role !== 'CUSTOMER' || !selected.length) return;
    const attempt = intent ?? { key: crypto.randomUUID(), showtimeId, seatIds: [...selected].sort((a, b) => a - b) };
    setIntent(attempt); saveHoldIntent(account.id, attempt); setNotice('');
    try {
      const response = await mutation.run((signal) => cinemaApi.hold({ showtimeId: attempt.showtimeId, seatIds: attempt.seatIds }, attempt.key, { token, signal }));
      clearHoldIntent(account.id, showtimeId);
      navigate(`/cinema/bookings/${response.data.bookingId}/payment`);
    } catch (failure) {
      if (failure instanceof CinemaApiError && !preserveHoldAfterError(intent !== null, failure.status)) {
        clearHoldIntent(account.id, showtimeId); setIntent(null);
        if (failure.status === 409) setNotice('Yêu cầu giữ ghế gặp xung đột. Sơ đồ đã được cập nhật; vui lòng kiểm tra và chọn lại ghế.');
      } else setNotice('Chưa xác định được kết quả giữ ghế. Hãy kiểm tra lại bằng cùng yêu cầu; không tạo thêm giao dịch.');
      query.refresh();
    }
  };
  return <><BookingSteps step={2} /><PageHeading eyebrow="BƯỚC 2 / 4" title="Chọn ghế & giữ ghế" description="Chọn vị trí yêu thích. Ghế chỉ được giữ khi hệ thống xác nhận thành công." />
    <Feedback loading={query.loading} error={query.error} onRetry={query.refresh} />
    {map && <div className="c-seat-layout"><section className="c-card c-seat-stage"><div className="c-card-heading"><h2>Sơ đồ ghế · {map.showtime.roomName}</h2><span className="c-badge c-badge-neutral">{map.seats.length} ghế</span></div><SeatMapView map={map} selected={selected} own={[]} onToggle={intent || mutation.busy ? undefined : toggle} /></section>
      <aside className="c-card c-booking-summary"><p className="c-eyebrow">THÔNG TIN ĐẶT VÉ</p><h2>{map.showtime.movieTitle}</h2><p className="c-muted">{map.showtime.cinemaName}<br />{map.showtime.roomName} · {formatTime(map.showtime.startsAt)} · {formatDate(map.showtime.startsAt)}</p>{location?.address && <p className="c-cinema-address">{location.address}</p>}
        <dl className="c-detail-list"><div><dt>Ghế đã chọn</dt><dd>{seats.map((s) => s.seatName).join(', ') || 'Chưa chọn'}</dd></div><div><dt>Số ghế</dt><dd>{selected.length}</dd></div><div><dt>Giá mỗi ghế</dt><dd>{prices.length === 1 ? formatVnd(prices[0]) : 'Theo loại ghế'}</dd></div><div className="c-total"><dt>Tổng dự tính</dt><dd>{formatVnd(sumMoney(seats.map((seat) => seat.price)))}</dd></div></dl>
        <p className="c-callout"><LockKeyhole size={16} /> Giá và thời hạn giữ ghế được xác nhận khi tạo đặt vé.</p>
        {notice && <p className="c-callout" role="status">{notice}</p>}<Feedback error={mutation.error} loading={false} />
        <button className="c-button" disabled={!selected.length || mutation.busy} onClick={() => void reserve()}>{mutation.busy ? 'Đang xác nhận…' : intent ? 'Kiểm tra lại yêu cầu giữ ghế' : `Giữ ${selected.length || ''} ghế`} <ArrowRight size={16} /></button>
        <CinemaLink href={`/cinema/movies/${map.showtime.movieId}/showtimes`} className="c-button c-secondary">Chọn suất chiếu khác</CinemaLink>
        {intent && <CinemaLink href="/cinema/history" className="c-text-link">Kiểm tra lịch sử đặt vé →</CinemaLink>}
      </aside></div>}
  </>;
}
