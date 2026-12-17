import { useEffect, useState } from 'react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { bookingStatusSchema, type BookingStatus } from '../lib/cinema-schemas.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { PageHeading, Feedback, StatusBadge, CinemaLink, PaginationControls } from '../components/CinemaUi';
import { bookingDestination, canShowTicket, isTerminalFailure } from '../utils/cinema-booking.ts';
import { formatDate, formatTime, formatVnd } from '../utils/cinema-time.ts';

export function CinemaHistoryPage() {
  const { token, accountKey } = useCinemaAuth();
  const [cancelledBooking] = useState(() => {
    const code = window.history.state?.cancelledBooking;
    return typeof code === 'string' ? code : '';
  });
  useEffect(() => {
    if (cancelledBooking) window.history.replaceState({}, '');
  }, [cancelledBooking]);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const query = useCinemaQuery(`history:${accountKey}:${page}:${status}`, (signal) => cinemaApi.history({ page, limit: 20, ...(status ? { status } : {}) }, { token, signal }));
  return <><PageHeading eyebrow="TÀI KHOẢN / ĐƠN HÀNG" title="Lịch sử đặt vé" description="Theo dõi các đặt vé, thanh toán và vé điện tử của bạn." />
    {cancelledBooking && <p className="c-callout c-success" role="status">Đã hủy đặt vé {cancelledBooking} và trả ghế thành công.</p>}
    <section className="c-card"><div className="c-card-heading"><div><h2>Các giao dịch của tôi</h2><p className="c-muted">{query.data?.pagination ? `${query.data.pagination.total} đặt vé` : 'Thông tin riêng của tài khoản'}</p></div>
      <label className="c-field">Trạng thái<select value={status} onChange={(e) => { const parsed = bookingStatusSchema.safeParse(e.target.value); setStatus(parsed.success ? parsed.data : ''); setPage(1); }}><option value="">Tất cả</option><option value="CHO_THANH_TOAN">Chờ thanh toán</option><option value="DA_THANH_TOAN">Đã thanh toán</option><option value="HOAN_TAT">Hoàn tất</option><option value="HET_HAN">Hết hạn</option><option value="THAT_BAI">Thất bại</option><option value="DA_HUY">Đã hủy</option><option value="CHO_HOAN_TIEN">Chờ hoàn tiền</option><option value="DA_HOAN_TIEN">Đã hoàn tiền</option></select></label>
    </div><Feedback loading={query.loading} error={query.error} empty={!!query.data && !query.data.data.length} onRetry={query.refresh} />
      {!!query.data?.data.length && <div className="c-table-wrap"><table className="c-table"><thead><tr><th>Mã đặt vé</th><th>Phim / Suất chiếu</th><th>Ghế</th><th>Số tiền</th><th>Đặt vé</th><th>Thanh toán</th><th>Vé</th><th></th></tr></thead><tbody>{query.data.data.map((booking) => <tr key={booking.bookingId}><td><strong>{booking.bookingCode}</strong></td><td>{booking.movieTitle || '—'}{booking.startsAt && <small>{formatDate(booking.startsAt)} · {formatTime(booking.startsAt)}</small>}</td><td>{booking.selectedSeats.map((s) => s.seatName).join(', ')}</td><td>{formatVnd(booking.totalAmount)}</td><td><StatusBadge status={booking.status} /></td><td>{booking.paymentStatus ? <StatusBadge status={booking.paymentStatus} /> : '—'}</td><td>{canShowTicket(booking.status, booking.issuedTicketCount ?? 0) ? `${booking.issuedTicketCount} vé` : isTerminalFailure(booking.status) ? 'Không có vé hợp lệ' : 'Chưa phát hành'}</td><td><CinemaLink href={bookingDestination(booking.bookingId, booking.status, booking.issuedTicketCount ?? 0)} className="c-text-link">Chi tiết →</CinemaLink></td></tr>)}</tbody></table></div>}
      <PaginationControls pagination={query.data?.pagination} onPage={setPage} />
    </section><div className="c-actions"><CinemaLink href="/cinema" className="c-button">Đặt vé mới →</CinemaLink></div>
  </>;
}
