import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, SenderRow } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";

// Danh sách "Người gửi hàng" — gồm KTV đồng bộ từ linh-kien-app (source='ktv_sync',
// xem routes/inbound.ts POST /senders) và danh sách tự thêm thủ công trong Settings.
const senders = new Hono<AppEnv>();

senders.use("*", requireAuth);

senders.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, source, external_ref, khu_vuc, active, created_at FROM senders ORDER BY name ASC"
  ).all();
  return c.json({ senders: results });
});

senders.post("/", requirePermission("*"), async (c) => {
  const body = z.object({ name: z.string().min(1).max(200) }).parse(await c.req.json());
  const id = nanoid();
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    "INSERT INTO senders (id, name, source, active, created_at, updated_at) VALUES (?, ?, 'manual', 1, ?, ?)"
  ).bind(id, body.name, now, now).run();
  return c.json({ sender: { id, name: body.name, source: "manual" } });
});

async function getOwnSender(db: D1Database, id: string): Promise<SenderRow | null> {
  const row = await db.prepare("SELECT * FROM senders WHERE id = ?").bind(id).first<SenderRow>();
  if (!row) return null;
  if (row.source !== "manual") return null; // ktv_sync chỉ được sửa từ linh-kien-app
  return row;
}

senders.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const existing = await getOwnSender(c.env.DB, id);
  if (!existing) return c.json({ error: "Không tìm thấy, hoặc entry đồng bộ từ KTV không thể sửa tại đây" }, 404);

  const body = z.object({ name: z.string().min(1).max(200).optional(), active: z.boolean().optional() }).parse(
    await c.req.json()
  );
  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.active !== undefined) { sets.push("active = ?"); values.push(body.active ? 1 : 0); }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);
  sets.push("updated_at = ?");
  values.push(new Date().toISOString());
  values.push(id);
  await c.env.DB.prepare(`UPDATE senders SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  return c.json({ success: true });
});

senders.delete("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const existing = await getOwnSender(c.env.DB, id);
  if (!existing) return c.json({ error: "Không tìm thấy, hoặc entry đồng bộ từ KTV không thể xoá tại đây" }, 404);
  await c.env.DB.prepare("DELETE FROM senders WHERE id = ?").bind(id).run();
  return c.json({ success: true });
});

export default senders;
