import { z } from 'zod';
import { apiEnvelopeSchema, type ApiEnvelope } from './cinema-schemas.ts';

export type CinemaApiErrorKind = 'http' | 'network' | 'timeout' | 'aborted' | 'schema' | 'config';
interface CinemaApiErrorDetails {
  status?: number;
  kind: CinemaApiErrorKind;
  retryAfterMs?: number;
  correlationId?: string;
  backendMessage?: string;
}
export class CinemaApiError extends Error {
  readonly status: number;
  readonly kind: CinemaApiErrorKind;
  readonly retryAfterMs: number;
  readonly correlationId: string;
  readonly backendMessage?: string;
  constructor(message: string, details: CinemaApiErrorDetails) {
    super(message);
    this.name = 'CinemaApiError';
    this.status = details.status ?? 0;
    this.kind = details.kind;
    this.retryAfterMs = details.retryAfterMs ?? 0;
    this.correlationId = details.correlationId ?? '';
    this.backendMessage = details.backendMessage;
  }
}
export interface CinemaApiContext { token?: string; signal?: AbortSignal }
export interface CinemaRequestOptions extends CinemaApiContext {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: object;
  idempotencyKey?: string;
}
interface CinemaBaseConfiguration { development: boolean; configuredBase?: string; pageProtocol?: string }
export function resolveCinemaApiBase(configuration: CinemaBaseConfiguration): string {
  if (configuration.development) return '/__cinema_api/api/v1';
  const configured = configuration.configuredBase?.trim();
  if (!configured) throw new CinemaApiError('Chưa cấu hình địa chỉ API Cinema.', { kind: 'config' });
  let url: URL;
  try { url = new URL(configured); }
  catch { throw new CinemaApiError('Địa chỉ API Cinema phải là URL HTTP hoặc HTTPS đầy đủ.', { kind: 'config' }); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new CinemaApiError('Cấu hình địa chỉ API Cinema không hợp lệ.', { kind: 'config' });
  }
  if (configuration.pageProtocol === 'https:' && url.protocol !== 'https:') {
    throw new CinemaApiError('Website HTTPS cần kết nối API Cinema qua HTTPS.', { kind: 'config' });
  }
  const base = url.href.replace(/\/+$/, '');
  return base.endsWith('/api/v1') ? base : `${base}/api/v1`;
}
function defaultBase(): string {
  const environment = typeof import.meta.env === 'undefined' ? undefined : import.meta.env;
  return resolveCinemaApiBase({
    development: environment?.DEV === true,
    configuredBase: environment?.VITE_CINEMA_API_BASE_URL,
    pageProtocol: typeof window === 'undefined' ? undefined : window.location.protocol,
  });
}
export function parseRetryAfter(value: string | null, now = Date.now()): number {
  if (!value) return 0;
  if (/^\d+(?:\.\d+)?$/.test(value.trim())) {
    const milliseconds = Number(value) * 1000;
    return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
  }
  const deadline = Date.parse(value);
  return Number.isFinite(deadline) ? Math.max(0, deadline - now) : 0;
}
const errorEnvelopeSchema = z.object({ message: z.string() });
function localizedHttpMessage(status: number, authenticated: boolean): string {
  switch (status) {
    case 400: return 'Thông tin yêu cầu chưa hợp lệ. Vui lòng kiểm tra dữ liệu đã nhập (400).';
    case 401: return authenticated
      ? 'Phiên đăng nhập Cinema đã hết hạn hoặc không còn hợp lệ. Vui lòng đăng nhập lại (401).'
      : 'Email hoặc mật khẩu Cinema không đúng. Vui lòng kiểm tra và đăng nhập lại (401).';
    case 403: return 'Tài khoản Cinema không có quyền thực hiện thao tác này (403).';
    case 404: return 'Không tìm thấy tài nguyên Cinema hoặc bạn không có quyền xem (404).';
    case 409: return 'Yêu cầu xung đột với trạng thái giao dịch hiện tại. Vui lòng kiểm tra lại thông tin trước khi thử lại (409).';
    case 422: return 'Yêu cầu chưa thể xử lý. Vui lòng kiểm tra thông tin đặt vé (422).';
    case 429: return 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng chờ trước khi thử lại (429).';
    case 503: return 'Hệ thống Cinema tạm thời không sẵn sàng. Vui lòng thử lại sau (503).';
    default: return status >= 500
      ? `Hệ thống Cinema gặp lỗi. Vui lòng thử lại sau (${status}).`
      : `API Cinema trả về lỗi (${status}).`;
  }
}
function classifyHttpFailure(status: number, authenticated: boolean, backendMessage: string | undefined, path: string, method: string, proxyError: string | null): { kind: CinemaApiErrorKind; message: string } {
  if (['/cinema/tickets/verify', '/cinema/tickets/check-in'].includes(path) && backendMessage && [400,404,409].includes(status)) {
    const allowed = ['Nhập một mã QR vé hoặc mã vé hợp lệ.', 'Không tìm thấy vé hoặc mã QR không hợp lệ.', 'Vé này đã được sử dụng.', 'Vé đã bị hủy và không còn hiệu lực.', 'Đặt vé chưa được xác nhận thanh toán.', 'Thông tin suất chiếu hoặc rạp không còn hợp lệ.', 'Chưa đến giờ hoặc đã hết thời gian soát vé.', 'Vé đã được sử dụng hoặc đã hết thời gian soát vé.'];
    if (allowed.includes(backendMessage)) return { kind: 'http', message: backendMessage };
  }
  if (status === 503 && backendMessage === 'Payment simulator is available only in development/test with a dedicated 32-byte secret.') return { kind: 'config', message: 'Thanh toán thử nghiệm chưa được cấu hình trên Backend. Đơn hàng chưa được thanh toán; vui lòng liên hệ quản trị viên.' };
  if (status === 503 && proxyError === 'upstream-unavailable' && backendMessage === 'Cinema backend connection is unavailable.') {
    return { kind: 'network', message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại sau.' };
  }
  if (status === 503 && backendMessage === 'Cinema booking/catalog storage is not configured. Account registration and login remain available.') {
    return { kind: 'config', message: 'Dữ liệu phim và đặt vé chưa được cấu hình. Bạn vẫn có thể đăng ký và đăng nhập tài khoản (503).' };
  }
  if (status === 409 && method === 'POST' && path === '/cinema/auth/register' && backendMessage === 'An account with this email already exists.') {
    return { kind: 'http', message: 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác (409).' };
  }
  return { kind: 'http', message: localizedHttpMessage(status, authenticated) };
}
interface TransportConfiguration { baseUrl: string | (() => string); fetch?: typeof fetch; timeoutMs?: number }
export function createCinemaTransport(configuration: TransportConfiguration) {
  return async function request<T>(path: string, schema: z.ZodType<T>, options: CinemaRequestOptions = {}): Promise<ApiEnvelope<T>> {
    const base = typeof configuration.baseUrl === 'string' ? configuration.baseUrl : configuration.baseUrl();
    if (!path.startsWith('/') || path.startsWith('//')) throw new CinemaApiError('Đường dẫn API Cinema không hợp lệ.', { kind: 'config' });
    const correlationId = globalThis.crypto?.randomUUID?.() ?? `cinema-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, configuration.timeoutMs ?? 30000);
    try {
      if (controller.signal.aborted) throw new CinemaApiError('Yêu cầu đã được hủy.', { kind: 'aborted', correlationId });
      const headers = new Headers({ 'Accept': 'application/json', 'X-Correlation-Id': correlationId });
      if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
      if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
      if (options.body !== undefined) headers.set('Content-Type', 'application/json');
      const response = await (configuration.fetch ?? globalThis.fetch)(`${base}${path}`, {
        method: options.method ?? 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal, credentials: 'omit', cache: 'no-store', redirect: 'error',
      });
      const responseCorrelation = response.headers.get('X-Correlation-Id') || correlationId;
      const retryAfterMs = parseRetryAfter(response.headers.get('Retry-After'));
      const raw = await response.text();
      if (response.status === 401 && options.token && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('cinema:unauthorized'));
      }
      let payload: unknown;
      try { payload = JSON.parse(raw); }
      catch {
        if (!response.ok) throw new CinemaApiError(localizedHttpMessage(response.status, !!options.token), { kind: 'http', status: response.status, correlationId: responseCorrelation, retryAfterMs });
        throw new CinemaApiError('API Cinema trả về dữ liệu không hợp lệ.', { kind: 'schema', status: response.status, correlationId: responseCorrelation });
      }
      if (!response.ok) {
        const error = errorEnvelopeSchema.safeParse(payload);
        const backendMessage = error.success ? error.data.message : undefined;
        const classified = classifyHttpFailure(response.status, !!options.token, backendMessage, path, options.method ?? 'GET', response.headers.get('X-Cinema-Proxy-Error'));
        throw new CinemaApiError(classified.message, { kind: classified.kind, status: response.status, correlationId: responseCorrelation, retryAfterMs, backendMessage });
      }
      const parsed = apiEnvelopeSchema(schema).safeParse(payload);
      if (!parsed.success || parsed.data.code !== response.status) throw new CinemaApiError('Dữ liệu API Cinema không khớp hợp đồng đã công bố.', { kind: 'schema', status: response.status, correlationId: responseCorrelation });
      return parsed.data;
    } catch (failure: unknown) {
      if (failure instanceof CinemaApiError) throw failure;
      if (options.signal?.aborted) throw new CinemaApiError('Yêu cầu đã được hủy.', { kind: 'aborted', correlationId });
      if (timedOut) throw new CinemaApiError('API Cinema chưa phản hồi sau 30 giây. Vui lòng thử lại.', { kind: 'timeout', correlationId });
      throw new CinemaApiError('Không thể kết nối đến máy chủ. Vui lòng thử lại sau.', { kind: 'network', correlationId });
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  };
}
export const cinemaRequest = createCinemaTransport({ baseUrl: defaultBase });
