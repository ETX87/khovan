import { nanoid } from "nanoid";
import type { Env } from "../types";
import { mocMoLai } from "./moLai";

// Áp trạng thái hệ gốc báo về lên 1 đơn khovan (14/12/2026, cách B "app Bảo hành chủ động báo về" + rà soát nửa đêm).
// Dùng chung cho POST /api/v1/inbound/orders/:code/status và lib/raSoatDem.ts.
// - Chỉ ghi khi thực sự đổi (gọi lặp / rà soát lại không sinh sự kiện thừa).
// - Đổi box_status theo kiểu CAS (WHERE box_status = trạng thái vừa đọc) — 2 nguồn cùng ghi không đè nhau.
// - Quay về "pending" (hệ gốc huỷ gửi) → bỏ mã vận đơn cũ (hệ gốc cũng xoá).
// - `buoc` = bước hệ gốc đã làm (vd ktv_da_nhan, ket_thuc_khong_gui) → sự kiện external_action để màn Gửi đi xếp "Đã kết thúc".

export const BOX_STATUS_HE_GOC = ["pending", "received", "handed_over", "qc_rejected", "cancelled"] as const;
export type BoxStatusHeGoc = (typeof BOX_STATUS_HE_GOC)[number];

export async function apTrangThaiHeGoc(
  env: Env,
  s: { id: string; box_status: string },
  p: { box_status: BoxStatusHeGoc; buoc?: string | null; note?: string | null; tracking_code?: string | null },
  actorLabel: string
): Promise<boolean> {
  const now = new Date().toISOString();
  let doi = false;
  if (s.box_status !== p.box_status) {
    const r = await env.DB.prepare(
      `UPDATE shipments SET box_status = ?1,
              goods_received_at = CASE WHEN ?1 = 'received' THEN ?2 ELSE goods_received_at END,
              tracking_code = CASE WHEN ?1 = 'pending' THEN ?3 ELSE COALESCE(?3, tracking_code) END, updated_at = ?2
        WHERE id = ?4 AND box_status = ?5`
    ).bind(p.box_status, now, p.tracking_code || null, s.id, s.box_status).run();
    if (r.meta.changes > 0) {
      doi = true;
      await env.DB.prepare(
        "INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) VALUES (?, ?, 'status_changed', ?, ?, ?)"
      ).bind(nanoid(), s.id, actorLabel, JSON.stringify({ box_status: p.box_status, tu: s.box_status, note: p.note ?? null }), now).run();
    }
  } else if (p.tracking_code) {
    await env.DB.prepare("UPDATE shipments SET tracking_code = ? WHERE id = ? AND COALESCE(tracking_code, '') = ''").bind(p.tracking_code, s.id).run();
  }
  if (p.buoc) {
    const co = await env.DB.prepare(
      `SELECT 1 FROM shipment_events WHERE shipment_id = ?1 AND event_type = 'external_action' AND json_extract(data, '$.action') = ?2
          AND created_at > ${mocMoLai("?1")} LIMIT 1`
    ).bind(s.id, p.buoc).first();
    if (!co) {
      doi = true;
      await env.DB.prepare(
        "INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) VALUES (?, ?, 'external_action', ?, ?, ?)"
      ).bind(nanoid(), s.id, actorLabel, JSON.stringify({ action: p.buoc, note: p.note ?? null, nguon: "he_goc" }), now).run();
    }
  }
  return doi;
}

// 14/12/2026: bổ sung khu vực / PXK / mã sự cố còn thiếu cho 1 đơn (hệ gốc báo lại, rà soát đêm). Chỉ điền ô đang trống — không đè dữ liệu đã có
// (riêng mã sự cố: thay bằng danh sách mới nhất hệ gốc gửi, lưu sender_info.ma_su_co). Trả true nếu có ghi.
export async function boSungThongTin(
  env: Env,
  s: { id: string },
  p: { mien?: string | null; export_slip_code?: string | null; ma_su_co?: string[] | null }
): Promise<boolean> {
  const sc = p.ma_su_co?.length ? JSON.stringify(p.ma_su_co) : null;
  if (!p.mien && !p.export_slip_code && !sc) return false;
  const r = await env.DB.prepare(
    `UPDATE shipments SET mien = COALESCE(mien, ?1), export_slip_code = COALESCE(NULLIF(export_slip_code, ''), ?2),
            sender_info = CASE WHEN ?3 IS NULL THEN sender_info
                               WHEN json_valid(sender_info) THEN json_set(sender_info, '$.ma_su_co', json(?3))
                               ELSE json_object('ma_su_co', json(?3)) END
      WHERE id = ?4 AND ((?1 IS NOT NULL AND mien IS NULL)
                      OR (?2 IS NOT NULL AND COALESCE(export_slip_code, '') = '')
                      OR (?3 IS NOT NULL AND (NOT json_valid(sender_info) OR COALESCE(json_extract(sender_info, '$.ma_su_co'), '[]') <> json(?3))))`
  ).bind(p.mien ?? null, p.export_slip_code || null, sc, s.id).run();
  return r.meta.changes > 0;
}

// 14/12/2026 (rà soát lần đầu bị ngắt giữa chừng: ~2.400 phiếu xuất × vài truy vấn riêng lẻ vượt giới hạn truy vấn của 1 lần chạy Worker):
// bản "dựng lệnh" của apTrangThaiHeGoc + boSungThongTin — rà soát gom cả lô vào 1 DB.batch. `dem` = chỉ số lệnh mà changes > 0 nghĩa là "có đổi".
export function lenhTrangThaiHeGoc(
  env: Env,
  s: { id: string; box_status: string },
  p: { box_status: BoxStatusHeGoc; buoc?: string | null; note?: string | null; tracking_code?: string | null },
  actorLabel: string,
  now: string
): { stmts: D1PreparedStatement[]; dem: number[] } {
  const stmts: D1PreparedStatement[] = [];
  const dem: number[] = [];
  if (s.box_status !== p.box_status) {
    dem.push(stmts.length);
    stmts.push(env.DB.prepare(
      `UPDATE shipments SET box_status = ?1, goods_received_at = CASE WHEN ?1 = 'received' THEN ?2 ELSE goods_received_at END,
              tracking_code = CASE WHEN ?1 = 'pending' THEN ?3 ELSE COALESCE(?3, tracking_code) END, updated_at = ?2
        WHERE id = ?4 AND box_status = ?5`
    ).bind(p.box_status, now, p.tracking_code || null, s.id, s.box_status));
    stmts.push(env.DB.prepare(
      "INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) SELECT ?, ?, 'status_changed', ?, ?, ? WHERE changes() > 0"
    ).bind(nanoid(), s.id, actorLabel, JSON.stringify({ box_status: p.box_status, tu: s.box_status, note: p.note ?? null }), now));
  } else if (p.tracking_code) {
    stmts.push(env.DB.prepare("UPDATE shipments SET tracking_code = ? WHERE id = ? AND COALESCE(tracking_code, '') = ''").bind(p.tracking_code, s.id));
  }
  if (p.buoc) {
    dem.push(stmts.length);
    stmts.push(env.DB.prepare(
      `INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at)
       SELECT ?1, ?2, 'external_action', ?3, ?4, ?5 WHERE NOT EXISTS (
         SELECT 1 FROM shipment_events WHERE shipment_id = ?2 AND event_type = 'external_action' AND json_extract(data, '$.action') = ?6
            AND created_at > ${mocMoLai("?2")})`
    ).bind(nanoid(), s.id, actorLabel, JSON.stringify({ action: p.buoc, note: p.note ?? null, nguon: "he_goc" }), now, p.buoc));
  }
  return { stmts, dem };
}

export function lenhBoSungThongTin(
  env: Env,
  s: { id: string },
  p: { mien?: string | null; export_slip_code?: string | null; ma_su_co?: string[] | null }
): D1PreparedStatement | null {
  const sc = p.ma_su_co?.length ? JSON.stringify(p.ma_su_co) : null;
  if (!p.mien && !p.export_slip_code && !sc) return null;
  return env.DB.prepare(
    `UPDATE shipments SET mien = COALESCE(mien, ?1), export_slip_code = COALESCE(NULLIF(export_slip_code, ''), ?2),
            sender_info = CASE WHEN ?3 IS NULL THEN sender_info
                               WHEN json_valid(sender_info) THEN json_set(sender_info, '$.ma_su_co', json(?3))
                               ELSE json_object('ma_su_co', json(?3)) END
      WHERE id = ?4 AND ((?1 IS NOT NULL AND mien IS NULL)
                      OR (?2 IS NOT NULL AND COALESCE(export_slip_code, '') = '')
                      OR (?3 IS NOT NULL AND (NOT json_valid(sender_info) OR COALESCE(json_extract(sender_info, '$.ma_su_co'), '[]') <> json(?3))))`
  ).bind(p.mien ?? null, p.export_slip_code || null, sc, s.id);
}
