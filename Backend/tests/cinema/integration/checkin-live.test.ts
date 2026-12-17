import { testAdminLogin } from './admin-credentials';
import { OutboxProcessor } from '../../../src/jobs/cinema.outbox.worker';
import { createCinemaPaymentService } from '../../../src/services/cinema.payment.service';
import { createCinemaPostgresOutboxRepository } from '../../../src/repositories/cinema.postgres-outbox.repository';
import { createCinemaPostgresBookingRepository } from '../../../src/repositories/cinema.postgres-booking.repository';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import pool from '../../../src/config/database';
import { signCallback } from '../../../src/lib/cinema.simulator';
import type { PaymentCallback } from '../../../src/types/cinema.payment.types';

function object(value: unknown): Record<string, unknown> { assert(value && typeof value === 'object' && !Array.isArray(value)); return Object.fromEntries(Object.entries(value)); }
function str(value: unknown): string { assert(typeof value === 'string'); return value; }
function num(value: unknown): number { assert(typeof value === 'number' && Number.isSafeInteger(value)); return value; }
function list(value: unknown): unknown[] { assert(Array.isArray(value)); return value; }
const enabled = process.env.CINEMA_CHECKIN_LIVE_TEST === 'true';
test('Neon dev: signed payment -> stored tickets -> ADMIN check-in exactly once', { skip: !enabled }, async () => {
  assert.equal(new URL(process.env.DATABASE_URL || '').hostname, 'ep-broad-star-b410ys0f-pooler.c-6.us-east-2.aws.neon.tech');
  assert.equal(process.env.CINEMA_TEST_BRANCH_ID, 'br-blue-bar-b4hrsy8g');
  const api = 'http://127.0.0.1:3003/api/v1';
  const credentials = object(JSON.parse(readFileSync('/private/tmp/troond-neon-ui-credentials.json','utf8')));
  assert.equal(credentials.branchId, process.env.CINEMA_TEST_BRANCH_ID);
  async function request(path: string, method = 'GET', body?: object, token?: string, key?: string, signature?: string) {
    const response = await fetch(api + path, { method, headers: { ...(body ? { 'Content-Type':'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(key ? { 'Idempotency-Key':key } : {}), ...(signature ? { 'X-Cinema-Signature':signature } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
    const envelope = object(await response.json());
    return { status: response.status, data: envelope.data, message: envelope.message };
  }
  async function login(role: string, index = 0) {
    if (role === 'ADMIN') {
      const response = await request('/cinema/auth/login', 'POST', testAdminLogin());
      assert.equal(response.status, 200); return str(object(response.data).accessToken);
    }
    const account = list(credentials.accounts).map(object).filter(a => a.role === role)[index]; assert(account);
    const response = await request('/cinema/auth/login','POST',{ email: str(account.email), password: str(account.password), accountType: role });
    assert.equal(response.status,200); return str(object(response.data).accessToken);
  }
  const admin = await login('ADMIN'), customer = await login('CUSTOMER'), other = await login('CUSTOMER',1);
  assert.equal((await request('/cinema/auth/me','GET',undefined,customer)).status,200);
  assert.equal((await request('/cinema/tickets/verify','POST',{ qrToken:'0'.repeat(64) })).status,401);
  assert.equal((await request('/cinema/tickets/check-in','POST',{ qrToken:'0'.repeat(64) },customer)).status,403);
  assert.equal((await request('/cinema/tickets/check-in','POST',{ qrToken:'invalid' },admin)).status,400);
  assert.equal((await request('/cinema/tickets/verify','POST',{ qrToken:'0'.repeat(64) },admin)).status,404);
  const room = await request('/admin/rooms','POST',{ cinemaId:2, name:`Soát vé dev ${Date.now()}`, seats:[1,2,3,4].map(number => ({ row:'A',number,type:'THUONG',surcharge:'0.00' })) },admin);
  assert.equal(room.status,201);
  const show = await request('/admin/showtimes','POST',{ movieId:10,roomId:num(object(room.data).id),startsAt:new Date(Date.now()+10*60000).toISOString(),basePrice:'75000.00' },admin);
  assert.equal(show.status,201); const showId=num(object(show.data).id);
  const map = object((await request(`/showtimes/${showId}/seats`)).data);
  const seats=list(map.seats).map(object).map(s=>num(s.seatId));
  const held=await request('/bookings/holds','POST',{showtimeId:showId,seatIds:seats},customer,randomUUID()); assert.equal(held.status,201);
  const bookingId=num(object(held.data).bookingId);
  assert.equal((await request(`/bookings/${bookingId}/tickets`,'GET',undefined,other)).status,404);
  assert.equal(list((await request(`/bookings/${bookingId}/tickets`,'GET',undefined,customer)).data).length,0);
  const payment=await request(`/bookings/${bookingId}/payments`,'POST',{provider:'simulator'},customer,randomUUID()); assert.equal(payment.status,200);
  const p=object(payment.data); assert.equal(p.paymentUrl,null);
  const body: PaymentCallback = { bookingId,paymentReference:str(p.paymentReference),transactionId:`CHECKIN-${randomUUID()}`,amount:str(p.amount),currency:'VND',status:'SUCCESS',timestamp:Math.floor(Date.now()/1000) };
  assert.equal((await request('/webhooks/payments/simulator','POST',body,undefined,undefined,'0'.repeat(64))).status,401);
  const signature=signCallback(body,str(process.env.CINEMA_SIMULATOR_SECRET));
  assert.equal((await request('/webhooks/payments/simulator','POST',body,undefined,undefined,signature)).status,200);
  const tickets=list((await request(`/bookings/${bookingId}/tickets`,'GET',undefined,customer)).data).map(object); assert.equal(tickets.length,4);
  assert.equal((await request('/webhooks/payments/simulator','POST',body,undefined,undefined,signature)).status,200);
  assert.equal(list((await request(`/bookings/${bookingId}/tickets`,'GET',undefined,customer)).data).length,4);
  const t=tickets[0]; assert(t); const qr=str(t.qrToken); assert.match(qr,/^[a-f0-9]{64}$/);
  const stored=await pool.query('SELECT qr_token FROM cinema.ve WHERE id=$1 AND id_don_hang=$2',[str(t.id),bookingId]); assert.equal(stored.rows[0].qr_token,qr);
  const preview=await request('/cinema/tickets/verify','POST',{qrToken:qr},admin); assert.equal(preview.status,200); assert.equal(object(preview.data).eligible,true); assert.equal(object(preview.data).qrToken,undefined);
  const results=await Promise.all([request('/cinema/tickets/check-in','POST',{qrToken:qr},admin),request('/cinema/tickets/check-in','POST',{ticketCode:str(t.ticketCode)},admin)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await request('/cinema/tickets/check-in','POST',{qrToken:qr},admin)).status,409);
  assert.equal(object((await request('/cinema/tickets/verify','POST',{ticketCode:str(t.ticketCode)},admin)).data).status,'DA_SU_DUNG');
  // Only this test's tickets and screening on the explicitly guarded dev branch are changed.
  const cancelled=tickets[1]; assert(cancelled);
  await pool.query("UPDATE cinema.ve SET trang_thai='DA_HUY' WHERE id=$1 AND id_don_hang=$2",[str(cancelled.id),bookingId]);
  assert.equal((await request('/cinema/tickets/check-in','POST',{qrToken:str(cancelled.qrToken)},admin)).status,409);
  await pool.query("UPDATE cinema.suat_chieu SET thoi_gian_bat_dau=thoi_gian_bat_dau+interval '2 hours',thoi_gian_ket_thuc=thoi_gian_ket_thuc+interval '2 hours' WHERE id=$1 AND id_phong_chieu=$2",[showId,num(object(room.data).id)]);
  const remaining=tickets[2]; assert(remaining);
  const outside=await request('/cinema/tickets/check-in','POST',{qrToken:str(remaining.qrToken)},admin); assert.equal(outside.status,409); assert.match(str(outside.message),/thời gian soát vé/);
  await pool.query("UPDATE cinema.suat_chieu SET thoi_gian_bat_dau=thoi_gian_bat_dau-interval '2 hours',thoi_gian_ket_thuc=thoi_gian_ket_thuc-interval '2 hours' WHERE id=$1 AND id_phong_chieu=$2",[showId,num(object(room.data).id)]);
  writeFileSync('/private/tmp/troond-checkin-evidence.json',JSON.stringify({ bookingId,showtimeId:showId,ticketCode:str(remaining.ticketCode),ticketId:str(remaining.id),branchId:process.env.CINEMA_TEST_BRANCH_ID,concurrentStatuses:results.map(r=>r.status),issued:4 }),{mode:0o600});
  console.log('PASS: login/me, ownership, 401/403/400/404, signed simulator payment, 4 stored QR tickets, idempotent issuance, manual lookup, concurrent 200+409, used/cancelled/window rejection. No real money transferred.');
});
test.after(async()=>{ await pool.end(); });

test('Neon dev: outbox recovers issuance failure without releasing paid seats', { skip: !enabled }, async () => {
  assert.equal(new URL(process.env.DATABASE_URL || '').hostname,'ep-broad-star-b410ys0f-pooler.c-6.us-east-2.aws.neon.tech');
  assert.equal(process.env.CINEMA_TEST_BRANCH_ID,'br-blue-bar-b4hrsy8g');
  const credentials=object(JSON.parse(readFileSync('/private/tmp/troond-neon-ui-credentials.json','utf8')));
  const evidence=object(JSON.parse(readFileSync('/private/tmp/troond-checkin-evidence.json','utf8')));
  assert.equal(credentials.branchId,process.env.CINEMA_TEST_BRANCH_ID);
  assert.equal(evidence.branchId,process.env.CINEMA_TEST_BRANCH_ID);
  async function api(path: string, method='GET', body?: object, token?: string) {
    const r=await fetch('http://127.0.0.1:3003/api/v1'+path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
    const envelope=object(await r.json());assert(r.ok,`${path}: ${r.status} ${envelope.message}`);return object(envelope.data);
  }
  async function login(role: string) {
    if (role === 'ADMIN') return str((await api('/cinema/auth/login', 'POST', testAdminLogin())).accessToken);
    const a=list(credentials.accounts).map(object).find(a=>a.role===role);assert(a);return str((await api('/cinema/auth/login','POST',{email:str(a.email),password:str(a.password),accountType:role})).accessToken); }
  const admin=await login('ADMIN'), customer=await login('CUSTOMER');
  const prior=await api(`/showtimes/${num(evidence.showtimeId)}`);
  const show=await api('/admin/showtimes','POST',{movieId:10,roomId:num(prior.roomId),startsAt:new Date(Date.now()+4*3600000).toISOString(),basePrice:'75000.00'},admin);
  const seat=object(list((await api(`/showtimes/${num(show.id)}/seats`)).seats)[0]);
  const held=await api('/bookings/holds','POST',{showtimeId:num(show.id),seatIds:[num(seat.seatId)]},customer);
  const bookingId=num(held.bookingId), payment=await api(`/bookings/${bookingId}/payments`,'POST',{provider:'simulator'},customer);
  const repo=createCinemaPostgresBookingRepository(), outbox=createCinemaPostgresOutboxRepository();
  const failing = new OutboxProcessor(outbox,{...repo,completeIssue:async()=>{throw new Error('Injected development issuance outage');}});
  const service=createCinemaPaymentService(repo,undefined,undefined,async key=>{await failing.processOne(key);});
  const callback: PaymentCallback={bookingId,paymentReference:str(payment.paymentReference),transactionId:`CHECKIN-RECOVERY-${randomUUID()}`,amount:str(payment.amount),currency:'VND',status:'SUCCESS',timestamp:Math.floor(Date.now()/1000)};
  await service.webhook('simulator',callback,signCallback(callback,str(process.env.CINEMA_SIMULATOR_SECRET)));
  assert.equal((await repo.tickets(bookingId)).length,0);
  const states=await pool.query("SELECT d.trang_thai AS booking,g.trang_thai AS seat,o.trang_thai AS event FROM cinema.don_hang d JOIN cinema.ghe_suat_chieu g ON g.id_don_hang=d.id JOIN cinema.outbox_su_kien o ON o.id_don_hang=d.id WHERE d.id=$1",[bookingId]);
  assert.equal(states.rows[0].booking,'DA_THANH_TOAN');assert.equal(states.rows[0].seat,'DA_BAN');assert.equal(states.rows[0].event,'THAT_BAI');
  // Advance only this fixture's retry due time; retain failure and lease state.
  await pool.query("UPDATE cinema.outbox_su_kien SET xu_ly_sau=clock_timestamp() WHERE event_key=$1 AND id_don_hang=$2 AND trang_thai='THAT_BAI'",[`ISSUE:${bookingId}`,bookingId]);
  const worker=new OutboxProcessor(outbox,repo);
  assert.equal(await worker.processOne(`ISSUE:${bookingId}`),true);
  assert.equal((await repo.tickets(bookingId)).length,1);
  assert.equal(await worker.processOne(`ISSUE:${bookingId}`),false);
  assert.equal((await repo.tickets(bookingId)).length,1);
  console.log(`PASS: booking ${bookingId} paid, issuance outage retained DA_BAN seats, real outbox retry issued exactly one ticket.`);
});
