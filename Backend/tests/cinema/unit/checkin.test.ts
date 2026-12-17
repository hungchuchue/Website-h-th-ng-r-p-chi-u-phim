import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTicketLookup, createCinemaCheckinService } from '../../../src/services/cinema.checkin.service';
import { AppError } from '../../../src/utils/logger';
test('ticket lookup accepts exactly one real-format credential, rejects unrelated QR/PII/JWT', () => {
    assert.deepEqual(parseTicketLookup({ qrToken:'a'.repeat(64) }), { qrToken:'a'.repeat(64) });
    assert.deepEqual(parseTicketLookup({ ticketCode:'VE-'+'b'.repeat(32) }), { ticketCode:'VE-'+'b'.repeat(32) });
    for (const body of [{}, {qrToken:'https://bank.example'}, {qrToken:'JWT'}, {qrToken:'a'.repeat(64),ticketCode:'VE-'+'b'.repeat(32)}, {qrToken:'a'.repeat(64),admin:true}]) assert.throws(()=>parseTicketLookup(body));
});
test('CUSTOMER denied before repository access', async () => {
    let called=false;
    const service=createCinemaCheckinService({check:async()=>{ called=true; throw new Error('must not reach repository'); }});
    await assert.rejects(service.check({qrToken:'a'.repeat(64)}, {id:1,role:'CUSTOMER'},true), (e:unknown)=>e instanceof AppError && e.statusCode===403);
    assert.equal(called,false);
});
