import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Bắt buộc phải có service worker (dù tối giản) để trình duyệt coi app là
// "installable" trên mobile (tạo shortcut màn hình chính).
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Không chặn app nếu đăng ký service worker thất bại (vd dev qua http không phải localhost)
    });
  });
}
