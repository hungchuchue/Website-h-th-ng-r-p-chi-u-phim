import pool from '../config/database';
import type { AccountRow, CinemaRole } from '../types/cinema.auth.types';
import type { AccountsRepository } from '../types/cinema.repository.types';
import { AppError } from '../utils/logger';

export interface PostgresAuthRow {
    id: number;
    email: string;
    password_hash: string;
    name: string;
    is_active: boolean;
}
export type PostgresAuthQuery = (
    text: string,
    values: readonly (string | number | boolean)[],
) => Promise<{ rows: PostgresAuthRow[] }>;

const columns = 'id, email, password_hash, name, is_active';
const argon2id = /^\$argon2id\$v=19\$m=\d+,(?:t=\d+,p=\d+|p=\d+,t=\d+)\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;
const databaseQuery: PostgresAuthQuery = async (text, values) =>
    pool.query<PostgresAuthRow>(text, [...values]);

function unavailable(): AppError {
    return new AppError(503, 'CINEMA_ACCOUNT_STORAGE_UNAVAILABLE', 'Cinema account storage is temporarily unavailable.');
}
function normalizedEmail(value: string): string {
    const email = value.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new AppError(400, 'INVALID_REQUEST', 'A valid email is required.');
    return email;
}
function validRole(role: CinemaRole): CinemaRole {
    if (role !== 'CUSTOMER' && role !== 'ADMIN')
        throw new AppError(400, 'INVALID_REQUEST', 'Invalid Cinema account role.');
    return role;
}
function account(row: PostgresAuthRow): AccountRow {
    if (
        !Number.isInteger(row.id) || row.id < 1 || row.id > 2147483647 ||
        typeof row.email !== 'string' || typeof row.name !== 'string' ||
        typeof row.password_hash !== 'string' || !argon2id.test(row.password_hash) ||
        typeof row.is_active !== 'boolean'
    ) throw unavailable();
    return {
        id: row.id,
        email: row.email,
        mat_khau: row.password_hash,
        ho_ten: row.name,
        dang_hoat_dong: row.is_active,
    };
}
export function createCinemaPostgresAuthRepository(
    query: PostgresAuthQuery = databaseQuery,
): Pick<AccountsRepository, 'find' | 'byId' | 'create'> {
    return {
        async find(email, role) {
            const parameters = [normalizedEmail(email), validRole(role)];
            try {
                const result = await query(`SELECT ${columns} FROM public.users WHERE lower(email) = $1 AND role = $2 LIMIT 1`, parameters);
                return result.rows[0] ? account(result.rows[0]) : undefined;
            } catch (error) {
                if (error instanceof AppError) throw error;
                throw unavailable();
            }
        },
        async byId(id, role) {
            if (!Number.isInteger(id) || id < 1 || id > 2147483647)
                throw new AppError(400, 'INVALID_REQUEST', 'Invalid Cinema account ID.');
            validRole(role);
            try {
                const result = await query(`SELECT ${columns} FROM public.users WHERE id = $1 AND role = $2 LIMIT 1`, [id, role]);
                return result.rows[0] ? account(result.rows[0]) : undefined;
            } catch (error) {
                if (error instanceof AppError) throw error;
                throw unavailable();
            }
        },
        async create(email, hash, name, role = 'CUSTOMER') {
            const canonicalEmail = normalizedEmail(email);
            const displayName = name.trim();
            if (!argon2id.test(hash) || !displayName || displayName.length > 120)
                throw new AppError(400, 'INVALID_REQUEST', 'Cinema accounts require a valid password hash and display name.');
            validRole(role);
            try {
                const result = await query(
                    `INSERT INTO public.users (email, password_hash, name, role) VALUES ($1, $2, $3, $4) RETURNING ${columns}`,
                    [canonicalEmail, hash, displayName, role],
                );
                if (!result.rows[0]) throw unavailable();
                return account(result.rows[0]);
            } catch (error) {
                if (error instanceof AppError) throw error;
                if (error !== null && typeof error === 'object' && 'code' in error && error.code === '23505')
                    throw new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
                throw unavailable();
            }
        },
    };
}

export const cinemaPostgresAuthRepository = createCinemaPostgresAuthRepository();
