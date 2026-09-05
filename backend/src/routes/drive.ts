import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { buildDriveConsentUrl, exchangeDriveCode, fetchGoogleUserInfo, ensureDriveFolder } from "../lib/google";
import { encryptSecret } from "../lib/crypto";

// Settings > Google Drive: uỷ quyền 1 lần bằng tài khoản Google cá nhân của admin
// (scope drive.file), lưu refresh_token mã hoá để backend tự upload ảnh sau này.
const drive = new Hono<AppEnv>();

drive.use("*", requireAuth);

const STATE_COOKIE = "wh_drive_oauth_state";

function redirectUri(c: any) {
  return new URL("/api/settings/drive/callback", c.req.url).toString();
}

drive.get("/status", async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT account_email, root_folder_id, connected_at FROM google_drive_auth WHERE id = 'default'"
  ).first<{ account_email: string | null; root_folder_id: string | null; connected_at: string | null }>();

  return c.json({ connected: Boolean(row?.account_email), ...row });
});

drive.get("/connect", requirePermission("*"), (c) => {
  const state = nanoid();
  setCookie(c, STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "Lax", maxAge: 600, path: "/" });
  const url = buildDriveConsentUrl(c.env, redirectUri(c), state);
  return c.json({ url });
});

drive.get("/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");
  const expected = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, { path: "/" });

  if (!code || !state || state !== expected) {
    return c.redirect(`${c.env.FRONTEND_URL}/settings/drive?error=invalid_state`);
  }

  try {
    const tokens = await exchangeDriveCode(c.env, code, redirectUri(c));
    if (!tokens.refresh_token) {
      // Google chỉ trả refresh_token lần đầu consent. Nếu user đã từng cấp trước đó
      // mà chưa revoke, cần revoke quyền truy cập trong Google Account rồi thử lại.
      return c.redirect(`${c.env.FRONTEND_URL}/settings/drive?error=no_refresh_token`);
    }

    const profile = await fetchGoogleUserInfo(tokens.access_token);
    const encrypted = await encryptSecret(tokens.refresh_token, c.env.TOKEN_ENCRYPTION_KEY);
    const user = c.get("user");
    const now = new Date().toISOString();

    await c.env.DB.prepare(
      `INSERT INTO google_drive_auth (id, account_email, refresh_token_enc, connected_by, connected_at, updated_at)
       VALUES ('default', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET account_email = excluded.account_email,
         refresh_token_enc = excluded.refresh_token_enc, connected_by = excluded.connected_by,
         connected_at = excluded.connected_at, updated_at = excluded.updated_at`
    )
      .bind(profile.email, encrypted, user.id, now, now)
      .run();

    await c.env.TOKEN_CACHE.delete("drive_access_token");

    const rootFolderId = await ensureDriveFolder(c.env, "Kho hang - Anh thung hang");
    await c.env.DB.prepare("UPDATE google_drive_auth SET root_folder_id = ? WHERE id = 'default'")
      .bind(rootFolderId)
      .run();

    return c.redirect(`${c.env.FRONTEND_URL}/settings/drive?connected=1`);
  } catch (err: any) {
    console.error("Drive connect error", err);
    return c.redirect(`${c.env.FRONTEND_URL}/settings/drive?error=server_error`);
  }
});

drive.post("/disconnect", requirePermission("*"), async (c) => {
  await c.env.DB.prepare("DELETE FROM google_drive_auth WHERE id = 'default'").run();
  await c.env.TOKEN_CACHE.delete("drive_access_token");
  return c.json({ success: true });
});

export default drive;
