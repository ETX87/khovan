import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AppEnv, Env } from "./types";

import auth from "./routes/auth";
import users from "./routes/users";
import departments from "./routes/departments";
import externalSystems from "./routes/external-systems";
import partners from "./routes/partners";
import brands from "./routes/brands";
import senders from "./routes/senders";
import shipments from "./routes/shipments";
import lookup from "./routes/lookup";
import inbound from "./routes/inbound";
import partnerSync from "./routes/partner-sync";
import departmentApi from "./routes/department-api";
import scvpApi from "./routes/scvp-api";
import { dongBoSctk } from "./lib/sctk";
import drive from "./routes/drive";
import reports from "./routes/reports";
import giaoNhan from "./routes/giao-nhan";
import guiDi from "./routes/gui-di";
import timNhanh from "./routes/tim-nhanh";
import push from "./routes/push";
import thieuHangIn from "./routes/thieu-hang-in";
import gsMayIn from "./routes/gs-may-in";
import thieuHangRoutes from "./routes/thieu-hang";
import { keoDoiChieu } from "./lib/thieuHang";
import { keoQuaHanGoc } from "./lib/quaHanGoc";
import { chayBuChiaSe } from "./lib/google";
import { flushPendingWebhooks } from "./lib/webhooks";
import { computeMonthlyReport } from "./lib/reports";
import { dayLaiDenHan, doiChieuAdminBH } from "./lib/giaoNhan";
import { cronGs } from "./lib/gsKhuVuc";
import giaiTrinh from "./routes/giai-trinh";
import { raSoatDem } from "./lib/raSoatDem";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const corsMiddleware = cors({
    origin: c.env.FRONTEND_URL,
    credentials: true,
  });
  return corsMiddleware(c, next);
});

app.get("/health", (c) => c.json({ ok: true, version: c.env.APP_VERSION }));

// Web UI (session cookie)
app.route("/api/auth", auth);
app.route("/api/users", users);
app.route("/api/departments", departments);
app.route("/api/external-systems", externalSystems);
app.route("/api/partners", partners);
app.route("/api/brands", brands);
app.route("/api/senders", senders);
app.route("/api/shipments", shipments);
app.route("/api/lookup", lookup);
app.route("/api/settings/drive", drive);
app.route("/api/reports", reports);
app.route("/api/giao-nhan", giaoNhan); // GĐ1 Giao nhận tại kho (07/12/2026)
app.route("/api/gui-di", guiDi); // GĐ2 Kho gửi hàng đi (10/12/2026)
app.route("/api/push", push); // thông báo đẩy theo vai trò (14/12/2026)
app.route("/api/thieu-hang", thieuHangRoutes); // màn Thiếu hàng (Đợt 3, 14/12/2026)
app.route("/api/tim-nhanh", timNhanh); // tìm nhanh toàn hệ thống — ô tìm thanh trên (14/12/2026)
app.route("/api/giai-trinh", giaiTrinh); // giải trình tồn / quá SLA — kéo từ hệ gốc, ghi ngược (16/12/2026)

// Public integration APIs (API key)
app.route("/api/v1/inbound", inbound);       // mục 3: hệ thống ngoài gửi đơn vào
app.route("/api/v1/gs-may", gsMayIn); // app Đặt LK: ảnh + kết quả GS khu vực xác nhận (15/12/2026)
app.route("/api/v1/thieu-hang", thieuHangIn); // app Đặt LK đẩy thiếu hàng TLK / THB (14/12/2026)
app.route("/api/partner/sync", partnerSync); // linh-kien-app đẩy đồng bộ KTV (người gửi)
app.route("/api/v1/department", departmentApi); // mục 2: phòng ban tự tra cứu (pull)
app.route("/api/v1/scvp", scvpApi); // cổng SCVP cho hệ Giám đốc kéo phiếu + phản hồi (20/12/2026)

app.onError((err, c) => {
  console.error(err);
  const message = err instanceof Error ? err.message : "Lỗi không xác định";
  return c.json({ error: message }, 500);
});

// Chốt báo cáo tháng vừa kết thúc (tháng trước theo UTC) — INSERT OR IGNORE để
// không tính lại nếu cron chạy trễ/lặp trong cùng tháng.
async function finalizePreviousMonth(env: Env) {
  const now = new Date();
  const prevMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const month = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, "0")}`;

  const existing = await env.DB.prepare("SELECT 1 FROM monthly_reports WHERE month = ?").bind(month).first();
  if (existing) return;

  const report = await computeMonthlyReport(env.DB, month);
  await env.DB.prepare(
    "INSERT OR IGNORE INTO monthly_reports (month, data, computed_at) VALUES (?, ?, ?)"
  ).bind(month, JSON.stringify(report), new Date().toISOString()).run();
}

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    if (event.cron === "0 0 1 * *") {
      ctx.waitUntil(finalizePreviousMonth(env));
    } else if (event.cron === "0 17 * * *") {
      // 00:00 giờ VN (14/12/2026): rà soát 1 lượt đơn tồn BH- / TR- với app Bảo hành (lib/raSoatDem.ts).
      ctx.waitUntil(raSoatDem(env, "cron").then(() => undefined).catch((e) => console.error("[raSoatDem]", e)));
    } else {
      ctx.waitUntil(flushPendingWebhooks(env));
      // Giao nhận tại kho (07/12/2026): đẩy lại liên kết hệ gốc đến hạn (chốt Q6) + đối chiếu Admin BH đã nhận thùng.
      ctx.waitUntil(dayLaiDenHan(env).catch((e) => console.error("[dayLai]", e)));
      ctx.waitUntil(doiChieuAdminBH(env).catch((e) => console.error("[doiChieuAdminBH]", e)));
      ctx.waitUntil(cronGs(env).catch((e) => console.error("[cronGs]", e))); // GS khu vực: đẩy lại + đối chiếu (15/12/2026)
      ctx.waitUntil(chayBuChiaSe(env).catch((e) => console.error("[chayBuChiaSe]", e))); // 18/12/2026: ảnh Drive cũ → ai có link đều xem (chạy tới hết rồi dừng)
      // 31/12/2026: phiếu SCVP ↔ lô app Sửa chữa tại kho, mỗi 15 phút (lib/sctk.ts).
      if (new Date(event.scheduledTime).getUTCMinutes() % 15 < 5) ctx.waitUntil(dongBoSctk(env).then(() => undefined).catch((e) => console.error("[sctk]", e)));
      // Thiếu hàng (Đợt 3, 14/12/2026): kéo đối chiếu với app Đặt LK mỗi 30 phút (phút 0–4 và 30–34 của lượt */5).
      if (new Date(event.scheduledTime).getUTCMinutes() % 30 < 5) {
        ctx.waitUntil(keoDoiChieu(env, "cron").then(() => undefined).catch((e) => console.error("[keoThieuHang]", e)));
        // 16/12/2026: vi phạm SLA còn mở của app Đặt LK → nhánh menu "Tồn quá hạn" (lib/quaHanGoc.ts).
        ctx.waitUntil(keoQuaHanGoc(env).then(() => undefined).catch((e) => console.error("[keoQuaHanGoc]", e)));
      }
    }
  },
};
