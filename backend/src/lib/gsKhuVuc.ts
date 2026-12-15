import { nanoid } from "nanoid";
import type { Env } from "../types";
import { goiHeGoc } from "./heGoc";
import { baoNguoiNhanPhieu } from "./thongBao";

/**
 * PHƯƠNG ÁN "GS KHU VỰC XÁC NHẬN" (15/12/2026, migration 0008 — chủ hệ thống: "thêm 1 luồng 'GS khu vực xác nhận' => thông tin tương tự bàn giao
 * KTV SCVP. => đẩy sang app linh kiện thêm menu 'Chờ giám sát xác nhận máy từ kho' => thêm SLA 8h + cảnh báo như các logic khác").
 * Chốt: GS = GS chính khu vực của KTV (đồng bộ từ app Đặt LK, hiện mặc định), không có thì Kho chọn; GS Xác nhận / Từ chối (lý do) trên app Đặt LK;
 * SLA 8 giờ làm việc tính bên app Đặt LK ("Quá hạn & vi phạm").
 *
 * Luồng: Kho tạo / sửa phiếu → dayYeuCauGs (POST app Đặt LK /gs-may, gọi lặp được) — lỗi thì gs_day = 0, cron 5 phút đẩy lại.
 * GS xử lý → app Đặt LK báo POST /api/v1/gs-may/:id/ket-qua (routes/gs-may-in.ts) → nhanKetQuaGs cập nhật ticket dept_gs_kv.
 * Phòng sót: cron đối chiếu GET /gs-may/trang-thai các ticket còn chờ. Kho đổi phương án khi GS chưa xử lý → huyYeuCauGs.
 */
export const DEPT_GS = "dept_gs_kv";
export type KhuVucGs = { ma: string; ten: string | null; gs_email: string | null; gs_ten: string | null };

export async function dsKhuVucGs(env: Env) {
  return goiHeGoc<{ khu_vuc: KhuVucGs[] }>(env, "linhkien", "GET", "/gs-may/khu-vuc", undefined, { timeoutMs: 10_000 });
}

type DongPhieu = {
  id: string; order_code: string; phuong_an: string | null; gs_khu_vuc_ma: string | null; gs_email: string | null; sender_ma: string | null; sender_name: string | null;
  loai_doi_tuong: string | null; goods_type: string | null; item_condition: string | null; brand_name: string | null; so_thung: number | null; carrier_name: string | null;
  tracking_code: string | null; inquiry_code: string | null; note: string | null; mien: string | null; nguoi_nhan: string | null; created_at: string;
};

/** Đẩy (hoặc cập nhật) yêu cầu sang app Đặt LK. Ghi gs_day / gs_day_loi. Không ném lỗi. */
export async function dayYeuCauGs(env: Env, shipmentId: string): Promise<{ ok: boolean; loi?: string }> {
  const p = await env.DB.prepare(
    `SELECT s.id, s.order_code, s.phuong_an, s.gs_khu_vuc_ma, s.gs_email, s.sender_ma, s.sender_name, s.loai_doi_tuong, s.goods_type, s.item_condition,
            b.name AS brand_name, s.so_thung, s.carrier_name, s.tracking_code, s.inquiry_code, s.note, s.mien, u.name AS nguoi_nhan, s.created_at
       FROM shipments s LEFT JOIN brands b ON b.id = s.brand_id LEFT JOIN users u ON u.id = s.goods_received_by WHERE s.id = ?`
  ).bind(shipmentId).first<DongPhieu>();
  if (!p || p.phuong_an !== "gs_khu_vuc") return { ok: false, loi: "Phiếu không còn phương án GS khu vực" };
  const kq = await goiHeGoc(env, "linhkien", "POST", "/gs-may", {
    id: p.id, ma_phieu: p.order_code, khu_vuc_ma: p.gs_khu_vuc_ma, email_gs: p.gs_email, ktv_ma: p.sender_ma, nguoi_gui: p.sender_name,
    loai_doi_tuong: p.loai_doi_tuong, hang: p.goods_type, tinh_trang: p.item_condition, nhan_hang: p.brand_name, so_thung: p.so_thung, dvvc: p.carrier_name,
    ma_van_chuyen: p.tracking_code, ma_yeu_cau: p.inquiry_code, ghi_chu: p.note, mien: p.mien, kho_nguoi_nhan: p.nguoi_nhan, kho_nhan_luc: p.created_at,
  }, { timeoutMs: 12_000 });
  const loi = kq.ok ? null : kq.thongBao;
  await env.DB.prepare("UPDATE shipments SET gs_day = ?, gs_day_loi = ? WHERE id = ?").bind(kq.ok ? 1 : 0, loi, shipmentId).run();
  return kq.ok ? { ok: true } : { ok: false, loi: loi ?? "Lỗi" };
}

/** Kho đổi phương án khi GS chưa xử lý. trả "da_xu_ly" nếu GS đã xác nhận / từ chối bên app Đặt LK. */
export async function huyYeuCauGs(env: Env, shipmentId: string): Promise<"ok" | "da_xu_ly" | "loi"> {
  const kq = await goiHeGoc(env, "linhkien", "POST", `/gs-may/${encodeURIComponent(shipmentId)}/huy`, {}, { timeoutMs: 10_000 });
  if (kq.ok) return "ok";
  return kq.status === 409 ? "da_xu_ly" : "loi";
}

/** Ghi kết quả GS vào ticket dept_gs_kv (chỉ khi còn chờ). Trả true nếu vừa ghi. */
export async function nhanKetQuaGs(env: Env, shipmentId: string, b: { ket_qua: "xac_nhan" | "tu_choi"; nguoi_ten?: string | null; nguoi_email?: string | null; ly_do?: string | null; luc?: string | null }) {
  const now = new Date().toISOString();
  const nguoi = b.nguoi_ten || b.nguoi_email || "GS khu vực";
  const r = await env.DB.prepare(
    `UPDATE handover_tickets SET response_status = ?, response_note = ?, responded_at = ?, responded_by = ?, updated_at = ?
      WHERE shipment_id = ? AND department_id = ? AND response_status = 'pending'`
  ).bind(b.ket_qua === "xac_nhan" ? "acknowledged" : "rejected", b.ly_do?.trim() || null, now, `${nguoi} (app Đặt LK)`, now, shipmentId, DEPT_GS).run();
  if (!r.meta.changes) return false;
  await env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, actor_label, data, created_at) VALUES (?, ?, 'ticket_response', NULL, ?, ?, ?)")
    .bind(nanoid(), shipmentId, `${nguoi} (GS)`, JSON.stringify({ ket_qua: b.ket_qua, ghi_chu: b.ly_do ?? null, note: b.ket_qua === "xac_nhan" ? "GS khu vực xác nhận" : "GS khu vực từ chối", luc_gs: b.luc ?? null }), now).run();
  if (b.ket_qua === "tu_choi") await baoNguoiNhanPhieu(env, shipmentId, "GS khu vực từ chối phiếu", `${nguoi}: ${b.ly_do ?? ""}`, "tu-choi").catch(() => undefined);
  return true;
}

/** Cron 5 phút: đẩy lại yêu cầu chưa sang được + đối chiếu ticket còn chờ (phòng sót bản tin kết quả). */
export async function cronGs(env: Env) {
  const { results: chuaDay } = await env.DB.prepare(
    `SELECT s.id FROM shipments s JOIN handover_tickets t ON t.shipment_id = s.id AND t.department_id = ? AND t.response_status = 'pending'
      WHERE s.phuong_an = 'gs_khu_vuc' AND COALESCE(s.gs_day, 0) = 0 LIMIT 20`
  ).bind(DEPT_GS).all<{ id: string }>();
  for (const r of chuaDay) await dayYeuCauGs(env, r.id);

  const { results: dangCho } = await env.DB.prepare(
    `SELECT s.id FROM shipments s JOIN handover_tickets t ON t.shipment_id = s.id AND t.department_id = ? AND t.response_status = 'pending'
      WHERE s.phuong_an = 'gs_khu_vuc' AND s.gs_day = 1 ORDER BY COALESCE(t.doi_chieu_luc, '') LIMIT 100`
  ).bind(DEPT_GS).all<{ id: string }>();
  if (!dangCho.length) return;
  const kq = await goiHeGoc<{ phieu: { id: string; trang_thai: string; nguoi_xu_ly: string | null; nguoi_xu_ly_ten: string | null; xu_ly_luc: string | null; ly_do: string | null }[] }>(
    env, "linhkien", "GET", `/gs-may/trang-thai?ids=${encodeURIComponent(dangCho.map((r) => r.id).join(","))}`);
  if (!kq.ok) return;
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE handover_tickets SET doi_chieu_luc = ? WHERE department_id = ? AND shipment_id IN (SELECT value FROM json_each(?))`)
    .bind(now, DEPT_GS, JSON.stringify(dangCho.map((r) => r.id))).run().catch(() => undefined);
  const theoId = new Map(kq.data.phieu.map((p) => [p.id, p]));
  for (const r of dangCho) {
    const p = theoId.get(r.id);
    if (!p) { await env.DB.prepare("UPDATE shipments SET gs_day = 0, gs_day_loi = 'App Đặt LK chưa có yêu cầu — đẩy lại' WHERE id = ?").bind(r.id).run(); continue; }
    if (p.trang_thai === "GS da xac nhan" || p.trang_thai === "GS tu choi") {
      await nhanKetQuaGs(env, r.id, { ket_qua: p.trang_thai === "GS da xac nhan" ? "xac_nhan" : "tu_choi", nguoi_ten: p.nguoi_xu_ly_ten, nguoi_email: p.nguoi_xu_ly, ly_do: p.ly_do, luc: p.xu_ly_luc });
    }
  }
}
