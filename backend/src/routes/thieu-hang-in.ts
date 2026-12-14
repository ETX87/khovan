import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, ExternalSystemRow } from "../types";
import { requireExternalSystemApiKey } from "../lib/auth-middleware";
import { luuBanTin, baoPhieuMoi, type BanTin } from "../lib/thieuHang";

// NHẬN ĐẨY THIẾU HÀNG từ app Đặt LK (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md K2a — làm sớm trong Đợt 2).
// POST /api/v1/thieu-hang { items: [...] } — app Đặt LK gửi mỗi khi TLK / THB được tạo hoặc đổi trạng thái (đọc trạng thái hiện tại rồi gửi).
// UPSERT theo (loai, ma); chỉ ghi khi doc_luc mới hơn hoặc bằng bản đang có (bản tin đến muộn / lộn thứ tự không ghi đè).
// Chỉ hệ "linh_kien_app" được gọi. Lưu chung lib/thieuHang.ts luuBanTin (cùng đường kéo đối chiếu). Phiếu mới chờ Kho → thông báo đẩy (Đợt 3).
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
  const items = parsed.data.items as BanTin[];
  const { ghi, moi } = await luuBanTin(c.env, items, "day");
  // Phiếu mới chờ Kho → thông báo đẩy Kho cùng miền (Đợt 3), chạy nền.
  if (moi.length) c.executionCtx.waitUntil(baoPhieuMoi(c.env, moi).catch((e) => console.error("[thongBao]", e)));
  return c.json({ success: true, nhan: items.length, ghi, bo_qua_cu: items.length - ghi });
});

export default thieuHangIn;
