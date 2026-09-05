import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { nanoid } from "nanoid";
import type { AppEnv, RoleRow, UserRow } from "../types";
import { buildLoginAuthUrl, exchangeLoginCode, fetchGoogleUserInfo } from "../lib/google";
import { signSession, verifySession, SESSION_COOKIE_NAME, SESSION_COOKIE_OPTS } from "../lib/jwt";
import { requireAuth, loadFreshUser } from "../lib/auth-middleware";

const auth = new Hono<AppEnv>();

const STATE_COOKIE = "wh_oauth_state";

function redirectUri(c: any) {
  return new URL("/api/auth/google/callback", c.req.url).toString();
}

auth.get("/google/login", (c) => {
  const state = nanoid();
  setCookie(c, STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    maxAge: 600,
    path: "/",
  });
  const url = buildLoginAuthUrl(c.env, redirectUri(c), state);
  return c.redirect(url);
});

auth.get("/google/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");
  const expectedState = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, { path: "/" });

  if (!code || !state || state !== expectedState) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=invalid_state`);
  }

  try {
    const tokens = await exchangeLoginCode(c.env, code, redirectUri(c));
    const profile = await fetchGoogleUserInfo(tokens.access_token);

    if (!profile.email_verified) {
      return c.redirect(`${c.env.FRONTEND_URL}/login?error=email_not_verified`);
    }

    const allowedDomains = (c.env.ALLOWED_EMAIL_DOMAINS || "")
      .split(",")
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    const emailDomain = profile.email.split("@")[1]?.toLowerCase();

    let user = await c.env.DB.prepare("SELECT * FROM users WHERE email = ?")
      .bind(profile.email)
      .first<UserRow>();

    if (!user) {
      const autoAllowed = allowedDomains.length === 0 || allowedDomains.includes(emailDomain);
      const roleId = autoAllowed ? "role_pending" : "role_pending";
      const id = nanoid();
      const now = new Date().toISOString();
      await c.env.DB.prepare(
        `INSERT INTO users (id, email, name, picture, role_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
        .bind(id, profile.email, profile.name ?? null, profile.picture ?? null, roleId, now, now)
        .run();
      user = await c.env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
    } else {
      await c.env.DB.prepare(
        "UPDATE users SET name = ?, picture = ?, last_login_at = ?, updated_at = ? WHERE id = ?"
      )
        .bind(profile.name ?? user.name, profile.picture ?? user.picture, new Date().toISOString(), new Date().toISOString(), user.id)
        .run();
    }

    if (!user) throw new Error("Không thể tạo/tải thông tin người dùng");

    if (user.status === "disabled") {
      return c.redirect(`${c.env.FRONTEND_URL}/login?error=disabled`);
    }

    const role = await c.env.DB.prepare("SELECT * FROM roles WHERE id = ?")
      .bind(user.role_id)
      .first<RoleRow>();
    const permissions: string[] = role ? JSON.parse(role.permissions || "[]") : [];

    const sessionToken = await signSession(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        picture: user.picture,
        roleId: user.role_id,
        roleName: role?.name ?? "pending",
        permissions,
      },
      c.env.JWT_SECRET
    );

    setCookie(c, SESSION_COOKIE_NAME, sessionToken, SESSION_COOKIE_OPTS);

    return c.redirect(`${c.env.FRONTEND_URL}/`);
  } catch (err: any) {
    console.error("Google login error", err);
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=server_error`);
  }
});

auth.get("/me", async (c) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return c.json({ user: null });
  const session = await verifySession(token, c.env.JWT_SECRET);
  if (!session) return c.json({ user: null });

  // Đọc lại role/status từ DB thay vì tin theo JWT cũ, để duyệt quyền hoặc khoá
  // tài khoản có hiệu lực ngay từ lần F5 tiếp theo, không cần đăng nhập lại.
  const user = await loadFreshUser(c.env.DB, session.id);
  if (!user) {
    deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
    return c.json({ user: null });
  }
  return c.json({ user });
});

auth.post("/logout", requireAuth, (c) => {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
  return c.json({ success: true });
});

export default auth;
