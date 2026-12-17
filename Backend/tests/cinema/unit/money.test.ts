import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareCinemaMoney, moneyMinorUnits, normalizeCinemaMoney, sumCinemaMoney } from '../../../src/utils/cinema.money';
import { parseCallback, canonicalCallback, signCallback, SimulatorGateway } from '../../../src/lib/cinema.simulator';
import * as validation from '../../../src/utils/cinema.validation';
import { decodeTicket, decodeMovie, decodeBooking } from '../../../src/repositories/cinema.sql.mapper';
import { bookingDto } from '../../../src/services/cinema.booking.service';

test('NUMERIC(18,2) decimal strings retain every digit without rounding', () => {
    assert.equal(normalizeCinemaMoney('9999999999999999.99'), '9999999999999999.99');
    assert.equal(moneyMinorUnits('9999999999999999.99'), 999999999999999999n);
    assert.equal(normalizeCinemaMoney('00000001.2'), '1.20');
    assert.equal(normalizeCinemaMoney(0.29), '0.29');
    assert.equal(compareCinemaMoney('90071992547409.91', '90071992547409.92'), -1);
    assert.equal(sumCinemaMoney(['90071992547409.91', '0.01']), '90071992547409.92');
});

test('malformed, negative, excessive-scale and imprecise legacy numeric amounts are rejected', () => {
    for (const value of ['-1', '1.001', '1e3', '10000000000000000.00', Infinity, NaN, -1, 90071992547409.92])
        assert.throws(() => normalizeCinemaMoney(value));
    assert.equal(validation.money('1000000000.00'), '1000000000.00');
    assert.throws(() => validation.money('1000000000.01'));
    assert.throws(() => sumCinemaMoney(['9999999999999999.99', '0.01']));
});

test('sandbox callback signing uses the same exact canonical decimal for string and supported legacy input', () => {
    const body = { bookingId: 1, paymentReference: 'test-payment', transactionId: 'test-transaction', amount: '1999999999999.99', currency: 'VND', status: 'SUCCESS', timestamp: 1793491200 };
    const callback = parseCallback(body);
    assert.equal(callback.amount, '1999999999999.99');
    assert(canonicalCallback(callback).includes('"1999999999999.99"'));
    const secret = 'dedicated-test-simulator-secret-thirty-two-characters';
    const gateway = new SimulatorGateway(secret, 'test', () => body.timestamp * 1000);
    assert.equal(gateway.verifyCallback(body, signCallback(callback, secret)).amount, body.amount);
    const legacy = parseCallback({ ...body, amount: 75000 });
    const exact = parseCallback({ ...body, amount: '75000.00' });
    assert.equal(signCallback(legacy, secret), signCallback(exact, secret));
});

test('ticket BIGINT and native status are preserved by the typed decoder', () => {
    const row = { id: '9007199254740993', id_don_hang: 1, id_suat_chieu: 2, id_ghe: 3, ma_ve: 'TEST-TICKET', qr_token: 'a'.repeat(64), gia_ve: '9999999999999999.99', trang_thai: 'DA_SU_DUNG', ten_phim: 'Test movie', bat_dau_luc: new Date('2026-11-01T12:00:00Z'), ten_phong: 'Test room', ten_cum_rap: 'Test cinema', ten_ghe: 'A1' };
    const ticket = decodeTicket(row);
    assert.equal(ticket.id, row.id); assert.equal(ticket.gia_ve, row.gia_ve); assert.equal(ticket.trang_thai, 'DA_SU_DUNG');
    assert.equal(validation.positiveBigIntId(row.id), row.id);
    assert.throws(() => validation.positiveBigIntId(9007199254740992));
});

test('nullable database metadata and failed-booking expiry remain null', () => {
    const movie = decodeMovie({ id: 1, ten_phim: 'Test movie', mo_ta: null, the_loai: null, dao_dien: null, thoi_luong: 120, ngay_khoi_chieu: null, poster_url: null, trailer_url: null, trang_thai: 'SAP_CHIEU' });
    assert.equal(movie.poster_url, null); assert.equal(movie.ngay_khoi_chieu, null); assert.equal(movie.trang_thai, 'SAP_CHIEU');
    const booking = decodeBooking({ id: 1, id_khach_hang: 2, id_suat_chieu: 3, ma_don: 'TEST-FAILED', tong_tien: '75000.00', trang_thai: 'THAT_BAI', het_han_luc: null, tao_luc: new Date(), ly_do_that_bai: 'Seat unavailable' });
    assert.equal(booking.het_han_luc, null); assert.equal(booking.trang_thai, 'THAT_BAI');
    const requestedSeats = [{ id_ghe: 1, ten_ghe: 'A1', gia_ve: '75000.00' }];
    assert.deepEqual(bookingDto(booking, requestedSeats).selectedSeats, []);
    assert.equal(requestedSeats.length, 1);
});
