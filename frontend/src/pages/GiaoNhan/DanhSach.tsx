import { useKhoangNhanh } from "../../components/KhoangNhanh";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  apiGiaoNhan, DOI_TUONG_NHAN, HANG_NHAN, PHUONG_AN_NHAN, TINH_TRANG_NHAN, TRANG_THAI_NHAN, type PhieuDong,
} from "../../api/giaoNhan";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { locMienMacDinh, tenNguoi, ngayNgan } from "../../lib/tenGon";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { BangDemo, ngayVN, type CotBang, type NhomBang } from "../../gd/Bang";
import { ThanhViec } from "../../components/ThanhViec";
import { MaHeGoc, MaCopy } from "../../components/MaCopy";
import { useXemNhanh, TamChiTiet } from "../../gd/TamChiTiet";
import ChiTiet from "./ChiTiet";

// Giờ VN (+7) từ ISO UTC.
export const gioVN = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " ") : "");
const ngayVNIso = (iso?: string | null) => gioVN(iso).slice(0, 10);

// 15/12/2026 — cùng mốc backend routes/giao-nhan.ts: phiếu tính vào số việc = tạo trên khovan + phiếu AppSheet từ ngày khovan dùng thật (07/12 00:00 VN).
const MOC_DUNG_THAT = "2026-12-06T17:00:00.000Z";
const tinhViec = (r: PhieuDong) => r.source_type === "giao_nhan" || (r.source_type === "appsheet" && r.created_at >= MOC_DUNG_THAT);
/** 00:00 hôm nay giờ VN (ISO UTC) */
const mocHomNay = () => new Date(Math.floor((Date.now() + 7 * 3600_000) / 86400_000) * 86400_000 - 7 * 3600_000).toISOString();
// Bộ lọc nhanh theo menu (?loc=) — cùng điều kiện với số đếm GET /canh-bao.
const LOC: Record<string, { l: string; f: (r: PhieuDong) => boolean }> = {
  loi: { l: "Lỗi cần bổ sung", f: (r) => r.trang_thai === "loi" },
  cho_day: { l: "Chưa đẩy được", f: (r) => r.trang_thai === "cho_day" },
  thieu_ma: { l: "Thiếu mã thùng", f: (r) => r.thieu_ma_thung === 1 },
  cho_ke_toan: { l: "Chờ Kế toán xác nhận", f: (r) => tinhViec(r) && r.phuong_an === "ke_toan_nhap_kho" && r.xac_nhan_tt === "pending" },
  cho_scvp: { l: "Chờ SCVP xác nhận", f: (r) => tinhViec(r) && r.phuong_an === "scvp" && r.xac_nhan_tt === "pending" },
  // 15/12/2026: GS khu vực xác nhận trên app Đặt LK (cùng điều kiện số đếm cho_gs — mọi phiếu, không giới hạn ngày dùng thật vì chỉ có trên khovan)
  cho_gs: { l: "Chờ GS khu vực xác nhận", f: (r) => r.phuong_an === "gs_khu_vuc" && r.xac_nhan_tt === "pending" },
  // 15/12/2026: 2 thẻ Tổng quan "Nhận hôm nay", "Chờ xác nhận > 24h" mở đúng danh sách của mình
  // 16/12/2026: nhánh "Tất cả phiếu" (chủ hệ thống: "đơn đang tồn, tồn quá hạn, đã xong, đã hủy") — cùng điều kiện số đếm ton / ton_qua_han của GET /canh-bao
  ton: { l: "Phiếu đang tồn", f: (r) => tinhViec(r) && ["loi", "cho_day", "thieu_ma", "cho_xac_nhan"].includes(r.trang_thai) },
  ton_qua_han: { l: "Phiếu tồn quá hạn SLA", f: (r) => !!r.qua_han },
  xong: { l: "Phiếu đã xong", f: (r) => r.trang_thai === "xong" && r.phuong_an !== "tieu_huy" },
  tu_choi: { l: "Phiếu bị từ chối", f: (r) => r.trang_thai === "tu_choi" },
  tieu_huy: { l: "Phiếu tiêu huỷ", f: (r) => r.phuong_an === "tieu_huy" },
  hom_nay: { l: "Nhận hôm nay", f: (r) => r.created_at >= mocHomNay() },
  cho_qua_24h: { l: "Chờ Kế toán / SCVP xác nhận quá 24h", f: (r) => tinhViec(r) && (r.phuong_an === "ke_toan_nhap_kho" || r.phuong_an === "scvp")
    && r.xac_nhan_tt === "pending" && Date.now() - new Date(r.created_at).getTime() > 24 * 3600_000 },
};

/**
 * DANH SÁCH PHIẾU GIAO NHẬN (07/12/2026) — bảng Excel dùng chung (BangDemo): lọc / sắp xếp trên tiêu đề cột, chọn nhiều, xuất Excel.
 * Gồm phiếu tạo trên khovan + phiếu chuyển từ AppSheet (chốt Q3). Kế toán / SCVP tick nhiều phiếu → xác nhận hàng loạt ở thanh việc.
 */
const DUONG_DAN_CT = (k: string) => `/giao-nhan/${k}`;
export default function DanhSach() {
  const xn = useXemNhanh(DUONG_DAN_CT); // 16/12/2026: bấm dòng → tấm xem nhanh bên phải (máy tính), điện thoại mở toàn màn
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const loc = sp.get("loc") ?? "";
  const kn = useKhoangNhanh(!!loc);
  const tu = kn.tu;
  const khoang = kn.khoang;
  const ds = useQuery({ queryKey: ["giao-nhan-ds", tu], queryFn: () => apiGiaoNhan.ds(tu) });
  const [chon, setChon] = useState<Set<string | number>>(new Set());
  const [moXn, setMoXn] = useState<null | "xac_nhan" | "tu_choi">(null);
  const [maXn, setMaXn] = useState("");
  const [ghiChuXn, setGhiChuXn] = useState("");

  const dong = useMemo(() => {
    const all = (ds.data?.phieu ?? []).filter((r) => kn.trong(r.created_at));
    return LOC[loc] ? all.filter(LOC[loc].f) : all;
  }, [ds.data, loc, kn.khoang]);

  useThanhTren({
    tieuDe: LOC[loc]?.l ?? "Phiếu giao nhận",
    phu: loc ? "Giao nhận" : undefined,
    sau: kn.seg,
  }, [loc, khoang]);

  const cot: CotBang<PhieuDong>[] = [
    { k: "order_code", l: "Mã phiếu", t: "text", m: "title", v: (r) => r.appsheet_id ?? r.order_code, r: (r) => <MaCopy ma={r.appsheet_id ?? r.order_code} /> },
    { k: "ngay", l: "Ngày nhận", t: "date", v: (r) => ngayVNIso(r.created_at), r: (r) => gioVN(r.created_at), m: "meta" },
    // 16/12/2026 (chủ hệ thống "table đơn nhận hàng thêm cột tháng tiếp nhận"): lọc chọn nhiều / sắp theo "YYYY-MM" (đúng thứ tự qua năm), hiện + Excel "MM/YYYY"
    { k: "thang", l: "Tháng tiếp nhận", t: "set", v: (r) => ngayVNIso(r.created_at).slice(0, 7),
      r: (r) => { const t = ngayVNIso(r.created_at); return t ? `${t.slice(5, 7)}/${t.slice(0, 4)}` : ""; },
      x: (r) => { const t = ngayVNIso(r.created_at); return t ? `${t.slice(5, 7)}/${t.slice(0, 4)}` : ""; } },
    { k: "trang_thai", l: "Trạng thái", t: "set", m: "badge", v: (r) => TRANG_THAI_NHAN[r.trang_thai]?.[0] ?? r.trang_thai,
      r: (r) => { const [l, c] = TRANG_THAI_NHAN[r.trang_thai] ?? [r.trang_thai, ""]; return <span className={`badge b-${c === "ok" ? "ok" : c === "red" ? "err" : "warn"}`}>{l}</span>; } },
    { k: "qua_han", l: "Quá hạn SLA", t: "set", v: (r) => (r.qua_han ? "Quá hạn" : ""), r: (r) => (r.qua_han ? <span className="badge b-err" title={r.phuong_an === "gs_khu_vuc" ? "App Đặt LK đã ghi quá hạn SLA bước GS xác nhận" : "Chờ Kế toán / SCVP quá 24 giờ"}>Quá hạn</span> : "") },
    { k: "phuong_an", l: "Phương án", t: "set", v: (r) => (r.phuong_an ? PHUONG_AN_NHAN[r.phuong_an] : "") },
    { k: "loai_doi_tuong", l: "Đối tượng", t: "set", v: (r) => DOI_TUONG_NHAN[r.loai_doi_tuong ?? ""] ?? "" },
    { k: "sender_name", l: "Người gửi", t: "text", m: "sub", v: (r) => r.sender_name ?? "" },
    { k: "goods_type", l: "Hàng", t: "set", v: (r) => HANG_NHAN[r.goods_type ?? ""] ?? "" },
    { k: "item_condition", l: "Tình trạng", t: "set", v: (r) => TINH_TRANG_NHAN[r.item_condition ?? ""] ?? "" },
    { k: "brand_name", l: "Nhãn hàng", t: "set", v: (r) => r.brand_name ?? "" },
    { k: "so_thung", l: "Số thùng", t: "num", al: "r", v: (r) => r.so_thung ?? 0 },
    { k: "gs", l: "GS khu vực", t: "set", v: (r) => (r.phuong_an === "gs_khu_vuc" ? [r.gs_khu_vuc_ten, r.gs_ten ?? r.gs_email].filter(Boolean).join(" · ") : "") },
    { k: "inquiry_code", l: "Mã case / Lada", t: "text", v: (r) => r.inquiry_code ?? "" },
    { k: "ma_lien_ket", l: "Mã thùng hệ gốc", t: "text", v: (r) => r.ma_lien_ket ?? "", r: (r) => r.ma_lien_ket ? <span>{r.ma_lien_ket.split(/\s+/).filter(Boolean).map((m, i) => <span key={m}>{i > 0 && " "}<MaHeGoc ma={m} /></span>)}</span> : "" },
    { k: "carrier_name", l: "ĐVVC", t: "set", v: (r) => r.carrier_name ?? "" },
    { k: "tracking_code", l: "Mã vận chuyển", t: "text", v: (r) => r.tracking_code ?? "", r: (r) => <MaCopy ma={r.tracking_code} dam={false} hien={r.tracking_code ?? ""} /> },
    { k: "shipping_cost", l: "Chi phí", t: "num", al: "r", v: (r) => r.shipping_cost ?? 0 },
    { k: "nguoi_nhan", l: "Kho nhận", t: "set", v: (r) => r.nguoi_nhan ?? r.nguoi_nhan_email ?? "" },
    { k: "xac_nhan_boi", l: "Bên nhận xác nhận", t: "text", v: (r) => r.xac_nhan_boi ?? "" },
    { k: "ma_xac_nhan", l: "Mã xác nhận", t: "text", v: (r) => r.ma_xac_nhan ?? "", r: (r) => <MaCopy ma={r.ma_xac_nhan} dam={false} hien={r.ma_xac_nhan ?? ""} /> },
    { k: "toc_do", l: "Tốc độ", t: "set", v: (r) => tocDo(r) },
    { k: "theo_doi_xac", l: "Theo dõi xác", t: "set", v: (r) => (r.theo_doi_xac ? "Có" : "Không") },
    { k: "mien", l: "Khu vực", t: "set", v: (r) => r.mien ?? "" },
    { k: "so_anh", l: "Ảnh", t: "num", al: "r", v: (r) => r.so_anh },
    { k: "note", l: "Ghi chú", t: "text", v: (r) => r.note ?? r.ly_do_tieu_huy ?? "", r: (r) => <span className="o-gon" title={r.note ?? ""}>{r.note ?? r.ly_do_tieu_huy ?? ""}</span> },
    { k: "nguon", l: "Nguồn", t: "set", v: (r) => (r.source_type === "appsheet" ? "AppSheet (cũ)" : "khovan") },
  ];

  // 15/12/2026 (chủ hệ thống: "chia giao diện quản lý danh sách nhận hàng theo: Người nhận (x4) › 15/12/2026 (x3)…"):
  // nhóm cấp 1 = người Kho nhận (cột "Kho nhận"), cấp 2 = ngày nhận giờ VN mới nhất trước; áp sau lọc, số đếm theo dòng đã lọc.
  const nhom: NhomBang<PhieuDong>[] = [
    { k: "nguoi_nhan", l: "Người nhận", v: (r) => r.nguoi_nhan ?? r.nguoi_nhan_email ?? "", trong: "(Chưa rõ người nhận)" },
    { k: "ngay", l: "Ngày nhận", v: (r) => ngayVNIso(r.created_at), nhan: (k) => ngayVN(k), giam: true },
  ];

  const laKT = hasPermission(user, "giao_nhan:xac_nhan_ke_toan");
  const laSCVP = hasPermission(user, "giao_nhan:xac_nhan_scvp");
  const choToi = dong.filter((r) => r.xac_nhan_tt === "pending" && ((r.phuong_an === "ke_toan_nhap_kho" && laKT) || (r.phuong_an === "scvp" && laSCVP)));
  const daChon = choToi.filter((r) => chon.has(r.id));

  async function xacNhanLoat() {
    if (!moXn) return;
    if (moXn === "tu_choi" && !ghiChuXn.trim()) { toast("Nhập lý do từ chối"); return; }
    let ok = 0; const loi: string[] = [];
    for (const r of daChon) {
      // 17/12/2026: phiếu người gửi "Chưa xác định" phải mở từng phiếu chọn người gửi — không xác nhận hàng loạt
      if (moXn === "xac_nhan" && r.nguoi_gui_chua_xd) { loi.push(`${r.order_code}: chưa xác định người gửi — mở phiếu để chọn`); continue; }
      try { await apiGiaoNhan.xacNhan(r.id, { ket_qua: moXn, ma_xac_nhan: maXn.trim() || undefined, ghi_chu: ghiChuXn.trim() || undefined }); ok++; }
      catch (e) { loi.push(`${r.order_code}: ${(e as Error).message}`); }
    }
    toast(`Đã ${moXn === "xac_nhan" ? "xác nhận" : "từ chối"} ${ok} phiếu${loi.length ? ` · ${loi.length} lỗi` : ""}`);
    if (loi.length) alert(loi.join("\n"));
    setMoXn(null); setMaXn(""); setGhiChuXn(""); setChon(new Set());
    qc.invalidateQueries({ queryKey: ["giao-nhan-ds"] }); qc.invalidateQueries({ queryKey: ["giao-nhan-canh-bao"] });
  }

  return (
    <div className="gd-p">
      {ds.isLoading ? <div className="empty">Đang tải…</div> : (
        <BangDemo id="giao-nhan-ds" cot={cot} dong={dong} tieuDe="Phiếu giao nhận" khoa={(r) => r.id} soDongTrang={[20, 50, 100, 200]} locMacDinh={locMienMacDinh(user?.mien)}
          chon={choToi.length ? chon : undefined} onChon={choToi.length ? setChon : undefined}
          bam={(r, rs) => xn.moXem(r.id, rs.map((x) => x.id))} dangXem={xn.xem} tenFile="phieu-giao-nhan"
          anMacDinh={["item_condition", "carrier_name", "shipping_cost", "theo_doi_xac", "mien", "so_anh", "ma_xac_nhan", "xac_nhan_boi", "nguon"]}
          nhom={nhom} donVi="phiếu" trong="Chưa có phiếu nào trong khoảng này"
          congCu={loc ? <span className="chip">Đang lọc: {LOC[loc]?.l ?? loc}<button onClick={() => { sp.delete("loc"); setSp(sp); }} aria-label="Bỏ lọc">×</button></span> : undefined}
          mDong={{ id: (r) => r.appsheet_id ?? r.order_code, ten: (r) => tenNguoi(r.sender_name), ngay: (r) => ngayNgan(r.created_at),
            mau: (r) => TRANG_THAI_NHAN[r.trang_thai]?.[1] ?? "", tip: (r) => `${TRANG_THAI_NHAN[r.trang_thai]?.[0] ?? ""} · ${r.sender_name ?? ""}` }} />
      )}
      {choToi.length > 0 ? (
        <ThanhViec buoc={daChon.length ? `${daChon.length} phiếu đã chọn` : "Chờ tôi xác nhận"} buocXanh={daChon.length > 0} vaiTro={laKT ? "Kế toán" : "SCVP"}
          moTa={daChon.length ? "Xác nhận / từ chối các phiếu đã tick" : `${choToi.length} phiếu chờ — tick để xác nhận hàng loạt, hoặc bấm 1 dòng`}
          chinh={daChon.length ? { label: "Xác nhận", onClick: () => setMoXn("xac_nhan") } : null}
          phu={daChon.length ? [{ label: "Từ chối", onClick: () => setMoXn("tu_choi"), nguyHiem: true }] : []} />
      ) : hasPermission(user, "giao_nhan:nhan") ? (
        <ThanhViec buoc="Giao nhận" vaiTro="Kho" moTa={`${dong.length} phiếu`} chinh={{ label: "+ Nhận hàng", onClick: () => nav("/giao-nhan/nhan-hang") }} />
      ) : null}
      {moXn && (
        <TamTruot tieuDe={`${moXn === "xac_nhan" ? "Xác nhận" : "Từ chối"} ${daChon.length} phiếu`} onClose={() => setMoXn(null)}
          nutOk={moXn === "xac_nhan" ? "Xác nhận" : "Từ chối"} okCls={moXn === "xac_nhan" ? "pri" : "warn"} onOk={xacNhanLoat}>
          {moXn === "xac_nhan" && daChon.some((r) => r.nguoi_gui_chua_xd) && <div className="note" style={{ marginBottom: 10 }}>
            {daChon.filter((r) => r.nguoi_gui_chua_xd).length} phiếu người gửi "Chưa xác định" sẽ bỏ qua — mở từng phiếu để chọn người gửi rồi xác nhận.</div>}
          {moXn === "xac_nhan" && <><span className="fl">Mã phiếu nhập kho / mã PO{daChon.some((r) => r.phuong_an === "ke_toan_nhap_kho") ? <span className="req"> *</span> : ""}</span>
            <input className="inp" value={maXn} placeholder="PNK… / 3TDO-…" onChange={(e) => setMaXn(e.target.value)} style={{ marginBottom: 10 }} /></>}
          <span className="fl">{moXn === "tu_choi" ? <>Lý do <span className="req">*</span></> : "Ghi chú"}</span>
          <input className="inp" value={ghiChuXn} onChange={(e) => setGhiChuXn(e.target.value)} />
        </TamTruot>
      )}
      <TamChiTiet mo={!!xn.xem} onDong={xn.dong} truoc={xn.truoc} sau={xn.sau} toanMan={xn.toanMan}>{xn.xem && <ChiTiet key={xn.xem} id={xn.xem} />}</TamChiTiet>
    </div>
  );
}

// "Tốc độ" như AppSheet: từ lúc Kho nhận tới lúc bên nhận xác nhận, dưới / quá 24h; chưa xác nhận = tính tới hiện tại.
function tocDo(r: PhieuDong): string {
  if (!r.xac_nhan_tt) return "";
  const den = r.xac_nhan_luc ? new Date(r.xac_nhan_luc).getTime() : Date.now();
  const gio = (den - new Date(r.created_at).getTime()) / 3600_000;
  return gio <= 24 ? "Dưới 24h" : "Quá 24h";
}
