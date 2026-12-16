-- 0011 (16/12/2026) — Giải trình tồn / quá SLA (chủ hệ thống: "kéo toàn bộ SLA và cảnh báo giải trình tồn từ các hệ thống liên kết với app kho vận về,
-- logic tương tự các hệ thống đó, yêu cầu nhân viên và các vai trò giải trình lý do tồn và quá sla").
-- Chỉ THÊM cột / bảng — dữ liệu cũ của qua_han_goc (app Đặt LK) vẫn dùng được; các cột mới rỗng tới lượt kéo kế tiếp.

-- Bản sao SLA hệ gốc: thêm app Bảo hành (he = 'suachua', cả dòng CHƯA quá hạn: qua_han = 0) + trạng thái giải trình bên hệ gốc.
ALTER TABLE qua_han_goc ADD COLUMN he TEXT NOT NULL DEFAULT 'linhkien';  -- linhkien | suachua
ALTER TABLE qua_han_goc ADD COLUMN qua_han INTEGER NOT NULL DEFAULT 1;   -- app Đặt LK: luôn 1 (chỉ gửi vi phạm); app Bảo hành: theo SLA bước
ALTER TABLE qua_han_goc ADD COLUMN vp_id INTEGER;                        -- id vi_pham app Đặt LK (để giải trình ngược)
ALTER TABLE qua_han_goc ADD COLUMN bo_phan TEXT;                         -- app Đặt LK: kho | gs | mua_hang …
ALTER TABLE qua_han_goc ADD COLUMN gt_type TEXT;                         -- app Bảo hành: phieu_gui | phieu_tra
ALTER TABLE qua_han_goc ADD COLUMN gt_id TEXT;
ALTER TABLE qua_han_goc ADD COLUMN ten_buoc TEXT;
ALTER TABLE qua_han_goc ADD COLUMN so_buoc TEXT;
ALTER TABLE qua_han_goc ADD COLUMN qua_gio REAL;                         -- giờ làm việc đã quá SLA (app Bảo hành)
ALTER TABLE qua_han_goc ADD COLUMN mien TEXT;
ALTER TABLE qua_han_goc ADD COLUMN gt_trang_thai TEXT;                   -- cho | da | ton_ceo (NULL = chưa quá hạn / không cần)
ALTER TABLE qua_han_goc ADD COLUMN han_gt TEXT;                          -- hạn giải trình (app Đặt LK; quá hạn → Tồn CEO)
ALTER TABLE qua_han_goc ADD COLUMN gt_ly_do TEXT;
ALTER TABLE qua_han_goc ADD COLUMN gt_nguoi TEXT;
ALTER TABLE qua_han_goc ADD COLUMN gt_luc TEXT;
CREATE INDEX IF NOT EXISTS idx_qua_han_goc_gt ON qua_han_goc(he, gt_trang_thai);

-- Mọi giải trình nhập trên khovan: bước của khovan (Kế toán / SCVP xác nhận phiếu giao nhận > 24h) lưu tại đây là nguồn chuẩn;
-- bước hệ gốc lưu bản ghi đã gửi (kiểm toán + mở khoá thao tác ngay, không chờ lượt kéo 30 phút).
CREATE TABLE IF NOT EXISTS giai_trinh_kv (
  id TEXT PRIMARY KEY,
  he TEXT NOT NULL,            -- khovan | linhkien | suachua
  buoc TEXT NOT NULL,          -- kt_xac_nhan | scvp_xac_nhan | mã bước hệ gốc
  ma TEXT NOT NULL,            -- mã hiển thị (mã phiếu / mã thùng / mã đơn)
  shipment_id TEXT,
  ly_do TEXT NOT NULL,
  loai_loi TEXT,
  noi_dung TEXT,
  bang_chung TEXT,             -- JSON { chu?, anh?: [] }
  nguoi_email TEXT NOT NULL,
  nguoi_ten TEXT,
  luc TEXT NOT NULL,           -- ISO
  ket_qua TEXT NOT NULL        -- ok | loi: <thông báo hệ gốc>
);
CREATE INDEX IF NOT EXISTS idx_gtkv_ma ON giai_trinh_kv(buoc, ma);
CREATE INDEX IF NOT EXISTS idx_gtkv_ship ON giai_trinh_kv(shipment_id, buoc);
