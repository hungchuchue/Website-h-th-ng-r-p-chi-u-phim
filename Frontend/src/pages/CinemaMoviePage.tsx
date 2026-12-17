import { ArrowLeft, ArrowRight } from 'lucide-react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { CinemaLink, Feedback, MoviePoster, PageHeading, StatusBadge } from '../components/CinemaUi';
import { formatDate } from '../utils/cinema-time.ts';

import { CinemaUpcoming } from '../components/CinemaUpcoming';
import { CinemaTrailer } from '../components/CinemaTrailer';

export function CinemaMoviePage({ movieId }: { movieId: number }) {
  const query = useCinemaQuery(`movie:${movieId}`, (signal) => cinemaApi.movie(movieId, { signal }));
  const movie = query.data?.data;
  return <><PageHeading eyebrow="PHIM · THÔNG TIN CHI TIẾT" title="Thông tin phim" description="Chọn phim trước khi tiếp tục chọn rạp và suất chiếu." /><Feedback error={query.error} loading={query.loading} onRetry={query.refresh} />{movie && <><div className="c-movie-detail"><MoviePoster movie={movie} className="c-detail-poster" /><section className="c-movie-information"><StatusBadge status={movie.status} /><h2>{movie.title}</h2><p className="c-muted">{movie.genres ?? 'Chưa cập nhật thể loại'}</p><dl className="c-movie-facts"><div><dt>Đạo diễn</dt><dd>{movie.director ?? 'Chưa cập nhật'}</dd></div><div><dt>Thời lượng</dt><dd>{movie.duration} phút</dd></div><div><dt>Khởi chiếu</dt><dd>{formatDate(movie.releaseDate)}</dd></div></dl><div className="c-movie-description"><h3>Nội dung phim</h3><p>{movie.description ?? 'Chưa cập nhật nội dung.'}</p></div><div className="c-actions"><CinemaLink href={`/cinema/movies/${movie.id}/showtimes`} className="c-button">Chọn rạp và suất chiếu <ArrowRight size={16} /></CinemaLink><CinemaTrailer key={movie.id} title={movie.title} url={movie.trailerUrl} /><CinemaLink href="/cinema#movies" className="c-button c-secondary"><ArrowLeft size={15} /> Danh sách phim</CinemaLink></div></section></div><CinemaUpcoming key={movie.id} movieId={movie.id} /></>}</>;
}
