import { nanoid } from "nanoid";

/**
 * CỜ "KHO ĐÃ IN PHIẾU" (15/12/2026, migration 0009 — Gửi đi "Chờ kho in / Kho đã in / Đã gửi — chờ nhận", đồng bộ 2 chiều với app Bảo hành
 * `phieu_tra_bh.kho_da_in` và app Đặt LK `phieu_xuat_kho.da_in_phieu`). Ghi cờ + nhật ký (sự kiện "in_phieu"). Không đổi box_status.
 */
export async function ghiCoIn(db: D1Database, shipmentId: string, daIn: boolean, nguoi: string, actorUserId?: string | null) {
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("UPDATE shipments SET kho_da_in = ?, kho_in_luc = ?, kho_in_boi = ?, updated_at = ? WHERE id = ?")
      .bind(daIn ? 1 : 0, daIn ? now : null, daIn ? nguoi : null, now, shipmentId),
    db.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, actor_label, data, created_at) VALUES (?, ?, 'in_phieu', ?, ?, ?, ?)")
      .bind(nanoid(), shipmentId, actorUserId ?? null, nguoi, JSON.stringify({ da_in: daIn, note: daIn ? "Kho đã in phiếu" : "Chuyển về: chờ in phiếu" }), now),
  ]);
}
