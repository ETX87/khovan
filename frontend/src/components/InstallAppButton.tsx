import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isMobileDevice() {
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}

// Nút "Cài đặt ứng dụng" — tạo shortcut màn hình chính trên điện thoại. Trên
// Android/Chrome dùng sự kiện beforeinstallprompt; trên iOS Safari (không hỗ trợ
// sự kiện này) hiển thị hướng dẫn dùng nút Chia sẻ > Thêm vào MH chính.
export default function InstallAppButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone());
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    if (installed) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [installed]);

  if (installed) return null;
  if (!isMobileDevice()) return null; // chỉ cần "cài vào màn hình chính" trên điện thoại, web desktop không cần
  if (!deferredPrompt && !isIos()) return null; // trình duyệt di động không hỗ trợ sự kiện này -> ẩn nút

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      return;
    }
    if (isIos()) setShowIosHint(true);
  }

  return (
    <div style={{ position: "relative" }}>
      <button className="btn" onClick={handleClick} title="Thêm ứng dụng vào màn hình chính">
        Cài đặt ứng dụng
      </button>
      {showIosHint && (
        <div
          className="card"
          style={{ position: "absolute", right: 0, top: "110%", width: 240, zIndex: 20, fontSize: 13 }}
        >
          Trên Safari: bấm biểu tượng <b>Chia sẻ</b> (hình vuông mũi tên lên) rồi chọn{" "}
          <b>"Thêm vào MH chính"</b>.
          <div style={{ marginTop: 8, textAlign: "right" }}>
            <button className="btn" onClick={() => setShowIosHint(false)}>Đóng</button>
          </div>
        </div>
      )}
    </div>
  );
}
