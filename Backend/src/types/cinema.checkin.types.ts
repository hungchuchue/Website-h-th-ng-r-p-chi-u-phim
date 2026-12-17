import type { TicketStatus } from './cinema.booking.types';
export type TicketLookup = { qrToken: string; ticketCode?: never } | { ticketCode: string; qrToken?: never };
export interface TicketCheckResult {
    ticketId: string;
    ticketCode: string;
    bookingCode: string;
    movieTitle: string;
    cinemaName: string;
    roomName: string;
    seatName: string;
    startsAt: string;
    endsAt: string;
    status: TicketStatus;
    eligible: boolean;
    reason: 'VALID' | 'USED' | 'CANCELLED' | 'UNPAID' | 'INVALID_SCREENING' | 'OUTSIDE_WINDOW';
    message: string;
}
