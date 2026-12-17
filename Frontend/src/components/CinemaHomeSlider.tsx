import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Ticket } from 'lucide-react';
import type { Movie } from '../lib/cinema-schemas.ts';
import { canAutoplay, slideIndex } from '../utils/cinema-slider.ts';
import { CinemaLink, MoviePoster } from './CinemaUi';

export function CinemaHomeSlider({ movies }: { movies: readonly Movie[] }) {
  const slides = movies.slice(0, 3);
  const identity = slides.map((movie) => movie.id).join(',');
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(true);
  const activeIndex = slideIndex(index, 0, slides.length);
  const featured = slides[activeIndex];
  const rotating = slides.length > 1;
  const autoplay = canAutoplay(slides.length, hovered, focused, hidden, reducedMotion);

  useEffect(() => { setIndex(0); }, [identity]);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const visibility = () => setHidden(document.hidden);
    const motion = () => setReducedMotion(preference.matches);
    visibility(); motion();
    document.addEventListener('visibilitychange', visibility);
    preference.addEventListener('change', motion);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      preference.removeEventListener('change', motion);
    };
  }, []);
  useEffect(() => {
    if (!autoplay) return;
    const timeout = window.setTimeout(() => setIndex((current) => slideIndex(current, 1, slides.length)), 5000);
    return () => window.clearTimeout(timeout);
  }, [autoplay, activeIndex, identity, slides.length]);

  return <section className={`c-hero c-home-slider${featured ? ' c-home-slider-movie' : ''}`} aria-label="Phim nổi bật" aria-roledescription={rotating ? 'trình chiếu' : undefined}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="c-hero-copy c-slider-content" key={`copy-${featured?.id ?? 'welcome'}`} aria-live={autoplay ? 'off' : 'polite'} aria-atomic="true">
      <p className="c-eyebrow">{featured ? 'ĐIỂM HẸN ĐIỆN ẢNH · TROOND CINEMA' : 'TRẢI NGHIỆM ĐIỆN ẢNH CHẤT LƯỢNG'}</p>
      {featured ? <><h1>{featured.title}</h1><p className="c-slider-metadata">{featured.genres ? `${featured.genres} · ` : ''}{featured.duration} phút</p><p className="c-slider-description">{featured.description ?? 'Khám phá lịch chiếu và chọn những vị trí dành riêng cho bạn.'}</p></> : <><h1>Đặt vé nhanh.<br /><span>Giữ ghế an toàn.</span></h1><p>Chọn suất chiếu, giữ ghế có thời hạn, thanh toán và nhận vé điện tử. Một hành trình trọn vẹn cho những khoảnh khắc trên màn ảnh.</p></>}
      <div className="c-actions"><CinemaLink href={featured ? `/cinema/movies/${featured.id}` : '/cinema#movies'} className="c-button">{featured ? 'Chi tiết & đặt vé' : 'Đặt vé ngay'} <ArrowRight size={17} /></CinemaLink><CinemaLink href={featured ? `/cinema/movies/${featured.id}/showtimes` : '/cinema#movies'} className="c-button c-secondary">Xem lịch chiếu</CinemaLink></div>
    </div>
    <div className="c-hero-art c-slider-content" key={`poster-${featured?.id ?? 'welcome'}`} aria-hidden="true">{featured ? <MoviePoster movie={featured} /> : <div className="c-hero-empty"><Ticket size={100} strokeWidth={1} /><span>THE CINEMA EXPERIENCE</span></div>}</div>
    {rotating && <div className="c-slider-controls"><button className="c-slider-arrow" type="button" onClick={() => setIndex((current) => slideIndex(current, -1, slides.length))} aria-label="Phim trước"><ArrowLeft size={17} /></button><div className="c-slider-dots" role="group" aria-label="Chọn phim nổi bật">{slides.map((movie, position) => <button type="button" className={position === activeIndex ? 'c-slider-dot c-slider-active' : 'c-slider-dot'} aria-label={`Phim ${position + 1}: ${movie.title}`} aria-pressed={position === activeIndex} onClick={() => setIndex(position)} key={movie.id} />)}</div><button className="c-slider-arrow" type="button" onClick={() => setIndex((current) => slideIndex(current, 1, slides.length))} aria-label="Phim tiếp theo"><ArrowRight size={17} /></button><span className="c-slider-count">{activeIndex + 1} / {slides.length}</span></div>}
  </section>;
}
