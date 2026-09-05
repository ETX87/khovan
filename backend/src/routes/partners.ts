import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";

// Danh sách Đối tác (nguồn gửi hàng về kho) — khai báo mở trong Settings.
const partners = new Hono<AppEnv>();

partners.use("*", requireAuth);

partners.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, active, created_at FROM partners ORDER BY name ASC"
  ).all();
  return c.json({ partners: results });
});

partners.post("/", requirePermission("*"), async (c) => {
  const body = z.object({ name: z.string().min(1).max(200) }).parse(await c.req.json());
  const id = nanoid();
  await c.env.DB.prepare("INSERT INTO partners (id, name, active, created_at) VALUES (?, ?, 1, ?)")
    .bind(id, body.name, new Date().toISOString())
    .run();
  return c.json({ partner: { id, name: body.name } });
});

partners.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const body = z.object({ name: z.string().min(1).max(200).optional(), active: z.boolean().optional() }).parse(
    await c.req.json()
  );
  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.active !== undefined) { sets.push("active = ?"); values.push(body.active ? 1 : 0); }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);
  values.push(id);
  await c.env.DB.prepare(`UPDATE partners SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  return c.json({ success: true });
});

partners.delete("/:id", requirePermission("*"), async (c) => {
  await c.env.DB.prepare("DELETE FROM partners WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ success: true });
});

export default partners;
