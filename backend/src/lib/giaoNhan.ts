import { nanoid } from "nanoid";
import type { Env, LienKetRow } from "../types";
import { khoXacNhanTra, tiepNhanThung, trangThaiThung, type KetQuaGoi } from "./heGoc";

/** Ngày khovan dùng thật (phiếu AppSheet từ ngày này tính vào số việc / tồn quá hạn). */
export const MOC_DUNG_THAT = "2026-12-06T17:00:00.000Z";
import { baoNguoiNhanPhieu } from "./thongBao";

// Logic dùng chung của "Giao nhận tại kho" (07/12/2026, KE_HOACH_GD0_GD1.md GĐ1): đẩy từng liên kết sang hệ gốc,
// hàng đợi đẩy lại (chốt Q6 "lưu tạm, tự đẩy lại"), đối chiếu Admin BH đã nhận thùng hay chưa.

// Bậc chờ giữa các lần thử lại (phút) — lần thứ n dùng phần tử n-1, quá mảng giữ 60 phút; tối đa 48 lần (~2 ngày) rồi
// dừng tự thử, để ở "Chưa đẩy được" chờ Kho bấm "Đẩy lại".
const BAC_CHO_PHUT = [5, 10, 20, 40, 60];
const TOI_DA_TU_THU = 48;

export type NguoiThaoTac = { email: string; ten: string };

export function ngayVN(d = new Date()): string {
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

// Mã phiếu GN-YYMMDD-NNN theo ngày giờ VN.
export async function sinhMaPhieu(db: D1Database): Promise<string> {
  const ngay = ngayVN().slice(2).replace(/-/g, "");
  const tienTo = `GN-${ngay}-`;
  const row = await db.prepare("SELECT order_code FROM shipments WHERE order_code LIKE ? ORDER BY order_code DESC LIMIT 1")
    .bind(`${tienTo}%`).first<{ order_code: string }>();
  const so = row ? Number(row.order_code.slice(tienTo.length)) + 1 : 1;
  return `${tienTo}${String(so).padStart(3, "0")}`;
}

async function ghiSuKien(db: D1Database, shipmentId: string, loai: string, data: unknown, actorUserId?: string | null, actorLabel?: string | null) {
  await db.prepare(
    "INSERT INTO shipment_events (id, shipment_id, event_type, actor_user_id, actor_label, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(nanoid(), shipmentId, loai, actorUserId ?? null, actorLabel ?? null, JSON.stringify(data), new Date().toISOString()).run();
}

// Đẩy 1 liên kết sang hệ gốc rồi ghi kết quả. Trả kết quả để màn Nhận hàng báo ngay cho Kho.
export async function dayLienKet(env: Env, lk: LienKetRow, actor: NguoiThaoTac, actorUserId?: string | null): Promise<LienKetRow> {
  if (lk.he === "eo") {
    await env.DB.prepare("UPDATE phieu_lien_ket SET trang_thai_day = 'bo_qua', updated_at = ? WHERE id = ?").bind(new Date().toISOString(), lk.id).run();
    return { ...lk, trang_thai_day: "bo_qua" };
  }
  let kq: KetQuaGoi;
  if (lk.he === "suachua") {
    let suCo: { ly_do: string; ghi_chu?: string } | null = null;
    try { suCo = lk.su_co ? JSON.parse(lk.su_co) : null; } catch { suCo = null; }
    kq = await tiepNhanThung(env, lk.ma_goc, { email: actor.email, ten: actor.ten, lyDoCham: lk.ly_do_cham, suCo });
  } else {
    const lyDoId = lk.ly_do_cham && /^\d+$/.test(lk.ly_do_cham) ? Number(lk.ly_do_cham) : null;
    kq = await khoXacNhanTra(env, lk.ma_goc, { email: actor.email, slThucNhan: lk.sl_thuc_nhan, lyDoChamId: lyDoId });
  }

  const now = new Date().toISOString();
  const lanThu = lk.lan_thu + 1;
  let capNhat: Partial<LienKetRow>;
  if (kq.ok) {
    capNhat = { trang_thai_day: "da_day", loi_cuoi: null, ma_loi: null, lan_thu_sau: null, da_day_luc: now };
  } else if (kq.tamThoi) {
    const phut = BAC_CHO_PHUT[Math.min(lanThu, BAC_CHO_PHUT.length) - 1];
    capNhat = {
      trang_thai_day: "cho_day", loi_cuoi: kq.thongBao, ma_loi: kq.maLoi,
      lan_thu_sau: lanThu >= TOI_DA_TU_THU ? null : new Date(Date.now() + phut * 60_000).toISOString(),
    };
  } else if (kq.maLoi === "WRONG_STATE" && daNhanTruoc(lk.he, kq.data)) {
    // Đã được tiếp nhận / xác nhận trước đó (Kho bấm thẳng trên app gốc, Admin BH nhận tận tay) → không cần đẩy nữa.
    capNhat = { trang_thai_day: "bo_qua", loi_cuoi: `Đã được nhận trước ở hệ gốc: ${kq.thongBao}`, ma_loi: kq.maLoi, lan_thu_sau: null };
  } else {
    capNhat = { trang_thai_day: "loi_nghiep_vu", loi_cuoi: kq.thongBao, ma_loi: kq.maLoi, lan_thu_sau: null };
  }
  await env.DB.prepare(
    `UPDATE phieu_lien_ket SET trang_thai_day = ?, loi_cuoi = ?, ma_loi = ?, lan_thu = ?, lan_thu_sau = ?, da_day_luc = COALESCE(?, da_day_luc), updated_at = ? WHERE id = ?`
  ).bind(capNhat.trang_thai_day, capNhat.loi_cuoi ?? null, capNhat.ma_loi ?? null, lanThu, capNhat.lan_thu_sau ?? null, capNhat.da_day_luc ?? null, now, lk.id).run();
  await ghiSuKien(env.DB, lk.shipment_id, "day_he_goc", {
    he: lk.he, ma_goc: lk.ma_goc, ket_qua: capNhat.trang_thai_day, loi: capNhat.loi_cuoi ?? null, lan: lanThu,
  }, actorUserId ?? null, actorUserId ? null : "Hệ thống (tự đẩy lại)");
  // 14/12/2026 thông báo đẩy: lỗi nghiệp vụ ở lượt TỰ đẩy lại (Kho bấm tay thì đã thấy ngay trên màn) / chưa đẩy được tới lần thứ 3 → báo người nhận hàng.
  if (capNhat.trang_thai_day === "loi_nghiep_vu" && !actorUserId) {
    await baoNguoiNhanPhieu(env, lk.shipment_id, "Phiếu lỗi cần bổ sung", `${lk.ma_goc}: ${capNhat.loi_cuoi ?? ""}`, `loi-${lk.ma_goc}`).catch((e) => console.error("[thongBao]", e));
  } else if (capNhat.trang_thai_day === "cho_day" && lanThu === 3) {
    await baoNguoiNhanPhieu(env, lk.shipment_id, "Chưa đẩy được sang hệ gốc", `${lk.ma_goc} — đã thử 3 lần: ${capNhat.loi_cuoi ?? ""}. Hệ thống vẫn tự thử lại.`, `cho-${lk.ma_goc}`).catch((e) => console.error("[thongBao]", e));
  }
  return { ...lk, ...capNhat, lan_thu: lanThu } as LienKetRow;
}

function daNhanTruoc(he: string, data?: Record<string, unknown>): boolean {
  const tt = String(data?.trang_thai ?? "");
  if (he === "suachua") return tt === "da_tiep_nhan" || Number(data?.admin_tiep_nhan ?? 0) === 1;
  // 14/12/2026 (E2): thêm "Cho TN duyet tong" (bước cũ trước 14/10, luôn sau Kho). KHÔNG thêm "Tu choi": app Đặt LK đặt trạng thái này cả TRƯỚC
  // khi Kho nhận (Kế toán / Kho từ chối) lẫn sau (QC từ chối) — không phân biệt được, để lỗi nghiệp vụ cho Kho xem.
  return tt === "Cho QC xac nhan" || tt === "TN da duyet" || tt === "Cho TN duyet tong";
}

// Cron */5: đẩy lại các liên kết đến hạn (chốt Q6). Người thao tác = Kho đã tạo phiếu (giữ đúng người cho KPI hệ gốc).
export async function dayLaiDenHan(env: Env): Promise<void> {
  const now = new Date().toISOString();
  const { results } = await env.DB.prepare(
    `SELECT lk.*, u.email AS u_email, u.name AS u_name, u.id AS u_id
       FROM phieu_lien_ket lk JOIN shipments s ON s.id = lk.shipment_id LEFT JOIN users u ON u.id = s.goods_received_by
      WHERE lk.trang_thai_day = 'cho_day' AND lk.lan_thu_sau IS NOT NULL AND lk.lan_thu_sau <= ?
      ORDER BY lk.lan_thu_sau LIMIT 20`
  ).bind(now).all<LienKetRow & { u_email: string | null; u_name: string | null; u_id: string | null }>();
  for (const r of results) {
    if (!r.u_email) {
      // 14/12/2026 (E4): phiếu không còn người nhận hàng (tài khoản bị xoá) — trước đây bỏ qua nhưng vẫn đứng đầu hàng đợi, đủ 20 dòng như vậy
      // là chặn mọi lượt tự đẩy lại. Chuyển sang lỗi nghiệp vụ để Kho bấm "Đẩy lại" (đẩy bằng tên người bấm).
      const now2 = new Date().toISOString();
      await env.DB.prepare(
        "UPDATE phieu_lien_ket SET trang_thai_day = 'loi_nghiep_vu', ma_loi = 'KHONG_CON_NGUOI_NHAN', loi_cuoi = ?, lan_thu_sau = NULL, updated_at = ? WHERE id = ? AND trang_thai_day = 'cho_day'"
      ).bind("Người nhận hàng của phiếu không còn tài khoản — Kho bấm \"Đẩy lại\" để đẩy bằng tên mình", now2, r.id).run();
      await ghiSuKien(env.DB, r.shipment_id, "day_he_goc", { he: r.he, ma_goc: r.ma_goc, ket_qua: "loi_nghiep_vu", loi: "KHONG_CON_NGUOI_NHAN", lan: r.lan_thu }, null, "Hệ thống (tự đẩy lại)");
      continue;
    }
    await dayLienKet(env, r, { email: r.u_email, ten: r.u_name ?? r.u_email }, null);
  }
}

// Cron */5: đối chiếu ticket "Admin BH" đang chờ với trạng thái thùng bên app Bảo hành (Admin BH xác nhận trên app đó).
// 14/12/2026 sửa:
//  (E3) xét theo CẢ PHIẾU: phiếu nhiều thùng BH- chỉ "đã xác nhận" khi MỌI thùng đã đẩy xong và Admin BH đã nhận đủ; có 1 thùng bị từ chối / về nháp /
//       huỷ → "từ chối" cả ticket; còn lại chờ. Mỗi lượt lấy 50 ticket lâu chưa đối chiếu nhất (cột doi_chieu_luc) → tồn > 50 vẫn xoay vòng tới lượt.
//  (E1) app Bảo hành dùng "da_huy" cho thùng huỷ (trước đây chỉ so "huy" → thùng huỷ làm ticket chờ mãi). So cả hai.
const THUNG_HUY = new Set(["nhap", "huy", "da_huy"]);
export async function doiChieuAdminBH(env: Env): Promise<void> {
  const { results: ve } = await env.DB.prepare(
    `SELECT t.id AS ticket_id, t.shipment_id FROM handover_tickets t
      WHERE t.department_id = 'dept_admin_bh' AND t.response_status = 'pending'
        AND EXISTS (SELECT 1 FROM phieu_lien_ket lk WHERE lk.shipment_id = t.shipment_id AND lk.he = 'suachua')
      ORDER BY COALESCE(t.doi_chieu_luc, '') , t.created_at LIMIT 50`
  ).all<{ ticket_id: string; shipment_id: string }>();
  if (!ve.length) return;
  const now = new Date().toISOString();
  const { results: lks } = await env.DB.prepare(
    `SELECT shipment_id, ma_goc, trang_thai_day FROM phieu_lien_ket WHERE he = 'suachua'
        AND shipment_id IN (SELECT value FROM json_each(?))`
  ).bind(JSON.stringify(ve.map((v) => v.shipment_id))).all<{ shipment_id: string; ma_goc: string; trang_thai_day: string }>();
  const theoPhieu = new Map<string, { ma_goc: string; trang_thai_day: string }[]>();
  for (const l of lks) theoPhieu.set(l.shipment_id, [...(theoPhieu.get(l.shipment_id) ?? []), l]);

  // Hỏi app Bảo hành theo lô 50 mã (chỉ thùng đã đẩy xong / đã nhận trước).
  const ma = [...new Set(lks.filter((l) => l.trang_thai_day === "da_day" || l.trang_thai_day === "bo_qua").map((l) => l.ma_goc))];
  type Thung = { id: string; trang_thai: string; admin_tiep_nhan: number; admin_nguoi_nhan: string | null; admin_thoi_gian_nhan: string | null; tu_choi_tt: string | null; tu_choi_ly_do: string | null };
  const theoMa = new Map<string, Thung>();
  for (let i = 0; i < ma.length; i += 50) {
    const kq = await trangThaiThung(env, ma.slice(i, i + 50));
    if (!kq.ok) return; // app Bảo hành lỗi → không đánh dấu đã đối chiếu, lượt sau thử lại đúng các ticket này
    for (const t of kq.data.thung) theoMa.set(t.id, t);
  }

  const lenh: D1PreparedStatement[] = [];
  const tuChoiMoi: { shipment_id: string; note: string }[] = [];
  for (const v of ve) {
    const thung = theoPhieu.get(v.shipment_id) ?? [];
    let tt: "acknowledged" | "rejected" | null = null;
    let note = "";
    let luc: string | null = null;
    let nguoi: string | null = null;
    const tuChoi = thung.map((l) => ({ l, t: theoMa.get(l.ma_goc) })).find(({ t }) => t && !t.admin_tiep_nhan && (t.tu_choi_tt || THUNG_HUY.has(t.trang_thai)));
    if (tuChoi?.t) {
      tt = "rejected";
      note = tuChoi.t.tu_choi_tt
        ? `Admin BH từ chối thùng ${tuChoi.l.ma_goc}: ${tuChoi.t.tu_choi_ly_do ?? ""}`.trim()
        : `Thùng ${tuChoi.l.ma_goc} đã về trạng thái "${tuChoi.t.trang_thai}" trên app Bảo hành`;
    } else if (thung.length && thung.every((l) => (l.trang_thai_day === "da_day" || l.trang_thai_day === "bo_qua") && theoMa.get(l.ma_goc)?.admin_tiep_nhan)) {
      tt = "acknowledged";
      const ds = thung.map((l) => theoMa.get(l.ma_goc)!);
      note = thung.length > 1 ? `Admin BH đã nhận đủ ${thung.length} thùng trên app Bảo hành` : `Admin BH đã nhận thùng ${thung[0].ma_goc} trên app Bảo hành`;
      const cuoi = ds.reduce((a, b) => ((b.admin_thoi_gian_nhan ?? "") > (a.admin_thoi_gian_nhan ?? "") ? b : a));
      luc = cuoi.admin_thoi_gian_nhan; nguoi = cuoi.admin_nguoi_nhan;
    }
    if (tt) {
      lenh.push(env.DB.prepare(
        "UPDATE handover_tickets SET response_status = ?, response_note = ?, responded_at = ?, responded_by = ?, updated_at = ?, doi_chieu_luc = ? WHERE id = ? AND response_status = 'pending'"
      ).bind(tt, note, luc ?? now, nguoi ?? "App Bảo hành", now, now, v.ticket_id));
      if (tt === "rejected") tuChoiMoi.push({ shipment_id: v.shipment_id, note });
    } else {
      lenh.push(env.DB.prepare("UPDATE handover_tickets SET doi_chieu_luc = ? WHERE id = ?").bind(now, v.ticket_id));
    }
  }
  if (lenh.length) await env.DB.batch(lenh);
  // Báo người Kho nhận hàng các ticket vừa bị từ chối (thông báo đẩy, 14/12/2026).
  for (const t of tuChoiMoi) await baoNguoiNhanPhieu(env, t.shipment_id, "Admin BH từ chối phiếu", t.note, "tu-choi").catch((e) => console.error("[thongBao]", e));
}
