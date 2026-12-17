import type { Pool, PoolClient } from 'pg';
import pool from '../config/database';
import { AppError } from '../utils/logger';

export type PgCinemaScalar = string | number | bigint | boolean | Date | null;
export interface PgCinemaRow { [column: string]: PgCinemaScalar; }
export type PgCinemaParameter = string | number | boolean | Date | readonly number[] | null;
export type PgCinemaDecoder<T> = (row: PgCinemaRow) => T;
export interface PgCinemaSession {
    query<T>(statement: string, decode: PgCinemaDecoder<T>, values?: readonly PgCinemaParameter[]): Promise<T[]>;
    command(statement: string, values?: readonly PgCinemaParameter[]): Promise<number>;
}
export interface PgCinemaStore extends PgCinemaSession {
    transaction<T>(work: (session: PgCinemaSession) => Promise<T>): Promise<T>;
}

function databaseFailure<T>(error: T): Error {
    if (error instanceof AppError) return error;
    const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
    if (['23505', '23503', '23P01', '23514'].includes(code))
        return new AppError(409, 'CINEMA_CONFLICT', 'The operation conflicts with current Cinema data.');
    if (code === '42501') return new AppError(403, 'CINEMA_FORBIDDEN', 'The Cinema operation is not permitted.');
    if (code === '22023') return new AppError(400, 'INVALID_REQUEST', 'The Cinema operation received invalid data.');
    if (code === '22001') return new AppError(400, 'CINEMA_STORAGE_LENGTH_EXCEEDED', 'A supplied value exceeds the existing Cinema database field length. No value was truncated.');
    if (/^(08|53|57)/.test(code) || ['40001', '40P01', '55P03', '42P01', '42703', 'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET'].includes(code) ||
        (error instanceof Error && /timeout|connection terminated|pool after calling end/i.test(error.message)))
        return new AppError(503, 'CINEMA_DATABASE_UNAVAILABLE', 'Cinema database is unavailable. Retry the same transaction intent after checking its state.');
    return new AppError(500, 'CINEMA_DATABASE_ERROR', 'An unexpected Cinema database operation failed.');
}

function session(connection: Pool | PoolClient): PgCinemaSession {
    return {
        async query<T>(statement: string, decode: PgCinemaDecoder<T>, values: readonly PgCinemaParameter[] = []): Promise<T[]> {
            try {
                const result = await connection.query<PgCinemaRow>(statement, [...values]);
                return result.rows.map(decode);
            } catch (error) { throw databaseFailure(error); }
        },
        async command(statement: string, values: readonly PgCinemaParameter[] = []): Promise<number> {
            try { return (await connection.query(statement, [...values])).rowCount ?? 0; }
            catch (error) { throw databaseFailure(error); }
        },
    };
}

export function createCinemaPostgresStore(connection: Pool = pool): PgCinemaStore {
    return {
        ...session(connection),
        async transaction<T>(work: (database: PgCinemaSession) => Promise<T>): Promise<T> {
            let client: PoolClient;
            try { client = await connection.connect(); } catch (error) { throw databaseFailure(error); }
            try {
                await client.query('BEGIN');
                const result = await work(session(client));
                await client.query('COMMIT');
                return result;
            } catch (error) {
                await client.query('ROLLBACK').catch(() => {});
                throw databaseFailure(error);
            } finally { client.release(); }
        },
    };
}

export function pgFirst<T>(rows: readonly T[]): T {
    const result = rows[0];
    if (result === undefined) throw new AppError(500, 'CINEMA_DATA_INVALID', 'An expected Cinema database result is missing.');
    return result;
}

export const cinemaPostgresStore = createCinemaPostgresStore();
