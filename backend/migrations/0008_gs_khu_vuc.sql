-- Migration 0008: phương án "GS khu vực xác nhận" (15/12/2026 — chủ hệ thống: "thêm 1 luồng 'GS khu vực xác nhận' => thông tin tương tự bàn
-- giao KTV SCVP. => đẩy sang app linh kiện thêm menu 'Chờ giám sát xác nhận máy từ kho' => thêm SLA 8h + cảnh báo như các logic khác").
-- GS xác nhận / từ chối trên app Đặt LK (migration 0144 bên đó); khovan giữ ticket phòng ban dept_gs_kv để theo dõi trạng thái tổng như SCVP.
-- Chỉ THÊM cột / dòng — không đổi dữ liệu cũ.

INSERT OR IGNORE INTO departments (id, code, name, description, subscribed_events, active) VALUES
  ('dept_gs_kv', 'GS_KV', 'GS khu vực', 'Giám sát khu vực xác nhận máy Kho nhận — phương án "GS khu vực xác nhận" (xác nhận trên app Đặt LK, kết quả báo về khovan)', '[]', 1);

ALTER TABLE shipments ADD COLUMN gs_khu_vuc_ma TEXT;   -- khu vực GS phụ trách (theo KTV hoặc Kho chọn)
ALTER TABLE shipments ADD COLUMN gs_khu_vuc_ten TEXT;
ALTER TABLE shipments ADD COLUMN gs_email TEXT;        -- GS chính lúc tạo / GS Kho chọn
ALTER TABLE shipments ADD COLUMN gs_ten TEXT;
ALTER TABLE shipments ADD COLUMN gs_day INTEGER;       -- 1 = app Đặt LK đã nhận yêu cầu; 0 = chưa đẩy được (cron 5 phút đẩy lại)
ALTER TABLE shipments ADD COLUMN gs_day_loi TEXT;
CREATE INDEX IF NOT EXISTS idx_shipments_gs_day ON shipments(phuong_an, gs_day);
