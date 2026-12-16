import { request } from "./client";

// Giải trình tồn / quá SLA (16/12/2026) — backend routes/giai-trinh.ts + lib/giaiTrinh.ts.
export type He = "linhkien" | "suachua" | "khovan";
export type Ai = "kho" | "ke_toan" | "scvp" | "gs";
export type TrangThaiGt = "cho" | "da" | "ton_ceo";
export interface ViecGt {
  key: string; he: He; buoc: string; ten_buoc: string; so_buoc: string | null; ma: string; shipment_id: string | null;
  tu: string | null; han: string | null; qua_gio: number | null; trang_thai: TrangThaiGt; han_gt: string | null;
  gt_ly_do: string | null; gt_nguoi: string | null; gt_luc: string | null; mien: string | null; ai: Ai; duoc_gt: boolean;
  vp_id: number | null; gt_type: string | null; gt_id: string | null;
}
export interface LichSuGt { id: string; he: He; buoc: string; ma: string; shipment_id: string | null; ly_do: string; loai_loi: string | null; noi_dung: string | null;
  bang_chung: string | null; nguoi_email: string; nguoi_ten: string | null; luc: string; ket_qua: string }
export type DemGt = { cho_toi: number; cho: number; ton_ceo: number; da: number };

export const TEN_HE: Record<He, string> = { linhkien: "App Đặt LK", suachua: "App Bảo hành", khovan: "Kho vận" };
export const TEN_AI: Record<Ai, string> = { kho: "Kho", ke_toan: "Kế toán", scvp: "SCVP", gs: "GS khu vực" };
export const TT_GT: Record<TrangThaiGt, [string, string]> = { cho: ["Chờ giải trình", "b-err"], da: ["Đã giải trình", "b-ok"], ton_ceo: ["Tồn CEO", "b-vio"] };

const qs = (o: Record<string, string | undefined>) => { const p = Object.entries(o).filter(([, v]) => v); return p.length ? `?${new URLSearchParams(p as [string, string][])}` : ""; };

export const apiGiaiTrinh = {
  ds: (o: { ma?: string; shipment_id?: string } = {}) =>
    request<{ viec: ViecGt[]; vai_tro: Ai[]; dem: DemGt; keo: Record<"linhkien" | "suachua", { luc: string; loi: string | null } | null> }>(`/api/giai-trinh${qs(o)}`),
  lichSu: () => request<{ items: LichSuGt[] }>("/api/giai-trinh/lich-su"),
  lyDo: (he: He) => request<{ ly_do: string[]; loai_loi: [string, string][]; bat_bang_chung: string }>(`/api/giai-trinh/ly-do?he=${he}`),
  gui: (b: { keys: string[]; ly_do: string; loai_loi: string; noi_dung: string; bang_chung_chu?: string; bang_chung_anh?: string[] }) =>
    request<{ success: boolean; ket_qua: { key: string; ma: string; ok: boolean; loi?: string }[]; error?: string }>("/api/giai-trinh", { method: "POST", body: JSON.stringify(b) }),
  anh: (file: File) => { const fd = new FormData(); fd.append("file", file); return request<{ url: string }>("/api/giai-trinh/anh", { method: "POST", body: fd }); },
};
