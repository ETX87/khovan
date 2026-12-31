# NHẬT KÝ LÀM VIỆC — Quản lý hàng về Kho (khovan)

> Mỗi đợt 1 mục, mới nhất ở trên. Chỉ ghi thêm, không xoá mục cũ.

---

## 2026-12-31 — v1.064: Phiếu SCVP tự đồng bộ với Sửa chữa tại kho + Kho xác nhận thay

**Mã việc Mây:** không có — chủ hệ thống xác nhận "đã được giám đốc duyệt, tính là fix lỗi ko cần mã".

**Yêu cầu nguyên văn:** "đã có key thông với bên sctk" → chốt "khovan tự lấy kết quả SCVP"; "ok đồng ý, các đơn cũ từ appsheet cho auto duyệt đã nhận (vì từ hệ thống cũ) - các đơn không tự đồng bộ được cho phép kho xác nhận thay (nhập lý do tại sao xác nhận thay sctk)".

**5W1H:** Who — Kho, KTV SCVP. When — phiếu "Giao KTV SCVP" đang chờ. Where — Giao nhận › chi tiết phiếu (nút "Xác nhận thay SCTK", tab Bên nhận). What — tự xác nhận khi có lô khớp, duyệt phiếu AppSheet cũ, Kho xác nhận thay có lý do. Why — 294 phiếu tồn không ai xác nhận dù bên sửa chữa đã nhận máy. How — cron 15 phút ghép mã vận đơn / mã case; không khớp sau 60 phút thì Kho mở phiếu, nhập lý do.

**Đã làm:** `lib/sctkGhep.ts` (luật ghép), `lib/sctk.ts` (kéo lô, xác nhận, phiếu AppSheet cũ), cron trong `index.ts`, `thay_sctk` ở `POST /api/giao-nhan/:id/xac-nhan`, giao diện `ChiTiet.tsx`, trang hướng dẫn. Không migration. Cần secret `SCTK_API_KEY` (bản gốc đã ở kho khoá).

**Kiểm thử:** local với lô thật — khớp vận đơn, khớp case, khác miền không khớp, mã rác "KHONGCO" không khớp, "Chưa xác định" không tự đóng, AppSheet cũ tự duyệt, chạy lại không ghi trùng nhật ký; xác nhận thay: thiếu cờ / sai vai trò / chưa đủ 60 phút 403, thiếu lý do / từ chối thay / chưa rõ người gửi 422, đã xong 409, hợp lệ 200; giao diện máy tính + điện thoại 375px. Chạy luật thật trên dữ liệu bản thật (chỉ đọc): 294 phiếu → 89 khớp lô (57 vận đơn, 32 case), 182 AppSheet cũ, 23 còn chờ Kho.

**Lên bản thật 31/12/2026 (chủ hệ thống "Phát hành"):** khovan **v1.064** (tag `v1.064`, Worker `aaffefb0`, không migration), secret `SCTK_API_KEY` đặt bằng `dat-khoa`; `/health` = 1.064. Lượt đồng bộ đầu 08:15: 294 phiếu chờ → 89 khớp lô (57 vận đơn, 32 case), 182 AppSheet cũ tự duyệt, 0 lỗi, còn 23 phiếu chờ Kho; nhật ký phiếu đủ 271 dòng, không trùng. Đã lưu bản chụp 294 ticket trước khi đổi ở máy (`_duyet/`, không commit).

**Còn lại:** Kho xử lý 23 phiếu bằng "Xác nhận thay SCTK"; chưa thử nút này trên bản thật bằng tài khoản Kho thật.

---

## 2026-12-21 — v1.063: Sửa lỗi ô số thùng / số lượng nhận không xoá được

**Mã việc Mây:** không có — chủ hệ thống xác nhận "việc này là fix lỗi không phải thêm tính năng".

**Yêu cầu nguyên văn:** "sửa lại bù thay đổi sl thùng nhận của kho (hiện tại không sửa được số mà chỉ điền thêm số được rất bất tiện)".

**Nguyên nhân:** ô Số thùng (Nhận hàng, Sửa phiếu) và ô SL thực nhận dòng TRA- (Nhận hàng) ép `Math.max(1, Number(v) || 1)` ngay khi gõ → xoá trắng bị bật lại 1, chỉ gõ thêm chữ số được.

**Đã làm:** 3 ô giữ chuỗi khi gõ (`inputMode="numeric"` cho bàn phím số trên điện thoại); kiểm "số nguyên ≥ 1" lúc bấm lưu bằng `pages/GiaoNhan/soNguyen.ts`: Nhận hàng báo "Số thùng: nhập số nguyên ≥ 1" / "Thùng TRA-…: SL thực nhận phải là số nguyên ≥ 1"; Sửa phiếu báo "Số thùng: nhập số nguyên ≥ 1". Ô SL thực nhận ở "Bổ sung / Đẩy lại" (Chi tiết phiếu) vốn gõ được, thêm kiểm ≥ 1 khi có nhập. Không đổi backend.

**Kiểm thử (preview local, tài khoản thử Kho):** Nhận hàng máy tính: xoá trắng giữ trống, gõ 25 rồi sửa giữa chừng thành 35, lưu khi trống → báo lỗi. Điện thoại 375px: xoá trắng → gõ 12 được. Sửa phiếu: xoá trắng, lưu → báo lỗi; gõ 5 → lưu được (đã trả dữ liệu thử về 2). Dòng TRA- (giả lập phản hồi tra cứu vì máy local không nối app Đặt LK): xoá trắng → gõ 3 được, lưu khi trống → báo lỗi đúng thùng. Typecheck `tsc -b` qua.

**Lên bản thật 21/12/2026 (chủ hệ thống "Phát hành v1.063"):** khovan **v1.063** (tag `v1.063`, Worker `e09c9ee6`, không migration); `/health` = 1.063, gói giao diện `index-DbslJpry.js` trên bản thật có câu báo lỗi mới.

---

## 2026-12-20 — v1.062: Cổng API SCVP cho hệ thống Giám đốc

**Yêu cầu nguyên văn:** "các đơn kho gửi nv sửa chữa tiếp nhận, sẽ đẩy đơn sang hệ thống của giám đốc qua api và chờ bên giám đốc tiếp nhận phản hồi. chúng ta cần làm sẵn cổng và key để gửi cho bên giám đốc tiếp nhận, tạo file html thông tin để tôi gửi cho web của giám đốc." → chốt: chỉ phiếu "Giao KTV SCVP"; cả hai nơi xác nhận được, ai trước được; **bên Giám đốc tự kéo** (không webhook); kèm link ảnh Drive.

**Đã làm:** `backend/src/routes/scvp-api.ts` gắn `/api/v1/scvp` (ping, danh sách theo trạng thái + `cap_nhat_tu` + phân trang, chi tiết theo mã không phân biệt hoa thường / id, phản hồi xác nhận / từ chối). Khoá dùng `api_key` của phòng ban `dept_scvp` (trước đó trống); khoá SCVP bị chặn ở `/api/v1/department/*`. Tài liệu `TAI_LIEU_API_SCVP.html` (5W1H, luồng ngang, tham số, cấu trúc phiếu, mã lỗi, code mẫu Node). Không migration, không đổi giao diện.

**Kiểm thử (local wrangler dev + D1 local):** 14 ca — thiếu khoá 401; ping; khoá SCVP gọi API phòng ban chung 403; danh sách chờ; từ chối thiếu lý do 422; xác nhận (mã chữ thường) 200 + `ma_tham_chieu`; gửi lặp 200 `da_xu_ly_truoc`; gửi ngược kết quả 409 `DA_XU_LY`; phiếu "Chưa xác định" thiếu người gửi 422, đủ → 200 + bỏ cờ; lọc `da_xac_nhan` + `cap_nhat_tu`; tham số sai 400; mã không có 404; link ảnh Drive đúng. D1 thật (chỉ đọc): 48 phiếu SCVP đang chờ từ 08/12 — lần kéo đầu bên Giám đốc sẽ nhận cả số tồn này.

**Lên bản thật 20/12/2026 (chủ hệ thống "Phát hành + tạo khoá"):** khovan **v1.062** (tag `v1.062`, Worker `ee8bf2b2`, không migration). Tạo khoá cho `dept_scvp` (bản gốc ở kho khoá `etx87-khoa` tên `khovan__SCVP_GIAM_DOC_API_KEY`, ghi D1 bằng lệnh UPDATE, không in ra). Kiểm trên bản thật: `/ping` 200 phiên bản 1.062; `/phieu` trả 48 phiếu chờ (phiếu AppSheet "QLKHO-…" từ 08/12); khoá SCVP gọi `/api/v1/department/shipments` → 403 `SAI_CONG`; thiếu khoá → 401. Bản HTML có khoá: `_gui_giam_doc/TAI_LIEU_API_SCVP_Kho_van_3T.html` (không commit).

---

## 2026-12-18 — v1.061: Ảnh Drive bắt "Bạn cần có quyền truy cập"

**Yêu cầu nguyên văn:** (kèm ảnh Google Drive "Bạn cần có quyền truy cập") "người dùng đang không xem được ảnh, check bug" → chốt "Ai có link đều xem".

**Nguyên nhân:** ảnh khovan tải lên Drive để riêng tư (chỉ tài khoản Drive hệ thống xem). Màn Giao nhận không lỗi vì khovan đọc hộ, nhưng 4 chỗ đưa thẳng link Drive: nút ảnh chi tiết Gửi đi, chi tiết Đơn hàng, ảnh đóng gói gửi sang app Bảo hành / app Đặt LK, ảnh bằng chứng giải trình gửi sang 2 hệ đó.

**Đã làm:** `lib/google.ts` — `uploadFileToDrive` đặt quyền "anyone with link — reader" ngay sau khi tải (`chiaSeCongKhai`, lỗi chỉ ghi log); `chayBuChiaSe` chạy bù ảnh cũ trong cron 5 phút (≤ 40 ảnh / lượt, con trỏ trang ở KV `drive:chia-se-bu`, hết thì dừng).

**Kiểm thử:** typecheck backend. Máy local chưa kết nối Drive → kiểm trên bản thật sau khi phát hành (tiến độ chạy bù + mở link ảnh khi không đăng nhập).

**Lên bản thật 18/12/2026 (chủ hệ thống "Phát hành luôn"):** khovan **v1.061** (tag `v1.061`, Worker `b16bbd78`, không migration); `/health` = 1.061. Chạy bù xong lúc 12:25 giờ VN sau 4 lượt cron: 149 ảnh đặt quyền, 0 lỗi (147 ảnh phiếu + ảnh giải trình). Kiểm không đăng nhập: ảnh cũ nhất (trước đó trả trang đăng nhập Google) và ảnh mới nhất đều trả `200 image/jpeg`.

---

## 2026-12-17 — v1.060: sửa màn Giải trình + bước 2 không bắt giải trình + nhận thùng đã tự huỷ

**Yêu cầu nguyên văn** (chủ hệ thống, chuyển từ phiên khác): "1. SLA đổi trả bị sai rồi? sao không kéo SLA thực tế từ các hệ thống về => phân tích lại mốc và các xử lý từ các hệ gốc  2. Ấn vào 1 nội dung cần giải trình, nó hiện trống không" → (cho đọc D1 thật) chốt "Không bắt Kho khi hàng chưa về", "Không ai giải trình", lý do chậm "Bỏ luôn". Thêm: "hiện tại, thùng bảo hành quá 10 ngày hình như đang tự bị hủy, check xem có logic này không? nếu có thì vẫn cho phép khi nhận thùng, chọn ktv, danh sách thùng hiện sẽ thêm 1 nút "hiện thêm các thùng đã bị hủy do không gửi hàng gần đây" (trong 2 tháng gần nhất)".

**Phân tích (đọc D1 thật app Bảo hành + khovan, không ghi):** khovan KHÔNG tự tính SLA — 5 thùng BH-000999 / 001693 / 001700 / 001711 / 001712 lấy nguyên từ app Bảo hành: KTV bấm "Xác nhận đã gửi xe" 07–08/12, tới nay vẫn "đang gửi", hạn = gửi + 56h làm việc (vd BH-000999 07/12 10:48 → 15/12 15:48, khớp khung giờ T2–T6 8h, T7 4h). "Tồn CEO 39" là 39 vi phạm `th_kho` (thùng trả TRA- chưa về) app Đặt LK đã hết hạn giải trình — trùng số với 39 việc "Chờ tôi" (Quản trị viên thấy cả việc Kế toán / SCVP). Lỗi 2: dòng thùng BH- khớp đơn hệ gốc báo trước cùng mã (không phải phiếu giao nhận) → mở `/giao-nhan/:id` → "Không tìm thấy phiếu". App Bảo hành có tự huỷ thùng đang gửi quá 10 ngày lịch Kho chưa nhận (v1.202); 27 thùng tự huỷ trong 60 ngày, 9 đã được KTV gửi lại bằng thùng khác.

**Đã làm:** app Bảo hành (`a9e50f4`, `71942d6`): bước 2 `giai_trinh: "khong"`, `canLyDoCham()`, cờ `bat_ly_do`, `kem_huy` + `mo_lai_huy`. khovan: Nhận hàng chỉ bắt lý do chậm theo `bat_ly_do`; nút "Hiện thêm các thùng đã bị huỷ…" (badge "Đã tự huỷ dd/mm", khoá thùng đã gửi lại), tiếp nhận gửi `mo_lai_huy`, mã lỗi `DA_GUI_LAI`; màn Giải trình bấm dòng → chi tiết đúng màn hoặc tấm "Chi tiết việc".

**Kiểm thử:** typecheck 2 hệ; local khovan: bấm BH- / DDH- → tấm Chi tiết việc, TR- → màn Gửi đi, không còn "Không tìm thấy phiếu", console sạch; câu SQL thùng tự huỷ chạy thử trên D1 thật (chỉ đọc). Chưa thử chạy local app Bảo hành cùng khovan (nút hiện thùng huỷ + nhận thùng huỷ chỉ kiểm bằng typecheck + SQL).

**Lên bản thật 17/12/2026 (chủ hệ thống "Phát hành"):** app Bảo hành **v1.241** (commit `306ca31`, Worker `16ef1264`, bản thật phục vụ "1.241") → khovan **v1.060** (tag `v1.060`, commit `fb6510e` 10:57, Worker `d4fd99f5`, không migration, production phục vụ đúng file build, `/health` = 1.060). Bước 2 rời danh sách giải trình ở lượt kéo SLA 30 phút kế tiếp.

**Việc còn dở:** thử thật nút hiện + nhận thùng đã tự huỷ; quét mã một thùng đã tự huỷ ở ô tra cứu chưa hiện (chỉ qua chọn KTV, đúng phạm vi yêu cầu).

---

## 2026-12-17 — v1.059: Người gửi "Chưa xác định" + bên nhận bắt chọn lại

**Yêu cầu nguyên văn:** "trong danh sách chọn KTV thêm lựa chọn "Chưa xác định" => vì nhiều thùng hàng về không xác định được người gửi. khi Admin BH hoặc nv sửa chữa, kế toán xác nhận sẽ bắt phải chọn lại xem thùng hàng của ai gửi khi xử lý" → chốt Admin BH "Tự lấy KTV từ thùng", Kế toán / SCVP chọn "KTV / Đối tác / Khách lẻ", GS khu vực "Không cho chọn".

**Đã làm:** migration 0012 `nguoi_gui_chua_xd`. Nhận hàng: lựa chọn đầu ô KTV "Chưa xác định — chưa rõ ai gửi" (khoá nút GS khu vực, tự tích "Chưa có mã thùng" khi Giao Admin BH, tick thùng → tự về KTV của thùng). Backend tạo phiếu chặn GS khu vực / thùng kèm theo. Chi tiết: "Người gửi hàng" hiện cam "Chưa xác định — bên nhận chọn người gửi khi xác nhận"; tấm Xác nhận của Kế toán / SCVP có mục bắt buộc "Thùng hàng của ai gửi?" (`components/ChonNguoiGui.tsx`); backend `xac-nhan` bắt `nguoi_gui`, cập nhật người gửi + ghi nhật ký. Xác nhận hàng loạt bỏ qua phiếu chưa rõ người gửi (báo từng mã). Gắn mã thùng phiếu không có mã KTV: ô tìm theo mã thùng / mã vận đơn / tên KTV; backend lấy KTV của thùng (hỏi app Bảo hành trước khi báo tiếp nhận). Sửa phiếu chọn người gửi thật → bỏ cờ; còn chưa rõ thì không cho chuyển GS khu vực.

**Kiểm thử (local):** API — GS khu vực + chưa xác định → 422; Kế toán xác nhận không chọn người gửi → 422 `CHUA_XD_NGUOI_GUI`; chọn KTV thiếu mã → 422; chọn Khách lẻ → xong, người gửi đúng, cờ 0, nhật ký `xac_dinh_nguoi_gui`; Giao Admin BH chưa xác định → phiếu thiếu mã thùng; Sửa phiếu sang GS bị chặn, chọn người gửi thật bỏ cờ. Giao diện — Nhận hàng có lựa chọn + nút GS khu vực khoá + tự tích "Chưa có mã thùng"; Kế toán mở phiếu → tấm Xác nhận có "Thùng hàng của ai gửi?", chọn KTV → phiếu "Xong" đúng KTV. Chưa thử gắn mã thùng thật (cần app Bảo hành — tránh báo tiếp nhận thùng thật từ máy local). Dữ liệu thử đã xoá. Typecheck backend + frontend qua.

**Lên bản thật 17/12/2026 (chủ hệ thống "Phát hành luôn"):** khovan **v1.059** (tag `v1.059`, Worker `f87b1c4b`, migration 0012 lên D1 thật); `/health` = 1.059, production phục vụ đúng file build.

## 2026-12-16 — v1.058: kéo SLA + bắt buộc giải trình tồn / quá SLA, ghi ngược về hệ gốc

**Yêu cầu nguyên văn:** "kéo toàn bộ SLA và cảnh báo giải trình tồn từ các hệ thống liên kết với app kho vận về, logic tương tự các hệ thống đó, yêu cầu nhân viên và các vai trò giải trình lý do tồn và quá sla" → chốt: "Ghi ngược về hệ gốc", "Có, làm API app Bảo hành", "Chặn thao tác tiếp", vai trò "Kho, Kế toán + SCVP, GS khu vực" → GS "Giữ trên app Đặt LK". Kế hoạch đã duyệt.

**Đã làm (khovan):** migration `0011_giai_trinh.sql` (`qua_han_goc` thêm hệ / trạng thái giải trình…, bảng `giai_trinh_kv`); `lib/quaHanGoc.ts` kéo thêm app Bảo hành `GET /sla/dang-mo` (TR- dùng SLA bước 10 thay mốc tạm 8h); `lib/giaiTrinh.ts` + `routes/giai-trinh.ts` (danh sách, lý do, giải trình 1 / hàng loạt, ảnh bằng chứng lên Drive, lịch sử); chặn 409 `CAN_GIAI_TRINH` ở xác nhận Kế toán / SCVP, thao tác gửi TR- / phiếu xuất, thao tác TLK / THB; số đếm `gt_cho`, `gt_ton_ceo`. Frontend: menu **Giải trình** (Chờ tôi giải trình · Chờ giải trình · Tồn CEO · Đã giải trình — còn tồn · Lịch sử · Tất cả), tấm giải trình dùng chung, `request()` gặp 409 tự mở tấm rồi gửi lại thao tác, dải "Quá SLA" trên chi tiết Giao nhận / Gửi đi / Thiếu hàng / Đơn hàng, thẻ Tổng quan; hướng dẫn `/huong-dan/#giaitrinh`.
**2 hệ gốc (phiên riêng, đã commit + đẩy etx87, chưa phát hành):** app Bảo hành `80c1c46` (`GET /sla/dang-mo`, `POST /giai-trinh`); app Đặt LK `d6ff9e6` (`dang-mo` thêm cột giải trình, `GET /vi-pham/ly-do`, `POST /vi-pham/:id/giai-trinh`).

**Kiểm thử (local khovan, dữ liệu SLA giả nạp thẳng `qua_han_goc` — 2 hệ gốc không chạy local cùng lúc):** danh sách đúng theo vai (Kho 2 · Kế toán 9 · SCVP 7 việc chờ), GS chỉ xem, Tồn CEO không giải trình được; Kế toán xác nhận phiếu quá 24h → 409 → giải trình → xác nhận được; giao diện: bấm Xác nhận → tấm giải trình tự mở → gửi → ticket "acknowledged" (thao tác tự chạy lại); SCVP giải trình việc của Kế toán → từ chối; app Bảo hành thiếu bằng chứng → báo lỗi; gửi hệ gốc khi chưa cấu hình kết nối → ghi Lịch sử "loi", không đổi trạng thái; 1440 + 390 không tràn, console sạch (trừ 409 cố ý); typecheck backend + frontend, build qua. **Chưa thử thật** chiều gửi sang 2 hệ gốc qua mạng (mới khớp theo hợp đồng + curl của 2 phiên hệ gốc).

**Lên bản thật 16/12/2026 ~22:30 giờ VN** (chủ hệ thống: "kiểm tra xem có key mới nào chưa đẩy lên etx87 ko, rồi commit và deoloy"): đối chiếu khoá — 36 khoá Cloudflare của khovan / suachua / linhkien đều đã có bản gốc `etx87-khoa`, tính năng không thêm khoá mới. Phát hành theo thứ tự: app Bảo hành **v1.240** (commit `1b324e0`, Worker `c0ebe6ac`, bản thật phục vụ "1.240") → app Đặt LK **v1.632** (commit `ca47bce`, Worker `c9b3b53c`, phục vụ "1.632") → khovan **v1.058** (tag `v1.058`, commit `e15fb74`, Worker `2aaac4b5`, migration `0011` lên D1 thật, production phục vụ đúng file build, `/health` = 1.058).

**Việc còn dở:** lượt kéo SLA đầu tiên chạy ở mốc cron :00 / :30 kế tiếp — cần kiểm số dòng `qua_han_goc` theo hệ + 1 giải trình thật mỗi hệ (tra D1 thật cần chủ hệ thống cho phép).

---

## 2026-12-16 — v1.057: THB có SLA + nhãn "Mua hàng đã lên EO"

**Yêu cầu nguyên văn:** "Thêm SLA cho THB bên app Đặt LK" (chốt "Dùng chung bước TLK", "Dừng khi lên EO").

**Đã làm:** phần SLA làm bên app Đặt LK (xem nhật ký app đó); khovan không đổi logic — nhánh "Tồn quá hạn" Thiếu hàng đã khớp vi phạm `kho_thieu` / `mua_hang_dat` theo mã nên THB tự vào. Thêm nhãn "Mua hàng đã lên EO" (TLK đang mở + dòng nhật ký THB) và tính trạng thái này vào "Đang chờ hàng" (trước đây TLK ở trạng thái này không có nhãn, không vào menu "Đang chờ hàng").

**Kiểm thử:** typecheck backend + frontend.

**Lên bản thật 16/12/2026 (chủ hệ thống "Phát hành luôn"):** app Đặt LK **v1.631** (commit `10a62f2`, Worker `4c85871f`, không migration, production phục vụ JS có "1.631") rồi khovan **v1.057** (tag `v1.057`, Worker `2044904b`, không migration); `/health` = 1.057. Lượt quét vi phạm app Đặt LK 16:00 giờ VN đã quét nguồn mới `thieu_hang_bh_log` (mốc `vi_pham_quet` ghi nhận); THB duy nhất đang mở (THB-000400, vào "Chờ Mua hàng" 10:02 hôm nay) chưa tới hạn nên chưa có ca vi phạm THB — đúng.

## 2026-12-16 — v1.056: Menu "Tất cả" chia nhánh theo SLA hệ gốc + luồng mốc gọn + giữ bộ lọc khi quay lại

**Yêu cầu nguyên văn:** (kèm ảnh menu "Tra cứu › Tất cả phiếu") "danh sách tất cả chia nhỏ thành nhánh: 1. đơn đang tồn, tồn quá hạn, đã xong, đã hủy...." → chốt "Cả 3 menu", quá hạn "kéo về từ các mốc sla của từng hệ thống gốc", nhánh huỷ = "Bị từ chối + Tiêu huỷ"; trước đó: "1. thu gọn: đang bị trống hẳn bên trên, quá hạn thì tô màu vàng vào dấu tích (v) bỏ chữ đúng hạn, quá hạn bên dưới. 2. Khi back lại, filter bị lỗi reset không lưu filter người dùng đang chọn".

**Đã làm:**
- **Quá hạn theo SLA hệ gốc:** app Đặt LK thêm `GET /api/khovan-partner/kho-action/vi-pham/dang-mo` (vi phạm SLA còn mở của bước Kho / Mua hàng / GS + cấu hình `sla_buoc`). khovan `lib/quaHanGoc.ts keoQuaHanGoc` kéo cùng lượt 30 phút với Thiếu hàng, thay toàn bộ bảng mới `qua_han_goc` (migration 0010); kéo lỗi giữ bản cũ. Bước không có hệ gốc: Kế toán / SCVP = 24h; phiếu TR- (app Bảo hành chưa có API SLA) = 8h như cũ.
- **Menu:** Giao nhận "Tra cứu": Đang tồn · Tồn quá hạn · Đã xong · Bị từ chối · Tiêu huỷ · Tất cả phiếu. Gửi đi: "Quá 8h chưa gửi" → "Quá hạn chưa gửi"; Tra cứu: Đang tồn · Đã kết thúc · Đã huỷ · Tất cả. Thiếu hàng: "Đang mở" → "Đang tồn" + Tồn quá hạn; Tra cứu: Đã xong · Đã huỷ · Tất cả. Số đếm mới: `ton`, `ton_qua_han` (`/giao-nhan/canh-bao`), `gd_ton`, `gd_ton_qua_han` (`/gui-di/dem`), `th_ton`, `th_ton_qua_han` (`/thieu-hang/dem`) — cùng điều kiện với lọc danh sách, phạm vi miền tài khoản. 3 bảng thêm cột "Quá hạn SLA".
- **Luồng mốc:** bỏ chữ "Đúng hạn / x lỗi / Đang xử lý" dưới mốc; mốc quá hạn SLA tô vàng (`MocLuong.tre`); nhãn trạng thái nằm cùng hàng bên trái luồng (hết dải trống phía trên) — áp cho Giao nhận, Gửi đi, Thiếu hàng (TLK/THB + NTH), Đơn hàng.
- **Giữ bộ lọc:** `BangDemo` giữ bộ lọc cột + sắp xếp trong sessionStorage theo bảng + mục menu (bỏ `?xem=`); `useKhoangNhanh` giữ Nay/Qua/Tuần/Tất cả theo trang + mục menu. Đóng tab trình duyệt = về mặc định.

**Kiểm thử (local 1366×768, dữ liệu thử đã xoá sau khi kiểm):** SQL endpoint mới chạy trên D1 local app Đặt LK; menu Đang tồn 13 = 13 dòng, Tồn quá hạn 10 (Kế toán / SCVP > 24h); Gửi đi quá hạn: TR- > 8h + PXK có vi phạm `kho_xuat` (đếm theo miền MB = 2, khớp danh sách lọc miền); Thiếu hàng Tồn quá hạn = TLK có vi phạm `kho_thieu`; Đã xong / Đã huỷ tách đúng. Tấm chi tiết: không còn chữ dưới mốc, mốc quá hạn vàng, thẻ luồng 85px. Chọn "Tuần" + sắp theo Mã phiếu → mở tấm → ⤢ toàn màn → Back: vẫn "Tuần", vẫn sắp ▲, 3/3 dòng. Console sạch; typecheck backend khovan + app Đặt LK + frontend qua.

**Lên bản thật 16/12/2026 (chủ hệ thống "Phát hành luôn"):** API bên app Đặt LK đã nằm trong bản **v1.630** do phiên khác phát hành (commit `b206038` dựng trên commit API `12b576e`), không phát hành lại. khovan **v1.056** (tag `v1.056`, Worker `f648755f`, migration 0010 lên D1 thật); `/health` = 1.056, production phục vụ đúng file build. Lượt kéo cron đầu tiên 08:00 UTC chạy thật: `qua_han_goc` nhận 1 vi phạm `kho_xuat` (PCN-004353, đang chờ gửi trên khovan → vào "Quá hạn chưa gửi") + 57 `th_kho` (thùng trả chưa về kho, chưa dùng cho nhánh nào); lúc này 0 vi phạm `kho_thieu` / `mua_hang_dat` / `gs_xac_nhan_may` còn mở.

**Việc còn dở:** THB chưa có bước SLA bên app Đặt LK nên không bao giờ "quá hạn"; app Bảo hành chưa có API SLA (TR- vẫn 8h giờ đồng hồ).

## 2026-12-16 — v1.055: Bảng kín tới đáy màn + thu gọn tối đa giao diện

**Yêu cầu nguyên văn:** (kèm 2 ảnh v1.054) "1. sao bottom vẫn bị ghim, bên dưới trống rất nhiều. 2. thu gọn toàn bộ giao diện UI hiện thị lại tối đa, tối giản diện tích".

**Nguyên nhân (1):** vùng bảng `.tw` giới hạn `max-height: 100dvh − 210px` (chừa chỗ cho thanh việc ghim cũ) → bảng dừng sớm, phân trang + thanh việc (đã bỏ ghim ở v1.054) chen vào đáy màn trông như vẫn ghim (đo 1366×768: bảng hết ở y = 675).

**Đã làm (`gd/bo-sung.css`, chỉ máy tính ≥ 980px):** bảng cao kín tới đáy (`100dvh − 112px`), phân trang + thanh việc nằm dưới (cuộn mới thấy), tiêu đề cột vẫn dính; dòng bảng 41 → 33px (đệm ô 5×9), tiêu đề cột / nhóm gọn; thanh trên + vùng cuộn + thẻ + thanh việc đệm nhỏ hơn; luồng mốc nhỏ (chấm 22 / 26px), bỏ chữ "Tiến trình" trong tấm; tấm chi tiết: đầu tấm, tab, nút tròn (34px) gọn; tab Thông tin: cột ảnh + nút cố định ~240px, trường bên phải tự chia 2 cột (nhãn trên – giá trị dưới). Điện thoại giữ nguyên.

**Kiểm thử (local 1366×768):** Giao nhận bảng kín tới y = 762 / 768, thanh việc dưới mép màn (y = 812), thấy ~18 dòng / màn (trước ~13); tấm chi tiết: trường từ 1 cột 946px → 2 cột 532px, cả tấm 1.212 → 791px, luồng 135 → 127px; Gửi đi / Đơn hàng / Thiếu hàng không tràn; điện thoại 375px không tràn, thanh việc vẫn ghim đáy. Build qua.

**Lên bản thật 16/12/2026 (chủ hệ thống "Phát hành luôn"):** khovan **v1.055** (tag `v1.055`, Worker `2ba75254`, không migration); `/health` = 1.055, production phục vụ đúng file build.

**Việc còn dở:** thu gọn bản điện thoại nếu chủ hệ thống cần.

## 2026-12-16 — v1.054: Tấm chi tiết bên phải + chi tiết chia tab kiểu AppSheet + thanh việc không ghim + 50 dòng

**Yêu cầu nguyên văn:** "2. Khi click vào mở 1 đơn trên web, mở giao diện bên cạnh phải thay vì chuyển sang màn hình khác để xem nhanh thông tin 3. UI chi tiết chia thành các tab mỗi tab nhóm 1 nội dung" → chốt "Mọi danh sách", "Tấm bên phải, đủ thao tác"; rồi (kèm ảnh AppSheet "Thông tin đơn hàng về kho") "1. UI chi tiết sẽ ưu tiên hiện thị như ảnh tôi gửi. 2. bottom bỏ khóa, tăng giới hạn lên 50 dòng" → chốt "Thanh việc không ghim", "Tab, ảnh-1 là tab đầu".

**Đã làm:** `gd/TamChiTiet.tsx` (mới): `useXemNhanh` (máy tính `?xem=` mở tấm, điện thoại mở toàn màn; ‹ › / ↑ ↓ theo thứ tự đang lọc), `TamChiTiet` (tấm phải, đầu tấm tiêu đề + ‹ › ⤢ ×, Esc đóng, vùng chính chừa chỗ), `TrongTamCtx` (trang chi tiết trong tấm: `useThanhTren` đẩy tiêu đề lên đầu tấm, `ThanhViec` ghim chân tấm), `TabChiTiet`, `DanhSachTruong` (nhãn trên – giá trị dưới), `KhoiAnhNut` (ảnh lớn + nút tròn). 4 danh sách (Giao nhận, Gửi đi, Thiếu hàng, Đơn hàng) mở tấm + tô dòng đang xem (`BangDemo dangXem`). 4 màn chi tiết (+ NTH) chia tab: Thông tin (khối ảnh + nút tròn | danh sách trường) · Bên nhận / Kho đã làm / Kho-Mua hàng / Dòng thiếu / Người nhận & bàn giao · Hàng hoá · Ảnh · Nhật ký; bỏ "▾ Xem chi tiết" (tab thay thế); nhận khoá qua props (`id` / `khoa`). Máy tính: thanh việc đáy nằm cuối trang (không ghim); bảng mặc định 50 dòng / trang. Khối ảnh khi chưa có ảnh thu thành dải thấp.

**Kiểm thử (local):** 1280–1440px — Giao nhận / Gửi đi / Đơn hàng: bấm dòng mở tấm (tiêu đề trong tấm, thanh trên danh sách giữ nguyên, dòng tô màu, vùng chính chừa 589–720px, thanh việc chân tấm), mọi tab có nội dung, ↓ sang phiếu sau, ‹ về phiếu trước, Esc đóng, ⤢ mở trang chi tiết toàn màn (tab + nút quay lại); điện thoại 375px bấm thẻ mở toàn màn (không tấm), chi tiết có tab, không tràn ngang; console sạch. Thiếu hàng: chỉ typecheck (D1 local không có phiếu). Typecheck + build qua.

**Lên bản thật 16/12/2026 (chủ hệ thống "Phát hành luôn"):** khovan **v1.054** (tag `v1.054`, Worker `44d3b9be`, không migration) — gồm cả bản sửa thanh trên + cột Tháng tiếp nhận (`edf125b`); `/health` = 1.054, production phục vụ đúng file build.

**Việc còn dở:** cập nhật ảnh / phần hướng dẫn sử dụng theo giao diện mới; bấm thử tấm Thiếu hàng trên dữ liệu thật.

## 2026-12-16 — v1.054: Sửa thanh trên bị giấu nút (laptop) + cột "Tháng tiếp nhận"

**Yêu cầu nguyên văn:** "1. table đơn nhận hàng thêm cột tháng tiếp nhận … 4. không xem được đầy đủ các chức năng vì bị ẩn mất => fix giúp tôi" (kèm ảnh thanh trên Giao nhận: tiêu đề "Phiếu giao n…", nút sau "Bộ lọc" bị khuất).

**Nguyên nhân (4):** ô công cụ bảng trên thanh trên là vùng cuộn ngang ẨN thanh cuộn → ở laptop 1280–1366px nút Bộ lọc / Cột / Excel bị đẩy khuất, người dùng không biết kéo được (đo: cần 346px, có 183px).

**Đã làm:** `gd/Bang.tsx` chữ nút công cụ bọc `.cc-nh` (Nhóm, Thu gọn, Bộ lọc, Cột — thêm biểu tượng ▥, Excel; "x / y dòng"); `gd/bo-sung.css`: 980–1700px chỉ hiện biểu tượng (title giữ tên đủ), ≤ 1450px tiêu đề co trước (tối thiểu 110px, rê chuột xem đủ), ô công cụ không co, nút chọn kỳ + ô tìm gọn hơn; `components/KhoangNhanh.tsx` nhãn ngắn ≤ 1400px (Nay / Qua / Tuần / Tất cả, title đủ). (1) `pages/GiaoNhan/DanhSach.tsx` cột **Tháng tiếp nhận** ngay sau Ngày nhận: lọc chọn nhiều + sắp theo "YYYY-MM", hiện + Excel "MM/YYYY".

**Kiểm thử (local):** 1366px Giao nhận đủ mọi nút, tiêu đề không cắt; 1280px cả 4 danh sách (Giao nhận, Gửi đi, Thiếu hàng, Đơn hàng) không thiếu chỗ, kể cả giả lập thêm nút "Thu gọn" (BỘ LỌC vẫn trong màn, tiêu đề co còn 118px); cột Tháng tiếp nhận hiện đúng vị trí. Typecheck + build qua.

**Việc còn dở:** (đã làm cùng v1.054).

## 2026-12-15 — Thiếu hàng: thêm tên linh kiện trên dòng (điện thoại)

**Yêu cầu nguyên văn:** "Thiếu hàng hiện thêm tên linh kiện trên dòng"

**Đã làm:** `pages/ThieuHang/DanhSach.tsx` — dòng điện thoại: mã phiếu · **tên linh kiện (×SL nếu > 1)** · KTV (chữ nhạt) · ngày báo; tên LK đứng trước để khi cắt "…" vẫn thấy LK.

**Kiểm thử:** typecheck; local khổ 375px 6 phiếu mẫu: mỗi dòng 48px, 1 hàng ("TLK-000914 | Bo mạch nguồn máy lọc nước RO ×2 · Nguyễn Mai Hoàng Sơn | 14/12 04:24" — phần KTV bị cắt "…" trên màn hẹp).

---

## 2026-12-15 — Danh sách 1 dòng cho Đơn hàng + Thiếu hàng

**Yêu cầu nguyên văn:** "Áp cả 2 màn" (sau câu hỏi áp kiểu 1 dòng cho Đơn hàng và Thiếu hàng).

**Đã làm:** `pages/Shipments/List.tsx` — `mDong`: mã đơn (mã phiếu xuất nếu có) · người nhận / gửi · ngày cập nhật, chấm màu theo `box_status` (chờ cam · đã nhận xanh dương · đã bàn giao xanh lá · QC từ chối / hư đỏ · huỷ xám). `pages/ThieuHang/DanhSach.tsx` — mã phiếu · KTV · ngày báo, chấm màu theo trạng thái; rê / đọc màn hình ra tên linh kiện × SL; chip "Đang lọc" về cùng hàng số dòng. `lib/tenGon.ts`: `ngayNganVN` (ngày dạng giờ VN "YYYY-MM-DD HH:MM" của dữ liệu đồng bộ app Đặt LK); `tenNguoi` lấy người trong ngoặc cuối "(trả cho KTV …)" / "(giao …)".

**Kiểm thử:** typecheck; local khổ 375px: Đơn hàng 8 đơn mẫu 8 dòng (tên "Kho SC-BH (trả cho KTV …)" → tên KTV, "Xuất kho PXK… (giao …)" → người nhận), Thiếu hàng 6 phiếu 6 dòng, giờ VN đúng (hôm nay chỉ giờ).

---

## 2026-12-15 — Danh sách điện thoại 1 dòng / phiếu (Giao nhận, Gửi đi)

**Yêu cầu nguyên văn:** (ảnh danh sách "Chờ SCVP xác nhận" trên iPhone) "thông tin hiện thị trên web rối mắt và trống nhiều quá: tìm skill repo nhiều sao nào tối ưu giao diện cho mobile về tham khảo: 1. Chỉ cần hiện ID, người gửi, ngày gửi trên 1 dòng. 2. Tối ưu lại giao diện hiện thị"

**Tham khảo (chỉ đọc, không cài):** `nextlevelbuilder/ui-ux-pro-max-skill` (~163k sao; `data/ux-guidelines.csv`: vùng bấm ≥ 44, chữ thân ~16px, cắt "…" kèm đường xem đủ, bảng trên điện thoại → danh sách) và `ceorkm/mobile-app-ui-design` (~718 sao: ≤ 4 cỡ chữ, khoảng cách bội số 4 / 8, vùng bấm ≥ 44pt). Ghi nhận: có ý kiến cộng đồng nghi số sao của ui-ux-pro-max bị thổi.

**Đã làm:** bảng dùng chung `gd/Bang.tsx` thêm `mDong` — điện thoại hiện danh sách kiểu iOS (1 khối trắng bo góc, mỗi phiếu 1 dòng 48 px: chấm màu trạng thái · mã · tên người · giờ / ngày, tên cắt "…", bấm dòng mở chi tiết; dòng nhóm xám mảnh); `lib/tenGon.ts` `tenNguoi` (bỏ "(mã) KTV … - " chỉ giữ tên người) + `ngayNgan` (hôm nay chỉ giờ, ngày khác "dd/mm hh:mm"); áp cho Giao nhận + Gửi đi. Đầu màn điện thoại: dải Hôm nay / Hôm qua / Tuần này / Tất cả xuống 1 hàng đủ rộng, 🔍 ≡ lên cùng hàng tiêu đề (trước ≡ rớt 1 dòng riêng); ẩn tiêu đề bảng trùng thanh trên; chip "Đang lọc" chuyển vào cùng hàng số dòng. Máy tính không đổi.

**Kiểm thử:** typecheck; local khổ 375px với 12 phiếu mẫu tên dài như ảnh: 4 phiếu chờ SCVP hiện 4 dòng gọn (trước ~3 thẻ / màn hình), tên "Nguyễn Mai Hoàng Sơn" thay "(sonnmh.dvbh-hcm) KTV Hồ Chí Minh - …", bấm dòng mở đúng phiếu, console sạch; khổ máy tính vẫn bảng Excel (danh sách 1 dòng ẩn).

---

## 2026-12-15 — Gửi đi: Chờ kho in / Kho đã in / Đã gửi — chờ nhận (đồng bộ 2 chiều app Bảo hành + app Đặt LK)

**Yêu cầu nguyên văn:** "danh sách chờ gửi hàng, thêm trạng thái chờ in phiếu, đã in, đã gửi chờ nhận tương tự các hệ thống đổi trả, linh kiện" (ảnh menu "Chờ kho in · Kho đã in ·
Chờ KTV nhận"); chốt "Đồng bộ 2 chiều", "Chỉ đánh dấu"; duyệt kế hoạch "Duyệt, làm đi".

**Đã làm (khovan):** migration 0009 (`shipments.kho_da_in`, `kho_in_luc`, `kho_in_boi`); `lib/coIn.ts`; `POST /api/gui-di/da-in` {ids, da_in} — báo hệ gốc TRƯỚC (TR- → app Bảo hành
`/phieu-tra/:id/kho-in`, PXK → app Đặt LK `/phieu-xuat-kho/:id/da-in-phieu`), hệ gốc nhận mới ghi; inbound `/orders/:code/status` nhận `da_in`; rà soát đêm sửa lệch cờ phiếu trả;
`/api/gui-di/dem` thêm `cho_in`, `da_in`, `da_gui`. Giao diện: menu Gửi đi "Chờ kho in / Kho đã in / Quá 8h / Đã gửi — chờ nhận (số) / Đã kết thúc"; trạng thái hiển thị "Chờ kho in" /
"Kho đã in — chờ gửi"; cột "In phiếu"; tick nhiều phiếu chờ gửi → thanh đáy "🖨 Đã in phiếu" / "↺ Chưa in"; chi tiết: dòng "In phiếu" (ai, lúc) + nút trong "Thao tác khác"; nhật ký "In phiếu".

**Đã làm (repo riêng):** app Bảo hành `2b1c155` (API kho-in, bản tin + trạng thái có `da_in`); app Đặt LK `9c3108a` (migration 0145 trigger, bản tin `da_in`, API partner).

**Kiểm thử (local 3 Worker, D1 thử):** khovan đánh dấu TR-000107 / TR-000108 → app Bảo hành `kho_da_in = 1` (người in = email Kho); phiếu không có → lỗi riêng, không chặn phiếu khác; app Bảo hành
báo chưa in → khovan đổi + nhật ký; app Đặt LK đổi cờ → trigger → hàng đợi → khovan "Đã in"; giao diện 390px: menu + số đếm đúng, tick 2 phiếu → "Đã in phiếu" → 1 phiếu sang "Kho đã in",
phiếu giả không có bên app Bảo hành giữ nguyên. Chiều khovan → app Đặt LK ở local lẫn Worker trùng tên của phiên khác (API app Đặt LK gọi thẳng chạy đúng). Typecheck + build 3 repo.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành luôn", đúng thứ tự):** app Bảo hành **v1.239** (Worker 4cd3f46d; số 1.238 đã bị phiên khác dùng → tăng 1.239) → app Đặt LK **v1.626** (migration 0145, Worker ece5ad34; 1.624 / 1.625 phiên khác đã dùng) → khovan **v1.050** (tag `v1.050`, migration 0009). `/health` = 1.050. Đưa lại 17 PXK đã in vào hàng đợi app Đặt LK (bản tin lúc migration chạy tới khovan cũ bị bỏ qua). Phiếu trả đã in bên app Bảo hành đồng bộ ở rà soát đêm 00:00.

**Việc còn dở:** kiểm 1 phiếu thật mỗi hệ.

---

## 2026-12-15 — QC Đợt 1: nút quét vào thanh đáy, vùng bấm ≥ 40px, chữ ≥ 11px, thanh đáy không tràn

**Yêu cầu nguyên văn:** "Làm Đợt 1" (kế hoạch trong `QC_GIAO_DIEN_2026-12-15.md`).

**Đã làm:** `NutQuetNoi` tự kiểm quyền + chế độ `trongDock`; `ThanhViec` đặt nút quét trong thanh đáy (chỉ điện thoại); `AppShell` chỉ hiện nút nổi khi màn không có thanh đáy;
CSS `gd/bo-sung.css`: chip lọc 40px, × xoá lọc 34px, Quay lại 40px, phân trang 40px, ô tick thẻ 22px, chữ mốc / nhãn thẻ ≥ 11px, nút chính thanh đáy co "…" (không đẩy ⋯ ra ngoài);
`ChiTiet.tsx` bỏ dấu ":" thừa ở mốc bên nhận.

**Kiểm thử (local, 390px, 10 màn):** nút quét 0 chỗ đè; không vượt mép thanh đáy; không chữ < 11px; không tràn ngang; 1440px: nút quét ẩn, thanh đáy giữ nguyên. Typecheck + build.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành v1.049"):** khovan **v1.049** (tag `v1.049`, gồm cả 2 bản sửa icon menu); `/health` = 1.049; tệp CSS đang chạy có nút quét trong thanh đáy, menu không hiệu ứng chuyển nền, mục chọn icon cam đậm.

---

## 2026-12-15 — Sửa icon menu mất hình + QC toàn bộ giao diện web / điện thoại

**Yêu cầu nguyên văn:** "lỗi icon bị mất hình" (ảnh: mục "Tổng quan" ở cột icon thành ô trắng trống khi đang ở Giao nhận); "Với vai trò 1 nhân viên QC giao diện, hãy check lại
toàn bộ giao diện web + mobile => xác định các lỗi giao diện cho từng màn giao diện để lập kế hoạch fix lại".

**Đã sửa (chưa phát hành):** `gd/khovan.css` — mục đang chọn icon + chữ cam đậm (trước nét trắng trên nền trắng, `b600da1`); bỏ hiệu ứng chuyển nền của mục menu: hiệu ứng
bị kẹt ở khung đầu khi trình duyệt tạm dừng vẽ → mục vừa rời giữ nền trắng cũ còn chữ / icon trắng = ô trắng trống (`8092c5d`). Kiểm: chuyển qua lại 4 màn, chỉ mục đang chọn nền trắng.

**QC:** 28 màn × 1440px / 390px, đo tự động + ảnh chụp — báo cáo + kế hoạch 3 đợt ở `QC_GIAO_DIEN_2026-12-15.md`. Lỗi chính: nút quét tròn đè nội dung bên phải (Cao, ĐT);
phần đầu điện thoại chiếm 150–190px; vùng bấm nhỏ (chip 34px, × 17px, Quay lại 28px); chữ 10–10,5px ở luồng mốc; luồng mốc ĐT thiếu ô tóm tắt bước; thanh trên danh sách web
quá chật (cắt tiêu đề); nút ⋯ chi tiết Đơn hàng vượt mép ĐT; dấu ":" thừa ở mốc bên nhận.

**Việc còn dở:** chờ chủ hệ thống duyệt kế hoạch sửa; phát hành 2 bản sửa menu.

---

## 2026-12-15 — Giao diện điện thoại: nút to hơn + nút quét tròn nổi (đã nhận → mở phiếu, chưa nhận → Nhận hàng)

**Yêu cầu nguyên văn:** "thiết kế lại giao diện cho màn mobile, các nút thao tác cho to ra, nút tìm kiếm bằng scan thành nút tròn ở góc để người dùng scan nhanh.
nếu có thì hiện thông tin đã tiếp nhận, nếu chưa có thì mở giao diện nhận hàng".

**Đã làm (theo skill giao-dien-apple, chỉ ở điện thoại < 980px — máy tính không đổi):**
- `components/NutQuetNoi.tsx` + `AppShell`: nút tròn 64px màu cam thương hiệu góc dưới phải, nằm trên thanh việc đáy (hoặc sát đáy khi màn không có thanh việc),
  hiện cho người có quyền Giao nhận. Quét (camera, chạy cả iPhone) → `GET /api/tim-nhanh` → phiếu Giao nhận có mã KHỚP ĐÚNG (mã phiếu / AppSheet / mã thùng
  liên kết / vận đơn / PXK): 1 phiếu → mở chi tiết + báo "Đã tiếp nhận: …"; nhiều phiếu → mở phiếu mới nhất + báo số phiếu khớp; không có → báo "Chưa tiếp nhận …"
  và mở Nhận hàng với mã điền sẵn, tự tra. Nút quét nhỏ trên thanh trên ẩn ở điện thoại. `NutQuetMa` nhận kiểu nút tuỳ biến.
- Nhận hàng: `?ma=` chạy lại mỗi khi mã đổi (quét khi đang đứng ở Nhận hàng vẫn tra). "Phương án xử lý" thành lưới 2 cột nút to (`seg luoi`).
- CSS (`gd/bo-sung.css`): nút 46px (nhỏ 40px), nút chọn 42px, ô nhập / ô chọn 46px chữ 16px (iOS không tự phóng), ô tick 22px, nút chính thanh đáy 50px,
  nút ⋯ 50px, nút sao chép 32px, mục danh sách chọn 13px đệm; tiêu đề thẻ có nút chọn (vd "2 · Người gửi") → nút xuống dòng riêng chia đều.

**Kiểm thử (local, 390px + 375px, camera giả lập bằng luồng video từ ảnh mã vạch Code 128):** quét `BH-000458` (đã nằm trong phiếu GN-261215-002) → mở đúng chi tiết
phiếu; quét `BH-001912` (chưa nhận) → "Chưa tiếp nhận BH-001912 — mở Nhận hàng", mã điền sẵn + tự tra; 4 màn (Tổng quan, Danh sách, Chi tiết, Nhận hàng) không tràn
ngang, có nút tròn; nút tròn cách thanh đáy 21px; 1400px: nút tròn ẩn, nút giữ cỡ cũ. Typecheck + build. Chưa thử trên điện thoại thật.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành v1.048"):** khovan **v1.048** (tag `v1.048`), `/health` = 1.048; tệp giao diện đang chạy có đủ nút tròn nổi, lưới phương án, thông báo "Chưa tiếp nhận". Chưa thử bằng tài khoản trên điện thoại thật.

---

## 2026-12-15 — Danh sách Giao nhận: nhóm 2 cấp Người nhận › Ngày nhận

**Yêu cầu nguyên văn:** "chia giao diện quản lý danh sách nhận hàng theo:
Người nhận (x4) / 15/12/2026 (x3) / xxxxxxx / 14/12/2026 (x1) / xxxxxxx"

**Đã làm:**
- `gd/Bang.tsx` (bảng dùng chung): prop `nhom` (nhiều cấp) + `donVi`; nhóm áp sau lọc / ô tìm / sắp xếp; dòng nhóm bấm thu gọn / mở, số đếm, ô tick chọn cả nhóm;
  nút "▤ Nhóm" bật / tắt (localStorage `bang-nhom:<id>`), "⊟ Thu gọn / ⊞ Mở hết"; phân trang đếm cả dòng nhóm, trang mới giữa nhóm lặp nhóm cha "(tiếp)";
  điện thoại: dòng nhóm trên danh sách thẻ + chip "▤ Nhóm" ở hàng lọc. CSS `gd/bo-sung.css`.
- `pages/GiaoNhan/DanhSach.tsx`: nhóm Người nhận (cột "Kho nhận") › Ngày nhận (dd/mm/yyyy, mới nhất trước), đơn vị "phiếu".
- `routes/giao-nhan.ts` `GET /`: phiếu AppSheet không có `goods_received_by` → người nhận = "Người tạo" AppSheet (`raw_payload.nguoi_tao`), ra tên tài khoản khovan nếu trùng email
  (trước đây cột "Kho nhận" của phiếu AppSheet để trống → mọi phiếu AppSheet sẽ rơi vào "(Chưa rõ người nhận)").

**Kiểm thử (local Worker + D1 thử, không remote):** typecheck frontend + backend, build qua; `/giao-nhan` hiện "Kho A 5 phiếu › 15/12/2026 5 phiếu", "(Chưa rõ người nhận) 3 phiếu ›
15/12 (2) · 14/12 (1)"; bấm nhóm → thu gọn; gõ ô tìm "GN-261215-00" → chỉ còn nhóm Kho A, số đếm đúng; điện thoại 375px: dòng nhóm trên thẻ, chip ▤ Nhóm tắt / bật đúng;
phiếu AppSheet thử có `nguoi_tao` = email Kho B → API trả "Kho B".

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành v1.047"):** `scripts/release.mjs` → khovan **v1.047** (tag `v1.047`, Worker version `6d7e64b3`, không có migration mới);
`/health` = 1.047, production phục vụ đúng bản build vừa dựng. Chưa xem màn đăng nhập thật (trình duyệt kiểm thử chưa đăng nhập Google).

**Việc còn dở:** chưa đo trên dữ liệu thật bao nhiêu phiếu AppSheet có "Người tạo" không trùng tài khoản khovan (sẽ hiện theo email);
màn Chi tiết phiếu vẫn hiện "Kho nhận" trống với phiếu AppSheet (chưa đổi).

## 2026-12-15 — Phương án "GS khu vực xác nhận" (app Đặt LK) + sửa lỗi "Chưa đổi gì" khi chỉ thêm ảnh + xem trước / tiến độ tải ảnh

**Yêu cầu nguyên văn:** "thêm 1 luồng 'GS khu vực xác nhận' => thông tin tương tự bàn giao KTV SCVP. => đẩy sang app linh kiện thêm menu 'Chờ giám sát xác nhận máy
từ kho' => thêm SLA 8h + cảnh báo như các logic khác" — chốt: "KTV sẽ đồng bộ kèm quản lý khu vực chính từ app linh kiện và hiện mặc định, nếu không có sẽ hiện cho
kho chọn"; "Xác nhận / Từ chối"; "8 giờ làm việc"; duyệt kế hoạch "Duyệt, làm đi". Và: "1. fix bug khi up load ảnh hệ thống báo chưa đổi gì nên không cho lưu
2. Show preview ảnh đã up, trạng thái up (tỷ lệ up, thành công/thất bại...)"; "giảm dung lượng ảnh đi — vẫn đảm bảo chất lượng ảnh, nhưng không cần nặng như thế".

**Đã làm (khovan, commit `fb8a905`):** migration 0008 (phòng ban `dept_gs_kv`, cột `shipments.gs_*`); `lib/gsKhuVuc.ts` (đẩy / huỷ / nhận kết quả / cron đẩy lại + đối chiếu 5 phút);
`routes/gs-may-in.ts` (`/api/v1/gs-may` cho app Đặt LK: danh sách ảnh, ảnh, kết quả); Giao nhận: phương án `gs_khu_vuc`, `GET /gs-khu-vuc`, tạo phiếu bắt buộc GS, Sửa phiếu
đổi GS / đổi phương án (huỷ bên app Đặt LK trước; GS đã xử lý → chặn), cảnh báo `cho_gs` / `cho_gs_qua_8h` / `gs_chua_day`; API người gửi trả `khu_vuc`. Giao diện:
`ChonGsKhuVuc` (mặc định GS chính khu vực KTV, không có thì chọn), menu "Chờ GS khu vực", thẻ Tổng quan, bộ lọc + cột "GS khu vực", chi tiết "Bên nhận" có GS + trạng thái
gửi + link mở app Đặt LK. Ảnh: `lib/taiAnhTienDo.ts` (XHR có %), `components/LuoiAnh.tsx` (ảnh thu nhỏ, %, ✓ đã lưu, ✕ lỗi + Thử lại); Sửa phiếu: ảnh lưu ngay khi tải xong,
chỉ đổi ảnh → "Đã lưu N ảnh mới" và đóng (hết "Chưa đổi gì"); Nhận hàng: xem trước ảnh trước khi gửi, sau khi tạo phiếu hiện tiến độ từng ảnh. Giảm dung lượng ảnh: đã có
ở mục "thu nhỏ ảnh" (≤ 1600px, JPEG 0,82, ~300 KB, phát hành v1.045).
Ghi chú: commit `fb8a905` gồm luôn thay đổi `quyenSua` của mục "Mở quyền Sửa phiếu 48 giờ…" bên dưới (phiên khác làm cùng thư mục, chưa commit) — đã đọc lại, đúng, typecheck qua.

**Đã làm (app Đặt LK, repo riêng, commit `0c39211`):** migration 0144, menu "Chờ giám sát xác nhận máy từ kho", SLA `gs_xac_nhan_may` 8 giờ làm việc, vi phạm, báo kết quả qua hàng đợi.

**Kiểm thử (local 2 Worker, không remote, D1 thử riêng):** Nhận hàng chọn KTV khu vực MB1 → hiện sẵn "GS Hà Nội Thử · theo khu vực KTV"; tạo phiếu → app Đặt LK nhận (gs_day = 1);
GS đúng khu vực thấy, GS khác không; GS xác nhận → khovan "xong" ngay; Sửa phiếu sang SCVP → bên kia "Da huy" → đổi lại GS khu vực MN2 → lượt mới → GS MN2 từ chối có lý do →
khovan "Bị từ chối", đổi phương án sau đó bị chặn; quá hạn → vi phạm bộ phận Giám sát. Ảnh: lỗi (local không Drive) → ô đỏ "✕ Lỗi / Thử lại" + lý do; giả lập tải thành công
→ 25% → 75% → "✓ Đã lưu"; Lưu khi chỉ thêm ảnh → "Đã lưu 1 ảnh mới …" và đóng. Typecheck + build qua.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành luôn", đúng thứ tự):** app Đặt LK v1.623 (Worker `73fe2043`, migration 0144) → khovan **v1.046** (tag `v1.046`,
migration 0008, gồm cả thay đổi quyền Sửa phiếu cùng miền của phiên khác). `/health` = 1.046; bản thật: `GET /gs-khu-vuc` trả 19 khu vực (14 có GS chính), nút phương án
"GS khu vực xác nhận" có ở Nhận hàng, cảnh báo GS = 0.

**Đồng bộ lại KTV 15/12/2026 (chủ hệ thống "Đồng bộ lại"):** app Đặt LK `dvbh_sync_state` (entity ktv, target khovan) đưa về 1970 (chỉ 1 dòng, các nơi nhận khác giữ nguyên)
→ lần đồng bộ kế tiếp (11:13) gửi lại toàn bộ → khovan 1.359 KTV, **684 có khu vực** (khớp app Đặt LK) → GS hiện sẵn theo khu vực KTV.

**Việc còn dở (trước khi đồng bộ lại):** khovan mới biết khu vực của 58 KTV (app Đặt LK có 684 KTV có khu vực — đồng bộ KTV chỉ gửi KTV vừa đổi, khovan lưu khu vực từ 07/12) → phần lớn KTV
chưa hiện sẵn GS, Kho chọn tay cho tới khi đồng bộ lại toàn bộ KTV sang khovan; kiểm 1 phiếu thật; 5 khu vực chưa có GS chính (THUNGAN-MN/MB, Khác MB/MN, Chưa có khu vực).

## 2026-12-15 — Mở quyền Sửa phiếu 48 giờ cho Kho / Điều vận cùng miền

**Yêu cầu nguyên văn:** "mở quyền sửa ảnh 48 cho tất cả nhân viên kho vận + kho tại khu vực họ có quyền". Chốt: "Sửa cả phiếu + ảnh"; phiếu chưa gắn miền: "Ai trong Kho cũng sửa".

**Đã làm:** `backend/src/routes/giao-nhan.ts` `quyenSua` — bỏ điều kiện "chỉ người tạo"; trong 48 giờ mọi người có `giao_nhan:nhan` (vai Nhân viên Kho, Điều vận) sửa được nếu miền của họ trống (cả 2 miền) hoặc trùng miền phiếu, hoặc phiếu trống miền. Admin giữ mọi lúc. Áp chung cho sửa thông tin, đổi phương án, gỡ ảnh và nút "✎ Sửa phiếu" ở chi tiết (giao diện đọc quyền từ backend). Nhật ký sự kiện ghi "Sửa phiếu (Kho)" khi người sửa không phải người tạo.

**Kiểm thử:** typecheck backend + frontend. Chưa deploy.

## 2026-12-15 — Lọc nhanh Hôm nay / Hôm qua / Tuần này + nút quét ở ô tìm nhanh

**Yêu cầu nguyên văn:** "1. thêm nút filter nhanh 'Hôm nay/Hôm qua/Tuần này/' bỏ 90 ngày, 1 năm đi" (ảnh nút "90 ngày · 1 năm · Tất cả"); "2. ở nút tìm kiếm, thêm nút quét nhanh để quét mã qc tìm nhanh đơn hàng cần kiểm tra".

**Đã làm:**
- `components/KhoangNhanh.tsx` dùng chung cho danh sách Giao nhận + Gửi đi: Hôm nay / Hôm qua / Tuần này (từ thứ Hai) / Tất cả, mốc 00:00 giờ VN; lọc ở máy theo ngày nhận (Giao nhận) / ngày hệ gốc báo (Gửi đi) — Gửi đi máy chủ luôn trả kèm phiếu đang chờ nên phải lọc ở máy. Mặc định "Tuần này"; mở từ bộ lọc việc (`?loc=…`, thẻ Tổng quan / menu) → "Tất cả" để số đếm khớp số dòng. Thiếu hàng giữ nguyên (không nằm trong ảnh yêu cầu).
- Thanh trên (`AppShell`): nút 📷 cạnh ô tìm nhanh (dùng `NutQuetMa` — chạy cả iPhone); quét xong điền mã + mở danh sách kết quả; đúng 1 kết quả, hoặc đúng 1 kết quả chứa mã vừa quét (mã phiếu / mã thùng / vận đơn / PXK) → mở luôn phiếu đó.

**Kiểm thử (local, thứ Ba 15/12):** Hôm nay 4 + Hôm qua 1 = Tuần này 5, Tất cả 7 (gồm phiếu Chủ nhật + phiếu 200 ngày); `?loc=cho_scvp` mặc định "Tất cả"; nút quét hiện ở thanh trên. Chưa thử quét bằng camera thật.

## 2026-12-15 — Ảnh: kiểm "không hiện ảnh đã up" + thu nhỏ ảnh trước khi gửi; hướng dẫn quét hoặc chọn KTV → chọn thùng

**Yêu cầu nguyên văn:** "BUG: nhân viên báo không hiện ảnh đã up" (ảnh GN-261215-022 "Ảnh kiện hàng 0 — Chưa có ảnh"); "Khi chọn KTV => sẽ rà soát các thùng đang chờ của KTV và hiện danh sách để nhân viên tạo đơn chọn nếu họ không quét được mã đơn gửi hàng. => như vậy có thể cho quét hoặc cho chọn KTV rồi chọn thùng tương ứng".

**Kiểm (D1 thật, chỉ đọc):** GN-261215-022 tạo 09:46, TRƯỚC v1.044 (~09:50) → ảnh bị 403 như lỗi đã sửa. Phiếu tạo SAU v1.044: GN-261215-024 (09:52) và -025 (09:53) mỗi phiếu 2 ảnh — 4 ảnh đầu tiên từng lưu được; trang chi tiết bản thật hiện ảnh thu nhỏ đúng. Ảnh gốc điện thoại 2,3–3 MB (4032px), mỗi ảnh tải ~1,8 giây.

**Đã làm:**
- `components/ChonAnh.tsx` `thuNhoAnh`: thu nhỏ trên máy trước khi gửi — cạnh dài ≤ 1600px, JPEG 0,82; ảnh < 400 KB / không đọc được (HEIC trên trình duyệt không hỗ trợ) → gửi nguyên bản. Áp cho Nhận hàng và Sửa phiếu.
- Luồng "chọn KTV → thùng đang chờ" ĐÃ CÓ từ GĐ1 (`GET /viec-cua-ktv` → khối "3 · Thùng đang chờ Kho nhận" để tick); nhân viên không dùng được vì lỗi danh sách KTV bị thẻ cắt (sửa ở mục dưới). Thêm dòng hướng dẫn ở bước 1 ("Không quét được mã? Chọn KTV ở bước 2 → … bước 3 để tick chọn") và dưới ô KTV.

**Kiểm thử (local):** ảnh giả 4032×3024 7,5 MB → 1600×1200 332 KB (0,34 giây); 2 dòng hướng dẫn hiện. Typecheck + build qua. Chưa thử luồng chọn KTV → thùng ở local (D1 tạm không có danh sách KTV) — sau phát hành kiểm trên bản thật.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành v1.045", gồm cả mục "Lý do tiêu huỷ … danh sách KTV" bên dưới):** khovan **v1.045** (tag `v1.045`, Worker `b76f3da4`, không migration), `/health` = 1.045. Kiểm bản thật: ô KTV mở danh sách 1.360 KTV hiện đủ, nằm trên cùng; gõ "sonnv.mb" chọn → khối "3 · Thùng đang chờ Kho nhận" hiện BH-001929 (4 đơn / 4 LK) để tick (chỉ xem, không tạo phiếu); `GET /ly-do-tieu-huy` trả 30 lý do, không có "Chuyển từ AppSheet". Ghi nhận: lý do tiêu huỷ gần đây trên bản thật phần lớn là mã case (SC…) — Kho đang ghi mã case vào ô lý do; nay đã có ô "Mã case / Lada" riêng.

**Việc còn dở:** phiếu tạo trước v1.044 (GN-261215-001 → -023) thiếu ảnh — Kho bổ sung qua Sửa phiếu.

## 2026-12-15 — Lý do tiêu huỷ chọn nhanh từ danh sách gần đây + sửa lỗi danh sách KTV bị cắt

**Yêu cầu nguyên văn:** "lý do tiêu hủy cho phép chọn trong danh sách gần đây thay vì mỗi lần lại phải nhập lại"; "bug hiện danh sách KTV để chọn" (ảnh: danh sách dưới ô "Tìm tên / mã KTV" chỉ lộ 1 khe có thanh cuộn).

**Đã làm:**
- `GET /api/giao-nhan/ly-do-tieu-huy`: 30 lý do khác nhau dùng gần nhất (180 ngày, mọi tài khoản), gộp trùng không phân biệt hoa thường / khoảng trắng (gộp ở JS — `lower()` SQLite không đổi chữ có dấu), bỏ nhãn chuyển dữ liệu "Chuyển từ AppSheet" (38 phiếu). `components/LyDoTieuHuy.tsx`: ô nhập + hàng "Gần đây" 8 nút bấm điền ngay (nút đang chọn tô màu), gõ thì gợi ý 30 lý do (datalist), vẫn gõ lý do mới được. Dùng ở Nhận hàng và Sửa phiếu. Dữ liệu thật lúc làm: 88 phiếu có lý do, 51 lý do khác nhau (nhiều lý do là chữ tự do: tên máy, mã case).
- Ô chọn có tìm kiếm dùng chung (`components/SearchableSelect.tsx` — KTV, Đối tác, Nhãn hàng…): nguyên nhân `.card { overflow-x: auto }` (index.css) làm chiều dọc cũng thành `auto` → danh sách `position:absolute` bị thẻ (và tấm trượt) cắt. Sửa: danh sách đưa ra `document.body` (portal, `position:fixed`) canh theo ô; dưới không đủ chỗ thì lật lên trên; bám theo khi cuộn / đổi cỡ; bấm ngoài (cả ô lẫn danh sách) thì đóng.

**Kiểm thử (local):** API: "Xác hư hỏng nặng" + "  xác hư hỏng NẶNG " gộp 1 (n = 2), "Chuyển từ AppSheet" và lý do quá 180 ngày bị loại. Nhận hàng › Tiêu huỷ: hàng "Gần đây" hiện, bấm "Máy cháy board" → ô điền đúng, nút tô màu. Ô Nhãn hàng (14 mục): danh sách hiện đủ 260px nằm trên cùng (không bị thẻ che), chọn "CUCKOO" đúng, gõ "fan" lọc ra FANDI, bấm ngoài đóng. Typecheck + build qua.

## 2026-12-15 — Kiểm v1.043 trên bản thật + sửa lỗi ảnh Nhận hàng không lưu (vai Điều vận thiếu quyền)

**Yêu cầu nguyên văn:** "Đã đăng nhập, kiểm đi" (kiểm v1.043 bằng tài khoản Admin thật); "check bug trên điện thoại, nhân viên không nhìn thấy nút scan".

**Kiểm v1.043 trên bản thật (Admin):** tra case DVBH thật SC… / TSC… / chữ thường → tìm thấy (khách, sản phẩm, tỉnh, tiến độ; 0,3–0,8 giây); mã Lada D1154680 → tìm thấy; mã không có → "không tìm thấy". Chi tiết GN-261215-015: đủ 18 ô, khối "Ảnh kiện hàng", link ↗ BH-001912 → app Bảo hành, nút Sửa phiếu (còn 47h).

**Lỗi phát hiện:** bảng `attachments` bản thật **0 dòng** — 20 phiếu Giao nhận (toàn bộ do vai Điều vận tạo) không có ảnh dù ảnh bắt buộc. Theo dõi `wrangler tail`: tải ảnh của nhân viên → **403**; Admin thử 1 ảnh → 200. Nguyên nhân: `POST /api/shipments/:id/photos` chỉ nhận quyền `shipments:photo`, vai Điều vận có `giao_nhan:nhan` nhưng thiếu quyền đó → ảnh bị từ chối, phiếu vẫn lưu (chỉ báo dòng nhỏ "có ảnh chưa tải được"). Ảnh thử của Admin đã gỡ khỏi phiếu (xoá đúng 1 dòng ảnh + 1 sự kiện; tệp `…_anh-thu-khovan.png` còn trên Drive).

**Đã sửa:** đường tải ảnh nhận thêm `giao_nhan:nhan`, `shipments:handover` (người nhận hàng / đóng gói gửi đi). Local: tài khoản vai Điều vận tải ảnh → qua kiểm quyền (dừng ở "Drive chưa kết nối" vì local không có Drive).

**Nút quét trên điện thoại:** nút "📷 Quét" (bước 1) và nút quét Mã vận chuyển chỉ hiện khi trình duyệt có `BarcodeDetector` (Chrome Android) → iPhone (Safari / Chrome iPhone), trình duyệt trong Zalo, Firefox… **ẩn nút**. Chủ hệ thống "Cho cài, làm tiếp" → đã sửa `lib/useBarcodeScanner.ts`: có bộ đọc của trình duyệt thì dùng, không có → thư viện `barcode-detector` 3.2.6 (ZXing WASM), tải gói riêng khi bấm quét lần đầu (~16 KB + WASM ~416 KB nén), tệp WASM đóng gói cùng app (không CDN); ZXing đọc mỗi ~200 ms để máy yếu đỡ giật. Nút hiện khi máy có camera. Nút "📷 Quét" bước 1 nay báo lỗi khi chưa cho quyền camera (trước im lặng). Áp cho cả 3 nút quét (bước 1, Mã vận chuyển, Mã case / Lada).
**Kiểm thử quét (local, trình duyệt KHÔNG có BarcodeDetector như iPhone, cỡ 375px):** 3 nút quét đều hiện; gói thư viện + WASM đã build đọc đúng ảnh Code 128 "BH-001912" (96 ms) và QR (13 ms), WASM tải từ chính khovan; bấm Quét khi camera bị chặn → báo "Chưa cho phép dùng camera…". **Chưa thử** camera thật trên iPhone.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành v1.044"):** khovan **v1.044** (tag `v1.044`, Worker `2448b62a`, không migration). `/health` = 1.044; WASM đọc mã trả 200 `application/wasm`; bản thật ở cỡ 375px trên trình duyệt không có BarcodeDetector: 3 nút quét hiện, gói thư viện đọc đúng mã QR mẫu.

**Việc còn dở:** 20 phiếu đã tạo thiếu ảnh → sau khi phát hành, Kho bổ sung ảnh qua Sửa phiếu (trong 48 giờ; quá hạn nhờ Admin); phát hành bản sửa; thử quét bằng camera thật trên iPhone + Android.

## 2026-12-15 — Giao nhận: mã case / Lada, sửa phiếu 48h, chọn ảnh từ thư mục, chi tiết đủ thông tin + ảnh, thêm đối tác, link hệ gốc

**Yêu cầu nguyên văn:** "mục nhập mã ID case hoặc id lada (giống bên hệ thống bên đổi trả)" (chốt "Tuỳ chọn, nhiều mã"); "ảnh cho chọn từ thư mục"; "Cho phép kho sửa lại thông tin trong vòng 48 sau khi nhập" (chốt "Người tạo phiếu + Admin", "Cả phương án, khi bên nhận chưa xác nhận"); "5. Show hình ảnh và các thông tin nhập liệu đơn hàng đầy đủ ở mục xem chi tiết đơn"; "6. Thiếu đối tác => cho phép người tạo bổ sung thêm đối tác thiếu" (chốt "Cả hai"); "7. Các đơn hàng liên kết từ các hệ thống, thêm link truy vấn đề các hệ thống đó" (chốt "Sửa cả app gốc" — khi rà thì cả 2 app gốc đã có sẵn link mở thẳng nên không phải sửa app gốc).

**Đã làm (khovan):** `components/TheMaYeuCau.tsx` + `GET /tra-ma-yc`; `PATCH /:id`, `DELETE /:id/anh/:attId`, `GET /:id/anh/:attId` (đọc ảnh Drive hộ), `GET /:id` trả `sua` (được sửa / hạn); `pages/GiaoNhan/SuaPhieu.tsx`; `components/ChonAnh.tsx`, `components/ChonDoiTac.tsx`; `POST /api/partners` mở cho `giao_nhan:nhan` + chống trùng tên không dấu; chi tiết phiếu đủ ô + khối ảnh thu nhỏ luôn hiện + phóng to; `linkHeGoc` / `MaHeGoc` (↗) ở chi tiết, Danh sách, kết quả Nhận hàng; cột "Mã case / Lada" ở Danh sách. Không migration.

**Đã làm (app Bảo hành, repo riêng):** `GET /api/partner/kho-action/tra-ma-yeu-cau` (dùng lại `lookupCaseEx` + `traLada`). Phải phát hành app Bảo hành trước hoặc cùng khovan.

**Kiểm thử (local 2 Worker, D1 tạm):** typecheck + build cả 2 repo. API: tạo phiếu 2 mã yêu cầu → `inquiry_code` "SC111, LD999"; Kho khác xem → không được sửa, PATCH → 403; người tạo sửa số thùng / ghi chú / mã / đổi phương án Kế toán → SCVP → ticket đổi sang SCVP chờ, nhật ký cũ → mới; PATCH không đổi → `doi` rỗng; sang Tiêu huỷ không lý do → chặn; gỡ ảnh khi chỉ còn ≤ 1 ảnh → chặn. Giao diện: chi tiết đủ 18 ô, link ↗ BH-000458 → `suachua…/BH-000458`; Sửa phiếu → Đối tác → "＋ Thêm đối tác mới" → thêm + chọn, lưu → nhật ký ghi tên đối tác; gõ lại tên không dấu → dùng lại, không thêm bản ghi; Nhận hàng 375px không tràn.
**Chưa thử được ở local:** tra mã thật (DVBH / Lada chỉ trả lời Worker đã phát hành — local nhận "DVBH không phản hồi", đã đúng nhánh cảnh báo vàng); xem ảnh Drive thật (local không kết nối Drive → hiện ô "mở trên Drive").

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành luôn", đúng thứ tự):** app Bảo hành **v1.237** (commit `155b479`, Worker `22dbfbec`) → khovan **v1.043** (tag `v1.043`, Worker `829729ac`, không migration). `/health` = 1.043; `GET /api/giao-nhan/tra-ma-yc` (khovan) và `/api/partner/kho-action/tra-ma-yeu-cau` (app Bảo hành) có mặt (401 khi chưa đăng nhập / thiếu khoá); tài nguyên giao diện mới trả 200.

**Việc còn dở:** chưa thử trên bản thật bằng tài khoản đăng nhập: tra 1 mã case + 1 mã Lada thật, xem ảnh Drive của 1 phiếu thật, thêm đối tác, sửa phiếu.

## 2026-12-15 — Nút quét camera cho ô "Mã vận chuyển" (màn Nhận hàng)

**Yêu cầu nguyên văn:** "mã vận chuyển thêm nút quét bằng camera"

**Đã làm:** component dùng chung `components/NutQuetMa.tsx` (dùng hook có sẵn `lib/useBarcodeScanner.ts`): nút 📷 → tấm trượt mở camera sau, đọc mã vạch code 128 / 39, EAN-13, QR → tự điền ô + báo "Đã quét: …" rồi đóng; bật / tắt đèn nếu máy hỗ trợ; "Chọn ảnh có mã" khi mã mờ; báo rõ khi chưa cấp quyền / không mở được camera. Gắn cạnh ô "Mã vận chuyển" ở Giao nhận › Nhận hàng. Trình duyệt không có BarcodeDetector (Safari iPhone, Firefox, Chrome máy tính Windows) → ẩn nút, nhập tay như cũ (giống nút "📷 Quét" ở bước 1).

**Kiểm thử:** typecheck; local (D1 tạm, giả lập BarcodeDetector vì máy Windows không có): nút hiện đúng cạnh ô, bấm khi camera bị chặn → báo "Chưa cho phép dùng camera…", console sạch. **Chưa thử** camera thật + đọc mã (cần điện thoại Android Chrome).

---

## 2026-12-15 — Tổng quan đếm đúng việc thật (thùng đang về, chờ gửi, gồm AppSheet, mốc hôm nay)

**Yêu cầu nguyên văn:** "sao mục tổng quan, số lượng đơn đều = 0 vậy?" → "Sửa cả 3 điểm".

**Nguyên nhân:** mọi thẻ Tổng quan chỉ đếm phiếu Giao nhận tạo trên khovan — chưa có phiếu nào (Kho vẫn nhận trên AppSheet / app gốc); phiếu AppSheet bị loại có chủ ý từ 07/12; thùng đang về / chờ gửi không có thẻ. Thêm lỗi sẵn có: "Nhận hôm nay" dùng `date(...)` mất phần giờ → đếm từ 07:00 sáng hôm qua.

**Đã làm:** `GET /api/giao-nhan/canh-bao` — chờ Kế toán / SCVP / > 24h gồm phiếu AppSheet từ 07/12 00:00 VN (`MOC_DUNG_THAT`), "hôm nay" từ 00:00 VN (tính ở JS), thêm `dang_ve` (BH- + TRA- pending, theo miền); Tổng quan thêm thẻ "Thùng đang về chờ nhận" (→ Nhận hàng) + "Chờ gửi" (→ Gửi đi); thẻ "Nhận hôm nay" / "Chờ xác nhận > 24h" mở danh sách lọc sẵn (`loc=hom_nay`, `loc=cho_qua_24h`); bộ lọc nhanh Chờ Kế toán / SCVP cùng điều kiện với số đếm.

**Kiểm thử:** typecheck; số kỳ vọng tính trên dữ liệu thật trước phát hành: thùng đang về 141 (BH 108, trả hàng 33), nhận hôm nay 4 (công thức cũ ra 17), chờ Kế toán 3, chờ SCVP 19, > 24h 14.

**Lên bản thật 15/12/2026:** khovan v1.041 (tag `v1.041`, Worker 80b8efbc). Tổng quan trên bản thật (admin, cả 2 miền): Thùng đang về 141 (BH 108 · Trả hàng 33), Chờ gửi 18 (quá 8h: 18), Nhận hôm nay 4, Chờ Kế toán 3, Chờ SCVP 19, > 24h 15 (thêm 1 phiếu vừa quá 24h). Bấm thẻ: Chờ SCVP mở 19 / 19 dòng, > 24h mở 15 / 15 dòng — khớp số.

---

## 2026-12-15 — Đồng bộ AppSheet lần cuối (không đổi code)

**Yêu cầu nguyên văn:** "đồng bộ data mới nhất về" (hẹn 14/12: "mai sẽ đồng bộ nốt").

**Đã làm:** tải tab "Data" Sheet công khai (5.286 phiếu, tới 15/12/2026 08:16 giờ VN); đối chiếu D1 thật: 12 phiếu mới (từ 14/12 08:41), 1 phiếu cũ AppSheet đã xác nhận mà khovan còn chờ, không phiếu nào mất khỏi Sheet. Chạy `import-appsheet.mjs --remote --map <bảng người thao tác ngoài repo>`.

**Kiểm thử:** đối chiếu lại Sheet ↔ D1 thật: 5.286 = 5.286, 0 lệch trạng thái xác nhận, 0 phiếu AppSheet thiếu khu vực (12 phiếu mới: MB 3, MN 9). File CSV / SQL tạm (có email) đã xoá.

**Việc còn dở:** dừng nhập trên AppSheet (Kho chuyển hẳn sang Giao nhận trên khovan) — nếu AppSheet còn được dùng thì chạy lại đúng lệnh trên.

---

## 2026-12-15 — v1.040: Hướng dẫn sử dụng — thêm Thiếu hàng, KTV báo nhận thiếu, Thông báo đẩy

**Yêu cầu nguyên văn:** "Làm hướng dẫn".

**Đã làm (`frontend/public/huong-dan/index.html` + 8 ảnh mới ~420 KB):** Dùng chung "5. Thông báo đẩy" (bật / gửi thử / tắt, ai nhận gì, báo lỗi bị chặn / iPhone); Kho "K7. Thiếu hàng" (TLK / THB: danh sách, chi tiết, tiếp nhận…, báo lỗi tài khoản chưa là Kho bên app Đặt LK) + "K8. KTV báo nhận thiếu" (xác nhận thiếu / từ chối); Quản trị "A2b. Đối chiếu thiếu hàng"; luồng Kho thêm bước 7–8; 2 dòng Hỏi đáp; ghi phiên bản v1.039 · 15/12/2026. Mỗi phần theo 5W1H + bước đánh số + ảnh có số khớp chú thích.

**Ảnh:** chụp bằng Playwright từ app chạy local, **dữ liệu mẫu bịa** (Playwright chặn `/api/thieu-hang/**`, `/api/push/**` và trả JSON mẫu — KTV "Nguyễn Văn An", mã LK-MAU-…) vì D1 local app Đặt LK chứa tên người thật; không lộ dữ liệu thật. Script ngoài repo (`_tmp_ui/chup_th.py`).

**Kiểm thử:** trang tải đủ 50 ảnh, không ảnh hỏng; không tràn ngang ở máy tính và 390px.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành luôn"):** khovan **v1.040** (tag `v1.040`, Worker `777c30f3`, không migration); `/health` = 1.040; `/huong-dan/` có đủ 4 phần mới, ảnh mới trả 200.

**Việc còn dở:** ảnh "A2 Kết nối hệ thống" cũ vẫn là bố cục trước v1.034 (nút trong thẻ).

## 2026-12-15 — v1.039: NTH — Kho xử lý "KTV báo nhận thiếu" trên khovan (app Đặt LK v1.622)

**Yêu cầu nguyên văn:** "Làm NTH trước".

**Đã làm (khovan):** `lib/thieuHang.ts` nhãn trạng thái NTH, kéo đối chiếu + báo phiếu mới gồm NTH ("Cho kho kiem tra"); `routes/thieu-hang.ts` danh sách / số `th_nth` / chi tiết (kèm dòng, ảnh, phương án) / thao tác NTH (`hanh_dong`, `phuong_an`, `dong[]` → app Đặt LK L5); thông báo "KTV báo nhận thiếu"; frontend: menu "KTV báo nhận thiếu", lọc `?loc=nth`, `ChiTietNthView` (luồng 4 mốc, bảng dòng thiếu, ảnh KTV, tấm Xác nhận thiếu sửa SL + phương án, tấm Từ chối).

**Đã làm (app Đặt LK, repo riêng):** trigger NTH (migration 0143), bản tin NTH, tách `khoXuLyNhanThieu` (logic không đổi — diff 10 dòng), L1 / L2 trả NTH, L5 `POST /nhan-thieu/:id/kho`.

**Kiểm thử (local 2 Worker, không binding remote; D1 local app Đặt LK sao lưu trước, khôi phục sau):** 2 phiếu NTH thử vào khovan qua hàng đợi (số menu 2); Xác nhận thiếu không chọn phương án → chặn; sửa SL dòng 1 về 0 + Gửi bù → app Đặt LK: "Cho ke toan", gui_bu, SL xác nhận 0 / 0, PXK "KTV da nhan", người xử lý = tài khoản Kho; Từ chối thiếu ghi chú → chặn, có ghi chú → "Kho tu choi", PXK giữ "Dang gui KTV" + hạn tự xác nhận +10 ngày; điện thoại 375px không tràn. Typecheck + build qua.

**Lên bản thật 15/12/2026 (chủ hệ thống "Phát hành luôn", đúng thứ tự):** khovan **v1.039** (tag `v1.039`, Worker `0a7da6ae`, không migration, `/health` = 1.039) → app Đặt LK **v1.622** (commit `3c0368d`, migration `0143_khovan_outbox_nth` đã áp — 8 trigger hàng đợi có mặt, Worker `1add921a`). Lúc phát hành app Đặt LK có 0 phiếu NTH chờ Kho → khovan chưa có NTH (khớp); chưa có thao tác NTH thật qua khovan.

**Việc còn dở:** lần đầu có KTV báo nhận thiếu: kiểm phiếu sang khovan + Kho xác nhận / từ chối trên khovan khớp app Đặt LK; hướng dẫn sử dụng phần Thiếu hàng / Thông báo.

## 2026-12-15 — v1.038: đổi khoá VAPID khovan — đưa bản gốc vào kho khoá etx87-khoa

**Yêu cầu:** cảnh báo "Mây — kiểm khoá bí mật nhánh ETX87 · 2026-12-15": khovan `VAPID_SERVER_PRIVATE_KEY` có trên Cloudflare nhưng CHƯA có bản gốc trong etx87-khoa ("đưa khoá vào etx87-khoa … lệnh dat-khoa, không cài tay lên Cloudflare") → chủ hệ thống "ok".

**Nguyên nhân:** lúc phát hành v1.035 khoá bí mật được nạp thẳng `wrangler secret put` (không qua `dat-khoa`) → không có bản gốc; Cloudflare không cho đọc lại → không đưa khoá cũ vào kho được.

**Đã làm:** sinh cặp khoá VAPID mới; khoá bí mật đi thẳng qua đường ống vào `dat-khoa khovan VAPID_SERVER_PRIVATE_KEY` (ghi bản gốc etx87-khoa phiên bản 1 rồi đặt Cloudflare; không in / không lưu tệp); khoá công khai mới vào `wrangler.toml`. Trước khi đổi đã kiểm: production 0 thiết bị đăng ký thông báo → không ai bị ảnh hưởng. Ghi quy tắc "luôn dùng dat-khoa" vào TONG_HOP_LOGIC mục thông báo đẩy.

**Lên bản thật 15/12/2026:** khovan **v1.038** (tag `v1.038`, Worker `df902deb`), không migration; `/health` = 1.038; kho khoá etx87-khoa nay có đủ 5 khoá khovan (thêm `khovan__VAPID_SERVER_PRIVATE_KEY`).

## 2026-12-14 — v1.037: Đợt 3 kế hoạch Thông báo + Thiếu hàng — màn Thiếu hàng + kéo đối chiếu + thông báo thiếu hàng mới

**Yêu cầu nguyên văn:** "tiếp tục" (sau khi Đợt 2 lên bản thật).

**Đã làm:** migration `0007_quyen_thieu_hang` (thêm quyền vào mảng hiện có); `lib/thieuHang.ts` (lưu bản tin dùng chung đẩy + kéo, kéo đối chiếu, báo phiếu mới — chỉ phiếu tạo trong 24 giờ, tránh báo dồn phiếu cũ do cron EO bên app LK kích trigger); `routes/thieu-hang.ts` (danh sách, số đếm, chi tiết hỏi thẳng app LK, thao tác bước Kho, kéo / xem kết quả kéo); cron 30 phút; `thongBao.ts` thêm "Thiếu hàng mới" (Kho cùng miền) + "kênh đẩy bỏ sót" (Quản trị viên); frontend: menu Thiếu hàng (5 mục, số đếm, số trên icon cột 1 + nút lưới điện thoại), `pages/ThieuHang/DanhSach.tsx` (BangDemo, lọc mặc định miền), `ChiTiet.tsx` (luồng ngang 4–5 mốc + "▾ Xem chi tiết" nhật ký, thanh việc theo bước, tấm nhập giải trình / ngày / mã tương đương / lý do), 2 thẻ Tổng quan, dòng "Đối chiếu thiếu hàng" ở Kết nối hệ thống.

**Kiểm thử (local khovan ↔ app Đặt LK local, cấu hình tạm không có binding remote):** mở màn kéo lần đầu 23 phiếu (không tính bỏ sót); menu + thanh việc cùng phạm vi miền (sửa lệch "23" vs "1" phát hiện lúc thử); chi tiết TLK hiện EO báo đã về, luồng mốc; Tiếp nhận để trống giải trình → chặn; tài khoản chưa duyệt bên app LK → báo rõ; Tiếp nhận → "Kho đã tiếp nhận", luồng sang Chờ hàng; Hàng đã về → app LK tự duyệt đơn gốc, ticket "Đã kết thúc", 5 mốc xong, số menu về 0; điện thoại 375px thẻ không tràn ngang; bản sao lệch → Admin "Đối chiếu ngay" sửa 1, bỏ sót 1; Kho bấm kéo → 403, Kế toán xem → 403. Typecheck + build qua. Dữ liệu thử khovan local đã xoá. **Lưu ý:** D1 local app Đặt LK còn thay đổi do thử thật luồng (TLK-000012 đóng, đơn DDH-000119 tự duyệt vào phiếu, thêm tài khoản `kho.test@local.test` cờ Kho đã duyệt) — không khôi phục được tự động (chuỗi tự duyệt tạo dữ liệu phiếu).

**Lên bản thật 14/12/2026 (chủ hệ thống "Phát hành luôn"):** khovan **v1.037** (tag `v1.037`, Worker `3758a645`), migration `0007_quyen_thieu_hang` đã áp (Kho 2 quyền, Điều vận + Xem báo cáo 1 quyền); `/health` = 1.037. Đã đối chiếu (chỉ đọc): 3 / 3 tài khoản Kho đang hoạt động trên khovan đều có tài khoản Kho đã duyệt bên app Đặt LK → thao tác được ngay.

**Xác nhận trên bản thật (chỉ đọc, 15/12 07:31 giờ VN):** kênh đẩy app Đặt LK → khovan đã chạy thật (1 TLK mới vào bằng đường đẩy trước lượt kéo đầu); cron kéo đối chiếu chạy đều mỗi 30 phút — lượt 07:30 xét 200, sửa 0, bỏ sót 0, không lỗi; khovan có 150 TLK + 50 THB đang mở (10 chờ Kho) = khớp đúng số đang mở bên app Đặt LK (150 + 50); hàng đợi `khovan_outbox` app Đặt LK rỗng.

**Việc còn dở:** hướng dẫn sử dụng (`/huong-dan/`) chưa có phần Thiếu hàng; NTH qua khovan; Kho dùng thật nút trên màn Thiếu hàng (chưa có thao tác thật nào qua khovan).

## 2026-12-14 — v1.036: Đợt 2 kế hoạch Thông báo + Thiếu hàng — khovan nhận thiếu hàng + app Đặt LK đẩy / báo trạng thái (app Đặt LK v1.621)

**Yêu cầu nguyên văn:** "tiếp tục" → chốt 3 câu hỏi: "Gộp phần nhận của khovan (Khuyến nghị)", "1 hàm chung đọc trạng thái (Khuyến nghị)", "TLK + THB trước, NTH sau (Khuyến nghị)".

**Đã làm (khovan):** migration `0006_thieu_hang`; `routes/thieu-hang-in.ts` — `POST /api/v1/thieu-hang` (chỉ hệ `linh_kien_app`, ≤ 200 bản tin / lần, UPSERT theo `doc_luc`); rà soát đêm: TRA- "Cho TN duyet tong" = đã nhận, "Tu choi" dùng cờ `qua_kho` (chưa qua Kho → huỷ; app cũ không gửi cờ → giữ cách cũ).

**Đã làm (app Đặt LK, repo riêng — chi tiết ở nhật ký repo đó):** trigger + hàng đợi `khovan_outbox` (migration 0142), `lib/khovanOutbox.ts` báo trạng thái phiếu xuất / TRA- kèm bước (E5, E7) và đẩy TLK / THB (L0); API L1–L4 cho Kho; bỏ 4 lệnh báo rời cũ.

**Kiểm thử (local 2 Worker nối nhau, cấu hình tạm của app Đặt LK không có binding remote — không chạm production):** Kho tiếp nhận TLK qua API → khovan có bản sao đúng trạng thái / miền / ngày dự kiến; THB tiếp nhận → miền MN; phiếu xuất "KTV da nhan" → khovan handed_over + bước + mã vận đơn; TRA- từ chối trước kho → huỷ, sau QC → qc_rejected; bản tin cũ bị bỏ qua; chặn bước không phải của Kho / người không có tài khoản / thiếu lý do. Typecheck 2 bên qua. Dữ liệu thử local 2 bên đã xoá / khôi phục.

**Lên bản thật 14/12/2026 (chủ hệ thống "Phát hành luôn", đúng thứ tự):** khovan **v1.036** (tag `v1.036`, Worker `3a678600`, migration `0006_thieu_hang` đã áp; `POST /api/v1/thieu-hang` không khoá trả 401) → app Đặt LK **v1.621** (commit `ee1aa01`, Worker `32c5db58`, migration `0142_khovan_outbox` đã áp — 6 trigger có mặt, hàng đợi rỗng). Lúc phát hành (tối) chưa có thay đổi nào nên khovan chưa nhận bản tin — **chưa xác nhận chạy thật**.

**Việc còn dở:** sáng 15/12 kiểm `thieu_hang` khovan có bản tin + `khovan_outbox` app Đặt LK không ứ đọng + log `[khovanOutbox]`; Đợt 3 (màn Thiếu hàng + kéo đối chiếu 30 phút + thông báo thiếu hàng mới); NTH qua khovan.

## 2026-12-14 — v1.035: Đợt 1 kế hoạch Thông báo + Thiếu hàng — thông báo đẩy theo vai trò + sửa 5 lỗi đối chiếu

**Yêu cầu nguyên văn:** "tiếp tục công việc còn dở" → "Duyệt, làm Đợt 1" (kế hoạch `KE_HOACH_THONG_BAO_THIEU_HANG.md`, mục C đợt 1: A Web Push + sửa E1, E2, E3, E4, E6).

**Đã làm — thông báo đẩy (A):** migration `0005_thong_bao_day` (bảng `push_subscriptions`, cột `handover_tickets.doi_chieu_luc`); `lib/webPush.ts` (gói `@block65/webcrypto-web-push`, xoá thiết bị 404/410, ghi log lỗi khác); `lib/thongBao.ts` (chọn người theo tên vai trò + miền, chạy nền); `routes/push.ts` (khoá công khai, của tôi, đăng ký, huỷ, gửi thử); điểm báo ở `inbound.ts` (đơn mới), `giao-nhan.ts` (chờ Kế toán / SCVP, từ chối), `giaoNhan.ts` (lỗi tự đẩy, chưa đẩy được lần 3, Admin BH từ chối), `department-api.ts` (phòng ban từ chối), `heGoc.ts` (kết nối chuyển sang lỗi → Quản trị viên); `sw.js` thêm `push` / `notificationclick`; hook `usePushNotifications` (tự kiểm khoá) + `ThongBaoDay.tsx` (khối trong tấm Tài khoản + tấm nhắc 1 lần); Nhận hàng nhận `?ma=` (điền sẵn + tra luôn). `wrangler.toml`: `VAPID_SUBJECT`, `VAPID_SERVER_PUBLIC_KEY` để trống — điền khi phát hành cùng secret `VAPID_SERVER_PRIVATE_KEY`; local dùng cặp khoá riêng trong `.dev.vars`.

**Đã làm — sửa lỗi (E):** E1 đối chiếu Admin BH so cả `da_huy`; E2 thêm `Cho TN duyet tong` vào "đã nhận trước" (KHÔNG thêm `Tu choi` — trạng thái này có cả trước bước Kho, khác kế hoạch); E3 đối chiếu theo cả phiếu nhiều thùng + xoay vòng 50 ticket theo `doi_chieu_luc` + hỏi theo lô 50 mã; E4 phiếu mất người nhận → lỗi nghiệp vụ `KHONG_CON_NGUOI_NHAN` thay vì chặn hàng đợi; E6 `lib/moLai.ts` — chỉ tính bước sau lần đơn được mở lại gần nhất (danh sách / chi tiết Gửi đi, chống ghi trùng bước ở `trangThaiHeGoc.ts`, rà soát đêm).

**Kiểm thử (local):** API push — khoá công khai, đăng ký / huỷ (chỉ của mình), chưa đăng nhập bị chặn; gửi thật tới dịch vụ push Google bằng endpoint giả → Google trả 404/410 → tự xoá đăng ký (mã hoá + chữ ký VAPID chạy đúng). Chọn người nhận end-to-end (hệ ngoài thử + đăng ký giả): PMH miền Nam → Kho miền Bắc / Admin / Kế toán không nhận, Điều vận không đặt miền nhận; đơn trùng không báo; TRA- miền Bắc → Kho nhận; kết nối chuyển lỗi → Admin nhận, lỗi lần 2 không báo lặp. E6: kết thúc → mở lại = Chờ gửi → gửi lại = Đã gửi (trước đây nhầm "Đã kết thúc") → KTV nhận lần 2 ghi được bước mới; chi tiết hiện đúng. Giao diện: trình duyệt tích hợp chặn quyền thông báo → tấm Tài khoản hiện hướng dẫn mở quyền, không nhắc; giả lập quyền "chưa hỏi" → có nút Bật, từ chối quyền → báo lỗi rõ. Nhận hàng `?ma=` điền sẵn + tra. Typecheck backend + frontend, build qua. Dữ liệu thử local đã xoá. **Chưa thử:** nhận thông báo thật trên điện thoại / Chrome (cần khoá production + người dùng bật); E1 / E3 / E4 chỉ rà code + typecheck (cần app Bảo hành thật).

**Lên bản thật 14/12/2026:** chủ hệ thống "Phát hành luôn" → tạo cặp khoá VAPID riêng production (khoá bí mật nạp thẳng secret `VAPID_SERVER_PRIVATE_KEY` qua đường ống, không in / không lưu file; khoá công khai commit vào `wrangler.toml`) → `npm run release` → khovan **v1.035** (tag `v1.035`, Worker `ca0451ac`), migration `0005_thong_bao_day` đã áp D1 thật (bảng `push_subscriptions` rỗng, cột `doi_chieu_luc` có; 10.930 đơn giữ nguyên). `/health` = 1.035, `/api/push/*` có mặt (không đăng nhập trả 401), `sw.js` mới có xử lý thông báo.

**Việc còn dở:** người dùng bật thông báo trên máy mình (tấm Tài khoản) và bấm "Gửi thử" — chưa thử nhận thật trên điện thoại / Chrome; theo dõi log `[push]` vài ngày đầu; Đợt 2 (app Đặt LK) + Đợt 3 (màn Thiếu hàng).

## 2026-12-14 — v1.034: Kết nối hệ thống — nút thao tác xuống thanh việc đáy

**Yêu cầu nguyên văn:** "tiếp tục công việc còn dở" → chọn "Làm việc 3" (việc còn dở v1.031: "Kết nối hệ thống giữ nút trong từng thẻ hệ thống").

**Đã làm (`pages/Settings/ExternalSystems.tsx`):** bỏ nút trong từng thẻ và nút "Rà soát ngay" trong thẻ rà soát; bấm thẻ (hoặc Enter / Space) để chọn hệ — mặc định thẻ đang lỗi đầu tiên, không có thì thẻ đầu; thẻ chọn có viền màu thương hiệu + nhãn "Đang chọn". Thanh việc đáy: bước = tên hệ đang chọn, mô tả theo tình trạng (tốt / lỗi / tắt), chính "Kiểm tra kết nối", phụ Sửa / dán khoá · Tắt (hỏi xác nhận — mới) / Bật · Rà soát ngay · + Thêm hệ thống; chưa có hệ nào thì nút chính là "+ Thêm hệ thống". Đang kiểm tra hiện ghi chú trong thẻ. Form thêm hệ xoá trắng sau khi thêm; lời nhắc sau khi thêm chỉ đúng chỗ nút mới.

**Kiểm thử (local, tài khoản test admin, 2 hệ thử tạo bằng chính nút "+ Thêm hệ thống", đã xoá sau khi thử):** trạng thái trống; thêm hệ qua thanh việc và qua ⋯; bấm thẻ đổi hệ đang chọn → thanh việc đổi theo; Kiểm tra kết nối hiện kết quả lỗi trong thẻ; Tắt → hộp xác nhận, bấm Huỷ thì không tắt; điện thoại 375px: nút chính + ⋯ mở tấm trượt đủ 4 thao tác. Typecheck + build frontend qua.

**Lên bản thật 14/12/2026:** chủ hệ thống "Phát hành luôn" → `npm run release` → khovan **v1.034** (tag `v1.034`), không migration; `/health` = 1.034, production phục vụ đúng file build. Chưa bấm thử bằng tài khoản admin thật trên production.

## 2026-12-14 — v1.033: Tìm nhanh toàn hệ thống ở ô tìm thanh trên

**Yêu cầu nguyên văn:** "sao đơn này bên linh kiện app đã ấn gửi ktv rồi mà bên kho vận vẫn không có thông tin? "PMH-004305"" → "tìm ở nút tìm kiếm tổng không ra" → duyệt kế hoạch: "Duyệt, làm đi".

**Tra cứu (production, chỉ đọc, được cho phép):** PMH-004305 CÓ trên khovan — app Đặt LK chốt 09:43 (lúc còn tạm dừng đẩy), rà soát 09:54 tạo bổ sung "Chờ gửi", 16:14 Kho bấm "Gửi KTV" trên app Đặt LK → báo về "Đã gửi". Không lỡ dữ liệu. Lỗi thật: ô tìm thanh trên chỉ lọc bảng của màn đang mở (đứng ở Tổng quan / Giao nhận thì không ra phiếu Gửi đi).

**Đã làm:** `GET /api/tim-nhanh?q=` (`routes/tim-nhanh.ts`, ≥ 3 ký tự, tối đa 20, khớp đúng mã lên đầu) tìm trên toàn bộ đơn theo mã phiếu, PXK, mã vận đơn, mã AppSheet, mã gốc liên kết (BH- / TR- / TRA-…), người gửi / nhận; chia nhóm Gửi đi / Giao nhận / Đơn hàng theo đúng điều kiện + trạng thái của từng màn (dùng lại `LA_GUI_DI`, `TRANG_THAI_GUI`, `TRANG_THAI_TONG`), chỉ trả nhóm tài khoản có quyền xem. Frontend `components/TimNhanh.tsx` (theo mẫu bộ khung 3T) xổ danh sách dưới ô tìm; ↑ ↓ chọn, Enter / bấm mở chi tiết, Esc đóng; ô tìm vẫn lọc bảng màn hiện tại.

**Kiểm thử (local, tài khoản test):** API — tìm không phân biệt hoa thường, theo mã gốc BH- ra phiếu Giao nhận kèm trạng thái, khớp đúng mã lên đầu, ký tự `%` `_` không lọt, < 3 ký tự trả rỗng, chưa đăng nhập bị chặn. Giao diện — máy tính: ở Tổng quan gõ "2612000" ra nhóm Gửi đi, ↓ + Enter mở đúng chi tiết Gửi đi; điện thoại 375px: gõ "BH-2612" ra nhóm Giao nhận, chạm mở đúng chi tiết; console sạch. Typecheck backend + frontend qua.

**Lên bản thật 14/12/2026:** chủ hệ thống "Phát hành luôn" → `npm run release` → khovan **v1.033** (tag `v1.033`, Worker `66bd0d3a`), không migration; `/health` = 1.033, `GET /api/tim-nhanh` có mặt (không đăng nhập trả 401). Chưa bấm thử bằng tài khoản thật trên production.

## 2026-12-14 — v1.032: nút mở Hướng dẫn sử dụng trong app + phát hành tài liệu

**Yêu cầu nguyên văn:** "Thêm nút trong app rồi phát hành"

**Đã làm:** nút **Hướng dẫn** (icon ?) ở cuối cột icon máy tính (trên avatar), nút **Hướng dẫn sử dụng** trong tấm Tài khoản (máy tính + điện thoại) và dưới thẻ Đăng nhập. Mở tab mới `/huong-dan/` và nhảy thẳng tới phần của vai trò đang đăng nhập (kho / điều vận → #kho, kế toán → #ketoan, SCVP → #scvp, admin → #admin, xem báo cáo → #baocao); màn Đăng nhập mở đầu trang.

**Kiểm thử:** Playwright local: Kế toán bấm nút cột icon → tab mới `/huong-dan/#ketoan`; Kho điện thoại mở tấm Tài khoản thấy nút (`#kho`); Đăng nhập có nút; console sạch; `tsc -b` + build qua.

**Lên bản thật 14/12/2026 15:13 (giờ VN):** `npm run release` → khovan **v1.032** (tag `v1.032`, commit `77341ac`, Worker version `cf915c27`), không có migration; đã xác minh production phục vụ đúng file build; `/health` = 1.032; `/huong-dan/` + ảnh trả 200; bundle có link `/huong-dan/`. Gồm cả tài liệu hướng dẫn (`b1c3a40`).

---

## 2026-12-14 — tài liệu hướng dẫn sử dụng HTML theo vai trò (chưa phát hành, nằm trên v1.031)

**Yêu cầu nguyên văn:** "làm tài liệu hướng dẫn chi tiết html có hình ảnh từng bước cho từng vai trò trên hệ thống theo luồng thao tác"

**Đã làm:** `frontend/public/huong-dan/index.html` (phục vụ tại `/huong-dan/` sau khi phát hành) + 40 ảnh `huong-dan/img/*.jpg` (~2,4 MB). Phong cách Apple (thẻ trắng, viên thuốc, luồng ngang). Bố cục: chọn vai trò → luồng tổng (hàng về / hàng đi) → Dùng chung (đăng nhập + chờ duyệt, khung 3 cột, bảng Excel lọc / sắp / tìm / ⧉, điện thoại) → Kho / Điều vận (K1 Tổng quan, K2 Nhận hàng 5 khối, K3 lỗi / chưa đẩy được, K4 gắn mã thùng, K5 Gửi đi, K6 Đơn hàng + ticket) → Kế toán → KTV SCVP → Quản trị (người dùng, kết nối, danh mục, Drive) → Báo cáo → Hỏi đáp. Mỗi tính năng có khối 5W1H + bước đánh số; ảnh có khung cam + số khớp chú thích; bấm ảnh mở cỡ lớn.

**Ảnh:** chụp bằng Playwright từ app chạy local (bản v1.031), đăng nhập từng vai trò test, **dữ liệu GIẢ** trên D1 local (không lộ dữ liệu thật — repo có thể công khai); cỡ 1440×860 và điện thoại 390×844.

**Kiểm thử:** 42 ảnh tải đủ, không ảnh hỏng; không tràn ngang ở 1280 và 390.

**Việc còn dở:** (đã làm ở v1.032: nút mở hướng dẫn + phát hành).

---

## 2026-12-14 — v1.031: rà soát + hoàn thiện giao diện mọi màn (web + điện thoại)

**Yêu cầu nguyên văn (giao từ phiên điều phối):** "Rà soát lại từng màn hình của app "Quản lý hàng về Kho" (khovan) và hoàn thiện giao diện cho cả bản web (laptop/desktop) và bản điện thoại." → chủ hệ thống duyệt kế hoạch: "Duyệt, làm cả 3 đợt".

**Rà soát (1440×900 + 375×812, 18 màn):** thanh trên tràn ngang khi có nhóm nút kỳ + công cụ bảng (Giao nhận 1440 tràn 47px, 1024 tràn 340px — thiếu khối CSS 08/12 của kit); không có nút sao chép mã; Đăng nhập / Đang chờ duyệt kiểu `.login-box` cũ; Đơn hàng (DS + chi tiết), Báo cáo, Phòng ban, Đối tác, Người gửi, Nhãn hàng, Google Drive còn bố cục cũ (tiêu đề lặp, nút trong trang, bảng không lọc / sắp, điện thoại vỡ cột); Người dùng trên điện thoại không đổi được vai trò; code chết (Layout, BottomTabBar, QuickReceiveFab, màn `/shipments/receive`).

**Đã làm:**
- Đợt 1: `gd/bo-sung.css` thêm khối thanh trên 08/12 của kit + `.top{min-width:0}` (ô công cụ bảng co + cuộn trong, không đẩy trang tràn); `components/MaCopy.tsx` (⧉ chép mã, ✓ 1,2 giây, chặn mở dòng) gắn ở Giao nhận, Gửi đi, Đơn hàng (bảng, thẻ, chi tiết, cạnh tiêu đề thanh trên), Phòng ban, khoá API mới; `components/KhungDon.tsx` + Đăng nhập / Đang chờ duyệt kiểu Apple (logo, luồng 3 mốc, Kiểm tra lại / Đăng xuất).
- Đợt 2: Đơn hàng DS → bảng Excel (1.000 đơn mới nhất, Enter ô tìm = tìm máy chủ, `?status=` mở sẵn lọc; backend `GET /api/shipments` trần `limit` 200 → 1.000); Chi tiết đơn → luồng ngang + "▾ Xem chi tiết", thẻ Thông tin / Người nhận & bàn giao, thanh việc (nút chính theo luồng, thao tác phụ ⋯), tấm trượt mã vận đơn / kết thúc / tạo ticket (logic + API giữ nguyên); Báo cáo → chọn tháng trên thanh trên (điện thoại: viên thuốc), thẻ số gọn bấm sang Đơn hàng, biểu đồ thanh có số, 4 bảng Excel, sửa làm tròn "4 giờ 60 phút"; Đối tác / Người gửi / Nhãn hàng → `Settings/DanhMuc.tsx` dùng chung (bấm dòng = tấm thao tác, tick = hàng loạt, "+ Thêm" ở thanh việc); Phòng ban → bảng + tấm thêm / cấp lại khoá (khoá hiện 1 lần trong tấm có ⧉, bỏ `alert`); Google Drive → thẻ trạng thái + thanh việc; Người dùng → bấm dòng mở tấm đổi Vai trò / Miền + Vô hiệu hoá (cả điện thoại), thanh việc "Xem n chờ duyệt".
- Đợt 3: gỡ `pages/Shipments/Receive.tsx`, `components/Layout.tsx`, `BottomTabBar.tsx`, `QuickReceiveFab.tsx` (route `/shipments/receive` chuyển hướng `/giao-nhan/nhan-hang`; hook quét mã → `lib/useBarcodeScanner.ts`); gỡ ~65 khối CSS chết trong `index.css`.

**Kiểm thử (local, dữ liệu GIẢ — D1 local đã bị xoá trước đó, dựng lại bằng migrations + 72 đơn giả, không lấy dữ liệu thật):** `tsc -b` frontend + `tsc --noEmit` backend qua, `vite build` qua; chụp lại 19 màn × 2 cỡ: không màn nào tràn ngang, console sạch; kịch bản bấm (Playwright, 1440 + 375): bấm dòng Đối tác mở tấm (Đóng / Xoá / Tắt), tick → thanh việc "Tắt (1)", ⧉ chép đúng mã và không mở dòng, Gửi hàng mở tấm mã vận đơn, thanh việc sát đáy sau khi cuộn hết (900/900, 812/812), Chờ duyệt bấm Kiểm tra lại không lỗi.

**Sự cố:** commit `b692e24` (docs v1.030 của phiên khác) đã gom luôn 4 file đang `git rm` dở của phiên này → HEAD giữa 2 commit không build được (NhanHang import hook từ Receive) — commit này sửa lại (tách `lib/useBarcodeScanner.ts`).

**Lên bản thật 14/12/2026 14:39 (giờ VN):** chủ hệ thống "Phát hành" → `npm run release` → khovan **v1.031** (tag `v1.031`, commit `859e5da`, Worker version `cb888064`), không có migration mới, đã xác minh production phục vụ đúng file build, `/health` = 1.031. Bản này gồm cả `5bf7706` (gom lệnh ghi rà soát đêm theo lô) và `0186ed5` (khu vực nhận mã có MB/MN) của phiên khác.

**Việc còn dở:** Kết nối hệ thống giữ nút trong từng thẻ hệ thống; chưa thử trên iPhone thật (Safari).

---

## 2026-12-14 — v1.030: bật lại app Đặt LK + khu vực MB / MN + PXK / mã sự cố đơn trả + tên nguồn gọn + nút cài app

**Yêu cầu nguyên văn:** "1. Bật lại đẩy app Đặt LK sang khovan 2. Cập nhật các tài liệu 3. Các dữ liệu mặc định filter theo khu vực được setup của tài khoản đó. các data về có thêm khu vực MB, MN" + "4. Các đơn trả thì ưu tiên lấy theo PXK và mã sự cố SCxxxx Tscxxxxx" + "rút gọn tên nguồn gửi. Ds khu vực theo người thao tác: (13 email → MB / MN, không ghi vào repo)" + "thêm nút cài đặt vào điện thoại". Chốt: "Rà soát đêm cả app LK"; ý 4 = "Cả hai" (khu vực + hiện / tìm theo PXK, mã sự cố) → "Duyệt, làm theo". (Bỏ qua câu hỏi phạm vi màn lọc → áp cả Giao nhận, Gửi đi, số đếm / Tổng quan, Đơn hàng cũ.)

**Đã làm (khovan):** `lib/mien.ts` (chuẩn hoá miền; đơn trả: PXK → mã sự cố → khu vực KTV, hỏi app Bảo hành theo mã sự cố); `POST /orders` + `/status` nhận khu vực / PXK / mã sự cố (chỉ điền ô trống); rà soát đêm 4 nhóm (BH-, TR-, phiếu xuất, TRA-) cho 2 hệ + bổ sung thông tin; migration `0004` tên gọn "App Bảo hành" / "App Đặt LK"; số đếm Gửi đi / Giao nhận theo miền tài khoản (+ đơn chưa rõ khu vực); bảng dùng chung có `locMacDinh`; cột Khu vực / PXK / Mã sự cố; Nhận hàng khớp TRA- theo PXK / mã sự cố; Đơn hàng cũ lọc Khu vực; nút cài app (bắt sự kiện cài đặt ngay lúc nạp trang — trước đây nút không bao giờ hiện trong khung mới); thẻ rà soát riêng ở Kết nối hệ thống; `scripts/bu-khu-vuc.mjs` (bù đơn cũ, chạy 1 lần), `import-appsheet.mjs --map`.

**Đã làm (2 hệ gốc, repo riêng):** app Bảo hành v1.236 — gửi kèm khu vực / PXK / mã sự cố khi đẩy + báo trạng thái, API `GET /ra-soat/mien-case`, API rà soát trả thêm khu vực / PXK / mã sự cố. App Đặt LK v1.620 — `KHOVAN_TAM_DUNG="0"`, đẩy TRA- kèm PXK / mã sự cố / khu vực, API `GET /ra-soat/trang-thai`, `GET /ra-soat/dang-mo`, tra cứu TRA- theo PXK / mã sự cố.

**Kiểm thử (local 3 Worker nối nhau, cấu hình tạm không trỏ production):** API mới 2 hệ trả đúng; rà soát: phiếu xuất KTV đã nhận / Hàng trừ kho → Đã kết thúc, TRA- TN đã duyệt → Đã nhận, tạo bổ sung phiếu đang mở; khu vực TRA- theo mã sự cố (MB) thắng khu vực KTV, theo PXK (MN); đẩy PXK kho "bac" → MB; Gửi đi mở sẵn lọc "Khu vực: MB +1" (3/6 dòng); nút cài app trên khổ điện thoại + tấm hướng dẫn (sửa chữ đậm bị trắng); Kết nối hệ thống hiện tên gọn; console sạch. Chạy khô `bu-khu-vuc.mjs` trên dữ liệu thật: điền được khu vực 9.233 / 10.798 đơn, PXK 906, mã sự cố 1.431, còn 1.565 chưa rõ.

**Sự cố khi dọn môi trường thử:** thư mục D1 local của khovan đang bị dev server của phiên khác giữ → lệnh khôi phục bản chụp dừng giữa chừng, bản chụp đã bị xoá → **D1 local khovan mất dữ liệu thử** (bản thật không ảnh hưởng). Dựng lại: `wrangler d1 migrations apply warehouse_db --local` + import AppSheet local.

**Lên bản thật 14/12/2026:** khovan v1.030 (tag `v1.030`, Worker 01207968, migration `0004` chạy remote, cron 00:00 VN giữ nguyên) → app Bảo hành v1.236 (Worker 18b17cd7, gồm cả v1.234 / v1.235 của phiên khác) → app Đặt LK v1.620 (Worker dc4a7a1e, `KHOVAN_TAM_DUNG="0"`). App Đặt LK gọi vào khovan thành công lúc 09:52 → khoá chiều app Đặt LK → khovan đúng (Kế toán duyệt trả hàng không bị chặn).
- Bù khu vực đơn cũ (`bu-khu-vuc.mjs --remote --map <file ngoài repo>`): 9.331 lệnh. Rà soát ngay (admin) 09:50: phiếu xuất xét 2.384 sửa 2.381 (phiếu cũ đã xong được ghi bước kết thúc), thêm bổ sung 19 (7 phiếu xuất + TRA- lỡ lúc tạm dừng…), không thấy bên hệ gốc 3; chạy lại 09:57 = 0 sửa ở cả 4 nhóm.
- Đối chiếu 3 hệ theo từng mã: app Bảo hành đang mở 106 = khovan đang chờ 106; app Đặt LK đang mở 43 = khovan đang chờ 25 + 18 thùng TRA- tồn từ 11/11 + 20/11 bị cờ lưu trữ ẩn; không thiếu mã nào, không có đơn khovan còn chờ mà hệ gốc đã xong. Khu vực: BH- / TR- / AppSheet đủ 100%; phiếu xuất còn trống 7; TRA- trống 120 (thùng cũ không còn khớp dòng trả hàng bên app Đặt LK); TLK (thiếu linh kiện, đã lưu trữ) 1.438 trống — ngoài phạm vi.
- Chẩn đoán nhầm lúc chạy: tưởng lượt rà soát 09:50 bị ngắt (không thấy sự kiện mới sau 09:54) nhưng thực ra chạy chậm rồi xong, đã lưu kết quả. Vẫn sửa `raSoatDem.ts` gom lệnh ghi theo lô vào 1 `DB.batch` + luôn lưu kết quả khi lỗi (commit `5bf7706`, thử local đạt) — **CHƯA phát hành**: thư mục đang có thay đổi dở của phiên khác (chuyển các màn cũ sang khung 3T) nên `npm run release` không chạy được / sẽ gom cả phần dở; phát hành cùng lần sau.

**Gỡ cờ lưu trữ 18 thùng TRA- (chủ hệ thống: "Đồng ý gỡ"):** TRA-000158, 000159 (11/11) + TRA-000289 → 000304 (20/11) — app Đặt LK vẫn "Cho kho xac nhan" → `luu_tru = 0`, khu vực MN, mỗi thùng 1 sự kiện "Gỡ cờ lưu trữ". Khovan hiện 25 thùng TRA- chờ Kho. Kho cần kiểm thực tế: hàng có thì nhận ở Nhận hàng, không có thì báo app Đặt LK huỷ.
- Sửa `chuanMien` (`lib/mien.ts`) + `bu-khu-vuc.mjs`: mã khu vực **có chứa** MB / MN (như app Đặt LK) — bản đầu chỉ nhận mã bắt đầu bằng MB / MN nên sót `THUNGAN-MN`, `PTDV_MN`…; chạy lại bù thêm 80 đơn. Còn trống: TLK 1.448 (đã lưu trữ, ngoài phạm vi), TRA- cũ 22, phiếu xuất 8.

**Việc còn dở:** phát hành bản gom lệnh rà soát + sửa `chuanMien` (đã commit, chưa deploy — chờ thư mục sạch); mai đồng bộ AppSheet lần cuối với `--map`; dựng lại D1 local khovan.

---

## 2026-12-14 — v1.029: ghi giờ đăng nhập ngay lần đầu

**Yêu cầu nguyên văn:** "bug:" (ảnh màn "Đang chờ duyệt" của 1 tài khoản mới) → "Cho phép tra production" → "Có, sửa đi".

**Kết luận tra cứu:** không phải lỗi — tài khoản đăng nhập lần đầu lúc 08:55 nên chờ duyệt đúng quy trình, sau đó admin đã gán vai trò Kho; F5 là vào được. Phát hiện kèm: lần đăng nhập đầu tiên (tạo tài khoản mới) không ghi `last_login_at` → Cài đặt › Người dùng hiển thị như chưa từng đăng nhập.

**Đã làm:** `routes/auth.ts` — INSERT tài khoản mới ghi luôn `last_login_at` = giờ đăng nhập.

**Kiểm thử:** typecheck backend qua. Không migration (cột đã có).

**Việc còn dở:** tài khoản tạo trước bản này vẫn trống giờ đăng nhập cho tới lần đăng nhập kế tiếp.

## 2026-12-14 — v1.028: app Bảo hành báo trạng thái về + rà soát nửa đêm

**Yêu cầu nguyên văn:** "Cách B và 1 thời điểm giữa đêm, sẽ hỏi 1 lượt các đơn tồn để rà soát" → "Duyệt, làm theo" (kế hoạch: app Bảo hành chủ động báo + khovan rà soát 00:00 + tự tạo đơn thiếu + nút "Rà soát ngay").

**Đã làm (khovan):**
- `lib/trangThaiHeGoc.ts`: áp trạng thái hệ gốc báo — chỉ ghi khi đổi, CAS, bước kết thúc thành sự kiện `external_action`, về "chờ" thì bỏ mã vận đơn cũ.
- `POST /api/v1/inbound/orders/:code/status` nhận thêm `pending`, `cancelled`, `buoc`, `tracking_code`; `POST /orders` trùng với đơn "Đã huỷ" → mở lại "chờ".
- `lib/raSoatDem.ts` + cron `0 17 * * *` (00:00 VN) + `GET/POST /api/external-systems/ra-soat` (admin); kết quả lưu KV.
- Gửi đi: bước `ktv_da_nhan` = Đã kết thúc; trạng thái mới "Đã huỷ (app gốc)". Kết nối hệ thống: thẻ kết quả rà soát + nút "Rà soát ngay".

**Đã làm (app Bảo hành, repo riêng):** `baoThungKhovan` / `baoPhieuTraKhovan` gọi ở mọi bước Kho / KTV / Kế toán đổi trạng thái; API `GET /phieu-tra/trang-thai`, `GET /ra-soat/dang-mo`.

**Kiểm thử (local, khovan ↔ app Bảo hành qua Service Binding, cấu hình tạm không trỏ production):** rà soát sửa đúng 7/7 đơn lệch theo bảng ánh xạ + tạo 3 đơn thiếu; chạy lần 2 = 0 thay đổi; app Bảo hành báo về: Kho tiếp nhận BH- → Đã nhận; Kho gửi TR- → Đã gửi + mã vận đơn; huỷ gửi → Chờ gửi (bỏ mã vận đơn); kết thúc không gửi / xác nhận thay → Đã kết thúc; huỷ thùng → Đã huỷ, mở lại → Chờ nhận; báo lại đơn đã huỷ → mở lại; trạng thái lạ → 422. Màn Kết nối hệ thống + nút Rà soát ngay, màn Gửi đi hiển thị đúng, console sạch. D1 local 2 repo đã khôi phục bản trước khi thử.

**Lên bản thật 14/12/2026:** khovan v1.028 (tag `v1.028`, Worker c753570e) — cron mới `0 17 * * *`, script xác minh đúng file JS, `/health` = 1.028; app Bảo hành v1.233 (commit `10fa6de`, Worker 79c46488) — 2 API mới có mặt (không khoá trả 401). Không migration.

**Rà soát ngay trên bản thật (14/12 09:16, admin bấm):** BH- xét 98 sửa 6 · TR- xét 124 sửa 119 · thêm bổ sung 7 · không lỗi — khớp đúng số lệch đối chiếu sáng nay. Đối chiếu lại từng mã khovan ↔ app Bảo hành: **0 lệch** (BH- 580 khớp, TR- 124 khớp; còn lại là lịch sử cũ đã xong hoặc đơn lưu trữ). Kho thấy: TR- chờ gửi 5 (trước 123), BH- chờ nhận 99.

**Việc còn dở:** app Đặt LK chưa áp dụng (vẫn tạm dừng đẩy); mai đồng bộ AppSheet lần cuối.

## 2026-12-14 — Đối chiếu chéo khovan ↔ app Bảo hành ↔ app Đặt LK (chỉ đọc, không đổi code)

**Yêu cầu nguyên văn:** "1. mai sẽ đồng bộ nốt. 2. Check chéo giữa các hệ thống xem nhận trả, đã đồng bộ ok chưa?"

**Kết quả (D1 thật 3 hệ, 14/12 ~09h):**
- Chưa có phiếu Giao nhận nào tạo trên khovan — Kho vẫn nhận trên AppSheet / app gốc.
- BH- (nhận bảo hành): 90 thùng "đã gửi xe" khớp "Chờ nhận". Lệch: 7 thùng gửi 06–07/12 không có trên khovan (đẩy lúc khoá lỗi, không tự đẩy lại); 5 thùng app BH đã tiếp nhận + 1 đã huỷ mà khovan còn "Chờ nhận" (app BH chỉ báo về khi Admin BH nhận).
- TR- (trả bảo hành, màn Gửi đi): khovan 123 "Chờ gửi" nhưng thật chỉ 4 chờ gửi (Kế toán đã duyệt); 93 Kho đã gửi + 26 KTV đã nhận trên app BH mà không báo về khovan. 97 phiếu đã gửi không có trên khovan (duyệt trong lúc khoá lỗi 30/11–07/12).
- App Đặt LK: vẫn tạm dừng đẩy (`KHOVAN_TAM_DUNG`) — 7 phiếu xuất chờ Kho gửi không có ở Gửi đi; TRA- "chờ Kho xác nhận" 25 thùng (7 mới không có trên khovan, 18 tồn từ 11/11 + 20/11 bị lưu trữ ẩn). Màn Nhận hàng tra cứu thẳng 2 app gốc nên vẫn nhận được.

**Việc còn dở:** chờ chủ hệ thống chọn cách sửa chiều báo trạng thái app BH → khovan (TR- đã gửi, BH- Kho tiếp nhận / huỷ) + đẩy bù; bật lại đẩy app Đặt LK; 18 thùng TRA- tồn lâu cần Kho kiểm tra thực tế.

---

## 2026-12-14 — Đồng bộ AppSheet mới nhất lên D1 thật (vẫn v1.027, không đổi web)

**Yêu cầu nguyên văn:** "Đồng bộ dữ liệu mới nhất từ (Google Sheet AppSheet hàng về kho, bản công khai) để triển khai web luôn hôm nay"

**Đã làm:**
- Tải tab "Data" của Sheet công khai dạng CSV: 5.274 phiếu (tới 14/12/2026 08:28 giờ VN). Đối chiếu D1 thật: 88 phiếu mới (từ 07/12 17:04), 7 phiếu cũ AppSheet đã xác nhận mà khovan còn "Đang chờ", không phiếu trùng / mất.
- `scripts/import-appsheet.mjs`: chạy lại nay cập nhật trạng thái xác nhận (AppSheet đã xác nhận / từ chối, khovan còn pending → theo AppSheet; không đè thao tác trên khovan). Sheet có thêm cột "Trạng thái kho" (cả 5.274 = "Kho đã xử lý") — không ánh xạ.
- Chạy local rồi `--remote`: D1 thật 5.274 phiếu AppSheet, khớp 100% Sheet (số phiếu + trạng thái xác nhận). File SQL tạm (có email) đã xoá.

**Kiểm thử:** import local (5.274, không nhân đôi), import remote, đối chiếu lại Sheet ↔ D1 thật = 0 lệch.

**Việc còn dở:** AppSheet vẫn đang được dùng — nếu còn nhập sau 14/12 08:28 thì chạy lại script vào ngày dừng AppSheet.

---

## 2026-12-10 — GĐ2 Kho gửi hàng đi + sửa giao diện không full màn laptop (chưa phát hành)

**Yêu cầu nguyên văn:** "1. tiếp các gđ còn chưa xong 2. Giao diện đang không full màn hình laptop" → chốt G1–G4 (xem `KE_HOACH_GD2.md`: dựa vào hệ gốc tự đẩy · giữ cách ghi người thao tác cũ · ảnh không bắt buộc · giữ nút hệ gốc dự phòng) → "Duyệt, làm GĐ2".

**Đã làm:**
- Giao diện: `index.css` cũ có `.main{max-width:1200px;padding:24px 32px}` trùng tên vùng chính khung 3 cột → màn rộng bị bó 1200px, laptop 1366px bị thụt lề + thanh trên tràn (nút BỘ LỌC bị cắt, trang cuộn ngang 31px). Ghi đè trong `gd/khovan.css`.
- GĐ2 (chỉ khovan, không đổi schema, không đụng 2 hệ gốc): API `routes/gui-di.ts` (danh sách, số đếm + cảnh báo hệ gốc im > 24h, chi tiết, ghi nhận "đã xử lý trên app gốc"); menu **Gửi đi** (Chờ gửi, Quá 8h, Đã gửi, Đã kết thúc, Tất cả) có số đếm; màn Danh sách (bảng Excel dùng chung) + Chi tiết (luồng ngang + Xem chi tiết, thanh việc: Gửi / Lưu ảnh / Kết thúc không gửi / Kho xác nhận hộ / Đã xử lý trên app gốc / Mở app gốc); bỏ tạm ẩn nút gửi họ PXK ở Chi tiết đơn cũ (giữ chặn nút "Nhận hàng" cũ cho TRA- / PXK trả hàng).
- Tài liệu: TONG_HOP_LOGIC (mục 1, 4, mục 10 mới), SRS (màn hình, 4.6), KE_HOACH_GD2, báo cáo HTML (lộ trình, bản đồ màn hình).

**Kiểm thử:** typecheck backend + frontend; local với dữ liệu mẫu (2 TR-, 2 PXK, 1 PTL trả hàng): danh sách đúng 4 phiếu (PTL bị loại), số đếm 3 chờ / 1 quá 8h, cảnh báo kênh im; Gửi khi hệ gốc không chạy → báo "HTTP 503", trạng thái giữ nguyên, không ghi sự kiện; "Đã xử lý trên app gốc" → Đã gửi + lưu mã vận đơn, số đếm giảm; Chi tiết đơn cũ PXK hiện nút gửi, PTL không hiện nút nhận; giao diện 1920 / 1366 / 1280 / 390px không tràn ngang. **Chưa thử** nhánh gửi thành công với hệ gốc thật / local (API hành động hệ gốc không đổi, đã chạy từ 09/2026). Dữ liệu mẫu đã xoá.

**Lên bản thật 10/12/2026 ("Phát hành v1.027"):** khovan v1.027 (commit bump `6e5ec7c`, tag `v1.027`, Worker cf09251f) — không có migration mới; script xác minh production phục vụ đúng file JS vừa build; `/health` = 1.027; `GET /api/gui-di/dem` chưa đăng nhập trả 401 (route có mặt). Chưa thử đăng nhập thật trên production.

**Việc còn dở:** bật lại kênh đẩy (Admin dán khoá, tắt `KHOVAN_TAM_DUNG` ở app Đặt LK); tìm nguyên nhân app Bảo hành không đẩy đơn từ 27/11 — chưa thông thì màn Gửi đi trống; GĐ3 / GĐ4 cần API mới ở hệ gốc.

---

## 2026-12-10 — Báo cáo sơ đồ luồng hệ thống (không đổi code, vẫn v1.026)

**Yêu cầu nguyên văn:** "hiện tại app đang có những chức năng nào dành cho các vai trò nào? làm 1 bản báo cáo sơ đồ luồng hoạt động của toàn bộ hệ thống theo quy trình, có sơ đồ, mô tả, bản html"

**Đã làm:** `BAO_CAO_SO_DO_LUONG_HE_THONG.html` (phong cách Apple, màu cam khovan): chức năng theo 7 vai trò + 2 bên API key, ma trận quyền, sơ đồ tổng thể, luồng Giao nhận tại kho (4 làn), trạng thái thùng + luồng theo tiền tố, ticket bàn giao, vòng đời tài khoản, tác vụ cron, bản đồ màn hình, 5W1H, lộ trình GĐ0–GĐ4. Dựng từ `nav.ts`, routes, migrations, TONG_HOP_LOGIC / SRS.

**Kiểm thử:** mở trên trình duyệt 1440px, sửa chữ tràn trong sơ đồ. Chưa thử khổ điện thoại (sơ đồ cuộn ngang).

---

## 2026-12-07 — GĐ0 + GĐ1: nền kết nối + Giao nhận tại kho 1 lần thao tác

**Yêu cầu nguyên văn:** "Duyệt, làm theo" (duyệt `KE_HOACH_GD0_GD1.md`, N1–N4 theo đề xuất).

**Đã làm (khovan):**
- Migration D1: `backend/migrations/` (`0001_baseline`, `0002_gd0_nen`, `0003_giao_nhan`), `release.mjs` chạy migration remote trước deploy.
- Vai trò Kế toán / KTV SCVP, quyền `giao_nhan:*`, miền tài khoản; danh bạ KTV lưu email / gmail / khu vực; lưu trữ ~đơn "Chờ nhận" cũ 9–11/2026.
- Màn **Kết nối hệ thống**: khoá chỉ hiện 4 ký tự cuối, admin dán khoá từ kho khoá, nút Kiểm tra kết nối, theo dõi sức khoẻ 2 chiều, thẻ đỏ trên Tổng quan.
- **Giao nhận tại kho**: API `/api/giao-nhan` (tra cứu song song 2 hệ gốc, việc của KTV, tạo phiếu + đẩy ngay, đẩy lại, gắn mã thùng, Kế toán / SCVP xác nhận, danh sách, chi tiết, cảnh báo), cron đẩy lại + đối chiếu Admin BH.
- Giao diện khung 3 cột chuẩn 3T (màu cam): Tổng quan, Nhận hàng, Danh sách phiếu (bảng Excel), Chi tiết phiếu (luồng ngang + Xem chi tiết), Kết nối hệ thống, Người dùng.
- Script `scripts/import-appsheet.mjs` chuyển phiếu AppSheet (ảnh giữ link).

**Đã làm (2 hệ gốc, repo riêng):** app Bảo hành — API `ping`, `thung-dang-gui`, `phieu-gui/trang-thai`, tiếp nhận nhận `actor_email` + báo sự cố; app Đặt LK — API `ping`, `tra-hang/cho-kho`, `ly-do-cham`, Kho xác nhận nhận `actor_email` + SL thực nhận + lý do chậm (dùng đúng luật `applyTraHangLog`).

**Kiểm thử:** typecheck 3 repo; migration trên DB trắng + DB có sẵn + chạy lại; local: mọi nhánh API giao nhận (tạo, trùng, bắt buộc, quyền xác nhận, hàng đợi đẩy lại, cảnh báo); khovan local ↔ app Bảo hành local qua Service Binding: tra cứu, kiểm tra kết nối, UNKNOWN_ACTOR, REQUIRE_LY_DO_CHAM → bổ sung → đã báo, app Bảo hành ghi người nhận kho = email Kho; giao diện máy tính + điện thoại (không tràn ngang, console sạch); import 5.168 phiếu AppSheet vào D1 local, chạy lại không nhân đôi. Chưa thử API app Đặt LK local (chỉ typecheck).

**Lên bản thật 07/12/2026:**
- App Bảo hành v1.216 (commit `084495c`, Worker 85e2230a) và app Đặt LK v1.600 (commit `68351f6`, Worker 3059bae4) — API mới có mặt (gọi không khoá trả 401).
- khovan v1.026 (commit bump `2d09623`, Worker 500edd38): migration 0001–0003 chạy trên D1 thật (7 vai trò, 3 phòng ban mới, 2.147 đơn "Chờ nhận" cũ gắn cờ lưu trữ); `/health` = 1.026. Script báo lỗi xác minh giả do kiểm tra ngay khi bản mới chưa lan ra edge (~15 giây sau đã đúng) → gắn tag `v1.026` tay; sửa `release.mjs` thử lại tối đa 8 × 10 giây.
- Chuyển 5.186 phiếu AppSheet lên D1 thật (tới 07/12 15:03 giờ VN); file SQL tạm (có email) đã xoá.

**Việc còn dở:** admin dán khoá + kiểm tra kết nối; kết nối Google Drive (ảnh bắt buộc); tạo tài khoản khovan cho Kho / Kế toán / SCVP (+ miền); tắt `KHOVAN_TAM_DUNG` ở app Đặt LK; import AppSheet lần cuối vào ngày dừng; thử thật với hàng về đầu tiên (N3); chuyển nốt nội dung các màn cũ sang khung 3T; GĐ2–GĐ4.

---

## 2026-12-06 — phân tích tập trung Kho vận (chưa đổi code)

**Yêu cầu nguyên văn:** "mục đích của app này là: là nơi tập trung tất cả công việc của kho vận trên tất cả các dự án hiện có về chung 1 app, chỉ cần thao tác trên app này, kho vận không cần đăng nhập app khác vẫn có đủ chức năng và công cụ. 1. Kiểm tra toàn bộ các dự án xem có các nhiệm vụ nào kho vận đang phải xử lý => lập danh sách các nhiệm vụ cần xử lý, các cảnh báo, tác vụ. => phân tích việc triển khai sang app kho vận song song 2 bên. 2. thêm chức năng giao nhận hàng tại kho theo dữ liệu tại link: (Google Sheet AppSheet hàng về kho) => thống nhất hết về 1 lần thao tác => nếu hàng về kho là hàng bảo hành => đẩy sang hệ thống bảo hành (xác nhận). nếu hàng gửi về trả hàng thì đẩy sang app đặt linh kiện. => phân tích chi tiết"

**Đã làm:** rà 9 dự án trong QLBH 3T + dữ liệu production khovan (chỉ đọc) + 5.167 phiếu AppSheet; viết `PHAN_TICH_TAP_TRUNG_KHO_VAN.md` (danh sách việc / cảnh báo của Kho theo từng hệ, mức độ API đã có, nguyên tắc chạy song song, giai đoạn, thiết kế Giao nhận tại kho 1 lần thao tác, 9 câu hỏi cần chốt).

**Phát hiện chính:** khovan chưa được dùng thật (0 phiếu nhập tay); app Đặt linh kiện tạm dừng đẩy sang khovan từ 27/11, app Bảo hành cũng không đẩy từ cùng ngày; AppSheet vẫn dùng ~530 phiếu/tháng.

**Đã chốt:** Q1 — "Đồng ý, bỏ hướng cũ": Kho thao tác ngay trên khovan (bỏ mô hình 10/09 "trung gian + bấm link sang hệ gốc").

- Q2 — "Dừng AppSheet ngay" khi chạy GĐ1 (nút Kho trên 2 app gốc giữ dự phòng).
- Q4 — hàng trả = chỉ thùng `TRA-` của app Đặt linh kiện.
- Q5 — "Cho phép kho chọn từ danh sách thùng đang có của ktv. nếu không có cho phép tạo thủ công trước nhưng sẽ yêu cầu sau này nhập mã hoặc đồng bộ ID thùng cho đủ. => vì vẫn có nhiều trường hợp hàng về không phát sinh từ hệ thống nội bộ"
- Q6 — app gốc lỗi: lưu tạm, tự đẩy lại.

- Q3 — chuyển 5.167 phiếu AppSheet cũ, ảnh giữ link.
- Q7 — Kế toán + SCVP xác nhận trên khovan; Tiêu huỷ không duyệt, bắt buộc ảnh.
- Q8 — không gồm kho CCDC.

**2026-12-07 — "Lập kế hoạch":** viết `KE_HOACH_GD0_GD1.md` (GĐ0: migration D1, màn kết nối + kiểm tra khoá, bật lại kênh, vai trò KT / SCVP + miền, dọn hàng đợi cũ, chuyển khung giao diện 3T; GĐ1: dữ liệu, API mới ở app Bảo hành + app Đặt LK, API + màn khovan, chuyển dữ liệu AppSheet, kiểm thử, thứ tự deploy, rủi ro). Phát hiện thêm: API tiếp nhận của app Bảo hành ghi tên hiển thị thay vì email vào người nhận kho (KPI sai người); API Kho xác nhận trả hàng của app LK tự tạo tài khoản khi email lạ và chưa nhận SL thực nhận.

**Việc còn dở:** chờ duyệt kế hoạch + trả lời N1–N4.

---

## 2026-12-06 — v1.025

**Yêu cầu nguyên văn:** "kiểm tra dự án này" → "ok fix các vấn đề, chung ta tiếp tục với dự án này"

**Đã làm:**
- Rà toàn bộ dự án: cây git sạch, typecheck backend + frontend qua, production `/health` = v1.024 khớp `VERSION`.
- Máy hiện tại: thêm thư mục repo vào `safe.directory` của Git (thư mục thuộc tài khoản Windows khác nên Git từ chối chạy, kéo theo `npm run release` dừng ngay bước kiểm tra git).
- Chi tiết đơn (`frontend/src/pages/Shipments/Detail.tsx`): link "Mở & xử lý trên hệ gốc" chỉ hiện khi `work_url` bắt đầu bằng `http://` / `https://`.
- Tạo bộ tài liệu tổng hợp: `TONG_HOP_LOGIC.md`, `nhat_ky_lam_viec.md`, `SRS_tong_hop.md` (dựng từ code + README + lịch sử git).

**Kiểm thử:** typecheck backend (`tsc --noEmit`) + frontend (`tsc -b`) qua. Chưa chạy thử giao diện (cần đăng nhập Google + dữ liệu thật).

**Việc còn dở:**
- ~~Repo chưa có remote~~ → đã tạo repo public `github.com/ETX87/khovan`, thêm remote `etx87`, đẩy `master` + tag (chủ hệ thống duyệt "Tạo repo public"). Chưa có `origin`.
- ~~Bản sửa `work_url` chưa deploy~~ → đã deploy v1.025 qua `npm run release`, `/health` trả 1.025, kiểm tra bản build khớp production.
- `ALLOWED_EMAIL_DOMAINS` không có tác dụng (mọi tài khoản mới đều chờ duyệt) — cần chốt giữ hay bỏ.
- Giao diện chưa theo các quy tắc UI chung mới (bảng kiểu Excel, lọc chọn nhiều, phong cách Apple, khung 3 cột).
- Chưa có cơ chế migration schema cho D1.

---

## 2026-09-05 → 2026-09-10 — v1.000 → v1.024 (dựng lại từ lịch sử git)

- **09-05:** Khởi tạo hệ thống (Worker + D1 + KV + React). Gộp deploy về 1 Worker `khovan.dichvu3t.workers.dev`. Script release (commit trước deploy, +0.001 version). Đọc quyền từ DB mỗi request. Service worker network-first.
- **09-06:** Quét camera / nhập nhanh mã khi nhận hàng. Rà bảo mật/ổn định: chống trùng đơn, gia hạn phiên, chống bấm trùng.
- **09-07:** Icon + gam màu cam mới. Tách quyền tạo / phản hồi ticket. Giao diện card + thanh tab đáy trên mobile, màn quét mã toàn màn hình. Trang Báo cáo tháng (cuốn chiếu). Danh sách Người gửi (KTV đồng bộ + tự thêm). Nhận đồng bộ KTV `/api/partner/sync/ktv`; tra cứu ngược qua Service Binding. Sửa lỗi release deploy nhầm bản cũ trên Windows.
- **09-08:** Nguyên tắc "Kho chỉ thao tác qua app kho vận": gọi ngược API hệ gốc khi Kho nhận/gửi (BH-, TR-, PXK-). Chuẩn hoá hành động Kho Luồng B, tích hợp Luồng C (`TRA-`, trạng thái `qc_rejected`). Nhiều sửa lỗi mobile (tràn ngang, auto-zoom, dropdown dài).
- **09-09:** Nhận diện tiền tố PXK mới `PMH-/PCN-/PTL-`. Nhận `work_url` từ hệ gốc, hiện link "Mở & xử lý trên hệ gốc". Hệ gốc báo `received` / `handed_over` về.
- **09-10 (v1.024):** Tạm ẩn nút thao tác của Kho cho họ PXK, chuyển sang xử lý qua link `work_url` (khovan thành trung gian tiếp nhận thông tin). BH-/TR- giữ nút cũ vì suachua chưa gửi `work_url`.
- Ghi chú: thiếu tag `v1.023` — lần release đó không hoàn tất bước kiểm tra sau deploy; v1.024 deploy thành công.
