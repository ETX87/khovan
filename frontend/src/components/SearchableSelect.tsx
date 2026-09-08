import { useEffect, useRef, useState } from "react";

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

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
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
      {open && (
        <div className="searchable-select-list">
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
        </div>
      )}
    </div>
  );
}
