import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth, hasPermission } from "../context/AuthContext";
import InstallAppButton from "./InstallAppButton";
import QuickReceiveFab from "./QuickReceiveFab";
import BottomTabBar from "./BottomTabBar";

export default function Layout() {
  const { user, logout } = useAuth();
  const isAdmin = hasPermission(user, "*");
  const canReceive = hasPermission(user, "shipments:receive");
  const canViewReports = hasPermission(user, "reports:view");
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  // Đóng menu di động mỗi khi chuyển trang
  useEffect(() => setNavOpen(false), [location.pathname]);

  return (
    <div className="app-shell">
      <div className={`sidebar-backdrop ${navOpen ? "open" : ""}`} onClick={() => setNavOpen(false)} />
      <aside className={`sidebar ${navOpen ? "open" : ""}`}>
        <h1>Kho &amp; Điều vận</h1>
        <nav>
          <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
            Tổng quan
          </NavLink>
          <NavLink to="/shipments" className={({ isActive }) => (isActive ? "active" : "")}>
            Đơn hàng
          </NavLink>
          {canReceive && (
            <NavLink to="/shipments/receive" className={({ isActive }) => (isActive ? "active" : "")}>
              Nhận hàng (bến xe)
            </NavLink>
          )}
          {canViewReports && (
            <NavLink to="/reports" className={({ isActive }) => (isActive ? "active" : "")}>
              Báo cáo
            </NavLink>
          )}
          {isAdmin && (
            <>
              <div className="section-title">Cài đặt</div>
              <NavLink to="/settings/departments" className={({ isActive }) => (isActive ? "active" : "")}>
                Phòng ban / Bộ phận
              </NavLink>
              <NavLink to="/settings/external-systems" className={({ isActive }) => (isActive ? "active" : "")}>
                Hệ thống liên quan
              </NavLink>
              <NavLink to="/settings/partners" className={({ isActive }) => (isActive ? "active" : "")}>
                Đối tác
              </NavLink>
              <NavLink to="/settings/brands" className={({ isActive }) => (isActive ? "active" : "")}>
                Hãng
              </NavLink>
              <NavLink to="/settings/users" className={({ isActive }) => (isActive ? "active" : "")}>
                Người dùng
              </NavLink>
              <NavLink to="/settings/drive" className={({ isActive }) => (isActive ? "active" : "")}>
                Google Drive
              </NavLink>
            </>
          )}
        </nav>
        <div className="sidebar-version">v{__APP_VERSION__}</div>
      </aside>
      <div className="main">
        <div className="topbar">
          <button className="hamburger" aria-label="Mở menu" onClick={() => setNavOpen(true)}>
            <span />
          </button>
          <div className="user">
            <InstallAppButton />
            {user?.picture && <img src={user.picture} alt="" />}
            <span>
              {user?.name ?? user?.email} · <span className="muted">{user?.roleName}</span>
            </span>
            <button className="btn" onClick={logout}>
              Đăng xuất
            </button>
          </div>
        </div>
        <Outlet />
      </div>
      <QuickReceiveFab />
      <BottomTabBar onOpenMenu={() => setNavOpen(true)} />
    </div>
  );
}
