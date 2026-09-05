import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { lookupOrderAcrossSystems } from "../lib/lookup";

// Tra cứu ngược: nhân viên kho nhập/quét mã đơn hàng, hệ thống tự gọi sang các
// hệ thống ngoài đã khai báo lookup_url để lấy thông tin có sẵn, tự điền form.
const lookup = new Hono<AppEnv>();

lookup.use("*", requireAuth);

lookup.get("/order/:code", requirePermission("shipments:receive"), async (c) => {
  const code = c.req.param("code");
  const results = await lookupOrderAcrossSystems(c.env, code);
  return c.json({ results });
});

export default lookup;
