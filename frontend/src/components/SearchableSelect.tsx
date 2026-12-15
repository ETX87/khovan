import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

export type SearchableSelectOption = { value: string; label: string };

// <select> thường khi danh sách ngắn; tự chuyển sang ô tìm kiếm lọc theo từ khoá khi
// số lựa chọn vượt ngưỡng (yêu cầu 2026-09-08: dropdown >5 lựa chọn phải tìm được) —
// tránh cuộn dài trên mobile khi danh mục (đối tác/hãng/người gửi...) phình to dần.
export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "-- Chọn --",
  searchThreshold = 5,
}: {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchThreshold?: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const [viTri, setViTri] = useState<CSSProperties | null>(null);

  // 15/12/2026 (chủ hệ thống: "bug hiện danh sách KTV để chọn"): danh sách cũ đặt absolute trong ô → bị .card (overflow-x:auto ⇒ overflow-y cũng
  // thành auto) và tấm trượt cắt mất, chỉ lộ 1 khe. Nay đưa danh sách ra document.body (portal, position:fixed) canh theo ô nhập; dưới không đủ chỗ
  // thì lật lên trên; bám theo khi cuộn / đổi cỡ màn hình.
  useLayoutEffect(() => {
    if (!open) return;
    const tinh = () => {
      const r = containerRef.current?.getBoundingClientRect();
      if (!r) return;
      const cao = 260, duoi = window.innerHeight - r.bottom, tren = r.top;
      const lenTren = duoi < Math.min(cao, 180) && tren > duoi;
      const maxH = Math.max(120, Math.min(cao, (lenTren ? tren : duoi) - 12));
      setViTri({ position: "fixed", left: r.left, right: "auto", width: r.width, maxHeight: maxH, zIndex: 3000,
        ...(lenTren ? { top: "auto", bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4, bottom: "auto" }) });
    };
    tinh();
    window.addEventListener("resize", tinh);
    window.addEventListener("scroll", tinh, true);
    return () => { window.removeEventListener("resize", tinh); window.removeEventListener("scroll", tinh, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      const t = e.target as Node;
      if (containerRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  if (options.length <= searchThreshold) {
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }

  // Giá trị hiện tại có thể không khớp option nào (vd điền sẵn từ tra cứu hệ ngoài,
  // chưa có trong danh mục) — vẫn hiện đúng giá trị đó thay vì để trống gây hiểu nhầm.
  const selectedLabel = options.find((o) => o.value === value)?.label ?? value;
  const filtered = query.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <div className="searchable-select" ref={containerRef}>
      <input
        value={open ? query : selectedLabel}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onChange={(e) => setQuery(e.target.value)}
      />
      {open && viTri && createPortal(
        <div className="searchable-select-list" ref={listRef} style={viTri}>
          <button type="button" className="searchable-select-option muted" onClick={() => { onChange(""); setOpen(false); }}>
            {placeholder}
          </button>
          {filtered.map((o) => (
            <button
              type="button"
              key={o.value}
              className="searchable-select-option"
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              {o.label}
            </button>
          ))}
          {filtered.length === 0 && <div className="searchable-select-empty muted">Không tìm thấy</div>}
        </div>,
        document.body,
      )}
    </div>
  );
}
