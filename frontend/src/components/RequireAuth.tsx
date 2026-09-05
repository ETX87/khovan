import { Navigate } from "react-router-dom";
import { useAuth, hasPermission } from "../context/AuthContext";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="main">Đang tải...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.roleName === "pending") {
    return (
      <div className="login-screen">
        <div className="login-box">
          <h2>Đang chờ duyệt</h2>
          <p className="muted">
            Tài khoản {user.email} đã đăng nhập thành công nhưng chưa được quản trị viên gán vai trò.
            Vui lòng liên hệ quản trị viên hệ thống.
          </p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!hasPermission(user, "*")) return <Navigate to="/" replace />;
  return <>{children}</>;
}
