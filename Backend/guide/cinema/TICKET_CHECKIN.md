# Vé QR và soát vé — kết quả 04/11/2026

## Phạm vi và dữ liệu

Chỉ thử trên Neon `cinema-integration-dev-20261103`, branch `br-blue-bar-b4hrsy8g`, endpoint `ep-broad-star-b410ys0f`, database `neondb`. Đã đối chiếu branch qua Neon connector, host của launcher và bản ghi API/SQL. Không ghi production, không DDL hoặc sửa migrations; `public.users`, authentication, JWT, dependencies, `.env` và hai `dist` không thay đổi trong lượt này.

Thêm fixture dev: phòng 15, suất 43/44, booking 13/14. Booking 13 phát hành 4 vé qua callback simulator có chữ ký và outbox thật; booking 14 phát hành 1 vé sau kiểm thử phục hồi lỗi. Không chuyển tiền ngân hàng. Chỉ vé thuộc các fixture này được dùng/hủy/đổi thời gian để kiểm thử; không cập nhật vé khách thật.

## API và quy tắc

- `POST /api/v1/cinema/tickets/verify`: ADMIN; chỉ đọc kết quả, không tiêu thụ vé.
- `POST /api/v1/cinema/tickets/check-in`: ADMIN; xác nhận vào rạp đúng một lần.
- Body: **chỉ một** trường `qrToken` (64 ký tự hex từ vé) hoặc `ticketCode` (`VE-` + 32 hex). Không nhập QR thông tin đơn hàng/QR ngân hàng vào đây.
- Các API nhận vé hiện có giữ nguyên: `GET /api/v1/bookings/:id/tickets`, `GET /api/v1/tickets/:id`. Backend kiểm tra ownership CUSTOMER; ADMIN được kiểm tra nghiệp vụ.
- Thời gian cho vào rạp: `[giờ bắt đầu − 30 phút, giờ kết thúc)`, theo đồng hồ PostgreSQL. Suất đóng bán vẫn được nhận khách nếu chưa hủy. Rạp/phòng phải hoạt động, vé đúng suất/ghế/chi tiết đơn, đơn đã thanh toán và payment `THANH_CONG` đủ tiền.
- Khóa booking → ticket → suất/phòng/rạp/payment; điều kiện `HOP_LE` được kiểm tra lại khi UPDATE. Chỉ một transaction đổi sang `DA_SU_DUNG`. Vé dùng/hủy/ngoài giờ/đơn chưa trả tiền bị từ chối 409; không thấy vé 404; định dạng sai 400; thiếu token 401; CUSTOMER 403.
- Không trả QR token trong kết quả soát vé, không ghi token vào log. Log check-in thành công có ticket ID/ADMIN ID.
- `buoc_giao_dich` hiện chỉ chấp nhận GIU_GHE/THANH_TOAN/PHAT_HANH_VE/HOAN_TIEN. Không ghi sai bước để giả audit soát vé. Nếu cần audit ADMIN/time bền vững trong DB, cần phê duyệt migration bổ sung riêng; lượt này không thay constraint/schema.

## Cách thử

1. Backend: `cd Backend && npm run dev`; Frontend: `cd Frontend && npm run dev`. Tái sử dụng server đang chạy; Backend cổng 3003, Frontend 5173.
2. Swagger: http://localhost:3003/api/v1/cinema/docs/ . Đăng nhập Cinema CUSTOMER/ADMIN và dùng `accessToken` tương ứng với CinemaBearer; không dùng token CMS.
3. Khách chọn một **suất tương lai**, giữ ghế, nhấn Bắt đầu thanh toán. Trên dev, simulator trả payment reference và `paymentUrl:null`; không có chuyển tiền thật.
4. Trong thư mục Backend, dùng công cụ phía server để thử callback đã ký:
   ```sh
   node scripts/run-cinema-dev.cjs --simulate-payment --reference <paymentReference> --status SUCCESS
   ```
   Launcher chỉ chọn branch dev đã xác minh. Secret simulator riêng được tạo/đọc trong thư mục tạm riêng tư, không ghi vào `.env` hoặc chuyển cho trình duyệt. Công cụ dùng lại repository PostgreSQL, không chuyển sang SQL Server.
5. Khách mở Lịch sử đặt vé → Xem vé; C07 hiển thị poster, mã đơn, mã vé, ghế và QR của `cinema.ve`. Đã dùng/hủy thì không hiển thị QR vào rạp.
6. ADMIN mở http://localhost:5173/cinema/admin/bookings → Soát vé tại rạp. Quét QR nếu trình duyệt hỗ trợ hoặc nhập mã vé → Kiểm tra vé → đối chiếu thông tin → Xác nhận cho khách vào rạp. Xem trước không cho vào rạp tự động.
7. Quét lại phải hiện “Vé này đã được sử dụng.” và không có nút nhận khách lần hai.

Worker định kỳ đang tắt trong phiên dev hiện tại; callback vẫn thử phát hành ngay. Đã kiểm chứng recovery bằng một lượt worker có giới hạn. Nếu cần thử tự động retry liên tục, dừng Backend hiện có rồi chủ động chạy `CINEMA_WORKERS_ENABLED=true npm run dev` trên branch dev. Không mở thêm phiên trùng.

Ảnh lịch chiếu trống lúc 11:18 là do suất 11:00 đã bắt đầu và API chỉ liệt kê suất tương lai; chọn ngày/suất còn mở bán. Không tạo thêm lịch giả để che empty state.

## Bằng chứng nghiệm thu

| Hạng mục | Kết quả thực tế |
|---|---|
| CUSTOMER/ADMIN login, `/auth/me` | PASS |
| Ownership vé khách khác | PASS — 404 |
| CUSTOMER gọi check-in / không token | PASS — 403 / 401 |
| Sai định dạng / token không tồn tại | PASS — 400 / 404 |
| Callback sai chữ ký | PASS — 401, không phát hành vé |
| Callback hợp lệ → database → 4 vé C07 | PASS — simulator dev, không tiền thật |
| Retry callback/issuance | PASS — vẫn đúng 4 vé |
| QR giải mã từ screenshot React | PASS — 1 QR đọc được bằng macOS Vision, đối chiếu đúng ticket 6 trong Neon |
| ADMIN preview, xác nhận qua A15 | PASS — API ghi ticket 6 `DA_SU_DUNG`; tra lại UI báo đã sử dụng |
| Hai check-in đồng thời (QR và mã vé) | PASS — một HTTP 200, một HTTP 409 |
| Vé hủy, đã dùng, ngoài cửa sổ | PASS — 409, không cho vào lại |
| Outbox phát hành lỗi rồi recovery | PASS — booking 14 giữ `DA_BAN`, event `THAT_BAI`, retry thật phát hành đúng 1 vé |
| Frontend TypeScript | PASS |
| Backend test TypeScript (`tsconfig.test.json`) | PASS |
| Unit test check-in | PASS — 2 tests |
| Integration dev check-in | PASS — 1 test với các tình huống trên |
| Integration dev outbox recovery | PASS — 1 test riêng; lỗi phát hành được inject, SQL và dữ liệu Neon thật |
| Backend TypeScript toàn dự án | FAIL baseline — `src/middleware/requireAuth.ts:19` TS2769, `string \| undefined`; file Auth CMS không sửa |
| Quét camera thật | BLOCKED — chưa có kiểm chứng thiết bị/camera thực tế; nhập mã đã kiểm tra |
| Thanh toán ngân hàng / rollout production | BLOCKED — chưa có gateway thật và chưa triển khai production |
| Checksum `.env` và hai `dist` | PASS — không đổi |

Camera dùng BarcodeDetector khi có hỗ trợ QR và secure context; không thêm dependency. Camera dừng khi tắt, ẩn tab hoặc rời trang. Tài liệu tính tương thích: https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector .

## File tạo/sửa trong lượt này

Backend:
- `src/types/cinema.checkin.types.ts` (mới)
- `src/repositories/cinema.postgres-checkin.repository.ts` (mới)
- `src/services/cinema.checkin.service.ts` (mới)
- `src/routes/cinema.tickets.routes.ts`
- `src/types/cinema.service.types.ts`
- `src/config/cinema.contracts.ts`
- `src/config/cinema.openapi.ts`
- `scripts/run-cinema-dev.cjs`
- `src/scripts/cinema.simulate-payment.ts`
- `tests/cinema/unit/checkin.test.ts` (mới)
- `tests/cinema/integration/checkin-live.test.ts` (mới)
- `guide/cinema/TICKET_CHECKIN.md` (báo cáo này)

Frontend:
- `src/components/CinemaTicketScanner.tsx` (mới)
- `src/pages/CinemaAdminOperations.tsx`
- `src/pages/CinemaTicketsPage.tsx`
- `src/lib/cinema-api.ts`
- `src/lib/cinema-schemas.ts`
- `src/lib/cinema-transport.ts`
- `src/cinema-booking.css`

Các thay đổi từ những lượt trước trong working tree được giữ nguyên; danh sách trên không phải toàn bộ Git diff tích lũy.
