import { nanoid } from "nanoid";
import type { Env } from "../types";
import { goiHeGoc, heSystem, type HeGoc } from "./heGoc";
import { lenhBoSungThongTin, lenhTrangThaiHeGoc, type BoxStatusHeGoc } from "./trangThaiHeGoc";
import { chuanMien, dsMaSuCo, mienTheoMaSuCo, type Mien } from "./mien";
import { mocMoLai } from "./moLai";

// Rà soát nửa đêm khovan ↔ 2 hệ gốc (14/12/2026 — chủ hệ thống: "Cách B và 1 thời điểm giữa đêm, sẽ hỏi 1 lượt các đơn tồn để rà soát";
// mở rộng sang app Đặt LK khi bật lại đẩy cùng ngày). Hệ gốc chủ động báo từng bước (best-effort); lượt này vá những lần báo bị lỡ:
//   1. Đơn chưa xong trên khovan → hỏi trạng thái thật (50 mã / lần) → sửa phần lệch (lib/trangThaiHeGoc.ts) + bổ sung khu vực / PXK / mã sự cố.
//   2. Đơn đang mở trên hệ gốc mà khovan chưa có → tạo bổ sung.
// Kết quả lần chạy gần nhất lưu KV (`ra_soat_dem`) cho màn Kết nối hệ thống. Cron 00:00 giờ VN + nút "Rà soát ngay" (admin).

type Nhom = { xet: number; doi: number };
export type KetQuaRaSoat = {
  luc: string; nguon: string; xong_luc?: string;
  nhom: Record<string, Nhom>; them: number; bo_sung: number; khong_thay: number; loi: string[];
  // tương thích bản 1.028 (giao diện cũ đọc bh / tr)
  bh?: Nhom; tr?: Nhom;
};
const KV_KEY = "ra_soat_dem";

type Dich = { box_status: BoxStatusHeGoc; buoc?: string; note: string; tracking_code?: string | null };
/** 1 đơn hệ gốc trả về — trường nào có thì dùng. */
type DonGoc = {
  id: string; trang_thai: string; admin_tiep_nhan?: number | null; loai_don?: string | null; ma_van_don?: string | null;
  mien?: string | null; mien_pxk?: string | null; khu_vuc_ma?: string | null; pxk?: string | null; ma_su_co?: string | string[] | null;
  /** TRA-: đơn đã qua bước Kho (app Đặt LK ≥ 14/12/2026; thiếu = không rõ) */ qua_kho?: number | null;
  /** TR-: Kho đã in phiếu (app Bảo hành ≥ 15/12/2026) — đồng bộ cờ "Chờ kho in / Kho đã in" */ kho_da_in?: number | null;
};
type DonMo = DonGoc & { ten?: string | null; email?: string | null; work_url?: string | null; note?: string | null };

// ---- Bảng ánh xạ trạng thái hệ gốc → khovan (phải khớp lib/khovanPushClient.ts của từng hệ gốc) ----
function dichBH(t: DonGoc): Dich | null {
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
function dichTR(t: DonGoc): Dich | null {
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
// Phiếu xuất kho app Đặt LK (PXK / PMH / PCN / PTL — trang_thai_hien_tai)
function dichPXK(t: DonGoc): Dich | null {
  if (t.loai_don === "tra_hang") {
    if (t.trang_thai === "Da chot xong don xuat") return { box_status: "pending", note: "App Đặt LK: chờ Kho nhận hàng trả" };
    if (t.trang_thai === "Kho da nhan hang tra") return { box_status: "received", note: "App Đặt LK: Kho đã nhận hàng trả" };
    if (t.trang_thai === "Ke toan huy") return { box_status: "cancelled", note: "App Đặt LK: Kế toán huỷ" };
    return null;
  }
  switch (t.trang_thai) {
    case "Da chot xong don xuat": return { box_status: "pending", note: "App Đặt LK: chờ Kho gửi" };
    case "Dang gui KTV": return { box_status: "handed_over", note: "App Đặt LK: Kho đã gửi KTV", tracking_code: t.ma_van_don };
    case "KTV da nhan": return { box_status: "handed_over", buoc: "ktv_da_nhan", note: "App Đặt LK: KTV đã nhận", tracking_code: t.ma_van_don };
    case "Hang tru kho": return { box_status: "handed_over", buoc: "hang_tru_kho", note: "App Đặt LK: hàng trừ kho" };
    case "Kho da ket thuc": return { box_status: "handed_over", buoc: "kho_da_ket_thuc", note: "App Đặt LK: Kho đã kết thúc" };
    case "Ke toan huy": case "Cho ke toan": case "Dang tao phieu": return { box_status: "cancelled", note: "App Đặt LK: phiếu quay lại Kế toán / bị huỷ" };
    default: return null;
  }
}
// Thùng trả hàng TRA- app Đặt LK (dat_don_hang.trang_thai_hien_tai)
function dichTRA(t: DonGoc): Dich | null {
  switch (t.trang_thai) {
    case "Cho kho xac nhan": return { box_status: "pending", note: "App Đặt LK: chờ Kho nhận hàng trả" };
    case "Cho QC xac nhan": case "TN da duyet": case "Cho TN duyet tong": return { box_status: "received", note: "App Đặt LK: Kho đã nhận, QC xử lý" };
    // 14/12/2026 (E7): "Tu choi" trước khi Kho nhận = huỷ; sau khi Kho nhận (QC từ chối) = qc_rejected. qua_kho do app Đặt LK trả (≥ v1.621);
    // app cũ không gửi cờ → giữ cách cũ (qc_rejected). Cùng ánh xạ với app Đặt LK lib/khovanOutbox.ts dichTra.
    case "Tu choi": return t.qua_kho === 0 ? { box_status: "cancelled", note: "App Đặt LK: đơn trả bị từ chối trước khi về kho" } : { box_status: "qc_rejected", note: "App Đặt LK: QC từ chối" };
    case "Da huy": return { box_status: "cancelled", note: "App Đặt LK: đơn trả đã huỷ" };
    default: return null;
  }
}

const KET_THUC = "('kho_da_ket_thuc','ket_thuc_khong_gui','hang_tru_kho','danh_dau_ket_thuc','ktv_da_nhan')";
const CHUA_KET_THUC = `NOT EXISTS (SELECT 1 FROM shipment_events e WHERE e.shipment_id = s.id AND e.event_type = 'external_action'
                                     AND json_extract(e.data, '$.action') IN ${KET_THUC} AND e.created_at > ${mocMoLai("s.id")})`;

type CauHinhNhom = {
  ten: string; he: HeGoc;
  /** điều kiện SQL chọn đơn khovan cần hỏi lại (đã có s.external_system_id = ? AND luu_tru = 0) */
  dk: string;
  /** đường dẫn hỏi trạng thái + khoá mảng kết quả */
  url: (ids: string[]) => string; khoa: string;
  dich: (t: DonGoc) => Dich | null;
};
const NHOM: CauHinhNhom[] = [
  { ten: "BH-", he: "suachua", dk: "s.order_code LIKE 'BH-%' AND s.box_status IN ('pending', 'received', 'cancelled')",
    url: (ids) => `/phieu-gui/trang-thai?ids=${encodeURIComponent(ids.join(","))}`, khoa: "thung", dich: dichBH },
  { ten: "TR-", he: "suachua", dk: `s.order_code LIKE 'TR-%' AND s.box_status IN ('pending', 'handed_over', 'cancelled') AND ${CHUA_KET_THUC}`,
    url: (ids) => `/phieu-tra/trang-thai?ids=${encodeURIComponent(ids.join(","))}`, khoa: "phieu", dich: dichTR },
  { ten: "Phiếu xuất", he: "linhkien",
    dk: `substr(s.order_code, 1, instr(s.order_code, '-') - 1) IN ('PXK', 'PMH', 'PCN', 'PTL') AND s.box_status IN ('pending', 'handed_over', 'cancelled') AND ${CHUA_KET_THUC}`,
    url: (ids) => `/ra-soat/trang-thai?ids=${encodeURIComponent(ids.join(","))}`, khoa: "don", dich: dichPXK },
  { ten: "TRA-", he: "linhkien", dk: "s.order_code LIKE 'TRA-%' AND s.box_status IN ('pending', 'cancelled')",
    url: (ids) => `/ra-soat/trang-thai?ids=${encodeURIComponent(ids.join(","))}`, khoa: "don", dich: dichTRA },
];

/** Miền cho 1 lô đơn hệ gốc: miền thẳng → miền kho xuất PXK → miền theo mã sự cố (hỏi app Bảo hành 1 lần / lô) → khu vực KTV. */
async function mienLo(env: Env, ds: DonGoc[]): Promise<Map<string, Mien | null>> {
  const kq = new Map<string, Mien | null>();
  const canCase: string[] = [];
  for (const t of ds) {
    const m = chuanMien(t.mien) ?? chuanMien(t.mien_pxk);
    kq.set(t.id, m);
    if (!m) canCase.push(...dsMaSuCo(t.ma_su_co));
  }
  const theoCase = canCase.length ? await mienTheoMaSuCo(env, canCase) : {};
  for (const t of ds) {
    if (kq.get(t.id)) continue;
    const sc = dsMaSuCo(t.ma_su_co).map((x) => theoCase[x]).find(Boolean) ?? null;
    kq.set(t.id, sc ?? chuanMien(t.khu_vuc_ma));
  }
  return kq;
}

async function raSoatNhom(env: Env, sysId: string, n: CauHinhNhom, kq: KetQuaRaSoat) {
  const { results: ds } = await env.DB.prepare(
    `SELECT s.id, s.order_code, s.box_status, s.mien, s.kho_da_in FROM shipments s WHERE s.external_system_id = ? AND COALESCE(s.luu_tru, 0) = 0 AND ${n.dk}`
  ).bind(sysId).all<{ id: string; order_code: string; box_status: string; mien: string | null; kho_da_in: number | null }>();
  const nh = (kq.nhom[n.ten] = { xet: ds.length, doi: 0 });
  const nhan = `Rà soát đêm: ${n.he === "suachua" ? "App Bảo hành" : "App Đặt LK"}`;
  for (let i = 0; i < ds.length; i += 50) {
    const lo = ds.slice(i, i + 50);
    const r = await goiHeGoc<Record<string, DonGoc[]>>(env, n.he, "GET", n.url(lo.map((d) => d.order_code)));
    if (!r.ok) { kq.loi.push(`${n.ten} lô ${i / 50 + 1}: ${r.thongBao}`); continue; }
    const tra = r.data[n.khoa] ?? [];
    const theoMa = new Map(tra.map((t) => [t.id, t]));
    const mien = await mienLo(env, tra.filter((t) => lo.find((d) => d.order_code === t.id && !d.mien)));
    // Gom mọi lệnh ghi của lô vào 1 batch (tránh vượt giới hạn truy vấn / lần chạy khi có hàng nghìn đơn).
    const now = new Date().toISOString();
    const stmts: D1PreparedStatement[] = [];
    const nhomDoi: number[][] = []; // mỗi đơn: chỉ số các lệnh mà changes > 0 nghĩa là đơn đó "có đổi" (đếm 1 lần / đơn)
    const demBoSung: number[] = [];
    for (const d of lo) {
      const t = theoMa.get(d.order_code);
      if (!t) { kq.khong_thay++; continue; }
      const dich = n.dich(t);
      if (dich) {
        const l = lenhTrangThaiHeGoc(env, d, dich, nhan, now);
        const goc = stmts.length;
        nhomDoi.push(l.dem.map((x) => goc + x));
        stmts.push(...l.stmts);
      }
      // 15/12/2026: cờ Kho đã in phiếu (chỉ khi đơn hệ gốc còn chờ Kho gửi) — sửa lệch nếu bản tin bị sót.
      if (t.kho_da_in != null && t.trang_thai === "da_duyet_ke_toan" && !!d.kho_da_in !== !!t.kho_da_in) {
        stmts.push(env.DB.prepare("UPDATE shipments SET kho_da_in = ?, kho_in_luc = CASE WHEN ? = 1 THEN COALESCE(kho_in_luc, ?) ELSE NULL END, kho_in_boi = CASE WHEN ? = 1 THEN COALESCE(kho_in_boi, 'Rà soát đêm') ELSE NULL END WHERE id = ?")
          .bind(t.kho_da_in ? 1 : 0, t.kho_da_in ? 1 : 0, now, t.kho_da_in ? 1 : 0, d.id));
      }
      const b = lenhBoSungThongTin(env, d, { mien: d.mien ? null : mien.get(t.id) ?? null, export_slip_code: t.pxk ?? null, ma_su_co: dsMaSuCo(t.ma_su_co) });
      if (b) { demBoSung.push(stmts.length); stmts.push(b); }
    }
    if (!stmts.length) continue;
    const res = await env.DB.batch(stmts);
    const doi = (i: number) => (res[i]?.meta?.changes ?? 0) > 0;
    nh.doi += nhomDoi.filter((g) => g.some(doi)).length;
    kq.bo_sung += demBoSung.filter(doi).length;
  }
}

async function themDangMo(env: Env, he: HeGoc, sysId: string, kq: KetQuaRaSoat) {
  const ten = he === "suachua" ? "App Bảo hành" : "App Đặt LK";
  const mo = await goiHeGoc<{ thung?: DonMo[]; phieu_tra?: DonMo[]; don?: DonMo[] }>(env, he, "GET", "/ra-soat/dang-mo", undefined, { timeoutMs: 20_000 });
  if (!mo.ok) { kq.loi.push(`${ten} — danh sách đang mở: ${mo.thongBao}`); return; }
  const ds: DonMo[] = [
    ...(mo.data.thung ?? []).map((t) => ({ ...t, note: t.note ?? "Thùng bảo hành - chờ đóng hàng" })),
    ...(mo.data.phieu_tra ?? []).map((t) => ({ ...t, note: t.note ?? "Trả bảo hành - chờ Kho đóng gói/gửi" })),
    ...(mo.data.don ?? []),
  ];
  if (!ds.length) return;
  // Bỏ mã khovan đã có (cả đơn lưu trữ) trước khi tính miền (tránh hỏi mã sự cố thừa).
  const daCo = new Set<string>();
  for (let i = 0; i < ds.length; i += 90) {
    const lo = ds.slice(i, i + 90).map((t) => t.id);
    const { results } = await env.DB.prepare(`SELECT order_code FROM shipments WHERE external_system_id = ? AND order_code IN (${lo.map(() => "?").join(",")})`)
      .bind(sysId, ...lo).all<{ order_code: string }>();
    results.forEach((x) => daCo.add(x.order_code));
  }
  const thieu = ds.filter((t) => !daCo.has(t.id));
  if (!thieu.length) return;
  const mien = await mienLo(env, thieu);
  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];
  for (const t of thieu) {
    const id = nanoid();
    const sc = dsMaSuCo(t.ma_su_co);
    const info = { creator_email: t.email ?? undefined, loai_don: t.loai_don ?? undefined, work_url: t.work_url ?? undefined, ma_su_co: sc.length ? sc : undefined, nguon: "ra_soat_dem" };
    stmts.push(env.DB.prepare(
      `INSERT OR IGNORE INTO shipments (id, order_code, export_slip_code, source_type, external_system_id, sender_name, sender_info, info_received_at,
         box_status, note, mien, raw_payload, created_at, updated_at)
       VALUES (?, ?, ?, 'external_system', ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`
    ).bind(id, t.id, t.pxk ?? null, sysId, t.ten ?? t.email ?? null, JSON.stringify(info), now, t.note ?? null, mien.get(t.id) ?? null,
      JSON.stringify({ nguon: "ra_soat_dem" }), now, now));
    stmts.push(env.DB.prepare(
      "INSERT INTO shipment_events (id, shipment_id, event_type, actor_label, data, created_at) SELECT ?, ?, 'created', ?, ?, ? WHERE changes() > 0"
    ).bind(nanoid(), id, `Rà soát đêm: ${ten}`, JSON.stringify({ order_code: t.id, note: `Bổ sung — ${ten} báo bị lỡ` }), now));
  }
  for (let i = 0; i < stmts.length; i += 100) {
    const res = await env.DB.batch(stmts.slice(i, i + 100));
    kq.them += res.filter((r, k) => k % 2 === 0 && (r.meta?.changes ?? 0) > 0).length;
  }
}

export async function raSoatDem(env: Env, nguon: string): Promise<KetQuaRaSoat> {
  const kq: KetQuaRaSoat = { luc: new Date().toISOString(), nguon, nhom: {}, them: 0, bo_sung: 0, khong_thay: 0, loi: [] };
  try { await chay(env, kq); } catch (e) { kq.loi.push(`Dừng giữa chừng: ${(e as Error).message}`); }
  return luu(env, kq); // luôn lưu kết quả (kể cả khi dừng giữa chừng) để màn Kết nối hệ thống thấy
}

async function chay(env: Env, kq: KetQuaRaSoat) {
  for (const he of ["suachua", "linhkien"] as HeGoc[]) {
    const sys = await heSystem(env, he);
    if (!sys) { kq.loi.push(`Chưa cấu hình kết nối ${he === "suachua" ? "app Bảo hành" : "app Đặt LK"}`); continue; }
    for (const n of NHOM.filter((x) => x.he === he)) {
      try { await raSoatNhom(env, sys.id, n, kq); } catch (e) { kq.loi.push(`${n.ten}: ${(e as Error).message}`); }
    }
    try { await themDangMo(env, he, sys.id, kq); } catch (e) { kq.loi.push(`${he} đang mở: ${(e as Error).message}`); }
  }
}

async function luu(env: Env, kq: KetQuaRaSoat): Promise<KetQuaRaSoat> {
  kq.xong_luc = new Date().toISOString();
  await env.TOKEN_CACHE.put(KV_KEY, JSON.stringify(kq)).catch(() => undefined);
  if (kq.loi.length) console.error("[raSoatDem]", kq.loi.join(" | "));
  return kq;
}

export async function ketQuaRaSoatGanNhat(env: Env): Promise<KetQuaRaSoat | null> {
  const s = await env.TOKEN_CACHE.get(KV_KEY);
  if (!s) return null;
  const kq = JSON.parse(s) as KetQuaRaSoat;
  if (!kq.nhom) kq.nhom = { "BH-": kq.bh ?? { xet: 0, doi: 0 }, "TR-": kq.tr ?? { xet: 0, doi: 0 } };
  kq.bo_sung ??= 0;
  return kq;
}
