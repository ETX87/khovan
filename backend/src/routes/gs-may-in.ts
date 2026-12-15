import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, ExternalSystemRow } from "../types";
import { requireExternalSystemApiKey } from "../lib/auth-middleware";
import { taiFileDrive } from "../lib/google";
import { nhanKetQuaGs } from "../lib/gsKhuVuc";

// API cho app Đặt LK — phương án "GS khu vực xác nhận" (15/12/2026, lib/gsKhuVuc.ts). Chỉ hệ "linh_kien_app" (X-Api-Key) được gọi.
//   GET  /:id               → danh sách ảnh phiếu (GS xem ảnh mới nhất, kể cả ảnh Kho thêm sau)
//   GET  /:id/anh/:attId    → nội dung ảnh (khovan đọc hộ từ Drive)
//   POST /:id/ket-qua       → GS xác nhận / từ chối (app Đặt LK đẩy qua hàng đợi khovan_outbox, loại GSX)
const gsMayIn = new Hono<AppEnv & { Variables: { externalSystem: ExternalSystemRow } }>();
gsMayIn.use("*", requireExternalSystemApiKey);
gsMayIn.use("*", async (c, next) => {
  if (c.get("externalSystem").code !== "linh_kien_app") return c.json({ error: "Chỉ app Đặt LK được gọi" }, 403);
  await next();
});

async function laPhieuGs(c: { env: AppEnv["Bindings"] }, id: string) {
  return c.env.DB.prepare("SELECT id, order_code FROM shipments WHERE id = ? AND source_type = 'giao_nhan'").bind(id).first<{ id: string; order_code: string }>();
}

gsMayIn.get("/:id", async (c) => {
  const s = await laPhieuGs(c, c.req.param("id"));
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  const { results } = await c.env.DB.prepare("SELECT id, file_name FROM attachments WHERE shipment_id = ? ORDER BY created_at").bind(s.id).all<{ id: string; file_name: string | null }>();
  return c.json({ id: s.id, ma_phieu: s.order_code, anh: results });
});

gsMayIn.get("/:id/anh/:attId", async (c) => {
  const at = await c.env.DB.prepare("SELECT drive_file_id, mime_type FROM attachments WHERE id = ? AND shipment_id = ?")
    .bind(c.req.param("attId"), c.req.param("id")).first<{ drive_file_id: string | null; mime_type: string | null }>();
  if (!at?.drive_file_id) return c.json({ error: "Không tìm thấy ảnh" }, 404);
  try {
    const r = await taiFileDrive(c.env, at.drive_file_id);
    if (!r.ok || !r.body) return c.json({ error: `Drive trả lỗi ${r.status}` }, 502);
    return new Response(r.body, { headers: { "Content-Type": at.mime_type || r.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  } catch (e) { return c.json({ error: (e as Error).message }, 502); }
});

const ketQuaSchema = z.object({
  ket_qua: z.enum(["xac_nhan", "tu_choi"]),
  nguoi_email: z.string().max(200).nullish(),
  nguoi_ten: z.string().max(200).nullish(),
  ly_do: z.string().max(1000).nullish(),
  luc: z.string().max(40).nullish(),
});
gsMayIn.post("/:id/ket-qua", async (c) => {
  const s = await laPhieuGs(c, c.req.param("id"));
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  const p = ketQuaSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "Dữ liệu không hợp lệ", details: p.error.flatten() }, 422);
  if (p.data.ket_qua === "tu_choi" && !p.data.ly_do?.trim()) return c.json({ error: "Từ chối thiếu lý do" }, 422);
  const ghi = await nhanKetQuaGs(c.env, s.id, p.data);
  return c.json({ success: true, da_ghi: ghi });
});

export default gsMayIn;
