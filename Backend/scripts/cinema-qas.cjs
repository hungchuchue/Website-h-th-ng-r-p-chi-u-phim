// T1 exercises the HTTP booking flow on a disposable PostgreSQL database.
const assert = require('node:assert/strict');
const { randomUUID, createHmac } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { Pool } = require('pg');
const argon2 = require('argon2');
const jwt = require('jsonwebtoken');

const dbUrl = new URL(process.env.DATABASE_URL || '');
assert(process.env.CINEMA_ISOLATED_TEST === 'true' && dbUrl.hostname === '127.0.0.1' &&
  /^\/cinema_[a-z0-9_]+_test$/.test(dbUrl.pathname) && !dbUrl.search);
assert.equal(process.env.VNPAY_TMN_CODE, 'TEST0001');
const db = new Pool({ connectionString: dbUrl.href });
const api = new URL(process.env.CINEMA_QAS_API || 'http://127.0.0.1:3044/api/v1');
assert.equal(api.hostname, '127.0.0.1');

const runId = randomUUID().slice(0, 8);
const sessions = [];
const shows = [];
const timings = new Map();
const limits = { hold: 2000, issuance: 5000, showtimes: 1000, seatmap: 1000 };
let sequence = 0;

async function query(statement, args) {
  return (await db.query(statement, args)).rows;
}

async function request(path, options) {
  const response = await fetch(api.href + path, options);
  const body = await response.json();
  if (!response.ok) throw Error('HTTP ' + response.status + ' at ' + path);
  return body.data;
}

async function timed(name, operation) {
  const start = performance.now();
  const value = await operation();
  if (!timings.has(name)) timings.set(name, []);
  timings.get(name).push(performance.now() - start);
  return value;
}

async function setup() {
  const hash = await argon2.hash(randomUUID());
  const accounts = await query(`INSERT INTO public.users(name,email,password_hash,role)
    SELECT 'QAS',$1||n||'@example.test',$2,'CUSTOMER' FROM generate_series(1,200) n RETURNING id`, [runId, hash]);
  const [movie] = await query(
    "INSERT INTO cinema.phim(ten_phim,thoi_luong,tinh_trang) VALUES($1,90,'DANG_CHIEU') RETURNING id", [runId]);
  // Before any HTTP writes, verify that the API can see this specific local fixture.
  assert.equal((await request('/movies/' + movie.id)).title, runId);
  for (let cinemaNumber = 0; cinemaNumber < 10; cinemaNumber++) {
    const [cinema] = await query(
      "INSERT INTO cinema.cum_rap(ten_cum_rap,dia_chi) VALUES($1,'HN') RETURNING id", [runId + cinemaNumber]);
    for (let roomNumber = 0; roomNumber < 10; roomNumber++) {
      const [room] = await query(
        'INSERT INTO cinema.phong_chieu(id_cum_rap,ten_phong,hang_ngang,hang_doc) VALUES($1,$2,160,1) RETURNING id',
        [cinema.id, 'Room ' + roomNumber]);
      const seats = await query(`INSERT INTO cinema.ghe(id_phong_chieu,ten_ghe,hang_ghe,cot_ghe)
        SELECT $1,'A'||n,'A',n FROM generate_series(1,160) n RETURNING id`, [room.id]);
      const [show] = await query(
        "SELECT cinema.sp_tao_suat_chieu($1,$2,now()+interval '2 days',now()+interval '2 days 90 minutes',85000) AS id",
        [movie.id, room.id]);
      shows.push({ id: show.id, seats, used: 0 });
    }
  }
  sessions.push(...accounts);
}

function bearer(user) {
  return jwt.sign({ role: 'CUSTOMER', userId: user.id, type: 'access' }, process.env.CINEMA_JWT_SECRET, {
    algorithm: 'HS256', subject: 'CUSTOMER:' + user.id, issuer: 'troond-cinema', audience: 'troond-cinema-api', expiresIn: 900,
  });
}

async function purchase(user, show) {
  const seat = show.seats[show.used++];
  assert(seat, 'QAS fixture exhausted');
  const headers = { Authorization: 'Bearer ' + bearer(user), 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() };
  const booking = await timed('hold', () => request('/bookings/holds', {
    method: 'POST', headers, body: JSON.stringify({ showtimeId: show.id, seatIds: [seat.id] }),
  }));
  headers['Idempotency-Key'] = randomUUID();
  const bookingPath = '/bookings/' + booking.bookingId;
  const payment = await request(bookingPath + '/payments', { method: 'POST', headers });
  const notification = new URLSearchParams({
    vnp_TmnCode: 'TEST0001', vnp_TxnRef: payment.paymentReference.replaceAll('-', ''),
    vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_Amount: '8500000', vnp_TransactionNo: String(100000000000 + payment.id),
  });
  notification.sort();
  notification.set('vnp_SecureHash', createHmac('sha512', process.env.VNPAY_HASH_SECRET).update(notification.toString()).digest('hex'));
  await timed('issuance', async () => {
    const response = await fetch(api.href + '/payments/vnpay/ipn?' + notification);
    assert.equal((await response.json()).RspCode, '00');
    const deadline = Date.now() + 15000;
    while (!(await request(bookingPath + '/tickets', { headers })).length) {
      assert(Date.now() < deadline, 'Ticket deadline exceeded');
      await delay(25);
    }
  });
}

async function phase(users, seconds, label) {
  timings.clear();
  let failed = 0;
  const until = Date.now() + seconds * 1000;
  await Promise.all(sessions.slice(0, users).map(async (user, sessionIndex) => {
    await delay(sessionIndex * 5);
    while (Date.now() < until) {
      const index = sequence++;
      const show = shows[index % shows.length];
      try {
        if (index % 28 === 0) await purchase(user, shows[Math.floor(index / 28) % shows.length]);
        else if (index % 2 === 0) await timed('showtimes', () => request('/showtimes?limit=20'));
        else await timed('seatmap', () => request('/showtimes/' + show.id + '/seats'));
      } catch (error) {
        failed++;
        if (failed <= 2) console.error(label, error.message);
      }
      await delay(1500);
    }
  }));
  const metrics = {};
  for (const [name, values] of timings) {
    values.sort((a, b) => a - b);
    metrics[name] = {
      n: values.length,
      p95_ms: Math.round(values[Math.ceil(values.length * 0.95) - 1]),
      max_ms: Math.ceil(values.at(-1)),
      over: values.filter(value => value >= limits[name]).length,
    };
  }
  console.log(JSON.stringify({ label, users, seconds, failed, metrics }));
  if (failed || Object.keys(limits).some(name => !metrics[name] || metrics[name].over > 0)) process.exitCode = 1;
}

async function main() {
  await setup();
  console.log('QAS fixture ready: 10 cinemas, 100 rooms, 16000 seats');
  await phase(100, 120, 'warmup');
  await phase(100, 900, 'T1');
  await phase(200, 120, 'scale');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => db.end());
