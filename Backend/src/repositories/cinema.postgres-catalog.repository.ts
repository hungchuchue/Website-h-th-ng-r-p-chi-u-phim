import type { CatalogRepository, RepositoryPage, PhysicalSeatRow } from '../types/cinema.repository.types';
import type { MovieRow, MovieInput, CinemaRow, RoomRow, SeatRow, ShowtimeRow, ShowtimeRecord, PhysicalSeat } from '../types/cinema.catalog.types';
import type { Page } from '../types/cinema.database.types';
import { AppError } from '../utils/logger';
import { cinemaPostgresStore, pgFirst, type PgCinemaStore, type PgCinemaParameter, type PgCinemaRow } from './cinema.postgres-store.repository';
import { pgText, pgNullableText, pgId, pgInteger, pgMoney, pgDate, pgNullableDate, pgBool, pgState } from './cinema.postgres.mapper';

const movieColumns = `m.id,m.ten_phim,m.mo_ta,m.the_loai,m.dao_dien,m.thoi_luong,
 m.ngay_khoi_chieu::text AS ngay_khoi_chieu,m.poster_url,m.trailer_url,m.tinh_trang AS trang_thai`;
const cinemaColumns = `c.id,c.ten_cum_rap,c.dia_chi,to_jsonb(c)->>'thanh_pho' AS thanh_pho,c.is_active AS dang_hoat_dong`;
const roomColumns = 'id,id_cum_rap,ten_phong,is_active AS dang_hoat_dong';
const showtimeColumns = `sc.id,sc.id_phim,sc.id_phong_chieu,sc.thoi_gian_bat_dau AS bat_dau_luc,
 sc.thoi_gian_ket_thuc AS ket_thuc_luc,sc.gia_co_ban,sc.trang_thai,m.ten_phim,p.ten_phong,c.ten_cum_rap,c.id AS id_cum_rap`;
const showtimeFrom = `FROM cinema.suat_chieu sc JOIN cinema.phim m ON m.id=sc.id_phim
 JOIN cinema.phong_chieu p ON p.id=sc.id_phong_chieu JOIN cinema.cum_rap c ON c.id=p.id_cum_rap`;
const movieKeys = ['title', 'description', 'genres', 'director', 'duration', 'releaseDate', 'posterUrl', 'trailerUrl', 'status'] as const;
const movieColumn: Record<keyof MovieInput, string> = {
    title: 'ten_phim', description: 'mo_ta', genres: 'the_loai', director: 'dao_dien', duration: 'thoi_luong',
    releaseDate: 'ngay_khoi_chieu', posterUrl: 'poster_url', trailerUrl: 'trailer_url', status: 'tinh_trang',
};

function movie(row: PgCinemaRow): MovieRow {
    return {
        id: pgId(row, 'id'), ten_phim: pgText(row, 'ten_phim'), mo_ta: pgNullableText(row, 'mo_ta'),
        the_loai: pgNullableText(row, 'the_loai'), dao_dien: pgNullableText(row, 'dao_dien'), thoi_luong: pgInteger(row, 'thoi_luong'),
        ngay_khoi_chieu: pgNullableDate(row, 'ngay_khoi_chieu'), poster_url: pgNullableText(row, 'poster_url'), trailer_url: pgNullableText(row, 'trailer_url'),
        trang_thai: pgState(row.trang_thai, ['DANG_CHIEU', 'SAP_CHIEU', 'NGUNG'] as const, 'trang_thai'),
    };
}
function cinema(row: PgCinemaRow): CinemaRow {
    return { id: pgId(row, 'id'), ten_cum_rap: pgText(row, 'ten_cum_rap'), dia_chi: pgText(row, 'dia_chi'), thanh_pho: pgNullableText(row, 'thanh_pho'), dang_hoat_dong: pgBool(row, 'dang_hoat_dong') };
}
function room(row: PgCinemaRow): RoomRow {
    return { id: pgId(row, 'id'), id_cum_rap: pgId(row, 'id_cum_rap'), ten_phong: pgText(row, 'ten_phong'), dang_hoat_dong: pgBool(row, 'dang_hoat_dong') };
}
function showtime(row: PgCinemaRow): ShowtimeRow {
    return {
        availableSeats: row.available_seats === undefined ? undefined : pgInteger(row, 'available_seats'),
        totalSeats: row.total_seats === undefined ? undefined : pgInteger(row, 'total_seats'),
        id: pgId(row, 'id'), id_phim: pgId(row, 'id_phim'), id_phong_chieu: pgId(row, 'id_phong_chieu'),
        bat_dau_luc: pgDate(row, 'bat_dau_luc'), ket_thuc_luc: pgDate(row, 'ket_thuc_luc'), gia_co_ban: pgMoney(row, 'gia_co_ban'),
        trang_thai: pgState(row.trang_thai, ['MO_BAN', 'DONG_BAN', 'HUY'] as const, 'trang_thai'),
        ten_phim: pgText(row, 'ten_phim'), ten_phong: pgText(row, 'ten_phong'), ten_cum_rap: pgText(row, 'ten_cum_rap'), id_cum_rap: pgId(row, 'id_cum_rap'),
    };
}
function nativeMovieStatus(status: string): void {
    if (!['DANG_CHIEU', 'SAP_CHIEU', 'NGUNG'].includes(status))
        throw new AppError(400, 'INVALID_MOVIE_STATUS', 'Use a native Neon movie status: DANG_CHIEU, SAP_CHIEU or NGUNG.');
}
function physicalSeat(row: PgCinemaRow): PhysicalSeatRow {
    return {
        id: pgId(row, 'id'), id_phong_chieu: pgId(row, 'id_phong_chieu'), hang_ghe: pgText(row, 'hang_ghe'),
        so_ghe: pgInteger(row, 'so_ghe'), ten_ghe: pgText(row, 'ten_ghe'), loai_ghe: pgState(row.loai_ghe, ['THUONG', 'VIP', 'DOI'] as const, 'loai_ghe'), phu_thu: pgMoney(row, 'phu_thu'),
    };
}
function seat(row: PgCinemaRow): SeatRow {
    return {
        id_ghe: pgId(row, 'id_ghe'), ten_ghe: pgText(row, 'ten_ghe'), hang_ghe: pgText(row, 'hang_ghe'), so_ghe: pgInteger(row, 'so_ghe'),
        loai_ghe: pgState(row.loai_ghe, ['THUONG', 'VIP', 'DOI'] as const, 'loai_ghe'), gia_ve: pgMoney(row, 'gia_ve'),
        trang_thai: pgState(row.trang_thai, ['TRONG', 'DANG_GIU', 'DA_BAN'] as const, 'trang_thai'), het_han_luc: pgNullableDate(row, 'het_han_luc'),
    };
}
function rowOrdinal(name: string): number {
    if (!/^[A-Z]{1,4}$/.test(name)) throw new AppError(400, 'INVALID_ROOM_LAYOUT', 'Room rows require one to four uppercase letters.');
    return [...name].reduce((value, character) => value * 26 + character.charCodeAt(0) - 64, 0);
}

export function createCinemaPostgresCatalogRepository(database: PgCinemaStore = cinemaPostgresStore): CatalogRepository {
    return {
        async movies(page: Page, status: string, search: string): Promise<RepositoryPage<MovieRow>> {
            nativeMovieStatus(status);
            const where = "WHERE m.tinh_trang=$1 AND m.ten_phim ILIKE '%'||$2||'%'";
            const [items, count] = await Promise.all([
                database.query(`SELECT ${movieColumns} FROM cinema.phim m ${where} ORDER BY m.ngay_khoi_chieu DESC NULLS LAST,m.id DESC LIMIT $3 OFFSET $4`, movie, [status, search, page.limit, page.offset]),
                database.query(`SELECT count(*)::text AS total FROM cinema.phim m ${where}`, row => pgInteger(row, 'total'), [status, search]),
            ]);
            return { items, total: pgFirst(count) };
        },
        async movie(id): Promise<MovieRow | undefined> { return (await database.query(`SELECT ${movieColumns} FROM cinema.phim m WHERE m.id=$1`, movie, [id]))[0]; },
        async createMovie(data): Promise<MovieRow> {
            nativeMovieStatus(data.status);
            return pgFirst(await database.query(
                `INSERT INTO cinema.phim AS m(ten_phim,mo_ta,the_loai,dao_dien,thoi_luong,ngay_khoi_chieu,poster_url,trailer_url,tinh_trang)
 VALUES($1,$2,$3,$4,$5,$6::date,$7,$8,$9) RETURNING ${movieColumns}`,
                movie, [data.title, data.description, data.genres, data.director, data.duration, data.releaseDate, data.posterUrl, data.trailerUrl, data.status],
            ));
        },
        async updateMovie(id, data): Promise<MovieRow | undefined> {
            if (data.status !== undefined) nativeMovieStatus(data.status);
            const assignments: string[] = [];
            const values: PgCinemaParameter[] = [id];
            for (const key of movieKeys) {
                const value = data[key];
                if (value === undefined) continue;
                values.push(value);
                assignments.push(`${movieColumn[key]}=$${values.length}${key === 'releaseDate' ? '::date' : ''}`);
            }
            if (!assignments.length) throw new AppError(400, 'INVALID_REQUEST', 'At least one movie field is required.');
            return database.transaction(async transaction => {
                const locked = await transaction.query('SELECT id FROM cinema.phim WHERE id=$1 FOR UPDATE', row => pgId(row, 'id'), [id]);
                if (!locked.length) return undefined;
                if (data.duration !== undefined) {
                    const future = pgFirst(await transaction.query('SELECT EXISTS(SELECT 1 FROM cinema.suat_chieu WHERE id_phim=$1 AND thoi_gian_ket_thuc>clock_timestamp()) AS future', row => pgBool(row, 'future'), [id]));
                    if (future) throw new AppError(409, 'MOVIE_DURATION_CONFLICT', 'Movie duration cannot change while future showtimes exist.');
                }
                return (await transaction.query(`UPDATE cinema.phim AS m SET ${assignments.join(',')} WHERE m.id=$1 RETURNING ${movieColumns}`, movie, values))[0];
            });
        },
        async cinemas(includeInactive = false): Promise<CinemaRow[]> { return database.query(`SELECT ${cinemaColumns} FROM cinema.cum_rap c WHERE c.is_active OR $1 ORDER BY c.ten_cum_rap,c.id`, cinema, [includeInactive]); },
        async cinema(id): Promise<CinemaRow | undefined> { return (await database.query(`SELECT ${cinemaColumns} FROM cinema.cum_rap c WHERE c.id=$1`, cinema, [id]))[0]; },
        async createCinema(name, address, city): Promise<CinemaRow> {
            const hasCity = pgFirst(await database.query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='cinema' AND table_name='cum_rap' AND column_name='thanh_pho') AS ready", row => pgBool(row, 'ready')));
            if (!hasCity) throw new AppError(503, 'CINEMA_CITY_STORAGE_UNAVAILABLE', 'Cinema city storage requires the approved additive compatibility migration; no cinema record was created.');
            return pgFirst(await database.query(`INSERT INTO cinema.cum_rap AS c(ten_cum_rap,dia_chi,thanh_pho) VALUES($1,$2,$3) RETURNING ${cinemaColumns}`, cinema, [name, address, city]));
        },
        async rooms(cinemaId): Promise<RoomRow[]> { return database.query(`SELECT ${roomColumns} FROM cinema.phong_chieu WHERE id_cum_rap=$1 ORDER BY id`, room, [cinemaId]); },
        async physicalSeats(cinemaId): Promise<PhysicalSeatRow[]> {
            return database.query(`SELECT g.id,g.id_phong_chieu,g.hang_ghe,g.cot_ghe AS so_ghe,g.ten_ghe,g.loai_ghe,g.gia_phu_thu AS phu_thu
 FROM cinema.ghe g JOIN cinema.phong_chieu p ON p.id=g.id_phong_chieu WHERE p.id_cum_rap=$1 AND g.is_active ORDER BY g.id_phong_chieu,g.hang_ghe,g.cot_ghe`, physicalSeat, [cinemaId]);
        },
        async updateCinema(id, patch) {
            const [row] = await database.query(`UPDATE cinema.cum_rap AS c SET ten_cum_rap=coalesce($2,ten_cum_rap),
 dia_chi=coalesce($3,dia_chi),thanh_pho=coalesce($4,thanh_pho),is_active=coalesce($5,is_active) WHERE id=$1 RETURNING ${cinemaColumns}`,
                cinema, [id, patch.name ?? null, patch.address ?? null, patch.city ?? null, patch.active ?? null]);
            if (!row) throw new AppError(404, 'NOT_FOUND', 'Cinema not found.');
            return row;
        },
        async updateRoom(id, patch) {
            return database.transaction(async tx => {
                // Use the screening creation function's room lock while changing its layout.
                await tx.query('SELECT pg_advisory_xact_lock(22001,$1)', () => true, [id]);
                const [current] = await tx.query(`SELECT ${roomColumns} FROM cinema.phong_chieu WHERE id=$1 FOR UPDATE`, room, [id]);
                if (!current) throw new AppError(404, 'NOT_FOUND', 'Room not found.');
                let width = null, height = null;
                if (patch.seats) {
                    const shows = await tx.query('SELECT id FROM cinema.suat_chieu WHERE id_phong_chieu=$1 LIMIT 1', row => pgId(row,'id'),[id]);
                    if (shows.length) throw new AppError(409, 'ROOM_IN_USE', 'The seating layout is in use by a showtime.');
                    if (patch.seats.some(seat => seat.name.length > 10)) throw new AppError(400, 'INVALID_SEAT_NAME', 'Seat name exceeds ten characters.');
                    width = Math.max(...patch.seats.map(seat => seat.number));
                    height = Math.max(...patch.seats.map(seat => rowOrdinal(seat.row)));
                    const layout = JSON.stringify(patch.seats);
                    // Free a reused label before moving it to another position. Public labels are trimmed.
                    await tx.command(`UPDATE cinema.ghe g SET ten_ghe=' '||to_hex(g.id)
 FROM jsonb_to_recordset($2::jsonb) s(row text,number integer,name text)
 WHERE g.id_phong_chieu=$1 AND g.ten_ghe=s.name AND (g.hang_ghe,g.cot_ghe)<>(s.row,s.number)`, [id, layout]);
                    await tx.command('UPDATE cinema.ghe SET is_active=false WHERE id_phong_chieu=$1', [id]);
                    await tx.command(`INSERT INTO cinema.ghe(id_phong_chieu,hang_ghe,cot_ghe,ten_ghe,loai_ghe,gia_phu_thu)
 SELECT $1,s.row,s.number,s.name,s.type,s.surcharge FROM jsonb_to_recordset($2::jsonb) s(row text,number integer,name text,type text,surcharge numeric)
 ON CONFLICT ON CONSTRAINT uq_ghe_vi_tri DO UPDATE SET ten_ghe=excluded.ten_ghe,loai_ghe=excluded.loai_ghe,
 gia_phu_thu=excluded.gia_phu_thu,is_active=true`, [id, layout]);
                }
                return pgFirst(await tx.query(`UPDATE cinema.phong_chieu SET ten_phong=coalesce($2,ten_phong),is_active=coalesce($3,is_active),
 hang_ngang=coalesce($4,hang_ngang),hang_doc=coalesce($5,hang_doc) WHERE id=$1 RETURNING ${roomColumns}`,
                    room, [id,patch.name ?? null,patch.active ?? null,width,height]));
            });
        },
        async updateShowtime(id, patch) {
            return database.transaction(async tx => {
                const [current] = await tx.query(`SELECT ${showtimeColumns} ${showtimeFrom} WHERE sc.id=$1 FOR UPDATE OF sc`, showtime, [id]);
                if (!current) throw new AppError(404, 'NOT_FOUND', 'Showtime not found.');
                if (current.trang_thai === 'HUY' || current.bat_dau_luc <= new Date())
                    throw new AppError(409,'SHOWTIME_CLOSED','A past or cancelled showtime cannot be edited.');
                if (patch.startsAt || patch.basePrice !== undefined) {
                    if (patch.startsAt && patch.startsAt <= new Date()) throw new AppError(400,'INVALID_SHOWTIME','Showtime must be in the future.');
                    const used = await tx.query('SELECT id FROM cinema.don_hang WHERE id_suat_chieu=$1 LIMIT 1', row => pgId(row,'id'), [id]);
                    if (used.length) throw new AppError(409,'SHOWTIME_IN_USE','Orders already reference this price or screening time.');
                }
                await tx.command(`UPDATE cinema.suat_chieu SET gia_co_ban=coalesce($2,gia_co_ban),trang_thai=coalesce($3,trang_thai),
 thoi_gian_ket_thuc=coalesce($4::timestamptz,thoi_gian_bat_dau)+(thoi_gian_ket_thuc-thoi_gian_bat_dau),
 thoi_gian_bat_dau=coalesce($4,thoi_gian_bat_dau) WHERE id=$1`, [id,patch.basePrice ?? null,patch.status ?? null,patch.startsAt ?? null]);
                return pgFirst(await tx.query(`SELECT ${showtimeColumns} ${showtimeFrom} WHERE sc.id=$1`, showtime, [id]));
            });
        },
        async createRoom(cinemaId, name, seats: PhysicalSeat[]): Promise<RoomRow> {
            if (!seats.length) throw new AppError(400, 'INVALID_ROOM_LAYOUT', 'Room requires at least one seat.');
            if ([...name].length > 60)
                throw new AppError(400, 'INVALID_ROOM_NAME', 'The existing Neon room schema supports names up to 60 characters.');
            if (seats.some(value => [...value.name].length > 10))
                throw new AppError(400, 'INVALID_SEAT_NAME', 'The existing Neon seat schema supports names up to 10 characters.');
            const columns = Math.max(...seats.map(value => value.number));
            const rows = Math.max(...seats.map(value => rowOrdinal(value.row)));
            const payload = JSON.stringify(seats.map(value => ({ hang_ghe: value.row, cot_ghe: value.number, ten_ghe: value.name, loai_ghe: value.type, gia_phu_thu: value.surcharge })));
            return database.transaction(async transaction => {
                const active = await transaction.query('SELECT id FROM cinema.cum_rap WHERE id=$1 AND is_active FOR SHARE', row => pgId(row, 'id'), [cinemaId]);
                if (!active.length) throw new AppError(404, 'NOT_FOUND', 'Active cinema not found.');
                const created = pgFirst(await transaction.query(`INSERT INTO cinema.phong_chieu(id_cum_rap,ten_phong,hang_ngang,hang_doc) VALUES($1,$2,$3,$4) RETURNING ${roomColumns}`, room, [cinemaId, name, columns, rows]));
                await transaction.command(`INSERT INTO cinema.ghe(id_phong_chieu,hang_ghe,cot_ghe,ten_ghe,loai_ghe,gia_phu_thu)
 SELECT $1,j.hang_ghe,j.cot_ghe,j.ten_ghe,j.loai_ghe,j.gia_phu_thu FROM jsonb_to_recordset($2::jsonb)
 AS j(hang_ghe text,cot_ghe integer,ten_ghe text,loai_ghe text,gia_phu_thu numeric)`, [created.id, payload]);
                return created;
            });
        },
        async showtimes(filters, page): Promise<RepositoryPage<ShowtimeRow>> {
            const where = `WHERE (${filters.includeClosed ? 'TRUE' : "sc.trang_thai='MO_BAN' AND m.tinh_trang='DANG_CHIEU' AND p.is_active AND c.is_active AND sc.thoi_gian_bat_dau>clock_timestamp()"}) AND ($1::integer IS NULL OR sc.id_phim=$1)
 AND ($2::integer IS NULL OR c.id=$2) AND ($3::date IS NULL OR (
 sc.thoi_gian_bat_dau >= ($3::date::timestamp AT TIME ZONE 'UTC')
 AND sc.thoi_gian_bat_dau < (($3::date+1)::timestamp AT TIME ZONE 'UTC')))`;
            const values = [filters.movieId ?? null, filters.cinemaId ?? null, filters.date ?? null];
            const [items, count] = await Promise.all([
                database.query(`SELECT batch.*, inventory.* FROM
 (SELECT ${showtimeColumns} ${showtimeFrom} ${where} ORDER BY sc.thoi_gian_bat_dau,sc.id LIMIT $4 OFFSET $5) batch
 CROSS JOIN LATERAL (SELECT count(*) AS total_seats,count(*) FILTER (WHERE gs.trang_thai='TRONG') AS available_seats
 FROM cinema.ghe_suat_chieu gs WHERE gs.id_suat_chieu=batch.id) inventory ORDER BY batch.bat_dau_luc,batch.id`, showtime, [...values, page.limit, page.offset]),
                database.query(`SELECT count(*)::text AS total ${showtimeFrom} ${where}`, row => pgInteger(row, 'total'), values),
            ]);
            return { items, total: pgFirst(count) };
        },
        async showtime(id): Promise<ShowtimeRow | undefined> { return (await database.query(`SELECT ${showtimeColumns} ${showtimeFrom} WHERE sc.id=$1`, showtime, [id]))[0]; },
        async createShowtime(movieId, roomId, startsAt, price): Promise<ShowtimeRecord> {
            return database.transaction(async transaction => {
                const films = await transaction.query("SELECT thoi_luong FROM cinema.phim WHERE id=$1 AND tinh_trang='DANG_CHIEU' FOR SHARE", row => pgInteger(row, 'thoi_luong'), [movieId]);
                if (!films[0]) throw new AppError(404, 'NOT_FOUND', 'Currently showing movie not found.');
                const future = pgFirst(await transaction.query('SELECT $1::timestamptz>clock_timestamp() AS future', row => pgBool(row, 'future'), [startsAt]));
                if (!future) throw new AppError(400, 'INVALID_SHOWTIME', 'Showtime must start in the future.');
                const endsAt = new Date(startsAt.getTime() + films[0] * 60000);
                const id = pgFirst(await transaction.query('SELECT cinema.sp_tao_suat_chieu($1,$2,$3::timestamptz,$4::timestamptz,$5::numeric) AS id', row => pgId(row, 'id'), [movieId, roomId, startsAt, endsAt, price]));
                return pgFirst(await transaction.query(`SELECT ${showtimeColumns} ${showtimeFrom} WHERE sc.id=$1`, showtime, [id]));
            });
        },
        async seats(showtimeId): Promise<SeatRow[]> {
            return database.query(`SELECT gs.id_ghe,g.ten_ghe,g.hang_ghe,g.cot_ghe AS so_ghe,g.loai_ghe,
 sc.gia_co_ban+g.gia_phu_thu AS gia_ve,gs.trang_thai,gs.het_han_luc FROM cinema.ghe_suat_chieu gs
 JOIN cinema.ghe g ON g.id=gs.id_ghe JOIN cinema.suat_chieu sc ON sc.id=gs.id_suat_chieu
 WHERE gs.id_suat_chieu=$1 ORDER BY g.hang_ghe,g.cot_ghe`, seat, [showtimeId]);
        },
    };
}

export const cinemaPostgresCatalogRepository = createCinemaPostgresCatalogRepository();
