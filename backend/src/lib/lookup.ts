import type { Env, ExternalSystemRow } from "../types";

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
};

// Một số hệ thống ngoài (đã khai báo trong external_systems) thực ra là Worker cùng
// tài khoản Cloudflare với khovan — gọi fetch() thẳng URL public sẽ bị chặn lỗi 1042
// (chống SSRF). Map theo external_systems.code -> tên Service Binding tương ứng đã
// khai trong wrangler.toml, dùng env[binding].fetch() thay vì fetch() thường cho các
// hệ thống này. Hệ thống ngoài thật (khác account) không nằm trong map, giữ nguyên
// hành vi fetch() cũ.
const SAME_ACCOUNT_SERVICE: Record<string, keyof Env> = {
  suachua: "GUI_BAO_HANH_SERVICE",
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

// Gọi song song mọi hệ thống ngoài đang bật có cấu hình lookup_url, thay {code}
// bằng mã đơn hàng thực tế. Mỗi lời gọi có timeout riêng để 1 hệ thống chậm/lỗi
// không chặn các hệ thống còn lại.
export async function lookupOrderAcrossSystems(env: Env, orderCode: string): Promise<LookupResult[]> {
  const { results: systems } = await env.DB.prepare(
    "SELECT * FROM external_systems WHERE active = 1 AND lookup_url IS NOT NULL AND lookup_url != ''"
  ).all<ExternalSystemRow>();

  if (!systems?.length) return [];

  return Promise.all(
    systems.map(async (system): Promise<LookupResult> => {
      const base = { system_id: system.id, system_code: system.code, system_name: system.name };
      try {
        const url = system.lookup_url!.replace("{code}", encodeURIComponent(orderCode));
        const headers: Record<string, string> = {};
        if (system.lookup_api_key) {
          headers[system.lookup_auth_header || "X-Api-Key"] = system.lookup_api_key;
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const serviceBinding = SAME_ACCOUNT_SERVICE[system.code];
        const res = await (
          serviceBinding
            ? (env[serviceBinding] as Fetcher).fetch(url, { headers, signal: controller.signal })
            : fetch(url, { headers, signal: controller.signal })
        ).finally(() => clearTimeout(timeout));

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
    })
  );
}
