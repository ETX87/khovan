import { useEffect, useRef, useState } from "react";
import { tenGon } from "../../lib/tenGon";
import { useNavigate, useParams } from "react-router-dom";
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
import { STATUS_LABEL } from "../../lib/shipmentStatus";
import { useThanhTren, TamTruot } from "../../gd/ThanhTren";
import { LuongMoc, TheHop, type MocLuong } from "../../gd/Khoi";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { ThanhViec, type ViecPhu } from "../../components/ThanhViec";
import { MaCopy, NutCopy } from "../../components/MaCopy";
import { BADGE_DON } from "./List";
import { gioVN } from "../GiaoNhan/DanhSach";
import { DaiGiaiTrinh } from "../../components/GiaiTrinh";
import { useTrongTam, TabChiTiet, DanhSachTruong, KhoiAnhNut, type NutTron } from "../../gd/TamChiTiet";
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

export default function ShipmentDetail({ id: idProp }: { id?: string } = {}) {
  const prm = useParams<{ id: string }>();
  const id = idProp ?? prm.id; // 16/12/2026: dùng được trong tấm xem nhanh bên phải
  const trongTam = !!useTrongTam();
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
  const [tab, setTab] = useState<"ttin" | "ban_giao" | "hang" | "anh" | "lich_su">("ttin"); // 16/12/2026: chi tiết chia tab
  const [tam, setTam] = useState<null | "gui" | "ketthuc" | "ticket">(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nav = useNavigate();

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

  async function handleCreateTicket(): Promise<boolean> {
    if (!id) return false;
    if (!ticketForm.departmentId) { setError("Chọn phòng ban"); return false; }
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
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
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
  async function handleExternalAction(action: "dong_goi" | "gui" | "dang_gui_ktv" | "hang_tru_kho" | "kho_da_ket_thuc" | "ket_thuc_khong_gui"): Promise<boolean> {
    if (!id) return false;
    if ((action === "gui" || action === "dang_gui_ktv") && !trackingInput.trim()) {
      setError("Thiếu mã vận đơn");
      return false;
    }
    // "Kho xác nhận hộ" là hành động THAY cho người nhận thật (KTV/đối tác) khi họ không phản
    // hồi — bắt buộc cảnh báo trước khi bấm, tránh dùng nhầm thay cho luồng xác nhận bình thường.
    if (action === "kho_da_ket_thuc") {
      const confirmed = window.confirm(
        "Đây là xác nhận THAY cho người nhận (KTV/đối tác) — chỉ dùng khi họ không phản hồi xác nhận đã nhận hàng.\n\nBạn có chắc chắn muốn xác nhận hộ không?"
      );
      if (!confirmed) return false;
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
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const maTren = shipment ? shipment.export_slip_code || shipment.order_code : "";
  useThanhTren({ tieuDe: maTren || "Đơn hàng", phu: shipment ? STATUS_LABEL[shipment.box_status] : undefined, back: trongTam ? undefined : () => nav("/shipments"), dangO: "/shipments",
    truoc: maTren ? <NutCopy ma={maTren} /> : undefined }, [maTren, shipment?.box_status]);
  if (!shipment) return <div className="gd-p"><div className="empty">Đang tải…</div></div>;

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


  // ---- 14/12/2026 khung 3T: luồng mốc ngang + "▾ Xem chi tiết"; thao tác ở thanh việc đáy; form ở tấm trượt ----
  const daLam = (a: string) => externalActionsDone.has(a);
  const ngayEv = (a: string) => { const e = events.find((x) => x.event_type === "external_action" && (x.data ?? "").includes(`"${a}"`)); return e ? gioVN(e.created_at).slice(5) : undefined; };
  const loiDon = shipment.box_status === "damaged" || shipment.box_status === "cancelled" || (shipment.box_status as string) === "qc_rejected";
  const tkCho = tickets.filter((t) => t.response_status === "pending");
  const moc: MocLuong[] = [{ k: "1", l: "Nhận thông tin", tt: "done", ngay: gioVN(shipment.info_received_at).slice(5), tip: `${tenGon(shipment.sender_name) || "—"} · ${gioVN(shipment.info_received_at)}` }];
  if (isOutboundOnlyFlow) {
    const gui = daLam("gui") || daLam("dang_gui_ktv"), xong = daLam("kho_da_ket_thuc") || daLam("ket_thuc_khong_gui") || shipment.box_status === "handed_over";
    moc.push({ k: "2", l: "Đóng gói", tt: daLam("dong_goi") || gui || xong ? "done" : "cur", ngay: ngayEv("dong_goi") });
    moc.push({ k: "3", l: "Gửi đi", tt: gui || xong ? "done" : daLam("dong_goi") ? "cur" : "", ngay: ngayEv("gui") ?? ngayEv("dang_gui_ktv") });
    moc.push({ k: "4", l: "Kết thúc", tt: xong ? "done" : gui ? "cur" : "", loi: loiDon ? 1 : 0, ngay: ngayEv("kho_da_ket_thuc") ?? ngayEv("ket_thuc_khong_gui") });
  } else {
    const nhan = !!shipment.goods_received_at || shipment.box_status !== "pending";
    moc.push({ k: "2", l: "Kho nhận hàng", tt: nhan ? "done" : "cur", loi: loiDon ? 1 : 0, ngay: shipment.goods_received_at ? gioVN(shipment.goods_received_at).slice(5) : undefined });
    moc.push({ k: "3", l: "Bàn giao", tt: shipment.box_status === "handed_over" || (tickets.length > 0 && !tkCho.length) ? "done" : nhan ? "cur" : "",
      loi: tickets.filter((t) => t.response_status === "rejected").length,
      tip: tickets.map((t) => `${t.department_name}: ${TICKET_STATUS_LABEL[t.response_status]}`).join("\n") || "Chưa có ticket bàn giao" });
  }

  const chinh: { label: string; onClick: () => void; tat?: boolean } | null =
    canReceive ? { label: "Xác nhận đã nhận hàng", onClick: handleReceive, tat: busy }
      : showTraBhActions || showPxkActions ? { label: showTraBhActions ? "Gửi hàng" : "Gửi cho KTV", onClick: () => setTam("gui"), tat: busy }
      : tkCho.length && canRespondTicket ? { label: `Ghi nhận đã xác nhận — ${tkCho[0].department_name}`, onClick: () => handleRespondTicket(tkCho[0].id, "acknowledged"), tat: busy }
      : workUrl ? { label: "↗ Mở & xử lý trên hệ gốc", onClick: () => window.open(workUrl!, "_blank", "noopener,noreferrer") }
      : canCreateTicket ? { label: "Tạo ticket bàn giao", onClick: () => setTam("ticket") } : null;
  const phu: ViecPhu[] = [];
  if (canPhoto) phu.push({ label: "Tải ảnh lên Drive", onClick: () => fileRef.current?.click() });
  if (showDongGoi) phu.push({ label: `Đóng gói (gửi ${attachments.length} ảnh)`, onClick: () => handleExternalAction("dong_goi") });
  if (tkCho.length && canRespondTicket) phu.push({ label: `Ghi nhận từ chối — ${tkCho[0].department_name}`, onClick: () => handleRespondTicket(tkCho[0].id, "rejected"), nguyHiem: true });
  if (canCreateTicket && chinh?.label !== "Tạo ticket bàn giao") phu.push({ label: "Tạo ticket bàn giao", onClick: () => setTam("ticket") });
  if (workUrl && !chinh?.label.startsWith("↗")) phu.push({ label: "↗ Mở trên hệ gốc", onClick: () => window.open(workUrl!, "_blank", "noopener,noreferrer") });
  if (showKetThucKhongGui) phu.push({ label: "Kết thúc (không gửi hàng)", onClick: () => setTam("ketthuc"), nguyHiem: true });
  if (showKhoDaKetThuc) phu.push({ label: "Kho xác nhận hộ", onClick: () => handleExternalAction("kho_da_ket_thuc"), nguyHiem: true, title: "Chỉ dùng khi người nhận không phản hồi" });

  const cotHang: CotBang<ShipmentItem>[] = [
    { k: "item_name", l: "Tên hàng", t: "text", m: "title" },
    { k: "quantity", l: "Số lượng", t: "num", al: "r", m: "amt" },
    { k: "unit", l: "Đơn vị", t: "set", v: (r) => r.unit ?? "" },
    { k: "note", l: "Ghi chú", t: "text", m: "sub", v: (r) => r.note ?? "" },
  ];
  const cotTicket: CotBang<HandoverTicket>[] = [
    { k: "department_name", l: "Phòng ban", t: "set", m: "title" },
    { k: "delivery_method", l: "Phương thức", t: "set", m: "sub", v: (r) => DELIVERY_METHOD_LABEL[r.delivery_method] ?? r.delivery_method },
    { k: "expected_delivery_at", l: "Dự kiến giao", t: "date", m: "meta", v: (r) => (r.expected_delivery_at ? gioVN(r.expected_delivery_at).slice(0, 10) : ""), r: (r) => (r.expected_delivery_at ? gioVN(r.expected_delivery_at) : "—") },
    { k: "response_status", l: "Phản hồi", t: "set", m: "badge", v: (r) => TICKET_STATUS_LABEL[r.response_status] ?? r.response_status,
      r: (r) => <span className={`badge ${BADGE_DON[TICKET_STATUS_BADGE[r.response_status]] ?? ""}`}>{TICKET_STATUS_LABEL[r.response_status]}</span> },
  ];
  const ma = shipment.export_slip_code || shipment.order_code;

  return (
    <div className="gd-p">
      <DaiGiaiTrinh ma={[shipment.order_code, shipment.export_slip_code].filter(Boolean).join(",")} />
      {error && <div className="note" style={{ marginBottom: 12, background: "var(--coral-100,#ffe7e5)", color: "var(--coral-600,#d70015)" }}>{error}</div>}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handleUpload(f); }} />

      <div className="card luong-gon" style={{ marginBottom: 12 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge ${BADGE_DON[shipment.box_status] ?? ""}`}>{STATUS_LABEL[shipment.box_status]}</span>
          <span className="muted" style={{ fontSize: 12.5 }}>{isManual ? "Nhận tại bến xe / shipper" : "Từ hệ thống ngoài"}</span></div>
        <LuongMoc ds={moc} />
      </div>

      <TabChiTiet tab={tab} onTab={(k) => setTab(k as typeof tab)} ds={[
        { k: "ttin", l: "Thông tin" },
        { k: "ban_giao", l: "Người nhận & bàn giao", c: tickets.length || null },
        ...(items.length ? [{ k: "hang", l: "Hàng hoá", c: items.length }] : []),
        { k: "anh", l: "Ảnh", c: attachments.length },
        { k: "lich_su", l: "Lịch sử", c: events.length },
      ]} />
      {tab === "ttin" && (
        <div className="ct-ttin">
          <KhoiAnhNut
            anh={<button className="lnk" style={{ color: "#c7c7cc" }} onClick={() => setTab("anh")}>{attachments.length ? `${attachments.length} ảnh đính kèm — xem` : "Chưa có ảnh"}</button>}
            nut={[
              ...(chinh ? [{ icon: "➤", l: chinh.label, onClick: chinh.onClick, tat: chinh.tat }] : []),
              ...phu.map((x): NutTron => ({ icon: /ảnh/i.test(String(x.label)) ? "📷" : /ticket/i.test(String(x.label)) ? "🎫" : /↗|hệ gốc/i.test(String(x.label)) ? "↗" : "•", l: String(x.label), onClick: x.onClick, nguyHiem: x.nguyHiem })),
            ]} />
          <DanhSachTruong dong={[
          ["Mã đơn", <MaCopy ma={ma} />, "big"],
          ...(shipment.export_slip_code ? [["Mã phiếu gốc", <MaCopy ma={shipment.order_code} dam={false} />] as [string, React.ReactNode]] : []),
          ["Người gửi", tenGon(shipment.sender_name) || "—"],
          ...(!isManual ? [["Đơn vị giao vận", shipment.carrier_name ?? "—"] as [string, string]] : []),
          ...(isManual ? [["Hàng", `${shipment.goods_type ? GOODS_TYPE_LABEL[shipment.goods_type] : "—"} · ${shipment.item_condition ? CONDITION_LABEL[shipment.item_condition] : "—"}`] as [string, string]] : []),
          ...(shipment.tracking_code ? [["Mã vận đơn", <MaCopy ma={shipment.tracking_code} dam={false} />] as [string, React.ReactNode]] : []),
          ...(shipment.po_eo_code ? [["Mã PO/EO", <MaCopy ma={shipment.po_eo_code} dam={false} />] as [string, React.ReactNode]] : []),
          ...(shipment.request_code ? [["Mã yêu cầu", <MaCopy ma={shipment.request_code} dam={false} />] as [string, React.ReactNode]] : []),
          ...(shipment.inquiry_code ? [["Mã truy vấn", <MaCopy ma={shipment.inquiry_code} dam={false} />] as [string, React.ReactNode]] : []),
          ...(shipment.shipping_cost != null ? [["Chi phí vận chuyển", `${shipment.shipping_cost.toLocaleString("vi-VN")} đ`] as [string, string]] : []),
          ...(shipment.note ? [["Ghi chú", shipment.note] as [string, string]] : []),
          ...(shipment.slip_created_at ? [["Ngày tạo phiếu", gioVN(shipment.slip_created_at)] as [string, string]] : []),
          ["Nhận thông tin", gioVN(shipment.info_received_at)],
          ["Kho thực nhận", shipment.goods_received_at ? gioVN(shipment.goods_received_at) : "—"],
        ]} />
        </div>
      )}
      {tab === "ban_giao" && <><TheHop tieuDe="Người nhận & bàn giao" dong={[
          ...(shipment.receiver_name || shipment.receiver_phone || shipment.receiver_address ? [
            ["Người nhận", shipment.receiver_name ?? "—"] as [string, string],
            ...(shipment.receiver_phone ? [["Điện thoại", <a className="lnk" href={`tel:${shipment.receiver_phone}`}>{shipment.receiver_phone}</a>] as [string, React.ReactNode]] : []),
            ...(shipment.receiver_address ? [["Địa chỉ", shipment.receiver_address] as [string, string]] : []),
          ] : []),
          ...tickets.map((t): [string, string, string?] => [t.department_name, `${TICKET_STATUS_LABEL[t.response_status]} · ${DELIVERY_METHOD_LABEL[t.delivery_method] ?? t.delivery_method}`,
            t.response_status === "pending" ? "cam" : t.response_status === "rejected" ? "red" : "grn"]),
          ...(!tickets.length ? [["Ticket bàn giao", "Chưa có"] as [string, string]] : []),
          ["Ảnh", `${attachments.length} ảnh`],
        ]} />{tickets.length > 0 && <div className="card" style={{ marginBottom: 14 }}><div className="fhead"><h3>Ticket bàn giao</h3></div>
          <BangDemo id="don-ct-ticket" cot={cotTicket} dong={tickets} tieuDe="Ticket" lenTren={false} noq tenFile={`ticket-${ma}`} /></div>}</>}
      {tab === "hang" && <>{items.length > 0 && <div className="card" style={{ marginBottom: 14 }}><div className="fhead"><h3>Hàng hoá bên trong</h3></div>
          <BangDemo id="don-ct-hang" cot={cotHang} dong={items} tieuDe="Hàng hoá" lenTren={false} noq tenFile={`hang-${ma}`} /></div>}</>}
      {tab === "anh" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Ảnh đính kèm (Google Drive)</h3><span className="badge">{attachments.length}</span></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {attachments.map((a) => <a key={a.id} className="btn sm" href={a.drive_view_url ?? "#"} target="_blank" rel="noreferrer" title={gioVN(a.created_at)}>{a.file_name ?? "Ảnh"}</a>)}
            {!attachments.length && <span className="muted">Chưa có ảnh.</span>}
          </div>
        </div>
      )}
      {tab === "lich_su" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Lịch sử</h3></div>
          {events.map((e) => (
            <div key={e.id} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13, flexWrap: "wrap" }}>
              <span className="muted tnum" style={{ minWidth: 120 }}>{gioVN(e.created_at)}</span>
              <span style={{ flex: 1, minWidth: 160 }}><b>{EVENT_LABEL[e.event_type] ?? e.event_type}</b></span>
              <span className="muted">{tenGon(e.actor_label)}</span>
            </div>
          ))}
          {!events.length && <span className="muted">Chưa có sự kiện.</span>}
        </div>
      )}

      <ThanhViec buoc={STATUS_LABEL[shipment.box_status]} vaiTro="Kho"
        moTa={!chinh && phu.length <= 1 ? "Không có thao tác khả dụng cho vai trò của bạn ở trạng thái hiện tại" : isOutboundOnlyFlow ? "Luồng Kho gửi đi" : isManual ? "Nhận tại bến xe / shipper" : "Đơn từ hệ thống ngoài"}
        chinh={chinh} phu={phu} />

      {tam === "gui" && (
        <TamTruot tieuDe={`${showTraBhActions ? "Gửi hàng" : "Gửi cho KTV"} — ${ma}`} onClose={() => setTam(null)} nutOk={busy ? "Đang gửi…" : "Gửi"}
          onOk={async () => { if (await handleExternalAction(showTraBhActions ? "gui" : "dang_gui_ktv")) setTam(null); }}>
          <span className="fl">Mã vận đơn <span className="req">*</span></span>
          <input className="inp" value={trackingInput} autoFocus onChange={(e) => setTrackingInput(e.target.value)} />
        </TamTruot>
      )}
      {tam === "ketthuc" && (
        <TamTruot tieuDe={`Kết thúc không gửi hàng — ${ma}`} onClose={() => setTam(null)} nutOk="Xác nhận kết thúc" okCls="warn"
          onOk={async () => { if (await handleExternalAction("ket_thuc_khong_gui")) setTam(null); }}>
          <span className="fl">Ghi chú (tuỳ chọn)</span>
          <input className="inp" value={ketThucNote} onChange={(e) => setKetThucNote(e.target.value)} />
        </TamTruot>
      )}
      {tam === "ticket" && (
        <TamTruot tieuDe={`Tạo ticket bàn giao — ${ma}`} onClose={() => setTam(null)} nutOk="Tạo ticket"
          onOk={async () => { if (await handleCreateTicket()) setTam(null); }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10 }}>
            <div><span className="fl">Phòng ban <span className="req">*</span></span>
              <select className="inp" value={ticketForm.departmentId} onChange={(e) => setTicketForm({ ...ticketForm, departmentId: e.target.value })}>
                <option value="">Chọn phòng ban</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
            <div><span className="fl">Phương thức</span>
              <select className="inp" value={ticketForm.deliveryMethod} onChange={(e) => setTicketForm({ ...ticketForm, deliveryMethod: e.target.value as DeliveryMethod })}>
                {Object.entries(DELIVERY_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><span className="fl">Mã vận đơn (nếu có)</span>
              <input className="inp" value={ticketForm.trackingCode} onChange={(e) => setTicketForm({ ...ticketForm, trackingCode: e.target.value })} /></div>
            <div><span className="fl">Dự kiến giao</span>
              <input className="inp" type="datetime-local" value={ticketForm.expectedDeliveryAt} onChange={(e) => setTicketForm({ ...ticketForm, expectedDeliveryAt: e.target.value })} /></div>
          </div>
        </TamTruot>
      )}
    </div>
  );
}
