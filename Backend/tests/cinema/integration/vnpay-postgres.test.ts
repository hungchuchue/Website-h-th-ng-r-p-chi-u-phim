import { testAdminLogin } from './admin-credentials';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { createCinemaRouter } from '../../../src/routes/cinema.routes';
import { createCinemaPaymentService } from '../../../src/services/cinema.payment.service';
import { before, after, describe, it } from 'node:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pool from '../../../src/config/database';
import { paymentGateway } from '../../../src/lib/cinema.simulator';
import { createCinemaPostgresOutboxRepository } from '../../../src/repositories/cinema.postgres-outbox.repository';
import { createCinemaBookingService } from '../../../src/services/cinema.booking.service';
import { cinemaCatalogService } from '../../../src/services/cinema.catalog.service';
import { createCinemaAuthService } from '../../../src/services/cinema.auth.service';
import { createCinemaPostgresBookingRepository } from '../../../src/repositories/cinema.postgres-booking.repository';
import { createCinemaPostgresStore, type PgCinemaStore } from '../../../src/repositories/cinema.postgres-store.repository';

describe('VNPAY integration on disposable local PostgreSQL', { skip: process.env.CINEMA_ISOLATED_TEST !== 'true' }, () => {
    let customer: { id: number; role: 'CUSTOMER' };
    let token: string, show: number, seats: number[];
    const api = 'http://127.0.0.1:' + (process.env.CINEMA_DEV_PORT || String(require('../../../src/config/server-defaults.json').port)) + '/api/v1';
    const store = createCinemaPostgresStore(pool);
    const repository = createCinemaPostgresBookingRepository(store);
    const bookings = createCinemaBookingService(repository);
    before(async () => {
        const url = new URL(process.env.DATABASE_URL!);
        assert.equal(url.hostname, '127.0.0.1');
        assert.match(url.pathname, /^\/cinema_[a-z0-9_]+_test$/);
        assert.equal(url.search, '');
        assert.equal(process.env.VNPAY_TMN_CODE, 'TEST0001');
        const name = randomUUID().slice(0, 8);
        const session = await createCinemaAuthService().register({ email: name + '@example.test', password: randomUUID() });
        token = session.accessToken;
        customer = { id: session.user.id, role: 'CUSTOMER' };
        const movie = await cinemaCatalogService.createMovie({ title: name, description: null, director: null, genres: null,
            releaseDate: null, posterUrl: null, duration: 80, status: 'DANG_CHIEU' });
        const probe = await fetch(api + '/movies/' + movie.id);
        assert.equal(probe.status, 200);
        assert.equal((await probe.json()).data.title, name, 'API must use the same isolated PostgreSQL database');
        const cinema = await cinemaCatalogService.createCinema({ name, address: 'Cinema test', city: 'HN' });
        const room = await cinemaCatalogService.createRoom({ cinemaId: cinema.id, name,
            seats: Array.from({ length: 31 }, (_, i) => ({ row: 'A', number: i + 1 })) });
        show = (await cinemaCatalogService.createShowtime({ roomId: room.id, movieId: movie.id,
            startsAt: new Date(Date.now() + 86400000).toISOString(), basePrice: '85000.00' })).id;
        seats = (await cinemaCatalogService.seats(show)).seats.map(s => s.seatId);
    });
    after(() => pool.end());

    async function hold(index: number) {
        return repository.hold(customer.id, show, [seats[index]!], randomUUID(), '', 10);
    }

    async function intent(index: number) {
        const order = await hold(index);
        const payment = await repository.startPayment(order.id, customer.id, randomUUID(), 'vnpay');
        return { order, payment };
    }

    function signed(ref: string, code = '00', state = '00', amount = '8500000') {
        const q = new URLSearchParams({ vnp_TmnCode: 'TEST0001', vnp_TxnRef: ref.replaceAll('-', ''), vnp_Amount: amount,
            vnp_TransactionNo: String(randomInt(1, 1000000000)), vnp_ResponseCode: code, vnp_TransactionStatus: state,
            vnp_BankCode: 'NCB', vnp_PayDate: '20261207141516' });
        q.sort();
        q.set('vnp_SecureHash', createHmac('sha512', process.env.VNPAY_HASH_SECRET!).update(q.toString()).digest('hex'));
        return q;
    }
    async function ipn(q: URLSearchParams): Promise<string> {
        const response = await fetch(api + '/payments/vnpay/ipn?' + q);
        assert.equal(response.status, 200);
        const ack = await response.json() as { RspCode: string; Message: string };
        const messages: Record<string, string> = {
            '00': 'Confirm Success', '01': 'Order not found', '02': 'Order already confirmed',
            '04': 'Invalid amount', '97': 'Invalid signature', '99': 'Unknown error',
        };
        assert.equal(ack.Message, messages[ack.RspCode]);
        return ack.RspCode;
    }
    async function eventually(check: () => Promise<boolean>, ms = 5000) {
        const start = performance.now();
        while (!await check()) {
            assert(performance.now() - start < ms, 'Timeout checking committed state');
            await delay(25);
        }
        return performance.now() - start;
    }

    async function concurrentRequests(path: string, body: object, key: string, secondPath = path, secondStatus = 200) {
        let pause!: () => void, release!: () => void, firstPid = 0;
        const paused = new Promise<void>(resolve => { pause = resolve; });
        const resume = new Promise<void>(resolve => { release = resolve; });
        const gated: PgCinemaStore = { ...store, transaction: work => store.transaction(async tx => {
            const result = await work(tx);
            if (!firstPid) {
                [firstPid] = await tx.query('SELECT pg_backend_pid() AS pid', row => Number(row.pid)) as [number];
                pause();
                await resume;
            }
            return result;
        }) };
        const repo = createCinemaPostgresBookingRepository(gated);
        const app = express();
        app.use(express.json(), createCinemaRouter({ ports: {
            bookings: createCinemaBookingService(repo), payments: createCinemaPaymentService(repo),
        } }));
        const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
        const address = server.address(); assert(address && typeof address === 'object');
        const post = async (target: string, expected?: number) => {
            const response = await fetch('http://127.0.0.1:' + address.port + target, {
                method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': key },
                body: JSON.stringify(body),
            });
            if (expected !== undefined) assert.equal(response.status, expected, target);
            else assert(response.ok, 'Unexpected HTTP ' + response.status);
            return (await response.json()).data;
        };
        try {
            const first = post(path);
            await Promise.race([paused, first.then(() => { throw Error('Missing commit barrier'); })]);
            const second = post(secondPath, secondStatus);
            try {
                await eventually(async () => (await pool.query(
                    'SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))', [firstPid],
                )).rowCount! > 0);
            } finally { release(); }
            return await Promise.all([first, second]);
        } finally { release(); server.closeAllConnections(); server.close(); }
    }

    it('serializes two HTTP holds before the first commits and preserves a replay across TTL changes', async () => {
        const key = randomUUID();
        const [a,b] = await concurrentRequests('/bookings/holds', { showtimeId: show, seatIds: [seats[0]] }, key);
        assert.equal(a.bookingId, b.bookingId);
        assert.equal((await repository.hold(customer.id, show, [seats[0]!], key, '', 7)).id, a.bookingId);
        await assert.rejects(repository.hold(customer.id, show, [seats[1]!], key, '', 10), /another seat reservation/);
    });

    it('serializes two HTTP checkouts, remembers alternate keys and rejects cross-order reuse', async () => {
        const a = await hold(1), b = await hold(2), key = randomUUID(), alternate = randomUUID();
        const [first,second] = await concurrentRequests('/bookings/' + a.id + '/payments', {}, key);
        assert.equal(first.id, second.id);
        assert.equal(first.paymentUrl, second.paymentUrl);
        assert.equal((await repository.startPayment(a.id, customer.id, alternate, 'vnpay')).id, first.id);
        await assert.rejects(repository.startPayment(b.id, customer.id, alternate, 'vnpay'), /another request/);
        assert.equal((await repository.payments(a.id)).length, 1);
    });

    it('serializes cancellation against checkout in either lock order', async () => {
        const cancelled = await hold(25);
        const cancelFirst = '/bookings/' + cancelled.id;
        await concurrentRequests(cancelFirst + '/cancel', {}, randomUUID(), cancelFirst + '/payments', 409);
        assert.equal((await bookings.get(cancelled.id, customer)).status, 'DA_HUY');
        assert.equal((await repository.payments(cancelled.id)).length, 0);

        const pending = await hold(26);
        const payFirst = '/bookings/' + pending.id;
        await concurrentRequests(payFirst + '/payments', {}, randomUUID(), payFirst + '/cancel', 409);
        assert.equal((await bookings.get(pending.id, customer)).status, 'CHO_THANH_TOAN');
        assert.equal((await repository.payments(pending.id)).length, 1);
        const map = (await cinemaCatalogService.seats(show)).seats;
        assert.equal(map.find(s => s.seatId === seats[25])?.status, 'TRONG');
        assert.equal(map.find(s => s.seatId === seats[26])?.status, 'DANG_GIU');
    });

    it('returns only owned seats, preserves the cancelled order and starts a fresh priced hold', async () => {
        const order = await hold(27);
        const other = await createCinemaAuthService().register({ email: randomUUID() + '@example.test', password: randomUUID() });
        const cancel = (id: number, bearer = token) => fetch(api + '/bookings/' + id + '/cancel', {
            method: 'POST', headers: { Authorization: 'Bearer ' + bearer },
        });
        assert.equal((await cancel(order.id, other.accessToken)).status, 404);
        assert.equal((await cancel(order.id)).status, 200);
        const rebooked = await repository.hold(other.user.id, show, [seats[27]!], randomUUID(), '', 10);
        assert.equal((await cancel(order.id)).status, 200);
        const map = (await cinemaCatalogService.seats(show)).seats;
        assert.equal(map.find(s => s.seatId === seats[27])?.status, 'DANG_GIU');
        assert.equal((await repository.steps(order.id)).filter(step => step.hanh_dong === 'BU_TRU').length, 1);
        const admin = await createCinemaAuthService().login(testAdminLogin());
        const history = await fetch(api + '/admin/bookings?reference=' + encodeURIComponent(order.ma_don), {
            headers: { Authorization: 'Bearer ' + admin.accessToken },
        });
        assert.equal(history.status, 200);
        const details = (await history.json()).data[0];
        assert.equal(details.status, 'DA_HUY');
        assert.equal(details.selectedSeats[0].seatId, seats[27]);
        const next = await repository.hold(customer.id, show, [seats[28]!, seats[29]!], randomUUID(), '', 10);
        assert.notEqual(next.id, order.id);
        assert.equal(next.tong_tien, '170000.00');
        await repository.cancel(next.id, customer.id);
        const reduced = await hold(29);
        assert.equal(reduced.tong_tien, '85000.00');
        await pool.query("UPDATE cinema.don_hang SET het_han_luc=clock_timestamp()-interval '1 second' WHERE id=$1", [reduced.id]);
        assert.equal((await cancel(reduced.id)).status, 409);
        assert.equal((await bookings.get(rebooked.id, { id: other.user.id, role: 'CUSTOMER' })).status, 'CHO_THANH_TOAN');
    });

    it('reconciles a late signed receipt for a previously cancelled legacy checkout', async () => {
        const { order, payment } = await intent(30);
        // Recreate the pre-guard state only on the disposable PostgreSQL fixture.
        await pool.query('SELECT cinema.sp_huy_don_chua_thanh_toan($1,$2)', [order.id, customer.id]);
        const replacement = await hold(30);
        assert.equal(await ipn(signed(payment.ma_yeu_cau)), '00');
        const receipt = await repository.payment(payment.id);
        assert.equal(receipt?.trang_thai, 'CHO_HOAN_TIEN');
        assert.equal(receipt.so_tien_gateway, '85000.00');
        assert.equal((await repository.tickets(order.id)).length, 0);
        const seat = (await pool.query('SELECT trang_thai,id_don_hang FROM cinema.ghe_suat_chieu WHERE id_suat_chieu=$1 AND id_ghe=$2', [show, seats[30]])).rows[0];
        assert.equal(seat.trang_thai, 'DANG_GIU');
        assert.equal(seat.id_don_hang, replacement.id);
    });

    it('signs a real-shaped checkout, treats Return as read-only and issues one ticket on concurrent signed test IPNs', async () => {
        const order = await hold(3);
        const response = await fetch(api + '/bookings/' + order.id + '/payments', {
            method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() },
        });
        assert.equal(response.status, 200);
        const { data } = await response.json();
        const checkout = new URL(data.paymentUrl);
        assert.equal(checkout.origin, 'https://sandbox.vnpayment.vn');
        assert.match(checkout.searchParams.get('vnp_TxnRef')!, /^[a-f0-9]{32}$/);
        const q = signed(data.paymentReference);
        assert.equal((await fetch(api + '/payments/vnpay/return?' + q)).status, 200);
        assert.equal((await repository.payments(order.id))[0]?.trang_thai, 'CHO');
        const t = performance.now();
        assert.deepEqual((await Promise.all([ipn(q), ipn(q)])).sort(), ['00','02']);
        await eventually(async () => (await bookings.tickets(order.id, customer)).length === 1);
        console.log('Local IPN to committed ticket (ms)', Math.round(performance.now() - t));
        assert.equal(await ipn(q), '02');
        await assert.rejects(repository.cancel(order.id, customer.id), { statusCode: 409 });
        assert.equal((await repository.payments(order.id))[0]?.so_tien_gateway, '85000.00');
    });

    it('returns IPN error on rollback and acknowledges redelivery only after the payment commits', async () => {
        const { order, payment } = await intent(24);
        const failingStore: PgCinemaStore = { ...store, transaction: work => store.transaction(async tx => {
            await work(tx);
            throw new Error('Injected failure before commit');
        }) };
        const service = createCinemaPaymentService(createCinemaPostgresBookingRepository(failingStore));
        const notice = signed(payment.ma_yeu_cau);
        assert.deepEqual(await service.notification(Object.fromEntries(notice), true),
            { RspCode: '99', Message: 'Unknown error' });
        assert.equal((await repository.payment(payment.id))?.trang_thai, 'CHO');
        assert.equal((await repository.tickets(order.id)).length, 0);
        const events = await pool.query('SELECT id FROM cinema.outbox_su_kien WHERE event_key=$1', ['ISSUE:' + order.id]);
        assert.equal(events.rowCount, 0);
        assert.equal((await repository.steps(order.id)).some(step => step.thong_diep?.includes('"source":"IPN"')), false);
        assert.equal(await ipn(notice), '00');
        assert.equal((await repository.payment(payment.id))?.ma_giao_dich_cong, notice.get('vnp_TransactionNo'));
        assert.equal(await ipn(notice), '02');
        await eventually(async () => (await repository.tickets(order.id)).length === 1);
    });

    it('issues one distinct ticket per purchased seat and preserves them on a later failure', async () => {
        const selected = [seats[17]!, seats[18]!];
        const order = await repository.hold(customer.id, show, selected, randomUUID(), '', 10);
        const payment = await repository.startPayment(order.id, customer.id, randomUUID(), 'vnpay');
        const success = signed(payment.ma_yeu_cau, '00', '00', '17000000');
        assert.equal(await ipn(success), '00');
        await eventually(async () => (await bookings.tickets(order.id, customer)).length === selected.length);
        const tickets = await bookings.tickets(order.id, customer);
        assert.deepEqual(tickets.map(ticket => ticket.seatId).sort((a, b) => a - b), selected.sort((a, b) => a - b));
        for (const ticket of tickets) {
            assert.equal(ticket.showtimeId, show);
            assert.equal(ticket.bookingId, order.id);
            assert.equal(ticket.price, '85000.00');
            assert(ticket.movieTitle && ticket.cinemaName && ticket.roomName && ticket.seatName);
            assert.match(ticket.qrToken, /^[0-9a-f]{64}$/i);
        }
        assert.equal(new Set(tickets.map(ticket => ticket.ticketCode)).size, selected.length);
        assert.equal(new Set(tickets.map(ticket => ticket.qrToken)).size, selected.length);
        assert.equal(await ipn(signed(payment.ma_yeu_cau, '24', '02', '17000000')), '02');
        assert.equal(await ipn(signed(payment.ma_yeu_cau, '00', '00', '17000000')), '99');
        const stored = await repository.payment(payment.id);
        assert.equal(stored?.ma_giao_dich_cong, success.get('vnp_TransactionNo'));
        assert.equal(stored?.trang_thai, 'THANH_CONG');
        assert.deepEqual(await bookings.tickets(order.id, customer), tickets);
    });

    it('keeps an unresolved signed result pending and rejects unknown references', async () => {
        const { order, payment } = await intent(19);
        assert.equal(await ipn(signed(randomUUID())), '01');
        assert.equal(await ipn(signed(payment.ma_yeu_cau, '07', '02')), '99');
        assert.equal((await repository.payment(payment.id))?.trang_thai, 'CHO');
        const seat = (await cinemaCatalogService.seats(show)).seats.find(item => item.seatId === seats[19]);
        assert.equal(seat?.status, 'DANG_GIU');
        assert.equal((await repository.tickets(order.id)).length, 0);

        const other = await intent(20);
        const received = signed(other.payment.ma_yeu_cau);
        assert.equal(await ipn(received), '00');
        const conflict = signed(payment.ma_yeu_cau);
        conflict.delete('vnp_SecureHash');
        conflict.set('vnp_TransactionNo', received.get('vnp_TransactionNo')!);
        conflict.set('vnp_SecureHash', createHmac('sha512', process.env.VNPAY_HASH_SECRET!).update(conflict.toString()).digest('hex'));
        assert.equal(await ipn(conflict), '99');
        assert.equal((await repository.payment(payment.id))?.trang_thai, 'CHO');
        const conflictEvents = (await repository.steps(order.id))
            .filter(step => step.thong_diep?.startsWith('{'))
            .map(step => JSON.parse(step.thong_diep!))
            .filter(event => event.discrepancy === 'SETTLEMENT_CONFLICT');
        assert.equal(conflictEvents.length, 1);
        assert.equal(conflictEvents[0].source, 'IPN');
        assert.equal(conflictEvents[0].transactionId, received.get('vnp_TransactionNo'));
    });

    it('rejects tampering and amount mismatches, then releases only the failed order seats', async () => {
        const { order, payment } = await intent(4);
        const bad = signed(payment.ma_yeu_cau);
        bad.set('vnp_Amount', '1');
        assert.equal(await ipn(bad), '97');
        assert.equal(await ipn(signed(payment.ma_yeu_cau, '00','00','100')), '04');
        assert.equal((await repository.payments(order.id))[0]?.trang_thai, 'CHO');
        assert.equal(await ipn(signed(payment.ma_yeu_cau, '24','02')), '00');
        assert.equal((await cinemaCatalogService.seats(show)).seats.find(s => s.seatId === seats[4])?.status, 'TRONG');
    });

    it('only one of 100 distinct customers holds a contested seat, and a mixed selection holds nothing', async () => {
        const hash = (await pool.query('SELECT password_hash FROM public.users WHERE id=$1', [customer.id])).rows[0].password_hash;
        const ids = await pool.query<{ id:number }>(`INSERT INTO public.users(name,email,password_hash,role)
 SELECT 'Contender',$1||n||'@example.test',$2,'CUSTOMER' FROM generate_series(1,100) n RETURNING id`, [randomUUID(),hash]);
        const results = await Promise.allSettled(ids.rows.map(user => repository.hold(user.id, show, [seats[8]!], randomUUID(), '', 10)));
        assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
        await assert.rejects(repository.hold(customer.id, show, [seats[8]!,seats[9]!], randomUUID(), '', 10));
        assert.equal((await cinemaCatalogService.seats(show)).seats.find(s => s.seatId === seats[9])?.status, 'TRONG');
    });

    it('never sells a substitute seat even when held and requested counts are equal', async () => {
        const { order, payment } = await intent(10);
        await pool.query(`UPDATE cinema.ghe_suat_chieu SET trang_thai='DANG_GIU',id_don_hang=$1,het_han_luc=$2
 WHERE id_suat_chieu=$3 AND id_ghe=$4`, [order.id,order.het_han_luc,show,seats[11]]);
        await pool.query(`UPDATE cinema.ghe_suat_chieu SET trang_thai='TRONG',id_don_hang=NULL,het_han_luc=NULL
 WHERE id_suat_chieu=$1 AND id_ghe=$2`, [show,seats[10]]);
        assert.equal(await ipn(signed(payment.ma_yeu_cau)), '00');
        assert.equal((await repository.payments(order.id))[0]?.trang_thai, 'CHO_HOAN_TIEN');
        assert.equal((await repository.tickets(order.id)).length, 0);
    });

    it('expiry worker releases an abandoned hold within five seconds of the deadline', async () => {
        const order = await hold(12);
        await pool.query("UPDATE cinema.don_hang SET het_han_luc=clock_timestamp() WHERE id=$1", [order.id]);
        const elapsed = await eventually(async () => (await repository.booking(order.id, customer))?.trang_thai === 'HET_HAN');
        assert(elapsed < 5000);
        assert.equal((await cinemaCatalogService.seats(show)).seats.find(s => s.seatId === seats[12])?.status, 'TRONG');
    });

    it('preserves a captured payment and sold seat through an issuance fault and recovers via the outbox', async () => {
        const { order,payment } = await intent(13);
        const fault = 'test_issue_fault_' + order.id;
        assert(Number.isSafeInteger(order.id));
        // This trigger is confined to the disposable database and this one fixture order.
        const client = await pool.connect();
        try {
            await client.query(`CREATE FUNCTION cinema.${fault}() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'Test ticket printer unavailable'; END $$`);
            await client.query(`CREATE TRIGGER ${fault} BEFORE INSERT ON cinema.ve FOR EACH ROW
                WHEN (NEW.id_don_hang=${order.id}) EXECUTE FUNCTION cinema.${fault}()`);
            assert.equal(await ipn(signed(payment.ma_yeu_cau)), '00');
            await eventually(async () => !!(await client.query(
                "SELECT 1 FROM cinema.outbox_su_kien WHERE event_key=$1 AND trang_thai='THAT_BAI'", ['ISSUE:' + order.id],
            )).rowCount);
            assert.equal((await repository.payments(order.id))[0]?.trang_thai, 'THANH_CONG');
            assert.equal((await cinemaCatalogService.seats(show)).seats.find(s => s.seatId === seats[13])?.status, 'DA_BAN');
            assert.equal((await repository.tickets(order.id)).length, 0);
        } finally {
            try { await client.query(`DROP FUNCTION IF EXISTS cinema.${fault}() CASCADE`); }
            finally { client.release(); }
        }
        const elapsed = await eventually(async () => (await repository.tickets(order.id)).length === 1, 60000);
        console.log('Local recovery after releasing the ticket fault (ms)', Math.round(elapsed));
        assert(elapsed <= 60000);
    });

    it('rolls back an interrupted HTTP hold and recovers the same intent after restarting the backend', async () => {
        const socket = createServer().listen(0, '127.0.0.1'); await once(socket, 'listening');
        const address = socket.address(); assert(address && typeof address === 'object');
        const port = address.port;
        await new Promise<void>(done => socket.close(() => done()));
        let child: ChildProcess | undefined;
        async function start() {
            child = spawn(process.execPath, ['--import','tsx','src/index.ts'], { stdio:'ignore', env: {
                ...process.env, PORT:String(port),HOST:'127.0.0.1',CINEMA_WORKERS_ENABLED:'true',
            } });
            await eventually(async () => {
                assert.equal(child?.exitCode,null);
                try { return (await fetch('http://127.0.0.1:' + port + '/health')).ok; } catch { return false; }
            }, 10000);
        }
        async function stop(signal: NodeJS.Signals) {
            if (!child || child.exitCode !== null || child.signalCode !== null) return;
            const exited = once(child,'exit'); child.kill(signal); await exited;
        }
        const client = await pool.connect(), key = randomUUID();
        const payload = { showtimeId:show,seatIds:[seats[14]] };
        const post = () => fetch('http://127.0.0.1:' + port + '/api/v1/bookings/holds', {
            method:'POST',headers:{ Authorization:'Bearer ' + token, 'Idempotency-Key':key,'Content-Type':'application/json' },
            body:JSON.stringify(payload),
        });
        try {
            await start();
            await client.query('BEGIN');
            const hashed = createHash('sha256').update(key).digest('hex');
            await client.query('SELECT pg_advisory_xact_lock($1,hashtext($2))',[customer.id,hashed]);
            const interrupted = post().catch(() => null);
            await eventually(async () => !!(await client.query(
                'SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))',
            )).rowCount);
            await stop('SIGKILL'); await interrupted;
            await client.query('COMMIT');
            await start();
            const first=await post(), second=await post();
            assert.equal(first.status,201); assert.equal(second.status,200);
            assert.equal((await first.json()).data.bookingId,(await second.json()).data.bookingId);
            const count=await client.query('SELECT count(*) AS n FROM cinema.don_hang WHERE id_khach_hang=$1 AND idempotency_key=$2',[customer.id,hashed]);
            assert.equal(Number(count.rows[0].n),1);
        } finally { await client.query('ROLLBACK'); client.release(); await stop('SIGTERM'); }
    });

    it('enforces admin CRUD, protected history and preservation of booked prices/layouts through HTTP', async () => {
        const name = randomUUID();
        const admin = await createCinemaAuthService().login(testAdminLogin());
        async function request(path: string, auth: string, method = 'GET', body?: object, status = 200) {
            const response = await fetch(api + path, { method,headers:{ Authorization:'Bearer '+auth,'Content-Type':'application/json' },
                ...(body ? {body:JSON.stringify(body)} : {}) });
            assert.equal(response.status,status,method+' '+path); return (await response.json()).data;
        }
        const row = await request('/admin/cinemas',admin.accessToken,'POST',{name,address:'HN',city:'HN'},201);
        const room = await request('/admin/rooms',admin.accessToken,'POST',{name,cinemaId:row.id,seats:[{row:'A',number:1}]},201);
        const layout = await request('/admin/rooms/'+room.id,admin.accessToken,'PATCH',{seats:[{row:'B',number:1}]});
        assert.deepEqual(layout.seats.map((s: {name:string}) => s.name),['B1']);
        const moved = await request('/admin/rooms/'+room.id,admin.accessToken,'PATCH',{seats:[
            {row:'B',number:1,name:'A1'}, {row:'A',number:1,name:'B1'},
        ]});
        assert.deepEqual(moved.seats.map((seat: {name:string}) => seat.name), ['B1', 'A1']);
        const createdShow = await request('/admin/showtimes',admin.accessToken,'POST',{
            movieId:(await request('/showtimes/'+show,token)).movieId,
            roomId:room.id,startsAt:new Date(Date.now()+172800000).toISOString(),basePrice:'65000.00',
        },201);
        await request('/admin/showtimes/'+createdShow.id,admin.accessToken,'PATCH',{basePrice:'72000.00'});
        const priced = await request('/showtimes/'+createdShow.id+'/seats',token);
        assert(priced.seats.every((seat: {price:string}) => seat.price === '72000.00'));
        const archived = await request('/admin/cinemas/'+row.id,admin.accessToken,'PATCH',{active:false});
        assert.equal(archived.active,false);
        assert((await request('/admin/cinemas',admin.accessToken)).some((c:{id:number}) => c.id===row.id));
        await request('/admin/cinemas/'+row.id,token,'PATCH',{active:true},403);
        await request('/admin/showtimes/'+show,admin.accessToken,'PATCH',{basePrice:'50000.00'},409);
        const details=await request('/showtimes/'+show,token);
        await request('/admin/rooms/'+details.roomId,admin.accessToken,'PATCH',{seats:[{row:'X',number:1}]},409);
        assert((await request('/bookings/my-history',token)).some((b:{showtimeId:number})=>b.showtimeId===show));
        const stranger=await createCinemaAuthService().register({email:randomUUID()+'@example.test',password:randomUUID()});
        const sold=(await request('/bookings/my-history',token)).find((b:{issuedTicketCount:number})=>b.issuedTicketCount>0);
        assert(sold);
        await request('/bookings/'+sold.bookingId+'/tickets',stranger.accessToken,'GET',undefined,404);
        const detail = await request('/admin/bookings/'+sold.bookingId,admin.accessToken);
        const [ticket] = await request('/bookings/'+sold.bookingId+'/tickets',token);
        const [payment] = detail.payments;
        const steps: { message: string | null }[] = await request('/admin/bookings/'+sold.bookingId+'/transaction-steps',admin.accessToken);
        const verified = steps.filter(step => step.message?.startsWith('{')).map(step => JSON.parse(step.message!))
            .find(event => event.source === 'IPN' && event.transactionId === payment.transactionId && event.gatewayStatus === '00');
        assert.deepEqual(verified, {
            source: 'IPN', reference: payment.paymentReference.replaceAll('-', ''), transactionId: payment.transactionId,
            amount: payment.amount, bank: 'NCB', paidAt: '2026-12-07T07:15:16.000Z', responseCode: '00', gatewayStatus: '00',
        });
        for (const reference of [detail.bookingCode, payment.paymentReference, payment.paymentReference.replaceAll('-',''), payment.transactionId, ticket.ticketCode]) {
            const matches = await request('/admin/bookings?reference='+encodeURIComponent(reference),admin.accessToken);
            assert.deepEqual(matches.map((item: { bookingId: number }) => item.bookingId), [sold.bookingId]);
        }
        await request('/admin/bookings?reference='+ticket.ticketCode,token,'GET',undefined,403);
        const updated=await request('/admin/showtimes/'+show,admin.accessToken,'PATCH',{status:'DONG_BAN'});
        assert.equal(updated.status,'DONG_BAN');
        await request('/admin/showtimes/'+show,admin.accessToken,'PATCH',{status:'MO_BAN'});
    });

    for (const [index, scenario] of ['no IPN', 'concurrent IPN', 'expired hold'].entries()) {
        it('settles a verified QueryDr result once with ' + scenario, async () => {
            const { order, payment } = await intent(21 + index);
            const query = signed(payment.ma_yeu_cau);
            const receipt = query.get('vnp_TransactionNo')!;
            const gateway = paymentGateway();
            let entered!: () => void, release!: () => void, calls = 0;
            const started = new Promise<void>(resolve => { entered = resolve; });
            const resume = new Promise<void>(resolve => { release = resolve; });
            gateway.queryPayment = async () => {
                calls++;
                entered();
                await resume;
                return { status: '00', transactionType: '01', transactionId: receipt,
                    evidence: { source: 'QUERYDR', reference: query.get('vnp_TxnRef')!, transactionId: receipt,
                        amount: payment.so_tien, bank: 'NCB', paidAt: null, responseCode: '00',
                        gatewayStatus: '00', transactionType: '01' } };
            };
            const service = createCinemaPaymentService(repository, bookings, () => gateway);
            const verify = () => service.verify(order.id, customer, '127.0.0.1');
            await assert.rejects(service.verify(order.id, { ...customer, id: customer.id + 1 }, '127.0.0.1'));
            if (scenario === 'expired hold') {
                await pool.query("UPDATE cinema.don_hang SET het_han_luc=clock_timestamp() WHERE id=$1", [order.id]);
                await repository.expire();
            }
            const first = verify();
            try {
                await Promise.race([started, first.then(() => assert.fail('Missing QueryDr call'))]);
                const second = await verify();
                assert.equal(second.status, 'CHO');
                assert(second.retryAfter && second.retryAfter <= 300);
                if (scenario === 'concurrent IPN') assert.equal(await ipn(query), '00');
            } finally { release(); }
            const status = scenario === 'expired hold' ? 'CHO_HOAN_TIEN' : 'THANH_CONG';
            assert.equal((await first).status, status);
            assert.equal((await verify()).status, status);
            assert.equal(calls, 1);
            const steps = await repository.steps(order.id);
            assert(steps.some(step => step.thong_diep?.includes('"source":"QUERYDR"')));
            if (scenario === 'concurrent IPN') assert(steps.some(step => step.thong_diep?.includes('"source":"IPN"')));
            if (scenario === 'expired hold') {
                assert.equal((await repository.payment(payment.id))?.so_tien_gateway, payment.so_tien);
                assert.equal((await repository.tickets(order.id)).length, 0);
                assert.equal((await cinemaCatalogService.seats(show)).seats.find(s => s.seatId === seats[21 + index])?.status, 'TRONG');
            } else {
                await eventually(async () => (await repository.tickets(order.id)).length === 1);
            }
        });
    }

    it('records a refund only after verified full-refund evidence, including concurrent reviews', async () => {
        const { order, payment } = await intent(15);
        await pool.query("UPDATE cinema.don_hang SET het_han_luc=clock_timestamp() WHERE id=$1", [order.id]);
        assert.equal(await ipn(signed(payment.ma_yeu_cau)), '00');
        const receipt = String(500000000000 + payment.id);
        const original = await repository.payment(payment.id);
        assert.equal(original?.trang_thai, 'CHO_HOAN_TIEN');
        const gateway = paymentGateway();
        let evidence = { status: '00', transactionType: '01', transactionId: original!.ma_giao_dich_cong! };
        gateway.queryPayment = async () => ({ ...evidence, evidence: { source: 'QUERYDR', reference: payment.ma_yeu_cau.replaceAll('-', ''),
            transactionId: evidence.transactionId, amount: original!.so_tien, bank: 'NCB', paidAt: null,
            responseCode: '00', gatewayStatus: evidence.status, transactionType: evidence.transactionType } });
        const payments = createCinemaPaymentService(repository, bookings, () => gateway);
        const admin = { username: 'fixture-admin', role: 'ADMIN' } as const;
        const review = () => payments.reconcile(payment.id, admin, '127.0.0.1', { receipt });
        await assert.rejects(payments.reconcile(payment.id, customer, '127.0.0.1', { receipt }), /Administrator/);
        assert.equal((await review()).status, 'CHO_HOAN_TIEN');
        await assert.rejects(review(), { errorCode: 'VNPAY_QUERY_DUPLICATE' });
        // Advance only this local fixture past the provider cooldown.
        await pool.query("UPDATE cinema.buoc_giao_dich SET thoi_gian=clock_timestamp()-interval '6 minutes' WHERE id_don_hang=$1 AND thong_diep=$2",
            [order.id, 'QueryDr request: ' + payment.ma_yeu_cau]);
        evidence = { status: '00', transactionType: '02', transactionId: receipt };
        const reviews = await Promise.allSettled([review(), review()]);
        assert(reviews.some(result => result.status === 'fulfilled'));
        for (const result of reviews) {
            if (result.status === 'fulfilled') assert.equal(result.value.status, 'DA_HOAN');
            else assert.equal(result.reason.errorCode, 'VNPAY_QUERY_DUPLICATE');
        }
        assert.equal((await repository.payment(payment.id))?.ma_hoan_tien, receipt);
        assert.equal((await repository.tickets(order.id)).length, 0);
        const event = await pool.query('SELECT trang_thai FROM cinema.outbox_su_kien WHERE event_key=$1', ['REFUND:' + payment.id]);
        assert.deepEqual(event.rows.map(row => row.trang_thai), ['HOAN_TAT']);
        const journal = await pool.query("SELECT id FROM cinema.buoc_giao_dich WHERE id_don_hang=$1 AND thong_diep LIKE '%verified full VNPAY refund%'", [order.id]);
        assert.equal(journal.rowCount, 1);
    });

    it('keeps an exhausted issue event for audited administrator retry', async () => {
        const { order, payment } = await intent(16);
        // Settle without the immediate callback, then freeze this local job in its exhausted state.
        const eventKey = 'ISSUE:' + order.id;
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT cinema.sp_xu_ly_ket_qua_thanh_toan($1,$2,true,85000)', [payment.ma_yeu_cau,String(600000000000 + payment.id)]);
            await client.query("UPDATE cinema.outbox_su_kien SET trang_thai='THAT_BAI',so_lan_thu=5 WHERE event_key=$1", [eventKey]);
            await client.query('COMMIT');
        } finally { await client.query('ROLLBACK'); client.release(); }
        const outbox = createCinemaPostgresOutboxRepository(store);
        assert.equal(await outbox.claim(eventKey, false), undefined);
        const event = (await pool.query('SELECT id FROM cinema.outbox_su_kien WHERE event_key=$1', [eventKey])).rows[0];
        assert.equal(await outbox.retryIssue!(String(event.id), 'fixture-admin'), true);
        await eventually(async () => (await repository.tickets(order.id)).length === 1);
        assert.equal(await outbox.retryIssue!(String(event.id), 'fixture-admin'), false);
        assert.equal((await repository.payment(payment.id))?.trang_thai, 'THANH_CONG');
    });

    for (const [index, mode] of ['held', 'free', 'reassigned'].entries()) {
        it('records a late charge when its seat is ' + mode, async () => {
            const i = 5 + index;
            const { order, payment } = await intent(i);
            await pool.query("UPDATE cinema.don_hang SET het_han_luc=clock_timestamp()-interval '1 second' WHERE id=$1", [order.id]);
            if (mode !== 'held') await repository.expire();
            const next = mode === 'reassigned' ? await hold(i) : undefined;
            assert.equal(await ipn(signed(payment.ma_yeu_cau)), '00');
            assert.equal((await repository.payments(order.id))[0]?.trang_thai, 'CHO_HOAN_TIEN');
            assert.equal((await repository.tickets(order.id)).length, 0);
            const row = (await pool.query('SELECT id_don_hang FROM cinema.ghe_suat_chieu WHERE id_suat_chieu=$1 AND id_ghe=$2', [show,seats[i]])).rows[0];
            assert.equal(row.id_don_hang, next?.id ?? null);
        });
    }
});
