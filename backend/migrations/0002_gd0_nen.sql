-- 0002 (2026-12-07) GĐ0 - nền cho việc tập trung Kho vận (xem KE_HOACH_GD0_GD1.md mục 2).
-- Chỉ ADD COLUMN / INSERT, không xoá dữ liệu.

-- Vai trò mới: Kế toán xác nhận nhập kho, KTV SCVP xác nhận nhận máy (chốt Q7). Kho thêm quyền giao nhận.
INSERT OR IGNORE INTO roles (id, name, label, permissions) VALUES
  ('role_ke_toan', 'ke_toan', 'Kế toán', '["shipments:read","giao_nhan:xem","giao_nhan:xac_nhan_ke_toan","reports:view"]'),
  ('role_scvp', 'scvp', 'KTV SCVP', '["shipments:read","giao_nhan:xem","giao_nhan:xac_nhan_scvp","reports:view"]');
UPDATE roles SET permissions = '["shipments:read","shipments:write","shipments:receive","shipments:handover","shipments:respond","shipments:photo","reports:view","giao_nhan:xem","giao_nhan:nhan"]'
  WHERE id = 'role_kho';
UPDATE roles SET permissions = '["shipments:read","shipments:receive","shipments:handover","reports:view","giao_nhan:xem","giao_nhan:nhan"]'
  WHERE id = 'role_dieu_van';
UPDATE roles SET permissions = '["shipments:read","reports:view","giao_nhan:xem"]' WHERE id = 'role_viewer';

-- Miền của tài khoản (MB / MN; NULL = cả 2 miền) - lọc hàng đợi Kho, khớp app Bảo hành.
ALTER TABLE users ADD COLUMN mien TEXT;

-- Danh bạ người gửi: linh-kien-app đã gửi sẵn email / khu vực KTV khi đồng bộ, trước đây bị bỏ qua.
-- Dùng để ghép KTV với thùng bên app Bảo hành (lọc theo email người tạo thùng).
ALTER TABLE senders ADD COLUMN email TEXT;
ALTER TABLE senders ADD COLUMN gmail TEXT;
ALTER TABLE senders ADD COLUMN khu_vuc TEXT;

-- Lưu trữ (ẩn khỏi hàng đợi, không xoá): dọn các đơn "Chờ nhận" đẩy sang từ 9-11/2026 khi khovan chưa dùng thật.
ALTER TABLE shipments ADD COLUMN luu_tru INTEGER NOT NULL DEFAULT 0;
UPDATE shipments SET luu_tru = 1 WHERE box_status = 'pending' AND created_at < '2026-12-07';

-- Theo dõi sức khoẻ kết nối từng hệ (màn Kết nối hệ thống).
ALTER TABLE external_systems ADD COLUMN last_inbound_ok_at TEXT;
ALTER TABLE external_systems ADD COLUMN last_outbound_ok_at TEXT;
ALTER TABLE external_systems ADD COLUMN last_outbound_err TEXT;
ALTER TABLE external_systems ADD COLUMN last_outbound_err_at TEXT;
