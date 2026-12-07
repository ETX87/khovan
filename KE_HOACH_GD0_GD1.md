# KẾ HOẠCH CHI TIẾT — GĐ0 (nền) + GĐ1 (Giao nhận tại kho 1 lần thao tác)

> Lập 2026-12-07, chờ chủ hệ thống duyệt. Dựa trên `PHAN_TICH_TAP_TRUNG_KHO_VAN.md` (Q1–Q8 đã chốt).
> Đụng 3 repo: **khovan** (repo này), **gui-bao-hanh-linh-kien** (Worker `suachua`), **linh-kien-app** (Worker `linhkien`). EO Mua hàng chỉ đọc, không sửa.
> Mỗi repo làm theo CLAUDE.md riêng của repo đó (đánh số phiên bản, tài liệu, commit trước deploy, đẩy `etx87`).

---

## 1. Kết quả khi xong GĐ1

- Kho **chỉ mở khovan** để nhận mọi kiện hàng về. **Ngừng AppSheet** từ ngày chạy (Q2).
- Quét mã / chọn người gửi → khovan tự nhận diện → Kho bấm **"Nhận hàng" 1 lần** →
  - Hàng bảo hành → app Bảo hành ghi **"Kho đã tiếp nhận thùng"** đúng tên Kho (tính KPI / SLA cho đúng người).
  - Hàng trả `TRA-` → app Đặt LK ghi **"Kho xác nhận"** (kèm SL thực nhận) → chuyển QC.
  - Đối tác / NCC → chờ **Kế toán xác nhận trên khovan** (mã `PNK…` / `3TDO-…`).
  - Máy cho SCVP → chờ **SCVP xác nhận trên khovan**.
  - Tiêu huỷ → chỉ ghi nhận, bắt buộc ảnh.
- App gốc lỗi → phiếu vẫn lưu, tự đẩy lại, báo đỏ (Q6). KTV không có thùng → phiếu thủ công "thiếu mã thùng", nhắc gắn mã sau (Q5).
- 5.167 phiếu AppSheet cũ tra được trên khovan, ảnh giữ link (Q3).
- Nút Kho trên 2 app gốc **vẫn giữ** để dự phòng (Q2).

---

## 2. GĐ0 — Nền (làm trước, không đổi nghiệp vụ)

| # | Việc | Repo | Chi tiết | Rủi ro / kiểm tra |
|---|---|---|---|---|
| 0.1 | **Cơ chế migration D1** | khovan | Thư mục `backend/migrations/` + `migrations_dir` trong `wrangler.toml`; `0001_baseline.sql` rỗng (DB đang chạy đã đủ bảng); từ đó mọi đổi schema = 1 file migration, chạy `wrangler d1 migrations apply --remote` trong `release.mjs` **trước** bước deploy. `schema.sql` giữ làm tài liệu, cập nhật theo. | Chạy thử trên D1 local trước; migration chỉ `ADD COLUMN` / `CREATE TABLE` (không xoá dữ liệu) |
| 0.2 | **Màn "Kết nối hệ thống"** (sửa màn Hệ thống liên quan) | khovan | Admin dán khoá do kho khoá `etx87-khoa` cấp cho từng chiều (khovan không tự sinh khoá cho 2 app gốc nữa); nút **"Kiểm tra kết nối"** gọi thử cả 2 chiều, hiện xanh / đỏ + lỗi (401, 404, hết thời gian); thẻ cảnh báo đỏ trên trang chủ khi lần đẩy gần nhất lỗi | Khoá chỉ hiện 4 ký tự cuối; em không nhập khoá hộ — admin tự dán |
| 0.3 | **Tìm nguyên nhân app Bảo hành ngừng đẩy từ 27/11** | suachua | Đọc log Worker (`wrangler tail` / observability), xác nhận có phải 401 do khoá. Chỉ đọc, sửa ở 0.2 / 0.4 | — |
| 0.4 | **Đồng bộ khoá + bật lại kênh** | cả 3 | Theo thứ tự: cập nhật khoá ở khovan (0.2) → kiểm tra kết nối xanh → app LK tắt `KHOVAN_TAM_DUNG` → app Bảo hành kiểm tra đẩy lại | Lệnh đẩy ở 2 app gốc vẫn "lỗi không chặn thao tác" như hiện nay |
| 0.5 | **Vai trò + miền** | khovan | Thêm vai trò `ke_toan` (xác nhận nhập kho), `scvp` (xác nhận máy); cột `users.mien` (MB / MN / cả 2) — lọc hàng đợi Kho theo miền, khớp app Bảo hành | Migration + màn Người dùng |
| 0.6 | **Dọn hàng đợi cũ** | khovan | ~1.400 TLK + các BH / TR "Chờ nhận" từ 9–11/2026 → gắn cờ "lưu trữ" (không xoá), ẩn khỏi hàng đợi | Chỉ đổi cờ, có thể bỏ cờ lại |
| 0.7 | **Chuyển khung giao diện 3T** | khovan | Theo skill `khung-giao-dien-3t` + `giao-dien-apple`: chép kit (khung 3 cột, `BangDemo`, `ThanhViec`, `TamTruot`, `ChonNhieu`), thêm `@tanstack/react-query`, `xlsx`; dựng `AppShell` + menu mới. Màn cũ (Đơn hàng, Chi tiết, Báo cáo, Cài đặt) chuyển sang khung mới, bảng dùng `BangDemo` | Lớn nhất GĐ0 — xem câu hỏi N1 |

---

## 3. GĐ1 — Giao nhận tại kho

### 3.1 Dữ liệu (khovan, migration `0002_giao_nhan.sql`)

**Bảng `shipments` thêm cột** (phiếu giao nhận dùng chung bảng đơn hiện có, `source_type = 'giao_nhan'`):

| Cột | Ý nghĩa |
|---|---|
| `loai_doi_tuong` | KTV / Đối tác / Khách lẻ |
| `so_thung` | Số thùng (≥ 1) |
| `phuong_an` | `admin_bh` · `tra_hang` · `ke_toan_nhap_kho` · `scvp` · `tieu_huy` |
| `theo_doi_xac` | 0 / 1 |
| `mien` | MB / MN (theo Kho thao tác, đổi được) |
| `thieu_ma_thung` | 1 = phiếu thủ công chưa gắn mã thùng (Q5) |
| `nguon` | `khovan` / `appsheet` (dữ liệu chuyển) ; `appsheet_id` (UNIQUE, chống nhập trùng) |
| `ly_do_tieu_huy` | Bắt buộc với phương án tiêu huỷ |

**Bảng mới `phieu_lien_ket`** — 1 phiếu nối nhiều mã gốc (1 kiện có thể chứa nhiều `TRA-`, hoặc 1 thùng `BH-`):
`id, shipment_id, he (suachua|linhkien|eo), ma_goc (BH-… / TRA-… / 3TDO-…), sl_thuc_nhan, trang_thai_day (cho_day|da_day|loi|bo_qua), lan_thu, loi_cuoi, lan_thu_sau, da_day_luc`.
Hàng đợi đẩy lại dùng chính bảng này + cron `*/5` sẵn có (Q6): lỗi mạng / 5xx / hết giờ → thử lại theo bậc (5 · 10 · 20 · 40 · 60 phút…), lỗi nghiệp vụ (sai trạng thái, thiếu lý do chậm) → **không thử lại**, báo Kho sửa.

**Xác nhận Kế toán / SCVP:** dùng `handover_tickets` sẵn có (phòng ban `KE_TOAN`, `SCVP` khai sẵn), người xác nhận là tài khoản khovan; thêm cột `ma_xac_nhan` (PNK / 3TDO).

**Danh mục:** nạp sẵn ~20 nhãn hàng từ AppSheet (`brands`), danh sách ĐVVC (Đối tác / VT post / …), đối tác gửi hàng (`partners`).

### 3.2 API mới ở 2 app gốc (làm trước khovan, tương thích ngược)

**App Bảo hành (`suachua`)** — trong `routes/partnerKho.ts` (đã có cơ chế khoá `KHOVAN_PARTNER_API_KEY`):

| API | Làm gì |
|---|---|
| `GET /api/partner/kho-action/thung-dang-gui?q=&ktv=&mien=` | Danh sách thùng "Đang gửi về Kho" (mã thùng, KTV, miền, ngày gửi, ĐVVC, mã vận đơn, số đơn / LK, giờ SLA đã dùng, cờ quá hạn). `q` tìm mã thùng / mã vận đơn / KTV |
| Sửa `POST /phieu-gui/:id/tiep-nhan` | Nhận thêm: **email Kho** (ghi `nguoi_nhan_kho` = email thật → KPI / SLA đúng người; email chưa có tài khoản → trả lỗi rõ, không tạo tài khoản), `bao_su_co {ly_do, ghi_chu}`, `mien` (tiếp nhận trái miền), ảnh (link Drive); gọi lại khi đã tiếp nhận bởi cùng phiếu → trả OK (idempotent) |
| Báo trạng thái về khovan | Khi thùng: Admin BH nhận / từ chối / huỷ / Kho tiếp nhận trên app gốc → `POST khovan /api/v1/inbound/orders/:code/status` (mở rộng giá trị trạng thái) |

**App Đặt linh kiện (`linhkien`)** — trong `routes/partnerKho.ts`:

| API | Làm gì |
|---|---|
| `GET /api/khovan-partner/tra-hang/cho-kho?q=&ktv=` | Danh sách dòng trả hàng "Chờ kho xác nhận" (kể cả đơn quá 10 ngày): mã `TRA-`, KTV, mã / tên LK, SL đề xuất, ngày, mã vận đơn |
| Sửa `POST /tra-hang/:maThung/kho-xac-nhan` | Nhận thêm `so_luong_thuc_nhan`, `ly_do_cham` (khi quá SLA 8h), dùng **đúng luật** như Kho bấm trên app (`applyTraHangLog`); **bỏ tự tạo tài khoản** khi email lạ (trả lỗi); báo việc cho QC; idempotent |
| Báo trạng thái về khovan | Đã có (`received` / `qc_rejected`), giữ |

**EO Mua hàng:** dùng API đọc sẵn có `/api/partner/theo-id` để kiểm tra mã `3TDO-` khi Kế toán xác nhận / khi quét. Không sửa EO.

**Ghép KTV giữa các hệ:** người gửi trên khovan = danh bạ KTV đồng bộ từ app LK (mã KTV + email). App Bảo hành lọc thùng theo **email** KTV (`nguoi_tao` / `nguoi_tao_ho`). Cần kiểm tra danh bạ 2 app dùng chung email (bước kiểm tra trong 3.6).

### 3.3 API khovan

| API | Quyền | Làm gì |
|---|---|---|
| `GET /api/giao-nhan/tra-cuu?q=` | Kho | Tra song song: thùng BH (suachua) · TRA (linhkien) · 3TDO (EO) · phiếu khovan đã có (báo trùng). Trả danh sách khớp kèm phương án gợi ý |
| `GET /api/giao-nhan/viec-cua-ktv?ktv=` | Kho | Mọi thùng BH đang gửi + dòng TRA chờ Kho của 1 KTV → Kho tick chọn (Q5) |
| `POST /api/giao-nhan` | Kho | Tạo phiếu + liên kết + ảnh → đẩy ngay sang hệ gốc; trả từng liên kết: đã đẩy / lỗi nghiệp vụ (kèm cần bổ sung gì) / chờ đẩy lại |
| `POST /api/giao-nhan/:id/bo-sung` | Kho | Bổ sung lý do chậm / sửa SL rồi đẩy lại liên kết lỗi nghiệp vụ |
| `POST /api/giao-nhan/:id/gan-ma` | Kho | Phiếu "thiếu mã thùng" → gắn mã BH- / TRA- → đẩy tiếp nhận (Q5) |
| `POST /api/giao-nhan/:id/xac-nhan` | Kế toán / SCVP | Xác nhận (mã PNK / 3TDO) hoặc từ chối (lý do bắt buộc) |
| `GET /api/giao-nhan` (lọc / sắp / phân trang phía server) | Kho, KT, SCVP, xem | Danh sách phiếu — lọc chọn nhiều gửi lên server |
| `GET /api/giao-nhan/canh-bao` | Kho | Số đếm: thiếu mã thùng · chưa đẩy được · chờ KT / SCVP > 24h · thùng BH sắp / quá SLA tiếp nhận · TRA chờ Kho > 8h |

### 3.4 Màn hình khovan (khung 3T, điện thoại trước)

| Màn | Nội dung chính | Thanh việc đáy |
|---|---|---|
| **Nhận hàng** | Ô quét / nhập mã (camera sẵn có) + chọn người gửi → thẻ kết quả nhận diện (thùng BH / dòng TRA / PO) có tick → form: loại đối tượng, người gửi, máy / LK, tình trạng, nhãn, số thùng, phương án (tự gợi ý, đổi được), ĐVVC, mã vận chuyển, chi phí, ghi chú, theo dõi xác, ảnh 1–10. Quá SLA → hiện ô lý do chậm ngay trong form | **Nhận hàng** (1 nút) |
| **Phiếu giao nhận** | `BangDemo`: mã phiếu, ngày, người gửi, loại đối tượng, máy / LK, nhãn, phương án, trạng thái đẩy, bên nhận, tốc độ (<24h / >24h), mã liên kết, ghi chú… lọc trên tiêu đề, xuất Excel | — |
| **Chi tiết phiếu** | Luồng ngang: Kho nhận → Đẩy hệ gốc / Chờ bên nhận → Bên nhận xác nhận (mốc hiện tại tô cam, lỗi tô đỏ) + **▾ Xem chi tiết** (nhật ký, ảnh, từng liên kết, lỗi đẩy) | Gắn mã thùng · Bổ sung & đẩy lại · (KT / SCVP) Xác nhận / Từ chối |
| **Chờ xác nhận** (KT / SCVP) | Bảng phiếu chờ mình xác nhận, quá 24h tô đỏ | Xác nhận · Từ chối (chọn nhiều được) |
| **Cảnh báo** (thẻ trên trang chủ + số đếm menu) | Thiếu mã thùng · Chưa đẩy được · Chờ KT / SCVP > 24h · thùng BH sắp / quá SLA | — |

### 3.5 Chuyển dữ liệu AppSheet (Q3)

- Script `scripts/import-appsheet.mjs`: tải CSV từ Sheet lúc chạy (không lưu vào repo — có email cá nhân), chuyển thành câu lệnh `INSERT OR IGNORE` theo `appsheet_id`
  → chạy được nhiều lần (lần cuối vào ngày dừng AppSheet để lấy nốt phiếu mới).
- Ánh xạ: Phương án → `phuong_an`; Trạng thái Admin BH / Kế toán / SCVP + người / ngày / mã liên kết / ghi chú xác nhận → ticket đã phản hồi; ảnh → lưu đường dẫn
  (`Database hang ve kho_Images/…`) + đường dẫn gốc thư mục Drive (câu hỏi N2); người tạo / xác nhận giữ email (DB riêng, không lên repo).
- Phiếu nhập về **không đẩy** sang hệ gốc (chỉ để tra cứu / báo cáo).

### 3.6 Kiểm thử

| Mức | Cách |
|---|---|
| Typecheck + build | 3 repo, mỗi lần sửa |
| Local | khovan `wrangler dev` + D1 local có dữ liệu mẫu; 2 app gốc chạy local (mỗi app có D1 local) hoặc giả lập phản hồi để thử đủ nhánh: OK, sai trạng thái, thiếu lý do chậm, 401, hết giờ (→ đẩy lại) |
| Ghép KTV | Truy vấn chỉ đọc 2 DB production: tỷ lệ KTV khớp email giữa danh bạ app LK và tài khoản app Bảo hành |
| Production | Sau deploy: 1 thùng BH thật + 1 dòng TRA thật (câu hỏi N3) — kiểm trạng thái 2 bên khớp, KPI ghi đúng Kho |
| Giao diện | Chụp màn ở 1440 / 390 (máy tính / điện thoại) theo checklist skill khung 3T |

### 3.7 Thứ tự deploy

1. **app LK** + **app Bảo hành**: API mới / sửa (tương thích ngược — khovan bản cũ vẫn chạy). Mỗi repo: commit → deploy → đẩy `etx87`.
2. **khovan GĐ0** (migration, kết nối, vai trò, khung giao diện) → admin dán khoá → kiểm tra kết nối xanh → app LK tắt tạm dừng.
3. **khovan GĐ1** (giao nhận) → chạy import AppSheet → thử thật (N3) → **ngày dừng AppSheet** (N4): import lần cuối, Kho chuyển hẳn sang khovan.

### 3.8 Rủi ro chính

| Rủi ro | Giảm thiểu |
|---|---|
| KPI / SLA Kho ghi sai người (app gốc đang ghi tên tự do từ khovan) | Đổi sang email Kho thật, email lạ → báo lỗi (3.2) |
| Đổi khoá lại làm đứt kênh như 27/11 | Màn kiểm tra kết nối + thẻ đỏ; quy trình đổi khoá ghi vào `TONG_HOP_LOGIC.md` cả 3 repo |
| Dừng AppSheet ngay → Kho chưa quen | Hướng dẫn 5W1H có ảnh chụp app thật trước ngày chạy; nút Kho trên app gốc vẫn còn |
| Phiếu thủ công "thiếu mã thùng" tồn mãi | Cảnh báo theo tuổi, Admin BH thấy danh sách để đôn KTV |
| Thùng đã được Admin BH nhận thẳng (KTV giao tận tay) mà Kho vẫn quét | App gốc trả "sai trạng thái" → khovan hiện "Thùng đã được Admin BH nhận lúc …", phiếu ghi nhận không đẩy |
| Chuyển khung giao diện làm chậm GĐ1 | Có thể tách: GĐ1 chỉ làm màn mới bằng khung 3T, màn cũ chuyển sau (N1) |

---

## 4. Câu hỏi còn lại trước khi code

| # | Câu hỏi | Đề xuất |
|---|---|---|
| N1 | Chuyển **toàn bộ** giao diện khovan sang khung 3T ngay GĐ0, hay chỉ màn mới dùng khung 3T, màn cũ chuyển sau? | Toàn bộ — khovan chưa ai dùng, chuyển 1 lần đỡ 2 kiểu giao diện |
| N2 | Đường dẫn thư mục Google Drive chứa ảnh AppSheet (`Database hang ve kho_Images`) để ghép link ảnh? | Anh gửi link thư mục |
| N3 | Có thùng BH / dòng TRA thật nào dùng để thử trên production không (hay thử với hàng về đầu tiên của ngày chạy, có người theo dõi)? | Thử với hàng thật ngày đầu, em theo dõi log |
| N4 | Ngày dự kiến dừng AppSheet? | Sau khi thử thật OK 1–2 ngày |
