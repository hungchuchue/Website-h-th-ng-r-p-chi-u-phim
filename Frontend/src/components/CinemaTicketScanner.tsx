import { useEffect, useRef, useState } from 'react';
import { cinemaApi } from '../lib/cinema-api';
import { useCinemaAuth } from '../hooks/useCinemaAuth';
import type { TicketCheck } from '../lib/cinema-schemas';
import { formatDate, formatTime } from '../utils/cinema-time';
import { StatusBadge } from './CinemaUi';

interface QrDetector { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }
interface QrConstructor { new(options: { formats: string[] }): QrDetector; getSupportedFormats(): Promise<string[]> }
declare global { interface Window { BarcodeDetector?: QrConstructor } }
export function CinemaTicketScanner() {
  const { token } = useCinemaAuth();
  const [value, setValue] = useState('');
  const [result, setResult] = useState<TicketCheck | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const intent = useRef<{ qrToken: string } | { ticketCode: string } | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);
  useEffect(() => {
    if (!camera) return;
    let stopped = false, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { stopped = true; if (timer) clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); };
    const hidden = () => { if (document.hidden) { stop(); setCamera(false); } };
    document.addEventListener('visibilitychange', hidden);
    void (async () => {
      try {
        const Detector = window.BarcodeDetector;
        if (!window.isSecureContext || !Detector || !(await Detector.getSupportedFormats()).includes('qr_code')) throw new Error('Trình duyệt chưa hỗ trợ quét QR bằng camera. Hãy nhập mã vé bên dưới.');
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) { stop(); return; }
        if (!video.current) { stop(); return; }
        video.current.srcObject = stream; await video.current.play();
        const detector = new Detector({ formats: ['qr_code'] });
        const scan = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            if (stopped) return;
            const code = codes[0]?.rawValue;
            if (code) { setValue(code); setResult(null); intent.current = null; setMessage('Đã đọc QR. Nhấn Kiểm tra vé để xác minh.'); stop(); setCamera(false); return; }
            timer = setTimeout(() => void scan(), 350);
          } catch { stop(); setCamera(false); setMessage('Không đọc được camera. Hãy nhập mã vé.'); }
        };
        void scan();
      } catch (error) { stop(); if (!document.hidden) { setCamera(false); setMessage(error instanceof Error ? error.message : 'Không mở được camera. Hãy nhập mã vé.'); } }
    })();
    return () => { stop(); document.removeEventListener('visibilitychange', hidden); };
  }, [camera]);
  async function submit(consume: boolean) {
    if (busy) return;
    const lookup = consume ? intent.current : (/^VE-/.test(value.trim()) ? { ticketCode: value.trim() } : { qrToken: value.trim() });
    if (!lookup) return;
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const version = ++revision.current;
    setBusy(true); setMessage(''); setCamera(false); setResult(null);
    try {
      const response = consume ? await cinemaApi.checkinTicket(lookup, { token, signal: controller.signal }) : await cinemaApi.verifyTicket(lookup, { token, signal: controller.signal });
      if (revision.current !== version) return;
      setResult(response.data); intent.current = consume ? null : lookup;
      setMessage(response.data.message);
    } catch (error) {
      if (revision.current === version && !controller.signal.aborted) { intent.current = null; setMessage(error instanceof Error ? error.message : 'Không kiểm tra được vé. Tra cứu lại trước khi xác nhận.'); }
    } finally { if (revision.current === version) setBusy(false); }
  }
  return <section className="c-card c-ticket-scanner"><h2>Soát vé tại rạp</h2><p className="c-muted">Chỉ ADMIN được xác nhận. Nhận khách từ 30 phút trước giờ chiếu đến khi suất chiếu kết thúc.</p>
    <div className="c-actions"><button className="c-button c-secondary" disabled={busy} onClick={() => { setMessage(''); setResult(null); intent.current = null; setCamera(!camera); }}>{camera ? 'Tắt camera' : 'Quét QR bằng camera'}</button></div>
    {camera && <video ref={video} muted playsInline className="c-scanner-video" aria-label="Camera quét QR vé" />}
    <form onSubmit={e => { e.preventDefault(); void submit(false); }}><label className="c-field">Mã vé hoặc nội dung QR<input autoComplete="off" maxLength={80} value={value} disabled={busy || camera} onChange={e => { setValue(e.target.value); setResult(null); setMessage(''); intent.current = null; }} placeholder="VE-… hoặc QR token của vé đã phát hành" required /></label><button className="c-button" disabled={busy || camera}>{busy ? 'Đang kiểm tra…' : 'Kiểm tra vé'}</button></form>
    {message && <p role="status" className="c-scanner-message">{message}</p>}
    {result && <><dl className="c-detail-list"><div><dt>Phim</dt><dd>{result.movieTitle}</dd></div><div><dt>Rạp / Phòng</dt><dd>{result.cinemaName} / {result.roomName}</dd></div><div><dt>Suất chiếu</dt><dd>{formatTime(result.startsAt)} · {formatDate(result.startsAt)}</dd></div><div><dt>Ghế / Mã vé</dt><dd>{result.seatName} · {result.ticketCode}</dd></div><div><dt>Mã đặt vé</dt><dd>{result.bookingCode}</dd></div><div><dt>Trạng thái</dt><dd><StatusBadge status={result.status} /></dd></div></dl>{result.eligible && <button className="c-button" disabled={busy} onClick={() => void submit(true)}>Xác nhận cho khách vào rạp</button>}</>}
  </section>;
}
