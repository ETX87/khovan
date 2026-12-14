import type { Env } from "../types";
import { goiHeGoc } from "./heGoc";

// Khu vực MB / MN của dữ liệu (14/12/2026 — chủ hệ thống: "Các dữ liệu mặc định filter theo khu vực được setup của tài khoản đó.
// các data về có thêm khu vực MB, MN"; "Các đơn trả thì ưu tiên lấy theo PXK và mã sự cố SCxxxx Tscxxxxx").
// Lưu ở shipments.mien (cột có sẵn từ 0003). Hệ gốc gửi nhiều kiểu → chuẩn hoá về 'MB' | 'MN'.

export type Mien = "MB" | "MN";

/** 'MB' / 'MN' / 'bac' / 'nam' / mã khu vực KTV 'MB1', 'MN3', 'THUNGAN-MN', 'PTDV_MN'… → MB | MN; còn lại null.
 *  Mã khu vực: CÓ CHỨA "MB" / "MN" (giống app Đặt LK mienTuKhuVucSql — 14/12/2026 bản đầu chỉ nhận mã BẮT ĐẦU bằng MB/MN → sót THUNGAN-MN, PTDV_MN). */
export function chuanMien(v: unknown): Mien | null {
  const s = String(v ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s === "BAC" || s === "BẮC") return "MB";
  if (s === "NAM") return "MN";
  const mb = s.includes("MB"), mn = s.includes("MN");
  return mb && !mn ? "MB" : mn && !mb ? "MN" : null;
}

/** Điều kiện SQL lọc theo miền tài khoản: tài khoản có miền thấy miền mình + đơn chưa rõ khu vực (không để sót việc); không đặt miền = tất cả. */
export function sqlMien(cot: string, mien: Mien | null): { sql: string; binds: unknown[] } {
  return mien ? { sql: ` AND (${cot} IS NULL OR ${cot} = ?)`, binds: [mien] } : { sql: "", binds: [] };
}

/** Mã sự cố (SC… / TSC…) → miền theo đơn bảo hành trên app Bảo hành (phieu_sua_chua_bh.mien). Lỗi → {} (không chặn). */
export async function mienTheoMaSuCo(env: Env, ma: string[]): Promise<Record<string, Mien>> {
  const ds = [...new Set(ma.map((x) => x.trim().toUpperCase()).filter((x) => /^(T?SC)\d{4,}$/.test(x)))].slice(0, 50);
  if (!ds.length) return {};
  const r = await goiHeGoc<{ case: { case_id: string; mien: string | null }[] }>(
    env, "suachua", "GET", `/ra-soat/mien-case?ids=${encodeURIComponent(ds.join(","))}`, undefined, { timeoutMs: 4000 }
  );
  if (!r.ok) return {};
  const kq: Record<string, Mien> = {};
  for (const c of r.data.case) { const m = chuanMien(c.mien); if (m) kq[c.case_id.toUpperCase()] = m; }
  return kq;
}

/** Miền của 1 đơn: miền hệ gốc gửi thẳng → (đơn trả) miền kho xuất của PXK → miền theo mã sự cố → miền khu vực KTV. */
export async function tinhMien(
  env: Env,
  p: { mien?: unknown; mien_pxk?: unknown; ma_su_co?: string[] | null; khu_vuc?: unknown }
): Promise<Mien | null> {
  const truoc = chuanMien(p.mien) ?? chuanMien(p.mien_pxk);
  if (truoc) return truoc;
  if (p.ma_su_co?.length) {
    const m = await mienTheoMaSuCo(env, p.ma_su_co);
    for (const x of p.ma_su_co) { const v = m[x.trim().toUpperCase()]; if (v) return v; }
  }
  return chuanMien(p.khu_vuc);
}

/** Chuẩn hoá danh sách mã sự cố (mảng hoặc chuỗi "SC1, SC2") → mảng chữ hoa, bỏ trùng. */
export function dsMaSuCo(v: unknown): string[] {
  const a = Array.isArray(v) ? v : String(v ?? "").split(/[\s,;]+/);
  return [...new Set(a.map((x) => String(x).trim().toUpperCase()).filter(Boolean))];
}
