-- Migration 0009: cờ "Kho đã in phiếu" cho đơn Gửi đi (15/12/2026 — chủ hệ thống: "danh sách chờ gửi hàng, thêm trạng thái chờ in phiếu, đã in, đã gửi chờ nhận
-- tương tự các hệ thống đổi trả, linh kiện"; chốt "Đồng bộ 2 chiều", "Chỉ đánh dấu"). Cờ phụ trong giai đoạn chờ Kho gửi, không đổi box_status.
-- Đồng bộ với phieu_tra_bh.kho_da_in (app Bảo hành) và phieu_xuat_kho.da_in_phieu (app Đặt LK). Chỉ THÊM cột.
ALTER TABLE shipments ADD COLUMN kho_da_in INTEGER NOT NULL DEFAULT 0;
ALTER TABLE shipments ADD COLUMN kho_in_luc TEXT;
ALTER TABLE shipments ADD COLUMN kho_in_boi TEXT;
