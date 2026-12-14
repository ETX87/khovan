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
