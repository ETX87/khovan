-- 14/12/2026 (chủ hệ thống: "rút gọn tên nguồn gửi"): tên hiển thị ngắn của 2 hệ gốc — thay "gui-bao-hanh-linh-kien (Worker suachua)" /
-- "linh-kien-app (đồng bộ KTV)" trên luồng ngang, bảng, chi tiết. Chỉ đổi cột name (mã code giữ nguyên, mọi chỗ khác tra theo code).
UPDATE external_systems SET name = 'App Bảo hành' WHERE code = 'suachua';
UPDATE external_systems SET name = 'App Đặt LK' WHERE code = 'linh_kien_app';
