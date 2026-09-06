import { useLocation, useNavigate } from "react-router-dom";
import { useAuth, hasPermission } from "../context/AuthContext";

// Nút nổi truy cập nhanh vào chế độ quét/nhập mã nhận hàng — chỉ hiện trên
// mobile (CSS, xem .quick-receive-fab) vì đó là nơi thao tác này diễn ra
// nhiều nhất (nhân viên kho cầm điện thoại tại bến xe). Ẩn khi đã ở ngay
// trang Nhận hàng để khỏi thừa.
export default function QuickReceiveFab() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (!hasPermission(user, "shipments:receive")) return null;
  if (location.pathname === "/shipments/receive") return null;

  return (
    <button
      type="button"
      className="quick-receive-fab"
      aria-label="Quét hoặc nhập nhanh mã nhận hàng"
      onClick={() => navigate("/shipments/receive?scan=1")}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M4 8V5.5C4 4.67 4.67 4 5.5 4H8" stroke="white" strokeWidth="2" strokeLinecap="round" />
        <path d="M20 8V5.5C20 4.67 19.33 4 18.5 4H16" stroke="white" strokeWidth="2" strokeLinecap="round" />
        <path d="M4 16v2.5C4 19.33 4.67 20 5.5 20H8" stroke="white" strokeWidth="2" strokeLinecap="round" />
        <path d="M20 16v2.5c0 .83-.67 1.5-1.5 1.5H16" stroke="white" strokeWidth="2" strokeLinecap="round" />
        <path d="M4 12h16" stroke="white" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  );
}
