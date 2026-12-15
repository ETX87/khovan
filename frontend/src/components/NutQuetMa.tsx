import { useState, type CSSProperties } from "react";
import { useBarcodeScanner } from "../lib/useBarcodeScanner";
import { TamTruot, useToast } from "../gd/ThanhTren";

/**
 * NÚT QUÉT MÃ BẰNG CAMERA dùng chung (15/12/2026 — chủ hệ thống: "mã vận chuyển thêm nút quét bằng camera").
 * Bấm 📷 → tấm trượt mở camera sau (mã vạch code 128 / 39, EAN-13, QR) → đọc được thì điền vào ô qua `onMa` rồi tự đóng.
 * Kèm: bật / tắt đèn (máy hỗ trợ), "Chọn ảnh có mã" (mã in mờ, khó lấy nét). Từ 15/12/2026 chạy cả trên iPhone / Firefox / trình duyệt Zalo
 * (thư viện ZXing dự phòng — xem lib/useBarcodeScanner.ts); chỉ ẩn khi máy không có camera.
 */
export function NutQuetMa({ onMa, tieuDe = "Quét mã", nhan = "📷", nutClass = "btn", nutStyle }: {
  onMa: (ma: string) => void; tieuDe?: string; nhan?: string;
  /** 15/12/2026: kiểu nút mở camera (vd nút tròn nổi "fab-quet" trên điện thoại) */
  nutClass?: string; nutStyle?: CSSProperties;
}) {
  const toast = useToast();
  const [anhLoi, setAnhLoi] = useState(false);
  const sc = useBarcodeScanner((v) => { onMa(v.trim()); toast(`Đã quét: ${v.trim()}`); });
  if (!sc.supported) return null;

  async function moCamera() {
    setAnhLoi(false);
    try { await sc.start(); } catch (e) {
      sc.stop();
      const ten = (e as { name?: string })?.name;
      toast(ten === "NotAllowedError" ? "Chưa cho phép dùng camera — bật quyền camera cho trang này rồi thử lại" : "Không mở được camera trên máy này");
    }
  }

  return (
    <>
      <button type="button" className={nutClass} style={nutStyle} title={tieuDe} aria-label={tieuDe} onClick={moCamera}>{nhan}</button>
      {sc.scanning && (
        <TamTruot tieuDe={tieuDe} onClose={() => sc.stop()}>
          <video ref={sc.videoRef} playsInline muted style={{ width: "100%", borderRadius: 12, background: "#000" }} />
          <div className="muted" style={{ fontSize: 12.5, margin: "8px 0" }}>Đưa mã vạch / QR vào giữa khung — đọc được sẽ tự điền và đóng.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {sc.torchSupported && <button type="button" className="btn sm" onClick={sc.toggleTorch}>{sc.torchOn ? "Tắt đèn" : "Bật đèn"}</button>}
            <label className="btn sm" style={{ cursor: "pointer" }}>Chọn ảnh có mã
              <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                if (await sc.scanFromFile(f)) sc.stop(); else setAnhLoi(true);
              }} />
            </label>
          </div>
          {anhLoi && <div className="note" style={{ marginTop: 8 }}>Không đọc được mã trong ảnh — chụp gần, rõ nét hơn hoặc nhập tay.</div>}
        </TamTruot>
      )}
    </>
  );
}
