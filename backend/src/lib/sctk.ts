import { nanoid } from "nanoid";
import type { Env } from "../types";
import { chiMucRong, ghep1, SCTK_LECH_NGAY, themChiMuc, type KetQuaGhep, type LoSctk, type PhieuScvp } from "./sctkGhep";

// Đồng bộ phiếu "Giao KTV SCVP" với app Sửa chữa tại kho (SCTK) — 31/12/2026, chủ hệ thống: "khovan tự lấy kết quả SCVP",
// "các đơn cũ từ appsheet cho auto duyệt đã nhận (vì từ hệ thống cũ) - các đơn không tự đồng bộ được cho phép kho xác nhận thay (nhập lý do…)".
// API bên đó CHỈ ĐỌC: có lô khớp = bên sửa chữa đã nhận máy → ticket SCVP "acknowledged", ma_xac_nhan = mã lô LH-….
// Chạy trong cron */5, mỗi 15 phút. Khoá: secret SCTK_API_KEY (thiếu = tắt, không lỗi).
const GOC = "https://sua-chua-tai-kho.web.app/api/doi-tac/v1/lo-hang";
const KV_KEY = "sctk_dong_bo";
const DEPT = "dept_scvp";
/** Phiếu chuyển từ AppSheet tới hết ngày này: không khớp lô thì tự duyệt "đã nhận" (hệ thống cũ). Phiếu sau mốc không tự duyệt. */
export const MOC_APPSHEET_CU = "2026-12-31T17:00:00.000Z";
/** Kho chỉ xác nhận thay khi phiếu đã giao quá mốc này mà đồng bộ chưa khớp (≈ 4 lượt). */
export const THAY_SAU_PHUT = 60;
const NGAY_QUET = 14, NGAY_QUET_DAU = 45, SO_TRANG_TOI_DA = 10, CO_TRANG = 300;

export type KetQuaSctk = { luc: string; ok_luc: string | null; loi: string | null; cho: number; khop: number; appsheet: number; cho_nguoi_gui: number };
export const ketQuaSctk = (env: Env) => env.TOKEN_CACHE.get<KetQuaSctk>(KV_KEY, "json");

async function docLo(khoa: string, tuNgay: string) {
  const cm = chiMucRong();
  let conTro: string | null = null;
  for (let i = 0; ; i++) {
    if (i >= SO_TRANG_TOI_DA) throw new Error(`Quá ${SO_TRANG_TOI_DA} trang lô — thu hẹp khoảng ngày`);
    const q = new URLSearchParams({ tu_ngay: tuNgay, gioi_han: String(CO_TRANG) });
    if (conTro) q.set("con_tro", conTro);
    const r = await fetch(`${GOC}?${q}`, { headers: { "X-API-Key": khoa }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Sửa chữa tại kho trả HTTP ${r.status}`);
    const d = await r.json<{ ok?: boolean; duLieu?: LoSctk[]; conTiep?: boolean; conTro?: string | null }>();
    if (!d.ok || !Array.isArray(d.duLieu)) throw new Error("Sửa chữa tại kho trả dữ liệu không đúng dạng");
    themChiMuc(cm, d.duLieu);
    if (!d.conTiep || !d.conTro) return cm;
    conTro = d.conTro;
  }
}

/** Ghi "đã nhận" cho 1 ticket còn chờ; ai xác nhận trước (KTV SCVP / cổng API / Kho) thì giữ nguyên, không đè. */
async function ghiNhan(env: Env, p: { id: string; ticket_id: string }, nguoi: string, ghiChu: string, lo: string[], kenh: string) {
  const now = new Date().toISOString();
  const [u] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE handover_tickets SET response_status = 'acknowledged', ma_xac_nhan = ?, response_note = ?, responded_at = ?, responded_by = ?, updated_at = ?
        WHERE id = ? AND response_status = 'pending'`
    ).bind(lo.join(", ") || null, ghiChu, now, nguoi, now, p.ticket_id),
    // changes() = số dòng của lệnh ngay trước: chỉ ghi nhật ký khi vừa đổi trạng thái thật
    env.DB.prepare(
      `INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) SELECT ?, ?, 'ticket_response', ?, ?, ? WHERE changes() > 0`
    ).bind(nanoid(), p.id, nguoi, JSON.stringify({ kenh, ket_qua: "xac_nhan", ghi_chu: ghiChu, lo }), now),
  ]);
  return u.meta.changes > 0;
}

export const ghiChuGhep = (k: KetQuaGhep) => `Khớp ${k.theo === "van_don" ? "mã vận đơn" : "mã case"} ${k.ma.join(", ")} với lô ${k.lo.join(", ")}`;

export async function dongBoSctk(env: Env): Promise<KetQuaSctk | null> {
  if (!env.SCTK_API_KEY) return null;
  const luc = new Date().toISOString();
  const truoc = await ketQuaSctk(env);
  const kq: KetQuaSctk = { luc, ok_luc: truoc?.ok_luc ?? null, loi: null, cho: 0, khop: 0, appsheet: 0, cho_nguoi_gui: 0 };
  try {
    const { results: ds } = await env.DB.prepare(
      `SELECT s.id, s.order_code, s.source_type, s.mien, s.tracking_code, s.note, s.inquiry_code, s.created_at, s.goods_received_at, s.nguoi_gui_chua_xd, t.id AS ticket_id
         FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id
        WHERE t.department_id = ? AND t.response_status = 'pending' AND s.phuong_an = 'scvp' ORDER BY s.created_at`
    ).bind(DEPT).all<PhieuScvp & { ticket_id: string; source_type: string; nguoi_gui_chua_xd: number }>();
    kq.cho = ds.length;
    const nhanLuc = (p: PhieuScvp) => Date.parse(p.goods_received_at ?? p.created_at);
    const san = Date.now() - (truoc?.ok_luc ? NGAY_QUET : NGAY_QUET_DAU) * 86400_000;
    const canXet = ds.filter((p) => nhanLuc(p) >= san);
    const xong = new Set<string>();
    if (canXet.length) {
      const tu = new Date(Math.min(...canXet.map(nhanLuc)) - SCTK_LECH_NGAY * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
      const cm = await docLo(env.SCTK_API_KEY, tu);
      for (const p of canXet) {
        const k = ghep1(p, cm);
        if (!k) continue;
        // Người gửi "Chưa xác định": phải có người chọn người gửi → không tự đóng (chốt 31/12/2026)
        if (p.nguoi_gui_chua_xd) { kq.cho_nguoi_gui++; continue; }
        if (await ghiNhan(env, p, "Tự động từ Sửa chữa tại kho", ghiChuGhep(k), k.lo, "sctk_tu_dong")) kq.khop++;
        xong.add(p.id);
      }
    }
    for (const p of ds) {
      if (xong.has(p.id) || p.source_type !== "appsheet" || p.created_at >= MOC_APPSHEET_CU || p.nguoi_gui_chua_xd) continue;
      if (await ghiNhan(env, p, "Tự động — phiếu AppSheet cũ", "Phiếu từ hệ thống cũ (AppSheet) — tự duyệt đã nhận", [], "appsheet_cu")) kq.appsheet++;
    }
    kq.ok_luc = luc;
  } catch (e) {
    kq.loi = e instanceof Error ? e.message : String(e);
    console.error("[sctk]", kq.loi);
  }
  await env.TOKEN_CACHE.put(KV_KEY, JSON.stringify(kq));
  return kq;
}
