import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  api,
  type Shipment,
  type ShipmentEvent,
  type Attachment,
  type ShipmentItem,
  type HandoverTicket,
  type Department,
  type DeliveryMethod,
} from "../../api/client";
import { useAuth, hasPermission } from "../../context/AuthContext";

const STATUS_LABEL: Record<string, string> = {
  pending: "Chờ nhận",
  received: "Đã nhận kho",
  handed_over: "Đã bàn giao",
  damaged: "Hư hỏng",
  cancelled: "Đã huỷ",
};

const EVENT_LABEL: Record<string, string> = {
  created: "Tiếp nhận thông tin đơn hàng",
  received: "Kho xác nhận nhận hàng",
  ticket_created: "Tạo ticket bàn giao",
  ticket_response: "Phòng ban phản hồi ticket",
  photo_uploaded: "Tải ảnh lên Drive",
  status_changed: "Thay đổi trạng thái",
};

const GOODS_TYPE_LABEL: Record<string, string> = {
  may: "Máy",
  linh_kien: "Linh kiện",
  lan_lon: "Lẫn lộn",
  khong_xac_dinh: "Không xác định",
};

const CONDITION_LABEL: Record<string, string> = {
  cu: "Cũ",
  moi: "Mới",
  xac: "Xác",
  khong_xac_dinh: "Không xác định",
};

const DELIVERY_METHOD_LABEL: Record<string, string> = {
  xe: "Xe",
  ship: "Ship",
  ktv_truc_tiep: "KTV trực tiếp",
  khac: "Khác",
};

const TICKET_STATUS_LABEL: Record<string, string> = {
  pending: "Chờ phản hồi",
  acknowledged: "Đã xác nhận",
  rejected: "Từ chối",
  delivered: "Đã giao xong",
};
const TICKET_STATUS_BADGE: Record<string, string> = {
  pending: "pending",
  acknowledged: "received",
  rejected: "damaged",
  delivered: "handed_over",
};

export default function ShipmentDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [events, setEvents] = useState<ShipmentEvent[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [items, setItems] = useState<ShipmentItem[]>([]);
  const [tickets, setTickets] = useState<HandoverTicket[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [ticketForm, setTicketForm] = useState<{ departmentId: string; deliveryMethod: DeliveryMethod; trackingCode: string; expectedDeliveryAt: string }>({
    departmentId: "",
    deliveryMethod: "xe",
    trackingCode: "",
    expectedDeliveryAt: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function load() {
    if (!id) return;
    api.shipments.get(id).then((r) => {
      setShipment(r.shipment);
      setEvents(r.events);
      setAttachments(r.attachments);
      setItems(r.items);
      setTickets(r.tickets);
    });
  }

  useEffect(() => {
    load();
    api.departments.list().then((r) => setDepartments(r.departments));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleReceive() {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await api.shipments.receive(id);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!id || !ticketForm.departmentId) return;
    setBusy(true);
    setError(null);
    try {
      await api.shipments.createTicket(id, {
        departmentId: ticketForm.departmentId,
        deliveryMethod: ticketForm.deliveryMethod,
        trackingCode: ticketForm.trackingCode || undefined,
        expectedDeliveryAt: ticketForm.expectedDeliveryAt || undefined,
      });
      setTicketForm({ departmentId: "", deliveryMethod: "xe", trackingCode: "", expectedDeliveryAt: "" });
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRespondTicket(ticketId: string, responseStatus: "acknowledged" | "rejected" | "delivered") {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await api.shipments.respondTicket(id, ticketId, { responseStatus });
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(file: File) {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await api.shipments.uploadPhoto(id, file);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!shipment) return <p className="muted">Đang tải...</p>;

  const canReceive = hasPermission(user, "shipments:receive") && shipment.box_status === "pending";
  const canCreateTicket = hasPermission(user, "shipments:handover") && shipment.box_status !== "pending";
  const canRespondTicket = hasPermission(user, "shipments:respond");
  const canPhoto = hasPermission(user, "shipments:photo");
  const isManual = shipment.source_type === "manual_receiving";

  return (
    <div>
      <h2>
        Đơn {shipment.order_code}{" "}
        <span className={`badge badge-${shipment.box_status}`}>{STATUS_LABEL[shipment.box_status]}</span>{" "}
        <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>
          {isManual ? "· Nhận tại bến xe / shipper" : "· Từ hệ thống ngoài"}
        </span>
      </h2>
      {error && <p className="error-text">{error}</p>}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Thông tin đơn</h3>
        <table>
          <tbody>
            {shipment.export_slip_code && <tr><th>Mã phiếu xuất kho</th><td>{shipment.export_slip_code}</td></tr>}
            <tr><th>Người gửi</th><td>{shipment.sender_name ?? "-"}</td></tr>
            {!isManual && <tr><th>Người nhận</th><td>{shipment.receiver_name ?? "-"}</td></tr>}
            {!isManual && <tr><th>Địa chỉ nhận</th><td>{shipment.receiver_address ?? "-"}</td></tr>}
            {!isManual && <tr><th>SĐT nhận</th><td>{shipment.receiver_phone ?? "-"}</td></tr>}
            {!isManual && <tr><th>Đơn vị giao vận</th><td>{shipment.carrier_name ?? "-"}</td></tr>}
            {isManual && <tr><th>Loại hàng</th><td>{shipment.goods_type ? GOODS_TYPE_LABEL[shipment.goods_type] : "-"}</td></tr>}
            {isManual && <tr><th>Tình trạng</th><td>{shipment.item_condition ? CONDITION_LABEL[shipment.item_condition] : "-"}</td></tr>}
            {isManual && <tr><th>Mã vận đơn</th><td>{shipment.tracking_code ?? "-"}</td></tr>}
            {isManual && shipment.po_eo_code && <tr><th>Mã PO/EO</th><td>{shipment.po_eo_code}</td></tr>}
            {isManual && shipment.request_code && <tr><th>Mã yêu cầu</th><td>{shipment.request_code}</td></tr>}
            {isManual && shipment.inquiry_code && <tr><th>Mã truy vấn</th><td>{shipment.inquiry_code}</td></tr>}
            {isManual && shipment.shipping_cost != null && <tr><th>Chi phí vận chuyển</th><td>{shipment.shipping_cost.toLocaleString("vi-VN")} đ</td></tr>}
            {shipment.note && <tr><th>Ghi chú</th><td>{shipment.note}</td></tr>}
            {shipment.slip_created_at && <tr><th>Ngày tạo phiếu</th><td>{new Date(shipment.slip_created_at).toLocaleString("vi-VN")}</td></tr>}
            <tr><th>Ngày giờ nhận thông tin</th><td>{new Date(shipment.info_received_at).toLocaleString("vi-VN")}</td></tr>
            <tr><th>Ngày giờ kho thực nhận</th><td>{shipment.goods_received_at ? new Date(shipment.goods_received_at).toLocaleString("vi-VN") : "-"}</td></tr>
          </tbody>
        </table>
      </div>

      {items.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Chi tiết hàng hóa bên trong</h3>
          <table>
            <thead><tr><th>Tên hàng</th><th>Số lượng</th><th>Đơn vị</th><th>Ghi chú</th></tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}><td>{it.item_name}</td><td>{it.quantity}</td><td>{it.unit ?? "-"}</td><td>{it.note ?? "-"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Thao tác</h3>
        <div className="flex-row" style={{ flexWrap: "wrap" }}>
          {canReceive && (
            <button className="btn btn-primary" disabled={busy} onClick={handleReceive}>
              Xác nhận đã nhận hàng
            </button>
          )}
          {canPhoto && (
            <label className="btn">
              Tải ảnh lên Drive
              <input
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
              />
            </label>
          )}
          {!canReceive && !canPhoto && <p className="muted">Không có thao tác khả dụng cho vai trò của bạn ở trạng thái hiện tại.</p>}
        </div>
      </div>

      {canCreateTicket && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Tạo ticket bàn giao</h3>
          <form onSubmit={handleCreateTicket} className="flex-row" style={{ flexWrap: "wrap" }}>
            <select
              value={ticketForm.departmentId}
              onChange={(e) => setTicketForm({ ...ticketForm, departmentId: e.target.value })}
              style={{ maxWidth: 200 }}
              required
            >
              <option value="">Chọn phòng ban</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select
              value={ticketForm.deliveryMethod}
              onChange={(e) => setTicketForm({ ...ticketForm, deliveryMethod: e.target.value as DeliveryMethod })}
              style={{ maxWidth: 160 }}
            >
              {Object.entries(DELIVERY_METHOD_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <input
              placeholder="Mã vận đơn (nếu có)"
              value={ticketForm.trackingCode}
              onChange={(e) => setTicketForm({ ...ticketForm, trackingCode: e.target.value })}
              style={{ maxWidth: 160 }}
            />
            <input
              type="datetime-local"
              value={ticketForm.expectedDeliveryAt}
              onChange={(e) => setTicketForm({ ...ticketForm, expectedDeliveryAt: e.target.value })}
              style={{ maxWidth: 200 }}
              title="Thời gian dự kiến giao hàng"
            />
            <button className="btn btn-primary" disabled={busy || !ticketForm.departmentId}>Tạo ticket</button>
          </form>
        </div>
      )}

      {tickets.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Ticket bàn giao</h3>
          <table>
            <thead>
              <tr><th>Phòng ban</th><th>Phương thức</th><th>Giờ dự kiến giao</th><th>Trạng thái phản hồi</th><th></th></tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td>{t.department_name}</td>
                  <td>{DELIVERY_METHOD_LABEL[t.delivery_method]}</td>
                  <td>{t.expected_delivery_at ? new Date(t.expected_delivery_at).toLocaleString("vi-VN") : "-"}</td>
                  <td><span className={`badge badge-${TICKET_STATUS_BADGE[t.response_status]}`}>{TICKET_STATUS_LABEL[t.response_status]}</span></td>
                  <td className="flex-row">
                    {t.response_status === "pending" && canRespondTicket && (
                      <>
                        <button className="btn" disabled={busy} onClick={() => handleRespondTicket(t.id, "acknowledged")}>Ghi nhận đã xác nhận</button>
                        <button className="btn" disabled={busy} onClick={() => handleRespondTicket(t.id, "rejected")}>Ghi nhận từ chối</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Ảnh đính kèm (Google Drive)</h3>
          <ul>
            {attachments.map((a) => (
              <li key={a.id}>
                <a href={a.drive_view_url ?? "#"} target="_blank" rel="noreferrer">
                  {a.file_name}
                </a>{" "}
                <span className="muted">{new Date(a.created_at).toLocaleString("vi-VN")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Lịch sử</h3>
        <ul className="timeline">
          {events.map((e) => (
            <li key={e.id}>
              <strong>{EVENT_LABEL[e.event_type] ?? e.event_type}</strong>{" "}
              <span className="muted">{new Date(e.created_at).toLocaleString("vi-VN")}</span>
              {e.actor_label && <div className="muted">{e.actor_label}</div>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
