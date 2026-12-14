import { useEffect, useState } from "react";
import { tenGon } from "../../lib/tenGon";
import { useParams } from "react-router-dom";
import {
  api,
  type Shipment,
  type ShipmentEvent,
  type Attachment,
  type ShipmentItem,
  type HandoverTicket,
  type DeliveryMethod,
} from "../../api/client";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { STATUS_LABEL, StatusIcon } from "../../lib/shipmentStatus";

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
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [ticketForm, setTicketForm] = useState<{ departmentId: string; deliveryMethod: DeliveryMethod; trackingCode: string; expectedDeliveryAt: string }>({
    departmentId: "",
    deliveryMethod: "xe",
    trackingCode: "",
    expectedDeliveryAt: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trackingInput, setTrackingInput] = useState("");
  const [ketThucNote, setKetThucNote] = useState("");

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
    api.departments.options().then((r) => setDepartments(r.departments));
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

  // Hành động Kho cho các luồng không đi qua "Nhận hàng" (trả bảo hành TR-, xuất kho
  // thường PXK-) — nguyên tắc "Kho chỉ thao tác qua app kho vận": bấm ở đây, khovan
  // gọi ngược API hệ gốc, chỉ cập nhật cục bộ SAU KHI hệ gốc xác nhận thành công.
  async function handleExternalAction(action: "dong_goi" | "gui" | "dang_gui_ktv" | "hang_tru_kho" | "kho_da_ket_thuc" | "ket_thuc_khong_gui") {
    if (!id) return;
    if ((action === "gui" || action === "dang_gui_ktv") && !trackingInput.trim()) {
      setError("Thiếu mã vận đơn");
      return;
    }
    // "Kho xác nhận hộ" là hành động THAY cho người nhận thật (KTV/đối tác) khi họ không phản
    // hồi — bắt buộc cảnh báo trước khi bấm, tránh dùng nhầm thay cho luồng xác nhận bình thường.
    if (action === "kho_da_ket_thuc") {
      const confirmed = window.confirm(
        "Đây là xác nhận THAY cho người nhận (KTV/đối tác) — chỉ dùng khi họ không phản hồi xác nhận đã nhận hàng.\n\nBạn có chắc chắn muốn xác nhận hộ không?"
      );
      if (!confirmed) return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.shipments.externalAction(id, {
        action,
        tracking_code: trackingInput.trim() || undefined,
        photos: action === "dong_goi" ? attachments.map((a) => a.drive_view_url).filter((u): u is string => !!u) : undefined,
        note: action === "ket_thuc_khong_gui" ? ketThucNote.trim() || undefined : undefined,
      });
      setTrackingInput("");
      setKetThucNote("");
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!shipment) return <p className="muted">Đang tải...</p>;

  const canCreateTicket = hasPermission(user, "shipments:handover") && shipment.box_status !== "pending";
  const canRespondTicket = hasPermission(user, "shipments:respond");
  const canPhoto = hasPermission(user, "shipments:photo");
  const isManual = shipment.source_type === "manual_receiving";

  // Nguyên tắc "Kho chỉ thao tác qua app kho vận" — nhận diện luồng nguồn qua tiền tố
  // mã đơn để hiện đúng bộ nút hành động (xem lib/orderPrefix.ts bên backend, đối
  // chiếu logic tương đương ở đây vì frontend không gọi lại thư viện đó được).
  const orderPrefix = shipment.order_code.split("-")[0]?.toUpperCase();
  // linh-kien-app đổi tiền tố PXK chung thành riêng theo loai_don (2026-09-09): PMH-/PCN-/
  // PTL- thay cho "PXK-" dùng chung trước đó - coi cả 4 la "họ PXK" (khớp isPxkPrefix() bên
  // backend lib/orderPrefix.ts) để không lệch với đơn tạo trước/sau thời điểm đổi.
  const isPxkPrefix = orderPrefix === "PXK" || orderPrefix === "PMH" || orderPrefix === "PCN" || orderPrefix === "PTL";
  let loaiDon: string | null = null;
  // work_url (thêm 2026-09-09, phan hoi "các API bắn sang kho vận bh đều kèm URL công việc") - link
  // truc tiep toi dung PXK/dong tra hang tren he goc (linh-kien-app), cho phep Kho bam vao xu ly/xac
  // nhan THANG tren do thay vi qua nut trong khovan - xem lib/khovanPushClient.ts ben linh-kien-app.
  let workUrl: string | null = null;
  try {
    const senderInfo = shipment.sender_info ? JSON.parse(shipment.sender_info) : null;
    loaiDon = senderInfo?.loai_don ?? null;
    workUrl = senderInfo?.work_url ?? null;
    // Chi chap nhan link http(s) - he ngoai gui gi cung hien thanh nut bam, nen chan cac
    // scheme khac (javascript:, data:...) de khong chay ma la khi Kho bam vao.
    if (typeof workUrl !== "string" || !/^https?:\/\//i.test(workUrl.trim())) workUrl = null;
  } catch {
    loaiDon = null;
    workUrl = null;
  }
  // TAM AN (chot 2026-09-10): du an doi huong sang mo hinh "trung gian tiep nhan thong tin" -
  // khovan KHONG con tu doi trang thai/goi API sang he goc nua; Kho xu ly truc tiep tren he
  // goc (qua link "Mo & xu ly tren he goc" phia tren, dung workUrl) roi he goc tu bao trang
  // thai nguoc lai. CHI ap dung cho ho PXK (linh-kien-app) VA TRA- (Luong C) - 2 luong nay DA
  // co work_url + bao nguoc (buildWorkUrl/notifyPxkAdvancedViaApp/notifyTraHangReceivedViaApp
  // ben khovanPushClient.ts cua linh-kien-app). BH- va TR- (bao hanh, he suachua) CHUA duoc
  // nang cap tuong tu (khovanPushClient.ts ben gui-bao-hanh-linh-kien van la ham pushBoxToKhovan
  // cu, khong co work_url) - GIU NGUYEN nut cu cho 2 luong nay, neu khong Kho se khong con cach
  // nao xu ly (khong nut, khong link) - chot voi nguoi dung 2026-09-10. Giu nguyen logic + API cu
  // (external-action, receive callback) - CHUA xoa - chi tam an phan da co the thay bang link.
  const isBhPrefix = orderPrefix === "BH";
  const isTrPrefix = orderPrefix === "TR"; // tra bao hanh (suachua) - khac "TRA-" (Luong C, linh-kien-app)
  const PXK_FAMILY_MIGRATED_TO_LINK = true; // vẫn chặn nút "Nhận hàng" cũ cho họ PXK / TRA- (nhận hàng trả đã chuyển sang Giao nhận ở GĐ1)
  // GĐ2 (10/12/2026, KE_HOACH_GD2.md): Kho GỬI họ PXK ngay trên khovan (màn Gửi đi) → bỏ tạm ẩn riêng nút gửi đi; link hệ gốc giữ làm dự phòng.
  const PXK_GUI_DI_TREN_KHOVAN = true;

  // TR- (trả bảo hành) và PXK- xuất thường (loai_don khác 'tra_hang') là luồng Kho GỬI đi,
  // không có bước "nhận hàng" (khớp guard ở backend routes/shipments.ts POST /:id/receive) —
  // ẩn nút "Xác nhận đã nhận hàng" để không lỡ bấm nhầm rồi mất luôn nút hành động đúng.
  const isOutboundOnlyFlow = isTrPrefix || (isPxkPrefix && loaiDon !== "tra_hang");
  const canReceive =
    hasPermission(user, "shipments:receive") &&
    shipment.box_status === "pending" &&
    (isManual || isBhPrefix || (!PXK_FAMILY_MIGRATED_TO_LINK && !isOutboundOnlyFlow));
  // canHandover rieng cho TR- (suachua, CHUA migrate - giu nut cu) va PXK- (linh-kien-app, DA
  // migrate - an nut, dung link work_url o tren thay the).
  const canHandoverTr = hasPermission(user, "shipments:handover") && shipment.box_status === "pending";
  const canHandoverPxk = PXK_GUI_DI_TREN_KHOVAN && hasPermission(user, "shipments:handover") && shipment.box_status === "pending";
  const showTraBhActions = canHandoverTr && isTrPrefix;
  const showPxkActions = canHandoverPxk && isPxkPrefix && loaiDon !== "tra_hang";

  // "Kho xác nhận hộ" (Kho tự xác nhận thay người nhận khi họ không phản hồi) — chuẩn hoá
  // 2026-09-08: áp dụng cho CẢ TR- lẫn PXK- (trước đây chỉ có PXK-). Vẫn hiện dù đơn đã "Đã
  // bàn giao" (box_status không đổi thêm ở bước này), chỉ ẩn nếu chưa từng gửi đi hoặc đã
  // xác nhận hộ rồi.
  const externalActionsDone = new Set(
    events
      .filter((e) => e.event_type === "external_action")
      .map((e) => {
        try {
          return (JSON.parse(e.data ?? "{}") as { action?: string }).action;
        } catch {
          return undefined;
        }
      })
  );
  const showKhoDaKetThucPxk =
    PXK_GUI_DI_TREN_KHOVAN &&
    hasPermission(user, "shipments:handover") &&
    isPxkPrefix &&
    loaiDon !== "tra_hang" &&
    externalActionsDone.has("dang_gui_ktv") &&
    !externalActionsDone.has("kho_da_ket_thuc");
  const showKhoDaKetThucTra =
    hasPermission(user, "shipments:handover") &&
    isTrPrefix &&
    externalActionsDone.has("gui") &&
    !externalActionsDone.has("kho_da_ket_thuc");
  const showKhoDaKetThuc = showKhoDaKetThucPxk || showKhoDaKetThucTra;
  // "Xác nhận kết thúc (không gửi hàng)" — chuẩn hoá 2026-09-08: gộp 2 hành động cũ ("trừ
  // kho"/"kết thúc") thành 1, áp dụng cho CẢ TR- lẫn PXK- ở đúng bước trước khi gửi.
  const showKetThucKhongGui = showTraBhActions || showPxkActions;
  // "Đóng gói" — chuẩn hoá 2026-09-08: PXK- vừa được bổ sung endpoint tương đương bên
  // linh-kien-app, hiện cùng bước với TR- (trước khi gửi).
  const showDongGoi = showTraBhActions || showPxkActions;

  return (
    <div>
      <h2 className="flex-row" style={{ alignItems: "center" }}>
        <StatusIcon status={shipment.box_status} />
        Đơn {shipment.export_slip_code || shipment.order_code}{" "}
        <span className={`badge badge-${shipment.box_status}`}>{STATUS_LABEL[shipment.box_status]}</span>{" "}
        <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>
          {isManual ? "· Nhận tại bến xe / shipper" : "· Từ hệ thống ngoài"}
        </span>
      </h2>
      {error && <p className="error-text">{error}</p>}

      {workUrl && (
        // "Mở link công việc" (thêm 2026-09-09) - mở TAB MỚI (không phải cùng tab) để không cần tự
        // cache/khôi phục vị trí đang xem dở ở đây khi Kho bấm "quay lại" — tab khovan này giữ nguyên
        // y hệt trạng thái, chỉ cần đóng tab kia hoặc chuyển tab lại là xong.
        <a href={workUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary" style={{ display: "inline-flex", marginBottom: 12 }}>
          ↗ Mở & xử lý trên hệ gốc
        </a>
      )}

      {(shipment.receiver_name || shipment.receiver_phone || shipment.receiver_address) && (
        <div className="card contact-card">
          <div className="contact-card-avatar">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="2" />
              <path d="M5 20c0-3.31 3.13-6 7-6s7 2.69 7 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="contact-card-info">
            <div className="contact-card-name">{shipment.receiver_name ?? "Chưa có tên người nhận"}</div>
            {shipment.receiver_address && <div className="muted contact-card-address">{shipment.receiver_address}</div>}
            {shipment.receiver_phone && <div className="muted">{shipment.receiver_phone}</div>}
          </div>
          {shipment.receiver_phone && (
            <a className="call-btn" href={`tel:${shipment.receiver_phone}`} aria-label="Gọi khách hàng">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M6.6 10.8c1.4 2.8 3.8 5.2 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.5 2.4.8 3.6.8.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.2c.6 0 1 .4 1 1 0 1.3.2 2.5.8 3.6.2.3.1.7-.2 1L6.6 10.8Z"
                  stroke="currentColor" strokeWidth="0" fill="currentColor"
                />
              </svg>
            </a>
          )}
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Thông tin đơn</h3>
        <table>
          <tbody>
            <tr><th>Người gửi</th><td>{shipment.sender_name ?? "-"}</td></tr>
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
          {showDongGoi && (
            <button className="btn" disabled={busy} onClick={() => handleExternalAction("dong_goi")}>
              Đóng gói (gửi {attachments.length} ảnh đã tải cho hệ gốc)
            </button>
          )}
          {showKhoDaKetThuc && (
            <button className="btn" disabled={busy} onClick={() => handleExternalAction("kho_da_ket_thuc")}>
              Kho xác nhận hộ (người nhận không phản hồi)
            </button>
          )}
          {!canReceive && !canPhoto && !showTraBhActions && !showPxkActions && !showKhoDaKetThuc && (
            <p className="muted">
              {workUrl
                ? "Đơn này xử lý trực tiếp trên hệ gốc — bấm nút \"Mở & xử lý trên hệ gốc\" ở trên."
                : "Không có thao tác khả dụng cho vai trò của bạn ở trạng thái hiện tại."}
            </p>
          )}
        </div>
        {(showTraBhActions || showPxkActions) && (
          <div className="flex-row" style={{ marginTop: 10 }}>
            <input
              placeholder="Mã vận đơn"
              value={trackingInput}
              onChange={(e) => setTrackingInput(e.target.value)}
              style={{ maxWidth: 200 }}
            />
            <button
              className="btn btn-primary"
              disabled={busy || !trackingInput.trim()}
              onClick={() => handleExternalAction(showTraBhActions ? "gui" : "dang_gui_ktv")}
            >
              {showTraBhActions ? "Gửi hàng" : "Gửi cho KTV"}
            </button>
          </div>
        )}
        {showKetThucKhongGui && (
          <div className="flex-row" style={{ marginTop: 10 }}>
            <input
              placeholder="Ghi chú (tuỳ chọn)"
              value={ketThucNote}
              onChange={(e) => setKetThucNote(e.target.value)}
              style={{ maxWidth: 260 }}
            />
            <button className="btn" disabled={busy} onClick={() => handleExternalAction("ket_thuc_khong_gui")}>
              Xác nhận kết thúc (không gửi hàng)
            </button>
          </div>
        )}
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
              {e.actor_label && <div className="muted">{tenGon(e.actor_label)}</div>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
