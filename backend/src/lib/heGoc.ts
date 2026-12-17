import type { Env, ExternalSystemRow } from "../types";
import { fetchExternalSystem } from "./externalFetch";
import { baoKetNoiLoi } from "./thongBao";

// Client gọi API "Kho" của 2 hệ gốc (07/12/2026, KE_HOACH_GD0_GD1.md mục 3.2):
//   suachua  (App Bảo hành đổi trả)  → <origin>/api/partner/kho-action/...
//   linhkien (App Đặt linh kiện)     → <origin>/api/khovan-partner/kho-action/...
// Khoá = external_systems.action_api_key, header = lookup_auth_header (X-Khovan-Key), origin suy từ lookup_url (như partnerActions.ts).
// Mỗi lần gọi ghi sức khoẻ kết nối (last_outbound_ok_at / last_outbound_err*) cho màn Kết nối hệ thống.

export type HeGoc = "suachua" | "linhkien";
const SYSTEM_CODE: Record<HeGoc, string> = { suachua: "suachua", linhkien: "linh_kien_app" };
const PREFIX: Record<HeGoc, string> = { suachua: "/api/partner/kho-action", linhkien: "/api/khovan-partner/kho-action" };

export type KetQuaGoi<T = unknown> =
  | { ok: true; status: number; data: T }
  // tamThoi = lỗi mạng / hết giờ / 5xx / 401 khoá → đáng thử lại (chốt Q6); còn lại là lỗi nghiệp vụ, không thử lại.
  | { ok: false; status: number; maLoi: string; thongBao: string; tamThoi: boolean; data?: Record<string, unknown> };

export async function heSystem(env: Env, he: HeGoc) {
  return env.DB.prepare("SELECT * FROM external_systems WHERE code = ? AND active = 1").bind(SYSTEM_CODE[he]).first<ExternalSystemRow>();
}

async function ghiSucKhoe(env: Env, id: string, loi: string | null) {
  const now = new Date().toISOString();
  if (loi) {
    // 14/12/2026: kết nối chuyển từ TỐT sang LỖI (lần đầu) → báo Quản trị viên (không lặp mỗi lần gọi lỗi tiếp theo).
    const cu = await env.DB.prepare("SELECT name, last_outbound_ok_at, last_outbound_err_at FROM external_systems WHERE id = ?").bind(id)
      .first<{ name: string; last_outbound_ok_at: string | null; last_outbound_err_at: string | null }>().catch(() => null);
    const dangTot = !!cu && (!cu.last_outbound_err_at || (!!cu.last_outbound_ok_at && cu.last_outbound_ok_at > cu.last_outbound_err_at));
    if (cu && dangTot) await baoKetNoiLoi(env, cu.name, loi).catch((e) => console.error("[thongBao]", e));
  }
  const stmt = loi
    ? env.DB.prepare("UPDATE external_systems SET last_outbound_err = ?, last_outbound_err_at = ? WHERE id = ?").bind(loi.slice(0, 300), now, id)
    : env.DB.prepare("UPDATE external_systems SET last_outbound_ok_at = ? WHERE id = ?").bind(now, id);
  await stmt.run().catch(() => undefined);
}

export async function goiHeGoc<T = unknown>(
  env: Env,
  he: HeGoc,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  opts: { dungKhoaDoc?: boolean; timeoutMs?: number } = {}
): Promise<KetQuaGoi<T>> {
  const sys = await heSystem(env, he);
  const key = opts.dungKhoaDoc ? sys?.lookup_api_key : sys?.action_api_key;
  if (!sys || !sys.lookup_url || !key) {
    return { ok: false, status: 0, maLoi: "CHUA_CAU_HINH", thongBao: `Chưa cấu hình đủ kết nối "${SYSTEM_CODE[he]}" (Cài đặt › Kết nối hệ thống)`, tamThoi: true };
  }
  const url = `${new URL(sys.lookup_url).origin}${opts.dungKhoaDoc ? "" : PREFIX[he]}${path}`;
  const headers: Record<string, string> = { [sys.lookup_auth_header || "X-Khovan-Key"]: key };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10_000);
  try {
    const res = await fetchExternalSystem(env, sys.code, url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok) {
      await ghiSucKhoe(env, sys.id, null);
      return { ok: true, status: res.status, data: data as T };
    }
    const maLoi = String(data?.error ?? `HTTP_${res.status}`);
    const tamThoi = res.status >= 500 || res.status === 401 || res.status === 429;
    if (tamThoi) await ghiSucKhoe(env, sys.id, `${res.status} ${maLoi}`);
    else await ghiSucKhoe(env, sys.id, null); // kết nối vẫn tốt, chỉ là lỗi nghiệp vụ
    return { ok: false, status: res.status, maLoi, thongBao: moTaLoi(maLoi, data), tamThoi, data: data ?? undefined };
  } catch (err: unknown) {
    const e = err as { name?: string; message?: string };
    const msg = e?.name === "AbortError" ? "Hết thời gian chờ" : String(e?.message ?? err);
    await ghiSucKhoe(env, sys.id, msg);
    return { ok: false, status: 0, maLoi: "MANG", thongBao: `Không kết nối được ${SYSTEM_CODE[he]}: ${msg}`, tamThoi: true };
  } finally {
    clearTimeout(timer);
  }
}

// Diễn giải mã lỗi hệ gốc cho Kho đọc.
export function moTaLoi(maLoi: string, data?: Record<string, unknown> | null): string {
  switch (maLoi) {
    case "REQUIRE_LY_DO_CHAM":
    case "MISSING_LY_DO_CHAM":
      return "Đã quá hạn SLA — cần nhập lý do chậm";
    case "LY_DO_CHAM_KHONG_HOP_LE":
      return "Lý do chậm không hợp lệ";
    case "WRONG_STATE": {
      const tt = data?.trang_thai ? ` (hiện: ${data.trang_thai})` : "";
      return `Không còn ở bước chờ Kho nhận${tt}`;
    }
    case "NOT_FOUND":
      return "Không tìm thấy mã này ở hệ gốc";
    case "UNKNOWN_ACTOR":
      return `Tài khoản của bạn chưa là Kho đang hoạt động ở hệ gốc${data?.detail ? ` — ${data.detail}` : ""}`;
    case "DA_GUI_LAI":
      return String(data?.detail ?? "Đơn trong thùng đã được KTV gửi lại bằng thùng khác — nhận thùng mới");
    case "FORBIDDEN_ROLE":
      return "Tài khoản của bạn ở hệ gốc chưa có quyền Kho";
    case "SO_LUONG_KHONG_HOP_LE":
      return "Số lượng thực nhận không hợp lệ";
    case "STATE_CHANGED":
      return "Dữ liệu vừa thay đổi ở hệ gốc — thử lại";
    case "INVALID_KEY":
      return "Khoá kết nối sai (Cài đặt › Kết nối hệ thống)";
    default:
      return maLoi;
  }
}

// ---- Các lệnh cụ thể ----

export type ThungBH = {
  id: string; nguoi_tao: string; nguoi_tao_ho: string | null; mien: string | null; ngay_gui: string; hinh_thuc_gui: string | null;
  don_vi_van_chuyen: string | null; ma_van_don: string | null; ma_ktv: string | null; ten_ktv: string | null; so_don: number; so_lk: number;
  qua_han: boolean; kho_tc_lan: number; bat_ly_do?: boolean;
  /** 17/12/2026: thùng app Bảo hành tự huỷ vì "Không có hàng về kho" (≤ 60 ngày) — chỉ có khi gọi kem_huy; gui_lai_bang = thùng KTV đã gửi lại cùng đơn */
  da_huy?: number; huy_luc?: string | null; gui_lai_bang?: string | null;
};
export type DongTra = {
  id: string; ma_thung_tra: string; nguoi_tao: string; ma_lk: string; ten_lk_snapshot: string; so_luong_de_xuat: number;
  so_luong_thuc_xuat: number | null; ma_ktv: string | null; ten_ktv: string | null; qua_han: boolean; qua_10_ngay: number;
  /** 14/12/2026: PXK gốc + mã sự cố SC… / TSC… (Kho quét / gõ 2 mã này cũng ra thùng) */
  ma_xuat_kho?: string | null; ma_yeu_cau_su_co?: string | null;
};

export function dsThungDangGui(env: Env, p: { q?: string; ktv?: string; mien?: string | null; kemHuy?: boolean }) {
  const qs = new URLSearchParams();
  if (p.kemHuy) qs.set("kem_huy", "1");
  if (p.q) qs.set("q", p.q);
  if (p.ktv) qs.set("ktv", p.ktv);
  if (p.mien) qs.set("mien", p.mien);
  return goiHeGoc<{ thung: ThungBH[] }>(env, "suachua", "GET", `/thung-dang-gui?${qs}`);
}

export function dsTraChoKho(env: Env, p: { q?: string; ktv?: string }) {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.ktv) qs.set("ktv", p.ktv);
  return goiHeGoc<{ tra_hang: DongTra[] }>(env, "linhkien", "GET", `/tra-hang/cho-kho?${qs}`);
}

export function lyDoChamLinhKien(env: Env) {
  return goiHeGoc<{ ly_do: { id: number; ten_ly_do: string }[] }>(env, "linhkien", "GET", "/ly-do-cham");
}

export function trangThaiThung(env: Env, ids: string[]) {
  return goiHeGoc<{ thung: { id: string; trang_thai: string; admin_tiep_nhan: number; admin_nguoi_nhan: string | null; admin_thoi_gian_nhan: string | null; tu_choi_tt: string | null; tu_choi_ly_do: string | null }[] }>(
    env, "suachua", "GET", `/phieu-gui/trang-thai?ids=${encodeURIComponent(ids.join(","))}`
  );
}

export function tiepNhanThung(env: Env, maThung: string, p: { email: string; ten: string; lyDoCham?: string | null; suCo?: { ly_do: string; ghi_chu?: string } | null }) {
  return goiHeGoc(env, "suachua", "POST", `/phieu-gui/${encodeURIComponent(maThung)}/tiep-nhan`, {
    actor_email: p.email,
    actor_label: p.ten,
    ly_do_cham: p.lyDoCham || undefined,
    bao_su_co: p.suCo || undefined,
    // 17/12/2026: thùng bị app Bảo hành tự huỷ (không có hàng về kho, ≤ 60 ngày) → mở lại rồi tiếp nhận; thùng đang gửi bình thường bỏ qua cờ này
    mo_lai_huy: true,
  });
}

export function khoXacNhanTra(env: Env, maThung: string, p: { email: string; slThucNhan?: number | null; lyDoChamId?: number | null; ghiChu?: string | null }) {
  return goiHeGoc(env, "linhkien", "POST", `/tra-hang/${encodeURIComponent(maThung)}/kho-xac-nhan`, {
    actor_email: p.email,
    so_luong_thuc_nhan: p.slThucNhan ?? undefined,
    ly_do_cham_id: p.lyDoChamId ?? undefined,
    ghi_chu: p.ghiChu || undefined,
  });
}

export function pingHeGoc(env: Env, he: HeGoc) {
  return goiHeGoc(env, he, "GET", "/ping", undefined, { timeoutMs: 6000 });
}

// 15/12/2026 ("mục nhập mã ID case hoặc id lada (giống bên hệ thống bên đổi trả)"): tra 1 mã yêu cầu qua app Bảo hành (case DVBH → mã Lada).
export type KetQuaMaYc = {
  ma: string; loai: "case" | "lada"; found: boolean; loi: string | null;
  preview: { khach_hang: string | null; san_pham: string | null; hang: string | null; seri: string | null; ktv: string | null; tinh: string | null;
    quan_huyen: string | null; khu_vuc: string | null; tien_do: string | null; mo_ta_loi: string | null; ngay_mua: string | null } | null;
};
export function traMaYeuCau(env: Env, ma: string) {
  return goiHeGoc<KetQuaMaYc>(env, "suachua", "GET", `/tra-ma-yeu-cau?id=${encodeURIComponent(ma)}`, undefined, { timeoutMs: 15_000 });
}
