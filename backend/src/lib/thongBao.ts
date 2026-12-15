import type { Env } from "../types";
import { guiPushNguoiDung, coCauHinhPush, type PushPayload } from "./webPush";

// THÔNG BÁO ĐẨY THEO VAI TRÒ (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md mục A.1) — tức thì từng phiếu, gộp theo tag = mã phiếu.
//   Hệ gốc báo phiếu chờ gửi mới (TR-, họ PXK)          → Kho + Điều vận cùng miền        → /gui-di/:id
//   Hệ gốc báo thùng sắp về mới (BH-, TRA-)              → Kho + Điều vận cùng miền        → /giao-nhan/nhan-hang?ma=…
//   Phiếu giao nhận chờ Kế toán / chờ SCVP               → Kế toán / KTV SCVP cùng miền    → /giao-nhan/:id
//   Phiếu của mình lỗi nghiệp vụ (lượt tự đẩy) / chưa đẩy được sau 3 lần / bị từ chối → người Kho nhận hàng → /giao-nhan/:id
//   Kết nối hệ gốc chuyển sang lỗi (lần đầu, không lặp) → Quản trị viên                   → /settings/external-systems
// "Cùng miền": tài khoản không đặt miền (users.mien trống) nhận cả 2 miền; phiếu chưa rõ miền gửi mọi người đúng vai.
// Quản trị viên KHÔNG nhận việc của Kho (chọn theo tên vai trò, không theo quyền "*"). Rà soát đêm / đồng bộ bù KHÔNG gọi file này.
// Lỗi gửi chỉ ghi log — không bao giờ làm hỏng nghiệp vụ (gọi trong waitUntil hoặc bọc catch).

type Vai = "kho" | "dieu_van" | "ke_toan" | "scvp" | "admin";

async function nguoiTheoVai(env: Env, vai: Vai[], mien: string | null): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.status = 'active' AND r.name IN (SELECT value FROM json_each(?1))
        AND (?2 IS NULL OR u.mien IS NULL OR u.mien = ?2)
        AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)`
  ).bind(JSON.stringify(vai), mien === "MB" || mien === "MN" ? mien : null).all<{ id: string }>();
  return results.map((r) => r.id);
}

async function guiNhieu(env: Env, userIds: string[], p: PushPayload) {
  const ds = [...new Set(userIds)];
  await Promise.all(ds.map((id) => guiPushNguoiDung(env, id, p).catch((e) => { console.error("[thongBao]", e); return 0; })));
}

/** Đặt việc gửi chạy nền nếu có ExecutionContext (request), không thì chờ luôn (cron). Không ném lỗi. */
export function chayNen(ctx: { waitUntil(p: Promise<unknown>): void } | undefined, p: Promise<unknown>) {
  const an = p.catch((e) => console.error("[thongBao]", e));
  if (ctx) ctx.waitUntil(an); else return an;
}

const TIEN_TO_GUI = ["TR", "PXK", "PMH", "PCN", "PTL"];
const TIEN_TO_VE = ["BH", "TRA"];

/** Hệ gốc vừa đẩy sang 1 đơn MỚI (không trùng) qua POST /api/v1/inbound/orders. */
export async function baoDonMoiTuHeGoc(env: Env, d: { id: string; order_code: string; mien: string | null; sender_name?: string | null; loai_don?: string | null; he?: string }) {
  if (!coCauHinhPush(env)) return;
  const tienTo = d.order_code.split("-")[0].toUpperCase();
  const laTra = d.loai_don === "tra_hang" || d.loai_don === "tra_hang_qc";
  const he = d.he ? ` · ${d.he}` : "";
  if (TIEN_TO_GUI.includes(tienTo) && !laTra) {
    await guiNhieu(env, await nguoiTheoVai(env, ["kho", "dieu_van"], d.mien), {
      title: `Phiếu chờ gửi mới: ${d.order_code}`, body: `${d.sender_name ?? "Hệ gốc báo phiếu cần Kho gửi"}${d.mien ? ` · ${d.mien}` : ""}${he}`,
      url: `/gui-di/${d.id}`, tag: d.order_code,
    });
  } else if (TIEN_TO_VE.includes(tienTo) || (laTra && tienTo !== "TR")) {
    await guiNhieu(env, await nguoiTheoVai(env, ["kho", "dieu_van"], d.mien), {
      title: `Hàng sắp về kho: ${d.order_code}`, body: `${d.sender_name ?? "Hệ gốc báo thùng đã gửi về kho"}${d.mien ? ` · ${d.mien}` : ""}${he}`,
      url: `/giao-nhan/nhan-hang?ma=${encodeURIComponent(d.order_code)}`, tag: d.order_code,
    });
  }
}

/** Phiếu giao nhận vừa tạo có ticket chờ Kế toán / SCVP. */
export async function baoChoXacNhan(env: Env, d: { id: string; order_code: string; mien: string | null; dept: string; sender_name?: string | null }) {
  if (!coCauHinhPush(env)) return;
  const vai: Vai | null = d.dept === "dept_ke_toan" ? "ke_toan" : d.dept === "dept_scvp" ? "scvp" : null;
  if (!vai) return;
  await guiNhieu(env, await nguoiTheoVai(env, [vai], d.mien), {
    title: `${vai === "ke_toan" ? "Chờ Kế toán xác nhận" : "Chờ SCVP xác nhận"}: ${d.order_code}`,
    body: `${d.sender_name ?? "Kho vừa nhận hàng"} — mở phiếu để xác nhận`, url: `/giao-nhan/${d.id}`, tag: `${d.order_code}-xn`,
  });
}

/** Báo người Kho đã nhận hàng của phiếu (shipments.goods_received_by). */
export async function baoNguoiNhanPhieu(env: Env, shipmentId: string, tieuDe: string, noiDung: string, tagDuoi: string) {
  if (!coCauHinhPush(env)) return;
  const s = await env.DB.prepare("SELECT order_code, goods_received_by FROM shipments WHERE id = ?").bind(shipmentId)
    .first<{ order_code: string; goods_received_by: string | null }>();
  if (!s?.goods_received_by) return;
  await guiNhieu(env, [s.goods_received_by], { title: `${tieuDe}: ${s.order_code}`, body: noiDung.slice(0, 180), url: `/giao-nhan/${shipmentId}`, tag: `${s.order_code}-${tagDuoi}` });
}

/** Kết nối 1 hệ gốc vừa chuyển từ tốt sang lỗi (chỉ lần chuyển, không lặp mỗi lần gọi lỗi). */
export async function baoKetNoiLoi(env: Env, tenHe: string, loi: string) {
  if (!coCauHinhPush(env)) return;
  await guiNhieu(env, await nguoiTheoVai(env, ["admin"], null), {
    title: `Kết nối ${tenHe} đang lỗi`, body: loi.slice(0, 180), url: "/settings/external-systems", tag: `ket-noi-${tenHe}`,
  });
}

/** Thiếu hàng MỚI chờ Kho (Đợt 3, 14/12/2026) → vai Kho cùng miền → mở chi tiết Thiếu hàng. */
export async function baoThieuHangMoi(env: Env, d: { loai: string; ma: string; ten: string; so_luong: number | null; ktv: string | null; mien: string | null }) {
  if (!coCauHinhPush(env)) return;
  await guiNhieu(env, await nguoiTheoVai(env, ["kho"], d.mien), {
    title: `${d.loai === "NTH" ? "KTV báo nhận thiếu" : "Thiếu hàng mới"}: ${d.ma}`, body: `${d.ten}${d.so_luong ? ` × ${d.so_luong}` : ""}${d.ktv ? ` · ${d.ktv}` : ""}${d.mien ? ` · ${d.mien}` : ""}`,
    url: `/thieu-hang/${d.loai}/${encodeURIComponent(d.ma)}`, tag: d.ma,
  });
}

/** Kéo đối chiếu thấy phiếu mà kênh đẩy app Đặt LK bỏ sót → Quản trị viên (kiểm kênh đẩy / khoá). */
export async function baoKeoBoSot(env: Env, soPhieu: number) {
  if (!coCauHinhPush(env)) return;
  await guiNhieu(env, await nguoiTheoVai(env, ["admin"], null), {
    title: "Kênh đẩy thiếu hàng bỏ sót phiếu", body: `Lượt kéo đối chiếu vừa vá ${soPhieu} phiếu thiếu hàng app Đặt LK không đẩy sang — kiểm kênh đẩy / khoá.`,
    url: "/settings/external-systems", tag: "thieu-hang-bo-sot",
  });
}
