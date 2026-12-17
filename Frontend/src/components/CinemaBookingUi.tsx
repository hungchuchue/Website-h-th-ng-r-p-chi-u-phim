import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Clock3, TicketCheck } from 'lucide-react';
import type { Booking, Ticket } from '../lib/cinema-schemas.ts';
import { formatDate, formatTime, formatVnd, countdownLabel } from '../utils/cinema-time.ts';
import { StatusBadge } from './CinemaUi';

export function BookingDetails({ booking }: { booking: Booking }) {
  return <dl className="c-detail-list">
    <div><dt>Mã đặt vé</dt><dd>{booking.bookingCode}</dd></div>
    {booking.movieTitle && <div><dt>Phim</dt><dd>{booking.movieTitle}</dd></div>}
    {booking.cinemaName && <div><dt>Rạp / Phòng</dt><dd>{booking.cinemaName} / {booking.roomName}</dd></div>}
    {booking.startsAt && <div><dt>Suất chiếu</dt><dd>{formatTime(booking.startsAt)} · {formatDate(booking.startsAt)}</dd></div>}
    <div><dt>Ghế yêu cầu</dt><dd>{booking.selectedSeats.map((s) => s.seatName).join(', ') || '—'}</dd></div>
    <div><dt>Trạng thái</dt><dd><StatusBadge status={booking.status} /></dd></div>
    <div className="c-total"><dt>Tổng tiền</dt><dd>{formatVnd(booking.totalAmount)}</dd></div>
  </dl>;
}
export function HoldCountdown({ seconds, synchronized }: { seconds: number; synchronized: boolean }) {
  return <div className="c-hold-clock" role="timer" aria-label="Thời gian giữ ghế còn lại">
    <div><Clock3 size={17} /><span><strong>Thời gian còn lại</strong><small>Hoàn tất thanh toán trong thời gian giữ ghế</small></span></div>
    <strong>{synchronized ? countdownLabel(seconds) : 'Đang đồng bộ'}</strong>
  </div>;
}
export function IssuedTicket({ ticket }: { ticket: Ticket }) {
  const [qr, setQr] = useState('');
  const [qrError, setQrError] = useState(false);
  useEffect(() => {
    let active = true;
    setQr(''); setQrError(false);
    if (ticket.status !== 'HOP_LE') return () => { active = false; };
    void QRCode.toDataURL(ticket.qrToken, { width: 240, margin: 4, errorCorrectionLevel: 'M' }).then((url) => { if (active) setQr(url); }).catch(() => { if (active) setQrError(true); });
    return () => { active = false; };
  }, [ticket.qrToken, ticket.status]);
  return <article className="c-issued-ticket">
    <section><p className="c-eyebrow"><TicketCheck size={15} /> TROOND E-TICKET</p><h2>{ticket.movieTitle}</h2>
      <dl className="c-detail-list">
        <div><dt>Mã vé</dt><dd>{ticket.ticketCode}</dd></div>
        <div><dt>Suất chiếu</dt><dd>{formatDate(ticket.startsAt)} · {formatTime(ticket.startsAt)}</dd></div>
        <div><dt>Cụm rạp / Phòng</dt><dd>{ticket.cinemaName} · {ticket.roomName}</dd></div>
        <div><dt>Ghế</dt><dd>{ticket.seatName}</dd></div>
        <div><dt>Trạng thái</dt><dd><StatusBadge status={ticket.status} /></dd></div>
        <div className="c-total"><dt>Giá vé</dt><dd>{formatVnd(ticket.price)}</dd></div>
      </dl>
    </section>
    <aside>{ticket.status !== 'HOP_LE' ? <p>{ticket.status === 'DA_SU_DUNG' ? 'Vé đã được sử dụng.' : 'Vé đã hủy.'}</p> : qr ? <img src={qr} alt={`Mã QR vé ${ticket.ticketCode}`} width={200} height={200} /> : <p>{qrError ? 'Không thể hiển thị QR. Vui lòng tải lại vé.' : 'Đang tạo mã QR…'}</p>}<strong>{ticket.seatName}</strong><small>{ticket.status === 'HOP_LE' ? 'Đưa vé tại cửa soát vé' : 'Mã QR không còn hiệu lực'}</small></aside>
  </article>;
}
