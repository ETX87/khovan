import { useState } from "react";
import { apiGiaoNhan, type MaYc } from "../api/giaoNhan";
import { NutQuetMa } from "./NutQuetMa";
import { useToast } from "../gd/ThanhTren";

/**
 * MÃ YÊU CẦU — case SC… hoặc mã Lada (15/12/2026 — chủ hệ thống: "mục nhập mã ID case hoặc id lada (giống bên hệ thống bên đổi trả)";
 * chốt "Tuỳ chọn, nhiều mã"). Gõ / quét mã → Kiểm tra (app Bảo hành tra case DVBH, không thấy mà dạng Lada thì tra hệ Lada — đúng đường của màn
 * thêm đơn đổi trả) → mỗi mã 1 dòng có thẻ thông tin. Không tìm thấy / hệ gốc lỗi → cảnh báo vàng nhưng vẫn lưu.
 */
export function TheMaYeuCau({ ds, onDoi }: { ds: MaYc[]; onDoi: (v: MaYc[]) => void }) {
  const toast = useToast();
  const [ma, setMa] = useState("");
  const [dang, setDang] = useState(false);
  async function them(gt?: string) {
    const m = (gt ?? ma).trim().toUpperCase();
    if (m.length < 3) return;
    if (ds.some((x) => x.ma === m)) { toast(`Mã ${m} đã có trong danh sách`); setMa(""); return; }
    setDang(true);
    try { const kq = await apiGiaoNhan.traMaYc(m); onDoi([...ds, { ...kq, ma: kq.ma || m }]); }
    catch (e) { onDoi([...ds, { ma: m, loai: "case", found: false, loi: (e as Error).message, preview: null }]); }
    finally { setDang(false); setMa(""); }
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 6 }}>
        <input className="inp" style={{ flex: 1, minWidth: 0 }} value={ma} placeholder="Mã case SC… hoặc mã Lada" onChange={(e) => setMa(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); them(); } }} />
        <NutQuetMa tieuDe="Quét mã case / Lada" onMa={(v) => them(v)} />
        <button type="button" className="btn" disabled={dang || ma.trim().length < 3} onClick={() => them()}>{dang ? "Đang tra…" : "Kiểm tra"}</button>
      </div>
      {ds.map((x) => (
        <div key={x.ma} className={`note${x.found ? " blue" : ""}`} style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "flex-start" }}>
          <div style={{ flex: 1, fontSize: 13 }}>
            <b className="mono">{x.ma}</b> <span className={`badge ${x.found ? "b-ok" : "b-warn"}`}>{x.loai === "lada" ? "Mã Lada" : "Case"}{x.found ? " · tìm thấy" : ""}</span>
            {x.found && x.preview ? <div style={{ marginTop: 4 }}>
              {[x.preview.khach_hang, [x.preview.hang, x.preview.san_pham].filter(Boolean).join(" "), x.preview.seri && `Seri ${x.preview.seri}`].filter(Boolean).join(" · ")}
              <div className="muted" style={{ fontSize: 12 }}>{[x.preview.ktv && `KTV ${x.preview.ktv}`, [x.preview.quan_huyen, x.preview.tinh].filter(Boolean).join(", "), x.preview.tien_do].filter(Boolean).join(" · ")}</div>
            </div> : <div style={{ marginTop: 4 }}>{x.loi ? `⚠ ${x.loi}` : `⚠ Không tìm thấy mã ${x.loai === "lada" ? "Lada" : "case"} này`} — vẫn lưu, Kho kiểm tra lại với KTV.</div>}
          </div>
          <button type="button" className="btn sm" aria-label={`Bỏ ${x.ma}`} onClick={() => onDoi(ds.filter((y) => y.ma !== x.ma))}>×</button>
        </div>
      ))}
    </div>
  );
}

/** Đọc danh sách mã yêu cầu đã lưu của phiếu (raw_payload.ma_yeu_cau; phiếu AppSheet chỉ có chuỗi inquiry_code). */
export function docMaYc(p: { inquiry_code?: string | null; raw_payload?: unknown }): MaYc[] {
  try {
    const r = typeof p.raw_payload === "string" ? JSON.parse(p.raw_payload) : null;
    if (Array.isArray(r?.ma_yeu_cau)) return r.ma_yeu_cau as MaYc[];
  } catch { /* raw_payload không phải JSON */ }
  return String(p.inquiry_code ?? "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean).map((ma) => ({ ma, loai: "case", found: false, loi: "Chưa tra (dữ liệu cũ)", preview: null }));
}
