import type { Env } from "../types";
import { callPartnerAction } from "./partnerActions";
import { orderPrefixOf, isPxkPrefix } from "./orderPrefix";

export function parseLoaiDon(senderInfo: string | null): string | null {
  if (!senderInfo) return null;
  try {
    const parsed = JSON.parse(senderInfo) as { loai_don?: string };
    return parsed.loai_don ?? null;
  } catch {
    return null;
  }
}

// Khi Kho xác nhận "đã nhận" 1 đơn có nguồn gốc từ hệ thống ngoài, gọi ngược API hệ
// gốc để phản ánh đúng trạng thái (nguyên tắc "Kho chỉ thao tác qua app kho vận").
// BH- (gửi bảo hành): Kho tiếp nhận -> gọi suachua đổi da_gui -> da_tiep_nhan.
// PXK- với loai_don='tra_hang' (gửi trả đơn mua): Kho nhận hàng trả -> gọi
// linh-kien-app đổi "Da chot xong don xuat" -> "Kho da nhan hang tra".
// TRA- (Luồng C mới, chốt 08/09/2026 — KTV đề xuất trả hàng, kiểm QC): Kho nhận hàng ->
// gọi linh-kien-app đổi "Cho kho xac nhan" -> "Cho QC xac nhan" (xem Artifact "Ma trận
// luồng Kho vận").
// PXK- luồng xuất thường và TR- (trả bảo hành) KHÔNG đi qua "nhận hàng" — đó là các
// luồng Kho GỬI đi, xử lý riêng qua endpoint hành động (xem routes/shipments.ts).
export async function notifyReceivedIfExternal(
  env: Env,
  orderCode: string,
  senderInfo: string | null,
  actorLabel: string,
  actorEmail: string,
  note?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const prefix = orderPrefixOf(orderCode);
  if (prefix === "BH") {
    const r = await callPartnerAction(env, "suachua", `/api/partner/kho-action/phieu-gui/${orderCode}/tiep-nhan`, {
      actor_label: actorLabel,
      ly_do_cham: note,
    });
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
  if (isPxkPrefix(prefix) && parseLoaiDon(senderInfo) === "tra_hang") {
    // linh_kien_app dùng actor_label làm FK tới users(email) (chốt 2026-09-08) — PHẢI gửi
    // email, khác với suachua (chỉ hiển thị, nhận tên tự do) ở nhánh BH- phía trên.
    const r = await callPartnerAction(env, "linh_kien_app", `/api/khovan-partner/kho-action/phieu-xuat-kho/${orderCode}/log`, {
      trang_thai: "Kho da nhan hang tra",
      ghi_chu: note,
      actor_label: actorEmail,
    });
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
  if (prefix === "TRA") {
    const r = await callPartnerAction(env, "linh_kien_app", `/api/khovan-partner/kho-action/tra-hang/${orderCode}/kho-xac-nhan`, {
      actor_label: actorEmail,
    });
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
  return { ok: true };
}
