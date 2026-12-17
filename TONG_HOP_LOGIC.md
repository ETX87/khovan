# TỔNG HỢP LOGIC — Quản lý hàng về Kho / Điều vận (khovan)

> Mô tả logic nghiệp vụ **đang chạy thật**. Khi logic đổi thì sửa đè mục tương ứng; lịch sử thay đổi ghi ở `nhat_ky_lam_viec.md`.
> Cập nhật lần cuối: 2026-12-14 (bật lại app Đặt LK + rà soát đêm 2 hệ; khu vực MB / MN; PXK + mã sự cố đơn trả; tên nguồn gọn; nút cài app).

## 1. Hệ thống là gì

- 1 Cloudflare Worker `khovan` (Hono) + D1 `warehouse_db` + KV `TOKEN_CACHE`, vừa phục vụ giao diện React (build copy vào `backend/public/`) vừa xử lý API.
- Địa chỉ: `https://khovan.dichvu3t.workers.dev`. Chỉ `/api/*` và `/health` chạy vào code Worker; đường dẫn khác trả file tĩnh hoặc `index.html` (SPA).
- Vai trò trong hệ thống 3T (chốt 06/12/2026, bỏ hướng "trung gian + bấm link sang hệ gốc" ngày 10/09): **nơi tập trung mọi việc của Kho vận** — Kho thao tác ngay trên khovan, khovan gọi API hệ gốc (gui-bao-hanh-linh-kien = Worker `suachua`, linh-kien-app = Worker `linhkien`). Lộ trình: `PHAN_TICH_TAP_TRUNG_KHO_VAN.md`, `KE_HOACH_GD0_GD1.md`.
- Nút **cài app vào điện thoại** (PWA, 14/12/2026): thanh trên điện thoại (biểu tượng ⤓) + tấm Tài khoản; Android Chrome mở hộp cài của trình duyệt, iOS / trình duyệt khác hiện hướng dẫn "Thêm vào màn hình chính"; đã cài / máy tính thì ẩn.
- Giao diện: khung 3 cột chuẩn 3T (skill `khung-giao-dien-3t`, màu thương hiệu cam). Đã chuyển: Tổng quan, Giao nhận (Nhận hàng, Danh sách, Chi tiết), Gửi đi (Danh sách, Chi tiết), Kết nối hệ thống, Người dùng. Vùng chính khung mới không giới hạn bề ngang (CSS `.main` cũ của `index.css` bị ghi đè trong `gd/khovan.css`). Từ 14/12/2026 các màn còn lại (Đơn hàng + chi tiết, Báo cáo, Phòng ban, Đối tác, Người gửi, Nhãn hàng, Google Drive, Đăng nhập, Đang chờ duyệt) cũng đã chuyển; Đối tác / Người gửi / Nhãn hàng dùng chung `pages/Settings/DanhMuc.tsx`; nút sao chép mã `components/MaCopy.tsx`; màn Đăng nhập / Chờ duyệt dùng `components/KhungDon.tsx`. Màn nhập tay cũ `/shipments/receive` đã gỡ (route chuyển hướng `/giao-nhan/nhan-hang`; hook quét mã chuyển sang `lib/useBarcodeScanner.ts`). Màn Đơn hàng nạp `GET /api/shipments?limit=1000` (trần máy chủ 1.000, mặc định 50) rồi lọc / sắp tại máy; Enter ô tìm = `?q=` trên máy chủ; lọc Khu vực là cột của bảng (mặc định miền tài khoản), không gửi `?mien=` nữa. **Tìm nhanh toàn hệ thống** (ô tìm thanh trên): gõ ≥ 3 ký tự → `GET /api/tim-nhanh` tìm chuỗi con trên toàn bộ đơn (mã phiếu, PXK, mã vận đơn, mã AppSheet, mã gốc liên kết, người gửi / nhận), tối đa 20, khớp đúng mã lên đầu; nhóm Gửi đi / Giao nhận / Đơn hàng theo điều kiện từng màn, chỉ nhóm có quyền xem; chọn → mở chi tiết. Ô tìm đồng thời vẫn lọc bảng màn hiện tại; Enter khi danh sách có kết quả = mở kết quả đang chọn (không có kết quả → hành vi cũ của màn, vd Đơn hàng tìm trên máy chủ). **Xem nhanh bên phải + chi tiết chia tab** (16/12/2026, `gd/TamChiTiet.tsx`): máy tính bấm 1 dòng ở Giao nhận / Gửi đi / Thiếu hàng / Đơn hàng → `?xem=<khoá>` mở tấm phải (đầu tấm ‹ › ⤢ ×, ↑ ↓ theo thứ tự đang lọc, Esc đóng), bảng vẫn thấy bên trái, dòng đang xem tô màu; trang chi tiết dùng lại nguyên component (tiêu đề lên đầu tấm, thanh việc ghim chân tấm); điện thoại mở toàn màn như cũ. Mọi chi tiết chia tab, tab đầu "Thông tin" kiểu AppSheet (ảnh lớn + nút tròn thao tác | danh sách trường nhãn-trên/giá-trị-dưới). Máy tính: bảng cao kín tới đáy màn (tiêu đề cột dính), phân trang + thanh việc đáy nằm dưới bảng (không ghim, cuộn mới thấy); mật độ gọn (dòng bảng ~33px, tab Thông tin cột ảnh ~240px + trường 2 cột); bảng mặc định 50 dòng / trang; màn laptop 980–1700px công cụ bảng trên thanh trên chỉ hiện biểu tượng (title giữ tên), tiêu đề co trước (≤ 1450px) — nút chức năng không bị giấu. Giao nhận có cột "Tháng tiếp nhận" (lọc / sắp YYYY-MM, hiện MM/YYYY).

## 2. Đăng nhập & phân quyền

- Đăng nhập Google OAuth → cookie JWT httpOnly. Mỗi request đọc lại quyền + trạng thái tài khoản từ DB (không tin JWT tĩnh).
- Lần đầu đăng nhập Google: luôn tạo tài khoản trạng thái `pending`, vai trò `pending` (không quyền gì) cho tới khi admin gán vai trò + kích hoạt ở Cài đặt › Người dùng. Biến `ALLOWED_EMAIL_DOMAINS` hiện được đọc nhưng không làm đổi kết quả (mọi email đều chờ duyệt). Tài khoản `disabled` bị chặn đăng nhập. Mỗi lần đăng nhập (kể cả lần đầu tạo tài khoản) ghi `last_login_at`.
- Mỗi tài khoản có **miền** (`users.mien` MB / MN / trống = cả 2) — lọc thùng app Bảo hành theo miền khi tra cứu ở màn Nhận hàng.
- Vai trò mặc định (bảng `roles`):

| Vai trò | Quyền |
|---|---|
| `admin` — Quản trị viên | `*` (toàn quyền, gồm Cài đặt + Người dùng) |
| `kho` — Nhân viên Kho | read, write, receive, handover, respond, photo, reports:view, **giao_nhan:xem / nhan** |
| `dieu_van` — Điều vận | read, receive, handover, reports:view, giao_nhan:xem / nhan (không ghi nhận phản hồi ticket) |
| `ke_toan` — Kế toán | read, giao_nhan:xem, **giao_nhan:xac_nhan_ke_toan** (xác nhận hàng nhập kho), reports:view |
| `scvp` — KTV SCVP | read, giao_nhan:xem, **giao_nhan:xac_nhan_scvp** (xác nhận nhận máy), reports:view |
| `viewer` — Xem báo cáo | read, giao_nhan:xem, reports:view |
| `pending` — Chờ duyệt | không có |

- Hệ thống ngoài và phòng ban xác thực bằng header `X-Api-Key` riêng từng bên (cấp trong Cài đặt).

## 3. Đơn hàng (shipments) — nguồn và trạng thái

**Nguồn (`source_type`):**
- `manual_receiving` — Kho tự nhập khi nhận hàng ở bến xe/shipper (màn Nhận hàng cũ).
- `external_system` — hệ thống ngoài gửi vào qua `POST /api/v1/inbound/orders`. Trùng `(external_system_id, order_code)` thì trả lại đơn cũ kèm `duplicate: true`, không tạo mới.
- `giao_nhan` — phiếu Giao nhận tại kho (mục 9), mã `GN-YYMMDD-NNN`.
- `appsheet` — phiếu chuyển từ AppSheet "hàng về kho" (`appsheet_id` = `QLKHO-…`), chỉ để tra cứu / báo cáo.
- Cờ `luu_tru = 1`: đơn "Chờ nhận" đẩy sang từ 9–11/2026 khi khovan chưa dùng thật — ẩn khỏi hàng đợi, không xoá.

**Trạng thái thùng hàng (`box_status`):**

| Mã | Nhãn | Vào trạng thái khi |
|---|---|---|
| `pending` | Chờ nhận | Đơn vừa được báo trước qua API |
| `received` | Đã nhận kho | Kho bấm nhận / nhập tay khi nhận / hệ gốc báo `received` / phiếu Giao nhận |
| `handed_over` | Đã bàn giao | Hành động gửi/kết thúc của Kho, hoặc hệ gốc báo `handed_over` |
| `qc_rejected` | Đã nhận — QC từ chối, chờ xử lý thủ công | linh-kien-app báo QC từ chối lô `TRA-` |
| `damaged`, `cancelled` | Hư hỏng / Đã huỷ | Dự phòng (chưa có luồng tự động) |

**Khu vực MB / MN** (`shipments.mien`, 14/12/2026 — `lib/mien.ts`): hệ gốc gửi kèm khi đẩy (`mien`, hoặc `sender_info.mien_xuat` / `mien_pxk` bac-nam, `khu_vuc_ma` MBx-MNx). **Đơn trả** (TR-, TRA-): miền kho xuất của PXK → miền theo mã sự cố SC… / TSC… (khovan hỏi app Bảo hành `GET /ra-soat/mien-case`) → khu vực KTV. BH- / TR- lấy miền thùng / phiếu trả của app Bảo hành; phiếu xuất LK lấy miền kho xuất hiệu lực; AppSheet theo người tạo phiếu (bảng người thao tác ngoài repo + miền tài khoản khovan); phiếu Giao nhận = miền người nhận. Đơn cũ bù 1 lần bằng `scripts/bu-khu-vuc.mjs`. **PXK** của đơn trả lưu `export_slip_code` (TR-: mã MISA "PXK…"; TRA-: phiếu PTL- của dòng trả), **mã sự cố** lưu `sender_info.ma_su_co` (mảng).

**Lọc theo khu vực tài khoản** (`users.mien`): bảng Giao nhận / Gửi đi mở sẵn lọc cột Khu vực = miền tài khoản + "(Trống)" (chưa rõ khu vực — không để sót việc), bỏ lọc được, bộ lọc mặc định người dùng tự lưu thắng; số đếm menu / cảnh báo / Tổng quan (`/api/giao-nhan/canh-bao`, `/api/gui-di/dem`) đếm cùng phạm vi; màn Đơn hàng lọc cột Khu vực tại máy (API vẫn nhận `?mien=MB|MN|trong`). Tài khoản không đặt miền thấy / đếm cả 2.

Mọi thay đổi ghi vào `shipment_events` (created, received, ticket_created, ticket_response, photo_uploaded, status_changed, external_action, day_he_goc, gan_ma_thung…).

## 4. Nhận diện luồng theo tiền tố mã đơn (đơn do hệ gốc đẩy sang)

Tiền tố = phần trước dấu `-` đầu tiên của `order_code` (`lib/orderPrefix.ts`).

| Tiền tố | Hệ gốc | Luồng | Kho thao tác ở đâu |
|---|---|---|---|
| `BH-` | suachua | Gửi bảo hành — Kho **nhận** hàng | Từ 07/12/2026: màn **Giao nhận › Nhận hàng** (mục 9). Nút cũ ở chi tiết đơn vẫn còn |
| `TR-` | suachua | Trả bảo hành — Kho **gửi** đi | Từ 10/12/2026: màn **Gửi đi** (mục 10). Nút cũ ở chi tiết đơn vẫn còn: Đóng gói / Gửi (bắt buộc mã vận đơn) / Kho xác nhận hộ kết thúc / Kết thúc không gửi |
| `PXK-`, `PMH-`, `PCN-`, `PTL-` ("họ PXK") | linhkien | Phiếu xuất kho (mua / công nợ / trả hàng) | Xuất thường: từ 10/12/2026 màn **Gửi đi** (mục 10), nút ở chi tiết đơn bỏ tạm ẩn; link `work_url` giữ dự phòng. `loai_don = tra_hang` (nhận hàng trả) không vào Gửi đi |
| `TRA-` | linhkien | Luồng C — KTV trả hàng, QC kiểm | Từ 07/12/2026: màn **Giao nhận › Nhận hàng** (mục 9) |
| Khác / nhập tay | — | Nhận hàng bến xe | Màn Giao nhận |

Quy tắc chung:
- Hành động của Kho gọi sang hệ gốc **trước**, chỉ ghi trạng thái cục bộ khi hệ gốc trả thành công; lỗi thì báo rõ cho Kho, không lệch trạng thái.
- `TR-` và họ PXK xuất thường (`loai_don` ≠ `tra_hang`) không có bước "Nhận hàng", nên backend chặn và UI ẩn nút nhận.
- Gọi linhkien (đường cũ) gửi **email** người thao tác trong `actor_label`; gọi suachua (đường cũ) gửi tên hiển thị. Đường mới của Giao nhận gửi `actor_email` cho cả 2 hệ.
- Cập nhật `UPDATE ... WHERE box_status='pending'` để chống bấm trùng.

## 5. Điểm nối hệ khác

| Chiều | Endpoint / cơ chế | Ghi chú |
|---|---|---|
| Hệ ngoài → khovan | `POST /api/v1/inbound/orders` | Báo trước đơn; `sender_info` là JSON tự do (gồm `loai_don`, `work_url`) |
| Hệ ngoài → khovan | `POST /api/v1/inbound/orders/{code}/status` | `box_status` ∈ `pending` (hệ gốc rút lại bước), `received`, `handed_over`, `qc_rejected`, `cancelled`; tuỳ chọn `buoc` (bước hệ gốc đã làm, vd `ktv_da_nhan`, `ket_thuc_khong_gui` → sự kiện `external_action`), `tracking_code`. Chỉ ghi khi đổi (gọi lặp không sinh sự kiện), đổi kiểu CAS; về `pending` thì bỏ mã vận đơn cũ. Tuỳ chọn `mien` / `mien_pxk` / `khu_vuc_ma` / `export_slip_code` / `ma_su_co` → chỉ điền ô còn trống |
| Hệ ngoài → khovan | `GET /api/v1/inbound/orders/{code}/status` | Tra trạng thái + ticket mới nhất |
| linhkien → khovan | `POST /api/partner/sync/ktv` | Đồng bộ danh bạ KTV vào `senders` (source `ktv_sync`, không sửa được từ khovan); lưu thêm `email`, `gmail`, `khu_vuc` |
| khovan → hệ ngoài (đọc) | Tra cứu ngược `lookup_url` (thay `{code}`), key `lookup_api_key` | Hệ cùng tài khoản Cloudflare gọi qua Service Binding (`GUI_BAO_HANH_SERVICE`, `LINH_KIEN_SERVICE`) để tránh lỗi 1042 |
| khovan → hệ ngoài (ghi) | `callPartnerAction` / `lib/heGoc.ts`: origin của `lookup_url` + đường dẫn, key `action_api_key` | Timeout 10 giây |
| Phòng ban → khovan | `GET /api/v1/department/shipments`, `/tickets`, `POST /tickets/{id}/respond` | Pull + phản hồi ticket |
| khovan → phòng ban | Webhook sự kiện `received`, `ticket_created`, ký HMAC-SHA256 (`X-Signature`) | Cron 5 phút gửi lại, backoff `min(60, 2^lần)` phút, tối đa 6 lần rồi `failed` |

- Link `work_url` chỉ được hiện khi bắt đầu bằng `http://` hoặc `https://`.
- **API "Kho" của 2 hệ gốc cho khovan** (`lib/heGoc.ts`, khoá `action_api_key`, header `lookup_auth_header`):
  - suachua `/api/partner/kho-action`: `GET /ping`, `GET /thung-dang-gui?q=&ktv=&mien=`, `GET /phieu-gui/trang-thai?ids=`, `POST /phieu-gui/{id}/tiep-nhan` {actor_email, ly_do_cham?, bao_su_co?}.
  - linhkien `/api/khovan-partner/kho-action`: `GET /ping`, `GET /tra-hang/cho-kho?q=&ktv=`, `GET /ly-do-cham`, `POST /tra-hang/{TRA}/kho-xac-nhan` {actor_email, so_luong_thuc_nhan?, ly_do_cham_id?}.
  - `actor_email` phải là tài khoản Kho đang hoạt động ở hệ gốc (trả `UNKNOWN_ACTOR` nếu không) — hệ gốc ghi người nhận kho = email thật, KPI / SLA đúng người.
- **Sức khoẻ kết nối** (Cài đặt › Kết nối hệ thống): mỗi lần gọi ghi `last_outbound_ok_at` / `last_outbound_err*`; hệ gốc gọi vào thành công ghi `last_inbound_ok_at` (tối đa 1 lần / 5 phút). Chọn thẻ hệ thống rồi bấm "Kiểm tra kết nối" ở thanh việc đáy (gọi `GET /ping`); cùng thanh có Sửa / dán khoá, Tắt (hỏi xác nhận) / Bật, Rà soát ngay, + Thêm hệ thống. Khoá chỉ hiện 4 ký tự cuối; admin dán khoá do kho khoá `etx87-khoa` cấp (mỗi lần đổi khoá ở hệ gốc phải dán lại ở đây). Tổng quan hiện thẻ đỏ khi kết nối lỗi.
- **App Bảo hành báo trạng thái về** (14/12/2026, cách B): sau mỗi bước đổi trạng thái thùng BH- / phiếu TR- (Kho tiếp nhận / báo sự cố, huỷ / mở lại / gửi lại thùng, Kho gửi / huỷ gửi / kết thúc không gửi / xác nhận thay, KTV nhận, Kế toán trừ công nợ) app Bảo hành đọc trạng thái hiện tại rồi gọi `.../status` (best-effort). Ánh xạ — BH-: `da_gui`→pending, `da_tiep_nhan`→received (Admin BH đã nhận → handed_over), `nhap` / `da_huy`→cancelled; TR-: `da_duyet_ke_toan`→pending, `da_gui` / khiếu nại / gửi thất bại→handed_over, `ktv_da_nhan`→handed_over + bước `ktv_da_nhan`, `ket_thuc_khong_gui`→handed_over + bước, `nhap` / `cho_ke_toan_duyet`→cancelled. Đơn "Đã huỷ" được hệ gốc báo lại (`POST /orders` trùng) → mở lại "chờ". Cron tự đóng của app Bảo hành (KTV không bấm nhận 14 ngày, tự huỷ thùng) không báo — để rà soát đêm vá.
- **App Đặt LK đẩy sang khovan** (tạm dừng 27/11 → **bật lại 14/12/2026**, `KHOVAN_TAM_DUNG="0"`): phiếu xuất lúc "Đã chốt xong đơn xuất" (kèm kho xuất bac / nam), thùng TRA- lúc Kế toán duyệt mềm (kèm PXK, mã sự cố, khu vực KTV — **lỗi khovan thì chặn Kế toán duyệt**, sự cố khoá → đặt lại "1" + deploy app Đặt LK), các bước Kho làm thẳng trên app Đặt LK báo `received` / `handed_over`.
- **Rà soát nửa đêm** (`lib/raSoatDem.ts`, cron `0 17 * * *` = 00:00 giờ VN; admin bấm **"Rà soát ngay"** ở Kết nối hệ thống, thẻ riêng đầu màn): (1) đơn không lưu trữ chưa xong — BH- (pending / received / cancelled), TR- và phiếu xuất PXK / PMH / PCN / PTL (pending / handed_over / cancelled, chưa có bước kết thúc), TRA- (pending / cancelled) → hỏi trạng thái thật (app Bảo hành `GET /phieu-gui/trang-thai`, `/phieu-tra/trang-thai`; app Đặt LK `GET /ra-soat/trang-thai`; 50 mã / lần) → áp bảng ánh xạ + bổ sung khu vực / PXK / mã sự cố còn trống; (2) `GET /ra-soat/dang-mo` của 2 hệ (thùng `da_gui`, phiếu trả `da_duyet_ke_toan`, phiếu xuất "Da chot xong don xuat", TRA- "Cho kho xac nhan") → mã khovan chưa có thì tạo bổ sung. Ánh xạ app Đặt LK — phiếu xuất: chốt xong→pending, Đang gửi KTV→handed_over, KTV đã nhận / Hàng trừ kho / Kho đã kết thúc→handed_over + bước tương ứng, Kế toán huỷ / quay lại Kế toán→cancelled (loại trả hàng: chốt xong→pending, Kho đã nhận hàng trả→received); TRA-: chờ Kho→pending, chờ QC / TN đã duyệt→received, Từ chối→qc_rejected, Đã huỷ→cancelled. Kết quả lần gần nhất lưu KV `ra_soat_dem` (theo nhóm: xét / sửa; thêm; bổ sung; lỗi).
- **Tên nguồn gọn** (migration `0004`): `external_systems.name` = "App Bảo hành" / "App Đặt LK"; nhãn sự kiện cũ còn tên dài được thay khi hiển thị (`frontend/src/lib/tenGon.ts`).

## 6. Ticket bàn giao cho phòng ban

- Kho/Điều vận (`shipments:handover`) tạo ticket: phòng ban, phương thức (`xe`, `ship`, `ktv_truc_tiep`, `khac`), mã vận đơn, giờ gửi, giờ dự kiến giao.
- Phản hồi: `acknowledged` / `rejected` / `delivered`. Phòng ban tự gọi API, hoặc Kho ghi nhận thay (`shipments:respond`, Điều vận không có quyền này).
- 1 đơn có thể có nhiều ticket. Phiếu Giao nhận dùng 3 phòng ban khai sẵn: `ADMIN_BH`, `KE_TOAN`, `SCVP` (mục 9); ticket có thêm `ma_xac_nhan`, `responded_by_user_id`.

## 7. Ảnh, báo cáo

- Ảnh thùng hàng upload lên Google Drive qua 1 tài khoản admin uỷ quyền một lần (Cài đặt › Google Drive); refresh token mã hoá lưu D1. **Chưa kết nối Drive thì không tải được ảnh** (phiếu vẫn lưu, báo lỗi ảnh).
- Báo cáo tháng: tháng đã qua được chốt cố định vào `monthly_reports` bởi cron `0 0 1 * *` (UTC); tháng hiện tại tính trực tiếp. Gồm: tổng đơn, theo trạng thái, thời gian xử lý TB, theo đối tác / phòng ban / người gửi / loại hàng.

## 7a. Thiếu hàng từ app Đặt LK (Đợt 2 + Đợt 3, 14/12/2026)

- App Đặt LK đẩy ticket thiếu LK (TLK) / thiếu hàng bảo hành (THB) mỗi khi tạo / đổi trạng thái: `POST /api/v1/thieu-hang` (khoá hệ ngoài, chỉ `linh_kien_app`) → bảng `thieu_hang` (khoá `loai` + `ma`; `dang_mo` = còn ở phần Kho / Mua hàng; miền chuẩn hoá từ khu vực / `bac`·`nam`). Bản tin mang `doc_luc` (lúc app Đặt LK đọc trạng thái) — chỉ ghi khi mới hơn hoặc bằng bản đang có (đến muộn / lộn thứ tự không ghi đè).
- TLK không còn tạo "đơn hàng" `thieu_lk` trong `shipments` (1.448 đơn cũ đã lưu trữ giữ nguyên).
- **Màn Thiếu hàng** (`/thieu-hang`, quyền `thieu_hang:xem` / `thieu_hang:xu_ly` — migration 0007 thêm vào Kho / Điều vận / Xem báo cáo): danh sách đọc bản sao (`GET /api/thieu-hang`: đang mở + đóng 90 ngày, `tat_ca=1` tất cả); số menu `GET /api/thieu-hang/dem` (`th_cho_kho` = "Cho kho xu ly", `th_cho_hang` = tiếp nhận / cập nhật / chờ mua / mua đã đặt, `th_eo_ve` = có cảnh báo EO đã về; chỉ phiếu mở, phạm vi miền tài khoản + chưa rõ miền). Chi tiết `GET /api/thieu-hang/:loai/:ma` hỏi thẳng app Đặt LK (`/thieu-hang/:loai/:id` + nhật ký), lỗi thì hiện bản sao (không cho thao tác). Thao tác `POST /api/thieu-hang/:loai/:ma/thao-tac` → app Đặt LK `/thieu-lk/:id/log` hoặc `/thieu-hang-bh/:id/log` với `actor_email` = email tài khoản khovan; OK thì đọc lại chi tiết cập nhật bản sao. Bước theo loại + trạng thái: TLK Chờ Kho → Tiếp nhận / Đã có hàng / Chuyển Mua hàng / Từ chối sai TT; đã tiếp nhận → Hàng đã về / Cập nhật ngày / Chuyển Mua hàng / Từ chối; Mua hàng đã đặt → Hàng đã về / Cập nhật; THB Chờ Kho → Tiếp nhận / Hàng đã về / Chuyển Mua hàng / Từ chối; đã tiếp nhận → Hàng đã về / Chuyển Mua hàng / Từ chối; chờ / đã đặt mua → Hàng đã về.
- **Kéo đối chiếu** (`lib/thieuHang.ts keoDoiChieu`): cron mỗi 30 phút (trong lượt */5, phút 0–4 và 30–34) + khi mở màn (tối đa 1 lần / 2 phút) + Admin "Đối chiếu ngay" (`POST /api/thieu-hang/keo`). Hỏi `/thieu-hang/cho-kho?cap_nhat_tu=<lần trước − 15 phút>` → lưu (cùng hàm `luuBanTin` với kênh đẩy); phiếu khovan còn mở mà app LK không còn trả → hỏi chi tiết từng phiếu (≤ 50 / lượt) để đóng (404 → "Không còn bên app Đặt LK"). "Kênh đẩy bỏ sót" = bản lệch / thiếu mà thay đổi bên app LK đã cũ hơn 5 phút → cron báo Quản trị viên (Web Push) + thẻ ở Kết nối hệ thống (KV `thieu_hang_keo`). Lần kéo đầu tiên không tính bỏ sót, không báo.
- **Thông báo "Thiếu hàng mới"** (`baoThieuHangMoi`): phiếu khovan lần đầu thấy ở "Cho kho xu ly", tạo trong 24 giờ → vai Kho cùng miền, mở chi tiết.
- **NTH — KTV báo nhận thiếu** (15/12/2026): app Đặt LK đẩy phiếu `nhan_thieu` (loai `NTH`, mã NTH-…, ma_don_goc = PXK, đang mở = "Cho kho kiem tra"). Menu "KTV báo nhận thiếu" (`th_nth`, số trên icon cộng chung với "Chờ Kho xử lý"). Chi tiết: luồng KTV báo → Kho kiểm tra → Kế toán cân đối → Xong + bảng dòng (đã xuất / KTV báo / Kho xác nhận) + ảnh KTV. Kho: **Xác nhận thiếu** (SL thực nhận từng dòng, mặc định = SL KTV báo, 0 → SL xuất; bắt buộc phương án Gửi bù / Hoàn tiền; ít nhất 1 dòng thiếu) → app Đặt LK `POST /nhan-thieu/:id/kho` (cùng hàm nút trên app) → phiếu "Chờ Kế toán", PXK "KTV đã nhận"; **Từ chối** (ghi chú bắt buộc) → "Kho từ chối", PXK chờ KTV xác nhận lại (+10 ngày). Bước Kho không đụng tiền — hoàn tiền / đơn gửi bù do Kế toán trên app Đặt LK. Thông báo đẩy "KTV báo nhận thiếu" cho Kho cùng miền (phiếu tạo trong 24 giờ).
- Trạng thái phiếu xuất / thùng TRA- từ app Đặt LK: từ Đợt 2 app đó báo MỌI lần đổi (hàng đợi + trigger) kèm bước — TRA- "Tu choi" trước khi về kho = huỷ, sau khi Kho nhận = QC từ chối (`qua_kho`); rà soát đêm dùng cùng ánh xạ (+ "Cho TN duyet tong" = đã nhận).

## 7c. Nhánh menu "Tất cả" + tồn quá hạn theo SLA hệ gốc (16/12/2026)

- Nguồn quá hạn: app Đặt LK tự tính hạn (`sla_buoc`, giờ làm việc, bật / tắt từng bước) và ghi vi phạm khi quá hạn. khovan không tính lại: cron 30 phút (`lib/quaHanGoc.ts`) gọi `GET kho-action/vi-pham/dang-mo` → thay toàn bộ bảng `qua_han_goc` (buoc, ma, khovan_id, han…); lỗi thì giữ bản cũ, kết quả lần kéo ở KV `qua-han-goc:lan-keo`. Bước SLA tắt bên app Đặt LK = không bao giờ quá hạn.
- **Giao nhận** (`sqlQuaHanGn`, cột `qua_han`): Đang tồn = phiếu tính việc (khovan + AppSheet từ ngày dùng thật) ở Lỗi / Chưa đẩy / Thiếu mã / Chờ bên nhận. Tồn quá hạn = chờ Kế toán / SCVP quá 24h kể từ lúc giao, hoặc chờ GS khu vực mà app Đặt LK đã ghi vi phạm `gs_xac_nhan_may`. Đã xong = Xong trừ Tiêu huỷ; Bị từ chối; Tiêu huỷ = phương án tiêu huỷ.
- **Gửi đi** (`sqlQuaHanGui`): Đang tồn = chờ gửi + đã gửi chờ nhận. Quá hạn chưa gửi = chờ gửi và (TR-: app Bảo hành báo quá SLA bước 10 — từ 16/12/2026, giờ làm việc; khi chưa kéo được lần nào từ app Bảo hành thì mốc tạm 8h từ lúc hệ gốc báo; phiếu xuất app Đặt LK: có vi phạm `kho_xuat` còn mở). Đã huỷ = `box_status` cancelled.
- **Thiếu hàng**: Đang tồn = `dang_mo`; Tồn quá hạn = đang mở + có vi phạm `kho_thieu` / `mua_hang_dat` (TLK và THB — từ 16/12/2026 app Đặt LK tính SLA THB dùng chung 2 bước này). "Mua hàng đã lên EO" (TLK) tính vào "Đang chờ hàng". Đã huỷ = Đã huỷ bỏ / Đã huỷ / Không còn bên app Đặt LK; đóng còn lại = Đã xong.
- Luồng mốc chi tiết: mốc quá hạn tô vàng (Giao nhận bước bên nhận, Gửi đi bước Gửi — TR- tính cả mốc đã qua nếu gửi trễ quá 8h, Thiếu hàng bước Kho tiếp nhận / Chờ hàng).
- Bảng: bộ lọc cột + sắp xếp + khoảng nhanh giữ trong sessionStorage theo trang + mục menu (`?loc=`), mở chi tiết rồi Back vẫn còn.

## 7d. Giải trình tồn / quá SLA (16/12/2026)

Chủ hệ thống: *"kéo toàn bộ SLA và cảnh báo giải trình tồn từ các hệ thống liên kết với app kho vận về, logic tương tự các hệ thống đó, yêu cầu nhân viên và các vai trò giải trình lý do tồn và quá sla"*. Chốt: giải trình nhập trên khovan **ghi ngược về hệ gốc**; app Bảo hành thêm API SLA; quá SLA chưa giải trình → **chặn thao tác**; vai trò giải trình trên khovan = Kho, Kế toán, SCVP; GS giải trình trên app Đặt LK (khovan chỉ hiện).

- **Kéo SLA** (`lib/quaHanGoc.ts`, cron 30 phút, mỗi hệ thay riêng phần của mình trong `qua_han_goc`, lỗi giữ bản cũ):
  - App Đặt LK `GET kho-action/vi-pham/dang-mo` (cột `he = 'linhkien'`): vi phạm còn mở + `vp_id`, `bo_phan`, trạng thái giải trình (`Cho giai trinh` → `cho`, `Da giai trinh` → `da`, `Ton CEO` → `ton_ceo`), hạn giải trình.
  - App Bảo hành `GET kho-action/sla/dang-mo` (`he = 'suachua'`): mọi đối tượng ở bước chủ Kho có giải trình BO — 10 Kho in / đóng gói / gửi trả (8h LV), 11B khiếu nại vận chuyển (từ 17/12/2026 bước 2 "Vận chuyển về Kho" chỉ theo dõi: không ai giải trình, Kho nhận thùng trễ không phải nhập lý do chậm — app Bảo hành gửi cờ `bat_ly_do` ở `/thung-dang-gui`, màn Nhận hàng chỉ bắt khi cờ bật) — kể cả chưa quá hạn (`qua_han = 0`); `gt_trang_thai` = `cho` khi quá hạn (không tạm dừng) chưa giải trình, `da` khi đã có giải trình lần dừng bước hiện tại. Danh mục lý do (lọc bên Kho) lưu KV `qua-han-goc:lan-keo:suachua`.
  - Bước của chính khovan: Kế toán / SCVP xác nhận phiếu giao nhận quá **24h** (giờ đồng hồ, luật "Chờ xác nhận > 24h" sẵn có) — giải trình lưu bảng `giai_trinh_kv` (nguồn chuẩn).
- **Việc giải trình** (`lib/giaiTrinh.ts dsViec`): gom 3 nguồn; ai giải trình: Kho = `kho_thieu` / `kho_xuat` / `th_kho` + 3 bước app Bảo hành; Kế toán = `kt_xac_nhan`; SCVP = `scvp_xac_nhan`; GS = `gs_xac_nhan_may` (chỉ xem); Quản trị viên mọi việc trừ GS. Phạm vi miền tài khoản như các danh sách khác. Vi phạm app Đặt LK đã "Tồn CEO" không giải trình được nữa (luật app Đặt LK).
- **Giải trình** (`POST /api/giai-trinh`, 1 hoặc nhiều việc cùng hệ): lý do (danh mục hệ gốc; khovan dùng danh mục cố định), lỗi thuộc về (app Đặt LK: nội bộ / đối tác; app Bảo hành + khovan: nội bộ / đối tác / của tôi / khác), nội dung ≥ 5 ký tự, bằng chứng chữ + ≤ 5 ảnh (`POST /api/giai-trinh/anh` → Google Drive thư mục "Giải trình"); app Bảo hành bắt buộc bằng chứng khi không phải "Lỗi của tôi". Gửi hệ gốc: app Đặt LK `POST kho-action/vi-pham/:id/giai-trinh` (người = email khovan), app Bảo hành `POST kho-action/giai-trinh` (vai BO, người = email khovan). Mọi lần nhập ghi `giai_trinh_kv` (kể cả lần hệ gốc từ chối, `ket_qua = loi: …`); thành công → bản sao đổi `da` ngay (không chờ lượt kéo).
- **Chặn thao tác** (409 `CAN_GIAI_TRINH { viec }`): Kế toán / SCVP xác nhận phiếu (`POST /giao-nhan/:id/xac-nhan`); Kho gửi / đóng gói / kết thúc phiếu TR- / phiếu xuất (`POST /shipments/:id/external-action`); Kho thao tác TLK / THB (`POST /thieu-hang/:loai/:ma/thao-tac`). Frontend (`api/client.ts` + `components/GiaiTrinh.tsx GiaiTrinhToanCuc`) mở tấm giải trình, xong tự gửi lại thao tác 1 lần. Nhận hàng BH- / TRA- giữ luồng "lý do chậm" của hệ gốc (đó là giải trình bước đó bên hệ gốc).
- **Bấm 1 dòng** ở màn Giải trình: mở màn chi tiết khi việc có trên khovan (TLK / THB → Thiếu hàng; TR- / phiếu xuất → Gửi đi; Kế toán / SCVP / GS → Giao nhận); còn lại (thùng BH- đang về, đơn trả DDH-…) mở tấm "Chi tiết việc" (bước, hạn, trạng thái, ↗ hệ gốc, nút Giải trình).
- **Số đếm**: `gt_cho` (việc chờ chính mình giải trình), `gt_ton_ceo` trong `/giao-nhan/canh-bao` → menu "Giải trình", cột icon, thẻ Tổng quan.

## 7b. Thông báo đẩy theo vai trò (Web Push, 14/12/2026 — `KE_HOACH_THONG_BAO_THIEU_HANG.md` phần A)

- Mỗi người tự bật trên từng máy / trình duyệt (tấm **Tài khoản** › "Bật thông báo"; sau đăng nhập có tấm nhắc 1 lần nếu máy chưa bật, trừ vai trò Xem báo cáo). Đăng ký lưu `push_subscriptions` (endpoint là khoá); thiết bị chết (404/410) tự xoá. Mỗi lần mở app tự kiểm khoá: khoá máy chủ đổi → tự đăng ký lại.
- Khoá VAPID riêng khovan: công khai = vars `VAPID_SERVER_PUBLIC_KEY` (+ `VAPID_SUBJECT`), bí mật = secret `VAPID_SERVER_PRIVATE_KEY` — bản gốc ở kho khoá etx87-khoa (`khovan__VAPID_SERVER_PRIVATE_KEY`). Mọi khoá bí mật đặt / đổi bằng lệnh `dat-khoa <worker> <TÊN>` (ghi bản gốc trước rồi mới đẩy Cloudflare), KHÔNG `wrangler secret put` tay. Đổi khoá VAPID: sinh cặp mới → `dat-khoa khovan VAPID_SERVER_PRIVATE_KEY` → sửa khoá công khai trong `wrangler.toml` → commit → phát hành; máy đã bật tự đăng ký lại khi mở app. Thiếu khoá → thông báo đẩy tắt, không lỗi.
- Ai nhận gì (`lib/thongBao.ts`, tức thì từng phiếu, gộp trên máy theo mã phiếu):
  - hệ gốc đẩy **đơn mới** (`POST /api/v1/inbound/orders`, không trùng): TR- / PXK / PMH / PCN / PTL (không phải đơn trả) → "Phiếu chờ gửi mới" → mở Gửi đi › chi tiết; BH- / TRA- / phiếu xuất loại trả hàng → "Hàng sắp về kho" → mở Nhận hàng điền sẵn mã. Người nhận: vai Kho + Điều vận cùng miền.
  - phiếu giao nhận vừa tạo chờ **Kế toán** / **SCVP** → vai Kế toán / SCVP cùng miền.
  - người Kho nhận hàng của phiếu: liên kết **lỗi nghiệp vụ** ở lượt tự đẩy lại; **chưa đẩy được** tới lần thứ 3; ticket bị **từ chối** (Kế toán / SCVP trên khovan, Admin BH qua đối chiếu, phòng ban qua API).
  - **kết nối hệ gốc chuyển từ tốt sang lỗi** (lần chuyển, không lặp) → vai Quản trị viên.
- "Cùng miền": tài khoản không đặt miền nhận cả 2; đơn chưa rõ miền gửi mọi người đúng vai. Quản trị viên không nhận việc của Kho (chọn theo tên vai trò). Rà soát đêm / đồng bộ bù không báo. Gửi chạy nền, lỗi chỉ ghi log.
- API: `GET /api/push/vapid-public-key`, `GET /api/push/cua-toi`, `POST /api/push/subscribe`, `/unsubscribe` (chỉ của mình), `/thu` (gửi thử cho chính mình).
- Giới hạn nền tảng: iPhone chỉ nhận khi đã thêm app vào Màn hình chính (iOS 16.4+); Android không hiện số trên biểu tượng; quyền thông báo bị chặn thì phải mở lại trong cài đặt trang web.

## 8. Phát hành

- Chỉ deploy bằng `npm run release`: chặn nếu git chưa sạch → tăng `VERSION` +0.001 và commit → build frontend, copy vào `backend/public/` → `wrangler d1 migrations apply --remote` → `wrangler deploy` → kiểm tra production đang phục vụ đúng file JS vừa build → gắn tag `vX.XXX`.
- `/health` trả `{ ok, version }`.
- Đổi schema = 1 file trong `backend/migrations/` (`0001_baseline` = schema.sql tại v1.025, `0002_gd0_nen`, `0003_giao_nhan`, `0004_ten_gon_he_goc`, `0005_thong_bao_day` = bảng `push_subscriptions` + `handover_tickets.doi_chieu_luc`, `0006_thieu_hang` = bảng `thieu_hang`). Migration chỉ ADD COLUMN / CREATE / INSERT (code cũ vẫn chạy trên schema mới). `schema.sql` giữ làm tài liệu gốc.

## 9. Giao nhận hàng tại kho — 1 lần thao tác (GĐ1, thay AppSheet "hàng về kho")

- **Màn Nhận hàng** (`/giao-nhan/nhan-hang`, quyền `giao_nhan:nhan`): quét / gõ mã (thùng `BH-`, `TRA-`, mã vận đơn) → `GET /api/giao-nhan/tra-cuu` tra song song app Bảo hành (thùng `da_gui`, theo miền của Kho) + app Đặt LK (dòng trả hàng "Cho kho xac nhan") + phiếu khovan (báo trùng). Chọn KTV → `GET /viec-cua-ktv` liệt kê mọi thùng đang chờ của KTV đó để tick.
- **Phương án** tự theo thùng đã tick: có `BH-` → `admin_bh`; có `TRA-` → `tra_hang`; không tick → Kho chọn `admin_bh` / `ke_toan_nhap_kho` / `scvp` / `tieu_huy`. Không trộn BH- và TRA- trong 1 phiếu.
- **Bắt buộc**: người gửi, nhãn hàng, số thùng ≥ 1, ≥ 1 ảnh (kiểm ở giao diện; ảnh tải lên Drive sau khi tạo phiếu, lỗi ảnh không mất phiếu), lý do chậm khi thùng quá SLA, lý do tiêu huỷ. Hàng BH không tick thùng → phải tích "Chưa có mã thùng" (phiếu `thieu_ma_thung = 1`, gắn mã sau qua `POST /:id/gan-ma`).
- **Bấm "Nhận hàng"** (`POST /api/giao-nhan`): tạo phiếu + `phieu_lien_ket` (1 dòng / mã gốc) + ticket theo phương án, rồi đẩy ngay từng liên kết:
  - OK → `da_day`; hệ gốc báo đã được nhận trước (Kho bấm thẳng trên app gốc / Admin BH nhận tận tay) → `bo_qua`;
  - lỗi nghiệp vụ (thiếu lý do chậm, Kho chưa có tài khoản ở hệ gốc, SL sai…) → `loi_nghiep_vu`, Kho bổ sung rồi đẩy lại (`POST /:id/lien-ket/:lk/day-lai`);
  - lỗi mạng / 5xx / 401 khoá / chưa cấu hình → `cho_day`, cron 5 phút tự đẩy lại (chờ 5 · 10 · 20 · 40 · 60 phút…, tối đa 48 lần) bằng tài khoản Kho đã tạo phiếu. Phiếu không còn người nhận hàng (tài khoản bị xoá) → chuyển `loi_nghiep_vu` mã `KHONG_CON_NGUOI_NHAN` để Kho bấm "Đẩy lại" (không chặn hàng đợi).
  - hệ gốc trả `WRONG_STATE` mà đơn đã qua bước Kho → `bo_qua` ("đã nhận trước"): BH- `da_tiep_nhan` / Admin đã nhận; TRA- `Cho QC xac nhan`, `TN da duyet`, `Cho TN duyet tong`. TRA- `Tu choi` vẫn là lỗi nghiệp vụ (trạng thái này có cả trước lẫn sau bước Kho).
- Mã gốc đã nằm ở phiếu khác (`da_day` / `cho_day`) → chặn tạo trùng.
- **Bên nhận**: Admin BH xác nhận trên app Bảo hành — cron 5 phút đối chiếu `GET /phieu-gui/trang-thai` (lô 50 mã) **theo cả phiếu**: mọi thùng BH- của phiếu đã đẩy xong và Admin đã nhận đủ → ticket `acknowledged`; có 1 thùng Admin từ chối / về `nhap` / `huy` / `da_huy` → `rejected`; còn lại chờ. Mỗi lượt xét 50 ticket lâu chưa đối chiếu nhất (`handover_tickets.doi_chieu_luc`) → tồn nhiều vẫn xoay vòng; app Bảo hành lỗi thì lượt đó bỏ, lượt sau thử lại. Kế toán (`ke_toan_nhap_kho`, bắt buộc mã `PNK…` / `3TDO-…`) và SCVP xác nhận / từ chối (lý do bắt buộc) trên khovan, chọn nhiều được ở danh sách. Tiêu huỷ không ai duyệt. Hàng trả `TRA-`: QC tiếp tục trên app Đặt LK.
- **Trạng thái tổng** của phiếu: lỗi > chưa đẩy được > thiếu mã thùng > chờ bên nhận > bị từ chối > xong. **Cảnh báo** (`GET /canh-bao`, số trên menu + Tổng quan): lỗi, chưa đẩy được, thiếu mã, chờ Kế toán, chờ SCVP, chờ > 24h, nhận hôm nay, **thùng đang về chờ nhận** (BH- + TRA- hệ gốc đẩy sang, `box_status` pending, không lưu trữ), kết nối lỗi. Từ 15/12/2026: chờ Kế toán / SCVP / > 24h đếm phiếu khovan **+ phiếu AppSheet từ 07/12/2026 00:00 VN** (`MOC_DUNG_THAT`; phiếu AppSheet cũ hơn còn "Đang chờ" không làm phình số); "nhận hôm nay" = phiếu khovan + AppSheet từ **00:00 giờ VN** (bản cũ lệch về 07:00 hôm qua). Theo miền tài khoản (+ chưa rõ khu vực). Tổng quan có thêm thẻ "Chờ gửi" (= `GET /api/gui-di/dem`); mỗi thẻ mở đúng danh sách lọc sẵn (`/giao-nhan?loc=hom_nay | cho_qua_24h | …`, Nhận hàng, Gửi đi).
- **Mã yêu cầu (case / Lada)** (từ 15/12/2026, tuỳ chọn, nhiều mã): Nhận hàng / Sửa phiếu gõ hoặc quét mã → `GET /api/giao-nhan/tra-ma-yc?id=` → app Bảo hành `GET /api/partner/kho-action/tra-ma-yeu-cau` (đúng đường tra của màn thêm đơn đổi trả: case DVBH trước, không thấy mà dạng mã Lada → tra hệ Lada) trả khách / sản phẩm / KTV / tỉnh. Không tìm thấy / hệ gốc lỗi → cảnh báo vàng, vẫn lưu. Lưu `shipments.inquiry_code` = "SC1, LD2" (cùng cột "Mã truy vấn" AppSheet, có cột lọc ở Danh sách) + `raw_payload.ma_yeu_cau` (kết quả tra lúc nhập).
- **Sửa phiếu** (từ 15/12/2026, `PATCH /api/giao-nhan/:id`): chỉ phiếu tạo trên khovan; trong **48 giờ** kể từ lúc nhập: **mọi người có quyền Nhận hàng (`giao_nhan:nhan` — Nhân viên Kho, Điều vận) thuộc miền của phiếu** (người không gắn miền = cả 2 miền; phiếu trống miền ai trong Kho cũng sửa); **Admin mọi lúc**; không có quyền / khác miền / quá hạn → 403 kèm lý do. Nhật ký ghi "Sửa phiếu (người tạo / Kho / Admin)". Sửa được mọi ô nhập liệu + đối tác + mã yêu cầu. **Đổi phương án** chỉ khi phiếu không gắn thùng hệ gốc và bên nhận chưa xác nhận / từ chối: xoá ticket chờ cũ, tạo ticket phòng ban mới + báo thông báo đẩy; sang Tiêu huỷ phải có lý do. Ảnh: thêm (tải lên ngay) / gỡ khỏi phiếu (`DELETE /:id/anh/:attId`, file Drive giữ nguyên, phải còn ≥ 1 ảnh). Mỗi lần lưu ghi sự kiện `chinh_sua` {cột: [cũ, mới]} (nhãn hàng / đối tác ghi tên) — hiện ở Nhật ký chi tiết phiếu.
- **Chi tiết phiếu** (từ 15/12/2026): khối "Thông tin phiếu" hiện mọi ô đã nhập (ô trống "—"); khối **Ảnh kiện hàng** luôn hiện, ảnh thu nhỏ, bấm phóng to — ảnh đọc qua `GET /api/giao-nhan/:id/anh/:attId` (khovan đọc hộ từ Drive bằng kết nối Google Drive của hệ thống, người xem không cần quyền Drive; ảnh không tải được → ô "mở trên Drive"). Ảnh phiếu AppSheet cũ chỉ còn tên tệp. **Mã thùng liên kết** có nút ↗ mở thẳng ở hệ gốc bằng link sẵn có của app đó (`components/MaCopy.tsx` `linkHeGoc`): BH- / TR- / DH- → `suachua…/<mã>`, TRA- / DDH- / PMH- / PCN- / PTL- / PXK- / TLK- → `linhkien…/<mã>` (app gốc tự mở chi tiết sau đăng nhập, quyền xem do app gốc quyết định) — ở chi tiết phiếu, cột "Mã thùng hệ gốc" Danh sách, kết quả sau Nhận hàng.
- **Đối tác thiếu** (từ 15/12/2026): ô Đối tác ở Nhận hàng / Sửa phiếu có "＋ Thêm đối tác mới" — nhân viên Kho (`giao_nhan:nhan`) thêm được vào danh mục chung (`POST /api/partners`; trùng tên không dấu / hoa thường → dùng lại đối tác sẵn có, đang ẩn thì bật lại). Sửa / ẩn / xoá đối tác vẫn chỉ Admin. Phiếu đã tạo thiếu đối tác → Kho cùng miền bổ sung trong Sửa phiếu 48 giờ.
- **Lý do tiêu huỷ gần đây** (từ 15/12/2026): `GET /api/giao-nhan/ly-do-tieu-huy` — 30 lý do khác nhau dùng gần nhất trong 180 ngày (mọi tài khoản, gộp không phân biệt hoa thường / khoảng trắng, bỏ "Chuyển từ AppSheet"); ô lý do ở Nhận hàng / Sửa phiếu có 8 nút chọn nhanh + gợi ý khi gõ (`components/LyDoTieuHuy.tsx`), vẫn gõ lý do mới được.
- **Ô chọn có tìm kiếm** (`components/SearchableSelect.tsx`, > 5 lựa chọn): danh sách vẽ ở `document.body` (`position:fixed`) để không bị thẻ / tấm trượt cắt; lật lên trên khi dưới thiếu chỗ.
- **Quyền tải ảnh** (`POST /api/shipments/:id/photos`): `shipments:photo` **hoặc** `giao_nhan:nhan` **hoặc** `shipments:handover` (từ 15/12/2026 — trước đó vai Điều vận nhận hàng nhưng ảnh bị 403).
- **Quét mã bằng camera** (`lib/useBarcodeScanner.ts`, `components/NutQuetMa.tsx` — bước 1, Mã vận chuyển, Mã case / Lada): bộ đọc `BarcodeDetector` của trình duyệt nếu có (Chrome Android), không có (iPhone, Firefox, trình duyệt Zalo…) → thư viện `barcode-detector` (ZXing WASM, tải khi bấm quét lần đầu, WASM đóng gói cùng app). Mã vạch Code 128 / 39, EAN-13, QR; có "Chọn ảnh có mã". Nút hiện khi máy có camera.
- **Ảnh lúc Nhận hàng**: 2 nút "📷 Chụp ảnh" (mở camera) và "🖼 Chọn từ thư mục" (chọn nhiều ảnh có sẵn) — `components/ChonAnh.tsx`; ảnh được thu nhỏ trên máy trước khi gửi (cạnh dài ≤ 1600px, JPEG 0,82; ảnh nhỏ / không đọc được gửi nguyên bản).
- **Người gửi "Chưa xác định"** (17/12/2026, migration 0012 `shipments.nguoi_gui_chua_xd`): ô KTV ở Nhận hàng có lựa chọn đầu "Chưa xác định" (thùng về không rõ ai gửi) → phiếu `loai_doi_tuong` = ktv, `sender_name` = "Chưa xác định", `sender_ma` trống, cờ = 1. Không dùng với GS khu vực (cần KTV / khu vực) và không đi kèm thùng BH- / TRA- (tick thùng → tự lấy KTV của thùng). Bỏ cờ khi: **Kế toán / SCVP xác nhận** — `POST /:id/xac-nhan` bắt buộc `nguoi_gui` (KTV chọn từ danh sách / Đối tác / Khách lẻ), thiếu → 422 `CHUA_XD_NGUOI_GUI`, từ chối thì không bắt; xác nhận hàng loạt bỏ qua phiếu này (mở từng phiếu); **Giao Admin BH** — thành phiếu "chưa có mã thùng", Kho gắn mã (tìm theo mã thùng / mã vận đơn / tên KTV) → khovan hỏi app Bảo hành KTV của thùng TRƯỚC khi báo tiếp nhận rồi điền người gửi (không đổi app Bảo hành); **Kho sửa phiếu** chọn người gửi thật. Mỗi lần xác định ghi nhật ký `xac_dinh_nguoi_gui`. Sửa phiếu sang GS khu vực khi còn "Chưa xác định" → chặn.
- **Phương án "GS khu vực xác nhận"** (`gs_khu_vuc`, từ 15/12/2026 — `lib/gsKhuVuc.ts`): Kho chọn GS (mặc định GS chính khu vực của KTV — khu vực KTV đồng bộ từ app Đặt LK,
  danh sách khu vực + GS hỏi trực tiếp app Đặt LK `GET /api/giao-nhan/gs-khu-vuc`; không có thì Kho chọn) → ticket `dept_gs_kv` + đẩy yêu cầu sang app Đặt LK (`POST /gs-may`;
  lỗi → `gs_day = 0`, cron 5 phút đẩy lại). GS xác nhận / từ chối (lý do) trên app Đặt LK (menu "Chờ giám sát xác nhận máy từ kho"; SLA 8 giờ làm việc + vi phạm tính bên đó)
  → kết quả về `POST /api/v1/gs-may/:id/ket-qua` (hàng đợi app Đặt LK) + cron đối chiếu `GET /gs-may/trang-thai` → ticket acknowledged / rejected (từ chối báo người tạo
  phiếu). Không xác nhận GS trên khovan. Sửa phiếu: đổi GS khi GS chưa xử lý; bỏ phương án GS → huỷ bên app Đặt LK trước (GS đã xử lý → chặn). Ảnh: app Đặt LK đọc qua
  `GET /api/v1/gs-may/:id(/anh/:attId)` (khoá hệ thống linh_kien_app). Cảnh báo: `cho_gs`, `cho_gs_qua_8h` (giờ thực, chỉ để nhắc), `gs_chua_day`.
- **Tải ảnh có tiến độ** (từ 15/12/2026): `lib/taiAnhTienDo.ts` + `components/LuoiAnh.tsx` — Nhận hàng xem trước ảnh, sau khi tạo phiếu hiện % / ✓ / ✕ từng ảnh (Thử lại);
  Sửa phiếu ảnh lưu ngay khi tải xong, "Lưu thay đổi" khi chỉ thêm / gỡ ảnh báo đã lưu (không còn "Chưa đổi gì").
- **Nút quét tròn nổi (điện thoại, từ 15/12/2026 — `components/NutQuetNoi.tsx`)**: quét → tìm nhanh; khớp đúng 1 phiếu Giao nhận → mở chi tiết (đã tiếp nhận), nhiều phiếu → phiếu mới nhất, không có → Nhận hàng `?ma=` (tự tra). Điện thoại: nút / ô nhập ≥ 46px, ô nhập chữ 16px.
- **Lọc nhanh khoảng ngày** (Giao nhận, Gửi đi — `components/KhoangNhanh.tsx`, từ 15/12/2026): Hôm nay / Hôm qua / Tuần này (từ thứ Hai) / Tất cả, mốc 00:00 giờ VN; mặc định Tuần này, mở từ bộ lọc việc (`?loc=`) → Tất cả. **Nút 📷 quét** cạnh ô tìm nhanh thanh trên: quét → tìm; 1 kết quả khớp → mở luôn phiếu.
- **Danh sách** (`GET /api/giao-nhan?tu=&den=`, mặc định 90 ngày, tối đa 5000 dòng, lọc / sắp trên tiêu đề cột ở máy): gồm phiếu khovan + AppSheet; cột "Tốc độ" = Kho nhận → bên nhận xác nhận ≤ 24h ("Dưới 24h") hay không (như AppSheet). **Nhóm 2 cấp** (15/12/2026): Người nhận (người Kho nhận = cột "Kho nhận") › Ngày nhận (giờ VN, mới nhất trước), mỗi dòng nhóm có số phiếu; nhóm áp SAU lọc / ô tìm / sắp xếp (số đếm theo dòng đã lọc, sắp xếp cột áp trong từng nhóm); bấm dòng nhóm = thu gọn / mở; nút "▤ Nhóm" bật / tắt (nhớ trên máy), "⊟ Thu gọn / ⊞ Mở hết"; ô tick dòng nhóm chọn cả nhóm (xác nhận hàng loạt). Phân trang tính cả dòng nhóm, trang bắt đầu giữa nhóm lặp lại nhóm cha "(tiếp)". Người nhận: `goods_received_by` → tên tài khoản; phiếu AppSheet (không có `goods_received_by`) lấy "Người tạo" AppSheet (`raw_payload.nguoi_tao`) → tên tài khoản khovan trùng email, không có thì email (chữ thường); không có cả hai → "(Chưa rõ người nhận)" xếp cuối. Cơ chế nhóm nằm ở bảng dùng chung `gd/Bang.tsx` (prop `nhom`), màn khác dùng lại được.
- **Chuyển dữ liệu AppSheet** (`scripts/import-appsheet.mjs <CSV|URL> [--remote]`): ánh xạ đối tượng / hàng / tình trạng / nhãn (tự thêm nhãn thiếu) / phương án / trạng thái Admin BH · Kế toán · SCVP → ticket; ảnh giữ đường dẫn AppSheet (`anh_appsheet`); người tạo / xác nhận cũ trong `raw_payload`. INSERT OR IGNORE theo `appsheet_id` → chạy lại được (lần cuối vào ngày dừng AppSheet); khi chạy lại, ticket AppSheet đã xác nhận / từ chối mà khovan còn "pending" được cập nhật theo AppSheet (không đè thao tác đã làm trên khovan). Nguồn: Sheet công khai tab "Data" (`.../pub?gid=0&single=true&output=csv`). CSV không lưu vào repo.

- **Thùng app Bảo hành tự huỷ** ("Không có hàng về kho", quá 10 ngày lịch Kho chưa nhận — luật app Bảo hành): màn Nhận hàng, chọn KTV → nút "Hiện thêm các thùng đã bị huỷ do không gửi hàng gần đây (2 tháng)" (`GET /viec-cua-ktv?kem_huy=1`). Tick nhận như thùng thường: app Bảo hành mở lại thùng về "đang gửi" rồi tiếp nhận (`mo_lai_huy`). Đơn trong thùng đã được KTV gửi lại bằng thùng khác → khoá, hiện "KTV đã gửi lại bằng BH-…".

## 10. Kho gửi hàng đi (GĐ2, 10/12/2026 — `KE_HOACH_GD2.md`)

- **Cờ "Kho đã in phiếu"** (từ 15/12/2026, migration 0009 — `lib/coIn.ts`): đơn chờ Kho gửi tách **Chờ kho in** / **Kho đã in** (menu + số đếm `cho_in`, `da_in`), sau gửi là **Đã gửi — chờ nhận**
  (`da_gui`). Đồng bộ 2 chiều: Kho đánh dấu trên khovan (`POST /api/gui-di/da-in`, chọn nhiều) → báo hệ gốc trước (app Bảo hành `/phieu-tra/:id/kho-in`, app Đặt LK `/phieu-xuat-kho/:id/da-in-phieu`),
  OK mới ghi; hệ gốc đổi cờ → bản tin trạng thái có `da_in` → khovan ghi + nhật ký "In phiếu"; rà soát đêm sửa lệch cờ phiếu trả. Không đổi box_status.

- **Nguồn việc:** đơn hệ gốc tự đẩy sang (`POST /api/v1/inbound/orders`, chốt G1 — không có API kéo). Gồm `TR-` và họ PXK, trừ `loai_don` `tra_hang` / `tra_hang_qc`, trừ đơn `luu_tru`.
- **Trạng thái Gửi đi** (`GET /api/gui-di`, tính từ `box_status` + sự kiện `external_action`): **Chờ gửi** (`pending`) → **Đã gửi — chờ người nhận** (`handed_over`) → **Đã kết thúc** (`handed_over` + đã có `kho_da_ket_thuc` / `ket_thuc_khong_gui` / `hang_tru_kho` / `danh_dau_ket_thuc` / `ktv_da_nhan`); chỉ tính bước **sau lần đơn được hệ gốc mở lại gần nhất** (sự kiện `status_changed` về `pending`, `lib/moLai.ts`) — áp cho danh sách, chi tiết, chống ghi trùng bước và rà soát đêm; **Đã huỷ (app gốc)** (`cancelled`, phiếu trả quay lại chờ Kế toán duyệt). TR- giữ khớp app Bảo hành nhờ mục 5 "App Bảo hành báo trạng thái về" + rà soát đêm.
- **Thao tác** (quyền `shipments:handover`, gọi hệ gốc trước qua `POST /api/shipments/:id/external-action`, OK mới ghi):
  - Gửi: `TR-` → `gui`, họ PXK → `dang_gui_ktv`; **bắt buộc mã vận đơn**; ảnh đóng gói **không bắt buộc** (chốt G3) — có ảnh thì tải lên Drive (`shipments:photo`) rồi gọi `dong_goi` trước khi gửi.
  - Lưu ảnh đóng gói (`dong_goi`) · Kết thúc không gửi (`ket_thuc_khong_gui`; PXK = "Hàng trừ kho") · Kho xác nhận hộ kết thúc (`kho_da_ket_thuc`, sau khi đã gửi, có hộp cảnh báo).
  - **Đã xử lý trên app gốc** (`POST /api/gui-di/:id/danh-dau`, bắt buộc ghi chú): Kho bấm nút dự phòng bên hệ gốc (chốt G4) mà hệ gốc không báo về → khovan ghi nhận tay, **không gọi hệ gốc**. Hệ gốc trả `WRONG_STATE` / `INVALID_STATE` khi bấm trên khovan → màn hình gợi ý dùng nút này.
- Người thao tác gửi hệ gốc giữ như cũ (chốt G2): app Bảo hành nhận tên hiển thị; app Đặt LK nhận email (tự tạo tài khoản nếu email lạ).
- **Số đếm / cảnh báo** (`GET /api/gui-di/dem`, menu Gửi đi): chờ gửi, chờ gửi quá **8 giờ** (giờ đồng hồ, chưa trừ ngoài giờ làm việc); `kenh_im` = hệ gốc chưa gọi vào khovan quá 24h (`last_inbound_ok_at`) → màn Gửi đi hiện cảnh báo "danh sách có thể thiếu phiếu".
- Không đổi schema.
