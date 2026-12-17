import { useState } from 'react';
import { CalendarDays, LockKeyhole, Ticket } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { Feedback, MovieCard, PaginationControls } from '../components/CinemaUi';
import { CinemaHomeSlider } from '../components/CinemaHomeSlider';

export function CinemaHomePage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const query = useCinemaQuery(`home:movies:${page}:${search}`, (signal) =>
    cinemaApi.movies({ page, limit: 8, status: 'DANG_CHIEU', ...(search && { search }) }, { signal }));
  const movies = query.data?.data ?? [];
  return <div className="c-home"><CinemaHomeSlider movies={movies} />
    <div className="c-feature-strip">{[{ icon: CalendarDays, title: 'Đặt vé trực tuyến', text: 'Chọn phim · giờ chiếu · ghế' }, { icon: LockKeyhole, title: 'Giữ ghế an toàn', text: 'Thời gian được xác nhận khi đặt vé' }, { icon: Ticket, title: 'Vé điện tử', text: 'Phát hành sau khi xác minh thanh toán' }].map(({ icon: Icon, title, text }) => <div className="c-feature" key={title}><span><Icon size={21} /></span><div><strong>{title}</strong><small>{text}</small></div></div>)}</div>
    <section className="c-movies-section" id="movies"><div className="c-section-heading"><div><p className="c-eyebrow">KHÁM PHÁ</p><h2>Phim đang chiếu</h2><p className="c-muted">Lựa chọn phim và khám phá giờ chiếu phù hợp.</p></div>{query.data?.pagination && <span className="c-club">{query.data.pagination.total} phim</span>}</div>
      <form className="c-actions" role="search" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
        <input type="search" className="c-input" aria-label="Tên phim" placeholder="Tìm phim theo tên…" maxLength={200} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
        <button className="c-button c-secondary">Tìm phim</button>
      </form>
      <Feedback loading={query.loading} error={query.error} empty={!query.loading && !query.error && movies.length === 0} onRetry={query.refresh} /><div className="c-movie-grid">{movies.map((movie) => <MovieCard movie={movie} key={movie.id} />)}</div><PaginationControls pagination={query.data?.pagination} onPage={(next) => { setPage(next); document.getElementById('movies')?.scrollIntoView({ behavior: 'smooth' }); }} /></section>
  </div>;
}
