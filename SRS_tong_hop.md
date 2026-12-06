# SRS TỔNG HỢP — Quản lý hàng về Kho / Điều vận (khovan)

> Đặc tả yêu cầu **đã chốt**. Khi yêu cầu đổi thì sửa đè và ghi nguồn gốc ở `nhat_ky_lam_viec.md`.
> Dựng lần đầu ngày 2026-12-06 từ code v1.024, README và lịch sử git.

## 1. Mục tiêu

Ghi nhận mọi thùng hàng ra/vào kho của 3T ở một nơi: hàng nhận tại bến xe/shipper, hàng các app nghiệp vụ báo trước (bảo hành, linh kiện), bàn giao cho phòng ban, và cho các hệ khác tra cứu trạng thái. Nhân viên Kho thao tác chủ yếu trên điện thoại.

## 2. Vai trò

| Vai trò | Được làm |
|---|---|
| Quản trị viên | Toàn quyền; duyệt tài khoản, gán vai trò; cấu hình phòng ban, hệ thống liên quan, đối tác, hãng, người gửi, Google Drive |
| Nhân viên Kho | Xem/nhập/nhận đơn, tạo ticket bàn giao, ghi nhận phản hồi phòng ban, chụp ảnh, xem báo cáo |
| Điều vận | Xem, nhận đơn, tạo ticket bàn giao, xem báo cáo |
| Xem báo cáo | Xem đơn + báo cáo |
| Chờ duyệt | Không làm được gì cho tới khi admin duyệt |
| Hệ thống ngoài (API key) | Báo trước đơn, cập nhật / tra trạng thái đơn của chính mình, đồng bộ KTV |
| Phòng ban (API key) | Tra đơn + ticket gửi cho mình, phản hồi ticket, nhận webhook |

## 3. Màn hình

| Đường dẫn | Màn | Chức năng chính |
|---|---|---|
| `/login` | Đăng nhập | Đăng nhập Google; nút cài app (PWA) |
| `/` | Tổng quan | Thẻ số theo trạng thái, lọc nhanh |
| `/shipments` | Đơn hàng | Danh sách dạng card, lọc theo trạng thái, tìm theo mã |
| `/shipments/receive` | Nhận hàng | Quét QR / nhập mã → tra cứu ngược hệ ngoài → điền tự động → bổ sung thông tin → lưu (trạng thái "Đã nhận kho") |
| `/shipments/:id` | Chi tiết đơn | Thông tin, hàng hoá, ảnh, ticket, nhật ký; nút nhận / hành động Kho theo luồng; link "Mở & xử lý trên hệ gốc" |
| `/reports` | Báo cáo | Báo cáo theo tháng |
| `/settings/*` | Cài đặt (admin) | Phòng ban, Hệ thống liên quan, Đối tác, Người gửi, Hãng, Người dùng, Google Drive |

Mobile: menu dạng ngăn kéo + thanh tab đáy; nút quét mã có ở mọi màn hình; màn quét toàn màn hình.

## 4. Chức năng & quy tắc nhập liệu

### 4.1 Nhận hàng tại bến xe (nhập tay)
- Bắt buộc: **Mã đơn**. Tuỳ chọn: người gửi, đối tác, hãng, loại hàng, tình trạng, mã vận đơn, mã PO/EO, mã yêu cầu, mã truy vấn, chi phí vận chuyển, ghi chú.
- Loại hàng (cố định): Máy · Linh kiện · Lẫn lộn · Không xác định. Tình trạng (cố định): Cũ · Mới · Xác · Không xác định.
- Đối tác, Hãng, Người gửi: danh sách mở do admin quản lý; KTV đồng bộ từ linh-kien-app không sửa/xoá được trong khovan.
- Người gửi được gợi ý theo lịch sử đơn trước.
- Quét mã trùng đơn đang chờ xử lý thì hệ thống nhận diện và đưa tới đơn đó.

### 4.2 Đơn từ hệ thống ngoài
- Hệ ngoài gửi đơn kèm danh sách hàng; hệ thống trả ngay giờ nhận thông tin + trạng thái. Gửi lại cùng mã không tạo trùng.
- Thao tác của Kho theo tiền tố mã đơn (chi tiết ở `TONG_HOP_LOGIC.md` mục 4): BH- nhận trong khovan; TR- dùng nút hành động trong khovan; họ PXK và TRA- xử lý trên hệ gốc qua link, hệ gốc báo trạng thái về.
- Hành động gửi đi bắt buộc nhập mã vận đơn. "Kho xác nhận hộ kết thúc" phải hiện cảnh báo trước khi thực hiện.
- Hệ gốc từ chối hành động thì báo lỗi rõ cho Kho, không đổi trạng thái trong khovan.

### 4.3 Bàn giao phòng ban
- Ticket gồm: phòng ban, phương thức giao (Xe / Ship / KTV trực tiếp / Khác), mã vận đơn, giờ gửi, giờ dự kiến giao.
- Phản hồi: Đã xác nhận / Từ chối / Đã giao, kèm ghi chú và người phản hồi.

### 4.4 Báo cáo tháng
- Chọn tháng có dữ liệu; tháng đã qua là số chốt, tháng hiện tại là số tạm tính.

## 5. Yêu cầu phi chức năng

- Chạy trên Cloudflare (Workers + D1 + KV), một domain duy nhất `khovan.dichvu3t.workers.dev`.
- Cài được như app trên Android / iPhone (PWA); service worker không cache dữ liệu API.
- Giao diện dùng tốt trên điện thoại: không tràn ngang, không tự phóng to khi gõ, vẫn cho người dùng tự zoom.
- Quyền đọc từ DB mỗi request; API key mỗi bên riêng; webhook ký HMAC.
- Thao tác chống bấm trùng; gọi hệ ngoài có timeout 10 giây.
- Phát hành bắt buộc qua `npm run release` (commit trước deploy, tăng phiên bản +0.001, kiểm tra bản đang chạy sau deploy).

## 6. Chưa đáp ứng quy tắc chung mới (cần làm khi sửa giao diện)

- Bảng kiểu Excel (lọc + sắp xếp trên tiêu đề cột), bộ lọc chọn nhiều.
- Phong cách Apple + khung giao diện 3 cột dùng chung.
- Luồng quy trình ngang + nút "Xem chi tiết" ở màn chi tiết đơn.
