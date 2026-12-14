import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiThieuHang, CHO_HANG, coEoVe, LOAI_THIEU, moTaEoVe, nhanTT, type LogThieu } from "../../api/thieuHang";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { LuongMoc, TheHop, type MocLuong } from "../../gd/Khoi";
import { ThanhViec, type ViecPhu } from "../../components/ThanhViec";
import { MaCopy, NutCopy } from "../../components/MaCopy";
import { MIEN } from "../../api/guiDi";

/** 1 thao tác bước Kho: gửi trạng thái nào, cần ô nào. */
type ThaoTac = { tt: string; l: string; giaiThich: string; ghiChu?: "bat_buoc" | "tuy_chon"; ngay?: "bat_buoc" | "tuy_chon"; maTd?: boolean; nguyHiem?: boolean };
const TAC: Record<string, ThaoTac> = {
  tiep_nhan: { tt: "Kho da tiep nhan", l: "Tiếp nhận", giaiThich: "Kho nhận xử lý ticket — ghi giải trình lý do thiếu hàng và ngày dự kiến có hàng (nếu biết).", ghiChu: "bat_buoc", ngay: "tuy_chon" },
  da_co_hang: { tt: "Da co hang", l: "Đã có hàng", giaiThich: "Kho đã có sẵn hàng: tiếp nhận + xác nhận hàng đã về trong 1 lần — đơn gốc tự duyệt, vào phiếu xuất.", ghiChu: "tuy_chon", maTd: true },
  hang_ve: { tt: "Kho xac nhan hang da ve", l: "Hàng đã về", giaiThich: "Hàng đã về kho — đơn gốc tự duyệt, vào phiếu xuất (đơn đang chờ hàng).", ghiChu: "tuy_chon", maTd: true },
  cap_nhat: { tt: "Kho da cap nhat", l: "Cập nhật ngày dự kiến", giaiThich: "Cập nhật ngày dự kiến có hàng / ghi chú (cần ít nhất 1 thông tin mới).", ghiChu: "tuy_chon", ngay: "tuy_chon" },
  mua_hang: { tt: "Cho mua hang", l: "Chuyển Mua hàng", giaiThich: "Chưa có kế hoạch hàng về — chuyển bộ phận Mua hàng đặt hàng.", ghiChu: "tuy_chon" },
  tu_choi_tlk: { tt: "Kho tu choi sai TT", l: "Từ chối (sai thông tin)", giaiThich: "Ticket sai thông tin — đơn gốc đang chờ hàng sẽ TỰ HUỶ, tiền đã trả về quỹ KTV.", ghiChu: "bat_buoc", nguyHiem: true },
  tu_choi_thb: { tt: "Kho tu choi", l: "Từ chối", giaiThich: "Kho từ chối báo thiếu hàng bảo hành — app Bảo hành được báo lại.", ghiChu: "bat_buoc", nguyHiem: true },
};

/** Bước Kho được làm theo loại + trạng thái (khớp luật app Đặt LK: applyThieuLkLog / thbChuyenHopLe). Phần tử đầu = nút chính. */
function buocKho(loai: string, tt: string): (keyof typeof TAC)[] {
  if (loai === "TLK") {
    if (tt === "Cho kho xu ly") return ["tiep_nhan", "da_co_hang", "mua_hang", "tu_choi_tlk"];
    if (tt === "Kho da tiep nhan" || tt === "Kho da cap nhat") return ["hang_ve", "cap_nhat", "mua_hang", "tu_choi_tlk"];
    if (tt === "Mua hang da dat") return ["hang_ve", "cap_nhat"];
    return [];
  }
  if (tt === "Cho kho xu ly") return ["tiep_nhan", "hang_ve", "mua_hang", "tu_choi_thb"];
  if (tt === "Kho da tiep nhan") return ["hang_ve", "mua_hang", "tu_choi_thb"];
  if (tt === "Cho mua hang" || tt === "Mua hang da dat") return ["hang_ve"];
  return [];
}

const TU_CHOI = ["Kho tu choi sai TT", "Kho tu choi", "Mua hang tu choi", "Da huy bo", "Khong con ben he goc"];
const VE = ["Kho xac nhan hang da ve", "Da ket thuc"];

/**
 * CHI TIẾT THIẾU HÀNG (Đợt 3, 14/12/2026 — K6): luồng ngang Báo thiếu → Kho tiếp nhận → Chờ hàng / Mua hàng → Hàng về / kết luận (→ TN kết thúc với TLK)
 * + "▾ Xem chi tiết" (nhật ký app Đặt LK). Thao tác ở thanh việc đáy, gọi app Đặt LK bằng tài khoản Kho đang đăng nhập; app LK OK mới cập nhật khovan.
 */
export default function ChiTiet() {
  const { loai = "TLK", ma = "" } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["thieu-hang", loai, ma], queryFn: () => apiThieuHang.chiTiet(loai, ma) });
  const [moRong, setMoRong] = useState(false);
  const [form, setForm] = useState<keyof typeof TAC | null>(null);
  const [ghiChu, setGhiChu] = useState("");
  const [ngay, setNgay] = useState("");
  const [maTd, setMaTd] = useState("");
  const [dangLam, setDangLam] = useState(false);

  const p = q.data?.phieu;
  useThanhTren({ tieuDe: p?.ma ?? ma, phu: LOAI_THIEU[loai.toUpperCase()] ?? "Thiếu hàng", back: () => nav(-1), dangO: "/thieu-hang", truoc: p ? <NutCopy ma={p.ma} /> : undefined }, [p?.ma]);
  if (q.isLoading) return <div className="gd-p"><div className="empty">Đang tải từ app Đặt LK…</div></div>;
  if (!q.data || !p) return <div className="gd-p"><div className="empty">{q.isError ? (q.error as Error).message : "Không tìm thấy phiếu."}</div></div>;

  const log: LogThieu[] = q.data.log;
  const tt = p.trang_thai;
  const [ttL, ttC] = nhanTT(tt);
  const tlk = p.loai === "TLK";
  const lanDau = (...ds: string[]) => [...log].reverse().find((l) => ds.includes(l.trang_thai));
  const ngan = (s?: string) => (s ? s.slice(5, 16).replace("-", "/") : undefined);
  const daTiepNhan = tt !== "Cho kho xu ly";
  const tuChoi = TU_CHOI.includes(tt);
  const ve = VE.includes(tt);
  const evTn = lanDau("Kho da tiep nhan", "Cho mua hang", "Kho xac nhan hang da ve", "Kho tu choi sai TT", "Kho tu choi");
  const evMh = lanDau("Cho mua hang", "Mua hang da dat");
  const evKl = lanDau("Kho xac nhan hang da ve", "Kho tu choi sai TT", "Kho tu choi", "Mua hang tu choi", "Da huy bo");
  const evKt = lanDau("Da ket thuc");
  const moc: MocLuong[] = [
    { k: "1", l: "Báo thiếu", tt: "done", ngay: ngan(p.ngay_tao_goc ?? undefined), tip: `${p.ktv_ten ?? p.ktv_email ?? ""} · ${p.ngay_tao_goc ?? ""}` },
    { k: "2", l: tuChoi && !evTn ? "Kho tiếp nhận (bỏ qua)" : "Kho tiếp nhận", tt: daTiepNhan ? "done" : "cur", ngay: ngan(evTn?.ngay_xu_ly),
      tip: evTn ? `${evTn.nguoi_ten ?? evTn.nguoi_xu_ly ?? ""} · ${evTn.ngay_xu_ly}${evTn.ghi_chu ? ` — ${evTn.ghi_chu}` : ""}` : "Đang chờ Kho tiếp nhận / xử lý" },
    { k: "3", l: evMh ? "Chờ hàng · Mua hàng" : "Chờ hàng", tt: CHO_HANG.includes(tt) ? "cur" : ve || tuChoi ? "done" : "", ngay: ngan(evMh?.ngay_xu_ly),
      tip: p.ngay_du_kien ? `Dự kiến có hàng ${p.ngay_du_kien}${p.ma_eo ? ` · EO ${p.ma_eo}` : ""}` : "Chưa có ngày dự kiến" },
    { k: "4", l: tuChoi ? ttL : "Hàng đã về", tt: ve || tuChoi ? "done" : "", ngay: ngan(evKl?.ngay_xu_ly), loi: tuChoi ? 1 : 0,
      tip: evKl ? `${nhanTT(evKl.trang_thai)[0]} · ${evKl.nguoi_ten ?? evKl.nguoi_xu_ly ?? ""} · ${evKl.ngay_xu_ly}${evKl.ghi_chu ? ` — ${evKl.ghi_chu}` : ""}` : "Kho xác nhận hàng đã về (hoặc từ chối)" },
    ...(tlk ? [{ k: "5", l: "Kết thúc", tt: tt === "Da ket thuc" ? "done" : tt === "Kho xac nhan hang da ve" ? "cur" : "", ngay: ngan(evKt?.ngay_xu_ly),
      tip: "Đơn gốc tự duyệt / tự huỷ, ticket đóng (TN kết thúc nếu đơn gốc cần duyệt tay)" } as MocLuong] : []),
  ];

  const quyen = hasPermission(user, "thieu_hang:xu_ly");
  const buoc = quyen && p.dang_mo ? buocKho(p.loai, tt) : [];
  const mo = (k: keyof typeof TAC) => { setGhiChu(""); setNgay(""); setMaTd(""); setForm(k); };
  const phu: ViecPhu[] = buoc.slice(1).map((k) => ({ label: TAC[k].l, onClick: () => mo(k), nguyHiem: TAC[k].nguyHiem }));
  if (p.work_url) phu.push({ label: "Mở trên app Đặt LK ↗", onClick: () => window.open(p.work_url!, "_blank", "noopener,noreferrer") });
  phu.push({ label: moRong ? "▴ Thu gọn" : "▾ Xem chi tiết", onClick: () => setMoRong((v) => !v) });

  async function lam() {
    if (!form || dangLam) return;
    const t = TAC[form];
    if (t.ghiChu === "bat_buoc" && !ghiChu.trim()) { toast(form === "tiep_nhan" ? "Nhập giải trình lý do thiếu hàng" : "Nhập lý do"); return; }
    if (form === "cap_nhat" && !ghiChu.trim() && !ngay) { toast("Nhập ngày dự kiến mới hoặc ghi chú"); return; }
    setDangLam(true);
    try {
      await apiThieuHang.thaoTac(p!.loai, p!.ma, { trang_thai: t.tt, ghi_chu: ghiChu.trim() || undefined, ngay_du_kien: ngay || undefined, ma_lk_tuong_duong: maTd.trim() || undefined });
      toast(`Đã ${t.l.toLowerCase()} — app Đặt LK đã ghi nhận`);
      setForm(null);
      ["thieu-hang", "thieu-hang-ds", "thieu-hang-dem"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast((e as Error).message); } finally { setDangLam(false); }
  }

  const f = form ? TAC[form] : null;
  return (
    <div className="gd-p">
      {q.data.nguon === "ban_sao" && <div className="note" style={{ marginBottom: 10 }}>⚠ Không lấy được bản mới nhất từ app Đặt LK ({q.data.loi}) — đang hiện bản sao trên khovan, chưa thao tác được.</div>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge ${ttC === "ok" ? "b-ok" : ttC === "cam" ? "b-warn" : ttC === "red" ? "b-err" : ""}`}>{ttL}</span>
          {coEoVe(p) && p.dang_mo ? <span className="badge b-ok" title={moTaEoVe(p.eo_ve_du)}>EO báo đã về</span> : null}
          <div className="sp" /><button className="lnk" onClick={() => setMoRong((v) => !v)}>{moRong ? "▴ Thu gọn" : "▾ Xem chi tiết"}</button></div>
        <LuongMoc ds={moc} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 14, marginBottom: 14 }}>
        <TheHop tieuDe="Thông tin phiếu" dong={[
          ["Mã phiếu", <MaCopy ma={p.ma} />, "big"],
          ["Loại", LOAI_THIEU[p.loai] ?? p.loai],
          ["Linh kiện", <><MaCopy ma={p.ma_lk} dam={false} /> {p.ten_lk ?? ""}</>],
          ["Số lượng", String(p.so_luong ?? "—")],
          ["KTV", p.ktv_ten ? `${p.ktv_ten}${p.ktv_email ? ` (${p.ktv_email})` : ""}` : p.ktv_email ?? "—"],
          ["Khu vực", p.mien ? MIEN[p.mien] ?? p.mien : p.khu_vuc_ma ?? "Chưa rõ"],
          ...(p.ma_su_co ? [[tlk ? "Mã sự cố" : "Case", p.ma_su_co] as [string, string]] : []),
          ...(p.ma_don_goc ? [[tlk ? "Đơn gốc" : "Nguồn", <MaCopy ma={p.ma_don_goc} dam={false} />] as [string, ReactNode]] : []),
          ["Ngày báo", p.ngay_tao_goc ?? "—"],
          ...(p.ly_do ? [["Lý do", p.ly_do] as [string, string]] : []),
        ]} />
        <TheHop tieuDe="Kho / Mua hàng" dong={[
          ["Trạng thái", ttL, ttC === "red" ? "red" : ttC === "ok" ? "grn" : "cam"],
          ["Dự kiến có hàng", p.ngay_du_kien ?? "—"],
          ...(p.ma_eo ? [["Mã EO", p.ma_eo] as [string, string]] : []),
          ...(coEoVe(p) ? [["EO báo đã về", moTaEoVe(p.eo_ve_du), "grn"] as [string, string, string]] : []),
          ["Người xử lý gần nhất", p.nguoi_xu_ly ?? "—"],
          ...(p.ghi_chu ? [["Ghi chú gần nhất", p.ghi_chu] as [string, string]] : []),
          ["Cập nhật bên app Đặt LK", p.cap_nhat_goc ?? "—"],
        ]} />
      </div>

      {moRong && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Nhật ký (app Đặt LK)</h3><span className="badge">{log.length}</span></div>
          {log.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
              <span className="muted tnum" style={{ minWidth: 120 }}>{l.ngay_xu_ly}</span>
              <span style={{ flex: 1 }}><b>{nhanTT(l.trang_thai)[0]}</b>{l.ghi_chu ? ` — ${l.ghi_chu}` : ""}</span>
              <span className="muted">{l.nguoi_ten ?? l.nguoi_xu_ly ?? ""}</span>
            </div>
          ))}
          {!log.length && <span className="muted">Chưa có nhật ký.</span>}
        </div>
      )}

      <ThanhViec buoc={ttL} vaiTro="Kho"
        moTa={!p.dang_mo ? "Phiếu đã đóng" : !quyen ? "Chỉ Kho thao tác được" : buoc.length ? `${p.ma_lk ?? ""} × ${p.so_luong ?? ""} · ${p.ktv_ten ?? p.ktv_email ?? ""}` : "Đang chờ Mua hàng / bộ phận khác"}
        chinh={buoc.length && q.data.nguon === "he_goc" ? { label: TAC[buoc[0]].l, onClick: () => mo(buoc[0]) } : null}
        phu={q.data.nguon === "he_goc" ? phu : phu.filter((x) => !buoc.some((k) => TAC[k].l === x.label))} />

      {f && (
        <TamTruot tieuDe={`${f.l} — ${p.ma}`} onClose={() => setForm(null)} nutOk={dangLam ? "Đang gửi…" : f.l} okCls={f.nguyHiem ? "warn" : "pri"} onOk={lam}>
          <div className={`note${f.nguyHiem ? "" : " blue"}`} style={{ marginBottom: 10 }}>{f.giaiThich}</div>
          {f.ngay && <><span className="fl">Ngày dự kiến có hàng{f.ngay === "bat_buoc" ? <span className="req"> *</span> : ""}</span>
            <input className="inp" type="date" value={ngay} onChange={(e) => setNgay(e.target.value)} style={{ marginBottom: 10 }} /></>}
          {f.maTd && tlk && <><span className="fl">Đổi sang mã LK tương đương (không bắt buộc)</span>
            <input className="inp" value={maTd} placeholder="Mã cùng nhóm thay thế, còn đủ tồn" onChange={(e) => setMaTd(e.target.value)} style={{ marginBottom: 10 }} /></>}
          {f.ghiChu && <><span className="fl">{form === "tiep_nhan" ? "Giải trình lý do thiếu hàng" : f.nguyHiem ? "Lý do" : "Ghi chú"}{f.ghiChu === "bat_buoc" ? <span className="req"> *</span> : ""}</span>
            <textarea className="inp" rows={3} value={ghiChu} autoFocus onChange={(e) => setGhiChu(e.target.value)} /></>}
          <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>khovan gửi sang app Đặt LK bằng tài khoản <b>{user?.email}</b> — app Đặt LK nhận mới ghi bên khovan.</div>
        </TamTruot>
      )}
    </div>
  );
}
