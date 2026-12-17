# Chạy TROOND Cinema trên máy này

`npm run dev` trong **Frontend** khởi động Vite, không khởi động Backend.
Trang `/` là CMS; giao diện rạp chiếu phim ở **`/cinema`**.

## Chạy lại từ đầu khi các phiên cũ đã dừng

Nhấn **Ctrl+C** trong terminal đang chạy từng server trước khi mở lại. Nếu server
đang hoạt động đúng, dùng luôn URL của nó, không chạy thêm phiên trùng.

**Terminal 1 — Backend Cinema trên Neon dev:**

```sh
cd "/Users/redstore/Documents/Website-h-th-ng-r-p-chi-u-phim/Backend"
npm run dev
```

Lệnh này gọi launcher `scripts/run-cinema-dev.cjs`, dùng branch dev
`br-blue-bar-b4hrsy8g`, cổng **3003**. Credentials và JWT lấy từ cấu hình hiện có;
không ghi `.env`, không chạy migration hoặc worker. Không dùng lệnh này để rollout
production. Nếu cổng đang bận, dừng phiên dev cũ của dự án trước.

**Terminal 2 — Frontend:**

```sh
cd "/Users/redstore/Documents/Website-h-th-ng-r-p-chi-u-phim/Frontend"
npm run dev
```

Vite được cấu hình `strictPort: true`, dừng nếu 5173 đang bận và không chuyển sang 5174.
Trình duyệt tự mở `/cinema`. Proxy Cinema mặc định tới 3003; API CMS giữ nguyên cấu hình.

Mở **http://localhost:5173/cinema**. Dùng `localhost` vì Vite trên máy này đang
lắng nghe địa chỉ IPv6 loopback; không thay URL bằng `127.0.0.1:5173`.

## Kiểm tra nhanh

```sh
curl -i http://127.0.0.1:3003/health
curl -i 'http://localhost:5173/__cinema_api/api/v1/movies?page=1&limit=8&status=DANG_CHIEU'
```

Kỳ vọng cả hai trả **200**. Trang chủ hiển thị đúng phim được trả trong `data`;
`data: []` và `total: 0` là kết quả rỗng hợp lệ. Branch dev hiện có hai bản ghi
`TEST-NEON` từ lượt kiểm thử trước, không phải nội dung phim production.

- Cinema: http://localhost:5173/cinema
- Đăng nhập Cinema: http://localhost:5173/cinema/auth
- CMS cũ: http://localhost:5173/

Nếu terminal báo `Port 5173 is in use`, một Vite khác đang chạy. Dùng terminal của
phiên đó để Ctrl+C; không mở thêm nhiều phiên `npm run dev`.
Nếu API trả `Cinema booking/catalog storage is not configured`, proxy đang tới
Backend chưa bật Cinema. Dùng đúng hai lệnh trên, với upstream **3003**.
