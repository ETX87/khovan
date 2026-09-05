# Quy tắc làm việc cho dự án này

Các quy tắc dưới đây áp dụng cho MỌI phiên làm việc (Claude Code) trên dự án
"Quản lý hàng về Kho". Đọc và tuân thủ trước khi thực hiện bất kỳ thay đổi nào.

## 1. Commit trước khi deploy + đánh số phiên bản

- **Không bao giờ deploy khi cây git còn thay đổi chưa commit.** Trước mỗi lần
  deploy (backend, frontend, hoặc cả hai), phải đảm bảo `git status` sạch.
- **Mỗi lần deploy tăng version thêm 0.001** (vd `1.000` → `1.001` → `1.002`...).
  Version bắt đầu từ `1.000`.
- Cơ chế cụ thể (nguồn version dùng chung hay riêng backend/frontend, script tự
  động hoá, hiển thị ở đâu) — xem `scripts/release.mjs` và file `VERSION` ở gốc
  repo một khi đã được thiết lập. Nếu chưa thấy các file này, HỎI LẠI người
  dùng trước khi tự bịa ra cơ chế, đừng đoán.

## 2. Khám phá đầy đủ trước khi triển khai — không tự đoán

- Trước khi triển khai/deploy bất kỳ thay đổi nào, phải chủ động rà soát lại
  toàn bộ vấn đề liên quan (ảnh hưởng tới schema, API đang dùng, webhook đang
  chạy, quyền hạn, dữ liệu thật...) cho đến khi thực sự hiểu rõ.
- Bất kỳ điểm nào không chắc chắn, hoặc có ≥2 cách hiểu hợp lý khác nhau: HỎI
  LẠI người dùng bằng câu hỏi cụ thể. Không tự quyết định, không tự đoán ý,
  không âm thầm chọn một phương án rồi làm luôn.
- Ngoại lệ: các lựa chọn nhỏ, không ảnh hưởng kiến trúc/dữ liệu/bảo mật (đặt
  tên biến, câu chữ UI, thứ tự field trong form...) vẫn có thể tự quyết để
  không làm chậm tiến độ — trừ khi người dùng nói rõ muốn được hỏi cả những
  việc này.

## 3. Luôn lập kế hoạch chi tiết trước khi làm

- Với bất kỳ công việc nào không phải sửa 1 dòng nhỏ, hiển thị kế hoạch cụ thể
  (các bước sẽ làm, file sẽ đụng tới, rủi ro) trước khi bắt tay thực hiện.
- Với thay đổi lớn/ảnh hưởng kiến trúc, cân nhắc dùng chế độ Plan (EnterPlanMode)
  để người dùng duyệt kế hoạch trước khi code.

## 4. Tự phản biện trước khi chốt

- Sau khi đưa ra một nhận định, một lỗi phát hiện được, hoặc một đề xuất giải
  pháp — phải tự đặt câu hỏi phản biện lại nhận định đó (Liệu có đúng không?
  Có cách hiểu khác không? Có bỏ sót gì không?) rồi mới trình bày kết luận
  cuối cùng cho người dùng. Không trình bày kết luận đầu tiên như thể nó chắc
  chắn đúng mà chưa tự kiểm tra lại.

---

*Các quy tắc này do người dùng yêu cầu thiết lập ngày 2026-09-05, áp dụng lâu
dài cho dự án, không phải yêu cầu một lần.*
