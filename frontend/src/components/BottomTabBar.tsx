import { NavLink, useNavigate } from "react-router-dom";
import { useAuth, hasPermission } from "../context/AuthContext";

const ICONS = {
  home: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
  list: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="5" width="16" height="4" rx="1" stroke="currentColor" strokeWidth="2" />
      <rect x="4" y="15" width="16" height="4" rx="1" stroke="currentColor" strokeWidth="2" />
    </svg>
  ),
  scan: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 8V5.5C4 4.67 4.67 4 5.5 4H8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M20 8V5.5C20 4.67 19.33 4 18.5 4H16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M4 16v2.5C4 19.33 4.67 20 5.5 20H8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M20 16v2.5c0 .83-.67 1.5-1.5 1.5H16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M4 12h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  menu: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
};

// Thanh tab dưới cùng cho mobile (theo mẫu tham khảo) - chỉ liệt kê đúng các mục
// người dùng thực sự có quyền dùng, "Menu" mở lại đúng sidebar/drawer hiện có
// (không tạo thêm 1 hệ điều hướng riêng) để không trùng lặp với "Cài đặt".
export default function BottomTabBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canReceive = hasPermission(user, "shipments:receive");

  return (
    <nav className="bottom-tab-bar">
      <NavLink to="/" end className={({ isActive }) => `bottom-tab ${isActive ? "active" : ""}`}>
        {ICONS.home}
        <span>Trang chủ</span>
      </NavLink>
      <NavLink to="/shipments" className={({ isActive }) => `bottom-tab ${isActive ? "active" : ""}`}>
        {ICONS.list}
        <span>Đơn hàng</span>
      </NavLink>
      {canReceive && (
        <button type="button" className="bottom-tab" onClick={() => navigate("/shipments/receive?scan=1")}>
          {ICONS.scan}
          <span>Quét mã</span>
        </button>
      )}
      <button type="button" className="bottom-tab" onClick={onOpenMenu}>
        {ICONS.menu}
        <span>Menu</span>
      </button>
    </nav>
  );
}
