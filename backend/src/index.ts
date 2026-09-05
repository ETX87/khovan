import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AppEnv, Env } from "./types";

import auth from "./routes/auth";
import users from "./routes/users";
import departments from "./routes/departments";
import externalSystems from "./routes/external-systems";
import partners from "./routes/partners";
import brands from "./routes/brands";
import shipments from "./routes/shipments";
import lookup from "./routes/lookup";
import inbound from "./routes/inbound";
import departmentApi from "./routes/department-api";
import drive from "./routes/drive";
import { flushPendingWebhooks } from "./lib/webhooks";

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
app.route("/api/shipments", shipments);
app.route("/api/lookup", lookup);
app.route("/api/settings/drive", drive);

// Public integration APIs (API key)
app.route("/api/v1/inbound", inbound);       // mục 3: hệ thống ngoài gửi đơn vào
app.route("/api/v1/department", departmentApi); // mục 2: phòng ban tự tra cứu (pull)

app.onError((err, c) => {
  console.error(err);
  const message = err instanceof Error ? err.message : "Lỗi không xác định";
  return c.json({ error: message }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(flushPendingWebhooks(env));
  },
};
