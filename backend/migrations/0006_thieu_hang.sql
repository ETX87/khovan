-- 0006 (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md K1 — làm sớm trong Đợt 2 theo chốt chủ hệ thống "Gộp phần nhận của khovan")
-- Bản sao phiếu THIẾU HÀNG của app Đặt LK để khovan đếm theo miền / báo phiếu mới / xem khi app LK chậm. App Đặt LK là nguồn chuẩn.
--   loai: TLK (ticket thiếu LK) · THB (thiếu hàng bảo hành) · NTH (KTV báo nhận thiếu — đợt sau)
--   dang_mo = 1 khi phiếu còn ở phần Kho / Mua hàng (chưa đóng)
--   doc_luc = thời điểm app Đặt LK ĐỌC trạng thái để gửi — bản tin đến muộn / lộn thứ tự (doc_luc cũ hơn) không ghi đè.
CREATE TABLE IF NOT EXISTS thieu_hang (
  loai TEXT NOT NULL,
  ma TEXT NOT NULL,
  ma_lk TEXT,
  ten_lk TEXT,
  so_luong INTEGER,
  ktv_email TEXT,
  ktv_ten TEXT,
  khu_vuc_ma TEXT,
  mien TEXT,
  ma_su_co TEXT,
  ma_don_goc TEXT,
  trang_thai TEXT NOT NULL,
  dang_mo INTEGER NOT NULL DEFAULT 0,
  ngay_du_kien TEXT,
  ma_eo TEXT,
  eo_ve_du TEXT,
  ly_do TEXT,
  ghi_chu TEXT,
  nguoi_xu_ly TEXT,
  work_url TEXT,
  ngay_tao_goc TEXT,
  cap_nhat_goc TEXT,
  doc_luc TEXT NOT NULL,
  nhan_luc TEXT NOT NULL,
  nguon TEXT NOT NULL DEFAULT 'day',   -- day (hệ gốc đẩy) | keo (khovan kéo đối chiếu — Đợt 3)
  PRIMARY KEY (loai, ma)
);
CREATE INDEX IF NOT EXISTS idx_thieu_hang_mo ON thieu_hang(dang_mo, mien);
CREATE INDEX IF NOT EXISTS idx_thieu_hang_lk ON thieu_hang(ma_lk);
