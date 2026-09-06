import { SignJWT, jwtVerify } from "jose";

const ALG = "HS256";
// 72h + gia hạn sliding window (xem renewSessionIfNeeded trong auth-middleware.ts) —
// học theo dvbh-suite (hệ đã vận hành ổn định lâu): trước đây 12h cố định không gia
// hạn khiến người đang làm việc liên tục bị đăng xuất giữa ca.
export const SESSION_TTL_SECONDS = 60 * 60 * 72;

// JWT chỉ mang danh tính (id) — role/permissions luôn đọc tươi từ DB (xem
// loadFreshUser trong auth-middleware.ts), không bao giờ lấy từ payload JWT.
export type SessionPayload = { id: string; exp: number };

export async function signSession(payload: { id: string }, secret: string): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ id: payload.id })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS)
    .sign(key);
}

export async function verifySession(token: string, secret: string): Promise<SessionPayload | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { algorithms: [ALG] });
    if (typeof payload.id !== "string" || typeof payload.exp !== "number") return null;
    return { id: payload.id, exp: payload.exp };
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_NAME = "wh_session";

// Frontend + backend nay chung 1 Worker/1 domain (xem commit "unify deploy to single
// Worker") nên SameSite=Lax là đủ để trình duyệt gửi kèm cookie, đồng thời an toàn
// hơn None (giảm bề mặt CSRF) — trước đây để None là còn sót lại từ kiến trúc cũ
// (frontend Cloudflare Pages + backend Workers khác domain).
export const SESSION_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: "Lax" as const,
  maxAge: SESSION_TTL_SECONDS,
  path: "/",
};
