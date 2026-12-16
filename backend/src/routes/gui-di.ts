import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { sqlMien } from "../lib/mien";
import { mocMoLai } from "../lib/moLai";
import { goiHeGoc } from "../lib/heGoc";
import { ghiCoIn } from "../lib/coIn";
import { SQL_PXK_QUA_HAN, SQL_TR_QUA_HAN } from "../lib/quaHanGoc";

// GĐ2 "Kho gửi hàng đi" (10/12/2026, KE_HOACH_GD2.md). Hàng đợi = đơn hệ gốc TỰ ĐẨY sang (chốt G1, không làm API kéo mới):
//   TR-               app Bảo hành  — phiếu trả bảo hành: Đóng gói · Gửi (mã vận đơn) · Kết thúc không gửi · Kho xác nhận hộ
//   PXK- PMH- PCN- PTL- app Đặt LK  — phiếu xuất thường (loai_don ≠ tra_hang / tra_hang_qc): Đóng gói · Đang gửi KTV · Hàng trừ kho · Kho đã kết thúc
// Thao tác vẫn đi qua POST /api/shipments/:id/external-action (gọi hệ gốc trước, OK mới ghi). File này chỉ thêm danh sách, chi tiết, số đếm
// và "đánh dấu đã xử lý trên hệ gốc" (Kho bấm nút dự phòng bên hệ gốc mà hệ gốc không báo về — chốt G4).
const guiDi = new Hono<AppEnv>();
guiDi.use("*", requireAuth);

const QUYEN = ["shipments:handover", "shipments:read"];
export const SLA_GUI_GIO = 8; // B6 / L4 — SLA Kho gửi 8h (tính giờ đồng hồ, chưa trừ ngoài giờ làm việc)

// Điều kiện "đơn gửi đi": tiền tố + nguồn hệ ngoài + không lưu trữ + không phải nhánh nhận hàng trả của app Đặt LK.
export const LA_GUI_DI = `s.source_type = 'external_system' AND COALESCE(s.luu_tru, 0) = 0
  AND substr(s.order_code, 1, instr(s.order_code, '-') - 1) IN ('TR', 'PXK', 'PMH', 'PCN', 'PTL')
  AND NOT (json_valid(s.sender_info) AND COALESCE(json_extract(s.sender_info, '$.loai_don'), '') IN ('tra_hang', 'tra_hang_qc'))`;
// 14/12/2026 (E6): chỉ các bước SAU lần đơn được mở lại gần nhất (xem lib/moLai.ts).
export const HANH_DONG = `(SELECT group_concat(json_extract(e.data, '$.action'), ',') FROM shipment_events e WHERE e.shipment_id = s.id AND e.event_type = 'external_action'
  AND e.created_at > ${mocMoLai("s.id")})`;
export const TRANG_THAI_GUI = `CASE
  WHEN s.box_status = 'pending' THEN 'cho_gui'
  WHEN s.box_status = 'handed_over' AND (',' || COALESCE(hd, '') || ',') GLOB '*,kho_da_ket_thuc,*' THEN 'ket_thuc'
  WHEN s.box_status = 'handed_over' AND (',' || COALESCE(hd, '') || ',') GLOB '*,ket_thuc_khong_gui,*' THEN 'ket_thuc'
  WHEN s.box_status = 'handed_over' AND (',' || COALESCE(hd, '') || ',') GLOB '*,hang_tru_kho,*' THEN 'ket_thuc'
  WHEN s.box_status = 'handed_over' AND (',' || COALESCE(hd, '') || ',') GLOB '*,danh_dau_ket_thuc,*' THEN 'ket_thuc'
  WHEN s.box_status = 'handed_over' AND (',' || COALESCE(hd, '') || ',') GLOB '*,ktv_da_nhan,*' THEN 'ket_thuc'
  WHEN s.box_status = 'handed_over' THEN 'da_gui'
  WHEN s.box_status = 'cancelled' THEN 'da_huy'
  ELSE 'khac' END`;
// 16/12/2026 (menu "Tất cả" chia nhánh — quá hạn theo SLA hệ gốc): đơn CHỜ GỬI đã quá hạn
//   phiếu xuất app Đặt LK (PXK/PMH/PCN/PTL) → app Đặt LK đã ghi vi phạm bước kho_xuat (qua_han_goc)
//   phiếu TR- app Bảo hành → 16/12/2026: SLA bước 10 "Kho đóng gói & gửi trả" của app Bảo hành (giờ làm việc, kéo về qua_han_goc he = suachua);
//     khi chưa kéo được lần nào từ app Bảo hành (bảng chưa có dòng suachua) → giữ mốc tạm SLA_GUI_GIO (8h) tính từ lúc hệ gốc báo
export const sqlQuaHanGui = () => `(s.box_status = 'pending' AND (
  (s.order_code LIKE 'TR-%' AND (
    (EXISTS (SELECT 1 FROM qua_han_goc qb WHERE qb.he = 'suachua') AND ${SQL_TR_QUA_HAN})
    OR (NOT EXISTS (SELECT 1 FROM qua_han_goc qb WHERE qb.he = 'suachua') AND s.info_received_at < '${new Date(Date.now() - SLA_GUI_GIO * 3600_000).toISOString()}')))
  OR (s.order_code NOT LIKE 'TR-%' AND ${SQL_PXK_QUA_HAN})))`;
const COT = `s.id, s.order_code, s.export_slip_code, s.sender_name, s.sender_info, s.tracking_code, s.note, s.box_status,
  s.info_received_at, s.updated_at, s.mien, es.name AS he_goc, es.code AS he_goc_code,
  (SELECT COUNT(*) FROM attachments a WHERE a.shipment_id = s.id) AS so_anh, s.kho_da_in, s.kho_in_luc, s.kho_in_boi`;

// GET /?tu= — danh sách (mặc định 90 ngày theo giờ hệ gốc báo; tối đa 5000 dòng, lọc / sắp ở máy như Giao nhận).
guiDi.get("/", requirePermission(...QUYEN), async (c) => {
  const tu = c.req.query("tu") || new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
  const { results } = await c.env.DB.prepare(
    `WITH x AS (SELECT s.*, ${HANH_DONG} AS hd FROM shipments s WHERE ${LA_GUI_DI} AND (s.box_status = 'pending' OR s.info_received_at >= ?))
     SELECT ${COT}, s.hd AS hanh_dong, ${TRANG_THAI_GUI} AS trang_thai, CASE WHEN ${sqlQuaHanGui()} THEN 1 ELSE 0 END AS qua_han
       FROM x s LEFT JOIN external_systems es ON es.id = s.external_system_id
      ORDER BY s.info_received_at DESC LIMIT 5000`
  ).bind(tu).all();
  return c.json({ don: results, tu, sla_gio: SLA_GUI_GIO });
});

// GET /dem — số đếm menu + cảnh báo kênh đẩy (chốt G1: kênh đứt = hàng đợi trống mà không ai biết → báo khi hệ gốc im quá 24h).
guiDi.get("/dem", requirePermission(...QUYEN), async (c) => {
  const mocSla = new Date(Date.now() - SLA_GUI_GIO * 3600_000).toISOString();
  // 14/12/2026: số đếm theo miền tài khoản (+ đơn chưa rõ khu vực); tài khoản không đặt miền đếm cả 2.
  const m = sqlMien("s.mien", c.get("user").mien);
  const row = await c.env.DB.prepare(
    `SELECT COUNT(*) AS cho_gui, SUM(CASE WHEN s.info_received_at < ? THEN 1 ELSE 0 END) AS cho_gui_qua_8h,
            SUM(CASE WHEN COALESCE(s.kho_da_in, 0) = 0 THEN 1 ELSE 0 END) AS cho_in, SUM(CASE WHEN s.kho_da_in = 1 THEN 1 ELSE 0 END) AS da_in,
            SUM(CASE WHEN ${sqlQuaHanGui()} THEN 1 ELSE 0 END) AS ton_qua_han,
            (SELECT COUNT(*) FROM shipments s WHERE ${LA_GUI_DI} AND s.box_status = 'handed_over'
               AND NOT ((',' || COALESCE(${HANH_DONG}, '') || ',') GLOB '*,kho_da_ket_thuc,*' OR (',' || COALESCE(${HANH_DONG}, '') || ',') GLOB '*,ket_thuc_khong_gui,*'
                     OR (',' || COALESCE(${HANH_DONG}, '') || ',') GLOB '*,hang_tru_kho,*' OR (',' || COALESCE(${HANH_DONG}, '') || ',') GLOB '*,danh_dau_ket_thuc,*'
                     OR (',' || COALESCE(${HANH_DONG}, '') || ',') GLOB '*,ktv_da_nhan,*')${m.sql}) AS da_gui
       FROM shipments s WHERE ${LA_GUI_DI} AND s.box_status = 'pending'${m.sql}`
  ).bind(mocSla, ...m.binds, ...m.binds).first<{ cho_gui: number; cho_gui_qua_8h: number | null; cho_in: number | null; da_in: number | null; da_gui: number | null; ton_qua_han: number | null }>();
  const ht = await c.env.DB.prepare(
    "SELECT code, name, last_inbound_ok_at FROM external_systems WHERE code IN ('suachua', 'linh_kien_app') AND active = 1"
  ).all<{ code: string; name: string; last_inbound_ok_at: string | null }>();
  const moc24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  const kenhIm = ht.results.filter((h) => !h.last_inbound_ok_at || h.last_inbound_ok_at < moc24h);
  return c.json({ cho_gui: row?.cho_gui ?? 0, cho_gui_qua_8h: row?.cho_gui_qua_8h ?? 0,
    gd_ton: (row?.cho_gui ?? 0) + (row?.da_gui ?? 0), gd_ton_qua_han: row?.ton_qua_han ?? 0, cho_in: row?.cho_in ?? 0, da_in: row?.da_in ?? 0, da_gui: row?.da_gui ?? 0, kenh_im: kenhIm });
});

// POST /da-in { ids[], da_in } — 15/12/2026: Kho đánh dấu "Đã in phiếu" / "Chưa in" (chọn nhiều). Đồng bộ 2 chiều: báo hệ gốc TRƯỚC
// (TR- → app Bảo hành /phieu-tra/:id/kho-in; PXK-/PMH-/PCN-/PTL- → app Đặt LK /phieu-xuat-kho/:id/da-in-phieu), hệ gốc nhận mới ghi khovan.
// Chỉ đơn đang chờ Kho gửi (box_status pending). Trả từng phiếu ok / lỗi.
guiDi.post("/da-in", requirePermission("shipments:handover"), async (c) => {
  const user = c.get("user");
  const p = z.object({ ids: z.array(z.string()).min(1).max(100), da_in: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!p.success) return c.json({ error: "Dữ liệu không hợp lệ" }, 422);
  const nguoi = user.name ?? user.email;
  const kq: { id: string; order_code?: string; ok: boolean; loi?: string }[] = [];
  for (const id of [...new Set(p.data.ids)]) {
    const s = await c.env.DB.prepare(`SELECT s.id, s.order_code, s.box_status, s.kho_da_in FROM shipments s WHERE s.id = ? AND ${LA_GUI_DI}`).bind(id)
      .first<{ id: string; order_code: string; box_status: string; kho_da_in: number | null }>();
    if (!s) { kq.push({ id, ok: false, loi: "Không tìm thấy đơn gửi đi" }); continue; }
    if (s.box_status !== "pending") { kq.push({ id, order_code: s.order_code, ok: false, loi: "Đơn không còn chờ Kho gửi" }); continue; }
    if (!!s.kho_da_in === p.data.da_in) { kq.push({ id, order_code: s.order_code, ok: true }); continue; }
    const laTra = s.order_code.startsWith("TR-");
    const r = await goiHeGoc(c.env, laTra ? "suachua" : "linhkien", "POST",
      laTra ? `/phieu-tra/${encodeURIComponent(s.order_code)}/kho-in` : `/phieu-xuat-kho/${encodeURIComponent(s.order_code)}/da-in-phieu`,
      laTra ? { da_in: p.data.da_in, actor_label: user.email } : { da_in: p.data.da_in });
    if (!r.ok) { kq.push({ id, order_code: s.order_code, ok: false, loi: r.thongBao }); continue; }
    await ghiCoIn(c.env.DB, s.id, p.data.da_in, nguoi, user.id);
    kq.push({ id, order_code: s.order_code, ok: true });
  }
  return c.json({ ket_qua: kq, ok: kq.filter((x) => x.ok).length, loi: kq.filter((x) => !x.ok).length });
});

// GET /:id — chi tiết 1 đơn gửi đi (+ nhật ký, ảnh).
guiDi.get("/:id", requirePermission(...QUYEN), async (c) => {
  const id = c.req.param("id");
  const don = await c.env.DB.prepare(
    `WITH x AS (SELECT s.*, ${HANH_DONG} AS hd FROM shipments s WHERE s.id = ? AND ${LA_GUI_DI})
     SELECT ${COT}, s.hd AS hanh_dong, ${TRANG_THAI_GUI} AS trang_thai, CASE WHEN ${sqlQuaHanGui()} THEN 1 ELSE 0 END AS qua_han FROM x s LEFT JOIN external_systems es ON es.id = s.external_system_id`
  ).bind(id).first();
  if (!don) return c.json({ error: "Không tìm thấy đơn gửi đi" }, 404);
  const [items, events, attachments] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM shipment_items WHERE shipment_id = ? ORDER BY rowid").bind(id).all(),
    c.env.DB.prepare(
      `SELECT e.id, e.event_type, e.data, e.created_at, e.actor_label, u.name AS actor_name, u.email AS actor_email
         FROM shipment_events e LEFT JOIN users u ON u.id = e.actor_user_id WHERE e.shipment_id = ? ORDER BY e.created_at`
    ).bind(id).all(),
    c.env.DB.prepare("SELECT id, drive_view_url, file_name, created_at FROM attachments WHERE shipment_id = ? ORDER BY created_at").bind(id).all(),
  ]);
  return c.json({ don, items: items.results, events: events.results, attachments: attachments.results, sla_gio: SLA_GUI_GIO });
});

// POST /:id/danh-dau — Kho đã bấm trên hệ gốc (nút dự phòng) mà hệ gốc không báo về: ghi nhận tay, bắt buộc ghi chú.
// Không gọi hệ gốc (hệ gốc đã ở trạng thái sau — gọi lại sẽ bị WRONG_STATE).
const danhDauSchema = z.object({ ket_qua: z.enum(["da_gui", "ket_thuc"]), ghi_chu: z.string().trim().min(1).max(500), tracking_code: z.string().trim().max(100).optional() });
guiDi.post("/:id/danh-dau", requirePermission("shipments:handover"), async (c) => {
  const id = c.req.param("id");
  const user = c.get("user");
  const parsed = danhDauSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Nhập ghi chú (vd: đã gửi trên app gốc lúc mấy giờ, ai gửi)" }, 400);
  const b = parsed.data;
  const s = await c.env.DB.prepare(`SELECT s.id, s.box_status FROM shipments s WHERE s.id = ? AND ${LA_GUI_DI}`).bind(id).first<{ id: string; box_status: string }>();
  if (!s) return c.json({ error: "Không tìm thấy đơn gửi đi" }, 404);
  if (b.ket_qua === "da_gui" && s.box_status !== "pending") return c.json({ error: "Đơn không còn ở trạng thái Chờ gửi" }, 409);
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE shipments SET box_status = 'handed_over', tracking_code = COALESCE(?, tracking_code), updated_at = ? WHERE id = ?")
      .bind(b.tracking_code || null, now, id),
    c.env.DB.prepare("INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, data, created_at) VALUES (?, ?, 'external_action', ?, ?, ?)")
      .bind(nanoid(), id, user.id, JSON.stringify({ action: b.ket_qua === "da_gui" ? "danh_dau_da_gui" : "danh_dau_ket_thuc", note: b.ghi_chu, tracking_code: b.tracking_code ?? null }), now),
  ]);
  return c.json({ ok: true });
});

export default guiDi;
