import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import "./index.css";
// Khung giao diện 3T (07/12/2026, skill khung-giao-dien-3t): CSS demo → vá bổ sung → màu thương hiệu khovan (thứ tự này phải giữ).
import "./gd/demo.css";
import "./gd/bo-sung.css";
import "./gd/khovan.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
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
