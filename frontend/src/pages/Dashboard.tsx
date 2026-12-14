import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiGiaoNhan } from "../api/giaoNhan";
import { apiThieuHang } from "../api/thieuHang";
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
  return (
    <div className="gd-p">
      {d?.ket_noi_loi.map((k) => (
        <div key={k.code} className="note" style={{ marginBottom: 10, background: "var(--coral-100)", color: "var(--coral-600)" }}>
          ⚠ Kết nối <b>{k.name}</b> đang lỗi: {k.last_outbound_err} — phiếu vẫn lưu và tự đẩy lại{hasPermission(user, "*") ? " · kiểm tra ở Cài đặt › Kết nối hệ thống" : ""}
        </div>
      ))}
      {xem && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 16 }}>
          <Kpi l="Nhận hôm nay" v={d?.hom_nay ?? "…"} onClick={() => nav("/giao-nhan")} />
          <Kpi l="Lỗi cần bổ sung" v={d?.loi ?? "…"} cls={d?.loi ? "red" : ""} onClick={() => nav("/giao-nhan?loc=loi")} />
          <Kpi l="Chưa đẩy được" v={d?.cho_day ?? "…"} cls={d?.cho_day ? "red" : ""} onClick={() => nav("/giao-nhan?loc=cho_day")} />
          <Kpi l="Thiếu mã thùng" v={d?.thieu_ma ?? "…"} cls={d?.thieu_ma ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=thieu_ma")} />
          <Kpi l="Chờ Kế toán" v={d?.cho_ke_toan ?? "…"} cls={d?.cho_ke_toan ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=cho_ke_toan")} />
          <Kpi l="Chờ SCVP" v={d?.cho_scvp ?? "…"} cls={d?.cho_scvp ? "cam" : ""} onClick={() => nav("/giao-nhan?loc=cho_scvp")} />
          <Kpi l="Chờ xác nhận > 24h" v={d?.cho_qua_24h ?? "…"} cls={d?.cho_qua_24h ? "red" : ""} onClick={() => nav("/giao-nhan")} />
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
