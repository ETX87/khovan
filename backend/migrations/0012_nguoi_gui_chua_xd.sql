-- 0012 (17/12/2026) — chủ hệ thống: "trong danh sách chọn KTV thêm lựa chọn 'Chưa xác định' => vì nhiều thùng hàng về không xác định được người gửi.
-- khi Admin BH hoặc nv sửa chữa, kế toán xác nhận sẽ bắt phải chọn lại xem thùng hàng của ai gửi khi xử lý".
-- 1 = Kho nhận mà chưa rõ người gửi (sender_name = 'Chưa xác định', sender_ma NULL). Về 0 khi: Kế toán / SCVP xác nhận (bắt buộc chọn người gửi),
-- Kho gắn mã thùng BH- (lấy KTV của thùng), hoặc Kho sửa phiếu chọn người gửi thật.
ALTER TABLE shipments ADD COLUMN nguoi_gui_chua_xd INTEGER NOT NULL DEFAULT 0;
