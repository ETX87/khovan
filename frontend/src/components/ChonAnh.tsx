/**
 * CHỌN ẢNH (15/12/2026 — chủ hệ thống: "ảnh cho chọn từ thư mục"): 2 nút — 📷 Chụp ảnh (mở camera) và 🖼 Chọn từ thư mục (thư viện ảnh / tệp
 * trên máy, chọn nhiều). Trước đây ô ảnh đặt capture nên điện thoại luôn mở camera, không chọn được ảnh có sẵn.
 */
export function ChonAnh({ onThem, nhieu = true, tat }: { onThem: (f: File[]) => void; nhieu?: boolean; tat?: boolean }) {
  const lay = (e: React.ChangeEvent<HTMLInputElement>) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) onThem(f); };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <label className={`btn${tat ? " dis" : ""}`} style={{ cursor: "pointer" }}>📷 Chụp ảnh
        <input type="file" accept="image/*" capture="environment" disabled={tat} style={{ display: "none" }} onChange={lay} /></label>
      <label className={`btn${tat ? " dis" : ""}`} style={{ cursor: "pointer" }}>🖼 Chọn từ thư mục
        <input type="file" accept="image/*" multiple={nhieu} disabled={tat} style={{ display: "none" }} onChange={lay} /></label>
    </div>
  );
}
