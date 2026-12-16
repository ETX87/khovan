import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiGiaoNhan } from "../api/giaoNhan";
import { apiThieuHang } from "../api/thieuHang";
import { apiGuiDi } from "../api/guiDi";
import { useAuth, hasPermission } from "../context/AuthContext";
import { useThanhTren } from "../gd/ThanhTren";
import { Kpi } from "../gd/Khoi";
import { ThanhViec } from "../components/ThanhViec";

// TỔNG QUAN (07/12/2026, khung 3T): thẻ số cảnh báo Giao nhận tại kho — bấm thẻ mở đúng danh sách (cùng nguồn GET /canh-bao).
export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  useThanhTren({ tieuDe: "Tổng quan" }, []);
  const xem = hasPermission(user, "giao_nhan:xem", "giao_nhan:nhan", "giao_nhan:xac_nhan_ke_toan", "giao_nhan:xac_nhan_scvp");
  const cb = useQuery({ queryKey: ["giao-nhan-canh-bao"], queryFn: apiGiaoNhan.canhBao, enabled: xem });
  const d = cb.data;
  const xemThieu = hasPermission(user, "thieu_hang:xem", "thieu_hang:xu_ly");
  const th = useQuery({ queryKey: ["thieu-hang-dem"], queryFn: apiThieuHang.dem, enabled: xemThieu });
  // 15/12/2026: thêm "Chờ gửi" (cùng nguồn menu Gửi đi) — trước đây Tổng quan chỉ có số phiếu Giao nhận tạo trên khovan nên toàn 0.
  const xemGui = hasPermission(user, "shipments:handover");
  const gui = useQuery({ queryKey: ["gui-di-dem"], queryFn: apiGuiDi.dem, enabled: xemGui });
  return (
    <div className="gd-p">
      {d?.ket_noi_loi.map((k) => (
        <div key={k.code} className="note" style={{ marginBottom: 10, background: "var(--coral-100)", color: "var(--coral-600)" }}>
          ⚠ Kết nối <b>{k.name}</b> đang lỗi: {k.last_outbound_err} — phiếu vẫn lưu và tự đẩy lại{hasPermission(user, "*") ? " · kiểm tra ở Cài đặt › Kết nối hệ thống" : ""}
        </div>
      ))}
      {xem && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 16 }}>
          <Kpi l="Thùng đang về chờ nhận" v={d?.dang_ve ?? "…"} s={d ? `BH ${d.dang_ve_bh} · Trả hàng ${d.dang_ve_tra}` : ""} cls={d?.dang_ve ? "cam" : ""}
            onClick={hasPermission(user, "giao_nhan:nhan") ? () => nav("/giao-nhan/nhan-hang") : undefined} />
          {xemGui && <Kpi l="Chờ gửi" v={gui.data?.cho_gui ?? "…"} s={gui.data?.cho_gui_qua_8h ? `Quá 8h: ${gui.data.cho_gui_qua_8h}` : ""} cls={gui.data?.cho_gui_qua_8h ? "red" : gui.data?.cho_gui ? "cam" : ""}
            onClick={() => nav("/gui-di?loc=cho_gui")} />}
          <Kpi l="Nhận hôm nay" v={d?.hom_nay ?? "…"} s="Khovan + AppSheet" onClick={() => nav("/giao-nhan?loc=hom_nay")} />
          <Kpi l="Lỗi cần bổ sung" v={d?.loi ?? "…"} cls={d?.loi ? "red" : ""} onClick={() => nav("/giao-nhan?loc=loi")} />
          <Kpi l="Chưa đẩy được" v={d?.cho_day ?? "…"} cls={d?.cho_day ? "red" : ""} onClick={() => nav("/giao-nhan?loc=cho_day")} />
          <Kpi l="Thiếu mã thùng" v={d?.thieu_ma ?? "…"} cls={d?.thieu_ma ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=thieu_ma")} />
          <Kpi l="Chờ Kế toán" v={d?.cho_ke_toan ?? "…"} cls={d?.cho_ke_toan ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=cho_ke_toan")} />
          <Kpi l="Chờ SCVP" v={d?.cho_scvp ?? "…"} cls={d?.cho_scvp ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=cho_scvp")} />
          <Kpi l="Chờ GS khu vực" v={d?.cho_gs ?? "…"} s={d?.cho_gs_qua_8h ? `Quá 8 giờ: ${d.cho_gs_qua_8h}` : "Xác nhận trên app Đặt LK"} cls={d?.cho_gs_qua_8h ? "red" : d?.cho_gs ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=cho_gs")} />
          {(d?.gt_cho || d?.gt_ton_ceo) ? <Kpi l="Chờ tôi giải trình quá SLA" v={d?.gt_cho ?? 0} s={d?.gt_ton_ceo ? `Tồn CEO: ${d.gt_ton_ceo}` : "Kho / Kế toán / SCVP"} cls="red" onClick={() => nav("/giai-trinh?loc=cho_toi")} /> : null}
          <Kpi l="Chờ xác nhận > 24h" v={d?.cho_qua_24h ?? "…"} cls={d?.cho_qua_24h ? "red" : ""} onClick={() => nav("/giao-nhan?loc=cho_qua_24h")} />
          {xemThieu && <Kpi l="Thiếu hàng chờ Kho" v={th.data?.th_cho_kho ?? "…"} cls={th.data?.th_cho_kho ? "cam" : ""} onClick={() => nav("/thieu-hang?loc=cho_kho")} />}
          {xemThieu && <Kpi l="Thiếu hàng — EO báo đã về" v={th.data?.th_eo_ve ?? "…"} cls={th.data?.th_eo_ve ? "cam" : ""} onClick={() => nav("/thieu-hang?loc=eo_ve")} />}
        </div>
      )}
      {hasPermission(user, "giao_nhan:nhan") && (
        <ThanhViec buoc="Hàng về kho" vaiTro="Kho" moTa="Quét mã / chọn KTV → Nhận hàng 1 lần" chinh={{ label: "+ Nhận hàng", onClick: () => nav("/giao-nhan/nhan-hang") }} />
      )}
    </div>
  );
}
