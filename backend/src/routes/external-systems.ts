import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { randomApiKey } from "../lib/crypto";

// Settings > Hệ thống ngoài (mục 3 - nhận đơn vào; và tra cứu ngược khi nhận hàng
// tại bến xe), khai báo mở rộng.
const externalSystems = new Hono<AppEnv>();

externalSystems.use("*", requireAuth);

externalSystems.get("/", requirePermission("*"), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, code, name, description, api_key, lookup_url, lookup_auth_header,
            (lookup_api_key IS NOT NULL AND lookup_api_key != '') as lookup_api_key_set,
            (action_api_key IS NOT NULL AND action_api_key != '') as action_api_key_set,
            active, created_at
     FROM external_systems ORDER BY created_at DESC`
  ).all();
  return c.json({ externalSystems: results });
});

const createSchema = z.object({
  code: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  lookupUrl: z.string().url().optional().or(z.literal("")),
  lookupAuthHeader: z.string().optional(),
  lookupApiKey: z.string().optional(),
  actionApiKey: z.string().optional(),
});

externalSystems.post("/", requirePermission("*"), async (c) => {
  const body = createSchema.parse(await c.req.json());
  const user = c.get("user");
  const id = nanoid();
  const now = new Date().toISOString();
  const apiKey = randomApiKey("ext");

  await c.env.DB.prepare(
    `INSERT INTO external_systems (id, code, name, description, api_key, lookup_url, lookup_auth_header, lookup_api_key, action_api_key, active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  )
    .bind(
      id,
      body.code,
      body.name,
      body.description ?? null,
      apiKey,
      body.lookupUrl || null,
      body.lookupAuthHeader || null,
      body.lookupApiKey || null,
      body.actionApiKey || null,
      user.id,
      now,
      now
    )
    .run();

  return c.json({ externalSystem: { id, code: body.code, name: body.name, apiKey } });
});

const updateSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  active: z.boolean().optional(),
  lookupUrl: z.string().url().optional().or(z.literal("")),
  lookupAuthHeader: z.string().optional(),
  lookupApiKey: z.string().optional(), // bỏ trống = giữ nguyên key hiện tại
  actionApiKey: z.string().optional(), // bỏ trống = giữ nguyên key hiện tại
});

externalSystems.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const body = updateSchema.parse(await c.req.json());

  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.description !== undefined) { sets.push("description = ?"); values.push(body.description); }
  if (body.active !== undefined) { sets.push("active = ?"); values.push(body.active ? 1 : 0); }
  if (body.lookupUrl !== undefined) { sets.push("lookup_url = ?"); values.push(body.lookupUrl || null); }
  if (body.lookupAuthHeader !== undefined) { sets.push("lookup_auth_header = ?"); values.push(body.lookupAuthHeader || null); }
  if (body.lookupApiKey) { sets.push("lookup_api_key = ?"); values.push(body.lookupApiKey); }
  if (body.actionApiKey) { sets.push("action_api_key = ?"); values.push(body.actionApiKey); }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);

  sets.push("updated_at = ?");
  values.push(new Date().toISOString());
  values.push(id);

  await c.env.DB.prepare(`UPDATE external_systems SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...values)
    .run();

  return c.json({ success: true });
});

externalSystems.post("/:id/rotate-key", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const apiKey = randomApiKey("ext");
  await c.env.DB.prepare("UPDATE external_systems SET api_key = ?, updated_at = ? WHERE id = ?")
    .bind(apiKey, new Date().toISOString(), id)
    .run();
  return c.json({ apiKey });
});

externalSystems.delete("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM external_systems WHERE id = ?").bind(id).run();
  return c.json({ success: true });
});

export default externalSystems;
