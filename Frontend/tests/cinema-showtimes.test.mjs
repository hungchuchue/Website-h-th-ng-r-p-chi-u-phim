import test from 'node:test';
import assert from 'node:assert/strict';
import { createVietnamShowtimeLoader } from '../src/lib/cinema-showtimes.ts';
import { CinemaApiError } from '../src/lib/cinema-transport.ts';

const input = { movieId: 1, cinemaId: 2, date: '2026-11-01' };
const show = (id, startsAt = '2026-11-01T12:00:00Z') => ({ id, movieId: 1, roomId: 3, cinemaId: 2, startsAt, endsAt: '2026-11-01T14:00:00Z', basePrice: '75000.00', currency: 'VND', status: 'MO_BAN' });
const page = (query, data, total = data.length) => ({ code: 200, message: 'Success.', data, pagination: { page: query.page, limit: query.limit, total } });

test('Vietnam local day fetches both UTC dates and filters exact boundaries', async () => {
  const calls = [];
  const loader = createVietnamShowtimeLoader(async (query) => {
    calls.push(query);
    return page(query, query.date === '2026-10-31'
      ? [show(1, '2026-10-31T16:59:59Z'), show(2, '2026-10-31T17:00:00Z')]
      : [show(3, '2026-11-01T16:59:59Z'), show(4, '2026-11-01T17:00:00Z')]);
  });
  const result = await loader(input);
  assert.deepEqual(calls.map((query) => query.date), ['2026-10-31', '2026-11-01']);
  assert.ok(calls.every((query) => query.movieId === 1 && query.cinemaId === 2 && query.limit === 100));
  assert.deepEqual(result.items.map((item) => item.id), [2, 3]);
  assert.equal(result.hasMore, false);
});
test('duplicate IDs across pages/dates are merged and showtimes sorted', async () => {
  const loader = createVietnamShowtimeLoader(async (query) => page(query, query.date === '2026-10-31'
    ? [show(3, '2026-11-01T12:00:00Z'), show(2, '2026-11-01T11:00:00Z')]
    : [show(3, '2026-11-01T12:00:00Z'), show(1, '2026-11-01T11:00:00Z')]));
  assert.deepEqual((await loader(input)).items.map((item) => item.id), [1, 2, 3]);
});
test('each UTC day is capped at ten pages with explicit continuation cursors', async () => {
  const calls = [];
  const loader = createVietnamShowtimeLoader(async (query) => { calls.push(query); return page(query, [show(query.page + (query.date === '2026-10-31' ? 1000 : 0))], 1100); });
  const result = await loader(input);
  assert.equal(calls.length, 20);
  assert.deepEqual(result.cursors, [{ date: '2026-10-31', page: 11 }, { date: '2026-11-01', page: 11 }]);
  assert.equal(result.hasMore, true);
  const continued = await loader({ ...input, cursors: result.cursors });
  assert.deepEqual(calls.slice(20).map((query) => query.page), [11, 11]);
  assert.equal(continued.hasMore, false);
  assert.deepEqual(continued.cursors, []);
});
test('changing totals cannot create an infinite pagination loop', async () => {
  let calls = 0;
  const growing = createVietnamShowtimeLoader(async (query) => { calls += 1; return page(query, [show(query.page)], query.page * 100 + 1); });
  assert.equal((await growing(input)).hasMore, true);
  assert.equal(calls, 20);
  const shrinking = createVietnamShowtimeLoader(async (query) => page(query, [show(query.page)], query.page === 1 ? 500 : 1));
  assert.equal((await shrinking(input)).hasMore, false);
});
test('empty pages end a moving result set even when stale total remains larger', async () => {
  let calls = 0;
  const loader = createVietnamShowtimeLoader(async (query) => { calls += 1; return page(query, [], 5000); });
  assert.equal((await loader(input)).hasMore, false);
  assert.equal(calls, 2);
});
test('missing, mismatched or invalid pagination is never accepted as a complete list', async () => {
  for (const pagination of [undefined, { page: 9, limit: 100, total: 200 }, { page: 1, limit: 20, total: 200 }]) {
    const loader = createVietnamShowtimeLoader(async () => ({ code: 200, message: 'Success.', data: [show(1)], pagination }));
    await assert.rejects(loader(input), (error) => error instanceof CinemaApiError && error.kind === 'schema');
  }
});
test('abort before or after a page prevents further requests and stale result delivery', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const loader = createVietnamShowtimeLoader(async (query) => { calls += 1; return page(query, []); });
  await assert.rejects(loader(input, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 0);
  const late = new AbortController();
  const lateLoader = createVietnamShowtimeLoader(async (query) => { calls += 1; late.abort(); return page(query, [show(1)]); });
  await assert.rejects(lateLoader(input, { signal: late.signal }), { name: 'AbortError' });
  assert.equal(calls, 1);
});
test('continuation cursors cannot escape the chosen local date or exceed API bounds', async () => {
  const loader = createVietnamShowtimeLoader(async (query) => page(query, []));
  for (const cursors of [[{ date: '2026-11-02', page: 1 }], [{ date: '2026-11-01', page: 100001 }], [{ date: '2026-11-01', page: 1 }, { date: '2026-11-01', page: 1 }]]) {
    await assert.rejects(loader({ ...input, cursors }), CinemaApiError);
  }
});
