export function paymentQrUrl(url: string | null, simulation: boolean, active: boolean): string | null {
  if (!active || simulation || !url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return parsed.href;
  } catch { return null; }
}

// Plain text only: this is neither a bank payment payload nor an issued ticket.
export function bookingInfoQr(bookingCode: string): string {
  return `TROOND CINEMA\nTHONG TIN DON HANG (DEV)\nMa dat ve: ${bookingCode}\nKHONG DUNG DE THANH TOAN HOAC VAO RAP.\nQuet ma khong thay doi trang thai dat ve.`;
}
