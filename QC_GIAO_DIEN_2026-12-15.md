# QC giao diện khovan — web + điện thoại (15/12/2026)

Yêu cầu nguyên văn: "Với vai trò 1 nhân viên QC giao diện, hãy check lại toàn bộ giao diện web + mobile => xác định các lỗi giao diện cho từng màn giao diện để lập kế hoạch fix lại".

**Cách kiểm:** bản v1.048 + 2 bản sửa menu chưa phát hành, chạy local (dữ liệu thử). 28 màn × 2 cỡ: **1440px** (web) và **390px** (điện thoại; 375px đã kiểm ở đợt trước).
Đo tự động trên từng màn: tràn ngang, phần tử vượt mép, chữ bị cắt không có "…", chữ < 11px, vùng bấm < 36px, ô nhập < 16px (iPhone tự phóng),
nút quét tròn đè nội dung, ảnh hỏng, chữ "undefined / NaN / null", icon trùng màu nền, lỗi console. Kèm xem ảnh chụp các màn chính.
Tài khoản: Kho (màn nghiệp vụ) + Admin (Cài đặt). **Chưa kiểm:** điện thoại thật (Safari iPhone), tấm trượt / bottom-sheet lọc / popup, dữ liệu rất nhiều dòng.

Mức: **Cao** = sai / che thông tin, người dùng thấy ngay · **Trung** = khó dùng, tốn diện tích · **Thấp** = thẩm mỹ.

## 0. Đã sửa trong đợt QC (chưa phát hành)

| # | Màn | Lỗi | Trạng thái |
|---|---|---|---|
| F0a | Menu cột icon (web) | Mục đang chọn: icon nét trắng trên nền trắng → mất hình | Đã sửa `b600da1` — icon + chữ cam đậm |
| F0b | Menu cột icon (web) | **Lỗi chủ hệ thống gửi ảnh:** chuyển màn → mục vừa rời thành **ô trắng trống**, mục mới chọn không có nền trắng. Nguyên nhân: hiệu ứng chuyển nền 0,18 giây bị kẹt ở khung đầu khi trình duyệt tạm dừng vẽ hiệu ứng | Đã sửa `8092c5d` — bỏ hiệu ứng, đổi trạng thái tức thì |

## 1. Lỗi chung (lặp ở nhiều màn)

| # | Mức | Cỡ | Lỗi | Màn bị | Hướng sửa |
|---|---|---|---|---|---|
| C1 | **Cao** | ĐT | **Nút quét tròn đè lên nội dung bên phải**: giá trị dòng thông tin, nút sao chép, lưới "Phương án xử lý", thẻ số cuối | Tổng quan, Nhận hàng, mọi màn chi tiết (Giao nhận, Gửi đi, Thiếu hàng, Đơn hàng) | Màn có thanh việc đáy → đưa nút quét vào thanh đáy (nút tròn cạnh nút chính); màn không có thanh đáy → giữ nút nổi + chừa lề phải 80px cho dòng cuối / ẩn khi đang cuộn xuống |
| C2 | Trung | ĐT | Phần đầu chiếm 150–190px: thanh app + hàng chip mục con + dòng tiêu đề (+ dòng chọn ngày ở danh sách) → chỉ còn ~60% màn cho nội dung | Mọi màn | Chỉ dính trên dòng tiêu đề; hàng chip mục con ẩn khi cuộn xuống, hiện khi cuộn lên; nút ngày gộp vào hàng chip lọc |
| C3 | Trung | ĐT | Vùng bấm nhỏ: chip lọc / sắp xếp cao 34px, nút "×" xoá lọc **17×17**, nút "‹ Quay lại" **28×28**, ô "Số dòng mỗi trang" 31px | Danh sách (Giao nhận, Gửi đi, Thiếu hàng, Đơn hàng, Báo cáo, Cài đặt), mọi màn chi tiết | Chip 40px, × 32px, Quay lại 40px, ô số dòng 40px (CSS dùng chung) |
| C4 | Thấp | Cả 2 | Chữ 10–10,5px: giờ + "Đúng hạn" dưới mốc luồng, số trong mốc, nhãn ô thẻ ("NGÀY NHẬN", "HỆ GỐC BÁO"…) | Mọi màn chi tiết, thẻ danh sách ĐT | Tối thiểu 11px (ĐT 11,5px) |
| C5 | Trung | ĐT | Luồng mốc trên điện thoại chỉ có chấm + số, **thiếu ô tóm tắt bước hiện tại** ("Bước · tên · hạn · trạng thái" — luật skill giao-dien-apple) → phải bấm "Xem chi tiết" mới biết đang ở đâu | Chi tiết Giao nhận, Gửi đi, Thiếu hàng, Đơn hàng | Thêm ô tóm tắt nền cam nhạt dưới luồng (component `LuongMoc` dùng chung) |
| C6 | Thấp | Cả 2 | Mất mạng → lỗi "Failed to fetch" không được bắt (console Uncaught), không báo người dùng | Toàn app | Bắt lỗi mạng ở `request()` → thông báo "Mất kết nối, thử lại" |

## 2. Theo từng màn

| Màn | Web 1440px | Điện thoại 390px |
|---|---|---|
| **Tổng quan** | Sạch | C1 (thẻ số cuối bị nút tròn che); 2 dải cảnh báo kết nối lỗi chiếm ~140px đầu màn → gộp 1 dòng có "▾" |
| **Giao nhận › Danh sách** | **W1 (Trung):** thanh trên quá chật → tiêu đề bị cắt "Phiếu giao n…" (nút ngày + đếm dòng + Nhóm + Thu gọn + Bộ lọc lưu + Cột + Excel + Tải lại + ô tìm + quét + BỘ LỌC) → rút nhãn nút thành icon ở ≤ 1600px | C2 (nút ngày 1 dòng riêng); thẻ cao ~130px chỉ thấy 2–3 thẻ → gọn còn 3 dòng; ô tick 13px; C3, C4 |
| **Nhận hàng** | Sạch | C1 (đè lưới phương án); bước 1 có cả nút "📷 Quét" + nút tròn (trùng) → giữ 1 |
| **Giao nhận › Chi tiết** | **W2 (Thấp):** mốc bên nhận hiện "GS Hà Nội Thử (app Đặt LK):" thừa dấu ":" khi không có ghi chú; C4 | C1, C3 (Quay lại), C4, C5 |
| **Gửi đi › Danh sách** | Sạch | C2, C3, C4 |
| **Gửi đi › Chi tiết** | C4 | C1 (đè "Chưa thao tác — đã chờ 17 giờ"), C5; mốc 3 có chấm đỏ "1" không giải thích |
| **Thiếu hàng › Danh sách** | Sạch | C3, C4 |
| **Thiếu hàng › Chi tiết (TLK / NTH)** | C4 | C1 (đè mã sự cố + nút sao chép đơn gốc), C5 |
| **Đơn hàng › Danh sách** | Sạch | C3, C4 |
| **Đơn hàng › Chi tiết** | C4 | **M1 (Trung):** nút "⋯ Thao tác khác" ở thanh đáy **vượt mép phải** (bị cắt); C1, C5 |
| **Báo cáo** | Sạch | C3 |
| **Cài đặt** (Kết nối, Người dùng, Phòng ban, Đối tác, Người gửi, Nhãn hàng, Drive) | Sạch | C3 (chip lọc 34px, ô số dòng 31px) |

Không phát hiện: tràn ngang toàn trang, chữ bị cắt mất (không "…"), ảnh hỏng, chữ "undefined / NaN / null", ô nhập < 16px trên điện thoại.

## 3. Kế hoạch sửa đề xuất

| Đợt | Nội dung | Phạm vi | Ước lượng |
|---|---|---|---|
| **1 — Nhanh** | Phát hành F0a + F0b; **C1** nút quét (vào thanh đáy / chừa lề); **C3** vùng bấm; **C4** cỡ chữ; **M1** nút ⋯ vượt mép; **W2** dấu ":" thừa | Chủ yếu CSS dùng chung + `NutQuetNoi`, `ThanhViec` | 1 buổi, 1 lần phát hành |
| **2 — Bố cục điện thoại** | **C2** phần đầu gọn (dính tiêu đề, ẩn chip khi cuộn, ngày vào hàng chip); **C5** ô tóm tắt bước trong `LuongMoc`; thẻ danh sách gọn 3 dòng; gộp dải cảnh báo Tổng quan; bỏ nút quét trùng ở Nhận hàng | `AppShell`, `LuongMoc`, bảng dùng chung (thẻ ĐT), Tổng quan | 1–1,5 buổi |
| **3 — Web + ổn định** | **W1** thanh trên danh sách (icon hoá nút ≤ 1600px); **C6** báo mất mạng; kiểm tấm trượt / bottom-sheet / popup + iPhone thật | Thanh trên bảng dùng chung, `api/client.ts` | 0,5–1 buổi |

## 4. Kết quả Đợt 1 (đã làm 15/12/2026, chưa phát hành)

| # | Đã sửa | Kiểm lại (390px / 1440px) |
|---|---|---|
| C1 | Màn có thanh việc đáy: nút quét nằm TRONG thanh đáy (nút tròn 50px trước nút ⋯); màn không có thanh đáy (Đơn hàng, Báo cáo): giữ nút nổi | 10 màn: 0 chỗ bị đè; 1440px: nút quét ẩn, thanh đáy như cũ |
| C3 | Chip lọc 40px, nút × xoá lọc 34px, ‹ Quay lại 40px, ô số dòng / nút trang 40px, ô tick thẻ 22px, link trong ô thông tin có đệm | Chỉ còn nút × 34px (cố ý, nằm trong chip) |
| C4 | Giờ / "Đúng hạn" dưới mốc 11px, số mốc 11,5px, nhãn ô thẻ 11px, số lỗi trên mốc 11px | Không còn chữ < 11px |
| M1 | Thanh đáy điện thoại: nút chính co lại có "…", không đẩy nút ⋯ ra ngoài | Chi tiết Đơn hàng: không vượt mép |
| W2 | Mốc bên nhận không còn dấu ":" thừa khi không có ghi chú | — |
| F0 | Icon menu (đã sửa trước) | — |

Còn lại: Đợt 2 (C2, C5, thẻ danh sách, cảnh báo Tổng quan, nút quét trùng ở Nhận hàng) và Đợt 3 (W1, C6, popup, iPhone thật).

