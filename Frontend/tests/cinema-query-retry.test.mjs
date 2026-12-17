import test from 'node:test';
import assert from 'node:assert/strict';
import { CinemaApiError } from '../src/lib/cinema-transport.ts';
import { createCinemaQueryRetryPolicy } from '../src/utils/cinema-query-retry.ts';

test('offline queries stop after three consecutive failures and visibility cannot reset the limit', () => {
  let time = 1000;
  const policy = createCinemaQueryRetryPolicy(0, () => time);
  const offline = new CinemaApiError('offline', { kind: 'network' });
  assert.equal(policy.delayBeforeAttempt(), 0);
  assert.equal(policy.failed(offline), 3000);
  assert.equal(policy.delayBeforeAttempt(), 3000);
  time += 3000;
  assert.equal(policy.delayBeforeAttempt(), 0);
  assert.equal(policy.failed(offline), 6000);
  time += 6000;
  assert.equal(policy.delayBeforeAttempt(), 0);
  assert.equal(policy.failed(offline), null);
  // Repeated visibility checks, even much later, never restart a stopped query.
  for (let i = 0; i < 10; i += 1) {
    time += 60000;
    assert.equal(policy.delayBeforeAttempt(), null);
  }
  // Explicit refresh creates a fresh policy, matching a new hook effect revision.
  assert.equal(createCinemaQueryRetryPolicy(0, () => time).delayBeforeAttempt(), 0);
});

test('visibility resumes respect Retry-After and a successful poll resets consecutive failures', () => {
  let time = 5000;
  const policy = createCinemaQueryRetryPolicy(2000, () => time);
  const busy = new CinemaApiError('busy', { kind: 'http', status: 429, retryAfterMs: 20000 });
  assert.equal(policy.failed(busy), 20000);
  time += 5000;
  assert.equal(policy.delayBeforeAttempt(), 15000);
  time += 15000;
  assert.equal(policy.delayBeforeAttempt(), 0);
  assert.equal(policy.succeeded(), 2000);
  assert.equal(policy.delayBeforeAttempt(), 2000);
  time += 2000;
  assert.equal(policy.delayBeforeAttempt(), 0);
  const temporary = new CinemaApiError('temporary', { kind: 'http', status: 503 });
  assert.equal(policy.failed(temporary), 2000);
  time += 2000;
  assert.equal(policy.failed(temporary), 4000);
  time += 4000;
  assert.equal(policy.succeeded(), 2000);
  time += 2000;
  assert.equal(policy.failed(temporary), 2000);
});

test('configuration, schema and access errors stop immediately; successful nonpolling reads stay nonpolling', () => {
  for (const details of [{ kind: 'config', status: 503 }, { kind: 'schema' }, { kind: 'http', status: 401 }, { kind: 'http', status: 403 }, { kind: 'http', status: 404 }]) {
    const policy = createCinemaQueryRetryPolicy(3000, () => 1000);
    assert.equal(policy.failed(new CinemaApiError('controlled', details)), null);
    assert.equal(policy.delayBeforeAttempt(), null);
  }
  assert.equal(createCinemaQueryRetryPolicy(0).succeeded(), null);
});
