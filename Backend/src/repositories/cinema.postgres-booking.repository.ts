import { createHash } from 'node:crypto';
import type { BookingRepository, BookingDashboard, RepositoryPage, HistorySeatRow, PaymentResultRow } from '../types/cinema.repository.types';
import type { BookingRow, BookingSeat, TicketRow, TransactionStepRow } from '../types/cinema.booking.types';
import type { PaymentRow } from '../types/cinema.payment.types';
import type { OutboxEvent } from '../types/cinema.jobs.types';
import { AppError } from '../utils/logger';
import { compareCinemaMoney } from '../utils/cinema.money';
import { cinemaPostgresStore, pgFirst, type PgCinemaStore, type PgCinemaSession } from './cinema.postgres-store.repository';
import { pgBooking, pgBookingSeat, pgHistorySeat, pgPayment, pgPaymentStatus, pgTicket, pgStep, pgId, pgInteger, pgText, pgMoney, pgBool, pgState } from './cinema.postgres.mapper';

const bookingFrom = `FROM cinema.don_hang d
 JOIN cinema.suat_chieu sc ON sc.id=d.id_suat_chieu JOIN cinema.phim m ON m.id=sc.id_phim
 JOIN cinema.phong_chieu p ON p.id=sc.id_phong_chieu JOIN cinema.cum_rap c ON c.id=p.id_cum_rap`;
export const pgBookingSelect = `SELECT d.id,d.id_khach_hang,d.id_suat_chieu,d.ma_don_hang AS ma_don,
 d.tong_tien,d.trang_thai,d.het_han_luc,d.ngay_dat AS tao_luc,d.ly_do_that_bai,
 m.ten_phim,sc.thoi_gian_bat_dau AS bat_dau_luc,p.ten_phong,c.ten_cum_rap,
 (SELECT t.trang_thai FROM cinema.thanh_toan t WHERE t.id_don_hang=d.id ORDER BY t.id DESC LIMIT 1) AS last_payment_status,
 (SELECT count(*)::text FROM cinema.ve v WHERE v.id_don_hang=d.id) AS ticket_count`;
export const pgPaymentSelect = `SELECT id,id_don_hang,ma_yeu_cau::text AS ma_yeu_cau,cong_thanh_toan AS provider,
 so_tien,so_tien_thuc_nhan AS so_tien_gateway,'VND'::text AS don_vi_tien,trang_thai,
 ma_giao_dich_cong,to_jsonb(thanh_toan)->>'vnpay_checkout_url' AS checkout_url,to_jsonb(thanh_toan)->>'vnpay_refund_receipt' AS ma_hoan_tien,thoi_gian_tao,thoi_gian_cap_nhat FROM cinema.thanh_toan`;
const ticketSelect = `SELECT v.id::text AS id,v.id_don_hang,v.id_suat_chieu,v.id_ghe,v.ma_ve,v.qr_token,v.gia_ve,v.trang_thai,
 m.ten_phim,sc.thoi_gian_bat_dau AS bat_dau_luc,p.ten_phong,c.ten_cum_rap,g.ten_ghe
 FROM cinema.ve v JOIN cinema.don_hang d ON d.id=v.id_don_hang JOIN cinema.suat_chieu sc ON sc.id=v.id_suat_chieu
 JOIN cinema.phim m ON m.id=sc.id_phim JOIN cinema.phong_chieu p ON p.id=sc.id_phong_chieu
 JOIN cinema.cum_rap c ON c.id=p.id_cum_rap JOIN cinema.ghe g ON g.id=v.id_ghe`;

function conflict(message: string): AppError { return new AppError(409, 'CINEMA_CONFLICT', message); }
async function loadBooking(database: PgCinemaSession, id: number): Promise<BookingRow> {
    return pgFirst(await database.query(`${pgBookingSelect} ${bookingFrom} WHERE d.id=$1`, pgBooking, [id]));
}
async function lockBooking(database: PgCinemaSession, id: number, customerId?: number): Promise<boolean> {
    return (await database.query('SELECT id FROM cinema.don_hang WHERE id=$1 AND ($2::integer IS NULL OR id_khach_hang=$2) FOR UPDATE', row => pgId(row, 'id'), [id, customerId ?? null])).length === 1;
}
async function lockLease(database: PgCinemaSession, event: OutboxEvent): Promise<string | null> {
    if (!event.lock_token || !(await lockBooking(database, event.id_don_hang))) return null;
    const leases = await database.query(
        `SELECT lease_expires_at::text AS deadline,
 lease_owner=$2::uuid AND lease_expires_at>clock_timestamp() AND trang_thai='DANG_XU_LY'
 AND id_don_hang=$3 AND event_key=$4 AND loai_su_kien=$5
 AND id_thanh_toan IS NOT DISTINCT FROM $6::integer AS valid
 FROM cinema.outbox_su_kien WHERE id=$1::bigint FOR UPDATE`,
        row => ({ deadline: row.deadline === null ? null : pgText(row, 'deadline'), valid: pgBool(row, 'valid') }),
        [event.id, event.lock_token, event.id_don_hang, event.event_key, event.loai_su_kien, event.id_thanh_toan],
    );
    const lease = leases[0];
    if (!lease?.valid || !lease.deadline) return null;
    const expectedKey = event.loai_su_kien === 'PHAT_HANH_VE' ? `ISSUE:${event.id_don_hang}` : `REFUND:${event.id_thanh_toan}`;
    if (event.event_key !== expectedKey) throw conflict('The outbox event does not have the database function\'s deterministic business key.');
    const siblingScope = event.loai_su_kien === 'PHAT_HANH_VE' ? 'id_don_hang=$3::integer' : 'id_thanh_toan=$3::integer';
    const siblings = await database.query(
        `SELECT id::text AS id FROM cinema.outbox_su_kien WHERE id<>$1::bigint
 AND loai_su_kien=$2 AND ${siblingScope} ORDER BY id FOR UPDATE`,
        row => pgText(row, 'id'), [event.id, event.loai_su_kien, event.loai_su_kien === 'PHAT_HANH_VE' ? event.id_don_hang : event.id_thanh_toan],
    );
    if (siblings.length) throw conflict('Duplicate outbox events for the same business operation require reconciliation.');
    return lease.deadline;
}
async function verifyCompletion(database: PgCinemaSession, event: OutboxEvent, deadline: string): Promise<void> {
    // Native functions return early when their business operation already completed.
    // Recover that case by changing only this still-owned, unexpired claim.
    const completedBusiness = event.loai_su_kien === 'PHAT_HANH_VE'
        ? `EXISTS(SELECT 1 FROM cinema.don_hang d WHERE d.id=$4 AND d.trang_thai='HOAN_TAT'
 AND (SELECT count(*) FROM cinema.chi_tiet_don_hang ct WHERE ct.id_don_hang=d.id)>0
 AND (SELECT count(*) FROM cinema.ve v WHERE v.id_don_hang=d.id)
     =(SELECT count(*) FROM cinema.chi_tiet_don_hang ct WHERE ct.id_don_hang=d.id))`
        : "EXISTS(SELECT 1 FROM cinema.thanh_toan t WHERE t.id=$7 AND t.id_don_hang=$4 AND t.trang_thai='DA_HOAN')";
    await database.command(
        `UPDATE cinema.outbox_su_kien SET trang_thai='HOAN_TAT',lease_owner=NULL,lease_expires_at=NULL,thong_diep_loi=NULL
 WHERE id=$1::bigint AND lease_owner=$3::uuid AND trang_thai='DANG_XU_LY'
 AND lease_expires_at=$2::timestamptz AND lease_expires_at>clock_timestamp()
 AND id_don_hang=$4 AND event_key=$5 AND loai_su_kien=$6
 AND id_thanh_toan IS NOT DISTINCT FROM $7::integer AND ${completedBusiness}`,
        [event.id, deadline, event.lock_token, event.id_don_hang, event.event_key, event.loai_su_kien, event.id_thanh_toan],
    );
    const valid = pgFirst(await database.query(
        `SELECT clock_timestamp() < $2::timestamptz AND EXISTS(
 SELECT 1 FROM cinema.outbox_su_kien WHERE id=$1::bigint AND trang_thai='HOAN_TAT'
 AND lease_owner IS NULL AND lease_expires_at IS NULL AND id_don_hang=$3
 AND event_key=$4 AND loai_su_kien=$5 AND id_thanh_toan IS NOT DISTINCT FROM $6::integer) AS valid`,
        row => pgBool(row, 'valid'), [event.id, deadline, event.id_don_hang, event.event_key, event.loai_su_kien, event.id_thanh_toan],
    ));
    if (!valid) throw new AppError(409, 'OUTBOX_LEASE_LOST', 'The outbox completion lost its lease and was rolled back.');
}

export function createCinemaPostgresBookingRepository(database: PgCinemaStore = cinemaPostgresStore): BookingRepository {
    return {
        async hold(customerId, showtimeId, seats, key, _hash, minutes): Promise<BookingRow> {
            const storedKey = createHash('sha256').update(key).digest('hex');
            const seatIntent = `${showtimeId}:${[...seats].sort((a, b) => a - b).join(',')}`;
            const result = await database.transaction(async transaction => {
                await transaction.query('SELECT pg_advisory_xact_lock($1,hashtext($2))', () => true, [customerId, storedKey]);
                const existing = await transaction.query(
                    'SELECT id,request_fingerprint FROM cinema.don_hang WHERE id_khach_hang=$1 AND idempotency_key=$2 FOR UPDATE',
                    row => ({ id: pgId(row, 'id'), fingerprint: pgText(row, 'request_fingerprint') }), [customerId, storedKey],
                );
                const previous = existing[0];
                if (previous) {
                    if (![5, 6, 7, 8, 9, 10].some(ttl => createHash('md5').update(`${seatIntent}:${ttl}`).digest('hex') === previous.fingerprint)) throw conflict('Idempotency-Key was already used for another seat reservation payload.');
                    return { ...await loadBooking(transaction, previous.id), replayed: true };
                }
                const available = await transaction.query(`SELECT sc.id FROM cinema.suat_chieu sc JOIN cinema.phim m ON m.id=sc.id_phim
 JOIN cinema.phong_chieu p ON p.id=sc.id_phong_chieu JOIN cinema.cum_rap c ON c.id=p.id_cum_rap
 WHERE sc.id=$1 AND sc.trang_thai='MO_BAN' AND m.tinh_trang='DANG_CHIEU' AND p.is_active AND c.is_active FOR SHARE OF sc,m,p,c`,
                    row => pgId(row,'id'), [showtimeId]);
                if (!available.length) throw conflict('Showtime is closed for new bookings.');
                const createdId = pgFirst(await transaction.query(
                    'SELECT booking_id FROM cinema.sp_tao_don_va_giu_ghe($1,$2,$3::integer[],$4,$5)',
                    row => pgId(row, 'booking_id'), [customerId, showtimeId, seats, storedKey, minutes],
                ));
                return loadBooking(transaction, createdId);
            });
            // The function intentionally commits the failed booking and audit record.
            // Throw only AFTER transaction() committed, never from its callback.
            if (result.trang_thai === 'THAT_BAI') throw conflict('One or more seats are unavailable. The failed reservation is retained in booking history.');
            return result;
        },
        async booking(id, identity): Promise<BookingRow | undefined> {
            return (await database.query(`${pgBookingSelect} ${bookingFrom} WHERE d.id=$1 AND ($2::boolean OR d.id_khach_hang=$3)`, pgBooking, [id, identity.role === 'ADMIN', identity.role === 'CUSTOMER' ? identity.id : null]))[0];
        },
        async seats(id): Promise<BookingSeat[]> {
            return database.query(`SELECT ct.id_ghe,g.ten_ghe,ct.gia_ve FROM cinema.chi_tiet_don_hang ct JOIN cinema.ghe g ON g.id=ct.id_ghe
 WHERE ct.id_don_hang=$1 ORDER BY g.hang_ghe,g.cot_ghe`, pgBookingSeat, [id]);
        },
        async history(identity, page, status, admin = false, reference): Promise<RepositoryPage<BookingRow>> {
            const where = `WHERE ($1::boolean OR d.id_khach_hang=$2) AND ($3::varchar IS NULL OR d.trang_thai=$3)
 AND ($4::varchar IS NULL OR d.ma_don_hang=$4
 OR EXISTS (SELECT 1 FROM cinema.thanh_toan t WHERE t.id_don_hang=d.id AND (
     t.ma_yeu_cau::text=lower($4) OR replace(t.ma_yeu_cau::text,'-','')=lower($4) OR t.ma_giao_dich_cong=$4))
 OR EXISTS (SELECT 1 FROM cinema.ve v WHERE v.id_don_hang=d.id AND v.ma_ve=$4))`;
            const values = [admin && identity.role === 'ADMIN', identity.role === 'CUSTOMER' ? identity.id : null, status ?? null, reference ?? null];
            const [items, counts] = await Promise.all([
                database.query(`${pgBookingSelect} ${bookingFrom} ${where} ORDER BY d.ngay_dat DESC,d.id DESC LIMIT $5 OFFSET $6`, pgBooking, [...values, page.limit, page.offset]),
                database.query(`SELECT count(*)::text AS total FROM cinema.don_hang d ${where}`, row => pgInteger(row, 'total'), values),
            ]);
            return { items, total: pgFirst(counts) };
        },
        async historySeats(ids): Promise<HistorySeatRow[]> {
            if (!ids.length) return [];
            return database.query(`SELECT ct.id_don_hang,ct.id_ghe,g.ten_ghe,ct.gia_ve FROM cinema.chi_tiet_don_hang ct
 JOIN cinema.ghe g ON g.id=ct.id_ghe WHERE ct.id_don_hang=ANY($1::integer[]) ORDER BY ct.id_don_hang,g.hang_ghe,g.cot_ghe`, pgHistorySeat, [ids]);
        },
        async cancel(id, customerId): Promise<void> {
            await database.transaction(async transaction => {
                if (!(await lockBooking(transaction, id, customerId))) throw new AppError(404, 'NOT_FOUND', 'Booking not found.');
                // Read after acquiring the same order lock as startPayment and paymentResult.
                const order = pgFirst(await transaction.query(`SELECT trang_thai,
 (het_han_luc IS NOT NULL AND het_han_luc > clock_timestamp()) AS active_hold,
 EXISTS (SELECT 1 FROM cinema.thanh_toan WHERE id_don_hang=$1) AS payment_started
 FROM cinema.don_hang WHERE id=$1`, row => ({
                    status: pgText(row, 'trang_thai'), activeHold: pgBool(row, 'active_hold'), paymentStarted: pgBool(row, 'payment_started'),
                }), [id]));
                if (order.status === 'DA_HUY') return;
                if (order.status !== 'CHO_THANH_TOAN' || !order.activeHold || order.paymentStarted)
                    throw conflict('Cancellation requires an active unpaid hold with no payment attempt.');
                await transaction.query('SELECT cinema.sp_huy_don_chua_thanh_toan($1,$2) AS cancelled', row => pgBool(row, 'cancelled'), [id, customerId]);
            });
        },
        async startPayment(id, customerId, key, provider, checkout): Promise<PaymentRow> {
            return database.transaction(async transaction => {
                if (!(await lockBooking(transaction, id, customerId))) throw new AppError(404, 'NOT_FOUND', 'Booking not found.');
                async function openSession(payment: PaymentRow) {
                    if (!checkout || payment.checkoutUrl || payment.trang_thai !== 'CHO') return payment;
                    const url = checkout(payment);
                    if (!url) return payment;
                    await transaction.command('UPDATE cinema.thanh_toan SET vnpay_checkout_url=$2 WHERE id=$1', [payment.id, url]);
                    return { ...payment, checkoutUrl: url };
                }
                if (provider === 'vnpay') {
                    await transaction.query('SELECT pg_advisory_xact_lock($1,hashtext($2))', () => true, [customerId, 'payment:' + key]);
                    const mapped = await transaction.query(`${pgPaymentSelect} WHERE id=(SELECT payment_id FROM cinema.payment_intent_keys WHERE customer_id=$1 AND intent_key=$2)`, pgPayment, [customerId, key]);
                    if (mapped[0]) {
                        if (mapped[0].id_don_hang !== id || mapped[0].provider !== provider) throw conflict('Payment intent belongs to another request.');
                        return openSession(mapped[0]);
                    }
                }
                const previous = await transaction.query(`${pgPaymentSelect} WHERE id_don_hang=$1 AND idempotency_key=$2`, pgPayment, [id, key]);
                if (previous[0]) {
                    if (previous[0].provider !== provider) throw conflict('Idempotency-Key belongs to another payment provider.');
                    return openSession(previous[0]);
                }
                const payable = pgFirst(await transaction.query(
                    "SELECT trang_thai='CHO_THANH_TOAN' AND het_han_luc>clock_timestamp() AS payable FROM cinema.don_hang WHERE id=$1",
                    row => pgBool(row, 'payable'), [id],
                ));
                if (!payable) throw conflict('Booking expired or is no longer payable.');
                const owned = pgFirst(await transaction.query(`SELECT EXISTS (SELECT 1 FROM cinema.chi_tiet_don_hang WHERE id_don_hang=$1)
 AND NOT EXISTS (SELECT 1 FROM cinema.chi_tiet_don_hang ct JOIN cinema.don_hang d ON d.id=ct.id_don_hang
 LEFT JOIN cinema.ghe_suat_chieu s ON s.id_suat_chieu=d.id_suat_chieu AND s.id_ghe=ct.id_ghe AND s.id_don_hang=d.id
 AND s.trang_thai='DANG_GIU' AND s.het_han_luc>clock_timestamp() WHERE ct.id_don_hang=$1 AND s.id_ghe IS NULL) AS owned`,
                    row => pgBool(row, 'owned'), [id]));
                if (!owned) throw conflict('Booking no longer owns all requested seats.');
                const pending = (await transaction.query(`${pgPaymentSelect} WHERE id_don_hang=$1 AND trang_thai='CHO'`, pgPayment, [id]))[0];
                if (pending) {
                    if (provider !== 'vnpay' || pending.provider !== provider) throw conflict('Another payment intent is pending.');
                    await transaction.command('INSERT INTO cinema.payment_intent_keys VALUES ($1,$2,$3)', [customerId,key,pending.id]);
                    return openSession(pending);
                }
                const paymentId = pgFirst(await transaction.query('SELECT payment_id FROM cinema.sp_bat_dau_thanh_toan($1,$2)', row => pgId(row, 'payment_id'), [id, provider]));
                await transaction.command('UPDATE cinema.thanh_toan SET idempotency_key=$2 WHERE id=$1', [paymentId, key]);
                if (provider === 'vnpay') await transaction.command('INSERT INTO cinema.payment_intent_keys VALUES ($1,$2,$3)', [customerId,key,paymentId]);
                return openSession(pgFirst(await transaction.query(`${pgPaymentSelect} WHERE id=$1`, pgPayment, [paymentId])));
            });
        },
        async paymentByReference(reference): Promise<PaymentRow | undefined> {
            return (await database.query(`${pgPaymentSelect} WHERE ma_yeu_cau=$1::uuid`, pgPayment, [reference]))[0];
        },
        async payment(id): Promise<PaymentRow | undefined> { return (await database.query(`${pgPaymentSelect} WHERE id=$1`, pgPayment, [id]))[0]; },
        async payments(id): Promise<PaymentRow[]> { return database.query(`${pgPaymentSelect} WHERE id_don_hang=$1 ORDER BY id DESC`, pgPayment, [id]); },
        async reserveVnpayQuery(payment) {
            return database.transaction(async tx => {
                await lockBooking(tx, payment.id_don_hang);
                await tx.query('SELECT id FROM cinema.thanh_toan WHERE id=$1 FOR UPDATE', row => pgId(row, 'id'), [payment.id]);
                const marker = 'QueryDr request: ' + payment.ma_yeu_cau;
                const retryAfter = pgFirst(await tx.query(`SELECT greatest(0,ceil(extract(epoch FROM
 max(thoi_gian) + interval '5 minutes' - clock_timestamp())))::int AS seconds
 FROM cinema.buoc_giao_dich WHERE id_don_hang=$1 AND ten_buoc='THANH_TOAN' AND thong_diep=$2`,
                    row => pgInteger(row, 'seconds'), [payment.id_don_hang, marker]));
                if (!retryAfter) {
                    await tx.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,trang_thai,thong_diep)
 VALUES($1,'THANH_TOAN','BAT_DAU',$2)`, [payment.id_don_hang, marker]);
                }
                return retryAfter;
            });
        },
        async paymentResult(reference, success, transactionId, amount, provider, evidence): Promise<PaymentResultRow[]> {
            return database.transaction(async transaction => {
                const found = await transaction.query('SELECT id_don_hang FROM cinema.thanh_toan WHERE ma_yeu_cau=$1::uuid', row => pgId(row, 'id_don_hang'), [reference]);
                if (!found[0]) throw new AppError(404, 'NOT_FOUND', 'Payment request not found.');
                const bookingId = found[0];
                await lockBooking(transaction, bookingId);
                const payment = pgFirst(await transaction.query(`${pgPaymentSelect} WHERE ma_yeu_cau=$1::uuid FOR UPDATE`, pgPayment, [reference]));
                if (payment.provider !== provider) throw conflict('Payment callback provider does not match the stored payment.');
                if (evidence) {
                    await transaction.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,trang_thai,thong_diep)
 SELECT $1,'THANH_TOAN','BAT_DAU',$2 WHERE NOT EXISTS
 (SELECT 1 FROM cinema.buoc_giao_dich WHERE id_don_hang=$1 AND thong_diep=$2)`, [bookingId, evidence]);
                }
                await transaction.query('SELECT id_ghe FROM cinema.ghe_suat_chieu WHERE id_don_hang=$1 ORDER BY id_ghe FOR UPDATE', row => pgId(row, 'id_ghe'), [bookingId]);
                if (!success && compareCinemaMoney(amount, payment.so_tien) !== 0) {
                    await transaction.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,trang_thai,thong_diep)
 VALUES($1,'THANH_TOAN','BAT_DAU','Failure callback amount mismatch: reconciliation required')`, [bookingId]);
                    return [{ trang_thai: payment.trang_thai }];
                }
                if (provider === 'vnpay' && success && ['THANH_CONG','CHO_HOAN_TIEN','DA_HOAN'].includes(payment.trang_thai)
                    && payment.ma_giao_dich_cong !== transactionId) {
                    await transaction.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,trang_thai,thong_diep)
 VALUES($1,'THANH_TOAN','BAT_DAU',$2)`, [bookingId, `Conflicting verified VNPAY receipt ${transactionId} for ${amount}; reconcile separately.`]);
                    return [{ trang_thai: payment.trang_thai, conflictingReceipt: true }];
                }
                const alreadyProcessed = payment.trang_thai !== 'CHO' && !(success && payment.trang_thai === 'THAT_BAI');
                await transaction.query('SELECT cinema.sp_xu_ly_ket_qua_thanh_toan($1::uuid,$2,$3,$4::numeric) AS result', row => pgText(row, 'result'), [reference, provider === 'vnpay' && !success && /^0+$/.test(transactionId) ? null : transactionId, success, amount]);
                return transaction.query('SELECT trang_thai FROM cinema.thanh_toan WHERE id=$1', row => ({ trang_thai: pgPaymentStatus(row), alreadyProcessed }), [payment.id]);
            });
        },
        async unknownPayment(id, detail): Promise<void> {
            await database.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,trang_thai,thong_diep)
 VALUES($1,'THANH_TOAN','BAT_DAU',$2)`, [id, detail ?? 'Verified UNKNOWN payment result: pending reconciliation']);
        },
        async issue(): Promise<void> { throw new AppError(409, 'OUTBOX_LEASE_REQUIRED', 'Ticket issuance requires a currently owned outbox lease.'); },
        async expire(): Promise<void> { await database.query('SELECT cinema.sp_giai_phong_ghe_het_han(100) AS expired', row => pgInteger(row, 'expired')); },
        async confirmVerifiedRefund(id, receipt, adminUsername) {
            await database.transaction(async tx => {
                const first = pgFirst(await tx.query('SELECT id_don_hang FROM cinema.thanh_toan WHERE id=$1', row => pgId(row, 'id_don_hang'), [id]));
                await lockBooking(tx, first);
                const payment = pgFirst(await tx.query(`${pgPaymentSelect} WHERE id=$1 FOR UPDATE`, pgPayment, [id]));
                if (payment.provider !== 'vnpay') throw conflict('Refund provider mismatch.');
                if (payment.trang_thai === 'DA_HOAN' && payment.ma_hoan_tien === receipt) return;
                if (payment.trang_thai !== 'CHO_HOAN_TIEN') throw conflict('Payment is not awaiting refund.');
                const done = pgFirst(await tx.query('SELECT cinema.sp_xac_nhan_hoan_tien($1) AS done', row => pgBool(row,'done'), [id]));
                if (!done) throw conflict('Refund was not confirmed.');
                await tx.command('UPDATE cinema.thanh_toan SET vnpay_refund_receipt=$2 WHERE id=$1', [id, receipt]);
                await tx.command(`INSERT INTO cinema.buoc_giao_dich(id_don_hang,ten_buoc,hanh_dong,trang_thai,thong_diep)
 VALUES($1,'HOAN_TIEN','BU_TRU','THANH_CONG',$2)`, [first,`ADMIN ${adminUsername}: verified full VNPAY refund ${receipt}`]);
            });
        },
        async confirmRefund(): Promise<void> { throw new AppError(409, 'OUTBOX_LEASE_REQUIRED', 'Refund completion requires a currently owned outbox lease.'); },
        async completeIssue(event: OutboxEvent): Promise<boolean> {
            if (event.loai_su_kien !== 'PHAT_HANH_VE') return false;
            return database.transaction(async transaction => {
                const deadline = await lockLease(transaction, event);
                if (!deadline) return false;
                const owned = pgFirst(await transaction.query(`SELECT EXISTS(SELECT 1 FROM cinema.chi_tiet_don_hang WHERE id_don_hang=$1)
 AND NOT EXISTS (SELECT ct.id_suat_chieu,ct.id_ghe FROM cinema.chi_tiet_don_hang ct WHERE ct.id_don_hang=$1
 EXCEPT SELECT id_suat_chieu,id_ghe FROM cinema.ghe_suat_chieu WHERE id_don_hang=$1 AND trang_thai='DA_BAN') AS owned`,
                    row => pgBool(row,'owned'),[event.id_don_hang]));
                if (!owned) throw conflict('Sold seats do not match the ticket order.');
                await transaction.query('SELECT cinema.sp_phat_hanh_ve($1) AS issued', row => pgInteger(row, 'issued'), [event.id_don_hang]);
                await verifyCompletion(transaction, event, deadline);
                return true;
            });
        },
        async completeRefund(event: OutboxEvent, reference: string, amount: string): Promise<boolean> {
            if (event.loai_su_kien !== 'HOAN_TIEN' || !reference) return false;
            return database.transaction(async transaction => {
                const deadline = await lockLease(transaction, event);
                if (!deadline) return false;
                const payment = pgFirst(await transaction.query(`${pgPaymentSelect} WHERE id=$1 FOR UPDATE`, pgPayment, [event.id_thanh_toan]));
                if (payment.id_don_hang !== event.id_don_hang || compareCinemaMoney(amount, payment.so_tien_gateway ?? payment.so_tien) !== 0)
                    throw conflict('Verified refund receipt does not match the leased payment.');
                const refunded = pgFirst(await transaction.query('SELECT cinema.sp_xac_nhan_hoan_tien($1) AS refunded', row => pgBool(row, 'refunded'), [payment.id]));
                if (!refunded) throw conflict('Refund completion was not confirmed by the database.');
                await verifyCompletion(transaction, event, deadline);
                return true;
            });
        },
        async tickets(id): Promise<TicketRow[]> { return database.query(`${ticketSelect} WHERE v.id_don_hang=$1 ORDER BY v.id`, pgTicket, [id]); },
        async ticket(id, identity): Promise<TicketRow | undefined> {
            return (await database.query(`${ticketSelect} WHERE v.id=$1::bigint AND ($2::boolean OR d.id_khach_hang=$3)`, pgTicket, [id, identity.role === 'ADMIN', identity.role === 'CUSTOMER' ? identity.id : null]))[0];
        },
        async steps(id): Promise<TransactionStepRow[]> {
            return database.query('SELECT id::text AS id,ten_buoc,hanh_dong,trang_thai,thong_diep,thoi_gian AS tao_luc FROM cinema.buoc_giao_dich WHERE id_don_hang=$1 ORDER BY thoi_gian,id', pgStep, [id]);
        },
        async dashboard(): Promise<BookingDashboard> {
            const [bookingsByStatus, amounts, catalog, paymentsByStatus, tickets, outbox] = await Promise.all([
                database.query('SELECT trang_thai AS status,count(*)::text AS count FROM cinema.don_hang GROUP BY trang_thai ORDER BY trang_thai', row => ({ status: pgState(row.status, ['KHOI_TAO','CHO_THANH_TOAN','DA_THANH_TOAN','HOAN_TAT','THAT_BAI','HET_HAN','DA_HUY','CHO_HOAN_TIEN','DA_HOAN_TIEN'] as const, 'status'), count: pgInteger(row, 'count') })),
                database.query(`SELECT coalesce(sum(so_tien_thuc_nhan),0)::text AS revenue,
 coalesce(sum(so_tien_thuc_nhan) FILTER (WHERE cong_thanh_toan='vnpay'),0)::text AS sandbox,
 coalesce(sum(so_tien_thuc_nhan) FILTER (WHERE cong_thanh_toan='simulator'),0)::text AS simulator
 FROM cinema.thanh_toan WHERE trang_thai='THANH_CONG'`, row => ({
                    revenue: pgMoney(row, 'revenue'), sandboxRevenue: pgMoney(row, 'sandbox'), simulatorRevenue: pgMoney(row, 'simulator'),
                })),
                database.query(`SELECT (SELECT count(*) FROM cinema.phim) AS movies,
 (SELECT count(*) FROM cinema.cum_rap) AS cinemas, (SELECT count(*) FROM cinema.phong_chieu) AS rooms,
 (SELECT count(*) FROM cinema.suat_chieu) AS showtimes`, row => ({
                    movies: pgInteger(row, 'movies'), cinemas: pgInteger(row, 'cinemas'),
                    rooms: pgInteger(row, 'rooms'), showtimes: pgInteger(row, 'showtimes'),
                })),
                database.query('SELECT trang_thai,count(*) AS count FROM cinema.thanh_toan GROUP BY trang_thai ORDER BY trang_thai',
                    row => ({ status: pgPaymentStatus(row), count: pgInteger(row, 'count') })),
                database.query('SELECT count(*)::text AS count FROM cinema.ve', row => pgInteger(row, 'count')),
                database.query("SELECT count(*)::text AS count FROM cinema.outbox_su_kien WHERE trang_thai='THAT_BAI'", row => pgInteger(row, 'count')),
            ]);
            const { revenue, sandboxRevenue, simulatorRevenue } = pgFirst(amounts);
            const statistics = { ...pgFirst(catalog), paymentsByStatus, sandboxRevenue, simulatorRevenue };
            return { bookingsByStatus, statistics, revenue, currency: 'VND', issuedTickets: pgFirst(tickets), failedOutboxEvents: pgFirst(outbox) };
        },
    };
}

export const cinemaPostgresBookingRepository = createCinemaPostgresBookingRepository();
