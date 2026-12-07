import { nanoid } from "nanoid";
import type { Env, LienKetRow } from "../types";
import { khoXacNhanTra, tiepNhanThung, trangThaiThung, type KetQuaGoi } from "./heGoc";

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
  return { ...lk, ...capNhat, lan_thu: lanThu } as LienKetRow;
}

function daNhanTruoc(he: string, data?: Record<string, unknown>): boolean {
  const tt = String(data?.trang_thai ?? "");
  if (he === "suachua") return tt === "da_tiep_nhan" || Number(data?.admin_tiep_nhan ?? 0) === 1;
  return tt === "Cho QC xac nhan" || tt === "TN da duyet";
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
    if (!r.u_email) continue;
    await dayLienKet(env, r, { email: r.u_email, ten: r.u_name ?? r.u_email }, null);
  }
}

// Cron */5: đối chiếu ticket "Admin BH" đang chờ với trạng thái thùng bên app Bảo hành (Admin BH xác nhận trên app đó).
export async function doiChieuAdminBH(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT t.id AS ticket_id, lk.ma_goc FROM handover_tickets t
       JOIN phieu_lien_ket lk ON lk.shipment_id = t.shipment_id AND lk.he = 'suachua' AND lk.trang_thai_day IN ('da_day', 'bo_qua')
      WHERE t.department_id = 'dept_admin_bh' AND t.response_status = 'pending'
      ORDER BY t.created_at LIMIT 50`
  ).all<{ ticket_id: string; ma_goc: string }>();
  if (!results.length) return;
  const kq = await trangThaiThung(env, [...new Set(results.map((r) => r.ma_goc))]);
  if (!kq.ok) return;
  const theoMa = new Map(kq.data.thung.map((t) => [t.id, t]));
  const now = new Date().toISOString();
  for (const r of results) {
    const t = theoMa.get(r.ma_goc);
    if (!t) continue;
    let tt: "acknowledged" | "rejected" | null = null;
    let note = "";
    if (t.admin_tiep_nhan) { tt = "acknowledged"; note = `Admin BH đã nhận thùng ${r.ma_goc} trên app Bảo hành`; }
    else if (t.tu_choi_tt) { tt = "rejected"; note = `Admin BH từ chối thùng ${r.ma_goc}: ${t.tu_choi_ly_do ?? ""}`.trim(); }
    else if (t.trang_thai === "nhap" || t.trang_thai === "huy") { tt = "rejected"; note = `Thùng ${r.ma_goc} đã về trạng thái "${t.trang_thai}" trên app Bảo hành`; }
    if (!tt) continue;
    await env.DB.prepare(
      "UPDATE handover_tickets SET response_status = ?, response_note = ?, responded_at = ?, responded_by = ?, updated_at = ? WHERE id = ? AND response_status = 'pending'"
    ).bind(tt, note, t.admin_thoi_gian_nhan ?? now, t.admin_nguoi_nhan ?? "App Bảo hành", now, r.ticket_id).run();
  }
}
