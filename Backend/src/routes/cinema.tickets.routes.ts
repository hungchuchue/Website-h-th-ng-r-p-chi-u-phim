import { createCinemaCheckinService } from '../services/cinema.checkin.service';
import type { CinemaHandlers } from '../types/cinema.http.types';
import type { CinemaPorts } from '../types/cinema.routes.types';
import { ok } from '../utils/cinema.response';
import { identity } from '../middleware/cinema.auth.middleware';
import { id } from '../middleware/cinema.validate.middleware';
import { bigintId } from '../utils/cinema.validation';
export function cinemaTicketsRoutes(ports: CinemaPorts): CinemaHandlers {
    const { bookings } = ports;
    const checkin = createCinemaCheckinService();
    return {
        verifyTicket: async (req, res) => ok(res, await checkin.check(req.body, identity(req), false)),
        checkinTicket: async (req, res) => ok(res, await checkin.check(req.body, identity(req), true)),
        bookingTickets: async (req, res) => ok(res, await bookings.tickets(id(req), identity(req))),
        ticket: async (req, res) => ok(res, await bookings.ticket(bigintId(req.params.id), identity(req))),
    };
}
