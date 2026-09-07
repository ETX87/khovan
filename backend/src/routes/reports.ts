import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { computeMonthlyReport, isValidMonth } from "../lib/reports";

// Báo cáo theo tháng (cuốn chiếu) — xem lib/reports.ts để biết cơ chế chốt tháng.
const reports = new Hono<AppEnv>();

reports.use("*", requireAuth, requirePermission("reports:view"));

reports.get("/months", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT DISTINCT substr(info_received_at, 1, 7) AS month FROM shipments ORDER BY month DESC`
  ).all<{ month: string }>();
  return c.json({ months: results.map((r) => r.month) });
});

reports.get("/:month", async (c) => {
  const month = c.req.param("month");
  if (!isValidMonth(month)) return c.json({ error: "Tháng không hợp lệ, định dạng YYYY-MM" }, 400);

  const saved = await c.env.DB.prepare("SELECT data FROM monthly_reports WHERE month = ?")
    .bind(month)
    .first<{ data: string }>();
  if (saved) return c.json(JSON.parse(saved.data));

  const report = await computeMonthlyReport(c.env.DB, month);
  return c.json(report);
});

export default reports;
