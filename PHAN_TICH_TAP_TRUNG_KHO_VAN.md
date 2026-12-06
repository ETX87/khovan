# PHÂN TÍCH — Tập trung công việc Kho vận về 1 app (khovan)

> Lập ngày 2026-12-06. Tài liệu phân tích để chốt phương án, CHƯA triển khai code.
> Nguồn: code + `TONG_HOP_LOGIC.md` của các dự án trong `QLBH 3T` (bản khớp GitHub ETX87 ngày 06/12), dữ liệu production của khovan (chỉ đọc),
> Google Sheet AppSheet "Database hàng về kho" (5.167 phiếu `QLKHO-…`, 30/01 → 05/12/2026). Không ghi tên / email cá nhân.

**Mục tiêu (chủ hệ thống, 06/12/2026):** *"là nơi tập trung tất cả công việc của kho vận trên tất cả các dự án hiện có về chung 1 app, chỉ cần
thao tác trên app này, kho vận không cần đăng nhập app khác vẫn có đủ chức năng và công cụ."*

---

## 0. Kết luận nhanh

1. **Kho đang phải dùng 3–4 nơi:** AppSheet "hàng về kho" (ghi nhận mọi kiện về), app Bảo hành đổi trả `suachua` (tiếp nhận thùng, gửi phiếu trả),
   app Đặt linh kiện `linhkien` (thiếu hàng, gửi phiếu xuất, nhận hàng trả), EO Mua hàng (theo dõi hàng NCC về). khovan hiện **chưa được dùng thật**
   (0 phiếu nhập tay, 6 thao tác người dùng, lần cuối 09/09).
2. **Kho đang nhập 2 lần cho hàng bảo hành (suy ra từ dữ liệu, cần xác nhận với Kho):** từ 11/2026 Admin BH ngừng xác nhận trên AppSheet
   (tháng 12: 89/89 phiếu "Đang chờ"), nhiều khả năng vì đã chuyển sang app Bảo hành; Kho vẫn ghi phiếu AppSheet hằng ngày, đồng thời app Bảo hành
   vẫn yêu cầu Kho bấm tiếp nhận thùng. Đây là chỗ "1 lần thao tác" cần gộp đầu tiên.
3. **Kênh nối khovan ↔ 2 app gốc đang đứt từ 27/11/2026:** app Đặt linh kiện bật `KHOVAN_TAM_DUNG="1"` sau lỗi khoá 401; app Bảo hành cũng không
   đẩy gì sang từ cùng thời điểm (chưa xác minh nguyên nhân, nhiều khả năng cùng vụ đổi khoá).
4. **Hướng đổi so với quyết định 10/09/2026:** lúc đó chốt khovan chỉ là "trung gian tiếp nhận thông tin", Kho bấm link sang hệ gốc xử lý. Mục tiêu mới
   ngược lại: Kho thao tác ngay trên khovan, khovan gọi API hệ gốc. **Chủ hệ thống đã chốt bỏ hướng 10/09 (06/12/2026, Q1).**
5. API đối tác mà 2 app gốc mở cho khovan **mới phủ khoảng 1/3 việc của Kho** (chi tiết mục 2). Muốn Kho "không cần đăng nhập app khác" thì phải
   mở thêm API ở cả 2 app gốc — tức là triển khai **song song 2 bên**, mỗi việc chuyển sang phải sửa cả hệ gốc lẫn khovan.

---

## 1. Hiện trạng các hệ

| Hệ | Kho làm gì ở đó | Nối với khovan hiện nay |
|---|---|---|
| **AppSheet "Database hàng về kho"** | Ghi nhận mọi kiện hàng về: loại đối tượng, người gửi, máy / LK, tình trạng, nhãn hàng, số thùng, phương án xử lý, ảnh (1–10), ĐVVC, mã quét, chi phí | Không nối |
| **App Bảo hành đổi trả** (`suachua`) | Tiếp nhận thùng KTV gửi về, báo sự cố, từ chối thùng chưa về, huỷ / mở lại thùng, in + đóng gói + gửi phiếu trả, xử lý khiếu nại không nhận được, giải trình quá SLA | Đẩy thùng `BH-` / phiếu trả `TR-` sang khovan; khovan gọi lại 5 API hành động. **Không đẩy gì từ 27/11** |
| **App Đặt linh kiện** (`linhkien`) | Ticket thiếu hàng (TLK / THB), KTV báo nhận thiếu (NTH), in / gửi phiếu xuất (PMH / PCN / PTL), hàng trừ kho, nhận hàng trả (TRA), giải trình vi phạm SLA | Đẩy PXK, TRA, TLK sang khovan; khovan gọi lại 3 API. **Tạm dừng từ 27/11** |
| **EO Mua hàng** | Vai trò Kho (`la_nv_kho`) theo dõi hàng NCC về kho mình phụ trách ("Việc của tôi"); giai đoạn G7 Nhập kho | Không nối |
| **CCDC 3T** | Thủ kho công cụ dụng cụ (nhập / xuất / chuyển kho / cấp phát, xác nhận nhận) — kho văn phòng, nghiệp vụ khác kho linh kiện | Không nối |
| DVBH, Khiếu nại, Vi phạm KTV, Phân tích tồn kho, Thư ký mua hàng | Không có việc của Kho (DVBH chỉ hiển thị tiến độ Kho nhận / Kho gửi lấy từ app Bảo hành) | — |

Số liệu khovan production (đến 27/11): tháng 11 nhận 647 TLK, 628 PMH, 517 TR, 490 PCN, 562 BH, 170 TRA. Toàn bộ TLK để "Chờ nhận" vì khovan
không có màn xử lý ticket thiếu hàng.

---

## 2. Danh sách nhiệm vụ, cảnh báo, tác vụ của Kho trên các hệ

Cột **API cho khovan**: ✅ đã có API đối tác để khovan gọi thay Kho · ⚠ có nhưng thiếu tham số / thiếu bước · ❌ chưa có.

### 2.1 App Bảo hành đổi trả (`suachua`) — theo miền Bắc / Nam

| # | Nhiệm vụ | Khi nào xuất hiện | SLA (giờ làm việc) / cảnh báo | API cho khovan |
|---|---|---|---|---|
| B1 | **Tiếp nhận thùng** KTV gửi về (mức thùng, có thể trái miền) | Thùng "Đang gửi về Kho" | 56h, cảnh báo vàng từ 40h; quá hạn bắt lý do chậm | ⚠ có `tiep-nhan` + lý do chậm; chưa có đổi miền |
| B2 | Báo sự cố khi nhận (móp, thiếu…) — vẫn tiếp nhận | Cùng B1 | — | ❌ |
| B3 | Từ chối "⛔ Chưa nhận được" (lý do bắt buộc) → thùng về nháp KTV | Thùng đang về nhưng chưa thấy hàng | — | ❌ |
| B4 | Huỷ thùng / mở lại / gửi lại | Thùng không về; tự huỷ sau 10 ngày | — | ❌ |
| B5 | Thùng bị Admin BH từ chối — Kho / KTV phản hồi | Admin từ chối thùng | 8h; quá 7 ngày tự huỷ | ❌ |
| B6 | **In phiếu, đóng gói, gửi trả** KTV (mã vận đơn) | Kế toán duyệt phiếu trả | 8h | ✅ `dong-goi`, `gui` |
| B7 | Kết thúc không gửi (trừ công nợ) | Phiếu trả không cần gửi | — | ✅ |
| B8 | Kho xác nhận hộ kết thúc (KTV không phản hồi) | Đã gửi, KTV im lặng | — | ✅ |
| B9 | Đánh giá khiếu nại "không nhận được" | KTV báo không nhận được hàng trả | 8h | ❌ |
| B10 | Đẩy ngược phiếu trả lên nhầm | Phiếu đã duyệt nhưng sai | — | ❌ |
| B11 | Giải trình quá SLA bước Kho (đồng thời đẩy việc sang App Nhiệm vụ eOffice) | Quá SLA, chưa giải trình | gấp khi quá 3 × SLA | ❌ |
| B12 | Theo dõi thùng tồn (thanh "⏱ Tồn": <1 · 1–2 · 2–3 · >3 ngày) | Luôn | — | ❌ (chỉ có API nội bộ) |

### 2.2 App Đặt linh kiện (`linhkien`) — theo khu vực, Kho lọc thêm nhóm linh kiện

| # | Nhiệm vụ | Khi nào xuất hiện | SLA / cảnh báo | API cho khovan |
|---|---|---|---|---|
| L1 | **Ticket thiếu hàng (TLK)**: tiếp nhận, cập nhật ngày dự kiến, chuyển Mua hàng, **hàng đã về**, từ chối (lý do bắt buộc) | Đơn "Chờ hàng" | SLA "Kho tiếp nhận thiếu hàng"; nhãn đỏ **"EO báo đã về x/y"** (Kho kiểm thực tế rồi bấm) | ❌ |
| L2 | Ticket thiếu hàng bảo hành (THB) cho đơn Đổi mới | App Bảo hành gửi | như L1 | ❌ |
| L3 | **KTV báo nhận thiếu (NTH)**: Kho kiểm → gửi bù / hoàn tiền | KTV báo | — | ❌ |
| L4 | **Gửi phiếu xuất cho KTV** (mã vận đơn + ghi chú) / Hàng trừ kho / Kho đã kết thúc | Kế toán chốt phiếu | SLA "Kho xuất hàng" | ✅ `log` |
| L5 | Đóng gói phiếu xuất (ảnh) | Như L4 | — | ✅ `dong-goi` |
| L6 | **Nhận hàng trả**: Kho xác nhận (sửa SL thực nhận) → QC → Kế toán chốt PTL → Kho nhận hàng trả | KTV gửi trả `TRA-` | 8h mỗi bước; tự huỷ (chỉ hiển thị) sau 10 ngày chờ Kho | ⚠ `kho-xac-nhan` có nhưng không nhận SL thực nhận, không lý do chậm, không báo QC |
| L7 | Đẩy lại đơn / ticket bị huỷ nhầm (trong 24h) | Bị huỷ / từ chối | 24h | ❌ |
| L8 | Giải trình vi phạm SLA, "Tồn CEO" | Quá SLA | — | ❌ |

### 2.3 EO Mua hàng

| # | Nhiệm vụ | API cho khovan |
|---|---|---|
| E1 | Theo dõi hàng NCC sắp về / đã về theo kho phụ trách (PO `3TDO-…`, ngày dự kiến, SL thiếu) | ⚠ có API đọc theo mã (`/api/partner/theo-id`, đang dùng cho app LK), chưa có danh sách "hàng sắp về kho X" |
| E2 | G7 Nhập kho (Kho / Kế toán) — hiện chỉ đo đúng / trễ, ngày về lấy từ phiếu nhập AMIS | ❌ (không cần thao tác, chỉ đối chiếu) |

### 2.4 AppSheet "hàng về kho" — sẽ thay bằng chức năng Giao nhận tại kho (mục 4)

| # | Nhiệm vụ | Ai xác nhận tiếp |
|---|---|---|
| A1 | Ghi nhận kiện về + phương án "Giao Admin BH" | Admin BH (đã chuyển sang app Bảo hành từ 11/2026) |
| A2 | Phương án "Giao KTV SCVP" (chủ yếu máy) | Đội SCVP xác nhận trên AppSheet |
| A3 | Phương án "Giao kế toán nhập kho" (hàng đối tác / NCC) | Kế toán xác nhận, ghi mã phiếu nhập `PNK…` hoặc mã PO `3TDO-…` |
| A4 | Phương án "Tiêu huỷ" | Không ai xác nhận |

### 2.5 Cảnh báo tổng hợp Kho cần thấy ở 1 chỗ

Thùng BH sắp / quá SLA tiếp nhận (40h / 56h) · thùng tồn > 3 ngày · phiếu trả BH chờ gửi quá 8h · khiếu nại không nhận được · TLK "EO báo đã về"
mà chưa bấm hàng về · TLK chờ tiếp nhận · NTH chờ kiểm · phiếu xuất LK chờ gửi quá SLA · hàng trả chờ Kho xác nhận quá 8h · kiện đã nhận chờ Kế toán /
SCVP / Admin xác nhận quá 24h · việc quá SLA chưa giải trình (2 app).

---

## 3. Phân tích triển khai song song 2 bên

### 3.1 Nguyên tắc đề xuất

1. **Hệ gốc vẫn là nguồn dữ liệu chuẩn** (trạng thái, SLA, công nợ, tồn). khovan là **bàn làm việc của Kho**: hiện hàng đợi + nút thao tác, mỗi nút gọi
   API hệ gốc, **hệ gốc trả OK mới ghi** bên khovan (đúng nguyên tắc đang chạy).
2. **Song song 2 bên trong thời gian chuyển đổi:** hệ gốc vẫn giữ nút cho Kho (không tắt ngay). Kho bấm ở bên nào thì bên kia cũng phải thấy
   kết quả → hệ gốc báo trạng thái về khovan sau mỗi thay đổi (đã có `POST /api/v1/inbound/orders/:code/status`, cần mở rộng nhiều trạng thái hơn).
3. **Danh sách việc lấy theo kiểu kéo (pull) làm chuẩn, đẩy (push) để cập nhật nhanh:** mỗi hệ gốc mở 1 API "việc Kho đang chờ" (theo miền / khu vực).
   khovan hỏi định kỳ (vd 5 phút) + khi Kho mở màn → đồng bộ lại. Lý do: vụ 27/11 cho thấy chỉ dựa vào push thì đứt là mất việc mà không ai biết.
4. **Mỗi API hành động idempotent** (gọi lại không làm 2 lần), trả lỗi rõ để Kho xử lý (vd thiếu lý do chậm → khovan hiện ô nhập lý do).
5. **Người thao tác:** khovan gửi email Kho đang đăng nhập; hệ gốc ghi lịch sử / KPI / SLA cho đúng người. Tài khoản Kho phải tồn tại ở hệ gốc
   (cùng email Google) để KPI & giải trình không bị mất. Phân quyền Kho trên khovan theo **miền** (khớp app Bảo hành) + **khu vực / nhóm LK** (khớp app LK).
6. **Khoá API:** dùng chung quy trình kho khoá `etx87-khoa` cho cả 2 chiều; mỗi lần đổi khoá phải cập nhật khovan cùng lúc + khovan có màn
   "Kiểm tra kết nối" báo đỏ khi hệ gốc trả 401 (tránh lặp lại 27/11).

### 3.2 Việc phải làm ở mỗi bên

| Hạng mục | App Bảo hành | App Đặt linh kiện | EO | khovan |
|---|---|---|---|---|
| Bật lại kênh nối + đồng bộ khoá | Kiểm tra lỗi đẩy từ 27/11 | Tắt `KHOVAN_TAM_DUNG` | — | Cập nhật khoá, màn kiểm tra kết nối |
| API "việc Kho đang chờ" | ❌ cần làm (B1, B5, B6, B9, B11, B12) | ❌ cần làm (L1–L8) | ⚠ danh sách hàng sắp về theo kho | Hàng đợi chung + cảnh báo (mục 2.5) |
| API hành động còn thiếu | B2, B3, B4, B5, B9, B10, B11, đổi miền | L1, L2, L3, L7, L8; sửa L6 (SL thực nhận, lý do chậm, báo QC) | — | Nút + form tương ứng |
| Báo trạng thái về khovan | Mở rộng (mọi bước Kho) | Mở rộng | — | Nhận + cập nhật hàng đợi |
| Tài khoản / quyền Kho | Khớp email, miền | Khớp email, khu vực | Khớp email, kho | Đồng bộ danh sách Kho |

### 3.3 Thứ tự đề xuất (mỗi giai đoạn chạy song song, hệ gốc giữ nút cũ đến khi Kho quen)

| Giai đoạn | Nội dung | Ghi chú |
|---|---|---|
| GĐ0 | Bật lại kênh nối, đồng bộ khoá, màn kiểm tra kết nối, dọn hàng đợi cũ (TLK pending từ 9–11) | Bắt buộc trước mọi việc |
| **GĐ1** | **Giao nhận tại kho 1 lần thao tác** (mục 4) — thay AppSheet; nhận hàng BH → tiếp nhận thùng app Bảo hành; nhận hàng trả → Kho xác nhận app LK | Lợi ích lớn nhất: bỏ nhập 2 lần |
| GĐ2 | Gửi đi: phiếu trả BH (B6–B8), phiếu xuất LK (L4–L5) — bỏ cơ chế "tạm ẩn, bấm link" cho họ PXK | API đã có phần lớn |
| GĐ3 | Thiếu hàng (L1–L3) + hàng sắp về từ EO (E1) | Cần API mới bên app LK |
| GĐ4 | Ngoại lệ & giải trình (B2–B5, B9–B11, L7–L8), báo cáo Kho tổng hợp | Nhiều API nhỏ |

---

## 4. Chức năng "Giao nhận hàng tại kho" — 1 lần thao tác

### 4.1 Dữ liệu AppSheet hiện tại (5.167 phiếu)

- Khoảng **520–590 phiếu / tháng**, vẫn dùng hằng ngày (05/12 vẫn có phiếu). 6 người tạo (Kho), 10 người xác nhận.
- **Loại đối tượng:** KTV 77% · Đối tác 23% · Khách lẻ ~0. **Hàng:** Linh kiện 70% · Máy 30%. **Tình trạng:** Cũ 97% · Mới 3% · Xác 0,2%.
- **Nhãn hàng:** Karofi 83%, còn lại ~20 nhãn (Mishio Kachi, Fandi, Sanaky, Cuckoo…). **Người gửi:** 268 giá trị (KTV dạng "(mã) KTV Tỉnh - Tên" khớp danh bạ KTV; đối tác dạng tên hãng / "Kho ĐMX MB"…).
- **Số thùng:** 1 thùng 93%, tối đa 18. **Ảnh:** 1–10 ảnh / phiếu (phần lớn 1–3). **Mã quét** có ở 18% phiếu (mã vận đơn Viettel Post, `FX…`, `…NT…`, mã bưu điện `CE…VN`). **Chi phí** có ở 23%.
- **ĐVVC:** "Đối tác" 55% · VT post 45%. **Tốc độ:** "Dưới 24h" 72% / "Quá 24h" 28% = từ lúc Kho tạo đến lúc bên nhận xác nhận.

| Phương án xử lý | Số phiếu | Ai gửi | Xác nhận tiếp | Ghi chú xác nhận |
|---|---|---|---|---|
| Giao Admin BH | 3.695 (72%) | KTV | Admin BH (3.274 đã, 74 từ chối) | "Đã / Chưa tạo đơn trên Appsheet BH" ~50/50; **từ 11/2026 không còn ai xác nhận ở đây** |
| Giao KTV SCVP | 711 (14%) | Đối tác 516, KTV 195 — gần như toàn **máy** | SCVP (527 đã) | — |
| Giao kế toán nhập kho | 673 (13%) | Đối tác 615 | Kế toán (658 đã, 15 từ chối) | mã phiếu nhập `PNK…BN` hoặc mã PO `3TDO-…`; 383 phiếu bật "Theo dõi xác" |
| Tiêu huỷ | 87 (2%) | KTV | Không ai | — |

**Không thấy phương án "trả hàng"** trong AppSheet → hàng KTV trả linh kiện tồn (luồng TRA bên app LK) hiện có thể Kho chỉ xử lý trên app LK, hoặc đang
lẫn trong "Giao kế toán nhập kho" từ KTV (58 phiếu). Cần chủ hệ thống xác nhận (Q4).

### 4.2 Luồng đề xuất — Kho chỉ làm 1 lần

```
Kho quét mã (mã thùng BH- / TRA- in trên thùng, hoặc mã vận đơn) — hoặc chọn người gửi nếu không có mã
  → khovan tra song song: app Bảo hành (thùng đang gửi về) · app LK (thùng trả hàng chờ Kho) · EO (PO sắp về) · lịch sử khovan
  → hiện 1 form duy nhất, điền sẵn những gì tra được, Kho bổ sung: số thùng, tình trạng, ảnh, ghi chú, (lý do chậm nếu quá SLA)
  → Kho bấm "Nhận hàng" 1 lần → khovan tự đẩy đúng nơi:
```

| Trường hợp (tự nhận diện) | Phương án | khovan làm gì khi Kho bấm "Nhận hàng" | Bên nhận làm tiếp |
|---|---|---|---|
| **Hàng bảo hành** — khớp thùng `BH-` đang gửi về | Giao Admin BH | Gọi app Bảo hành **tiếp nhận thùng** (kèm lý do chậm / báo sự cố / đổi miền nếu có) → thùng sang "Kho đã nhận, chờ Admin BH" | Admin BH xác nhận nhận từ Kho **trên app Bảo hành** (đã làm vậy từ 11/2026); trạng thái báo ngược về khovan |
| Hàng bảo hành **không khớp mã quét** | Giao Admin BH | Chốt Q5: Kho **chọn từ danh sách thùng đang gửi về của KTV đó** (theo người gửi) → tiếp nhận như dòng trên | — |
| KTV **không có thùng nào** trên app (hàng về không phát sinh từ hệ thống nội bộ) | Giao Admin BH | Chốt Q5: Kho **tạo phiếu thủ công trước**, phiếu mang cờ "thiếu mã thùng"; về sau phải nhập mã thùng hoặc đồng bộ ID thùng cho đủ — khovan liệt kê + cảnh báo các phiếu còn thiếu | Khi đã gắn mã thùng → khovan gọi tiếp nhận thùng như thường |
| **Hàng trả** — khớp thùng `TRA-` chờ Kho xác nhận | Trả hàng | Gọi app LK **Kho xác nhận** (kèm SL thực nhận từng dòng) → đơn sang "Chờ QC xác nhận" + báo QC | QC kiểm trên app LK; báo ngược `received` / `qc_rejected` |
| Hàng đối tác / NCC — khớp PO `3TDO-` (hoặc chọn tay) | Giao kế toán nhập kho | Ghi phiếu + tạo việc cho Kế toán (ticket phòng ban Kế toán) | Kế toán xác nhận **trên khovan** bằng mã `PNK…` / `3TDO-…` (hoặc từ chối có lý do) |
| Máy về cho đội sửa chữa văn phòng | Giao KTV SCVP | Ghi phiếu + ticket phòng ban SCVP | SCVP xác nhận / từ chối trên khovan |
| Hàng huỷ | Tiêu huỷ | Ghi phiếu + ảnh (bắt buộc ≥1) + lý do | Không ai duyệt (chốt Q7) |

Gộp 1 lần = **Kho không phải mở app Bảo hành / app LK / AppSheet để bấm lại**; bên nhận (Admin BH, QC) vẫn làm việc của họ trên app của họ.

### 4.3 Dữ liệu cần thêm vào khovan (so với schema hiện tại)

| Trường AppSheet | khovan hiện có | Cần thêm |
|---|---|---|
| Loại đối tượng (KTV / Đối tác / Khách lẻ) | — | `loai_doi_tuong` |
| Người gửi | `sender_name`, bảng `senders` (KTV đồng bộ + tay) | Bật lại đồng bộ KTV; thêm danh sách đối tác gửi hàng |
| Phân loại hàng hóa (Máy / LK) | `goods_type` (4 giá trị) | Giữ, khớp 2 giá trị chính |
| Tình trạng (Cũ / Mới / Xác) | `item_condition` | Giữ |
| Nhãn hàng | `brand_id` | Nhập sẵn ~20 nhãn |
| Số lượng thùng | — | `so_thung` |
| Mã PO | `po_eo_code` | Tra EO |
| **Phương án xử lý** | — (chỉ có ticket phòng ban) | `phuong_an` + quy tắc tự chọn theo nhận diện |
| Theo dõi xác | — | `theo_doi_xac` |
| Trạng thái Admin BH / Kế toán / SCVP | ticket `handover_tickets` | Dùng ticket theo phương án |
| ĐVVC, mã vận chuyển, quét mã | `carrier_name`, `tracking_code` | Danh sách ĐVVC |
| Chi phí | `shipping_cost` | Giữ |
| Ảnh 1–10 | `attachments` (Google Drive) | Cho chọn nhiều ảnh 1 lần, tối đa 10 |
| Mã liên kết / ghi chú xác nhận | `response_note` của ticket | Ô mã `PNK` / `3TDO` riêng |
| Miền (Bắc / Nam) | — | `mien` theo kho của người thao tác |

Thay đổi schema phải có migration chạy trên D1 production (hiện chưa có cơ chế — làm cùng GĐ0).

### 4.4 Quy tắc & cảnh báo

- Bắt buộc: loại đối tượng, người gửi, máy / LK, tình trạng, nhãn hàng, số thùng ≥ 1, phương án, ≥ 1 ảnh.
- Quét trùng mã đã nhận → báo "đã nhận lúc … bởi …", không tạo phiếu mới.
- Hệ gốc từ chối (sai trạng thái, thiếu lý do chậm) → hiện lỗi + ô bổ sung, **không ghi nhận nửa vời**.
- Hệ gốc không trả lời (mạng / khoá) → phiếu vẫn lưu ở khovan trạng thái "chưa đẩy được", tự thử lại + báo đỏ (chốt Q6). Lỗi nghiệp vụ (sai trạng thái, thiếu lý do chậm) vẫn báo ngay để Kho sửa.
- Cảnh báo kiện chờ bên nhận xác nhận quá 24h (khớp chỉ số "Tốc độ" AppSheet đang dùng).

---

## 5. Câu hỏi cần chủ hệ thống chốt

| # | Câu hỏi | Vì sao cần |
|---|---|---|
| Q1 | Bỏ hướng 10/09 ("khovan chỉ trung gian, Kho bấm link sang hệ gốc"), chuyển hẳn sang "Kho thao tác trên khovan"? | **ĐÃ CHỐT 06/12/2026: "Đồng ý, bỏ hướng cũ"** — Kho thao tác trên khovan, khovan gọi API hệ gốc; 2 app gốc mở thêm API theo mục 3.2 |
| Q2 | Thời gian chạy song song: hệ gốc giữ nút cho Kho bao lâu, AppSheet dừng khi nào? | **ĐÃ CHỐT 06/12: "Dừng AppSheet ngay"** — ngày chạy GĐ1 là ngày Kho ngừng ghi AppSheet; nút Kho trên 2 app gốc vẫn giữ để dự phòng |
| Q3 | Có chuyển 5.167 phiếu AppSheet cũ sang khovan không? | **ĐÃ CHỐT 06/12: chuyển dữ liệu, ảnh giữ link** tới thư mục AppSheet cũ (không chép ảnh) |
| Q4 | "Hàng gửi về trả hàng" = thùng `TRA-` của app Đặt linh kiện? | **ĐÃ CHỐT 06/12: chỉ thùng `TRA-`** |
| Q5 | Hàng BH về mà KTV **chưa tạo thùng** trên app Bảo hành? | **ĐÃ CHỐT 06/12:** *"Cho phép kho chọn từ danh sách thùng đang có của ktv. nếu không có cho phép tạo thủ công trước nhưng sẽ yêu cầu sau này nhập mã hoặc đồng bộ ID thùng cho đủ. => vì vẫn có nhiều trường hợp hàng về không phát sinh từ hệ thống nội bộ"* |
| Q6 | Khi app gốc lỗi / không trả lời? | **ĐÃ CHỐT 06/12: lưu tạm, tự đẩy lại** |
| Q7 | Tiêu huỷ ai duyệt? Kế toán / SCVP xác nhận ở đâu? | **ĐÃ CHỐT 06/12:** Kế toán + SCVP **xác nhận trên khovan** (thêm vai trò); Tiêu huỷ **không duyệt, bắt buộc ảnh** |
| Q8 | Có gồm kho CCDC không? | **ĐÃ CHỐT 06/12: không gồm CCDC** |
| Q9 | Bắt đầu từ GĐ1 (Giao nhận tại kho) như đề xuất? | Thứ tự triển khai |
