import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import type { AppEnv, DepartmentRow, ExternalSystemRow, SessionUser } from "../types";
import { SESSION_COOKIE_NAME, verifySession } from "./jwt";

// JWT chỉ dùng để xác định danh tính (user.id) đã đăng nhập hợp lệ — role/status/
// permissions luôn đọc lại từ DB ở đây, KHÔNG lấy từ payload JWT. Lý do: JWT sống
// 12h (xem jwt.ts), nếu tin theo permissions cũ trong token thì admin duyệt vai
// trò hoặc khoá tài khoản sẽ không có hiệu lực ngay mà phải chờ tới khi token hết
// hạn (tối đa 12h) — với việc khoá tài khoản đây còn là lỗ hổng bảo mật.
export async function loadFreshUser(db: D1Database, id: string): Promise<SessionUser | null> {
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.name, u.picture, u.role_id, u.status,
              r.name AS role_name, r.permissions AS role_permissions
       FROM users u LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`
    )
    .bind(id)
    .first<{
      id: string;
      email: string;
      name: string | null;
      picture: string | null;
      role_id: string;
      status: string;
      role_name: string | null;
      role_permissions: string | null;
    }>();

  if (!row || row.status === "disabled") return null;

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    picture: row.picture,
    roleId: row.role_id,
    roleName: row.role_name ?? "pending",
    permissions: row.role_permissions ? JSON.parse(row.role_permissions) : [],
  };
}

// Yêu cầu đăng nhập (session cookie hợp lệ). Gắn user vào context.
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return c.json({ error: "Chưa đăng nhập" }, 401);

  const session = await verifySession(token, c.env.JWT_SECRET);
  if (!session) return c.json({ error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" }, 401);

  const user = await loadFreshUser(c.env.DB, session.id);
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
