import { CinemaTicketScanner } from '../components/CinemaTicketScanner';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, ArrowRight } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { bookingStatusSchema, outboxStatusSchema, showtimeInputSchema, type BookingStatus, type OutboxQuery, type Pagination, type Room, type Showtime } from '../lib/cinema-schemas.ts';
import { createVietnamShowtimeLoader, type VietnamShowtimes } from '../lib/cinema-showtimes.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { useCinemaMutation } from '../hooks/useCinemaMutation.ts';
import { useCinemaLocation } from '../hooks/useCinemaLocation.ts';
import { routeId } from '../utils/cinema-routing.ts';
import { CinemaLink, Feedback, PageHeading, PaginationControls, SeatMapView, StatusBadge } from '../components/CinemaUi';
import { BookingDetails } from '../components/CinemaBookingUi';
import { formatDate, formatTime, formatVnd } from '../utils/cinema-time.ts';

function MovieChoice({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const query = useCinemaQuery(`admin:movie-choices:${page}:${search}`, (signal) => cinemaApi.movies({ page, limit: 20, status: 'DANG_CHIEU', ...(search ? { search } : {}) }, { signal }));
  return <div className="c-admin-choice"><div className="c-admin-choice-search"><input className="c-input" value={draft} maxLength={200} onChange={(event) => setDraft(event.target.value)} placeholder="Tìm tên phim…" aria-label="Tìm phim" /><button className="c-button c-secondary c-small-button" type="button" onClick={() => { setSearch(draft.trim()); setPage(1); }}>Tìm</button></div><label className="c-field">Phim<select value={value ?? ''} onChange={(event) => onChange(routeId(event.target.value))}><option value="">Chọn phim</option>{value && !query.data?.data.some((movie) => movie.id === value) && <option value={value}>Phim #{value} đã chọn</option>}{query.data?.data.map((movie) => <option key={movie.id} value={movie.id}>{movie.title}</option>)}</select></label><Feedback loading={query.loading} error={query.error} onRetry={query.refresh} /><PaginationControls pagination={query.data?.pagination} onPage={setPage} /></div>;
}
const loadVietnamShowtimes = createVietnamShowtimeLoader(cinemaApi.adminShowtimes);
interface BrowserData extends VietnamShowtimes { pagination?: Pagination; }
function AdminShowtimeBrowser({ onSelect, selectedId, revision = 0 }: { onSelect?: (showtime: Showtime) => void; selectedId?: number | null; revision?: number }) {
  const { token } = useCinemaAuth();
  const [editing, setEditing] = useState<Showtime | null>(null);
  const [movieId, setMovieId] = useState<number | null>(null);
  const [cinemaId, setCinemaId] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [page, setPage] = useState(1);
  const [extra, setExtra] = useState<BrowserData | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<Error | null>(null);
  const activeMore = useRef<AbortController | null>(null);
  const cinemas = useCinemaQuery('admin:showtime-cinemas', (signal) => cinemaApi.cinemas({ signal }));
  const key = `admin:showtime-browser:${movieId}:${cinemaId}:${date}:${page}:${revision}`;
  useEffect(() => { activeMore.current?.abort(); setMoreBusy(false); return () => activeMore.current?.abort(); }, [key]);
  const query = useCinemaQuery<BrowserData>(key, async (signal) => {
    if (date && movieId && cinemaId) return loadVietnamShowtimes({ movieId, cinemaId, date }, { signal, token });
    const response = await cinemaApi.adminShowtimes({ page, limit: 20, ...(movieId ? { movieId } : {}), ...(cinemaId ? { cinemaId } : {}) }, { signal, token });
    return { items: response.data, pagination: response.pagination, cursors: [], hasMore: false };
  });
  const [extraKey, setExtraKey] = useState('');
  const data = extraKey === key && extra ? extra : query.data;
  const reset = () => { setPage(1); setExtra(null); setExtraKey(''); setMoreError(null); };
  const loadMore = async () => {
    if (!data || !date || !movieId || !cinemaId || moreBusy) return;
    const controller = new AbortController(); activeMore.current = controller; setMoreBusy(true); setMoreError(null);
    try { const next = await loadVietnamShowtimes({ movieId, cinemaId, date, cursors: data.cursors }, { signal: controller.signal, token }); if (!controller.signal.aborted) { setExtra({ ...next, items: [...new Map([...data.items, ...next.items].map((item) => [item.id, item])).values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)) }); setExtraKey(key); } } catch (failure) { if (!controller.signal.aborted) setMoreError(failure instanceof Error ? failure : new Error('Không thể tải thêm suất chiếu.')); } finally { if (activeMore.current === controller && !controller.signal.aborted) setMoreBusy(false); }
  };
  return <section className="c-card"><div className="c-card-heading"><div><h2>Danh sách suất chiếu</h2><p className="c-muted">Các suất chiếu sắp tới đang mở bán</p></div><button className="c-button c-secondary c-small-button" onClick={() => { setExtra(null); query.refresh(); }}><RefreshCw size={13} />Làm mới</button></div><div className="c-admin-browser-filters"><MovieChoice value={movieId} onChange={(id) => { setMovieId(id); setDate(''); reset(); }} /><div className="c-stack"><label className="c-field">Cụm rạp<select value={cinemaId ?? ''} onChange={(event) => { setCinemaId(routeId(event.target.value)); setDate(''); reset(); }}><option value="">Tất cả cụm rạp</option>{cinemas.data?.data.map((cinema) => <option key={cinema.id} value={cinema.id}>{cinema.name}</option>)}</select></label><Feedback error={cinemas.error} loading={cinemas.loading} onRetry={cinemas.refresh} /><label className="c-field">Ngày chiếu (giờ Việt Nam)<input type="date" value={date} disabled={!movieId || !cinemaId} onChange={(event) => { setDate(event.target.value); reset(); }} /><small>{!movieId || !cinemaId ? 'Chọn phim và cụm rạp để lọc theo ngày.' : 'Bỏ trống để xem tất cả suất sắp tới.'}</small></label></div></div><Feedback loading={query.loading} error={query.error} empty={data?.items.length === 0} onRetry={() => { setExtra(null); query.refresh(); }} />{!!data?.items.length && <div className="c-table-wrap"><table className="c-table"><thead><tr><th>Phim</th><th>Cụm rạp / Phòng</th><th>Ngày chiếu</th><th>Bắt đầu</th><th>Kết thúc</th><th>Giá cơ bản</th><th></th></tr></thead><tbody>{data.items.map((showtime) => <tr key={showtime.id} className={selectedId === showtime.id ? 'c-admin-selected-row' : ''}><td>{showtime.movieTitle || `Phim #${showtime.movieId}`}</td><td>{showtime.cinemaName}<small>{showtime.roomName}</small></td><td>{formatDate(showtime.startsAt)}</td><td>{formatTime(showtime.startsAt)}</td><td>{formatTime(showtime.endsAt)}</td><td>{formatVnd(showtime.basePrice)}</td><td>{!onSelect && <button className="c-button c-secondary c-small-button" onClick={() => setEditing(showtime)}>Cập nhật</button>}{onSelect ? <button className="c-button c-secondary c-small-button" onClick={() => onSelect(showtime)}>Xem ghế</button> : <CinemaLink href={`/cinema/admin/seats?showtimeId=${showtime.id}`} className="c-button c-secondary c-small-button">Xem ghế</CinemaLink>}</td></tr>)}</tbody></table></div>}{editing && <EditShowtime key={editing.id} show={editing} onClose={() => { setEditing(null); setExtra(null); query.refresh(); }} />}<PaginationControls pagination={data?.pagination} onPage={(next) => { setPage(next); setExtra(null); }} />{data?.hasMore && <div className="c-actions"><span className="c-muted">Còn suất chiếu chưa hiển thị.</span><button className="c-button c-secondary" disabled={moreBusy} onClick={() => void loadMore()}>{moreBusy ? 'Đang tải…' : 'Xem thêm suất chiếu'}</button></div>}<Feedback loading={false} error={moreError} /></section>;
}
function EditShowtime({ show, onClose }: { show: Showtime; onClose: () => void }) {
  const { token } = useCinemaAuth();
  const mutation = useCinemaMutation();
  const initial = new Date(Date.parse(show.startsAt) + 7 * 3600000).toISOString().slice(0, 16);
  const [starts, setStarts] = useState(initial);
  const [price, setPrice] = useState(show.basePrice);
  const [status, setStatus] = useState<'MO_BAN' | 'DONG_BAN'>(show.status === 'MO_BAN' ? 'MO_BAN' : 'DONG_BAN');
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await mutation.run(signal => cinemaApi.updateShowtime(show.id, {
        ...(starts !== initial ? { startsAt: starts + ':00+07:00' } : {}),
        ...(price !== show.basePrice ? { basePrice: price } : {}), status,
      }, { token, signal }));
      onClose();
    } catch { /* shown by Feedback */ }
  };
  return <form className="c-admin-form" onSubmit={save}>
    <label className="c-field">Giờ chiếu (GMT+7)<input type="datetime-local" value={starts} onChange={e => setStarts(e.target.value)} required /></label>
    <label className="c-field">Giá vé (VND)<input type="number" min="0" value={price} onChange={e => setPrice(e.target.value)} required /></label>
    <label className="c-field">Trạng thái<select value={status} onChange={e => setStatus(e.target.value === 'MO_BAN' ? 'MO_BAN' : 'DONG_BAN')}><option value="MO_BAN">Mở bán</option><option value="DONG_BAN">Đóng bán</option></select></label>
    <Feedback error={mutation.error} loading={false} /><div className="c-actions"><button className="c-button" disabled={mutation.busy}>Lưu suất chiếu</button><button type="button" className="c-button c-secondary" onClick={onClose}>Hủy</button></div>
  </form>;
}
function CreateShowtime({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const { token } = useCinemaAuth();
  const [movieId, setMovieId] = useState<number | null>(null);
  const [cinemaId, setCinemaId] = useState<number | null>(null);
  const [roomId, setRoomId] = useState<number | null>(null);
  const [starts, setStarts] = useState('');
  const [price, setPrice] = useState('');
  const [validation, setValidation] = useState('');
  const mutation = useCinemaMutation();
  const cinemas = useCinemaQuery('admin:create-showtime:cinemas', (signal) => cinemaApi.cinemas({ signal }));
  const rooms = useCinemaQuery<Room[]>(`admin:create-showtime:rooms:${cinemaId}`, async (signal) => cinemaId ? (await cinemaApi.rooms(cinemaId, { signal })).data : []);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setValidation('');
    const result = showtimeInputSchema.safeParse({ movieId, roomId, startsAt: starts ? `${starts}${starts.length === 16 ? ':00' : ''}+07:00` : '', basePrice: price });
    if (!result.success || !price.trim()) { setValidation('Chọn phim, phòng, thời gian bắt đầu và giá vé hợp lệ.'); return; }
    try { await mutation.run((signal) => cinemaApi.createShowtime(result.data, { token, signal })); onSaved(); } catch { /* backend conflict and validation shown below */ }
  };
  return <section className="c-card c-admin-editor"><div className="c-card-heading"><div><h2>Tạo suất chiếu</h2><p className="c-muted">Ngày giờ được nhập theo giờ Việt Nam (GMT+7).</p></div><button className="c-button c-secondary" onClick={onClose} disabled={mutation.busy}>Đóng</button></div><form className="c-admin-form" onSubmit={(event) => void submit(event)}><MovieChoice value={movieId} onChange={setMovieId} /><div className="c-stack"><label className="c-field">Cụm rạp<select value={cinemaId ?? ''} onChange={(event) => { setCinemaId(routeId(event.target.value)); setRoomId(null); }} required><option value="">Chọn cụm rạp</option>{cinemas.data?.data.filter((cinema) => cinema.active !== false).map((cinema) => <option value={cinema.id} key={cinema.id}>{cinema.name}</option>)}</select></label><Feedback loading={cinemas.loading} error={cinemas.error} onRetry={cinemas.refresh} /><label className="c-field">Phòng chiếu<select value={roomId ?? ''} disabled={!cinemaId} onChange={(event) => setRoomId(routeId(event.target.value))} required><option value="">Chọn phòng</option>{rooms.data?.filter((room) => room.active !== false).map((room) => <option key={room.id} value={room.id}>{room.name} · {room.seats.length} ghế</option>)}</select></label><Feedback loading={rooms.loading} error={rooms.error} onRetry={rooms.refresh} /></div><label className="c-field">Thời gian bắt đầu<input type="datetime-local" value={starts} onChange={(event) => setStarts(event.target.value)} required /></label><label className="c-field">Giá vé cơ bản (VND)<input type="number" min={0} max={1000000000} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required /></label><div className="c-full-width">{validation && <p className="c-form-error" role="alert">{validation}</p>}<Feedback loading={false} error={mutation.error} /><button className="c-button" disabled={mutation.busy}>{mutation.busy ? 'Đang lưu…' : 'Tạo suất chiếu'}</button></div></form></section>;
}
function transactionMessage(message: string) {
  if (!message.startsWith('{')) return message;
  try {
    const evidence = JSON.parse(message);
    if (!['IPN', 'QUERYDR'].includes(evidence.source) || typeof evidence.reference !== 'string') return message;
    const paidAt = evidence.paidAt ? new Date(evidence.paidAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : 'VNPAY chưa cung cấp';
    let discrepancy = '';
    if (evidence.discrepancy === 'AMOUNT_MISMATCH') discrepancy = ` · Lệch số tiền so với đơn ${formatVnd(evidence.expectedAmount)}`;
    if (evidence.discrepancy === 'SETTLEMENT_CONFLICT') discrepancy = ' · Xung đột giao dịch cần đối soát';
    return `${evidence.source} · Tham chiếu ${evidence.reference} · Mã VNPAY ${evidence.transactionId} · ${formatVnd(evidence.amount)} · Ngân hàng ${evidence.bank ?? 'VNPAY chưa cung cấp'} · Thanh toán lúc ${paidAt} · Mã phản hồi ${evidence.responseCode} · Trạng thái VNPAY ${evidence.gatewayStatus}${discrepancy}`;
  } catch { return message; }
}

export function CinemaShowtimesAdminPage() {
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [saved, setSaved] = useState(false);
  return <><div className="c-admin-heading"><PageHeading eyebrow="LỊCH PHÁT HÀNH" title="Quản lý suất chiếu" description="Mỗi suất chiếu liên kết một bộ phim, một phòng và thời gian phát hành." /><button className="c-button" onClick={() => { setOpen(!open); setSaved(false); }}><Plus size={15} />Tạo suất chiếu</button></div>{saved && <p className="c-admin-success" role="status">Đã tạo suất chiếu.</p>}{open && <CreateShowtime onSaved={() => { setOpen(false); setSaved(true); setRevision(revision + 1); }} onClose={() => setOpen(false)} />}<AdminShowtimeBrowser revision={revision} /></>;
}
function MonitoredSeats({ showtimeId }: { showtimeId: number }) {
  const { token, accountKey } = useCinemaAuth();
  const query = useCinemaQuery(`admin:seat-status:${accountKey}:${showtimeId}`, (signal) => cinemaApi.adminSeats(showtimeId, { token, signal }), 5000);
  const map = query.data?.data;
  return <section className="c-card c-admin-monitored"><div className="c-card-heading"><div><h2>{map ? `${map.showtime.roomName} · Suất ${formatTime(map.showtime.startsAt)}` : `Suất chiếu #${showtimeId}`}</h2><p className="c-muted">{map ? `${map.showtime.cinemaName} · ${formatDate(map.showtime.startsAt)}` : 'Theo dõi trạng thái ghế'}</p></div><button className="c-button c-secondary c-small-button" onClick={query.refresh}><RefreshCw size={13} />Làm mới</button></div><Feedback loading={query.loading} error={query.error} onRetry={query.refresh} />{map && <div className="c-admin-seat-layout"><div><SeatMapView map={map} selected={[]} own={[]} light /><p className="c-admin-note">Cập nhật định kỳ mỗi 5 giây khi trang đang hiển thị.</p></div><aside><h3>Trạng thái ghế</h3><dl className="c-admin-seat-counts">{[{ status: 'TRONG', label: 'Ghế trống' }, { status: 'DANG_GIU', label: 'Đang giữ' }, { status: 'DA_BAN', label: 'Đã bán' }].map((item) => <div key={item.status}><dt>{item.label}</dt><dd>{map.seats.filter((seat) => seat.status === item.status).length}</dd></div>)}</dl><h3>Thời hạn giữ ghế</h3><div className="c-admin-expiries">{map.seats.filter((seat) => seat.status === 'DANG_GIU').map((seat) => <div key={seat.seatId}><strong>{seat.seatName}</strong><span>{seat.expiresAt ? `${formatTime(seat.expiresAt)} · ${formatDate(seat.expiresAt)}` : 'Chưa có thời hạn'}</span></div>)}{!map.seats.some((seat) => seat.status === 'DANG_GIU') && <p className="c-muted">Không có ghế đang giữ.</p>}</div></aside></div>}</section>;
}
export function CinemaSeatsAdminPage() {
  const location = useCinemaLocation();
  const provided = new URLSearchParams(location.search).get('showtimeId');
  const initialId = provided ? routeId(provided) : null;
  const [selected, setSelected] = useState<number | null>(initialId);
  const id = initialId ?? selected;
  return <><PageHeading eyebrow="GIÁM SÁT THỜI GIAN THỰC" title="Trạng thái giữ ghế" description="Theo dõi ghế trống, ghế đang giữ và ghế đã bán theo từng suất chiếu." />{provided && !initialId && <p className="c-form-error" role="alert">Mã suất chiếu trong đường dẫn không hợp lệ. Vui lòng chọn một suất bên dưới.</p>}{id && <MonitoredSeats key={id} showtimeId={id} />}<AdminShowtimeBrowser selectedId={id} onSelect={(showtime) => { setSelected(showtime.id); window.history.replaceState({}, '', `/cinema/admin/seats?showtimeId=${showtime.id}`); window.dispatchEvent(new PopStateEvent('popstate')); }} /></>;
}
function RefundReview({ paymentId, onReviewed }: { paymentId: number; onReviewed: () => void }) {
  const { token } = useCinemaAuth();
  const [receipt, setReceipt] = useState('');
  const mutation = useCinemaMutation();
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try { await mutation.run(signal => cinemaApi.reviewRefund(paymentId, receipt, { token, signal })); onReviewed(); }
    catch { /* shown in feedback */ }
  };
  return <form onSubmit={submit} className="c-admin-form"><label className="c-field">Mã giao dịch hoàn tiền từ VNPAY
    <input value={receipt} required pattern="[1-9][0-9]{0,14}" onChange={e => setReceipt(e.target.value)} /></label>
    <button className="c-button c-secondary" disabled={mutation.busy}>Kiểm chứng biên nhận</button><Feedback error={mutation.error} loading={false} />
  </form>;
}
function TransactionDetails({ bookingId }: { bookingId: number }) {
  const { token, accountKey } = useCinemaAuth();
  const query = useCinemaQuery(`admin:booking-detail:${accountKey}:${bookingId}`, async (signal) => {
    const [booking, steps, tickets] = await Promise.all([cinemaApi.adminBooking(bookingId, { token, signal }), cinemaApi.transactionSteps(bookingId, { token, signal }), cinemaApi.tickets(bookingId, { token, signal })]);
    return { booking: booking.data, steps: steps.data, tickets: tickets.data };
  });
  const mutation = useCinemaMutation();
  const data = query.data;
  return <section className="c-card"><div className="c-card-heading"><h2>{data?.booking.bookingCode || `Đặt vé #${bookingId}`}</h2><button className="c-button c-secondary c-small-button" onClick={query.refresh}><RefreshCw size={12} />Làm mới</button></div><Feedback loading={query.loading} error={query.error} onRetry={query.refresh} />{data && <><BookingDetails booking={data.booking} /><h3>Thanh toán</h3><Feedback error={mutation.error} loading={false} /><div className="c-admin-payment-records">{data.booking.payments.map((payment) => <div key={payment.id}><strong>{payment.paymentReference}</strong><StatusBadge status={payment.status} /><span>{formatVnd(payment.amount)}</span>{payment.provider === 'vnpay' && <button className="c-button c-secondary" disabled={mutation.busy} onClick={() => void mutation.run(signal => cinemaApi.queryPayment(payment.id, { token, signal })).then(query.refresh).catch(() => {})}>Tra cứu VNPAY</button>}{payment.provider === 'vnpay' && payment.status === 'CHO_HOAN_TIEN' && <RefundReview paymentId={payment.id} onReviewed={query.refresh} />}{payment.refundReference && <small>Hoàn tiền: {payment.refundReference}</small>}</div>)}{!data.booking.payments.length && <p className="c-muted">Chưa có yêu cầu thanh toán.</p>}</div><h3>Tiến trình giao dịch</h3><ol className="c-admin-timeline">{data.steps.map((step) => <li key={step.id}><div><strong>{step.step}</strong><StatusBadge status={step.status} /></div><small>{formatTime(step.createdAt)} · {formatDate(step.createdAt)}{step.action === 'BU_TRU' ? ' · Bù trừ' : ''}</small>{step.message && <p>{transactionMessage(step.message)}</p>}</li>)}</ol>{!data.steps.length && <p className="c-muted">Chưa có bước xử lý được ghi nhận.</p>}<h3>Vé đã phát hành</h3>{(data.booking.status === 'DA_THANH_TOAN' || data.booking.status === 'HOAN_TAT') && data.tickets.length ? <div className="c-admin-ticket-records">{data.tickets.map((ticket) => <div key={ticket.id}><strong>{ticket.ticketCode}</strong><span>Ghế {ticket.seatName}</span><StatusBadge status={ticket.status} /></div>)}</div> : <p className="c-muted">Không có vé hợp lệ để hiển thị cho trạng thái giao dịch hiện tại.</p>}</>}</section>;
}
function OutboxMonitor() {
  const mutation = useCinemaMutation();
  const { token, accountKey } = useCinemaAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<OutboxQuery['status']>();
  const query = useCinemaQuery(`admin:outbox:${accountKey}:${page}:${status}`, (signal) => cinemaApi.outbox({ page, limit: 20, ...(status ? { status } : {}) }, { token, signal }));
  return <section className="c-card"><div className="c-card-heading"><div><h2>Theo dõi xử lý vé & hoàn tiền</h2><Feedback error={mutation.error} loading={false} /><p className="c-muted">Tác vụ phát hành vé, hoàn tiền và các lần xử lý lại</p></div><label className="c-field">Trạng thái<select value={status || ''} onChange={(event) => { const value = outboxStatusSchema.safeParse(event.target.value); setStatus(value.success ? value.data : undefined); setPage(1); }}><option value="">Tất cả</option><option value="CHO">Đang chờ</option><option value="DANG_XU_LY">Đang xử lý</option><option value="THAT_BAI">Thất bại</option><option value="HOAN_TAT">Hoàn tất</option></select></label><button className="c-button c-secondary c-small-button" onClick={query.refresh}><RefreshCw size={12} />Làm mới</button></div><Feedback loading={query.loading} error={query.error} empty={query.data?.data.length === 0} onRetry={query.refresh} />{!!query.data?.data.length && <div className="c-table-wrap"><table className="c-table"><thead><tr><th>Mã tác vụ / Đặt vé</th><th>Loại</th><th>Trạng thái</th><th>Số lần xử lý</th><th>Lỗi thủ tục</th><th>Lần thử tiếp</th><th>Khóa đến</th><th>Đối soát</th><th>Thông tin lỗi</th></tr></thead><tbody>{query.data.data.map((item) => <tr key={item.id}><td>#{item.id}<small>Đặt vé #{item.bookingId}</small></td><td>{item.type === 'PHAT_HANH_VE' ? 'Phát hành vé' : 'Hoàn tiền'}</td><td><StatusBadge status={item.status} /></td><td>{item.attempts}</td><td>{item.procedureFailures ?? 'Chưa có dữ liệu'}</td><td>{formatTime(item.retryAt)}<small>{formatDate(item.retryAt)}</small></td><td>{item.lockedUntil ? `${formatTime(item.lockedUntil)} · ${formatDate(item.lockedUntil)}` : '—'}</td><td>{item.requiresReview ? <span className="c-badge c-badge-warning">Cần kiểm tra</span> : '—'}</td><td className="c-admin-error-cell">{item.lastError || '—'}{item.type === 'PHAT_HANH_VE' && item.status === 'THAT_BAI' && <button className="c-button c-secondary" disabled={mutation.busy} onClick={() => void mutation.run(signal => cinemaApi.retryIssue(item.id, { token, signal })).then(query.refresh).catch(() => {})}>Thử phát hành lại</button>}</td></tr>)}</tbody></table></div>}<PaginationControls pagination={query.data?.pagination} onPage={setPage} /></section>;
}
export function CinemaBookingsAdminPage() {
  const { token, accountKey } = useCinemaAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [reference, setReference] = useState('');
  const query = useCinemaQuery(`admin:bookings:${accountKey}:${page}:${status}:${reference}`, (signal) =>
    cinemaApi.adminBookings({ page, limit: 20, ...(status && { status }), ...(reference && { reference }) }, { token, signal }));
  return <><div className="c-admin-heading"><PageHeading eyebrow="GIAO DỊCH NHIỀU BƯỚC" title="Quản lý giao dịch & vé" description="Tra cứu giữ ghế, thanh toán, phát hành vé và lịch sử bù trừ." /><button className="c-button c-secondary" onClick={query.refresh}><RefreshCw size={14} />Làm mới</button></div><CinemaTicketScanner /><div className={`c-admin-transactions-layout ${selected ? 'c-admin-detail-open' : ''}`}><section className="c-card"><div className="c-card-heading"><div><h2>Danh sách giao dịch</h2><p className="c-muted">{query.data?.pagination ? `${query.data.pagination.total} giao dịch` : 'Dữ liệu đặt vé'}</p></div>
    <form className="c-admin-toolbar" onSubmit={(event) => { event.preventDefault(); setReference(draft.trim()); setSelected(null); setPage(1); }}>
      <input className="c-input" type="search" aria-label="Mã đặt vé, vé hoặc giao dịch" placeholder="Mã đặt vé, vé hoặc giao dịch" value={draft} maxLength={128} onChange={(event) => setDraft(event.target.value)} />
      <button className="c-button c-secondary">Tra cứu</button>
    </form><label className="c-field">Trạng thái<select value={status} onChange={(event) => { const result = bookingStatusSchema.safeParse(event.target.value); setStatus(result.success ? result.data : ''); setPage(1); }}><option value="">Tất cả</option>{bookingStatusSchema.options.map((value) => <option value={value} key={value}>{({ KHOI_TAO: 'Khởi tạo', CHO_THANH_TOAN: 'Chờ thanh toán', DA_THANH_TOAN: 'Đã thanh toán', HOAN_TAT: 'Hoàn tất', THAT_BAI: 'Thất bại', HET_HAN: 'Hết hạn', DA_HUY: 'Đã hủy', CHO_HOAN_TIEN: 'Chờ hoàn tiền', DA_HOAN_TIEN: 'Đã hoàn tiền' })[value]}</option>)}</select></label></div><Feedback loading={query.loading} error={query.error} empty={query.data?.data.length === 0} onRetry={query.refresh} />{!!query.data?.data.length && <div className="c-table-wrap"><table className="c-table"><thead><tr><th>Mã đặt vé</th><th>Phim / Ghế</th><th>Số tiền</th><th>Đặt vé</th><th>Thanh toán</th><th>Vé</th><th></th></tr></thead><tbody>{query.data.data.map((booking) => <tr key={booking.bookingId} className={selected === booking.bookingId ? 'c-admin-selected-row' : ''}><td><strong>{booking.bookingCode}</strong></td><td>{booking.movieTitle}<small>{booking.selectedSeats.map((seat) => seat.seatName).join(', ')}</small></td><td>{formatVnd(booking.totalAmount)}</td><td><StatusBadge status={booking.status} /></td><td>{booking.paymentStatus ? <StatusBadge status={booking.paymentStatus} /> : '—'}</td><td>{booking.issuedTicketCount ?? 0}</td><td><button className="c-button c-secondary c-small-button" onClick={() => setSelected(booking.bookingId)}>Chi tiết <ArrowRight size={11} /></button></td></tr>)}</tbody></table></div>}<PaginationControls pagination={query.data?.pagination} onPage={setPage} /></section>{selected && <div className="c-admin-detail-column"><button className="c-button c-secondary c-small-button" onClick={() => setSelected(null)}>Đóng chi tiết</button><TransactionDetails key={selected} bookingId={selected} /></div>}</div><OutboxMonitor /></>;
}
