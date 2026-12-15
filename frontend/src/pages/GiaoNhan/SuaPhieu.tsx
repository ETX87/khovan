import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import { apiGiaoNhan, DVVC, PHUONG_AN_NHAN, type MaYc, type SuaPhieu as SuaBody } from "../../api/giaoNhan";
import { TamTruot, useToast } from "../../gd/ThanhTren";
import SearchableSelect from "../../components/SearchableSelect";
import { ChonAnh } from "../../components/ChonAnh";
import { ChonDoiTac } from "../../components/ChonDoiTac";
import { LyDoTieuHuy } from "../../components/LyDoTieuHuy";
import { TheMaYeuCau, docMaYc } from "../../components/TheMaYeuCau";
import { gioVN } from "./DanhSach";

type P = Record<string, unknown> & {
  id: string; phuong_an: string | null; loai_doi_tuong: string | null; sender_name: string | null; sender_ma: string | null; goods_type: string | null;
  item_condition: string | null; brand_id?: string | null; so_thung: number | null; theo_doi_xac: number; carrier_name: string | null; tracking_code: string | null;
  shipping_cost: number | null; note: string | null; ly_do_tieu_huy: string | null; inquiry_code?: string | null;
};

/**
 * SỬA PHIẾU GIAO NHẬN (15/12/2026 — chủ hệ thống: "Cho phép kho sửa lại thông tin trong vòng 48 sau khi nhập"; chốt "Người tạo phiếu + Admin",
 * "Cả phương án, khi bên nhận chưa xác nhận"). Chỉ gửi các ô đã đổi; backend kiểm quyền + hạn 48 giờ + điều kiện đổi phương án, ghi nhật ký cũ → mới.
 * Ảnh: thêm (tải lên ngay) / gỡ khỏi phiếu (file Drive vẫn giữ, phải còn ≥ 1 ảnh).
 */
export function TamSuaPhieu({ p, den, coLienKet, choXacNhan, anh, onDong, onXong }: {
  p: P; den: string | null; coLienKet: boolean; choXacNhan: boolean;
  anh: { id: string; drive_view_url: string | null; file_name: string | null }[];
  onDong: () => void; onXong: (dong?: boolean) => void;
}) {
  const toast = useToast();
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => api.brands.list() });
  const brandOpts = useMemo(() => (brands.data?.brands ?? []).filter((b) => b.active).map((b) => ({ value: b.id, label: b.name })), [brands.data]);
  const [f, setF] = useState({
    loai_doi_tuong: (p.loai_doi_tuong ?? "ktv") as "ktv" | "doi_tac" | "khach_le", sender_name: p.sender_name ?? "", sender_ma: p.sender_ma ?? "",
    goods_type: (p.goods_type ?? "linh_kien") as "may" | "linh_kien", item_condition: (p.item_condition ?? "cu") as "cu" | "moi" | "xac",
    brand_id: (p.brand_id as string) ?? "", so_thung: p.so_thung ?? 1, theo_doi_xac: !!p.theo_doi_xac, carrier_name: p.carrier_name ?? "",
    tracking_code: p.tracking_code ?? "", partner_id: (p.partner_id as string) ?? "", shipping_cost: p.shipping_cost != null ? String(p.shipping_cost) : "", po_eo_code: (p.po_eo_code as string) ?? "",
    note: p.note ?? "", ly_do_tieu_huy: p.ly_do_tieu_huy ?? "", phuong_an: (p.phuong_an ?? "") as string,
  });
  const [maYc, setMaYc] = useState<MaYc[]>(() => docMaYc(p));
  const [dang, setDang] = useState(false);
  const doiPA = !coLienKet && choXacNhan && p.phuong_an !== "tra_hang";
  const dat = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function luu() {
    const b: SuaBody = {};
    const goc = (v: unknown) => (v == null ? "" : String(v));
    if (f.loai_doi_tuong !== (p.loai_doi_tuong ?? "ktv")) b.loai_doi_tuong = f.loai_doi_tuong;
    if (f.sender_name.trim() !== goc(p.sender_name)) { if (!f.sender_name.trim()) { toast("Nhập người gửi"); return; } b.sender_name = f.sender_name.trim(); }
    if (f.sender_ma.trim() !== goc(p.sender_ma)) b.sender_ma = f.sender_ma.trim() || null;
    if (f.partner_id !== goc(p.partner_id)) b.partner_id = f.partner_id || null;
    if (f.goods_type !== p.goods_type) b.goods_type = f.goods_type;
    if (f.item_condition !== p.item_condition) b.item_condition = f.item_condition;
    if (f.brand_id && f.brand_id !== p.brand_id) b.brand_id = f.brand_id;
    if (f.so_thung !== p.so_thung) { if (f.so_thung < 1) { toast("Số thùng phải ≥ 1"); return; } b.so_thung = f.so_thung; }
    if (f.theo_doi_xac !== !!p.theo_doi_xac) b.theo_doi_xac = f.theo_doi_xac;
    if (f.carrier_name !== goc(p.carrier_name)) b.carrier_name = f.carrier_name || null;
    if (f.tracking_code.trim() !== goc(p.tracking_code)) b.tracking_code = f.tracking_code.trim() || null;
    if (f.shipping_cost !== goc(p.shipping_cost)) b.shipping_cost = f.shipping_cost ? Number(f.shipping_cost) : null;
    if (f.po_eo_code.trim() !== goc(p.po_eo_code)) b.po_eo_code = f.po_eo_code.trim() || null;
    if (f.note.trim() !== goc(p.note)) b.note = f.note.trim() || null;
    if (f.ly_do_tieu_huy.trim() !== goc(p.ly_do_tieu_huy)) b.ly_do_tieu_huy = f.ly_do_tieu_huy.trim() || null;
    if (maYc.map((x) => x.ma).join(", ") !== docMaYc(p).map((x) => x.ma).join(", ")) b.ma_yeu_cau = maYc;
    if (doiPA && f.phuong_an !== p.phuong_an) {
      if (f.phuong_an === "tieu_huy" && !f.ly_do_tieu_huy.trim()) { toast("Tiêu huỷ: nhập lý do"); return; }
      b.phuong_an = f.phuong_an as SuaBody["phuong_an"];
    }
    if (!Object.keys(b).length) { toast("Chưa đổi gì"); return; }
    setDang(true);
    try { const kq = await apiGiaoNhan.sua(p.id, b); toast(`Đã lưu ${Object.keys(kq.doi).length} thay đổi`); onXong(); }
    catch (e) { toast((e as Error).message); } finally { setDang(false); }
  }
  async function themAnh(ds: File[]) {
    let loi: string | null = null;
    for (const file of ds) { try { await apiGiaoNhan.taiAnh(p.id, file); } catch (e) { loi = (e as Error).message; } }
    toast(loi ? `Có ảnh chưa tải được: ${loi}` : `Đã thêm ${ds.length} ảnh`); onXong(false);
  }
  async function goAnh(attId: string) {
    try { await apiGiaoNhan.goAnh(p.id, attId); toast("Đã gỡ ảnh khỏi phiếu"); onXong(false); } catch (e) { toast((e as Error).message); }
  }

  return (
    <TamTruot tieuDe="Sửa phiếu" onClose={onDong} nutOk={dang ? "Đang lưu…" : "Lưu thay đổi"} onOk={luu}>
      {den && <div className="note blue" style={{ marginBottom: 10, fontSize: 12.5 }}>Sửa được tới {gioVN(den)} (48 giờ sau khi nhập). Mỗi lần lưu ghi nhật ký giá trị cũ → mới.</div>}
      <div className="fg">
        <div className="w3"><span className="fl">Phương án</span>
          {doiPA ? <select className="inp" value={f.phuong_an} onChange={(e) => dat("phuong_an", e.target.value)}>
            {(["admin_bh", "ke_toan_nhap_kho", "scvp", "tieu_huy"] as const).map((k) => <option key={k} value={k}>{PHUONG_AN_NHAN[k]}{k === "admin_bh" ? " (chưa có mã thùng)" : ""}</option>)}
          </select> : <div className="muted" style={{ fontSize: 13 }}>{p.phuong_an ? PHUONG_AN_NHAN[p.phuong_an as keyof typeof PHUONG_AN_NHAN] : "—"} — {coLienKet ? "đã gắn thùng báo hệ gốc" : "bên nhận đã xác nhận"}, không đổi được</div>}</div>
        <div><span className="fl">Đối tượng</span><div className="seg">{([["ktv", "KTV"], ["doi_tac", "Đối tác"], ["khach_le", "Khách lẻ"]] as const).map(([k, l]) =>
          <button type="button" key={k} className={f.loai_doi_tuong === k ? "on" : ""} onClick={() => dat("loai_doi_tuong", k)}>{l}</button>)}</div></div>
        <div><span className="fl">Người gửi <span className="req">*</span></span><input className="inp" value={f.sender_name} onChange={(e) => dat("sender_name", e.target.value)} /></div>
        {(f.loai_doi_tuong === "doi_tac" || f.partner_id) && <div className="w3"><span className="fl">Đối tác (danh mục){!f.partner_id && <span className="badge b-warn" style={{ marginLeft: 6 }}>Chưa có</span>}</span>
          <ChonDoiTac value={f.partner_id} onChange={(v, ten) => setF((x) => ({ ...x, partner_id: v, sender_name: ten && (!x.sender_name.trim() || x.sender_name === p.partner_name) ? ten : x.sender_name }))} /></div>}
        <div><span className="fl">Mã KTV</span><input className="inp" value={f.sender_ma} onChange={(e) => dat("sender_ma", e.target.value)} /></div>
        <div><span className="fl">Hàng</span><div className="seg">{([["linh_kien", "Linh kiện"], ["may", "Máy"]] as const).map(([k, l]) =>
          <button type="button" key={k} className={f.goods_type === k ? "on" : ""} onClick={() => dat("goods_type", k)}>{l}</button>)}</div></div>
        <div><span className="fl">Tình trạng</span><div className="seg">{([["cu", "Cũ"], ["moi", "Mới"], ["xac", "Xác"]] as const).map(([k, l]) =>
          <button type="button" key={k} className={f.item_condition === k ? "on" : ""} onClick={() => dat("item_condition", k)}>{l}</button>)}</div></div>
        <div><span className="fl">Nhãn hàng</span><SearchableSelect options={brandOpts} value={f.brand_id} onChange={(v) => dat("brand_id", v)} /></div>
        <div><span className="fl">Số thùng</span><input className="inp" type="number" min={1} value={f.so_thung} onChange={(e) => dat("so_thung", Math.max(1, Number(e.target.value) || 1))} /></div>
        <div><span className="fl">Đơn vị vận chuyển</span><select className="inp" value={f.carrier_name} onChange={(e) => dat("carrier_name", e.target.value)}>
          <option value="">—</option>{DVVC.map((x) => <option key={x}>{x}</option>)}{f.carrier_name && !DVVC.includes(f.carrier_name) && <option>{f.carrier_name}</option>}</select></div>
        <div><span className="fl">Mã vận chuyển</span><input className="inp" value={f.tracking_code} onChange={(e) => dat("tracking_code", e.target.value)} /></div>
        <div><span className="fl">Chi phí (đ)</span><input className="inp" type="number" min={0} value={f.shipping_cost} onChange={(e) => dat("shipping_cost", e.target.value)} /></div>
        <div><span className="fl">Mã PO</span><input className="inp" value={f.po_eo_code} onChange={(e) => dat("po_eo_code", e.target.value)} /></div>
        {(f.phuong_an === "tieu_huy" || p.ly_do_tieu_huy) && <div className="w3"><span className="fl">Lý do tiêu huỷ</span><LyDoTieuHuy value={f.ly_do_tieu_huy} onChange={(v) => dat("ly_do_tieu_huy", v)} /></div>}
        <div className="w3"><span className="fl">Ghi chú</span><input className="inp" value={f.note} onChange={(e) => dat("note", e.target.value)} /></div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={f.theo_doi_xac} onChange={(e) => dat("theo_doi_xac", e.target.checked)} /> Theo dõi xác</label>
      </div>
      <div style={{ marginTop: 14 }}><span className="fl">Mã yêu cầu (case / Lada)</span><TheMaYeuCau ds={maYc} onDoi={setMaYc} /></div>
      <div style={{ marginTop: 14 }}><span className="fl">Ảnh ({anh.length}) — thêm / gỡ có hiệu lực ngay</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {anh.map((a) => <span key={a.id} className="chip"><a href={a.drive_view_url ?? "#"} target="_blank" rel="noopener noreferrer">{(a.file_name ?? "Ảnh").slice(0, 22)}</a>
            <button type="button" aria-label="Gỡ ảnh" onClick={() => goAnh(a.id)}>×</button></span>)}
        </div>
        <ChonAnh onThem={themAnh} />
      </div>
    </TamTruot>
  );
}
