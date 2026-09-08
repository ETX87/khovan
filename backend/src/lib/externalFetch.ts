import type { Env } from "../types";

// Một số hệ thống ngoài (khai báo trong external_systems) thực ra là Worker cùng tài khoản
// Cloudflare với khovan — gọi fetch() thẳng URL public sẽ bị chặn lỗi 1042 (chống SSRF).
// Map theo external_systems.code -> tên Service Binding tương ứng đã khai trong
// wrangler.toml, dùng env[binding].fetch() thay vì fetch() thường cho các hệ thống này.
// Hệ thống ngoài thật (khác account) không nằm trong map, giữ nguyên hành vi fetch() cũ.
// Dùng chung giữa lib/lookup.ts (tra cứu, đọc) và lib/partnerActions.ts (hành động, ghi).
export const SAME_ACCOUNT_SERVICE: Record<string, keyof Env> = {
  suachua: "GUI_BAO_HANH_SERVICE",
  linh_kien_app: "LINH_KIEN_SERVICE",
};

export function fetchExternalSystem(env: Env, systemCode: string, url: string, init: RequestInit): Promise<Response> {
  const binding = SAME_ACCOUNT_SERVICE[systemCode];
  return binding ? (env[binding] as Fetcher).fetch(url, init) : fetch(url, init);
}
