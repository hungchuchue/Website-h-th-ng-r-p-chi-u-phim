import {
    cinemaAuthRepository,
    type AccountsRepository,
} from '../repositories/cinema.auth.repository';
import type { RegisterBody } from '../types/cinema.input.types';
import type { AccountDto, AuthDto, CustomerAccount } from '../types/cinema.auth.types';
import type { CinemaInput } from '../types/cinema.input.types';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { AppError } from '../utils/logger';
import { requireCinemaJwt, cinemaPostgresAuthEnabled } from '../config/cinema';
import { cinemaPostgresAuthRepository } from '../repositories/cinema.postgres-auth.repository';
import type { AccountRow, CinemaIdentity } from '../types/cinema.types';
import * as v from '../utils/cinema.validation';
import { configuredAdmin } from './auth.service';

let dummy: Promise<string> | undefined;
export function hashCinemaPassword(password: string): Promise<string> {
    return argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
    });
}
function customerAccount(row: AccountRow): CustomerAccount {
    return { id: row.id, email: row.email, displayName: row.ho_ten, role: 'CUSTOMER' };
}

export interface CinemaAuthService {
    readonly accounts: Pick<AccountsRepository, 'find' | 'byId' | 'create'>;
    register(body: CinemaInput): Promise<AuthDto<CustomerAccount>>;
    login(body: CinemaInput): Promise<AuthDto>;
    authenticate(header: string | undefined): Promise<CinemaIdentity>;
    me(identity: CinemaIdentity): Promise<AccountDto>;
}

function tokens<T extends AccountDto>(user: T): AuthDto<T> {
    const c = requireCinemaJwt();
    return {
        accessToken: jwt.sign({ role: user.role, ...(user.role === 'CUSTOMER' && { userId: user.id }), type: 'access' }, c.jwtSecret, {
            algorithm: 'HS256',
            subject: user.role === 'CUSTOMER' ? `CUSTOMER:${user.id}` : `env-admin:${user.username}`,
            issuer: c.issuer,
            audience: c.audience,
            expiresIn: c.jwtTtl,
            jwtid: randomUUID(),
        }),
        tokenType: 'Bearer',
        expiresIn: c.jwtTtl,
        user,
    };
}

export function createCinemaAuthService(
    accounts: Pick<AccountsRepository, 'find' | 'byId' | 'create'> = cinemaPostgresAuthEnabled() ? cinemaPostgresAuthRepository : cinemaAuthRepository,
    admin = configuredAdmin,
): CinemaAuthService {
    const service: CinemaAuthService = {
        accounts,

        async register(body: CinemaInput): Promise<AuthDto<CustomerAccount>> {
            const data = v.object(body, ['email', 'password', 'displayName']);
            const email = v.email(data.email),
                password = v.password(data.password, true),
                name =
                    data.displayName === undefined
                        ? (email.split('@')[0] ?? '').slice(0, 120)
                        : v.text(data.displayName, 'displayName', 120);
            const request: RegisterBody = { email, password, displayName: name };
            requireCinemaJwt();
            const hash = await hashCinemaPassword(request.password);
            return tokens(customerAccount(await accounts.create(request.email, hash, request.displayName ?? name)));
        },

        async login(body: CinemaInput): Promise<AuthDto> {
            const data = v.object(body, ['email', 'password', 'accountType']);
            const role = data.accountType === undefined ? 'CUSTOMER'
                : v.choice(data.accountType, ['CUSTOMER', 'ADMIN'] as const, 'accountType');
            const password = v.password(data.password);
            requireCinemaJwt();
            if (role === 'ADMIN') {
                const identifier = v.text(data.email, 'email', 254);
                if (!await admin.verify(identifier, password))
                    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
                return tokens({ role, username: admin.username, displayName: admin.username });
            }
            const row = await accounts.find(v.email(data.email), role);
            dummy ??= hashCinemaPassword('dummy-password-that-is-never-an-account');
            const hash = row?.mat_khau ?? (await dummy);
            let valid = false;
            try {
                valid =
                    hash.startsWith('$argon2id$') && (await argon2.verify(hash, password));
            } catch {
                valid = false;
            }
            if (!row || !row.dang_hoat_dong || !valid)
                throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
            return tokens(customerAccount(row));
        },

        async authenticate(header: string | undefined): Promise<CinemaIdentity> {
            if (!header || !/^Bearer [^ ]+$/.test(header))
                throw new AppError(401, 'UNAUTHORIZED', 'A Cinema Bearer token is required.');
            const c = requireCinemaJwt();
            let identity: CinemaIdentity;
            try {
                const decoded = jwt.verify(header.slice(7), c.jwtSecret, {
                    algorithms: ['HS256'],
                    issuer: c.issuer,
                    audience: c.audience,
                });
                if (typeof decoded === 'string' || decoded.type !== 'access') throw new Error('Invalid claims');
                if (decoded.role === 'ADMIN') {
                    if (decoded.sub !== `env-admin:${admin.username}` || decoded.userId !== undefined ||
                        !Number.isSafeInteger(decoded.iat) || !Number.isSafeInteger(decoded.exp) ||
                        decoded.exp! - decoded.iat! !== c.jwtTtl || decoded.iat! > Math.floor(Date.now() / 1000))
                        throw new Error('Invalid admin claims');
                    return { role: 'ADMIN', username: admin.username };
                }
                if (
                    decoded.role !== 'CUSTOMER' ||
                    typeof decoded.userId !== 'number' ||
                    !Number.isInteger(decoded.userId) ||
                    decoded.userId < 1 ||
                    decoded.userId > 2147483647 ||
                    decoded.sub !== `${decoded.role}:${decoded.userId}`
                )
                    throw new Error('Invalid claims');
                identity = { id: decoded.userId, role: 'CUSTOMER' };
            } catch {
                throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired Cinema token.');
            }
            const row = await accounts.byId(identity.id, identity.role);
            if (!row || !row.dang_hoat_dong)
                throw new AppError(401, 'UNAUTHORIZED', 'The Cinema account is not active.');
            return identity;
        },

        async me(identity: CinemaIdentity): Promise<AccountDto> {
            if (identity.role === 'ADMIN') return { ...identity, displayName: identity.username };
            const row = await accounts.byId(identity.id, identity.role);
            if (!row || !row.dang_hoat_dong)
                throw new AppError(401, 'UNAUTHORIZED', 'Account is not active.');
            return customerAccount(row);
        },
    };

    return service;
}

export const cinemaAuthService = createCinemaAuthService();
