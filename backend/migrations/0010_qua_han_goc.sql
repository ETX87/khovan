-- 0010 (16/12/2026) — Bản sao vi phạm SLA CÒN MỞ của app Đặt LK (GET kho-action/vi-pham/dang-mo), kéo mỗi 30 phút, thay toàn bộ mỗi lượt.
-- Dùng cho nhánh menu "Tồn quá hạn" (chủ hệ thống: "kéo về từ các mốc sla của từng hệ thống gốc"). App Đặt LK là nguồn chuẩn.
--   buoc: kho_thieu | mua_hang_dat | kho_xuat | th_kho | gs_xac_nhan_may
--   ma  : TLK-… (ticket) · PMH-/PCN-/PTL-… (phiếu xuất) · DDH-… (đơn trả) · mã phiếu giao nhận (GS)
--   khovan_id: id phiếu bên khovan (chỉ bước GS)
CREATE TABLE IF NOT EXISTS qua_han_goc (
  buoc TEXT NOT NULL,
  ma TEXT NOT NULL,
  khovan_id TEXT,
  moc_vao TEXT,
  han TEXT,
  so_gio_sla INTEGER,
  nhan_luc TEXT NOT NULL,
  PRIMARY KEY (buoc, ma)
);
CREATE INDEX IF NOT EXISTS idx_qua_han_goc_ma ON qua_han_goc(ma);
CREATE INDEX IF NOT EXISTS idx_qua_han_goc_kv ON qua_han_goc(khovan_id);
