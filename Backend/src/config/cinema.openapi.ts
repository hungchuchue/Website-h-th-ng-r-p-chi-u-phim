import legacy from './swagger_output.json';
import { swaggerServers } from './swagger-servers';
import { cinemaContracts, type EndpointContract } from './cinema.contracts';
import type {
    OpenApiSchema as Schema,
    OpenApiParameter,
    OpenApiResponse,
    OpenApiPaths,
    CinemaOpenApiDocument,
} from '../types/cinema.openapi.types';
import type { JsonValue, JsonObject } from '../types/cinema.input.types';
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const str = (example: string, maxLength?: number): Schema => ({
    type: 'string',
    example,
    ...(maxLength ? { maxLength } : {}),
});
const id: Schema = {
    type: 'integer',
    minimum: 1,
    maximum: 2147483647,
    example: 15,
};
const amount: Schema = {
    type: 'string',
    pattern: '^(0|[1-9]\\d{0,15})\\.\\d{2}$',
    description: 'Exact non-negative NUMERIC(18,2), encoded as a canonical decimal string.',
    example: '75000.00',
};
const amountInput = (maximum: number): Schema => ({
    oneOf: [amount, { type: 'number', minimum: 0, maximum, multipleOf: 0.01 }],
    example: '75000.00',
    description: `Exact decimal string, or a legacy JSON number that converts without rounding; maximum ${maximum}.`,
});
const bigintId: Schema = {
    type: 'string',
    pattern: '^[1-9]\\d*$',
    maxLength: 19,
    example: '9007199254740993',
};
const time: Schema = {
    type: 'string',
    format: 'date-time',
    example: '2026-11-01T12:07:00.000Z',
};
const obj = (
    properties: Record<string, Schema>,
    required: string[] = Object.keys(properties),
    strict = false,
): Schema => ({
    type: 'object',
    properties,
    ...(required.length ? { required } : {}),
    ...(strict ? { additionalProperties: false } : {}),
});
const arr = (name: string): Schema => ({ type: 'array', items: ref(name) });
const states = [
    'KHOI_TAO',
    'CHO_THANH_TOAN',
    'DA_THANH_TOAN',
    'HOAN_TAT',
    'THAT_BAI',
    'HET_HAN',
    'DA_HUY',
    'CHO_HOAN_TIEN',
    'DA_HOAN_TIEN',
];
const movieProperties = {
    title: str('Example Movie', 200),
    description: { ...str('A cinema story.', 20000), nullable: true },
    genres: { ...str('Drama', 200), nullable: true },
    director: { ...str('Example Director', 200), nullable: true },
    duration: { type: 'integer', minimum: 1, maximum: 600, example: 120 },
    releaseDate: { type: 'string', format: 'date', nullable: true, example: '2026-11-01' },
    posterUrl: {
        type: 'string',
        nullable: true,
        format: 'uri',
        example: 'https://example.com/poster.jpg',
    },
    trailerUrl: {
        type: 'string',
        format: 'uri',
        nullable: true,
        description: 'HTTPS YouTube watch, share or embed URL. Stored as a canonical watch URL.',
        example: 'https://www.youtube.com/watch?v=fDUFP7EeXLE',
    },
    status: {
        type: 'string',
        enum: ['DANG_CHIEU', 'SAP_CHIEU', 'NGUNG', 'NGUNG_CHIEU'],
        description: 'Neon PostgreSQL uses NGUNG to stop screening. NGUNG_CHIEU is retained only for the legacy SQL Server adapter.',
        default: 'DANG_CHIEU',
    },
};
export const cinemaSchemas: Record<string, Schema> = {
    RegisterRequest: obj(
        {
            email: {
                type: 'string',
                format: 'email',
                maxLength: 254,
                example: 'customer@example.com',
            },
            password: {
                type: 'string',
                format: 'password',
                minLength: 12,
                maxLength: 128,
                writeOnly: true,
                example: 'ExamplePassword123!',
            },
            displayName: str('Example Customer', 120),
        },
        ['email', 'password'],
        true,
    ),
    LoginRequest: obj(
        {
            email: {
                type: 'string',
                description: 'Customer email, or configured admin username/email when accountType is ADMIN.',
                maxLength: 254,
                example: 'customer@example.com',
            },
            password: {
                type: 'string',
                format: 'password',
                minLength: 1,
                maxLength: 128,
                writeOnly: true,
                example: 'ExamplePassword123!',
            },
            accountType: {
                type: 'string',
                enum: ['CUSTOMER', 'ADMIN'],
                default: 'CUSTOMER',
            },
        },
        ['email', 'password'],
        true,
    ),
    Account: { oneOf: [
        obj({ id, email: { type: 'string', format: 'email' }, displayName: str('Example Customer'), role: { type: 'string', enum: ['CUSTOMER'] } }),
        obj({ username: { type: 'string' }, displayName: { type: 'string' }, role: { type: 'string', enum: ['ADMIN'] } }),
    ] },
    Auth: obj({
        accessToken: str('<Cinema JWT>'),
        tokenType: { type: 'string', enum: ['Bearer'] },
        expiresIn: { type: 'integer', example: 900 },
        user: ref('Account'),
    }),
    MovieRequest: obj(
        movieProperties,
        ['title', 'description', 'genres', 'director', 'duration', 'releaseDate', 'posterUrl'],
        true,
    ),
    MoviePatch: { ...obj(movieProperties, [], true), minProperties: 1 },
    Movie: obj({ id, ...movieProperties }),
    CinemaRequest: obj(
        {
            name: str('Example Cinema', 200),
            address: str('Example Address', 500),
            city: str('Ho Chi Minh City', 120),
        },
        undefined,
        true,
    ),
    Cinema: obj(
        {
            id,
            name: str('Example Cinema'),
            address: str('Example Address'),
            city: { ...str('Ho Chi Minh City'), nullable: true },
            active: { type: 'boolean', example: true },
        },
        ['id', 'name', 'address', 'city'],
    ),
    CinemaList: arr('Cinema'),
    PhysicalSeat: obj(
        {
            id,
            row: str('A', 4),
            number: { type: 'integer', minimum: 1, maximum: 1000, example: 1 },
            name: str('A1', 10),
            type: { type: 'string', enum: ['THUONG', 'VIP', 'DOI'] },
            surcharge: amount,
        },
        ['row', 'number'],
    ),
    PhysicalSeatRequest: obj(
        {
            row: { ...str('A', 4), pattern: '^[A-Za-z]{1,4}$' },
            number: { type: 'integer', minimum: 1, maximum: 1000, example: 1 },
            name: str('A1', 10),
            type: { type: 'string', enum: ['THUONG', 'VIP', 'DOI'], default: 'THUONG' },
            surcharge: { ...amountInput(1000000000), default: '0.00', example: '0.00' },
        },
        ['row', 'number'],
        true,
    ),
    RoomRequest: obj(
        {
            cinemaId: id,
            name: str('Room 1', 60),
            seats: {
                type: 'array',
                minItems: 1,
                maxItems: 1000,
                items: { ...ref('PhysicalSeatRequest') },
            },
        },
        ['cinemaId', 'name', 'seats'],
        true,
    ),
    Room: obj(
        {
            id,
            cinemaId: id,
            name: str('Room 1'),
            active: { type: 'boolean' },
            seats: arr('PhysicalSeat'),
        },
        ['id', 'cinemaId', 'name', 'seats'],
    ),
    RoomList: arr('Room'),
    ShowtimeRequest: obj(
        {
            movieId: id,
            roomId: id,
            startsAt: time,
            basePrice: amountInput(1000000000),
        },
        undefined,
        true,
    ),
    Showtime: obj(
        {
            id,
            movieId: id,
            roomId: id,
            cinemaId: id,
            startsAt: time,
            endsAt: time,
            basePrice: amount,
            currency: { type: 'string', enum: ['VND'] },
            status: { type: 'string', enum: ['MO_BAN', 'DONG_BAN', 'HUY', 'DONG'] },
            movieTitle: str('Example Movie'),
            roomName: str('Room 1'),
            cinemaName: str('Example Cinema'),
            availableSeats: { type: 'integer', minimum: 0, description: 'Currently free seats in the PostgreSQL showtime list.' },
            totalSeats: { type: 'integer', minimum: 0 },
        },
        ['id', 'movieId', 'roomId', 'startsAt', 'endsAt', 'basePrice', 'currency', 'status'],
    ),
    Seat: obj({
        seatId: id,
        seatName: str('A1'),
        row: str('A'),
        number: { type: 'integer', example: 1 },
        type: { type: 'string', enum: ['THUONG', 'VIP', 'DOI'] },
        price: amount,
        status: {
            type: 'string',
            enum: ['TRONG', 'DANG_GIU', 'DA_BAN'],
            description: 'TRONG=FREE; DANG_GIU=HELD; DA_BAN=SOLD',
        },
        expiresAt: { ...time, nullable: true },
    }),
    SeatMap: obj({
        showtime: ref('Showtime'),
        serverTime: time,
        seats: arr('Seat'),
    }),
    HoldRequest: obj(
        {
            showtimeId: id,
            seatIds: {
                type: 'array',
                minItems: 1,
                maxItems: 1000,
                uniqueItems: true,
                items: id,
                example: [1, 2],
            },
        },
        undefined,
        true,
    ),
    BookingSeat: obj({ seatId: id, seatName: str('A1'), price: amount }),
    Booking: obj(
        {
            bookingId: id,
            bookingCode: str('DH-EXAMPLE-001'),
            showtimeId: id,
            selectedSeats: arr('BookingSeat'),
            totalAmount: amount,
            currency: { type: 'string', enum: ['VND'] },
            status: { type: 'string', enum: states },
            expiresAt: { ...time, nullable: true },
            remainingSeconds: { type: 'integer', minimum: 0, example: 420 },
            paymentStatus: {
                type: 'string',
                nullable: true,
                enum: ['CHO', 'THANH_CONG', 'THAT_BAI', 'CHO_HOAN_TIEN', 'DA_HOAN', 'DA_HOAN_TIEN', null],
            },
            issuedTicketCount: { type: 'integer', minimum: 0 },
            createdAt: time,
            failureReason: { type: 'string', nullable: true },
            movieTitle: str('Example Movie'),
            startsAt: time,
            roomName: str('Room 1'),
            cinemaName: str('Example Cinema'),
            payments: arr('Payment'),
        },
        [
            'bookingId',
            'bookingCode',
            'showtimeId',
            'selectedSeats',
            'totalAmount',
            'currency',
            'status',
            'expiresAt',
            'remainingSeconds',
        ],
    ),
    CinemaPatch: { ...obj({ name: str('Cinema',150), address: str('Address',500), city: str('Hanoi',120), active: { type: 'boolean' } }, [], true), minProperties: 1 },
    RoomPatch: { ...obj({ name: str('Room',60), active: { type: 'boolean' }, seats: { type: 'array', minItems: 1, maxItems: 1000, items: ref('PhysicalSeatRequest') } }, [], true), minProperties: 1 },
    ShowtimePatch: { ...obj({ startsAt: time, basePrice: amount, status: { type: 'string', enum: ['MO_BAN','DONG_BAN'] } }, [], true), minProperties: 1 },
    Scheduled: obj({ scheduled: { type: 'boolean', example: true } }, ['scheduled']),
    RefundReceipt: obj({ receipt: { type: 'string', pattern: '^[1-9]\\d{0,14}$' } }),
    VnpayAck: obj({
        RspCode: { type: 'string', enum: ['00', '01', '02', '04', '97', '99'] },
        Message: str('Confirm Success'),
    }),
    PaymentRequest: obj(
        { provider: { type: 'string', enum: ['vnpay', 'simulator'] } },
        [],
        true,
    ),
    Payment: obj(
        {
            id,
            bookingId: id,
            paymentReference: str('00000000-0000-4000-8000-000000000001'),
            provider: { type: 'string', enum: ['vnpay', 'simulator'] },
            amount,
            receivedAmount: { ...amount, nullable: true },
            currency: { type: 'string', enum: ['VND'] },
            status: {
                type: 'string',
                enum: ['CHO', 'THANH_CONG', 'THAT_BAI', 'CHO_HOAN_TIEN', 'DA_HOAN', 'DA_HOAN_TIEN'],
            },
            transactionId: { type: 'string', nullable: true },
            refundReference: { type: 'string', nullable: true },
            createdAt: time,
            updatedAt: { ...time, nullable: true },
            paymentUrl: { type: 'string', nullable: true, example: null },
            simulationRequired: { type: 'boolean', example: false },
            expiresAt: { ...time, nullable: true },
        },
        ['id', 'bookingId', 'paymentReference', 'provider', 'amount', 'currency', 'status'],
    ),
    PaymentList: arr('Payment'),
    CallbackRequest: obj(
        {
            bookingId: id,
            paymentReference: str('00000000-0000-4000-8000-000000000001'),
            transactionId: str('SIM-EXAMPLE', 128),
            amount: amountInput(2000000000000),
            currency: { type: 'string', enum: ['VND'] },
            status: { type: 'string', enum: ['SUCCESS', 'FAILED', 'UNKNOWN'] },
            timestamp: {
                type: 'integer',
                description:
                    'Current Unix seconds; sign the canonical payload, do not reuse this illustrative timestamp.',
                example: 1793448000,
            },
        },
        undefined,
        true,
    ),
    CallbackResult: obj(
        {
            paymentReference: str('00000000-0000-4000-8000-000000000001'),
            status: {
                type: 'string',
                enum: ['CHO', 'THANH_CONG', 'THAT_BAI', 'CHO_HOAN_TIEN', 'DA_HOAN', 'DA_HOAN_TIEN'],
            },
            retryAfter: { type: 'integer', minimum: 1, description: 'Seconds until another QueryDr request is permitted.' },
            gatewayStatus: { type: 'string', description: 'Signed VNPAY transaction status returned by QueryDr.' },
            reconciliationRequired: { type: 'boolean' },
        },
        ['paymentReference', 'status'],
    ),
    TicketLookup: {
        example: { qrToken: '0'.repeat(64) },
        description: 'Supply exactly one issued qrToken or ticketCode. Zero-token example is invalid; replace with an actual dev ticket.',
        oneOf: [
            { ...obj({ qrToken: { type: 'string', pattern: '^[a-fA-F0-9]{64}$', description: 'Actual issued ticket QR; no JWT or payment credentials.' } }), additionalProperties: false },
            { ...obj({ ticketCode: { type: 'string', pattern: '^VE-[a-fA-F0-9]{32}$' } }), additionalProperties: false },
        ],
    },
    TicketCheck: obj({ ticketId: bigintId, ticketCode: str('VE-EXAMPLE'), bookingCode: str('DH-EXAMPLE'), movieTitle: str('Tên phim'), cinemaName: str('Tên rạp'), roomName: str('Phòng 01'), seatName: str('A1'), startsAt: { type: 'string', format: 'date-time' }, endsAt: { type: 'string', format: 'date-time' }, status: { type: 'string', enum: ['HOP_LE','DA_SU_DUNG','DA_HUY'] }, eligible: { type: 'boolean' }, reason: { type: 'string', enum: ['VALID','USED','CANCELLED','UNPAID','INVALID_SCREENING','OUTSIDE_WINDOW'] }, message: str('Vé hợp lệ – Cho phép vào rạp.') }),
    Ticket: obj({
        id: bigintId,
        bookingId: id,
        showtimeId: id,
        seatId: id,
        ticketCode: str('VE-EXAMPLE'),
        qrToken: {
            type: 'string',
            pattern: '^[A-Fa-f0-9]{64}$',
            example: '0'.repeat(64),
        },
        price: amount,
        currency: { type: 'string', enum: ['VND'] },
        status: { type: 'string', enum: ['HOP_LE', 'DA_SU_DUNG', 'DA_HUY'] },
        movieTitle: str('Example Movie'),
        startsAt: time,
        roomName: str('Room 1'),
        cinemaName: str('Example Cinema'),
        seatName: str('A1'),
    }),
    TicketList: arr('Ticket'),
    TransactionStep: obj({
        id: { type: 'string', example: '1' },
        step: str('GIU_GHE'),
        action: { type: 'string', enum: ['THUC_HIEN', 'BU_TRU'] },
        status: { type: 'string', enum: ['CHO', 'BAT_DAU', 'THANH_CONG', 'THAT_BAI'] },
        message: { type: 'string', nullable: true },
        createdAt: time,
    }),
    TransactionStepList: arr('TransactionStep'),
    OutboxEvent: obj({
        id: { type: 'string', example: '1' },
        eventKey: str('ISSUE:101'),
        bookingId: id,
        paymentId: { ...id, nullable: true },
        type: { type: 'string', enum: ['PHAT_HANH_VE', 'HOAN_TIEN'] },
        status: { type: 'string', enum: ['CHO', 'DANG_XU_LY', 'THAT_BAI', 'HOAN_TAT'] },
        attempts: { type: 'integer', minimum: 0, maximum: 5 },
        procedureFailures: { type: 'integer', minimum: 0, nullable: true },
        retryAt: time,
        lockedUntil: { ...time, nullable: true },
        requiresReview: { type: 'boolean' },
        lastError: { type: 'string', nullable: true },
    }),
    Dashboard: obj({
        bookingsByStatus: {
            type: 'array',
            items: obj({
                status: { type: 'string', enum: states },
                count: { type: 'integer' },
            }),
        },
        statistics: obj({
            movies: { type: 'integer' }, cinemas: { type: 'integer' }, rooms: { type: 'integer' }, showtimes: { type: 'integer' },
            sandboxRevenue: amount, simulatorRevenue: amount,
            paymentsByStatus: { type: 'array', items: obj({ status: { type: 'string' }, count: { type: 'integer' } }) },
        }),
        revenue: amount,
        currency: { type: 'string', enum: ['VND'] },
        issuedTickets: { type: 'integer' },
        failedOutboxEvents: { type: 'integer' },
    }, ['bookingsByStatus', 'revenue', 'currency', 'issuedTickets', 'failedOutboxEvents']),
    Error: obj({
        code: { type: 'integer', example: 409 },
        message: str('One or more seats are unavailable.'),
        data: { type: 'object', nullable: true, example: null },
    }),
    Pagination: obj({
        page: { type: 'integer', example: 1 },
        limit: { type: 'integer', example: 20 },
        total: { type: 'integer', example: 50 },
    }),
};
export function responseSchema(c: EndpointContract): Schema {
    return obj({
        code: { type: 'integer', example: c.created ? 201 : 200 },
        message: str('Success'),
        data: c.paginated ? { type: 'array', items: ref(c.response) } : ref(c.response),
        ...(c.paginated ? { pagination: ref('Pagination') } : {}),
    });
}
const successExamples: JsonObject = {
    Auth: {
        accessToken: '<Cinema JWT>',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
            id: 1,
            email: 'customer@example.com',
            displayName: 'Example Customer',
            role: 'CUSTOMER',
        },
    },
    Account: {
        id: 1,
        email: 'customer@example.com',
        displayName: 'Example Customer',
        role: 'CUSTOMER',
    },
    Movie: {
        id: 1,
        title: 'Example Movie',
        description: 'A cinema story.',
        genres: 'Drama',
        director: 'Example Director',
        duration: 120,
        releaseDate: '2026-11-01',
        posterUrl: 'https://example.com/poster.jpg',
        trailerUrl: null,
        status: 'DANG_CHIEU',
    },
    Booking: {
        bookingId: 101,
        bookingCode: 'DH-EXAMPLE-001',
        showtimeId: 15,
        selectedSeats: [{ seatId: 1, seatName: 'A1', price: '75000.00' }],
        totalAmount: '75000.00',
        currency: 'VND',
        status: 'CHO_THANH_TOAN',
        expiresAt: '2026-11-01T12:07:00Z',
        remainingSeconds: 420,
    },
    CallbackResult: {
        paymentReference: '00000000-0000-4000-8000-000000000001',
        status: 'THANH_CONG',
    },
};
function exampleForSchema(name: string, depth = 0): JsonValue {
    if (successExamples[name]) return successExamples[name];
    if (depth > 4) return null;
    const schema = cinemaSchemas[name];
    if (!schema) throw new Error(`Missing Cinema OpenAPI schema: ${name}`);
    if (schema.type === 'array') {
        const item = schema.items;
        return [exampleForSchema(item?.$ref?.split('/').pop() || '', depth + 1)];
    }
    const result: JsonObject = {};
    for (const [key, raw] of Object.entries(schema.properties || {})) {
        if (raw.example !== undefined) result[key] = raw.example;
        else if (raw.$ref)
            result[key] = exampleForSchema(String(raw.$ref).split('/').pop() ?? '', depth + 1);
        else if (raw.enum) result[key] = raw.enum[0];
        else if (raw.type === 'array') {
            const item = raw.items;
            result[key] =
                Number(raw.minItems || 0) > 0
                    ? [
                          item?.$ref
                              ? exampleForSchema(
                                    String(item.$ref).split('/').pop() ?? '',
                                    depth + 1,
                                )
                              : (item?.example ?? 1),
                      ]
                    : [];
        } else if (raw.type === 'integer' || raw.type === 'number') result[key] = 0;
        else if (raw.type === 'boolean') result[key] = false;
        else result[key] = raw.nullable ? null : 'example';
    }
    return result;
}
export function cinemaOpenApi(
    environment = process.env.NODE_ENV || 'development',
): CinemaOpenApiDocument {
    const paths: OpenApiPaths = {
        '/auth/login': { post: { parameters: [], ...legacy.paths['/auth/login'].post } },
    };
    for (const endpoint of cinemaContracts) {
        if (endpoint.access === 'WEBHOOK' && !['development', 'test'].includes(environment))
            continue;
        const parameters: OpenApiParameter[] = [{
            in: 'header', name: 'X-Correlation-Id', required: false,
            schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', maxLength: 64 },
            description: 'Mã truy vết tùy chọn. Server trả lại trong response header; bỏ trống để tự tạo.',
        }];
        for (const parameter of endpoint.path.matchAll(/:([A-Za-z]+)/g))
            parameters.push({
                in: 'path',
                name: parameter[1] ?? '',
                required: true,
                schema: parameter[1] === 'provider' ? { type: 'string', enum: ['simulator'] } : ['ticket', 'retryIssue'].includes(endpoint.id) ? bigintId : id,
                description:
                    parameter[1] === 'provider'
                        ? 'Development/test simulator only.'
                        : 'Resource identifier.',
            });
        for (const query of endpoint.queries || [])
            parameters.push({
                in: 'query',
                name: query,
                required: false,
                description:
                    query === 'date'
                        ? 'UTC calendar date YYYY-MM-DD'
                        : query === 'reference'
                          ? 'Exact booking code, payment reference, VNPAY transaction number or ticket code.'
                        : query === 'status'
                          ? 'Allowed values depend on resource; see response status enum.'
                          : `Filter or pagination field: ${query}`,
                schema: ['page', 'limit', 'movieId', 'cinemaId'].includes(query)
                    ? {
                          type: 'integer',
                          minimum: 1,
                          ...(query === 'limit' ? { maximum: 100 } : {}),
                          default: query === 'page' ? 1 : query === 'limit' ? 20 : undefined,
                      }
                    : { type: 'string', ...(query === 'date' ? { format: 'date' } : {}),
                        ...(query === 'reference' ? { maxLength: 128 } : {}),
                        ...(query === 'status' ? {
                            enum: endpoint.id === 'movies' ? ['DANG_CHIEU', 'SAP_CHIEU', 'NGUNG', 'NGUNG_CHIEU']
                                : endpoint.id === 'outbox' ? ['CHO', 'DANG_XU_LY', 'THAT_BAI', 'HOAN_TAT'] : states,
                            ...(endpoint.id === 'movies' ? { default: 'DANG_CHIEU' } : {}),
                        } : {}),
                    },
            });
        if (endpoint.idempotent)
            parameters.push({
                in: 'header',
                name: 'Idempotency-Key',
                required: true,
                schema: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 128,
                    pattern: '^[!-~]+$',
                },
                example: 'example-request-001',
                description:
                    'Same identity/key/body replays the original operation; a changed body conflicts. Preserve this key on timeout retries.',
            });
        if (endpoint.access === 'WEBHOOK')
            parameters.push({
                in: 'header',
                name: 'X-Cinema-Signature',
                required: true,
                schema: { type: 'string', pattern: '^[a-f0-9]{64}$' },
                description:
                    'HMAC-SHA256 hex over JSON.stringify([bookingId,paymentReference,transactionId,canonicalDecimalAmount,currency,status,timestamp]). Timestamp tolerance is 300 seconds. Use the local simulator CLI; never put its secret into browser code.',
            });
        const responseExample = ['verifyTicket','checkinTicket'].includes(endpoint.id) ? {
            ticketId: '1', ticketCode: 'VE-' + 'a'.repeat(32), bookingCode: 'DH-EXAMPLE', movieTitle: 'Tên phim', cinemaName: 'Tên rạp', roomName: 'Phòng 01', seatName: 'A1', startsAt: '2026-11-04T07:00:00.000Z', endsAt: '2026-11-04T09:00:00.000Z',
            status: endpoint.id === 'checkinTicket' ? 'DA_SU_DUNG' : 'HOP_LE', eligible: endpoint.id !== 'checkinTicket', reason: endpoint.id === 'checkinTicket' ? 'USED' : 'VALID', message: endpoint.id === 'checkinTicket' ? 'Vé hợp lệ – Cho phép vào rạp.' : 'Vé hợp lệ – Chờ xác nhận vào rạp.',
        } : exampleForSchema(endpoint.response);
        const success: OpenApiResponse = {
            description: endpoint.created
                ? 'Created; hold retries may return 200 instead of 201.'
                : 'Operation successful.',
            content: {
                'application/json': {
                    schema: responseSchema(endpoint),
                    example: {
                        code: endpoint.created ? 201 : 200,
                        message: 'Success',
                        data: endpoint.paginated ? [responseExample] : responseExample,
                        ...(endpoint.paginated
                            ? { pagination: { page: 1, limit: 20, total: 1 } }
                            : {}),
                    },
                },
            },
        };
        const responses: Record<string, OpenApiResponse> = {
            [endpoint.created ? '201' : '200']: success,
        };
        if (endpoint.id === 'verifyPayment') success.headers = { 'Retry-After': {
            description: 'Present during the per-payment QueryDr cooldown, in seconds.', schema: { type: 'integer', minimum: 1 } } };
        if (endpoint.id === 'hold')
            responses['200'] = {
                ...success,
                description: 'Idempotent replay of the original booking.',
                content: {
                    'application/json': {
                        schema: responseSchema({ ...endpoint, created: false }),
                        example: { code: 200, message: 'Success.', data: responseExample },
                    },
                },
            };
        const errors: Record<number, string> = {
            400: 'Invalid body, identifier or query.',
            401: 'Missing/invalid Cinema token or webhook signature.',
            403: 'The authenticated account does not have this role.',
            404: 'Resource missing or belongs to another customer.',
            409: 'Seat unavailable, overlap, state conflict or idempotency mismatch.',
            422: 'Empty/inconsistent business request.',
            429: 'Request rate limit exceeded. VNPAY queries for the same payment are limited to once every five minutes.',
            500: 'Internal error; sensitive details are omitted.',
            503: 'Database/provider unavailable. Unknown payment outcomes remain pending; retry idempotent operations with the same key.',
        };
        const relevant = new Set([400, 500, 503]);
        if (endpoint.access !== 'PUBLIC' || endpoint.id === 'login') relevant.add(401);
        if (['CUSTOMER', 'ADMIN'].includes(endpoint.access)) relevant.add(403);
        if (
            endpoint.path.includes(':id') ||
            ['verifyTicket', 'checkinTicket', 'createRoom', 'createShowtime', 'hold', 'webhook'].includes(endpoint.id)
        )
            relevant.add(404);
        if (
            [
                'verifyTicket',
                'checkinTicket',
                'register',
                'createMovie',
                'updateMovie', 'updateCinema', 'updateRoom', 'updateShowtime', 'retryIssue', 'verifyPayment', 'vnpayQuery', 'vnpayRefundReview',
                'createCinema',
                'createRoom',
                'createShowtime',
                'hold',
                'cancel',
                'startPayment',
                'webhook',
            ].includes(endpoint.id)
        )
            relevant.add(409);
        if (endpoint.id === 'webhook') relevant.add(422);
        if (['register', 'login', 'vnpayQuery', 'vnpayRefundReview'].includes(endpoint.id)) relevant.add(429);
        for (const [code, description] of Object.entries(errors)) {
            if (!relevant.has(Number(code))) continue;
            responses[code] = {
                description,
                content: {
                    'application/json': {
                        schema: ref('Error'),
                        example: { code: Number(code), message: description, data: null },
                    },
                },
            };
        }
        if (endpoint.id === 'verifyPayment' && responses[503] && success.headers)
            responses[503].headers = success.headers;
        if (['verifyTicket','checkinTicket'].includes(endpoint.id)) {
            const messages: Record<string,string> = { '404': 'Không tìm thấy vé hoặc mã QR không hợp lệ.', '409': 'Vé này đã được sử dụng.' };
            for (const [code,message] of Object.entries(messages)) {
                const response = responses[code];
                if (response) { response.description = message + ' Other conflicts: cancelled, unpaid, invalid screening or outside [start-30m,end).'; const media = response.content['application/json']; if (media) media.example = { code: Number(code), message, data: null }; }
            }
        }
        const path = endpoint.path.replace(/:([A-Za-z]+)/g, '{$1}');
        const operations = (paths[path] ??= {});
        if (endpoint.id === 'vnpayReturn' || endpoint.id === 'vnpayIpn') {
            const ipn = endpoint.id === 'vnpayIpn';
            const required = ['TmnCode', 'TxnRef', 'Amount', 'ResponseCode', 'TransactionStatus', 'TransactionNo', 'SecureHash'];
            const optional = ['BankCode', 'BankTranNo', 'OrderInfo', 'PayDate', 'CardType'];
            const formats: Record<string, Schema> = {
                TmnCode: { type: 'string', pattern: '^[A-Za-z0-9]{8}$' },
                TxnRef: { type: 'string', pattern: '^[A-Fa-f0-9]{32}$' },
                Amount: { type: 'string', pattern: '^[0-9]{1,12}$', description: 'VND multiplied by 100.' },
                ResponseCode: { type: 'string', pattern: '^[0-9]{2}$' },
                TransactionStatus: { type: 'string', pattern: '^[0-9]{2}$' },
                TransactionNo: { type: 'string', pattern: '^[0-9]{1,15}$' },
                SecureHash: { type: 'string', pattern: '^[A-Fa-f0-9]{128}$' },
                PayDate: { type: 'string', pattern: '^[0-9]{14}$', description: 'yyyyMMddHHmmss (GMT+7).' },
            };
            const message = { description: 'Plain text status for the returning browser.', content: { 'text/plain': { schema: { type: 'string' } } } };
            operations.get = {
                operationId: endpoint.id, tags: [endpoint.tag], summary: endpoint.summary, security: [],
                description: 'HMAC-SHA512 over the sorted and encoded VNPAY fields. IPN settles verified payments. Return is read-only. A verified QueryDr response can also settle a pending payment.',
                parameters: [...required, ...optional].map(name => ({ in: 'query', name: 'vnp_' + name,
                    required: required.includes(name), schema: formats[name] ?? { type: 'string' }, description: 'Provider field: ' + name })),
                responses: ipn ? { '200': { description: '00: result committed (success or failure). 01: order not found. 02: previously confirmed. 04: invalid amount. 97: invalid signature. 99: unable to confirm. A sale requires signed ResponseCode and TransactionStatus both equal to 00 and a valid seat hold.', content: { 'application/json': { schema: ref('VnpayAck') } } } }
                    : { '200': message, '400': message },
            };
            continue;
        }
        operations[endpoint.method] = {
            operationId: endpoint.id,
            tags: [endpoint.tag],
            summary: endpoint.summary,
            description: `${endpoint.summary}. ${endpoint.access === 'PUBLIC' ? 'Public access.' : endpoint.access === 'WEBHOOK' ? 'Provider HMAC verification required.' : `Requires ${endpoint.access} Cinema access; legacy admin tokens are not accepted.`} ${['verifyTicket','checkinTicket'].includes(endpoint.id) ? 'PostgreSQL transaction: lock booking and ticket, validate payment/screening and DB clock, then conditional HOP_LE → DA_SU_DUNG update. Preview does not consume. Only confirmation admits a guest.' : 'Business state transitions are executed through the documented stored procedures.'} All examples are illustrative.`,
            parameters,
            security: ['PUBLIC', 'WEBHOOK'].includes(endpoint.access) ? [] : [{ CinemaBearer: [] }],
            ...(endpoint.body
                ? {
                      requestBody: {
                          required: endpoint.id !== 'startPayment',
                          content: {
                              'application/json': {
                                  schema: ref(endpoint.body),
                                  example: exampleForSchema(endpoint.body),
                              },
                          },
                      },
                  }
                : {}),
            responses,
        };
    }
    return {
        openapi: '3.0.3',
        info: {
            title: 'TROOND Cinema API',
            version: '1.0.0',
            description:
                `API Cinema: 9 màn hình khách hàng và 6 màn hình quản trị.

**Cách test:** Mở một endpoint → Try it out → nhập dữ liệu → Execute. Examples chỉ minh họa, không phải dữ liệu có sẵn.

1. Test GET /movies với page=1, limit=8, status=DANG_CHIEU. HTTP 200 với data=[] là kết quả rỗng hợp lệ.
2. Đăng ký CUSTOMER hoặc đăng nhập tài khoản hiện có. Sao chép data.accessToken → Authorize → dán token (không thêm chữ Bearer). Gọi GET /cinema/auth/me để xác nhận tài khoản.
3. Dùng ID thật trả về từ movies → cinemas → rooms → showtimes → seats. Ngày lọc showtimes là UTC; giờ hiển thị Việt Nam là UTC+7. Khi tạo suất, thay startsAt mẫu bằng thời điểm tương lai.
4. CUSTOMER gọi holds với các seatIds thuộc đúng suất. Mỗi ý định đặt vé/thanh toán dùng Idempotency-Key riêng; khi retry giữ nguyên key và payload. Ghế không khả dụng trả 409; audit thất bại vẫn được giữ.
5. Đọc booking, payment status và tickets. paymentUrl chứa đường dẫn đã ký để mở checkout trên điện thoại. QR vé xuất hiện sau khi backend phát hành vé.
6. ADMIN nhập username cấu hình vào trường email của POST /cinema/auth/login, chọn accountType=ADMIN. Dán data.accessToken vào Authorize → CinemaBearer để gọi GET /admin/dashboard. JWT Cinema có hiệu lực 900 giây. POST /auth/login cấp JWT riêng cho CMS. Đăng ký công khai luôn tạo CUSTOMER.

Chạy thử trên PostgreSQL cô lập. VNPAY dùng GET IPN có chữ ký HMAC-SHA512 và Return URL chỉ đọc. Kiểm tra vé sau khi có IPN thật từ Sandbox. Simulator chỉ dành cho development/test.

Tiền VND dùng chuỗi decimal chính xác (ví dụ "75000.00"); BIGINT, gồm ticket ID, là chuỗi. expiresAt có thể null. Thời gian giữ ghế mặc định 10 phút, cấu hình từ 5 đến 10 phút. Lỗi 401: token thiếu/hết hạn; 403: sai quyền; 409: xung đột; 503: Backend/database/provider chưa sẵn sàng.`,
        },
        servers: swaggerServers(environment),
        tags: [
            'Authentication',
            'Movies',
            'Cinemas',
            'Screening Rooms',
            'Showtimes',
            'Seat Reservations',
            'Bookings',
            'Payments',
            'Tickets',
            'Admin Dashboard',
            'Transaction Monitoring',
        ].map((name) => ({ name })),
        paths,
        components: {
            securitySchemes: {
                ...legacy.components.securitySchemes,
                CinemaBearer: {
                    type: 'http',
                    scheme: 'bearer',
                    bearerFormat: 'JWT',
                    description:
                        'Cinema token issued by /cinema/auth/login or register; never a legacy /auth/login token.',
                },
            },
            schemas: { ...legacy.components.schemas, ...cinemaSchemas },
        },
    };
}
