import type { Env, ExternalSystemRow } from "../types";
import { fetchExternalSystem } from "./externalFetch";

// Mỗi hệ thống ngoài trả JSON theo schema riêng của họ — cố gắng nhận diện các tên
// trường phổ biến (tiếng Anh/Việt, camelCase/snake_case) để tự điền form nhận hàng.
const FIELD_ALIASES: Record<string, string[]> = {
  sender_name: ["sender_name", "senderName", "nguoi_gui", "nguoiGui", "sender", "ten_nguoi_gui"],
  receiver_name: ["receiver_name", "receiverName", "nguoi_nhan", "nguoiNhan", "receiver", "ten_nguoi_nhan"],
  receiver_address: ["receiver_address", "receiverAddress", "dia_chi", "diaChi", "address"],
  receiver_phone: ["receiver_phone", "receiverPhone", "so_dien_thoai", "sdt", "phone"],
  carrier_name: ["carrier_name", "carrierName", "don_vi_van_chuyen", "hang_van_chuyen", "carrier"],
  tracking_code: ["tracking_code", "trackingCode", "ma_van_don", "maVanDon", "waybill", "waybill_code"],
  export_slip_code: ["export_slip_code", "exportSlipCode", "ma_phieu_xuat_kho", "maPhieuXuatKho", "pxk_code", "slip_code"],
  note: ["note", "ghi_chu", "ghiChu", "content", "description"],
  brand_name: ["brand_name", "brandName", "hang", "ten_hang"],
  partner_name: ["partner_name", "partnerName", "doi_tac", "ten_doi_tac"],
  goods_type: ["goods_type", "goodsType", "loai_hang"],
  // Riêng cho PXK (linh-kien-app) — phân biệt nhánh "trả hàng" (đi qua Nhận hàng ở
  // khovan) với nhánh xuất thường (Gửi cho KTV / Hàng trữ kho) — xem lib/orderPrefix.ts.
  loai_don: ["loai_don", "loaiDon"],
};

function normalizeFields(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as Record<string, unknown>;
  for (const [target, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const alias of aliases) {
      const v = obj[alias];
      if (v !== undefined && v !== null && (typeof v === "string" || typeof v === "number")) {
        out[target] = String(v);
        break;
      }
    }
  }
  return out;
}

export type LookupResult = {
  system_id: string;
  system_code: string;
  system_name: string;
  ok: boolean;
  normalized?: Record<string, string>;
  raw?: unknown;
  error?: string;
};

async function lookupOneSystem(env: Env, system: ExternalSystemRow, orderCode: string): Promise<LookupResult> {
  const base = { system_id: system.id, system_code: system.code, system_name: system.name };
  try {
    const url = system.lookup_url!.replace("{code}", encodeURIComponent(orderCode));
    const headers: Record<string, string> = {};
    if (system.lookup_api_key) {
      headers[system.lookup_auth_header || "X-Api-Key"] = system.lookup_api_key;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetchExternalSystem(env, system.code, url, { headers, signal: controller.signal }).finally(() =>
      clearTimeout(timeout)
    );

    if (!res.ok) {
      if (res.status === 404) return { ...base, ok: false, error: "Không tìm thấy mã đơn ở hệ thống này" };
      return { ...base, ok: false, error: `HTTP ${res.status}` };
    }

    const raw = await res.json();
    return { ...base, ok: true, normalized: normalizeFields(raw), raw };
  } catch (err: any) {
    const message = err?.name === "AbortError" ? "Quá thời gian chờ (5s)" : String(err?.message ?? err);
    return { ...base, ok: false, error: message };
  }
}

// Gọi song song mọi hệ thống ngoài đang bật có cấu hình lookup_url, thay {code}
// bằng mã đơn hàng thực tế. Mỗi lời gọi có timeout riêng để 1 hệ thống chậm/lỗi
// không chặn các hệ thống còn lại.
export async function lookupOrderAcrossSystems(env: Env, orderCode: string): Promise<LookupResult[]> {
  const { results: systems } = await env.DB.prepare(
    "SELECT * FROM external_systems WHERE active = 1 AND lookup_url IS NOT NULL AND lookup_url != ''"
  ).all<ExternalSystemRow>();

  if (!systems?.length) return [];

  return Promise.all(systems.map((system) => lookupOneSystem(env, system, orderCode)));
}
