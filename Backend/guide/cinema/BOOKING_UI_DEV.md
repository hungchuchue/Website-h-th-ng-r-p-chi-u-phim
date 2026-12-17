# Kiểm tra giao diện đặt vé — 04/11/2026

## Phạm vi dữ liệu

Chỉ cập nhật nhánh Neon `cinema-integration-dev-20261103` (`br-blue-bar-b4hrsy8g`). Không cập nhật production hoặc schema.

- Rạp 1: CGV Vincom Thái Nguyên — Tầng 4, Vincom Plaza Thái Nguyên, 286 Lương Ngọc Quyến, phường Phan Đình Phùng, Thái Nguyên.
- Rạp 2: CGV Vincom Bà Triệu — Tầng 6, Vincom Center Bà Triệu, 191 Bà Triệu, phường Hai Bà Trưng, Hà Nội.
- Giữ nguyên ID và liên kết lịch sử khi thay tên/địa chỉ TEST-NEON.
- Tạo 4 phòng kiểm thử, mỗi phòng 80 ghế A1–H10; 32 suất chiếu cho ngày 04–05/11/2026 qua API quản trị. Chi tiết trong hai file `seat-layout*-dev.json` cùng thư mục.
- Tên và địa chỉ tham khảo địa điểm thật; phòng và lịch chiếu là dữ liệu trải nghiệm trên dev, không phải lịch thương mại của CGV. Giao diện hiển thị thông báo này.

Nguồn địa chỉ: https://vincom.com.vn/vincom-plaza-thai-nguyen/gioi-thieu và https://vincom.com.vn/vincom-center-ba-trieu/gioi-thieu .

## Kết quả

| Kiểm tra | Kết quả |
|---|---|
| TypeScript Frontend `npm run typecheck` | PASS |
| `node --test tests/cinema-seat-payment.test.mjs` | PASS — 4 tests, 0 failures |
| Chọn rạp/địa chỉ, ngày, suất chiếu qua giao diện | PASS |
| 80 ghế thực tế từ API, chọn E6/E7 | PASS — 2 ghế, 150.000đ |
| Giữ ghế qua Backend và chuyển trang thanh toán | PASS — booking 11, countdown 7 phút |
| QR thông tin đơn hàng trên dev | PASS — tạo cục bộ, hiển thị rõ không chuyển tiền/không phải vé |
| QR thanh toán chuyển tiền thật | BLOCKED — chưa có gateway/tài khoản nhận tiền được xác nhận |
| `.env` và hai `dist` so với checksum trước thao tác | PASS — không thay đổi |

Không tự xác nhận thanh toán hoặc phát hành vé. Mã QR thông tin không thay đổi trạng thái đơn hàng. Khi Backend cung cấp URL thanh toán HTTPS hợp lệ và giao dịch còn hiệu lực, thành phần QR hỗ trợ biểu diễn URL đó. Không tạo QR thanh toán từ simulator `paymentUrl:null`.

## File giao diện trong lượt này

- `Frontend/src/utils/cinema-payment-qr.ts`
- `Frontend/src/utils/cinema-seats.ts`
- `Frontend/src/components/CinemaPaymentQr.tsx`
- `Frontend/src/components/CinemaUi.tsx`
- `Frontend/src/pages/CinemaSchedulePage.tsx`
- `Frontend/src/pages/CinemaSeatsPage.tsx`
- `Frontend/src/pages/CinemaPaymentPage.tsx`
- `Frontend/src/cinema-booking.css`
- `Frontend/tests/cinema-seat-payment.test.mjs`

Mở giao diện: http://localhost:5173/cinema . Backend và Swagger Cinema tiếp tục dùng cổng 3003.
