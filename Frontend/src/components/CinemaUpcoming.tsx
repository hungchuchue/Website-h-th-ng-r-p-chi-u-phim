import { useState } from 'react';
import { cinemaApi } from '../lib/cinema-api.ts';
import { useCinemaQuery } from '../hooks/useCinemaQuery.ts';
import { useCinemaShowtimes } from '../hooks/useCinemaShowtimes.ts';
import { formatDate, formatTime, vietnamDates, vietnamToday } from '../utils/cinema-time.ts';
import { CinemaLink, Feedback } from './CinemaUi';

function DaySchedule({ movieId, date }: { movieId: number; date: string }) {
  const { query, items, hasMore, more, extraError, loadMore, retry } = useCinemaShowtimes(movieId, date);
  const [limit, setLimit] = useState(6);
  const visible = items.filter(show => Date.parse(show.startsAt) > Date.now() && show.status === 'MO_BAN');
  const batch = visible.slice(0, limit);
  return <>
    <Feedback loading={query.loading} error={query.error} onRetry={retry} />
    {!query.loading && !query.error && !visible.length && <p className="c-muted">Chưa có suất mở bán trong ngày này.</p>}
    {[...new Set(batch.map(show => show.cinemaId))].map(cinemaId => {
      const shows = batch.filter(show => show.cinemaId === cinemaId);
      return <section key={cinemaId} className="c-room-showtimes"><h3>{shows[0].cinemaName}</h3>
        <div className="c-time-options">{shows.map(show => {
          const label = <><strong>{formatTime(show.startsAt)}</strong><small>{show.roomName}</small><small>{show.totalSeats === 0 ? 'Chưa thể đặt' : show.availableSeats === 0 ? 'Hết ghế trống' : show.availableSeats === undefined ? 'Xem sơ đồ ghế' : `${show.availableSeats} ghế trống`}</small></>;
          return show.availableSeats === 0 ? <button key={show.id} type="button" className="c-time-option" disabled>{label}</button> :
            <CinemaLink key={show.id} className="c-time-option" href={`/cinema/showtimes/${show.id}/seats`}>{label}</CinemaLink>;
        })}</div></section>;
    })}
    <Feedback loading={false} error={extraError} />
    {(visible.length > limit || hasMore) && <button type="button" className="c-button c-secondary" disabled={more} onClick={() => {
      if (limit >= visible.length && hasMore) void loadMore();
      setLimit(limit + 6);
    }}>Xem thêm suất chiếu</button>}
  </>;
}

export function CinemaUpcoming({ movieId }: { movieId: number }) {
  const first = useCinemaQuery(`upcoming:${movieId}`, signal => cinemaApi.showtimes({ movieId, page: 1, limit: 1 }, { signal }));
  const [chosenDay, setChosenDay] = useState('');
  const firstShow = first.data?.data[0];
  const dates = firstShow ? vietnamDates(14, vietnamToday(Date.parse(firstShow.startsAt))) : [];
  const day = dates.includes(chosenDay) ? chosenDay : dates[0];
  return <section className="c-upcoming-section"><div className="c-section-heading"><div><h2>Suất chiếu sắp tới</h2><p className="c-muted">Lịch chiếu demo phục vụ kiểm thử · Giờ Việt Nam (GMT+7)</p></div></div>
    <Feedback loading={first.loading} error={first.error} onRetry={first.refresh} />
    {first.data && !firstShow && <p className="c-muted">Phim chưa có suất chiếu đang mở bán.</p>}
    {day && <><div className="c-date-options">{dates.map(date => <button key={date} type="button" aria-pressed={date === day} className={`c-date-option ${date === day ? 'c-selected' : ''}`} onClick={() => setChosenDay(date)}>{formatDate(date).slice(0, 5)}</button>)}</div>
      <DaySchedule key={day} movieId={movieId} date={day} /></>}
  </section>;
}
