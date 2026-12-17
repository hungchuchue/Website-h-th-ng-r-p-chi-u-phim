import { cinemaPostgresStore, type PgCinemaStore } from './cinema.postgres-store.repository';
import { pgBigint, pgBool, pgDate, pgId, pgState, pgText } from './cinema.postgres.mapper';
import type { TicketLookup, TicketCheckResult } from '../types/cinema.checkin.types';
import { AppError } from '../utils/logger';

// One lock order for preview and admission: booking -> ticket -> screening -> room -> cinema -> payment.
// PostgreSQL row locks serialize competing scanners, including callers using different lookup keys.
export function createCinemaCheckinRepository(database: PgCinemaStore = cinemaPostgresStore) {
    return {
        async check(input: TicketLookup, consume: boolean): Promise<TicketCheckResult> {
            return database.transaction(async db => {
                const keys = await db.query(`SELECT id::text,id_don_hang FROM cinema.ve
 WHERE ($1::text IS NOT NULL AND qr_token=$1) OR ($2::text IS NOT NULL AND ma_ve=$2)`,
                r => ({ id: pgBigint(r, 'id'), booking: pgId(r, 'id_don_hang') }), [input.qrToken ?? null, input.ticketCode ?? null]);
                const key = keys[0];
                if (!key) throw new AppError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy vé hoặc mã QR không hợp lệ.');
                await db.command('SELECT id FROM cinema.don_hang WHERE id=$1 FOR UPDATE', [key.booking]);
                await db.command('SELECT id FROM cinema.ve WHERE id=$1::bigint FOR UPDATE', [key.id]);
                await db.command('SELECT s.id FROM cinema.suat_chieu s JOIN cinema.ve v ON v.id_suat_chieu=s.id WHERE v.id=$1::bigint FOR SHARE OF s', [key.id]);
                await db.command('SELECT p.id,c.id FROM cinema.phong_chieu p JOIN cinema.cum_rap c ON c.id=p.id_cum_rap JOIN cinema.suat_chieu s ON s.id_phong_chieu=p.id JOIN cinema.ve v ON v.id_suat_chieu=s.id WHERE v.id=$1::bigint FOR SHARE OF p,c', [key.id]);
                await db.command('SELECT id FROM cinema.thanh_toan WHERE id_don_hang=$1 ORDER BY id FOR SHARE', [key.booking]);
                const [result] = await db.query(`SELECT v.id::text,v.ma_ve,v.trang_thai,d.ma_don_hang,m.ten_phim,c.ten_cum_rap,p.ten_phong,g.ten_ghe,
 s.thoi_gian_bat_dau,s.thoi_gian_ket_thuc,
 d.trang_thai IN ('DA_THANH_TOAN','HOAN_TAT') AND EXISTS(SELECT 1 FROM cinema.thanh_toan t WHERE t.id_don_hang=d.id AND t.trang_thai='THANH_CONG' AND t.so_tien_thuc_nhan=d.tong_tien) AS paid,
 s.trang_thai<>'HUY' AND p.is_active AND c.is_active AND d.id_suat_chieu=v.id_suat_chieu AND g.id_phong_chieu=p.id
 AND EXISTS(SELECT 1 FROM cinema.chi_tiet_don_hang ct WHERE ct.id_don_hang=d.id AND ct.id_suat_chieu=v.id_suat_chieu AND ct.id_ghe=v.id_ghe) AS screening,
 clock_timestamp() >= s.thoi_gian_bat_dau-interval '30 minutes' AND clock_timestamp() < s.thoi_gian_ket_thuc AS in_window
 FROM cinema.ve v JOIN cinema.don_hang d ON d.id=v.id_don_hang
 JOIN cinema.suat_chieu s ON s.id=v.id_suat_chieu JOIN cinema.phim m ON m.id=s.id_phim
 JOIN cinema.phong_chieu p ON p.id=s.id_phong_chieu JOIN cinema.cum_rap c ON c.id=p.id_cum_rap
 JOIN cinema.ghe g ON g.id=v.id_ghe WHERE v.id=$1::bigint`, r => {
                    const status = pgState(r.trang_thai, ['HOP_LE','DA_SU_DUNG','DA_HUY'] as const, 'trang_thai');
                    const reason = status === 'DA_SU_DUNG' ? 'USED' : status === 'DA_HUY' ? 'CANCELLED' : !pgBool(r,'paid') ? 'UNPAID' : !pgBool(r,'screening') ? 'INVALID_SCREENING' : !pgBool(r,'in_window') ? 'OUTSIDE_WINDOW' : 'VALID';
                    const messages = { VALID: 'Vé hợp lệ – Chờ xác nhận vào rạp.', USED: 'Vé này đã được sử dụng.', CANCELLED: 'Vé đã bị hủy và không còn hiệu lực.', UNPAID: 'Đặt vé chưa được xác nhận thanh toán.', INVALID_SCREENING: 'Thông tin suất chiếu hoặc rạp không còn hợp lệ.', OUTSIDE_WINDOW: 'Chưa đến giờ hoặc đã hết thời gian soát vé.' };
                    return { ticketId: pgBigint(r,'id'), ticketCode: pgText(r,'ma_ve'), bookingCode: pgText(r,'ma_don_hang'), movieTitle: pgText(r,'ten_phim'), cinemaName: pgText(r,'ten_cum_rap'), roomName: pgText(r,'ten_phong'), seatName: pgText(r,'ten_ghe'), startsAt: pgDate(r,'thoi_gian_bat_dau').toISOString(), endsAt: pgDate(r,'thoi_gian_ket_thuc').toISOString(), status, eligible: reason === 'VALID', reason, message: messages[reason] } satisfies TicketCheckResult;
                }, [key.id]);
                if (!result) throw new AppError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy vé hoặc mã QR không hợp lệ.');
                if (!consume) return result;
                if (!result.eligible) throw new AppError(409, 'TICKET_' + result.reason, result.message);
                const updated = await db.command(`UPDATE cinema.ve v SET trang_thai='DA_SU_DUNG' FROM cinema.suat_chieu s
 WHERE v.id=$1::bigint AND v.trang_thai='HOP_LE' AND s.id=v.id_suat_chieu
 AND clock_timestamp() >= s.thoi_gian_bat_dau-interval '30 minutes' AND clock_timestamp()<s.thoi_gian_ket_thuc`, [key.id]);
                if (updated !== 1) throw new AppError(409, 'TICKET_CONFLICT', 'Vé đã được sử dụng hoặc đã hết thời gian soát vé.');
                // Existing audit table only accepts booking lifecycle steps. Do not mislabel check-in as issuance.
                return { ...result, status: 'DA_SU_DUNG', eligible: false, reason: 'USED', message: 'Vé hợp lệ – Cho phép vào rạp.' };
            });
        },
    };
}
