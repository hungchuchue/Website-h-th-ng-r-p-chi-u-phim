import type { PgCinemaRow, PgCinemaScalar } from './cinema.postgres-store.repository';
import type { BookingRow, BookingSeat, TicketRow, TransactionStepRow } from '../types/cinema.booking.types';
import type { PaymentRow, PaymentStatus } from '../types/cinema.payment.types';
import type { OutboxEvent } from '../types/cinema.jobs.types';
import type { HistorySeatRow } from '../types/cinema.repository.types';
import { normalizeCinemaMoney } from '../utils/cinema.money';
import { AppError } from '../utils/logger';

function invalid(column: string): never {
    throw new AppError(500, 'CINEMA_DATA_INVALID', `Cinema database column ${column} cannot be represented by its published contract.`);
}
export function pgText(row: PgCinemaRow, column: string): string {
    const value = row[column]; return typeof value === 'string' ? value : invalid(column);
}
export function pgNullableText(row: PgCinemaRow, column: string): string | null {
    return row[column] === null ? null : pgText(row, column);
}
export function pgInteger(row: PgCinemaRow, column: string): number {
    const value = row[column];
    if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
    if (typeof value === 'string' && /^\d+$/.test(value)) {
        const exact = BigInt(value);
        if (exact <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(exact);
    }
    return invalid(column);
}
export function pgId(row: PgCinemaRow, column: string): number {
    const value = pgInteger(row, column); return value >= 1 && value <= 2147483647 ? value : invalid(column);
}
export function pgBigint(row: PgCinemaRow, column: string): string {
    const value = row[column];
    if ((typeof value !== 'string' && typeof value !== 'bigint') || !/^[1-9]\d*$/.test(String(value))) return invalid(column);
    const exact = BigInt(value); return exact <= 9223372036854775807n ? exact.toString() : invalid(column);
}
export function pgMoney(row: PgCinemaRow, column: string): string {
    const value = row[column];
    if (typeof value !== 'string' && typeof value !== 'number') return invalid(column);
    try { return normalizeCinemaMoney(value); } catch { return invalid(column); }
}
export function pgDate(row: PgCinemaRow, column: string): Date {
    const value = row[column];
    if (value instanceof Date && Number.isFinite(value.getTime())) return value;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) {
        const date = new Date(value.length === 10 ? value + 'T00:00:00.000Z' : value);
        if (Number.isFinite(date.getTime())) return date;
    }
    return invalid(column);
}
export function pgNullableDate(row: PgCinemaRow, column: string): Date | null {
    return row[column] === null ? null : pgDate(row, column);
}
export function pgBool(row: PgCinemaRow, column: string): boolean {
    const value = row[column]; return typeof value === 'boolean' ? value : invalid(column);
}
export function pgState<T extends string>(value: PgCinemaScalar | undefined, allowed: readonly T[], column: string): T {
    const state = allowed.find(candidate => candidate === value); return state ?? invalid(column);
}

const bookingStates = ['KHOI_TAO', 'CHO_THANH_TOAN', 'DA_THANH_TOAN', 'HOAN_TAT', 'THAT_BAI', 'HET_HAN', 'DA_HUY', 'CHO_HOAN_TIEN', 'DA_HOAN_TIEN'] as const;
const paymentStates = ['CHO', 'THANH_CONG', 'THAT_BAI', 'CHO_HOAN_TIEN', 'DA_HOAN', 'DA_HOAN_TIEN'] as const;
export function pgPaymentStatus(row: PgCinemaRow, column = 'trang_thai'): PaymentStatus {
    return pgState(row[column], paymentStates, column);
}
export function pgBooking(row: PgCinemaRow): BookingRow {
    return {
        id: pgId(row, 'id'), id_khach_hang: pgId(row, 'id_khach_hang'), id_suat_chieu: pgId(row, 'id_suat_chieu'),
        ma_don: pgText(row, 'ma_don'), tong_tien: pgMoney(row, 'tong_tien'), trang_thai: pgState(row.trang_thai, bookingStates, 'trang_thai'),
        het_han_luc: pgNullableDate(row, 'het_han_luc'), tao_luc: pgDate(row, 'tao_luc'), ly_do_that_bai: pgNullableText(row, 'ly_do_that_bai'),
        ...(row.ten_phim === undefined ? {} : { ten_phim: pgText(row, 'ten_phim') }),
        ...(row.bat_dau_luc === undefined ? {} : { bat_dau_luc: pgDate(row, 'bat_dau_luc') }),
        ...(row.ten_phong === undefined ? {} : { ten_phong: pgText(row, 'ten_phong') }),
        ...(row.ten_cum_rap === undefined ? {} : { ten_cum_rap: pgText(row, 'ten_cum_rap') }),
        ...(row.last_payment_status === undefined ? {} : { last_payment_status: row.last_payment_status === null ? null : pgPaymentStatus(row, 'last_payment_status') }),
        ...(row.ticket_count === undefined ? {} : { ticket_count: pgInteger(row, 'ticket_count') }),
    };
}
export function pgBookingSeat(row: PgCinemaRow): BookingSeat {
    return { id_ghe: pgId(row, 'id_ghe'), ten_ghe: pgText(row, 'ten_ghe'), gia_ve: pgMoney(row, 'gia_ve') };
}
export function pgHistorySeat(row: PgCinemaRow): HistorySeatRow {
    return { ...pgBookingSeat(row), id_don_hang: pgId(row, 'id_don_hang') };
}
export function pgPayment(row: PgCinemaRow): PaymentRow {
    return {
        id: pgId(row, 'id'), id_don_hang: pgId(row, 'id_don_hang'), ma_yeu_cau: pgText(row, 'ma_yeu_cau'),
        ...(typeof row.checkout_url === 'string' ? { checkoutUrl: row.checkout_url } : {}),
        provider: pgText(row, 'provider'), so_tien: pgMoney(row, 'so_tien'),
        so_tien_gateway: row.so_tien_gateway === null ? null : pgMoney(row, 'so_tien_gateway'),
        don_vi_tien: pgText(row, 'don_vi_tien'), trang_thai: pgPaymentStatus(row),
        ma_giao_dich_cong: pgNullableText(row, 'ma_giao_dich_cong'), ma_hoan_tien: pgNullableText(row, 'ma_hoan_tien'),
        thoi_gian_tao: pgDate(row, 'thoi_gian_tao'), thoi_gian_cap_nhat: pgNullableDate(row, 'thoi_gian_cap_nhat'),
    };
}
export function pgTicket(row: PgCinemaRow): TicketRow {
    return {
        id: pgBigint(row, 'id'), id_don_hang: pgId(row, 'id_don_hang'), id_suat_chieu: pgId(row, 'id_suat_chieu'), id_ghe: pgId(row, 'id_ghe'),
        ma_ve: pgText(row, 'ma_ve'), qr_token: pgText(row, 'qr_token'), gia_ve: pgMoney(row, 'gia_ve'),
        trang_thai: pgState(row.trang_thai, ['HOP_LE', 'DA_SU_DUNG', 'DA_HUY'] as const, 'trang_thai'),
        ten_phim: pgText(row, 'ten_phim'), bat_dau_luc: pgDate(row, 'bat_dau_luc'), ten_phong: pgText(row, 'ten_phong'),
        ten_cum_rap: pgText(row, 'ten_cum_rap'), ten_ghe: pgText(row, 'ten_ghe'),
    };
}
export function pgStep(row: PgCinemaRow): TransactionStepRow {
    return {
        id: pgBigint(row, 'id'), ten_buoc: pgText(row, 'ten_buoc'), hanh_dong: pgState(row.hanh_dong, ['THUC_HIEN', 'BU_TRU'] as const, 'hanh_dong'),
        trang_thai: pgState(row.trang_thai, ['BAT_DAU', 'CHO', 'THANH_CONG', 'THAT_BAI'] as const, 'trang_thai'),
        thong_diep: pgNullableText(row, 'thong_diep'), tao_luc: pgDate(row, 'tao_luc'),
    };
}
export function pgOutbox(row: PgCinemaRow): OutboxEvent {
    const fields = {
        id: pgBigint(row, 'id'), event_key: pgText(row, 'event_key'), id_don_hang: pgId(row, 'id_don_hang'),
        trang_thai: pgState(row.trang_thai, ['CHO', 'DANG_XU_LY', 'THAT_BAI', 'HOAN_TAT'] as const, 'trang_thai'),
        so_lan_thu: null, so_lan_xu_ly: pgInteger(row, 'so_lan_xu_ly'), xu_ly_sau: pgDate(row, 'xu_ly_sau'),
        lock_token: pgNullableText(row, 'lock_token'), locked_until: pgNullableDate(row, 'locked_until'), thong_diep_loi: pgNullableText(row, 'thong_diep_loi'),
    };
    if (row.loai_su_kien === 'PHAT_HANH_VE' && row.id_thanh_toan === null)
        return { ...fields, loai_su_kien: 'PHAT_HANH_VE', id_thanh_toan: null };
    if (row.loai_su_kien === 'HOAN_TIEN') return { ...fields, loai_su_kien: 'HOAN_TIEN', id_thanh_toan: pgId(row, 'id_thanh_toan') };
    return invalid('loai_su_kien');
}
