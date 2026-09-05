import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../api/client";

export default function DriveSettings() {
  const [status, setStatus] = useState<{ connected: boolean; account_email: string | null } | null>(null);
  const [params] = useSearchParams();

  function load() {
    api.drive.status().then(setStatus);
  }

  useEffect(load, []);

  async function connect() {
    const { url } = await api.drive.connect();
    window.location.href = url;
  }

  async function disconnect() {
    if (!confirm("Ngắt kết nối Google Drive?")) return;
    await api.drive.disconnect();
    load();
  }

  return (
    <div>
      <h2>Google Drive</h2>
      <p className="muted">
        Ảnh thùng hàng được tải lên thư mục Google Drive của tài khoản cá nhân admin đã uỷ quyền dưới đây.
        Mỗi đơn hàng sẽ có 1 thư mục con theo mã đơn.
      </p>

      {params.get("error") && (
        <p className="error-text">
          {params.get("error") === "no_refresh_token"
            ? "Google không trả về refresh token (có thể do đã từng cấp quyền trước đó). Vào https://myaccount.google.com/permissions, thu hồi quyền của ứng dụng rồi thử kết nối lại."
            : "Kết nối Google Drive thất bại, vui lòng thử lại."}
        </p>
      )}
      {params.get("connected") && <p style={{ color: "var(--success)" }}>Kết nối Google Drive thành công.</p>}

      <div className="card">
        {!status ? (
          <p className="muted">Đang tải...</p>
        ) : status.connected ? (
          <>
            <p>
              Đang kết nối với tài khoản: <strong>{status.account_email}</strong>
            </p>
            <button className="btn btn-danger" onClick={disconnect}>Ngắt kết nối</button>
          </>
        ) : (
          <>
            <p>Chưa kết nối Google Drive.</p>
            <button className="btn btn-primary" onClick={connect}>Kết nối tài khoản Google</button>
          </>
        )}
      </div>
    </div>
  );
}
