import type { Env, ExternalSystemRow } from "../types";
import { fetchExternalSystem } from "./externalFetch";

export type PartnerActionResult = { ok: true; data: unknown } | { ok: false; error: string };

// Gọi 1 API "hành động" (đổi trạng thái, ghi dữ liệu) sang hệ thống ngoài — khác
// lib/lookup.ts (chỉ đọc, dùng lookup_api_key). Dùng action_api_key riêng (quyền ghi,
// tách khỏi quyền đọc theo nguyên tắc least-privilege) — cùng header xác thực đã khai
// ở lookup_auth_header. Base URL suy ra từ origin của lookup_url (không thêm cột mới).
// Đây là hành động Kho chủ động bấm trong khovan nên PHẢI trả lỗi rõ cho người gọi,
// không được nuốt âm thầm như các webhook nền khác trong dự án.
export async function callPartnerAction(env: Env, systemCode: string, path: string, body: unknown): Promise<PartnerActionResult> {
  const system = await env.DB.prepare("SELECT * FROM external_systems WHERE code = ? AND active = 1")
    .bind(systemCode)
    .first<ExternalSystemRow & { action_api_key: string | null }>();
  if (!system || !system.lookup_url || !system.action_api_key) {
    return { ok: false, error: `Chưa cấu hình đầy đủ hệ thống "${systemCode}" (thiếu action_api_key)` };
  }

  const origin = new URL(system.lookup_url).origin;
  const url = `${origin}${path}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    [system.lookup_auth_header || "X-Api-Key"]: system.action_api_key,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetchExternalSystem(env, system.code, url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg = (data as { error?: string } | null)?.error || `HTTP ${res.status}`;
      return { ok: false, error: errMsg };
    }
    return { ok: true, data };
  } catch (err: any) {
    const message = err?.name === "AbortError" ? "Quá thời gian chờ (10s)" : String(err?.message ?? err);
    return { ok: false, error: message };
  }
}
