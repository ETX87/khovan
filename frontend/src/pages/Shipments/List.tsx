import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Shipment } from "../../api/client";
import { STATUS_LABEL, STATUS_ORDER, StatusIcon } from "../../lib/shipmentStatus";

export default function ShipmentList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const status = searchParams.get("status") ?? "";
  const [q, setQ] = useState("");

  function setStatus(s: string) {
    setSearchParams(s ? { status: s } : {});
  }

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

      <input
        placeholder="Tìm theo mã đơn, mã phiếu, người nhận..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && load()}
        style={{ marginBottom: 12 }}
      />

      <div className="status-pills">
        <button className={`status-pill ${status === "" ? "active" : ""}`} onClick={() => setStatus("")}>
          Tất cả
        </button>
        {STATUS_ORDER.map((s) => (
          <button key={s} className={`status-pill ${status === s ? "active" : ""}`} onClick={() => setStatus(s)}>
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      {!shipments ? (
        <p className="muted">Đang tải...</p>
      ) : shipments.length === 0 ? (
        <p className="muted">Không có đơn hàng nào.</p>
      ) : (
        <div>
          {shipments.map((s) => (
            <Link key={s.id} to={`/shipments/${s.id}`} className="order-card">
              <StatusIcon status={s.box_status} />
              <div className="order-card-body">
                <div className="order-card-top">
                  <span className="order-card-code">{s.order_code}</span>
                  <span className={`badge badge-${s.box_status}`}>{STATUS_LABEL[s.box_status as keyof typeof STATUS_LABEL]}</span>
                </div>
                <div className="order-card-meta">
                  {s.receiver_name ?? s.sender_name ?? "-"}
                  {s.export_slip_code ? ` · Phiếu ${s.export_slip_code}` : ""}
                </div>
                <div className="order-card-date">{new Date(s.updated_at).toLocaleString("vi-VN")}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
