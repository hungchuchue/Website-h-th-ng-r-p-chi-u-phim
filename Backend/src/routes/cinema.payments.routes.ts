import type { CinemaHandlers } from '../types/cinema.http.types';
import type { CinemaPorts } from '../types/cinema.routes.types';
import { ok } from '../utils/cinema.response';
import { identity } from '../middleware/cinema.auth.middleware';
import { id } from '../middleware/cinema.validate.middleware';
import { AppError } from '../utils/logger';
export function cinemaPaymentsRoutes(ports: CinemaPorts): CinemaHandlers {
    const { payments } = ports;
    return {
        startPayment: async (req, res) =>
            ok(
                res,
                await payments.start(
                    id(req),
                    identity(req),
                    req.body,
                    req.header('Idempotency-Key'),
                    req.ip ?? req.socket.remoteAddress,
                ),
            ),
        verifyPayment: async (req, res) => {
            const result = await payments.verify(id(req), identity(req), req.socket.localAddress ?? '127.0.0.1').catch(error => {
                if (error instanceof AppError && error.errorCode === 'VNPAY_UNVERIFIED') res.set('Retry-After', '300');
                throw error;
            });
            if (result.retryAfter) res.set('Retry-After', String(result.retryAfter));
            return ok(res, result);
        },
        vnpayIpn: async (req, res) => {
            const ack = await payments.notification(req.query, true);
            res.set('Cache-Control', 'no-store').type('application/json').end(JSON.stringify(ack));
        },
        vnpayReturn: async (req, res) => {
            const ack = await payments.notification(req.query, false);
            res.status(ack.RspCode === '00' ? 200 : 400).set('Cache-Control', 'no-store').type('text/plain').end(
                ack.RspCode === '00' ? 'Đã quay về từ VNPAY. Xem kết quả xác nhận và vé trong lịch sử đặt vé trên website.'
                    : 'Không xác minh được thông tin trả về. Kiểm tra lịch sử đặt vé trên website.',
            );
        },
        vnpayRefundReview: async (req, res) =>
            ok(res, await payments.reconcile(id(req), identity(req), req.socket.localAddress ?? '127.0.0.1', req.body ?? {})),
        vnpayQuery: async (req, res) =>
            ok(res, await payments.reconcile(id(req), identity(req), req.socket.localAddress ?? '127.0.0.1')),
        paymentStatus: async (req, res) => ok(res, await payments.status(id(req), identity(req), req.ip)),
        webhook: async (req, res) =>
            ok(
                res,
                await payments.webhook(
                    String(req.params.provider),
                    req.body,
                    req.header('X-Cinema-Signature'),
                ),
            ),
    };
}
