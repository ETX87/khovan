/**
 * CHỌN ẢNH (15/12/2026 — chủ hệ thống: "ảnh cho chọn từ thư mục"): 2 nút — 📷 Chụp ảnh (mở camera) và 🖼 Chọn từ thư mục (thư viện ảnh / tệp
 * trên máy, chọn nhiều). Trước đây ô ảnh đặt capture nên điện thoại luôn mở camera, không chọn được ảnh có sẵn.
 *
 * 15/12/2026: ảnh điện thoại gốc 3–4 MB (4032px) → tải lên lâu trên 4G và xem chậm. Thu nhỏ NGAY TRÊN MÁY trước khi gửi: cạnh dài ≤ 1600px,
 * JPEG 0,82 (~300 KB, vẫn đọc rõ nhãn thùng). Ảnh đã nhỏ / không đọc được (vd HEIC trên trình duyệt không hỗ trợ) → gửi nguyên bản.
 */
const CANH_TOI_DA = 1600;

export async function thuNhoAnh(f: File): Promise<File> {
  if (!f.type.startsWith("image/") || f.size < 400 * 1024) return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const tile = Math.min(1, CANH_TOI_DA / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * tile), h = Math.round(bmp.height * tile);
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    cv.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/jpeg", 0.82));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg", lastModified: f.lastModified });
  } catch {
    return f;
  }
}

export function ChonAnh({ onThem, nhieu = true, tat }: { onThem: (f: File[]) => void; nhieu?: boolean; tat?: boolean }) {
  const lay = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const goc = Array.from(e.target.files ?? []); e.target.value = "";
    if (!goc.length) return;
    onThem(await Promise.all(goc.map(thuNhoAnh)));
  };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <label className={`btn${tat ? " dis" : ""}`} style={{ cursor: "pointer" }}>📷 Chụp ảnh
        <input type="file" accept="image/*" capture="environment" disabled={tat} style={{ display: "none" }} onChange={lay} /></label>
      <label className={`btn${tat ? " dis" : ""}`} style={{ cursor: "pointer" }}>🖼 Chọn từ thư mục
        <input type="file" accept="image/*" multiple={nhieu} disabled={tat} style={{ display: "none" }} onChange={lay} /></label>
    </div>
  );
}
