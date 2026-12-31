import { useState, type ReactNode } from "react";
import { tenGon } from "../../lib/tenGon";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  apiGiaoNhan, DOI_TUONG_NHAN, HANG_NHAN, PHUONG_AN_NHAN, TINH_TRANG_NHAN, TRANG_THAI_NHAN, type LienKet, type ThungBH,
} from "../../api/giaoNhan";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { LuongMoc, TheHop, type MocLuong } from "../../gd/Khoi";
import { ThanhViec, type ViecPhu } from "../../components/ThanhViec";
import { gioVN } from "./DanhSach";
import { MaCopy, MaHeGoc, NutCopy } from "../../components/MaCopy";
import { TamSuaPhieu } from "./SuaPhieu";
import { docMaYc } from "../../components/TheMaYeuCau";
import { DaiGiaiTrinh } from "../../components/GiaiTrinh";
import { ChonNguoiGui, loiNguoiGui, type NguoiGuiChon } from "../../components/ChonNguoiGui";
import { useTrongTam, TabChiTiet, DanhSachTruong, KhoiAnhNut, type NutTron } from "../../gd/TamChiTiet";
import { soNguyenDuong } from "./soNguyen";

const HE_NHAN: Record<string, string> = { suachua: "App Bảo hành", linhkien: "App Đặt LK", eo: "EO Mua hàng" };
const DAY_NHAN: Record<LienKet["trang_thai_day"], [string, string]> = {
  da_day: ["Đã báo hệ gốc", "b-ok"], bo_qua: ["Đã nhận trước ở hệ gốc", ""], cho_day: ["Chưa đẩy được — tự thử lại", "b-warn"], loi_nghiep_vu: ["Lỗi — cần bổ sung", "b-err"],
};
// 15/12/2026: tên cột hiển thị trong nhật ký "Sửa phiếu" (cũ → mới)
const TEN_COT: Record<string, string> = {
  loai_doi_tuong: "Đối tượng", sender_name: "Người gửi", sender_ma: "Mã KTV", partner_id: "Đối tác", goods_type: "Hàng", item_condition: "Tình trạng", brand_id: "Nhãn hàng",
  so_thung: "Số thùng", theo_doi_xac: "Theo dõi xác", carrier_name: "ĐVVC", tracking_code: "Mã vận chuyển", shipping_cost: "Chi phí", po_eo_code: "Mã PO",
  note: "Ghi chú", ly_do_tieu_huy: "Lý do tiêu huỷ", inquiry_code: "Mã case / Lada", phuong_an: "Phương án", anh: "Ảnh",
};
const SU_KIEN: Record<string, string> = {
  received: "Kho nhận hàng", day_he_goc: "Đẩy sang hệ gốc", ticket_response: "Bên nhận phản hồi", gan_ma_thung: "Gắn mã thùng", photo_uploaded: "Tải ảnh",
  chinh_sua: "Sửa phiếu",
};

/**
 * CHI TIẾT PHIẾU GIAO NHẬN (07/12/2026) — luồng mốc ngang (Kho nhận → Báo hệ gốc → Bên nhận xác nhận) + nút thao tác ở thanh việc đáy.
 * 16/12/2026 (chủ hệ thống: chi tiết chia tab, "ưu tiên hiển thị như ảnh tôi gửi"): tab Thông tin kiểu AppSheet (ảnh + nút tròn trái, trường nhãn-trên/giá-trị-dưới
 * phải) · Bên nhận · Ảnh · Nhật ký; dùng được trong tấm xem nhanh bên phải của danh sách (prop `id`).
 */
export default function ChiTiet({ id: idProp }: { id?: string } = {}) {
  const prm = useParams();
  const id = idProp ?? prm.id ?? "";
  const trongTam = !!useTrongTam();
  const [tab, setTab] = useState<"ttin" | "ben_nhan" | "anh" | "nhat_ky">("ttin");
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["giao-nhan", id], queryFn: () => apiGiaoNhan.chiTiet(id) });
  const [boSung, setBoSung] = useState<LienKet | null>(null);
  const [lyDo, setLyDo] = useState("");
  const [sl, setSl] = useState("");
  const [ganMa, setGanMa] = useState<ThungBH[] | null>(null);
  const [xn, setXn] = useState<null | "xac_nhan" | "tu_choi">(null);
  const [thay, setThay] = useState(false); // 31/12/2026: Kho xác nhận thay Sửa chữa tại kho
  const [maXn, setMaXn] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  // 17/12/2026: người gửi chọn lúc xác nhận (phiếu "Chưa xác định") + ô tìm mã thùng khi gắn mã (phiếu chưa có mã KTV)
  const [nguoiGui, setNguoiGui] = useState<NguoiGuiChon>({ loai_doi_tuong: "ktv", sender_name: "" });
  const [timThung, setTimThung] = useState("");
  const [sua, setSua] = useState(false);
  const [xemAnh, setXemAnh] = useState<string | null>(null);
  const [anhLoi, setAnhLoi] = useState<Record<string, boolean>>({});
  const lyDoLk = useQuery({ queryKey: ["ly-do-cham-lk"], queryFn: apiGiaoNhan.lyDoChamLk, staleTime: 600_000, enabled: boSung?.he === "linhkien" });

  const p = q.data?.phieu;
  useThanhTren({ tieuDe: p ? (p.appsheet_id ?? p.order_code) : "Phiếu giao nhận", phu: p?.phuong_an ? PHUONG_AN_NHAN[p.phuong_an] : undefined, back: trongTam ? undefined : () => nav("/giao-nhan"), dangO: "/giao-nhan", truoc: p ? <NutCopy ma={p.appsheet_id ?? p.order_code} /> : undefined }, [p?.order_code]);
  if (q.isLoading) return <div className="gd-p"><div className="empty">Đang tải…</div></div>;
  if (!q.data || !p) return <div className="gd-p"><div className="empty">Không tìm thấy phiếu.</div></div>;
  const { lien_ket: lks, tickets, events, attachments } = q.data;
  const tk = tickets[tickets.length - 1];
  const lamMoi = () => { qc.invalidateQueries({ queryKey: ["giao-nhan", id] }); qc.invalidateQueries({ queryKey: ["giao-nhan-canh-bao"] }); qc.invalidateQueries({ queryKey: ["giao-nhan-ds"] }); };

  // Luồng ngang: 1 Kho nhận · 2 Báo hệ gốc (khi có liên kết / thiếu mã) · 3 Bên nhận xác nhận (khi có ticket)
  const coLoi = lks.some((l) => l.trang_thai_day === "loi_nghiep_vu");
  const choDay = lks.some((l) => l.trang_thai_day === "cho_day");
  const daDayHet = lks.length > 0 && lks.every((l) => l.trang_thai_day === "da_day" || l.trang_thai_day === "bo_qua");
  const moc: MocLuong[] = [{ k: "1", l: "Kho nhận hàng", tt: "done", ngay: gioVN(p.created_at).slice(5), tip: `${p.nguoi_nhan ?? p.nguoi_nhan_email ?? ""} · ${gioVN(p.created_at)}` }];
  if (lks.length || p.thieu_ma_thung) {
    moc.push({ k: "2", l: p.thieu_ma_thung ? "Chờ gắn mã thùng" : "Báo hệ gốc", tt: daDayHet ? "done" : "cur", loi: coLoi || choDay ? lks.filter((l) => l.trang_thai_day === "loi_nghiep_vu" || l.trang_thai_day === "cho_day").length : 0,
      ngay: daDayHet ? gioVN(lks.map((l) => l.da_day_luc ?? l.created_at).sort().pop()).slice(5) : undefined, tip: lks.map((l) => `${l.ma_goc}: ${DAY_NHAN[l.trang_thai_day][0]}`).join("\n") });
  }
  if (tk) {
    const truocXong = moc.every((m) => m.tt === "done");
    moc.push({ k: String(moc.length + 1), l: tk.department_name, tt: tk.response_status === "pending" ? (truocXong ? "cur" : "") : "done",
      loi: tk.response_status === "rejected" ? 1 : 0, tre: tk.response_status === "pending" && !!p.qua_han, ngay: tk.responded_at ? gioVN(tk.responded_at).slice(5) : undefined,
      tip: tk.response_status === "pending" ? "Chờ xác nhận" : [tk.responded_by, tk.response_note].filter(Boolean).join(": ") || "Đã phản hồi" });
  }
  const [ttL, ttC] = TRANG_THAI_NHAN[p.trang_thai] ?? [p.trang_thai, ""];

  // Thanh việc
  const laKho = hasPermission(user, "giao_nhan:nhan");
  const quyenXn = p.phuong_an === "ke_toan_nhap_kho" ? "giao_nhan:xac_nhan_ke_toan" : p.phuong_an === "scvp" ? "giao_nhan:xac_nhan_scvp" : null;
  const toiXn = !!quyenXn && tk?.response_status === "pending" && hasPermission(user, quyenXn);
  const lkCan = lks.find((l) => l.trang_thai_day === "loi_nghiep_vu" || l.trang_thai_day === "cho_day");
  let chinh: { label: string; onClick: () => void } | null = null;
  const phu: ViecPhu[] = [];
  if (toiXn) { chinh = { label: "Xác nhận", onClick: () => { setThay(false); setXn("xac_nhan"); } }; phu.push({ label: "Từ chối", onClick: () => { setThay(false); setXn("tu_choi"); }, nguyHiem: true }); }
  else if (laKho && lkCan) chinh = { label: lkCan.trang_thai_day === "loi_nghiep_vu" ? `Bổ sung ${lkCan.ma_goc}` : `Đẩy lại ${lkCan.ma_goc}`, onClick: () => { setBoSung(lkCan); setLyDo(""); setSl(String(lkCan.sl_thuc_nhan ?? "")); } };
  else if (laKho && p.thieu_ma_thung) chinh = { label: "Gắn mã thùng", onClick: async () => {
    if (!p.sender_ma) { setTimThung(""); setGanMa([]); return; } // chưa có mã KTV (vd "Chưa xác định") → tìm theo mã thùng / mã vận đơn
    try { const kq = await apiGiaoNhan.viecCuaKtv(p.sender_ma); setGanMa(kq.thung); } catch (e) { toast((e as Error).message); }
  } };
  // 31/12/2026: phiếu SCVP không tự khớp lô Sửa chữa tại kho → Kho xác nhận thay, bắt buộc lý do (backend quyết định được / chưa).
  const sctk = q.data.sctk;
  if (sctk?.thay.duoc && !toiXn) {
    const viec = { label: "Xác nhận thay SCTK", onClick: () => { setThay(true); setGhiChu(""); setXn("xac_nhan"); } };
    if (chinh) phu.push(viec); else chinh = viec;
  }
  // 15/12/2026: sửa phiếu trong 48 giờ (Kho / Điều vận cùng miền phiếu + Admin mọi lúc) — backend quyết định quyền, giao diện chỉ hiện nút khi được sửa.
  const suaQ = q.data.sua;
  const conGio = suaQ.den ? Math.max(0, Math.floor((Date.parse(suaQ.den) - Date.now()) / 3600_000)) : 0;
  if (suaQ.duoc) phu.push({ label: `✎ Sửa phiếu${hasPermission(user, "*") && conGio <= 0 ? " (Admin)" : ` (còn ${conGio}h)`}`, onClick: () => setSua(true) });

  async function dayLai() {
    if (!boSung) return;
    if (boSung.he !== "suachua" && sl.trim() && soNguyenDuong(sl) == null) { toast("SL thực nhận: nhập số nguyên ≥ 1"); return; }
    try {
      const kq = await apiGiaoNhan.dayLai(id, boSung.id, boSung.he === "suachua"
        ? { ly_do_cham: lyDo.trim() || undefined } : { ly_do_cham_id: lyDo ? Number(lyDo) : undefined, sl_thuc_nhan: soNguyenDuong(sl) ?? undefined });
      toast(kq.lien_ket.trang_thai_day === "da_day" ? "Đã báo hệ gốc" : kq.lien_ket.loi_cuoi ?? "Chưa đẩy được");
      setBoSung(null); lamMoi();
    } catch (e) { toast((e as Error).message); }
  }
  async function ganThung(t: ThungBH) {
    try {
      const kq = await apiGiaoNhan.ganMa(id, [{ he: "suachua", ma_goc: t.id, mo_ta: `${t.ten_ktv ?? t.nguoi_tao} · ${t.so_don} đơn / ${t.so_lk} LK` }]);
      toast((kq.lien_ket[0]?.trang_thai_day === "da_day" ? `Đã gắn ${t.id} và báo app Bảo hành` : kq.lien_ket[0]?.loi_cuoi ?? "Đã gắn mã")
        + (kq.ktv_tu_thung ? ` · người gửi: ${kq.ktv_tu_thung.ten}` : p?.nguoi_gui_chua_xd ? " · chưa lấy được KTV của thùng — sửa người gửi ở Sửa phiếu" : ""));
      setGanMa(null); lamMoi();
    } catch (e) { toast((e as Error).message); }
  }
  async function timThungGan() {
    const qq = timThung.trim();
    if (qq.length < 2) { toast("Nhập mã thùng BH- / mã vận đơn (ít nhất 2 ký tự)"); return; }
    try { const kq = await apiGiaoNhan.traCuu(qq); setGanMa(kq.thung); if (!kq.thung.length) toast(kq.loi.suachua ?? "Không thấy thùng BH- nào đang gửi khớp mã này"); }
    catch (e) { toast((e as Error).message); }
  }
  const canChonNguoiGui = xn === "xac_nhan" && !!p?.nguoi_gui_chua_xd;
  async function xacNhan() {
    if (!xn) return;
    if (thay && ghiChu.trim().length < 5) { toast("Nhập lý do xác nhận thay (ít nhất 5 ký tự)"); return; }
    if (canChonNguoiGui) { const l = loiNguoiGui(nguoiGui); if (l) { toast(l); return; } }
    try { await apiGiaoNhan.xacNhan(id, { ket_qua: xn, ma_xac_nhan: maXn.trim() || undefined, ghi_chu: ghiChu.trim() || undefined, thay_sctk: thay || undefined,
      nguoi_gui: canChonNguoiGui ? nguoiGui : undefined }); toast("Đã ghi"); setXn(null); lamMoi(); }
    catch (e) { toast((e as Error).message); }
  }

  const anhCu: string[] = (() => { try { return p.anh_appsheet ? JSON.parse(p.anh_appsheet) : []; } catch { return []; } })();

  return (
    <div className="gd-p">
      <DaiGiaiTrinh shipmentId={id} />
      <div className="card luong-gon" style={{ marginBottom: 12 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge b-${ttC === "ok" ? "ok" : ttC === "red" ? "err" : "warn"}`}>{ttL}</span></div>
        <LuongMoc ds={moc} />
      </div>

      <TabChiTiet tab={tab} onTab={(k) => setTab(k as typeof tab)} ds={[
        { k: "ttin", l: "Thông tin" },
        { k: "ben_nhan", l: "Bên nhận", c: lks.length + tickets.length || null },
        { k: "anh", l: "Ảnh", c: attachments.length + anhCu.length },
        { k: "nhat_ky", l: "Nhật ký", c: events.length },
      ]} />

      {tab === "ttin" && (
        <div className="ct-ttin">
          {/* Khối ảnh + nút tròn (kiểu AppSheet): ảnh đầu tiên, bấm phóng to; nút = thao tác của phiếu */}
          <KhoiAnhNut
            anh={attachments[0] && !anhLoi[attachments[0].id]
              ? <><img src={`/api/giao-nhan/${id}/anh/${attachments[0].id}`} alt="Ảnh kiện hàng" onClick={() => setXemAnh(`/api/giao-nhan/${id}/anh/${attachments[0].id}`)}
                  onError={() => setAnhLoi((x) => ({ ...x, [attachments[0].id]: true }))} />
                  {attachments.length > 1 && <button className="them" onClick={() => setTab("anh")}>+{attachments.length - 1} ảnh</button>}</>
              : <span>{anhCu.length ? "Ảnh AppSheet cũ — chỉ có tên tệp" : "Chưa có ảnh"}</span>}
            nut={[
              ...(chinh ? [{ icon: nutIcon(chinh.label), l: chinh.label, onClick: chinh.onClick }] : []),
              ...phu.map((x): NutTron => ({ icon: nutIcon(String(x.label)), l: String(x.label).replace(/^✎\s*/, ""), onClick: x.onClick, nguyHiem: x.nguyHiem })),
              { icon: "🖼", l: "Xem ảnh", onClick: () => setTab("anh") },
            ]} />
          {/* 15/12/2026 ("Show hình ảnh và các thông tin nhập liệu đơn hàng đầy đủ"): mọi ô đã nhập lúc Nhận hàng, ô trống hiện "—" */}
          <DanhSachTruong dong={[
            ["Mã phiếu", <MaCopy ma={p.appsheet_id ?? p.order_code} />],
            ["Trạng thái", ttL, ttC === "red" ? "red" : ttC === "ok" ? "grn" : "cam"],
            ["Phương án xử lý", p.phuong_an ? PHUONG_AN_NHAN[p.phuong_an] : "—"],
            ["Đối tượng gửi hàng", p.loai_doi_tuong ? DOI_TUONG_NHAN[p.loai_doi_tuong] : "—"],
            ["Người gửi hàng", p.nguoi_gui_chua_xd ? "Chưa xác định — bên nhận chọn người gửi khi xác nhận" : p.sender_name ?? "—", p.nguoi_gui_chua_xd ? "cam" : undefined],
            ...(p.loai_doi_tuong === "ktv" || p.sender_ma ? [["Mã KTV", p.sender_ma ? <MaCopy ma={p.sender_ma} dam={false} /> : "—"] as [string, ReactNode]] : []),
            ...(p.loai_doi_tuong === "doi_tac" || p.partner_name ? [["Đối tác", p.partner_name ?? "Chưa chọn đối tác", p.partner_name ? undefined : "cam"] as [string, string, string?]] : []),
            ...(p.sender_email ? [["Email người gửi", String(p.sender_email)] as [string, string]] : []),
            ["Phân loại hàng hoá", HANG_NHAN[p.goods_type ?? ""] ?? "—"],
            ["Tình trạng", TINH_TRANG_NHAN[p.item_condition ?? ""] ?? "—"],
            ["Nhãn hàng", p.brand_name ?? "—"],
            ["Số lượng thùng hàng", String(p.so_thung ?? "—")],
            ["Đơn vị vận chuyển", p.carrier_name ?? "—"],
            ["Mã vận chuyển", p.tracking_code ? <MaCopy ma={p.tracking_code} dam={false} /> : "—"],
            ["Chi phí vận chuyển", p.shipping_cost ? `${Number(p.shipping_cost).toLocaleString("vi-VN")}đ` : "—"],
            ["Mã PO", p.po_eo_code ? <MaCopy ma={String(p.po_eo_code)} dam={false} /> : "—"],
            ["Mã case / Lada", docMaYc(p).length ? <span>{docMaYc(p).map((x) => (
              <span key={x.ma} style={{ display: "block" }}><MaCopy ma={x.ma} dam={false} />{" "}
                <span className="muted" style={{ fontSize: 12 }}>{x.found && x.preview ? [x.preview.khach_hang, x.preview.san_pham, x.preview.tinh].filter(Boolean).join(" · ") : x.loi ?? "không tìm thấy lúc nhập"}</span></span>))}</span> : "—"],
            ["Theo dõi xác", p.theo_doi_xac ? "Có" : "Không"],
            ...(p.ly_do_tieu_huy ? [["Lý do tiêu huỷ", p.ly_do_tieu_huy, "red"] as [string, string, string]] : []),
            ["Ghi chú", p.note ?? "—"],
            ["Khu vực", p.mien === "MB" ? "Miền Bắc" : p.mien === "MN" ? "Miền Nam" : "—"],
            ["Kho nhận", `${p.nguoi_nhan ?? p.nguoi_nhan_email ?? "—"} · ${gioVN(p.created_at)}`],
          ]} />
        </div>
      )}

      {tab === "ben_nhan" && (
        <TheHop tieuDe="Bên nhận" dong={[
          ...lks.map((l): [ReactNode, string, string?] => [<MaHeGoc ma={l.ma_goc} />, `${HE_NHAN[l.he]} · ${DAY_NHAN[l.trang_thai_day][0]}${l.loi_cuoi && l.trang_thai_day !== "da_day" ? ` — ${l.loi_cuoi}` : ""}`,
            l.trang_thai_day === "loi_nghiep_vu" || l.trang_thai_day === "cho_day" ? "red" : l.trang_thai_day === "da_day" ? "grn" : undefined]),
          ...(p.thieu_ma_thung ? [["Mã thùng", "Chưa gắn — cần gắn mã thùng BH- của KTV", "cam"] as [string, string, string]] : []),
          // 15/12/2026: phương án GS khu vực — GS được giao + trạng thái gửi sang app Đặt LK (GS xác nhận ở đó, SLA 8h làm việc)
          ...(p.phuong_an === "gs_khu_vuc" ? [
            ["GS được giao", [p.gs_khu_vuc_ten ?? p.gs_khu_vuc_ma, p.gs_ten ?? p.gs_email].filter(Boolean).join(" · ") || "—"] as [string, string],
            ["App Đặt LK", p.gs_day === 1
              ? <a href={`https://linhkien.dichvu3t.workers.dev/?gs_may=${encodeURIComponent(p.order_code)}`} target="_blank" rel="noopener noreferrer">Đã gửi GS — mở trên app Đặt LK ↗</a>
              : `Chưa gửi được${p.gs_day_loi ? `: ${p.gs_day_loi}` : ""} — tự thử lại 5 phút / lần`, p.gs_day === 1 ? undefined : "cam"] as [string, ReactNode, string?],
          ] : []),
          ...tickets.map((t): [string, string, string?] => [t.department_name,
            t.response_status === "pending" ? "Chờ xác nhận" : `${t.response_status === "acknowledged" ? "Đã xác nhận" : t.response_status === "rejected" ? "Từ chối" : t.response_status} · ${t.responded_by ?? ""}${t.ma_xac_nhan ? ` · ${t.ma_xac_nhan}` : ""}${t.response_note ? ` — ${t.response_note}` : ""}`,
            t.response_status === "pending" ? "cam" : t.response_status === "rejected" ? "red" : "grn"]),
          ...(sctk && tk?.response_status === "pending" ? [["Sửa chữa tại kho",
            `${sctk.ok_luc ? `Đồng bộ lần gần nhất ${gioVN(sctk.ok_luc)} — chưa thấy lô khớp mã vận đơn / mã case` : "Chưa đồng bộ lần nào"}${sctk.loi ? " · lượt vừa rồi bị lỗi, tự thử lại sau 15 phút" : ""}${
              !sctk.thay.duoc && sctk.thay.tu && Date.parse(sctk.thay.tu) > Date.now() ? ` · Kho xác nhận thay được từ ${gioVN(sctk.thay.tu)}` : ""}`, "cam"] as [string, string, string]] : []),
          ...(!lks.length && !tickets.length && !p.thieu_ma_thung ? [["—", "Không cần bên nhận xác nhận"] as [string, string]] : []),
        ]} />
      )}

      {tab === "anh" && (
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>Ảnh kiện hàng</h3><span className="badge">{attachments.length + anhCu.length}</span></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(120px,1fr))", gap: 8 }}>
          {attachments.map((a) => { const src = `/api/giao-nhan/${id}/anh/${a.id}`; return anhLoi[a.id] ? (
            <a key={a.id} href={a.drive_view_url ?? "#"} target="_blank" rel="noopener noreferrer" title={a.file_name ?? "Ảnh"}
              style={{ borderRadius: 12, aspectRatio: "1", background: "var(--line)", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 12, padding: 8 }}>
              Không tải được ảnh — mở trên Drive ↗</a>
          ) : (
            <button key={a.id} type="button" onClick={() => setXemAnh(src)} title={a.file_name ?? "Ảnh"}
              style={{ padding: 0, border: "none", borderRadius: 12, overflow: "hidden", aspectRatio: "1", background: "var(--line)", cursor: "zoom-in" }}>
              <img src={src} alt={a.file_name ?? "Ảnh"} loading="lazy" onError={() => setAnhLoi((x) => ({ ...x, [a.id]: true }))} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            </button>); })}
        </div>
        {anhCu.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          {anhCu.map((a) => <span key={a} className="badge" title={a}>AppSheet: {a.split("/").pop()}</span>)}
          <span className="muted" style={{ fontSize: 12 }}>Ảnh phiếu AppSheet cũ chỉ lưu tên tệp, không xem được trên khovan.</span></div>}
        {!attachments.length && !anhCu.length && <span className="muted">Chưa có ảnh.</span>}
      </div>
      )}

      {tab === "nhat_ky" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Nhật ký</h3></div>
          {events.map((e) => { let d: Record<string, unknown> = {}; try { d = e.data ? JSON.parse(e.data) : {}; } catch { d = {}; } return (
            <div key={e.id} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
              <span className="muted tnum" style={{ minWidth: 120 }}>{gioVN(e.created_at)}</span>
              <span style={{ flex: 1 }}><b>{SU_KIEN[e.event_type] ?? e.event_type}</b> {d.ma_goc ? `${d.ma_goc} → ${String(d.ket_qua ?? "")}` : ""}{d.doi && typeof d.doi === "object" ? Object.entries(d.doi as Record<string, [unknown, unknown]>).map(([k, [cu, moi]]) => `${TEN_COT[k] ?? k}: ${cu ?? "—"} → ${moi ?? "—"}`).join("; ") : ""}{d.loi ? ` — ${d.loi}` : ""}{d.note ? ` — ${d.note}` : ""}{d.ghi_chu ? ` — ${d.ghi_chu}` : ""}</span>
              <span className="muted">{e.actor_name ?? tenGon(e.actor_label)}</span>
            </div>); })}
          {!events.length && <span className="muted">Chưa có nhật ký.</span>}
        </div>
      )}

      <ThanhViec buoc={ttL} vaiTro={toiXn ? (p.phuong_an === "scvp" ? "SCVP" : "Kế toán") : "Kho"} moTa={p.phuong_an ? PHUONG_AN_NHAN[p.phuong_an] : ""} chinh={chinh} phu={phu} />

      {xemAnh && <div role="dialog" aria-label="Xem ảnh" onClick={() => setXemAnh(null)}
        style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.85)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, cursor: "zoom-out" }}>
        <img src={xemAnh} alt="Ảnh phiếu" style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 12 }} />
        <a href={xemAnh} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="btn sm" style={{ position: "absolute", top: 16, right: 16 }}>Mở tab mới ↗</a>
      </div>}

      {sua && <TamSuaPhieu p={p as never} den={suaQ.den} coLienKet={lks.length > 0} choXacNhan={!tickets.some((t) => t.response_status !== "pending")}
        anh={attachments} onDong={() => setSua(false)} onXong={(dong) => { if (dong !== false) setSua(false); lamMoi(); }} />}

      {boSung && (
        <TamTruot tieuDe={`${boSung.ma_goc} — ${boSung.trang_thai_day === "loi_nghiep_vu" ? "bổ sung & đẩy lại" : "đẩy lại"}`} onClose={() => setBoSung(null)} nutOk="Đẩy lại" onOk={dayLai}>
          {boSung.loi_cuoi && <div className="note" style={{ marginBottom: 10 }}>{boSung.loi_cuoi}</div>}
          {boSung.he === "suachua" ? <><span className="fl">Lý do chậm (nếu hệ gốc yêu cầu)</span><input className="inp" value={lyDo} onChange={(e) => setLyDo(e.target.value)} /></> : <>
            <span className="fl">SL thực nhận</span><input className="inp" type="number" inputMode="numeric" min={1} value={sl} onChange={(e) => setSl(e.target.value)} style={{ marginBottom: 10 }} />
            <span className="fl">Lý do chậm (nếu quá hạn)</span>
            <select className="inp" value={lyDo} onChange={(e) => setLyDo(e.target.value)}><option value="">— Không —</option>
              {(lyDoLk.data?.ly_do ?? []).map((x) => <option key={x.id} value={x.id}>{x.ten_ly_do}</option>)}</select></>}
        </TamTruot>
      )}
      {ganMa && (
        <TamTruot tieuDe="Gắn mã thùng BH-" onClose={() => setGanMa(null)}>
          {!p.sender_ma && <>
            <div className="note" style={{ marginBottom: 8 }}>{p.nguoi_gui_chua_xd
              ? "Người gửi chưa xác định — tìm thùng theo mã thùng BH- / mã vận đơn / tên KTV; gắn xong hệ thống tự lấy KTV của thùng làm người gửi."
              : "Phiếu chưa có mã KTV — tìm thùng theo mã thùng BH- / mã vận đơn (hoặc liên hệ KTV tạo thùng trên app Bảo hành rồi quay lại)."}</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input className="inp" style={{ flex: 1 }} value={timThung} placeholder="BH-… / mã vận đơn / tên KTV" onChange={(e) => setTimThung(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") timThungGan(); }} />
              <button className="btn sm" onClick={timThungGan}>Tìm</button>
            </div></>}
          {p.sender_ma && !ganMa.length && <div className="muted">KTV {p.sender_name} chưa có thùng nào đang gửi về Kho trên app Bảo hành.</div>}
          {ganMa.map((t) => (
            <div key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <span style={{ flex: 1 }}><b>{t.id}</b><div className="muted" style={{ fontSize: 12.5 }}>{!p.sender_ma && (t.ten_ktv ?? t.nguoi_tao) ? `${t.ten_ktv ?? t.nguoi_tao} · ` : ""}{t.so_don} đơn / {t.so_lk} LK · gửi {t.ngay_gui?.slice(0, 16)}</div></span>
              <button className="btn sm pri" onClick={() => ganThung(t)}>Gắn</button>
            </div>
          ))}
        </TamTruot>
      )}
      {xn && (
        <TamTruot tieuDe={thay ? "Xác nhận thay Sửa chữa tại kho" : xn === "xac_nhan" ? "Xác nhận đã nhận" : "Từ chối"} onClose={() => setXn(null)} nutOk={xn === "xac_nhan" ? "Xác nhận" : "Từ chối"} okCls={xn === "xac_nhan" ? "pri" : "warn"} onOk={xacNhan}>
          {thay && <div className="note" style={{ marginBottom: 10 }}>Phiếu chưa tự khớp với lô nào bên Sửa chữa tại kho. Chỉ xác nhận thay khi chắc chắn bên sửa chữa đã nhận máy — tên bạn và lý do được ghi vào nhật ký phiếu.</div>}
          {canChonNguoiGui && <><span className="fl">Thùng hàng của ai gửi? <span className="req">*</span></span>
            <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>Kho nhận khi chưa rõ người gửi — chọn đúng người gửi mới xác nhận được.</div>
            <div style={{ marginBottom: 10 }}><ChonNguoiGui value={nguoiGui} onChange={setNguoiGui} /></div></>}
          {xn === "xac_nhan" && p.phuong_an === "ke_toan_nhap_kho" && <><span className="fl">Mã phiếu nhập kho / mã PO <span className="req">*</span></span>
            <input className="inp" value={maXn} placeholder="PNK… / 3TDO-…" onChange={(e) => setMaXn(e.target.value)} style={{ marginBottom: 10 }} /></>}
          <span className="fl">{thay ? <>Lý do xác nhận thay <span className="req">*</span></> : xn === "tu_choi" ? <>Lý do <span className="req">*</span></> : "Ghi chú"}</span>
          <input className="inp" value={ghiChu} placeholder={thay ? "VD: đã bàn giao tận tay, bên sửa chữa chưa tạo lô" : undefined} onChange={(e) => setGhiChu(e.target.value)} />
        </TamTruot>
      )}
    </div>
  );
}

/** Biểu tượng nút tròn theo tên thao tác (16/12/2026). */
function nutIcon(l: string): string {
  if (/sửa/i.test(l)) return "✎";
  if (/từ chối/i.test(l)) return "✕";
  if (/xác nhận/i.test(l)) return "✓";
  if (/đẩy lại|bổ sung/i.test(l)) return "↻";
  if (/gắn mã/i.test(l)) return "🏷";
  if (/ảnh/i.test(l)) return "📷";
  return "•";
}
