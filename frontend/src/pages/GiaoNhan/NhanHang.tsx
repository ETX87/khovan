import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import {
  apiGiaoNhan, DVVC, PHUONG_AN_NHAN, type MaYc, type GsGiao, type DongTra, type KetQuaTra, type LienKet, type LienKetGui, type PhuongAn, type ThungBH,
} from "../../api/giaoNhan";
import { useAuth } from "../../context/AuthContext";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { ThanhViec } from "../../components/ThanhViec";
import SearchableSelect from "../../components/SearchableSelect";
import { useBarcodeScanner } from "../../lib/useBarcodeScanner";
import { NutQuetMa } from "../../components/NutQuetMa";
import { ChonAnh } from "../../components/ChonAnh";
import { LuoiAnh } from "../../components/LuoiAnh";
import { taiAnhTienDo, taoAnhTai, type AnhTai } from "../../lib/taiAnhTienDo";
import { ChonDoiTac } from "../../components/ChonDoiTac";
import { LyDoTieuHuy } from "../../components/LyDoTieuHuy";
import { ChonGsKhuVuc } from "../../components/ChonGsKhuVuc";
import { MaHeGoc } from "../../components/MaCopy";

// 17/12/2026: app Bảo hành quyết có bắt lý do chậm (bat_ly_do); bước 2 "Vận chuyển về Kho" hiện không ai giải trình → không bắt. Bản cũ chưa gửi cờ → theo qua_han.
const batLyDo = (t: ThungBH) => t.bat_ly_do ?? t.qua_han;
import { TheMaYeuCau } from "../../components/TheMaYeuCau";
import { soNguyenDuong } from "./soNguyen";

/**
 * NHẬN HÀNG — Giao nhận tại kho 1 lần thao tác (07/12/2026, KE_HOACH_GD0_GD1.md GĐ1; thay AppSheet "hàng về kho").
 * Quét / nhập mã (thùng BH-, TRA-, mã vận đơn) hoặc chọn KTV → khovan tra app Bảo hành + app Đặt LK → tick thùng → điền form → "Nhận hàng".
 * Phương án tự gợi ý theo thùng đã tick (BH- → Giao Admin BH, TRA- → Trả hàng), đổi tay được khi không tick thùng nào.
 */
type DoiTuong = "ktv" | "doi_tac" | "khach_le";
const SEG_DT: [DoiTuong, string][] = [["ktv", "KTV"], ["doi_tac", "Đối tác"], ["khach_le", "Khách lẻ"]];
const PA_TAY: PhuongAn[] = ["admin_bh", "ke_toan_nhap_kho", "scvp", "gs_khu_vuc", "tieu_huy"];

type ChonBH = { t: ThungBH; lyDoCham: string; suCo: string };
// 17/12/2026 (chủ hệ thống: "trong danh sách chọn KTV thêm lựa chọn 'Chưa xác định' => vì nhiều thùng hàng về không xác định được người gửi"):
// giá trị đặc biệt trong ô KTV. Không dùng với GS khu vực / thùng đã chọn; Giao Admin BH = phiếu "chưa có mã thùng" (gắn mã sau tự lấy KTV);
// Kế toán / SCVP bắt buộc chọn người gửi lúc xác nhận.
const CHUA_XD = "__chua_xd__";
type ChonTra = { d: DongTra; sl: string; lyDoId: string };

export default function NhanHang() {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  useThanhTren({ tieuDe: "Nhận hàng", phu: "Giao nhận tại kho" }, []);

  const senders = useQuery({ queryKey: ["senders"], queryFn: () => api.senders.list() });
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => api.brands.list() });
  const lyDoLk = useQuery({ queryKey: ["ly-do-cham-lk"], queryFn: apiGiaoNhan.lyDoChamLk, staleTime: 600_000 });

  const [ma, setMa] = useState("");
  const [dangTra, setDangTra] = useState(false);
  const [ketQua, setKetQua] = useState<KetQuaTra | null>(null);
  const [doiTuong, setDoiTuong] = useState<DoiTuong>("ktv");
  const [ktvMa, setKtvMa] = useState("");
  const [tenGui, setTenGui] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [chonBH, setChonBH] = useState<Record<string, ChonBH>>({});
  const [chonTra, setChonTra] = useState<Record<string, ChonTra>>({});
  const [paTay, setPaTay] = useState<PhuongAn>("admin_bh");
  const [thieuMa, setThieuMa] = useState(false);
  const [hang, setHang] = useState<"may" | "linh_kien">("linh_kien");
  const [tinhTrang, setTinhTrang] = useState<"cu" | "moi" | "xac">("cu");
  const [brandId, setBrandId] = useState("");
  const [soThung, setSoThung] = useState("1");
  const [dvvc, setDvvc] = useState("VT post");
  const [maVc, setMaVc] = useState("");
  const [chiPhi, setChiPhi] = useState("");
  const [maPo, setMaPo] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [theoDoiXac, setTheoDoiXac] = useState(false);
  const [lyDoHuy, setLyDoHuy] = useState("");
  const [anh, setAnh] = useState<AnhTai[]>([]); // 15/12/2026: giữ kèm ảnh xem trước + tiến độ tải từng ảnh
  const [maYc, setMaYc] = useState<MaYc[]>([]);
  const [gs, setGs] = useState<GsGiao | null>(null); // 15/12/2026: phương án "GS khu vực xác nhận"
  const [dangGui, setDangGui] = useState(false);
  const [xong, setXong] = useState<null | { id: string; order_code: string; lien_ket: LienKet[]; loiAnh: string | null }>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const ktvOpts = useMemo(() => [{ value: CHUA_XD, label: "Chưa xác định — chưa rõ ai gửi" },
    ...(senders.data?.senders ?? []).filter((s) => s.source === "ktv_sync" && s.active && s.external_ref)
      .map((s) => ({ value: s.external_ref!, label: `${s.name} (${s.external_ref})` }))], [senders.data]);
  const chuaXd = doiTuong === "ktv" && ktvMa === CHUA_XD;
  const brandOpts = useMemo(() => (brands.data?.brands ?? []).filter((b) => b.active).map((b) => ({ value: b.id, label: b.name })), [brands.data]);
  useEffect(() => { if (!brandId && brandOpts.length) setBrandId(brandOpts.find((b) => b.label.toLowerCase() === "karofi")?.value ?? brandOpts[0].value); }, [brandOpts, brandId]);

  const khuVucKtv = useMemo(() => (senders.data?.senders ?? []).find((s) => s.source === "ktv_sync" && s.external_ref === ktvMa)?.khu_vuc ?? null, [senders.data, ktvMa]);
  const coBH = Object.keys(chonBH).length > 0;
  const coTra = Object.keys(chonTra).length > 0;
  const phuongAn: PhuongAn = coBH ? "admin_bh" : coTra ? "tra_hang" : paTay;

  // Tra cứu theo mã quét / gõ
  async function traMa(giaTri?: string) {
    const q = (giaTri ?? ma).trim();
    if (q.length < 2) return;
    setDangTra(true);
    try {
      const kq = await apiGiaoNhan.traCuu(q);
      setKetQua(kq);
      if (kq.trung?.length) toast(`Mã ${q} đã được nhận ở phiếu ${kq.trung[0].order_code}`);
      // khớp đúng 1 thùng → tick sẵn + điền KTV
      const bhKhop = kq.thung.filter((t) => t.id.toUpperCase() === q.toUpperCase() || (t.ma_van_don ?? "").toUpperCase() === q.toUpperCase());
      const Q = q.toUpperCase();
      // 14/12/2026: đơn trả khớp cả theo PXK gốc / mã sự cố SC… TSC… (chủ hệ thống: "Các đơn trả thì ưu tiên lấy theo PXK và mã sự cố")
      const traKhop = kq.tra_hang.filter((d) => [d.ma_thung_tra, d.ma_xuat_kho, d.ma_yeu_cau_su_co].some((x) => (x ?? "").toUpperCase() === Q));
      if (bhKhop.length === 1) { tickBH(bhKhop[0], true); datKtv(bhKhop[0].ma_ktv, bhKhop[0].ten_ktv); if (bhKhop[0].ma_van_don) setMaVc(bhKhop[0].ma_van_don); }
      else if (traKhop.length === 1) { tickTra(traKhop[0], true); datKtv(traKhop[0].ma_ktv, traKhop[0].ten_ktv); }
      else if (!kq.thung.length && !kq.tra_hang.length) setMaVc(q);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setDangTra(false);
    }
  }
  function datKtv(maKtv: string | null, ten: string | null) {
    setDoiTuong("ktv");
    if (maKtv) setKtvMa(maKtv);
    if (ten) setTenGui(ten);
  }
  // 17/12/2026: nút "Hiện thêm các thùng đã bị huỷ do không gửi hàng gần đây" — tải lại kèm thùng app Bảo hành tự huỷ (≤ 2 tháng)
  const [kemHuy, setKemHuy] = useState(false);
  useEffect(() => { setKemHuy(false); }, [ktvMa]);
  useEffect(() => {
    if (!kemHuy || doiTuong !== "ktv" || !ktvMa || ktvMa === CHUA_XD) return;
    apiGiaoNhan.viecCuaKtv(ktvMa, true).then((kq) => setKetQua((cu) => gop(cu, kq))).catch((e) => toast((e as Error).message));
  }, [kemHuy]); // eslint-disable-line react-hooks/exhaustive-deps
  // Chọn KTV → tải mọi thùng BH đang gửi + dòng TRA chờ Kho của KTV đó (chốt Q5)
  useEffect(() => {
    if (doiTuong !== "ktv" || !ktvMa) return;
    if (ktvMa === CHUA_XD) { setTenGui("Chưa xác định"); setChonBH({}); setChonTra({}); setThieuMa(true); if (paTay === "gs_khu_vuc") setPaTay("admin_bh"); return; }
    let huy = false;
    apiGiaoNhan.viecCuaKtv(ktvMa).then((kq) => { if (!huy) setKetQua((cu) => gop(cu, kq)); }).catch((e) => toast((e as Error).message));
    const s = ktvOpts.find((o) => o.value === ktvMa);
    if (s) setTenGui(s.label.replace(/ \([^)]*\)$/, ""));
    return () => { huy = true; };
  }, [ktvMa, doiTuong]); // eslint-disable-line react-hooks/exhaustive-deps

  function tickBH(t: ThungBH, bat: boolean) {
    if (bat && ktvMa === CHUA_XD) datKtv(t.ma_ktv, t.ten_ktv); // tick thùng → KTV của thùng đã rõ
    setChonBH((cu) => { const m = { ...cu }; if (bat) m[t.id] = m[t.id] ?? { t, lyDoCham: "", suCo: "" }; else delete m[t.id]; return m; });
    if (bat) setThieuMa(false);
  }
  function tickTra(d: DongTra, bat: boolean) {
    if (bat && ktvMa === CHUA_XD) datKtv(d.ma_ktv, d.ten_ktv);
    setChonTra((cu) => { const m = { ...cu }; if (bat) m[d.ma_thung_tra] = m[d.ma_thung_tra] ?? { d, sl: String(d.so_luong_thuc_xuat ?? d.so_luong_de_xuat), lyDoId: "" }; else delete m[d.ma_thung_tra]; return m; });
  }

  // 14/12/2026: mở từ thông báo đẩy "Hàng sắp về kho" (/giao-nhan/nhan-hang?ma=BH-…) → điền sẵn mã và tra luôn.
  // 15/12/2026: chạy lại mỗi khi ?ma= đổi — nút quét tròn nổi (điện thoại) mở màn này với mã vừa quét, kể cả khi đang đứng ở Nhận hàng.
  const [sp, setSp] = useSearchParams();
  const maUrl = sp.get("ma")?.trim() ?? "";
  useEffect(() => {
    if (!maUrl) return;
    setMa(maUrl); traMa(maUrl);
    setSp((x) => { x.delete("ma"); return x; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maUrl]);
  const scanner = useBarcodeScanner((v) => { setMa(v); traMa(v); });

  const capNhatAnh = (key: string, v: Partial<AnhTai>) => setAnh((ds) => ds.map((a) => (a.key === key ? { ...a, ...v } : a)));
  async function taiMotAnh(shipmentId: string, a: AnhTai) {
    capNhatAnh(a.key, { tt: "dang", pct: 0, loi: undefined });
    try { await taiAnhTienDo(shipmentId, a.file, (pct) => capNhatAnh(a.key, { pct })); capNhatAnh(a.key, { tt: "xong", pct: 100 }); }
    catch (e) { capNhatAnh(a.key, { tt: "loi", loi: (e as Error).message }); }
  }
  const dangTaiAnh = anh.some((a) => a.tt === "dang" || (xong && a.tt === "cho"));

  function lamMoi() {
    if (dangTaiAnh) { toast("Ảnh đang tải lên — chờ xong rồi nhận kiện tiếp"); return; }
    setMa(""); setKetQua(null); setChonBH({}); setChonTra({}); setKtvMa(""); setTenGui(""); setPartnerId(""); setThieuMa(false);
    setSoThung("1"); setMaVc(""); setChiPhi(""); setMaPo(""); setGhiChu(""); setTheoDoiXac(false); setLyDoHuy(""); setAnh([]); setMaYc([]); setGs(null); setXong(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function kiemTra(): string | null {
    if (!tenGui.trim()) return "Chọn / nhập người gửi";
    if (!brandId) return "Chọn nhãn hàng";
    if (soNguyenDuong(soThung) == null) return "Số thùng: nhập số nguyên ≥ 1";
    if (!anh.length) return "Chụp / chọn ít nhất 1 ảnh kiện hàng";
    if (phuongAn === "admin_bh" && !coBH && !thieuMa) return "Hàng bảo hành: tick thùng của KTV, hoặc tích \"Chưa có mã thùng\"";
    if (phuongAn === "tieu_huy" && !lyDoHuy.trim()) return "Tiêu huỷ: nhập lý do";
    if (phuongAn === "gs_khu_vuc" && chuaXd) return "GS khu vực xác nhận cần biết KTV gửi — chọn KTV (không dùng \"Chưa xác định\")";
    if (phuongAn === "gs_khu_vuc" && !gs?.khu_vuc_ma && !gs?.email_gs) return "GS khu vực xác nhận: chọn khu vực / GS";
    for (const c of Object.values(chonBH)) if (batLyDo(c.t) && !c.lyDoCham.trim()) return `Thùng ${c.t.id} quá SLA — nhập lý do chậm`;
    for (const c of Object.values(chonTra)) if (soNguyenDuong(c.sl) == null) return `Thùng ${c.d.ma_thung_tra}: SL thực nhận phải là số nguyên ≥ 1`;
    for (const c of Object.values(chonTra)) if (c.d.qua_han && !c.lyDoId) return `Thùng ${c.d.ma_thung_tra} quá hạn — chọn lý do chậm`;
    return null;
  }

  async function nhanHang() {
    const loi = kiemTra();
    if (loi) { toast(loi); return; }
    setDangGui(true);
    try {
      const lienKet: LienKetGui[] = [
        ...Object.values(chonBH).map((c): LienKetGui => ({
          he: "suachua", ma_goc: c.t.id, mo_ta: `${c.t.ten_ktv ?? c.t.nguoi_tao} · ${c.t.so_don} đơn / ${c.t.so_lk} LK`,
          ly_do_cham: c.lyDoCham.trim() || undefined, su_co: c.suCo.trim() ? { ly_do: c.suCo.trim() } : undefined,
        })),
        ...Object.values(chonTra).map((c): LienKetGui => ({
          he: "linhkien", ma_goc: c.d.ma_thung_tra, mo_ta: `${c.d.ma_lk} ${c.d.ten_lk_snapshot} ×${c.d.so_luong_de_xuat}`,
          sl_thuc_nhan: soNguyenDuong(c.sl)!, ly_do_cham_id: c.lyDoId ? Number(c.lyDoId) : undefined,
        })),
      ];
      const kq = await apiGiaoNhan.tao({
        loai_doi_tuong: doiTuong, sender_name: tenGui.trim(), sender_ma: doiTuong === "ktv" && !chuaXd ? ktvMa || undefined : undefined, chua_xac_dinh: chuaXd || undefined,
        partner_id: doiTuong === "doi_tac" ? partnerId || undefined : undefined, goods_type: hang, item_condition: tinhTrang, brand_id: brandId,
        so_thung: soNguyenDuong(soThung)!, phuong_an: phuongAn, theo_doi_xac: theoDoiXac, carrier_name: dvvc || undefined, tracking_code: maVc.trim() || undefined,
        shipping_cost: chiPhi ? Number(chiPhi) : undefined, po_eo_code: maPo.trim() || undefined, note: ghiChu.trim() || undefined,
        mien: user?.mien ?? undefined, ly_do_tieu_huy: phuongAn === "tieu_huy" ? lyDoHuy.trim() : undefined,
        thieu_ma_thung: phuongAn === "admin_bh" && !coBH ? true : undefined, lien_ket: lienKet, ma_yeu_cau: maYc.length ? maYc : undefined,
        gs: phuongAn === "gs_khu_vuc" && gs ? gs : undefined,
      });
      // Ảnh tải sau khi có phiếu (Google Drive) — lỗi ảnh không làm mất phiếu. 15/12/2026: mở ngay tấm "Đã nhận", tải từng ảnh có % (xem tấm),
      // ảnh lỗi có "Thử lại" (hoặc thêm sau ở Sửa phiếu).
      setXong({ ...kq, loiAnh: null });
      for (const a of anh) await taiMotAnh(kq.id, a);
      qc.invalidateQueries({ queryKey: ["giao-nhan-canh-bao"] });
      qc.invalidateQueries({ queryKey: ["giao-nhan-ds"] });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setDangGui(false);
    }
  }

  const tenPA = PHUONG_AN_NHAN[phuongAn];
  const soLienKet = Object.keys(chonBH).length + Object.keys(chonTra).length;

  return (
    <div className="gd-p">
      {/* 1. Quét / nhập mã */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>1 · Quét hoặc nhập mã</h3><div className="sp" />
          <span className="muted" style={{ fontSize: 12.5 }}>Mã thùng BH- / TRA-, mã vận đơn</span></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input ref={inputRef} className="inp" style={{ flex: "1 1 220px" }} autoFocus value={ma} placeholder="Quét / gõ mã rồi Enter"
            onChange={(e) => setMa(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") traMa(); }} />
          <button className="btn" disabled={dangTra || ma.trim().length < 2} onClick={() => traMa()}>{dangTra ? "Đang tra…" : "Tra cứu"}</button>
          {scanner.supported && <button className="btn" onClick={() => scanner.start().catch((e) => { scanner.stop(); toast((e as { name?: string })?.name === "NotAllowedError" ? "Chưa cho phép dùng camera — bật quyền camera cho trang này rồi thử lại" : "Không mở được camera / bộ đọc mã trên máy này — nhập tay mã"); })}>📷 Quét</button>}
        </div>
        {/* 15/12/2026 (chủ hệ thống: "có thể cho quét hoặc cho chọn KTV rồi chọn thùng tương ứng") */}
        <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Không quét được mã? Chọn <b>KTV</b> ở bước 2 → danh sách thùng đang chờ của KTV đó hiện ở bước 3 để tick chọn.</div>
        {ketQua?.loi.suachua && <div className="note" style={{ marginTop: 10 }}>App Bảo hành: {ketQua.loi.suachua}</div>}
        {ketQua?.loi.linhkien && <div className="note" style={{ marginTop: 10 }}>App Đặt linh kiện: {ketQua.loi.linhkien}</div>}
        {ketQua?.trung?.length ? <div className="note" style={{ marginTop: 10 }}>⚠ Mã này đã nhận ở phiếu{" "}
          {ketQua.trung.map((t) => <button key={t.id} className="lnk" onClick={() => nav(`/giao-nhan/${t.id}`)}>{t.order_code}</button>)}</div> : null}
      </div>

      {/* 2. Người gửi */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>2 · Người gửi</h3><div className="sp" />
          <div className="seg">{SEG_DT.map(([k, l]) => <button key={k} className={doiTuong === k ? "on" : ""} onClick={() => { setDoiTuong(k); if (k !== "ktv") { setKtvMa(""); setChonBH({}); setChonTra({}); } }}>{l}</button>)}</div></div>
        <div className="fg">
          {doiTuong === "ktv" && <div className="w2"><span className="fl">KTV <span className="req">*</span></span>
            <SearchableSelect options={ktvOpts} value={ktvMa} onChange={setKtvMa} placeholder="Tìm tên / mã KTV" />
            <span className="muted" style={{ fontSize: 12 }}>{chuaXd
              ? "Chưa rõ ai gửi: Kế toán / SCVP sẽ phải chọn người gửi khi xác nhận; giao Admin BH thì gắn mã thùng sau sẽ tự lấy KTV của thùng. Không dùng được với GS khu vực."
              : "Chọn KTV → hiện các thùng BH- / TRA- KTV đó đang gửi về Kho để chọn."}</span></div>}
          {doiTuong === "doi_tac" && <div><span className="fl">Đối tác (danh mục)</span>
            <ChonDoiTac value={partnerId} onChange={(v, ten) => { setPartnerId(v); if (ten) setTenGui(ten); }} /></div>}
          {doiTuong !== "ktv" && <div className={doiTuong === "doi_tac" ? "" : "w2"}><span className="fl">Tên người gửi <span className="req">*</span></span>
            <input className="inp" value={tenGui} onChange={(e) => setTenGui(e.target.value)} placeholder="Tên hãng / đối tác / khách" /></div>}
        </div>
      </div>

      {/* 3. Thùng đang chờ Kho (tick) */}
      {ketQua && (ketQua.thung.length > 0 || ketQua.tra_hang.length > 0 || doiTuong === "ktv") && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>3 · Thùng đang chờ Kho nhận</h3><div className="sp" /><span className="badge">{soLienKet} đã chọn</span></div>
          {!ketQua.thung.length && !ketQua.tra_hang.length && <div className="muted" style={{ fontSize: 13 }}>Không có thùng BH / TRA nào đang chờ Kho{ktvMa ? " của KTV này" : ""}.</div>}
          {ketQua.thung.filter((t) => kemHuy || !t.da_huy).map((t) => { const c = chonBH[t.id]; const khoa = !!t.gui_lai_bang; return (
            <div key={t.id} style={{ borderTop: "1px solid var(--line)", padding: "9px 0", ...(t.da_huy ? { opacity: khoa ? 0.6 : 1 } : {}) }}>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: khoa ? "not-allowed" : "pointer" }}>
                <input type="checkbox" checked={!!c} disabled={khoa} onChange={(e) => tickBH(t, e.target.checked)} style={{ marginTop: 3 }} />
                <span style={{ flex: 1 }}><b>{t.id}</b> <span className="badge b-info">Bảo hành</span>{t.qua_han && !t.da_huy && <span className="badge b-err" style={{ marginLeft: 4 }}>Quá SLA</span>}
                  {!!t.da_huy && <span className="badge b-warn" style={{ marginLeft: 4 }} title="App Bảo hành tự huỷ vì quá 10 ngày Kho chưa nhận — nhận thùng này sẽ mở lại thùng rồi tiếp nhận">
                    Đã tự huỷ {t.huy_luc ? t.huy_luc.slice(8, 10) + "/" + t.huy_luc.slice(5, 7) : ""} · không có hàng về kho</span>}
                  {khoa && <span className="badge b-err" style={{ marginLeft: 4 }}>KTV đã gửi lại bằng {t.gui_lai_bang} — nhận thùng đó</span>}
                  {t.kho_tc_lan > 0 && <span className="badge b-warn" style={{ marginLeft: 4 }}>Từng bị từ chối {t.kho_tc_lan} lần</span>}
                  <div className="muted" style={{ fontSize: 12.5 }}>{t.ten_ktv ?? t.nguoi_tao} · {t.so_don} đơn / {t.so_lk} LK · gửi {t.ngay_gui?.slice(0, 16)}
                    {t.don_vi_van_chuyen ? ` · ${t.don_vi_van_chuyen}` : ""}{t.ma_van_don ? ` · ${t.ma_van_don}` : ""}{t.mien ? ` · ${t.mien}` : ""}</div></span>
              </label>
              {c && <div className="fg" style={{ marginTop: 8, paddingLeft: 26 }}>
                {t.qua_han && <div className="w2"><span className="fl">{batLyDo(t) ? <>Lý do chậm <span className="req">*</span></> : "Lý do chậm (nếu có)"}</span>
                  <input className="inp" value={c.lyDoCham} onChange={(e) => setChonBH((m) => ({ ...m, [t.id]: { ...c, lyDoCham: e.target.value } }))} /></div>}
                <div className={t.qua_han ? "" : "w2"}><span className="fl">Báo sự cố (nếu có)</span>
                  <input className="inp" value={c.suCo} placeholder="Móp, ướt, thiếu…" onChange={(e) => setChonBH((m) => ({ ...m, [t.id]: { ...c, suCo: e.target.value } }))} /></div>
              </div>}
            </div>); })}
          {doiTuong === "ktv" && ktvMa && ktvMa !== CHUA_XD && (
            <div style={{ padding: "8px 0", borderTop: "1px solid var(--line)" }}>
              <button type="button" className="lnk" onClick={() => setKemHuy((v) => !v)}>
                {kemHuy ? "▴ Ẩn các thùng đã bị huỷ" : "▾ Hiện thêm các thùng đã bị huỷ do không gửi hàng gần đây (2 tháng gần nhất)"}</button>
              {kemHuy && !ketQua.thung.some((t) => t.da_huy) && <span className="muted" style={{ fontSize: 12.5, marginLeft: 8 }}>Không có thùng nào của KTV này bị tự huỷ trong 2 tháng.</span>}
            </div>)}
          {ketQua.tra_hang.map((d) => { const c = chonTra[d.ma_thung_tra]; return (
            <div key={d.ma_thung_tra} style={{ borderTop: "1px solid var(--line)", padding: "9px 0" }}>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                <input type="checkbox" checked={!!c} onChange={(e) => tickTra(d, e.target.checked)} style={{ marginTop: 3 }} />
                <span style={{ flex: 1 }}><b>{d.ma_thung_tra}</b> <span className="badge b-warn">Trả hàng</span>{d.qua_han && <span className="badge b-err" style={{ marginLeft: 4 }}>Quá hạn</span>}
                  <div className="muted" style={{ fontSize: 12.5 }}>{d.ten_ktv ?? d.nguoi_tao} · {d.ma_lk} {d.ten_lk_snapshot} × {d.so_luong_de_xuat}</div>
                  {(d.ma_xuat_kho || d.ma_yeu_cau_su_co) && <div className="muted" style={{ fontSize: 12.5 }}>{d.ma_xuat_kho && <>PXK <b className="mono">{d.ma_xuat_kho}</b></>}{d.ma_xuat_kho && d.ma_yeu_cau_su_co && " · "}{d.ma_yeu_cau_su_co && <>Sự cố <b className="mono">{d.ma_yeu_cau_su_co}</b></>}</div>}</span>
              </label>
              {c && <div className="fg" style={{ marginTop: 8, paddingLeft: 26 }}>
                <div><span className="fl">SL thực nhận</span>
                  <input className="inp" type="number" inputMode="numeric" min={1} value={c.sl} onChange={(e) => setChonTra((m) => ({ ...m, [d.ma_thung_tra]: { ...c, sl: e.target.value } }))} /></div>
                {d.qua_han && <div className="w2"><span className="fl">Lý do chậm <span className="req">*</span></span>
                  <select className="inp" value={c.lyDoId} onChange={(e) => setChonTra((m) => ({ ...m, [d.ma_thung_tra]: { ...c, lyDoId: e.target.value } }))}>
                    <option value="">— Chọn —</option>{(lyDoLk.data?.ly_do ?? []).map((x) => <option key={x.id} value={x.id}>{x.ten_ly_do}</option>)}</select></div>}
              </div>}
            </div>); })}
        </div>
      )}

      {/* 4. Thông tin kiện + phương án */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>4 · Thông tin kiện hàng</h3><div className="sp" /><span className="badge b-info">{tenPA}</span></div>
        {!coBH && !coTra && <div style={{ marginBottom: 12 }}><span className="fl">Phương án xử lý</span>
          <div className="seg luoi" style={{ flexWrap: "wrap" }}>{PA_TAY.map((k) => <button key={k} className={paTay === k ? "on" : ""} disabled={chuaXd && k === "gs_khu_vuc"}
            title={chuaXd && k === "gs_khu_vuc" ? "Cần biết KTV gửi — không dùng với người gửi \"Chưa xác định\"" : undefined} onClick={() => setPaTay(k)}>{PHUONG_AN_NHAN[k]}</button>)}</div>
          {paTay === "admin_bh" && <label style={{ display: "flex", gap: 8, marginTop: 10, fontSize: 13 }}>
            <input type="checkbox" checked={thieuMa} onChange={(e) => setThieuMa(e.target.checked)} />
            Chưa có mã thùng — tạo phiếu thủ công, gắn mã thùng sau (KTV chưa tạo thùng trên app Bảo hành)</label>}
        </div>}
        <div className="fg">
          <div><span className="fl">Hàng hoá</span><div className="seg"><button className={hang === "linh_kien" ? "on" : ""} onClick={() => setHang("linh_kien")}>Linh kiện</button>
            <button className={hang === "may" ? "on" : ""} onClick={() => setHang("may")}>Máy</button></div></div>
          <div><span className="fl">Tình trạng</span><div className="seg">{([["cu", "Cũ"], ["moi", "Mới"], ["xac", "Xác"]] as const).map(([k, l]) =>
            <button key={k} className={tinhTrang === k ? "on" : ""} onClick={() => setTinhTrang(k)}>{l}</button>)}</div></div>
          <div><span className="fl">Nhãn hàng <span className="req">*</span></span><SearchableSelect options={brandOpts} value={brandId} onChange={setBrandId} /></div>
          <div><span className="fl">Số thùng <span className="req">*</span></span><input className="inp" type="number" inputMode="numeric" min={1} value={soThung} onChange={(e) => setSoThung(e.target.value)} /></div>
          <div><span className="fl">Đơn vị vận chuyển</span><select className="inp" value={dvvc} onChange={(e) => setDvvc(e.target.value)}>{DVVC.map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><span className="fl">Mã vận chuyển</span>
            <div style={{ display: "flex", gap: 6 }}><input className="inp" style={{ flex: 1, minWidth: 0 }} value={maVc} onChange={(e) => setMaVc(e.target.value)} placeholder="Gõ hoặc bấm 📷 quét" />
              <NutQuetMa tieuDe="Quét mã vận chuyển" onMa={setMaVc} /></div></div>
          <div><span className="fl">Chi phí (đ)</span><input className="inp" type="number" min={0} value={chiPhi} onChange={(e) => setChiPhi(e.target.value)} /></div>
          {phuongAn === "gs_khu_vuc" && <div className="w3"><span className="fl">GS khu vực xác nhận <span className="req">*</span></span>
            <ChonGsKhuVuc khuVucKtv={doiTuong === "ktv" ? khuVucKtv : null} value={gs} onChange={setGs} /></div>}
          {phuongAn === "ke_toan_nhap_kho" && <div><span className="fl">Mã PO (nếu có)</span><input className="inp" value={maPo} placeholder="3TDO-…" onChange={(e) => setMaPo(e.target.value)} /></div>}
          {phuongAn === "tieu_huy" && <div className="w3"><span className="fl">Lý do tiêu huỷ <span className="req">*</span></span><LyDoTieuHuy value={lyDoHuy} onChange={setLyDoHuy} /></div>}
          <div className="w3"><span className="fl">Ghi chú</span><input className="inp" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Tình trạng thùng, mã case…" /></div>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={theoDoiXac} onChange={(e) => setTheoDoiXac(e.target.checked)} /> Theo dõi xác</label>
        </div>
      </div>

      {/* 15/12/2026: Mã yêu cầu (case SC… / mã Lada) — tuỳ chọn, nhiều mã */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>Mã yêu cầu (case / Lada)</h3><div className="sp" /><span className="muted" style={{ fontSize: 12.5 }}>Không bắt buộc · nhập được nhiều mã</span></div>
        <TheMaYeuCau ds={maYc} onDoi={setMaYc} />
      </div>

      {/* 5. Ảnh */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="fhead"><h3>5 · Ảnh kiện hàng <span className="req" style={{ color: "var(--coral-500)" }}>*</span></h3><div className="sp" /><span className="badge">{anh.length} / 10</span></div>
        <ChonAnh tat={anh.length >= 10} onThem={(f) => setAnh((cu) => [...cu, ...f.map(taoAnhTai)].slice(0, 10))} />
        <LuoiAnh ds={anh.map((a) => ({ key: a.key, src: a.src, ten: a.file.name, onXoa: () => setAnh((cu) => cu.filter((x) => x.key !== a.key)) }))} />
      </div>

      <ThanhViec buoc="Nhận hàng" vaiTro="Kho" moTa={`${tenPA}${soLienKet ? ` · ${soLienKet} thùng` : ""} · ${anh.length} ảnh`}
        chinh={{ label: dangGui ? "Đang lưu…" : "Nhận hàng", onClick: nhanHang, tat: dangGui }}
        phu={[{ label: "Làm mới", onClick: lamMoi }, { label: "Danh sách phiếu", onClick: () => nav("/giao-nhan") }]} />

      {scanner.scanning && (
        <TamTruot tieuDe="Quét mã" onClose={() => scanner.stop()}>
          <video ref={scanner.videoRef} playsInline muted style={{ width: "100%", borderRadius: 12, background: "#000" }} />
          {scanner.torchSupported && <button className="btn sm" style={{ marginTop: 8 }} onClick={scanner.toggleTorch}>{scanner.torchOn ? "Tắt đèn" : "Bật đèn"}</button>}
        </TamTruot>
      )}
      {!scanner.scanning && <video ref={scanner.videoRef} playsInline muted style={{ display: "none" }} />}

      {xong && (
        <TamTruot tieuDe={`Đã nhận — ${xong.order_code}`} onClose={lamMoi}
          ft={<><button className="btn" onClick={() => nav(`/giao-nhan/${xong.id}`)}>Xem phiếu</button><span style={{ flex: 1 }} />
            <button className="btn pri" onClick={lamMoi}>Nhận kiện tiếp</button></>}>
          <div className="note blue" style={{ marginBottom: 10 }}>Phương án: <b>{tenPA}</b></div>
          {xong.lien_ket.map((l) => (
            <div key={l.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <span style={{ minWidth: 110 }}><MaHeGoc ma={l.ma_goc} dam /></span>
              {l.trang_thai_day === "da_day" && <span className="badge b-ok">Đã báo {l.he === "suachua" ? "app Bảo hành" : "app Đặt LK"}</span>}
              {l.trang_thai_day === "bo_qua" && <span className="badge">Đã được nhận trước ở hệ gốc</span>}
              {l.trang_thai_day === "cho_day" && <span className="badge b-warn">Chưa đẩy được — tự thử lại</span>}
              {l.trang_thai_day === "loi_nghiep_vu" && <span className="badge b-err">Lỗi</span>}
              <span className="muted" style={{ fontSize: 12.5 }}>{l.loi_cuoi}</span>
            </div>
          ))}
          {!xong.lien_ket.length && <div className="muted">Phiếu không nối thùng ở hệ khác{phuongAn === "admin_bh" ? " — nhớ gắn mã thùng sau" : ""}.</div>}
          {anh.length > 0 && <div style={{ marginTop: 12 }}>
            <div className="fl">Ảnh: {anh.filter((a) => a.tt === "xong").length} / {anh.length} đã lưu{dangTaiAnh ? " — đang tải…" : ""}{anh.some((a) => a.tt === "loi") ? ` · ${anh.filter((a) => a.tt === "loi").length} lỗi` : ""}</div>
            <LuoiAnh ds={anh.map((a) => ({ key: a.key, src: a.src, ten: a.file.name, pct: a.pct, tt: a.tt, loi: a.loi, onThuLai: a.tt === "loi" ? () => taiMotAnh(xong.id, a) : undefined }))} />
            {anh.some((a) => a.tt === "loi") && <div className="note" style={{ marginTop: 8, fontSize: 12.5 }}>Phiếu đã lưu, có ảnh chưa tải được ({anh.find((a) => a.tt === "loi")?.loi}) — bấm "Thử lại" trên ảnh hoặc thêm sau ở Sửa phiếu.</div>}
          </div>}
        </TamTruot>
      )}
    </div>
  );
}

function gop(cu: KetQuaTra | null, moi: KetQuaTra): KetQuaTra {
  if (!cu) return moi;
  const thung = [...cu.thung, ...moi.thung.filter((t) => !cu.thung.some((x) => x.id === t.id))];
  const tra_hang = [...cu.tra_hang, ...moi.tra_hang.filter((t) => !cu.tra_hang.some((x) => x.ma_thung_tra === t.ma_thung_tra))];
  return { thung, tra_hang, trung: cu.trung, loi: { suachua: moi.loi.suachua ?? cu.loi.suachua, linhkien: moi.loi.linhkien ?? cu.loi.linhkien } };
}
