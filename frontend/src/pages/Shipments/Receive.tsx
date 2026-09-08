import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, type Partner, type Brand, type Sender, type GoodsType, type ItemCondition, type LookupResult, type Shipment } from "../../api/client";

const NORMALIZED_FIELD_LABEL: Record<string, string> = {
  sender_name: "Người gửi",
  receiver_name: "Người nhận",
  receiver_address: "Địa chỉ nhận",
  receiver_phone: "SĐT nhận",
  carrier_name: "Đơn vị giao vận",
  tracking_code: "Mã vận đơn",
  export_slip_code: "Mã phiếu xuất kho",
  note: "Ghi chú",
  brand_name: "Hãng",
  partner_name: "Đối tác",
  goods_type: "Loại hàng",
};

const GOODS_TYPES: { value: GoodsType; label: string }[] = [
  { value: "may", label: "Máy" },
  { value: "linh_kien", label: "Linh kiện" },
  { value: "lan_lon", label: "Lẫn lộn" },
  { value: "khong_xac_dinh", label: "Không xác định" },
];

const CONDITIONS: { value: ItemCondition; label: string }[] = [
  { value: "cu", label: "Cũ" },
  { value: "moi", label: "Mới" },
  { value: "xac", label: "Xác" },
  { value: "khong_xac_dinh", label: "Không xác định" },
];

const EMPTY_FORM = {
  order_code: "",
  sender_name: "",
  partner_id: "",
  brand_id: "",
  goods_type: "" as GoodsType | "",
  item_condition: "" as ItemCondition | "",
  tracking_code: "",
  po_eo_code: "",
  request_code: "",
  inquiry_code: "",
  shipping_cost: "",
  note: "",
  // Gắn khi đơn được điền sẵn từ tra cứu hệ thống ngoài (nút "Điền tự động") — đánh
  // dấu đúng nguồn gốc để các thao tác Kho sau này (xem Shipments/Detail.tsx) nhận
  // diện được, và để khovan gọi ngược đúng hệ khi Kho xác nhận nhận hàng.
  external_system_id: "",
  loai_don: "",
};

// Hỗ trợ quét QR/mã vạch bằng camera trình duyệt khi có BarcodeDetector (Chrome/Edge Android).
// Nếu trình duyệt không hỗ trợ, ẩn nút quét — nhân viên vẫn nhập tay mã đơn hàng bình thường.
function useBarcodeScanner(onDetect: (value: string) => void) {
  const [scanning, setScanning] = useState(false);
  const [supported] = useState(() => typeof window !== "undefined" && "BarcodeDetector" in window);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<any>(null);

  function getDetector() {
    if (!detectorRef.current) {
      // @ts-expect-error BarcodeDetector chưa có type chuẩn trong lib.dom
      detectorRef.current = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "ean_13"] });
    }
    return detectorRef.current;
  }

  async function start() {
    if (!supported) return;
    setScanning(true);
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
    }
    // Camera di động thường hỗ trợ đèn flash (torch) qua track constraints — bật nút
    // đèn nếu thiết bị báo hỗ trợ, ẩn đi nếu không (vd webcam laptop).
    const track = stream.getVideoTracks()[0];
    const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
    setTorchSupported(!!caps?.torch);
    const detector = getDetector();
    const tick = async () => {
      if (!streamRef.current || !videoRef.current) return;
      try {
        const codes = await detector.detect(videoRef.current);
        if (codes.length > 0) {
          onDetect(codes[0].rawValue);
          stop();
          return;
        }
      } catch {
        // bỏ qua lỗi detect ở từng frame, thử tiếp
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanning(false);
    setTorchOn(false);
    setTorchSupported(false);
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as any] });
      setTorchOn(next);
    } catch {
      // thiết bị báo capabilities.torch nhưng áp dụng constraint thất bại — bỏ qua, giữ trạng thái cũ
    }
  }

  // Quét mã từ ảnh chọn trong thư viện (thư mục ảnh máy) — dùng khi mã in mờ/khó
  // lấy nét qua camera trực tiếp, hoặc máy không có camera sau tốt.
  async function scanFromFile(file: File): Promise<boolean> {
    if (!supported) return false;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Không đọc được ảnh"));
        img.src = url;
      });
      const detector = getDetector();
      const codes = await detector.detect(img);
      if (codes.length > 0) {
        onDetect(codes[0].rawValue);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return { supported, scanning, start, stop, videoRef, torchSupported, torchOn, toggleTorch, scanFromFile };
}

export default function ShipmentReceive() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const orderCodeRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [senders, setSenders] = useState<Sender[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<LookupResult[] | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  // Đơn đã được hệ thống ngoài báo trước (vd gui-bao-hanh-linh-kien khi tạo thùng
  // hàng) — khớp theo mã khi quét/nhập, hiện panel xác nhận thay vì form nhập tay.
  const [matchedPending, setMatchedPending] = useState<Shipment | null>(null);
  const scanner = useBarcodeScanner((value) => {
    setForm((f) => ({ ...f, order_code: value }));
    handleCodeEntered(value);
  });

  // Kiểm tra mã đơn vừa quét/nhập đã tồn tại như 1 đơn "chờ xử lý" từ hệ thống
  // ngoài chưa, song song với tra cứu thông tin gợi ý — tránh tạo trùng đơn.
  async function handleCodeEntered(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return;
    setMatchedPending(null);
    try {
      const { shipment } = await api.shipments.byCode(trimmed);
      if (shipment && shipment.box_status === "pending" && shipment.source_type === "external_system") {
        setMatchedPending(shipment);
      }
    } catch {
      // bỏ qua lỗi kiểm tra trùng — vẫn tiếp tục tra cứu/nhập tay bình thường
    }
    runLookup(trimmed);
  }

  async function handleSenderChange(name: string) {
    setForm((f) => ({ ...f, sender_name: name }));
    if (!name) return;
    try {
      const { last } = await api.shipments.lastBySender(name);
      if (last) {
        setForm((f) => ({
          ...f,
          partner_id: f.partner_id || last.partner_id || "",
          brand_id: f.brand_id || last.brand_id || "",
          goods_type: f.goods_type || ((last.goods_type as GoodsType) ?? ""),
        }));
      }
    } catch {
      // bỏ qua lỗi tra lịch sử người gửi — không chặn nhập liệu
    }
  }

  async function handleConfirmReceive() {
    if (!matchedPending) return;
    setBusy(true);
    setError(null);
    try {
      await api.shipments.receive(matchedPending.id);
      setJustSaved(matchedPending.order_code);
      setMatchedPending(null);
      setForm(EMPTY_FORM);
      setLookupResults(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleGalleryPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanFeedback(null);
    const ok = await scanner.scanFromFile(file);
    if (!ok) setScanFeedback("Không tìm thấy mã QR/vạch trong ảnh đã chọn — thử ảnh khác hoặc nhập tay.");
  }

  useEffect(() => {
    api.partners.list().then((r) => setPartners(r.partners.filter((p) => p.active)));
    api.brands.list().then((r) => setBrands(r.brands.filter((b) => b.active)));
    api.senders.list().then((r) => setSenders(r.senders.filter((s) => s.active)));

    // Vào qua nút quét nhanh (FAB/shortcut PWA, ?scan=1) — bật camera ngay nếu máy
    // hỗ trợ, hoặc focus thẳng vào ô mã đơn để gõ ngay nếu không (vd iOS Safari).
    if (searchParams.get("scan") === "1") {
      if (scanner.supported) scanner.start();
      else orderCodeRef.current?.focus();
    }

    return () => scanner.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tự động gọi sang các hệ thống ngoài đã khai báo URL tra cứu (vd App sửa chữa
  // bảo hành) để lấy sẵn thông tin theo mã đơn hàng — giảm nhập tay cho nhân viên kho.
  async function runLookup(code: string) {
    if (!code.trim()) return;
    setLookingUp(true);
    setLookupResults(null);
    try {
      const { results } = await api.lookup.order(code.trim());
      setLookupResults(results);
    } catch {
      setLookupResults([]);
    } finally {
      setLookingUp(false);
    }
  }

  // Khớp tên hãng/đối tác trả về từ hệ thống ngoài với danh sách đã có trong khovan
  // (không phân biệt hoa/thường). Không khớp được thì KHÔNG tự tạo mới — để trống và
  // đẩy tên gốc vào ghi chú để nhân viên kho tự bổ sung, tránh rác dữ liệu.
  function applyLookupResult(r: LookupResult) {
    if (!r.normalized) return;
    const n = r.normalized;
    const matchedBrand = n.brand_name ? brands.find((b) => b.name.toLowerCase() === n.brand_name!.toLowerCase()) : undefined;
    const matchedPartner = n.partner_name ? partners.find((p) => p.name.toLowerCase() === n.partner_name!.toLowerCase()) : undefined;
    const matchedGoodsType = n.goods_type
      ? GOODS_TYPES.find((g) => g.value === n.goods_type || g.label.toLowerCase() === n.goods_type!.toLowerCase())
      : undefined;

    const extraEntries: [string, string][] = (["receiver_name", "receiver_address", "receiver_phone", "carrier_name", "export_slip_code"] as const)
      .filter((k) => n[k])
      .map((k) => [k, n[k] as string]);
    if (n.brand_name && !matchedBrand) extraEntries.push(["brand_name", n.brand_name]);
    if (n.partner_name && !matchedPartner) extraEntries.push(["partner_name", n.partner_name]);
    const extras = extraEntries.map(([k, v]) => `${NORMALIZED_FIELD_LABEL[k]}: ${v}`).join(" · ");

    setForm((f) => ({
      ...f,
      sender_name: n.sender_name || f.sender_name,
      tracking_code: n.tracking_code || f.tracking_code,
      partner_id: matchedPartner ? matchedPartner.id : f.partner_id,
      brand_id: matchedBrand ? matchedBrand.id : f.brand_id,
      goods_type: matchedGoodsType ? matchedGoodsType.value : f.goods_type,
      note: [f.note, extras && `(Từ ${r.system_name}) ${extras}`].filter(Boolean).join("\n"),
      // Đánh dấu đơn này thật ra có nguồn gốc từ hệ thống ngoài (dù không nằm trong
      // danh sách "chờ xử lý" cục bộ) — để lưu đúng external_system_id/loai_don khi
      // "Lưu", giúp khovan gọi ngược đúng hệ khi Kho thao tác sau này.
      external_system_id: r.system_id,
      loai_don: n.loai_don || f.loai_don,
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (matchedPending) return; // panel xác nhận riêng xử lý trường hợp này, không tạo đơn thủ công mới
    setBusy(true);
    setError(null);
    setJustSaved(null);
    try {
      const { shipment } = await api.shipments.createManual({
        order_code: form.order_code,
        sender_name: form.sender_name || undefined,
        partner_id: form.partner_id || undefined,
        brand_id: form.brand_id || undefined,
        goods_type: form.goods_type || undefined,
        item_condition: form.item_condition || undefined,
        tracking_code: form.tracking_code || undefined,
        po_eo_code: form.po_eo_code || undefined,
        request_code: form.request_code || undefined,
        inquiry_code: form.inquiry_code || undefined,
        shipping_cost: form.shipping_cost ? Number(form.shipping_cost) : undefined,
        note: form.note || undefined,
        external_system_id: form.external_system_id || undefined,
        sender_info: form.loai_don ? { loai_don: form.loai_don } : undefined,
      });
      setJustSaved(shipment.order_code);
      setLookupResults(null);
      // Giữ lại đối tác/hãng/loại hàng — thường nhận liên tiếp nhiều kiện cùng 1 chuyến/đối tác.
      setForm({ ...EMPTY_FORM, partner_id: form.partner_id, brand_id: form.brand_id, goods_type: form.goods_type });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {scanner.scanning && (
        <div className="scanner-overlay">
          <video ref={scanner.videoRef} className="scanner-video" muted playsInline />

          <div className="scanner-topbar">
            <button type="button" className="scanner-icon-btn" onClick={scanner.stop} aria-label="Đóng camera">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
            <span>Quét mã vận đơn</span>
            {scanner.torchSupported ? (
              <button
                type="button"
                className={`scanner-icon-btn ${scanner.torchOn ? "active" : ""}`}
                onClick={scanner.toggleTorch}
                aria-label="Bật/tắt đèn flash"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill={scanner.torchOn ? "currentColor" : "none"} />
                </svg>
              </button>
            ) : (
              <span style={{ width: 36 }} />
            )}
          </div>

          <div className="scanner-frame">
            <span className="scanner-corner tl" />
            <span className="scanner-corner tr" />
            <span className="scanner-corner bl" />
            <span className="scanner-corner br" />
          </div>
          <p className="scanner-hint">Đưa mã QR hoặc mã vạch vào giữa khung để quét tự động</p>

          <div className="scanner-bottombar">
            <button type="button" className="scanner-btn" onClick={() => fileInputRef.current?.click()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
                <path d="M3 16l5-5 4 4 3-3 6 6" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <circle cx="8" cy="9" r="1.5" fill="currentColor" />
              </svg>
              Thư viện
            </button>
            <button
              type="button"
              className="scanner-btn"
              onClick={() => {
                scanner.stop();
                orderCodeRef.current?.focus();
              }}
            >
              Nhập mã thủ công
            </button>
          </div>
        </div>
      )}
      <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleGalleryPick} />

      <h2>Nhận hàng tại bến xe / từ shipper</h2>
      <p className="muted">Quét mã QR hoặc nhập mã đơn hàng, điền thông tin rồi lưu — hệ thống ghi nhận trạng thái "Đã nhận kho" ngay lập tức.</p>

      {error && <p className="error-text">{error}</p>}
      {justSaved && (
        <div className="card" style={{ background: "#eafaf0", borderColor: "var(--success)" }}>
          Đã lưu đơn <strong>{justSaved}</strong> — trạng thái "Đã nhận kho". Tiếp tục nhập kiện tiếp theo bên dưới.
        </div>
      )}

      <form onSubmit={handleSubmit} className="card">
        <div className="field">
          <label>Mã đơn hàng</label>
          <div className="flex-row">
            <input
              ref={orderCodeRef}
              required
              value={form.order_code}
              onChange={(e) => setForm({ ...form, order_code: e.target.value })}
              onBlur={(e) => handleCodeEntered(e.target.value)}
              placeholder="Quét QR hoặc nhập mã..."
            />
            {scanner.supported && (
              <button type="button" className="btn" onClick={scanner.scanning ? scanner.stop : scanner.start}>
                {scanner.scanning ? "Dừng quét" : "Quét QR"}
              </button>
            )}
            <button type="button" className="btn" disabled={!form.order_code || lookingUp} onClick={() => handleCodeEntered(form.order_code)}>
              {lookingUp ? "Đang tra cứu..." : "Tra cứu"}
            </button>
          </div>
          {scanFeedback && <p className="error-text" style={{ marginTop: 6 }}>{scanFeedback}</p>}

          {lookupResults && lookupResults.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
              {lookupResults.map((r) => (
                <div key={r.system_id} className="card" style={{ margin: 0, padding: 10, background: r.ok ? "#eafaf0" : "var(--bg)" }}>
                  {r.ok ? (
                    <>
                      <div className="flex-row" style={{ justifyContent: "space-between" }}>
                        <strong style={{ fontSize: 13 }}>Tìm thấy ở {r.system_name}</strong>
                        <button type="button" className="btn btn-primary" onClick={() => applyLookupResult(r)}>Điền tự động</button>
                      </div>
                      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
                        {Object.entries(r.normalized ?? {}).map(([k, v]) => `${NORMALIZED_FIELD_LABEL[k] ?? k}: ${v}`).join(" · ") || "Không nhận diện được trường nào, xem chi tiết trong ghi chú sau khi điền."}
                      </div>
                    </>
                  ) : (
                    <span className="muted" style={{ fontSize: 12.5 }}>{r.system_name}: {r.error}</span>
                  )}
                </div>
              ))}
            </div>
          )}
          {lookupResults && lookupResults.length === 0 && !lookingUp && (
            <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Không có hệ thống nào cấu hình tra cứu, hoặc không tìm thấy mã đơn này ở đâu — nhập tay bên dưới.</p>
          )}
        </div>

        {matchedPending && (
          <div className="card" style={{ background: "#fdece0", borderColor: "var(--primary)" }}>
            <h3 style={{ marginTop: 0 }}>Đơn đã được báo trước — xác nhận nhận hàng</h3>
            <table>
              <tbody>
                <tr><th>Mã đơn</th><td>{matchedPending.order_code}</td></tr>
                <tr><th>Người gửi</th><td>{matchedPending.sender_name ?? "-"}</td></tr>
                {matchedPending.note && <tr><th>Ghi chú</th><td>{matchedPending.note}</td></tr>}
              </tbody>
            </table>
            {lookupResults && lookupResults.some((r) => r.ok) && (
              <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                Thông tin mới nhất:{" "}
                {lookupResults
                  .filter((r) => r.ok)
                  .map((r) => Object.entries(r.normalized ?? {}).map(([k, v]) => `${NORMALIZED_FIELD_LABEL[k] ?? k}: ${v}`).join(" · "))
                  .join(" | ")}
              </p>
            )}
            <div className="flex-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={handleConfirmReceive}>
                Xác nhận đã nhận hàng
              </button>
              <button type="button" className="btn" onClick={() => setMatchedPending(null)}>
                Đây là đơn khác, nhập tay
              </button>
            </div>
          </div>
        )}

        {!matchedPending && (
        <>
        <div className="field">
          <label>Người gửi hàng</label>
          <select value={form.sender_name} onChange={(e) => handleSenderChange(e.target.value)}>
            <option value="">-- Chọn người gửi --</option>
            {form.sender_name && !senders.some((s) => s.name === form.sender_name) && (
              <option value={form.sender_name}>{form.sender_name} (chưa có trong danh sách)</option>
            )}
            {senders.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>

        <div className="flex-row" style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label>Đối tác</label>
            <select value={form.partner_id} onChange={(e) => setForm({ ...form, partner_id: e.target.value })}>
              <option value="">-- Chọn đối tác --</option>
              {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label>Hãng</label>
            <select value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })}>
              <option value="">-- Chọn hãng --</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        </div>

        <div className="flex-row" style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label>Loại hàng</label>
            <select value={form.goods_type} onChange={(e) => setForm({ ...form, goods_type: e.target.value as GoodsType })}>
              <option value="">-- Chọn loại hàng --</option>
              {GOODS_TYPES.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 1, minWidth: 180 }}>
            <label>Tình trạng</label>
            <select value={form.item_condition} onChange={(e) => setForm({ ...form, item_condition: e.target.value as ItemCondition })}>
              <option value="">-- Chọn tình trạng --</option>
              {CONDITIONS.map((cnd) => <option key={cnd.value} value={cnd.value}>{cnd.label}</option>)}
            </select>
          </div>
        </div>

        <div className="field">
          <label>Mã vận đơn</label>
          <input value={form.tracking_code} onChange={(e) => setForm({ ...form, tracking_code: e.target.value })} />
        </div>

        <div className="flex-row" style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label>Mã PO/EO (nếu có)</label>
            <input value={form.po_eo_code} onChange={(e) => setForm({ ...form, po_eo_code: e.target.value })} />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label>Mã yêu cầu (nếu có)</label>
            <input value={form.request_code} onChange={(e) => setForm({ ...form, request_code: e.target.value })} />
          </div>
          <div className="field" style={{ flex: 1, minWidth: 140 }}>
            <label>Mã truy vấn (nếu có)</label>
            <input value={form.inquiry_code} onChange={(e) => setForm({ ...form, inquiry_code: e.target.value })} />
          </div>
        </div>

        <div className="field">
          <label>Chi phí vận chuyển (nếu có)</label>
          <input type="number" min="0" step="1000" value={form.shipping_cost} onChange={(e) => setForm({ ...form, shipping_cost: e.target.value })} />
        </div>

        <div className="field">
          <label>Ghi chú</label>
          <textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>

        <div className="flex-row">
          <button className="btn btn-primary" disabled={busy}>Lưu — đã nhận hàng</button>
          {justSaved && (
            <button type="button" className="btn" onClick={() => navigate("/shipments")}>Xem danh sách đơn</button>
          )}
        </div>
        </>
        )}
      </form>
    </div>
  );
}
