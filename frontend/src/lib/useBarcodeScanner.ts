import { useEffect, useRef, useState } from "react";

// Hook quét mã vạch / QR bằng camera (BarcodeDetector) — tách từ màn "Tiếp nhận thùng hàng" cũ (pages/Shipments/Receive.tsx, gỡ 14/12/2026).
// Dùng ở Giao nhận › Nhận hàng.

// Hỗ trợ quét QR/mã vạch bằng camera trình duyệt khi có BarcodeDetector (Chrome/Edge Android).
// Nếu trình duyệt không hỗ trợ, ẩn nút quét — nhân viên vẫn nhập tay mã đơn hàng bình thường.
export function useBarcodeScanner(onDetect: (value: string) => void) {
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
