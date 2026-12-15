# KẾ HOẠCH — (A) Đẩy thông báo việc mới theo vai trò · (B) Mảng Thiếu hàng từ app Đặt LK (GĐ3)

> Lập 14/12/2026 (sửa: đẩy + kéo đối chiếu; gộp rà soát mục E). **Chủ hệ thống duyệt 14/12/2026 ("Duyệt, làm Đợt 1")** — Đợt 1 đã làm (xem nhật ký); E2 điều chỉnh: chỉ thêm "Cho TN duyet tong", KHÔNG thêm "Tu choi" (app Đặt LK đặt trạng thái này cả trước khi Kho nhận). Đợt 2 (14/12/2026, chốt: gộp K1 + K2a của khovan vào Đợt 2 và phát hành khovan trước; E5 = 1 hàm chung — làm bằng trigger + hàng đợi `khovan_outbox` bên app Đặt LK; TLK + THB trước, NTH sau) đã làm, chưa phát hành. Đợt 3 (màn Thiếu hàng K3–K7 + kéo đối chiếu 30 phút + thông báo thiếu hàng mới) đã làm 14/12/2026, chưa phát hành. NTH (L5 + màn) làm 15/12/2026, chưa phát hành. Nền: khovan v1.032; app Đặt LK v1.620 (đã bật lại đẩy sang khovan).

## 0. Đã chốt (14/12/2026)

| # | Câu hỏi | Chốt |
|---|---|---|
| T1 | Kênh thông báo | **Web Push của khovan** (không qua App Nhiệm vụ eOffice — khovan chưa có khoá) |
| T2 | Nhịp báo | **Tức thì từng phiếu** |
| T3 | Phạm vi thiếu hàng | **Cả 3**: ticket thiếu LK (TLK) · thiếu hàng bảo hành (THB) · KTV báo nhận thiếu (NTH) |
| T4 | Mức xử lý | **Kho thao tác ngay trên khovan** (khovan gọi API app Đặt LK, ghi đúng email Kho) |
| T5 | Cách lấy dữ liệu | **Đẩy là chính + kéo đối chiếu** (chủ hệ thống 14/12: "để hệ thống hạn chế độ trễ") — hệ gốc chủ động đẩy mỗi khi tạo / đổi trạng thái; khovan kéo đối chiếu 30 phút + khi mở màn; kéo thấy việc mà kênh đẩy bỏ sót → báo Quản trị viên |

---

## Phần A — Web Push theo vai trò (chỉ sửa khovan)

### A.1 Ai nhận gì (đề xuất — duyệt cùng kế hoạch)

| Sự kiện (tức thì, mỗi phiếu 1 thông báo) | Người nhận | Bấm vào mở |
|---|---|---|
| Hệ gốc báo **phiếu chờ gửi** mới (`TR-`, họ PXK) | Kho + Điều vận **cùng miền** (`users.mien` trống = cả 2 miền) | Gửi đi › chi tiết |
| Hệ gốc báo **thùng sắp về** (`BH-`, `TRA-`) | Kho + Điều vận cùng miền | Giao nhận › Nhận hàng (điền sẵn mã) |
| **Thiếu hàng mới** cần Kho (TLK / THB / NTH — phần B) | Kho cùng miền | Thiếu hàng › chi tiết |
| Phiếu giao nhận **chờ Kế toán** / **chờ SCVP** | Kế toán / KTV SCVP | Giao nhận › chi tiết |
| Phiếu của mình bị **lỗi nghiệp vụ** / **chưa đẩy được** sau 3 lần | Người Kho tạo phiếu | Giao nhận › chi tiết |
| Bên nhận **từ chối** phiếu | Người Kho tạo phiếu | Giao nhận › chi tiết |
| **Kết nối hệ gốc chuyển sang lỗi** (lần đầu, không lặp) | Quản trị viên | Cài đặt › Kết nối hệ thống |

- Quản trị viên **không** nhận thông báo việc của Kho (tránh nhận mọi thứ vì quyền `*`) — chỉ nhận lỗi kết nối.
- Không báo phiếu cũ đổ về hàng loạt khi rà soát đêm / đồng bộ bù (chỉ báo phiếu mới tạo qua kênh đẩy hoặc mới thấy ở lượt kéo 5 phút).
- Gộp trên máy theo `tag` = mã phiếu: 1 phiếu báo lại thì thay thông báo cũ, không chồng.

### A.2 Việc sẽ làm

| Bước | Nội dung | File |
|---|---|---|
| A1 | Migration `0005`: bảng `push_subscriptions` (user_id, endpoint UNIQUE, p256dh, auth, user_agent, created_at, last_ok_at) | `backend/migrations/0005_…sql` |
| A2 | Cặp khoá VAPID riêng khovan: public → `vars`, private → `wrangler secret put VAPID_SERVER_PRIVATE_KEY` (không vào git / tài liệu) | `wrangler.toml`, secret |
| A3 | `lib/webPush.ts` (`@block65/webcrypto-web-push`, gửi song song, tự xoá endpoint 404/410, luôn ghi log lỗi) + `lib/thongBao.ts` (chọn người nhận theo quyền + miền) | backend |
| A4 | API: `GET /api/push/vapid-public-key`, `POST /api/push/subscribe`, `/unsubscribe`, `/thu` (gửi thử cho chính mình) | `routes/push.ts` |
| A5 | Gắn điểm báo (theo kênh đẩy — báo ngay lúc hệ gốc đẩy sang; rà soát đêm / bù chỉ cập nhật, không báo): inbound `POST /api/v1/inbound/orders` (đơn mới, không trùng) · tạo phiếu giao nhận (ticket KT / SCVP) · đẩy lại hệ gốc thất bại / từ chối · cron kéo thiếu hàng (B) · sức khoẻ kết nối | routes / lib hiện có (`ctx.waitUntil`, không chặn API) |
| A6 | `sw.js`: thêm sự kiện `push` + `notificationclick` (giữ nguyên phần cache hiện tại) | `frontend/public/sw.js` |
| A7 | Giao diện: nút **Bật / Tắt thông báo** + **Gửi thử** trong tấm Tài khoản; thẻ nhắc 1 lần sau đăng nhập khi chưa bật; hướng dẫn iPhone (phải "Thêm vào Màn hình chính") | `AppShell`, hook `usePushNotifications` |

**Giới hạn nền tảng (không phải lỗi):** iPhone chỉ nhận khi đã cài app ra màn hình chính (iOS 16.4+); Android không hiện số trên icon (chỉ chấm của thông báo) — số việc vẫn xem trong app; mỗi máy / trình duyệt phải bật riêng.

---

## Phần B — Thiếu hàng (GĐ3: L1 TLK, L2 THB, L3 NTH)

### B.1 Hiện trạng app Đặt LK

| Loại | Trạng thái Kho xử lý | Thao tác Kho (hiện chỉ có khi đăng nhập app Đặt LK) |
|---|---|---|
| **TLK** ticket thiếu LK (~650 / tháng) | Cho kho xu ly · Kho da tiep nhan · Kho da cap nhat · (Cho mua hang · Mua hang da dat) | Tiếp nhận · Cập nhật ngày dự kiến · **Đã có hàng** · **Hàng đã về** · **Từ chối sai TT** (bắt buộc lý do) · **Chuyển Mua hàng** |
| **THB** thiếu hàng bảo hành | Cho kho xu ly · Kho da tiep nhan · Cho mua hang · Mua hang da dat | Tiếp nhận · Chuyển Mua hàng · Hàng đã về · Từ chối — mỗi lần đổi tự báo về app Bảo hành |
| **NTH** KTV báo nhận thiếu | Cho kho kiem tra | **Từ chối** (ghi chú) hoặc **Xác nhận thiếu** (chỉnh SL từng dòng + phương án Gửi bù / Hoàn tiền) → Kế toán |

- Có API đọc `GET /api/partner/v1/thieu-hang` (chỉ TLK, khoá đối tác khác) — **chưa có API cho Kho thao tác** qua khovan.
- TLK đang được đẩy sang khovan lúc tạo (`loai_don = thieu_lk`, ghi thành đơn hàng) nhưng **không báo khi đổi trạng thái**; THB / NTH không đẩy gì; 1.448 đơn TLK cũ đang gắn cờ lưu trữ.
- ⇒ Chốt T5: app Đặt LK **đẩy ngay** mọi lần tạo / đổi trạng thái (mọi bước, kể cả Mua hàng / KTV huỷ / Kế toán) sang API thiếu hàng mới của khovan; khovan **kéo đối chiếu** để bắt lần đẩy hỏng. App Đặt LK vẫn là nguồn chuẩn (bản kéo thắng khi lệch).

### B.2 Việc ở app Đặt LK (repo `linh-kien-app`, cùng khoá `X-Khovan-Key` của GĐ1)

| Bước | API mới trong `routes/partnerKho.ts` (`/api/khovan-partner/kho-action`) |
|---|---|
| L1 | `GET /thieu-hang/cho-kho?khu_vuc=&cap_nhat_tu=` — TLK + THB + NTH **đang mở phần Kho**: loại, mã, mã LK, tên, SL, KTV, khu vực, mã sự cố / case, trạng thái, ngày dự kiến, mã EO, cảnh báo "EO báo đã về x/y", lý do, ngày tạo / cập nhật |
| L2 | `GET /thieu-hang/:loai/:id` — chi tiết + nhật ký (NTH kèm các dòng PXK + ảnh KTV) |
| L3 | `POST /thieu-lk/:id/log` {trang_thai ∈ bước Kho, ghi_chu, ngay_du_kien_co_hang, actor_email} — dùng lại `applyThieuLkLog` |
| L4 | `POST /thieu-hang-bh/:id/log` {trang_thai, ghi_chu, ngay_du_kien, actor_email} — dùng lại `thbChuyenHopLe` + `thbGhiBuoc` + báo app Bảo hành |
| L0 | **Đẩy sang khovan** `POST /api/v1/thieu-hang` (khoá app Đặt LK hiện có) mỗi khi TLK / THB / NTH được tạo hoặc đổi trạng thái — gắn vào `applyThieuLkLog`, tạo TLK (tay + tự duyệt), `thbGhiBuoc` + tạo THB, `nhanThieu` (báo / huỷ / Kho / Kế toán / tự xác nhận), đồng bộ ngày EO. Chạy nền (`waitUntil`), lỗi chỉ ghi log, **không chặn** người dùng app Đặt LK. Thay `pushThieuLkToKhovan` cũ (không tạo đơn hàng nữa) |
| L5 | `POST /nhan-thieu/:id/kho` {hanh_dong: tu_choi / xac_nhan, phuong_an, dong[], ghi_chu, actor_email} — tách lõi xử lý của `POST /:id/kho` hiện có |

- `actor_email` phải là tài khoản Kho đang hoạt động ở app Đặt LK, không thì trả `UNKNOWN_ACTOR` (như GĐ1) → lịch sử / SLA / KPI đúng người. Bước cấm (Mua hàng, Kế toán, TN) bị chặn ở API.
- Nút Kho trong app Đặt LK **giữ nguyên** (dự phòng, như G4).

### B.3 Việc ở khovan

| Bước | Nội dung |
|---|---|
| K1 | Migration `0006`: bảng `thieu_hang` (loai, id gốc, mã LK, tên, SL, KTV, khu vực → miền, trạng thái, ngày dự kiến, EO, cảnh báo EO, ngày tạo / cập nhật bên app LK, lần đồng bộ) — bản sao để đếm theo miền, báo phiếu mới, xem khi app LK chậm |
| K2a | API nhận đẩy `POST /api/v1/thieu-hang` (khoá hệ ngoài app Đặt LK): UPSERT theo (loại, mã) — chỉ nhận bản có `cap_nhat_luc` mới hơn bản đang có (đẩy đến lộn thứ tự không ghi đè); phiếu **mới cần Kho** → Web Push Kho cùng miền ngay (A) |
| K2b | Kéo đối chiếu **30 phút** (cron) + khi Kho mở màn Thiếu hàng: `cho-kho?cap_nhat_tu=` → sửa phiếu lệch, đóng phiếu không còn mở; mỗi phiếu kéo thấy mà kênh đẩy chưa có / cũ hơn → đếm "đẩy bỏ sót", **> 0 thì báo Quản trị viên** (Web Push + thẻ đỏ Kết nối hệ thống). Phiếu mới chỉ thấy qua kéo vẫn báo Kho |
| K3 | Quyền mới `thieu_hang:xem` / `thieu_hang:xu_ly`: Kho = xem + xử lý; Điều vận, Xem báo cáo, Admin = xem (Admin xử lý được nhờ `*`) |
| K4 | Menu **Thiếu hàng** (số đếm): Chờ Kho xử lý · EO báo đã về · Đang chờ hàng (đã tiếp nhận / chờ Mua hàng) · KTV báo nhận thiếu · Tất cả |
| K5 | Danh sách: bảng Excel dùng chung, lọc mặc định theo khu vực tài khoản (như v1.030) |
| K6 | Chi tiết: luồng ngang theo loại + "▾ Xem chi tiết" (nhật ký app LK, ảnh NTH); thanh việc: TLK / THB (Tiếp nhận, Ngày dự kiến, Đã có hàng, Hàng đã về, Chuyển Mua hàng, Từ chối) · NTH (Xác nhận thiếu: SL từng dòng + Gửi bù / Hoàn tiền; Từ chối). Lỗi app LK hiện rõ, không đổi gì bên khovan |
| K7 | Tổng quan + số trên menu; 1.448 TLK lưu trữ cũ giữ nguyên (không dùng) |

---

## C. Thứ tự làm & phát hành

> Chủ hệ thống 14/12/2026: các lỗi rà soát ở mục E **gộp vào kế hoạch chung** (không sửa riêng trước).

1. **Đợt 1 — khovan: A (Web Push) + sửa E1, E2, E3, E4, E6** → phát hành khovan (migration 0005 + secret VAPID). Sửa lỗi đi trước để thông báo "bị từ chối / lỗi" (A.1) dựa trên đối chiếu đã đúng. Người dùng bật thông báo trên máy của mình.
2. **Đợt 2 — app Đặt LK: đẩy L0 + API L1–L5 + sửa E5, E7** → phát hành app Đặt LK. E5 làm cùng L0 (cùng 1 cơ chế "đẩy mọi lần đổi trạng thái kèm bước", áp cho cả phiếu xuất, hàng trả và thiếu hàng).
3. **Đợt 3 — khovan: B (K1–K7) + kéo đối chiếu 30 phút cho cả Gửi đi / hàng trả (E5 phía khovan)** → phát hành khovan (migration 0006). Từ đây thiếu hàng mới cũng báo Web Push; rà soát 00:00 giữ làm lưới cuối.

## D. Rủi ro / lưu ý

- **Thư mục khovan đang có thay đổi chưa commit của phiên khác** (Tìm nhanh: `AppShell.tsx`, `index.ts`, `giao-nhan.ts`, `gui-di.ts`, `tim-nhanh.ts`, `TimNhanh.tsx`). Kế hoạch này sửa cùng file → phải chờ phiên đó commit / phát hành xong mới bắt đầu, tránh gộp lẫn.
- Kênh đẩy hỏng âm thầm (bài học 27/11) → đã có K2b báo Quản trị viên trong ≤ 30 phút.
- Tức thì từng phiếu: Kho có thể nhận **~100 thông báo / ngày** (tháng 11: ~2.000 phiếu gửi đi + ~700 thùng về + ~650 TLK). Muốn bớt thì sau có thể đổi sang gộp mà không làm lại.
- Lõi NTH (Kho xác nhận thiếu) chạm tiền / quỹ KTV ở app Đặt LK → tách hàm cẩn thận, kiểm thử kỹ local trước khi phát hành.
- App Đặt LK có thể đang có phiên khác sửa — kiểm tra `git status` trước khi làm.

---

## E. Rà soát logic nhận hàng / trả hàng (14/12/2026, chỉ đọc — sửa theo các đợt ở mục C)

Bối cảnh dữ liệu thật: **chưa có phiếu Giao nhận nào** trên production (Kho chưa dùng màn Nhận hàng khovan) → các lỗi E1–E4 chưa gây hậu quả.
Đơn hệ gốc từ 01/11: BH- 733 · TR- 660 · PMH 680 · PCN 517 · TRA- 177 · TLK 667 (647 lưu trữ).

| # | Mức | Chỗ | Vấn đề | Sửa đề xuất |
|---|---|---|---|---|
| E1 · đợt 1 | Cao | khovan `lib/giaoNhan.ts` `doiChieuAdminBH` | So trạng thái thùng với `"huy"` nhưng app Bảo hành dùng `"da_huy"` → thùng bị huỷ thì ticket Admin BH chờ mãi | So cả `da_huy` |
| E2 · đợt 1 | Trung bình | khovan `daNhanTruoc` (đẩy lại TRA-) | Chỉ coi `Cho QC xac nhan` / `TN da duyet` là "đã nhận trước"; sót `Cho TN duyet tong`, `Tu choi` (QC từ chối sau khi Kho nhận) → đẩy lại trễ bị báo **lỗi nghiệp vụ** thay vì "đã nhận trước" | Thêm 2 trạng thái |
| E3 · đợt 1 | Trung bình | khovan `doiChieuAdminBH` | 1 phiếu nhiều thùng BH-: thùng đầu Admin nhận là ticket "đã xác nhận" dù thùng khác chưa nhận / bị từ chối; chỉ xét 50 ticket cũ nhất mỗi lượt → khi tồn > 50 ticket không bao giờ được Admin xử lý, ticket mới không được đối chiếu | Xét theo cả phiếu (đủ thùng mới xác nhận, có thùng từ chối → từ chối); xoay vòng theo lần đối chiếu cuối |
| E4 · đợt 1 | Thấp | khovan `dayLaiDenHan` | Liên kết "chưa đẩy được" mà phiếu không còn người nhận (tài khoản xoá) bị bỏ qua nhưng vẫn đứng đầu hàng đợi → ≥ 20 dòng như vậy chặn mọi lượt tự đẩy lại | Chuyển sang lỗi nghiệp vụ "cần Kho đẩy lại tay" |
| E5 · đợt 2 + 3 | Trung bình | app Đặt LK `notifyPxkAdvancedViaApp` | Báo về khovan chỉ `handed_over`, **không kèm bước** → Kho bấm "Hàng trừ kho" / "Kho đã kết thúc" trên app LK thì Gửi đi vẫn "Đã gửi — chờ người nhận"; KTV đã nhận, Kế toán huỷ phiếu, tự trừ kho (phiếu trừ công nợ) **không báo** → khovan sai tới lượt rà soát 00:00 | Gộp vào T5: app LK đẩy **mọi** lần đổi trạng thái phiếu xuất / hàng trả kèm `buoc` (như app Bảo hành `dichPhieuTra`); khovan kéo đối chiếu 30 phút thay vì chỉ 00:00 |
| E6 · đợt 1 | Thấp | khovan `gui-di.ts` `TRANG_THAI_GUI` | Phiếu đã kết thúc rồi bị mở lại (hệ gốc đưa về chờ duyệt → duyệt lại) vẫn mang sự kiện kết thúc cũ → khi gửi lại bị xếp "Đã kết thúc" ngay | Chỉ tính sự kiện sau lần quay về "pending" gần nhất |
| E7 · đợt 2 | Thấp | app Đặt LK `notifyTraHangQcRejected` | Đơn trả bị huỷ **trước khi hàng về** (còn "Chờ kho xác nhận") cũng báo `qc_rejected` → khovan ghi "QC từ chối" sai nghĩa | Báo `cancelled` khi chưa qua bước Kho |

Đã kiểm, **không phải lỗi**: 1 thùng TRA- nhiều dòng hàng (app LK chốt `ma_thung_tra` UNIQUE, đơn tách không mang mã thùng); app Bảo hành báo trạng thái thùng BH- / phiếu TR- đủ các bước (cách B, 14/12); Kho nhận qua khovan → hệ gốc tự báo lại đơn gốc sang "Đã nhận".
