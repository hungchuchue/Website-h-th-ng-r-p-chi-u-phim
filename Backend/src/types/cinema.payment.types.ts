import type { CinemaInput, JsonObject } from './cinema.input.types';
export type PaymentStatus =
    | 'CHO'
    | 'THANH_CONG'
    | 'THAT_BAI'
    | 'CHO_HOAN_TIEN'
    | 'DA_HOAN'
    | 'DA_HOAN_TIEN';
export interface PaymentRow {
    id: number;
    id_don_hang: number;
    ma_yeu_cau: string;
    checkoutUrl?: string;
    provider: string;
    so_tien: string;
    so_tien_gateway: string | null;
    don_vi_tien: string;
    trang_thai: PaymentStatus;
    ma_giao_dich_cong: string | null;
    ma_hoan_tien: string | null;
    thoi_gian_tao: Date;
    thoi_gian_cap_nhat: Date | null;
}
export interface PaymentCallback extends JsonObject {
    bookingId: number;
    paymentReference: string;
    transactionId: string;
    amount: string;
    currency: 'VND';
    status: 'SUCCESS' | 'FAILED' | 'UNKNOWN';
    timestamp: number;
}
export interface RefundResult {
    verified: boolean;
    reference: string;
    amount: string;
    status: 'SUCCESS' | 'UNKNOWN';
}
export interface CheckoutContext {
    expiresAt: Date | null;
    ipAddress: string;
}
export interface VnpayEvidence {
    source: 'IPN' | 'QUERYDR';
    reference: string;
    transactionId: string;
    amount: string;
    bank: string | null;
    paidAt: string | null;
    responseCode: string;
    gatewayStatus: string;
    transactionType?: string;
}
export interface VerifiedProviderPayment {
    evidence: VnpayEvidence;
    paymentReference: string;
    transactionId: string;
    amount: string;
    status: 'SUCCESS' | 'FAILED' | 'UNKNOWN';
}
export interface ProviderQueryResult {
    evidence: VnpayEvidence;
    status: string;
    transactionType: string;
    transactionId: string;
}
export interface PaymentGateway {
    readonly name: string;
    createPayment(payment: PaymentRow, context?: CheckoutContext): {
        provider: string;
        paymentReference: string;
        simulationRequired: boolean;
        paymentUrl: string | null;
    };
    queryPayment?(payment: PaymentRow, ip: string): Promise<ProviderQueryResult>;
    verifyNotification?(query: CinemaInput): VerifiedProviderPayment;
    verifyCallback(body: CinemaInput, signature: string | undefined): PaymentCallback;
    refund(payment: PaymentRow, eventKey: string): Promise<RefundResult>;
}
export interface PaymentDto {
    id: number;
    bookingId: number;
    paymentReference: string;
    provider: string;
    amount: string;
    receivedAmount: string | null;
    currency: string;
    status: PaymentStatus;
    transactionId: string | null;
    refundReference: string | null;
    paymentUrl?: string | null;
    simulationRequired?: boolean;
    createdAt: Date;
    updatedAt: Date | null;
}
