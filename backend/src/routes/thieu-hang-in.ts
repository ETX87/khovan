import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, ExternalSystemRow } from "../types";
import { requireExternalSystemApiKey } from "../lib/auth-middleware";
import { chuanMien } from "../lib/mien";

// NHẬN ĐẨY THIẾU HÀNG từ app Đặt LK (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md K2a — làm sớm trong Đợt 2).
// POST /api/v1/thieu-hang { items: [...] } — app Đặt LK gửi mỗi khi TLK / THB được tạo hoặc đổi trạng thái (đọc trạng thái hiện tại rồi gửi).
// UPSERT theo (loai, ma); chỉ ghi khi doc_luc mới hơn hoặc bằng bản đang có (bản tin đến muộn / lộn thứ tự không ghi đè).
// Chỉ hệ "linh_kien_app" được gọi. Thông báo đẩy "thiếu hàng mới" + màn Thiếu hàng: Đợt 3.
const thieuHangIn = new Hono<AppEnv & { Variables: { externalSystem: ExternalSystemRow } }>();

const itemSchema = z.object({
  loai: z.enum(["TLK", "THB", "NTH"]),
  ma: z.string().min(1).max(60),
  ma_lk: z.string().max(60).nullish(),
  ten_lk: z.string().max(300).nullish(),
  so_luong: z.number().int().nullish(),
  ktv_email: z.string().max(200).nullish(),
  ktv_ten: z.string().max(200).nullish(),
  khu_vuc_ma: z.string().max(40).nullish(),
  mien: z.string().max(20).nullish(),
  ma_su_co: z.string().max(200).nullish(),
  ma_don_goc: z.string().max(60).nullish(),
  trang_thai: z.string().min(1).max(60),
  dang_mo: z.boolean(),
  ngay_du_kien: z.string().max(30).nullish(),
  ma_eo: z.string().max(80).nullish(),
  eo_ve_du: z.string().max(2000).nullish(),
  ly_do: z.string().max(1000).nullish(),
  ghi_chu: z.string().max(2000).nullish(),
  nguoi_xu_ly: z.string().max(200).nullish(),
  work_url: z.string().max(500).nullish(),
  ngay_tao_goc: z.string().max(30).nullish(),
  cap_nhat_goc: z.string().max(30).nullish(),
  doc_luc: z.string().min(10).max(40),
});
const bodySchema = z.object({ items: z.array(itemSchema).min(1).max(200) });

thieuHangIn.post("/", requireExternalSystemApiKey, async (c) => {
  const system = c.get("externalSystem");
  if (system.code !== "linh_kien_app") return c.json({ error: "Chỉ app Đặt LK được gửi thiếu hàng" }, 403);
  const parsed = bodySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Dữ liệu không hợp lệ", details: parsed.error.flatten() }, 422);
  const now = new Date().toISOString();
  const lenh = parsed.data.items.map((i) => {
    const mien = chuanMien(i.mien) ?? chuanMien(i.khu_vuc_ma);
    const url = i.work_url && /^https?:\/\//i.test(i.work_url) ? i.work_url : null;
    return c.env.DB.prepare(
      `INSERT INTO thieu_hang (loai, ma, ma_lk, ten_lk, so_luong, ktv_email, ktv_ten, khu_vuc_ma, mien, ma_su_co, ma_don_goc, trang_thai, dang_mo,
              ngay_du_kien, ma_eo, eo_ve_du, ly_do, ghi_chu, nguoi_xu_ly, work_url, ngay_tao_goc, cap_nhat_goc, doc_luc, nhan_luc, nguon)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, 'day')
       ON CONFLICT(loai, ma) DO UPDATE SET ma_lk = excluded.ma_lk, ten_lk = excluded.ten_lk, so_luong = excluded.so_luong,
              ktv_email = excluded.ktv_email, ktv_ten = excluded.ktv_ten, khu_vuc_ma = excluded.khu_vuc_ma, mien = excluded.mien,
              ma_su_co = excluded.ma_su_co, ma_don_goc = excluded.ma_don_goc, trang_thai = excluded.trang_thai, dang_mo = excluded.dang_mo,
              ngay_du_kien = excluded.ngay_du_kien, ma_eo = excluded.ma_eo, eo_ve_du = excluded.eo_ve_du, ly_do = excluded.ly_do,
              ghi_chu = excluded.ghi_chu, nguoi_xu_ly = excluded.nguoi_xu_ly, work_url = excluded.work_url, ngay_tao_goc = excluded.ngay_tao_goc,
              cap_nhat_goc = excluded.cap_nhat_goc, doc_luc = excluded.doc_luc, nhan_luc = excluded.nhan_luc, nguon = 'day'
        WHERE excluded.doc_luc >= thieu_hang.doc_luc`
    ).bind(i.loai, i.ma.trim().toUpperCase(), i.ma_lk ?? null, i.ten_lk ?? null, i.so_luong ?? null, i.ktv_email?.toLowerCase() ?? null, i.ktv_ten ?? null,
      i.khu_vuc_ma ?? null, mien, i.ma_su_co ?? null, i.ma_don_goc ?? null, i.trang_thai, i.dang_mo ? 1 : 0, i.ngay_du_kien ?? null, i.ma_eo ?? null,
      i.eo_ve_du ?? null, i.ly_do ?? null, i.ghi_chu ?? null, i.nguoi_xu_ly ?? null, url, i.ngay_tao_goc ?? null, i.cap_nhat_goc ?? null, i.doc_luc, now);
  });
  const kq = await c.env.DB.batch(lenh);
  const ghi = kq.filter((r) => (r.meta?.changes ?? 0) > 0).length;
  return c.json({ success: true, nhan: lenh.length, ghi, bo_qua_cu: lenh.length - ghi });
});

export default thieuHangIn;
