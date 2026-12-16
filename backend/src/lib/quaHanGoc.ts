import type { Env } from "../types";
import { goiHeGoc } from "./heGoc";

// TỒN QUÁ HẠN THEO SLA HỆ GỐC (16/12/2026 — chủ hệ thống: chia "Tất cả" thành Đang tồn / Tồn quá hạn / Đã xong / Đã huỷ…,
// "quá hạn" = "kéo về từ các mốc sla của từng hệ thống gốc"). khovan KHÔNG tự tính lại SLA của hệ gốc:
//   - App Đặt LK (he = linhkien): tự tính hạn theo sla_buoc (giờ làm việc) + ghi vi phạm khi quá hạn → GET kho-action/vi-pham/dang-mo
//     (vi phạm còn mở, kèm trạng thái giải trình "Cho giai trinh" / "Da giai trinh" / "Ton CEO").
//   - App Bảo hành (he = suachua, từ 16/12/2026 — giải trình tồn): GET kho-action/sla/dang-mo — mọi đối tượng đang ở bước chủ Kho
//     (2 Kho tiếp nhận thùng, 10 Kho gửi trả, 11B khiếu nại vận chuyển), CẢ dòng chưa quá hạn (qua_han = 0), kèm đã giải trình chưa.
// Mỗi 30 phút kéo cả 2 hệ, mỗi hệ THAY TOÀN BỘ phần của mình trong `qua_han_goc` (1 batch). Kéo lỗi → giữ bản cũ của hệ đó, ghi lỗi vào KV.
// Bước không có hệ gốc: Kế toán / SCVP của khovan = 24h (xem lib/giaiTrinh.ts).

const KV_KEY = "qua-han-goc:lan-keo";
const KV_KEY_BH = "qua-han-goc:lan-keo:suachua";
export type ViPhamGoc = {
  buoc: string; doi_tuong_id: string; phieu_xuat_kho_id: string | null; moc_vao: string | null; han: string | null; so_gio_sla: number | null; khovan_id: string | null;
  // 16/12/2026 (app Đặt LK thêm cột cho giải trình ngược; bản cũ chưa có → để trống)
  id?: number; bo_phan?: string; trang_thai?: string; han_giai_trinh?: string | null; ly_do?: string | null; nguoi_giai_trinh?: string | null; giai_trinh_luc?: string | null;
};
export type SlaBuoc = { ma: string; so_gio: number; tinh_cuoi_tuan: number; bat_tat: number };
export type KetQuaQuaHan = { luc: string; so: number; sla: SlaBuoc[]; loi: string | null };
export type SlaBh = {
  gt_type: string; gt_id: string; ma: string; gd: string; so: string; ten: string; tu: string; han: string | null; sla: number; qua_gio: number;
  qua_han: boolean; tam_dung: boolean; da_giai_trinh: boolean; gt_ly_do: string | null; gt_nguoi: string | null; gt_luc: string | null; mien: string | null;
};
export type KetQuaBh = { luc: string; so: number; sla: { gd: string; so: string; ten: string; sla: number; canh?: number }[]; ly_do: { noi_dung: string; ben: string | null }[]; loi: string | null };

export const lanKeoQuaHan = async (env: Env) => (await env.TOKEN_CACHE.get(KV_KEY, "json").catch(() => null)) as KetQuaQuaHan | null;
export const lanKeoBh = async (env: Env) => (await env.TOKEN_CACHE.get(KV_KEY_BH, "json").catch(() => null)) as KetQuaBh | null;

const TT_LK: Record<string, string> = { "Cho giai trinh": "cho", "Da giai trinh": "da", "Ton CEO": "ton_ceo" };

const INSERT_JSON = `INSERT OR REPLACE INTO qua_han_goc (buoc, ma, khovan_id, moc_vao, han, so_gio_sla, nhan_luc, he, qua_han, vp_id, bo_phan, gt_type, gt_id,
    ten_buoc, so_buoc, qua_gio, mien, gt_trang_thai, han_gt, gt_ly_do, gt_nguoi, gt_luc)
  SELECT json_extract(j.value, '$.buoc'), json_extract(j.value, '$.ma'), json_extract(j.value, '$.khovan_id'), json_extract(j.value, '$.moc_vao'),
         json_extract(j.value, '$.han'), json_extract(j.value, '$.so_gio_sla'), ?, ?, json_extract(j.value, '$.qua_han'), json_extract(j.value, '$.vp_id'),
         json_extract(j.value, '$.bo_phan'), json_extract(j.value, '$.gt_type'), json_extract(j.value, '$.gt_id'), json_extract(j.value, '$.ten_buoc'),
         json_extract(j.value, '$.so_buoc'), json_extract(j.value, '$.qua_gio'), json_extract(j.value, '$.mien'), json_extract(j.value, '$.gt_trang_thai'),
         json_extract(j.value, '$.han_gt'), json_extract(j.value, '$.gt_ly_do'), json_extract(j.value, '$.gt_nguoi'), json_extract(j.value, '$.gt_luc')
  FROM json_each(?) j`;

/** Kéo cả 2 hệ (cron 30 phút + nút "Kéo ngay"). Trả kết quả app Đặt LK (giữ kiểu cũ cho nơi đang dùng). */
export async function keoQuaHanGoc(env: Env): Promise<KetQuaQuaHan> {
  const [lk] = await Promise.all([keoLinhKien(env), keoBaoHanh(env)]);
  return lk;
}

async function keoLinhKien(env: Env): Promise<KetQuaQuaHan> {
  const luc = new Date().toISOString();
  const r = await goiHeGoc<{ vi_pham: ViPhamGoc[]; sla: SlaBuoc[] }>(env, "linhkien", "GET", "/vi-pham/dang-mo", undefined, { timeoutMs: 20_000 });
  if (!r.ok) {
    const cu = await lanKeoQuaHan(env);
    const kq = { luc: cu?.luc ?? luc, so: cu?.so ?? 0, sla: cu?.sla ?? [], loi: `${new Date(luc).toISOString()} — ${r.thongBao}` };
    await env.TOKEN_CACHE.put(KV_KEY, JSON.stringify(kq)).catch(() => undefined);
    return kq;
  }
  const rows = (r.data.vi_pham ?? []).map((v) => ({
    buoc: v.buoc,
    // Phiếu xuất: mã thực thể = mã phiếu (PMH-/PCN-/PTL-…); còn lại = doi_tuong_id (TLK-…, DDH-…, mã phiếu giao nhận).
    ma: String((v.buoc === "kho_xuat" ? v.phieu_xuat_kho_id : null) ?? v.doi_tuong_id ?? "").trim().toUpperCase(),
    khovan_id: v.khovan_id ?? null, moc_vao: v.moc_vao, han: v.han, so_gio_sla: v.so_gio_sla,
    qua_han: 1, vp_id: v.id ?? null, bo_phan: v.bo_phan ?? null,
    // App Đặt LK bản cũ chưa gửi trạng thái → coi như đang chờ giải trình (không có id thì không giải trình ngược được — chỉ hiện)
    gt_trang_thai: v.trang_thai ? TT_LK[v.trang_thai] ?? "cho" : "cho",
    han_gt: v.han_giai_trinh ?? null, gt_ly_do: v.ly_do ?? null, gt_nguoi: v.nguoi_giai_trinh ?? null, gt_luc: v.giai_trinh_luc ?? null,
  })).filter((x) => x.ma);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM qua_han_goc WHERE he = 'linhkien'"),
    env.DB.prepare(INSERT_JSON).bind(luc, "linhkien", JSON.stringify(rows)),
  ]);
  const kq: KetQuaQuaHan = { luc, so: rows.length, sla: r.data.sla ?? [], loi: null };
  await env.TOKEN_CACHE.put(KV_KEY, JSON.stringify(kq)).catch(() => undefined);
  return kq;
}

async function keoBaoHanh(env: Env): Promise<KetQuaBh> {
  const luc = new Date().toISOString();
  const r = await goiHeGoc<{ items: SlaBh[]; sla: KetQuaBh["sla"]; ly_do: KetQuaBh["ly_do"] }>(env, "suachua", "GET", "/sla/dang-mo", undefined, { timeoutMs: 20_000 });
  if (!r.ok) {
    const cu = await lanKeoBh(env);
    const kq: KetQuaBh = { luc: cu?.luc ?? luc, so: cu?.so ?? 0, sla: cu?.sla ?? [], ly_do: cu?.ly_do ?? [], loi: `${luc} — ${r.thongBao}` };
    await env.TOKEN_CACHE.put(KV_KEY_BH, JSON.stringify(kq)).catch(() => undefined);
    return kq;
  }
  const rows = (r.data.items ?? []).map((v) => ({
    buoc: v.gd, ma: String(v.ma ?? "").trim().toUpperCase(), khovan_id: null, moc_vao: v.tu, han: v.han, so_gio_sla: v.sla,
    qua_han: v.qua_han ? 1 : 0, gt_type: v.gt_type, gt_id: v.gt_id, ten_buoc: v.ten, so_buoc: v.so, qua_gio: v.qua_gio, mien: v.mien,
    gt_trang_thai: v.qua_han && !v.tam_dung ? (v.da_giai_trinh ? "da" : "cho") : v.da_giai_trinh ? "da" : null,
    gt_ly_do: v.gt_ly_do, gt_nguoi: v.gt_nguoi, gt_luc: v.gt_luc,
  })).filter((x) => x.ma);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM qua_han_goc WHERE he = 'suachua'"),
    env.DB.prepare(INSERT_JSON).bind(luc, "suachua", JSON.stringify(rows)),
  ]);
  const kq: KetQuaBh = { luc, so: rows.length, sla: r.data.sla ?? [], ly_do: r.data.ly_do ?? [], loi: null };
  await env.TOKEN_CACHE.put(KV_KEY_BH, JSON.stringify(kq)).catch(() => undefined);
  return kq;
}

/** SQL: phiếu giao nhận s đang chờ GS khu vực đã bị app Đặt LK ghi quá hạn SLA. */
export const SQL_GS_QUA_HAN = `EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.buoc = 'gs_xac_nhan_may' AND (q.khovan_id = s.id OR q.ma = UPPER(s.order_code)))`;
/** SQL: đơn gửi đi s (phiếu xuất app Đặt LK) đã bị ghi quá hạn bước Kho xuất hàng. */
export const SQL_PXK_QUA_HAN = `EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.buoc = 'kho_xuat' AND (q.ma = UPPER(s.order_code) OR q.ma = UPPER(COALESCE(s.export_slip_code, ''))))`;
/** SQL: phiếu trả TR- s đã quá SLA bước 10 "Kho đóng gói & gửi trả" theo app Bảo hành (16/12/2026 — thay mốc tạm 8h giờ đồng hồ). */
export const SQL_TR_QUA_HAN = `EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.he = 'suachua' AND q.buoc = 'tra_da_duyet_ke_toan' AND q.qua_han = 1 AND q.ma = UPPER(s.order_code))`;
