import type { Env } from "../types";
import { chuanMien } from "./mien";
import { goiHeGoc } from "./heGoc";
import { baoThieuHangMoi, baoKeoBoSot } from "./thongBao";

// THIẾU HÀNG — bản sao ticket TLK / THB của app Đặt LK (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md K1–K7).
// Nguồn chuẩn = app Đặt LK. Có 2 đường vào bảng `thieu_hang`, cùng 1 hàm lưu `luuBanTin`:
//   ĐẨY: app Đặt LK gửi POST /api/v1/thieu-hang mỗi lần tạo / đổi trạng thái (routes/thieu-hang-in.ts)
//   KÉO: `keoDoiChieu` (cron mỗi 30 phút + khi mở màn Thiếu hàng, tối đa 1 lần / 2 phút) hỏi GET /thieu-hang/cho-kho → sửa bản lệch,
//        đóng bản đã đóng bên app LK; bản kéo thấy mà kênh đẩy chưa có / cũ hơn = "đẩy bỏ sót" → báo Quản trị viên (trừ lần kéo đầu tiên).
// Phiếu MỚI chờ Kho ("Cho kho xu ly", lần đầu khovan thấy) → thông báo đẩy Kho cùng miền (trừ lần kéo đầu tiên — tránh báo dồn hàng trăm phiếu cũ).

export const TT_THIEU: Record<string, [string, "cam" | "ok" | "red" | ""]> = {
  "Cho kho xu ly": ["Chờ Kho xử lý", "cam"],
  "Kho da tiep nhan": ["Kho đã tiếp nhận", ""],
  "Kho da cap nhat": ["Kho đã cập nhật", ""],
  "Cho mua hang": ["Chờ Mua hàng", ""],
  "Mua hang da len EO": ["Mua hàng đã lên EO", ""],
  "Mua hang da dat": ["Mua hàng đã đặt", ""],
  "Kho xac nhan hang da ve": ["Hàng đã về", "ok"],
  "Kho tu choi sai TT": ["Kho từ chối (sai TT)", "red"],
  "Kho tu choi": ["Kho từ chối", "red"],
  "Mua hang tu choi": ["Mua hàng từ chối", "red"],
  "Da ket thuc": ["Đã kết thúc", "ok"],
  "Da huy bo": ["Đã huỷ", "red"],
  // NTH — KTV báo nhận thiếu (15/12/2026)
  "Cho kho kiem tra": ["Chờ Kho kiểm tra", "cam"],
  "Cho ke toan": ["Chờ Kế toán", ""],
  "Da hoan tien": ["Đã hoàn tiền", "ok"],
  "Da gui bu": ["Đã gửi bù", "ok"],
  "Da can doi": ["Đã cân đối", "ok"],
  "Da huy": ["Đã huỷ", "red"],
};

export type BanTin = {
  loai: "TLK" | "THB" | "NTH"; ma: string; ma_lk?: string | null; ten_lk?: string | null; so_luong?: number | null; ktv_email?: string | null; ktv_ten?: string | null;
  khu_vuc_ma?: string | null; mien?: string | null; ma_su_co?: string | null; ma_don_goc?: string | null; trang_thai: string; dang_mo: boolean;
  ngay_du_kien?: string | null; ma_eo?: string | null; eo_ve_du?: string | null; ly_do?: string | null; ghi_chu?: string | null; nguoi_xu_ly?: string | null;
  work_url?: string | null; ngay_tao_goc?: string | null; cap_nhat_goc?: string | null; doc_luc: string;
};
type DongCu = { loai: string; ma: string; trang_thai: string; dang_mo: number; cap_nhat_goc: string | null; doc_luc: string };

/** Lưu nhiều bản tin (UPSERT theo doc_luc). Trả các bản MỚI (khovan chưa có) và số bản đã ghi. */
export async function luuBanTin(env: Env, items: BanTin[], nguon: "day" | "keo"): Promise<{ ghi: number; moi: BanTin[]; cu: Map<string, DongCu> }> {
  const cu = new Map<string, DongCu>();
  if (!items.length) return { ghi: 0, moi: [], cu };
  const keys = items.map((i) => `${i.loai}|${i.ma.trim().toUpperCase()}`);
  for (let k = 0; k < keys.length; k += 400) {
    const { results } = await env.DB.prepare(
      "SELECT loai, ma, trang_thai, dang_mo, cap_nhat_goc, doc_luc FROM thieu_hang WHERE loai || '|' || ma IN (SELECT value FROM json_each(?))"
    ).bind(JSON.stringify(keys.slice(k, k + 400))).all<DongCu>();
    for (const r of results) cu.set(`${r.loai}|${r.ma}`, r);
  }
  const now = new Date().toISOString();
  const lenh = items.map((i) => {
    const mien = chuanMien(i.mien) ?? chuanMien(i.khu_vuc_ma);
    const url = i.work_url && /^https?:\/\//i.test(i.work_url) ? i.work_url : null;
    return env.DB.prepare(
      `INSERT INTO thieu_hang (loai, ma, ma_lk, ten_lk, so_luong, ktv_email, ktv_ten, khu_vuc_ma, mien, ma_su_co, ma_don_goc, trang_thai, dang_mo,
              ngay_du_kien, ma_eo, eo_ve_du, ly_do, ghi_chu, nguoi_xu_ly, work_url, ngay_tao_goc, cap_nhat_goc, doc_luc, nhan_luc, nguon)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25)
       ON CONFLICT(loai, ma) DO UPDATE SET ma_lk = excluded.ma_lk, ten_lk = excluded.ten_lk, so_luong = excluded.so_luong,
              ktv_email = excluded.ktv_email, ktv_ten = excluded.ktv_ten, khu_vuc_ma = excluded.khu_vuc_ma, mien = excluded.mien,
              ma_su_co = excluded.ma_su_co, ma_don_goc = excluded.ma_don_goc, trang_thai = excluded.trang_thai, dang_mo = excluded.dang_mo,
              ngay_du_kien = excluded.ngay_du_kien, ma_eo = excluded.ma_eo, eo_ve_du = excluded.eo_ve_du, ly_do = excluded.ly_do,
              ghi_chu = excluded.ghi_chu, nguoi_xu_ly = excluded.nguoi_xu_ly, work_url = excluded.work_url, ngay_tao_goc = excluded.ngay_tao_goc,
              cap_nhat_goc = excluded.cap_nhat_goc, doc_luc = excluded.doc_luc, nhan_luc = excluded.nhan_luc, nguon = excluded.nguon
        WHERE excluded.doc_luc >= thieu_hang.doc_luc`
    ).bind(i.loai, i.ma.trim().toUpperCase(), i.ma_lk ?? null, i.ten_lk ?? null, i.so_luong ?? null, i.ktv_email?.toLowerCase() ?? null, i.ktv_ten ?? null,
      i.khu_vuc_ma ?? null, mien, i.ma_su_co ?? null, i.ma_don_goc ?? null, i.trang_thai, i.dang_mo ? 1 : 0, i.ngay_du_kien ?? null, i.ma_eo ?? null,
      i.eo_ve_du ?? null, i.ly_do ?? null, i.ghi_chu ?? null, i.nguoi_xu_ly ?? null, url, i.ngay_tao_goc ?? null, i.cap_nhat_goc ?? null, i.doc_luc, now, nguon);
  });
  let ghi = 0;
  for (let k = 0; k < lenh.length; k += 50) {
    const kq = await env.DB.batch(lenh.slice(k, k + 50));
    ghi += kq.filter((r) => (r.meta?.changes ?? 0) > 0).length;
  }
  const moi = items.filter((i) => !cu.has(`${i.loai}|${i.ma.trim().toUpperCase()}`));
  return { ghi, moi, cu };
}

/** Báo Kho các phiếu mới vừa vào "Chờ Kho xử lý" (gọi sau luuBanTin). */
export async function baoPhieuMoi(env: Env, moi: BanTin[]) {
  // Chỉ ticket TẠO trong 24 giờ gần nhất: ticket cũ lần đầu sang khovan (vd cron app LK cập nhật "EO đã về" kích trigger) không phải việc mới.
  const moc = gioVNChuoi(new Date().toISOString(), 24 * 60);
  const can = moi.filter((i) => i.dang_mo && (i.trang_thai === "Cho kho xu ly" || i.trang_thai === "Cho kho kiem tra") && (i.ngay_tao_goc ?? "") >= moc);
  for (const i of can.slice(0, 30)) {
    await baoThieuHangMoi(env, { loai: i.loai, ma: i.ma.trim().toUpperCase(), ten: `${i.ma_lk ?? ""} ${i.ten_lk ?? ""}`.trim(), so_luong: i.so_luong ?? null,
      ktv: i.ktv_ten ?? i.ktv_email ?? null, mien: chuanMien(i.mien) ?? chuanMien(i.khu_vuc_ma) }).catch((e) => console.error("[thongBao]", e));
  }
}

const KV_KEO = "thieu_hang_keo";
export type KetQuaKeo = { luc: string; nguon: string; xet: number; sua: number; them: number; dong: number; bo_sot: number; loi: string[] };
export const ketQuaKeoGanNhat = async (env: Env) => (await env.TOKEN_CACHE.get(KV_KEO, "json").catch(() => null)) as KetQuaKeo | null;

/** Giờ VN dạng "YYYY-MM-DD HH:MM:SS" (khớp cột log app Đặt LK) của 1 mốc ISO trừ `phut` phút. */
const gioVNChuoi = (iso: string, phut = 0) => new Date(new Date(iso).getTime() + 7 * 3600_000 - phut * 60_000).toISOString().slice(0, 19).replace("T", " ");

export async function keoDoiChieu(env: Env, nguon: "cron" | "mo_man" | string): Promise<KetQuaKeo> {
  const truoc = await ketQuaKeoGanNhat(env);
  const lanDau = !truoc || !!truoc.loi.length && truoc.xet === 0;
  const kq: KetQuaKeo = { luc: new Date().toISOString(), nguon, xet: 0, sua: 0, them: 0, dong: 0, bo_sot: 0, loi: [] };
  try {
    const tu = truoc && !lanDau ? gioVNChuoi(truoc.luc, 15) : "";
    const r = await goiHeGoc<{ items: BanTin[]; doc_luc: string }>(env, "linhkien", "GET", `/thieu-hang/cho-kho${tu ? `?cap_nhat_tu=${encodeURIComponent(tu)}` : ""}`, undefined, { timeoutMs: 20_000 });
    if (!r.ok) { kq.loi.push(`App Đặt LK: ${r.thongBao}`); return await luuKeo(env, kq); }
    const items = r.data.items ?? [];
    kq.xet = items.length;
    const { moi, cu } = await luuBanTin(env, items, "keo");
    kq.them = moi.length;
    // "Đẩy bỏ sót" chỉ tính thay đổi bên app LK đã cũ hơn 5 phút (bản tin đẩy vừa gửi có thể đang trên đường).
    const moc5 = gioVNChuoi(kq.luc, 5);
    const cuRoi = (i: BanTin) => (i.cap_nhat_goc ?? i.ngay_tao_goc ?? "") < moc5;
    for (const i of items) {
      const c = cu.get(`${i.loai}|${i.ma.trim().toUpperCase()}`);
      if (!c) continue;
      if (c.trang_thai !== i.trang_thai || (c.cap_nhat_goc ?? "") < (i.cap_nhat_goc ?? "")) {
        kq.sua++;
        if (cuRoi(i)) kq.bo_sot++;
      }
    }
    if (!lanDau) kq.bo_sot += moi.filter(cuRoi).length;
    // Bản khovan còn "mở" mà app LK không còn trả trong tập mở → hỏi chi tiết từng phiếu (tối đa 50 / lượt) để đóng đúng trạng thái.
    const moApp = new Set(items.filter((i) => i.dang_mo).map((i) => `${i.loai}|${i.ma.trim().toUpperCase()}`));
    const { results: moKv } = await env.DB.prepare("SELECT loai, ma FROM thieu_hang WHERE dang_mo = 1 AND loai IN ('TLK', 'THB', 'NTH')").all<{ loai: string; ma: string }>();
    const lech = moKv.filter((x) => !moApp.has(`${x.loai}|${x.ma}`)).slice(0, 50);
    for (const x of lech) {
      const ct = await goiHeGoc<{ item: BanTin }>(env, "linhkien", "GET", `/thieu-hang/${x.loai}/${encodeURIComponent(x.ma)}`);
      if (ct.ok && ct.data.item) { await luuBanTin(env, [ct.data.item], "keo"); kq.dong++; if (!lanDau) kq.bo_sot++; }
      else if (!ct.ok && ct.status === 404) {
        await env.DB.prepare("UPDATE thieu_hang SET dang_mo = 0, trang_thai = 'Khong con ben he goc', nhan_luc = ? WHERE loai = ? AND ma = ?").bind(kq.luc, x.loai, x.ma).run();
        kq.dong++;
      }
    }
    if (!lanDau) await baoPhieuMoi(env, moi);
    if (!lanDau && kq.bo_sot > 0 && nguon === "cron") await baoKeoBoSot(env, kq.bo_sot).catch((e) => console.error("[thongBao]", e));
  } catch (e) {
    kq.loi.push((e as Error).message);
  }
  return await luuKeo(env, kq);
}

async function luuKeo(env: Env, kq: KetQuaKeo) {
  await env.TOKEN_CACHE.put(KV_KEO, JSON.stringify(kq)).catch(() => undefined);
  return kq;
}
