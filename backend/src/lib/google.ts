import type { Env } from "../types";
import { decryptSecret } from "./crypto";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const DRIVE_UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files";
const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";

export type GoogleUserInfo = {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
};

// ---- Login OAuth (scope: openid email profile) ----

export function buildLoginAuthUrl(env: Env, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeLoginCode(
  env: Env,
  code: string,
  redirectUri: string
): Promise<{ id_token: string; access_token: string }> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed: ${await res.text()}`);
  return res.json();
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const res = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Google userinfo failed: ${await res.text()}`);
  return res.json();
}

// ---- Drive connect OAuth (scope: drive.file, offline access) ----
// Dùng 1 tài khoản Google cá nhân của admin, uỷ quyền 1 lần để lấy refresh_token.
// Refresh token được mã hoá và lưu trong bảng google_drive_auth.

export function buildDriveConsentUrl(env: Env, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive.file openid email",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeDriveCode(
  env: Env,
  code: string,
  redirectUri: string
): Promise<{ access_token: string; refresh_token?: string; expires_in: number }> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Google drive token exchange failed: ${await res.text()}`);
  return res.json();
}

async function refreshAccessToken(env: Env, refreshToken: string): Promise<string> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google refresh token failed: ${await res.text()}`);
  const data = await res.json<{ access_token: string; expires_in: number }>();
  await env.TOKEN_CACHE.put("drive_access_token", data.access_token, {
    expirationTtl: Math.max(60, data.expires_in - 60),
  });
  return data.access_token;
}

// Trả về access_token còn hiệu lực cho tài khoản Drive đã kết nối, cache trong KV.
export async function getDriveAccessToken(env: Env): Promise<string> {
  const cached = await env.TOKEN_CACHE.get("drive_access_token");
  if (cached) return cached;

  const row = await env.DB.prepare(
    "SELECT refresh_token_enc FROM google_drive_auth WHERE id = 'default'"
  ).first<{ refresh_token_enc: string | null }>();

  if (!row?.refresh_token_enc) {
    throw new Error("Google Drive chưa được kết nối. Vào Settings > Google Drive để uỷ quyền.");
  }

  const refreshToken = await decryptSecret(row.refresh_token_enc, env.TOKEN_ENCRYPTION_KEY);
  return refreshAccessToken(env, refreshToken);
}

export async function uploadFileToDrive(
  env: Env,
  opts: { fileName: string; mimeType: string; data: ArrayBuffer; folderId?: string | null }
): Promise<{ id: string; webViewLink: string }> {
  const accessToken = await getDriveAccessToken(env);

  const metadata: Record<string, unknown> = { name: opts.fileName };
  if (opts.folderId) metadata.parents = [opts.folderId];

  const boundary = "warehouse_boundary_" + crypto.randomUUID();
  const metadataPart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify(metadata) +
    `\r\n`;
  const filePartHeader = `--${boundary}\r\nContent-Type: ${opts.mimeType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const body = new Blob([metadataPart, filePartHeader, opts.data, closing]);

  const res = await fetch(`${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,webViewLink`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw new Error(`Drive upload failed: ${await res.text()}`);
  const up = await res.json<{ id: string; webViewLink: string }>();
  // 18/12/2026: ảnh khovan để "Bất kỳ ai có đường liên kết — Người xem" (chủ hệ thống chốt "Ai có link đều xem") — link ảnh gửi sang
  // app Bảo hành / app Đặt LK và nút ảnh Gửi đi / Đơn hàng mở thẳng Drive. Lỗi đặt quyền không làm hỏng lần tải (cron chạy bù sẽ đặt lại).
  await chiaSeCongKhai(env, up.id, accessToken).catch((e) => console.error("[chiaSeCongKhai]", up.id, e));
  return up;
}

/** Đặt quyền "anyone with link — reader" cho 1 file khovan đã tạo (scope drive.file cho phép với file do app tạo). Gọi lặp an toàn. */
export async function chiaSeCongKhai(env: Env, fileId: string, accessToken?: string): Promise<void> {
  const token = accessToken ?? (await getDriveAccessToken(env));
  const res = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false&fields=id`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone", allowFileDiscovery: false }),
  });
  if (!res.ok) throw new Error(`Drive permission ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/**
 * 18/12/2026 — CHẠY BÙ quyền xem cho ảnh cũ (tải lên khi còn để riêng tư). Mỗi lượt cron 5 phút xử lý 1 trang ≤ 40 ảnh (giới hạn số lệnh gọi ra ngoài của 1 lượt Worker) khovan đã tạo
 * (files.list với scope drive.file chỉ trả file do app tạo), con trỏ trang lưu KV; hết trang → ghi "xong", không chạy nữa.
 */
const KV_BU = "drive:chia-se-bu";
export async function chayBuChiaSe(env: Env): Promise<void> {
  const tt = (await env.TOKEN_CACHE.get(KV_BU, "json").catch(() => null)) as { xong?: boolean; trang?: string | null; da?: number; loi?: number } | null;
  if (tt?.xong) return;
  const ket = await env.DB.prepare("SELECT refresh_token_enc FROM google_drive_auth WHERE id = 'default'").first<{ refresh_token_enc: string | null }>().catch(() => null);
  if (!ket?.refresh_token_enc) return; // chưa kết nối Drive
  const token = await getDriveAccessToken(env);
  const q = encodeURIComponent("mimeType contains 'image/' and trashed = false");
  const url = `${DRIVE_FILES_URL}?q=${q}&pageSize=40&fields=nextPageToken,files(id)${tt?.trang ? `&pageToken=${encodeURIComponent(tt.trang)}` : ""}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) { console.error("[chayBuChiaSe] list", res.status, (await res.text()).slice(0, 200)); return; }
  const d = await res.json<{ nextPageToken?: string; files?: { id: string }[] }>();
  let da = tt?.da ?? 0, loi = tt?.loi ?? 0;
  for (const f of d.files ?? []) {
    try { await chiaSeCongKhai(env, f.id, token); da++; } catch (e) { loi++; console.error("[chayBuChiaSe]", f.id, e); }
  }
  await env.TOKEN_CACHE.put(KV_BU, JSON.stringify({ xong: !d.nextPageToken, trang: d.nextPageToken ?? null, da, loi, luc: new Date().toISOString() }));
}

/**
 * 15/12/2026 ("Show hình ảnh … đầy đủ ở mục xem chi tiết đơn"): đọc nội dung 1 file ảnh trên Drive bằng token kết nối của hệ thống —
 * file Drive để riêng tư (thừa hưởng quyền thư mục), người xem khovan không nhất thiết có quyền Drive nên khovan đọc hộ.
 */
export async function taiFileDrive(env: Env, fileId: string): Promise<Response> {
  const accessToken = await getDriveAccessToken(env);
  return fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`, { headers: { Authorization: `Bearer ${accessToken}` } });
}

export async function ensureDriveFolder(env: Env, name: string, parentId?: string): Promise<string> {
  const accessToken = await getDriveAccessToken(env);
  const q = encodeURIComponent(
    `name = '${name.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false` +
      (parentId ? ` and '${parentId}' in parents` : "")
  );
  const searchRes = await fetch(`${DRIVE_FILES_URL}?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (searchRes.ok) {
    const data = await searchRes.json<{ files: { id: string }[] }>();
    if (data.files?.length) return data.files[0].id;
  }
  const createRes = await fetch(`${DRIVE_FILES_URL}?fields=id`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: parentId ? [parentId] : undefined,
    }),
  });
  if (!createRes.ok) throw new Error(`Drive folder create failed: ${await createRes.text()}`);
  const created = await createRes.json<{ id: string }>();
  return created.id;
}
