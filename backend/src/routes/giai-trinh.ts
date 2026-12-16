import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { requireAuth } from "../lib/auth-middleware";
import { aiCuaToi, dsViec, giaiTrinh1, LOAI_LOI, lyDo, TEN_HE, type He } from "../lib/giaiTrinh";
import { ensureDriveFolder, uploadFileToDrive } from "../lib/google";
import { lanKeoBh, lanKeoQuaHan } from "../lib/quaHanGoc";

// GIẢI TRÌNH TỒN / QUÁ SLA (16/12/2026) — xem lib/giaiTrinh.ts. Ai cũng xem được danh sách trong phạm vi miền;
// chỉ giải trình được việc thuộc vai trò mình (Kho / Kế toán / SCVP; Quản trị viên mọi việc trừ GS).
const giaiTrinh = new Hono<AppEnv>();
giaiTrinh.use("*", requireAuth);

// GET / — việc giải trình còn mở (Chờ / Đã giải trình / Tồn CEO) + số đếm + lượt kéo gần nhất của 2 hệ gốc.
giaiTrinh.get("/", async (c) => {
  const u = c.get("user");
  // ?ma=…&shipment_id=… — việc của 1 phiếu / 1 mã (màn chi tiết)
  const ma = c.req.query("ma"), sid = c.req.query("shipment_id");
  const ds = await dsViec(c.env, u, ma || sid ? { ma: ma ? ma.split(",") : undefined, shipmentId: sid || undefined } : {});
  const [lk, bh] = await Promise.all([lanKeoQuaHan(c.env), lanKeoBh(c.env)]);
  return c.json({
    viec: ds, vai_tro: aiCuaToi(u),
    dem: { cho_toi: ds.filter((v) => v.trang_thai === "cho" && v.duoc_gt).length, cho: ds.filter((v) => v.trang_thai === "cho").length,
      ton_ceo: ds.filter((v) => v.trang_thai === "ton_ceo").length, da: ds.filter((v) => v.trang_thai === "da").length },
    keo: { linhkien: lk ? { luc: lk.luc, loi: lk.loi } : null, suachua: bh ? { luc: bh.luc, loi: bh.loi } : null },
  });
});

// GET /lich-su?tu= — mọi giải trình đã nhập trên khovan (mặc định 90 ngày), kể cả lần hệ gốc từ chối.
giaiTrinh.get("/lich-su", async (c) => {
  const tu = c.req.query("tu") || new Date(Date.now() - 90 * 86400_000).toISOString();
  const { results } = await c.env.DB.prepare("SELECT * FROM giai_trinh_kv WHERE luc >= ? ORDER BY luc DESC LIMIT 5000").bind(tu).all();
  return c.json({ items: results });
});

// GET /ly-do?he= — danh mục lý do + "lỗi thuộc về" đúng hệ (app Đặt LK hỏi trực tiếp; app Bảo hành lấy từ lượt kéo).
giaiTrinh.get("/ly-do", async (c) => {
  const he = c.req.query("he") as He;
  if (!(he in TEN_HE)) return c.json({ error: "Hệ không hợp lệ" }, 400);
  return c.json(await lyDo(c.env, he));
});

const schema = z.object({
  keys: z.array(z.string()).min(1).max(100),
  ly_do: z.string().trim().min(1, "Chọn lý do").max(200),
  loai_loi: z.string(),
  noi_dung: z.string().trim().min(5, "Nội dung giải trình tối thiểu 5 ký tự").max(2000),
  bang_chung_chu: z.string().trim().max(2000).optional(),
  bang_chung_anh: z.array(z.string().url()).max(5).optional(),
});

// POST / — giải trình 1 hoặc nhiều việc CÙNG HỆ (cùng lý do / nội dung). Trả kết quả từng việc.
giaiTrinh.post("/", async (c) => {
  const u = c.get("user");
  const p = schema.safeParse(await c.req.json().catch(() => ({})));
  if (!p.success) return c.json({ error: p.error.issues[0]?.message ?? "Dữ liệu không hợp lệ" }, 422);
  const b = p.data;
  const ds = await dsViec(c.env, u);
  const chon = b.keys.map((k) => ds.find((v) => v.key === k)).filter((v): v is NonNullable<typeof v> => !!v);
  if (!chon.length) return c.json({ error: "Không tìm thấy việc cần giải trình (có thể đã rời bước)" }, 404);
  const he = chon[0].he;
  if (chon.some((v) => v.he !== he)) return c.json({ error: "Chỉ giải trình hàng loạt các việc cùng 1 hệ" }, 422);
  if (!LOAI_LOI[he].some(([k]) => k === b.loai_loi)) return c.json({ error: "Chọn lỗi thuộc về ai" }, 422);
  if (he === "suachua" && b.loai_loi !== "ban_than" && !b.bang_chung_chu && !b.bang_chung_anh?.length) {
    return c.json({ error: "App Bảo hành bắt buộc bằng chứng (chữ hoặc ảnh) khi không phải “Lỗi của tôi”" }, 422);
  }
  const kq: { key: string; ma: string; ok: boolean; loi?: string }[] = [];
  for (const v of chon) {
    const r = await giaiTrinh1(c.env, u, v, b);
    kq.push({ key: v.key, ma: v.ma, ok: r.ok, loi: r.ok ? undefined : r.loi });
  }
  const loi = kq.filter((x) => !x.ok);
  return c.json({ success: loi.length === 0, ket_qua: kq, error: loi.length ? `${loi.length} / ${kq.length} chưa ghi được: ${loi[0].ma} — ${loi[0].loi}` : undefined }, loi.length === kq.length ? 409 : 200);
});

// POST /anh — 1 ảnh bằng chứng → Google Drive (thư mục "Giải trình"); trả link để gửi kèm giải trình.
giaiTrinh.post("/anh", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "Thiếu file ảnh" }, 400);
  if (!file.type.startsWith("image/")) return c.json({ error: "Chỉ chấp nhận file ảnh" }, 400);
  if (file.size > 10 * 1024 * 1024) return c.json({ error: "Ảnh tối đa 10 MB" }, 400);
  const root = await c.env.DB.prepare("SELECT root_folder_id FROM google_drive_auth WHERE id = 'default'").first<{ root_folder_id: string | null }>();
  try {
    const folder = await ensureDriveFolder(c.env, "Giải trình", root?.root_folder_id ?? undefined);
    const up = await uploadFileToDrive(c.env, { fileName: `${Date.now()}_${c.get("user").email.split("@")[0]}_${file.name}`, mimeType: file.type, data: await file.arrayBuffer(), folderId: folder });
    return c.json({ url: up.webViewLink });
  } catch (e) {
    return c.json({ error: `Không tải được ảnh lên Google Drive: ${(e as Error).message}` }, 502);
  }
});

export default giaiTrinh;
