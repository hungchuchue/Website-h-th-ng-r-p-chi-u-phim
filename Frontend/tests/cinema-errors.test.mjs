import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createCinemaTransport, CinemaApiError } from '../src/lib/cinema-transport.ts';

for (const status of [401,403,409,429,503]) {
  test(`HTTP ${status} remains a typed error without fabricated success or automatic POST retry`, async () => {
    let calls = 0;
    const request = createCinemaTransport({ baseUrl:'https://example.invalid/api/v1', fetch: async () => {
      calls += 1;
      return new Response(JSON.stringify({code:status,message:'Backend rejected this request',data:null}), {status,headers:{'Content-Type':'application/json','X-Correlation-Id':'test-correlation','Retry-After':'5'}});
    }});
    await assert.rejects(request('/bookings/holds',z.object({bookingId:z.number()}),{method:'POST',body:{showtimeId:1,seatIds:[2]},idempotencyKey:'same-test-key'}), (error) => {
      assert.ok(error instanceof CinemaApiError); assert.equal(error.status,status); assert.equal(error.kind,'http');
      assert.equal(error.retryAfterMs,5000); assert.equal(error.correlationId,'test-correlation'); return true;
    });
    assert.equal(calls,1);
  });
}
test('a lost network response remains unknown and does not auto-resubmit a hold',async()=>{
  let calls=0;
  const request=createCinemaTransport({baseUrl:'https://example.invalid/api/v1',fetch:async()=>{calls++;throw new TypeError('Network lost');}});
  await assert.rejects(request('/bookings/holds',z.object({bookingId:z.number()}),{method:'POST',body:{},idempotencyKey:'same-test-key'}),(error)=>error instanceof CinemaApiError&&error.kind==='network');
  assert.equal(calls,1);
});
