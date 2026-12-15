/**
 * LƯỚI ẢNH XEM TRƯỚC (15/12/2026 — "Show preview ảnh đã up, trạng thái up (tỷ lệ up, thành công/thất bại...)").
 * Mỗi ô: ảnh thu nhỏ; đang tải → thanh % ; xong → ✓ xanh ; lỗi → nền đỏ nhạt + lý do + "Thử lại"; × để bỏ / gỡ (nếu cho phép).
 */
export type OAnh = { key: string; src: string; ten?: string | null; pct?: number; tt?: "cho" | "dang" | "xong" | "loi"; loi?: string; onXoa?: () => void; onThuLai?: () => void; onXem?: () => void };

export function LuoiAnh({ ds }: { ds: OAnh[] }) {
  if (!ds.length) return null;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(88px,1fr))", gap: 8, marginTop: 10 }}>
      {ds.map((a) => (
        <div key={a.key} style={{ position: "relative", aspectRatio: "1", borderRadius: 12, overflow: "hidden", background: "#f0f0f3",
          outline: a.tt === "loi" ? "2px solid #ff3b30" : a.tt === "xong" ? "2px solid #34c759" : undefined }} title={a.loi ?? a.ten ?? ""}>
          <img src={a.src} alt={a.ten ?? "Ảnh"} loading="lazy" onClick={a.onXem} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", cursor: a.onXem ? "zoom-in" : undefined,
            opacity: a.tt === "dang" || a.tt === "cho" ? 0.55 : 1 }} />
          {(a.tt === "dang" || a.tt === "cho") && <div style={{ position: "absolute", inset: "auto 0 0 0", padding: "4px 6px", background: "rgba(0,0,0,.55)", color: "#fff", fontSize: 11, fontWeight: 600 }}>
            {a.tt === "cho" ? "Chờ tải…" : `Đang tải ${a.pct ?? 0}%`}
            <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,.3)", marginTop: 3 }}><div style={{ width: `${a.pct ?? 0}%`, height: "100%", borderRadius: 2, background: "#fff", transition: "width .2s" }} /></div>
          </div>}
          {a.tt === "xong" && <span style={{ position: "absolute", left: 6, bottom: 6, background: "#34c759", color: "#fff", borderRadius: 99, fontSize: 11, fontWeight: 700, padding: "2px 7px" }}>✓ Đã lưu</span>}
          {a.tt === "loi" && <div style={{ position: "absolute", inset: "auto 0 0 0", padding: "4px 6px", background: "rgba(255,59,48,.9)", color: "#fff", fontSize: 11, fontWeight: 600 }}>
            ✕ Lỗi{a.onThuLai && <button type="button" onClick={a.onThuLai} style={{ marginLeft: 6, border: 0, borderRadius: 99, padding: "1px 7px", fontSize: 11, fontWeight: 700, background: "#fff", color: "#ff3b30" }}>Thử lại</button>}
          </div>}
          {a.onXoa && a.tt !== "dang" && <button type="button" aria-label="Bỏ ảnh" onClick={a.onXoa}
            style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: 99, border: 0, background: "rgba(0,0,0,.55)", color: "#fff", fontSize: 14, lineHeight: "24px", padding: 0 }}>×</button>}
        </div>
      ))}
    </div>
  );
}
