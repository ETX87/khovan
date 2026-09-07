import { useEffect, useState } from "react";
import { api, type MonthlyReport } from "../api/client";
import { useAuth, hasPermission } from "../context/AuthContext";
import { STATUS_LABEL, STATUS_ORDER, StatusIcon } from "../lib/shipmentStatus";

const GOODS_TYPE_LABEL: Record<string, string> = {
  may: "Máy",
  linh_kien: "Linh kiện",
  lan_lon: "Lẫn lộn",
  khong_xac_dinh: "Không xác định",
};

function formatHours(hours: number | null): string {
  if (hours == null) return "-";
  if (hours < 1) return `${Math.round(hours * 60)} phút`;
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

export default function Reports() {
  const { user } = useAuth();
  const canView = hasPermission(user, "reports:view");
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState<string>("");
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [senderFilter, setSenderFilter] = useState("");
  const [goodsFilter, setGoodsFilter] = useState("");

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
    setSenderFilter("");
    setGoodsFilter("");
    api.reports
      .get(month)
      .then(setReport)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [month]);

  if (!canView) return <p className="muted">Bạn không có quyền xem báo cáo.</p>;

  return (
    <div>
      <h2>Báo cáo</h2>
      <p className="muted">Số liệu tổng hợp theo từng tháng — các tháng đã qua được chốt cố định, tháng hiện tại tính theo dữ liệu mới nhất.</p>

      <div className="field" style={{ maxWidth: 220 }}>
        <label>Chọn tháng</label>
        <select value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      {error && <p className="error-text">{error}</p>}
      {loading && <p className="muted">Đang tải...</p>}

      {report && !loading && (
        <>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>
              Tổng số đơn: {report.total_orders} · Thời gian xử lý trung bình: {formatHours(report.avg_processing_hours)}
            </h3>
            <div className="stat-tiles">
              {STATUS_ORDER.map((s) => (
                <div key={s} className="stat-tile">
                  <StatusIcon status={s} />
                  <div>
                    <div className="stat-tile-value">{report.status_counts[s] ?? 0}</div>
                    <div className="stat-tile-label">{STATUS_LABEL[s]}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Theo đối tác</h3>
            {report.by_partner.length === 0 ? (
              <p className="muted">Không có dữ liệu.</p>
            ) : (
              <table>
                <thead><tr><th>Đối tác</th><th>Số đơn</th></tr></thead>
                <tbody>
                  {report.by_partner.map((p) => (
                    <tr key={p.partner_id}><td>{p.partner_name}</td><td>{p.count}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Theo phòng ban (ticket bàn giao)</h3>
            {report.by_department.length === 0 ? (
              <p className="muted">Không có dữ liệu.</p>
            ) : (
              <table>
                <thead><tr><th>Phòng ban</th><th>Số ticket</th><th>Thời gian phản hồi TB</th></tr></thead>
                <tbody>
                  {report.by_department.map((d) => (
                    <tr key={d.department_id}>
                      <td>{d.department_name}</td>
                      <td>{d.ticket_count}</td>
                      <td>{formatHours(d.avg_response_hours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Theo người gửi / loại hàng hóa</h3>
            <div className="flex-row" style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
              <div className="field" style={{ flex: 1, minWidth: 200 }}>
                <label>Người gửi</label>
                <select value={senderFilter} onChange={(e) => setSenderFilter(e.target.value)}>
                  <option value="">-- Tất cả --</option>
                  {report.by_sender.map((s) => (
                    <option key={s.sender_name} value={s.sender_name}>{s.sender_name} ({s.count})</option>
                  ))}
                </select>
                {senderFilter && (
                  <p className="muted" style={{ marginTop: 6 }}>
                    {senderFilter}: {report.by_sender.find((s) => s.sender_name === senderFilter)?.count ?? 0} đơn
                  </p>
                )}
              </div>
              <div className="field" style={{ flex: 1, minWidth: 200 }}>
                <label>Loại hàng hóa</label>
                <select value={goodsFilter} onChange={(e) => setGoodsFilter(e.target.value)}>
                  <option value="">-- Tất cả --</option>
                  {report.by_goods_type.map((g) => (
                    <option key={g.goods_type} value={g.goods_type}>{GOODS_TYPE_LABEL[g.goods_type] ?? g.goods_type} ({g.count})</option>
                  ))}
                </select>
                {goodsFilter && (
                  <p className="muted" style={{ marginTop: 6 }}>
                    {GOODS_TYPE_LABEL[goodsFilter] ?? goodsFilter}: {report.by_goods_type.find((g) => g.goods_type === goodsFilter)?.count ?? 0} đơn
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
