import { request } from "./client";

// API màn Thiếu hàng (Đợt 3, 14/12/2026) — backend routes/thieu-hang.ts. Ticket thiếu LK (TLK) + thiếu hàng bảo hành (THB) của app Đặt LK.

export type PhieuThieu = {
  loai: "TLK" | "THB" | "NTH"; ma: string; ma_lk: string | null; ten_lk: string | null; so_luong: number | null; ktv_email: string | null; ktv_ten: string | null;
  khu_vuc_ma: string | null; mien: string | null; ma_su_co: string | null; ma_don_goc: string | null; trang_thai: string; dang_mo: number;
  ngay_du_kien: string | null; ma_eo: string | null; eo_ve_du: string | null; ly_do: string | null; ghi_chu: string | null; nguoi_xu_ly: string | null;
  work_url: string | null; ngay_tao_goc: string | null; cap_nhat_goc: string | null; doc_luc: string; nhan_luc: string; nguon: string;
  /** 16/12/2026: 1 = app Đặt LK đã ghi quá hạn SLA (Kho tiếp nhận thiếu / Mua hàng đặt hàng) còn mở; han_sla = hạn bước đó (giờ VN) */
  qua_han?: number; han_sla?: string | null;
};
/** 16/12/2026: trạng thái tính là "Đã huỷ" (còn lại khi đóng = "Đã xong") */
export const TT_HUY_THIEU = ["Da huy bo", "Da huy", "Khong con ben he goc"];
export type LogThieu = { trang_thai: string; nguoi_xu_ly: string | null; nguoi_ten: string | null; ngay_xu_ly: string; ghi_chu: string | null };
export type KetQuaKeo = { luc: string; nguon: string; xet: number; sua: number; them: number; dong: number; bo_sot: number; loi: string[] };

/** Nhãn + màu trạng thái (khớp backend lib/thieuHang.ts TT_THIEU). */
export const TT_THIEU: Record<string, [string, "cam" | "ok" | "red" | ""]> = {
  "Cho kho xu ly": ["Chờ Kho xử lý", "cam"],
  "Kho da tiep nhan": ["Kho đã tiếp nhận", ""],
  "Kho da cap nhat": ["Kho đã cập nhật", ""],
  "Cho mua hang": ["Chờ Mua hàng", ""],
  "Mua hang da len EO": ["Mua hàng đã lên EO", ""], // 16/12/2026: TLK (trạng thái) + THB (chỉ ở nhật ký)
  "Mua hang da dat": ["Mua hàng đã đặt", ""],
  "Kho xac nhan hang da ve": ["Hàng đã về", "ok"],
  "Kho tu choi sai TT": ["Kho từ chối (sai TT)", "red"],
  "Kho tu choi": ["Kho từ chối", "red"],
  "Mua hang tu choi": ["Mua hàng từ chối", "red"],
  "Da ket thuc": ["Đã kết thúc", "ok"],
  "Da huy bo": ["Đã huỷ", "red"],
  "Khong con ben he goc": ["Không còn bên app Đặt LK", "red"],
  // NTH — KTV báo nhận thiếu (15/12/2026)
  "Cho kho kiem tra": ["Chờ Kho kiểm tra", "cam"],
  "Cho ke toan": ["Chờ Kế toán", ""],
  "Da hoan tien": ["Đã hoàn tiền", "ok"],
  "Da gui bu": ["Đã gửi bù", "ok"],
  "Da can doi": ["Đã cân đối", "ok"],
  "Da huy": ["Đã huỷ", "red"],
};
export const nhanTT = (t: string) => TT_THIEU[t] ?? [t, ""];
export const LOAI_THIEU: Record<string, string> = { TLK: "Thiếu LK (đặt hàng)", THB: "Thiếu hàng bảo hành", NTH: "KTV báo nhận thiếu" };
/** Chi tiết riêng của NTH (app Đặt LK L2): dòng thiếu, ảnh KTV, phương án đã chọn. */
export type ChiTietNth = { dong: { dat_don_hang_id: string; so_luong_xuat: number; so_luong_ktv_bao: number; so_luong_xac_nhan: number | null; so_tien_thieu: number | null; ma_lk: string; ten_lk: string | null }[]; anh: string[]; phuong_an: string | null; nguoi_bao: string | null };
export const CHO_HANG = ["Kho da tiep nhan", "Kho da cap nhat", "Cho mua hang", "Mua hang da len EO", "Mua hang da dat"];
/** EO báo đã về: app Đặt LK lưu JSON cảnh báo (rỗng / "[]" = không có). */
export const coEoVe = (p: Pick<PhieuThieu, "eo_ve_du">) => !!p.eo_ve_du && !["", "[]", "null"].includes(p.eo_ve_du.trim());
/** eo_ve_du = JSON {po, sl_ve, sl_dat, ngay_ve} (app Đặt LK lib/dongBoNgayEo.ts). */
export function moTaEoVe(s: string | null): string {
  if (!s) return "";
  try {
    const e = JSON.parse(s) as { po?: string | string[]; sl_ve?: number; sl_dat?: number; ngay_ve?: string };
    const po = Array.isArray(e.po) ? e.po.join(", ") : e.po ?? "";
    return [po && `PO ${po}`, e.sl_ve != null ? `về ${e.sl_ve}${e.sl_dat ? `/${e.sl_dat}` : ""}` : "", e.ngay_ve ? `ngày ${e.ngay_ve}` : ""].filter(Boolean).join(" · ");
  } catch { return s; }
}

export const apiThieuHang = {
  ds: (opt: { keo?: boolean; tatCa?: boolean } = {}) =>
    request<{ phieu: PhieuThieu[]; keo: KetQuaKeo | null }>(`/api/thieu-hang?${opt.keo ? "keo=1&" : ""}${opt.tatCa ? "tat_ca=1" : ""}`),
  dem: () => request<{ th_cho_kho: number; th_cho_hang: number; th_eo_ve: number; th_nth: number }>("/api/thieu-hang/dem"),
  chiTiet: (loai: string, ma: string) =>
    request<{ phieu: PhieuThieu; log: LogThieu[]; nth?: ChiTietNth | null; nguon: "he_goc" | "ban_sao"; loi?: string }>(`/api/thieu-hang/${encodeURIComponent(loai)}/${encodeURIComponent(ma)}`),
  thaoTac: (loai: string, ma: string, body: { trang_thai?: string; ghi_chu?: string; ngay_du_kien?: string; ma_lk_tuong_duong?: string;
    hanh_dong?: "tu_choi" | "dong_y"; phuong_an?: "gui_bu" | "hoan_tien"; dong?: { dat_don_hang_id: string; so_luong_nhan: number }[] }) =>
    request<{ success: boolean }>(`/api/thieu-hang/${encodeURIComponent(loai)}/${encodeURIComponent(ma)}/thao-tac`, { method: "POST", body: JSON.stringify(body) }),
  keo: () => request<{ keo: KetQuaKeo | null }>("/api/thieu-hang/keo"),
  keoNgay: () => request<{ keo: KetQuaKeo }>("/api/thieu-hang/keo", { method: "POST" }),
};
