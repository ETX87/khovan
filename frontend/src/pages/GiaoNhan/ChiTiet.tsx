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
import { MaCopy, NutCopy } from "../../components/MaCopy";

const HE_NHAN: Record<string, string> = { suachua: "App Bảo hành", linhkien: "App Đặt LK", eo: "EO Mua hàng" };
const DAY_NHAN: Record<LienKet["trang_thai_day"], [string, string]> = {
  da_day: ["Đã báo hệ gốc", "b-ok"], bo_qua: ["Đã nhận trước ở hệ gốc", ""], cho_day: ["Chưa đẩy được — tự thử lại", "b-warn"], loi_nghiep_vu: ["Lỗi — cần bổ sung", "b-err"],
};
const SU_KIEN: Record<string, string> = {
  received: "Kho nhận hàng", day_he_goc: "Đẩy sang hệ gốc", ticket_response: "Bên nhận phản hồi", gan_ma_thung: "Gắn mã thùng", photo_uploaded: "Tải ảnh",
};

/**
 * CHI TIẾT PHIẾU GIAO NHẬN (07/12/2026) — theo luật chung: luồng mốc ngang (Kho nhận → Báo hệ gốc → Bên nhận xác nhận) + "▾ Xem chi tiết"
 * (liên kết từng thùng, nhật ký, ảnh). Nút thao tác chính ở thanh việc đáy: đẩy lại / bổ sung, gắn mã thùng, Kế toán / SCVP xác nhận.
 */
export default function ChiTiet() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["giao-nhan", id], queryFn: () => apiGiaoNhan.chiTiet(id) });
  const [moRong, setMoRong] = useState(false);
  const [boSung, setBoSung] = useState<LienKet | null>(null);
  const [lyDo, setLyDo] = useState("");
  const [sl, setSl] = useState("");
  const [ganMa, setGanMa] = useState<ThungBH[] | null>(null);
  const [xn, setXn] = useState<null | "xac_nhan" | "tu_choi">(null);
  const [maXn, setMaXn] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const lyDoLk = useQuery({ queryKey: ["ly-do-cham-lk"], queryFn: apiGiaoNhan.lyDoChamLk, staleTime: 600_000, enabled: boSung?.he === "linhkien" });

  const p = q.data?.phieu;
  useThanhTren({ tieuDe: p ? (p.appsheet_id ?? p.order_code) : "Phiếu giao nhận", phu: p?.phuong_an ? PHUONG_AN_NHAN[p.phuong_an] : undefined, back: () => nav("/giao-nhan"), dangO: "/giao-nhan", truoc: p ? <NutCopy ma={p.appsheet_id ?? p.order_code} /> : undefined }, [p?.order_code]);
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
      loi: tk.response_status === "rejected" ? 1 : 0, ngay: tk.responded_at ? gioVN(tk.responded_at).slice(5) : undefined,
      tip: tk.response_status === "pending" ? "Chờ xác nhận" : `${tk.responded_by ?? ""}: ${tk.response_note ?? ""}` });
  }
  const [ttL, ttC] = TRANG_THAI_NHAN[p.trang_thai] ?? [p.trang_thai, ""];

  // Thanh việc
  const laKho = hasPermission(user, "giao_nhan:nhan");
  const quyenXn = p.phuong_an === "ke_toan_nhap_kho" ? "giao_nhan:xac_nhan_ke_toan" : p.phuong_an === "scvp" ? "giao_nhan:xac_nhan_scvp" : null;
  const toiXn = !!quyenXn && tk?.response_status === "pending" && hasPermission(user, quyenXn);
  const lkCan = lks.find((l) => l.trang_thai_day === "loi_nghiep_vu" || l.trang_thai_day === "cho_day");
  let chinh: { label: string; onClick: () => void } | null = null;
  const phu: ViecPhu[] = [];
  if (toiXn) { chinh = { label: "Xác nhận", onClick: () => setXn("xac_nhan") }; phu.push({ label: "Từ chối", onClick: () => setXn("tu_choi"), nguyHiem: true }); }
  else if (laKho && lkCan) chinh = { label: lkCan.trang_thai_day === "loi_nghiep_vu" ? `Bổ sung ${lkCan.ma_goc}` : `Đẩy lại ${lkCan.ma_goc}`, onClick: () => { setBoSung(lkCan); setLyDo(""); setSl(String(lkCan.sl_thuc_nhan ?? "")); } };
  else if (laKho && p.thieu_ma_thung) chinh = { label: "Gắn mã thùng", onClick: async () => {
    if (!p.sender_ma) { setGanMa([]); return; }
    try { const kq = await apiGiaoNhan.viecCuaKtv(p.sender_ma); setGanMa(kq.thung); } catch (e) { toast((e as Error).message); }
  } };
  phu.push({ label: moRong ? "▴ Thu gọn" : "▾ Xem chi tiết", onClick: () => setMoRong((v) => !v) });

  async function dayLai() {
    if (!boSung) return;
    try {
      const kq = await apiGiaoNhan.dayLai(id, boSung.id, boSung.he === "suachua"
        ? { ly_do_cham: lyDo.trim() || undefined } : { ly_do_cham_id: lyDo ? Number(lyDo) : undefined, sl_thuc_nhan: sl ? Number(sl) : undefined });
      toast(kq.lien_ket.trang_thai_day === "da_day" ? "Đã báo hệ gốc" : kq.lien_ket.loi_cuoi ?? "Chưa đẩy được");
      setBoSung(null); lamMoi();
    } catch (e) { toast((e as Error).message); }
  }
  async function ganThung(t: ThungBH) {
    try {
      const kq = await apiGiaoNhan.ganMa(id, [{ he: "suachua", ma_goc: t.id, mo_ta: `${t.ten_ktv ?? t.nguoi_tao} · ${t.so_don} đơn / ${t.so_lk} LK` }]);
      toast(kq.lien_ket[0]?.trang_thai_day === "da_day" ? `Đã gắn ${t.id} và báo app Bảo hành` : kq.lien_ket[0]?.loi_cuoi ?? "Đã gắn mã");
      setGanMa(null); lamMoi();
    } catch (e) { toast((e as Error).message); }
  }
  async function xacNhan() {
    if (!xn) return;
    try { await apiGiaoNhan.xacNhan(id, { ket_qua: xn, ma_xac_nhan: maXn.trim() || undefined, ghi_chu: ghiChu.trim() || undefined }); toast("Đã ghi"); setXn(null); lamMoi(); }
    catch (e) { toast((e as Error).message); }
  }

  const anhCu: string[] = (() => { try { return p.anh_appsheet ? JSON.parse(p.anh_appsheet) : []; } catch { return []; } })();

  return (
    <div className="gd-p">
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge b-${ttC === "ok" ? "ok" : ttC === "red" ? "err" : "warn"}`}>{ttL}</span><div className="sp" />
          <button className="lnk" onClick={() => setMoRong((v) => !v)}>{moRong ? "▴ Thu gọn" : "▾ Xem chi tiết"}</button></div>
        <LuongMoc ds={moc} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 14, marginBottom: 14 }}>
        <TheHop tieuDe="Thông tin phiếu" dong={[
          ["Mã phiếu", <MaCopy ma={p.appsheet_id ?? p.order_code} />, "big"],
          ["Phương án", p.phuong_an ? PHUONG_AN_NHAN[p.phuong_an] : "—"],
          ["Người gửi", `${p.sender_name ?? "—"}${p.loai_doi_tuong ? ` (${DOI_TUONG_NHAN[p.loai_doi_tuong]})` : ""}`],
          ["Hàng", `${HANG_NHAN[p.goods_type ?? ""] ?? "—"} · ${TINH_TRANG_NHAN[p.item_condition ?? ""] ?? "—"} · ${p.brand_name ?? "—"}`],
          ["Số thùng", String(p.so_thung ?? "—")],
          ["Vận chuyển", [p.carrier_name, p.tracking_code, p.shipping_cost ? `${Number(p.shipping_cost).toLocaleString("vi-VN")}đ` : null].filter(Boolean).join(" · ") || "—"],
          ["Kho nhận", `${p.nguoi_nhan ?? p.nguoi_nhan_email ?? "—"} · ${gioVN(p.created_at)}`],
          ...(p.ly_do_tieu_huy ? [["Lý do tiêu huỷ", p.ly_do_tieu_huy, "red"] as [string, string, string]] : []),
          ...(p.note ? [["Ghi chú", p.note] as [string, string]] : []),
          ...(p.theo_doi_xac ? [["Theo dõi xác", "Có"] as [string, string]] : []),
        ]} />
        <TheHop tieuDe="Bên nhận" dong={[
          ...lks.map((l): [ReactNode, string, string?] => [<MaCopy ma={l.ma_goc} dam={false} />, `${HE_NHAN[l.he]} · ${DAY_NHAN[l.trang_thai_day][0]}${l.loi_cuoi && l.trang_thai_day !== "da_day" ? ` — ${l.loi_cuoi}` : ""}`,
            l.trang_thai_day === "loi_nghiep_vu" || l.trang_thai_day === "cho_day" ? "red" : l.trang_thai_day === "da_day" ? "grn" : undefined]),
          ...(p.thieu_ma_thung ? [["Mã thùng", "Chưa gắn — cần gắn mã thùng BH- của KTV", "cam"] as [string, string, string]] : []),
          ...tickets.map((t): [string, string, string?] => [t.department_name,
            t.response_status === "pending" ? "Chờ xác nhận" : `${t.response_status === "acknowledged" ? "Đã xác nhận" : t.response_status === "rejected" ? "Từ chối" : t.response_status} · ${t.responded_by ?? ""}${t.ma_xac_nhan ? ` · ${t.ma_xac_nhan}` : ""}${t.response_note ? ` — ${t.response_note}` : ""}`,
            t.response_status === "pending" ? "cam" : t.response_status === "rejected" ? "red" : "grn"]),
          ...(!lks.length && !tickets.length && !p.thieu_ma_thung ? [["—", "Không cần bên nhận xác nhận"] as [string, string]] : []),
        ]} />
      </div>

      {moRong && <>
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Nhật ký</h3></div>
          {events.map((e) => { let d: Record<string, unknown> = {}; try { d = e.data ? JSON.parse(e.data) : {}; } catch { d = {}; } return (
            <div key={e.id} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
              <span className="muted tnum" style={{ minWidth: 120 }}>{gioVN(e.created_at)}</span>
              <span style={{ flex: 1 }}><b>{SU_KIEN[e.event_type] ?? e.event_type}</b> {d.ma_goc ? `${d.ma_goc} → ${String(d.ket_qua ?? "")}` : ""}{d.loi ? ` — ${d.loi}` : ""}{d.note ? ` — ${d.note}` : ""}{d.ghi_chu ? ` — ${d.ghi_chu}` : ""}</span>
              <span className="muted">{e.actor_name ?? tenGon(e.actor_label)}</span>
            </div>); })}
        </div>
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Ảnh</h3><span className="badge">{attachments.length + anhCu.length}</span></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {attachments.map((a) => <a key={a.id} className="btn sm" href={a.drive_view_url ?? "#"} target="_blank" rel="noopener noreferrer">{a.file_name ?? "Ảnh"}</a>)}
            {anhCu.map((a) => <span key={a} className="badge" title={a}>AppSheet: {a.split("/").pop()}</span>)}
            {!attachments.length && !anhCu.length && <span className="muted">Chưa có ảnh.</span>}
          </div>
        </div>
      </>}

      <ThanhViec buoc={ttL} vaiTro={toiXn ? (p.phuong_an === "scvp" ? "SCVP" : "Kế toán") : "Kho"} moTa={p.phuong_an ? PHUONG_AN_NHAN[p.phuong_an] : ""} chinh={chinh} phu={phu} />

      {boSung && (
        <TamTruot tieuDe={`${boSung.ma_goc} — ${boSung.trang_thai_day === "loi_nghiep_vu" ? "bổ sung & đẩy lại" : "đẩy lại"}`} onClose={() => setBoSung(null)} nutOk="Đẩy lại" onOk={dayLai}>
          {boSung.loi_cuoi && <div className="note" style={{ marginBottom: 10 }}>{boSung.loi_cuoi}</div>}
          {boSung.he === "suachua" ? <><span className="fl">Lý do chậm (nếu hệ gốc yêu cầu)</span><input className="inp" value={lyDo} onChange={(e) => setLyDo(e.target.value)} /></> : <>
            <span className="fl">SL thực nhận</span><input className="inp" type="number" min={1} value={sl} onChange={(e) => setSl(e.target.value)} style={{ marginBottom: 10 }} />
            <span className="fl">Lý do chậm (nếu quá hạn)</span>
            <select className="inp" value={lyDo} onChange={(e) => setLyDo(e.target.value)}><option value="">— Không —</option>
              {(lyDoLk.data?.ly_do ?? []).map((x) => <option key={x.id} value={x.id}>{x.ten_ly_do}</option>)}</select></>}
        </TamTruot>
      )}
      {ganMa && (
        <TamTruot tieuDe="Gắn mã thùng BH-" onClose={() => setGanMa(null)}>
          {!p.sender_ma && <div className="note">Phiếu chưa có mã KTV — liên hệ KTV tạo thùng trên app Bảo hành rồi quay lại.</div>}
          {p.sender_ma && !ganMa.length && <div className="muted">KTV {p.sender_name} chưa có thùng nào đang gửi về Kho trên app Bảo hành.</div>}
          {ganMa.map((t) => (
            <div key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
              <span style={{ flex: 1 }}><b>{t.id}</b><div className="muted" style={{ fontSize: 12.5 }}>{t.so_don} đơn / {t.so_lk} LK · gửi {t.ngay_gui?.slice(0, 16)}</div></span>
              <button className="btn sm pri" onClick={() => ganThung(t)}>Gắn</button>
            </div>
          ))}
        </TamTruot>
      )}
      {xn && (
        <TamTruot tieuDe={xn === "xac_nhan" ? "Xác nhận đã nhận" : "Từ chối"} onClose={() => setXn(null)} nutOk={xn === "xac_nhan" ? "Xác nhận" : "Từ chối"} okCls={xn === "xac_nhan" ? "pri" : "warn"} onOk={xacNhan}>
          {xn === "xac_nhan" && p.phuong_an === "ke_toan_nhap_kho" && <><span className="fl">Mã phiếu nhập kho / mã PO <span className="req">*</span></span>
            <input className="inp" value={maXn} placeholder="PNK… / 3TDO-…" onChange={(e) => setMaXn(e.target.value)} style={{ marginBottom: 10 }} /></>}
          <span className="fl">{xn === "tu_choi" ? <>Lý do <span className="req">*</span></> : "Ghi chú"}</span>
          <input className="inp" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} />
        </TamTruot>
      )}
    </div>
  );
}
