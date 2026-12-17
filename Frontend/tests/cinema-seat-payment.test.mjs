import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentQrUrl, bookingInfoQr } from '../src/utils/cinema-payment-qr.ts';
import { compareSeatRows, seatVisualState, seatTypeLabels } from '../src/utils/cinema-seats.ts';

test('QR requires a real active backend URL; simulator and expired holds cannot show a payment QR', () => {
  const url = 'https://payments.example/checkout?order=42';
  assert.equal(paymentQrUrl(url, false, true), url);
  assert.equal(paymentQrUrl(null, false, true), null);
  assert.equal(paymentQrUrl(url, true, true), null);
  assert.equal(paymentQrUrl(url, false, false), null);
  for (const value of ['javascript:alert(1)', 'data:text/plain,demo', 'http://example.com', 'https://user:secret@example.com', '/cinema']) assert.equal(paymentQrUrl(value, false, true), null);
});
test('server seat state overrides stale selection and ownership', () => {
  assert.equal(seatVisualState('DA_BAN', true, true), 'sold');
  assert.equal(seatVisualState('DANG_GIU', true, false), 'held');
  assert.equal(seatVisualState('DANG_GIU', false, true), 'own');
  assert.equal(seatVisualState('TRONG', false, true), 'free');
  assert.equal(seatVisualState('TRONG', true, false), 'selected');
});
test('seat rows preserve physical ordering beyond Z and expose double-seat type', () => {
  assert.deepEqual(['AA', 'H', 'B', 'A', 'Z', 'AB'].sort(compareSeatRows), ['A','B','H','Z','AA','AB']);
  assert.equal(seatTypeLabels.DOI, 'Ghế đôi');
});

test('informational QR explicitly excludes money transfer and ticket validity', () => {
 const text = bookingInfoQr('TRD-123');
 assert.match(text, /TRD-123/);
 assert.match(text, /KHONG DUNG DE THANH TOAN HOAC VAO RAP/);
 assert.match(text, /khong thay doi trang thai/);
 assert.equal(text.includes('https://'), false);
});
