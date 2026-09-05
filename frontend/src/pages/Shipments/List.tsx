import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Shipment } from "../../api/client";

const STATUS_LABEL: Record<string, string> = {
  pending: "Chờ nhận",
  received: "Đã nhận kho",
  handed_over: "Đã bàn giao",
  damaged: "Hư hỏng",
  cancelled: "Đã huỷ",
};

export default function ShipmentList() {
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");

  function load() {
    api.shipments.list({ status: status || undefined, q: q || undefined }).then((r) => setShipments(r.shipments));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  return (
    <div>
      <h2>Đơn hàng</h2>
      <div className="card">
        <div className="flex-row" style={{ marginBottom: 12 }}>
          <input
            placeholder="Tìm theo mã đơn, mã phiếu, người nhận..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
            style={{ maxWidth: 320 }}
          />
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 200 }}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button className="btn" onClick={load}>
            Lọc
          </button>
        </div>

        {!shipments ? (
          <p className="muted">Đang tải...</p>
        ) : shipments.length === 0 ? (
          <p className="muted">Không có đơn hàng nào.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Mã phiếu xuất kho</th>
                <th>Người gửi</th>
                <th>Người nhận</th>
                <th>Giao vận</th>
                <th>Trạng thái</th>
                <th>Cập nhật</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link to={`/shipments/${s.id}`}>{s.order_code}</Link>
                  </td>
                  <td>{s.export_slip_code ?? "-"}</td>
                  <td>{s.sender_name ?? "-"}</td>
                  <td>{s.receiver_name ?? "-"}</td>
                  <td>{s.carrier_name ?? "-"}</td>
                  <td>
                    <span className={`badge badge-${s.box_status}`}>{STATUS_LABEL[s.box_status]}</span>
                  </td>
                  <td>{new Date(s.updated_at).toLocaleString("vi-VN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
