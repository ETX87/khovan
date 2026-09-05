import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import type { AppEnv, DepartmentRow, ExternalSystemRow } from "../types";
import { SESSION_COOKIE_NAME, verifySession } from "./jwt";

// Yêu cầu đăng nhập (session cookie hợp lệ). Gắn user vào context.
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return c.json({ error: "Chưa đăng nhập" }, 401);

  const user = await verifySession(token, c.env.JWT_SECRET);
  if (!user) return c.json({ error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" }, 401);
  if (user.roleName === "pending") {
    return c.json({ error: "Tài khoản đang chờ quản trị viên duyệt quyền" }, 403);
  }

  c.set("user", user);
  await next();
});

// Yêu cầu một trong các permission (hoặc "*" - admin toàn quyền).
export function requirePermission(...perms: string[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user");
    const has = user.permissions.includes("*") || perms.some((p) => user.permissions.includes(p));
    if (!has) return c.json({ error: "Không có quyền thực hiện thao tác này" }, 403);
    await next();
  });
}

// Xác thực bằng API key cho hệ thống ngoài gửi đơn vào (mục 3 - inbound).
export const requireExternalSystemApiKey = createMiddleware<
  AppEnv & { Variables: { externalSystem: ExternalSystemRow } }
>(async (c, next) => {
  const apiKey = c.req.header("X-Api-Key");
  if (!apiKey) return c.json({ error: "Thiếu X-Api-Key" }, 401);

  const row = await c.env.DB.prepare(
    "SELECT * FROM external_systems WHERE api_key = ? AND active = 1"
  )
    .bind(apiKey)
    .first<ExternalSystemRow>();

  if (!row) return c.json({ error: "API key không hợp lệ hoặc hệ thống đã bị vô hiệu hoá" }, 401);

  c.set("externalSystem", row);
  await next();
});

// Xác thực bằng API key cho phòng ban tự tra cứu (mục 2 - pull API).
export const requireDepartmentApiKey = createMiddleware<
  AppEnv & { Variables: { department: DepartmentRow } }
>(async (c, next) => {
  const apiKey = c.req.header("X-Api-Key");
  if (!apiKey) return c.json({ error: "Thiếu X-Api-Key" }, 401);

  const row = await c.env.DB.prepare("SELECT * FROM departments WHERE api_key = ? AND active = 1")
    .bind(apiKey)
    .first<DepartmentRow>();

  if (!row) return c.json({ error: "API key không hợp lệ hoặc phòng ban đã bị vô hiệu hoá" }, 401);

  c.set("department", row);
  await next();
});
