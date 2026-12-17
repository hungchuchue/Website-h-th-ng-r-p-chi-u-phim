# Danh mục phim dev — 04/11/2026

Theo yêu cầu bổ sung phim và poster, đã cập nhật riêng branch `br-blue-bar-b4hrsy8g` (`cinema-integration-dev-20261103`). Endpoint đã đối chiếu với launcher Backend: `ep-broad-star-b410ys0f`.

- Thêm 8 phim qua `POST /api/v1/admin/movies` bằng tài khoản ADMIN dev hiện có: 8 response HTTP 201. ID mới: 3–10.
- Hai fixture ID 1–2 được đổi tên thành “Phim kiểm thử nội bộ 01/02” và chuyển `NGUNG` bằng PATCH: HTTP 200. Giữ nguyên ID, thời lượng và liên kết lịch sử; không xóa dữ liệu.
- Metadata và URL poster lưu tại `cinema.phim`, không hardcode phim trong React. Dữ liệu nhập được ghi trong `catalog-dev.json`.
- Nguồn metadata/poster: https://ghibliapi.vercel.app/films (poster được cung cấp qua image.tmdb.org). Tóm tắt tiếng Việt được viết ngắn lại; không suy đoán ngày khởi chiếu nên `releaseDate` là null. Chỉ là danh mục trình diễn trên dev, không xác nhận các phim đang chiếu thương mại tại Việt Nam.
- Cả 8 URL poster trả HTTP 200; banner và cả hai hàng phim được kiểm tra trực tiếp trong trình duyệt.
- GET movies qua Vite proxy trả HTTP 200, total=8, cả 8 có posterUrl; không còn tên TEST trên trang chủ.
- Không thêm suất chiếu hoặc giao dịch. Không thay đổi production, authentication, schema, .env hay dist.

Các poster vẫn được tải từ CDN bên ngoài; cơ chế fallback hiện có được giữ nguyên khi ảnh không tải được. Không tự chạy lại import hoặc seed khi khởi động ứng dụng.
