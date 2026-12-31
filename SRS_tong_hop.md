# SRS TỔNG HỢP — Quản lý hàng về Kho / Điều vận (khovan)

> Đặc tả yêu cầu **đã chốt**. Khi yêu cầu đổi thì sửa đè và ghi nguồn gốc ở `nhat_ky_lam_viec.md`.
> Dựng lần đầu ngày 2026-12-06 từ code v1.024, README và lịch sử git.

## 1. Mục tiêu

Nơi tập trung mọi công việc của Kho vận trên các dự án 3T (chốt 06/12/2026): *"chỉ cần thao tác trên app này, kho vận không cần đăng nhập app khác vẫn có đủ chức năng và công cụ"*. Kho thao tác trên khovan, khovan gọi API hệ gốc (app Bảo hành, app Đặt linh kiện). Nhân viên Kho thao tác chủ yếu trên điện thoại. Lộ trình GĐ0–GĐ4: `PHAN_TICH_TAP_TRUNG_KHO_VAN.md`.

## 2. Vai trò

| Vai trò | Được làm |
|---|---|
| Quản trị viên | Toàn quyền; duyệt tài khoản, gán vai trò; cấu hình phòng ban, hệ thống liên quan, đối tác, hãng, người gửi, Google Drive |
| Nhân viên Kho | Xem/nhập/nhận đơn, tạo ticket bàn giao, ghi nhận phản hồi phòng ban, chụp ảnh, xem báo cáo |
| Điều vận | Xem, nhận đơn, tạo ticket bàn giao, xem báo cáo |
| Kế toán | Xác nhận / từ chối phiếu "Giao kế toán nhập kho" (bắt buộc mã PNK / 3TDO) |
| KTV SCVP | Xác nhận / từ chối phiếu "Giao KTV SCVP" — trên khovan hoặc trên web Giám đốc qua cổng API `/api/v1/scvp` (chốt 20/12/2026: cả hai, ai trước được; bên Giám đốc tự kéo; kèm link ảnh). Từ 31/12/2026 phiếu tự xác nhận khi có lô khớp bên app Sửa chữa tại kho; không tự khớp được thì Kho xác nhận thay, bắt buộc lý do; phiếu AppSheet cũ tự duyệt đã nhận |
| Xem báo cáo | Xem đơn + báo cáo |
| Chờ duyệt | Không làm được gì cho tới khi admin duyệt |
| Hệ thống ngoài (API key) | Báo trước đơn, cập nhật / tra trạng thái đơn của chính mình, đồng bộ KTV |
| Phòng ban (API key) | Tra đơn + ticket gửi cho mình, phản hồi ticket, nhận webhook |

## 3. Màn hình

| Đường dẫn | Màn | Chức năng chính |
|---|---|---|
| `/login` | Đăng nhập | Thẻ trắng kiểu Apple có logo app: đăng nhập Google (nút viên thuốc), báo lỗi đăng nhập, nút cài app (PWA), số phiên bản |
| (đăng nhập, chưa gán vai trò) | Đang chờ duyệt | Cùng kiểu thẻ: luồng 3 mốc (Đăng nhập ✓ → Chờ gán vai trò → Dùng app), hướng dẫn liên hệ quản trị, nút Kiểm tra lại / Đăng xuất |
| (mọi màn, điện thoại) | Cài app | Biểu tượng ⤓ trên thanh trên + nút trong tấm Tài khoản (chốt 14/12/2026 "thêm nút cài đặt vào điện thoại") |
| `/giao-nhan/nhan-hang` | Nhận hàng (Giao nhận tại kho) | Quét mã / chọn KTV → tick thùng BH- / TRA- → form kiện hàng + ảnh → "Nhận hàng" 1 lần; ô "Mã vận chuyển" có nút 📷 quét camera (chốt 15/12/2026 "mã vận chuyển thêm nút quét bằng camera") |
| `/giao-nhan` | Phiếu giao nhận | Bảng Excel (lọc / sắp trên tiêu đề, xuất Excel); nhóm 2 cấp Người nhận › Ngày nhận (mới nhất trước) có số phiếu, thu gọn / mở từng nhóm, nút ▤ Nhóm bật / tắt (chốt 15/12/2026 "chia giao diện quản lý danh sách nhận hàng theo: Người nhận (x4) › 15/12/2026 (x3)"); lọc nhanh theo menu: lỗi, chưa đẩy được, thiếu mã thùng, chờ Kế toán, chờ SCVP; Kế toán / SCVP tick xác nhận hàng loạt |
| `/giao-nhan/:id` | Chi tiết phiếu | Luồng ngang Kho nhận → Báo hệ gốc → Bên nhận + "▾ Xem chi tiết" (nhật ký, ảnh); bổ sung & đẩy lại, gắn mã thùng, xác nhận |
| `/gui-di` | Gửi đi (GĐ2) | Bảng Excel phiếu trả BH `TR-` + phiếu xuất LK họ PXK do hệ gốc đẩy sang; lọc nhanh theo menu: Chờ gửi, Quá 8h, Đã gửi, Đã kết thúc; cảnh báo khi hệ gốc im quá 24h |
| `/gui-di/:id` | Chi tiết gửi đi | Luồng ngang Hệ gốc báo → Đóng gói → Gửi → Kết thúc + "▾ Xem chi tiết" (hàng hoá, nhật ký, ảnh); thanh việc: Gửi (mã vận đơn, ảnh tuỳ chọn), Lưu ảnh, Kết thúc không gửi / Hàng trừ kho, Kho xác nhận hộ, Đã xử lý trên app gốc, Mở trên app gốc |
| `/thieu-hang` | Thiếu hàng (Đợt 3) | Bảng Excel ticket thiếu LK (TLK) + thiếu hàng bảo hành (THB) của app Đặt LK, lọc mặc định miền tài khoản; menu: Chờ Kho xử lý, EO báo đã về, Đang chờ hàng, Đang mở, Tất cả (90 ngày / Tất cả); mở màn = đối chiếu với app Đặt LK; Admin có "Đối chiếu ngay" |
| `/thieu-hang/:loai/:ma` | Chi tiết thiếu hàng | Luồng ngang Báo thiếu → Kho tiếp nhận → Chờ hàng / Mua hàng → Hàng đã về (hoặc từ chối) → Kết thúc (TLK) + "▾ Xem chi tiết" (nhật ký app Đặt LK); thanh việc theo bước Kho: Tiếp nhận (giải trình bắt buộc, ngày dự kiến), Đã có hàng (TLK), Hàng đã về (đổi mã LK tương đương tuỳ chọn), Cập nhật ngày dự kiến, Chuyển Mua hàng, Từ chối (lý do bắt buộc), Mở trên app Đặt LK |
| `/settings/external-systems` | Kết nối hệ thống | Thẻ rà soát đêm (App Bảo hành + App Đặt LK: kết quả gần nhất theo nhóm, admin); mỗi hệ 1 thẻ: sức khoẻ 2 chiều, khoá (4 ký tự cuối). Bấm thẻ để chọn hệ (mặc định thẻ đang lỗi đầu tiên, thẻ chọn có viền màu thương hiệu + nhãn "Đang chọn"); thanh việc đáy thao tác trên hệ đang chọn: chính **Kiểm tra kết nối**, phụ Sửa / dán khoá · Tắt (hỏi xác nhận) / Bật · Rà soát ngay · + Thêm hệ thống (điện thoại: nút chính + ⋯ tấm trượt) |
| `/` | Tổng quan | Thẻ số (theo miền tài khoản): Thùng đang về chờ nhận (BH / Trả hàng), Chờ gửi (quá 8h), Nhận hôm nay (khovan + AppSheet, từ 00:00), Lỗi, Chưa đẩy được, Thiếu mã, Chờ Kế toán, Chờ SCVP, Chờ xác nhận > 24h, Thiếu hàng — bấm thẻ mở đúng danh sách lọc sẵn (chốt 15/12/2026 "Sửa cả 3 điểm") |
| `/shipments` | Đơn hàng | Bảng Excel 1.000 đơn mới nhất (lọc chọn nhiều / sắp xếp trên tiêu đề: Trạng thái, Khu vực mặc định miền tài khoản…); ô tìm thanh trên lọc bảng, Enter = tìm trên máy chủ (đơn cũ hơn); `?status=` (link cũ, từ Báo cáo) mở sẵn lọc Trạng thái |
| `/shipments/receive` | (bỏ 14/12/2026) | Chuyển thẳng sang `/giao-nhan/nhan-hang` |
| `/shipments/:id` | Chi tiết đơn | Luồng ngang (đơn nhận: Nhận thông tin → Kho nhận → Bàn giao; đơn Kho gửi đi TR- / họ PXK: Nhận thông tin → Đóng gói → Gửi đi → Kết thúc) + "▾ Xem chi tiết" (hàng hoá, ticket, ảnh, lịch sử); thẻ Thông tin đơn + Người nhận & bàn giao; thanh việc: Xác nhận đã nhận / Gửi hàng / Ghi nhận ticket / Mở trên hệ gốc / Tạo ticket (1 nút chính) + Tải ảnh, Đóng gói, Kết thúc không gửi, Kho xác nhận hộ (⋯); form mã vận đơn / ghi chú / tạo ticket mở trong tấm trượt |
| `/giai-trinh` | Giải trình quá SLA | Việc quá SLA kéo từ app Đặt LK + app Bảo hành + Kế toán / SCVP > 24h; giải trình (ghi ngược hệ gốc), hàng loạt, lịch sử — mục 4.10 |
| `/reports` | Báo cáo | Chọn tháng trên thanh trên (điện thoại: hàng viên thuốc); thẻ số gọn (bấm → Đơn hàng lọc trạng thái); biểu đồ thanh có số theo trạng thái; bảng Excel theo phòng ban / người gửi / đối tác / loại hàng |
| `/settings/*` | Cài đặt (admin) | Phòng ban, Hệ thống liên quan, Đối tác, Người gửi, Nhãn hàng, Người dùng, Google Drive — mọi danh sách là bảng Excel; bấm 1 dòng = tấm trượt thao tác (bật / tắt, xoá, cấp lại API key, đổi vai trò / miền); tick nhiều dòng = làm hàng loạt ở thanh việc; "+ Thêm…" ở thanh việc |
| `/huong-dan/` | Hướng dẫn sử dụng | Trang HTML tĩnh (không cần đăng nhập, không chứa dữ liệu thật): từng bước có ảnh theo vai trò Kho / Điều vận, Kế toán, KTV SCVP, Quản trị, Báo cáo + phần dùng chung; mỗi tính năng trình bày 5W1H. Nguồn `frontend/public/huong-dan/`. Mở từ nút **Hướng dẫn** ở cột icon, tấm Tài khoản, màn Đăng nhập (tự nhảy tới phần của vai trò) |

Khung 3 cột chuẩn 3T (cột icon màu cam · menu phụ có số đếm · trang), thanh trên (tiêu đề, công cụ bảng, ô tìm, BỘ LỌC — luôn 1 dòng, không đẩy trang tràn ngang; thiếu chỗ thì công cụ bảng chỉ còn biểu tượng và tiêu đề co lại — không nút nào bị giấu), thanh việc đáy (máy tính: nằm cuối trang, không ghim; điện thoại: ghim đáy). Danh sách máy tính: bấm 1 dòng mở **tấm chi tiết bên phải** (‹ › ⤢ ×, ↑ ↓, Esc), bảng vẫn thấy; điện thoại mở toàn màn. Chi tiết **chia tab**, tab đầu "Thông tin" kiểu AppSheet (ảnh + nút tròn | trường nhãn trên – giá trị dưới). Bảng mặc định 50 dòng / trang. Ô tìm thanh trên = tìm nhanh toàn hệ thống: gõ ≥ 3 ký tự xổ danh sách kết quả (nhóm Gửi đi / Giao nhận / Đơn hàng, mã + trạng thái + PXK / mã vận đơn / người / khu vực / ngày), ↑ ↓ chọn, Enter / bấm mở chi tiết, Esc đóng; đồng thời vẫn lọc bảng màn đang mở. Mọi chỗ hiện mã / ID (mã phiếu, mã đơn, mã vận đơn, PXK, mã thùng hệ gốc, mã PO/EO, mã phòng ban, API key mới) có nút sao chép ⧉ ngay cạnh (chép đúng mã, không mở dòng). Điện thoại: thanh ứng dụng + hàng viên thuốc menu phụ + thanh việc chỉ nút chính, tấm trượt từ dưới.

**Danh sách trên điện thoại** (chốt 15/12/2026 "Chỉ cần hiện ID, người gửi, ngày gửi trên 1 dòng. Tối ưu lại giao diện hiện thị"): bảng Giao nhận, Gửi đi, Đơn hàng và Thiếu hàng (chốt "Áp cả 2 màn") trên điện thoại hiện mỗi phiếu 1 dòng (chấm màu trạng thái · mã · tên người gửi · giờ hôm nay / ngày giờ) cao 48 px, tên dài cắt "…", bấm dòng mở chi tiết; tiêu đề bảng ẩn (trùng thanh trên), chip "Đang lọc" cùng hàng số dòng, dải Hôm nay / Hôm qua đủ rộng 1 hàng, 🔍 ≡ cùng hàng tiêu đề. Máy tính giữ bảng Excel.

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
- **Khu vực MB / MN** (chốt 14/12/2026 "Các dữ liệu mặc định filter theo khu vực được setup của tài khoản đó. các data về có thêm khu vực MB, MN"): mọi đơn có khu vực; bảng Giao nhận / Gửi đi có cột Khu vực, mở sẵn lọc = miền tài khoản + chưa rõ khu vực (bỏ lọc được); số đếm menu / cảnh báo theo cùng phạm vi; tài khoản không đặt miền thấy cả 2. Phiếu AppSheet cũ lấy khu vực theo người thao tác (danh sách chủ hệ thống cung cấp, lưu ngoài repo).
- **Đơn trả** (TR-, TRA-, chốt 14/12/2026 "Các đơn trả thì ưu tiên lấy theo PXK và mã sự cố SCxxxx Tscxxxxx" → "Cả hai"): khu vực lấy theo kho xuất của PXK → mã sự cố → khu vực KTV; hiện cột PXK + Mã sự cố, tìm / lọc được; màn Nhận hàng quét / gõ PXK hoặc mã sự cố ra thùng TRA-.
- Tên nguồn gửi hiển thị gọn: "App Bảo hành", "App Đặt LK" (chốt 14/12/2026 "rút gọn tên nguồn gửi").
- Trạng thái BH- / TR- trên khovan phải khớp app Bảo hành (chốt 14/12/2026 "Cách B và 1 thời điểm giữa đêm, sẽ hỏi 1 lượt các đơn tồn để rà soát"): app Bảo hành chủ động báo mỗi bước; 00:00 hằng đêm khovan rà soát 1 lượt đơn tồn + tạo bổ sung đơn bị lỡ; admin chạy tay được bằng "Rà soát ngay". App Đặt LK bật lại đẩy cùng ngày (chốt "Bật lại đẩy app Đặt LK sang khovan" + "Rà soát đêm cả app LK"): phiếu xuất + TRA- cũng được rà soát đêm như trên.

### 4.3 Bàn giao phòng ban
- Ticket gồm: phòng ban, phương thức giao (Xe / Ship / KTV trực tiếp / Khác), mã vận đơn, giờ gửi, giờ dự kiến giao.
- Phản hồi: Đã xác nhận / Từ chối / Đã giao, kèm ghi chú và người phản hồi.

### 4.4 Giao nhận tại kho — 1 lần thao tác (GĐ1, thay AppSheet "hàng về kho")
- Phương án: Giao Admin BH (thùng BH- → app Bảo hành tiếp nhận) · Trả hàng (thùng TRA- → app Đặt LK Kho xác nhận, kèm SL thực nhận) · Giao kế toán nhập kho · Giao KTV SCVP · Tiêu huỷ.
- Bắt buộc: người gửi, nhãn hàng, số thùng ≥ 1, ≥ 1 ảnh (ô số lượng cho xoá / sửa tự do khi gõ, chỉ báo lỗi lúc lưu nếu trống hoặc < 1); lý do chậm khi thùng quá SLA; lý do tiêu huỷ; mã PNK / 3TDO khi Kế toán xác nhận; lý do khi từ chối.
- Hàng BH mà KTV chưa có thùng: Kho chọn từ danh sách thùng đang có của KTV; không có thì tạo phiếu thủ công trước, bắt buộc gắn mã / đồng bộ ID thùng sau (chốt Q5).
- Người gửi "Chưa xác định" (chốt 17/12/2026): Kho chọn được khi không rõ ai gửi. Kế toán / SCVP bắt buộc chọn người gửi (KTV / Đối tác / Khách lẻ) khi Xác nhận; Giao Admin BH thì gắn mã thùng sau, hệ thống tự lấy KTV của thùng; không dùng với GS khu vực.
- App gốc lỗi / không trả lời: phiếu lưu tạm, tự đẩy lại, báo đỏ (chốt Q6). Không nhận trùng 1 mã thùng ở 2 phiếu.
- Mã yêu cầu (case SC… / mã Lada): tuỳ chọn, nhập được nhiều mã, tra thông tin qua app Bảo hành; không tìm thấy vẫn lưu (chốt 15/12/2026 "Tuỳ chọn, nhiều mã").
- Ảnh: chụp bằng camera hoặc chọn từ thư mục (chọn nhiều).
- Sửa phiếu (cả thông tin + ảnh): trong 48 giờ sau khi nhập mọi Nhân viên Kho / Điều vận thuộc miền của phiếu (phiếu trống miền: ai trong Kho cũng sửa) + Admin mọi lúc (mở rộng từ "chỉ người tạo" ngày 15/12/2026); đổi được cả phương án khi chưa gắn thùng hệ gốc và bên nhận chưa xác nhận; ghi nhật ký cũ → mới (chốt 15/12/2026).
- Chi tiết phiếu: hiện đủ thông tin nhập liệu + ảnh thu nhỏ xem ngay (không cần quyền Drive); mã thùng liên kết có link mở ở hệ gốc (app Bảo hành / app Đặt LK) (15/12/2026).
- Đối tác thiếu: Kho thêm được đối tác mới vào danh mục ngay lúc nhận / sửa phiếu (chống trùng tên), và bổ sung đối tác cho phiếu đã tạo (chốt "Cả hai", 15/12/2026).
- Lý do tiêu huỷ: chọn nhanh từ lý do dùng gần đây (mọi tài khoản, 180 ngày) hoặc gõ mới (15/12/2026).
- Phương án "GS khu vực xác nhận" (chốt 15/12/2026): thông tin như bàn giao SCVP; GS mặc định = GS chính khu vực của KTV, không có thì Kho chọn; GS xác nhận / từ chối
  (lý do) trên app Đặt LK menu "Chờ giám sát xác nhận máy từ kho"; SLA 8 giờ làm việc + vi phạm như các bước khác; kết quả tự về khovan.
- Ảnh: xem trước ảnh đã chọn; hiện tiến độ tải (%) và thành công / thất bại từng ảnh, thử lại ảnh lỗi; chỉ thêm ảnh ở Sửa phiếu vẫn lưu được (15/12/2026).
- Dừng AppSheet ngay khi chạy (chốt Q2); 5.168 phiếu AppSheet cũ chuyển sang, ảnh giữ link (chốt Q3). Không gồm kho CCDC (chốt Q8).

### 4.6 Kho gửi hàng đi (GĐ2, chốt 10/12/2026)
- Chờ gửi tách **Chờ kho in / Kho đã in** (Kho chỉ đánh dấu, chọn nhiều được), đồng bộ 2 chiều với app Bảo hành / app Đặt LK; sau gửi: Đã gửi — chờ nhận (chốt 15/12/2026).
- Danh sách lấy từ đơn hệ gốc tự đẩy sang (G1); không làm API kéo. Hệ gốc im quá 24h → cảnh báo trên màn.
- Gửi bắt buộc mã vận đơn; ảnh đóng gói không bắt buộc (G3). Kho xác nhận hộ phải qua hộp cảnh báo.
- Người thao tác ghi sang hệ gốc giữ cách cũ (G2). Nút Kho trên 2 hệ gốc giữ làm dự phòng (G4); bấm bên đó mà khovan chưa cập nhật → "Đã xử lý trên app gốc" (bắt buộc ghi chú).
- SLA gửi 8 giờ (B6 / L4), hiện đỏ khi quá.

### 4.8 Thiếu hàng từ app Đặt LK (Đợt 3, chốt 14/12/2026)
- Quyền: `thieu_hang:xem` (Kho, Điều vận, Xem báo cáo), `thieu_hang:xu_ly` (Kho); Admin cả hai.
- Kho thao tác ngay trên khovan; khovan gửi sang app Đặt LK bằng đúng email tài khoản đang đăng nhập — tài khoản đó phải là Kho đã duyệt bên app Đặt LK, không thì báo lỗi rõ. App Đặt LK nhận mới cập nhật khovan; chạy đúng luật bên đó (giải trình bắt buộc khi tiếp nhận, lý do bắt buộc khi từ chối, hàng đã về → đơn gốc tự duyệt vào phiếu, từ chối → đơn gốc tự huỷ).
- Số menu / thẻ Tổng quan = cùng nguồn + phạm vi miền với danh sách. Thông báo đẩy "Thiếu hàng mới" cho Kho cùng miền (phiếu tạo trong 24 giờ). Kéo đối chiếu 30 phút; kênh đẩy bỏ sót → báo Quản trị viên + hiện ở Kết nối hệ thống.
- KTV báo nhận thiếu (NTH, 15/12/2026): menu riêng; chi tiết có bảng dòng hàng; Kho Xác nhận thiếu (sửa SL thực nhận từng dòng + chọn Gửi bù / Hoàn tiền) hoặc Từ chối (ghi chú bắt buộc). Bước Kế toán vẫn trên app Đặt LK.

### 4.9 Nhánh menu "Tất cả" theo tình trạng (chốt 16/12/2026)
- Giao nhận, Gửi đi, Thiếu hàng: mục Tra cứu chia Đang tồn / Tồn quá hạn / Đã xong / Bị từ chối – Tiêu huỷ (Giao nhận) hoặc Đã huỷ (Gửi đi, Thiếu hàng) / Tất cả; số đếm cạnh Đang tồn, Tồn quá hạn.
- "Quá hạn" lấy theo SLA của hệ gốc (app Đặt LK); bước không có SLA hệ gốc dùng mốc khovan (Kế toán / SCVP 24h, phiếu trả BH 8h). Bảng có cột "Quá hạn SLA"; luồng mốc chi tiết tô vàng mốc quá hạn, không ghi chữ dưới mốc.
- Bộ lọc / sắp xếp / khoảng ngày người dùng đang chọn được giữ khi mở chi tiết rồi quay lại (trong phiên trình duyệt).

### 4.10 Giải trình tồn / quá SLA (chốt 16/12/2026)

- SLA lấy nguyên của hệ gốc (app Đặt LK: vi phạm `sla_buoc`; app Bảo hành: SLA từng bước, giờ làm việc); bước riêng của khovan (Kế toán / SCVP) = 24h.
- Ai giải trình: **Kho** (Kho tiếp nhận thiếu hàng, Kho xuất hàng, Kho xác nhận trả hàng; bước 2 / 10 / 11B app Bảo hành), **Kế toán**, **SCVP**; GS giải trình trên app Đặt LK (khovan chỉ hiện trạng thái).
- Màn `/giai-trinh`: Chờ tôi giải trình (số đỏ) · Chờ giải trình · Tồn CEO · Đã giải trình — còn tồn · Lịch sử · Tất cả; bảng Excel, tick nhiều việc cùng hệ → giải trình hàng loạt. Màn chi tiết Giao nhận / Gửi đi / Thiếu hàng / Đơn hàng hiện dải "Quá SLA" + nút Giải trình.
- Bước 2 app Bảo hành "Vận chuyển về Kho" chỉ theo dõi (chốt 17/12/2026: không ai giải trình, không bắt lý do chậm khi nhận). Bấm 1 dòng: mở chi tiết nếu có trên khovan, không thì tấm "Chi tiết việc".
- Bắt buộc: lý do, lỗi thuộc về, nội dung ≥ 5 ký tự; app Bảo hành bắt buộc bằng chứng (chữ hoặc ảnh) khi không phải "Lỗi của tôi"; ảnh ≤ 5.
- Quá SLA chưa giải trình → thao tác tiếp của vai trò đó bị chặn, tấm giải trình tự mở; giải trình xong thao tác tự chạy lại.
- Giải trình ghi ngược về hệ gốc (báo cáo vi phạm / Tồn CEO bên đó vẫn là 1 nguồn).

### 4.7 Thông báo đẩy theo vai trò (chốt 14/12/2026)
- Mỗi người tự bật trên từng máy ở tấm **Tài khoản** (Bật thông báo / Gửi thử / Tắt trên máy này); sau đăng nhập nhắc 1 lần nếu máy chưa bật ("Để sau" = không nhắc lại trên máy đó). Vai trò Xem báo cáo không được nhắc.
- Báo tức thì từng phiếu, bấm thông báo mở đúng màn: phiếu chờ gửi mới / hàng sắp về (Kho + Điều vận cùng miền), phiếu chờ Kế toán / SCVP (đúng vai, cùng miền), phiếu của mình lỗi / chưa đẩy được sau 3 lần / bị từ chối (người Kho nhận hàng), kết nối hệ gốc lỗi (Quản trị viên). Cùng mã phiếu thì thông báo mới thay thông báo cũ.
- Trình duyệt không hỗ trợ / iPhone chưa cài app / quyền bị chặn / hệ thống chưa có khoá → hiện hướng dẫn tương ứng, không có nút bật.

### 4.5 Báo cáo tháng
- Chọn tháng có dữ liệu; tháng đã qua là số chốt, tháng hiện tại là số tạm tính.

## 5. Yêu cầu phi chức năng

- Chạy trên Cloudflare (Workers + D1 + KV), một domain duy nhất `khovan.dichvu3t.workers.dev`.
- Cài được như app trên Android / iPhone (PWA); service worker không cache dữ liệu API.
- Giao diện dùng tốt trên điện thoại: không tràn ngang, không tự phóng to khi gõ, vẫn cho người dùng tự zoom.
- Quyền đọc từ DB mỗi request; API key mỗi bên riêng; webhook ký HMAC.
- Thao tác chống bấm trùng; gọi hệ ngoài có timeout 10 giây.
- Phát hành bắt buộc qua `npm run release` (commit trước deploy, tăng phiên bản +0.001, kiểm tra bản đang chạy sau deploy).

## 6. Chưa đáp ứng quy tắc chung mới (còn lại sau 07/12/2026)

- (Đã xong 14/12/2026) Mọi màn cũ đã chuyển sang bảng Excel dùng chung / luồng ngang / thanh việc; màn Nhận hàng cũ `/shipments/receive` bỏ (chuyển hướng Giao nhận › Nhận hàng).
- Kết nối hệ thống (đã xử lý 14/12/2026): nút thao tác chuyển hết xuống thanh việc đáy, thao tác trên thẻ hệ đang chọn.
