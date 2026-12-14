import { nanoid } from "nanoid";
import type { Env } from "../types";
import { goiHeGoc, heSystem, trangThaiThung } from "./heGoc";
import { apTrangThaiHeGoc, type BoxStatusHeGoc } from "./trangThaiHeGoc";

// Rà soát nửa đêm khovan ↔ app Bảo hành (14/12/2026, chủ hệ thống: "Cách B và 1 thời điểm giữa đêm, sẽ hỏi 1 lượt các đơn tồn
// để rà soát"). App Bảo hành chủ động báo từng bước (best-effort); lượt này vá những lần báo bị lỡ:
//   1. Đơn BH- / TR- chưa xong trên khovan → hỏi trạng thái thật (50 mã / lần) → sửa phần lệch (lib/trangThaiHeGoc.ts).
//   2. Thùng BH- đang gửi về + phiếu TR- chờ Kho gửi trên app Bảo hành mà khovan chưa có → tạo bổ sung.
// Kết quả lần chạy gần nhất lưu KV (`ra_soat_dem`) cho màn Kết nối hệ thống. Cron 00:00 giờ VN + nút "Rà soát ngay" (admin).

export type KetQuaRaSoat = {
  luc: string; nguon: string; xong_luc?: string;
  bh: { xet: number; doi: number }; tr: { xet: number; doi: number };
  them: number; khong_thay: number; loi: string[];
};
const KV_KEY = "ra_soat_dem";
const NHAN = "Rà soát đêm: app Bảo hành";

type Dich = { box_status: BoxStatusHeGoc; buoc?: string; note: string; tracking_code?: string | null };

// phieu_gui_bh.trang_thai → trạng thái khovan
function dichBH(t: { trang_thai: string; admin_tiep_nhan: number }): Dich | null {
  switch (t.trang_thai) {
    case "da_gui": return { box_status: "pending", note: "App Bảo hành: thùng đang gửi về Kho" };
    case "da_tiep_nhan": return t.admin_tiep_nhan
      ? { box_status: "handed_over", note: "App Bảo hành: Admin BH đã nhận" }
      : { box_status: "received", note: "App Bảo hành: Kho đã tiếp nhận" };
    case "nhap": return { box_status: "cancelled", note: "App Bảo hành: thùng về nháp" };
    case "da_huy": case "huy": return { box_status: "cancelled", note: "App Bảo hành: thùng đã huỷ" };
    default: return null;
  }
}
// phieu_tra_bh.trang_thai → trạng thái khovan
function dichTR(t: { trang_thai: string; ma_van_don?: string | null }): Dich | null {
  switch (t.trang_thai) {
    case "da_duyet_ke_toan": return { box_status: "pending", note: "App Bảo hành: chờ Kho gửi" };
    case "da_gui": case "khieu_nai_van_chuyen": case "gui_that_bai":
      return { box_status: "handed_over", note: "App Bảo hành: Kho đã gửi", tracking_code: t.ma_van_don };
    case "ktv_da_nhan": return { box_status: "handed_over", buoc: "ktv_da_nhan", note: "App Bảo hành: KTV đã nhận", tracking_code: t.ma_van_don };
    case "ket_thuc_khong_gui": return { box_status: "handed_over", buoc: "ket_thuc_khong_gui", note: "App Bảo hành: kết thúc không gửi" };
    case "nhap": case "cho_ke_toan_duyet": return { box_status: "cancelled", note: "App Bảo hành: phiếu trả quay lại chờ duyệt" };
    default: return null;
  }
}

const KET_THUC = "('kho_da_ket_thuc','ket_thuc_khong_gui','hang_tru_kho','danh_dau_ket_thuc','ktv_da_nhan')";

export async function raSoatDem(env: Env, nguon: string): Promise<KetQuaRaSoat> {
  const kq: KetQuaRaSoat = { luc: new Date().toISOString(), nguon, bh: { xet: 0, doi: 0 }, tr: { xet: 0, doi: 0 }, them: 0, khong_thay: 0, loi: [] };
  const sys = await heSystem(env, "suachua");
  if (!sys) { kq.loi.push("Chưa cấu hình kết nối app Bảo hành"); return luu(env, kq); }

  // ---- 1. Đơn chưa xong trên khovan ----
  const { results: ds } = await env.DB.prepare(
    `SELECT s.id, s.order_code, s.box_status FROM shipments s
      WHERE s.external_system_id = ? AND COALESCE(s.luu_tru, 0) = 0
        AND ((s.order_code LIKE 'BH-%' AND s.box_status IN ('pending', 'received', 'cancelled'))
          OR (s.order_code LIKE 'TR-%' AND s.box_status IN ('pending', 'handed_over', 'cancelled')
              AND NOT EXISTS (SELECT 1 FROM shipment_events e WHERE e.shipment_id = s.id AND e.event_type = 'external_action'
                                AND json_extract(e.data, '$.action') IN ${KET_THUC})))`
  ).bind(sys.id).all<{ id: string; order_code: string; box_status: string }>();
  const bh = ds.filter((d) => d.order_code.startsWith("BH-"));
  const tr = ds.filter((d) => d.order_code.startsWith("TR-"));
  kq.bh.xet = bh.length; kq.tr.xet = tr.length;

  for (let i = 0; i < bh.length; i += 50) {
    const lo = bh.slice(i, i + 50);
    const r = await trangThaiThung(env, lo.map((d) => d.order_code));
    if (!r.ok) { kq.loi.push(`BH lô ${i / 50 + 1}: ${r.thongBao}`); continue; }
    const theoMa = new Map(r.data.thung.map((t) => [t.id, t]));
    for (const d of lo) {
      const t = theoMa.get(d.order_code);
      if (!t) { kq.khong_thay++; continue; }
      const dich = dichBH(t);
      if (dich && (await apTrangThaiHeGoc(env, d, dich, NHAN))) kq.bh.doi++;
    }
  }
  for (let i = 0; i < tr.length; i += 50) {
    const lo = tr.slice(i, i + 50);
    const r = await goiHeGoc<{ phieu: { id: string; trang_thai: string; ma_van_don: string | null }[] }>(
      env, "suachua", "GET", `/phieu-tra/trang-thai?ids=${encodeURIComponent(lo.map((d) => d.order_code).join(","))}`
    );
    if (!r.ok) { kq.loi.push(`TR lô ${i / 50 + 1}: ${r.thongBao}`); continue; }
    const theoMa = new Map(r.data.phieu.map((t) => [t.id, t]));
    for (const d of lo) {
      const t = theoMa.get(d.order_code);
      if (!t) { kq.khong_thay++; continue; }
      const dich = dichTR(t);
      if (dich && (await apTrangThaiHeGoc(env, d, dich, NHAN))) kq.tr.doi++;
    }
  }

  // ---- 2. Đơn đang mở trên app Bảo hành mà khovan chưa có ----
  const mo = await goiHeGoc<{ thung: { id: string; ten: string | null; email: string | null }[]; phieu_tra: { id: string; ten: string | null; email: string | null }[] }>(
    env, "suachua", "GET", "/ra-soat/dang-mo", undefined, { timeoutMs: 20_000 }
  );
  if (!mo.ok) kq.loi.push(`Danh sách đang mở: ${mo.thongBao}`);
  else {
    const now = new Date().toISOString();
    const them = [
      ...mo.data.thung.map((t) => ({ ...t, note: "Thùng bảo hành - chờ đóng hàng" })),
      ...mo.data.phieu_tra.map((t) => ({ ...t, note: "Trả bảo hành - chờ Kho đóng gói/gửi" })),
    ];
    for (const t of them) {
      const id = nanoid();
      const r = await env.DB.prepare(
        `INSERT OR IGNORE INTO shipments (id, order_code, source_type, external_system_id, sender_name, sender_info, info_received_at,
           box_status, note, raw_payload, created_at, updated_at)
         VALUES (?, ?, 'external_system', ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
      ).bind(id, t.id, sys.id, t.ten ?? t.email, JSON.stringify({ creator_email: t.email, nguon: "ra_soat_dem" }), now, t.note,
        JSON.stringify({ nguon: "ra_soat_dem" }), now, now).run();
      if (r.meta.changes > 0) {
        kq.them++;
        await env.DB.prepare(
          "INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) VALUES (?, ?, 'created', ?, ?, ?)"
        ).bind(nanoid(), id, NHAN, JSON.stringify({ order_code: t.id, note: "Bổ sung — app Bảo hành báo bị lỡ" }), now).run();
      }
    }
  }
  return luu(env, kq);
}

async function luu(env: Env, kq: KetQuaRaSoat): Promise<KetQuaRaSoat> {
  kq.xong_luc = new Date().toISOString();
  await env.TOKEN_CACHE.put(KV_KEY, JSON.stringify(kq)).catch(() => undefined);
  if (kq.loi.length) console.error("[raSoatDem]", kq.loi.join(" | "));
  return kq;
}

export async function ketQuaRaSoatGanNhat(env: Env): Promise<KetQuaRaSoat | null> {
  const s = await env.TOKEN_CACHE.get(KV_KEY);
  return s ? (JSON.parse(s) as KetQuaRaSoat) : null;
}
