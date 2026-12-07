import { createMiddleware } from "hono/factory";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { AppEnv, DepartmentRow, ExternalSystemRow, SessionUser } from "../types";
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTS,
  SESSION_TTL_SECONDS,
  type SessionPayload,
  signSession,
  verifySession,
} from "./jwt";

// JWT chỉ dùng để xác định danh tính (user.id) đã đăng nhập hợp lệ — role/status/
// permissions luôn đọc lại từ DB ở đây, KHÔNG lấy từ payload JWT. Lý do: JWT sống
// 72h (xem jwt.ts), nếu tin theo permissions cũ trong token thì admin duyệt vai
// trò hoặc khoá tài khoản sẽ không có hiệu lực ngay mà phải chờ tới khi token hết
// hạn — với việc khoá tài khoản đây còn là lỗ hổng bảo mật.
export async function loadFreshUser(db: D1Database, id: string): Promise<SessionUser | null> {
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.name, u.picture, u.role_id, u.status, u.mien,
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
      mien: string | null;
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
    mien: row.mien === "MB" || row.mien === "MN" ? row.mien : null,
  };
}

// Gia hạn session theo sliding window (học theo dvbh-suite — hệ đã vận hành ổn định):
// còn dưới 50% thời gian sống thì ký lại cookie mới, tránh người đang làm việc liên
// tục bị đăng xuất đột ngột giữa ca chỉ vì đủ 72h kể từ lúc đăng nhập.
export async function renewSessionIfNeeded(c: Context<AppEnv>, session: SessionPayload) {
  const now = Math.floor(Date.now() / 1000);
  if (session.exp - now < SESSION_TTL_SECONDS / 2) {
    const freshToken = await signSession({ id: session.id }, c.env.JWT_SECRET);
    setCookie(c, SESSION_COOKIE_NAME, freshToken, SESSION_COOKIE_OPTS);
  }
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

  await renewSessionIfNeeded(c, session);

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

  // Màn Kết nối hệ thống (07/12/2026): ghi lần cuối hệ này gọi vào thành công (chiều họ → khovan), tối đa 1 lần / 5 phút.
  const nowIso = new Date().toISOString();
  const moc = new Date(Date.now() - 5 * 60_000).toISOString();
  c.executionCtx.waitUntil(
    c.env.DB.prepare("UPDATE external_systems SET last_inbound_ok_at = ? WHERE id = ? AND (last_inbound_ok_at IS NULL OR last_inbound_ok_at < ?)")
      .bind(nowIso, row.id, moc).run().catch(() => undefined)
  );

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
