import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';
import { bookingInfoQr, paymentQrUrl } from '../utils/cinema-payment-qr.ts';

export function CinemaPaymentQr({ url, simulation, active, bookingCode }: { url: string | null; simulation: boolean; active: boolean; bookingCode: string }) {
  const paymentUrl = paymentQrUrl(url, simulation, active);
  const informational = import.meta.env.DEV && simulation && !paymentUrl && active;
  const payload = paymentUrl ?? (informational ? bookingInfoQr(bookingCode) : null);
  const [image, setImage] = useState<{ payload: string; data: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setImage(null); setFailed(false);
    if (payload) void QRCode.toDataURL(payload, { width: 280, margin: 4, errorCorrectionLevel: 'M' })
      .then((data) => { if (current) setImage({ payload, data }); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [payload]);
  return <div className="c-payment-qr">
    <strong>{informational ? 'QR thông tin đơn hàng' : 'QR mở trang thanh toán'}</strong>
    {payload && image?.payload === payload
      ? <img src={image.data} width={280} height={280} alt={informational ? 'Quét QR để đọc mã đơn hàng thử nghiệm, không chuyển tiền' : 'Quét mã QR để mở trang thanh toán của đơn hàng'} />
      : <div className="c-payment-qr-empty"><QrCode size={44} aria-hidden="true" /><p role="status">{payload ? failed ? 'Không thể tạo QR. Bạn có thể mở trang thanh toán bên dưới.' : 'Đang tạo mã QR…' : !active ? 'Mã QR chỉ khả dụng khi đơn hàng còn thời gian thanh toán.' : simulation ? 'Chế độ thử nghiệm chưa cung cấp QR chuyển tiền.' : 'Bắt đầu thanh toán để nhận mã QR từ hệ thống.'}</p></div>}
    {informational && <strong className="c-qr-demo-label">KHÔNG CHUYỂN TIỀN · KHÔNG PHẢI VÉ</strong>}
    <small>{informational ? 'Mã chỉ chứa thông tin đơn hàng thử nghiệm. Quét mã không xác nhận thanh toán hoặc phát hành vé.' : payload ? 'Quét bằng camera điện thoại để mở cổng thanh toán. Chỉ xác nhận sau khi kiểm tra thông tin đơn hàng.' : 'Không có giao dịch chuyển tiền từ ô thông tin này.'}</small>
  </div>;
}
