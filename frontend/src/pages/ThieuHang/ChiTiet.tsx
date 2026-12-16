import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiThieuHang, CHO_HANG, coEoVe, LOAI_THIEU, moTaEoVe, nhanTT, type ChiTietNth, type LogThieu, type PhieuThieu } from "../../api/thieuHang";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { LuongMoc, TheHop, type MocLuong } from "../../gd/Khoi";
import { ThanhViec, type ViecPhu } from "../../components/ThanhViec";
import { MaCopy, NutCopy } from "../../components/MaCopy";
import { MIEN } from "../../api/guiDi";
import { DaiGiaiTrinh } from "../../components/GiaiTrinh";
import { useTrongTam, TabChiTiet, DanhSachTruong, KhoiAnhNut, type NutTron } from "../../gd/TamChiTiet";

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
export default function ChiTiet({ khoa }: { khoa?: string } = {}) {
  const prm = useParams();
  // 16/12/2026: trong tấm xem nhanh nhận khoá "LOAI/MA"
  const [loai = "TLK", ma = ""] = khoa ? khoa.split("/") : [prm.loai, prm.ma];
  const trongTam = !!useTrongTam();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["thieu-hang", loai, ma], queryFn: () => apiThieuHang.chiTiet(loai, ma) });
  const [tab, setTab] = useState<"ttin" | "phu" | "nhat_ky">("ttin"); // 16/12/2026: chi tiết chia tab
  const [form, setForm] = useState<keyof typeof TAC | null>(null);
  const [ghiChu, setGhiChu] = useState("");
  const [ngay, setNgay] = useState("");
  const [maTd, setMaTd] = useState("");
  const [dangLam, setDangLam] = useState(false);

  const p = q.data?.phieu;
  useThanhTren({ tieuDe: p?.ma ?? ma, phu: LOAI_THIEU[loai.toUpperCase()] ?? "Thiếu hàng", back: trongTam ? undefined : () => nav(-1), dangO: "/thieu-hang", truoc: p ? <NutCopy ma={p.ma} /> : undefined }, [p?.ma]);
  if (q.isLoading) return <div className="gd-p"><div className="empty">Đang tải từ app Đặt LK…</div></div>;
  if (!q.data || !p) return <div className="gd-p"><div className="empty">{q.isError ? (q.error as Error).message : "Không tìm thấy phiếu."}</div></div>;

  if (p.loai === "NTH") return <ChiTietNthView p={p} log={q.data.log} nth={q.data.nth ?? null} banSao={q.data.nguon === "ban_sao" ? q.data.loi ?? "lỗi" : null} />;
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
    { k: "2", l: tuChoi && !evTn ? "Kho tiếp nhận (bỏ qua)" : "Kho tiếp nhận", tt: daTiepNhan ? "done" : "cur", tre: !daTiepNhan && !!p.qua_han, ngay: ngan(evTn?.ngay_xu_ly),
      tip: evTn ? `${evTn.nguoi_ten ?? evTn.nguoi_xu_ly ?? ""} · ${evTn.ngay_xu_ly}${evTn.ghi_chu ? ` — ${evTn.ghi_chu}` : ""}` : "Đang chờ Kho tiếp nhận / xử lý" },
    { k: "3", l: evMh ? "Chờ hàng · Mua hàng" : "Chờ hàng", tt: CHO_HANG.includes(tt) ? "cur" : ve || tuChoi ? "done" : "", tre: CHO_HANG.includes(tt) && !!p.qua_han, ngay: ngan(evMh?.ngay_xu_ly),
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
      <DaiGiaiTrinh ma={ma} />
      {q.data.nguon === "ban_sao" && <div className="note" style={{ marginBottom: 10 }}>⚠ Không lấy được bản mới nhất từ app Đặt LK ({q.data.loi}) — đang hiện bản sao trên khovan, chưa thao tác được.</div>}
      <div className="card luong-gon" style={{ marginBottom: 12 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge ${ttC === "ok" ? "b-ok" : ttC === "cam" ? "b-warn" : ttC === "red" ? "b-err" : ""}`}>{ttL}</span>
          {coEoVe(p) && p.dang_mo ? <span className="badge b-ok" title={moTaEoVe(p.eo_ve_du)}>EO báo đã về</span> : null}
          </div>
        <LuongMoc ds={moc} />
      </div>

      <TabChiTiet tab={tab} onTab={(k) => setTab(k as typeof tab)} ds={[
        { k: "ttin", l: "Thông tin" },
        { k: "phu", l: "Kho / Mua hàng" },
        { k: "nhat_ky", l: "Nhật ký", c: log.length },
      ]} />
      {tab === "ttin" && (
        <div className="ct-ttin">
          <KhoiAnhNut anh={<span>{p.ma_lk ?? ""} · {p.ten_lk ?? ""}</span>}
            nut={[
              ...(buoc.length && q.data.nguon === "he_goc" ? buoc.map((k): NutTron => ({ icon: /từ chối/i.test(TAC[k].l) ? "✕" : /về|có hàng/i.test(TAC[k].l) ? "✓" : /mua/i.test(TAC[k].l) ? "🛒" : /ngày/i.test(TAC[k].l) ? "📅" : "➤", l: TAC[k].l, onClick: () => mo(k), nguyHiem: TAC[k].nguyHiem })) : []),
              ...(p.work_url ? [{ icon: "↗", l: "Mở trên app Đặt LK", onClick: () => window.open(p.work_url!, "_blank", "noopener,noreferrer") }] : []),
            ]} />
          <DanhSachTruong dong={[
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
        </div>
      )}
      {tab === "phu" && (
        <TheHop tieuDe="Kho / Mua hàng" dong={[
          ["Trạng thái", ttL, ttC === "red" ? "red" : ttC === "ok" ? "grn" : "cam"],
          ["Dự kiến có hàng", p.ngay_du_kien ?? "—"],
          ...(p.ma_eo ? [["Mã EO", p.ma_eo] as [string, string]] : []),
          ...(coEoVe(p) ? [["EO báo đã về", moTaEoVe(p.eo_ve_du), "grn"] as [string, string, string]] : []),
          ["Người xử lý gần nhất", p.nguoi_xu_ly ?? "—"],
          ...(p.ghi_chu ? [["Ghi chú gần nhất", p.ghi_chu] as [string, string]] : []),
          ["Cập nhật bên app Đặt LK", p.cap_nhat_goc ?? "—"],
        ]} />
      )}
      {tab === "nhat_ky" && (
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

/**
 * CHI TIẾT "KTV BÁO NHẬN THIẾU" (NTH, 15/12/2026): luồng KTV báo → Kho kiểm tra → Kế toán cân đối → Xong + "▾ Xem chi tiết" (nhật ký).
 * Kho: Xác nhận thiếu (SL thực nhận từng dòng — mặc định = SL KTV báo — + phương án Gửi bù / Hoàn tiền) hoặc Từ chối (ghi chú bắt buộc).
 * Gửi sang app Đặt LK (cùng hàm Kho bấm trên app đó). Bước Kho KHÔNG đụng tiền — hoàn tiền / tạo đơn gửi bù là việc Kế toán trên app Đặt LK.
 */
function ChiTietNthView({ p, log, nth, banSao }: { p: PhieuThieu; log: LogThieu[]; nth: ChiTietNth | null; banSao: string | null }) {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"ttin" | "phu" | "nhat_ky">("ttin"); // 16/12/2026: chi tiết chia tab
  const [form, setForm] = useState<null | "xac_nhan" | "tu_choi">(null);
  const [ghiChu, setGhiChu] = useState("");
  const [pa, setPa] = useState<"" | "gui_bu" | "hoan_tien">("");
  const [sl, setSl] = useState<Record<string, string>>({});
  const [dangLam, setDangLam] = useState(false);
  const tt = p.trang_thai;
  const [ttL, ttC] = nhanTT(tt);
  const dong = nth?.dong ?? [];
  const lan = (...ds: string[]) => [...log].reverse().find((l) => ds.includes(l.trang_thai));
  const ngan = (s?: string | null) => (s ? s.slice(5, 16).replace("-", "/") : undefined);
  const tuChoi = tt === "Kho tu choi" || tt === "Da huy";
  const xong = ["Da hoan tien", "Da gui bu", "Da can doi"].includes(tt);
  const evKho = lan("Kho tu choi", "Cho ke toan");
  const evKt = lan("Da hoan tien", "Da gui bu", "Da can doi");
  const moc: MocLuong[] = [
    { k: "1", l: "KTV báo", tt: "done", ngay: ngan(p.ngay_tao_goc), tip: `${p.ktv_ten ?? p.ktv_email ?? ""} · ${p.ly_do ?? ""}` },
    { k: "2", l: tuChoi ? ttL : "Kho kiểm tra", tt: tt === "Cho kho kiem tra" ? "cur" : "done", loi: tuChoi ? 1 : 0, ngay: ngan(evKho?.ngay_xu_ly),
      tip: evKho ? `${evKho.nguoi_ten ?? evKho.nguoi_xu_ly ?? ""} · ${evKho.ghi_chu ?? ""}` : "Kho kiểm tra hàng đã giao / ảnh KTV gửi" },
    { k: "3", l: "Kế toán cân đối", tt: tt === "Cho ke toan" ? "cur" : xong ? "done" : "", ngay: ngan(evKt?.ngay_xu_ly), tip: "Kế toán cân đối phiếu trên MISA theo SL thực nhận (app Đặt LK)" },
    { k: "4", l: xong ? ttL : "Xong", tt: xong ? "done" : "", tip: "Hoàn tiền về quỹ KTV / tạo đơn gửi bù — trên app Đặt LK" },
  ];
  const quyen = hasPermission(user, "thieu_hang:xu_ly") && !banSao && tt === "Cho kho kiem tra";
  const phu: ViecPhu[] = [];
  if (quyen) phu.push({ label: "Từ chối (không thiếu)", onClick: () => { setGhiChu(""); setForm("tu_choi"); }, nguyHiem: true });
  if (p.work_url) phu.push({ label: "Mở phiếu trên app Đặt LK ↗", onClick: () => window.open(p.work_url!, "_blank", "noopener,noreferrer") });
  const moXacNhan = () => { setGhiChu(""); setPa(""); setSl(Object.fromEntries(dong.map((d) => [d.dat_don_hang_id, String(d.so_luong_ktv_bao)]))); setForm("xac_nhan"); };

  async function gui() {
    if (dangLam) return;
    let body: Parameters<typeof apiThieuHang.thaoTac>[2];
    if (form === "tu_choi") {
      if (!ghiChu.trim()) { toast("Nhập ghi chú kết quả kiểm tra"); return; }
      body = { hanh_dong: "tu_choi", ghi_chu: ghiChu.trim() };
    } else {
      if (!pa) { toast("Chọn phương án: gửi bù hoặc hoàn tiền"); return; }
      const ds = dong.map((d) => ({ dat_don_hang_id: d.dat_don_hang_id, so_luong_nhan: Number(sl[d.dat_don_hang_id]) }));
      const sai = ds.find((x, i) => !Number.isInteger(x.so_luong_nhan) || x.so_luong_nhan < 0 || x.so_luong_nhan > dong[i].so_luong_xuat);
      if (sai) { toast(`SL thực nhận dòng ${sai.dat_don_hang_id} phải từ 0 đến SL đã xuất`); return; }
      if (ds.every((x, i) => x.so_luong_nhan >= dong[i].so_luong_xuat)) { toast("Mọi dòng đều nhận đủ — dùng Từ chối nếu KTV báo sai"); return; }
      body = { hanh_dong: "dong_y", phuong_an: pa, dong: ds, ghi_chu: ghiChu.trim() || undefined };
    }
    setDangLam(true);
    try {
      await apiThieuHang.thaoTac("NTH", p.ma, body);
      toast(form === "tu_choi" ? "Đã từ chối — KTV xác nhận lại đã nhận hàng" : "Đã xác nhận thiếu — chuyển Kế toán cân đối");
      setForm(null);
      ["thieu-hang", "thieu-hang-ds", "thieu-hang-dem"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast((e as Error).message); } finally { setDangLam(false); }
  }

  return (
    <div className="gd-p">
      {banSao && <div className="note" style={{ marginBottom: 10 }}>⚠ Không lấy được bản mới nhất từ app Đặt LK ({banSao}) — đang hiện bản sao, chưa thao tác được.</div>}
      <div className="card luong-gon" style={{ marginBottom: 12 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge ${ttC === "ok" ? "b-ok" : ttC === "cam" ? "b-warn" : ttC === "red" ? "b-err" : ""}`}>{ttL}</span>
          </div>
        <LuongMoc ds={moc} />
      </div>
      <TabChiTiet tab={tab} onTab={(k) => setTab(k as typeof tab)} ds={[
        { k: "ttin", l: "Thông tin" },
        { k: "phu", l: "Dòng thiếu", c: dong.length },
        { k: "nhat_ky", l: "Nhật ký", c: log.length },
      ]} />
      {tab === "ttin" && (
        <div className="ct-ttin">
          <KhoiAnhNut anh={nth?.anh?.length ? <a href={nth.anh[0]} target="_blank" rel="noopener noreferrer" style={{ color: "#c7c7cc" }}>{nth.anh.length} ảnh KTV gửi — mở ↗</a> : <span>KTV không gửi ảnh</span>}
            nut={[
              ...(quyen ? [{ icon: "✓", l: "Xác nhận thiếu", onClick: moXacNhan }, { icon: "✕", l: "Từ chối", onClick: () => { setGhiChu(""); setForm("tu_choi"); }, nguyHiem: true }] : []),
              ...(p.work_url ? [{ icon: "↗", l: "Mở phiếu trên app Đặt LK", onClick: () => window.open(p.work_url!, "_blank", "noopener,noreferrer") }] : []),
            ]} />
          <DanhSachTruong dong={[
          ["Mã phiếu", <MaCopy ma={p.ma} />, "big"],
          ["Phiếu xuất", <MaCopy ma={p.ma_don_goc} dam={false} />],
          ["KTV", p.ktv_ten ? `${p.ktv_ten}${p.ktv_email ? ` (${p.ktv_email})` : ""}` : p.ktv_email ?? "—"],
          ["Khu vực", p.mien ? MIEN[p.mien] ?? p.mien : p.khu_vuc_ma ?? "Chưa rõ"],
          ["Lý do", p.ly_do ?? "—"],
          ["KTV ghi chú", p.ghi_chu ?? "—"],
          ["Ngày báo", p.ngay_tao_goc ?? "—"],
          ...(nth?.phuong_an ? [["Phương án", nth.phuong_an === "gui_bu" ? "Gửi bù hàng" : "Hoàn tiền / điều chỉnh SL"] as [string, string]] : []),
        ]} />
        </div>
      )}
      {tab === "phu" && (
        <div className="card" style={{ minWidth: 0, overflowX: "auto" }}>
          <div className="fhead"><h3>Dòng thiếu</h3><span className="badge">{dong.length}</span></div>
          <table className="tbl" style={{ width: "100%", fontSize: 13 }}>
            <thead><tr><th style={{ textAlign: "left" }}>Linh kiện</th><th>Đã xuất</th><th>KTV báo nhận</th><th>Kho xác nhận</th></tr></thead>
            <tbody>{dong.map((d) => (
              <tr key={d.dat_don_hang_id}>
                <td><b>{d.ma_lk}</b> <span className="muted">{d.ten_lk ?? ""}</span><div className="muted" style={{ fontSize: 11.5 }}>{d.dat_don_hang_id}</div></td>
                <td style={{ textAlign: "center" }}>{d.so_luong_xuat}</td>
                <td style={{ textAlign: "center", color: d.so_luong_ktv_bao < d.so_luong_xuat ? "var(--coral-600)" : undefined }}>{d.so_luong_ktv_bao}</td>
                <td style={{ textAlign: "center" }}>{d.so_luong_xac_nhan ?? "—"}</td>
              </tr>))}
              {!dong.length && <tr><td colSpan={4} className="muted">{banSao ? "Chưa lấy được dòng từ app Đặt LK" : "Không có dòng"}</td></tr>}</tbody>
          </table>
          {nth?.anh?.length ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            {nth.anh.map((u, i) => <a key={i} className="btn sm" href={u} target="_blank" rel="noopener noreferrer">Ảnh KTV {i + 1}</a>)}</div> : null}
        </div>
      )}
      {tab === "nhat_ky" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Nhật ký (app Đặt LK)</h3><span className="badge">{log.length}</span></div>
          {log.map((l, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
              <span className="muted tnum" style={{ minWidth: 120 }}>{l.ngay_xu_ly}</span>
              <span style={{ flex: 1 }}><b>{nhanTT(l.trang_thai)[0]}</b>{l.ghi_chu ? ` — ${l.ghi_chu}` : ""}</span>
              <span className="muted">{l.nguoi_ten ?? l.nguoi_xu_ly ?? ""}</span>
            </div>))}
        </div>
      )}
      <ThanhViec buoc={ttL} vaiTro="Kho" moTa={quyen ? `KTV báo ${p.ly_do?.toLowerCase() ?? "nhận thiếu"} · ${p.ma_don_goc ?? ""}` : tt === "Cho kho kiem tra" ? "Chỉ Kho thao tác được" : "Kho đã xử lý"}
        chinh={quyen ? { label: "Xác nhận thiếu", onClick: moXacNhan } : null} phu={phu} />
      {form && (
        <TamTruot tieuDe={`${form === "tu_choi" ? "Từ chối báo nhận thiếu" : "Xác nhận thiếu"} — ${p.ma}`} onClose={() => setForm(null)}
          nutOk={dangLam ? "Đang gửi…" : form === "tu_choi" ? "Từ chối" : "Xác nhận thiếu"} okCls={form === "tu_choi" ? "warn" : "pri"} onOk={gui}>
          {form === "tu_choi" ? (
            <><div className="note" style={{ marginBottom: 10 }}>Kho kiểm tra thấy KHÔNG thiếu — phiếu chờ KTV xác nhận lại đã nhận hàng (hạn tự xác nhận thêm 10 ngày).</div>
              <span className="fl">Kết quả kiểm tra <span className="req">*</span></span>
              <textarea className="inp" rows={3} value={ghiChu} autoFocus onChange={(e) => setGhiChu(e.target.value)} /></>
          ) : (
            <><div className="note blue" style={{ marginBottom: 10 }}>Chốt SL KTV thực nhận từng dòng (mặc định = SL KTV báo) và phương án. Phiếu xuất chuyển "KTV đã nhận", ticket sang Kế toán cân đối — tiền / đơn gửi bù do Kế toán xử lý trên app Đặt LK.</div>
              {dong.map((d) => (
                <div key={d.dat_don_hang_id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 96px", gap: 8, alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 13 }}><b>{d.ma_lk}</b> {d.ten_lk ?? ""}<div className="muted" style={{ fontSize: 12 }}>Đã xuất {d.so_luong_xuat} · KTV báo {d.so_luong_ktv_bao}</div></span>
                  <input className="inp" type="number" min={0} max={d.so_luong_xuat} value={sl[d.dat_don_hang_id] ?? ""} aria-label={`SL thực nhận ${d.ma_lk}`}
                    onChange={(e) => setSl({ ...sl, [d.dat_don_hang_id]: e.target.value })} />
                </div>))}
              <span className="fl">Phương án <span className="req">*</span></span>
              <div className="seg" style={{ marginBottom: 10 }}>
                <button className={pa === "gui_bu" ? "on" : ""} onClick={() => setPa("gui_bu")}>Gửi bù hàng</button>
                <button className={pa === "hoan_tien" ? "on" : ""} onClick={() => setPa("hoan_tien")}>Hoàn tiền / điều chỉnh SL</button>
              </div>
              <span className="fl">Ghi chú</span>
              <textarea className="inp" rows={2} value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} /></>
          )}
          <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>khovan gửi sang app Đặt LK bằng tài khoản <b>{user?.email}</b> — app Đặt LK nhận mới ghi bên khovan.</div>
        </TamTruot>
      )}
    </div>
  );
}

