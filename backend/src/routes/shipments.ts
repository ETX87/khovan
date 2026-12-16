import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, ShipmentRow, HandoverTicketRow } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { enqueueWebhooksForEvent, enqueueTicketWebhook } from "../lib/webhooks";
import { uploadFileToDrive, ensureDriveFolder } from "../lib/google";
import { orderPrefixOf, isPxkPrefix } from "../lib/orderPrefix";
import { notifyReceivedIfExternal, parseLoaiDon } from "../lib/receiveCallback";
import { loiChan, viecChan } from "../lib/giaiTrinh";
import { callPartnerAction } from "../lib/partnerActions";

const shipments = new Hono<AppEnv>();

shipments.use("*", requireAuth);

shipments.get("/", requirePermission("shipments:read"), async (c) => {
  const status = c.req.query("status");
  const search = c.req.query("q");
  // 14/12/2026: màn Đơn hàng (bảng Excel lọc tại máy) nạp tới 1.000 đơn mới nhất; mặc định vẫn 50.
  const limit = Math.min(Number(c.req.query("limit") ?? 50), 1000);

  const conditions: string[] = [];
  const values: unknown[] = [];
  if (status) { conditions.push("box_status = ?"); values.push(status); }
  // 14/12/2026: lọc khu vực — ?mien=MB|MN (nhiều giá trị nối "|", "trong" = chưa rõ khu vực). Không gửi = tất cả.
  const mienQ = (c.req.query("mien") ?? "").split("|").filter((x) => ["MB", "MN", "trong"].includes(x));
  if (mienQ.length) {
    const or = mienQ.map((x) => (x === "trong" ? "mien IS NULL" : "mien = ?"));
    conditions.push(`(${or.join(" OR ")})`);
    values.push(...mienQ.filter((x) => x !== "trong"));
  }
  if (search) {
    conditions.push("(order_code LIKE ? OR export_slip_code LIKE ? OR receiver_name LIKE ? OR tracking_code LIKE ?)");
    values.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  values.push(limit);

  const { results } = await c.env.DB.prepare(
    `SELECT * FROM shipments ${where} ORDER BY created_at DESC LIMIT ?`
  )
    .bind(...values)
    .all<ShipmentRow>();

  return c.json({ shipments: results });
});

// Kiểm tra 1 mã đơn đã tồn tại trong hệ thống chưa (khớp chính xác) — dùng khi quét/
// nhập mã ở màn Nhận hàng để nhận diện đơn đã được hệ thống ngoài báo trước ("chờ xử
// lý") thay vì tạo trùng 1 bản ghi thủ công mới.
shipments.get("/by-code/:code", requirePermission("shipments:read"), async (c) => {
  const code = c.req.param("code");
  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE order_code = ? ORDER BY created_at DESC LIMIT 1")
    .bind(code)
    .first<ShipmentRow>();
  return c.json({ shipment: shipment ?? null });
});

// Đối tác/hãng/loại hàng dùng lần gần nhất của 1 người gửi — để tự điền sẵn khi nhân
// viên kho chọn người gửi ở màn Nhận hàng (giảm nhập tay lặp lại).
shipments.get("/last-by-sender", requirePermission("shipments:read"), async (c) => {
  const senderName = c.req.query("sender_name");
  if (!senderName) return c.json({ error: "Thiếu sender_name" }, 400);
  const row = await c.env.DB.prepare(
    "SELECT partner_id, brand_id, goods_type FROM shipments WHERE sender_name = ? ORDER BY created_at DESC LIMIT 1"
  ).bind(senderName).first<{ partner_id: string | null; brand_id: string | null; goods_type: string | null }>();
  return c.json({ last: row ?? null });
});

// Luồng 1: nhân viên kho tự nhập liệu khi nhận hàng tại bến xe / từ shipper.
// Nhập xong là coi như đã nhận hàng ngay (không có bước "đã nhận" tách riêng).
const manualReceiveSchema = z.object({
  order_code: z.string().min(1),
  sender_name: z.string().optional(),
  partner_id: z.string().optional(),
  brand_id: z.string().optional(),
  goods_type: z.enum(["may", "linh_kien", "lan_lon", "khong_xac_dinh"]).optional(),
  item_condition: z.enum(["cu", "moi", "xac", "khong_xac_dinh"]).optional(),
  tracking_code: z.string().optional(),
  po_eo_code: z.string().optional(),
  request_code: z.string().optional(),
  inquiry_code: z.string().optional(),
  shipping_cost: z.number().optional(),
  note: z.string().optional(),
  // Gắn khi đơn được điền sẵn từ tra cứu dự phòng theo tiền tố (GET /lookup-external/:code)
  // — đánh dấu đúng nguồn gốc để các thao tác sau này (vd hành động Kho) nhận diện được.
  external_system_id: z.string().optional(),
  sender_info: z.record(z.any()).optional(),
});

shipments.post("/", requirePermission("shipments:receive"), async (c) => {
  const user = c.get("user");
  const body = manualReceiveSchema.parse(await c.req.json());
  const id = nanoid();
  const now = new Date().toISOString();
  const senderInfoJson = body.sender_info ? JSON.stringify(body.sender_info) : null;

  // Nếu đơn này có nguồn gốc từ hệ thống ngoài (điền sẵn qua tra cứu dự phòng), báo
  // ngược cho hệ đó biết Kho đã nhận TRƯỚC khi ghi cục bộ — lỗi (vd thiếu lý do chậm
  // SLA) cần được Kho xử lý ngay, không tạo đơn cục bộ rồi lệch trạng thái với hệ gốc.
  if (body.external_system_id) {
    const notifyResult = await notifyReceivedIfExternal(c.env, body.order_code, senderInfoJson, user.name ?? user.email, user.email, body.note);
    if (!notifyResult.ok) return c.json({ error: `Không xác nhận được bên hệ gốc: ${notifyResult.error}` }, 409);
  }

  const sourceType = body.external_system_id ? "external_system" : "manual_receiving";

  await c.env.DB.prepare(
    `INSERT INTO shipments (
      id, order_code, source_type, external_system_id, sender_name, sender_info, partner_id, brand_id, goods_type, item_condition,
      tracking_code, po_eo_code, request_code, inquiry_code, shipping_cost, note,
      info_received_at, goods_received_at, goods_received_by, box_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`
  )
    .bind(
      id,
      body.order_code,
      sourceType,
      body.external_system_id ?? null,
      body.sender_name ?? null,
      senderInfoJson,
      body.partner_id ?? null,
      body.brand_id ?? null,
      body.goods_type ?? null,
      body.item_condition ?? null,
      body.tracking_code ?? null,
      body.po_eo_code ?? null,
      body.request_code ?? null,
      body.inquiry_code ?? null,
      body.shipping_cost ?? null,
      body.note ?? null,
      now,
      now,
      user.id,
      now,
      now
    )
    .run();

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at)
     VALUES (?, ?, 'received', ?, ?, ?)`
  )
    .bind(nanoid(), id, user.id, JSON.stringify({ note: "Nhận hàng tại bến xe / từ shipper" }), now)
    .run();

  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (shipment) await enqueueWebhooksForEvent(c.env, c.executionCtx, shipment, "received");

  return c.json({ success: true, shipment }, 201);
});

shipments.get("/:id", requirePermission("shipments:read"), async (c) => {
  const id = c.req.param("id");
  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (!shipment) return c.json({ error: "Không tìm thấy đơn" }, 404);

  const [events, attachments, items, tickets] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM shipment_events WHERE shipment_id = ? ORDER BY created_at DESC").bind(id).all(),
    c.env.DB.prepare("SELECT * FROM attachments WHERE shipment_id = ? ORDER BY created_at ASC").bind(id).all(),
    c.env.DB.prepare("SELECT * FROM shipment_items WHERE shipment_id = ? ORDER BY created_at ASC").bind(id).all(),
    c.env.DB.prepare(
      `SELECT t.*, d.name as department_name FROM handover_tickets t
       JOIN departments d ON d.id = t.department_id
       WHERE t.shipment_id = ? ORDER BY t.created_at DESC`
    ).bind(id).all(),
  ]);

  return c.json({
    shipment,
    events: events.results,
    attachments: attachments.results,
    items: items.results,
    tickets: tickets.results,
  });
});

// Kho xác nhận đã thực nhận hàng (chỉ áp dụng cho đơn tạo qua API từ hệ thống ngoài —
// đơn nhập tay tại bến xe đã ở trạng thái "received" ngay khi tạo).
shipments.post("/:id/receive", requirePermission("shipments:receive"), async (c) => {
  const id = c.req.param("id");
  const user = c.get("user");
  const body = z.object({ note: z.string().optional() }).parse(await c.req.json().catch(() => ({})));

  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (!shipment) return c.json({ error: "Không tìm thấy đơn" }, 404);
  if (shipment.box_status !== "pending") return c.json({ error: "Đơn này không ở trạng thái chờ nhận" }, 409);

  // Đơn có nguồn gốc hệ thống ngoài (order_code có tiền tố nhận diện được) — gọi ngược
  // API hệ gốc TRƯỚC khi ghi cục bộ (nguyên tắc "Kho chỉ thao tác qua app kho vận").
  // Lỗi (vd thiếu lý do chậm SLA) phải được Kho xử lý ngay, không ghi 'received' cục bộ
  // rồi lệch trạng thái với hệ gốc.
  if (shipment.source_type === "external_system") {
    // TR- (trả bảo hành) và PXK- luồng xuất thường (loai_don khác 'tra_hang') là các luồng
    // Kho GỬI đi, không có bước "nhận hàng" (xem comment đầu lib/receiveCallback.ts) — chặn ở
    // đây để không lỡ tay bấm "Xác nhận đã nhận hàng" rồi kẹt: box_status chuyển 'received'
    // mà KHÔNG gọi được API nào về hệ gốc, đồng thời ẩn mất nút hành động đúng (Gửi cho
    // KTV/Đóng gói) vì các nút đó chỉ hiện khi box_status còn 'pending'.
    const prefix = orderPrefixOf(shipment.order_code);
    const loaiDon = parseLoaiDon(shipment.sender_info);
    const isOutboundOnlyFlow = prefix === "TR" || (isPxkPrefix(prefix) && loaiDon !== "tra_hang");
    if (isOutboundOnlyFlow) {
      return c.json({ error: "Đơn này không có bước 'Nhận hàng' — dùng nút hành động tương ứng (Đóng gói/Gửi cho KTV/Hàng trữ kho) ở dưới." }, 409);
    }
    const notifyResult = await notifyReceivedIfExternal(c.env, shipment.order_code, shipment.sender_info, user.name ?? user.email, user.email, body.note);
    if (!notifyResult.ok) return c.json({ error: `Không xác nhận được bên hệ gốc: ${notifyResult.error}` }, 409);
  }

  const now = new Date().toISOString();
  // Điều kiện box_status='pending' ngay trong UPDATE (không chỉ check rồi mới ghi) để
  // chặn race condition khi 2 request gần như đồng thời (double-click, gọi API trùng) —
  // chỉ request nào thực sự chuyển được trạng thái mới đi tiếp tạo event/gửi webhook.
  const updateResult = await c.env.DB.prepare(
    `UPDATE shipments SET goods_received_at = ?, goods_received_by = ?, box_status = 'received', updated_at = ?
     WHERE id = ? AND box_status = 'pending'`
  )
    .bind(now, user.id, now, id)
    .run();
  if (updateResult.meta.changes === 0) {
    return c.json({ error: "Đơn này không ở trạng thái chờ nhận" }, 409);
  }

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at)
     VALUES (?, ?, 'received', ?, ?, ?)`
  )
    .bind(nanoid(), id, user.id, JSON.stringify({ note: body.note ?? null }), now)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (updated) await enqueueWebhooksForEvent(c.env, c.executionCtx, updated, "received");

  return c.json({ success: true, shipment: updated });
});

// Luồng 3: tạo ticket bàn giao cho 1 phòng ban liên quan (Kế toán, Admin bảo hành,
// KTV sửa chữa, Giao hàng...). Một đơn có thể có nhiều ticket theo thời gian.
const createTicketSchema = z.object({
  departmentId: z.string(),
  deliveryMethod: z.enum(["xe", "ship", "ktv_truc_tiep", "khac"]),
  trackingCode: z.string().optional(),
  dispatchedAt: z.string().optional(), // mặc định = thời điểm tạo nếu bỏ trống
  expectedDeliveryAt: z.string().optional(),
});

shipments.post("/:id/tickets", requirePermission("shipments:handover"), async (c) => {
  const id = c.req.param("id");
  const user = c.get("user");
  const body = createTicketSchema.parse(await c.req.json());

  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (!shipment) return c.json({ error: "Không tìm thấy đơn" }, 404);

  const dept = await c.env.DB.prepare("SELECT id, name FROM departments WHERE id = ? AND active = 1")
    .bind(body.departmentId)
    .first<{ id: string; name: string }>();
  if (!dept) return c.json({ error: "Phòng ban không tồn tại hoặc đã ngừng hoạt động" }, 400);

  const ticketId = nanoid();
  const now = new Date().toISOString();
  const dispatchedAt = body.dispatchedAt ?? now;

  await c.env.DB.prepare(
    `INSERT INTO handover_tickets (
      id, shipment_id, department_id, delivery_method, tracking_code, dispatched_at,
      expected_delivery_at, response_status, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
  )
    .bind(
      ticketId,
      id,
      dept.id,
      body.deliveryMethod,
      body.trackingCode ?? null,
      dispatchedAt,
      body.expectedDeliveryAt ?? null,
      user.id,
      now,
      now
    )
    .run();

  await c.env.DB.prepare("UPDATE shipments SET updated_at = ? WHERE id = ?").bind(now, id).run();

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at)
     VALUES (?, ?, 'ticket_created', ?, ?, ?)`
  )
    .bind(nanoid(), id, user.id, JSON.stringify({ department: dept.name, delivery_method: body.deliveryMethod }), now)
    .run();

  const ticket = await c.env.DB.prepare("SELECT * FROM handover_tickets WHERE id = ?").bind(ticketId).first<HandoverTicketRow>();
  const updatedShipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (ticket && updatedShipment) await enqueueTicketWebhook(c.env, c.executionCtx, updatedShipment, ticket, "ticket_created");

  return c.json({ success: true, ticket }, 201);
});

// Ghi nhận phản hồi của phòng ban theo cách thủ công (vd nhận qua điện thoại),
// song song với việc phòng ban có thể tự gọi API respond ở department-api.ts.
const respondTicketSchema = z.object({
  responseStatus: z.enum(["acknowledged", "rejected", "delivered"]),
  responseNote: z.string().optional(),
});

shipments.post("/:id/tickets/:ticketId/respond", requirePermission("shipments:respond"), async (c) => {
  const { id, ticketId } = c.req.param();
  const user = c.get("user");
  const body = respondTicketSchema.parse(await c.req.json());

  const ticket = await c.env.DB.prepare("SELECT * FROM handover_tickets WHERE id = ? AND shipment_id = ?")
    .bind(ticketId, id)
    .first<HandoverTicketRow>();
  if (!ticket) return c.json({ error: "Không tìm thấy ticket" }, 404);

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE handover_tickets SET response_status = ?, response_note = ?, responded_by = ?, responded_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(body.responseStatus, body.responseNote ?? null, user.name ?? user.email, now, now, ticketId)
    .run();

  if (body.responseStatus === "acknowledged" || body.responseStatus === "delivered") {
    await c.env.DB.prepare("UPDATE shipments SET box_status = 'handed_over', updated_at = ? WHERE id = ?")
      .bind(now, id)
      .run();
  }

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at)
     VALUES (?, ?, 'ticket_response', ?, ?, ?)`
  )
    .bind(nanoid(), id, user.id, JSON.stringify({ ticket_id: ticketId, response_status: body.responseStatus }), now)
    .run();

  return c.json({ success: true });
});

// Upload ảnh thùng hàng lên Google Drive
// 15/12/2026 (sửa lỗi): trước chỉ nhận "shipments:photo" — vai Điều vận (người tạo toàn bộ phiếu Giao nhận thật) có "giao_nhan:nhan" nhưng
// thiếu quyền này nên MỌI ảnh Nhận hàng bị 403 âm thầm (production 0 ảnh tới v1.043). Người nhận hàng / đóng gói gửi đi được tải ảnh.
shipments.post("/:id/photos", requirePermission("shipments:photo", "giao_nhan:nhan", "shipments:handover"), async (c) => {
  const id = c.req.param("id");
  const user = c.get("user");

  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (!shipment) return c.json({ error: "Không tìm thấy đơn" }, 404);

  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "Thiếu file ảnh" }, 400);
  if (!file.type.startsWith("image/")) return c.json({ error: "Chỉ chấp nhận file ảnh" }, 400);

  const rootFolder = await c.env.DB.prepare(
    "SELECT root_folder_id FROM google_drive_auth WHERE id = 'default'"
  ).first<{ root_folder_id: string | null }>();

  const orderFolderId = await ensureDriveFolder(
    c.env,
    shipment.order_code,
    rootFolder?.root_folder_id ?? undefined
  );

  const buffer = await file.arrayBuffer();
  const uploaded = await uploadFileToDrive(c.env, {
    fileName: `${Date.now()}_${file.name}`,
    mimeType: file.type,
    data: buffer,
    folderId: orderFolderId,
  });

  const id2 = nanoid();
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO attachments (id, shipment_id, drive_file_id, drive_view_url, file_name, mime_type, size_bytes, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id2, id, uploaded.id, uploaded.webViewLink, file.name, file.type, file.size, user.id, now)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at)
     VALUES (?, ?, 'photo_uploaded', ?, ?, ?)`
  )
    .bind(nanoid(), id, user.id, JSON.stringify({ file_name: file.name }), now)
    .run();

  return c.json({ success: true, attachment: { id: id2, driveViewUrl: uploaded.webViewLink } });
});

// Hành động Kho cho các đơn "chờ xử lý" từ hệ thống ngoài mà không đi qua "Nhận hàng"
// (trả bảo hành TR-, xuất kho thường PXK-) — nguyên tắc "Kho chỉ thao tác qua app kho
// vận": Kho bấm ở đây, khovan gọi ngược API hệ gốc để phản ánh đúng trạng thái, CHỈ ghi
// cục bộ (event + box_status) SAU KHI hệ gốc xác nhận thành công.
const externalActionSchema = z.object({
  action: z.enum(["dong_goi", "gui", "dang_gui_ktv", "hang_tru_kho", "kho_da_ket_thuc", "ket_thuc_khong_gui"]),
  tracking_code: z.string().optional(),
  photos: z.array(z.string()).optional(),
  // Chỉ dùng cho "ket_thuc_khong_gui" (chốt 2026-09-08: gộp 2 ý "trừ kho"/"kết thúc" cũ thành
  // 1 hành động, có ghi chú tuỳ chọn để phân biệt lý do khi cần).
  note: z.string().optional(),
});

shipments.post("/:id/external-action", requirePermission("shipments:handover"), async (c) => {
  const id = c.req.param("id");
  const user = c.get("user");
  const body = externalActionSchema.parse(await c.req.json());
  const actorLabel = user.name ?? user.email;

  const shipment = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<ShipmentRow>();
  if (!shipment) return c.json({ error: "Không tìm thấy đơn" }, 404);

  const prefix = orderPrefixOf(shipment.order_code);
  const isTra = prefix === "TR";
  const isPxk = isPxkPrefix(prefix);

  if (!isTra && !isPxk) return c.json({ error: "Hành động không áp dụng cho đơn này" }, 400);
  // 16/12/2026: đơn đã quá SLA bước Kho gửi (app Bảo hành bước 10 / app Đặt LK kho_xuat) mà chưa giải trình → giải trình trước
  const chan = await viecChan(c.env, user, { ma: [shipment.order_code, shipment.export_slip_code ?? ""].filter(Boolean), buoc: ["tra_da_duyet_ke_toan", "kho_xuat"] });
  if (chan) return c.json(loiChan(chan), 409);

  let result: Awaited<ReturnType<typeof callPartnerAction>>;
  if (body.action === "dong_goi") {
    // Chuẩn hoá 2026-09-08 (xem Artifact "Ma trận luồng Kho vận"): "Đóng gói" áp dụng cho
    // CẢ TR- và PXK- — trước đây chỉ có ở TR-, PXK- vừa được bổ sung endpoint tương đương.
    result = isTra
      ? await callPartnerAction(c.env, "suachua", `/api/partner/kho-action/phieu-tra/${shipment.order_code}/dong-goi`, {
          anh: body.photos ?? [],
          actor_label: actorLabel,
        })
      : await callPartnerAction(c.env, "linh_kien_app", `/api/khovan-partner/kho-action/phieu-xuat-kho/${shipment.order_code}/dong-goi`, {
          anh: body.photos ?? [],
          actor_label: user.email,
        });
  } else if (body.action === "gui") {
    if (!isTra) return c.json({ error: "Hành động không áp dụng cho đơn này" }, 400);
    if (!body.tracking_code?.trim()) return c.json({ error: "Thiếu mã vận đơn" }, 400);
    result = await callPartnerAction(c.env, "suachua", `/api/partner/kho-action/phieu-tra/${shipment.order_code}/gui`, {
      ma_van_don: body.tracking_code.trim(),
      actor_label: actorLabel,
    });
  } else if (body.action === "dang_gui_ktv" || body.action === "hang_tru_kho") {
    if (!isPxk) return c.json({ error: "Hành động không áp dụng cho đơn này" }, 400);
    if (body.action === "dang_gui_ktv" && !body.tracking_code?.trim()) return c.json({ error: "Thiếu mã vận đơn" }, 400);
    // linh_kien_app dùng actor_label làm FK tới users(email) (chốt 2026-09-08) — PHẢI gửi
    // email, khác với suachua (chỉ hiển thị, nhận tên tự do) ở các nhánh phía trên.
    result = await callPartnerAction(c.env, "linh_kien_app", `/api/khovan-partner/kho-action/phieu-xuat-kho/${shipment.order_code}/log`, {
      trang_thai: body.action === "dang_gui_ktv" ? "Dang gui KTV" : "Hang tru kho",
      ma_van_don: body.tracking_code?.trim(),
      actor_label: user.email,
    });
  } else if (body.action === "kho_da_ket_thuc") {
    // Kho tự xác nhận THAY người nhận (KTV/đối tác) khi đã "Gửi" nhưng không phản hồi xác
    // nhận nhận hàng — chuẩn hoá 2026-09-08: áp dụng cho CẢ TR- (mới bổ sung, trước đây bị
    // chặn cứng ở đây) lẫn PXK- (đã có). Frontend bắt buộc hiện cảnh báo trước khi gọi
    // hành động này (đây là xác nhận THAY, không phải xác nhận thật từ người nhận).
    result = isTra
      ? await callPartnerAction(c.env, "suachua", `/api/partner/kho-action/phieu-tra/${shipment.order_code}/kho-xac-nhan-ket-thuc`, {
          actor_label: actorLabel,
        })
      : await callPartnerAction(c.env, "linh_kien_app", `/api/khovan-partner/kho-action/phieu-xuat-kho/${shipment.order_code}/log`, {
          trang_thai: "Kho da ket thuc",
          actor_label: user.email,
        });
  } else if (body.action === "ket_thuc_khong_gui") {
    // Chuẩn hoá 2026-09-08: gộp 2 hành động "không gửi hàng" cũ (trừ kho / kết thúc) thành 1,
    // có ghi chú tuỳ chọn — PXK- tái dùng nguyên trạng thái "Hang tru kho" đã có (chỉ đổi nhãn
    // hiển thị ở UI), TR- dùng endpoint mới "ket-thuc-khong-gui" (trước đây TR- không có nhánh
    // này).
    result = isTra
      ? await callPartnerAction(c.env, "suachua", `/api/partner/kho-action/phieu-tra/${shipment.order_code}/ket-thuc-khong-gui`, {
          ghi_chu: body.note?.trim(),
          actor_label: actorLabel,
        })
      : await callPartnerAction(c.env, "linh_kien_app", `/api/khovan-partner/kho-action/phieu-xuat-kho/${shipment.order_code}/log`, {
          trang_thai: "Hang tru kho",
          ghi_chu: body.note?.trim(),
          actor_label: user.email,
        });
  } else {
    return c.json({ error: "Hành động không hợp lệ" }, 400);
  }

  if (!result.ok) return c.json({ error: `Không xác nhận được bên hệ gốc: ${result.error}` }, 409);

  const now = new Date().toISOString();
  if (body.action === "gui" || body.action === "dang_gui_ktv" || body.action === "hang_tru_kho" || body.action === "ket_thuc_khong_gui") {
    await c.env.DB.prepare("UPDATE shipments SET tracking_code = COALESCE(?, tracking_code), box_status = 'handed_over', updated_at = ? WHERE id = ?")
      .bind(body.tracking_code?.trim() ?? null, now, id)
      .run();
  }

  await c.env.DB.prepare(
    `INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'external_action', ?, ?, ?)`
  )
    .bind(nanoid(), id, user.id, JSON.stringify({ action: body.action, tracking_code: body.tracking_code ?? null }), now)
    .run();

  return c.json({ success: true });
});

export default shipments;
