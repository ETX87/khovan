import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, LienKetRow, ShipmentRow } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { dsThungDangGui, dsTraChoKho, lyDoChamLinhKien, traMaYeuCau } from "../lib/heGoc";
import { dayLienKet, sinhMaPhieu, MOC_DUNG_THAT } from "../lib/giaoNhan";
import { taiFileDrive } from "../lib/google";
import { DEPT_GS, dayYeuCauGs, dsKhuVucGs, huyYeuCauGs } from "../lib/gsKhuVuc";
import { chayNen, baoChoXacNhan, baoNguoiNhanPhieu } from "../lib/thongBao";
import { dsViec, loiChan, viecChan } from "../lib/giaiTrinh";
import { SQL_GS_QUA_HAN } from "../lib/quaHanGoc";
import { ketQuaSctk, THAY_SAU_PHUT } from "../lib/sctk";

// "Giao nhận hàng tại kho — 1 lần thao tác" (07/12/2026, KE_HOACH_GD0_GD1.md GĐ1; thay AppSheet "hàng về kho", chốt Q2 dừng ngay).
// Kho quét / chọn người gửi → khovan tra 2 hệ gốc → Kho bấm "Nhận hàng" 1 lần → khovan đẩy đúng nơi:
//   admin_bh         → app Bảo hành tiếp nhận thùng BH- (email Kho thật → KPI đúng người)
//   tra_hang         → app Đặt LK "Kho xác nhận" dòng TRA- (SL thực nhận) → QC
//   ke_toan_nhap_kho → Kế toán xác nhận trên khovan (mã PNK / 3TDO)      (chốt Q7)
//   scvp             → KTV SCVP xác nhận trên khovan                     (chốt Q7)
//   tieu_huy         → chỉ ghi nhận, bắt buộc ảnh + lý do, không duyệt   (chốt Q7)
//   gs_khu_vuc       → GS khu vực xác nhận trên app Đặt LK, SLA 8h làm việc (15/12/2026, lib/gsKhuVuc.ts)
// Ngày khovan bắt đầu dùng thật cho Giao nhận (07/12/2026 00:00 giờ VN) — phiếu AppSheet từ mốc này tính vào số việc (Tổng quan, menu).
export { MOC_DUNG_THAT }; // 16/12/2026: chuyển sang lib/giaoNhan.ts (lib/giaiTrinh.ts dùng chung)
const giaoNhan = new Hono<AppEnv>();
giaoNhan.use("*", requireAuth);

const PHUONG_AN = ["admin_bh", "tra_hang", "ke_toan_nhap_kho", "scvp", "tieu_huy", "gs_khu_vuc"] as const;
const DEPT_THEO_PA: Record<string, string | undefined> = {
  admin_bh: "dept_admin_bh",
  ke_toan_nhap_kho: "dept_ke_toan",
  scvp: "dept_scvp",
  gs_khu_vuc: DEPT_GS,
};

// 15/12/2026: GS khu vực được giao (phương án gs_khu_vuc) — mặc định GS chính khu vực của KTV, không có thì Kho chọn.
const gsSchema = z.object({
  khu_vuc_ma: z.string().max(50).nullish(),
  khu_vuc_ten: z.string().max(200).nullish(),
  email_gs: z.string().max(200).nullish(),
  gs_ten: z.string().max(200).nullish(),
}).refine((g) => !!(g.khu_vuc_ma?.trim() || g.email_gs?.trim()), { message: "Chọn khu vực / GS" });

// GET /gs-khu-vuc — danh sách khu vực + GS chính từ app Đặt LK (Kho chọn khi KTV chưa có khu vực / người gửi không phải KTV).
giaoNhan.get("/gs-khu-vuc", requirePermission("giao_nhan:nhan"), async (c) => {
  const kq = await dsKhuVucGs(c.env);
  return c.json({ khu_vuc: kq.ok ? kq.data.khu_vuc : [], loi: kq.ok ? null : kq.thongBao });
});

// ---- Tra cứu ----

// GET /tra-cuu?q= — quét / gõ mã: tìm song song thùng BH đang gửi (app Bảo hành), dòng TRA chờ Kho (app Đặt LK), phiếu khovan đã có (báo trùng).
giaoNhan.get("/tra-cuu", requirePermission("giao_nhan:nhan"), async (c) => {
  const q = (c.req.query("q") || "").trim();
  if (q.length < 2) return c.json({ error: "Nhập ít nhất 2 ký tự" }, 400);
  const user = c.get("user");
  const [bh, tra, trung] = await Promise.all([
    dsThungDangGui(c.env, { q, mien: user.mien }),
    dsTraChoKho(c.env, { q }),
    c.env.DB.prepare(
      `SELECT s.id, s.order_code, s.created_at, s.sender_name, lk.ma_goc FROM phieu_lien_ket lk JOIN shipments s ON s.id = lk.shipment_id
        WHERE lk.ma_goc = ? AND lk.trang_thai_day IN ('da_day', 'cho_day', 'bo_qua')
       UNION SELECT s.id, s.order_code, s.created_at, s.sender_name, s.tracking_code FROM shipments s
        WHERE s.source_type IN ('giao_nhan', 'appsheet') AND s.tracking_code = ? LIMIT 5`
    ).bind(q, q).all(),
  ]);
  return c.json({
    thung: bh.ok ? bh.data.thung : [],
    tra_hang: tra.ok ? tra.data.tra_hang : [],
    trung: trung.results,
    loi: { suachua: bh.ok ? null : bh.thongBao, linhkien: tra.ok ? null : tra.thongBao },
  });
});

// GET /viec-cua-ktv?ktv=<mã KTV> — mọi thùng BH đang gửi + dòng TRA chờ Kho của 1 KTV để Kho tick chọn (chốt Q5).
giaoNhan.get("/viec-cua-ktv", requirePermission("giao_nhan:nhan"), async (c) => {
  const ktv = (c.req.query("ktv") || "").trim();
  if (!ktv) return c.json({ error: "Thiếu mã KTV" }, 400);
  // 17/12/2026: kem_huy=1 → thêm thùng app Bảo hành tự huỷ vì không có hàng về kho trong 2 tháng (nút "Hiện thêm…" ở màn Nhận hàng)
  const [bh, tra] = await Promise.all([dsThungDangGui(c.env, { ktv, kemHuy: c.req.query("kem_huy") === "1" }), dsTraChoKho(c.env, { ktv })]);
  return c.json({
    thung: bh.ok ? bh.data.thung : [],
    tra_hang: tra.ok ? tra.data.tra_hang : [],
    loi: { suachua: bh.ok ? null : bh.thongBao, linhkien: tra.ok ? null : tra.thongBao },
  });
});

giaoNhan.get("/ly-do-cham-lk", requirePermission("giao_nhan:nhan"), async (c) => {
  const kq = await lyDoChamLinhKien(c.env);
  return c.json({ ly_do: kq.ok ? kq.data.ly_do : [], loi: kq.ok ? null : kq.thongBao });
});

// GET /ly-do-tieu-huy — 15/12/2026 (chủ hệ thống: "lý do tiêu hủy cho phép chọn trong danh sách gần đây thay vì mỗi lần lại phải nhập lại"):
// 30 lý do khác nhau dùng gần nhất (180 ngày, mọi tài khoản, gộp không phân biệt hoa thường / khoảng trắng), bỏ nhãn chuyển dữ liệu "Chuyển từ AppSheet".
giaoNhan.get("/ly-do-tieu-huy", requirePermission("giao_nhan:nhan"), async (c) => {
  const tu = new Date(Date.now() - 180 * 86400_000).toISOString();
  // Gộp trùng ở JS: lower() của SQLite chỉ đổi chữ ASCII ("NẶNG" ≠ "nặng").
  const { results } = await c.env.DB.prepare(
    `SELECT trim(ly_do_tieu_huy) AS ly_do, COUNT(*) AS n, MAX(created_at) AS gan_nhat
       FROM shipments WHERE trim(coalesce(ly_do_tieu_huy, '')) <> '' AND created_at >= ?
      GROUP BY trim(ly_do_tieu_huy) ORDER BY gan_nhat DESC LIMIT 500`
  ).bind(tu).all<{ ly_do: string; n: number; gan_nhat: string }>();
  const khoa = (x: string) => x.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  const gop = new Map<string, { ly_do: string; n: number; gan_nhat: string }>();
  for (const r of results) {
    const k = khoa(r.ly_do);
    if (k === khoa("Chuyển từ AppSheet")) continue;
    const cu = gop.get(k);
    if (cu) cu.n += r.n; else gop.set(k, { ly_do: r.ly_do.replace(/\s+/g, " "), n: r.n, gan_nhat: r.gan_nhat });
  }
  return c.json({ ly_do: [...gop.values()].slice(0, 30) });
});

// GET /tra-ma-yc?id= — 15/12/2026: tra mã yêu cầu (case SC… / mã Lada) qua app Bảo hành, cho thẻ "Mã yêu cầu" ở Nhận hàng / Sửa phiếu.
giaoNhan.get("/tra-ma-yc", requirePermission("giao_nhan:nhan"), async (c) => {
  const id = (c.req.query("id") || "").trim().toUpperCase();
  if (id.length < 3) return c.json({ error: "Mã quá ngắn" }, 400);
  const r = await traMaYeuCau(c.env, id);
  if (!r.ok) return c.json({ ma: id, loai: "case", found: false, loi: r.thongBao, preview: null });
  return c.json(r.data);
});

// ---- Tạo phiếu ----

// 15/12/2026: mã yêu cầu (tuỳ chọn, nhiều mã — chủ hệ thống chọn "Tuỳ chọn, nhiều mã"). Lưu shipments.inquiry_code = "SC1, D123" (cùng cột "Mã truy vấn"
// của AppSheet) + raw_payload.ma_yeu_cau = kết quả tra lúc nhập (thông tin khách / sản phẩm để xem lại; mã không tìm thấy vẫn lưu).
const maYcSchema = z.array(z.object({
  ma: z.string().min(3).max(40),
  loai: z.enum(["case", "lada"]).optional(),
  found: z.boolean().optional(),
  preview: z.record(z.any()).nullable().optional(),
})).max(20);
const chuoiMaYc = (ds: z.infer<typeof maYcSchema>) => [...new Set(ds.map((x) => x.ma.trim().toUpperCase()).filter(Boolean))].join(", ") || null;

const lienKetSchema = z.discriminatedUnion("he", [
  z.object({
    he: z.literal("suachua"),
    ma_goc: z.string().min(3).max(40),
    mo_ta: z.string().max(300).optional(),
    ly_do_cham: z.string().max(500).optional(),
    su_co: z.object({ ly_do: z.string().min(1).max(300), ghi_chu: z.string().max(500).optional() }).optional(),
  }),
  z.object({
    he: z.literal("linhkien"),
    ma_goc: z.string().min(3).max(40),
    mo_ta: z.string().max(300).optional(),
    sl_thuc_nhan: z.number().int().min(1).max(10000).optional(),
    ly_do_cham_id: z.number().int().optional(),
  }),
]);

const taoSchema = z.object({
  loai_doi_tuong: z.enum(["ktv", "doi_tac", "khach_le"]),
  sender_name: z.string().min(1).max(200),
  sender_ma: z.string().max(100).optional(),
  sender_email: z.string().max(200).optional(),
  partner_id: z.string().optional(),
  goods_type: z.enum(["may", "linh_kien"]),
  item_condition: z.enum(["cu", "moi", "xac"]),
  brand_id: z.string().min(1),
  so_thung: z.number().int().min(1).max(500),
  phuong_an: z.enum(PHUONG_AN),
  theo_doi_xac: z.boolean().optional(),
  carrier_name: z.string().max(100).optional(),
  tracking_code: z.string().max(100).optional(),
  shipping_cost: z.number().min(0).optional(),
  po_eo_code: z.string().max(100).optional(),
  note: z.string().max(2000).optional(),
  mien: z.enum(["MB", "MN"]).optional(),
  ly_do_tieu_huy: z.string().max(1000).optional(),
  thieu_ma_thung: z.boolean().optional(),
  lien_ket: z.array(lienKetSchema).max(50).default([]),
  ma_yeu_cau: maYcSchema.optional(),
  gs: gsSchema.optional(),
  /** 17/12/2026: người gửi "Chưa xác định" (migration 0012) */
  chua_xac_dinh: z.boolean().optional(),
});

/** 17/12/2026: tên hiển thị khi chưa rõ người gửi */
export const TEN_CHUA_XD = "Chưa xác định";

async function kiemTrung(db: D1Database, maGoc: string[], boQuaShipment?: string) {
  if (!maGoc.length) return null;
  return db.prepare(
    `SELECT lk.ma_goc, s.order_code FROM phieu_lien_ket lk JOIN shipments s ON s.id = lk.shipment_id
      WHERE lk.ma_goc IN (SELECT value FROM json_each(?)) AND lk.trang_thai_day IN ('da_day', 'cho_day') ${boQuaShipment ? "AND s.id != ?" : ""} LIMIT 1`
  ).bind(...(boQuaShipment ? [JSON.stringify(maGoc), boQuaShipment] : [JSON.stringify(maGoc)])).first<{ ma_goc: string; order_code: string }>();
}

async function themLienKet(db: D1Database, shipmentId: string, ds: z.infer<typeof lienKetSchema>[]): Promise<LienKetRow[]> {
  const now = new Date().toISOString();
  const rows: LienKetRow[] = ds.map((l) => ({
    id: nanoid(),
    shipment_id: shipmentId,
    he: l.he,
    ma_goc: l.ma_goc.trim().toUpperCase(),
    mo_ta: l.mo_ta ?? null,
    sl_thuc_nhan: l.he === "linhkien" ? l.sl_thuc_nhan ?? null : null,
    ly_do_cham: l.he === "suachua" ? l.ly_do_cham?.trim() || null : l.ly_do_cham_id != null ? String(l.ly_do_cham_id) : null,
    su_co: l.he === "suachua" && l.su_co ? JSON.stringify(l.su_co) : null,
    trang_thai_day: "cho_day",
    lan_thu: 0,
    loi_cuoi: null,
    ma_loi: null,
    lan_thu_sau: null,
    da_day_luc: null,
    created_at: now,
    updated_at: now,
  }));
  if (rows.length) {
    await db.batch(rows.map((r) => db.prepare(
      `INSERT INTO phieu_lien_ket (id, shipment_id, he, ma_goc, mo_ta, sl_thuc_nhan, ly_do_cham, su_co, trang_thai_day, lan_thu, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'cho_day', 0, ?, ?)`
    ).bind(r.id, r.shipment_id, r.he, r.ma_goc, r.mo_ta, r.sl_thuc_nhan, r.ly_do_cham, r.su_co, now, now)));
  }
  return rows;
}

// POST / — Kho bấm "Nhận hàng" (1 lần): tạo phiếu + liên kết, đẩy ngay sang hệ gốc, trả kết quả từng liên kết.
giaoNhan.post("/", requirePermission("giao_nhan:nhan"), async (c) => {
  const user = c.get("user");
  const parsed = taoSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Dữ liệu chưa hợp lệ", details: parsed.error.flatten() }, 422);
  const b = parsed.data;

  const coBH = b.lien_ket.some((l) => l.he === "suachua");
  const coTra = b.lien_ket.some((l) => l.he === "linhkien");
  if (b.phuong_an === "admin_bh" && !coBH && !b.thieu_ma_thung && !b.chua_xac_dinh) {
    return c.json({ error: "Hàng bảo hành: chọn thùng của KTV, hoặc tích \"Chưa có mã thùng\" để tạo phiếu thủ công" }, 422);
  }
  if (b.phuong_an === "tra_hang" && !coTra) return c.json({ error: "Hàng trả: chọn ít nhất 1 thùng TRA-" }, 422);
  if (b.phuong_an !== "admin_bh" && coBH) return c.json({ error: "Thùng BH- chỉ dùng với phương án Giao Admin BH" }, 422);
  if (b.phuong_an !== "tra_hang" && coTra) return c.json({ error: "Thùng TRA- chỉ dùng với phương án Trả hàng" }, 422);
  if (b.phuong_an === "tieu_huy" && !b.ly_do_tieu_huy?.trim()) return c.json({ error: "Tiêu huỷ: bắt buộc nhập lý do" }, 422);
  if (b.phuong_an === "gs_khu_vuc" && !b.gs) return c.json({ error: "GS khu vực xác nhận: chọn khu vực / GS" }, 422);
  // 17/12/2026 — người gửi "Chưa xác định": không dùng với GS khu vực (cần KTV / khu vực để giao đúng GS — chốt "Không cho chọn"),
  // không đi kèm thùng BH- / TRA- (đã chọn thùng thì KTV đã rõ). Giao Admin BH → thành phiếu "chưa có mã thùng", gắn mã sau sẽ tự lấy KTV của thùng.
  const chuaXd = !!b.chua_xac_dinh;
  if (chuaXd && b.phuong_an === "gs_khu_vuc") return c.json({ error: "GS khu vực xác nhận cần biết KTV gửi — chọn KTV (không dùng \"Chưa xác định\")" }, 422);
  if (chuaXd && b.lien_ket.length) return c.json({ error: "Đã chọn thùng BH- / TRA- thì KTV đã rõ — bỏ \"Chưa xác định\"" }, 422);
  if (chuaXd) { b.loai_doi_tuong = "ktv"; b.sender_name = TEN_CHUA_XD; b.sender_ma = undefined; b.sender_email = undefined; b.partner_id = undefined; }

  const trung = await kiemTrung(c.env.DB, b.lien_ket.map((l) => l.ma_goc.trim().toUpperCase()));
  if (trung) return c.json({ error: `Mã ${trung.ma_goc} đã được nhận ở phiếu ${trung.order_code}` }, 409);

  const id = nanoid();
  const now = new Date().toISOString();
  const maPhieu = await sinhMaPhieu(c.env.DB);
  const thieuMa = b.phuong_an === "admin_bh" && !coBH ? 1 : 0;
  await c.env.DB.prepare(
    `INSERT INTO shipments (
       id, order_code, source_type, sender_name, sender_ma, sender_email, partner_id, brand_id, goods_type, item_condition,
       loai_doi_tuong, so_thung, phuong_an, theo_doi_xac, mien, thieu_ma_thung, ly_do_tieu_huy,
       carrier_name, tracking_code, shipping_cost, po_eo_code, note,
       info_received_at, goods_received_at, goods_received_by, box_status, created_at, updated_at, inquiry_code, raw_payload,
       gs_khu_vuc_ma, gs_khu_vuc_ten, gs_email, gs_ten, gs_day, nguoi_gui_chua_xd
     ) VALUES (?, ?, 'giao_nhan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, maPhieu, b.sender_name.trim(), b.sender_ma ?? null, b.sender_email?.toLowerCase() ?? null, b.partner_id ?? null, b.brand_id,
    b.goods_type, b.item_condition, b.loai_doi_tuong, b.so_thung, b.phuong_an, b.theo_doi_xac ? 1 : 0, b.mien ?? user.mien ?? null,
    thieuMa, b.ly_do_tieu_huy?.trim() || null, b.carrier_name ?? null, b.tracking_code?.trim() || null, b.shipping_cost ?? null,
    b.po_eo_code?.trim() || null, b.note?.trim() || null, now, now, user.id, now, now,
    chuoiMaYc(b.ma_yeu_cau ?? []), b.ma_yeu_cau?.length ? JSON.stringify({ ma_yeu_cau: b.ma_yeu_cau }) : null,
    ...(b.phuong_an === "gs_khu_vuc" && b.gs
      ? [b.gs.khu_vuc_ma?.trim() || null, b.gs.khu_vuc_ten?.trim() || null, b.gs.email_gs?.trim().toLowerCase() || null, b.gs.gs_ten?.trim() || null, 0]
      : [null, null, null, null, null]),
    chuaXd ? 1 : 0
  ).run();

  const dept = DEPT_THEO_PA[b.phuong_an];
  if (dept) {
    await c.env.DB.prepare(
      `INSERT INTO handover_tickets (id, shipment_id, department_id, delivery_method, response_status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'khac', 'pending', ?, ?, ?)`
    ).bind(nanoid(), id, dept, user.id, now, now).run();
    chayNen(c.executionCtx, baoChoXacNhan(c.env, { id, order_code: maPhieu, mien: b.mien ?? user.mien ?? null, dept, sender_name: b.sender_name.trim() }));
  }
  // GS khu vực: đẩy ngay sang app Đặt LK (lỗi → cron 5 phút đẩy lại). Chạy nền — ảnh còn đang tải lên sau, GS xem ảnh mới nhất qua khovan.
  if (b.phuong_an === "gs_khu_vuc") chayNen(c.executionCtx, dayYeuCauGs(c.env, id).then(() => undefined));
  await c.env.DB.prepare(
    "INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'received', ?, ?, ?)"
  ).bind(nanoid(), id, user.id, JSON.stringify({ note: "Kho nhận hàng (Giao nhận tại kho)", phuong_an: b.phuong_an, so_lien_ket: b.lien_ket.length }), now).run();

  const lks = await themLienKet(c.env.DB, id, b.lien_ket);
  const actor = { email: user.email, ten: user.name ?? user.email };
  const ketQua: LienKetRow[] = [];
  for (const lk of lks) ketQua.push(await dayLienKet(c.env, lk, actor, user.id));

  return c.json({ success: true, id, order_code: maPhieu, lien_ket: ketQua }, 201);
});

// POST /:id/lien-ket/:lkId/day-lai — Kho bổ sung (lý do chậm / SL / sự cố) rồi đẩy lại 1 liên kết lỗi / chưa đẩy được.
const dayLaiSchema = z.object({
  ly_do_cham: z.string().max(500).optional(),
  ly_do_cham_id: z.number().int().optional(),
  sl_thuc_nhan: z.number().int().min(1).max(10000).optional(),
});
giaoNhan.post("/:id/lien-ket/:lkId/day-lai", requirePermission("giao_nhan:nhan"), async (c) => {
  const user = c.get("user");
  const b = dayLaiSchema.parse(await c.req.json().catch(() => ({})));
  const lk = await c.env.DB.prepare("SELECT * FROM phieu_lien_ket WHERE id = ? AND shipment_id = ?").bind(c.req.param("lkId"), c.req.param("id")).first<LienKetRow>();
  if (!lk) return c.json({ error: "Không tìm thấy liên kết" }, 404);
  if (lk.trang_thai_day === "da_day" || lk.trang_thai_day === "bo_qua") return c.json({ error: "Liên kết này đã xong" }, 409);
  const lyDo = lk.he === "suachua" ? b.ly_do_cham?.trim() || lk.ly_do_cham : b.ly_do_cham_id != null ? String(b.ly_do_cham_id) : lk.ly_do_cham;
  const sl = lk.he === "linhkien" ? b.sl_thuc_nhan ?? lk.sl_thuc_nhan : null;
  await c.env.DB.prepare("UPDATE phieu_lien_ket SET ly_do_cham = ?, sl_thuc_nhan = ?, updated_at = ? WHERE id = ?")
    .bind(lyDo ?? null, sl ?? null, new Date().toISOString(), lk.id).run();
  const kq = await dayLienKet(c.env, { ...lk, ly_do_cham: lyDo ?? null, sl_thuc_nhan: sl ?? null }, { email: user.email, ten: user.name ?? user.email }, user.id);
  return c.json({ success: true, lien_ket: kq });
});

// POST /:id/gan-ma — phiếu "thiếu mã thùng" (chốt Q5): gắn mã BH- của KTV rồi đẩy tiếp nhận như thường.
const ganMaSchema = z.object({ lien_ket: z.array(lienKetSchema).min(1).max(20) });
giaoNhan.post("/:id/gan-ma", requirePermission("giao_nhan:nhan"), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const b = ganMaSchema.parse(await c.req.json().catch(() => ({})));
  const s = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ? AND source_type = 'giao_nhan'").bind(id).first<ShipmentRow>();
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  if (s.phuong_an !== "admin_bh") return c.json({ error: "Chỉ phiếu Giao Admin BH mới gắn mã thùng" }, 409);
  if (b.lien_ket.some((l) => l.he !== "suachua")) return c.json({ error: "Chỉ gắn mã thùng BH-" }, 422);
  const trung = await kiemTrung(c.env.DB, b.lien_ket.map((l) => l.ma_goc.trim().toUpperCase()), id);
  if (trung) return c.json({ error: `Mã ${trung.ma_goc} đã được nhận ở phiếu ${trung.order_code}` }, 409);
  // 17/12/2026 (chốt "Tự lấy KTV từ thùng"): phiếu người gửi "Chưa xác định" → lấy KTV của thùng BH- sắp gắn. Hỏi app Bảo hành TRƯỚC khi báo
  // tiếp nhận (báo xong thùng rời danh sách "đang gửi").
  const maDau = b.lien_ket[0].ma_goc.trim().toUpperCase();
  let ktvTuThung: { ma: string | null; ten: string } | null = null;
  if ((s as ShipmentRow & { nguoi_gui_chua_xd?: number }).nguoi_gui_chua_xd) {
    const kq = await dsThungDangGui(c.env, { q: maDau });
    const t = kq.ok ? kq.data.thung.find((x) => x.id.toUpperCase() === maDau) : undefined;
    const ten = t?.ten_ktv?.trim() || t?.ma_ktv || null;
    if (t && ten) ktvTuThung = { ma: t.ma_ktv ?? null, ten };
  }
  const lks = await themLienKet(c.env.DB, id, b.lien_ket);
  const actor = { email: user.email, ten: user.name ?? user.email };
  const ketQua: LienKetRow[] = [];
  for (const lk of lks) ketQua.push(await dayLienKet(c.env, lk, actor, user.id));
  await c.env.DB.prepare("UPDATE shipments SET thieu_ma_thung = 0, updated_at = ? WHERE id = ?").bind(new Date().toISOString(), id).run();
  await c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'gan_ma_thung', ?, ?, ?)")
    .bind(nanoid(), id, user.id, JSON.stringify({ ma: lks.map((l) => l.ma_goc) }), new Date().toISOString()).run();
  if (ktvTuThung) {
    const luc = new Date().toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE shipments SET loai_doi_tuong = 'ktv', sender_name = ?, sender_ma = ?, nguoi_gui_chua_xd = 0, updated_at = ? WHERE id = ?")
        .bind(ktvTuThung.ten, ktvTuThung.ma, luc, id),
      c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'xac_dinh_nguoi_gui', ?, ?, ?)")
        .bind(nanoid(), id, user.id, JSON.stringify({ nguon: "gan_ma_thung", thung: maDau, loai_doi_tuong: "ktv", sender_name: ktvTuThung.ten, sender_ma: ktvTuThung.ma }), luc),
    ]);
  }
  return c.json({ success: true, lien_ket: ketQua, ktv_tu_thung: ktvTuThung });
});

// POST /:id/xac-nhan — Kế toán (nhập kho) / KTV SCVP xác nhận hoặc từ chối trên khovan (chốt Q7).
const xacNhanSchema = z.object({
  ket_qua: z.enum(["xac_nhan", "tu_choi"]),
  ma_xac_nhan: z.string().max(300).optional(),
  ghi_chu: z.string().max(1000).optional(),
  /** 17/12/2026: phiếu người gửi "Chưa xác định" → Kế toán / SCVP bắt buộc chọn người gửi khi Xác nhận (chốt "KTV / Đối tác / Khách lẻ") */
  nguoi_gui: z.object({
    loai_doi_tuong: z.enum(["ktv", "doi_tac", "khach_le"]),
    sender_name: z.string().min(1).max(200),
    sender_ma: z.string().max(100).optional(),
    partner_id: z.string().optional(),
  }).optional(),
  /** 31/12/2026: Kho xác nhận thay bên Sửa chữa tại kho khi phiếu SCVP không tự đồng bộ được — bắt buộc lý do (ghi_chu) */
  thay_sctk: z.boolean().optional(),
});

/** Kho xác nhận thay SCTK: chỉ phiếu SCVP còn chờ, Kho cùng miền (hoặc Admin), sau THAY_SAU_PHUT phút kể từ lúc giao để đồng bộ tự khớp trước. */
function quyenThaySctk(user: { permissions: string[]; mien?: string | null }, s: { phuong_an: string | null; mien: string | null }, tk: { response_status: string; created_at: string } | null | undefined) {
  const tu = tk ? new Date(Date.parse(tk.created_at) + THAY_SAU_PHUT * 60_000).toISOString() : null;
  const khong = (ly_do: string) => ({ duoc: false, tu, ly_do });
  if (s.phuong_an !== "scvp" || !tk) return khong("Chỉ dùng cho phiếu Giao KTV SCVP");
  if (tk.response_status !== "pending") return khong("Phiếu đã được xác nhận / từ chối trước đó");
  const admin = user.permissions.includes("*");
  if (!admin && !user.permissions.includes("giao_nhan:nhan")) return khong("Chỉ Kho / Điều vận được xác nhận thay");
  if (!admin && user.mien && s.mien && user.mien !== s.mien) return khong(`Phiếu thuộc miền ${s.mien} — chỉ Kho miền ${s.mien} được xác nhận thay`);
  if (Date.now() < Date.parse(tu!)) return khong(`Chờ đồng bộ tự khớp: Kho xác nhận thay được sau ${THAY_SAU_PHUT} phút kể từ lúc giao`);
  return { duoc: true, tu, ly_do: null as string | null };
}
giaoNhan.post("/:id/xac-nhan", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const b = xacNhanSchema.parse(await c.req.json().catch(() => ({})));
  const s = await c.env.DB.prepare("SELECT phuong_an, mien, nguoi_gui_chua_xd, sender_name FROM shipments WHERE id = ?").bind(id)
    .first<{ phuong_an: string | null; mien: string | null; nguoi_gui_chua_xd: number; sender_name: string | null }>();
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  if (b.thay_sctk) {
    const tk = await c.env.DB.prepare("SELECT response_status, created_at FROM handover_tickets WHERE shipment_id = ? AND department_id = 'dept_scvp' ORDER BY created_at DESC LIMIT 1")
      .bind(id).first<{ response_status: string; created_at: string }>();
    const q = quyenThaySctk(user, s, tk);
    if (!q.duoc) return c.json({ error: q.ly_do }, tk && tk.response_status !== "pending" ? 409 : 403);
    if (b.ket_qua !== "xac_nhan") return c.json({ error: "Kho chỉ xác nhận thay, không từ chối thay" }, 422);
    if ((b.ghi_chu?.trim().length ?? 0) < 5) return c.json({ error: "Nhập lý do xác nhận thay Sửa chữa tại kho (ít nhất 5 ký tự)" }, 422);
  }
  const ng = b.ket_qua === "xac_nhan" && s.nguoi_gui_chua_xd ? b.nguoi_gui : undefined;
  if (b.ket_qua === "xac_nhan" && s.nguoi_gui_chua_xd) {
    if (!ng) return c.json({ error: "Phiếu chưa xác định người gửi — chọn KTV / Đối tác / Khách lẻ đã gửi thùng hàng này rồi mới xác nhận", ma: "CHUA_XD_NGUOI_GUI" }, 422);
    if (ng.loai_doi_tuong === "ktv" && !ng.sender_ma?.trim()) return c.json({ error: "Chọn KTV trong danh sách" }, 422);
    if (ng.sender_name.trim() === TEN_CHUA_XD) return c.json({ error: "Chọn người gửi cụ thể" }, 422);
  }
  const quyen = s.phuong_an === "ke_toan_nhap_kho" ? "giao_nhan:xac_nhan_ke_toan" : s.phuong_an === "scvp" ? "giao_nhan:xac_nhan_scvp" : null;
  if (!quyen) return c.json({ error: "Phiếu này không chờ xác nhận trên khovan" }, 409);
  if (!b.thay_sctk && !user.permissions.includes("*") && !user.permissions.includes(quyen)) return c.json({ error: "Không có quyền xác nhận phiếu này" }, 403);
  if (b.ket_qua === "tu_choi" && !b.ghi_chu?.trim()) return c.json({ error: "Từ chối: bắt buộc ghi lý do" }, 422);
  if (b.ket_qua === "xac_nhan" && s.phuong_an === "ke_toan_nhap_kho" && !b.ma_xac_nhan?.trim()) {
    return c.json({ error: "Nhập mã phiếu nhập kho (PNK…) hoặc mã PO (3TDO-…)" }, 422);
  }
  // 16/12/2026: quá SLA 24h mà chưa giải trình → giải trình trước (lib/giaiTrinh.ts)
  // Kho xác nhận thay SCTK: không chặn — giải trình bước này thuộc SCVP, lý do bắt buộc đã ghi vào phiếu.
  const chan = b.thay_sctk ? null : await viecChan(c.env, user, { shipmentId: id, buoc: [s.phuong_an === "scvp" ? "scvp_xac_nhan" : "kt_xac_nhan"] });
  if (chan) return c.json(loiChan(chan), 409);
  const now = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE handover_tickets SET response_status = ?, ma_xac_nhan = ?, response_note = ?, responded_at = ?, responded_by = ?, responded_by_user_id = ?, updated_at = ?
      WHERE shipment_id = ? AND department_id = ? AND response_status = 'pending'`
  ).bind(b.ket_qua === "xac_nhan" ? "acknowledged" : "rejected", b.ma_xac_nhan?.trim() || null, b.ghi_chu?.trim() || null, now,
    b.thay_sctk ? `${user.name ?? user.email} (Kho xác nhận thay SCTK)` : user.name ?? user.email, user.id, now, id, DEPT_THEO_PA[s.phuong_an!]).run();
  if (!r.meta.changes) return c.json({ error: "Phiếu đã được xác nhận / từ chối trước đó" }, 409);
  await c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'ticket_response', ?, ?, ?)")
    .bind(nanoid(), id, user.id, JSON.stringify(b), now).run();
  if (ng) {
    const ten = ng.sender_name.trim(), ma = ng.loai_doi_tuong === "ktv" ? ng.sender_ma!.trim() : null, pid = ng.loai_doi_tuong === "doi_tac" ? ng.partner_id || null : null;
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE shipments SET loai_doi_tuong = ?, sender_name = ?, sender_ma = ?, partner_id = ?, nguoi_gui_chua_xd = 0, updated_at = ? WHERE id = ?")
        .bind(ng.loai_doi_tuong, ten, ma, pid, now, id),
      c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'xac_dinh_nguoi_gui', ?, ?, ?)")
        .bind(nanoid(), id, user.id, JSON.stringify({ nguon: s.phuong_an === "scvp" ? "scvp_xac_nhan" : "ke_toan_xac_nhan", loai_doi_tuong: ng.loai_doi_tuong, sender_name: ten, sender_ma: ma }), now),
    ]);
  }
  if (b.ket_qua === "tu_choi") {
    chayNen(c.executionCtx, baoNguoiNhanPhieu(c.env, id, `${s.phuong_an === "scvp" ? "SCVP" : "Kế toán"} từ chối phiếu`, `${user.name ?? user.email}: ${b.ghi_chu?.trim() ?? ""}`, "tu-choi"));
  }
  return c.json({ success: true });
});

// ---- Danh sách, chi tiết, cảnh báo ----

// Trạng thái tổng của phiếu (dùng ở danh sách + cảnh báo), thứ tự ưu tiên: lỗi > chưa đẩy được > thiếu mã > chờ xác nhận > từ chối > xong.
export const TRANG_THAI_TONG = `CASE
  WHEN EXISTS (SELECT 1 FROM phieu_lien_ket l WHERE l.shipment_id = s.id AND l.trang_thai_day = 'loi_nghiep_vu') THEN 'loi'
  WHEN EXISTS (SELECT 1 FROM phieu_lien_ket l WHERE l.shipment_id = s.id AND l.trang_thai_day = 'cho_day') THEN 'cho_day'
  WHEN s.thieu_ma_thung = 1 THEN 'thieu_ma'
  WHEN EXISTS (SELECT 1 FROM handover_tickets t WHERE t.shipment_id = s.id AND t.response_status = 'pending') THEN 'cho_xac_nhan'
  WHEN EXISTS (SELECT 1 FROM handover_tickets t WHERE t.shipment_id = s.id AND t.response_status = 'rejected') THEN 'tu_choi'
  ELSE 'xong' END`;

// 16/12/2026 (menu "Tất cả phiếu" chia nhánh — chủ hệ thống: "quá hạn … kéo về từ các mốc sla của từng hệ thống gốc"):
// TỒN QUÁ HẠN = phiếu đang chờ bên nhận mà đã quá SLA của bước đó:
//   GS khu vực      → app Đặt LK đã ghi vi phạm SLA bước gs_xac_nhan_may (bản sao qua_han_goc, kéo 30 phút / lần)
//   Kế toán / SCVP  → bước nội bộ khovan, không có hệ gốc → quá 24h kể từ lúc giao (luật "Chờ xác nhận > 24h" sẵn có)
// Chỉ tính phiếu khovan + phiếu AppSheet từ ngày dùng thật (như số việc), phiếu AppSheet cũ còn "Đang chờ" không làm phình nhánh.
export const sqlQuaHanGn = () => {
  const moc24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  return `((s.source_type = 'giao_nhan' OR (s.source_type = 'appsheet' AND s.created_at >= '${MOC_DUNG_THAT}')) AND (
    EXISTS (SELECT 1 FROM handover_tickets t WHERE t.shipment_id = s.id AND t.response_status = 'pending' AND t.department_id IN ('dept_ke_toan', 'dept_scvp') AND t.created_at < '${moc24h}')
    OR (EXISTS (SELECT 1 FROM handover_tickets t WHERE t.shipment_id = s.id AND t.response_status = 'pending' AND t.department_id = '${DEPT_GS}') AND ${SQL_GS_QUA_HAN})))`;
};

// GET /?tu=&den= — danh sách phiếu trong khoảng ngày (mặc định 90 ngày; tối đa 5000 dòng — lọc / sắp trên tiêu đề cột ở máy, bảng không phân trang server).
giaoNhan.get("/", requirePermission("giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"), async (c) => {
  const tu = c.req.query("tu") || new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
  const den = c.req.query("den");
  const binds: unknown[] = [tu];
  let w = "s.source_type IN ('giao_nhan', 'appsheet') AND s.created_at >= ?";
  if (den) { w += " AND s.created_at < date(?, '+1 day')"; binds.push(den); }
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.order_code, s.source_type, s.appsheet_id, s.created_at, s.loai_doi_tuong, s.sender_name, s.sender_ma, s.goods_type, s.item_condition,
            b.name AS brand_name, s.so_thung, s.phuong_an, s.theo_doi_xac, s.mien, s.carrier_name, s.tracking_code, s.shipping_cost, s.note,
            s.thieu_ma_thung, s.ly_do_tieu_huy, s.inquiry_code, s.gs_khu_vuc_ten, s.gs_ten, s.gs_email, s.gs_day, s.nguoi_gui_chua_xd,
            -- 15/12/2026 nhóm "Người nhận": phiếu AppSheet không có goods_received_by → lấy "Người tạo" AppSheet (raw_payload.nguoi_tao), ra tên tài khoản khovan nếu trùng email
            COALESCE(u.name, (SELECT u2.name FROM users u2 WHERE lower(u2.email) = lower(json_extract(s.raw_payload, '$.nguoi_tao')) LIMIT 1)) AS nguoi_nhan,
            COALESCE(u.email, CASE WHEN s.source_type = 'appsheet' THEN NULLIF(lower(trim(json_extract(s.raw_payload, '$.nguoi_tao'))), '') END) AS nguoi_nhan_email,
            (SELECT group_concat(l.ma_goc, ' ') FROM phieu_lien_ket l WHERE l.shipment_id = s.id) AS ma_lien_ket,
            (SELECT COUNT(*) FROM attachments a WHERE a.shipment_id = s.id) AS so_anh,
            t.response_status AS xac_nhan_tt, t.ma_xac_nhan, t.responded_by AS xac_nhan_boi, t.responded_at AS xac_nhan_luc, t.response_note AS xac_nhan_ghi_chu,
            ${TRANG_THAI_TONG} AS trang_thai, CASE WHEN ${sqlQuaHanGn()} THEN 1 ELSE 0 END AS qua_han
       FROM shipments s
       LEFT JOIN brands b ON b.id = s.brand_id
       LEFT JOIN users u ON u.id = s.goods_received_by
       LEFT JOIN handover_tickets t ON t.id = (SELECT t2.id FROM handover_tickets t2 WHERE t2.shipment_id = s.id ORDER BY t2.created_at DESC LIMIT 1)
      WHERE ${w} ORDER BY s.created_at DESC LIMIT 5000`
  ).bind(...binds).all();
  return c.json({ phieu: results, tu, den: den ?? null });
});

// GET /canh-bao — số đếm cho thẻ cảnh báo + menu.
giaoNhan.get("/canh-bao", requirePermission("giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"), async (c) => {
  const moc24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  // 14/12/2026: đếm theo miền tài khoản (+ phiếu chưa rõ khu vực); không đặt miền = cả 2.
  const mien = c.get("user").mien;
  const M = mien ? ` AND (s.mien IS NULL OR s.mien = '${mien}')` : "";
  // 15/12/2026 (chủ hệ thống: "sao mục tổng quan, số lượng đơn đều = 0 vậy?" → "Sửa cả 3 điểm"):
  //  - phiếu tính = tạo trên khovan + phiếu AppSheet từ ngày khovan dùng thật (MOC_DUNG_THAT) — Kho vẫn nhận trên AppSheet, trước đây chỉ đếm phiếu khovan nên toàn 0;
  //  - "hôm nay" = từ 00:00 giờ VN (bản cũ dùng date(...) mất phần giờ → thực tế đếm từ 07:00 sáng hôm qua);
  //  - thêm thùng hệ gốc đang về chờ Kho nhận (BH- / TRA-).
  const TINH = `(s.source_type = 'giao_nhan' OR (s.source_type = 'appsheet' AND s.created_at >= '${MOC_DUNG_THAT}'))`;
  const homNay = new Date(Math.floor((Date.now() + 7 * 3600_000) / 86400_000) * 86400_000 - 7 * 3600_000).toISOString();
  const row = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM shipments s WHERE s.source_type = 'giao_nhan' AND s.thieu_ma_thung = 1${M}) AS thieu_ma,
       (SELECT COUNT(DISTINCT l.shipment_id) FROM phieu_lien_ket l JOIN shipments s ON s.id = l.shipment_id WHERE l.trang_thai_day = 'cho_day'${M}) AS cho_day,
       (SELECT COUNT(DISTINCT l.shipment_id) FROM phieu_lien_ket l JOIN shipments s ON s.id = l.shipment_id WHERE l.trang_thai_day = 'loi_nghiep_vu'${M}) AS loi,
       -- Phiếu khovan + phiếu AppSheet từ ngày dùng thật (phiếu AppSheet cũ hơn còn "Đang chờ" không làm phình số việc; vẫn xác nhận được trong danh sách).
       (SELECT COUNT(*) FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id WHERE ${TINH} AND t.department_id = 'dept_ke_toan' AND t.response_status = 'pending'${M}) AS cho_ke_toan,
       (SELECT COUNT(*) FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id WHERE ${TINH} AND t.department_id = 'dept_scvp' AND t.response_status = 'pending'${M}) AS cho_scvp,
       (SELECT COUNT(*) FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id WHERE ${TINH} AND t.department_id IN ('dept_ke_toan', 'dept_scvp') AND t.response_status = 'pending' AND t.created_at < ?${M}) AS cho_qua_24h,
       (SELECT COUNT(*) FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id WHERE t.department_id = '${DEPT_GS}' AND t.response_status = 'pending'${M}) AS cho_gs,
       (SELECT COUNT(*) FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id WHERE t.department_id = '${DEPT_GS}' AND t.response_status = 'pending' AND t.created_at < ?${M}) AS cho_gs_qua_8h,
       (SELECT COUNT(*) FROM shipments s WHERE s.phuong_an = 'gs_khu_vuc' AND s.gs_day = 0${M}) AS gs_chua_day,
       (SELECT COUNT(*) FROM shipments s WHERE s.source_type IN ('giao_nhan', 'appsheet') AND s.created_at >= ?${M}) AS hom_nay,
       (SELECT COUNT(*) FROM shipments s WHERE s.source_type = 'external_system' AND COALESCE(s.luu_tru, 0) = 0 AND s.box_status = 'pending' AND s.order_code LIKE 'BH-%'${M}) AS dang_ve_bh,
       (SELECT COUNT(*) FROM shipments s WHERE s.source_type = 'external_system' AND COALESCE(s.luu_tru, 0) = 0 AND s.box_status = 'pending' AND s.order_code LIKE 'TRA-%'${M}) AS dang_ve_tra,
       -- 16/12/2026: nhánh "Tất cả phiếu" — đang tồn (chưa Xong / chưa bị từ chối) + tồn quá hạn SLA
       (SELECT COUNT(*) FROM shipments s WHERE ${TINH} AND (${TRANG_THAI_TONG}) IN ('loi', 'cho_day', 'thieu_ma', 'cho_xac_nhan')${M}) AS ton,
       (SELECT COUNT(*) FROM shipments s WHERE ${sqlQuaHanGn()}${M}) AS ton_qua_han`
  ).bind(moc24h, new Date(Date.now() - 8 * 3600_000).toISOString(), homNay).first<Record<string, number>>();
  const ketNoi = await c.env.DB.prepare(
    "SELECT code, name, last_outbound_ok_at, last_outbound_err, last_outbound_err_at FROM external_systems WHERE code IN ('suachua', 'linh_kien_app') AND active = 1"
  ).all<{ code: string; name: string; last_outbound_ok_at: string | null; last_outbound_err: string | null; last_outbound_err_at: string | null }>();
  const ketNoiLoi = ketNoi.results.filter((k) => k.last_outbound_err_at && (!k.last_outbound_ok_at || k.last_outbound_err_at > k.last_outbound_ok_at));
  // 16/12/2026: số việc giải trình quá SLA của chính người dùng (menu "Giải trình" + Tổng quan) — cùng nguồn với GET /api/giai-trinh
  const gt = await dsViec(c.env, c.get("user"), { chiCuaToi: true }).catch(() => []);
  return c.json({ ...row, dang_ve: (row?.dang_ve_bh ?? 0) + (row?.dang_ve_tra ?? 0), moc_hom_nay: homNay, moc_dung_that: MOC_DUNG_THAT, ket_noi_loi: ketNoiLoi,
    gt_cho: gt.filter((v) => v.trang_thai === "cho" && v.duoc_gt).length, gt_ton_ceo: gt.filter((v) => v.trang_thai === "ton_ceo").length });
});

// ---- Sửa phiếu trong 48 giờ (15/12/2026 — chủ hệ thống: "Cho phép kho sửa lại thông tin trong vòng 48 sau khi nhập";
// chốt: "Người tạo phiếu + Admin", "Cả phương án, khi bên nhận chưa xác nhận") ----
export const GIO_SUA = 48;
type PhieuSua = { id: string; order_code: string; source_type: string; created_at: string; goods_received_by: string | null; phuong_an: string | null; mien: string | null; sender_name: string | null; raw_payload: string | null } & Record<string, unknown>;

/** Quyền sửa: phiếu tạo trên khovan; Admin mọi lúc; trong 48 giờ: mọi người có quyền Nhận hàng (Kho, Điều vận) thuộc miền của phiếu
 *  (15/12/2026 — chủ hệ thống: "mở quyền sửa … cho tất cả nhân viên kho vận + kho tại khu vực họ có quyền"; chốt "Sửa cả phiếu + ảnh",
 *  phiếu trống miền "Ai trong Kho cũng sửa"). Người dùng không gắn miền = cả 2 miền. */
function quyenSua(user: { id: string; permissions: string[]; mien?: string | null }, s: PhieuSua): { duoc: boolean; den: string | null; ly_do?: string } {
  if (s.source_type !== "giao_nhan") return { duoc: false, den: null, ly_do: "Phiếu chuyển từ AppSheet không sửa được" };
  const den = new Date(new Date(s.created_at).getTime() + GIO_SUA * 3600_000).toISOString();
  if (user.permissions.includes("*")) return { duoc: true, den };
  if (!user.permissions.includes("giao_nhan:nhan")) return { duoc: false, den, ly_do: "Chỉ Kho / Điều vận (hoặc Admin) được sửa" };
  if (user.mien && s.mien && s.mien !== user.mien) return { duoc: false, den, ly_do: `Phiếu thuộc miền ${s.mien} — chỉ Kho miền ${s.mien} (hoặc Admin) được sửa` };
  if (Date.now() > Date.parse(den)) return { duoc: false, den, ly_do: `Đã quá ${GIO_SUA} giờ kể từ lúc nhập — nhờ Admin sửa` };
  return { duoc: true, den };
}

const suaSchema = z.object({
  loai_doi_tuong: z.enum(["ktv", "doi_tac", "khach_le"]).optional(),
  sender_name: z.string().min(1).max(200).optional(),
  sender_ma: z.string().max(100).nullable().optional(),
  sender_email: z.string().max(200).nullable().optional(),
  partner_id: z.string().nullable().optional(),
  goods_type: z.enum(["may", "linh_kien"]).optional(),
  item_condition: z.enum(["cu", "moi", "xac"]).optional(),
  brand_id: z.string().min(1).optional(),
  so_thung: z.number().int().min(1).max(500).optional(),
  theo_doi_xac: z.boolean().optional(),
  carrier_name: z.string().max(100).nullable().optional(),
  tracking_code: z.string().max(100).nullable().optional(),
  shipping_cost: z.number().min(0).nullable().optional(),
  po_eo_code: z.string().max(100).nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
  ly_do_tieu_huy: z.string().max(1000).nullable().optional(),
  ma_yeu_cau: maYcSchema.optional(),
  phuong_an: z.enum(["admin_bh", "ke_toan_nhap_kho", "scvp", "tieu_huy", "gs_khu_vuc"]).optional(),
  gs: gsSchema.optional(),
});
const COT_SUA = ["loai_doi_tuong", "sender_name", "sender_ma", "sender_email", "partner_id", "goods_type", "item_condition", "brand_id", "so_thung",
  "theo_doi_xac", "carrier_name", "tracking_code", "shipping_cost", "po_eo_code", "note", "ly_do_tieu_huy"] as const;

// PATCH /:id — sửa phiếu. Đổi phương án chỉ khi phiếu KHÔNG có thùng đã báo hệ gốc và bên nhận CHƯA xác nhận (huỷ yêu cầu cũ, tạo yêu cầu mới).
giaoNhan.patch("/:id", requirePermission("giao_nhan:nhan"), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const s = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<PhieuSua>();
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  const q = quyenSua(user, s);
  if (!q.duoc) return c.json({ error: q.ly_do }, 403);
  const parsed = suaSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Dữ liệu chưa hợp lệ", details: parsed.error.flatten() }, 422);
  const b = parsed.data;

  const now = new Date().toISOString();
  const doi: Record<string, [unknown, unknown]> = {};
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const k of COT_SUA) {
    if (!(k in b)) continue;
    let v = (b as Record<string, unknown>)[k];
    if (k === "theo_doi_xac") v = v ? 1 : 0;
    if (typeof v === "string") v = v.trim() || (k === "sender_name" ? v : null);
    if ((s[k] ?? null) === (v ?? null)) continue;
    doi[k] = [s[k] ?? null, v ?? null];
    sets.push(`${k} = ?`); vals.push(v ?? null);
  }
  // nhật ký ghi TÊN nhãn hàng (không ghi mã nội bộ)
  if (doi.brand_id) {
    const ten = await c.env.DB.prepare("SELECT id, name FROM brands WHERE id IN (?, ?)").bind(doi.brand_id[0] ?? "", doi.brand_id[1] ?? "").all<{ id: string; name: string }>();
    const tenCua = (x: unknown) => ten.results.find((r) => r.id === x)?.name ?? x;
    doi.brand_id = [tenCua(doi.brand_id[0]), tenCua(doi.brand_id[1])];
  }
  if (doi.partner_id) {
    const ten = await c.env.DB.prepare("SELECT id, name FROM partners WHERE id IN (?, ?)").bind(doi.partner_id[0] ?? "", doi.partner_id[1] ?? "").all<{ id: string; name: string }>();
    const tenCua = (x: unknown) => ten.results.find((r) => r.id === x)?.name ?? x;
    doi.partner_id = [tenCua(doi.partner_id[0]), tenCua(doi.partner_id[1])];
  }
  if (b.ma_yeu_cau) {
    const moi = chuoiMaYc(b.ma_yeu_cau);
    if ((s.inquiry_code ?? null) !== moi) {
      doi.inquiry_code = [s.inquiry_code ?? null, moi];
      let raw: Record<string, unknown> = {};
      try { raw = s.raw_payload ? JSON.parse(s.raw_payload) : {}; } catch { raw = {}; }
      sets.push("inquiry_code = ?", "raw_payload = ?"); vals.push(moi, JSON.stringify({ ...raw, ma_yeu_cau: b.ma_yeu_cau }));
    }
  }

  // GS khu vực (15/12/2026): đổi khu vực / GS được giao — áp khi phương án sau sửa là gs_khu_vuc.
  const paSau = b.phuong_an ?? s.phuong_an;
  if (paSau === "gs_khu_vuc" && b.gs) {
    const moi = { ma: b.gs.khu_vuc_ma?.trim() || null, ten: b.gs.khu_vuc_ten?.trim() || null, email: b.gs.email_gs?.trim().toLowerCase() || null, gsTen: b.gs.gs_ten?.trim() || null };
    if ((s.gs_khu_vuc_ma ?? null) !== moi.ma || (s.gs_email ?? null) !== moi.email) {
      const daXnGs = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM handover_tickets WHERE shipment_id = ? AND department_id = ? AND response_status != 'pending'").bind(id, DEPT_GS).first<{ n: number }>();
      if ((daXnGs?.n ?? 0) > 0) return c.json({ error: "GS đã xác nhận / từ chối — không đổi được GS" }, 409);
      doi.gs = [[s.gs_khu_vuc_ten ?? s.gs_khu_vuc_ma, s.gs_ten ?? s.gs_email].filter(Boolean).join(" · ") || null, [moi.ten ?? moi.ma, moi.gsTen ?? moi.email].filter(Boolean).join(" · ")];
      sets.push("gs_khu_vuc_ma = ?", "gs_khu_vuc_ten = ?", "gs_email = ?", "gs_ten = ?", "gs_day = 0"); vals.push(moi.ma, moi.ten, moi.email, moi.gsTen);
    }
  }
  // 17/12/2026: người gửi "Chưa xác định" — Kho sửa sang người gửi thật thì bỏ cờ; còn chưa rõ thì không cho chuyển GS khu vực.
  const conChuaXd = !!s.nguoi_gui_chua_xd && !(doi.sender_name && String(doi.sender_name[1] ?? "").trim() && String(doi.sender_name[1]).trim() !== TEN_CHUA_XD);
  if (s.nguoi_gui_chua_xd && !conChuaXd) { sets.push("nguoi_gui_chua_xd = 0"); doi.nguoi_gui_chua_xd = [1, 0]; }
  if (conChuaXd && b.phuong_an === "gs_khu_vuc") return c.json({ error: "Phiếu chưa xác định người gửi — chọn KTV trước khi chuyển GS khu vực" }, 422);
  if (b.phuong_an === "gs_khu_vuc" && s.phuong_an !== "gs_khu_vuc" && !b.gs && !s.gs_khu_vuc_ma && !s.gs_email) {
    return c.json({ error: "GS khu vực xác nhận: chọn khu vực / GS" }, 422);
  }

  // Đổi phương án
  const stmts: D1PreparedStatement[] = [];
  let deptMoi: string | undefined;
  if (b.phuong_an && b.phuong_an !== s.phuong_an) {
    const lk = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM phieu_lien_ket WHERE shipment_id = ?").bind(id).first<{ n: number }>();
    if ((lk?.n ?? 0) > 0) return c.json({ error: "Phiếu đã gắn thùng báo sang hệ gốc — không đổi được phương án (huỷ phiếu, lập lại nếu cần)" }, 409);
    const daXn = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM handover_tickets WHERE shipment_id = ? AND response_status != 'pending'").bind(id).first<{ n: number }>();
    if ((daXn?.n ?? 0) > 0) return c.json({ error: "Bên nhận đã xác nhận / từ chối — không đổi được phương án" }, 409);
    const lyDoHuy = b.ly_do_tieu_huy !== undefined ? b.ly_do_tieu_huy : (s.ly_do_tieu_huy as string | null);
    if (b.phuong_an === "tieu_huy" && !String(lyDoHuy ?? "").trim()) return c.json({ error: "Tiêu huỷ: bắt buộc nhập lý do" }, 422);
    // Bỏ phương án GS khu vực → huỷ yêu cầu bên app Đặt LK trước (GS đã xử lý bên đó → chặn).
    if (s.phuong_an === "gs_khu_vuc") {
      const h = await huyYeuCauGs(c.env, id);
      if (h === "da_xu_ly") return c.json({ error: "GS đã xác nhận / từ chối trên app Đặt LK — không đổi được phương án" }, 409);
      if (h === "loi") return c.json({ error: "Chưa huỷ được yêu cầu bên app Đặt LK — thử lại sau" }, 502);
    }
    if (b.phuong_an === "gs_khu_vuc") sets.push("gs_day = 0");
    doi.phuong_an = [s.phuong_an, b.phuong_an];
    sets.push("phuong_an = ?", "thieu_ma_thung = ?"); vals.push(b.phuong_an, b.phuong_an === "admin_bh" ? 1 : 0);
    stmts.push(c.env.DB.prepare("DELETE FROM handover_tickets WHERE shipment_id = ? AND response_status = 'pending'").bind(id));
    deptMoi = DEPT_THEO_PA[b.phuong_an];
    if (deptMoi) stmts.push(c.env.DB.prepare(
      `INSERT INTO handover_tickets (id, shipment_id, department_id, delivery_method, response_status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'khac', 'pending', ?, ?, ?)`).bind(nanoid(), id, deptMoi, user.id, now, now));
  }
  if (!sets.length) return c.json({ success: true, doi: {} });

  sets.push("updated_at = ?"); vals.push(now);
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE shipments SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id),
    ...stmts,
    c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'chinh_sua', ?, ?, ?)")
      .bind(nanoid(), id, user.id, JSON.stringify({ doi, note: `Sửa phiếu (${user.permissions.includes("*") ? "Admin" : s.goods_received_by === user.id ? "người tạo" : "Kho"})` }), now),
  ]);
  if (deptMoi) chayNen(c.executionCtx, baoChoXacNhan(c.env, { id, order_code: s.order_code, mien: s.mien, dept: deptMoi, sender_name: (b.sender_name ?? s.sender_name) }));
  // Phương án GS (giữ hoặc vừa đổi sang): đẩy thông tin mới sang app Đặt LK (cập nhật yêu cầu đang chờ / mở lượt mới).
  if (paSau === "gs_khu_vuc") chayNen(c.executionCtx, dayYeuCauGs(c.env, id).then(() => undefined));
  return c.json({ success: true, doi });
});

// DELETE /:id/anh/:attId — gỡ 1 ảnh khỏi phiếu trong thời hạn sửa (file trên Google Drive vẫn giữ). Còn ít nhất 1 ảnh.
giaoNhan.delete("/:id/anh/:attId", requirePermission("giao_nhan:nhan"), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const s = await c.env.DB.prepare("SELECT * FROM shipments WHERE id = ?").bind(id).first<PhieuSua>();
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  const q = quyenSua(user, s);
  if (!q.duoc) return c.json({ error: q.ly_do }, 403);
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM attachments WHERE shipment_id = ?").bind(id).first<{ n: number }>();
  if ((n?.n ?? 0) <= 1) return c.json({ error: "Phiếu phải còn ít nhất 1 ảnh — thêm ảnh mới trước rồi gỡ ảnh cũ" }, 409);
  const at = await c.env.DB.prepare("SELECT * FROM attachments WHERE id = ? AND shipment_id = ?").bind(c.req.param("attId"), id).first<Record<string, unknown>>();
  if (!at) return c.json({ error: "Không tìm thấy ảnh" }, 404);
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM attachments WHERE id = ?").bind(at.id),
    c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'chinh_sua', ?, ?, ?)")
      .bind(nanoid(), id, user.id, JSON.stringify({ doi: { anh: [at.drive_file_id ?? at.id, null] }, note: "Gỡ ảnh khỏi phiếu (file Drive vẫn giữ)" }), now),
  ]);
  return c.json({ success: true });
});

// GET /:id/anh/:attId — 15/12/2026: xem ảnh phiếu ngay trong khovan (khovan đọc hộ từ Drive; người xem không cần quyền Drive).
giaoNhan.get("/:id/anh/:attId", requirePermission("giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"), async (c) => {
  const at = await c.env.DB.prepare("SELECT drive_file_id, mime_type FROM attachments WHERE id = ? AND shipment_id = ?")
    .bind(c.req.param("attId"), c.req.param("id")).first<{ drive_file_id: string | null; mime_type: string | null }>();
  if (!at?.drive_file_id) return c.json({ error: "Không tìm thấy ảnh" }, 404);
  try {
    const r = await taiFileDrive(c.env, at.drive_file_id);
    if (!r.ok || !r.body) return c.json({ error: `Drive trả lỗi ${r.status}` }, 502);
    return new Response(r.body, { headers: {
      "Content-Type": at.mime_type || r.headers.get("Content-Type") || "image/jpeg",
      "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff",
    } });
  } catch (e) { return c.json({ error: (e as Error).message }, 502); }
});

// GET /:id — chi tiết phiếu.
giaoNhan.get("/:id", requirePermission("giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"), async (c) => {
  const id = c.req.param("id");
  const s = await c.env.DB.prepare(
    `SELECT s.*, b.name AS brand_name, p.name AS partner_name, u.name AS nguoi_nhan, u.email AS nguoi_nhan_email, ${TRANG_THAI_TONG} AS trang_thai, CASE WHEN ${sqlQuaHanGn()} THEN 1 ELSE 0 END AS qua_han
       FROM shipments s LEFT JOIN brands b ON b.id = s.brand_id LEFT JOIN partners p ON p.id = s.partner_id LEFT JOIN users u ON u.id = s.goods_received_by
      WHERE s.id = ? AND s.source_type IN ('giao_nhan', 'appsheet')`
  ).bind(id).first();
  if (!s) return c.json({ error: "Không tìm thấy phiếu" }, 404);
  const [lk, tk, ev, at] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM phieu_lien_ket WHERE shipment_id = ? ORDER BY created_at").bind(id).all(),
    c.env.DB.prepare(
      "SELECT t.*, d.code AS department_code, d.name AS department_name FROM handover_tickets t JOIN departments d ON d.id = t.department_id WHERE t.shipment_id = ? ORDER BY t.created_at"
    ).bind(id).all(),
    c.env.DB.prepare(
      "SELECT e.*, u.name AS actor_name FROM shipment_events e LEFT JOIN users u ON u.id = e.actor_user_id WHERE e.shipment_id = ? ORDER BY e.created_at"
    ).bind(id).all(),
    c.env.DB.prepare("SELECT * FROM attachments WHERE shipment_id = ? ORDER BY created_at").bind(id).all(),
  ]);
  const q = quyenSua(c.get("user"), s as unknown as PhieuSua);
  // 31/12/2026: phiếu SCVP — tình trạng đồng bộ Sửa chữa tại kho + Kho được xác nhận thay chưa
  const pa = s as { phuong_an: string | null; mien: string | null };
  const tkCuoi = (tk.results as { department_id: string; response_status: string; created_at: string }[]).filter((t) => t.department_id === "dept_scvp").pop();
  const db = pa.phuong_an === "scvp" ? await ketQuaSctk(c.env).catch(() => null) : null;
  const sctk = pa.phuong_an === "scvp" ? { ok_luc: db?.ok_luc ?? null, loi: !!db?.loi, thay: quyenThaySctk(c.get("user"), pa, tkCuoi) } : null;
  const coQuyenNhan = c.get("user").permissions.includes("*") || c.get("user").permissions.includes("giao_nhan:nhan");
  return c.json({ phieu: s, lien_ket: lk.results, tickets: tk.results, events: ev.results, attachments: at.results, sctk,
    sua: { duoc: coQuyenNhan && q.duoc, den: q.den, ly_do: q.ly_do ?? null, gio: GIO_SUA } });
});

export default giaoNhan;
