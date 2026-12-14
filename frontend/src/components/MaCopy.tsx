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
