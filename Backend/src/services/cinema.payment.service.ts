import {
    cinemaBookingRepository,
    type BookingRepository,
} from '../repositories/cinema.persistence';
import type { StartPaymentDto, PaymentCallbackDto } from '../types/cinema.service.types';
import type { PaymentDto, PaymentRow, VnpayEvidence } from '../types/cinema.payment.types';
import type { CinemaInput } from '../types/cinema.input.types';
import { AppError } from '../utils/logger';
import type { CinemaIdentity, PaymentGateway } from '../types/cinema.types';
import {
    createCinemaBookingService,
    paymentDto,
    type BookingService,
} from './cinema.booking.service';
import { found } from './cinema.catalog.service';
import { paymentGateway } from '../lib/cinema.simulator';
import { compareCinemaMoney } from '../utils/cinema.money';
import * as v from '../utils/cinema.validation';

const ipnError = { RspCode: '99', Message: 'Unknown error' } as const;

export interface PaymentService {
    readonly repo: BookingRepository;
    readonly bookings: BookingService;
    readonly gateway: () => PaymentGateway;
    readonly issueSoon: (key: string) => Promise<void>;
    start(
        id: number,
        identity: CinemaIdentity,
        body: CinemaInput,
        key: CinemaInput,
        ipAddress?: string,
    ): Promise<StartPaymentDto>;
    verify(id: number, identity: CinemaIdentity, serverIp: string): Promise<PaymentCallbackDto>;
    notification(query: CinemaInput, settle: boolean): Promise<{ RspCode: string; Message: string }>;
    reconcile(id: number, identity: CinemaIdentity, ip: string, review?: CinemaInput): Promise<PaymentCallbackDto>;
    status(id: number, identity: CinemaIdentity, ipAddress?: string): Promise<PaymentDto[]>;
    webhook(
        provider: string,
        body: CinemaInput,
        signature: string | undefined,
    ): Promise<PaymentCallbackDto>;
}

export function createCinemaPaymentService(
    repo: BookingRepository = cinemaBookingRepository,
    bookings: BookingService = createCinemaBookingService(repo),
    gateway: () => PaymentGateway = paymentGateway,
    issueSoon: (key: string) => Promise<void> = async () => {},
): PaymentService {
    const gatewayFactory = gateway;
    async function settleVerified(payment: PaymentRow, success: boolean, evidence: VnpayEvidence) {
        const detail = JSON.stringify(evidence);
        const [result] = await repo.paymentResult(payment.ma_yeu_cau, success, evidence.transactionId,
            evidence.amount, 'vnpay', detail).catch(async error => {
            if (!(error instanceof AppError) || error.errorCode !== 'CINEMA_CONFLICT') throw error;
            await repo.unknownPayment(payment.id_don_hang, JSON.stringify({ ...evidence, discrepancy: 'SETTLEMENT_CONFLICT' }));
            return [{ trang_thai: payment.trang_thai, conflictingReceipt: true, alreadyProcessed: false }];
        });
        if (!result) throw new Error('Missing settlement result');
        if (!result.conflictingReceipt && !result.alreadyProcessed && result.trang_thai === 'THANH_CONG')
            void issueSoon('ISSUE:' + payment.id_don_hang).catch(() => console.error('[Cinema] Ticket issuance deferred to outbox.'));
        return result;
    }
    const service: PaymentService = {
        repo,
        bookings,
        gateway,
        issueSoon,

        async start(
            id: number,
            identity: CinemaIdentity,
            body: CinemaInput,
            key: CinemaInput,
            ipAddress = '127.0.0.1',
        ): Promise<StartPaymentDto> {
            if (identity.role !== 'CUSTOMER') throw new AppError(403, 'FORBIDDEN', 'Customer access is required.');
            const d = v.object(body ?? {}, ['provider']);
            const gateway = gatewayFactory();
            if (d.provider !== undefined && d.provider !== gateway.name)
                throw new AppError(400, 'UNSUPPORTED_PROVIDER', 'Unsupported payment provider.');
            const booking = await bookings.requireBooking(id, identity);
            const context = { expiresAt: booking.trang_thai === 'CHO_THANH_TOAN' ? booking.het_han_luc : null, ipAddress };
            const p = await repo.startPayment(id, identity.id, v.idempotencyKey(key), gateway.name,
                gateway.name === 'vnpay' ? payment => gateway.createPayment(payment, context).paymentUrl : undefined);
            return {
                ...paymentDto(p),
                ...gateway.createPayment(p, context),
                expiresAt: booking.het_han_luc,
            };
        },

        async status(id: number, identity: CinemaIdentity, ipAddress = '127.0.0.1'): Promise<PaymentDto[]> {
            const booking = await bookings.requireBooking(id, identity);
            return (await repo.payments(id)).map(p => {
                const dto = paymentDto(p);
                if (p.provider === 'vnpay' && p.trang_thai === 'CHO' && booking.trang_thai === 'CHO_THANH_TOAN') {
                    const provider = gatewayFactory();
                    if (provider.name === p.provider) return { ...dto, ...provider.createPayment(p, { expiresAt: booking.het_han_luc, ipAddress }) };
                }
                return dto;
            });
        },

        async verify(id, identity, serverIp) {
            if (identity.role !== 'CUSTOMER') throw new AppError(403, 'FORBIDDEN', 'Customer access is required.');
            await bookings.requireBooking(id, identity);
            const payment = found((await repo.payments(id)).find(p => p.provider === 'vnpay'));
            const readStatus = async (retryAfter?: number): Promise<PaymentCallbackDto> => {
                const current = found(await repo.payment(payment.id));
                return { paymentReference: current.ma_yeu_cau, status: current.trang_thai,
                    ...(current.trang_thai === 'CHO' && retryAfter ? { retryAfter } : {}) };
            };
            if (payment.trang_thai !== 'CHO') return readStatus();
            const provider = gatewayFactory();
            if (payment.don_vi_tien !== 'VND' || provider.name !== 'vnpay' || !provider.queryPayment || !repo.reserveVnpayQuery)
                throw new AppError(409, 'VNPAY_QUERY_UNAVAILABLE', 'VNPAY verification is unavailable.');
            const wait = await repo.reserveVnpayQuery(payment);
            if (wait) return readStatus(wait);
            const current = await readStatus();
            if (current.status !== 'CHO') return current;
            let result;
            try {
                result = await provider.queryPayment(payment, serverIp);
            } catch (error) {
                if (error instanceof AppError && error.errorCode === 'VNPAY_QUERY_DUPLICATE') return readStatus(300);
                throw new AppError(503, 'VNPAY_UNVERIFIED', 'Chưa xác minh được giao dịch với VNPAY. Vui lòng kiểm tra lại sau 5 phút.');
            }
            if (result.transactionType !== '01' || !['00','02'].includes(result.status)) {
                await repo.unknownPayment(id, JSON.stringify(result.evidence));
                return readStatus(300);
            }
            const settlement = await settleVerified(payment, result.status === '00', result.evidence);
            return { ...await readStatus(), gatewayStatus: result.status,
                reconciliationRequired: settlement.conflictingReceipt || settlement.trang_thai === 'CHO_HOAN_TIEN' };
        },

        async notification(query, settle) {
            try {
                const provider = gatewayFactory();
                if (provider.name !== 'vnpay' || !provider.verifyNotification)
                    return ipnError;
                const notice = provider.verifyNotification(query);
                const payment = await repo.paymentByReference(notice.paymentReference);
                if (!payment || payment.provider !== 'vnpay' || payment.don_vi_tien !== 'VND') {
                    if (settle) console.warn('[Cinema] Verified VNPAY reference has no matching payment', {
                        reference: notice.paymentReference, transactionId: notice.transactionId,
                    });
                    return { RspCode: '01', Message: 'Order not found' };
                }
                if (compareCinemaMoney(notice.amount, payment.so_tien) !== 0) {
                    if (settle) await repo.unknownPayment(payment.id_don_hang, JSON.stringify({
                        ...notice.evidence, expectedAmount: payment.so_tien, discrepancy: 'AMOUNT_MISMATCH',
                    }));
                    return { RspCode: '04', Message: 'Invalid amount' };
                }
                if (!settle) return { RspCode: '00', Message: 'Verified return' };
                if (notice.status === 'UNKNOWN') {
                    await repo.unknownPayment(payment.id_don_hang, JSON.stringify(notice.evidence));
                    return ipnError;
                }
                const result = await settleVerified(payment, notice.status === 'SUCCESS', notice.evidence);
                if (result.conflictingReceipt) return ipnError;
                if (result.alreadyProcessed) return { RspCode: '02', Message: 'Order already confirmed' };
                return { RspCode: '00', Message: 'Confirm Success' };
            } catch (error) {
                if (error instanceof AppError && error.errorCode === 'VNPAY_SIGNATURE')
                    return { RspCode: '97', Message: 'Invalid signature' };
                return ipnError;
            }
        },

        async reconcile(id, identity, ip, review) {
            if (identity.role !== 'ADMIN')
                throw new AppError(403, 'FORBIDDEN', 'Administrator access is required.');
            const provider = gatewayFactory();
            const payment = found(await repo.payment(id));
            if (provider.name !== payment.provider || !provider.queryPayment)
                throw new AppError(409, 'VNPAY_QUERY_UNAVAILABLE', 'VNPAY query is unavailable for this payment.');
            let receipt: string | undefined;
            if (review !== undefined) {
                const body = v.object(review, ['receipt']);
                if (typeof body.receipt !== 'string' || !/^[1-9]\d{0,14}$/.test(body.receipt))
                    return v.invalid('Provide the numeric VNPAY refund transaction number.');
                receipt = body.receipt;
                if (payment.trang_thai === 'DA_HOAN' && payment.ma_hoan_tien === receipt)
                    return { paymentReference: payment.ma_yeu_cau, status: payment.trang_thai };
                if (payment.trang_thai !== 'CHO_HOAN_TIEN')
                    throw new AppError(409,'REFUND_NOT_PENDING','Payment does not require refund review.');
            }
            if (!repo.reserveVnpayQuery) throw new AppError(503, 'VNPAY_QUERY_UNAVAILABLE', 'PostgreSQL required.');
            const wait = await repo.reserveVnpayQuery(payment);
            if (wait) throw new AppError(429, 'VNPAY_QUERY_DUPLICATE', `Có thể tra cứu lại sau ${wait} giây.`);
            if (receipt) await repo.unknownPayment(payment.id_don_hang, `ADMIN ${identity.username}: merchant portal refund receipt ${receipt} submitted for verification.`);
            const result = await provider.queryPayment(payment, ip);
            await repo.unknownPayment(payment.id_don_hang, JSON.stringify({ ...result.evidence, adminUsername: identity.username }));
            let status = payment.trang_thai;
            if (receipt && result.status === '00' && result.transactionType === '02' && result.transactionId === receipt) {
                if (!repo.confirmVerifiedRefund) throw new AppError(503,'REFUND_STORAGE','PostgreSQL required.');
                await repo.confirmVerifiedRefund(payment.id, receipt, identity.username);
                status = 'DA_HOAN';
            }
            return { paymentReference: payment.ma_yeu_cau, status, gatewayStatus: result.status, reconciliationRequired: status === 'CHO_HOAN_TIEN' };
        },

        async webhook(
            provider: string,
            body: CinemaInput,
            signature: string | undefined,
        ): Promise<PaymentCallbackDto> {
            const gateway = gatewayFactory();
            if (provider !== gateway.name)
                throw new AppError(
                    404,
                    'PROVIDER_NOT_FOUND',
                    'Payment provider is not configured.',
                );
            const callback = gateway.verifyCallback(body, signature); // Verification and validation happen BEFORE any database access.
            const p = found(await repo.paymentByReference(callback.paymentReference));
            if (
                p.provider !== provider ||
                p.id_don_hang !== callback.bookingId ||
                p.don_vi_tien !== callback.currency
            )
                throw new AppError(
                    400,
                    'PAYMENT_MISMATCH',
                    'Payment identity or currency does not match.',
                );
            if (callback.status === 'UNKNOWN') {
                await repo.unknownPayment(p.id_don_hang);
                return {
                    paymentReference: p.ma_yeu_cau,
                    status: p.trang_thai,
                    reconciliationRequired: true,
                };
            }
            const result = await repo.paymentResult(
                callback.paymentReference,
                callback.status === 'SUCCESS',
                callback.transactionId,
                callback.amount,
                provider,
            );
            if (result[0]?.trang_thai === 'THANH_CONG') {
                try {
                    await issueSoon(`ISSUE:${p.id_don_hang}`);
                } catch {
                    console.error(
                        '[Cinema] Immediate ticket attempt deferred to outbox; payment remains committed',
                    );
                }
            }
            return {
                paymentReference: p.ma_yeu_cau,
                status: result[0]?.trang_thai ?? p.trang_thai,
            };
        },
    };

    return service;
}

export const cinemaPaymentService = createCinemaPaymentService();
