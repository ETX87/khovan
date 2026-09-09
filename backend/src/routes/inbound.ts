import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, ExternalSystemRow, ShipmentRow } from "../types";
import { requireExternalSystemApiKey } from "../lib/auth-middleware";

// Mục 3: Tiếp nhận thông tin gửi hàng từ các hệ thống khác (App bảo hành, ...).
// Hệ thống ngoài POST đơn hàng vào đây, chúng ta lưu lại và phản hồi ngay:
// ngày giờ nhận thông tin, người/hệ thống tiếp nhận, trạng thái thùng hàng.
const inbound = new Hono<AppEnv & { Variables: { externalSystem: ExternalSystemRow } }>();

const orderSchema = z.object({
  order_code: z.string().min(1),
  export_slip_code: z.string().optional(),
  sender_name: z.string().optional(),
  sender_info: z.record(z.any()).optional(),
  receiver_name: z.string().optional(),
  receiver_address: z.string().optional(),
  receiver_phone: z.string().optional(),
  carrier_name: z.string().optional(),
  carrier_info: z.record(z.any()).optional(),
  slip_created_at: z.string().optional(), // ISO datetime từ hệ thống gửi
  // Chi tiết hàng hóa bên trong đơn (tuỳ chọn)
  items: z
    .array(
      z.object({
        item_name: z.string().min(1),
        quantity: z.number().int().positive().default(1),
        unit: z.string().optional(),
        note: z.string().optional(),
      })
    )
    .optional(),
});

inbound.post("/orders", requireExternalSystemApiKey, async (c) => {
  const system = c.get("externalSystem");
  const json = await c.req.json().catch(() => null);
  if (!json) return c.json({ error: "Body không phải JSON hợp lệ" }, 400);

  const parsed = orderSchema.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "Dữ liệu không hợp lệ", details: parsed.error.flatten() }, 422);
  }
  const body = parsed.data;

  const id = nanoid();
  const now = new Date().toISOString();

  try {
    await c.env.DB.prepare(
      `INSERT INTO shipments (
        id, order_code, export_slip_code, source_type, external_system_id,
        sender_name, sender_info, receiver_name, receiver_address, receiver_phone,
        carrier_name, carrier_info, slip_created_at, info_received_at,
        box_status, raw_payload, created_at, updated_at
      ) VALUES (?, ?, ?, 'external_system', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    )
      .bind(
        id,
        body.order_code,
        body.export_slip_code ?? null,
        system.id,
        body.sender_name ?? null,
        body.sender_info ? JSON.stringify(body.sender_info) : null,
        body.receiver_name ?? null,
        body.receiver_address ?? null,
        body.receiver_phone ?? null,
        body.carrier_name ?? null,
        body.carrier_info ? JSON.stringify(body.carrier_info) : null,
        body.slip_created_at ?? null,
        now,
        JSON.stringify(json),
        now,
        now
      )
      .run();
  } catch (err: any) {
    // order_code phải unique theo từng hệ thống ngoài (xem UNIQUE index trong schema.sql) -
    // nếu hệ thống gửi retry cùng 1 đơn (vd timeout mạng), trả lại đúng đơn đã lưu trước đó
    // thay vì tạo trùng hoặc báo lỗi.
    if (!String(err?.message ?? err).includes("UNIQUE constraint failed")) throw err;

    const existing = await c.env.DB.prepare(
      "SELECT * FROM shipments WHERE external_system_id = ? AND order_code = ?"
    )
      .bind(system.id, body.order_code)
      .first<ShipmentRow>();
    if (!existing) throw err;

    return c.json({
      success: true,
      shipment_id: existing.id,
      order_code: existing.order_code,
      info_received_at: existing.info_received_at,
      info_received_by: "Hệ thống Kho/Điều vận",
      box_status: existing.box_status,
      duplicate: true,
    });
  }

  if (body.items?.length) {
    const stmts = body.items.map((item) =>
      c.env.DB.prepare(
        `INSERT INTO shipment_items (id, shipment_id, item_name, quantity, unit, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(nanoid(), id, item.item_name, item.quantity, item.unit ?? null, item.note ?? null, now)
    );
    await c.env.DB.batch(stmts);
  }

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at)
     VALUES (?, ?, 'created', ?, ?, ?)`
  )
    .bind(nanoid(), id, `Hệ thống: ${system.name}`, JSON.stringify({ order_code: body.order_code }), now)
    .run();

  return c.json(
    {
      success: true,
      shipment_id: id,
      order_code: body.order_code,
      info_received_at: now,
      info_received_by: "Hệ thống Kho/Điều vận",
      box_status: "pending",
    },
    201
  );
});

// Luong C moi (chot 08/09/2026, xem Artifact "Ma tran luong Kho van"): hu​ong NGUOC voi
// POST /orders o tren — hệ gốc gọi vào đây để CẬP NHẬT trạng thái 1 đơn ĐÃ tồn tại (đã "received"
// tại kho), khác "báo trước" (insert). Dùng riêng cho trường hợp QC (bên linh-kien-app) từ chối
// lô hàng "TRA-" đã về kho — Kho vẫn đang giữ hàng vật lý, xử lý thủ công, nhưng khovan cần biết
// để hiển thị đúng trạng thái thay vì để nguyên "Đã nhận" gây hiểu nhầm đã xong việc.
// "received"/"handed_over" (thêm 2026-09-09, phan hoi "khi xác nhận bên hệ thống linh kiện xong =>
// tự bắn api trạng thái mới về cho app khovan"): linh-kien-app gọi vào đây khi 1 bước Kho được xác
// nhận THẲNG trên chính hệ đó qua link (work_url, xem POST /orders) thay vì qua nút trong khovan —
// "received" cho bước Kho nhận thùng hàng trả vật lý (TRA-), "handed_over" cho các bước Kho gửi/kết
// thúc 1 PXK (PMH-/PCN-/PTL-) — xem lib/receiveCallback.ts + lib/khovanPushClient.ts bên linh-kien-app.
const statusUpdateSchema = z.object({
  box_status: z.enum(["qc_rejected", "received", "handed_over"]),
  note: z.string().optional(),
});

inbound.post("/orders/:order_code/status", requireExternalSystemApiKey, async (c) => {
  const system = c.get("externalSystem");
  const orderCode = c.req.param("order_code");
  const json = await c.req.json().catch(() => null);
  if (!json) return c.json({ error: "Body không phải JSON hợp lệ" }, 400);
  const parsed = statusUpdateSchema.safeParse(json);
  if (!parsed.success) return c.json({ error: "Dữ liệu không hợp lệ", details: parsed.error.flatten() }, 422);

  const shipment = await c.env.DB.prepare(
    "SELECT * FROM shipments WHERE order_code = ? AND external_system_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(orderCode, system.id)
    .first<ShipmentRow>();
  if (!shipment) return c.json({ error: "Không tìm thấy đơn hàng" }, 404);

  const now = new Date().toISOString();
  // "received" qua duong nay khong co goods_received_by (nguoi xac nhan la tai khoan ben linh-kien-
  // app, khong phai 1 user noi bo cua khovan - cot nay REFERENCES users(id), khong the gan bua) -
  // van ghi goods_received_at de UI hien dung thoi diem nhan, chi thieu "ai nhan" (chap nhan duoc,
  // xem da note trong shipment_events ben duoi).
  if (parsed.data.box_status === "received") {
    await c.env.DB.prepare("UPDATE shipments SET box_status = ?, goods_received_at = ?, updated_at = ? WHERE id = ?")
      .bind(parsed.data.box_status, now, now, shipment.id)
      .run();
  } else {
    await c.env.DB.prepare("UPDATE shipments SET box_status = ?, updated_at = ? WHERE id = ?")
      .bind(parsed.data.box_status, now, shipment.id)
      .run();
  }
  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at)
     VALUES (?, ?, 'status_changed', ?, ?, ?)`
  )
    .bind(nanoid(), shipment.id, `Hệ thống: ${system.name}`, JSON.stringify({ box_status: parsed.data.box_status, note: parsed.data.note ?? null }), now)
    .run();

  return c.json({ success: true, order_code: orderCode, box_status: parsed.data.box_status });
});

inbound.get("/orders/:order_code/status", requireExternalSystemApiKey, async (c) => {
  const orderCode = c.req.param("order_code");
  const system = c.get("externalSystem");

  const shipment = await c.env.DB.prepare(
    "SELECT * FROM shipments WHERE order_code = ? AND external_system_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(orderCode, system.id)
    .first<ShipmentRow>();

  if (!shipment) return c.json({ error: "Không tìm thấy đơn hàng" }, 404);

  const latestTicket = await c.env.DB.prepare(
    "SELECT dispatched_at, expected_delivery_at, response_status FROM handover_tickets WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(shipment.id)
    .first<{ dispatched_at: string | null; expected_delivery_at: string | null; response_status: string }>();

  return c.json({
    order_code: shipment.order_code,
    box_status: shipment.box_status,
    info_received_at: shipment.info_received_at,
    goods_received_at: shipment.goods_received_at,
    latest_ticket: latestTicket ?? null,
  });
});

export default inbound;
