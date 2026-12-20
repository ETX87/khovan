import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv, DepartmentRow } from "../types";
import { requireDepartmentApiKey } from "../lib/auth-middleware";
import { MOC_DUNG_THAT } from "../lib/giaoNhan";
import { chayNen, baoNguoiNhanPhieu } from "../lib/thongBao";

// Cổng SCVP cho hệ thống của Giám đốc (20/12/2026 — chủ hệ thống: "các đơn kho gửi nv sửa chữa tiếp nhận, sẽ đẩy đơn sang hệ
// thống của giám đốc qua api và chờ bên giám đốc tiếp nhận phản hồi. chúng ta cần làm sẵn cổng và key").
// Chốt: chỉ phiếu Giao nhận phương án "Giao KTV SCVP"; bên Giám đốc TỰ KÉO (không webhook); kèm link ảnh Drive;
// xác nhận được ở CẢ HAI nơi (API này + nút KTV SCVP trên khovan) — bên nào làm trước thắng, bên sau nhận "đã xử lý".
// Khoá = api_key của phòng ban "KTV SCVP" (dept_scvp, Cài đặt › Phòng ban › Đổi khoá). Tài liệu: TAI_LIEU_API_SCVP.html.
const DEPT = "dept_scvp";
const scvpApi = new Hono<AppEnv & { Variables: { department: DepartmentRow } }>();

scvpApi.use("*", requireDepartmentApiKey, async (c, next) => {
  if (c.get("department").id !== DEPT) return c.json({ error: "Khoá này không dùng cho cổng SCVP", ma: "SAI_KHOA" }, 403);
  await next();
});

const TRANG_THAI: Record<string, string> = { pending: "cho_xu_ly", acknowledged: "da_xac_nhan", rejected: "tu_choi", delivered: "da_xac_nhan" };
const LOC_TRANG_THAI: Record<string, string[]> = {
  cho_xu_ly: ["pending"], da_xac_nhan: ["acknowledged", "delivered"], tu_choi: ["rejected"],
  tat_ca: ["pending", "acknowledged", "delivered", "rejected"],
};
const NHAN = {
  loai_doi_tuong: { ktv: "KTV", doi_tac: "Đối tác", khach_le: "Khách lẻ" } as Record<string, string>,
  goods_type: { may: "Máy", linh_kien: "Linh kiện" } as Record<string, string>,
  item_condition: { cu: "Cũ", moi: "Mới", xac: "Xác" } as Record<string, string>,
};

const COT = `s.id, s.order_code, s.created_at, s.goods_received_at, s.mien, s.loai_doi_tuong, s.sender_name, s.sender_ma, s.sender_email,
  s.nguoi_gui_chua_xd, s.goods_type, s.item_condition, s.so_thung, s.carrier_name, s.tracking_code, s.po_eo_code, s.inquiry_code, s.note,
  b.name AS brand_name, p.name AS partner_name, u.name AS nguoi_nhan_ten, u.email AS nguoi_nhan_email,
  t.id AS ticket_id, t.response_status, t.response_note, t.responded_at, t.responded_by, t.ma_xac_nhan, t.updated_at AS ticket_updated_at, t.created_at AS ticket_created_at`;
const TU = `FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id
  LEFT JOIN brands b ON b.id = s.brand_id LEFT JOIN partners p ON p.id = s.partner_id LEFT JOIN users u ON u.id = s.goods_received_by`;
// Chỉ phiếu từ ngày khovan dùng thật (07/12/2026) — phiếu AppSheet cũ không đẩy sang.
const DK = `t.department_id = '${DEPT}' AND s.phuong_an = 'scvp' AND s.created_at >= '${MOC_DUNG_THAT}'`;

type Dong = Record<string, any>;
type Anh = { id: string; shipment_id: string; drive_file_id: string | null; drive_view_url: string | null; file_name: string | null; mime_type: string | null; created_at: string };

function boAnh(a: Anh) {
  const fid = a.drive_file_id;
  return {
    ten: a.file_name, loai: a.mime_type, luc: a.created_at,
    link_xem: a.drive_view_url ?? (fid ? `https://drive.google.com/file/d/${fid}/view` : null),
    link_anh: fid ? `https://drive.google.com/thumbnail?id=${fid}&sz=w1600` : null,
  };
}

function boPhieu(r: Dong, anh: Anh[]) {
  return {
    ma_phieu: r.order_code,
    id: r.id,
    trang_thai: TRANG_THAI[r.response_status] ?? r.response_status,
    kho_giao_luc: r.ticket_created_at,
    kho_nhan_hang_luc: r.goods_received_at ?? r.created_at,
    khu_vuc: r.mien,
    nguoi_nhan_kho: { ten: r.nguoi_nhan_ten, email: r.nguoi_nhan_email },
    nguoi_gui: {
      loai: r.loai_doi_tuong, loai_nhan: NHAN.loai_doi_tuong[r.loai_doi_tuong] ?? r.loai_doi_tuong,
      ten: r.sender_name, ma_ktv: r.sender_ma, email: r.sender_email, doi_tac: r.partner_name,
      chua_xac_dinh: !!r.nguoi_gui_chua_xd,
    },
    hang: {
      loai: r.goods_type, loai_nhan: NHAN.goods_type[r.goods_type] ?? r.goods_type,
      tinh_trang: r.item_condition, tinh_trang_nhan: NHAN.item_condition[r.item_condition] ?? r.item_condition,
      nhan_hang: r.brand_name, so_thung: r.so_thung,
    },
    van_chuyen: { don_vi: r.carrier_name, ma_van_don: r.tracking_code },
    ma_po_eo: r.po_eo_code,
    ma_yeu_cau: r.inquiry_code ? String(r.inquiry_code).split(",").map((x: string) => x.trim()).filter(Boolean) : [],
    ghi_chu_kho: r.note,
    anh: anh.map(boAnh),
    phan_hoi: r.response_status === "pending" ? null : {
      ket_qua: r.response_status === "rejected" ? "tu_choi" : "xac_nhan",
      ghi_chu: r.response_note, nguoi: r.responded_by, luc: r.responded_at, ma_tham_chieu: r.ma_xac_nhan,
    },
    cap_nhat_luc: r.ticket_updated_at,
  };
}

async function dsAnh(db: D1Database, ids: string[]): Promise<Map<string, Anh[]>> {
  const m = new Map<string, Anh[]>();
  if (!ids.length) return m;
  const { results } = await db.prepare(
    "SELECT id, shipment_id, drive_file_id, drive_view_url, file_name, mime_type, created_at FROM attachments WHERE shipment_id IN (SELECT value FROM json_each(?)) ORDER BY created_at"
  ).bind(JSON.stringify(ids)).all<Anh>();
  for (const a of results ?? []) m.set(a.shipment_id, [...(m.get(a.shipment_id) ?? []), a]);
  return m;
}

async function motPhieu(db: D1Database, ma: string): Promise<Dong | null> {
  return db.prepare(`SELECT ${COT} ${TU} WHERE ${DK} AND (UPPER(s.order_code) = ? OR s.id = ?) ORDER BY t.created_at DESC LIMIT 1`)
    .bind(ma.toUpperCase(), ma).first<Dong>();
}

// GET /ping — kiểm tra khoá + kết nối
scvpApi.get("/ping", (c) => c.json({ ok: true, he_thong: "khovan", cong: "scvp", phien_ban: c.env.APP_VERSION, luc: new Date().toISOString() }));

// GET /phieu?trang_thai=cho_xu_ly|da_xac_nhan|tu_choi|tat_ca&cap_nhat_tu=ISO&limit=50&offset=0
scvpApi.get("/phieu", async (c) => {
  const tt = c.req.query("trang_thai") || "cho_xu_ly";
  const loc = LOC_TRANG_THAI[tt];
  if (!loc) return c.json({ error: "trang_thai phải là cho_xu_ly | da_xac_nhan | tu_choi | tat_ca", ma: "SAI_THAM_SO" }, 400);
  const tu = c.req.query("cap_nhat_tu");
  if (tu && Number.isNaN(Date.parse(tu))) return c.json({ error: "cap_nhat_tu phải là ngày giờ ISO 8601", ma: "SAI_THAM_SO" }, 400);
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 50, 1), 200);
  const offset = Math.max(Number(c.req.query("offset")) || 0, 0);
  const where = `${DK} AND t.response_status IN (SELECT value FROM json_each(?))${tu ? " AND t.updated_at >= ?" : ""}`;
  const thamSo: unknown[] = [JSON.stringify(loc), ...(tu ? [new Date(tu).toISOString()] : [])];
  const [ds, dem] = await Promise.all([
    c.env.DB.prepare(`SELECT ${COT} ${TU} WHERE ${where} ORDER BY t.updated_at ASC, t.id ASC LIMIT ? OFFSET ?`).bind(...thamSo, limit, offset).all<Dong>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n ${TU} WHERE ${where}`).bind(...thamSo).first<{ n: number }>(),
  ]);
  const rows = ds.results ?? [];
  const anh = await dsAnh(c.env.DB, rows.map((r) => r.id));
  return c.json({ tong: dem?.n ?? 0, limit, offset, phieu: rows.map((r) => boPhieu(r, anh.get(r.id) ?? [])) });
});

// GET /phieu/:ma — 1 phiếu theo mã GN-… (hoặc id)
scvpApi.get("/phieu/:ma", async (c) => {
  const r = await motPhieu(c.env.DB, c.req.param("ma"));
  if (!r) return c.json({ error: "Không tìm thấy phiếu SCVP", ma: "KHONG_TIM_THAY" }, 404);
  const anh = await dsAnh(c.env.DB, [r.id]);
  return c.json({ phieu: boPhieu(r, anh.get(r.id) ?? []) });
});

const phanHoiSchema = z.object({
  ket_qua: z.enum(["xac_nhan", "tu_choi"]),
  ghi_chu: z.string().max(1000).optional(),
  nguoi_xu_ly: z.object({ ten: z.string().trim().min(1).max(200), email: z.string().trim().max(200).optional() }),
  ma_tham_chieu: z.string().trim().max(300).optional(),
  /** Bắt buộc khi xác nhận phiếu có nguoi_gui.chua_xac_dinh = true */
  nguoi_gui: z.object({
    loai: z.enum(["ktv", "doi_tac", "khach_le"]),
    ten: z.string().trim().min(1).max(200),
    ma_ktv: z.string().trim().max(100).optional(),
  }).optional(),
});

// POST /phieu/:ma/phan-hoi — Giám đốc / NV sửa chữa tiếp nhận (xac_nhan) hoặc từ chối (tu_choi, bắt buộc ghi_chu)
scvpApi.post("/phieu/:ma/phan-hoi", async (c) => {
  const p = phanHoiSchema.safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "Dữ liệu chưa hợp lệ", ma: "SAI_DU_LIEU", chi_tiet: p.error.flatten() }, 422);
  const b = p.data;
  const r = await motPhieu(c.env.DB, c.req.param("ma"));
  if (!r) return c.json({ error: "Không tìm thấy phiếu SCVP", ma: "KHONG_TIM_THAY" }, 404);

  const status = b.ket_qua === "xac_nhan" ? "acknowledged" : "rejected";
  if (r.response_status !== "pending") {
    const cung = TRANG_THAI[r.response_status] === (b.ket_qua === "xac_nhan" ? "da_xac_nhan" : "tu_choi");
    // Gọi lặp cùng kết quả (mạng chập chờn, gửi lại) → coi như thành công, không ghi thêm.
    if (cung) return c.json({ success: true, da_xu_ly_truoc: true, phieu: boPhieu(r, []) });
    return c.json({ error: `Phiếu đã được xử lý trước đó (${r.response_status === "rejected" ? "từ chối" : "xác nhận"} bởi ${r.responded_by ?? "—"})`, ma: "DA_XU_LY", phieu: boPhieu(r, []) }, 409);
  }
  if (b.ket_qua === "tu_choi" && !b.ghi_chu?.trim()) return c.json({ error: "Từ chối: bắt buộc ghi_chu (lý do)", ma: "THIEU_LY_DO" }, 422);
  const ng = b.ket_qua === "xac_nhan" && r.nguoi_gui_chua_xd ? b.nguoi_gui : undefined;
  if (b.ket_qua === "xac_nhan" && r.nguoi_gui_chua_xd) {
    if (!ng) return c.json({ error: "Phiếu chưa xác định người gửi — gửi kèm nguoi_gui {loai, ten, ma_ktv} khi xác nhận", ma: "CHUA_XD_NGUOI_GUI" }, 422);
    if (ng.loai === "ktv" && !ng.ma_ktv) return c.json({ error: "Người gửi là KTV: bắt buộc ma_ktv", ma: "CHUA_XD_NGUOI_GUI" }, 422);
    if (ng.ten === "Chưa xác định") return c.json({ error: "Chọn người gửi cụ thể", ma: "CHUA_XD_NGUOI_GUI" }, 422);
  }

  const now = new Date().toISOString();
  const nguoi = `${b.nguoi_xu_ly.ten}${b.nguoi_xu_ly.email ? ` · ${b.nguoi_xu_ly.email}` : ""} (hệ Giám đốc)`;
  const u = await c.env.DB.prepare(
    `UPDATE handover_tickets SET response_status = ?, ma_xac_nhan = ?, response_note = ?, responded_at = ?, responded_by = ?, updated_at = ?
      WHERE id = ? AND response_status = 'pending'`
  ).bind(status, b.ma_tham_chieu || null, b.ghi_chu?.trim() || null, now, nguoi, now, r.ticket_id).run();
  if (!u.meta.changes) {
    // Bên khovan (KTV SCVP) vừa bấm trước trong tích tắc — trả trạng thái mới nhất.
    const moi = await motPhieu(c.env.DB, r.id);
    return c.json({ error: "Phiếu vừa được xử lý ở khovan", ma: "DA_XU_LY", phieu: moi ? boPhieu(moi, []) : null }, 409);
  }
  const lenh = [
    c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) VALUES (?, ?, 'ticket_response', ?, ?, ?)")
      .bind(nanoid(), r.id, `Hệ Giám đốc: ${b.nguoi_xu_ly.ten}`,
        JSON.stringify({ kenh: "api_scvp", ket_qua: b.ket_qua, ghi_chu: b.ghi_chu ?? null, nguoi_xu_ly: b.nguoi_xu_ly, ma_tham_chieu: b.ma_tham_chieu ?? null }), now),
  ];
  if (ng) {
    const ma = ng.loai === "ktv" ? ng.ma_ktv! : null;
    lenh.push(
      c.env.DB.prepare("UPDATE shipments SET loai_doi_tuong = ?, sender_name = ?, sender_ma = ?, nguoi_gui_chua_xd = 0, updated_at = ? WHERE id = ?")
        .bind(ng.loai, ng.ten, ma, now, r.id),
      c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) VALUES (?, ?, 'xac_dinh_nguoi_gui', ?, ?, ?)")
        .bind(nanoid(), r.id, `Hệ Giám đốc: ${b.nguoi_xu_ly.ten}`, JSON.stringify({ nguon: "api_scvp", loai_doi_tuong: ng.loai, sender_name: ng.ten, sender_ma: ma }), now),
    );
  }
  await c.env.DB.batch(lenh);
  if (b.ket_qua === "tu_choi") {
    chayNen(c.executionCtx, baoNguoiNhanPhieu(c.env, r.id, "SCVP (hệ Giám đốc) từ chối phiếu", `${b.nguoi_xu_ly.ten}: ${b.ghi_chu?.trim() ?? ""}`, "tu-choi"));
  }
  const moi = await motPhieu(c.env.DB, r.id);
  return c.json({ success: true, da_xu_ly_truoc: false, phieu: moi ? boPhieu(moi, []) : null });
});

export default scvpApi;
