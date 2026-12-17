import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PoolClient } from 'pg';
import pool from '../config/database';
import { backendRoot } from '../config/backend-path';

const marker = 'TROOND Cinema PostgreSQL accounts';
class IncompatibleSchema extends Error {}
interface ExistingTable { relation: string | null; }
interface ExistingComment { description: string | null; }
interface ExistingColumn { column_name: string; data_type: string; is_nullable: string; is_identity: string; }
interface ExistingConstraint { conname: string; definition: string; }
interface ExistingIndex { indisunique: boolean; indisvalid: boolean; definition: string; }
async function verifyExistingTable(client: PoolClient): Promise<void> {
    const comment = await client.query<ExistingComment>("SELECT obj_description('public.users'::regclass, 'pg_class') AS description");
    if (comment.rows[0]?.description !== marker)
        throw new IncompatibleSchema('public.users already exists and is not the Cinema-owned account table; no existing table was modified.');
    const result = await client.query<ExistingColumn>(
        "SELECT column_name, data_type, is_nullable, is_identity FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'",
    );
    const expected = [
        ['id', 'integer'], ['name', 'text'], ['email', 'text'], ['password_hash', 'text'], ['role', 'text'],
        ['is_active', 'boolean'], ['created_at', 'timestamp with time zone'], ['updated_at', 'timestamp with time zone'],
    ];
    if (result.rows.length !== expected.length || expected.some(([name, type]) => !result.rows.some((column) => column.column_name === name && column.data_type === type && column.is_nullable === 'NO' && (name !== 'id' || column.is_identity === 'YES'))))
        throw new IncompatibleSchema('The existing Cinema account table has an incompatible column layout; no existing table was modified.');
    const constraints = await client.query<ExistingConstraint>(
        "SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = 'public.users'::regclass",
    );
    if (!constraints.rows.some((row) => row.definition === 'PRIMARY KEY (id)') ||
        !constraints.rows.some((row) => row.conname === 'cinema_users_password_hash_check' && row.definition.includes('$argon2id$')) ||
        !constraints.rows.some((row) => row.conname === 'cinema_users_role_check' && row.definition.includes('CUSTOMER') && row.definition.includes('ADMIN')))
        throw new IncompatibleSchema('The existing Cinema account table has incompatible password or role constraints; no existing table was modified.');
    const indexes = await client.query<ExistingIndex>(
        "SELECT indisunique, indisvalid, pg_get_indexdef(indexrelid) AS definition FROM pg_index WHERE indexrelid = to_regclass('public.cinema_users_email_role_key')",
    );
    if (!indexes.rows.some((row) => row.indisunique && row.indisvalid && row.definition.endsWith(' (lower(email), role)')))
        throw new IncompatibleSchema('The existing Cinema account table has an incompatible email/role uniqueness index; no existing table was modified.');
}
async function main(): Promise<void> {
    let client: PoolClient | undefined;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout = '5s'");
        await client.query("SET LOCAL statement_timeout = '15s'");
        await client.query("SELECT pg_advisory_xact_lock(hashtext('troond.cinema.users'), 1)");
        const existing = await client.query<ExistingTable>("SELECT to_regclass('public.users')::text AS relation");
        if (existing.rows[0]?.relation) {
            await client.query('LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE');
            await verifyExistingTable(client);
        }
        const migration = await readFile(resolve(backendRoot(), 'migrations/postgres/001_cinema_users.sql'), 'utf8');
        await client.query(migration);
        await verifyExistingTable(client);
        await client.query('COMMIT');
        console.log('[Cinema] PostgreSQL account table is ready. No accounts were seeded.');
    } catch (error) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        console.error('[Cinema]', error instanceof IncompatibleSchema ? error.message : 'PostgreSQL account setup failed. Check the connection and schema permissions; connection details omitted.');
        process.exitCode = 1;
    } finally {
        client?.release();
        await pool.end().catch(() => { process.exitCode = 1; });
    }
}
void main();
