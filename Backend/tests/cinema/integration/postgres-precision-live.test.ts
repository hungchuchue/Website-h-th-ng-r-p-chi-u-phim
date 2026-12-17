import { testAdminLogin } from './admin-credentials';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import pool from '../../../src/config/database';
import { cinemaPostgresStore as database } from '../../../src/repositories/cinema.postgres-store.repository';
import { pgId, pgInteger, pgText } from '../../../src/repositories/cinema.postgres.mapper';

const enabled = process.env.CINEMA_PG_PRECISION_TEST === 'true';
const proof: Record<string, unknown> = {};
function object(value: unknown): Record<string, unknown> {
    assert(value !== null && typeof value === 'object' && !Array.isArray(value));
    return Object.fromEntries(Object.entries(value));
}
function text(value: unknown): string { assert(typeof value === 'string'); return value; }
function id(value: unknown): number { assert(typeof value === 'number' && Number.isSafeInteger(value) && value > 0); return value; }
function array(value: unknown): unknown[] { assert(Array.isArray(value)); return value; }
function env(name: string): string { const value = process.env[name]; assert(value, `Missing development guard: ${name}.`); return value; }
function host(value: string): string { return value.replace('-pooler.', '.').toLowerCase(); }
interface Account { id: number; email: string; password: string; role: string; }
function account(value: unknown): Account {
    const row = object(value);
    return { id: id(row.id), email: text(row.email), password: text(row.password), role: text(row.role) };
}
interface Session { id: number; token: string; }
let api = '';
async function request(path: string, method = 'GET', body?: object, session?: Pick<Session, 'token'>): Promise<{ status: number; data: unknown }> {
    const headers: Record<string, string> = { 'X-Correlation-Id': randomUUID() };
    if (session) headers.Authorization = `Bearer ${session.token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(api + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
    assert.match(response.headers.get('content-type') ?? '', /application\/json/, `${method} ${path} HTTP ${response.status} must return Cinema JSON.`);
    const payload: unknown = await response.json(); const envelope = object(payload);
    assert.equal(envelope.code, response.status);
    return { status: response.status, data: envelope.data };
}
async function login(row: Account): Promise<Session> {
    const result = await request('/cinema/auth/login', 'POST', { email: row.email, password: row.password, accountType: row.role });
    assert.equal(result.status, 200);
    const data = object(result.data); const user = object(data.user);
    assert.equal(user.id, row.id); assert.equal(user.role, row.role);
    const session = { id: row.id, token: text(data.accessToken) };
    const me = await request('/cinema/auth/me', 'GET', undefined, session);
    assert.equal(me.status, 200); assert.equal(object(me.data).id, row.id);
    const stored = await database.query('SELECT id FROM public.users WHERE id=$1 AND email=$2 AND role=$3', value => pgId(value, 'id'), [row.id, row.email, row.role]);
    assert.equal(stored[0], row.id);
    return session;
}

test('verified Neon dev NUMERIC policy boundaries and BIGINT ticket transport', { skip: !enabled, timeout: 90000 }, async t => {
    let restore: { original: string; high: string; bookingId: number } | undefined;
    try {
        assert.equal(env('CINEMA_TEST_BRANCH_VERIFIED'), 'true');
        const branch = env('CINEMA_TEST_BRANCH_ID');
        assert.match(branch, /^br-/); assert.notEqual(branch, 'br-red-glade-b4lynw4s');
        assert.equal(env('CINEMA_TEST_BACKEND_BRANCH_ID'), branch);
        assert.equal(env('CINEMA_TEST_PROJECT_ID'), 'silent-violet-44717154');
        assert(['test', 'development'].includes(env('NODE_ENV')));
        assert.equal(env('CINEMA_AUTH_STORAGE'), 'postgres'); assert.equal(env('CINEMA_WORKERS_ENABLED'), 'false');
        const connection = new URL(env('DATABASE_URL'));
        assert.equal(host(connection.hostname), host(env('CINEMA_TEST_HOST')));
        assert.equal(connection.pathname.slice(1), env('CINEMA_TEST_DATABASE_NAME'));
        const endpoint = new URL(env('CINEMA_TEST_API_BASE'));
        assert(['localhost', '127.0.0.1'].includes(endpoint.hostname)); assert.equal(endpoint.pathname, '/api/v1');
        api = endpoint.toString().replace(/\/$/, '');
        const identity = await database.query('SELECT current_database() AS database,current_setting(\'neon.branch_id\',true) AS branch', row => ({ database: pgText(row, 'database'), branch: row.branch === null ? null : pgText(row, 'branch') }));
        assert.equal(identity[0]?.database, env('CINEMA_TEST_DATABASE_NAME'));
        if (identity[0]?.branch !== null) assert.equal(identity[0]?.branch, branch);
        const credentialsPath = '/private/tmp/troond-neon-ui-credentials.json';
        assert.equal(statSync(credentialsPath).mode & 0o077, 0);
        const raw: unknown = JSON.parse(readFileSync(credentialsPath, 'utf8'));
        const credentials = object(raw); assert.equal(credentials.branchId, branch);
        const accounts = array(credentials.accounts).map(account);
        const customer = accounts.find(row => row.role === 'CUSTOMER'); assert(customer);
        const owner = await login(customer);
        const adminLogin = await request('/cinema/auth/login', 'POST', testAdminLogin());
        assert.equal(adminLogin.status, 200);
        const admin = { token: text(object(adminLogin.data).accessToken) };
        const movieId = id(credentials.movieId), cinemaId = id(credentials.cinemaId), bookingId = id(credentials.paidBookingId);
        const movie = await database.query('SELECT ten_phim FROM cinema.phim WHERE id=$1', row => pgText(row, 'ten_phim'), [movieId]);
        assert.equal(movie[0], credentials.runId); assert.match(movie[0] ?? '', /^TEST-NEON-/);
        proof.branchId = branch; proof.endpoint = env('CINEMA_TEST_HOST'); proof.api = api;

        await t.test('PostgreSQL NUMERIC(18,2) maximum roundtrips exactly and overflow remains a genuine error', async () => {
            const maximum = '9999999999999999.99';
            const rows = await database.query('SELECT $1::numeric(18,2)::text AS amount', row => pgText(row, 'amount'), [maximum]);
            assert.equal(rows[0], maximum);
            await assert.rejects(pool.query('SELECT $1::numeric(18,2)::text AS amount', ['10000000000000000.00']), (error: unknown) => error !== null && typeof error === 'object' && 'code' in error && error.code === '22003');
            proof.numericDatabase = { maximum, roundTrip: rows[0], overflowSqlState: '22003' };
        });

        await t.test('existing API ceiling stays enforced; allowed fractional and ceiling values reach DB and read APIs without rounding', async () => {
            const roomResponse = await request('/admin/rooms', 'POST', { cinemaId, name: `TEST-Precision-${randomUUID()}`, seats: [{ row: 'A', number: 1, type: 'THUONG', surcharge: '0.00' }] }, admin);
            assert.equal(roomResponse.status, 201); const roomId = id(object(roomResponse.data).id);
            const inputs = ['999999999.99', '1000000000.00', '1000000000.01', '9999999999999999.99'];
            const results: { input: string; status: number; database?: string; api?: string; seatApi?: string }[] = [];
            for (let index = 0; index < inputs.length; index++) {
                const amount = inputs[index]; assert(amount);
                const result = await request('/admin/showtimes', 'POST', { movieId, roomId, startsAt: new Date(Date.now() + 172800000 + index * 14400000).toISOString(), basePrice: amount }, admin);
                if (index >= 2) {
                    assert.equal(result.status, 400); results.push({ input: amount, status: result.status }); continue;
                }
                assert.equal(result.status, 201); const showtimeId = id(object(result.data).id);
                assert.equal(object(result.data).basePrice, amount);
                const stored = await database.query('SELECT gia_co_ban::text AS amount FROM cinema.suat_chieu WHERE id=$1', row => pgText(row, 'amount'), [showtimeId]);
                assert.equal(stored[0], amount);
                const detail = await request(`/showtimes/${showtimeId}`); assert.equal(detail.status, 200); assert.equal(object(detail.data).basePrice, amount);
                const seats = await request(`/showtimes/${showtimeId}/seats`); assert.equal(seats.status, 200);
                const seat = object(array(object(seats.data).seats)[0]); assert.equal(seat.price, amount);
                results.push({ input: amount, status: result.status, database: stored[0], api: text(object(detail.data).basePrice), seatApi: text(seat.price) });
            }
            proof.numericApi = results;
            proof.numericMaximumApiState = 'BLOCKED by preserved business input ceiling 1000000000.00; no bypass or policy change';
        });

        await t.test('a real owned ticket ID beyond JavaScript safe integer remains a string in both APIs, then is restored', async () => {
            const rows = await database.query(`SELECT v.id::text AS id,d.id_khach_hang FROM cinema.ve v JOIN cinema.don_hang d ON d.id=v.id_don_hang
 JOIN cinema.suat_chieu s ON s.id=v.id_suat_chieu JOIN cinema.phim m ON m.id=s.id_phim
 WHERE v.id_don_hang=$1 AND m.ten_phim=$2`, row => ({ id: pgText(row, 'id'), customerId: pgId(row, 'id_khach_hang') }), [bookingId, text(credentials.runId)]);
            assert.equal(rows.length, 1); const row = rows[0]; assert(row); assert.equal(row.customerId, owner.id);
            const high = '9007199254740993'; assert(BigInt(high) > BigInt(Number.MAX_SAFE_INTEGER));
            const collisions = await database.query('SELECT count(*)::text AS count FROM cinema.ve WHERE id=$1::bigint', value => pgInteger(value, 'count'), [high]);
            assert.equal(collisions[0], 0);
            const changed = await database.command('UPDATE cinema.ve SET id=$1::bigint WHERE id=$2::bigint AND id_don_hang=$3', [high, row.id, bookingId]);
            assert.equal(changed, 1); restore = { original: row.id, high, bookingId };
            const stored = await database.query('SELECT id::text AS id FROM cinema.ve WHERE id=$1::bigint AND id_don_hang=$2', value => pgText(value, 'id'), [high, bookingId]); assert.equal(stored[0], high);
            const detail = await request(`/tickets/${high}`, 'GET', undefined, owner); assert.equal(detail.status, 200); assert.equal(object(detail.data).id, high);
            const bookingTickets = await request(`/bookings/${bookingId}/tickets`, 'GET', undefined, owner); assert.equal(bookingTickets.status, 200);
            assert(array(bookingTickets.data).some(value => object(value).id === high));
            const adminDetail = await request(`/tickets/${high}`, 'GET', undefined, admin); assert.equal(adminDetail.status, 200); assert.equal(object(adminDetail.data).id, high);
            proof.bigintTicket = { bookingId, originalId: row.id, temporaryId: high, database: stored[0], ticketHttp: detail.status, bookingTicketsHttp: bookingTickets.status, jsonType: typeof object(detail.data).id };
        });
    } finally {
        try {
            if (restore) {
                const restored = await database.command('UPDATE cinema.ve SET id=$1::bigint WHERE id=$2::bigint AND id_don_hang=$3', [restore.original, restore.high, restore.bookingId]);
                assert.equal(restored, 1);
                proof.ticketIdRestored = true;
            }
            writeFileSync('/private/tmp/troond-neon-precision-proof.json', JSON.stringify(proof, null, 2), { mode: 0o600 });
        } finally { await pool.end(); }
    }
});
