import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { CinemaInput } from '../types/cinema.input.types';
import type { CheckoutContext, PaymentCallback, PaymentGateway, PaymentRow, ProviderQueryResult, RefundResult, VerifiedProviderPayment } from '../types/cinema.payment.types';
import { moneyMinorUnits } from '../utils/cinema.money';
import { AppError } from '../utils/logger';

const sandbox = 'https://sandbox.vnpayment.vn';
const payUrl = sandbox + '/paymentv2/vpcpay.html';
type Fields = Record<string, string>;

function invalid(): never {
    throw new AppError(400, 'INVALID_VNPAY_NOTIFICATION', 'Invalid VNPAY notification.');
}

function gmt7(date: Date): string {
    return new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 19).replace(/\D/g, '');
}

function paymentDate(value?: string): string | null {
    if (!value) return null;
    const parts = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(value);
    if (!parts) return invalid();
    const [, y, m, d, hour, minute, second] = parts;
    const date = new Date(`${y}-${m}-${d}T${hour}:${minute}:${second}+07:00`);
    if (!Number.isFinite(date.getTime()) || gmt7(date) !== value) return invalid();
    return date.toISOString();
}

function canonical(fields: Fields): string {
    const params = new URLSearchParams(fields);
    params.sort();
    return params.toString();
}

function fieldsOf(input: unknown): Fields {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
    const fields: Fields = {};
    for (const [key, value] of Object.entries(input)) {
        if (!key.startsWith('vnp_') || typeof value !== 'string') return invalid();
        fields[key] = value;
    }
    return fields;
}

export class VNPayGateway implements PaymentGateway {
    readonly name = 'vnpay';

    private constructor(private readonly terminal: string, private readonly secret: string,
        private readonly returnUrl: string, private readonly bank: string, private readonly queryIp?: string) {}

    static fromEnvironment(env = process.env): VNPayGateway {
        const terminal = env.VNPAY_TMN_CODE;
        const secret = env.VNPAY_HASH_SECRET;
        const bank = env.VNPAY_BANK_CODE ?? 'VNBANK';
        const callback = (value: string | undefined, path: string) => {
            if (!value || !URL.canParse(value)) return false;
            const url = new URL(value);
            return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
                url.pathname.endsWith('/payments/vnpay/' + path);
        };
        const invalidSettings = [
            !/^[a-zA-Z0-9]{8}$/.test(terminal ?? '') && 'VNPAY_TMN_CODE',
            !secret?.trim() && 'VNPAY_HASH_SECRET',
            !callback(env.VNPAY_RETURN_URL, 'return') && 'VNPAY_RETURN_URL',
            (env.NODE_ENV === 'production' || env.VNPAY_IPN_URL) && !callback(env.VNPAY_IPN_URL, 'ipn') && 'VNPAY_IPN_URL',
            (env.VNPAY_PAYMENT_URL || payUrl) !== payUrl && 'VNPAY_PAYMENT_URL',
            env.VNPAY_QUERY_IP && !isIP(env.VNPAY_QUERY_IP) && 'VNPAY_QUERY_IP',
            !['', 'VNPAYQR', 'VNBANK', 'NCB'].includes(bank) && 'VNPAY_BANK_CODE',
        ].filter(Boolean);
        if (invalidSettings.length)
            throw new AppError(503, 'VNPAY_CONFIG', 'Missing or invalid VNPAY settings: ' + invalidSettings.join(', '));
        return new VNPayGateway(terminal!, secret!, env.VNPAY_RETURN_URL!, bank, env.VNPAY_QUERY_IP);
    }

    private sign(data: string): string {
        return createHmac('sha512', this.secret).update(data, 'utf8').digest('hex');
    }

    private verify(data: string, hash?: string): void {
        if (!hash || !/^[0-9a-f]{128}$/i.test(hash) ||
            !timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(this.sign(data), 'hex')))
            throw new AppError(401, 'VNPAY_SIGNATURE', 'Invalid VNPAY signature.');
    }

    createPayment(payment: PaymentRow, context?: CheckoutContext) {
        const reference = payment.ma_yeu_cau.replace(/-/g, '');
        const intent = { provider: this.name, paymentReference: payment.ma_yeu_cau, simulationRequired: false };
        if (payment.trang_thai !== 'CHO' || !context?.expiresAt || context.expiresAt.getTime() <= Date.now())
            return { ...intent, paymentUrl: null };
        if (payment.checkoutUrl) {
            if (!payment.checkoutUrl.startsWith(payUrl + '?'))
                throw new AppError(500, 'VNPAY_CHECKOUT_URL', 'Invalid stored checkout URL.');
            return { ...intent, paymentUrl: payment.checkoutUrl };
        }
        const amount = moneyMinorUnits(payment.so_tien).toString();
        const ip = context.ipAddress.replace(/^::ffff:/, '');
        if (!/^[a-f0-9]{32}$/i.test(reference) || !/^[1-9]\d{0,11}$/.test(amount) || !isIP(ip))
            throw new AppError(422, 'VNPAY_PAYMENT_PARAMETERS', 'Payment amount, reference or client IP is invalid.');
        const fields: Fields = {
            vnp_Version: '2.1.0', vnp_Command: 'pay', vnp_TmnCode: this.terminal,
            vnp_TxnRef: reference, vnp_Amount: amount, vnp_CurrCode: 'VND', vnp_Locale: 'vn',
            vnp_OrderInfo: 'Thanh toan ve ' + payment.id_don_hang, vnp_OrderType: 'other',
            vnp_CreateDate: gmt7(payment.thoi_gian_tao), vnp_ExpireDate: gmt7(context.expiresAt),
            vnp_ReturnUrl: this.returnUrl, vnp_IpAddr: ip,
        };
        if (this.bank) fields.vnp_BankCode = this.bank;
        const query = canonical(fields);
        return { ...intent, paymentUrl: payUrl + '?' + query + '&vnp_SecureHash=' + this.sign(query) };
    }

    verifyNotification(input: CinemaInput): VerifiedProviderPayment {
        const fields = fieldsOf(input);
        const { vnp_SecureHash, vnp_SecureHashType, ...signed } = fields;
        this.verify(canonical(signed), vnp_SecureHash);
        const { vnp_TxnRef: ref, vnp_Amount: amount, vnp_TransactionNo: tx,
            vnp_ResponseCode: code, vnp_TransactionStatus: state } = signed;
        if (signed.vnp_TmnCode !== this.terminal || !ref || !/^[0-9a-f]{32}$/i.test(ref) ||
            !amount || !/^\d{1,12}$/.test(amount) || !tx || !/^\d{1,15}$/.test(tx) ||
            !code || !/^\d{2}$/.test(code) || !state || !/^\d{2}$/.test(state)) return invalid();
        const success = code === '00' && state === '00';
        if (success && /^0+$/.test(tx)) return invalid();
        const units = BigInt(amount);
        const vnd = String(units / 100n) + '.' + String(units % 100n).padStart(2, '0');
        return {
            paymentReference: ref.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5').toLowerCase(),
            transactionId: tx, amount: vnd,
            evidence: { source: 'IPN', reference: ref, transactionId: tx, amount: vnd, bank: signed.vnp_BankCode || null,
                paidAt: paymentDate(signed.vnp_PayDate), responseCode: code, gatewayStatus: state },
            status: success ? 'SUCCESS' : state === '02' && ['09','10','11','12','13','24','51','65','75','79'].includes(code) ? 'FAILED' : 'UNKNOWN',
        };
    }

    async queryPayment(payment: PaymentRow, ip: string): Promise<ProviderQueryResult> {
        const ref = payment.ma_yeu_cau.replace(/-/g, '');
        const data = {
            vnp_RequestId: randomUUID().replaceAll('-', ''), vnp_Version: '2.1.0', vnp_Command: 'querydr',
            vnp_TmnCode: this.terminal, vnp_TxnRef: ref, vnp_TransactionDate: gmt7(payment.thoi_gian_tao),
            vnp_CreateDate: gmt7(new Date()), vnp_IpAddr: this.queryIp || ip.replace(/^::ffff:/, ''), vnp_OrderInfo: 'Tra cuu ve ' + payment.id_don_hang,
        };
        let body: unknown;
        try {
            const response = await fetch(sandbox + '/merchant_webapi/api/transaction', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
                body: JSON.stringify({ ...data, vnp_SecureHash: this.sign(Object.values(data).join('|')) }),
            });
            if (!response.ok) throw new Error('QueryDr unavailable');
            body = await response.json();
        } catch {
            throw new AppError(503, 'VNPAY_QUERY_FAILED', 'VNPAY query unavailable.');
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid();
        const result: Fields = {};
        for (const [k, v] of Object.entries(body)) {
            if (v == null) continue;
            if (typeof v !== 'string' && !(typeof v === 'number' && Number.isSafeInteger(v))) return invalid();
            result[k] = String(v);
        }
        const keys = ['ResponseId','Command','ResponseCode','Message','TmnCode','TxnRef','Amount','BankCode',
            'PayDate','TransactionNo','TransactionType','TransactionStatus','OrderInfo','PromotionCode','PromotionAmount'];
        this.verify(keys.map(key => result['vnp_' + key] ?? '').join('|'), result.vnp_SecureHash);
        if (result.vnp_ResponseCode === '94')
            throw new AppError(429, 'VNPAY_QUERY_DUPLICATE', 'VNPAY query cooldown is active.');
        if (!result.vnp_ResponseId || !result.vnp_Message || !result.vnp_OrderInfo ||
            (result.vnp_Command !== undefined && result.vnp_Command !== '' && result.vnp_Command !== 'querydr') || result.vnp_TmnCode !== this.terminal || result.vnp_TxnRef !== ref ||
            result.vnp_ResponseCode !== '00' || !result.vnp_BankCode || result.vnp_Amount !== moneyMinorUnits(payment.so_tien).toString() ||
            (!result.vnp_TransactionNo || !/^\d{1,15}$/.test(result.vnp_TransactionNo)) ||
            (!result.vnp_TransactionType || !['01','02','03'].includes(result.vnp_TransactionType)) ||
            (result.vnp_TransactionType === '01' && payment.ma_giao_dich_cong && result.vnp_TransactionNo !== payment.ma_giao_dich_cong) ||
            !result.vnp_TransactionStatus || !/^\d{2}$/.test(result.vnp_TransactionStatus)) return invalid();
        if (result.vnp_TransactionStatus === '00' && /^0+$/.test(result.vnp_TransactionNo)) return invalid();
        return { status: result.vnp_TransactionStatus, transactionType: result.vnp_TransactionType, transactionId: result.vnp_TransactionNo,
            evidence: { source: 'QUERYDR', reference: ref, amount: payment.so_tien, transactionId: result.vnp_TransactionNo,
                bank: result.vnp_BankCode, paidAt: paymentDate(result.vnp_PayDate), responseCode: result.vnp_ResponseCode,
                gatewayStatus: result.vnp_TransactionStatus, transactionType: result.vnp_TransactionType } };
    }

    verifyCallback(): PaymentCallback {
        throw new AppError(404, 'VNPAY_IPN_REQUIRED', 'Use the registered VNPAY IPN endpoint.');
    }
    async refund(): Promise<RefundResult> {
        throw new AppError(409, 'VNPAY_RECONCILIATION', 'Merchant reconciliation is required.');
    }
}
