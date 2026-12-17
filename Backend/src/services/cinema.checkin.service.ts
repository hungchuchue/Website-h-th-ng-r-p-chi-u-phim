import { createCinemaCheckinRepository } from '../repositories/cinema.postgres-checkin.repository';
import { cinemaPostgresAuthEnabled } from '../config/cinema';
import type { CinemaIdentity } from '../types/cinema.auth.types';
import type { CinemaInput } from '../types/cinema.input.types';
import type { TicketLookup } from '../types/cinema.checkin.types';
import { object } from '../utils/cinema.validation';
import { AppError } from '../utils/logger';
export function parseTicketLookup(body: CinemaInput): TicketLookup {
    const value = object(body, ['qrToken', 'ticketCode']);
    if (typeof value.qrToken === 'string' && /^[a-fA-F0-9]{64}$/.test(value.qrToken) && value.ticketCode === undefined)
        return { qrToken: value.qrToken };
    if (typeof value.ticketCode === 'string' && /^VE-[a-fA-F0-9]{32}$/.test(value.ticketCode) && value.qrToken === undefined)
        return { ticketCode: value.ticketCode };
    throw new AppError(400, 'INVALID_TICKET_LOOKUP', 'Nhập một mã QR vé hoặc mã vé hợp lệ.');
}
export function createCinemaCheckinService(repo = createCinemaCheckinRepository()) {
    return { async check(body: CinemaInput, identity: CinemaIdentity, consume: boolean) {
        if (identity.role !== 'ADMIN') throw new AppError(403, 'FORBIDDEN', 'Chỉ quản trị viên được soát vé.');
        if (!cinemaPostgresAuthEnabled()) throw new AppError(503, 'CHECK_IN_UNAVAILABLE', 'Soát vé yêu cầu kho dữ liệu Cinema PostgreSQL.');
        const result = await repo.check(parseTicketLookup(body), consume);
        if (consume) console.info('[Cinema check-in]', { ticketId: result.ticketId, adminUsername: identity.username, status: result.status });
        return result;
    } };
}
