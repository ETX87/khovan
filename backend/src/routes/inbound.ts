import { Hono } from "hono";
import { ghiCoIn } from "../lib/coIn";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, ExternalSystemRow, ShipmentRow } from "../types";
import { requireExternalSystemApiKey } from "../lib/auth-middleware";
import { apTrangThaiHeGoc, boSungThongTin, BOX_STATUS_HE_GOC } from "../lib/trangThaiHeGoc";
import { dsMaSuCo, tinhMien } from "../lib/mien";
import { chayNen, baoDonMoiTuHeGoc } from "../lib/thongBao";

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
  // 14/12/2026: khu vực MB / MN (hoặc 'bac' / 'nam' / mã khu vực KTV) + mã sự cố SC… / TSC… (đơn trả). Có thể gửi trong sender_info
  // (mien_xuat, mien_pxk, khu_vuc_ma, ma_su_co) — xem lib/mien.ts tinhMien.
  mien: z.string().max(20).optional(),
  ma_su_co: z.union([z.string(), z.array(z.string())]).optional(),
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
  const si = (body.sender_info ?? {}) as Record<string, unknown>;
  const maSuCo = dsMaSuCo(body.ma_su_co ?? si.ma_su_co);
  if (maSuCo.length) body.sender_info = { ...si, ma_su_co: maSuCo };
  const mien = await tinhMien(c.env, { mien: body.mien ?? si.mien, mien_pxk: si.mien_pxk ?? si.mien_xuat, ma_su_co: maSuCo, khu_vuc: si.khu_vuc_ma });

  try {
    await c.env.DB.prepare(
      `INSERT INTO shipments (
        id, order_code, export_slip_code, source_type, external_system_id,
        sender_name, sender_info, receiver_name, receiver_address, receiver_phone,
        carrier_name, carrier_info, slip_created_at, info_received_at,
        box_status, raw_payload, created_at, updated_at, mien
      ) VALUES (?, ?, ?, 'external_system', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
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
        now,
        mien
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

    await boSungThongTin(c.env, existing, { mien, export_slip_code: body.export_slip_code, ma_su_co: maSuCo });
    // 14/12/2026: hệ gốc báo lại 1 đơn đã "Đã huỷ" (thùng về nháp rồi gửi lại, phiếu trả bị Kế toán trả về rồi duyệt lại) → mở lại "chờ".
    if (existing.box_status === "cancelled") {
      await apTrangThaiHeGoc(c.env, existing, { box_status: "pending", note: "Hệ gốc báo lại đơn đã huỷ — mở lại" }, `Hệ thống: ${system.name}`);
      existing.box_status = "pending";
    }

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
  // 14/12/2026 thông báo đẩy: đơn MỚI từ kênh đẩy của hệ gốc (đơn trùng / rà soát đêm không báo).
  chayNen(c.executionCtx, baoDonMoiTuHeGoc(c.env, {
    id, order_code: body.order_code, mien, sender_name: body.sender_name ?? null,
    loai_don: typeof (body.sender_info as Record<string, unknown> | undefined)?.loai_don === "string" ? String((body.sender_info as Record<string, unknown>).loai_don) : null, he: system.name,
  }));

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
// 14/12/2026 (cách B — app Bảo hành chủ động báo mọi bước về): thêm "pending" (hệ gốc rút lại bước trước: huỷ được hoàn tác,
// rút lệnh gửi), "cancelled" (thùng huỷ / về nháp), `buoc` (bước hệ gốc đã làm, vd ktv_da_nhan, ket_thuc_khong_gui → Gửi đi
// xếp "Đã kết thúc"), `tracking_code` (mã vận đơn khi Kho gửi trên hệ gốc). Gọi lặp không ghi thừa (lib/trangThaiHeGoc.ts).
const statusUpdateSchema = z.object({
  box_status: z.enum(BOX_STATUS_HE_GOC),
  buoc: z.string().regex(/^[a-z_]{2,40}$/).optional(),
  tracking_code: z.string().max(100).optional(),
  note: z.string().optional(),
  // 14/12/2026: bổ sung khu vực / PXK / mã sự cố nếu khovan còn thiếu (không đè ô đã có).
  mien: z.string().max(20).optional(),
  mien_pxk: z.string().max(20).optional(),
  khu_vuc_ma: z.string().max(20).optional(),
  export_slip_code: z.string().max(100).optional(),
  ma_su_co: z.union([z.string(), z.array(z.string())]).optional(),
  // 15/12/2026 (migration 0009): cờ Kho đã in phiếu (chỉ có nghĩa khi đơn đang chờ Kho gửi) — "Chờ kho in / Kho đã in" ở Gửi đi.
  da_in: z.boolean().optional(),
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

  // "received" qua đường này không có goods_received_by (người xác nhận là tài khoản bên hệ gốc, không phải user khovan).
  const doi = await apTrangThaiHeGoc(c.env, shipment, parsed.data, `Hệ thống: ${system.name}`);
  const d = parsed.data;
  if (d.mien || d.mien_pxk || d.khu_vuc_ma || d.export_slip_code || d.ma_su_co) {
    const maSuCo = dsMaSuCo(d.ma_su_co);
    const mien = shipment.mien ? null : await tinhMien(c.env, { mien: d.mien, mien_pxk: d.mien_pxk, ma_su_co: maSuCo, khu_vuc: d.khu_vuc_ma });
    await boSungThongTin(c.env, shipment, { mien, export_slip_code: d.export_slip_code, ma_su_co: maSuCo });
  }
  if (d.da_in !== undefined && !!shipment.kho_da_in !== d.da_in) {
    await ghiCoIn(c.env.DB, shipment.id, d.da_in, `Hệ thống: ${system.name}`);
  }
  return c.json({ success: true, order_code: orderCode, box_status: parsed.data.box_status, changed: doi });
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
