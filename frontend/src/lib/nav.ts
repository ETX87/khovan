import type { I } from "./icons";

// Menu khung 3 cột (07/12/2026, skill khung-giao-dien-3t). Cột 1 = mục gốc, cột 2 = mục con.
// dem = khoá số đếm lấy từ GET /api/giao-nhan/canh-bao (cùng nguồn với danh sách khi bấm vào).
export interface NavCon { to: string; label: string; icon: keyof typeof I; dem?: string; mau?: "red" | "cam"; nhom?: string; quyen?: string[] }
export interface NavItem { to: string; label: string; icon: keyof typeof I; children?: NavCon[]; quyen?: string[]; day?: boolean }

export const NAV: NavItem[] = [
  { to: "/", label: "Tổng quan", icon: "home" },
  {
    to: "/giao-nhan", label: "Giao nhận", icon: "clipboard",
    quyen: ["giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"],
    children: [
      { to: "/giao-nhan/nhan-hang", label: "Nhận hàng", icon: "plus", nhom: "Kho làm", quyen: ["giao_nhan:nhan"] },
      { to: "/giao-nhan?loc=loi", label: "Lỗi cần bổ sung", icon: "x", dem: "loi", mau: "red", quyen: ["giao_nhan:nhan"] },
      { to: "/giao-nhan?loc=cho_day", label: "Chưa đẩy được", icon: "refresh", dem: "cho_day", mau: "red", quyen: ["giao_nhan:nhan"] },
      { to: "/giao-nhan?loc=thieu_ma", label: "Thiếu mã thùng", icon: "tag", dem: "thieu_ma", mau: "cam", quyen: ["giao_nhan:nhan"] },
      { to: "/giao-nhan?loc=cho_ke_toan", label: "Chờ Kế toán", icon: "check", dem: "cho_ke_toan", mau: "cam", nhom: "Chờ xác nhận" },
      { to: "/giao-nhan?loc=cho_scvp", label: "Chờ SCVP", icon: "check", dem: "cho_scvp", mau: "cam" },
      { to: "/giao-nhan?loc=cho_gs", label: "Chờ GS khu vực", icon: "check", dem: "cho_gs", mau: "cam" },
      // 16/12/2026 (chủ hệ thống: "danh sách tất cả chia nhỏ thành nhánh: đơn đang tồn, tồn quá hạn, đã xong, đã hủy"; quá hạn = SLA hệ gốc)
      { to: "/giao-nhan?loc=ton", label: "Đang tồn", icon: "clock", dem: "ton", mau: "cam", nhom: "Tra cứu" },
      { to: "/giao-nhan?loc=ton_qua_han", label: "Tồn quá hạn", icon: "bell", dem: "ton_qua_han", mau: "red" },
      { to: "/giao-nhan?loc=xong", label: "Đã xong", icon: "check" },
      { to: "/giao-nhan?loc=tu_choi", label: "Bị từ chối", icon: "x" },
      { to: "/giao-nhan?loc=tieu_huy", label: "Tiêu huỷ", icon: "trash" },
      { to: "/giao-nhan", label: "Tất cả phiếu", icon: "list" },
    ],
  },
  {
    // GĐ2 (10/12/2026): Kho gửi hàng đi — phiếu trả BH TR- + phiếu xuất LK họ PXK (đơn hệ gốc tự đẩy sang). dem = GET /api/gui-di/dem.
    to: "/gui-di", label: "Gửi đi", icon: "send", quyen: ["shipments:handover"],
    children: [
      // 15/12/2026: tách "Chờ gửi" theo cờ in phiếu (đồng bộ app Bảo hành / app Đặt LK), như menu app đổi trả / linh kiện
      { to: "/gui-di?loc=cho_in", label: "Chờ kho in", icon: "clock", dem: "cho_in", mau: "cam", nhom: "Kho làm" },
      { to: "/gui-di?loc=da_in", label: "Kho đã in", icon: "check", dem: "da_in", mau: "cam" },
      // 16/12/2026: "Quá 8h chưa gửi" → "Quá hạn chưa gửi" theo SLA hệ gốc (PXK: vi phạm kho_xuat app Đặt LK; TR-: 8h)
      { to: "/gui-di?loc=ton_qua_han", label: "Quá hạn chưa gửi", icon: "bell", dem: "gd_ton_qua_han", mau: "red" },
      { to: "/gui-di?loc=da_gui", label: "Đã gửi — chờ nhận", dem: "da_gui", icon: "send", nhom: "Theo dõi" },
      { to: "/gui-di?loc=ton", label: "Đang tồn", icon: "clock", dem: "gd_ton", nhom: "Tra cứu" },
      { to: "/gui-di?loc=ket_thuc", label: "Đã kết thúc", icon: "check" },
      { to: "/gui-di?loc=da_huy", label: "Đã huỷ", icon: "x" },
      { to: "/gui-di", label: "Tất cả", icon: "list" },
    ],
  },
  {
    // Đợt 3 (14/12/2026): thiếu hàng TLK / THB của app Đặt LK — Kho xử lý ngay trên khovan. dem = GET /api/thieu-hang/dem.
    to: "/thieu-hang", label: "Thiếu hàng", icon: "bell", quyen: ["thieu_hang:xem", "thieu_hang:xu_ly"],
    children: [
      { to: "/thieu-hang?loc=cho_kho", label: "Chờ Kho xử lý", icon: "clock", dem: "th_cho_kho", mau: "cam", nhom: "Kho làm" },
      { to: "/thieu-hang?loc=eo_ve", label: "EO báo đã về", icon: "check", dem: "th_eo_ve", mau: "cam" },
      { to: "/thieu-hang?loc=nth", label: "KTV báo nhận thiếu", icon: "x", dem: "th_nth", mau: "red" },
      { to: "/thieu-hang?loc=cho_hang", label: "Đang chờ hàng", icon: "calendar", dem: "th_cho_hang", nhom: "Theo dõi" },
      { to: "/thieu-hang?loc=dang_mo", label: "Đang tồn", icon: "list", dem: "th_ton" },
      { to: "/thieu-hang?loc=ton_qua_han", label: "Tồn quá hạn", icon: "bell", dem: "th_ton_qua_han", mau: "red" },
      { to: "/thieu-hang?loc=xong", label: "Đã xong", icon: "check", nhom: "Tra cứu" },
      { to: "/thieu-hang?loc=da_huy", label: "Đã huỷ", icon: "x" },
      { to: "/thieu-hang", label: "Tất cả", icon: "list" },
    ],
  },
  {
    // 16/12/2026: giải trình tồn / quá SLA — kéo từ app Đặt LK + app Bảo hành, ghi ngược; Kế toán / SCVP > 24h lưu khovan. dem = /giao-nhan/canh-bao (gt_cho, gt_ton_ceo).
    to: "/giai-trinh", label: "Giải trình", icon: "edit",
    quyen: ["giao_nhan:nhan", "shipments:handover", "thieu_hang:xu_ly", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"],
    children: [
      { to: "/giai-trinh?loc=cho_toi", label: "Chờ tôi giải trình", icon: "edit", dem: "gt_cho", mau: "red", nhom: "Việc của tôi" },
      { to: "/giai-trinh?loc=cho", label: "Chờ giải trình", icon: "clock", nhom: "Theo dõi" },
      { to: "/giai-trinh?loc=ton_ceo", label: "Tồn CEO", icon: "bell", dem: "gt_ton_ceo", mau: "red" },
      { to: "/giai-trinh?loc=da", label: "Đã giải trình — còn tồn", icon: "check" },
      { to: "/giai-trinh?loc=lich_su", label: "Lịch sử giải trình", icon: "list", nhom: "Tra cứu" },
      { to: "/giai-trinh", label: "Tất cả", icon: "list" },
    ],
  },
  { to: "/shipments", label: "Đơn hàng", icon: "file", quyen: ["shipments:read"] },
  { to: "/reports", label: "Báo cáo", icon: "trend", quyen: ["reports:view"] },
  {
    to: "/settings", label: "Cài đặt", icon: "gear", quyen: ["*"],
    children: [
      { to: "/settings/external-systems", label: "Kết nối hệ thống", icon: "shield" },
      { to: "/settings/users", label: "Người dùng", icon: "users" },
      { to: "/settings/departments", label: "Phòng ban", icon: "grid" },
      { to: "/settings/partners", label: "Đối tác", icon: "user" },
      { to: "/settings/senders", label: "Người gửi", icon: "send" },
      { to: "/settings/brands", label: "Nhãn hàng", icon: "tag" },
      { to: "/settings/drive", label: "Google Drive", icon: "upload" },
    ],
  },
];
