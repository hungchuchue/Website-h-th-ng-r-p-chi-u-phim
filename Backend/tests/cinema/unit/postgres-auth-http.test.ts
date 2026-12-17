import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import type { Server } from 'node:http';
import express from 'express';
import { createCinemaRouter } from '../../../src/routes/cinema.routes';
import { createCinemaAuthService } from '../../../src/services/cinema.auth.service';
import { AppError } from '../../../src/utils/logger';
import type { AccountRow, CinemaRole } from '../../../src/types/cinema.auth.types';
import { createCinemaPostgresAuthRepository } from '../../../src/repositories/cinema.postgres-auth.repository';

process.env.NODE_ENV = 'test';
process.env.CINEMA_AUTH_STORAGE = 'postgres';
process.env.CINEMA_JWT_SECRET = 'postgres-auth-test-key-at-least-thirty-two-bytes';
process.env.ADMIN_JWT_SECRET = 'separate-legacy-test-key-at-least-thirty-two-bytes';
const rows = new Map<string, AccountRow>();
const accounts = {
    async find(email: string, role: CinemaRole) { return role === 'CUSTOMER' ? rows.get(email) : undefined; },
    async byId(id: number, role: CinemaRole) { return role === 'CUSTOMER' ? [...rows.values()].find((row) => row.id === id) : undefined; },
    async create(email: string, hash: string, name: string): Promise<AccountRow> {
        if (rows.has(email)) throw new AppError(409, 'EMAIL_EXISTS', 'Email already registered.');
        const row = { id: rows.size + 1, email, mat_khau: hash, ho_ten: name, dang_hoat_dong: true };
        rows.set(email, row); return row;
    },
};
let server: Server, base: string;
before(async () => {
    const app = express(); app.use(express.json());
    app.use('/api/v1', createCinemaRouter({ enabled: () => false, authEnabled: () => true, environment: 'test', ports: { auth: createCinemaAuthService(accounts) } }));
    const failedStorage = createCinemaPostgresAuthRepository(async () => { throw new Error('Connection unavailable'); });
    app.use('/offline/api/v1', createCinemaRouter({ enabled: () => false, authEnabled: () => true, environment: 'test', ports: { auth: createCinemaAuthService(failedStorage) } }));
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const address = server.address(); assert(address && typeof address !== 'string'); base = `http://127.0.0.1:${address.port}/api/v1`;
});
after(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); });
const post = (path: string, body: object) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('registration/login/me work while SQL Server business routes are unavailable', async () => {
    const response = await post('/cinema/auth/register', { email: ' Account@example.test ', password: 'Real hash test password 123', displayName: 'Tài khoản kiểm thử' });
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.data.user.email, 'account@example.test'); assert.equal(result.data.user.role, 'CUSTOMER');
    assert.match(rows.get('account@example.test')!.mat_khau, /^\$argon2id\$/);
    assert.equal(JSON.stringify(result).includes('password_hash'), false); assert.equal(JSON.stringify(result).includes('$argon2'), false);
    const login = await post('/cinema/auth/login', { email: 'account@example.test', password: 'Real hash test password 123', accountType: 'CUSTOMER' });
    assert.equal(login.status, 200);
    const data = await login.json();
    const me = await fetch(base + '/cinema/auth/me', { headers: { Authorization: 'Bearer ' + data.data.accessToken } });
    assert.equal(me.status, 200); assert.equal((await me.json()).data.id, result.data.user.id);
    assert.equal((await post('/cinema/auth/login', { email: 'account@example.test', password: 'wrong-password' })).status, 401);
    assert.equal((await post('/cinema/auth/register', { email: 'account@example.test', password: 'Real hash test password 123' })).status, 409);
});
test('public registration cannot grant ADMIN and business APIs never fabricate successful data', async () => {
    assert.equal((await post('/cinema/auth/register', { email: 'admin-attempt@example.test', password: 'Real hash test password 123', role: 'ADMIN' })).status, 400);
    assert.equal(rows.has('admin-attempt@example.test'), false);
    assert.equal((await fetch(base + '/movies')).status, 503);
    assert.equal((await fetch(base + '/cinema/auth/me')).status, 401);
});
test('a failed Neon insertion returns 503 without registration success or a token', async () => {
    const response = await fetch(base.replace('/api/v1', '/offline/api/v1') + '/cinema/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'unavailable@example.test', password: 'valid-password-for-failure-test' }),
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 503); assert.equal(body.data, null);
    assert.equal(JSON.stringify(body).includes('accessToken'), false);
});
