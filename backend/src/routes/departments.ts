import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { randomApiKey } from "../lib/crypto";

// Settings > Phòng ban / Hệ thống liên quan (mục 2 - cơ chế mở, khai báo tự do).
const departments = new Hono<AppEnv>();

departments.use("*", requireAuth);

departments.get("/", requirePermission("*"), async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, code, name, description, webhook_url, subscribed_events, api_key, active, created_at FROM departments ORDER BY created_at DESC"
  ).all();
  return c.json({ departments: results });
});

// Danh sách rút gọn (chỉ id/name, phòng ban đang hoạt động) — dùng cho MỌI user đã
// đăng nhập cần chọn phòng ban khi tạo ticket bàn giao (xem shipments:handover),
// KHÔNG yêu cầu quyền admin như GET "/" ở trên. Cố tình không trả api_key/webhook_url
// (dữ liệu nhạy cảm) ở đây — bug đã phát hiện 2026-09-08: GET "/" yêu cầu quyền "*"
// khiến role kho/dieu_van (không có "*") bị 403 khi Shipments/Detail.tsx gọi để đổ
// dropdown chọn phòng ban, làm dropdown rỗng không chọn được — không thể chỉ nới lỏng
// quyền trên GET "/" vì nó lộ luôn api_key của từng phòng ban cho non-admin.
departments.get("/options", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name FROM departments WHERE active = 1 ORDER BY name ASC"
  ).all();
  return c.json({ departments: results });
});

const createSchema = z.object({
  code: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  webhookUrl: z.string().url().optional().or(z.literal("")),
  subscribedEvents: z.array(z.enum(["received", "ticket_created", "ticket_response"])).default(["received", "ticket_created"]),
});

departments.post("/", requirePermission("*"), async (c) => {
  const body = createSchema.parse(await c.req.json());
  const user = c.get("user");
  const id = nanoid();
  const now = new Date().toISOString();
  const apiKey = randomApiKey("dept");
  const webhookSecret = randomApiKey("whsec");

  await c.env.DB.prepare(
    `INSERT INTO departments (id, code, name, description, webhook_url, webhook_secret, subscribed_events, api_key, active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  )
    .bind(
      id,
      body.code,
      body.name,
      body.description ?? null,
      body.webhookUrl || null,
      webhookSecret,
      JSON.stringify(body.subscribedEvents),
      apiKey,
      user.id,
      now,
      now
    )
    .run();

  return c.json({
    department: { id, code: body.code, name: body.name, apiKey, webhookSecret },
  });
});

const updateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  webhookUrl: z.string().url().optional().or(z.literal("")),
  subscribedEvents: z.array(z.enum(["received", "ticket_created", "ticket_response"])).optional(),
  active: z.boolean().optional(),
});

departments.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const body = updateSchema.parse(await c.req.json());

  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.description !== undefined) { sets.push("description = ?"); values.push(body.description); }
  if (body.webhookUrl !== undefined) { sets.push("webhook_url = ?"); values.push(body.webhookUrl || null); }
  if (body.subscribedEvents !== undefined) { sets.push("subscribed_events = ?"); values.push(JSON.stringify(body.subscribedEvents)); }
  if (body.active !== undefined) { sets.push("active = ?"); values.push(body.active ? 1 : 0); }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);

  sets.push("updated_at = ?");
  values.push(new Date().toISOString());
  values.push(id);

  await c.env.DB.prepare(`UPDATE departments SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...values)
    .run();

  return c.json({ success: true });
});

departments.post("/:id/rotate-key", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const apiKey = randomApiKey("dept");
  await c.env.DB.prepare("UPDATE departments SET api_key = ?, updated_at = ? WHERE id = ?")
    .bind(apiKey, new Date().toISOString(), id)
    .run();
  return c.json({ apiKey });
});

departments.delete("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM departments WHERE id = ?").bind(id).run();
  return c.json({ success: true });
});

export default departments;
