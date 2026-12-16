import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { sqlMien } from "../lib/mien";
import { goiHeGoc } from "../lib/heGoc";
import { loiChan, viecChan } from "../lib/giaiTrinh";
import { luuBanTin, keoDoiChieu, ketQuaKeoGanNhat, type BanTin } from "../lib/thieuHang";

// MÀN THIẾU HÀNG (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md K3–K7 — Đợt 3). Ticket thiếu LK (TLK) + thiếu hàng bảo hành (THB) của app Đặt LK.
// Danh sách / số đếm đọc bản sao `thieu_hang` (đẩy + kéo đối chiếu); chi tiết hỏi thẳng app Đặt LK (mới nhất + nhật ký), lỗi thì dùng bản sao.
// Thao tác bước Kho gọi app Đặt LK (actor_email = tài khoản khovan đang đăng nhập — phải là tài khoản Kho bên app Đặt LK), OK mới cập nhật bản sao.
const thieuHang = new Hono<AppEnv>();
thieuHang.use("*", requireAuth);

const XEM = ["thieu_hang:xem", "thieu_hang:xu_ly"];
const CHO_HANG = ["Kho da tiep nhan", "Kho da cap nhat", "Cho mua hang", "Mua hang da len EO", "Mua hang da dat"]; // 16/12/2026: + "Mua hang da len EO" (TLK đang mở)

// GET /?keo=1&tat_ca=1 — danh sách: mọi phiếu đang mở + phiếu đóng 90 ngày gần nhất (tat_ca=1: mọi phiếu). keo=1: kéo đối chiếu trước nếu > 2 phút.
thieuHang.get("/", requirePermission(...XEM), async (c) => {
  let keo = await ketQuaKeoGanNhat(c.env);
  if (c.req.query("keo") === "1" && (!keo || Date.now() - new Date(keo.luc).getTime() > 2 * 60_000)) {
    keo = await keoDoiChieu(c.env, "mo_man");
  }
  const tatCa = c.req.query("tat_ca") === "1";
  const { results } = await c.env.DB.prepare(
    // 16/12/2026: qua_han = app Đặt LK đã ghi vi phạm SLA còn mở (Kho tiếp nhận thiếu / Mua hàng đặt hàng) cho phiếu đang mở; han_sla = hạn của bước đó.
    `SELECT th.*, (SELECT q.han FROM qua_han_goc q WHERE q.ma = th.ma AND q.buoc IN ('kho_thieu', 'mua_hang_dat') ORDER BY q.han LIMIT 1) AS han_sla,
            CASE WHEN th.dang_mo = 1 AND EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.ma = th.ma AND q.buoc IN ('kho_thieu', 'mua_hang_dat')) THEN 1 ELSE 0 END AS qua_han
       FROM thieu_hang th WHERE loai IN ('TLK', 'THB', 'NTH') ${tatCa ? "" : "AND (dang_mo = 1 OR nhan_luc >= ?)"} ORDER BY dang_mo DESC, COALESCE(ngay_tao_goc, '') DESC LIMIT 5000`
  ).bind(...(tatCa ? [] : [new Date(Date.now() - 90 * 86400_000).toISOString()])).all();
  return c.json({ phieu: results, keo });
});

// GET /dem — số menu: cùng điều kiện với lọc menu của danh sách + cùng phạm vi miền mặc định (miền tài khoản + phiếu chưa rõ miền).
thieuHang.get("/dem", requirePermission(...XEM), async (c) => {
  const m = sqlMien("mien", c.get("user").mien);
  const r = await c.env.DB.prepare(
    `SELECT SUM(trang_thai = 'Cho kho xu ly') AS cho_kho,
            SUM(trang_thai IN (SELECT value FROM json_each(?)) ) AS cho_hang,
            SUM(COALESCE(eo_ve_du, '') NOT IN ('', '[]', 'null')) AS eo_ve,
            SUM(loai = 'NTH') AS nth, COUNT(*) AS ton,
            SUM(EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.ma = thieu_hang.ma AND q.buoc IN ('kho_thieu', 'mua_hang_dat'))) AS ton_qua_han
       FROM thieu_hang WHERE dang_mo = 1 AND loai IN ('TLK', 'THB', 'NTH')${m.sql}`
  ).bind(JSON.stringify(CHO_HANG), ...m.binds).first<{ cho_kho: number | null; cho_hang: number | null; eo_ve: number | null; nth: number | null; ton: number | null; ton_qua_han: number | null }>();
  return c.json({ th_ton: r?.ton ?? 0, th_ton_qua_han: r?.ton_qua_han ?? 0, th_cho_kho: r?.cho_kho ?? 0, th_cho_hang: r?.cho_hang ?? 0, th_eo_ve: r?.eo_ve ?? 0, th_nth: r?.nth ?? 0 });
});

// GET /keo — kết quả kéo đối chiếu gần nhất (màn Kết nối hệ thống); POST /keo — kéo ngay (Quản trị viên).
thieuHang.get("/keo", requirePermission(...XEM), async (c) => c.json({ keo: await ketQuaKeoGanNhat(c.env) }));
thieuHang.post("/keo", requirePermission("*"), async (c) => c.json({ keo: await keoDoiChieu(c.env, `Admin ${c.get("user").email}`) }));

// GET /:loai/:ma — chi tiết mới nhất từ app Đặt LK (+ nhật ký); app LK lỗi → bản sao khovan kèm cảnh báo.
thieuHang.get("/:loai/:ma", requirePermission(...XEM), async (c) => {
  const loai = c.req.param("loai").toUpperCase(), ma = c.req.param("ma").toUpperCase();
  if (loai !== "TLK" && loai !== "THB" && loai !== "NTH") return c.json({ error: "Loại không hợp lệ" }, 400);
  const r = await goiHeGoc<{ item: BanTin; log: { trang_thai: string; nguoi_xu_ly: string | null; nguoi_ten: string | null; ngay_xu_ly: string; ghi_chu: string | null }[]; nth?: unknown }>(
    c.env, "linhkien", "GET", `/thieu-hang/${loai}/${encodeURIComponent(ma)}`);
  if (r.ok) {
    await luuBanTin(c.env, [r.data.item], "keo");
    const ban = await c.env.DB.prepare(`SELECT th.*, CASE WHEN th.dang_mo = 1 AND EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.ma = th.ma AND q.buoc IN ('kho_thieu', 'mua_hang_dat')) THEN 1 ELSE 0 END AS qua_han FROM thieu_hang th WHERE loai = ? AND ma = ?`).bind(loai, ma).first();
    return c.json({ phieu: ban ?? r.data.item, log: r.data.log, nth: r.data.nth ?? null, nguon: "he_goc" });
  }
  const ban = await c.env.DB.prepare(`SELECT th.*, CASE WHEN th.dang_mo = 1 AND EXISTS (SELECT 1 FROM qua_han_goc q WHERE q.ma = th.ma AND q.buoc IN ('kho_thieu', 'mua_hang_dat')) THEN 1 ELSE 0 END AS qua_han FROM thieu_hang th WHERE loai = ? AND ma = ?`).bind(loai, ma).first();
  if (!ban) return c.json({ error: r.status === 404 ? "Không tìm thấy phiếu" : `Không lấy được từ app Đặt LK: ${r.thongBao}` }, r.status === 404 ? 404 : 502);
  return c.json({ phieu: ban, log: [], nguon: "ban_sao", loi: r.thongBao });
});

// POST /:loai/:ma/thao-tac — bước Kho. TLK: Kho da tiep nhan · Kho da cap nhat · Da co hang · Kho xac nhan hang da ve · Kho tu choi sai TT · Cho mua hang.
//                                    THB: Kho da tiep nhan · Cho mua hang · Kho xac nhan hang da ve · Kho tu choi.
const thaoTacSchema = z.object({
  trang_thai: z.string().min(2).max(40).optional(),
  // NTH (15/12/2026): Kho kiểm tra "KTV báo nhận thiếu" — từ chối (ghi chú bắt buộc) / xác nhận thiếu (SL thực nhận từng dòng + phương án).
  hanh_dong: z.enum(["tu_choi", "dong_y"]).optional(),
  phuong_an: z.enum(["gui_bu", "hoan_tien"]).optional(),
  dong: z.array(z.object({ dat_don_hang_id: z.string().max(40), so_luong_nhan: z.number().int().min(0) })).max(100).optional(),
  ghi_chu: z.string().max(1000).optional(),
  ngay_du_kien: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ma_lk_tuong_duong: z.string().max(40).optional(),
});
const LOI: Record<string, string> = {
  BUOC_KHONG_PHAI_CUA_KHO: "Bước này không phải của Kho",
  ACTOR_KHONG_PHAI_KHO: "Tài khoản của bạn bên app Đặt LK chưa có cờ Kho — nhờ Admin app Đặt LK bật",
  MISSING_ACTOR_EMAIL: "Thiếu tài khoản người thao tác",
  MISSING_GIAI_TRINH: "Tiếp nhận: bắt buộc ghi giải trình lý do thiếu hàng",
  MISSING_THONG_TIN_CAP_NHAT: "Cập nhật: nhập ngày dự kiến mới hoặc ghi chú",
  MISSING_LY_DO_TU_CHOI: "Từ chối: bắt buộc ghi lý do",
  MISSING_GHI_CHU: "Bắt buộc ghi chú / lý do",
  INVALID_TRANG_THAI: "Phiếu đã sang bước khác — tải lại để xem trạng thái mới",
  INVALID_TRANSITION: "Phiếu đã sang bước khác — tải lại để xem trạng thái mới",
  DA_DONG: "Phiếu đã đóng (kết thúc / huỷ) bên app Đặt LK",
  DOI_MA_CHI_KHI_CO_HANG: "Đổi mã tương đương chỉ dùng khi xác nhận có hàng / hàng đã về và đơn gốc đang chờ hàng",
  KHONG_PHAI_LK_TUONG_DUONG: "Mã mới không cùng nhóm linh kiện tương đương với mã đang đặt",
  MA_LK_NOT_FOUND: "Không tìm thấy mã linh kiện mới (hoặc mã đã đổi)",
  INVALID_NGAY: "Ngày dự kiến không hợp lệ",
  INVALID_STATE: "Phiếu đã sang bước khác — tải lại để xem trạng thái mới",
  INVALID_HANH_DONG: "Thao tác không hợp lệ",
  MISSING_PHUONG_AN: "Chọn phương án: gửi bù hàng hoặc hoàn tiền / điều chỉnh SL",
  SO_LUONG_KHONG_HOP_LE: "Số lượng thực nhận không hợp lệ (0 → SL đã xuất)",
  KHONG_CO_DONG_THIEU: "Mọi dòng đều nhận đủ — dùng Từ chối nếu KTV báo sai",
  FORBIDDEN_ROLE: "Tài khoản của bạn bên app Đặt LK chưa có quyền Kho",
};
thieuHang.post("/:loai/:ma/thao-tac", requirePermission("thieu_hang:xu_ly"), async (c) => {
  const loai = c.req.param("loai").toUpperCase(), ma = c.req.param("ma").toUpperCase();
  const b = thaoTacSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!b.success) return c.json({ error: "Dữ liệu không hợp lệ" }, 422);
  const user = c.get("user");
  const d = b.data;
  if (loai === "NTH" ? !d.hanh_dong : !d.trang_thai) return c.json({ error: "Thiếu thao tác" }, 422);
  // 16/12/2026: ticket đã quá SLA bước "Kho tiếp nhận thiếu hàng" (app Đặt LK) mà Kho chưa giải trình → giải trình trước
  if (loai !== "NTH") {
    const chan = await viecChan(c.env, user, { ma: [ma], buoc: ["kho_thieu"] });
    if (chan) return c.json(loiChan(chan), 409);
  }
  const r = loai === "NTH"
    ? await goiHeGoc(c.env, "linhkien", "POST", `/nhan-thieu/${encodeURIComponent(ma)}/kho`, {
        hanh_dong: d.hanh_dong, ghi_chu: d.ghi_chu, phuong_an: d.phuong_an, dong: d.dong, actor_email: user.email })
    : loai === "TLK"
    ? await goiHeGoc(c.env, "linhkien", "POST", `/thieu-lk/${encodeURIComponent(ma)}/log`, {
        trang_thai: d.trang_thai, ghi_chu: d.ghi_chu, ngay_du_kien_co_hang: d.ngay_du_kien, ma_lk_tuong_duong: d.ma_lk_tuong_duong, actor_email: user.email })
    : loai === "THB"
      ? await goiHeGoc(c.env, "linhkien", "POST", `/thieu-hang-bh/${encodeURIComponent(ma)}/log`, {
          trang_thai: d.trang_thai, ghi_chu: d.ghi_chu, ngay_du_kien: d.ngay_du_kien, actor_email: user.email })
      : null;
  if (!r) return c.json({ error: "Loại không hợp lệ" }, 400);
  if (!r.ok) {
    const msg = typeof r.data?.message === "string" ? r.data.message : LOI[r.maLoi] ?? r.thongBao;
    return c.json({ error: msg, ma_loi: r.maLoi }, r.tamThoi ? 502 : 409);
  }
  // Cập nhật bản sao ngay (không chờ app LK đẩy về).
  const ct = await goiHeGoc<{ item: BanTin }>(c.env, "linhkien", "GET", `/thieu-hang/${loai}/${encodeURIComponent(ma)}`);
  if (ct.ok) await luuBanTin(c.env, [ct.data.item], "keo");
  return c.json({ success: true });
});

export default thieuHang;
