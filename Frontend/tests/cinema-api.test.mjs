import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createCinemaApi } from '../src/lib/cinema-api.ts';
import { CinemaApiError, createCinemaTransport, parseRetryAfter, resolveCinemaApiBase } from '../src/lib/cinema-transport.ts';

const envelope = (data, status = 200, headers = {}) => new Response(JSON.stringify({ code: status, message: 'Success.', data }), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const booking = { bookingId: 1, bookingCode: 'DH-1', showtimeId: 2, selectedSeats: [{ seatId: 3, seatName: 'A1', price: '75000.00' }], totalAmount: '75000.00', currency: 'VND', status: 'CHO_THANH_TOAN', expiresAt: '2026-11-01T12:07:00Z', remainingSeconds: 420, createdAt: '2026-11-01T12:00:00Z', failureReason: null, payments: [] };
test('base configuration isolates Cinema development and prevents mixed content', () => {
  assert.equal(resolveCinemaApiBase({ development: true, configuredBase: 'https://ignored.example.com' }), '/__cinema_api/api/v1');
  assert.equal(resolveCinemaApiBase({ development: false, configuredBase: 'https://api.example.com/api/v1/' }), 'https://api.example.com/api/v1');
  assert.throws(() => resolveCinemaApiBase({ development: false }), CinemaApiError);
  assert.throws(() => resolveCinemaApiBase({ development: false, configuredBase: 'http://api.example.com', pageProtocol: 'https:' }), CinemaApiError);
  assert.throws(() => resolveCinemaApiBase({ development: false, configuredBase: 'https://user:pass@api.example.com' }), CinemaApiError);
});
test('hold uses the true path, exact DTO and idempotency/correlation headers', async () => {
  const calls = [];
  const api = createCinemaApi(createCinemaTransport({ baseUrl: 'http://api.test/api/v1', fetch: async (url, options) => { calls.push({ url, options }); return envelope(booking, 201); } }));
  assert.equal((await api.hold({ showtimeId: 2, seatIds: [3] }, 'attempt-one', { token: 'test-only' })).data.bookingId, 1);
  assert.equal(calls[0].url, 'http://api.test/api/v1/bookings/holds');
  assert.deepEqual(JSON.parse(calls[0].options.body), { showtimeId: 2, seatIds: [3] });
  assert.equal(calls[0].options.headers.get('Idempotency-Key'), 'attempt-one');
  assert.equal(calls[0].options.headers.get('Authorization'), 'Bearer test-only');
  assert.match(calls[0].options.headers.get('X-Correlation-Id'), /^[A-Za-z0-9_-]{1,64}$/);
});
test('public reads omit JWTs and query encoding retains actual pagination', async () => {
  const calls = [];
  const api = createCinemaApi(createCinemaTransport({ baseUrl: 'http://api.test/api/v1', fetch: async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify({ code: 200, message: 'Success.', data: [], pagination: { page: 2, limit: 100, total: 150 } })); } }));
  const response = await api.showtimes({ movieId: 4, cinemaId: 5, date: '2026-11-01', page: 2, limit: 100 }, { token: 'do-not-send' });
  assert.deepEqual(response.pagination, { page: 2, limit: 100, total: 150 });
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/v1/showtimes');
  assert.equal(url.searchParams.get('cinemaId'), '5');
  assert.equal(calls[0].options.headers.has('Authorization'), false);
});
test('all paginated Cinema methods reject missing metadata', async () => {
  const api = createCinemaApi(createCinemaTransport({ baseUrl: 'http://api.test/api/v1', fetch: async () => envelope([]) }));
  for (const method of ['movies', 'showtimes', 'history', 'adminBookings', 'outbox']) {
    await assert.rejects(api[method]({}), (error) => error instanceof CinemaApiError && error.kind === 'schema');
  }
});
test('payment initiation does not invent provider, amount or callbacks', async () => {
  let captured;
  const payment = { id: 1, bookingId: 1, paymentReference: 'real-server-reference', provider: 'simulator', amount: '75000.00', receivedAmount: null, currency: 'VND', status: 'CHO', transactionId: null, refundReference: null, createdAt: '2026-11-01T12:00:00Z', updatedAt: '2026-11-01T12:00:00Z', simulationRequired: true, paymentUrl: null, expiresAt: '2026-11-01T12:07:00Z' };
  const api = createCinemaApi(createCinemaTransport({ baseUrl: 'http://api.test/api/v1', fetch: async (url, options) => { captured = { url, options }; return envelope(payment); } }));
  await api.startPayment(1, 'payment-one', { token: 'test-only' });
  assert.equal(captured.url, 'http://api.test/api/v1/bookings/1/payments');
  assert.equal(captured.options.body, undefined);
  assert.equal(captured.options.headers.get('Idempotency-Key'), 'payment-one');
});
test('HTML 404 retains HTTP status; malformed 200 is a schema error; POST never auto-retries', async () => {
  let calls = 0;
  const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => { calls += 1; return new Response('<html>Missing</html>', { status: 404 }); } });
  await assert.rejects(request('/bookings/holds', z.object({}), { method: 'POST', idempotencyKey: 'same-key' }), (error) => error instanceof CinemaApiError && error.status === 404 && error.kind === 'http' && error.message.includes('(404)') && error.message.includes('Không tìm thấy'));
  assert.equal(calls, 1);
  const malformed = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => envelope({ id: 'wrong' }) });
  await assert.rejects(malformed('/movie', z.object({ id: z.number() })), (error) => error instanceof CinemaApiError && error.kind === 'schema');
});
test('HTTP errors display Vietnamese while retaining diagnostic metadata without ownership assumptions', async () => {
  const backendMessage = 'The request conflicts with the current resource state.';
  for (const status of [400, 401, 403, 404, 409, 422, 429, 500, 502, 503]) {
    const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => new Response(JSON.stringify({ code: status, message: backendMessage, data: null }), { status, headers: { 'X-Correlation-Id': 'server-correlation', 'Retry-After': '3' } }) });
    await assert.rejects(request('/bookings/1', z.object({}), { token: 'test-only' }), (error) => {
      assert.ok(error instanceof CinemaApiError);
      assert.equal(error.status, status);
      assert.equal(error.kind, 'http');
      assert.equal(error.retryAfterMs, 3000);
      assert.equal(error.correlationId, 'server-correlation');
      assert.equal(error.backendMessage, backendMessage);
      assert.notEqual(error.message, backendMessage);
      assert.ok(error.message.includes(`(${status})`));
      if (status === 401) assert.match(error.message, /Phiên đăng nhập/);
      if (status === 409) assert.equal(/khách khác|người khác|ghế.*giữ/i.test(error.message), false);
      return true;
    });
  }
  const login = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => new Response('{"message":"Invalid email or password."}', { status: 401 }) });
  await assert.rejects(login('/cinema/auth/login', z.object({})), (error) => error instanceof CinemaApiError && /Email hoặc mật khẩu/.test(error.message));
});
test('Retry-After supports seconds and HTTP date without negative delays', async () => {
  assert.equal(parseRetryAfter('15'), 15000);
  assert.equal(parseRetryAfter('Sun, 01 Nov 2026 12:00:00 GMT', Date.parse('2026-11-01T11:59:50Z')), 10000);
  assert.equal(parseRetryAfter('invalid'), 0);
  const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => new Response('{}', { status: 429, headers: { 'Retry-After': '20' } }) });
  await assert.rejects(request('/movies', z.array(z.string())), (error) => error instanceof CinemaApiError && error.retryAfterMs === 20000 && error.status === 429);
});
test('unconfigured catalog is a permanent configuration state while other 503 errors stay transient', async () => {
  const unavailableMessage = 'Cinema booking/catalog storage is not configured. Account registration and login remain available.';
  for (const [message, expectedKind] of [[unavailableMessage, 'config'], ['Cinema database is temporarily unavailable.', 'http']]) {
    let calls = 0;
    const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => {
      calls += 1;
      return new Response(JSON.stringify({ code: 503, message, data: null }), { status: 503, headers: { 'X-Correlation-Id': 'catalog-correlation', 'Retry-After': '5' } });
    } });
    await assert.rejects(request('/movies', z.array(z.string())), (error) => {
      assert.ok(error instanceof CinemaApiError);
      assert.equal(error.kind, expectedKind);
      assert.equal(error.status, 503);
      assert.equal(error.backendMessage, message);
      assert.equal(error.correlationId, 'catalog-correlation');
      assert.equal(error.retryAfterMs, 5000);
      if (expectedKind === 'config') assert.match(error.message, /vẫn có thể đăng ký và đăng nhập/);
      else assert.match(error.message, /tạm thời/);
      return true;
    });
    assert.equal(calls, 1);
  }
});
test('a controlled registration duplicate gives an email message without changing generic booking conflicts', async () => {
  const message = 'An account with this email already exists.';
  const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => new Response(JSON.stringify({ code: 409, message, data: null }), { status: 409 }) });
  await assert.rejects(request('/cinema/auth/register', z.object({}), { method: 'POST', body: {} }), (error) => {
    assert.ok(error instanceof CinemaApiError);
    assert.equal(error.kind, 'http'); assert.equal(error.status, 409); assert.equal(error.backendMessage, message);
    assert.match(error.message, /Email này đã được đăng ký/);
    return true;
  });
  await assert.rejects(request('/bookings/holds', z.object({}), { method: 'POST', body: {} }), (error) => {
    assert.ok(error instanceof CinemaApiError);
    assert.match(error.message, /xung đột/);
    assert.doesNotMatch(error.message, /Email này/);
    return true;
  });
});
test('a failed connection displays the exact Vietnamese offline message without exposing internal details', async () => {
  const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async () => { throw new TypeError('connect ECONNREFUSED internal-host'); } });
  await assert.rejects(request('/movies', z.array(z.string())), (error) => {
    assert.ok(error instanceof CinemaApiError);
    assert.equal(error.kind, 'network');
    assert.equal(error.status, 0);
    assert.equal(error.message, 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
    assert.doesNotMatch(error.message, /ECONNREFUSED|internal-host/);
    return true;
  });
});
test('only the controlled proxy 503 is a network failure; normal server errors retain HTTP semantics', async () => {
  const proxyMessage = 'Cinema backend connection is unavailable.';
  for (const [status, message, header, expectedKind] of [
    [503, proxyMessage, 'upstream-unavailable', 'network'],
    [503, proxyMessage, undefined, 'http'],
    [503, 'Temporary server failure.', 'upstream-unavailable', 'http'],
    [500, proxyMessage, 'upstream-unavailable', 'http'],
    [500, 'Internal server error.', undefined, 'http'],
  ]) {
    const headers = { 'X-Correlation-Id': 'proxy-correlation' };
    if (header) headers['X-Cinema-Proxy-Error'] = header;
    let calls = 0;
    const request = createCinemaTransport({ baseUrl: '/__cinema_api/api/v1', fetch: async () => {
      calls += 1;
      return new Response(JSON.stringify({ code: status, message, data: null }), { status, headers });
    } });
    await assert.rejects(request('/cinema/auth/register', z.object({}), { method: 'POST', body: {} }), (error) => {
      assert.ok(error instanceof CinemaApiError);
      assert.equal(error.kind, expectedKind);
      assert.equal(error.status, status);
      assert.equal(error.correlationId, 'proxy-correlation');
      if (expectedKind === 'network') assert.equal(error.message, 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.');
      else assert.match(error.message, new RegExp(`\\(${status}\\)`));
      return true;
    });
    assert.equal(calls, 1);
  }
});
test('timeout and caller cancellation remain distinct and requests cancel independently', async () => {
  const waitingFetch = async (_url, options) => new Promise((_resolve, reject) => {
    if (options.signal.aborted) reject(new DOMException('Aborted', 'AbortError'));
    else options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  });
  const timeoutRequest = createCinemaTransport({ baseUrl: 'http://api.test', timeoutMs: 5, fetch: waitingFetch });
  await assert.rejects(timeoutRequest('/slow', z.string()), (error) => error instanceof CinemaApiError && error.kind === 'timeout');
  const controller = new AbortController();
  const request = createCinemaTransport({ baseUrl: 'http://api.test', fetch: async (url, options) => url.endsWith('/wait') ? waitingFetch(url, options) : envelope('ok') });
  const cancelled = request('/wait', z.string(), { signal: controller.signal });
  const independent = request('/ready', z.string());
  controller.abort();
  await assert.rejects(cancelled, (error) => error instanceof CinemaApiError && error.kind === 'aborted');
  assert.equal((await independent).data, 'ok');
});
