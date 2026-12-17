import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { VNPayGateway } from '../../../src/lib/cinema.vnpay';
import type { PaymentRow } from '../../../src/types/cinema.payment.types';

const env = {
    VNPAY_TMN_CODE: 'TEST0001', VNPAY_HASH_SECRET: 'fixture-for-local-gateway-tests',
    VNPAY_RETURN_URL: 'https://shop.example.test/api/v1/payments/vnpay/return',
    VNPAY_IPN_URL: 'https://shop.example.test/api/v1/payments/vnpay/ipn',
};
const reference = '01234567-89ab-4cde-a123-0123456789ab';
const payment: PaymentRow = {
    id: 4, id_don_hang: 27, ma_yeu_cau: reference, provider: 'vnpay', so_tien: '75000.00',
    so_tien_gateway: null, don_vi_tien: 'VND', trang_thai: 'CHO', ma_giao_dich_cong: null,
    ma_hoan_tien: null, thoi_gian_tao: new Date('2099-01-31T18:02:03.000Z'), thoi_gian_cap_nhat: null,
};
const context = { expiresAt: new Date('2099-01-31T18:12:03.000Z'), ipAddress: '::ffff:127.0.0.1' };
const sign = (data: string) => createHmac('sha512', env.VNPAY_HASH_SECRET).update(data).digest('hex');
function notice(code: string, state: string, extra: Record<string,string> = {}) {
    const query = new URLSearchParams({
        vnp_TmnCode: env.VNPAY_TMN_CODE, vnp_TxnRef: reference.replaceAll('-', ''), vnp_Amount: '7500000',
        vnp_TransactionNo: '1234', vnp_ResponseCode: code, vnp_TransactionStatus: state, ...extra,
    });
    query.sort(); return { ...Object.fromEntries(query), vnp_SecureHash: sign(query.toString()) };
}

test('PAY canonical data, VND, compact reference and GMT+7 are independent of host timezone', () => {
    const url = VNPayGateway.fromEnvironment({ ...env, VNPAY_BANK_CODE: '' }).createPayment(payment,context).paymentUrl;
    const canonical = 'vnp_Amount=7500000&vnp_Command=pay&vnp_CreateDate=20990201010203&vnp_CurrCode=VND' +
        '&vnp_ExpireDate=20990201011203&vnp_IpAddr=127.0.0.1&vnp_Locale=vn&vnp_OrderInfo=Thanh+toan+ve+27' +
        '&vnp_OrderType=other&vnp_ReturnUrl=https%3A%2F%2Fshop.example.test%2Fapi%2Fv1%2Fpayments%2Fvnpay%2Freturn' +
        '&vnp_TmnCode=TEST0001&vnp_TxnRef=0123456789ab4cdea1230123456789ab&vnp_Version=2.1.0';
    assert.equal(url, 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?' + canonical + '&vnp_SecureHash=' + sign(canonical));
});
test('checkout defaults to the domestic bank selector', () => {
    const checkout = VNPayGateway.fromEnvironment(env).createPayment(payment, context);
    assert.equal(new URL(checkout.paymentUrl!).searchParams.get('vnp_BankCode'), 'VNBANK');
});
test('requires merchant settings and HTTPS callbacks, and can request the official QR method', () => {
    for (const fields of [{VNPAY_HASH_SECRET:''},{VNPAY_TMN_CODE:'bad'},{VNPAY_IPN_URL:'http://localhost/ipn'}, {VNPAY_PAYMENT_URL:'https://example.test/pay'}])
        assert.throws(() => VNPayGateway.fromEnvironment({...env,...fields}));
    const gateway = VNPayGateway.fromEnvironment({...env,VNPAY_BANK_CODE:'VNPAYQR'});
    assert.equal(new URL(gateway.createPayment(payment,context).paymentUrl!).searchParams.get('vnp_BankCode'),'VNPAYQR');
    assert.equal(gateway.createPayment({...payment,trang_thai:'THANH_CONG'},context).paymentUrl,null);
    assert.equal(gateway.createPayment(payment,{...context,expiresAt:new Date(0)}).paymentUrl,null);
});
test('verifies both result codes and treats suspicious and unresolved outcomes as pending', () => {
    const gateway = VNPayGateway.fromEnvironment(env);
    assert.deepEqual(gateway.verifyNotification(notice('00','00')), {
        paymentReference:reference, transactionId:'1234', amount:'75000.00',status:'SUCCESS',
        evidence: { source:'IPN', reference:reference.replaceAll('-',''), transactionId:'1234', amount:'75000.00', bank:null,
            paidAt:null, responseCode:'00', gatewayStatus:'00' },
    });
    assert.equal(gateway.verifyNotification(notice('24','02')).status,'FAILED');
    for (const [response,state] of [['00','02'],['07','02'],['00','04'],['99','01']] as const)
        assert.equal(gateway.verifyNotification(notice(response,state)).status,'UNKNOWN');
    assert.throws(() => gateway.verifyNotification({...notice('00','00'),vnp_Amount:'2'}));
    assert.throws(() => gateway.verifyNotification({...notice('00','00'),vnp_TxnRef:['a','b']}));
    assert.throws(() => gateway.verifyNotification(notice('00','00',{vnp_TransactionNo:'0'})));
    assert.throws(() => gateway.verifyNotification(notice('00','00',{vnp_TmnCode:'OTHER001'})));
});
test('QueryDr verifies the request and signed refund identity, rejects tampered responses', async (t) => {
    const gateway = VNPayGateway.fromEnvironment(env);
    let tamper = false;
    t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
        const req = JSON.parse(String(init.body));
        assert.equal(req.vnp_Command,'querydr');
        assert.equal(req.vnp_TransactionDate,'20990201010203');
        assert.equal(req.vnp_SecureHash,sign([req.vnp_RequestId,'2.1.0','querydr','TEST0001',req.vnp_TxnRef,
            req.vnp_TransactionDate,req.vnp_CreateDate,'127.0.0.1',req.vnp_OrderInfo].join('|')));
        const data = { vnp_ResponseId:'response',vnp_Command:'querydr',vnp_ResponseCode:'00',vnp_Message:'OK',
            vnp_TmnCode:'TEST0001',vnp_TxnRef:req.vnp_TxnRef,vnp_Amount:'7500000',vnp_BankCode:'NCB',
            vnp_PayDate:'20990201010500',vnp_TransactionNo:'40001',vnp_TransactionType:'02',
            vnp_TransactionStatus:'00',vnp_OrderInfo:'Refund',vnp_PromotionCode:'',vnp_PromotionAmount:'' };
        return Response.json({...data, vnp_SecureHash:sign(Object.values(data).join('|')), vnp_Amount:tamper?'100':data.vnp_Amount});
    });
    assert.deepEqual(await gateway.queryPayment(payment,'127.0.0.1'),{status:'00',transactionType:'02',transactionId:'40001',
        evidence:{source:'QUERYDR',reference:reference.replaceAll('-',''),amount:'75000.00',transactionId:'40001',bank:'NCB',
            paidAt:'2099-01-31T18:05:00.000Z',responseCode:'00',gatewayStatus:'00',transactionType:'02'} });
    tamper = true;
    await assert.rejects(gateway.queryPayment(payment,'127.0.0.1'),/signature/);
});

test('Sandbox QueryDr permits absent optional fields, and requires signed payment details', async t => {
    const gateway = VNPayGateway.fromEnvironment({ ...env, VNPAY_IPN_URL: '' });
    const slots = ['ResponseId','Command','ResponseCode','Message','TmnCode','TxnRef','Amount','BankCode','PayDate',
        'TransactionNo','TransactionType','TransactionStatus','OrderInfo','PromotionCode','PromotionAmount'];
    const data: Record<string, string> = { ResponseId:'response', ResponseCode:'00', Message:'OK', TmnCode:'TEST0001',
        TxnRef:reference.replaceAll('-',''), Amount:'7500000', BankCode:'NCB', TransactionNo:'123456',
        TransactionType:'01', TransactionStatus:'00', OrderInfo:'Test' };
    t.mock.method(globalThis, 'fetch', async () => Response.json({
        ...Object.fromEntries(Object.entries(data).map(([key,value]) => ['vnp_' + key,value])),
        vnp_SecureHash:sign(slots.map(key => data[key] ?? '').join('|')),
    }));
    assert.equal((await gateway.queryPayment(payment,'127.0.0.1')).evidence.paidAt,null);
    for (const [key,value] of Object.entries({ Command:'refund', BankCode:'', Amount:'75', TransactionNo:'0',
        PayDate:'20260231010101', TmnCode:'OTHER001', TxnRef:'unknown' })) {
        const previous = data[key];
        data[key] = value;
        await assert.rejects(gateway.queryPayment(payment,'127.0.0.1'));
        if (previous === undefined) delete data[key]; else data[key] = previous;
    }
    data.ResponseCode = '94';
    await assert.rejects(gateway.queryPayment(payment,'127.0.0.1'), { errorCode:'VNPAY_QUERY_DUPLICATE' });
});
