import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type MonthlyReport } from "../api/client";
import { useAuth, hasPermission } from "../context/AuthContext";
import { STATUS_LABEL, STATUS_ORDER } from "../lib/shipmentStatus";
import { useThanhTren, useMayTinh } from "../gd/ThanhTren";
import { BangDemo, type CotBang } from "../gd/Bang";
import { Kpi, Thanh } from "../gd/Khoi";
import { tenGon } from "../lib/tenGon";

const GOODS_TYPE_LABEL: Record<string, string> = {
  may: "Máy",
  linh_kien: "Linh kiện",
  lan_lon: "Lẫn lộn",
  khong_xac_dinh: "Không xác định",
};
const MAU_TT: Record<string, string> = { pending: "#ff9500", received: "#0071e3", handed_over: "#2fb350", qc_rejected: "#af52de", damaged: "#ff3b30", cancelled: "#8e8e93" };

function formatHours(hours: number | null): string {
  if (hours == null) return "-";
  // 14/12/2026: làm tròn theo tổng phút trước (trước: 4,99 giờ → "4 giờ 60 phút")
  const tong = Math.round(hours * 60);
  if (tong < 60) return `${tong} phút`;
  const h = Math.floor(tong / 60);
  const m = tong % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

type DongPb = MonthlyReport["by_department"][number];
type DongDem = { k: string; ten: string; count: number };

/**
 * BÁO CÁO THÁNG (14/12/2026 — chuyển sang khung 3T): chọn tháng ở thanh trên (ô chọn chế độ — 1 giá trị), thẻ số gọn,
 * biểu đồ thanh có số theo trạng thái, các bảng tổng hợp = bảng Excel dùng chung (lọc / sắp / Excel). Tháng đã qua chốt cố định.
 */
export default function Reports() {
  const { user } = useAuth();
  const nav = useNavigate();
  const canView = hasPermission(user, "reports:view");
  const mayTinh = useMayTinh();
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState<string>("");
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canView) return;
    const currentMonth = new Date().toISOString().slice(0, 7);
    api.reports.months().then((r) => {
      setMonths(r.months.includes(currentMonth) ? r.months : [currentMonth, ...r.months]);
      setMonth(currentMonth);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView]);

  useEffect(() => {
    if (!month) return;
    setLoading(true);
    setError(null);
    api.reports
      .get(month)
      .then(setReport)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [month]);

  useThanhTren({
    tieuDe: "Báo cáo tháng",
    // máy tính: ô chọn tháng trên thanh trên; điện thoại: hàng viên thuốc cuộn ngang trong trang (thanh tiêu đề dính trên hẹp)
    sau: mayTinh && months.length > 0 ? (
      <select className="inp" aria-label="Chọn tháng" value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: "auto", minHeight: 32, padding: "4px 28px 4px 12px", fontSize: 13 }}>
        {months.map((m) => <option key={m} value={m}>Tháng {m.slice(5)}/{m.slice(0, 4)}</option>)}
      </select>
    ) : undefined,
  }, [month, months.join(","), mayTinh]);

  if (!canView) return <div className="gd-p"><div className="empty">Bạn không có quyền xem báo cáo.</div></div>;

  const cotPb: CotBang<DongPb>[] = [
    { k: "department_name", l: "Phòng ban", t: "set", m: "title" },
    { k: "ticket_count", l: "Số ticket", t: "num", al: "r", m: "amt" },
    { k: "avg_response_hours", l: "Phản hồi TB", t: "num", al: "r", m: "sub", v: (r) => (r.avg_response_hours == null ? null : Math.round(r.avg_response_hours * 10) / 10),
      r: (r) => formatHours(r.avg_response_hours), x: (r) => (r.avg_response_hours == null ? "" : Math.round(r.avg_response_hours * 10) / 10) },
  ];
  const cotDem = (ten: string): CotBang<DongDem>[] => [
    { k: "ten", l: ten, t: "text", m: "title" },
    { k: "count", l: "Số đơn", t: "num", al: "r", m: "amt" },
  ];
  const r = report;

  return (
    <div className="gd-p">
      {!mayTinh && months.length > 0 && (
        <div className="seg" style={{ overflowX: "auto", maxWidth: "100%", marginBottom: 10 }}>
          {months.map((m) => <button key={m} className={m === month ? "on" : ""} onClick={() => setMonth(m)}>{m.slice(5)}/{m.slice(0, 4)}</button>)}
        </div>
      )}
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>Tháng đã qua được chốt cố định; tháng hiện tại tính theo dữ liệu mới nhất.</div>
      {error && <div className="note" style={{ marginBottom: 12, background: "var(--coral-100,#ffe7e5)", color: "var(--coral-600,#d70015)" }}>{error}</div>}
      {(loading || !r) && !error && <div className="empty">Đang tải…</div>}

      {r && !loading && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 14 }}>
            <Kpi l="Tổng số đơn" v={r.total_orders.toLocaleString("vi-VN")} onClick={() => nav("/shipments")} />
            <Kpi l="Xử lý trung bình" v={formatHours(r.avg_processing_hours)} />
            {STATUS_ORDER.filter((s) => s !== "qc_rejected" || (r.status_counts[s] ?? 0) > 0).map((s) => (
              <Kpi key={s} l={STATUS_LABEL[s]} v={(r.status_counts[s] ?? 0).toLocaleString("vi-VN")}
                cls={(s === "damaged" || s === "qc_rejected") && r.status_counts[s] ? "red" : s === "pending" && r.status_counts[s] ? "cam" : ""}
                onClick={() => nav(`/shipments?status=${s}`)} />
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 14, marginBottom: 14 }}>
            <div className="card" style={{ minWidth: 0 }}>
              <div className="fhead"><h3>Đơn theo trạng thái</h3></div>
              <Thanh ds={STATUS_ORDER.map((s) => ({ l: STATUS_LABEL[s], v: r.status_counts[s] ?? 0, c: MAU_TT[s] }))} />
            </div>
            <div className="card" style={{ minWidth: 0, overflowX: "auto" }}>
              <div className="fhead"><h3>Theo phòng ban (ticket bàn giao)</h3></div>
              <BangDemo id="bc-phong-ban" cot={cotPb} dong={r.by_department} tieuDe="Theo phòng ban" khoa={(x) => x.department_id} tenFile={`bao-cao-phong-ban-${r.month}`} trong="Không có dữ liệu" />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 14 }}>
            <div className="card" style={{ minWidth: 0, overflowX: "auto" }}>
              <div className="fhead"><h3>Theo người gửi</h3></div>
              <BangDemo id="bc-nguoi-gui" cot={cotDem("Người gửi")} dong={r.by_sender.map((x) => ({ k: x.sender_name, ten: tenGon(x.sender_name), count: x.count }))} tieuDe="Người gửi"
                khoa={(x) => x.k} lenTren={false} soDongTrang={[10, 20, 50]} tenFile={`bao-cao-nguoi-gui-${r.month}`} trong="Không có dữ liệu" />
            </div>
            <div className="card" style={{ minWidth: 0, overflowX: "auto" }}>
              <div className="fhead"><h3>Theo đối tác</h3></div>
              <BangDemo id="bc-doi-tac" cot={cotDem("Đối tác")} dong={r.by_partner.map((x) => ({ k: x.partner_id, ten: x.partner_name, count: x.count }))} tieuDe="Đối tác"
                khoa={(x) => x.k} lenTren={false} tenFile={`bao-cao-doi-tac-${r.month}`} trong="Không có dữ liệu" />
            </div>
            <div className="card" style={{ minWidth: 0, overflowX: "auto" }}>
              <div className="fhead"><h3>Theo loại hàng hoá</h3></div>
              <BangDemo id="bc-loai-hang" cot={cotDem("Loại hàng")} dong={r.by_goods_type.map((x) => ({ k: x.goods_type, ten: GOODS_TYPE_LABEL[x.goods_type] ?? x.goods_type, count: x.count }))} tieuDe="Loại hàng"
                khoa={(x) => x.k} lenTren={false} tenFile={`bao-cao-loai-hang-${r.month}`} trong="Không có dữ liệu" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
