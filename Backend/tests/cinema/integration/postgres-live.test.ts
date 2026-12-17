import { testAdminLogin } from './admin-credentials';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { closeSync, constants, fchmodSync, openSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import pool from '../../../src/config/database';
import { createCinemaPostgresAuthRepository } from '../../../src/repositories/cinema.postgres-auth.repository';
import { hashCinemaPassword } from '../../../src/services/cinema.auth.service';
import { cinemaPostgresStore, type PgCinemaStore } from '../../../src/repositories/cinema.postgres-store.repository';
import { createCinemaPostgresBookingRepository } from '../../../src/repositories/cinema.postgres-booking.repository';
import { createCinemaPostgresOutboxRepository } from '../../../src/repositories/cinema.postgres-outbox.repository';
import { pgId, pgInteger, pgText } from '../../../src/repositories/cinema.postgres.mapper';
import { OutboxProcessor } from '../../../src/jobs/cinema.outbox.worker';
import { signCallback, SimulatorGateway } from '../../../src/lib/cinema.simulator';
import type { PaymentCallback } from '../../../src/types/cinema.payment.types';

const productionBranch = 'br-red-glade-b4lynw4s';
const enabled = process.env.CINEMA_PG_LIVE_TEST === 'true';
const runId = `TEST-NEON-${randomUUID()}`;
const password = `Cinema-dev-test-${randomUUID()}`;
const database = cinemaPostgresStore;
const bookings = createCinemaPostgresBookingRepository(database);
const outbox = createCinemaPostgresOutboxRepository(database);

function object(value: unknown): Record<string, unknown> {
    assert(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object.');
    return Object.fromEntries(Object.entries(value));
}
function text(value: unknown): string {
    assert.equal(typeof value, 'string');
    assert(typeof value === 'string');
    return value;
}
function id(value: unknown): number {
    assert(typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647);
    return value;
}
function list(value: unknown): unknown[] {
    assert(Array.isArray(value));
    return value;
}
function decimal(value: unknown): string {
    const result = text(value);
    assert.match(result, /^(0|[1-9]\d{0,15})\.\d{2}$/);
    return result;
}
function required(name: string): string {
    const value = process.env[name];
    assert(value, `Missing explicit development test guard: ${name}.`);
    return value;
}
function normalizedHost(host: string): string {
    return host.replace('-pooler.', '.').toLowerCase();
}

interface Session { id: number; token: string; email: string; }
interface ApiResult { status: number; data: unknown; }
interface Fixture { showtimeId: number; seatIds: number[]; }
interface Held { bookingId: number; total: string; }
interface Payment { id: number; reference: string; amount: string; }
let api = '', simulatorSecret = '', movieId = 0, cinemaId = 0;
let admin: Pick<Session, 'token'>, customerA: Session, customerB: Session;
const uiAccounts: { id: number; email: string; role: 'CUSTOMER' | 'ADMIN'; password: string }[] = [];
const uiFixtures: { showtimeId: number; seatIds: number[] }[] = [];
const uiBookings: { bookingId: number; showtimeId: number; customerId: number }[] = [];
let paidBookingId: number | null = null;

function persistUiCredentials(): void {
    const file = openSync('/private/tmp/troond-neon-ui-credentials.json', constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600);
    try {
        fchmodSync(file, 0o600);
        writeFileSync(file, JSON.stringify({ branchId: process.env.CINEMA_TEST_BRANCH_ID, api, runId, accounts: uiAccounts, movieId, cinemaId, fixtures: uiFixtures, bookings: uiBookings, paidBookingId }));
    } finally { closeSync(file); }
}

async function request(path: string, method = 'GET', body?: object, session?: Pick<Session, 'token'>, key?: string, signature?: string): Promise<ApiResult> {
    const headers: Record<string, string> = { 'X-Correlation-Id': randomUUID() };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (session) headers.Authorization = `Bearer ${session.token}`;
    if (key) headers['Idempotency-Key'] = key;
    if (signature) headers['X-Cinema-Signature'] = signature;
    const response = await fetch(api + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30000) });
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    const payload: unknown = await response.json();
    const envelope = object(payload);
    assert.equal(envelope.code, response.status, `${method} ${path} envelope status`);
    return { status: response.status, data: envelope.data };
}
function success(result: ApiResult, status = 200): unknown {
    assert.equal(result.status, status, 'Unexpected API HTTP status. Sensitive response details are deliberately omitted.');
    return result.data;
}
async function login(email: string, role: 'CUSTOMER' | 'ADMIN'): Promise<Session> {
    const data = object(success(await request('/cinema/auth/login', 'POST', { email, password, accountType: role })));
    const user = object(data.user);
    assert.equal(user.email, email); assert.equal(user.role, role);
    const session = { id: id(user.id), token: text(data.accessToken), email };
    const me = object(success(await request('/cinema/auth/me', 'GET', undefined, session)));
    assert.equal(me.id, session.id); assert.equal(me.email, email); assert.equal(me.role, role);
    uiAccounts.push({ id: session.id, email, role, password });
    persistUiCredentials();
    return session;
}
async function register(label: string): Promise<Session> {
    const email = `${runId.toLowerCase()}.${label}@example.test`;
    const response = await request('/cinema/auth/register', 'POST', { email, password, displayName: `${runId} ${label}` });
    const data = object(success(response, 201));
    const user = object(data.user);
    assert.equal(user.email, email); assert.equal(user.role, 'CUSTOMER');
    const stored = await database.query('SELECT id,password_hash FROM public.users WHERE email=$1 AND role=\'CUSTOMER\'', row => ({ id: pgId(row, 'id'), hash: pgText(row, 'password_hash') }), [email]);
    assert.equal(stored.length, 1); assert.equal(stored[0]?.id, user.id);
    assert.match(stored[0]?.hash ?? '', /^\$argon2id\$/);
    assert.equal(JSON.stringify(data).includes('$argon2'), false);
    return login(email, 'CUSTOMER');
}
async function fixture(): Promise<Fixture> {
    const room = object(success(await request('/admin/rooms', 'POST', {
        cinemaId, name: `TEST-Room-${randomUUID()}`,
        seats: [1, 2, 3].map(number => ({ row: 'A', number, type: number === 3 ? 'VIP' : 'THUONG', surcharge: number === 3 ? '10000.00' : '0.00' })),
    }, admin), 201));
    const showtime = object(success(await request('/admin/showtimes', 'POST', { movieId, roomId: id(room.id), startsAt: new Date(Date.now() + 86400000).toISOString(), basePrice: '75000.00' }, admin), 201));
    const map = object(success(await request(`/showtimes/${id(showtime.id)}/seats`)));
    const seats = list(map.seats).map(value => object(value));
    assert.equal(seats.length, 3); assert(seats.every(seat => seat.status === 'TRONG'));
    assert.equal(decimal(seats[2]?.price), '85000.00');
    const result = { showtimeId: id(showtime.id), seatIds: seats.map(seat => id(seat.seatId)) };
    uiFixtures.push(result); persistUiCredentials();
    return result;
}
async function hold(f: Fixture, session = customerA, key = randomUUID()): Promise<Held> {
    const data = object(success(await request('/bookings/holds', 'POST', { showtimeId: f.showtimeId, seatIds: [f.seatIds[0]] }, session, key), 201));
    assert.equal(data.status, 'CHO_THANH_TOAN');
    assert.equal(decimal(data.totalAmount), '75000.00');
    assert.equal(typeof data.expiresAt, 'string');
    const result = { bookingId: id(data.bookingId), total: decimal(data.totalAmount) };
    uiBookings.push({ bookingId: result.bookingId, showtimeId: f.showtimeId, customerId: session.id });
    persistUiCredentials();
    return result;
}
async function payment(held: Held, session = customerA, key = randomUUID()): Promise<Payment> {
    const data = object(success(await request(`/bookings/${held.bookingId}/payments`, 'POST', { provider: 'simulator' }, session, key)));
    assert.equal(data.paymentUrl, null); assert.equal(data.simulationRequired, true);
    assert.equal(decimal(data.amount), held.total);
    return { id: id(data.id), reference: text(data.paymentReference), amount: decimal(data.amount) };
}
async function callback(held: Held, p: Payment, status: PaymentCallback['status'], transactionId = `${runId}-${randomUUID()}`): Promise<ApiResult> {
    const body: PaymentCallback = { bookingId: held.bookingId, paymentReference: p.reference, transactionId, amount: p.amount, currency: 'VND', status, timestamp: Math.floor(Date.now() / 1000) };
    return request('/webhooks/payments/simulator', 'POST', body, undefined, undefined, signCallback(body, simulatorSecret));
}
async function seatStates(f: Fixture): Promise<Record<string, unknown>[]> {
    return list(object(success(await request(`/showtimes/${f.showtimeId}/seats`))).seats).map(object);
}
async function ticketCount(bookingId: number): Promise<number> {
    return (await database.query('SELECT count(*)::text AS count FROM cinema.ve WHERE id_don_hang=$1', row => pgInteger(row, 'count'), [bookingId]))[0] ?? -1;
}
async function expire(held: Held): Promise<void> {
    await database.transaction(async transaction => {
        await transaction.command('UPDATE cinema.don_hang SET het_han_luc=clock_timestamp()-interval \'1 second\' WHERE id=$1 AND trang_thai=\'CHO_THANH_TOAN\'', [held.bookingId]);
        await transaction.command('UPDATE cinema.ghe_suat_chieu SET het_han_luc=clock_timestamp()-interval \'1 second\' WHERE id_don_hang=$1 AND trang_thai=\'DANG_GIU\'', [held.bookingId]);
    });
    await bookings.expire();
}
async function paidWithoutIssuance(): Promise<{ f: Fixture; held: Held; p: Payment }> {
    const f = await fixture(), held = await hold(f), p = await payment(held);
    const result = await bookings.paymentResult(p.reference, true, `${runId}-${randomUUID()}`, p.amount, 'simulator');
    assert.equal(result[0]?.trang_thai, 'THANH_CONG');
    assert.equal(await ticketCount(held.bookingId), 0);
    return { f, held, p };
}

// This suite is opt-in and never starts another Backend. All direct writes below target
// uniquely labelled fixtures only after an independently verified development branch guard.
test('real Neon development APIs, transactions and fenced outbox recovery', { skip: !enabled, timeout: 180000 }, async t => {
    try {
        assert(['development', 'test'].includes(required('NODE_ENV')));
        assert.equal(required('CINEMA_TEST_BRANCH_VERIFIED'), 'true');
        assert.equal(required('CINEMA_TEST_PROJECT_ID'), 'silent-violet-44717154');
        const branch = required('CINEMA_TEST_BRANCH_ID');
        assert.match(branch, /^br-/); assert.notEqual(branch, productionBranch);
        assert.equal(required('CINEMA_TEST_BACKEND_BRANCH_ID'), branch);
        assert.equal(required('CINEMA_AUTH_STORAGE'), 'postgres');
        assert.equal(required('CINEMA_WORKERS_ENABLED'), 'false');
        const url = new URL(required('DATABASE_URL'));
        const expectedHost = required('CINEMA_TEST_HOST');
        assert.match(expectedHost, /^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.(?:tech|com)$/);
        assert.equal(normalizedHost(url.hostname), normalizedHost(expectedHost));
        assert.equal(url.pathname.slice(1), required('CINEMA_TEST_DATABASE_NAME'));
        const apiUrl = new URL(required('CINEMA_TEST_API_BASE'));
        assert(['localhost', '127.0.0.1'].includes(apiUrl.hostname));
        assert.equal(apiUrl.protocol, 'http:'); assert.equal(apiUrl.pathname, '/api/v1');
        api = apiUrl.toString().replace(/\/$/, '');
        simulatorSecret = required('CINEMA_SIMULATOR_SECRET');
        assert(Buffer.byteLength(simulatorSecret) >= 32);
        const identity = await database.query('SELECT current_database() AS database,current_setting(\'neon.branch_id\',true) AS branch', row => ({ database: pgText(row, 'database'), branch: row.branch === null ? null : pgText(row, 'branch') }));
        assert.equal(identity[0]?.database, required('CINEMA_TEST_DATABASE_NAME'));
        if (identity[0]?.branch !== null) assert.equal(identity[0]?.branch, branch);
        const inventory = await database.query('SELECT count(*)::text AS count FROM information_schema.tables WHERE table_schema=\'cinema\' AND table_type=\'BASE TABLE\'', row => pgInteger(row, 'count'));
        assert.equal(inventory[0], 12);

        await t.test('a unique customer proves the backend and direct pool target the same isolated branch', async () => {
            const email = `${runId.toLowerCase()}.probe@example.test`;
            const created = await createCinemaPostgresAuthRepository().create(email, await hashCinemaPassword(password), runId);
            const probe = object(success(await request('/cinema/auth/login', 'POST', { email, password })));
            assert.equal(object(probe.user).id, created.id);
            const result = object(success(await request('/cinema/auth/login', 'POST', testAdminLogin())));
            assert.equal(object(result.user).role, 'ADMIN');
            admin = { token: text(result.accessToken) };
        });
        assert(admin, 'No API write is allowed until development branch verification passes.');

        await t.test('two real CUSTOMER registrations persist only Argon2id hashes; login/me/409/401 remain correct', async () => {
            customerA = await register('a'); customerB = await register('b');
            assert.equal((await request('/cinema/auth/register', 'POST', { email: customerA.email, password, displayName: runId })).status, 409);
            assert.equal((await request('/cinema/auth/login', 'POST', { email: customerA.email, password: `${password}-wrong`, accountType: 'CUSTOMER' })).status, 401);
            assert.equal((await request('/admin/dashboard', 'GET', undefined, customerA)).status, 403);
        });
        assert(customerA && customerB);

        await t.test('ADMIN catalog writes are returned by real movies/cinema/showtime/seat APIs and the same Neon rows', async () => {
            const movie = object(success(await request('/admin/movies', 'POST', { title: runId, description: null, genres: null, director: null, duration: 120, releaseDate: null, posterUrl: null, trailerUrl: null, status: 'DANG_CHIEU' }, admin), 201));
            movieId = id(movie.id);
            const stored = await database.query('SELECT ten_phim FROM cinema.phim WHERE id=$1', row => pgText(row, 'ten_phim'), [movieId]);
            assert.equal(stored[0], runId);
            const movies = list(success(await request(`/movies?search=${encodeURIComponent(runId)}&page=1&limit=100`)));
            assert(movies.some(value => object(value).id === movieId));
            assert.deepEqual(success(await request(`/movies?search=${randomUUID()}&page=1&limit=100`)), []);
            const suppliedCinema = process.env.CINEMA_TEST_CINEMA_ID;
            if (suppliedCinema) {
                cinemaId = id(Number(suppliedCinema));
                const rows = await database.query('SELECT ten_cum_rap FROM cinema.cum_rap WHERE id=$1', row => pgText(row, 'ten_cum_rap'), [cinemaId]);
                assert.match(rows[0] ?? '', /^TEST-/);
            } else {
                const cinema = object(success(await request('/admin/cinemas', 'POST', { name: `${runId} cinema`, address: 'Isolated development fixture', city: 'TEST-ONLY' }, admin), 201));
                cinemaId = id(cinema.id);
            }
            const cinemas = list(success(await request('/cinemas')));
            assert(cinemas.some(value => object(value).id === cinemaId));
            const f = await fixture();
            const showtimes = list(success(await request(`/showtimes?movieId=${movieId}&cinemaId=${cinemaId}&page=1&limit=100`)));
            assert(showtimes.some(value => object(value).id === f.showtimeId));
        });
        assert(movieId > 0 && cinemaId > 0);

        await t.test('concurrent customers: one hold wins, unavailable-seat 409 audit commits, retries do not create bookings', async () => {
            const f = await fixture(), keyA = randomUUID(), keyB = randomUUID();
            const body = { showtimeId: f.showtimeId, seatIds: [f.seatIds[0]] };
            const results = await Promise.all([request('/bookings/holds', 'POST', body, customerA, keyA), request('/bookings/holds', 'POST', body, customerB, keyB)]);
            assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
            const winner = results[0]?.status === 201 ? customerA : customerB;
            const loser = winner === customerA ? customerB : customerA;
            const winnerKey = winner === customerA ? keyA : keyB, loserKey = loser === customerA ? keyA : keyB;
            const rows = await database.query('SELECT id,id_khach_hang,trang_thai FROM cinema.don_hang WHERE id_suat_chieu=$1 ORDER BY id', row => ({ id: pgId(row, 'id'), owner: pgId(row, 'id_khach_hang'), status: pgText(row, 'trang_thai') }), [f.showtimeId]);
            assert.equal(rows.length, 2); assert.equal(rows.filter(row => row.status === 'THAT_BAI').length, 1);
            const failed = rows.find(row => row.owner === loser.id); assert(failed);
            const audits = await database.query('SELECT count(*)::text AS count FROM cinema.buoc_giao_dich WHERE id_don_hang=$1', row => pgInteger(row, 'count'), [failed.id]);
            assert((audits[0] ?? 0) > 0);
            assert.equal((await request('/bookings/holds', 'POST', body, loser, loserKey)).status, 409);
            const replay = object(success(await request('/bookings/holds', 'POST', body, winner, winnerKey)));
            assert.equal(replay.bookingId, rows.find(row => row.owner === winner.id)?.id);
            assert.equal((await request('/bookings/holds', 'POST', { ...body, seatIds: [f.seatIds[1]] }, winner, winnerKey)).status, 409);
            const count = await database.query('SELECT count(*)::text AS count FROM cinema.don_hang WHERE id_suat_chieu=$1', row => pgInteger(row, 'count'), [f.showtimeId]);
            assert.equal(count[0], 2);
            const history = list(success(await request('/bookings/my-history?page=1&limit=100', 'GET', undefined, loser)));
            const failedHistory = history.map(object).find(row => row.bookingId === failed.id); assert(failedHistory);
            assert.equal(failedHistory.status, 'THAT_BAI'); assert.deepEqual(failedHistory.selectedSeats, []);
            assert.equal((await seatStates(f))[0]?.status, 'DANG_GIU');
        });

        await t.test('verified failed payment compensates holds without issuing tickets', async () => {
            const f = await fixture(), held = await hold(f), p = await payment(held);
            success(await callback(held, p, 'FAILED'));
            const state = object(success(await request(`/bookings/${held.bookingId}`, 'GET', undefined, customerA)));
            assert.equal(state.status, 'THAT_BAI'); assert.equal(await ticketCount(held.bookingId), 0);
            assert.equal((await seatStates(f))[0]?.status, 'TRONG');
            const steps = await database.query('SELECT count(*)::text AS count FROM cinema.buoc_giao_dich WHERE id_don_hang=$1 AND hanh_dong=\'BU_TRU\'', row => pgInteger(row, 'count'), [held.bookingId]);
            assert((steps[0] ?? 0) > 0);
        });

        await t.test('payment idempotency, verified success, sold seats, ticket ownership and duplicate callback remain consistent', async () => {
            const f = await fixture(), held = await hold(f), key = randomUUID(), p = await payment(held, customerA, key), retry = await payment(held, customerA, key);
            assert.equal(retry.id, p.id);
            const transactionId = `${runId}-${randomUUID()}`;
            success(await callback(held, p, 'SUCCESS', transactionId));
            const tickets = list(success(await request(`/bookings/${held.bookingId}/tickets`, 'GET', undefined, customerA)));
            assert.equal(tickets.length, 1);
            const ticket = object(tickets[0]);
            const ticketId = text(ticket.id); assert.match(ticketId, /^[1-9]\d*$/);
            paidBookingId = held.bookingId; persistUiCredentials();
            assert.match(text(ticket.qrToken), /^[a-fA-F0-9]{64}$/); assert.equal(decimal(ticket.price), '75000.00');
            assert.equal((await request(`/tickets/${ticketId}`, 'GET', undefined, customerB)).status, 404);
            success(await request(`/tickets/${ticketId}`, 'GET', undefined, admin));
            assert.equal((await seatStates(f))[0]?.status, 'DA_BAN');
            success(await callback(held, p, 'SUCCESS', transactionId));
            assert.equal(await ticketCount(held.bookingId), 1);
            const count = await database.query('SELECT count(*)::text AS count FROM cinema.thanh_toan WHERE id_don_hang=$1', row => pgInteger(row, 'count'), [held.bookingId]);
            assert.equal(count[0], 1);
        });

        await t.test('late verified payment refunds the expired booking while a new owner keeps the seat', async () => {
            const f = await fixture(), held = await hold(f), p = await payment(held);
            await expire(held);
            const next = await hold(f, customerB);
            const result = object(success(await callback(held, p, 'SUCCESS')));
            assert.equal(result.status, 'CHO_HOAN_TIEN'); assert.equal(await ticketCount(held.bookingId), 0);
            const current = await database.query('SELECT id_don_hang FROM cinema.ghe_suat_chieu WHERE id_suat_chieu=$1 AND id_ghe=$2', row => pgId(row, 'id_don_hang'), [f.showtimeId, f.seatIds[0] ?? 0]);
            assert.equal(current[0], next.bookingId);
            await new OutboxProcessor(outbox, bookings, () => new SimulatorGateway(simulatorSecret, 'test'), () => true).processOne(`REFUND:${p.id}`);
            assert.equal((await bookings.payment(p.id))?.trang_thai, 'DA_HOAN');
            assert.equal((await seatStates(f))[0]?.status, 'DANG_GIU');
        });

        await t.test('stale worker A cannot heartbeat/retry/complete after B reclaims its issue lease', async () => {
            const { held } = await paidWithoutIssuance();
            const a = await outbox.claim(`ISSUE:${held.bookingId}`); assert(a?.lock_token);
            assert.equal(await outbox.heartbeat(a), true);
            await database.command('UPDATE cinema.outbox_su_kien SET lease_expires_at=clock_timestamp()-interval \'1 second\' WHERE id=$1::bigint AND lease_owner=$2::uuid', [a.id, a.lock_token]);
            const b = await outbox.claim(a.event_key); assert(b?.lock_token); assert.notEqual(a.lock_token, b.lock_token);
            assert.equal(await outbox.heartbeat(a), false); assert.equal(await outbox.retry(a, 1), false);
            assert(bookings.completeIssue);
            assert.equal(await bookings.completeIssue(a), false); assert.equal(await ticketCount(held.bookingId), 0);
            assert.equal(await bookings.completeIssue(b), true); assert.equal(await ticketCount(held.bookingId), 1);
            assert.equal(await bookings.completeIssue(a), false);
        });

        await t.test('stale refund completion cannot commit after another worker owns the event', async () => {
            const f = await fixture(), held = await hold(f), p = await payment(held);
            await expire(held);
            const result = object(success(await callback(held, p, 'SUCCESS')));
            assert.equal(result.status, 'CHO_HOAN_TIEN');
            const a = await outbox.claim(`REFUND:${p.id}`); assert(a?.lock_token);
            await database.command('UPDATE cinema.outbox_su_kien SET lease_expires_at=clock_timestamp()-interval \'1 second\' WHERE id=$1::bigint AND lease_owner=$2::uuid', [a.id, a.lock_token]);
            const b = await outbox.claim(a.event_key); assert(b?.lock_token); assert.notEqual(a.lock_token, b.lock_token);
            assert(bookings.completeRefund);
            const storedPayment = await bookings.payment(p.id); assert(storedPayment);
            const receipt = await new SimulatorGateway(simulatorSecret, 'test').refund(storedPayment, a.event_key);
            assert.equal(receipt.verified, true);
            const reference = receipt.reference;
            assert.equal(await bookings.completeRefund(a, reference, p.amount), false);
            assert.equal((await bookings.payment(p.id))?.trang_thai, 'CHO_HOAN_TIEN');
            assert.equal(await bookings.completeRefund(b, reference, p.amount), true);
            assert.equal((await bookings.payment(p.id))?.trang_thai, 'DA_HOAN');
            assert.equal(await bookings.completeRefund(a, reference, p.amount), false);
            assert.equal(await ticketCount(held.bookingId), 0);
        });

        await t.test('real PostgreSQL issuance failure rolls back only its attempt; outbox recovery later issues once', async () => {
            const { held, p, f } = await paidWithoutIssuance();
            const faultStore: PgCinemaStore = {
                ...database,
                transaction: work => database.transaction(transaction => work({
                    ...transaction,
                    query<T>(statement: string, decode: Parameters<typeof transaction.query<T>>[1], values?: Parameters<typeof transaction.query<T>>[2]): Promise<T[]> {
                        // A real failing SQL statement models the issuance connection failing mid-transaction.
                        return transaction.query(statement.includes('cinema.sp_phat_hanh_ve') ? 'SELECT 1/0 AS injected_issuance_failure' : statement, decode, values);
                    },
                })),
            };
            await new OutboxProcessor(outbox, createCinemaPostgresBookingRepository(faultStore), () => new SimulatorGateway(simulatorSecret, 'test'), () => true).processOne(`ISSUE:${held.bookingId}`);
            assert.equal((await bookings.payment(p.id))?.trang_thai, 'THANH_CONG');
            assert.equal((await seatStates(f))[0]?.status, 'DA_BAN'); assert.equal(await ticketCount(held.bookingId), 0);
            const state = await database.query('SELECT trang_thai FROM cinema.outbox_su_kien WHERE event_key=$1', row => pgText(row, 'trang_thai'), [`ISSUE:${held.bookingId}`]);
            assert.equal(state[0], 'THAT_BAI');
            await database.command('UPDATE cinema.outbox_su_kien SET xu_ly_sau=clock_timestamp()-interval \'1 second\' WHERE event_key=$1 AND trang_thai=\'THAT_BAI\'', [`ISSUE:${held.bookingId}`]);
            await new OutboxProcessor(outbox, bookings, () => new SimulatorGateway(simulatorSecret, 'test'), () => true).processOne(`ISSUE:${held.bookingId}`);
            assert.equal(await ticketCount(held.bookingId), 1);
        });

        await t.test('admin monitoring exposes real bookings, transaction steps, seats and outbox rows', async () => {
            const dashboard = object(success(await request('/admin/dashboard', 'GET', undefined, admin)));
            assert(BigInt(decimal(dashboard.revenue).replace('.', '')) > 0n);
            const rows = list(success(await request('/admin/bookings?page=1&limit=100', 'GET', undefined, admin)));
            assert(rows.length > 0);
            const booking = object(rows[0]); const bookingId = id(booking.bookingId);
            success(await request(`/admin/bookings/${bookingId}`, 'GET', undefined, admin));
            const steps = list(success(await request(`/admin/bookings/${bookingId}/transaction-steps`, 'GET', undefined, admin))); assert(steps.length > 0);
            success(await request(`/admin/showtimes/${id(booking.showtimeId)}/seat-status`, 'GET', undefined, admin));
            const events = list(success(await request('/admin/outbox?page=1&limit=100', 'GET', undefined, admin))); assert(events.length > 0);
            for (const event of events) assert.equal(object(event).procedureFailures, null);
        });
    } finally {
        await pool.end();
    }
});
