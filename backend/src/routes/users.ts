import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, RoleRow } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";

const users = new Hono<AppEnv>();

users.use("*", requireAuth);

users.get("/", requirePermission("*"), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.picture, u.status, u.mien, u.last_login_at, u.created_at,
            r.id as role_id, r.name as role_name, r.label as role_label
     FROM users u JOIN roles r ON r.id = u.role_id
     ORDER BY u.created_at DESC`
  ).all();
  return c.json({ users: results });
});

users.get("/roles", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT id, name, label FROM roles ORDER BY name").all();
  return c.json({ roles: results });
});

const updateSchema = z.object({
  roleId: z.string().optional(),
  status: z.enum(["pending", "active", "disabled"]).optional(),
  mien: z.enum(["MB", "MN", ""]).optional(), // "" = cả 2 miền (07/12/2026)
});

users.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const body = updateSchema.parse(await c.req.json());

  const role = body.roleId
    ? await c.env.DB.prepare("SELECT * FROM roles WHERE id = ?").bind(body.roleId).first<RoleRow>()
    : null;
  if (body.roleId && !role) return c.json({ error: "Vai trò không tồn tại" }, 400);

  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.roleId) {
    sets.push("role_id = ?");
    values.push(body.roleId);
  }
  if (body.status) {
    sets.push("status = ?");
    values.push(body.status);
  }
  if (body.mien !== undefined) {
    sets.push("mien = ?");
    values.push(body.mien || null);
  }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);

  sets.push("updated_at = ?");
  values.push(new Date().toISOString());
  values.push(id);

  await c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...values)
    .run();

  return c.json({ success: true });
});

export default users;
