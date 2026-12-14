-- 0007 (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md K3 — Đợt 3): quyền màn Thiếu hàng.
--   thieu_hang:xem    — xem danh sách / chi tiết thiếu hàng (Kho, Điều vận, Xem báo cáo; Admin có "*")
--   thieu_hang:xu_ly  — thao tác bước Kho qua app Đặt LK (Kho; Admin có "*")
-- Chỉ THÊM quyền vào mảng hiện có (không ghi đè quyền đã chỉnh tay); chạy lại không thêm trùng.
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'thieu_hang:xem')
 WHERE id IN ('role_kho', 'role_dieu_van', 'role_viewer') AND json_valid(permissions)
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'thieu_hang:xem');
UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'thieu_hang:xu_ly')
 WHERE id = 'role_kho' AND json_valid(permissions)
   AND NOT EXISTS (SELECT 1 FROM json_each(roles.permissions) WHERE value = 'thieu_hang:xu_ly');
