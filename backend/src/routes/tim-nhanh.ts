import { Hono } from "hono";
import type { AppEnv } from "../types";
import { requireAuth } from "../lib/auth-middleware";
import { LA_GUI_DI, HANH_DONG, TRANG_THAI_GUI } from "./gui-di";
import { TRANG_THAI_TONG } from "./giao-nhan";

// TÌM NHANH TOÀN HỆ THỐNG (14/12/2026) — ô tìm trên thanh trên. Trước đây ô này chỉ lọc bảng của màn đang mở
// (vd đứng ở Giao nhận / Tổng quan gõ "PMH-004305" không ra vì phiếu xuất nằm ở Gửi đi).
// Tìm chuỗi con (không phân biệt hoa thường) theo: mã phiếu, PXK, mã vận đơn, mã AppSheet, mã gốc liên kết (BH- / TR- / TRA- / 3TDO-),
// tên người gửi / người nhận. Mỗi kết quả xếp vào 1 nhóm theo màn sẽ mở: giao_nhan → /giao-nhan/:id, gui_di → /gui-di/:id, don_hang → /shipments/:id.
// Chỉ trả nhóm mà tài khoản có quyền xem (cùng quyền với API danh sách của màn đó). Tối đa 20 dòng, khớp đúng mã lên đầu rồi mới nhất trước.
const timNhanh = new Hono<AppEnv>();
timNhanh.use("*", requireAuth);

const QUYEN_GN = ["giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp"];
const QUYEN_GUI = ["shipments:handover", "shipments:read"];
const QUYEN_DON = ["shipments:read"];

const LA_GN = `s.source_type IN ('giao_nhan', 'appsheet')`;

timNhanh.get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  if (q.length < 3) return c.json({ ket_qua: [] });
  const user = c.get("user");
  const co = (ds: string[]) => user.permissions.includes("*") || ds.some((p) => user.permissions.includes(p));
  const xemGN = co(QUYEN_GN), xemGui = co(QUYEN_GUI), xemDon = co(QUYEN_DON);
  if (!xemGN && !xemGui && !xemDon) return c.json({ ket_qua: [] });

  const like = `%${q.replace(/[!%_]/g, (m) => "!" + m)}%`;
  const loai = `CASE WHEN ${LA_GN} THEN 'giao_nhan' WHEN ${LA_GUI_DI} THEN 'gui_di' ELSE 'don_hang' END`;
  const nhom: string[] = [];
  if (xemGN) nhom.push("'giao_nhan'");
  if (xemGui) nhom.push("'gui_di'");
  if (xemDon) nhom.push("'don_hang'");

  const { results } = await c.env.DB.prepare(
    `WITH x AS (
       SELECT s.id, s.order_code, s.appsheet_id, s.export_slip_code, s.tracking_code, s.sender_name, s.receiver_name,
              s.box_status, s.mien, s.created_at, ${loai} AS loai,
              (SELECT l.ma_goc FROM phieu_lien_ket l WHERE l.shipment_id = s.id AND l.ma_goc LIKE ?1 ESCAPE '!' LIMIT 1) AS ma_lien_ket
         FROM shipments s
        WHERE s.order_code LIKE ?1 ESCAPE '!' OR s.export_slip_code LIKE ?1 ESCAPE '!' OR s.tracking_code LIKE ?1 ESCAPE '!'
           OR s.appsheet_id LIKE ?1 ESCAPE '!' OR s.sender_name LIKE ?1 ESCAPE '!' OR s.receiver_name LIKE ?1 ESCAPE '!'
           OR s.id IN (SELECT l.shipment_id FROM phieu_lien_ket l WHERE l.ma_goc LIKE ?1 ESCAPE '!')
     ), y AS (
       SELECT x.*, ${HANH_DONG.replace(/s\.id/g, "x.id")} AS hd,
              (UPPER(x.order_code) = UPPER(?2) OR UPPER(COALESCE(x.export_slip_code, '')) = UPPER(?2)
                 OR UPPER(COALESCE(x.appsheet_id, '')) = UPPER(?2) OR UPPER(COALESCE(x.tracking_code, '')) = UPPER(?2)
                 OR UPPER(COALESCE(x.ma_lien_ket, '')) = UPPER(?2)) AS khop
         FROM x WHERE x.loai IN (${nhom.join(", ")})
        ORDER BY khop DESC, x.created_at DESC LIMIT 20
     )
     SELECT y.id, y.order_code, y.appsheet_id, y.export_slip_code, y.tracking_code, y.sender_name, y.receiver_name,
            y.box_status, y.mien, y.created_at, y.loai, y.ma_lien_ket,
            CASE WHEN y.loai = 'gui_di' THEN (SELECT ${TRANG_THAI_GUI.replace(/\bs\./g, "z.")} FROM (SELECT y.box_status AS box_status, y.hd AS hd) z)
                 WHEN y.loai = 'giao_nhan' THEN (SELECT ${TRANG_THAI_TONG} FROM shipments s WHERE s.id = y.id)
                 ELSE y.box_status END AS trang_thai
       FROM y ORDER BY y.khop DESC, y.created_at DESC`
  ).bind(like, q).all();
  return c.json({ ket_qua: results });
});

export default timNhanh;
