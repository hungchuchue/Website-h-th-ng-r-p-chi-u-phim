import assert from 'node:assert/strict';
import { test } from 'node:test';
import { postgresPoolConfig } from '../../../src/config/postgres';
import { cinemaPostgresAuthEnabled } from '../../../src/config/cinema';

test('Neon uses verified TLS and channel binding even during local development', () => {
    const result = postgresPoolConfig('postgresql://test:example@ep-test-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require', 'development', false);
    assert.equal(new URL(result.connectionString!).searchParams.get('sslmode'), 'verify-full');
    assert.deepEqual(result.ssl, { rejectUnauthorized: true });
    assert.equal(result.enableChannelBinding, true);
    assert.equal(result.connectionTimeoutMillis, 15000);
});
test('local PostgreSQL development can retain its existing non-TLS connection', () => {
    assert.equal(postgresPoolConfig('postgresql://test:example@localhost:5432/test', 'development').ssl, false);
    assert.deepEqual(postgresPoolConfig('postgresql://test:example@db.example/test', 'production').ssl, { rejectUnauthorized: true });
});
test('PostgreSQL auth is an explicit mode independent of SQL Server business storage', () => {
    assert.equal(cinemaPostgresAuthEnabled({}), false);
    assert.equal(cinemaPostgresAuthEnabled({ CINEMA_AUTH_STORAGE: 'postgres', CINEMA_ENABLED: 'false' }), true);
    assert.equal(cinemaPostgresAuthEnabled({ CINEMA_AUTH_STORAGE: 'sqlserver' }), false);
    assert.throws(() => cinemaPostgresAuthEnabled({ CINEMA_AUTH_STORAGE: 'other' }));
});
