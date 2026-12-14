import { useEffect, useState, type ReactNode } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// 14/12/2026 ("thêm nút cài đặt vào điện thoại"): bắt sự kiện beforeinstallprompt NGAY lúc nạp module (main.tsx import sớm) —
// Chrome chỉ phát 1 lần lúc tải trang, component gắn muộn (sau đăng nhập) sẽ lỡ → trước đây nút ở khung mới không bao giờ hiện.
let hoan: BeforeInstallPromptEvent | null = null;
const nghe = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); hoan = e as BeforeInstallPromptEvent; nghe.forEach((f) => f()); });
  window.addEventListener("appinstalled", () => { hoan = null; nghe.forEach((f) => f()); });
}

// Chữ đậm trong tấm hướng dẫn: CSS khung tô <b> trong .sheet màu trắng → dùng span đậm, màu chữ thường.
const B = ({ children }: { children: ReactNode }) => <span style={{ fontWeight: 700, color: "var(--ink, #1d1d1f)" }}>{children}</span>;

export function daCaiApp() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}
const laIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const laDienThoai = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent);

/** Nút "Cài app" — Android/Chrome: hộp cài đặt của trình duyệt; iOS Safari / trình duyệt không hỗ trợ: hướng dẫn thêm vào Màn hình chính. */
export default function InstallAppButton({ kieu = "btn" }: { kieu?: "btn" | "nho" }) {
  const [, ve] = useState(0);
  const [huongDan, setHuongDan] = useState(false);
  useEffect(() => { const f = () => ve((x) => x + 1); nghe.add(f); return () => { nghe.delete(f); }; }, []);
  if (daCaiApp() || !laDienThoai()) return null;

  async function bam() {
    if (hoan) { const p = hoan; await p.prompt(); await p.userChoice; hoan = null; ve((x) => x + 1); return; }
    setHuongDan(true);
  }
  return (
    <>
      {kieu === "nho"
        ? <button className="ib" aria-label="Cài app vào điện thoại" title="Cài app vào điện thoại" onClick={bam}>
            <svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 19h14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        : <button className="btn" onClick={bam}>⤓ Cài app vào điện thoại</button>}
      {huongDan && <>
        <div className="scrim open" onClick={() => setHuongDan(false)} />
        <div className="sheet gd-p open" role="dialog" aria-label="Cài app"><div className="grab" /><h5>Cài app Kho vận 3T</h5>
          {laIos()
            ? <p>Trên <B>Safari</B>: bấm nút <B>Chia sẻ</B> (ô vuông mũi tên lên) → chọn <B>“Thêm vào MH chính”</B> → <B>Thêm</B>.</p>
            : <p>Trên <B>Chrome</B>: bấm <B>⋮</B> (góc trên phải) → <B>“Cài đặt ứng dụng”</B> hoặc <B>“Thêm vào màn hình chính”</B>.</p>}
          <p className="muted" style={{ fontSize: 12.5 }}>Sau khi cài, mở app từ biểu tượng trên màn hình chính — chạy toàn màn hình như app thường.</p>
          <button className="btn pri" style={{ width: "100%" }} onClick={() => setHuongDan(false)}>Đã hiểu</button>
        </div>
      </>}
    </>
  );
}
