import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';

const identifier = 'fixture-admin';
const password = randomUUID();
const salt = randomBytes(16).toString('hex');
const digest = pbkdf2Sync(password, salt, 1000, 32, 'sha256').toString('base64url');
Object.assign(process.env, {
    ADMIN_EMAIL: identifier, ADMIN_PASSWORD: `pbkdf2_sha256$1000$${salt}$${digest}`,
    ADMIN_JWT_SECRET: randomBytes(32).toString('hex'), CINEMA_JWT_SECRET: randomBytes(32).toString('hex'),
});
const { createCinemaAuthService } = require('../../../src/services/cinema.auth.service') as typeof import('../../../src/services/cinema.auth.service');
const { adminAuthService } = require('../../../src/services/auth.service') as typeof import('../../../src/services/auth.service');
const noDatabase = async (): Promise<never> => { throw new Error('Unexpected PostgreSQL account lookup'); };
const service = createCinemaAuthService({ create: noDatabase, find: noDatabase, byId: noDatabase });
const login = (email: string, candidate: string) => service.login({ email, password: candidate, accountType: 'ADMIN' });

test('configured ADMIN uses PBKDF2, a scoped 15 minute token and no database account', async () => {
    await assert.rejects(login(identifier, 'wrong'), { statusCode: 401 });
    await assert.rejects(login('db-admin@example.test', password), { statusCode: 401 });
    const session = await login(' ' + identifier.toUpperCase() + ' ', password);
    const identity = await service.authenticate('Bearer ' + session.accessToken);
    assert.deepEqual(identity, { role: 'ADMIN', username: identifier });
    assert.equal(session.expiresIn, 900);
    assert.deepEqual(session.user, { ...identity, displayName: identifier });
    assert.deepEqual(await service.me(identity), session.user);
    const decoded = jwt.verify(session.accessToken, process.env.CINEMA_JWT_SECRET!, {
        algorithms: ['HS256'], issuer: 'troond-cinema', audience: 'troond-cinema-api',
    }) as jwt.JwtPayload;
    assert.equal(decoded.exp! - decoded.iat!, 900);
    assert.equal(decoded.sub, 'env-admin:' + identifier);
    assert.equal(decoded.userId, undefined);
});

test('CMS token, old database ADMIN, wrong issuer/audience/subject and expired tokens are denied', async () => {
    const cms = await adminAuthService.login(identifier, password);
    await assert.rejects(service.authenticate('Bearer ' + cms.accessToken), { statusCode: 401 });
    const now = Math.floor(Date.now() / 1000);
    const claims = { type: 'access', role: 'ADMIN', sub: 'env-admin:' + identifier,
        iss: 'troond-cinema', aud: 'troond-cinema-api', iat: now, exp: now + 900 };
    for (const override of [{ sub: 'ADMIN:1', userId: 1 }, { iss: 'other' }, { aud: 'other' },
        { sub: 'env-admin:other' }, { exp: now + 1800 }, { iat: now - 901, exp: now - 1 }]) {
        const token = jwt.sign({ ...claims, ...override }, process.env.CINEMA_JWT_SECRET!);
        await assert.rejects(service.authenticate('Bearer ' + token), { statusCode: 401 });
    }
});
