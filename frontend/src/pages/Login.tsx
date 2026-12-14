import { useSearchParams, Navigate } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import InstallAppButton from "../components/InstallAppButton";
import { KhungDon } from "../components/KhungDon";

const ERROR_MESSAGES: Record<string, string> = {
  invalid_state: "Phiên đăng nhập không hợp lệ, vui lòng thử lại.",
  email_not_verified: "Email Google chưa được xác minh.",
  disabled: "Tài khoản của bạn đã bị vô hiệu hoá.",
  server_error: "Có lỗi xảy ra, vui lòng thử lại sau.",
};

/** Màn đăng nhập (14/12/2026: phong cách Apple — KhungDon). */
export default function Login() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const error = params.get("error");

  if (!loading && user) return <Navigate to="/" replace />;

  return (
    <KhungDon tieuDe="Quản lý hàng về kho" phu="Đăng nhập bằng tài khoản Google được cấp quyền để tiếp tục." chan={<><InstallAppButton /><a className="btn" href="/huong-dan/" target="_blank" rel="noopener">Hướng dẫn sử dụng</a></>}>
      {error && <div className="kd-loi" role="alert">{ERROR_MESSAGES[error] ?? "Đăng nhập thất bại."}</div>}
      <a className="btn pri kd-nut" href={api.auth.loginUrl()}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#fff" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.57-2.47C16.68 3.7 14.55 2.75 12 2.75 6.89 2.75 2.75 6.89 2.75 12s4.14 9.25 9.25 9.25c5.34 0 8.88-3.75 8.88-9.03 0-.61-.07-1.07-.15-1.53z" /></svg>
        Đăng nhập với Google
      </a>
    </KhungDon>
  );
}
