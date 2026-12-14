import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import { useThanhTren } from "../../gd/ThanhTren";
import { TheHop } from "../../gd/Khoi";
import { ThanhViec } from "../../components/ThanhViec";

/** Google Drive (14/12/2026: khung 3T — thẻ trạng thái + nút Kết nối / Ngắt ở thanh việc đáy). */
export default function DriveSettings() {
  const [status, setStatus] = useState<{ connected: boolean; account_email: string | null } | null>(null);
  const [params] = useSearchParams();
  useThanhTren({ tieuDe: "Google Drive" }, []);

  function load() {
    api.drive.status().then(setStatus);
  }

  useEffect(load, []);

  async function connect() {
    const { url } = await api.drive.connect();
    window.location.href = url;
  }

  async function disconnect() {
    if (!confirm("Ngắt kết nối Google Drive? Ảnh mới sẽ không tải lên được tới khi kết nối lại.")) return;
    await api.drive.disconnect();
    load();
  }

  const loi = params.get("error");
  return (
    <div className="gd-p">
      <div className="note" style={{ marginBottom: 10 }}>Ảnh thùng hàng được tải lên thư mục Google Drive của tài khoản admin đã uỷ quyền dưới đây. Mỗi đơn hàng có 1 thư mục con theo mã đơn.</div>
      {loi && (
        <div className="note" style={{ marginBottom: 10, background: "var(--coral-100,#ffe7e5)", color: "var(--coral-600,#d70015)" }}>
          {loi === "no_refresh_token"
            ? "Google không trả về refresh token (có thể do đã từng cấp quyền trước đó). Vào myaccount.google.com/permissions, thu hồi quyền của ứng dụng rồi thử kết nối lại."
            : "Kết nối Google Drive thất bại, vui lòng thử lại."}
        </div>
      )}
      {params.get("connected") && <div className="note" style={{ marginBottom: 10, background: "var(--teal-100,#e2f6e7)", color: "var(--teal-600,#1d8a3c)" }}>Kết nối Google Drive thành công.</div>}
      <div style={{ maxWidth: 560 }}>
        <TheHop tieuDe="Kết nối" dong={!status ? [["Trạng thái", "Đang tải…"]] : status.connected
          ? [["Trạng thái", "Đã kết nối", "grn"], ["Tài khoản", status.account_email ?? "—"]]
          : [["Trạng thái", "Chưa kết nối", "red"]]} />
      </div>
      {status && (
        <ThanhViec buoc="Google Drive" vaiTro="Admin" moTa={status.connected ? `Đang dùng ${status.account_email ?? ""}` : "Chưa kết nối — ảnh thùng hàng chưa tải lên được"}
          chinh={status.connected ? null : { label: "Kết nối tài khoản Google", onClick: connect }}
          phu={status.connected ? [{ label: "Ngắt kết nối", onClick: disconnect, nguyHiem: true }, { label: "Kết nối tài khoản khác", onClick: connect }] : []} />
      )}
    </div>
  );
}
