import { request } from "./client";

// API "Giao nhận tại kho" (07/12/2026) — backend routes/giao-nhan.ts.

export type PhuongAn = "admin_bh" | "tra_hang" | "ke_toan_nhap_kho" | "scvp" | "tieu_huy" | "gs_khu_vuc";
export type TrangThaiPhieu = "loi" | "cho_day" | "thieu_ma" | "cho_xac_nhan" | "tu_choi" | "xong";

export const PHUONG_AN_NHAN: Record<PhuongAn, string> = {
  admin_bh: "Giao Admin BH",
  tra_hang: "Trả hàng (app Đặt LK)",
  ke_toan_nhap_kho: "Giao kế toán nhập kho",
  scvp: "Giao KTV SCVP",
  tieu_huy: "Tiêu huỷ",
  gs_khu_vuc: "GS khu vực xác nhận",
};
/** 15/12/2026: GS khu vực được giao (phương án gs_khu_vuc) */
export type GsGiao = { khu_vuc_ma: string | null; khu_vuc_ten: string | null; email_gs: string | null; gs_ten: string | null };
export type KhuVucGs = { ma: string; ten: string | null; gs_email: string | null; gs_ten: string | null };
export const TRANG_THAI_NHAN: Record<TrangThaiPhieu, [string, string]> = {
  loi: ["Lỗi cần bổ sung", "red"],
  cho_day: ["Chưa đẩy được", "red"],
  thieu_ma: ["Thiếu mã thùng", "cam"],
  cho_xac_nhan: ["Chờ bên nhận", "cam"],
  tu_choi: ["Bị từ chối", "red"],
  xong: ["Xong", "ok"],
};
export const DOI_TUONG_NHAN: Record<string, string> = { ktv: "KTV", doi_tac: "Đối tác", khach_le: "Khách lẻ" };
export const HANG_NHAN: Record<string, string> = { may: "Máy", linh_kien: "Linh kiện", lan_lon: "Lẫn lộn", khong_xac_dinh: "Không xác định" };
export const TINH_TRANG_NHAN: Record<string, string> = { cu: "Cũ", moi: "Mới", xac: "Xác", khong_xac_dinh: "Không xác định" };
export const DVVC = ["Đối tác", "VT post", "Giao trực tiếp", "Xe khách", "GHTK", "J&T", "Khác"];

export type ThungBH = {
  id: string; nguoi_tao: string; mien: string | null; ngay_gui: string; hinh_thuc_gui: string | null; don_vi_van_chuyen: string | null;
  ma_van_don: string | null; ma_ktv: string | null; ten_ktv: string | null; so_don: number; so_lk: number; qua_han: boolean; kho_tc_lan: number;
  /** 17/12/2026: app Bảo hành có bắt lý do chậm không (bước 2 hiện không ai giải trình → false); bản cũ không gửi → theo qua_han */
  bat_ly_do?: boolean;
  /** 17/12/2026: thùng app Bảo hành tự huỷ vì không có hàng về kho (≤ 2 tháng) — nhận sẽ mở lại thùng; gui_lai_bang ≠ null → KTV đã gửi lại bằng thùng khác, không nhận */
  da_huy?: number; huy_luc?: string | null; gui_lai_bang?: string | null;
};
export type DongTra = {
  id: string; ma_thung_tra: string; nguoi_tao: string; ma_lk: string; ten_lk_snapshot: string; so_luong_de_xuat: number;
  so_luong_thuc_xuat: number | null; ma_ktv: string | null; ten_ktv: string | null; qua_han: boolean; qua_10_ngay: number;
  /** 14/12/2026: PXK gốc + mã sự cố SC… / TSC… */
  ma_xuat_kho?: string | null; ma_yeu_cau_su_co?: string | null;
};
export type KetQuaTra = { thung: ThungBH[]; tra_hang: DongTra[]; trung?: { id: string; order_code: string; created_at: string; ma_goc: string }[]; loi: { suachua: string | null; linhkien: string | null } };

export type LienKet = {
  id: string; he: "suachua" | "linhkien" | "eo"; ma_goc: string; mo_ta: string | null; sl_thuc_nhan: number | null; ly_do_cham: string | null;
  trang_thai_day: "cho_day" | "da_day" | "loi_nghiep_vu" | "bo_qua"; lan_thu: number; loi_cuoi: string | null; ma_loi: string | null;
  lan_thu_sau: string | null; da_day_luc: string | null; created_at: string;
};

export type PhieuDong = {
  id: string; order_code: string; source_type: "giao_nhan" | "appsheet"; appsheet_id: string | null; created_at: string;
  loai_doi_tuong: string | null; sender_name: string | null; sender_ma: string | null; goods_type: string | null; item_condition: string | null;
  brand_name: string | null; so_thung: number | null; phuong_an: PhuongAn | null; theo_doi_xac: number; mien: string | null;
  carrier_name: string | null; tracking_code: string | null; shipping_cost: number | null; note: string | null; thieu_ma_thung: number;
  ly_do_tieu_huy: string | null; nguoi_nhan: string | null; nguoi_nhan_email: string | null; ma_lien_ket: string | null; so_anh: number;
  xac_nhan_tt: string | null; ma_xac_nhan: string | null; xac_nhan_boi: string | null; xac_nhan_luc: string | null; xac_nhan_ghi_chu: string | null;
  trang_thai: TrangThaiPhieu;
  /** 17/12/2026: 1 = Kho nhận khi chưa rõ người gửi (sender_name "Chưa xác định") — Kế toán / SCVP chọn khi xác nhận, gắn mã thùng tự lấy KTV */
  nguoi_gui_chua_xd?: number;
  /** 16/12/2026: 1 = đang chờ bên nhận đã quá SLA (GS: vi phạm SLA app Đặt LK; Kế toán / SCVP: quá 24h) — backend sqlQuaHanGn */
  qua_han?: number;
  /** 15/12/2026: mã yêu cầu (case SC… / mã Lada), nhiều mã nối ", " — cùng cột "Mã truy vấn" của AppSheet */
  inquiry_code?: string | null;
  /** 15/12/2026: phương án "GS khu vực xác nhận" — GS được giao, gs_day 0 = chưa đẩy được sang app Đặt LK */
  gs_khu_vuc_ten?: string | null; gs_ten?: string | null; gs_email?: string | null; gs_day?: number | null;
};

/** 15/12/2026: 1 mã yêu cầu đã tra (case DVBH / mã Lada qua app Bảo hành) */
export type MaYc = {
  ma: string; loai: "case" | "lada"; found: boolean; loi?: string | null;
  preview: { khach_hang: string | null; san_pham: string | null; hang: string | null; seri: string | null; ktv: string | null; tinh: string | null;
    quan_huyen: string | null; khu_vuc: string | null; tien_do: string | null; mo_ta_loi: string | null; ngay_mua: string | null } | null;
};
export type SuaPhieu = Partial<{
  loai_doi_tuong: "ktv" | "doi_tac" | "khach_le"; sender_name: string; sender_ma: string | null; partner_id: string | null; goods_type: "may" | "linh_kien"; item_condition: "cu" | "moi" | "xac";
  brand_id: string; so_thung: number; theo_doi_xac: boolean; carrier_name: string | null; tracking_code: string | null; shipping_cost: number | null;
  po_eo_code: string | null; note: string | null; ly_do_tieu_huy: string | null; ma_yeu_cau: MaYc[]; phuong_an: "admin_bh" | "ke_toan_nhap_kho" | "scvp" | "tieu_huy" | "gs_khu_vuc"; gs: GsGiao;
}>;

export type CanhBao = {
  /** 16/12/2026: nhánh "Tất cả phiếu" — đang tồn, tồn quá hạn SLA */
  ton?: number; ton_qua_han?: number;
  /** 16/12/2026: việc quá SLA chờ chính người dùng giải trình + Tồn CEO (cùng nguồn GET /api/giai-trinh) */
  gt_cho?: number; gt_ton_ceo?: number;
  thieu_ma: number; cho_day: number; loi: number; cho_ke_toan: number; cho_scvp: number; cho_qua_24h: number; hom_nay: number;
  /** 15/12/2026: GS khu vực — đang chờ, chờ quá 8 giờ (giờ thực; SLA chính thức 8h làm việc tính bên app Đặt LK), chưa đẩy được */
  cho_gs?: number; cho_gs_qua_8h?: number; gs_chua_day?: number;
  /** 15/12/2026: thùng hệ gốc đang về chờ Kho nhận (BH- + TRA-), mốc "hôm nay" (00:00 VN), mốc phiếu AppSheet được tính */
  dang_ve: number; dang_ve_bh: number; dang_ve_tra: number; moc_hom_nay: string; moc_dung_that: string;
  ket_noi_loi: { code: string; name: string; last_outbound_err: string | null; last_outbound_err_at: string | null }[];
};

export type LienKetGui =
  | { he: "suachua"; ma_goc: string; mo_ta?: string; ly_do_cham?: string; su_co?: { ly_do: string; ghi_chu?: string } }
  | { he: "linhkien"; ma_goc: string; mo_ta?: string; sl_thuc_nhan?: number; ly_do_cham_id?: number };

export type TaoPhieu = {
  loai_doi_tuong: "ktv" | "doi_tac" | "khach_le"; sender_name: string; sender_ma?: string; sender_email?: string; partner_id?: string;
  goods_type: "may" | "linh_kien"; item_condition: "cu" | "moi" | "xac"; brand_id: string; so_thung: number; phuong_an: PhuongAn;
  theo_doi_xac?: boolean; carrier_name?: string; tracking_code?: string; shipping_cost?: number; po_eo_code?: string; note?: string;
  mien?: "MB" | "MN"; ly_do_tieu_huy?: string; thieu_ma_thung?: boolean; lien_ket: LienKetGui[]; ma_yeu_cau?: MaYc[]; gs?: GsGiao;
  /** 17/12/2026: người gửi "Chưa xác định" */
  chua_xac_dinh?: boolean;
};

const qs = (o: Record<string, string | undefined | null>) => {
  const p = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1]));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const apiGiaoNhan = {
  canhBao: () => request<CanhBao>("/api/giao-nhan/canh-bao"),
  ds: (tu?: string, den?: string) => request<{ phieu: PhieuDong[]; tu: string; den: string | null }>(`/api/giao-nhan${qs({ tu, den })}`),
  chiTiet: (id: string) => request<{ phieu: PhieuDong & Record<string, unknown> & { partner_name: string | null; anh_appsheet: string | null };
    lien_ket: LienKet[]; tickets: { id: string; department_code: string; department_name: string; response_status: string; response_note: string | null;
      responded_at: string | null; responded_by: string | null; ma_xac_nhan: string | null; created_at: string }[];
    /** Phiếu SCVP: tình trạng đồng bộ app Sửa chữa tại kho + Kho được xác nhận thay chưa (31/12/2026) */
    sctk: null | { ok_luc: string | null; loi: boolean; thay: { duoc: boolean; tu: string | null; ly_do: string | null } };
    events: { id: string; event_type: string; actor_name: string | null; actor_label: string | null; data: string | null; created_at: string }[];
    attachments: { id: string; drive_view_url: string | null; file_name: string | null; created_at: string }[];
    sua: { duoc: boolean; den: string | null; ly_do: string | null; gio: number } }>(`/api/giao-nhan/${id}`),
  lyDoTieuHuy: () => request<{ ly_do: { ly_do: string; n: number; gan_nhat: string }[] }>("/api/giao-nhan/ly-do-tieu-huy"),
  gsKhuVuc: () => request<{ khu_vuc: KhuVucGs[]; loi: string | null }>("/api/giao-nhan/gs-khu-vuc"),
  traMaYc: (id: string) => request<MaYc>(`/api/giao-nhan/tra-ma-yc${qs({ id })}`),
  sua: (id: string, b: SuaPhieu) => request<{ success: boolean; doi: Record<string, [unknown, unknown]> }>(`/api/giao-nhan/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  goAnh: (id: string, attId: string) => request<{ success: boolean }>(`/api/giao-nhan/${id}/anh/${attId}`, { method: "DELETE" }),
  traCuu: (q: string) => request<KetQuaTra>(`/api/giao-nhan/tra-cuu${qs({ q })}`),
  viecCuaKtv: (ktv: string, kemHuy = false) => request<KetQuaTra>(`/api/giao-nhan/viec-cua-ktv${qs({ ktv, kem_huy: kemHuy ? "1" : undefined })}`),
  lyDoChamLk: () => request<{ ly_do: { id: number; ten_ly_do: string }[]; loi: string | null }>("/api/giao-nhan/ly-do-cham-lk"),
  tao: (b: TaoPhieu) => request<{ success: boolean; id: string; order_code: string; lien_ket: LienKet[] }>("/api/giao-nhan", { method: "POST", body: JSON.stringify(b) }),
  dayLai: (id: string, lkId: string, b: { ly_do_cham?: string; ly_do_cham_id?: number; sl_thuc_nhan?: number }) =>
    request<{ success: boolean; lien_ket: LienKet }>(`/api/giao-nhan/${id}/lien-ket/${lkId}/day-lai`, { method: "POST", body: JSON.stringify(b) }),
  ganMa: (id: string, lien_ket: LienKetGui[]) =>
    request<{ success: boolean; lien_ket: LienKet[]; ktv_tu_thung?: { ma: string | null; ten: string } | null }>(`/api/giao-nhan/${id}/gan-ma`, { method: "POST", body: JSON.stringify({ lien_ket }) }),
  xacNhan: (id: string, b: { ket_qua: "xac_nhan" | "tu_choi"; ma_xac_nhan?: string; ghi_chu?: string;
    /** Kho xác nhận thay Sửa chữa tại kho (phiếu SCVP không tự đồng bộ được) — ghi_chu = lý do bắt buộc */ thay_sctk?: boolean;
    nguoi_gui?: { loai_doi_tuong: "ktv" | "doi_tac" | "khach_le"; sender_name: string; sender_ma?: string; partner_id?: string } }) =>
    request<{ success: boolean }>(`/api/giao-nhan/${id}/xac-nhan`, { method: "POST", body: JSON.stringify(b) }),
  taiAnh: (shipmentId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<{ success: boolean }>(`/api/shipments/${shipmentId}/photos`, { method: "POST", body: fd });
  },
};
