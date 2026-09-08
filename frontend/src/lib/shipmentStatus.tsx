import type { ReactNode } from "react";

// "qc_rejected" (thêm 2026-09-08, Luồng C — xem Artifact "Ma trận luồng Kho vận"): đơn "TRA-" đã
// nhận vật lý nhưng QC bên linh-kien-app từ chối — hàng vẫn ở kho, xử lý thủ công (không tự tạo
// lượt xuất trả lại KTV), khác "damaged" (hư hỏng khi Kho tự phát hiện) ở chỗ đây là quyết định
// nghiệp vụ từ hệ gốc báo về (POST /api/v1/inbound/orders/:code/status).
export type BoxStatus = "pending" | "received" | "handed_over" | "damaged" | "cancelled" | "qc_rejected";

export const STATUS_LABEL: Record<BoxStatus, string> = {
  pending: "Chờ nhận",
  received: "Đã nhận kho",
  handed_over: "Đã bàn giao",
  damaged: "Hư hỏng",
  cancelled: "Đã huỷ",
  qc_rejected: "Đã nhận — QC từ chối, chờ xử lý thủ công",
};

// Icon + màu cho từng trạng thái — dùng chung cho card đơn hàng và ô thống kê,
// tái dùng đúng bảng màu badge đã có (index.css) thay vì bịa thêm màu mới.
const ICONS: Record<BoxStatus, ReactNode> = {
  pending: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="9" stroke="white" strokeWidth="2" />
      <path d="M12 7v5l3.5 2" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  received: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M3.5 8.5 12 4l8.5 4.5v7L12 20l-8.5-4.5v-7Z" stroke="white" strokeWidth="2" strokeLinejoin="round" />
      <path d="M3.5 8.5 12 13l8.5-4.5M12 13v7" stroke="white" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
  handed_over: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="9" stroke="white" strokeWidth="2" />
      <path d="M8 12.5l2.5 2.5L16 9.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  damaged: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 3.5 21 19.5H3L12 3.5Z" stroke="white" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 10v4" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17" r="0.5" fill="white" stroke="white" />
    </svg>
  ),
  cancelled: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="9" stroke="white" strokeWidth="2" />
      <path d="M9 9l6 6M15 9l-6 6" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  qc_rejected: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="12" r="9" stroke="white" strokeWidth="2" />
      <path d="M12 7.5v6" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="16.5" r="0.75" fill="white" />
    </svg>
  ),
};

// Trùng đúng màu đã dùng cho .badge-* trong index.css (không thêm màu mới).
const COLORS: Record<BoxStatus, string> = {
  pending: "var(--warning)",
  received: "var(--primary)",
  handed_over: "var(--success)",
  damaged: "var(--danger)",
  cancelled: "var(--muted)",
  qc_rejected: "var(--danger)",
};

export const STATUS_ORDER: BoxStatus[] = ["pending", "received", "handed_over", "qc_rejected", "damaged", "cancelled"];

export function StatusIcon({ status }: { status: string }) {
  const s = status as BoxStatus;
  return (
    <span className="status-icon" style={{ background: COLORS[s] ?? "var(--muted)" }}>
      {ICONS[s] ?? null}
    </span>
  );
}
