import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { CinemaAuthProvider, useCinemaAuth } from './hooks/useCinemaAuth.tsx';
import { useCinemaLocation } from './hooks/useCinemaLocation.ts';
import { matchCinemaRoute, routeAccess, hasCinemaAccess, navigate, safeReturnTo, type CinemaRoute } from './utils/cinema-routing.ts';
import { CinemaHeader, CinemaFooter, CinemaLink, Feedback, PageHeading } from './components/CinemaUi';
import { CinemaAuthPage } from './pages/CinemaAuthPage';
import { CinemaHomePage } from './pages/CinemaHomePage';
import { CinemaMoviePage } from './pages/CinemaMoviePage';
import { CinemaSchedulePage } from './pages/CinemaSchedulePage';
import { CinemaSeatsPage } from './pages/CinemaSeatsPage';
import { CinemaPaymentPage } from './pages/CinemaPaymentPage';
import { CinemaTicketsPage } from './pages/CinemaTicketsPage';
import { CinemaResultPage } from './pages/CinemaResultPage';
import { CinemaHistoryPage } from './pages/CinemaHistoryPage';
import './cinema.css';
import './cinema-booking.css';
import { CinemaErrorBoundary } from './components/CinemaErrorBoundary';

const loadAdmin = () => import('./pages/CinemaAdminPages');
const CinemaAdminLayout = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaAdminLayout })));
const CinemaDashboardPage = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaDashboardPage })));
const CinemaMoviesAdminPage = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaMoviesAdminPage })));
const CinemaCinemasAdminPage = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaCinemasAdminPage })));
const CinemaShowtimesAdminPage = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaShowtimesAdminPage })));
const CinemaSeatsAdminPage = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaSeatsAdminPage })));
const CinemaBookingsAdminPage = lazy(() => loadAdmin().then((module) => ({ default: module.CinemaBookingsAdminPage })));

function Protected({ route, children }: { route: CinemaRoute; children: ReactNode }) {
  const auth = useCinemaAuth();
  const access = routeAccess(route);
  const allowed = hasCinemaAccess(auth.account?.role ?? null, access);
  useEffect(() => {
    if (access !== 'PUBLIC' && !auth.loading && !auth.account && !auth.error) {
      // StrictMode may replay this effect after the first redirect already changed the URL.
      if (routeAccess(matchCinemaRoute(window.location.pathname, window.location.search)) === 'PUBLIC') return;
      const returnTo = safeReturnTo(window.location.pathname + window.location.search);
      navigate(`/cinema/auth?${new URLSearchParams({ ...(access === 'ADMIN' ? { accountType: 'ADMIN' } : {}), returnTo })}`, true);
    }
  }, [access, auth.loading, auth.account, auth.error]);
  if (access === 'PUBLIC') return children;
  if (auth.loading) return <Feedback loading error={null} />;
  if (auth.error) return <section className="c-card"><PageHeading eyebrow="TÀI KHOẢN" title="Chưa thể xác minh phiên đăng nhập" /><Feedback error={auth.error} loading={false} onRetry={auth.retry} /><button className="c-button c-secondary" onClick={auth.logout}>Đăng nhập lại</button></section>;
  if (!auth.account) return <Feedback loading error={null} />;
  if (!allowed) return <section className="c-card c-empty"><ShieldAlert size={40} /><PageHeading eyebrow="QUYỀN TRUY CẬP" title="Tài khoản không có quyền truy cập" description={access === 'CUSTOMER' ? 'Vui lòng dùng tài khoản khách hàng để đặt vé.' : 'Trang này dành cho tài khoản quản trị Cinema.'} /><CinemaLink href="/cinema" className="c-button">Về trang chủ</CinemaLink></section>;
  return children;
}

function Outlet({ route }: { route: CinemaRoute }) {
  switch (route.page) {
    case 'home': return <CinemaHomePage />;
    case 'auth': return <CinemaAuthPage key={route.admin ? 'admin' : 'customer'} admin={route.admin} returnTo={route.returnTo} />;
    case 'movie': return <CinemaMoviePage key={route.movieId} movieId={route.movieId} />;
    case 'schedule': return <CinemaSchedulePage key={route.movieId} movieId={route.movieId} />;
    case 'seats': return <CinemaSeatsPage key={route.showtimeId} showtimeId={route.showtimeId} />;
    case 'payment': return <CinemaPaymentPage key={route.bookingId} bookingId={route.bookingId} />;
    case 'tickets': return <CinemaTicketsPage key={route.bookingId} bookingId={route.bookingId} />;
    case 'result': return <CinemaResultPage key={route.bookingId} bookingId={route.bookingId} />;
    case 'history': return <CinemaHistoryPage />;
    case 'admin-dashboard': return <CinemaDashboardPage />;
    case 'admin-movies': return <CinemaMoviesAdminPage />;
    case 'admin-cinemas': return <CinemaCinemasAdminPage />;
    case 'admin-showtimes': return <CinemaShowtimesAdminPage />;
    case 'admin-seats': return <CinemaSeatsAdminPage />;
    case 'admin-bookings': return <CinemaBookingsAdminPage />;
    default: return <section className="c-card c-empty"><PageHeading eyebrow="404" title="Không tìm thấy trang" description="Đường dẫn này không còn tồn tại. Hãy tiếp tục khám phá những bộ phim đang chiếu." /><CinemaLink href="/cinema" className="c-button">Về trang chủ</CinemaLink></section>;
  }
}
function CinemaShell() {
  const location = useCinemaLocation();
  const route = matchCinemaRoute(location.pathname, location.search);
  const auth = useCinemaAuth();
  const admin = route.page.startsWith('admin-') && auth.account?.role === 'ADMIN';
  useEffect(() => {
    document.title = 'TROOND Cinema · Đặt vé xem phim';
    document.documentElement.lang = 'vi';
  }, []);
  const content = <Protected route={route}><Outlet route={route} /></Protected>;
  return <div className={`cinema-app${admin ? ' c-admin' : ''}`}><a className="c-skip" href="#cinema-content">Đến nội dung chính</a>{admin ? <CinemaAdminLayout>{content}</CinemaAdminLayout> : <><CinemaHeader account={auth.account} onLogout={auth.logout} /><main id="cinema-content" className={`c-main${route.page === 'auth' ? ' c-auth-main' : ''}`}>{content}</main><CinemaFooter /></>}</div>;
}
export default function CinemaApp() { return <CinemaErrorBoundary><CinemaAuthProvider><Suspense fallback={<div className="cinema-app"><Feedback loading error={null} /></div>}><CinemaShell /></Suspense></CinemaAuthProvider></CinemaErrorBoundary>; }
