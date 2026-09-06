import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Shipment } from "../api/client";
import { useAuth, hasPermission } from "../context/AuthContext";

const STATUS_LABEL: Record<string, string> = {
  pending: "Chờ nhận",
  received: "Đã nhận kho",
  handed_over: "Đã bàn giao",
  damaged: "Hư hỏng",
  cancelled: "Đã huỷ",
};

export default function Dashboard() {
  const { user } = useAuth();
  const [shipments, setShipments] = useState<Shipment[] | null>(null);

  useEffect(() => {
    api.shipments.list({}).then((r) => setShipments(r.shipments));
  }, []);

  const counts = (shipments ?? []).reduce<Record<string, number>>((acc, s) => {
    acc[s.box_status] = (acc[s.box_status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <h2>Tổng quan</h2>

      {hasPermission(user, "shipments:receive") && (
        <Link to="/shipments/receive?scan=1" className="quick-receive-card">
          <span className="quick-receive-card-icon">📷</span>
          <span>
            <strong>Quét / nhập nhanh mã nhận hàng</strong>
            <span className="muted" style={{ display: "block", fontSize: 12.5 }}>
              Mở thẳng camera hoặc ô nhập mã — dùng khi vừa nhận kiện hàng mới
            </span>
          </span>
        </Link>
      )}

      <div className="card" style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
        {Object.entries(STATUS_LABEL).map(([key, label]) => (
          <div key={key} style={{ minWidth: 140 }}>
            <div className="muted">{label}</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{counts[key] ?? 0}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Đơn hàng mới nhất</h3>
        {!shipments ? (
          <p className="muted">Đang tải...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Người gửi</th>
                <th>Người nhận</th>
                <th>Trạng thái</th>
                <th>Nhận thông tin lúc</th>
              </tr>
            </thead>
            <tbody>
              {shipments.slice(0, 10).map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link to={`/shipments/${s.id}`}>{s.order_code}</Link>
                  </td>
                  <td>{s.sender_name ?? "-"}</td>
                  <td>{s.receiver_name ?? "-"}</td>
                  <td>
                    <span className={`badge badge-${s.box_status}`}>{STATUS_LABEL[s.box_status]}</span>
                  </td>
                  <td>{new Date(s.info_received_at).toLocaleString("vi-VN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
