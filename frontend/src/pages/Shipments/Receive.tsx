import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, type Partner, type Brand, type GoodsType, type ItemCondition, type LookupResult } from "../../api/client";

const NORMALIZED_FIELD_LABEL: Record<string, string> = {
  sender_name: "Người gửi",
  receiver_name: "Người nhận",
  receiver_address: "Địa chỉ nhận",
  receiver_phone: "SĐT nhận",
  carrier_name: "Đơn vị giao vận",
  tracking_code: "Mã vận đơn",
  export_slip_code: "Mã phiếu xuất kho",
  note: "Ghi chú",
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
};

// Hỗ trợ quét QR/mã vạch bằng camera trình duyệt khi có BarcodeDetector (Chrome/Edge Android).
// Nếu trình duyệt không hỗ trợ, ẩn nút quét — nhân viên vẫn nhập tay mã đơn hàng bình thường.
function useBarcodeScanner(onDetect: (value: string) => void) {
  const [scanning, setScanning] = useState(false);
  const [supported] = useState(() => typeof window !== "undefined" && "BarcodeDetector" in window);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  async function start() {
    if (!supported) return;
    setScanning(true);
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
    }
    // @ts-expect-error BarcodeDetector chưa có type chuẩn trong lib.dom
    const detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "ean_13"] });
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
  }

  return { supported, scanning, start, stop, videoRef };
}

export default function ShipmentReceive() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const orderCodeRef = useRef<HTMLInputElement | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<LookupResult[] | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const scanner = useBarcodeScanner((value) => {
    setForm((f) => ({ ...f, order_code: value }));
    runLookup(value);
  });

  useEffect(() => {
    api.partners.list().then((r) => setPartners(r.partners.filter((p) => p.active)));
    api.brands.list().then((r) => setBrands(r.brands.filter((b) => b.active)));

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

  function applyLookupResult(r: LookupResult) {
    if (!r.normalized) return;
    const n = r.normalized;
    const extras = (["receiver_name", "receiver_address", "receiver_phone", "carrier_name", "export_slip_code"] as const)
      .filter((k) => n[k])
      .map((k) => `${NORMALIZED_FIELD_LABEL[k]}: ${n[k]}`)
      .join(" · ");
    setForm((f) => ({
      ...f,
      sender_name: n.sender_name || f.sender_name,
      tracking_code: n.tracking_code || f.tracking_code,
      note: [f.note, extras && `(Từ ${r.system_name}) ${extras}`].filter(Boolean).join("\n"),
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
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
              autoFocus
              value={form.order_code}
              onChange={(e) => setForm({ ...form, order_code: e.target.value })}
              onBlur={(e) => runLookup(e.target.value)}
              placeholder="Quét QR hoặc nhập mã..."
            />
            {scanner.supported && (
              <button type="button" className="btn" onClick={scanner.scanning ? scanner.stop : scanner.start}>
                {scanner.scanning ? "Dừng quét" : "Quét QR"}
              </button>
            )}
            <button type="button" className="btn" disabled={!form.order_code || lookingUp} onClick={() => runLookup(form.order_code)}>
              {lookingUp ? "Đang tra cứu..." : "Tra cứu"}
            </button>
          </div>
          {scanner.scanning && (
            <video ref={scanner.videoRef} style={{ width: "100%", maxWidth: 320, marginTop: 8, borderRadius: 6 }} muted playsInline />
          )}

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

        <div className="field">
          <label>Người gửi hàng</label>
          <input value={form.sender_name} onChange={(e) => setForm({ ...form, sender_name: e.target.value })} />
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
      </form>
    </div>
  );
}
