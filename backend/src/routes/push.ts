import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { requireAuth } from "../lib/auth-middleware";
import { coCauHinhPush, guiPushNguoiDung } from "../lib/webPush";

// Đăng ký / huỷ thông báo đẩy trên từng thiết bị (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md A4). Mỗi người tự bật trên máy của mình.
const push = new Hono<AppEnv>();
push.use("*", requireAuth);

// Khoá công khai VAPID (không nhạy cảm) — trình duyệt cần làm applicationServerKey. Rỗng = hệ thống chưa cấu hình.
push.get("/vapid-public-key", (c) => c.json({ publicKey: coCauHinhPush(c.env) ? c.env.VAPID_SERVER_PUBLIC_KEY : "" }));

// Số thiết bị đã bật của chính mình (tấm Tài khoản hiện trạng thái).
push.get("/cua-toi", async (c) => {
  const r = await c.env.DB.prepare("SELECT COUNT(*) AS n, MAX(last_ok_at) AS ok FROM push_subscriptions WHERE user_id = ?")
    .bind(c.get("user").id).first<{ n: number; ok: string | null }>();
  return c.json({ so_thiet_bi: r?.n ?? 0, lan_cuoi_nhan: r?.ok ?? null, co_cau_hinh: coCauHinhPush(c.env) });
});

const dangKySchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});
push.post("/subscribe", async (c) => {
  const b = dangKySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!b.success) return c.json({ error: "Dữ liệu đăng ký không hợp lệ" }, 400);
  const ua = (c.req.header("user-agent") ?? "").slice(0, 300) || null;
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent`
  ).bind(c.get("user").id, b.data.endpoint, b.data.keys.p256dh, b.data.keys.auth, ua, new Date().toISOString()).run();
  return c.json({ ok: true });
});

push.post("/unsubscribe", async (c) => {
  const b = z.object({ endpoint: z.string().max(1000) }).safeParse(await c.req.json().catch(() => ({})));
  if (!b.success) return c.json({ error: "Thiếu endpoint" }, 400);
  // Chỉ xoá đăng ký của chính mình.
  await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").bind(b.data.endpoint, c.get("user").id).run();
  return c.json({ ok: true });
});

// Gửi thử cho chính mình — kiểm tra máy này nhận được chưa.
push.post("/thu", async (c) => {
  if (!coCauHinhPush(c.env)) return c.json({ error: "Hệ thống chưa cấu hình khoá thông báo" }, 503);
  const n = await guiPushNguoiDung(c.env, c.get("user").id, {
    title: "Kho vận 3T — thông báo thử", body: "Máy này đã nhận được thông báo đẩy.", url: "/", tag: "thu",
  });
  if (!n) return c.json({ error: "Chưa gửi được tới thiết bị nào — hãy bật thông báo trên máy này trước" }, 409);
  return c.json({ ok: true, so_thiet_bi: n });
});

export default push;
