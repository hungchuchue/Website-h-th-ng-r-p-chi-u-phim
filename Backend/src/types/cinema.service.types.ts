import type { BookingDashboard } from './cinema.repository.types';
import type { TicketCheckResult } from './cinema.checkin.types';
import type { AuthDto, AccountDto } from './cinema.auth.types';
import type {
    BookingDto,
    TicketDto,
    TransactionAction,
    TransactionStatus,
} from './cinema.booking.types';
import type {
    MovieDto,
    ShowtimeDto,
    PhysicalSeat,
    SeatType,
    SeatStatus,
} from './cinema.catalog.types';
import type { PaymentDto, PaymentStatus } from './cinema.payment.types';
import type { OutboxStatus, OutboxType } from './cinema.jobs.types';
import type { PaginationData } from './cinema.request.types';

export interface PaginatedResult<T> {
    items: T[];
    pagination: PaginationData;
}

export interface CinemaDto {
    id: number;
    name: string;
    address: string;
    city: string | null;
    active: boolean;
}

export type CreatedCinemaDto = Omit<CinemaDto, 'active'>;

export interface PhysicalSeatDto {
    id: number;
    row: string;
    number: number;
    name: string;
    type: SeatType;
    surcharge: string;
}

export interface RoomDto {
    id: number;
    cinemaId: number;
    name: string;
    active: boolean;
    seats: PhysicalSeatDto[];
}

export interface CreatedRoomDto {
    id: number;
    cinemaId: number;
    name: string;
    seats: PhysicalSeat[];
}

export interface SeatDto {
    seatId: number;
    seatName: string;
    row: string;
    number: number;
    type: SeatType;
    price: string;
    status: SeatStatus;
    expiresAt: Date | null;
}

export interface SeatMapDto {
    showtime: ShowtimeDto;
    serverTime: string;
    seats: SeatDto[];
}

export interface BookingDetailsDto extends BookingDto {
    payments: PaymentDto[];
}

export interface BookingHistoryDto extends BookingDto {
    customerId?: number;
}

export interface HoldResult {
    data: BookingDetailsDto;
    replayed: boolean;
}

export interface TransactionStepDto {
    id: string;
    step: string;
    action: TransactionAction;
    status: TransactionStatus;
    message: string | null;
    createdAt: Date;
}

export interface StartPaymentDto extends PaymentDto {
    simulationRequired: boolean;
    paymentUrl: string | null;
    expiresAt: Date | null;
}

export interface PaymentCallbackDto {
    paymentReference: string;
    status: PaymentStatus;
    reconciliationRequired?: boolean;
    gatewayStatus?: string;
    retryAfter?: number;
}

export interface OutboxDto {
    id: string;
    eventKey: string;
    bookingId: number;
    paymentId: number | null;
    type: OutboxType;
    status: OutboxStatus;
    attempts: number;
    procedureFailures: number | null;
    retryAt: Date;
    lockedUntil: Date | null;
    requiresReview: boolean;
    lastError: string | null;
}

export type { BookingDashboard as DashboardDto } from './cinema.repository.types';

export type CinemaEndpointDto =
    | { scheduled: boolean }
    | TicketCheckResult
    | AuthDto
    | AccountDto
    | MovieDto
    | MovieDto[]
    | CinemaDto[]
    | CreatedCinemaDto
    | RoomDto[]
    | CreatedRoomDto
    | ShowtimeDto
    | ShowtimeDto[]
    | SeatMapDto
    | BookingDetailsDto
    | BookingHistoryDto[]
    | StartPaymentDto
    | PaymentDto[]
    | PaymentCallbackDto
    | TicketDto
    | TicketDto[]
    | TransactionStepDto[]
    | BookingDashboard
    | OutboxDto[];
