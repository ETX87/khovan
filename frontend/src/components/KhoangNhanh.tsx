import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * LỌC NHANH KHOẢNG NGÀY (15/12/2026 — chủ hệ thống: "thêm nút filter nhanh 'Hôm nay/Hôm qua/Tuần này' bỏ 90 ngày, 1 năm đi").
 * Mốc theo 00:00 GIỜ VIỆT NAM (UTC+7); "Tuần này" từ thứ Hai. "Tất cả" giữ lại để tìm phiếu cũ.
 * Mặc định "Tuần này"; mở từ 1 bộ lọc việc (?loc=…) → "Tất cả" để số trên menu / thẻ khớp số dòng (việc cũ đang chờ không bị khuất).
 * Trả `tu` (ISO, gửi máy chủ) + `trong(iso)` (lọc ở máy — có cận trên cho "Hôm qua").
 */
export type Khoang = "hom_nay" | "hom_qua" | "tuan_nay" | "all";
const NHAN: [Khoang, string][] = [["hom_nay", "Hôm nay"], ["hom_qua", "Hôm qua"], ["tuan_nay", "Tuần này"], ["all", "Tất cả"]];
// 16/12/2026: nhãn ngắn cho màn laptop ≤ 1400px (thanh trên đủ chỗ cho mọi nút) — CSS bo-sung.css .kn-dai / .kn-ngan
const NGAN: Record<Khoang, string> = { hom_nay: "Nay", hom_qua: "Qua", tuan_nay: "Tuần", all: "Tất cả" } as Record<Khoang, string>;
const VN = 7 * 3600_000;

/** 00:00 giờ VN của ngày hiện tại lùi `lui` ngày, dạng ISO (UTC). */
function nuaDemVN(lui = 0): string {
  const vn = new Date(Date.now() + VN);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate() - lui) - VN).toISOString();
}
export function mocKhoang(k: Khoang): { tu: string; den: string | null } {
  if (k === "hom_nay") return { tu: nuaDemVN(0), den: null };
  if (k === "hom_qua") return { tu: nuaDemVN(1), den: nuaDemVN(0) };
  if (k === "tuan_nay") { const thu = new Date(Date.now() + VN).getUTCDay(); return { tu: nuaDemVN((thu + 6) % 7), den: null }; }
  return { tu: "2000-01-01", den: null };
}

export function useKhoangNhanh(coLocViec: boolean) {
  // 16/12/2026 (chủ hệ thống: "Khi back lại, filter bị lỗi reset"): khoảng đang chọn giữ trong sessionStorage theo trang + mục menu (?loc=),
  // quay lại từ chi tiết vẫn còn; chưa chọn lần nào thì theo mặc định (có ?loc= → "Tất cả", không → "Tuần này").
  const vt = useLocation();
  const khoa = `khoang:${vt.pathname}?${new URLSearchParams(vt.search).get("loc") ?? ""}`;
  const doc = (): Khoang => { const v = sessionStorage.getItem(khoa) as Khoang | null; return v && NHAN.some(([k]) => k === v) ? v : coLocViec ? "all" : "tuan_nay"; };
  const [st, setSt] = useState<{ khoa: string; k: Khoang }>(() => ({ khoa, k: doc() }));
  const khoang = st.khoa === khoa ? st.k : doc();
  useEffect(() => { if (st.khoa !== khoa) setSt({ khoa, k: doc() }); }); // đổi mục menu → nạp khoảng của mục đó
  const setKhoang = (k: Khoang) => { sessionStorage.setItem(khoa, k); setSt({ khoa, k }); };
  const { tu, den } = mocKhoang(khoang);
  const trong = (iso: string | null | undefined) => khoang === "all" || (!!iso && iso >= tu && (!den || iso < den));
  const seg = (
    <div className="seg">{NHAN.map(([k, l]) => <button key={k} className={khoang === k ? "on" : ""} title={l} onClick={() => setKhoang(k)}><span className="kn-dai">{l}</span><span className="kn-ngan">{NGAN[k] ?? l}</span></button>)}</div>
  );
  return { khoang, tu: tu.slice(0, 16), trong, seg };
}
