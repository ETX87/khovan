import { useSearchParams, Navigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import InstallAppButton from "../components/InstallAppButton";

const ERROR_MESSAGES: Record<string, string> = {
  invalid_state: "Phiên đăng nhập không hợp lệ, vui lòng thử lại.",
  email_not_verified: "Email Google chưa được xác minh.",
  disabled: "Tài khoản của bạn đã bị vô hiệu hoá.",
  server_error: "Có lỗi xảy ra, vui lòng thử lại sau.",
};

export default function Login() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const error = params.get("error");

  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <div className="login-screen">
      <div className="login-box">
        <h2>Quản lý hàng về kho</h2>
        <p className="muted">Đăng nhập bằng tài khoản Google được cấp quyền để tiếp tục.</p>
        {error && <p className="error-text">{ERROR_MESSAGES[error] ?? "Đăng nhập thất bại."}</p>}
        <a className="btn btn-primary" href={api.auth.loginUrl()} style={{ marginTop: 12 }}>
          Đăng nhập với Google
        </a>
        <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
          <InstallAppButton />
        </div>
      </div>
    </div>
  );
}
