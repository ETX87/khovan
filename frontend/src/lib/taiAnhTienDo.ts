import { API_URL } from "../api/client";

/**
 * TẢI 1 ẢNH LÊN PHIẾU CÓ BÁO TIẾN ĐỘ (15/12/2026 — chủ hệ thống: "Show preview ảnh đã up, trạng thái up (tỷ lệ up, thành công/thất bại...)").
 * Dùng XMLHttpRequest vì fetch() không báo được % tải lên. Cùng API POST /api/shipments/:id/photos (cookie phiên như mọi request).
 */
export function taiAnhTienDo(shipmentId: string, file: File, onPct: (pct: number) => void): Promise<void> {
  return new Promise((ok, loi) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/shipments/${encodeURIComponent(shipmentId)}/photos`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onPct(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { onPct(100); ok(); return; }
      let msg = `Lỗi ${xhr.status}`;
      try { msg = JSON.parse(xhr.responseText)?.error ?? msg; } catch { /* không phải JSON */ }
      loi(new Error(msg));
    };
    xhr.onerror = () => loi(new Error("Mất kết nối khi tải ảnh"));
    xhr.ontimeout = () => loi(new Error("Hết thời gian tải ảnh"));
    xhr.timeout = 120_000;
    const fd = new FormData();
    fd.append("file", file);
    xhr.send(fd);
  });
}

/** 1 ảnh đang / đã tải (giữ ở máy để xem trước + hiện tiến độ). */
export type AnhTai = { key: string; file: File; src: string; pct: number; tt: "cho" | "dang" | "xong" | "loi"; loi?: string };
let dem = 0;
export const taoAnhTai = (f: File): AnhTai => ({ key: `a${Date.now()}_${dem++}`, file: f, src: URL.createObjectURL(f), pct: 0, tt: "cho" });
