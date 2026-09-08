import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Shipment } from "../api/client";
import { useAuth, hasPermission } from "../context/AuthContext";
import { STATUS_LABEL, STATUS_ORDER, StatusIcon } from "../lib/shipmentStatus";

export default function Dashboard() {
  const { user } = useAuth();
  const [shipments, setShipments] = useState<Shipment[] | null>(null);

  // Chỉ dùng để đếm số lượng theo trạng thái cho các thẻ dưới đây — xem danh sách
  // chi tiết/tìm kiếm thì bấm sang trang "Đơn hàng" (tránh trùng lặp 2 nơi cùng liệt kê).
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

      <div className="stat-tiles">
        {STATUS_ORDER.map((s) => (
          <Link key={s} to={`/shipments?status=${s}`} className="stat-tile">
            <StatusIcon status={s} />
            <div>
              <div className="stat-tile-value">{counts[s] ?? 0}</div>
              <div className="stat-tile-label">{STATUS_LABEL[s]}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
