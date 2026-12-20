import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, DepartmentRow, HandoverTicketRow } from "../types";
import { requireDepartmentApiKey } from "../lib/auth-middleware";
import { enqueueTicketWebhook } from "../lib/webhooks";
import { chayNen, baoNguoiNhanPhieu } from "../lib/thongBao";

// Mục 2 (Pull API): phòng ban / hệ thống liên quan tự gọi để lấy mã hàng hóa,
// thông tin giao vận, người gửi, ngày giờ nhận — và theo dõi/phản hồi các ticket
// bàn giao được gửi riêng cho mình (luồng 3).
const departmentApi = new Hono<AppEnv & { Variables: { department: DepartmentRow } }>();

// 20/12/2026: khoá KTV SCVP (cấp cho hệ Giám đốc) chỉ dùng cổng /api/v1/scvp — chặn ở API chung (API này trả mọi đơn).
departmentApi.use("*", requireDepartmentApiKey, async (c, next) => {
  if (c.get("department").id === "dept_scvp") return c.json({ error: "Khoá KTV SCVP chỉ dùng cổng /api/v1/scvp", ma: "SAI_CONG" }, 403);
  await next();
});

departmentApi.get("/shipments", requireDepartmentApiKey, async (c) => {
  const since = c.req.query("since"); // ISO datetime, lọc theo updated_at >=
  const orderCode = c.req.query("order_code");
  const status = c.req.query("status");
  const limit = Math.min(Number(c.req.query("limit") ?? 50), 200);

  const conditions: string[] = [];
  const values: unknown[] = [];

  if (since) { conditions.push("updated_at >= ?"); values.push(since); }
  if (orderCode) { conditions.push("order_code = ?"); values.push(orderCode); }
  if (status) { conditions.push("box_status = ?"); values.push(status); }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  values.push(limit);

  const { results } = await c.env.DB.prepare(
    `SELECT id, order_code, export_slip_code, sender_name, receiver_name, receiver_address,
            receiver_phone, carrier_name, tracking_code, slip_created_at, info_received_at,
            goods_received_at, box_status, updated_at
     FROM shipments ${where}
     ORDER BY updated_at DESC
     LIMIT ?`
  )
    .bind(...values)
    .all();

  return c.json({ shipments: results });
});

departmentApi.get("/shipments/:id", requireDepartmentApiKey, async (c) => {
  const id = c.req.param("id");
  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first();
  if (!shipment) return c.json({ error: "Không tìm thấy" }, 404);
  return c.json({ shipment });
});

// Danh sách ticket bàn giao gửi riêng cho phòng ban này (luồng 3).
departmentApi.get("/tickets", requireDepartmentApiKey, async (c) => {
  const dept = c.get("department");
  const status = c.req.query("status"); // pending | acknowledged | rejected | delivered
  const limit = Math.min(Number(c.req.query("limit") ?? 50), 200);

  const conditions = ["t.department_id = ?"];
  const values: unknown[] = [dept.id];
  if (status) { conditions.push("t.response_status = ?"); values.push(status); }
  values.push(limit);

  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.delivery_method, t.tracking_code, t.dispatched_at, t.expected_delivery_at,
            t.response_status, t.response_note, t.responded_at, t.created_at,
            s.id as shipment_id, s.order_code, s.export_slip_code, s.sender_name,
            s.receiver_name, s.receiver_address, s.receiver_phone
     FROM handover_tickets t
     JOIN shipments s ON s.id = t.shipment_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY t.created_at DESC
     LIMIT ?`
  )
    .bind(...values)
    .all();

  return c.json({ tickets: results });
});

const respondSchema = z.object({
  response_status: z.enum(["acknowledged", "rejected", "delivered"]),
  response_note: z.string().optional(),
  responded_by: z.string().optional(), // tên người phản hồi phía phòng ban
});

// Phòng ban phản hồi 1 ticket bàn giao — đây là cơ chế "theo dõi trạng thái phản
// hồi đơn hàng từ các bên" trong luồng 3.
departmentApi.post("/tickets/:id/respond", requireDepartmentApiKey, async (c) => {
  const dept = c.get("department");
  const ticketId = c.req.param("id");
  const body = respondSchema.parse(await c.req.json());

  const ticket = await c.env.DB.prepare(
    "SELECT * FROM handover_tickets WHERE id = ? AND department_id = ?"
  )
    .bind(ticketId, dept.id)
    .first<HandoverTicketRow>();
  if (!ticket) return c.json({ error: "Không tìm thấy ticket" }, 404);

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE handover_tickets SET response_status = ?, response_note = ?, responded_by = ?, responded_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(body.response_status, body.response_note ?? null, body.responded_by ?? dept.name, now, now, ticketId)
    .run();

  if (body.response_status === "rejected") {
    chayNen(c.executionCtx, baoNguoiNhanPhieu(c.env, ticket.shipment_id, `${dept.name} từ chối phiếu`, body.response_note ?? "Bên nhận từ chối", "tu-choi"));
  }
  if (body.response_status === "acknowledged" || body.response_status === "delivered") {
    await c.env.DB.prepare("UPDATE shipments SET box_status = 'handed_over', updated_at = ? WHERE id = ?")
      .bind(now, ticket.shipment_id)
      .run();
  }

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at)
     VALUES (?, ?, 'ticket_response', ?, ?, ?)`
  )
    .bind(
      nanoid(),
      ticket.shipment_id,
      `Phòng ban: ${dept.name}`,
      JSON.stringify({ ticket_id: ticketId, response_status: body.response_status, note: body.response_note ?? null }),
      now
    )
    .run();

  return c.json({ success: true });
});

export default departmentApi;
