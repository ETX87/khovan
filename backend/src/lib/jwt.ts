import { SignJWT, jwtVerify } from "jose";
import type { SessionUser } from "../types";

const ALG = "HS256";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12h

export async function signSession(user: SessionUser, secret: string): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: ALG })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS)
    .sign(key);
}

export async function verifySession(token: string, secret: string): Promise<SessionUser | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { algorithms: [ALG] });
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_NAME = "wh_session";

// Frontend (Cloudflare Pages) và backend (Workers) sống trên 2 domain khác nhau,
// nên cookie phiên đăng nhập phải SameSite=None để trình duyệt gửi kèm khi
// frontend gọi fetch() sang API — SameSite=Lax sẽ bị chặn trên request nền
// (chỉ hoạt động với điều hướng top-level), khiến mọi API xác thực thất bại.
export const SESSION_COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: "None" as const,
  maxAge: SESSION_TTL_SECONDS,
  path: "/",
};
