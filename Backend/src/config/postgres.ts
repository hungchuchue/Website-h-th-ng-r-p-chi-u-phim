import type { PoolConfig } from 'pg';

export function postgresPoolConfig(databaseUrl: string, environment: string, requireSsl = true): PoolConfig {
    const url = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL must be a PostgreSQL connection string');
    const neon = url.hostname.endsWith('.neon.tech') || url.hostname.endsWith('.neon.com');
    const sslMode = url.searchParams.get('sslmode');
    const tls = neon || (environment === 'production' && requireSsl) || (!!sslMode && sslMode !== 'disable');
    if (tls) url.searchParams.set('sslmode', 'verify-full');
    return {
        connectionString: url.toString(),
        ssl: tls ? { rejectUnauthorized: true } : false,
        enableChannelBinding: tls,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
    };
}
