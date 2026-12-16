/**
 * v0.177 KHOI DUNG CHUNG = DUNG cac khoi cua demo (markup + class trong gd/demo.css). Trang da chuyen ghep tu cac khoi nay, khong tu ve.
 *  Kpi (kpi) · TheViec (vc) · BieuDoCot (colChart - LUON co so tren dau cot) · Thanh (bars) · TheHop (box dl - TONG HOP 3 the)
 *  DaiLuong (strip - dai giai doan bam loc) · LuongMoc (flowPO - luong chi tiet 1 PO) · Sec · BadgeGd / BadgeTT / MaLoi
 */
import type { CSSProperties, ReactNode } from "react";
import { soVN } from "./Bang";

export const Sec = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div className="sec" style={style}>{children}</div>;

export function Kpi({ l, v, s, cls, onClick }: { l: ReactNode; v: ReactNode; s?: ReactNode; cls?: "red" | "ok" | "cam" | "tim" | ""; onClick?: () => void }) {
  return (
    <div className={`kpi ${cls ?? ""} ${onClick ? "btnk" : ""}`} onClick={onClick} role={onClick ? "button" : undefined}>
      <div className="l">{l}</div><b>{v}</b>{s != null && s !== "" && <div className="s">{s}</div>}
    </div>
  );
}

/** v0.186: gon = 2 dong (tieu de + so · cac dong phu noi tren 1 dong) cho man Viec cua toi; on = the dang chon (vien vang tren chinh the) */
export function TheViec({ l, c, cam, dong, onClick, gon, on }: { l: ReactNode; c: number; cam?: boolean; dong: [ReactNode, ReactNode][]; onClick?: () => void; gon?: boolean; on?: boolean }) {
  return (
    <div className={`vc${gon ? " gon" : ""}${on ? " on" : ""}`} onClick={onClick} role="button" aria-pressed={on}>
      <div className="h">{l}<b className={cam ? "cam" : ""}>{c}</b></div>
      {gon ? <div className="r">{dong.map(([a, b], i) => <span key={i}>{i > 0 && " · "}{a} <b>{b}</b></span>)}</div>
        : dong.map(([a, b], i) => <div key={i} className="r"><span>{a}</span><b>{b}</b></div>)}
    </div>
  );
}

/** bieu do cot (demo colChart): rows = [{l, v:[...]}], series = [{c mau, n ten}] */
export function BieuDoCot({ rows, series, H = 120 }: { rows: { l: ReactNode; v: number[] }[]; series: { c: string; n: string }[]; H?: number }) {
  const mx = Math.max(1, ...rows.flatMap((r) => r.v));
  return (
    <>
      <div className="cols">
        {rows.map((r, i) => (
          <div key={i} className="c">
            <div className="cg">{r.v.map((v, j) => <div key={j} className="cb1"><span className="cv">{soVN(v)}</span><i style={{ height: Math.max(3, (v / mx) * H), background: series[j].c }} /></div>)}</div>
            {r.l}
          </div>
        ))}
      </div>
      <div className="legend">{series.map((x) => <span key={x.n} style={{ ["--c" as string]: x.c } as CSSProperties}>{x.n}</span>)}</div>
    </>
  );
}

/** thanh ngang co so (demo .bars) */
export function Thanh({ ds, tong }: { ds: { l: ReactNode; v: number; c: string }[]; tong?: number }) {
  const t = tong ?? Math.max(1, ...ds.map((x) => x.v));
  return <div className="bars">{ds.map((x, i) => <div key={i} className="bar"><span>{x.l}</span><span className="tr"><i style={{ width: `${(x.v / t) * 100}%`, background: x.c }} /></span><span className="v">{soVN(x.v)}</span></div>)}</div>;
}

/** the tong hop (demo .box): tieu de xam + danh sach dt/dd; dong: [nhan, gia tri, cls dd (big/red/grn/cam)?, dong tong (dam + nen xam)?] */
export function TheHop({ tieuDe, dong }: { tieuDe: ReactNode; dong: [ReactNode, ReactNode, string?, (boolean | "dam")?][] }) {
  return (
    <div className="box">{tieuDe != null && <h4>{tieuDe}</h4>}
      <dl>{dong.map(([a, b, cls, rs], i) => [
        <dt key={`t${i}`} className={rs === "dam" ? "k" : rs ? "k rs" : undefined}>{a}</dt>,
        <dd key={`d${i}`} className={[rs ? "k" : "", cls, rs === true ? "rs" : ""].filter(Boolean).join(" ") || undefined}>{b}</dd>,
      ])}</dl>
    </div>
  );
}

export interface MocDai { k: string; l: string }
/** dai giai doan bam loc (demo strip): dem[k] = so muc, loi[k] = so co loi (cham do); chon = moc dang loc */
export function DaiLuong({ tieuDe = "Theo giai đoạn", defs, dem, loi, chon, onChon, donVi = "mục" }: {
  tieuDe?: ReactNode; defs: MocDai[]; dem: Record<string, number>; loi?: Record<string, number>; chon?: string | null; onChon: (k: string | null) => void; donVi?: string;
}) {
  const d = chon ? defs.find((x) => x.k === chon) : null;
  return (
    <div className="card" style={{ padding: "16px 18px 12px" }}>
      <div className="fhead"><h3>{tieuDe}</h3><span className="badge">{d ? `Đang lọc: ${d.k} · ${d.l}` : "Bấm 1 mốc để lọc"}</span><div className="sp" />
        {d && <button className="lnk" onClick={() => onChon(null)}>Bỏ lọc ×</button>}</div>
      <div className={`flow${defs.length > 8 ? " many" : ""}`}>
        {defs.map((x) => { const n = dem[x.k] ?? 0, e = loi?.[x.k] ?? 0; return (
          <div key={x.k} className={`st ${chon === x.k ? "sel" : n ? "has" : "zero"}`} onClick={() => onChon(chon === x.k ? null : x.k)}
            title={`${x.k} · ${x.l} — ${n} ${donVi}${e ? ` · ${e} có lỗi` : ""}`}>
            <div className="dot">{n}{e > 0 && <span className="ex">{e}</span>}</div><div className="k">{x.k}</div><div className="nm">{x.k} · {x.l}</div>
          </div>); })}
      </div>
      {d && <div className="fsum blue"><b>{d.k} · {d.l}</b><span>{dem[d.k] ?? 0} {donVi}</span><button className="lnk" onClick={() => onChon(null)}>Bỏ lọc ×</button></div>}
    </div>
  );
}

/** tre (16/12/2026): bước quá hạn SLA → chấm tô vàng (thay chữ "Đúng hạn / quá hạn" dưới mốc — chủ hệ thống: "quá hạn thì tô màu vàng vào dấu tích") */
export interface MocLuong { k: string; l: string; tt: "done" | "cur" | ""; ngay?: string; loi?: number; tip?: string; tre?: boolean }
/** luong chi tiet (demo flowPO): moc da qua xanh la (✓ + ngay), dang xu ly cam (Han ...), chua toi xam; cham do = so loi */
/** v0.185: onChon -> bam moc = loc danh sach ben duoi theo giai doan (chon = moc dang loc, bam lai = bo loc) */
export function LuongMoc({ ds, chon, onChon }: { ds: MocLuong[]; chon?: string | null; onChon?: (k: string | null) => void }) {
  return (
    <div className="flow">
      {ds.map((m, i) => (
        <div key={m.k} className={`st ${m.tt}${m.tre ? " tre" : ""}${onChon ? " bam" : ""}${chon === m.k ? " loc" : ""}`} title={onChon ? `${m.tip ?? ""}
Bấm để ${chon === m.k ? "bỏ lọc" : "lọc danh sách bên dưới theo bước này"}` : m.tip}
          onClick={onChon ? () => onChon(chon === m.k ? null : m.k) : undefined} role={onChon ? "button" : undefined} aria-pressed={onChon ? chon === m.k : undefined}>
          <div className="dot">{m.tt === "done" ? "✓" : i + 1}{(m.loi ?? 0) > 0 && <span className="ex">{m.loi}</span>}</div>
          <div className="k">{m.k}</div><div className="nm">{m.k} · {m.l}</div>
          <div className="dl tnum">{m.tt === "done" ? m.ngay : m.tt === "cur" && m.ngay ? `Hạn ${m.ngay}` : ""}</div>
        </div>
      ))}
    </div>
  );
}

/** nhan giai doan (demo badgeGd): G1-G3 den, G5 cam, G6/G8 xanh, XONG xanh la */
export function BadgeGd({ k, l }: { k: string; l: string }) {
  if (k === "XONG") return <span className="badge b-ok">✓ Đủ hàng</span>;
  return <span className={`badge ${k === "G6" || k === "G8" ? "b-info" : k === "G5" ? "b-warn" : k < "G4" ? "b-dark" : ""}`}>{k} · {l}</span>;
}
export const TT_LOI: Record<string, [string, string]> = {
  CHO: ["Chờ giải trình", "b-warn"], QUA_HAN: ["Sắp hết hạn GT", "b-err"], VI_PHAM: ["Tính vi phạm", "b-vio"], DA_GT: ["Đã giải trình", "b-ok"], TU: ["Tự khắc phục", "b-info"],
};
export const BadgeTT = ({ t }: { t: string }) => <span className={`badge ${TT_LOI[t]?.[1] ?? ""}`}>{TT_LOI[t]?.[0] ?? t}</span>;
/** ma loi ngan (demo maBadge): cam = doi tac, do = noi bo */
export const MaLoi = ({ ma, ncc, ten }: { ma: string; ncc?: boolean; ten?: string }) => <span className={`cb ${ncc ? "o" : "r"}`} title={ten}>{ma.slice(6)}</span>;
