import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, type Shipment } from "../../api/client";
import { STATUS_LABEL, type BoxStatus } from "../../lib/shipmentStatus";
import { useAuth } from "../../context/AuthContext";
import { useThanhTren } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { MaCopy } from "../../components/MaCopy";
import { gioVN } from "../GiaoNhan/DanhSach";
import { locMienMacDinh, tenGon, tenNguoi, ngayNgan } from "../../lib/tenGon";
import { useXemNhanh, TamChiTiet } from "../../gd/TamChiTiet";
import ShipmentDetail from "./Detail";

type DongDon = Shipment & { mien?: string | null };
const SO_DON = 1000;
// 15/12/2026: chấm màu trạng thái ở danh sách 1 dòng trên điện thoại (cùng ý nghĩa nhãn BADGE_DON)
const MAU_DON: Record<string, string> = { pending: "cam", received: "xanh", handed_over: "ok", damaged: "red", cancelled: "", qc_rejected: "red" };
export const BADGE_DON: Record<string, string> = { pending: "b-warn", received: "b-info", handed_over: "b-ok", damaged: "b-err", cancelled: "", qc_rejected: "b-err" };
const ttDon = (s: string) => STATUS_LABEL[s as BoxStatus] ?? s;

/**
 * DANH SÁCH ĐƠN HÀNG (14/12/2026 — chuyển sang khung 3T): bảng Excel dùng chung (lọc chọn nhiều / sắp xếp trên tiêu đề, Cột, Excel ở thanh trên).
 * Nạp 1.000 đơn mới nhất rồi lọc tại máy; ô tìm thanh trên lọc bảng, Enter = tìm trên máy chủ (đơn cũ hơn). ?status= (link cũ) → lọc sẵn cột Trạng thái.
 */
const DUONG_DAN_CT = (k: string) => `/shipments/${k}`;
export default function ShipmentList() {
  const xn = useXemNhanh(DUONG_DAN_CT); // 16/12/2026: bấm dòng → tấm xem nhanh bên phải (máy tính), điện thoại mở toàn màn
  const nav = useNavigate();
  const { user } = useAuth();
  const [sp] = useSearchParams();
  const [timMayChu, setTimMayChu] = useState("");
  const ds = useQuery({ queryKey: ["shipments-ds", timMayChu], queryFn: () => api.shipments.list({ q: timMayChu || undefined, limit: String(SO_DON) }) });
  const dong = (ds.data?.shipments ?? []) as DongDon[];

  useThanhTren({ tieuDe: "Đơn hàng", phu: timMayChu ? `Tìm trên máy chủ: “${timMayChu}”` : undefined, timEnter: (q) => setTimMayChu(q) }, [timMayChu]);

  const st = sp.get("status");
  const locMacDinh = useMemo(() => ({ ...locMienMacDinh(user?.mien), ...(st ? { box_status: [ttDon(st)] } : {}) }), [user?.mien, st]);

  const cot: CotBang<DongDon>[] = [
    { k: "order_code", l: "Mã đơn", t: "text", m: "title", v: (r) => r.export_slip_code || r.order_code, r: (r) => <MaCopy ma={r.export_slip_code || r.order_code} /> },
    { k: "box_status", l: "Trạng thái", t: "set", m: "badge", v: (r) => ttDon(r.box_status), r: (r) => <span className={`badge ${BADGE_DON[r.box_status] ?? ""}`}>{ttDon(r.box_status)}</span> },
    { k: "nguoi", l: "Người nhận / gửi", t: "text", m: "sub", v: (r) => r.receiver_name ?? r.sender_name ?? "" },
    { k: "updated_at", l: "Cập nhật", t: "date", m: "meta", v: (r) => gioVN(r.updated_at).slice(0, 10), r: (r) => gioVN(r.updated_at) },
    { k: "goods_received_at", l: "Kho nhận", t: "date", v: (r) => (r.goods_received_at ? gioVN(r.goods_received_at).slice(0, 10) : ""), r: (r) => (r.goods_received_at ? gioVN(r.goods_received_at) : "") },
    { k: "nguon", l: "Nguồn", t: "set", v: (r) => (r.source_type === "external_system" ? "Hệ ngoài" : "Kho nhập tay") },
    { k: "mien", l: "Khu vực", t: "set", v: (r) => r.mien ?? "" },
    { k: "order_code2", l: "Mã phiếu gốc", t: "text", v: (r) => r.order_code, r: (r) => <MaCopy ma={r.order_code} dam={false} /> },
    { k: "tracking_code", l: "Mã vận đơn", t: "text", v: (r) => r.tracking_code ?? "", r: (r) => <MaCopy ma={r.tracking_code} dam={false} hien={r.tracking_code ?? ""} /> },
    { k: "carrier_name", l: "ĐVVC", t: "set", v: (r) => r.carrier_name ?? "" },
    { k: "sender_name", l: "Người gửi", t: "text", v: (r) => tenGon(r.sender_name) },
    { k: "po_eo_code", l: "Mã PO / EO", t: "text", v: (r) => r.po_eo_code ?? "", r: (r) => <MaCopy ma={r.po_eo_code} dam={false} hien={r.po_eo_code ?? ""} /> },
    { k: "note", l: "Ghi chú", t: "text", v: (r) => r.note ?? "", r: (r) => <span className="o-gon" title={r.note ?? ""}>{r.note ?? ""}</span> },
  ];

  return (
    <div className="gd-p">
      {timMayChu && <div style={{ marginBottom: 10 }}><span className="chip qchip">Tìm trên máy chủ: “{timMayChu}”<button onClick={() => setTimMayChu("")} aria-label="Bỏ tìm">×</button></span></div>}
      {ds.isLoading ? <div className="empty">Đang tải…</div> : ds.isError ? <div className="note">{(ds.error as Error).message}</div> : (
        <BangDemo id="don-hang-ds" cot={cot} dong={dong} tieuDe="Đơn hàng" khoa={(r) => r.id} soDongTrang={[20, 50, 100, 200]}
          bam={(r, rs) => xn.moXem(r.id, rs.map((x) => x.id))} dangXem={xn.xem} tenFile="don-hang" anMacDinh={["order_code2", "carrier_name", "sender_name", "po_eo_code", "goods_received_at"]}
          locMacDinh={locMacDinh} trong={timMayChu ? "Không có đơn nào khớp trên máy chủ" : "Không có đơn hàng nào"}
          mDong={{ id: (r) => r.export_slip_code || r.order_code, ten: (r) => tenNguoi(tenGon(r.receiver_name ?? r.sender_name)), ngay: (r) => ngayNgan(r.updated_at),
            mau: (r) => MAU_DON[r.box_status] ?? "", tip: (r) => `${ttDon(r.box_status)} · ${tenGon(r.receiver_name ?? r.sender_name) ?? ""}` }} />
      )}
      {dong.length >= SO_DON && !timMayChu && <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Đang xem {SO_DON.toLocaleString("vi-VN")} đơn mới nhất — gõ mã vào ô tìm rồi Enter để tìm đơn cũ hơn trên máy chủ.</div>}
      <TamChiTiet mo={!!xn.xem} onDong={xn.dong} truoc={xn.truoc} sau={xn.sau} toanMan={xn.toanMan}>{xn.xem && <ShipmentDetail key={xn.xem} id={xn.xem} />}</TamChiTiet>
    </div>
  );
}
