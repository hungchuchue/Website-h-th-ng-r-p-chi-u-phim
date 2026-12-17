import { useState, type MouseEvent, type ReactNode } from 'react';
import { ArrowRight, ArrowLeft, Check, Film, LoaderCircle, LogOut, Menu, X } from 'lucide-react';
import type { Account, Movie, Pagination, SeatMap } from '../lib/cinema-schemas.ts';
import { formatVnd } from '../utils/cinema-time.ts';
import { compareSeatRows, seatVisualState, seatStateLabels, seatTypeLabels } from '../utils/cinema-seats.ts';
import { isCinemaPath, navigate } from '../utils/cinema-routing.ts';

export function CinemaLink({ href, children, className = '' }: { href: string; children: ReactNode; className?: string }) {
  const visit = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = new URL(href, window.location.origin);
    if (target.origin !== window.location.origin || !isCinemaPath(target.pathname)) return;
    event.preventDefault(); navigate(href);
    const hash = target.hash;
    if (hash) window.requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }));
  };
  return <a href={href} className={className} onClick={visit}>{children}</a>;
}
export function CinemaBrand({ admin = false }: { admin?: boolean }) {
  return <span className="c-brand"><span className="c-brand-mark">T</span><span><strong>TROOND</strong><small>CINEMA{admin ? ' ADMIN' : ''}</small></span></span>;
}
export function CinemaHeader({ account, onLogout }: { account: Account | null; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const path = window.location.pathname;
  return <header className="c-header"><div className="c-header-inner"><CinemaLink href="/cinema" className="c-brand-link"><CinemaBrand /></CinemaLink>
    <button className="c-menu-button" type="button" aria-label={open ? 'Đóng điều hướng' : 'Mở điều hướng'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={22} /> : <Menu size={22} />}</button>
    <nav className={`c-navigation ${open ? 'c-open' : ''}`} aria-label="Điều hướng chính" onClick={() => setOpen(false)}><CinemaLink href="/cinema" className={path === '/cinema' || path === '/cinema/' ? 'c-active' : ''}>Trang chủ</CinemaLink><CinemaLink href="/cinema#movies" className={path.includes('/movies') || path.includes('/showtimes') ? 'c-active' : ''}>Phim & lịch chiếu</CinemaLink><CinemaLink href="/cinema/history" className={path.includes('/history') ? 'c-active' : ''}>Vé của tôi</CinemaLink>{account?.role === 'ADMIN' && <CinemaLink href="/cinema/admin">Quản trị</CinemaLink>}</nav>
    <div className="c-header-account"><span className="c-club">TROOND CLUB</span>{account ? <><span className="c-account-name">{account.displayName}</span><button className="c-icon-button" onClick={onLogout} title="Đăng xuất" aria-label="Đăng xuất"><LogOut size={17} /></button></> : <CinemaLink href="/cinema/auth" className="c-account-button">Tài khoản</CinemaLink>}</div>
  </div></header>;
}
export function CinemaFooter() {
  return <footer className="c-footer"><span>© {new Date().getFullYear()} TROOND Cinema</span><span>Đặt vé · Giữ ghế · Thanh toán · Vé điện tử</span></footer>;
}
export function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return <div className="c-page-heading"><p className="c-eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="c-muted">{description}</p>}</div>;
}
export function Feedback({ error, loading, empty = false, onRetry }: { error: Error | null; loading: boolean; empty?: boolean; onRetry?: () => void }) {
  if (loading) return <div className="c-feedback" role="status"><LoaderCircle className="c-spin" size={23} /><span>Đang tải thông tin…</span></div>;
  if (error) return <div className="c-feedback c-feedback-error" role="alert"><span className="c-feedback-icon"><Film size={22} /></span><div><strong>Chưa thể tải thông tin</strong><p>{error.message}</p></div>{onRetry && <button className="c-button c-secondary" onClick={onRetry}>Thử lại</button>}</div>;
  if (empty) return <div className="c-feedback c-feedback-empty"><Film size={26} /><div><strong>Chưa có thông tin</strong><p>Vui lòng quay lại sau hoặc chọn điều kiện khác.</p></div></div>;
  return null;
}
const statuses: Record<string, string> = {
  DANG_CHIEU: 'Đang chiếu', SAP_CHIEU: 'Sắp chiếu', NGUNG: 'Ngừng chiếu', NGUNG_CHIEU: 'Ngừng chiếu', MO_BAN: 'Đang mở bán', DONG_BAN: 'Đóng bán', HUY: 'Đã hủy', DONG: 'Đã đóng',
  TRONG: 'Ghế trống', DANG_GIU: 'Đang giữ', DA_BAN: 'Đã bán', CHO_THANH_TOAN: 'Chờ thanh toán',
  DA_THANH_TOAN: 'Đã thanh toán', HOAN_TAT: 'Hoàn tất', THAT_BAI: 'Thất bại', HET_HAN: 'Hết hạn',
  KHOI_TAO: 'Khởi tạo', BAT_DAU: 'Bắt đầu', DANG_XU_LY: 'Đang xử lý', DA_HOAN: 'Đã hoàn tiền', DA_SU_DUNG: 'Đã sử dụng', DA_HUY: 'Đã hủy', CHO_HOAN_TIEN: 'Chờ hoàn tiền', DA_HOAN_TIEN: 'Đã hoàn tiền', CHO: 'Đang chờ',
  THANH_CONG: 'Thành công', DA_PHAT_HANH: 'Đã phát hành', HOP_LE: 'Vé hợp lệ', ISSUED: 'Đã phát hành', PENDING: 'Đang chờ',
  PROCESSING: 'Đang xử lý', COMPLETED: 'Hoàn tất', FAILED: 'Thất bại', RETRY: 'Chờ thử lại',
};
export function StatusBadge({ status }: { status: string }) {
  const tone = ['THAT_BAI', 'HET_HAN', 'DA_HUY', 'FAILED', 'NGUNG_CHIEU', 'NGUNG', 'DONG', 'DONG_BAN', 'HUY'].includes(status) ? 'danger' : ['KHOI_TAO', 'BAT_DAU', 'DANG_XU_LY', 'SAP_CHIEU', 'CHO_THANH_TOAN', 'CHO_HOAN_TIEN', 'CHO', 'PENDING', 'PROCESSING', 'DANG_GIU', 'RETRY'].includes(status) ? 'warning' : 'success';
  return <span className={`c-badge c-badge-${tone}`}>{statuses[status] || status}</span>;
}
export function MoviePoster({ movie, className = '' }: { movie: { title: string; posterUrl: string | null }; className?: string }) {
  const [failedUrl, setFailedUrl] = useState('');
  return <div className={`c-poster ${className}`}>
    {movie.posterUrl && failedUrl !== movie.posterUrl ? <img src={movie.posterUrl} alt={`Áp phích ${movie.title}`} loading="lazy" onError={() => setFailedUrl(movie.posterUrl ?? '')} /> : <><span className="c-poster-star" aria-hidden="true">✦</span><div className="c-poster-title"><small>TROOND CINEMA PRESENTS</small><strong>{movie.title}</strong></div></>}
  </div>;
}
export function MovieCard({ movie }: { movie: Movie }) {
  return <article className="c-movie-card"><CinemaLink href={`/cinema/movies/${movie.id}`} className="c-poster-link"><MoviePoster movie={movie} /></CinemaLink><h3><CinemaLink href={`/cinema/movies/${movie.id}`}>{movie.title}</CinemaLink></h3><div className="c-movie-meta"><span>{movie.genres ?? 'Chưa cập nhật thể loại'}</span><span>{movie.duration} phút</span></div><CinemaLink href={`/cinema/movies/${movie.id}`} className="c-button">Xem chi tiết / Đặt vé <ArrowRight size={15} /></CinemaLink></article>;
}
export function BookingSteps({ step }: { step: number }) {
  return <ol className="c-booking-steps" aria-label="Tiến trình đặt vé">{['Chọn suất chiếu', 'Chọn ghế', 'Thanh toán', 'Nhận vé'].map((label, index) => <li key={label} className={index + 1 <= step ? 'c-step-active' : ''} aria-current={index + 1 === step ? 'step' : undefined}><span>{index + 1 < step ? <Check size={12} /> : index + 1}</span><strong>{label}</strong></li>)}</ol>;
}
export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) { return <section className={`c-card ${className}`}>{children}</section>; }
export function PaginationControls({ pagination, onPage }: { pagination: Pagination | undefined; onPage: (n: number) => void }) {
  if (!pagination || pagination.total <= pagination.limit) return null;
  const pages = Math.ceil(pagination.total / pagination.limit);
  return <nav className="c-pagination" aria-label="Phân trang"><button className="c-button c-secondary" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}><ArrowLeft size={15} /> Trước</button><span>Trang {pagination.page} / {pages}</span><button className="c-button c-secondary" disabled={pagination.page >= pages} onClick={() => onPage(pagination.page + 1)}>Sau <ArrowRight size={15} /></button></nav>;
}
export function SeatMapView({ map, selected, own, onToggle, light = false }: { map: SeatMap; selected: number[]; own: number[]; onToggle?: (id: number) => void; light?: boolean }) {
  const rows = [...new Set(map.seats.map((seat) => seat.row))].sort(compareSeatRows);
  const columns = Math.max(1, ...map.seats.map((seat) => seat.number));
  return <div className={`c-seat-map ${light ? 'c-seat-light' : ''}`}><div className="c-screen"><span>MÀN HÌNH</span></div><div className="c-seat-overflow"><div className="c-seat-rows">{rows.map((row) => <div className="c-seat-row" key={row} style={{ gridTemplateColumns: `repeat(${columns}, var(--c-seat-size, 43px))` }}>{map.seats.filter((seat) => seat.row === row).sort((a, b) => a.number - b.number).map((seat) => {
    const state = seatVisualState(seat.status, selected.includes(seat.seatId), own.includes(seat.seatId));
    return <button className={`c-seat c-seat-${state}`} key={seat.seatId} style={{ gridColumn: seat.number }} type="button" title={`${seat.seatName} · ${seatTypeLabels[seat.type]} · ${formatVnd(seat.price)}`} disabled={!onToggle || seat.status !== 'TRONG'} aria-pressed={state === 'selected'} aria-label={`Ghế ${seat.seatName}: ${seatStateLabels[state]}, ${seatTypeLabels[seat.type]}, ${formatVnd(seat.price)}`} onClick={() => onToggle?.(seat.seatId)}>{seat.seatName}</button>;
  })}</div>)}</div></div><div className="c-seat-legend">{Object.entries(seatStateLabels).map(([state, label]) => <span key={state}><i className={`c-seat-${state}`} />{label}</span>)}</div></div>;
}
