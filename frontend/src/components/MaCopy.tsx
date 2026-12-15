import { useState, type MouseEvent, type ReactNode } from "react";

/**
 * NÚT SAO CHÉP MÃ ⧉ (14/12/2026, luật skill giao-dien-apple 08/12: "các vị trí có chứa giá trị ID thêm nút copy bên cạnh").
 * Bấm → chép đúng mã (không kèm nhãn), đổi ✓ 1,2 giây, chặn lan click (không mở dòng / popup).
 * Bảng máy tính: nút mờ, rõ khi rê vào dòng; điện thoại luôn hiện (CSS .ma-cp trong gd/khovan.css).
 */
export function NutCopy({ ma }: { ma: string }) {
  const [ok, setOk] = useState(false);
  const chep = async (e: MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    try { await navigator.clipboard.writeText(ma); }
    catch {
      const t = document.createElement("textarea"); t.value = ma; document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); } finally { t.remove(); }
    }
    setOk(true); setTimeout(() => setOk(false), 1200);
  };
  return <button type="button" className={`ma-cp${ok ? " ok" : ""}`} onClick={chep} title={ok ? "Đã chép" : `Sao chép ${ma}`} aria-label={`Sao chép ${ma}`}>{ok ? "✓" : "⧉"}</button>;
}

/** Mã + nút sao chép ngay cạnh. hien = nội dung hiển thị (mặc định = mã, in đậm). */
export function MaCopy({ ma, hien, dam = true }: { ma?: string | null; hien?: ReactNode; dam?: boolean }) {
  if (!ma) return <>{hien ?? "—"}</>;
  return <span className="ma-w">{hien ?? (dam ? <b>{ma}</b> : ma)}<NutCopy ma={ma} /></span>;
}

/**
 * LINK MỞ MÃ Ở HỆ GỐC (15/12/2026 — chủ hệ thống: "Các đơn hàng liên kết từ các hệ thống, thêm link truy vấn đến các hệ thống đó").
 * Dùng link mở thẳng SẴN CÓ của từng app (sau khi đăng nhập app đó tự mở đúng chi tiết; quyền xem do app gốc quyết định):
 *  - BH-… (thùng gửi), TR-… (phiếu trả), DH-… (đơn) → app Bảo hành  /BH-000458
 *  - TRA-… (thùng trả LK), DDH-, PMH-, PCN-, PTL-, PXK-, TLK- → app Đặt LK  /TRA-000123
 * Mã không thuộc mẫu nào → không có link.
 */
const HE_GOC_URL: [RegExp, string, string][] = [
  [/^(BH|TR|DH)-\d+(-\d+)?$/i, "https://suachua.dichvu3t.workers.dev", "app Bảo hành"],
  [/^(TRA|DDH|PMH|PCN|PTL|PXK|TLK)-\d+$/i, "https://linhkien.dichvu3t.workers.dev", "app Đặt LK"],
];
export function linkHeGoc(ma?: string | null): { url: string; he: string } | null {
  const m = (ma ?? "").trim();
  const r = HE_GOC_URL.find(([re]) => re.test(m));
  return r ? { url: `${r[1]}/${encodeURIComponent(m.toUpperCase())}`, he: r[2] } : null;
}
/** Mã + ⧉ sao chép + ↗ mở ở hệ gốc (tab mới). */
export function MaHeGoc({ ma, dam = false }: { ma?: string | null; dam?: boolean }) {
  const l = linkHeGoc(ma);
  if (!ma) return <>—</>;
  return <span className="ma-w">{dam ? <b>{ma}</b> : ma}<NutCopy ma={ma} />
    {l && <a href={l.url} target="_blank" rel="noopener noreferrer" className="ma-cp" style={{ opacity: 1, textDecoration: "none" }}
      title={`Mở ${ma} trên ${l.he}`} aria-label={`Mở ${ma} trên ${l.he}`} onClick={(e) => e.stopPropagation()}>↗</a>}</span>;
}
