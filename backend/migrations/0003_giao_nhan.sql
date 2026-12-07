-- 0003 (2026-12-07) GĐ1 - Giao nhận hàng tại kho, 1 lần thao tác (thay AppSheet "hàng về kho").
-- Phiếu giao nhận dùng chung bảng shipments với source_type = 'giao_nhan' (hoặc 'appsheet' cho dữ liệu chuyển sang).

ALTER TABLE shipments ADD COLUMN loai_doi_tuong TEXT;      -- ktv | doi_tac | khach_le
ALTER TABLE shipments ADD COLUMN so_thung INTEGER;          -- số thùng / kiện
ALTER TABLE shipments ADD COLUMN phuong_an TEXT;            -- admin_bh | tra_hang | ke_toan_nhap_kho | scvp | tieu_huy
ALTER TABLE shipments ADD COLUMN theo_doi_xac INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shipments ADD COLUMN mien TEXT;                 -- MB | MN
ALTER TABLE shipments ADD COLUMN thieu_ma_thung INTEGER NOT NULL DEFAULT 0; -- 1 = phiếu thủ công chưa gắn mã thùng (chốt Q5)
ALTER TABLE shipments ADD COLUMN sender_email TEXT;         -- email KTV gửi (ghép thùng app Bảo hành)
ALTER TABLE shipments ADD COLUMN sender_ma TEXT;            -- mã KTV / tên đối tác như hiển thị
ALTER TABLE shipments ADD COLUMN ly_do_tieu_huy TEXT;
ALTER TABLE shipments ADD COLUMN appsheet_id TEXT;          -- mã QLKHO-… khi chuyển từ AppSheet (chốt Q3)
ALTER TABLE shipments ADD COLUMN anh_appsheet TEXT;         -- JSON mảng đường dẫn ảnh AppSheet cũ (không chép ảnh)
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_appsheet_id ON shipments(appsheet_id);
CREATE INDEX IF NOT EXISTS idx_shipments_source_type ON shipments(source_type, created_at);
CREATE INDEX IF NOT EXISTS idx_shipments_phuong_an ON shipments(phuong_an);

-- 1 phiếu nối nhiều mã gốc ở hệ khác (1 thùng BH-, hoặc nhiều dòng TRA- trong 1 kiện, hoặc PO 3TDO-).
-- Đồng thời là hàng đợi đẩy lại khi hệ gốc lỗi mạng / khoá (chốt Q6) - cron */5 quét trang_thai_day = 'cho_day'.
CREATE TABLE IF NOT EXISTS phieu_lien_ket (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  he TEXT NOT NULL,                 -- suachua | linhkien | eo
  ma_goc TEXT NOT NULL,             -- BH-… / TRA-… / 3TDO-…
  mo_ta TEXT,                       -- tóm tắt hiển thị (KTV, LK, SL…)
  sl_thuc_nhan INTEGER,             -- chỉ dòng TRA-
  ly_do_cham TEXT,                  -- suachua: chữ tự do; linhkien: id danh mục lý do chậm
  su_co TEXT,                       -- JSON {ly_do, ghi_chu} - báo sự cố khi tiếp nhận thùng BH
  trang_thai_day TEXT NOT NULL DEFAULT 'cho_day', -- cho_day | da_day | loi_nghiep_vu | bo_qua
  lan_thu INTEGER NOT NULL DEFAULT 0,
  loi_cuoi TEXT,
  ma_loi TEXT,                      -- mã lỗi hệ gốc (WRONG_STATE, REQUIRE_LY_DO_CHAM…)
  lan_thu_sau TEXT,
  da_day_luc TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_lien_ket_shipment ON phieu_lien_ket(shipment_id);
CREATE INDEX IF NOT EXISTS idx_lien_ket_day ON phieu_lien_ket(trang_thai_day, lan_thu_sau);
CREATE INDEX IF NOT EXISTS idx_lien_ket_ma ON phieu_lien_ket(he, ma_goc);

-- Xác nhận của Kế toán / SCVP dùng ticket bàn giao sẵn có; thêm mã chứng từ + người xác nhận là tài khoản khovan.
ALTER TABLE handover_tickets ADD COLUMN ma_xac_nhan TEXT;   -- PNK… / 3TDO-…
ALTER TABLE handover_tickets ADD COLUMN responded_by_user_id TEXT REFERENCES users(id);

INSERT OR IGNORE INTO departments (id, code, name, description, subscribed_events, active) VALUES
  ('dept_ke_toan', 'KE_TOAN', 'Kế toán (nhập kho)', 'Xác nhận hàng đối tác / NCC đã nhập kho (mã PNK / 3TDO) - phương án "Giao kế toán nhập kho"', '[]', 1),
  ('dept_scvp', 'SCVP', 'KTV SCVP', 'Xác nhận đã nhận máy - phương án "Giao KTV SCVP"', '[]', 1),
  ('dept_admin_bh', 'ADMIN_BH', 'Admin bảo hành', 'Nhận thùng bảo hành từ Kho (xác nhận trên app Bảo hành, trạng thái báo ngược về khovan)', '[]', 1);

-- Danh mục nhãn hàng thường gặp (theo dữ liệu AppSheet); script chuyển dữ liệu tự thêm nhãn còn thiếu.
INSERT INTO brands (id, name) SELECT 'br_karofi', 'Karofi' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'karofi');
INSERT INTO brands (id, name) SELECT 'br_mishio', 'MISHIO KACHI' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'mishio kachi');
INSERT INTO brands (id, name) SELECT 'br_fandi', 'FANDI' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'fandi');
INSERT INTO brands (id, name) SELECT 'br_sanaky', 'SANAKY' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'sanaky');
INSERT INTO brands (id, name) SELECT 'br_cuckoo', 'CUCKOO' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'cuckoo');
INSERT INTO brands (id, name) SELECT 'br_livotec', 'Livotec' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'livotec');
INSERT INTO brands (id, name) SELECT 'br_hasuka', 'HASUKA' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'hasuka');
INSERT INTO brands (id, name) SELECT 'br_sevilla', 'SEVILLA' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'sevilla');
INSERT INTO brands (id, name) SELECT 'br_atg', 'ATG TOPY' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'atg topy');
INSERT INTO brands (id, name) SELECT 'br_faster', 'FASTER' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'faster');
INSERT INTO brands (id, name) SELECT 'br_khac', 'Hãng khác' WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = 'hãng khác');
