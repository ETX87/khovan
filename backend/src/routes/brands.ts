import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";

// Danh sách Hãng (thương hiệu thiết bị/hàng hóa) — khai báo mở trong Settings.
const brands = new Hono<AppEnv>();

brands.use("*", requireAuth);

brands.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, active, created_at FROM brands ORDER BY name ASC"
  ).all();
  return c.json({ brands: results });
});

brands.post("/", requirePermission("*"), async (c) => {
  const body = z.object({ name: z.string().min(1).max(200) }).parse(await c.req.json());
  const id = nanoid();
  await c.env.DB.prepare("INSERT INTO brands (id, name, active, created_at) VALUES (?, ?, 1, ?)")
    .bind(id, body.name, new Date().toISOString())
    .run();
  return c.json({ brand: { id, name: body.name } });
});

brands.patch("/:id", requirePermission("*"), async (c) => {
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
  await c.env.DB.prepare(`UPDATE brands SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  return c.json({ success: true });
});

brands.delete("/:id", requirePermission("*"), async (c) => {
  await c.env.DB.prepare("DELETE FROM brands WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ success: true });
});

export default brands;
