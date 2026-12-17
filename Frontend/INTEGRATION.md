# TROOND Cinema — tích hợp và nghiệm thu

Frontend hiện chỉ chạy **TROOND Cinema**. Theo yêu cầu mới nhất của người dùng, mã CMS cũ đã được gỡ; `/` và `/index.html` chuyển thẳng tới `/cinema`, giữ nguyên đủ 15 route Cinema. Yêu cầu giữ CMS ở `/` trong kế hoạch cũ đã được thay thế rõ ràng bởi yêu cầu này.

Backend, `.env`, database, migrations và hai thư mục `dist` tiếp tục được giữ nguyên. Các kết quả nghiệp vụ gần nhất vẫn **BLOCKED** vì 30 operation Cinema trả HTML `404`; giao diện chạy được không chứng minh đặt vé/thanh toán thật hoặc toàn bộ mục tiêu kiến trúc đã hoàn thành.

## Gỡ CMS theo yêu cầu mới nhất

Trước khi gỡ, nguồn được sao lưu riêng tại `/private/tmp/troond-before-cms-removal-ugsng566`. Đã gỡ 17 file nguồn CMS và ảnh `public/stack.png`:

- `src/App.tsx`, `src/styles.css`.
- `src/components/{CmsLayout,EntityRows,FormActions,ModalDialog,Panel,ToastMessage}.tsx`.
- `src/pages/{ContentsPage,LevelsPage,LockscreenPage,LoginPage,TopicsPage}.tsx`.
- `src/hooks/useCmsController.ts`, `src/lib/api.ts`, `src/lib/types.ts`, `src/utils/cms.ts`.
- `public/stack.png`.

`src/main.tsx` chỉ mount `CinemaApp`; HTML dùng tiếng Việt, tiêu đề TROOND và favicon `public/troond.svg`. Font và reset `html/body` cần thiết đã chuyển vào `cinema.css`. Giữ `src/vite-env.d.ts` vì đây là khai báo Vite dùng chung, không phải mã CMS.

Verifier dùng allowlist chính xác của 18 mục được phép gỡ, yêu cầu chúng không còn tồn tại, kiểm tra nguồn dùng chung còn lại và tiếp tục kiểm tra toàn bộ Backend, hai `.env`, hai `dist`, dependency declarations và script gốc. Kết quả mới dùng các mục `cms_removal` và `retained_shared_source`; không còn báo cáo bảo toàn mã CMS đã được yêu cầu xóa.

**Lưu ý artifact cũ:** do phải giữ nguyên `Frontend/dist`, thư mục này vẫn chứa bản build CMS lịch sử. Dùng `npm run dev` để xem Cinema hiện tại; `npm run preview` hoặc hosting trực tiếp `dist` cũ có thể vẫn hiển thị CMS. Build kiểm tra Cinema tiếp tục xuất ra thư mục khác, không ghi đè `dist`.

## Nguồn hợp đồng và baseline lịch sử

Đã đọc `Backend/src/routes/index.ts`, `cinema.routes.ts`, các route handler Cinema, `config/cinema.contracts.ts`, `config/cinema.openapi.ts`, DTO và service. Express gắn các route nghiệp vụ dưới `/api/v1`; chỉ auth và tài liệu có thêm `/cinema`.

Các hàng trong bảng dưới là bằng chứng lịch sử trước khi gỡ CMS, không phải xác nhận CMS còn chạy trong frontend hiện tại. Baseline trước tích hợp được lưu ngoài repository tại đường dẫn ghi trong `/private/tmp/troond-cinema-baseline-path.txt`. Bản sao có cả nguồn chưa được Git theo dõi; manifest SHA-256 gồm các file nguồn và hai `dist`, không gồm dependencies. Không đưa nội dung `.env` hoặc credentials vào báo cáo.

| Kiểm tra ban đầu | Bằng chứng | Kết quả và giới hạn |
|---|---|---|
| Tên thư mục | Tên trong cây thư mục là `Frontend` | Đã xác minh |
| Entry Vite | Không có `Frontend/index.html`, không thấy lịch sử Git cho đường dẫn này | Tạo entry tối thiểu, giữ metadata CMS từ bản HTML đã build; không sửa `dist` |
| Dependencies | Lockfile ban đầu `packages:{}`, thư mục `.bin` trống | Cài theo các version range sẵn có; thêm đúng `zod`, `qrcode`, `@types/qrcode` |
| Node/npm | Node `24.14.0`, npm `11.9.0` | Native Node đã chạy smoke test với TypeScript erasable hiện có; không đồng nghĩa toàn bộ JSX được Node thực thi trực tiếp |
| CMS trước Cinema | TypeScript `--noEmit` qua; trình duyệt hiển thị trang đăng nhập; Console không có lỗi ở baseline | **UI baseline PASS**; đăng nhập/CRUD với backend CMS còn **BLOCKED** |
| Backend | `http://127.0.0.1:3002/health` và `/api/v1/cinema/openapi.json` trả `200`; OpenAPI có 30 operations | Docs/health hoạt động; không chứng minh SQL Server hoặc API nghiệp vụ hoạt động |
| Cinema nghiệp vụ | Ban đầu GET movies trả HTML `404`; kiểm tra cuối đã probe đúng method/path của cả 30 operation qua Vite proxy | **Backend integration BLOCKED** — xem [api-runtime.json](verification/api-runtime.json) |

Các version range gốc được giữ nguyên. Vì lockfile cũ không ghi dependency graph, việc cài đặt xác lập lần đầu các phiên bản cụ thể phù hợp range; không thể khẳng định chúng giống một máy cũ không được cung cấp lockfile đầy đủ.

## Chạy và cấu hình

```sh
cd Frontend
npm run typecheck
npm test
npm run dev -- --host 127.0.0.1
```

Mở URL do Vite in ra (thường `http://127.0.0.1:5173/`); trang gốc hiện chuyển tới `/cinema`. Khi cổng bận, dùng cổng thực tế của tiến trình đang chạy. Output startup của lượt kiểm thử tích hợp trước khi gỡ CMS (log đầy đủ tại [dev-server.log](verification/dev-server.log); lượt chẩn đoán dùng `DEBUG=vite:proxy`):

```text
> web chieu phim@0.1.0 dev
> vite --host 127.0.0.1

VITE v7.3.7 ready
➜ Local: http://127.0.0.1:5173/
```

- Client CMS đã bị gỡ. Giá trị `VITE_API_BASE_URL` cũ có thể còn trong `.env` nhưng Cinema không sử dụng nó; không sửa `.env` để xóa giá trị này.
- Development Cinema chỉ gọi `/__cinema_api/api/v1/...` trên origin Vite. Vite dùng `VITE_CINEMA_API_BASE_URL` làm upstream, mặc định Backend cổng đã xác minh `3002`, bỏ riêng prefix `/__cinema_api`. Browser không gọi trực tiếp `localhost:3002` khi chạy development.
- `.env.example` chỉ là mẫu; không sao chép đè `.env`. Không khai báo JWT secret, HMAC secret hoặc SQL credentials dưới `VITE_*`.
- Production cần API endpoint được cấu hình thật; trang HTTPS phải dùng API HTTPS. Vite development proxy không tồn tại trong bản build.
- `Caddyfile.example` là cấu hình triển khai mẫu chưa được áp dụng hoặc xác minh bằng server Caddy. Các handle API/proxy/health đứng trước SPA fallback; `FRONTEND_BUILD_ROOT` trỏ tới build được chuẩn bị riêng. Không thay cấu hình server đang vận hành.

Build kiểm tra không dùng script `npm run build` mặc định vì script đó xuất vào `dist`. Dùng thư mục tạm riêng:

```sh
npx tsc --noEmit
VERIFY_OUT="$(mktemp -d /private/tmp/troond-cinema-build.XXXXXX)"
npx vite build --outDir "$VERIFY_OUT"
python3 scripts/verify-preservation.py
```

Verifier chỉ đọc; `--output <path>` mới cho phép ghi báo cáo JSON. Có thể truyền `--baseline <directory>` nếu baseline đã được chuyển khỏi `/private/tmp`.

## File và cấu trúc tích hợp

[changes.json](verification/changes.json) ghi danh sách file tạo/sửa đối chiếu với baseline; [implementation.patch](verification/implementation.patch) là diff tích hợp chính xác. Nguồn Backend được giữ nguyên. Các file CMS đã được gỡ theo danh sách được người dùng cho phép ở trên; các artifact kiểm thử trước khi gỡ được giữ để đối chiếu lịch sử.

```text
Frontend/
├── index.html                         # Entry Cinema, lang=vi và tiêu đề TROOND
├── .env.example, Caddyfile.example     # Mẫu cấu hình; không áp dụng tự động
├── src/
│   ├── main.tsx                       # Chỉ mount Cinema; / chuyển tới /cinema
│   ├── CinemaApp.tsx                  # Router, role guards, layout
│   ├── cinema*.css                    # CSS Cinema và reset/font của ứng dụng độc lập
│   ├── components/Cinema*.tsx         # UI chung, vé, error boundary
│   ├── pages/Cinema*.tsx              # 9 trang khách hàng, 6 trang quản trị
│   ├── hooks/useCinema*, useHoldCountdown.ts
│   ├── lib/cinema-*.ts                # Schemas, transport, API, session context, intentions, phân trang
│   └── utils/cinema-*.ts              # Routing, thời gian, trạng thái, sparse movie PATCH
├── tests/cinema-*.test.mjs             # node:test chạy logic/transport bằng fixture riêng
├── scripts/verify-preservation.py
├── verification/                      # Log, probes, screenshot và kết quả kiểm tra
└── dist/                              # Giữ nguyên bản gốc
```

Các file cấu hình được chỉnh có kiểm soát: package manifest/lockfile để cài dependencies và thêm lệnh kiểm tra, `tsconfig.json` để cho phép import `.ts` khi test native, `vite.config.ts` cho proxy riêng. Các script `dev/build/preview` và version range dependencies gốc không đổi.

## Wire DTO và quyền

- Envelope thật: `{code:number,message:string,data:T,pagination?:{page,limit,total}}`; lỗi Cinema dùng `data:null`. HTML 404 từ router chưa bật phải được phân biệt với JSON sai schema.
- `page` và `limit` là số nguyên dương; `limit ≤ 100`. SQL INT ID là number trong khoảng `1..2147483647`; ID transaction step/outbox là string chính xác. Timestamp qua HTTP là chuỗi ISO; ngày phát hành phim là `YYYY-MM-DD`; tiền là number VND theo Backend.
- Login nhận `{email,password,accountType?}` với mặc định CUSTOMER; ADMIN gửi `accountType:"ADMIN"`. Register nhận `{email,password,displayName?}`, chỉ tạo CUSTOMER; password đăng ký 12–128 ký tự.
- Auth trả `{accessToken,tokenType:"Bearer",expiresIn,user}`; `user` có `{id,email,displayName,role}`. Không có API refresh hoặc logout. Session Cinema tách biệt khỏi `learning.admin.token`; khôi phục qua `auth/me`.
- `SeatMap` gồm `{showtime,serverTime,seats}`. Ghế có `TRONG | DANG_GIU | DA_BAN`, `expiresAt` nullable; không có owner/booking ID. Chỉ booking của chính tài khoản đã được xác nhận mới xác định được ghế của người dùng.
- Booking có `bookingId,bookingCode,showtimeId,selectedSeats,totalAmount,currency,status,expiresAt,remainingSeconds`; chi tiết bổ sung `payments[]`. History có thể có `paymentStatus`, `issuedTicketCount` và metadata phim/suất chiếu. Không lấy pagination của CMS để parse Cinema.
- Ticket có mã thật `ticketCode`, `qrToken` cùng booking/showtime/seat và metadata. QR mã hóa đúng `qrToken` ở máy khách, không gọi dịch vụ QR bên ngoài và không ghi token vào log.
- Tạo Cinema không trả `active`; tạo Room không trả `active`, và ghế trong response tạo phòng không có physical seat ID. Không ép response tạo mới thành response danh sách có trường khác.

### Mapping đầy đủ 30 endpoint

Các path trong bảng bắt đầu sau `/api/v1`. `Owner/ADMIN` nghĩa là Backend tiếp tục kiểm tra quyền truy cập booking/vé; route guard Frontend không thay thế việc này. Tất cả dòng đã đối chiếu hợp đồng nguồn và [OpenAPI runtime đã lưu](verification/openapi.json).

Lượt [probe thực tế qua Vite proxy](verification/api-runtime.json) dùng đúng 30 method/path, không gửi credentials; POST/PATCH chỉ gửi JSON rỗng không hợp lệ, không tạo dữ liệu nghiệp vụ. ID `1` là tham số kiểm tra routing, không phải giả định bản ghi tồn tại. **Cả 30 operation trả `404 text/html`**; health qua proxy trả `200` và OpenAPI có 30 operation. Vì routing nghiệp vụ chưa hoạt động, lượt probe này không chứng minh auth, request/response thành công hoặc SQL Server đã sẵn sàng.

| # | Method | Path | Request / query | Response `data` | Quyền | Màn hình | Tích hợp runtime |
|---|---|---|---|---|---|---|---|
| 1 | POST | `/cinema/auth/register` | RegisterRequest | Auth | Public | C01 | BLOCKED |
| 2 | POST | `/cinema/auth/login` | LoginRequest | Auth | Public | C01 | BLOCKED |
| 3 | GET | `/cinema/auth/me` | — | Account | Authenticated | C01/session | BLOCKED |
| 4 | GET | `/movies` | page, limit, status, search | Movie[] + pagination | Public | C02, A11 | BLOCKED — đã nhận HTML 404 |
| 5 | GET | `/movies/:id` | SQL INT id | Movie | Public | C03 | BLOCKED |
| 6 | POST | `/admin/movies` | MovieRequest | Movie | ADMIN | A11 | BLOCKED |
| 7 | PATCH | `/admin/movies/:id` | MoviePatch không rỗng | Movie | ADMIN | A11 | BLOCKED |
| 8 | GET | `/cinemas` | — | Cinema[] | Public | C04, A12 | BLOCKED |
| 9 | GET | `/cinemas/:id/rooms` | SQL INT id | Room[] + physical seats | Public | C04, A12, A13 | BLOCKED |
| 10 | POST | `/admin/cinemas` | `{name,address,city}` | CreatedCinema | ADMIN | A12 | BLOCKED |
| 11 | POST | `/admin/rooms` | `{cinemaId,name,seats[]}` | CreatedRoom | ADMIN | A12 | BLOCKED |
| 12 | GET | `/showtimes` | page, limit, movieId, cinemaId, UTC date | Showtime[] + pagination | Public | C03, C04, A13, A14 | BLOCKED |
| 13 | GET | `/showtimes/:id` | SQL INT id | Showtime | Public | C04/C05 | BLOCKED |
| 14 | POST | `/admin/showtimes` | `{movieId,roomId,startsAt,basePrice}` | Showtime | ADMIN | A13 | BLOCKED |
| 15 | GET | `/showtimes/:id/seats` | SQL INT id | SeatMap | Public | C05 | BLOCKED |
| 16 | POST | `/bookings/holds` | `{showtimeId,seatIds[]}` + Idempotency-Key | BookingDetails | CUSTOMER | C05 | BLOCKED |
| 17 | GET | `/bookings/my-history` | page, limit, status | Booking[] + pagination | CUSTOMER | C09 | BLOCKED |
| 18 | GET | `/bookings/:id` | SQL INT id | BookingDetails | Owner/ADMIN | C06–C09 | BLOCKED |
| 19 | POST | `/bookings/:id/cancel` | SQL INT id | BookingDetails | CUSTOMER owner | C08 | BLOCKED |
| 20 | POST | `/bookings/:id/payments` | `{provider?:"simulator"}` + Idempotency-Key | StartPayment | CUSTOMER owner | C06 | BLOCKED |
| 21 | GET | `/bookings/:id/payments/status` | SQL INT id | Payment[] | Owner/ADMIN | C06, C08 | BLOCKED |
| 22 | POST | `/webhooks/payments/:provider` | CallbackRequest + HMAC | CallbackResult | Dev/test webhook | Hạ tầng kiểm thử C06–C08; không gọi từ React | BLOCKED |
| 23 | GET | `/bookings/:id/tickets` | SQL INT id | Ticket[] | Owner/ADMIN | C07, A15 | BLOCKED |
| 24 | GET | `/tickets/:id` | SQL INT id | Ticket | Owner/ADMIN | C07 | BLOCKED |
| 25 | GET | `/admin/dashboard` | — | Dashboard | ADMIN | A10 | BLOCKED |
| 26 | GET | `/admin/bookings` | page, limit, status | Booking[] + pagination | ADMIN | A15 | BLOCKED |
| 27 | GET | `/admin/bookings/:id` | SQL INT id | BookingDetails | ADMIN | A15 | BLOCKED |
| 28 | GET | `/admin/showtimes/:id/seat-status` | SQL INT id | SeatMap | ADMIN | A14 | BLOCKED |
| 29 | GET | `/admin/bookings/:id/transaction-steps` | SQL INT id | TransactionStep[] | ADMIN | A15 | BLOCKED |
| 30 | GET | `/admin/outbox` | page, limit, status | OutboxEvent[] + pagination | ADMIN | A15 | BLOCKED |

`MovieRequest` chứa title, description, genres, director, duration, releaseDate, posterUrl; trailerUrl/status theo hợp đồng mặc định của Backend. `RoomRequest.seats[]` chứa row, number và tùy chọn name/type/surcharge; tối đa 1000 ghế, vị trí/tên không trùng. Thời điểm tạo suất phải có timezone, quy đổi từ giờ Việt Nam sang timestamp có offset/UTC.

## Luồng và giới hạn đã xác định

- Ngày Việt Nam D là `[D−1 17:00Z, D 17:00Z)`. API `date` lọc UTC. Bộ tải dùng movieId/cinemaId/date, lấy hai UTC date, loại trùng và lọc lại. Mỗi lượt tự động tối đa 10 trang × 100 bản ghi/ngày UTC; nếu còn dữ liệu phải báo chưa đầy đủ và cho chuyển trang chủ động. Không giả định có bộ lọc room/search/time-range.
- Danh sách showtimes chỉ trả suất sắp tới đang mở bán, không phải lịch sử hoặc danh sách suất đóng của ADMIN.
- Client selection chưa giữ ghế. POST hold cần Backend xác nhận nguyên tử; retry chưa rõ kết quả dùng cùng idempotency key và payload. HTTP 409 cần đối chiếu giao dịch và tải lại sơ đồ.
- Countdown dùng deadline và thời gian máy chủ. Hết countdown không tự giải phóng ghế hoặc coi payment thất bại.
- `DA_THANH_TOAN` với vé rỗng là đang phát hành; chỉ khi có vé thật mới hiển thị QR. Deadline giữ ghế cũ không làm booking đã thanh toán thành hết hạn.
- Thanh toán đến muộn có thể thành `CHO_HOAN_TIEN` rồi `DA_HOAN_TIEN`; không khôi phục ghế hoặc tạo vé thành công ở Frontend.
- Chỉ simulator có sẵn: `simulationRequired:true,paymentUrl:null`. Không có QR checkout hoặc API mô phỏng được ủy quyền cho browser. Webhook đòi HMAC; không đưa secret/lệnh ký vào React. Khi môi trường Backend được cấp đầy đủ, người vận hành có thể dùng CLI simulator hiện có để kiểm thử.
- Không có movie DELETE; dùng PATCH trạng thái ngừng chiếu. Không có sửa/xóa rạp/phòng/layout đã tạo hoặc sửa/xóa suất chiếu. Không có thao tác Frontend tự đánh dấu sold/paid, retry hay refund thủ công.
- Dashboard chỉ có bookingsByStatus, revenue, currency, issuedTickets, failedOutboxEvents. Không tự tạo biểu đồ theo giờ, SLA, rating/age/country/format phim vốn không có trong DTO.

## Ma trận 15 màn hình

[browser-routes.json](verification/browser-routes.json) ghi URL yêu cầu, URL thực tế, nội dung quan sát và redirect của đủ 15 route. Các screenshot C05–C09 và A10–A15 **chỉ là màn đăng nhập do guard chuyển hướng**, không phải ảnh nội dung đã xác thực. Không dùng fake session hoặc bypass quyền để chụp ảnh.

PASS logic dưới đây chỉ áp dụng cho phần được ghi rõ và bộ test độc lập; không chứng nhận toàn bộ tương tác của page hoặc nghiệp vụ end-to-end.

| Mã | Route | API (#) | UI quan sát được | Frontend logic đã kiểm chứng | Backend integration | Ảnh / giới hạn |
|---|---|---|---|---|---|---|
| C01 | `/cinema/auth` | 1–3 | PASS form đăng nhập/đăng ký desktop/mobile | PASS xác nhận mật khẩu, schema và return URL; xác thực thật BLOCKED | BLOCKED | [Đăng nhập](verification/screenshots/c01-login-desktop.jpg), [đăng ký](verification/screenshots/c01-register-desktop.jpg), [mobile 390](verification/screenshots/c01-login-390.jpg) |
| C02 | `/cinema` | 4 | PASS hero và trạng thái lỗi; danh sách phim thật BLOCKED | PASS routing và phân loại lỗi transport | BLOCKED | [Trang chủ với lỗi Backend](verification/screenshots/c02-runtime.jpg), [mobile](verification/screenshots/c02-home-mobile.jpg) |
| C03 | `/cinema/movies/:movieId` | 5, 12 | PASS heading/lỗi; poster và nội dung phim thật BLOCKED | PASS kiểm tra ID/schema; luồng dữ liệu thật BLOCKED | BLOCKED | [Heading/lỗi](verification/screenshots/c03-runtime.jpg) |
| C04 | `/cinema/movies/:movieId/showtimes` | 8, 9, 12, 13 | PASS heading/lỗi; lựa chọn với dữ liệu thật BLOCKED | PASS UTC/VN, phân trang hữu hạn, dedupe và abort bằng test độc lập | BLOCKED | [Heading/lỗi](verification/screenshots/c04-runtime.jpg) |
| C05 | `/cinema/showtimes/:showtimeId/seats` | 15, 16 | PASS redirect guard; UI sơ đồ ghế đã xác thực BLOCKED | PASS guard, intentions/idempotency và request DTO; giữ ghế thật BLOCKED | BLOCKED | [Guard](verification/screenshots/c05-guard.jpg) |
| C06 | `/cinema/bookings/:bookingId/payment` | 18, 20, 21 | PASS redirect guard; UI thanh toán đã xác thực BLOCKED | PASS guard, countdown/state và payment request bằng test độc lập | BLOCKED | [Guard](verification/screenshots/c06-guard.jpg) |
| C07 | `/cinema/bookings/:bookingId/tickets` | 18, 23, 24 | PASS redirect guard; nội dung/QR vé thật BLOCKED | PASS guard và điều kiện không lộ vé từ giao dịch lỗi/hoàn tiền | BLOCKED | [Guard](verification/screenshots/c07-guard.jpg) |
| C08 | `/cinema/bookings/:bookingId/result` | 18, 19, 21 | PASS redirect guard; nội dung giao dịch thật BLOCKED | PASS guard và phân loại trạng thái thất bại/hết hạn/hoàn tiền | BLOCKED | [Guard](verification/screenshots/c08-guard.jpg) |
| C09 | `/cinema/history` | 17 | PASS redirect guard; bảng lịch sử thật BLOCKED | PASS guard, pagination và history schema bằng test độc lập | BLOCKED | [Guard](verification/screenshots/c09-guard.jpg) |
| A10 | `/cinema/admin` | 25 | PASS guard ADMIN; dashboard đã xác thực BLOCKED | PASS ranh giới quyền/route; thống kê thật BLOCKED | BLOCKED | [Guard ADMIN](verification/screenshots/a10-guard.jpg) |
| A11 | `/cinema/admin/movies` | 4, 6, 7 | PASS guard ADMIN; bảng/form với dữ liệu thật BLOCKED | PASS quyền và sparse movie PATCH bằng test độc lập | BLOCKED | [Guard ADMIN](verification/screenshots/a11-guard.jpg) |
| A12 | `/cinema/admin/cinemas` | 8–11 | PASS guard ADMIN; nội dung rạp/phòng đã xác thực BLOCKED | PASS quyền, create/read DTO và kiểm tra ghế trùng bằng test độc lập | BLOCKED | [Guard ADMIN](verification/screenshots/a12-guard.jpg) |
| A13 | `/cinema/admin/showtimes` | 4, 8, 9, 12, 14 | PASS guard ADMIN; bảng/form với dữ liệu thật BLOCKED | PASS quyền và helper thời gian/phân trang; tạo suất thật BLOCKED | BLOCKED | [Guard ADMIN](verification/screenshots/a13-guard.jpg) |
| A14 | `/cinema/admin/seats` | 12, 28 | PASS guard ADMIN; sơ đồ giám sát thật BLOCKED | PASS ranh giới quyền/route; polling trạng thái có dữ liệu thật BLOCKED | BLOCKED | [Guard ADMIN](verification/screenshots/a14-guard.jpg) |
| A15 | `/cinema/admin/bookings` | 23, 26, 27, 29, 30 | PASS guard ADMIN; giao dịch/outbox thật BLOCKED | PASS quyền, ID chính xác và pagination bằng test độc lập; nghiệp vụ thật BLOCKED | BLOCKED | [Guard ADMIN](verification/screenshots/a15-guard.jpg) |

### Kết quả chạy tích hợp ban đầu — bằng chứng lịch sử

| Hạng mục | Kết quả | Artifact / giới hạn |
|---|---|---|
| TypeScript toàn bộ Frontend | PASS — `npm run typecheck`, exit 0 | [typecheck.log](verification/typecheck.log), [checks.json](verification/checks.json) |
| `node:test` native TypeScript helpers | PASS — 41/41 tại lượt log đã lưu | [tests.log](verification/tests.log); fixture nằm trong test, không thay Backend trong app và không là bằng chứng end-to-end |
| Build ngoài dist | PASS — `npx vite build --outDir /private/tmp/troond-cinema-final-build-20261101`, exit 0 | [build.log](verification/build.log); có cảnh báo comment annotation từ dependency Zod và thông báo outDir ngoài root; không sửa dependency để che cảnh báo |
| Dependencies | PASS — `npm ls --depth=0`, exit 0 | [dependencies.log](verification/dependencies.log); giữ nguyên version range gốc |
| Browser navigation/refresh | PASS — Back, Forward, refresh và ranh giới URL | [browser-summary.json](verification/browser-summary.json), [browser-routes.json](verification/browser-routes.json) |
| Responsive đã quan sát | PASS — viewport 768×1024 và 390×844 không tràn ngang ở trang đã kiểm tra | [browser-summary.json](verification/browser-summary.json), ảnh [768](verification/screenshots/c01-login-768.jpg), [390](verification/screenshots/c01-login-390.jpg); không đại diện nội dung trang bị guard chặn |
| Console lượt kiểm tra sạch cuối | PASS — error/warning `[]` từ `2026-11-01T03:27:34.316Z` | [browser-summary.json](verification/browser-summary.json); lỗi HMR context và redirect race dưới StrictMode phát hiện trong phát triển đã được sửa trước lượt này |
| Request trình duyệt qua proxy | PASS — log thật ghi `/__cinema_api/api/v1/... → http://127.0.0.1:3002` | [dev-server.log](verification/dev-server.log); logger Vite chỉ ghi URL/target, không ghi token, header hoặc body |
| Browser Network panel | BLOCKED — IAB không cung cấp network API, thử inspector native Chrome bị timeout | Không tuyên bố đã kiểm tra Network panel; [api-runtime.json](verification/api-runtime.json) là probe HTTP thật qua proxy riêng biệt |
| Backend proxy | PASS cho health/OpenAPI và phân loại HTML lỗi; nghiệp vụ BLOCKED | [api-runtime.json](verification/api-runtime.json), [openapi.json](verification/openapi.json): cả 30 operation trả HTML 404 |
| CMS cũ | Đã ngừng sử dụng và gỡ khỏi frontend theo yêu cầu mới | [Ảnh CMS lịch sử](verification/screenshots/cms-regression.jpg) chỉ dùng đối chiếu; `/` hiện mở Cinema |
| Bảo toàn sau khi gỡ CMS | Kiểm tra theo phạm vi mới | [preservation.json](verification/preservation.json): `cms_removal` yêu cầu 18 mục CMS được phép gỡ không còn tồn tại; `retained_shared_source` giữ nguồn Vite dùng chung; Backend, `.env`, hai `dist`, range dependencies và script gốc vẫn phải không đổi |

Checksum manifest giữ nguyên: Frontend/dist 4 file — `33371d9666523a92e2ce1f9df08b8ce32bc4ca392ea5a96c584cbf0979215a15`; Backend/dist 64 file — `234148966c8c27aa2c1ed5d9b539bc6291d663827e2f1494a89905ad4d052d6a`.

### Blocker

1. Cinema business routes chưa kích hoạt: docs/health hoạt động nhưng nghiệp vụ trả HTML 404. `.env` Backend chưa có cấu hình bật Cinema, SQL Server/JWT Cinema theo kiểm tra ban đầu; không tự sửa `.env`, tạo database hoặc chạy migrations.
2. Chưa có tài khoản Cinema CUSTOMER/ADMIN hợp lệ để kiểm thử quyền và đặt vé end-to-end.
3. Chưa có payment gateway thật; chỉ simulator Backend, cần cấu hình và xác nhận từ môi trường thử nghiệm.
4. CMS frontend đã được gỡ theo yêu cầu mới; không còn kiểm thử hoặc sử dụng API CMS trong ứng dụng Cinema. Legacy auth của Backend vẫn giữ nguyên.
5. Các mục tiêu tải 5.000–10.000 booking/ngày, độ sẵn sàng và latency kiến trúc chưa được chứng minh bằng việc build/UI chạy. Cần môi trường vận hành và phép đo riêng.
6. Nội dung đã xác thực của C05–C09/A10–A15, vé/QR thật và toàn bộ booking/payment end-to-end chưa được kiểm chứng. Ảnh guard không chứng minh giao diện nội dung các trang này đã chạy với dữ liệu thật.
7. Kiểm tra trực tiếp browser Network panel và cấu hình Caddy trên môi trường triển khai còn BLOCKED theo giới hạn công cụ/môi trường nêu trên.


## Kết quả gỡ CMS theo yêu cầu mới

- Đã xóa 17 file nguồn CMS và asset `public/stack.png`; nguồn Cinema không còn import hoặc tham chiếu CMS.
- `/` và `/index.html` mở `/cinema`; giữ nguyên 15 route Cinema, quyền CUSTOMER/ADMIN và Vite proxy.
- Trang HTML, favicon, font và nền mặc định đều thuộc TROOND Cinema. `.env` hiện tại được giữ nguyên; biến CMS cũ trong đó không còn được client sử dụng.
- TypeScript, 41/41 kiểm thử và build ngoài dist đã chạy PASS sau khi gỡ CMS. Build kiểm tra ở `/private/tmp/troond-cinema-only-build-20261101`.
- Trình duyệt đã kiểm tra trang mặc định, đăng nhập Cinema, refresh và Back; Console không có error/warning. Server Vite có sẵn của người dùng tại `http://localhost:5173/` được giữ chạy.
- Backend và 187 file được bảo vệ (Backend, hai dist, Frontend .env) không đổi so với bản sao trước khi gỡ CMS. API phim qua proxy vẫn trả 404; không tạo phim/vé/giao dịch giả để thay thế.
- Bằng chứng hiện tại: [checks.json](verification/cinema-only/checks.json), [preservation.json](verification/cinema-only/preservation.json), [diff gỡ CMS](verification/cinema-only/cleanup.patch), [trang chủ](verification/cinema-only/home.jpg), [đăng nhập Cinema](verification/cinema-only/login.jpg).

Các kết quả kiểm tra CMS trước đó là lịch sử. `Frontend/dist` vẫn giữ nguyên bản cũ theo ràng buộc bảo toàn, vì vậy cần dùng URL Vite ở trên để xem ứng dụng Cinema hiện tại.
