import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Building2, CalendarDays, Film, LayoutDashboard, LogOut, Menu, Ticket, Armchair, X } from 'lucide-react';
import { CinemaBrand, CinemaLink, Feedback, PageHeading, StatusBadge } from '../components/CinemaUi';
import { cinemaApi } from '../lib/cinema-api.ts';
import { useCinemaAuth } from '../hooks/useCinemaAuth.tsx';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { formatVnd } from '../utils/cinema-time.ts';
import '../cinema-admin.css';

export { CinemaMoviesAdminPage, CinemaCinemasAdminPage } from './CinemaAdminCatalog';
export { CinemaShowtimesAdminPage, CinemaSeatsAdminPage, CinemaBookingsAdminPage } from './CinemaAdminOperations';

const links = [
  { href: '/cinema/admin', title: 'Tổng quan', icon: LayoutDashboard },
  { href: '/cinema/admin/movies', title: 'Quản lý phim', icon: Film },
  { href: '/cinema/admin/cinemas', title: 'Cụm rạp & phòng', icon: Building2 },
  { href: '/cinema/admin/showtimes', title: 'Suất chiếu', icon: CalendarDays },
  { href: '/cinema/admin/seats', title: 'Trạng thái ghế', icon: Armchair },
  { href: '/cinema/admin/bookings', title: 'Giao dịch & vé', icon: Ticket },
];
export function CinemaAdminLayout({ children }: { children: ReactNode }) {
  const { account, logout } = useCinemaAuth();
  const [open, setOpen] = useState(false);
  const path = window.location.pathname;
  const title = links.find((link) => link.href === path)?.title || 'Quản trị';
  return <div className={`c-admin-shell ${open ? 'c-admin-menu-open' : ''}`}><aside className="c-admin-sidebar"><CinemaLink href="/cinema/admin" className="c-admin-brand"><CinemaBrand admin /></CinemaLink><p className="c-admin-nav-label">ĐIỀU HƯỚNG QUẢN TRỊ</p><nav aria-label="Quản trị Cinema" onClick={() => setOpen(false)}>{links.map(({ href, title: label, icon: Icon }) => <CinemaLink href={href} className={href === path ? 'c-admin-nav-active' : ''} key={href}><Icon size={16} /><span>{label}</span></CinemaLink>)}</nav><p className="c-admin-nav-label">HỆ THỐNG</p><CinemaLink href="/cinema" className="c-admin-return"><ArrowUpRight size={16} />Trở về website</CinemaLink><button className="c-admin-return" onClick={logout}><LogOut size={16} />Đăng xuất</button><div className="c-admin-sidebar-note">TROOND CINEMA<br />Quản lý rạp, lịch chiếu và giao dịch.</div></aside>{open && <button className="c-admin-overlay" onClick={() => setOpen(false)} aria-label="Đóng điều hướng quản trị" />}<div className="c-admin-workspace"><header className="c-admin-topbar"><button className="c-admin-menu-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Đóng điều hướng' : 'Mở điều hướng'}>{open ? <X size={20} /> : <Menu size={20} />}</button><span>TROOND Cinema / Quản trị / <strong>{title}</strong></span><div className="c-admin-identity"><span><i />Quản trị viên</span><b title={account?.role === 'ADMIN' ? account.username : account?.email}>{(account?.displayName || 'AD').slice(0, 2).toUpperCase()}</b></div></header><main className="c-admin-main" id="cinema-content">{children}</main></div></div>;
}
export function CinemaDashboardPage() {
  const { token, accountKey } = useCinemaAuth();
  const query = useCinemaQuery(`dashboard:${accountKey}`, (signal) => cinemaApi.dashboard({ token, signal }));
  const data = query.data?.data;
  const total = data?.bookingsByStatus.reduce((sum, item) => sum + item.count, 0) ?? 0;
  return <><PageHeading eyebrow="TỔNG QUAN VẬN HÀNH" title="Dashboard điều hành" description="Theo dõi tình hình đặt vé và phát hành vé của hệ thống." /><Feedback loading={query.loading} error={query.error} onRetry={query.refresh} />{data && <><div className="c-admin-metrics">{[{ label: 'Tổng đơn đặt vé', value: total.toLocaleString('vi-VN'), note: 'Tất cả trạng thái' }, ...(data.statistics ? [
    { label: 'Tổng phim', value: data.statistics.movies, note: 'Phim' },
    { label: 'Cụm rạp', value: data.statistics.cinemas, note: 'Cụm rạp' },
    { label: 'Phòng chiếu', value: data.statistics.rooms, note: 'Phòng' },
    { label: 'Suất chiếu', value: data.statistics.showtimes, note: 'Suất' },
    { label: 'Doanh thu VNPAY Sandbox', value: formatVnd(data.statistics.sandboxRevenue), note: data.currency },
    { label: 'Tổng tiền simulator', value: formatVnd(data.statistics.simulatorRevenue), note: data.currency },
  ] : [{ label: 'Doanh thu', value: formatVnd(data.revenue), note: data.currency }]), { label: 'Đã phát hành vé', value: data.issuedTickets.toLocaleString('vi-VN'), note: 'Vé điện tử' }, { label: 'Tác vụ cần theo dõi', value: data.failedOutboxEvents.toLocaleString('vi-VN'), note: 'Tác vụ xử lý chưa thành công' }].map((item) => <article className="c-card c-admin-metric" key={item.label}><span>{item.label}</span><strong>{item.value}</strong><small>{item.note}</small></article>)}</div><div className="c-admin-dashboard-grid"><section className="c-card"><div className="c-card-heading"><div><h2>Trạng thái đặt vé</h2><p className="c-muted">Phân bố giao dịch hiện tại</p></div><span className="c-badge c-badge-neutral">{total} giao dịch</span></div><div className="c-admin-status-chart">{data.bookingsByStatus.map((item) => <div className="c-admin-status-row" key={item.status}><StatusBadge status={item.status} /><div><span style={{ width: `${total ? item.count / total * 100 : 0}%` }} /></div><strong>{item.count.toLocaleString('vi-VN')}</strong></div>)}</div>{!data.bookingsByStatus.length && <Feedback loading={false} error={null} empty />}</section> {data.statistics && <section className="c-card"><h2>Trạng thái thanh toán</h2>{data.statistics.paymentsByStatus.map(item =>
    <div className="c-admin-status-row" key={item.status}><StatusBadge status={item.status} /><strong>{item.count}</strong></div>)}
    {!data.statistics.paymentsByStatus.length && <Feedback loading={false} error={null} empty />}</section>}
    <section className="c-card"><div className="c-card-heading"><h2>Điều hướng nhanh</h2></div><div className="c-admin-quicklinks">{links.slice(1).map(({ href, title, icon: Icon }) => <CinemaLink href={href} key={href}><Icon size={19} /><span>{title}</span><ArrowUpRight size={16} /></CinemaLink>)}</div></section></div></>}</>;
}
