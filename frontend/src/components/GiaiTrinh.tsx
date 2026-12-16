import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { datXuLyGiaiTrinh } from "../api/client";
import { apiGiaiTrinh, TEN_HE, type ViecGt } from "../api/giaiTrinh";
import { TamTruot, useToast } from "../gd/ThanhTren";

/** Giờ quá SLA → chữ ngắn ("3,5 giờ" / "2 ngày"). */
export const gioQua = (h?: number | null) => (h == null ? "" : h < 48 ? `${(Math.round(h * 10) / 10).toLocaleString("vi-VN")} giờ` : `${Math.round(h / 24)} ngày`);

/**
 * TẤM GIẢI TRÌNH quá SLA (16/12/2026) — 1 hoặc nhiều việc CÙNG HỆ. Danh mục lý do + "lỗi thuộc về" lấy đúng của hệ gốc;
 * gửi xong khovan ghi ngược về hệ gốc (app Đặt LK: vi phạm → "Đã giải trình"; app Bảo hành: giai_trinh_bh) hoặc lưu khovan (Kế toán / SCVP).
 */
export function TamGiaiTrinh({ ds, onClose, onXong }: { ds: ViecGt[]; onClose: () => void; onXong: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const he = ds[0]?.he ?? "khovan";
  const dm = useQuery({ queryKey: ["gt-ly-do", he], queryFn: () => apiGiaiTrinh.lyDo(he), staleTime: 600_000 });
  const [lyDo, setLyDo] = useState("");
  const [loaiLoi, setLoaiLoi] = useState("");
  const [noiDung, setNoiDung] = useState("");
  const [chu, setChu] = useState("");
  const [anh, setAnh] = useState<string[]>([]);
  const [dangTai, setDangTai] = useState(0);
  const [dangGui, setDangGui] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!loaiLoi && dm.data?.loai_loi.length) setLoaiLoi(dm.data.loai_loi[0][0]); }, [dm.data, loaiLoi]);

  const canBangChung = he === "suachua" && loaiLoi !== "ban_than";
  async function taiAnh(files: FileList | null) {
    const ds2 = [...(files ?? [])].slice(0, 5 - anh.length);
    for (const f of ds2) {
      setDangTai((n) => n + 1);
      try { const r = await apiGiaiTrinh.anh(f); setAnh((a) => [...a, r.url].slice(0, 5)); }
      catch (e) { toast((e as Error).message); }
      finally { setDangTai((n) => n - 1); }
    }
  }
  async function gui() {
    if (!lyDo) return toast("Chọn lý do");
    if (!loaiLoi) return toast("Chọn lỗi thuộc về ai");
    if (noiDung.trim().length < 5) return toast("Nội dung giải trình tối thiểu 5 ký tự");
    if (canBangChung && !chu.trim() && !anh.length) return toast("App Bảo hành bắt buộc bằng chứng (chữ hoặc ảnh) khi không phải “Lỗi của tôi”");
    if (dangTai) return toast("Đang tải ảnh, chờ chút…");
    setDangGui(true);
    try {
      const r = await apiGiaiTrinh.gui({ keys: ds.map((v) => v.key), ly_do: lyDo, loai_loi: loaiLoi, noi_dung: noiDung.trim(), bang_chung_chu: chu.trim() || undefined, bang_chung_anh: anh.length ? anh : undefined });
      toast(r.success ? `Đã giải trình ${ds.length > 1 ? `${ds.length} việc` : ds[0].ma}` : r.error ?? "Có việc chưa ghi được");
      ["giai-trinh", "giai-trinh-phieu", "giao-nhan-canh-bao", "gui-di-dem", "thieu-hang-dem"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      if (r.success) onXong();
    } catch (e) { toast((e as Error).message); }
    finally { setDangGui(false); }
  }

  return (
    <TamTruot tieuDe={`Giải trình quá SLA${ds.length > 1 ? ` — ${ds.length} việc` : ` — ${ds[0]?.ma ?? ""}`}`} onClose={onClose} z={70}
      nutOk={dangGui ? "Đang gửi…" : "Gửi giải trình"} onOk={gui}>
      <div className="note" style={{ marginBottom: 12, background: "var(--coral-100,#ffe7e5)", color: "var(--coral-600,#d70015)" }}>
        {ds.slice(0, 4).map((v) => <div key={v.key}><b>{v.ma}</b> · {v.so_buoc ? `Bước ${v.so_buoc} · ` : ""}{v.ten_buoc}{v.qua_gio != null && v.qua_gio > 0 ? ` · quá ${gioQua(v.qua_gio)}` : ""}</div>)}
        {ds.length > 4 && <div>… và {ds.length - 4} việc khác</div>}
        <div style={{ marginTop: 4, fontSize: 12.5 }}>Ghi nhận vào {TEN_HE[he]}{he === "khovan" ? "" : " (bên đó thấy ngay giải trình này)"}.</div>
      </div>
      <span className="fl">Lý do <span className="req">*</span></span>
      <select className="inp" value={lyDo} onChange={(e) => setLyDo(e.target.value)} style={{ marginBottom: 10 }}>
        <option value="">{dm.isLoading ? "Đang tải danh mục…" : "— Chọn lý do —"}</option>
        {(dm.data?.ly_do ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <span className="fl">Lỗi thuộc về <span className="req">*</span></span>
      <div className="seg" style={{ marginBottom: 10, flexWrap: "wrap" }}>
        {(dm.data?.loai_loi ?? []).map(([k, l]) => <button key={k} type="button" className={loaiLoi === k ? "on" : ""} onClick={() => setLoaiLoi(k)}>{l}</button>)}
      </div>
      <span className="fl">Nội dung giải trình <span className="req">*</span></span>
      <textarea className="inp" rows={3} value={noiDung} placeholder="Vì sao tồn / chậm, đã làm gì, khi nào xong…" onChange={(e) => setNoiDung(e.target.value)} style={{ marginBottom: 10 }} />
      {he === "suachua" && <>
        <span className="fl">Bằng chứng (chữ){canBangChung && <span className="req"> * (hoặc ảnh)</span>}</span>
        <input className="inp" value={chu} placeholder="Mã vận đơn, tin nhắn nhà xe, mã phiếu liên quan…" onChange={(e) => setChu(e.target.value)} style={{ marginBottom: 10 }} />
      </>}
      <span className="fl">Ảnh bằng chứng ({anh.length} / 5)</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {anh.map((u, i) => <span key={u} className="chip"><a href={u} target="_blank" rel="noopener noreferrer">Ảnh {i + 1}</a><button type="button" onClick={() => setAnh((a) => a.filter((x) => x !== u))} aria-label="Bỏ ảnh">×</button></span>)}
        {anh.length < 5 && <button type="button" className="btn sm" disabled={dangTai > 0} onClick={() => fileRef.current?.click()}>{dangTai ? "Đang tải…" : "+ Thêm ảnh"}</button>}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { taiAnh(e.target.files); e.target.value = ""; }} />
      </div>
      {dm.data?.bat_bang_chung && <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>{dm.data.bat_bang_chung}</div>}
    </TamTruot>
  );
}

/** Gắn 1 lần trong AppShell: thao tác bị chặn 409 CAN_GIAI_TRINH → mở tấm; giải trình xong → request tự gửi lại thao tác. */
export function GiaiTrinhToanCuc() {
  const [mo, setMo] = useState<{ ds: ViecGt[]; xong: (ok: boolean) => void } | null>(null);
  useEffect(() => {
    datXuLyGiaiTrinh((viec) => new Promise<boolean>((res) => setMo({ ds: [viec as ViecGt], xong: res })));
    return () => datXuLyGiaiTrinh(null);
  }, []);
  if (!mo) return null;
  return <TamGiaiTrinh ds={mo.ds} onClose={() => { mo.xong(false); setMo(null); }} onXong={() => { mo.xong(true); setMo(null); }} />;
}

/** Dải cảnh báo trên màn chi tiết: việc quá SLA của phiếu này (chờ / đã giải trình / Tồn CEO) + nút Giải trình. */
export function DaiGiaiTrinh({ ma, shipmentId }: { ma?: string | null; shipmentId?: string | null }) {
  const q = useQuery({ queryKey: ["giai-trinh-phieu", ma, shipmentId], queryFn: () => apiGiaiTrinh.ds({ ma: ma ?? undefined, shipment_id: shipmentId ?? undefined }), enabled: !!(ma || shipmentId), staleTime: 60_000 });
  const [mo, setMo] = useState<ViecGt | null>(null);
  const ds = q.data?.viec ?? [];
  if (!ds.length) return null;
  return (
    <>
      {ds.map((v) => (
        <div key={v.key} className="note" style={{ marginBottom: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
          ...(v.trang_thai === "da" ? { background: "var(--teal-100,#e2f6e7)", color: "var(--teal-600,#1d8a3c)" } : { background: "var(--coral-100,#ffe7e5)", color: "var(--coral-600,#d70015)" }) }}>
          <span style={{ flex: 1, minWidth: 220 }}>
            ⏱ <b>Quá SLA</b> · {v.so_buoc ? `Bước ${v.so_buoc} · ` : ""}{v.ten_buoc} ({TEN_HE[v.he]}){v.qua_gio != null && v.qua_gio > 0 ? ` · quá ${gioQua(v.qua_gio)}` : ""}
            {v.trang_thai === "da" ? <> — đã giải trình: {v.gt_ly_do}{v.gt_nguoi ? ` · ${v.gt_nguoi}` : ""}</> : v.trang_thai === "ton_ceo" ? <> — <b>Tồn CEO</b> (hết hạn giải trình)</> : v.ai === "gs" ? " — GS giải trình trên app Đặt LK" : " — chưa giải trình"}
          </span>
          {v.duoc_gt && <button className="btn sm pri" onClick={() => setMo(v)}>Giải trình</button>}
        </div>
      ))}
      {mo && <TamGiaiTrinh ds={[mo]} onClose={() => setMo(null)} onXong={() => setMo(null)} />}
    </>
  );
}
