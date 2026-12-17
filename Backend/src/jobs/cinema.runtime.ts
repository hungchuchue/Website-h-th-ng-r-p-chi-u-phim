import { createCinemaBookingRepository } from '../repositories/cinema.persistence';
import { cinemaEnabled, cinemaSettings, requireCinemaJwt, cinemaPostgresAuthEnabled } from '../config/cinema';
import { getCinemaPool, closeCinemaPool } from '../config/cinema.database';

import { cinemaOutboxProcessor } from './cinema.outbox.worker';
import { migrationStatus } from '../utils/cinema.migrations';
import { verifyCinemaPostgresSchema } from '../utils/cinema.postgres-schema';
import pool from '../config/database';
import { paymentGateway } from '../lib/cinema.simulator';

const lastSuccess = new Map<string, number>();
export async function cinemaHealth() {
    const workersEnabled = cinemaSettings().workers;
    let connected = true;
    try { await pool.query('SELECT 1'); } catch { connected = false; }
    const workers = Object.fromEntries(['expiry', 'tickets'].map(name =>
        [name, workersEnabled && Date.now() - (lastSuccess.get(name) ?? 0) < 15000]));
    return { ready: started && connected && workers.expiry && workers.tickets, database: connected, workersEnabled, workers };
}
let timers: NodeJS.Timeout[] = [];
const running = new Set<Promise<void>>();
let started = false;
function repeat(name: string, milliseconds: number, operation: () => Promise<void>): void {
    let busy = false;
    const tick = (): void => {
        if (busy || !started) return;
        busy = true;
        const work = operation()
            .then(() => { lastSuccess.set(name, Date.now()); })
            .catch(() =>
                console.error('[Cinema] Background operation failed; next poll will retry'),
            )
            .finally(() => {
                busy = false;
                running.delete(work);
            });
        running.add(work);
    };
    const timer = setInterval(tick, milliseconds);
    timer.unref();
    timers.push(timer);
    tick();
}
export async function startCinemaRuntime(): Promise<void> {
    if (!cinemaEnabled() || started) return;
    try {
        requireCinemaJwt();
        const settings = cinemaSettings();
        if (settings.environment === 'production' || settings.paymentProvider !== 'simulator') paymentGateway();
        if (settings.paymentProvider === 'vnpay') {
            if (!cinemaPostgresAuthEnabled()) throw new Error('CINEMA_AUTH_STORAGE must be postgres for VNPAY');
            const schema = await pool.query(`SELECT to_regclass('cinema.payment_intent_keys') IS NOT NULL
 AND (SELECT count(*)=2 FROM information_schema.columns WHERE table_schema='cinema' AND table_name='thanh_toan'
 AND column_name IN ('vnpay_checkout_url','vnpay_refund_receipt')) AS ready`);
            if (!schema.rows[0]?.ready) throw new Error('CINEMA_VNPAY requires reviewed migration 003_vnpay_checkout.sql');
        }
        if (cinemaPostgresAuthEnabled()) {
            await verifyCinemaPostgresSchema();
        } else {
            const pool = await getCinemaPool();
            const status = await migrationStatus(pool);
            if (status.drift || status.objects.missing.length || status.migrations.some(m => m.status !== 'applied'))
                throw new Error('SQL Server schema or migration history is incomplete/drifted. Run cinema:db:status and review migrations explicitly.');
        }
        started = true;
        if (cinemaSettings().workers) {
            const bookings = createCinemaBookingRepository();
            repeat('expiry', 1000, () => bookings.expire());
            repeat('tickets', 1000, async () => {
                for (let n = 0; n < 20 && started; n++) {
                    if (!(await cinemaOutboxProcessor.processOne())) break;
                }
            });
        }
        console.log('[Cinema] Business schema verified; Cinema routes enabled', { storage: cinemaPostgresAuthEnabled() ? 'postgres' : 'sqlserver' });
    } catch (error) {
        started = false;
        const message =
            error instanceof Error &&
            /^(Missing SQL Server|CINEMA_|Missing or invalid VNPAY settings|SQL Server schema|Production SQL Server)/.test(
                error.message,
            )
                ? error.message
                : 'Cinema startup failed. Check database schema, provider configuration and permissions.';
        console.error('[Cinema]', message);
        await closeCinemaPool().catch(() => {});
        throw error;
    }
}
export async function stopCinemaRuntime(): Promise<void> {
    started = false;
    for (const timer of timers) clearInterval(timer);
    timers = [];
    lastSuccess.clear();
    await Promise.allSettled([...running]);
    await closeCinemaPool().catch(() =>
        console.error('[Cinema] SQL Server pool shutdown failed; details omitted'),
    );
}
