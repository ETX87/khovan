import { request, api } from "./client";

// API "Kho gửi hàng đi" (GĐ2, 10/12/2026) — backend routes/gui-di.ts. Thao tác gọi hệ gốc dùng chung api.shipments.externalAction.

export type TrangThaiGui = "cho_gui" | "da_gui" | "ket_thuc" | "da_huy" | "khac";
export const TRANG_THAI_GUI: Record<TrangThaiGui, [string, "ok" | "cam" | "red" | ""]> = {
  cho_gui: ["Chờ gửi", "cam"],
  da_gui: ["Đã gửi — chờ người nhận", ""],
  ket_thuc: ["Đã kết thúc", "ok"],
  da_huy: ["Đã huỷ (app gốc)", "red"],
  khac: ["Khác", ""],
};

export type DonGui = {
  id: string; order_code: string; export_slip_code: string | null; sender_name: string | null; sender_info: string | null;
  tracking_code: string | null; note: string | null; box_status: string; info_received_at: string; updated_at: string;
  he_goc: string | null; he_goc_code: string | null; so_anh: number; hanh_dong: string | null; trang_thai: TrangThaiGui;
  /** 14/12/2026: khu vực MB / MN (null = chưa rõ) */
  mien: string | null;
  /** 15/12/2026 (migration 0009): Kho đã in phiếu — đồng bộ 2 chiều với app Bảo hành / app Đặt LK */
  kho_da_in?: number | null; kho_in_luc?: string | null; kho_in_boi?: string | null;
  /** 16/12/2026: 1 = chờ gửi quá SLA hệ gốc (PXK: vi phạm kho_xuat app Đặt LK; TR-: quá 8h) — backend sqlQuaHanGui */
  qua_han?: number;
};
/** 15/12/2026: nhãn trạng thái hiển thị — tách "Chờ gửi" thành Chờ kho in / Kho đã in (như app đổi trả, linh kiện) */
export function nhanTrangThaiGui(d: Pick<DonGui, "trang_thai" | "kho_da_in">): [string, "ok" | "cam" | "red" | "" | "xanh"] {
  if (d.trang_thai === "cho_gui") return d.kho_da_in ? ["Kho đã in — chờ gửi", "xanh"] : ["Chờ kho in", "cam"];
  return TRANG_THAI_GUI[d.trang_thai] ?? [d.trang_thai, ""];
}
export type SuKienGui = { id: string; event_type: string; data: string | null; created_at: string; actor_label: string | null; actor_name: string | null; actor_email: string | null };

export type HanhDongGui = "dong_goi" | "gui" | "dang_gui_ktv" | "hang_tru_kho" | "kho_da_ket_thuc" | "ket_thuc_khong_gui";

// Luồng theo tiền tố + loại đơn (sender_info.loai_don do app Đặt LK gửi).
export const laTraBH = (d: Pick<DonGui, "order_code">) => d.order_code.toUpperCase().startsWith("TR-");
export function thongTinGui(d: Pick<DonGui, "sender_info">): { loai_don?: string; work_url?: string; mien_xuat?: string; creator_email?: string; ma_su_co?: string[] } {
  try {
    const x = d.sender_info ? JSON.parse(d.sender_info) : {};
    const url = typeof x.work_url === "string" && /^https?:\/\//i.test(x.work_url.trim()) ? x.work_url.trim() : undefined; // chỉ link http(s)
    return { ...x, work_url: url };
  } catch { return {}; }
}
const LOAI_DON: Record<string, string> = { mua: "Xuất mua", cong_no: "Xuất công nợ", tra_hang: "Trả hàng" };
export function luongGui(d: Pick<DonGui, "order_code" | "sender_info">): string {
  if (laTraBH(d)) return "Trả bảo hành";
  const ld = thongTinGui(d).loai_don;
  return ld ? LOAI_DON[ld] ?? `Phiếu xuất (${ld})` : "Phiếu xuất LK";
}
export const MIEN: Record<string, string> = { bac: "Miền Bắc", nam: "Miền Nam", MB: "Miền Bắc", MN: "Miền Nam" };
export const gioCho = (d: Pick<DonGui, "info_received_at">) => (Date.now() - new Date(d.info_received_at).getTime()) / 3600_000;

export const apiGuiDi = {
  ds: (tu: string) => request<{ don: DonGui[]; tu: string; sla_gio: number }>(`/api/gui-di?tu=${encodeURIComponent(tu)}`),
  daIn: (ids: string[], da_in: boolean) => request<{ ket_qua: { id: string; order_code?: string; ok: boolean; loi?: string }[]; ok: number; loi: number }>("/api/gui-di/da-in", { method: "POST", body: JSON.stringify({ ids, da_in }) }),
  dem: () => request<{ gd_ton: number; gd_ton_qua_han: number; cho_gui: number; cho_gui_qua_8h: number; cho_in: number; da_in: number; da_gui: number; kenh_im: { code: string; name: string; last_inbound_ok_at: string | null }[] }>("/api/gui-di/dem"),
  chiTiet: (id: string) => request<{ don: DonGui; items: { id: string; item_name: string; quantity: number; unit: string | null; note: string | null }[]; events: SuKienGui[];
    attachments: { id: string; drive_view_url: string | null; file_name: string | null; created_at: string }[]; sla_gio: number }>(`/api/gui-di/${encodeURIComponent(id)}`),
  hanhDong: (id: string, action: HanhDongGui, opt: { tracking_code?: string; photos?: string[]; note?: string } = {}) =>
    api.shipments.externalAction(id, { action, ...opt }),
  danhDau: (id: string, body: { ket_qua: "da_gui" | "ket_thuc"; ghi_chu: string; tracking_code?: string }) =>
    request<{ ok: boolean }>(`/api/gui-di/${encodeURIComponent(id)}/danh-dau`, { method: "POST", body: JSON.stringify(body) }),
  taiAnh: (id: string, f: File) => api.shipments.uploadPhoto(id, f),
};
