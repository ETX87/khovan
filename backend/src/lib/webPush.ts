import { buildPushPayload, type PushSubscription as WebPushSubscription } from "@block65/webcrypto-web-push";
import type { Env } from "../types";

// Web Push (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md phần A) — theo mẫu skill qlbh3t-cf-integrations (vi-pham-app / linh-kien-app).
// Mã hoá qua @block65/webcrypto-web-push vì Workers không có Node crypto thật cho gói "web-push".
// Khoá VAPID riêng khovan: public = vars VAPID_SERVER_PUBLIC_KEY, private = secret VAPID_SERVER_PRIVATE_KEY.
export interface PushPayload {
  title: string;
  body: string;
  /** đường dẫn tương đối mở khi bấm thông báo (vd "/gui-di/abc") */
  url: string;
  /** gộp trên máy: cùng tag (mã phiếu) thì thông báo mới thay thông báo cũ, không chồng */
  tag?: string;
}

interface DongDangKy { id: number; endpoint: string; p256dh: string; auth: string }

export const coCauHinhPush = (env: Env) => !!(env.VAPID_SERVER_PRIVATE_KEY && env.VAPID_SERVER_PUBLIC_KEY);

/** Gửi tới MỌI thiết bị đã bật thông báo của 1 người. Lỗi từng thiết bị không ảnh hưởng thiết bị khác; 404/410 = đăng ký chết → xoá.
 *  Luôn ghi log lỗi khác (bài học vi-pham-app: nuốt lỗi thì không chẩn đoán được "đã bật mà không nhận"). Trả số thiết bị gửi thành công. */
export async function guiPushNguoiDung(env: Env, userId: string, payload: PushPayload): Promise<number> {
  if (!coCauHinhPush(env)) return 0;
  const { results } = await env.DB.prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
    .bind(userId).all<DongDangKy>();
  if (!results.length) return 0;
  let ok = 0;
  await Promise.all(results.map(async (row) => {
    const sub: WebPushSubscription = { endpoint: row.endpoint, expirationTime: null, keys: { p256dh: row.p256dh, auth: row.auth } };
    try {
      const init = await buildPushPayload(
        { data: JSON.stringify(payload), options: { ttl: 3600, urgency: "high", topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined } },
        sub,
        { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_SERVER_PUBLIC_KEY!, privateKey: env.VAPID_SERVER_PRIVATE_KEY! },
      );
      const res = await fetch(row.endpoint, init);
      if (res.status === 404 || res.status === 410) {
        await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(row.id).run();
      } else if (!res.ok) {
        console.error(`[push] dịch vụ push trả ${res.status} cho đăng ký id=${row.id}`, (await res.text().catch(() => "")).slice(0, 300));
      } else {
        ok++;
        await env.DB.prepare("UPDATE push_subscriptions SET last_ok_at = ? WHERE id = ?").bind(new Date().toISOString(), row.id).run();
      }
    } catch (err) {
      console.error(`[push] lỗi gửi cho đăng ký id=${row.id}`, err);
    }
  }));
  return ok;
}
