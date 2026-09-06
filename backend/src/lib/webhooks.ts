import { nanoid } from "nanoid";
import type { Env, DepartmentRow, ShipmentRow, HandoverTicketRow } from "../types";
import { hmacSign } from "./crypto";

// Chỉ cần waitUntil() — dùng kiểu tối giản thay vì ExecutionContext đầy đủ để không
// va type giữa bản của Hono (c.executionCtx) và bản global @cloudflare/workers-types.
type WaitUntil = { waitUntil(promise: Promise<unknown>): void };

function shipmentSummary(s: ShipmentRow) {
  return {
    id: s.id,
    order_code: s.order_code,
    export_slip_code: s.export_slip_code,
    sender_name: s.sender_name,
    receiver_name: s.receiver_name,
    receiver_address: s.receiver_address,
    receiver_phone: s.receiver_phone,
    carrier_name: s.carrier_name,
    slip_created_at: s.slip_created_at,
    info_received_at: s.info_received_at,
    goods_received_at: s.goods_received_at,
    box_status: s.box_status,
  };
}

async function insertDelivery(
  env: Env,
  departmentId: string,
  shipmentId: string,
  eventType: string,
  payload: unknown
) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO webhook_deliveries (id, department_id, shipment_id, event_type, payload, status, attempts, next_attempt_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?)`
  )
    .bind(nanoid(), departmentId, shipmentId, eventType, JSON.stringify(payload), now, now, now)
    .run();
}

function isSubscribed(dept: DepartmentRow, eventType: string): boolean {
  try {
    const subscribed: string[] = JSON.parse(dept.subscribed_events || "[]");
    return subscribed.includes(eventType);
  } catch {
    return false;
  }
}

// Ghi các bản ghi webhook_deliveries "pending" cho MỌI phòng ban đã đăng ký nhận
// sự kiện này (vd "received" — kho vừa nhận hàng, phát rộng cho ai quan tâm).
//
// `ctx.waitUntil` thay vì `await` khi gửi thật (flushPendingWebhooks): request đang xử lý
// (vd nhân viên kho bấm "Xác nhận nhận hàng") không được phép bị chặn/timeout chỉ vì 1
// webhook_url của phòng ban nào đó đang chậm/treo — cron */5 phút đã có sẵn làm lưới an
// toàn để gửi lại các bản ghi "pending" chưa gửi kịp.
export async function enqueueWebhooksForEvent(
  env: Env,
  ctx: WaitUntil,
  shipment: ShipmentRow,
  eventType: "received"
): Promise<void> {
  const depts = await env.DB.prepare(
    "SELECT * FROM departments WHERE active = 1 AND webhook_url IS NOT NULL AND webhook_url != ''"
  ).all<DepartmentRow>();

  const payload = { event: eventType, shipment: shipmentSummary(shipment), sent_at: new Date().toISOString() };

  for (const dept of depts.results ?? []) {
    if (!isSubscribed(dept, eventType)) continue;
    await insertDelivery(env, dept.id, shipment.id, eventType, payload);
  }

  ctx.waitUntil(flushPendingWebhooks(env));
}

// Đẩy sự kiện ticket bàn giao tới đúng 1 phòng ban được chỉ định trong ticket đó
// (không phát rộng, vì ticket vốn đã gắn với 1 phòng ban cụ thể).
export async function enqueueTicketWebhook(
  env: Env,
  ctx: WaitUntil,
  shipment: ShipmentRow,
  ticket: HandoverTicketRow,
  eventType: "ticket_created" | "ticket_response"
): Promise<void> {
  const dept = await env.DB.prepare("SELECT * FROM departments WHERE id = ?")
    .bind(ticket.department_id)
    .first<DepartmentRow>();
  if (!dept || !dept.active || !dept.webhook_url) return;
  if (!isSubscribed(dept, eventType)) return;

  const payload = {
    event: eventType,
    shipment: shipmentSummary(shipment),
    ticket: {
      id: ticket.id,
      delivery_method: ticket.delivery_method,
      tracking_code: ticket.tracking_code,
      dispatched_at: ticket.dispatched_at,
      expected_delivery_at: ticket.expected_delivery_at,
      response_status: ticket.response_status,
      response_note: ticket.response_note,
      responded_at: ticket.responded_at,
    },
    sent_at: new Date().toISOString(),
  };

  await insertDelivery(env, dept.id, shipment.id, eventType, payload);
  ctx.waitUntil(flushPendingWebhooks(env));
}

const MAX_ATTEMPTS = 6;

// Gửi tất cả webhook đang pending / tới hạn retry. An toàn để gọi nhiều lần
// (idempotent theo trạng thái từng bản ghi).
export async function flushPendingWebhooks(env: Env): Promise<void> {
  const now = new Date().toISOString();
  const rows = await env.DB.prepare(
    `SELECT wd.*, d.webhook_url as dept_url, d.webhook_secret as dept_secret
     FROM webhook_deliveries wd
     JOIN departments d ON d.id = wd.department_id
     WHERE wd.status = 'pending' AND wd.next_attempt_at <= ?
     LIMIT 25`
  )
    .bind(now)
    .all<{
      id: string;
      payload: string;
      attempts: number;
      dept_url: string;
      dept_secret: string | null;
    }>();

  for (const row of rows.results ?? []) {
    try {
      const signature = row.dept_secret ? await hmacSign(row.payload, row.dept_secret) : "";
      const res = await fetch(row.dept_url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(signature ? { "X-Signature": signature } : {}),
        },
        body: row.payload,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

      await env.DB.prepare(
        "UPDATE webhook_deliveries SET status = 'success', attempts = attempts + 1, updated_at = ? WHERE id = ?"
      )
        .bind(new Date().toISOString(), row.id)
        .run();
    } catch (err: any) {
      const attempts = row.attempts + 1;
      const status = attempts >= MAX_ATTEMPTS ? "failed" : "pending";
      const backoffMinutes = Math.min(60, 2 ** attempts);
      const nextAttempt = new Date(Date.now() + backoffMinutes * 60_000).toISOString();

      await env.DB.prepare(
        `UPDATE webhook_deliveries
         SET status = ?, attempts = ?, last_error = ?, next_attempt_at = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(status, attempts, String(err?.message ?? err), nextAttempt, new Date().toISOString(), row.id)
        .run();
    }
  }
}
