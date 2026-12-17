import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import pool from '../config/database';
import { backendRoot } from '../config/backend-path';

async function main(): Promise<void> {
    const url = new URL(process.env.DATABASE_URL ?? '');
    const branch = process.env.CINEMA_TEST_BRANCH_ID;
    const expectedHost = process.env.CINEMA_TEST_HOST;
    if (process.env.CINEMA_TEST_BRANCH_VERIFIED !== 'true' || !branch || branch === 'br-red-glade-b4lynw4s' ||
        !expectedHost || url.hostname.replace('-pooler.', '.') !== expectedHost.replace('-pooler.', '.') ||
        url.hostname.includes('-pooler.') || process.env.CINEMA_TEST_PROJECT_ID !== 'silent-violet-44717154') {
        throw new Error('An explicitly verified development branch and direct connection are required. Production application is not supported by this command.');
    }
    const identity = await pool.query<{ database: string }>('SELECT current_database() AS database');
    if (identity.rows[0]?.database !== 'neondb') throw new Error('Unexpected database.');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout='5s'");
        await client.query("SET LOCAL statement_timeout='30s'");
        await client.query("SELECT pg_advisory_xact_lock(hashtext('troond.cinema.api.compat'),1)");
        const columns = await client.query<{ table_name: string; column_name: string; data_type: string; character_maximum_length: number | null }>(
            "SELECT table_name,column_name,data_type,character_maximum_length FROM information_schema.columns WHERE table_schema='cinema' AND ((table_name='cum_rap' AND column_name='thanh_pho') OR (table_name='thanh_toan' AND column_name='idempotency_key'))");
        if (columns.rows.some(row => row.column_name === 'thanh_pho' ? row.data_type !== 'text' : row.data_type !== 'character varying' || row.character_maximum_length !== 128))
            throw new Error('Existing compatibility columns have incompatible types; no changes applied.');
        await client.query(await readFile(resolve(backendRoot(),'migrations/postgres/002_business_api_compat.sql'),'utf8'));
        await client.query('COMMIT');
        console.log('[Cinema] Additive API compatibility migration verified on development branch.', { branch });
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}
void main().catch(() => { console.error('[Cinema] Development migration failed; credentials and database details omitted.'); process.exitCode=1; }).finally(() => pool.end());
