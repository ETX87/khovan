# TỔNG HỢP LOGIC — Quản lý hàng về Kho / Điều vận (khovan)

> Mô tả logic nghiệp vụ **đang chạy thật**. Khi logic đổi thì sửa đè mục tương ứng; lịch sử thay đổi ghi ở `nhat_ky_lam_viec.md`.
> Cập nhật lần cuối: 2026-12-06 (v1.024 + bản sửa chưa deploy).

## 1. Hệ thống là gì

- 1 Cloudflare Worker `khovan` (Hono) + D1 `warehouse_db` + KV `TOKEN_CACHE`, vừa phục vụ giao diện React (build copy vào `backend/public/`) vừa xử lý API.
- Địa chỉ: `https://khovan.dichvu3t.workers.dev`. Chỉ `/api/*` và `/health` chạy vào code Worker; đường dẫn khác trả file tĩnh hoặc `index.html` (SPA).
- Vai trò trong hệ thống 3T: **trung gian tiếp nhận thông tin hàng ra/vào kho** giữa các app nghiệp vụ (gui-bao-hanh-linh-kien = Worker `suachua`, linh-kien-app = Worker `linhkien`) và nhân viên Kho/Điều vận.

## 2. Đăng nhập & phân quyền

- Đăng nhập Google OAuth → cookie JWT httpOnly. Mỗi request đọc lại quyền + trạng thái tài khoản từ DB (không tin JWT tĩnh).
- Lần đầu đăng nhập Google: luôn tạo tài khoản trạng thái `pending`, vai trò `pending` (không quyền gì) cho tới khi admin gán vai trò + kích hoạt ở Settings → Người dùng. Biến `ALLOWED_EMAIL_DOMAINS` hiện được đọc nhưng không làm đổi kết quả (mọi email đều chờ duyệt). Tài khoản `disabled` bị chặn đăng nhập.
- Vai trò mặc định (bảng `roles`):

| Vai trò | Quyền |
|---|---|
| `admin` — Quản trị viên | `*` (toàn quyền, gồm Settings + Users) |
| `kho` — Nhân viên Kho | read, write, receive, handover, respond, photo, reports:view |
| `dieu_van` — Điều vận | read, receive, handover, reports:view (không ghi nhận phản hồi ticket) |
| `viewer` — Xem báo cáo | read, reports:view |
| `pending` — Chờ duyệt | không có |

- Hệ thống ngoài và phòng ban xác thực bằng header `X-Api-Key` riêng từng bên (cấp trong Settings).

## 3. Đơn hàng (shipments) — nguồn và trạng thái

**Nguồn (`source_type`):**
- `manual_receiving` — Kho tự nhập khi nhận hàng ở bến xe/shipper (màn Nhận hàng).
- `external_system` — hệ thống ngoài gửi vào qua `POST /api/v1/inbound/orders`. Trùng `(external_system_id, order_code)` thì trả lại đơn cũ kèm `duplicate: true`, không tạo mới.

**Trạng thái thùng hàng (`box_status`):**

| Mã | Nhãn | Vào trạng thái khi |
|---|---|---|
| `pending` | Chờ nhận | Đơn vừa được báo trước qua API |
| `received` | Đã nhận kho | Kho bấm nhận / nhập tay khi nhận / hệ gốc báo `received` |
| `handed_over` | Đã bàn giao | Hành động gửi/kết thúc của Kho, hoặc hệ gốc báo `handed_over` |
| `qc_rejected` | Đã nhận — QC từ chối, chờ xử lý thủ công | linh-kien-app báo QC từ chối lô `TRA-` |
| `damaged`, `cancelled` | Hư hỏng / Đã huỷ | Dự phòng (chưa có luồng tự động) |

Mọi thay đổi ghi vào `shipment_events` (created, received, ticket_created, ticket_response, photo_uploaded, status_changed, external_action…).

## 4. Nhận diện luồng theo tiền tố mã đơn

Tiền tố = phần trước dấu `-` đầu tiên của `order_code` (`lib/orderPrefix.ts`).

| Tiền tố | Hệ gốc | Luồng | Kho thao tác ở đâu |
|---|---|---|---|
| `BH-` | suachua | Gửi bảo hành — Kho **nhận** hàng | Nút "Xác nhận đã nhận hàng" trong khovan → gọi suachua `.../phieu-gui/{code}/tiep-nhan` trước, thành công mới ghi `received` |
| `TR-` | suachua | Trả bảo hành — Kho **gửi** đi | Nút trong khovan: Đóng gói / Gửi (bắt buộc mã vận đơn) / Kho xác nhận hộ kết thúc / Kết thúc không gửi |
| `PXK-`, `PMH-`, `PCN-`, `PTL-` ("họ PXK") | linhkien | Phiếu xuất kho (mua / công nợ / trả hàng) | **Đã chuyển sang link `work_url`**: Kho bấm "Mở & xử lý trên hệ gốc", hệ gốc tự báo trạng thái về. Nút cũ trong khovan đang tạm ẩn (code + API vẫn giữ) |
| `TRA-` | linhkien | Luồng C — KTV đề xuất trả hàng, QC kiểm | Qua link `work_url`; hệ gốc báo `received` / `qc_rejected` về |
| Khác / nhập tay | — | Nhận hàng bến xe | Nút nhận trong khovan, không gọi hệ ngoài |

Quy tắc chung:
- Hành động của Kho gọi sang hệ gốc **trước**, chỉ ghi trạng thái cục bộ khi hệ gốc trả thành công; lỗi thì báo rõ cho Kho (HTTP 409), không lệch trạng thái.
- `TR-` và họ PXK xuất thường (`loai_don` ≠ `tra_hang`) không có bước "Nhận hàng", nên backend chặn và UI ẩn nút nhận.
- Gọi linhkien phải gửi **email** người thao tác trong `actor_label`; gọi suachua gửi tên hiển thị.
- Cập nhật `UPDATE ... WHERE box_status='pending'` để chống bấm trùng.

## 5. Điểm nối hệ khác

| Chiều | Endpoint / cơ chế | Ghi chú |
|---|---|---|
| Hệ ngoài → khovan | `POST /api/v1/inbound/orders` | Báo trước đơn; `sender_info` là JSON tự do (gồm `loai_don`, `work_url`) |
| Hệ ngoài → khovan | `POST /api/v1/inbound/orders/{code}/status` | `box_status` ∈ `qc_rejected`, `received`, `handed_over` |
| Hệ ngoài → khovan | `GET /api/v1/inbound/orders/{code}/status` | Tra trạng thái + ticket mới nhất |
| linhkien → khovan | `POST /api/partner/sync/ktv` | Đồng bộ danh sách KTV vào `senders` (source `ktv_sync`, không sửa được từ khovan) |
| khovan → hệ ngoài (đọc) | Tra cứu ngược `lookup_url` (thay `{code}`), key `lookup_api_key` | Gọi song song mọi hệ đã cấu hình khi quét mã ở màn Nhận hàng; hệ cùng tài khoản Cloudflare gọi qua Service Binding (`GUI_BAO_HANH_SERVICE`, `LINH_KIEN_SERVICE`) để tránh lỗi 1042 |
| khovan → hệ ngoài (ghi) | `callPartnerAction`: origin của `lookup_url` + đường dẫn hành động, key `action_api_key` | Timeout 10 giây |
| Phòng ban → khovan | `GET /api/v1/department/shipments`, `/tickets`, `POST /tickets/{id}/respond` | Pull + phản hồi ticket |
| khovan → phòng ban | Webhook sự kiện `received`, `ticket_created`, ký HMAC-SHA256 (`X-Signature`) | Cron 5 phút gửi lại, backoff `min(60, 2^lần)` phút, tối đa 6 lần rồi `failed` |

- Link `work_url` chỉ được hiện khi bắt đầu bằng `http://` hoặc `https://`.

## 6. Ticket bàn giao cho phòng ban

- Kho/Điều vận (`shipments:handover`) tạo ticket: phòng ban, phương thức (`xe`, `ship`, `ktv_truc_tiep`, `khac`), mã vận đơn, giờ gửi, giờ dự kiến giao.
- Phản hồi: `acknowledged` / `rejected` / `delivered`. Phòng ban tự gọi API, hoặc Kho ghi nhận thay (`shipments:respond`, Điều vận không có quyền này).
- 1 đơn có thể có nhiều ticket (vd giao lại sau khi bị từ chối).

## 7. Ảnh, báo cáo

- Ảnh thùng hàng upload lên Google Drive qua 1 tài khoản admin uỷ quyền một lần; refresh token mã hoá lưu D1.
- Báo cáo tháng: tháng đã qua được chốt cố định vào `monthly_reports` bởi cron `0 0 1 * *` (UTC); tháng hiện tại tính trực tiếp. Gồm: tổng đơn, theo trạng thái, thời gian xử lý TB, theo đối tác / phòng ban / người gửi / loại hàng.

## 8. Phát hành

- Chỉ deploy bằng `npm run release`: chặn nếu git chưa sạch → tăng `VERSION` +0.001 và commit → build frontend, copy vào `backend/public/` → `wrangler deploy` → kiểm tra production đang phục vụ đúng file JS vừa build → gắn tag `vX.XXX`.
- `/health` trả `{ ok, version }`.
- Schema chỉ có `backend/src/db/schema.sql` (`CREATE TABLE IF NOT EXISTS`); thêm cột cho DB đang chạy phải tự chạy `ALTER TABLE` trên D1 remote.
