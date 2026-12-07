/**
 * v0.179 NGAN "≡ BO LOC" (demo tool 'boloc' - "Bo loc khac"): bo loc it dung cua man, mo tu nut ≡ BO LOC tren thanh tren.
 * Nhom chon nhieu (nhan tick: HOAC trong 1 o, VA giua cac o), khoang ngay "theo" + tu / den, o tick don. Bam "Ap dung" moi doi bo loc man.
 */
import { useState } from "react";
import { TamTruot } from "./ThanhTren";

export interface GtBoLoc { chon: Record<string, string[]>; ngayTheo?: string; tu?: string; den?: string; co: Record<string, boolean> }
export const BO_LOC_TRONG: GtBoLoc = { chon: {}, co: {} };
export const soBoLoc = (g: GtBoLoc) => Object.values(g.chon).filter((x) => x.length).length + (g.tu || g.den ? 1 : 0) + Object.values(g.co).filter(Boolean).length;

export function NganBoLoc({ gt, onApDung, onClose, nhom, ngay, co }: {
  gt: GtBoLoc; onApDung: (g: GtBoLoc) => void; onClose: () => void;
  /** nhom chon nhieu: [khoa, nhan, gia tri] */
  nhom: [string, string, string[]][];
  /** khoang ngay: cac lua chon "Khoang ngay theo" [khoa, nhan] */
  ngay?: [string, string][];
  /** o tick don: [khoa, nhan] */
  co?: [string, string][];
}) {
  const [g, setG] = useState<GtBoLoc>(() => ({ ...gt, chon: { ...gt.chon }, co: { ...gt.co }, ngayTheo: gt.ngayTheo ?? ngay?.[0]?.[0] }));
  const doi = (k: string, v: string) => setG((x) => { const ds = x.chon[k] ?? []; return { ...x, chon: { ...x.chon, [k]: ds.includes(v) ? ds.filter((y) => y !== v) : [...ds, v] } }; });
  const fld = (l: string, el: React.ReactNode) => <div><label className="fl">{l}</label>{el}</div>;
  return (
    <TamTruot tieuDe="Bộ lọc khác" onClose={onClose} nutOk="Áp dụng" onOk={() => onApDung(g)}
      chan={<button className="btn warn-o" onClick={() => onApDung({ chon: {}, co: {}, ngayTheo: g.ngayTheo })}>Xoá hết lọc</button>}>
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>Bộ lọc ít dùng — chọn nhiều giá trị (HOẶC trong 1 ô, VÀ giữa các ô). Lọc theo cột nằm trên tiêu đề bảng.</div>
      {nhom.map(([k, l, ds], i) => (
        <div key={k} style={i ? { marginTop: 10 } : undefined}>{fld(l, <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {ds.map((v) => <label key={v} className="badge" style={{ padding: "6px 12px" }}><input type="checkbox" style={{ accentColor: "var(--brand-h)" }}
            checked={(g.chon[k] ?? []).includes(v)} onChange={() => doi(k, v)} /> {v}</label>)}
          {!ds.length && <span className="muted" style={{ fontSize: 12.5 }}>—</span>}
        </div>)}</div>
      ))}
      {ngay && <><div style={{ height: 10 }} /><div className="fg" style={{ gridTemplateColumns: "1fr 1fr" }}>
        {fld("Khoảng ngày theo", <select className="inp" value={g.ngayTheo} onChange={(e) => setG({ ...g, ngayTheo: e.target.value })}>{ngay.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>)}
        <div />
        {fld("Từ ngày", <input className="inp" type="date" value={g.tu ?? ""} onChange={(e) => setG({ ...g, tu: e.target.value })} />)}
        {fld("Đến ngày", <input className="inp" type="date" value={g.den ?? ""} onChange={(e) => setG({ ...g, den: e.target.value })} />)}
      </div></>}
      {(co ?? []).map(([k, l], i) => (
        <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: i ? 8 : 12, fontSize: 13.5 }}>
          <input type="checkbox" style={{ accentColor: "var(--brand-h)" }} checked={!!g.co[k]} onChange={(e) => setG({ ...g, co: { ...g.co, [k]: e.target.checked } })} /> {l}</label>
      ))}
    </TamTruot>
  );
}
