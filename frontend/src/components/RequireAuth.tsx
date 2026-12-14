import { Navigate } from "react-router-dom";
import { useAuth, hasPermission } from "../context/AuthContext";
import { KhungDon } from "./KhungDon";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, refresh } = useAuth();
  if (loading) return <KhungDon tieuDe="Đang tải…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.roleName === "pending") {
    // 14/12/2026: màn "Đang chờ duyệt" theo phong cách Apple (trước: .login-box viền 360px) + luồng 3 mốc + nút Kiểm tra lại / Đăng xuất.
    return (
      <KhungDon tieuDe="Đang chờ duyệt" phu={<>Tài khoản <b>{user.email}</b> đã đăng nhập thành công nhưng chưa được quản trị viên gán vai trò.</>}>
        <ol className="kd-moc" aria-label="Tiến trình cấp quyền">
          <li className="xong" title="Đã đăng nhập Google"><i>✓</i><span>Đăng nhập</span></li>
          <li className="dang" title="Quản trị viên gán vai trò ở Cài đặt › Người dùng"><i>2</i><span>Chờ gán vai trò</span></li>
          <li title="Sau khi được gán vai trò"><i>3</i><span>Dùng app</span></li>
        </ol>
        <div className="kd-ghichu">Liên hệ quản trị viên hệ thống để được gán vai trò (Kho / Kế toán / SCVP…), rồi bấm <b>Kiểm tra lại</b>.</div>
        <div className="kd-hang">
          <button className="btn" onClick={() => logout()}>Đăng xuất</button>
          <button className="btn pri" onClick={() => refresh()}>Kiểm tra lại</button>
        </div>
      </KhungDon>
    );
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!hasPermission(user, "*")) return <Navigate to="/" replace />;
  return <>{children}</>;
}
