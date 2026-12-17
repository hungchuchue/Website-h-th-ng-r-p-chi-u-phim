# Test API TROOND Cinema bằng Swagger

Swagger Cinema: **http://127.0.0.1:3003/api/v1/cinema/docs/**

OpenAPI JSON: http://127.0.0.1:3003/api/v1/cinema/openapi.json

`/api-docs` là Swagger CMS cũ. Swagger Cinema có 30 operation, sinh từ cùng bảng
contract mà Express dùng để đăng ký route. URL server `/api/v1` dùng cùng origin
với trang Swagger: mở trực tiếp Backend 3003, không mở qua cổng Frontend.

## Chạy

Nếu Backend đã chạy, dùng luôn URL trên. Khi cần chạy lại, dừng phiên cũ rồi chạy:

```sh
cd "/Users/redstore/Documents/Website-h-th-ng-r-p-chi-u-phim/Backend"
npm run dev
```

Helper dùng branch dev `br-blue-bar-b4hrsy8g`, không ghi `.env`, không chạy
migration và không bật worker nền. Không dùng production để thử các POST/PATCH.

## Thứ tự thao tác

1. **Movies → GET /movies → Try it out**: `page=1`, `limit=8`,
   `status=DANG_CHIEU` → **Execute**. Xem `Response body`, `Response code` và
   `Request URL`. Hai bản ghi TEST-NEON hiện có là dữ liệu kiểm thử đã lưu trên dev.
   Kết quả rỗng `data: []`, `pagination.total: 0` vẫn là HTTP 200 hợp lệ.
2. **Authentication → POST /cinema/auth/register**: dùng email mới của bạn,
   mật khẩu 12–128 ký tự và displayName. Kỳ vọng 201; email trùng trả 409.
   Đăng ký công khai chỉ tạo CUSTOMER. Bước đăng ký tạo bản ghi thật trên dev.
3. **POST /cinema/auth/login**: email/mật khẩu tài khoản đã có,
   `accountType: "CUSTOMER"` hoặc `"ADMIN"` đúng với tài khoản.
4. Sao chép `data.accessToken` → nút **Authorize** → dán token,
   không thêm tiền tố `Bearer` → **Authorize** → **Close**.
   Gọi **GET /cinema/auth/me**, kiểm tra role. Token không được lưu bền trong Swagger.
5. Lấy ID thật từ **movies → cinemas → rooms → showtimes → seats**.
   Không dùng ID mẫu 15 nếu DB không có. Query `date` là ngày UTC;
   suất cũ có thể không xuất hiện vì API chỉ trả suất sắp tới đang mở bán.
6. CUSTOMER gọi **POST /bookings/holds**, chọn seatIds của đúng showtime.
   Điền `Idempotency-Key` mới cho một ý định đặt vé; retry dùng lại đúng key/body.
   Thành công 201, replay 200; ghế không khả dụng 409 và vẫn giữ audit thất bại.
7. Đọc **GET /bookings/{id}**, rồi **POST /bookings/{id}/payments** với
   idempotency key riêng cho thanh toán. Tiền do Backend tính, không nhập tổng tiền
   tùy ý. `paymentUrl: null` không có nghĩa đã thanh toán.
8. Đọc **payments/status**, **tickets**, **my-history** để theo dõi trạng thái.
   Vé chỉ có sau khi Backend xác minh thanh toán và phát hành thành công.
9. ADMIN đăng nhập bằng tài khoản ADMIN đã được cấp, đổi token trong Authorize,
   thử dashboard, catalog và monitoring. CUSTOMER gọi `/admin` phải trả 403.

Callback simulator cần HMAC và timestamp hợp lệ từ công cụ Backend. Ví dụ trong
Swagger không có chữ ký thật. Không đưa secret vào Swagger; nếu môi trường chưa
cấu hình simulator/gateway thì kiểm thử thanh toán cuối luồng là BLOCKED.

Tiền là chuỗi decimal như `"75000.00"`; ticket ID/BIGINT là chuỗi, không ép Number.
`expiresAt: null` không tạo thời hạn giữ ghế. PostgreSQL dùng trạng thái phim
`NGUNG`; `NGUNG_CHIEU` chỉ phục vụ adapter SQL Server cũ. Khi tạo suất chiếu,
thay ngày ví dụ bằng ngày tương lai và dùng phim/phòng thật trên dev.

## Kết quả kiểm tra ngày 04/11/2026

| Kiểm tra | Kết quả |
|---|---|
| OpenAPI khớp route Express | PASS — 30 operation, references hợp lệ |
| HTML, CSS và 3 JavaScript assets của Swagger | HTTP 200 |
| GET movies trên Neon dev | HTTP 200, 2 bản ghi |
| Query status không hợp lệ / ID phim không tồn tại | HTTP 400 / 404 |
| Thiếu token: me và admin/dashboard | HTTP 401 |
| Login CUSTOMER và me với tài khoản dev hiện có | HTTP 200 |
| CUSTOMER gọi admin/dashboard | HTTP 403 |
| Test HTTP/Swagger | 5 PASS, 0 FAIL |
| TypeScript cấu hình test | PASS |

Kiểm tra trên là HTTP và contract, chưa phải thao tác nút Try it out qua browser.
Không chạy lại giao dịch đặt vé/thanh toán, không tạo tài khoản hoặc ghi dữ liệu
nghiệp vụ trong lượt chỉnh Swagger này. Các endpoint ghi có tài liệu để test trên
dev nhưng không được tính là đã kiểm thử end-to-end trong lượt này.
