import { Pool } from 'pg';
import { config } from './index';
import { postgresPoolConfig } from './postgres';

// Create a connection pool using the provided database URL
const pool = new Pool(postgresPoolConfig(config.dbUrl, config.env, process.env.DB_REQUIRE_SSL !== 'false'));

pool.on('error', (err) => {
    const code = 'code' in err && typeof err.code === 'string' ? err.code : 'UNKNOWN';
    console.error('[Database] Idle connection failed', { code });
});

export default pool;
