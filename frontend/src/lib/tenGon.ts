// 14/12/2026 (chủ hệ thống: "rút gọn tên nguồn gửi"): tên hệ gốc đã đổi ngắn trong DB (migration 0004) — sự kiện / nhãn cũ còn lưu tên dài
// thì thay khi hiển thị.
export function tenGon(s?: string | null): string {
  return String(s ?? "")
    .replace(/gui-bao-hanh-linh-kien \(Worker suachua\)/g, "App Bảo hành")
    .replace(/linh-kien-app \(đồng bộ KTV\)/g, "App Đặt LK");
}

/** Bộ lọc mặc định cột Khu vực theo miền tài khoản (miền mình + chưa rõ khu vực); không đặt miền = không lọc. */
export function locMienMacDinh(mien?: string | null, cot = "mien"): Record<string, string[]> {
  return mien === "MB" || mien === "MN" ? { [cot]: [mien, "(Trống)"] } : {};
}

/** 15/12/2026 — danh sách 1 dòng trên điện thoại: chỉ lấy TÊN người gửi. "(sonnmh.dvbh-hcm) KTV Hồ Chí Minh - Nguyễn Mai Hoàng Sơn" → "Nguyễn Mai Hoàng Sơn";
 *  "Kho SC-BH (trả cho KTV Trần A)" giữ nguyên ý nhưng bỏ mã trong ngoặc đầu. Không có dấu " - " thì chỉ bỏ "(mã)" ở đầu. */
export function tenNguoi(s?: string | null): string {
  const t = String(s ?? "").trim();
  if (!t) return "—";
  // "Kho SC-BH (trả cho KTV Trần A)" → "Trần A"; "Xuất kho PXK… (giao a@b.vn)" → "a@b.vn" (người nhận thật nằm trong ngoặc cuối)
  const trongNgoac = /\((?:trả cho(?: KTV)?|giao)\s+([^)]+)\)\s*$/i.exec(t)?.[1]?.trim();
  if (trongNgoac) return trongNgoac;
  const boMa = t.replace(/^\([^)]*\)\s*/, "");
  const i = boMa.lastIndexOf(" - ");
  return (i > 0 ? boMa.slice(i + 3) : boMa).trim() || t;
}
/** Ngày giờ ngắn giờ VN: hôm nay "08:51", ngày khác "15/12 08:51", năm khác "15/12/25". */
export function ngayNgan(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  const homNay = new Date(Date.now() + 7 * 3600_000);
  const namNay = homNay.getUTCFullYear();
  // hôm nay → chỉ giờ (dòng điện thoại dành chỗ cho tên người gửi)
  if (d.toISOString().slice(0, 10) === homNay.toISOString().slice(0, 10)) return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  return d.getUTCFullYear() === namNay ? `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
    : `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${String(d.getUTCFullYear()).slice(2)}`;
}
/** Như ngayNgan nhưng đầu vào là chuỗi giờ VN "YYYY-MM-DD HH:MM[:SS]" (dữ liệu đồng bộ từ app Đặt LK, vd thiếu hàng). */
export function ngayNganVN(s?: string | null): string {
  if (!s) return "—";
  const t = Date.parse(String(s).trim().replace(" ", "T").slice(0, 19) + "Z");
  return Number.isNaN(t) ? String(s).slice(0, 10) : ngayNgan(new Date(t - 7 * 3600_000).toISOString());
}
