import { cinemaPostgresAuthEnabled } from '../config/cinema';
import { createCinemaCatalogRepository as sqlCatalog } from './cinema.catalog.repository';
import { createCinemaBookingRepository as sqlBookings } from './cinema.booking.repository';
import { createCinemaOutboxRepository as sqlOutbox } from './cinema.outbox.repository';
import { createCinemaPostgresCatalogRepository } from './cinema.postgres-catalog.repository';
import { createCinemaPostgresBookingRepository } from './cinema.postgres-booking.repository';
import { createCinemaPostgresOutboxRepository } from './cinema.postgres-outbox.repository';
export type { CatalogRepository, BookingRepository, OutboxRepository } from '../types/cinema.repository.types';
export type { MovieInput, PhysicalSeat } from '../types/cinema.catalog.types';

export function createCinemaCatalogRepository() {
    return cinemaPostgresAuthEnabled() ? createCinemaPostgresCatalogRepository() : sqlCatalog();
}
export function createCinemaBookingRepository() {
    return cinemaPostgresAuthEnabled() ? createCinemaPostgresBookingRepository() : sqlBookings();
}
export function createCinemaOutboxRepository() {
    return cinemaPostgresAuthEnabled() ? createCinemaPostgresOutboxRepository() : sqlOutbox();
}
export const cinemaCatalogRepository = createCinemaCatalogRepository();
export const cinemaBookingRepository = createCinemaBookingRepository();
export const cinemaOutboxRepository = createCinemaOutboxRepository();
