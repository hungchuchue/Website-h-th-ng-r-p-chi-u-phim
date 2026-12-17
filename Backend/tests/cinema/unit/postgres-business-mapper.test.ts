import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pgBigint, pgBooking, pgMoney, pgOutbox, pgPayment, pgTicket } from '../../../src/repositories/cinema.postgres.mapper';
import type { PgCinemaRow } from '../../../src/repositories/cinema.postgres-store.repository';

const now = new Date('2026-11-03T03:00:00.000Z');

test('PostgreSQL money and BIGINT mappings preserve the full database precision', () => {
    const row: PgCinemaRow = { amount: '9999999999999999.99', id: '9223372036854775807' };
    assert.equal(pgMoney(row, 'amount'), '9999999999999999.99');
    assert.equal(pgBigint(row, 'id'), '9223372036854775807');
    assert.throws(() => pgBigint({ id: 9007199254740992 }, 'id'));
    assert.throws(() => pgMoney({ amount: '1.005' }, 'amount'));
});

test('a retained failed booking keeps its native state and null hold deadline', () => {
    const row: PgCinemaRow = {
        id: 12, id_khach_hang: 8, id_suat_chieu: 4, ma_don: 'DH-TEST', tong_tien: '150000.00',
        trang_thai: 'THAT_BAI', het_han_luc: null, tao_luc: now, ly_do_that_bai: 'Seat already held/sold',
        last_payment_status: null, ticket_count: '0',
    };
    const booking = pgBooking(row);
    assert.equal(booking.trang_thai, 'THAT_BAI');
    assert.equal(booking.het_han_luc, null);
    assert.equal(booking.tong_tien, '150000.00');
    assert.equal(booking.last_payment_status, null);
});

test('outbox processing state is not collapsed and an unknown failure counter remains null', () => {
    const row: PgCinemaRow = {
        id: '9007199254740993', event_key: 'ISSUE:12', id_don_hang: 12, id_thanh_toan: null,
        loai_su_kien: 'PHAT_HANH_VE', trang_thai: 'DANG_XU_LY', so_lan_xu_ly: 3,
        xu_ly_sau: now, lock_token: '4a6f8b13-31e2-43c9-8229-9833763e2474', locked_until: now, thong_diep_loi: null,
    };
    const event = pgOutbox(row);
    assert.equal(event.id, '9007199254740993');
    assert.equal(event.trang_thai, 'DANG_XU_LY');
    assert.equal(event.so_lan_xu_ly, 3);
    assert.equal(event.so_lan_thu, null);
});

test('payment refund state and nullable timestamps are returned without invented references', () => {
    const row: PgCinemaRow = {
        id: 2, id_don_hang: 12, ma_yeu_cau: '4a6f8b13-31e2-43c9-8229-9833763e2474', provider: 'simulator',
        so_tien: '123.45', so_tien_gateway: '123.45', don_vi_tien: 'VND', trang_thai: 'DA_HOAN',
        ma_giao_dich_cong: 'SIM-TEST', ma_hoan_tien: null, thoi_gian_tao: now, thoi_gian_cap_nhat: null,
    };
    const payment = pgPayment(row);
    assert.equal(payment.trang_thai, 'DA_HOAN');
    assert.equal(payment.ma_hoan_tien, null);
    assert.equal(payment.thoi_gian_cap_nhat, null);
});

test('ticket BIGINT and native used-ticket state remain lossless', () => {
    const row: PgCinemaRow = {
        id: '9007199254740993', id_don_hang: 12, id_suat_chieu: 4, id_ghe: 2, ma_ve: 'VE-TEST',
        qr_token: 'a'.repeat(64), gia_ve: '75000.25', trang_thai: 'DA_SU_DUNG', ten_phim: 'Database movie',
        bat_dau_luc: now, ten_phong: 'Room', ten_cum_rap: 'Cinema', ten_ghe: 'A2',
    };
    const ticket = pgTicket(row);
    assert.equal(ticket.id, '9007199254740993');
    assert.equal(ticket.trang_thai, 'DA_SU_DUNG');
    assert.equal(ticket.gia_ve, '75000.25');
});
