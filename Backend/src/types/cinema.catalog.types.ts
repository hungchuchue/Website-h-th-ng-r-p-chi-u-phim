export type MovieStatus = 'DANG_CHIEU' | 'SAP_CHIEU' | 'NGUNG' | 'NGUNG_CHIEU';
export type ShowtimeStatus = 'MO_BAN' | 'DONG_BAN' | 'HUY' | 'DONG';
export type SeatType = 'THUONG' | 'VIP' | 'DOI';
export type SeatStatus = 'TRONG' | 'DANG_GIU' | 'DA_BAN';
export interface MovieRow {
    id: number;
    ten_phim: string;
    mo_ta: string | null;
    the_loai: string | null;
    dao_dien: string | null;
    thoi_luong: number;
    ngay_khoi_chieu: Date | null;
    poster_url: string | null;
    trailer_url: string | null;
    trang_thai: MovieStatus;
}
export interface CinemaRow {
    id: number;
    ten_cum_rap: string;
    dia_chi: string;
    thanh_pho: string | null;
    dang_hoat_dong: boolean;
}
export interface RoomRow {
    id: number;
    id_cum_rap: number;
    ten_phong: string;
    dang_hoat_dong: boolean;
}
export interface ShowtimeRecord {
    id: number;
    id_phim: number;
    id_phong_chieu: number;
    bat_dau_luc: Date;
    ket_thuc_luc: Date;
    gia_co_ban: string;
    trang_thai: string;
    ten_phim?: string;
    ten_phong?: string;
    ten_cum_rap?: string;
    id_cum_rap?: number;
    availableSeats?: number;
    totalSeats?: number;
}
export interface SeatRow {
    id_ghe: number;
    ten_ghe: string;
    hang_ghe: string;
    so_ghe: number;
    loai_ghe: SeatType;
    gia_ve: string;
    trang_thai: SeatStatus;
    het_han_luc: Date | null;
}
export interface ShowtimeRow extends Omit<ShowtimeRecord, 'trang_thai'> {
    trang_thai: ShowtimeStatus;
}
export interface MovieInput {
    title: string;
    description: string | null;
    genres: string | null;
    director: string | null;
    duration: number;
    releaseDate: string | null;
    posterUrl: string | null;
    trailerUrl: string | null;
    status: MovieStatus;
}
export interface CinemaPatch { name?: string; address?: string; city?: string; active?: boolean; }
export interface RoomPatch { name?: string; active?: boolean; seats?: PhysicalSeat[]; }
export interface ShowtimePatch { startsAt?: Date; basePrice?: string; status?: 'MO_BAN' | 'DONG_BAN'; }

export interface PhysicalSeat {
    row: string;
    number: number;
    name: string;
    type: SeatType;
    surcharge: string;
}
export interface MovieDto {
    id: number;
    title: string;
    description: string | null;
    genres: string | null;
    director: string | null;
    duration: number;
    releaseDate: string | null;
    posterUrl: string | null;
    trailerUrl: string | null;
    status: MovieStatus;
}
export interface ShowtimeDto {
    id: number;
    movieId: number;
    roomId: number;
    cinemaId?: number;
    startsAt: Date;
    endsAt: Date;
    basePrice: string;
    currency: 'VND';
    status: ShowtimeStatus;
    movieTitle?: string;
    roomName?: string;
    cinemaName?: string;
    availableSeats?: number;
    totalSeats?: number;
}
