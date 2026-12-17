export type CinemaRoute =
  | { page: 'home' | 'history' | 'admin-dashboard' | 'admin-movies' | 'admin-cinemas' | 'admin-showtimes' | 'admin-seats' | 'admin-bookings' | 'not-found' }
  | { page: 'auth'; admin: boolean; returnTo: string }
  | { page: 'movie' | 'schedule'; movieId: number }
  | { page: 'seats'; showtimeId: number }
  | { page: 'payment' | 'tickets' | 'result'; bookingId: number };

export function isCinemaPath(path: string): boolean {
  return path === '/cinema' || path.startsWith('/cinema/');
}

export function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return '/cinema';
  try {
    const url = new URL(value, 'https://cinema.invalid');
    if (url.origin !== 'https://cinema.invalid' || !isCinemaPath(url.pathname) || url.pathname === '/cinema/auth') return '/cinema';
    return url.pathname + url.search + url.hash;
  } catch { return '/cinema'; }
}

export function routeId(value: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id <= 2147483647 ? id : null;
}

export function matchCinemaRoute(pathname: string, search = ''): CinemaRoute {
  const path = pathname.replace(/\/$/, '');
  const query = new URLSearchParams(search);
  if (path === '/cinema') return { page: 'home' };
  if (path === '/cinema/auth') return { page: 'auth', admin: query.get('accountType') === 'ADMIN', returnTo: safeReturnTo(query.get('returnTo')) };
  if (path === '/cinema/history') return { page: 'history' };
  const adminRoutes = {
    '/cinema/admin': 'admin-dashboard', '/cinema/admin/movies': 'admin-movies', '/cinema/admin/cinemas': 'admin-cinemas',
    '/cinema/admin/showtimes': 'admin-showtimes', '/cinema/admin/seats': 'admin-seats', '/cinema/admin/bookings': 'admin-bookings',
  } as const;
  for (const [href, page] of Object.entries(adminRoutes)) if (path === href) return { page };
  const movie = /^\/cinema\/movies\/([^/]+)(\/showtimes)?$/.exec(path);
  if (movie) {
    const movieId = routeId(movie[1]);
    if (movieId) return { page: movie[2] ? 'schedule' : 'movie', movieId };
  }
  const seats = /^\/cinema\/showtimes\/([^/]+)\/seats$/.exec(path);
  if (seats) {
    const showtimeId = routeId(seats[1]);
    if (showtimeId) return { page: 'seats', showtimeId };
  }
  const booking = /^\/cinema\/bookings\/([^/]+)\/(payment|tickets|result)$/.exec(path);
  if (booking) {
    const bookingId = routeId(booking[1]);
    const page = booking[2];
    if (bookingId && (page === 'payment' || page === 'tickets' || page === 'result')) return { page, bookingId };
  }
  return { page: 'not-found' };
}

export function navigate(href: string, replace = false, state: { cancelledBooking?: string } = {}): void {
  const target = new URL(href, window.location.origin);
  if (target.origin !== window.location.origin || !isCinemaPath(target.pathname)) return;
  window.history[replace ? 'replaceState' : 'pushState'](state, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.requestAnimationFrame(() => {
    if (target.hash) {
      try { document.getElementById(decodeURIComponent(target.hash.slice(1)))?.scrollIntoView({ behavior: 'smooth' }); } catch { /* malformed anchor */ }
    } else window.scrollTo({ top: 0, behavior: 'instant' });
  });
}

export type CinemaAccess = 'PUBLIC' | 'AUTHENTICATED' | 'CUSTOMER' | 'ADMIN';
export function routeAccess(route: CinemaRoute): CinemaAccess {
  if (route.page.startsWith('admin-')) return 'ADMIN';
  if (['seats', 'payment', 'history'].includes(route.page)) return 'CUSTOMER';
  if (['tickets', 'result'].includes(route.page)) return 'AUTHENTICATED';
  return 'PUBLIC';
}
export function hasCinemaAccess(role: 'CUSTOMER' | 'ADMIN' | null, access: CinemaAccess): boolean {
  return access === 'PUBLIC' || (role !== null && (access === 'AUTHENTICATED' || role === access));
}
