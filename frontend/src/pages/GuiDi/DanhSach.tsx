import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGuiDi, gioCho, laTraBH, luongGui, MIEN, nhanTrangThaiGui, thongTinGui, type DonGui } from "../../api/guiDi";
import { useThanhTren, useToast } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { ThanhViec } from "../../components/ThanhViec";
import { gioVN } from "../GiaoNhan/DanhSach";
import { useKhoangNhanh } from "../../components/KhoangNhanh";
import { useAuth } from "../../context/AuthContext";
import { locMienMacDinh, tenGon, tenNguoi, ngayNgan } from "../../lib/tenGon";
import { MaCopy } from "../../components/MaCopy";
import { useXemNhanh, TamChiTiet } from "../../gd/TamChiTiet";
import ChiTiet from "./ChiTiet";

const ngayVNIso = (iso?: string | null) => gioVN(iso).slice(0, 10);
const gioTxt = (h: number) => (h < 1 ? `${Math.max(0, Math.round(h * 60))} phút` : h < 48 ? `${Math.round(h)} giờ` : `${Math.round(h / 24)} ngày`);

// Lọc nhanh theo menu (?loc=) — cùng điều kiện với số đếm GET /api/gui-di/dem.
export const LOC_GUI: Record<string, { l: string; f: (r: DonGui, sla: number) => boolean }> = {
  cho_gui: { l: "Chờ gửi", f: (r) => r.trang_thai === "cho_gui" },
  // 15/12/2026: tách chờ gửi theo cờ in (đồng bộ app Bảo hành / app Đặt LK)
  cho_in: { l: "Chờ kho in", f: (r) => r.trang_thai === "cho_gui" && !r.kho_da_in },
  da_in: { l: "Kho đã in — chờ gửi", f: (r) => r.trang_thai === "cho_gui" && !!r.kho_da_in },
  qua_8h: { l: "Quá 8h chưa gửi", f: (r, sla) => r.trang_thai === "cho_gui" && gioCho(r) > sla },
  da_gui: { l: "Đã gửi — chờ người nhận", f: (r) => r.trang_thai === "da_gui" },
  ket_thuc: { l: "Đã kết thúc", f: (r) => r.trang_thai === "ket_thuc" },
  // 16/12/2026: nhánh menu — cùng điều kiện số đếm gd_ton / gd_ton_qua_han của GET /dem
  ton: { l: "Đang tồn (chờ gửi + chờ nhận)", f: (r) => r.trang_thai === "cho_gui" || r.trang_thai === "da_gui" },
  ton_qua_han: { l: "Quá hạn chưa gửi (SLA hệ gốc)", f: (r) => !!r.qua_han },
  da_huy: { l: "Đã huỷ", f: (r) => r.trang_thai === "da_huy" },
};

/**
 * DANH SÁCH GỬI ĐI (GĐ2, 10/12/2026) — phiếu trả BH (TR-) + phiếu xuất LK (họ PXK) do hệ gốc đẩy sang, Kho gửi đi trên khovan.
 * Bảng Excel dùng chung (lọc / sắp trên tiêu đề cột, xuất Excel); bấm 1 dòng → chi tiết để thao tác.
 */
const DUONG_DAN_CT = (k: string) => `/gui-di/${k}`;
export default function DanhSach() {
  const xn = useXemNhanh(DUONG_DAN_CT); // 16/12/2026: bấm dòng → tấm xem nhanh bên phải (máy tính), điện thoại mở toàn màn
  const nav = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const loc = sp.get("loc") ?? "";
  const kn = useKhoangNhanh(!!loc);
  const tu = kn.tu;
  const khoang = kn.khoang;
  const ds = useQuery({ queryKey: ["gui-di-ds", tu], queryFn: () => apiGuiDi.ds(tu) });
  const dem = useQuery({ queryKey: ["gui-di-dem"], queryFn: apiGuiDi.dem });
  const sla = ds.data?.sla_gio ?? 8;

  const dong = useMemo(() => {
    const all = (ds.data?.don ?? []).filter((r) => kn.trong(r.info_received_at));
    return LOC_GUI[loc] ? all.filter((r) => LOC_GUI[loc].f(r, sla)) : all;
  }, [ds.data, loc, sla, kn.khoang]);

  useThanhTren({
    tieuDe: LOC_GUI[loc]?.l ?? "Gửi đi",
    phu: loc ? "Gửi đi" : undefined,
    sau: kn.seg,
  }, [loc, khoang]);

  const cot: CotBang<DonGui>[] = [
    { k: "order_code", l: "Mã phiếu", t: "text", m: "title", v: (r) => r.order_code, r: (r) => <MaCopy ma={r.order_code} /> },
    { k: "trang_thai", l: "Trạng thái", t: "set", m: "badge", v: (r) => nhanTrangThaiGui(r)[0],
      r: (r) => { const [l, c] = nhanTrangThaiGui(r); return <span className={`badge ${c === "ok" ? "b-ok" : c === "cam" ? "b-warn" : c === "red" ? "b-err" : c === "xanh" ? "b-info" : ""}`}>{l}</span>; } },
    { k: "qua_han", l: "Quá hạn SLA", t: "set", v: (r) => (r.qua_han ? "Quá hạn" : ""), r: (r) => (r.qua_han ? <span className="badge b-err" title={laTraBH(r) ? `Phiếu trả BH: chờ gửi quá ${sla} giờ` : "App Đặt LK đã ghi quá hạn SLA bước Kho xuất hàng"}>Quá hạn</span> : "") },
    { k: "in_phieu", l: "In phiếu", t: "set", v: (r) => (r.trang_thai === "cho_gui" ? (r.kho_da_in ? "Đã in" : "Chưa in") : "") },
    { k: "luong", l: "Luồng", t: "set", v: (r) => luongGui(r) },
    { k: "sender_name", l: "Người nhận / ghi chú hệ gốc", t: "text", m: "sub", v: (r) => r.sender_name ?? "" },
    { k: "ngay", l: "Hệ gốc báo", t: "date", m: "meta", v: (r) => ngayVNIso(r.info_received_at), r: (r) => gioVN(r.info_received_at) },
    { k: "cho", l: "Đã chờ", t: "num", al: "r", v: (r) => (r.trang_thai === "cho_gui" ? Math.round(gioCho(r) * 10) / 10 : null),
      r: (r) => (r.trang_thai === "cho_gui" ? <span className={gioCho(r) > sla ? "badge b-err" : ""}>{gioTxt(gioCho(r))}</span> : ""), x: (r) => (r.trang_thai === "cho_gui" ? Math.round(gioCho(r)) : "") },
    { k: "tracking_code", l: "Mã vận đơn", t: "text", v: (r) => r.tracking_code ?? "", r: (r) => <MaCopy ma={r.tracking_code} dam={false} hien={r.tracking_code ?? ""} /> },
    { k: "mien", l: "Khu vực", t: "set", v: (r) => r.mien ?? "" },
    { k: "export_slip_code", l: "PXK", t: "text", v: (r) => r.export_slip_code ?? "", r: (r) => <MaCopy ma={r.export_slip_code} dam={false} hien={r.export_slip_code ?? ""} /> },
    { k: "ma_su_co", l: "Mã sự cố", t: "text", v: (r) => (thongTinGui(r).ma_su_co ?? []).join(" "), r: (r) => <span className="o-gon" title={(thongTinGui(r).ma_su_co ?? []).join(", ")}>{(thongTinGui(r).ma_su_co ?? []).join(", ")}</span> },
    { k: "he_goc", l: "Hệ gốc", t: "set", v: (r) => tenGon(r.he_goc) || (laTraBH(r) ? "App Bảo hành" : "App Đặt LK") },
    { k: "kho_xuat", l: "Kho xuất", t: "set", v: (r) => MIEN[thongTinGui(r).mien_xuat ?? ""] ?? "" },
    { k: "so_anh", l: "Ảnh", t: "num", al: "r", v: (r) => r.so_anh },
    { k: "note", l: "Ghi chú", t: "text", v: (r) => r.note ?? "", r: (r) => <span className="o-gon" title={r.note ?? ""}>{r.note ?? ""}</span> },
  ];

  const choGui = (ds.data?.don ?? []).filter((r) => r.trang_thai === "cho_gui");
  // 15/12/2026: chọn nhiều phiếu chờ gửi → "Đã in phiếu" / "Chưa in" (báo app gốc trước, app gốc nhận mới ghi)
  const [chon, setChon] = useState<Set<string | number>>(new Set());
  const [dangIn, setDangIn] = useState(false);
  const chonCho = [...chon].filter((id) => choGui.some((r) => r.id === id)) as string[];
  async function danhDauIn(daIn: boolean) {
    if (!chonCho.length) return;
    setDangIn(true);
    try {
      const kq = await apiGuiDi.daIn(chonCho, daIn);
      toast(kq.loi ? `Đã ${daIn ? "đánh dấu in" : "chuyển về chờ in"} ${kq.ok} phiếu · ${kq.loi} phiếu lỗi: ${kq.ket_qua.find((x) => !x.ok)?.loi ?? ""}` : `Đã ${daIn ? "đánh dấu in" : "chuyển về chờ in"} ${kq.ok} phiếu`);
      setChon(new Set());
      qc.invalidateQueries({ queryKey: ["gui-di-ds"] }); qc.invalidateQueries({ queryKey: ["gui-di-dem"] });
    } catch (e) { toast((e as Error).message); } finally { setDangIn(false); }
  }
  const qua = choGui.filter((r) => gioCho(r) > sla).length;
  const kenhIm = dem.data?.kenh_im ?? [];

  return (
    <div className="gd-p">
      {kenhIm.length > 0 && (
        <div className="note" style={{ marginBottom: 10 }}>
          ⚠ {kenhIm.map((k) => k.name).join(", ")} chưa gửi dữ liệu sang khovan hơn 24 giờ — danh sách có thể thiếu phiếu.
          Admin kiểm tra ở Cài đặt › Kết nối hệ thống (khoá, kênh đẩy) hoặc xử lý tạm trên app gốc.
        </div>
      )}
      {ds.isLoading ? <div className="empty">Đang tải…</div> : ds.isError ? <div className="note">{(ds.error as Error).message}</div> : (
        <BangDemo id="gui-di-ds" cot={cot} dong={dong} tieuDe="Gửi đi" khoa={(r) => r.id} soDongTrang={[20, 50, 100, 200]}
          bam={(r, rs) => xn.moXem(r.id, rs.map((x) => x.id))} dangXem={xn.xem} tenFile="gui-di" chon={choGui.length ? chon : undefined} onChon={choGui.length ? setChon : undefined} anMacDinh={["so_anh", "note", "he_goc", "kho_xuat"]} locMacDinh={locMienMacDinh(user?.mien)}
          trong={loc === "cho_gui" || loc === "qua_8h" || loc === "ton_qua_han" ? "Không có phiếu nào chờ gửi" : "Chưa có phiếu nào trong khoảng này"}
          congCu={loc ? <span className="chip">Đang lọc: {LOC_GUI[loc]?.l ?? loc}<button onClick={() => { sp.delete("loc"); setSp(sp); }} aria-label="Bỏ lọc">×</button></span> : undefined}
          mDong={{ id: (r) => r.order_code, ten: (r) => tenNguoi(r.sender_name), ngay: (r) => ngayNgan(r.info_received_at),
            mau: (r) => (r.trang_thai === "cho_gui" && gioCho(r) > sla ? "red" : nhanTrangThaiGui(r)[1] ?? ""),
            tip: (r) => `${nhanTrangThaiGui(r)[0] ?? ""} · ${r.sender_name ?? ""}` }} />
      )}
      {chonCho.length > 0 ? (
        <ThanhViec buoc={`Đã chọn ${chonCho.length}`} vaiTro="Kho" buocXanh
          moTa="Đánh dấu Kho đã in phiếu — báo luôn sang app gốc"
          chinh={{ label: dangIn ? "Đang lưu…" : "🖨 Đã in phiếu", onClick: () => danhDauIn(true), tat: dangIn }}
          phu={[{ label: "↺ Chưa in", onClick: () => danhDauIn(false) }, { label: "Bỏ chọn", onClick: () => setChon(new Set()) }]} />
      ) : (
        <ThanhViec buoc="Gửi đi" vaiTro="Kho" buocXanh={false}
          moTa={choGui.length ? `${choGui.length} phiếu chờ gửi (${choGui.filter((r) => !r.kho_da_in).length} chờ in)${qua ? ` · ${qua} quá ${sla}h` : ""} — tick để đánh dấu đã in, bấm 1 dòng để gửi` : "Không còn phiếu chờ gửi"}
          chinh={choGui.length && loc !== "cho_in" ? { label: "Xem phiếu chờ in", onClick: () => setSp({ loc: "cho_in" }) } : null} />
      )}
      <TamChiTiet mo={!!xn.xem} onDong={xn.dong} truoc={xn.truoc} sau={xn.sau} toanMan={xn.toanMan}>{xn.xem && <ChiTiet key={xn.xem} id={xn.xem} />}</TamChiTiet>
    </div>
  );
}
