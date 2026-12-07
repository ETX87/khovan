import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, ExternalSystemRow } from "../types";
import { requireExternalSystemApiKey } from "../lib/auth-middleware";

// Nhận đồng bộ dữ liệu tham chiếu (không phải đơn hàng) đẩy chủ động từ các hệ
// thống ngoài — đường dẫn /api/partner/sync/* theo đúng convention đã dùng sẵn
// giữa linh-kien-app/dvbh/suachua (xem linh-kien-app/backend/src/lib/dvbhSyncClient.ts),
// để linh-kien-app chỉ cần thêm khovan làm 1 target mới trong khung sẵn có, không
// phải tạo cơ chế riêng.
const partnerSync = new Hono<AppEnv & { Variables: { externalSystem: ExternalSystemRow } }>();

// Payload dùng chung cột với target "dvbh"/"suachua" (ma_ktv, ten_hien_thi, sdt,
// ghi_chu, gmail, vai_tro_ktv, giam_sat_quan_ly, email_dang_nhap, khu_vuc_ma,
// ktv_cap1_phu_trach) — khovan chỉ cần ma_ktv/ten_hien_thi, còn lại bỏ qua (zod tự
// loại field lạ khi không .strict()).
const ktvSyncSchema = z.object({
  rows: z.array(
    z.object({
      ma_ktv: z.string().min(1),
      ten_hien_thi: z.string().min(1),
      // 07/12/2026: lưu thêm để ghép KTV với thùng app Bảo hành (lọc theo email người tạo thùng).
      email_dang_nhap: z.string().nullish(),
      gmail: z.string().nullish(),
      khu_vuc_ma: z.string().nullish(),
    })
  ),
});

partnerSync.post("/ktv", requireExternalSystemApiKey, async (c) => {
  const json = await c.req.json().catch(() => null);
  if (!json) return c.json({ error: "Body không phải JSON hợp lệ" }, 400);

  const parsed = ktvSyncSchema.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "Dữ liệu không hợp lệ", details: parsed.error.flatten() }, 422);
  }

  const now = new Date().toISOString();
  const stmts = parsed.data.rows.map((row) =>
    c.env.DB.prepare(
      `INSERT INTO senders (id, name, source, external_ref, email, gmail, khu_vuc, active, created_at, updated_at)
       VALUES (?, ?, 'ktv_sync', ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(external_ref) DO UPDATE SET name = excluded.name, email = excluded.email, gmail = excluded.gmail,
         khu_vuc = excluded.khu_vuc, active = 1, updated_at = excluded.updated_at`
    ).bind(nanoid(), row.ten_hien_thi, row.ma_ktv, row.email_dang_nhap?.trim().toLowerCase() || null, row.gmail?.trim().toLowerCase() || null, row.khu_vuc_ma ?? null, now, now)
  );
  if (stmts.length) await c.env.DB.batch(stmts);

  return c.json({ success: true, synced: parsed.data.rows.length });
});

export default partnerSync;
