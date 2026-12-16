import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiThieuHang, CHO_HANG, coEoVe, LOAI_THIEU, moTaEoVe, nhanTT, TT_HUY_THIEU, type PhieuThieu } from "../../api/thieuHang";
import { useThanhTren, useToast } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { ThanhViec } from "../../components/ThanhViec";
import { gioVN } from "../GiaoNhan/DanhSach";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { locMienMacDinh, tenNguoi, ngayNganVN } from "../../lib/tenGon";
import { MaCopy } from "../../components/MaCopy";
import { MIEN } from "../../api/guiDi";
import { useXemNhanh, TamChiTiet } from "../../gd/TamChiTiet";
import ChiTiet from "./ChiTiet";

/** Lọc nhanh theo menu (?loc=) — cùng điều kiện với số đếm GET /api/thieu-hang/dem. */
export const LOC_THIEU: Record<string, { l: string; f: (r: PhieuThieu) => boolean }> = {
  cho_kho: { l: "Chờ Kho xử lý", f: (r) => !!r.dang_mo && r.trang_thai === "Cho kho xu ly" },
  nth: { l: "KTV báo nhận thiếu", f: (r) => !!r.dang_mo && r.loai === "NTH" },
  eo_ve: { l: "EO báo đã về", f: (r) => !!r.dang_mo && coEoVe(r) },
  cho_hang: { l: "Đang chờ hàng", f: (r) => !!r.dang_mo && CHO_HANG.includes(r.trang_thai) },
  dang_mo: { l: "Đang tồn", f: (r) => !!r.dang_mo },
  // 16/12/2026: nhánh menu — quá hạn = vi phạm SLA còn mở của app Đặt LK (cùng số đếm th_ton_qua_han)
  ton_qua_han: { l: "Tồn quá hạn SLA", f: (r) => !!r.dang_mo && !!r.qua_han },
  xong: { l: "Đã xong", f: (r) => !r.dang_mo && !TT_HUY_THIEU.includes(r.trang_thai) },
  da_huy: { l: "Đã huỷ", f: (r) => !r.dang_mo && TT_HUY_THIEU.includes(r.trang_thai) },
};
const ngayChuoi = (s?: string | null) => (s ? s.slice(0, 10) : "");

/**
 * THIẾU HÀNG (Đợt 3, 14/12/2026 — KE_HOACH_THONG_BAO_THIEU_HANG.md K4/K5): ticket thiếu LK (TLK) + thiếu hàng bảo hành (THB) của app Đặt LK.
 * Bảng Excel dùng chung, lọc mặc định theo miền tài khoản; mở màn = kéo đối chiếu với app Đặt LK (tối đa 1 lần / 2 phút). Bấm 1 dòng → chi tiết để xử lý.
 */
const DUONG_DAN_CT = (k: string) => `/thieu-hang/${k.split("/")[0]}/${encodeURIComponent(k.split("/").slice(1).join("/"))}`;
export default function DanhSach() {
  const xn = useXemNhanh(DUONG_DAN_CT); // 16/12/2026: bấm dòng → tấm xem nhanh bên phải (máy tính), điện thoại mở toàn màn
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const loc = sp.get("loc") ?? "";
  const [tatCa, setTatCa] = useState(false);
  const ds = useQuery({ queryKey: ["thieu-hang-ds", tatCa], queryFn: () => apiThieuHang.ds({ keo: true, tatCa }) });
  const dong = useMemo(() => {
    const all = ds.data?.phieu ?? [];
    return LOC_THIEU[loc] ? all.filter(LOC_THIEU[loc].f) : all;
  }, [ds.data, loc]);

  useThanhTren({
    tieuDe: LOC_THIEU[loc]?.l ?? "Thiếu hàng",
    phu: loc ? "Thiếu hàng" : undefined,
    sau: <div className="seg">{([[false, "90 ngày"], [true, "Tất cả"]] as const).map(([k, l]) =>
      <button key={l} className={tatCa === k ? "on" : ""} onClick={() => setTatCa(k)}>{l}</button>)}</div>,
  }, [loc, tatCa]);

  const cot: CotBang<PhieuThieu>[] = [
    { k: "ma", l: "Mã phiếu", t: "text", m: "title", v: (r) => r.ma, r: (r) => <MaCopy ma={r.ma} /> },
    { k: "trang_thai", l: "Trạng thái", t: "set", m: "badge", v: (r) => nhanTT(r.trang_thai)[0],
      r: (r) => { const [l, c] = nhanTT(r.trang_thai); return <span className={`badge ${c === "ok" ? "b-ok" : c === "cam" ? "b-warn" : c === "red" ? "b-err" : ""}`}>{l}</span>; } },
    { k: "qua_han", l: "Quá hạn SLA", t: "set", v: (r) => (r.dang_mo && r.qua_han ? "Quá hạn" : ""),
      r: (r) => (r.dang_mo && r.qua_han ? <span className="badge b-err" title={r.han_sla ? `Hạn SLA app Đặt LK: ${r.han_sla}` : "App Đặt LK đã ghi quá hạn SLA"}>Quá hạn</span> : "") },
    { k: "loai", l: "Loại", t: "set", v: (r) => LOAI_THIEU[r.loai] ?? r.loai },
    { k: "ma_lk", l: "Mã LK", t: "text", v: (r) => r.ma_lk ?? "", r: (r) => <MaCopy ma={r.ma_lk} dam={false} hien={r.ma_lk ?? ""} /> },
    { k: "ten_lk", l: "Tên linh kiện", t: "text", m: "sub", v: (r) => r.ten_lk ?? "", r: (r) => <span className="o-gon" title={r.ten_lk ?? ""}>{r.ten_lk ?? ""}</span> },
    { k: "mien", l: "Khu vực", t: "set", v: (r) => r.mien ?? "" , r: (r) => (r.mien ? MIEN[r.mien] ?? r.mien : "") },
    { k: "so_luong", l: "SL", t: "num", al: "r", m: "amt", v: (r) => r.so_luong },
    { k: "ktv", l: "KTV", t: "text", m: "meta", v: (r) => r.ktv_ten ?? r.ktv_email ?? "" },
    { k: "ngay_du_kien", l: "Dự kiến có hàng", t: "date", v: (r) => ngayChuoi(r.ngay_du_kien) },
    { k: "eo_ve", l: "EO báo đã về", t: "set", v: (r) => (coEoVe(r) ? "Có" : ""), r: (r) => (coEoVe(r) ? <span className="badge b-ok" title={moTaEoVe(r.eo_ve_du)}>Có</span> : "") , x: (r) => moTaEoVe(r.eo_ve_du) },
    { k: "ngay_tao", l: "Ngày báo", t: "date", v: (r) => ngayChuoi(r.ngay_tao_goc) },
    { k: "cap_nhat", l: "Cập nhật", t: "date", v: (r) => ngayChuoi(r.cap_nhat_goc), r: (r) => (r.cap_nhat_goc ?? "").slice(0, 16) },
    { k: "nguoi_xu_ly", l: "Người xử lý", t: "text", v: (r) => r.nguoi_xu_ly ?? "" },
    { k: "ma_su_co", l: "Mã sự cố / case", t: "text", v: (r) => r.ma_su_co ?? "" },
    { k: "ma_don_goc", l: "Đơn gốc", t: "text", v: (r) => r.ma_don_goc ?? "" },
    { k: "ma_eo", l: "Mã EO", t: "text", v: (r) => r.ma_eo ?? "" },
    { k: "ghi_chu", l: "Ghi chú / lý do", t: "text", v: (r) => [r.ly_do, r.ghi_chu].filter(Boolean).join(" · "),
      r: (r) => { const g = [r.ly_do, r.ghi_chu].filter(Boolean).join(" · "); return <span className="o-gon" title={g}>{g}</span>; } },
  ];

  // Cùng phạm vi với số menu (GET /dem): miền tài khoản + phiếu chưa rõ miền.
  const trongMien = (r: PhieuThieu) => !user?.mien || !r.mien || r.mien === user.mien;
  const choKho = (ds.data?.phieu ?? []).filter((r) => (LOC_THIEU.cho_kho.f(r) || LOC_THIEU.nth.f(r)) && trongMien(r)).length;
  const keo = ds.data?.keo;
  const laAdmin = hasPermission(user, "*");

  return (
    <div className="gd-p">
      {keo?.loi.length ? (
        <div className="note" style={{ marginBottom: 10 }}>⚠ Lần đối chiếu gần nhất với app Đặt LK ({gioVN(keo.luc)}) lỗi: {keo.loi.join("; ")} — danh sách có thể chưa mới nhất.</div>
      ) : null}
      {ds.isLoading ? <div className="empty">Đang tải… (đối chiếu với app Đặt LK)</div> : ds.isError ? <div className="note">{(ds.error as Error).message}</div> : (
        <BangDemo id="thieu-hang-ds" cot={cot} dong={dong} tieuDe="Thiếu hàng" khoa={(r) => `${r.loai}-${r.ma}`} soDongTrang={[20, 50, 100, 200]}
          bam={(r, rs) => xn.moXem(`${r.loai}/${r.ma}`, rs.map((x) => `${x.loai}/${x.ma}`))} dangXem={xn.xem} tenFile="thieu-hang"
          congCu={loc ? <span className="chip">Đang lọc: {LOC_THIEU[loc]?.l ?? loc}<button onClick={() => { sp.delete("loc"); setSp(sp); }} aria-label="Bỏ lọc">×</button></span> : undefined}
          mDong={{ id: (r) => r.ma, ngay: (r) => ngayNganVN(r.ngay_tao_goc),
            // 15/12/2026 (chủ hệ thống: "Thiếu hàng hiện thêm tên linh kiện trên dòng"): tên LK × SL trước (đậm), KTV sau (nhạt) — chung 1 ô, dài thì cắt "…"
            ten: (r) => <>{r.ten_lk ? <span style={{ color: "var(--ink)" }}>{r.ten_lk}{(r.so_luong ?? 0) > 1 ? ` ×${r.so_luong}` : ""}</span> : null}
              {r.ten_lk ? " · " : ""}<span style={{ color: "var(--ink5)" }}>{tenNguoi(r.ktv_ten ?? r.ktv_email)}</span></>,
            mau: (r) => nhanTT(r.trang_thai)[1], tip: (r) => `${nhanTT(r.trang_thai)[0]} · ${r.ten_lk ?? ""} × ${r.so_luong}` }}
          anMacDinh={["nguoi_xu_ly", "ma_su_co", "ma_don_goc", "ma_eo", "cap_nhat"]} locMacDinh={locMienMacDinh(user?.mien)}
          trong={loc === "cho_kho" ? "Không có phiếu nào chờ Kho xử lý" : "Chưa có phiếu thiếu hàng nào"} />
      )}
      <ThanhViec buoc="Thiếu hàng" vaiTro="Kho"
        moTa={`${choKho ? `${choKho} phiếu chờ Kho xử lý — bấm 1 dòng để xử lý` : "Không còn phiếu chờ Kho xử lý"}${keo ? ` · đối chiếu ${gioVN(keo.luc).slice(11, 16)}` : ""}`}
        chinh={choKho && loc !== "cho_kho" ? { label: "Xem phiếu chờ Kho", onClick: () => setSp({ loc: "cho_kho" }) } : null}
        phu={laAdmin ? [{ label: "Đối chiếu ngay với app Đặt LK", onClick: () => apiThieuHang.keoNgay().then((r) => {
          toast(r.keo.loi.length ? `Đối chiếu lỗi: ${r.keo.loi[0]}` : `Đã đối chiếu ${r.keo.xet} phiếu · sửa ${r.keo.sua} · thêm ${r.keo.them} · đóng ${r.keo.dong}`);
          qc.invalidateQueries({ queryKey: ["thieu-hang-ds"] }); qc.invalidateQueries({ queryKey: ["thieu-hang-dem"] });
        }, (e) => toast((e as Error).message)) }] : []} />
      <TamChiTiet mo={!!xn.xem} onDong={xn.dong} truoc={xn.truoc} sau={xn.sau} toanMan={xn.toanMan}>{xn.xem && <ChiTiet key={xn.xem} khoa={xn.xem} />}</TamChiTiet>
    </div>
  );
}
