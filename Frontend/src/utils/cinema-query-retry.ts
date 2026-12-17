import { CinemaApiError } from '../lib/cinema-transport.ts';
import { retryDelay } from './cinema-booking.ts';

const maximumConsecutiveFailures = 3;

/** Lives for one query key/manual refresh; tab visibility never resets this policy. */
export function createCinemaQueryRetryPolicy(intervalMs: number, now: () => number = Date.now) {
  let failures = 0;
  let nextAttemptAt = 0;
  let stopped = false;
  return {
    delayBeforeAttempt(): number | null {
      return stopped ? null : Math.max(0, nextAttemptAt - now());
    },
    succeeded(): number | null {
      failures = 0;
      nextAttemptAt = now() + intervalMs;
      return intervalMs > 0 ? intervalMs : null;
    },
    failed(error: Error): number | null {
      failures += 1;
      const permanent = error instanceof CinemaApiError && (
        [400, 401, 403, 404, 422].includes(error.status) || ['schema', 'config'].includes(error.kind)
      );
      if (permanent || failures >= maximumConsecutiveFailures) {
        stopped = true;
        return null;
      }
      const wait = retryDelay(intervalMs || 3000, failures, error instanceof CinemaApiError ? error.retryAfterMs : 0);
      nextAttemptAt = now() + wait;
      return wait;
    },
  };
}
