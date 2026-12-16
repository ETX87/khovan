import type { Env } from "../types";
import { goiHeGoc } from "./heGoc";

// TỒN QUÁ HẠN THEO SLA HỆ GỐC (16/12/2026 — chủ hệ thống: chia "Tất cả" thành Đang tồn / Tồn quá hạn / Đã xong / Đã huỷ…,
// "quá hạn" = "kéo về từ các mốc sla của từng hệ thống gốc").
// App Đặt LK tự tính hạn theo cấu hình sla_buoc (giờ làm việc, bật/tắt từng bước) và ghi vi phạm khi quá hạn. khovan KHÔNG tự tính lại:
// mỗi 30 phút kéo GET kho-action/vi-pham/dang-mo (vi phạm còn mở) rồi THAY TOÀN BỘ bảng `qua_han_goc` trong 1 batch.
// Kéo lỗi → giữ bản cũ (không xoá), ghi lỗi vào KV để màn Kết nối hệ thống / tooltip hiện.
// Bước tính SLA hệ gốc khác khovan (Kế toán / SCVP của khovan = 24h; phiếu TR- app Bảo hành chưa có SLA → mốc 8h của Gửi đi) — xem TONG_HOP_LOGIC.md.

const KV_KEY = "qua-han-goc:lan-keo";
export type ViPhamGoc = { buoc: string; doi_tuong_id: string; phieu_xuat_kho_id: string | null; moc_vao: string | null; han: string | null; so_gio_sla: number | null; khovan_id: string | null };
export type SlaBuoc = { ma: string; so_gio: number; tinh_cuoi_tuan: number; bat_tat: number };
export type KetQuaQuaHan = { luc: string; so: number; sla: SlaBuoc[]; loi: string | null };

export const lanKeoQuaHan = async (env: Env) => (await env.TOKEN_CACHE.get(KV_KEY, "json").catch(() => null)) as KetQuaQuaHan | null;

export async function keoQuaHanGoc(env: Env): Promise<KetQuaQuaHan> {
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
  })).filter((x) => x.ma);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM qua_han_goc"),
    env.DB.prepare(
      `INSERT OR REPLACE INTO qua_han_goc (buoc, ma, khovan_id, moc_vao, han, so_gio_sla, nhan_luc)
       SELECT json_extract(j.value, '$.buoc'), json_extract(j.value, '$.ma'), json_extract(j.value, '$.khovan_id'), json_extract(j.value, '$.moc_vao'),
              json_extract(j.value, '$.han'), json_extract(j.value, '$.so_gio_sla'), ? FROM json_each(?) j`
    ).bind(luc, JSON.stringify(rows)),
  ]);
  const kq: KetQuaQuaHan = { luc, so: rows.length, sla: r.data.sla ?? [], loi: null };
  await env.TOKEN_CACHE.put(KV_KEY, JSON.stringify(kq)).catch(() => undefined);
  return kq;
}

/** SQL: phiếu giao nhận s đang chờ GS khu vực đã bị app Đặt LK ghi quá hạn SLA. */
export const SQL_GS_QUA_HAN = `EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.buoc = 'gs_xac_nhan_may' AND (q.khovan_id = s.id OR q.ma = UPPER(s.order_code)))`;
/** SQL: đơn gửi đi s (phiếu xuất app Đặt LK) đã bị ghi quá hạn bước Kho xuất hàng. */
export const SQL_PXK_QUA_HAN = `EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.buoc = 'kho_xuat' AND (q.ma = UPPER(s.order_code) OR q.ma = UPPER(COALESCE(s.export_slip_code, ''))))`;
