import { nanoid } from "nanoid";
import type { Env, SessionUser } from "../types";
import { goiHeGoc } from "./heGoc";
import { lanKeoBh } from "./quaHanGoc";
import { MOC_DUNG_THAT } from "./giaoNhan";

// GIẢI TRÌNH TỒN / QUÁ SLA (16/12/2026 — chủ hệ thống: "kéo toàn bộ SLA và cảnh báo giải trình tồn từ các hệ thống liên kết với app kho vận về,
// logic tương tự các hệ thống đó, yêu cầu nhân viên và các vai trò giải trình lý do tồn và quá sla"; chốt: ghi NGƯỢC về hệ gốc, CHẶN thao tác
// tiếp khi quá SLA chưa giải trình, vai trò Kho + Kế toán + SCVP; GS giải trình trên app Đặt LK — khovan chỉ hiện).
// 3 nguồn "việc giải trình", gom thành 1 danh sách:
//   linhkien — vi phạm SLA app Đặt LK (qua_han_goc he = linhkien): Kho = kho_thieu / kho_xuat / th_kho; GS = gs_xac_nhan_may (chỉ xem).
//             Trạng thái + hạn giải trình do app Đặt LK quyết ("Cho giai trinh" → hết hạn → "Ton CEO", không giải trình được nữa).
//   suachua  — bước chủ Kho app Bảo hành (qua_han_goc he = suachua, qua_han = 1): 2 Kho tiếp nhận thùng, 10 Kho gửi trả, 11B khiếu nại VC.
//   khovan   — Kế toán / SCVP xác nhận phiếu giao nhận quá 24h (bước của chính khovan, giải trình lưu giai_trinh_kv).
// Mọi giải trình nhập ở khovan ghi thêm 1 dòng giai_trinh_kv; gửi hệ gốc thành công → đổi ngay trạng thái bản sao (mở khoá thao tác ngay).

export type He = "linhkien" | "suachua" | "khovan";
export type Ai = "kho" | "ke_toan" | "scvp" | "gs";
export type TrangThaiGt = "cho" | "da" | "ton_ceo";
export interface ViecGt {
  key: string; he: He; buoc: string; ten_buoc: string; so_buoc: string | null; ma: string; shipment_id: string | null;
  tu: string | null; han: string | null; qua_gio: number | null; trang_thai: TrangThaiGt; han_gt: string | null;
  gt_ly_do: string | null; gt_nguoi: string | null; gt_luc: string | null; mien: string | null; ai: Ai; duoc_gt: boolean;
  vp_id: number | null; gt_type: string | null; gt_id: string | null;
}

export const SLA_KHOVAN_GIO = 24; // Kế toán / SCVP — luật "Chờ xác nhận > 24h" sẵn có (giờ đồng hồ)
const TEN_BUOC_LK: Record<string, string> = {
  kho_thieu: "Kho tiếp nhận thiếu hàng", kho_xuat: "Kho xuất hàng", th_kho: "Kho xác nhận (trả hàng)", gs_xac_nhan_may: "GS xác nhận máy từ kho",
};
const AI_LK: Record<string, Ai> = { kho_thieu: "kho", kho_xuat: "kho", th_kho: "kho", gs_xac_nhan_may: "gs" };
export const TEN_HE: Record<He, string> = { linhkien: "App Đặt LK", suachua: "App Bảo hành", khovan: "Kho vận" };

const coQuyen = (u: SessionUser, ...p: string[]) => u.permissions.includes("*") || p.some((x) => u.permissions.includes(x));
export const laKho = (u: SessionUser) => coQuyen(u, "giao_nhan:nhan", "shipments:handover", "thieu_hang:xu_ly");
export function aiCuaToi(u: SessionUser): Ai[] {
  const r: Ai[] = [];
  if (laKho(u)) r.push("kho");
  if (coQuyen(u, "giao_nhan:xac_nhan_ke_toan")) r.push("ke_toan");
  if (coQuyen(u, "giao_nhan:xac_nhan_scvp")) r.push("scvp");
  if (u.permissions.includes("*")) r.push("gs");
  return r;
}
/** Được giải trình việc này trên khovan (GS: không — giải trình trên app Đặt LK; app Đặt LK bản cũ chưa gửi id vi phạm: không). */
const duocGt = (u: SessionUser, v: Pick<ViecGt, "ai" | "he" | "vp_id" | "gt_id" | "trang_thai">) =>
  v.trang_thai === "cho" && v.ai !== "gs" && aiCuaToi(u).includes(v.ai) && (v.he !== "linhkien" || v.vp_id != null) && (v.he !== "suachua" || !!v.gt_id);

const SQL_SHIP = (cot: string) => `(SELECT s.id FROM shipments s WHERE s.order_code = ${cot} OR UPPER(COALESCE(s.export_slip_code, '')) = ${cot} ORDER BY s.created_at DESC LIMIT 1)`;

/** Mọi việc giải trình còn mở (cả đã giải trình / Tồn CEO — để hiện), lọc theo miền tài khoản. dsMa: chỉ các mã này (chặn thao tác). */
export async function dsViec(env: Env, u: SessionUser, opt: { chiCuaToi?: boolean; ma?: string[]; shipmentId?: string } = {}): Promise<ViecGt[]> {
  const moc24 = new Date(Date.now() - SLA_KHOVAN_GIO * 3600_000).toISOString();
  const maF = opt.ma?.length ? ` AND q.ma IN (SELECT value FROM json_each(?))` : "";
  const maB = opt.ma?.length ? [JSON.stringify(opt.ma.map((x) => x.toUpperCase()))] : [];
  const [goc, kv] = await Promise.all([
    env.DB.prepare(
      `SELECT q.*, COALESCE(q.mien, (SELECT s.mien FROM shipments s WHERE s.id = q.khovan_id), (SELECT s.mien FROM shipments s WHERE s.order_code = q.ma OR UPPER(COALESCE(s.export_slip_code,'')) = q.ma LIMIT 1),
              (SELECT th.mien FROM thieu_hang th WHERE th.ma = q.ma LIMIT 1)) AS mien_tinh,
              COALESCE(q.khovan_id, ${SQL_SHIP("q.ma")}) AS shipment_id
         FROM qua_han_goc q
        WHERE ((q.he = 'linhkien' AND q.buoc IN ('kho_thieu', 'kho_xuat', 'th_kho', 'gs_xac_nhan_may'))
            OR (q.he = 'suachua' AND (q.qua_han = 1 OR q.gt_trang_thai = 'da') AND q.gt_trang_thai IS NOT NULL))${maF}`
    ).bind(...maB).all<Record<string, unknown>>(),
    env.DB.prepare(
      `SELECT s.id AS shipment_id, COALESCE(s.appsheet_id, s.order_code) AS ma, s.mien, t.department_id, t.created_at AS tu,
              (SELECT g.ly_do FROM giai_trinh_kv g WHERE g.shipment_id = s.id AND g.buoc = CASE t.department_id WHEN 'dept_ke_toan' THEN 'kt_xac_nhan' ELSE 'scvp_xac_nhan' END
                 AND g.ket_qua = 'ok' AND g.luc >= t.created_at ORDER BY g.luc DESC LIMIT 1) AS gt_ly_do,
              (SELECT g.nguoi_ten || ' · ' || g.nguoi_email FROM giai_trinh_kv g WHERE g.shipment_id = s.id AND g.buoc = CASE t.department_id WHEN 'dept_ke_toan' THEN 'kt_xac_nhan' ELSE 'scvp_xac_nhan' END
                 AND g.ket_qua = 'ok' AND g.luc >= t.created_at ORDER BY g.luc DESC LIMIT 1) AS gt_nguoi,
              (SELECT g.luc FROM giai_trinh_kv g WHERE g.shipment_id = s.id AND g.buoc = CASE t.department_id WHEN 'dept_ke_toan' THEN 'kt_xac_nhan' ELSE 'scvp_xac_nhan' END
                 AND g.ket_qua = 'ok' AND g.luc >= t.created_at ORDER BY g.luc DESC LIMIT 1) AS gt_luc
         FROM handover_tickets t JOIN shipments s ON s.id = t.shipment_id
        WHERE t.response_status = 'pending' AND t.department_id IN ('dept_ke_toan', 'dept_scvp') AND t.created_at < ?
          AND (s.source_type = 'giao_nhan' OR (s.source_type = 'appsheet' AND s.created_at >= ?))${opt.shipmentId ? " AND s.id = ?" : ""}`
    ).bind(moc24, MOC_DUNG_THAT, ...(opt.shipmentId ? [opt.shipmentId] : [])).all<Record<string, unknown>>(),
  ]);
  const out: ViecGt[] = [];
  for (const q of goc.results) {
    const he = q.he as He, buoc = String(q.buoc);
    const ai: Ai = he === "suachua" ? "kho" : AI_LK[buoc] ?? "kho";
    const v: ViecGt = {
      key: `${he}:${buoc}:${q.ma}`, he, buoc, ten_buoc: String(q.ten_buoc ?? TEN_BUOC_LK[buoc] ?? buoc), so_buoc: (q.so_buoc as string) ?? null,
      ma: String(q.ma), shipment_id: (q.shipment_id as string) ?? null, tu: (q.moc_vao as string) ?? null, han: (q.han as string) ?? null,
      qua_gio: (q.qua_gio as number) ?? null, trang_thai: ((q.gt_trang_thai as TrangThaiGt) ?? "cho"), han_gt: (q.han_gt as string) ?? null,
      gt_ly_do: (q.gt_ly_do as string) ?? null, gt_nguoi: (q.gt_nguoi as string) ?? null, gt_luc: (q.gt_luc as string) ?? null,
      mien: (q.mien_tinh as string) ?? null, ai, duoc_gt: false, vp_id: (q.vp_id as number) ?? null, gt_type: (q.gt_type as string) ?? null, gt_id: (q.gt_id as string) ?? null,
    };
    if (opt.shipmentId && v.shipment_id !== opt.shipmentId) continue;
    out.push(v);
  }
  if (!opt.ma?.length || opt.shipmentId) {
    for (const r of kv.results) {
      const ai: Ai = r.department_id === "dept_ke_toan" ? "ke_toan" : "scvp";
      const buoc = ai === "ke_toan" ? "kt_xac_nhan" : "scvp_xac_nhan";
      const da = !!r.gt_luc;
      out.push({
        key: `khovan:${buoc}:${r.ma}`, he: "khovan", buoc, ten_buoc: ai === "ke_toan" ? "Kế toán xác nhận nhập kho" : "SCVP xác nhận nhận máy", so_buoc: null,
        ma: String(r.ma), shipment_id: String(r.shipment_id), tu: String(r.tu), han: new Date(Date.parse(String(r.tu)) + SLA_KHOVAN_GIO * 3600_000).toISOString(),
        qua_gio: Math.round(((Date.now() - Date.parse(String(r.tu))) / 3600_000 - SLA_KHOVAN_GIO) * 10) / 10, trang_thai: da ? "da" : "cho", han_gt: null,
        gt_ly_do: (r.gt_ly_do as string) ?? null, gt_nguoi: (r.gt_nguoi as string) ?? null, gt_luc: (r.gt_luc as string) ?? null,
        mien: (r.mien as string) ?? null, ai, duoc_gt: false, vp_id: null, gt_type: null, gt_id: null,
      });
    }
  }
  const cua = aiCuaToi(u);
  return out
    .map((v) => ({ ...v, duoc_gt: duocGt(u, v) }))
    .filter((v) => !u.mien || !v.mien || v.mien === u.mien)
    .filter((v) => !opt.chiCuaToi || cua.includes(v.ai));
}

/** Việc phải giải trình TRƯỚC khi thao tác (chặn): đang "cho" + người dùng giải trình được. */
export async function viecChan(env: Env, u: SessionUser, opt: { ma?: string[]; shipmentId?: string; buoc: string[] }): Promise<ViecGt | null> {
  const ds = await dsViec(env, u, opt);
  return ds.find((v) => opt.buoc.includes(v.buoc) && v.trang_thai === "cho" && v.duoc_gt) ?? null;
}
/** Trả 409 chuẩn cho frontend mở tấm giải trình rồi tự làm lại thao tác. */
export const loiChan = (v: ViecGt) => ({ error: `${v.ma} đã quá SLA bước "${v.ten_buoc}" — cần giải trình trước khi thao tác`, ma_loi: "CAN_GIAI_TRINH", viec: v });

// ---- Danh mục lý do + "lỗi thuộc về" theo hệ ----
export const LOAI_LOI: Record<He, [string, string][]> = {
  linhkien: [["noi_bo", "Lỗi nội bộ"], ["doi_tac", "Lỗi đối tác"]],
  suachua: [["noi_bo", "Lỗi nội bộ"], ["doi_tac", "Lỗi đối tác"], ["ban_than", "Lỗi của tôi"], ["khac", "Khác"]],
  khovan: [["noi_bo", "Lỗi nội bộ"], ["doi_tac", "Lỗi đối tác"], ["ban_than", "Lỗi của tôi"], ["khac", "Khác"]],
};
// Bước của khovan chưa có danh mục ở Cài đặt — danh mục cố định (đủ dùng cho Kế toán / SCVP; mở rộng khi có yêu cầu).
const LY_DO_KHOVAN = ["Chưa nhận được hàng / chứng từ từ Kho", "Thiếu thông tin trên phiếu, chờ Kho bổ sung", "Chờ đối chiếu với NCC / đối tác", "Quá tải, xử lý theo thứ tự", "Nghỉ phép / ngoài giờ làm việc", "Khác"];

export async function lyDo(env: Env, he: He): Promise<{ ly_do: string[]; loai_loi: [string, string][]; bat_bang_chung: string }> {
  if (he === "linhkien") {
    const r = await goiHeGoc<{ rows: string[] }>(env, "linhkien", "GET", "/vi-pham/ly-do");
    return { ly_do: r.ok ? r.data.rows ?? [] : ["Khác"], loai_loi: LOAI_LOI.linhkien, bat_bang_chung: "" };
  }
  if (he === "suachua") {
    const k = await lanKeoBh(env);
    return { ly_do: [...new Set([...(k?.ly_do ?? []).map((x) => x.noi_dung), "Khác"])], loai_loi: LOAI_LOI.suachua, bat_bang_chung: "Bắt buộc bằng chứng (chữ hoặc ảnh) khi không phải “Lỗi của tôi”" };
  }
  return { ly_do: LY_DO_KHOVAN, loai_loi: LOAI_LOI.khovan, bat_bang_chung: "" };
}

export interface NhapGt { ly_do: string; loai_loi: string; noi_dung: string; bang_chung_chu?: string; bang_chung_anh?: string[] }

/** Giải trình 1 việc: gửi hệ gốc (hoặc ghi khovan), ghi giai_trinh_kv, cập nhật bản sao. Trả lỗi đọc được nếu hệ gốc từ chối. */
export async function giaiTrinh1(env: Env, u: SessionUser, v: ViecGt, b: NhapGt): Promise<{ ok: true } | { ok: false; loi: string }> {
  if (!v.duoc_gt) return { ok: false, loi: v.trang_thai === "ton_ceo" ? "Đã quá hạn giải trình (Tồn CEO) — không giải trình được nữa" : v.trang_thai === "da" ? "Đã giải trình" : "Không có quyền giải trình việc này" };
  const ten = u.name ?? u.email;
  const anh = (b.bang_chung_anh ?? []).slice(0, 5);
  let ketQua: { ok: true } | { ok: false; loi: string } = { ok: true };
  if (v.he === "linhkien") {
    const r = await goiHeGoc(env, "linhkien", "POST", `/vi-pham/${v.vp_id}/giai-trinh`, {
      ly_do: b.ly_do, noi_dung: b.noi_dung, phan_loai_loi: b.loai_loi, bang_chung: anh, actor_email: u.email,
    });
    if (!r.ok) ketQua = { ok: false, loi: typeof r.data?.message === "string" ? r.data.message : LOI_GOC[r.maLoi] ?? r.thongBao };
  } else if (v.he === "suachua") {
    const r = await goiHeGoc(env, "suachua", "POST", "/giai-trinh", {
      entity_type: v.gt_type, entity_id: v.gt_id, ly_do: b.ly_do, ghi_chu: b.noi_dung, loai_loi: b.loai_loi,
      bang_chung: b.bang_chung_chu || undefined, bang_chung_anh: anh, actor_email: u.email, actor_label: ten,
    });
    if (!r.ok) ketQua = { ok: false, loi: LOI_GOC[r.maLoi] ?? r.thongBao };
  }
  const luc = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO giai_trinh_kv (id, he, buoc, ma, shipment_id, ly_do, loai_loi, noi_dung, bang_chung, nguoi_email, nguoi_ten, luc, ket_qua) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(nanoid(), v.he, v.buoc, v.ma, v.shipment_id, b.ly_do, b.loai_loi, b.noi_dung,
    b.bang_chung_chu || anh.length ? JSON.stringify({ chu: b.bang_chung_chu || undefined, anh: anh.length ? anh : undefined }) : null,
    u.email, ten, luc, ketQua.ok ? "ok" : `loi: ${ketQua.loi}`.slice(0, 300)).run();
  if (ketQua.ok && v.he !== "khovan") {
    await env.DB.prepare("UPDATE qua_han_goc SET gt_trang_thai = 'da', gt_ly_do = ?, gt_nguoi = ?, gt_luc = ? WHERE he = ? AND buoc = ? AND ma = ?")
      .bind(b.ly_do, u.email, luc, v.he, v.buoc, v.ma).run();
  }
  return ketQua;
}

const LOI_GOC: Record<string, string> = {
  THIEU_LY_DO: "Thiếu lý do", MISSING_LY_DO_CHAM: "Thiếu lý do", THIEU_PHAN_LOAI_LOI: "Chọn lỗi thuộc về ai", MISSING_LOAI_LOI: "Chọn lỗi thuộc về ai",
  NOI_DUNG_QUA_NGAN: "Nội dung giải trình quá ngắn (tối thiểu 5 ký tự)", NOI_DUNG_QUA_DAI: "Nội dung quá dài", QUA_SO_ANH_BANG_CHUNG: "Tối đa 5 ảnh bằng chứng",
  REQUIRE_BANG_CHUNG: "Cần bằng chứng (chữ hoặc ảnh) khi không phải lỗi của bạn", LY_DO_KHONG_HOP_BUOC: "Lý do không hợp với bước của Kho",
  DA_GAN_THE: "Đã quá hạn giải trình (Tồn CEO) — không giải trình được nữa", TRANG_THAI_DA_DOI: "Vi phạm đã đổi trạng thái (có thể đã được giải trình)",
  KHONG_PHAI_BO_PHAN_KHO: "Vi phạm này không thuộc bộ phận Kho", FORBIDDEN: "Bước này không thuộc Kho", WRONG_STATE: "Đối tượng đã rời bước (không cần giải trình)",
  NOT_FOUND: "Không tìm thấy ở hệ gốc",
};
