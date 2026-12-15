import { useEffect, useRef, useState } from "react";

// Hook quét mã vạch / QR bằng camera — tách từ màn "Tiếp nhận thùng hàng" cũ (pages/Shipments/Receive.tsx, gỡ 14/12/2026). Dùng ở Giao nhận › Nhận hàng.
//
// 15/12/2026 (chủ hệ thống: "check bug trên điện thoại, nhân viên không nhìn thấy nút scan"): trước đây chỉ dùng BarcodeDetector có sẵn của trình
// duyệt (chỉ Chrome / Edge Android) → iPhone (Safari, Chrome iPhone), trình duyệt trong Zalo, Firefox bị ẨN nút quét. Nay: có sẵn thì dùng bộ đọc của
// máy; không có → thư viện `barcode-detector` (ZXing WASM, cùng giao diện BarcodeDetector), chỉ tải khi bấm quét lần đầu. Tệp .wasm đóng gói cùng app
// (Vite `?url`), không gọi CDN ngoài. Nút hiện khi máy có camera (getUserMedia); "Chọn ảnh có mã" chạy được cả khi không có camera.
import zxingWasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

const DINH_DANG = ["qr_code", "code_128", "code_39", "ean_13"];
type BoDoc = { detect: (src: CanvasImageSource | Blob | ImageData) => Promise<{ rawValue: string }[]> };
let boDocChung: Promise<BoDoc> | null = null;
let laThuVien = false;

/** Bộ đọc mã dùng chung cả app: bản của trình duyệt nếu có, không thì ZXing WASM. */
function layBoDoc(): Promise<BoDoc> {
  if (!boDocChung) {
    boDocChung = (async () => {
      const w = window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BoDoc & { constructor: { getSupportedFormats?: () => Promise<string[]> } } };
      if (w.BarcodeDetector) {
        try {
          const BD = w.BarcodeDetector as unknown as { getSupportedFormats?: () => Promise<string[]> };
          const co = (await BD.getSupportedFormats?.()) ?? DINH_DANG;
          const formats = DINH_DANG.filter((x) => co.includes(x));
          if (formats.length) return new w.BarcodeDetector({ formats });
        } catch { /* bản của trình duyệt lỗi → dùng thư viện */ }
      }
      const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
      prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? zxingWasmUrl : prefix + path) } });
      laThuVien = true;
      return new BarcodeDetector({ formats: DINH_DANG as never }) as unknown as BoDoc;
    })().catch((e) => { boDocChung = null; throw e; });
  }
  return boDocChung;
}

export function useBarcodeScanner(onDetect: (value: string) => void) {
  const [scanning, setScanning] = useState(false);
  const [supported] = useState(() => typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  useEffect(() => () => { streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);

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
    const detector = await layBoDoc();
    // ZXing (thư viện) đọc mỗi ~200 ms thay vì mỗi khung hình — iPhone đỡ nóng / giật; bản của trình duyệt đọc mỗi khung hình như cũ.
    let lanCuoi = 0;
    const tick = async () => {
      if (!streamRef.current || !videoRef.current) return;
      if (laThuVien && performance.now() - lanCuoi < 200) { requestAnimationFrame(tick); return; }
      lanCuoi = performance.now();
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
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Không đọc được ảnh"));
        img.src = url;
      });
      const detector = await layBoDoc();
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
