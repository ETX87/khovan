# KẾ HOẠCH GĐ2 — Kho gửi hàng đi trên khovan (phiếu trả BH `TR-` + phiếu xuất LK họ PXK)

> Lập 10/12/2026 — **chủ hệ thống duyệt 10/12/2026 ("Duyệt, làm GĐ2")**, đã làm xong phần code (xem `nhat_ky_lam_viec.md`). Nối tiếp `PHAN_TICH_TAP_TRUNG_KHO_VAN.md` mục 3.3 (GĐ2 = B6–B8, L4–L5).

## 1. Đã chốt (10/12/2026)

| # | Câu hỏi | Chốt |
|---|---|---|
| G1 | Nguồn danh sách việc chờ gửi | **Dựa vào hệ gốc tự đẩy** đơn sang khovan (`POST /api/v1/inbound/orders`), không làm API "việc chờ Kho" mới |
| G2 | Ghi người thao tác ở hệ gốc | **Giữ như cũ** (app Bảo hành: tên hiển thị; app Đặt LK: email, tự tạo TK nếu lạ) |
| G3 | Ảnh đóng gói | **Không bắt buộc** — chỉ mã vận đơn bắt buộc khi Gửi |
| G4 | Nút Kho trên 2 hệ gốc | **Giữ làm dự phòng**; Kho bấm bên hệ gốc thì hệ gốc báo trạng thái về khovan |

⇒ GĐ2 **chỉ sửa khovan**, không deploy 2 hệ gốc.

## 2. Hiện trạng

- API hành động đã có đủ ở 2 hệ gốc, khovan đã gọi được (`POST /api/shipments/:id/external-action`):
  - `TR-` (app Bảo hành): Đóng gói · Gửi (mã vận đơn) · Kết thúc không gửi · Kho xác nhận hộ kết thúc.
  - Họ PXK `PXK- PMH- PCN- PTL-` xuất thường (app Đặt LK): Đóng gói · Đang gửi KTV (mã vận đơn) · Hàng trừ kho · Kho đã kết thúc.
- Nút `TR-` đang nằm trong màn Chi tiết đơn cũ; nút họ PXK **đang tạm ẩn** (cờ `PXK_FAMILY_MIGRATED_TO_LINK`, Kho phải bấm link sang hệ gốc).
- Không có màn hàng đợi "chờ gửi", không có cảnh báo quá SLA 8h, không nằm trong khung 3T.

## 3. Việc sẽ làm (khovan)

| Bước | Nội dung | File |
|---|---|---|
| 1 | API `GET /api/gui-di?tu=&den=` — đơn `TR-` + họ PXK (trừ `loai_don = tra_hang`, trừ `luu_tru`), kèm: luồng, người nhận (KTV / đối tác từ `sender_info`), giờ báo, số giờ chờ, mã vận đơn, các hành động đã làm (từ `shipment_events`), trạng thái Gửi đi: **Chờ gửi** (`pending`) · **Đã gửi** (`handed_over`) · **Đã kết thúc** | `backend/src/routes/gui-di.ts` (mới), `index.ts` |
| 2 | Thêm số đếm vào `GET /api/giao-nhan/canh-bao`: `cho_gui`, `cho_gui_qua_8h` (SLA 8h theo B6 / L4) | `routes/giao-nhan.ts` |
| 3 | Menu mới **"Gửi đi"** (quyền `shipments:handover`): Chờ gửi (số cam) · Quá 8h (số đỏ) · Đã gửi · Tất cả | `lib/nav.ts` |
| 4 | Màn **Danh sách gửi đi**: bảng Excel dùng chung (lọc / sắp trên tiêu đề, chọn nhiều, xuất Excel), công cụ ở thanh trên | `pages/GuiDi/DanhSach.tsx` (mới) |
| 5 | Màn **Chi tiết gửi đi**: luồng ngang *Hệ gốc báo → Đóng gói → Gửi → Kết thúc* + "▾ Xem chi tiết" (hàng hoá, nhật ký, link hệ gốc dự phòng); nút ở **thanh hành động đáy**: Gửi (bắt buộc mã vận đơn, ảnh tuỳ chọn) · ⋯ Kết thúc không gửi (ghi chú) / Hàng trừ kho (PXK) / Kho xác nhận hộ (hộp cảnh báo) | `pages/GuiDi/ChiTiet.tsx` (mới) |
| 6 | Bỏ tạm ẩn nút họ PXK ở Chi tiết đơn cũ (đặt cờ = false) để 2 nơi thống nhất | `pages/Shipments/Detail.tsx` |
| 7 | Tài liệu: TONG_HOP_LOGIC (mục 4 + mục mới Gửi đi), SRS, nhật ký; báo cáo HTML cập nhật phần lộ trình | `*.md`, `BAO_CAO_…html` |
| 8 | Kiểm thử local (dữ liệu mẫu TR- / PXK, gọi hệ gốc local qua Service Binding như GĐ1), giao diện 1366 / 1920 / 390px → `npm run release` | — |

Không đổi schema (dùng bảng `shipments` + `shipment_events` sẵn có) ⇒ không cần migration.

## 4. Điều kiện để chạy thật (ngoài code — chủ hệ thống / Admin làm)

1. **Bật lại kênh đẩy:** Admin dán khoá + "Kiểm tra kết nối" xanh cho 2 hệ gốc; tắt `KHOVAN_TAM_DUNG` ở app Đặt LK.
2. **App Bảo hành không đẩy đơn từ 27/11** — chưa rõ nguyên nhân (khả năng khoá 2 chiều lệch như app LK). Cần kiểm tra trước khi GĐ2 có việc để hiện. Vì G1 chọn "dựa vào đẩy", **kênh đứt = hàng đợi trống mà không báo** → màn Gửi đi sẽ hiện cảnh báo khi hệ gốc chưa gọi vào quá 24h (dùng `last_inbound_ok_at` sẵn có).
3. Đơn họ PXK / TR- "Chờ nhận" cũ 9–11/2026 đã gắn cờ lưu trữ ở GĐ0 → không hiện trong hàng đợi.

## 5. Rủi ro

- Kho bấm ở hệ gốc (nút dự phòng) mà hệ gốc không báo về → khovan vẫn hiện "Chờ gửi"; bấm lại trên khovan sẽ bị hệ gốc trả `WRONG_STATE` → hiện thông báo "Đã xử lý trên hệ gốc" và cho Kho đánh dấu xong.
- G2 giữ cách ghi người cũ ⇒ KPI bước Kho ở app Bảo hành ghi theo tên hiển thị (đã biết từ GĐ1).

## 6. GĐ3 / GĐ4 (chưa làm — cần API mới ở hệ gốc, sẽ lập kế hoạch riêng)

- GĐ3: ticket thiếu hàng TLK / THB, KTV báo nhận thiếu NTH, hàng sắp về từ EO — app Đặt LK + EO phải mở API mới.
- GĐ4: báo sự cố / từ chối / huỷ thùng, khiếu nại không nhận được, giải trình quá SLA, báo cáo Kho tổng hợp.
