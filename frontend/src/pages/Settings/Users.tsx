import { useEffect, useState } from "react";
import { api, type AdminUser } from "../../api/client";
import { useAuth } from "../../context/AuthContext";

export default function UsersSettings() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<{ id: string; name: string; label: string }[]>([]);

  function load() {
    api.users.list().then((r) => setUsers(r.users));
    api.users.roles().then((r) => setRoles(r.roles));
  }

  useEffect(load, []);

  // Tự đổi vai trò/khoá chính mình có thể tự khoá quyền admin của bản thân (hiện chỉ
  // có 1 admin) — cảnh báo trước khi cho thực hiện, không chặn hẳn để không làm phức
  // tạp trường hợp có nhiều admin về sau.
  function confirmIfSelf(u: AdminUser) {
    if (u.id !== currentUser?.id) return true;
    return window.confirm(
      "Bạn đang tự đổi vai trò/trạng thái của chính tài khoản đang đăng nhập. Nếu tự bỏ quyền admin, bạn có thể mất quyền truy cập mục Cài đặt này. Tiếp tục?"
    );
  }

  async function updateRole(u: AdminUser, roleId: string) {
    if (!confirmIfSelf(u)) return;
    await api.users.update(u.id, { roleId, status: u.status === "pending" ? "active" : undefined });
    load();
  }

  async function updateStatus(u: AdminUser, status: string) {
    if (!confirmIfSelf(u)) return;
    await api.users.update(u.id, { status });
    load();
  }

  return (
    <div>
      <h2>Người dùng &amp; phân quyền</h2>
      <p className="muted">Người dùng đăng nhập lần đầu bằng Google sẽ ở trạng thái "Chờ duyệt" cho tới khi được gán vai trò.</p>

      <div className="card">
        <table>
          <thead>
            <tr><th>Email</th><th>Tên</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.name ?? "-"}</td>
                <td>
                  <select value={u.role_id} onChange={(e) => updateRole(u, e.target.value)}>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                </td>
                <td><span className={`badge badge-${u.status === "active" ? "active" : u.status === "disabled" ? "disabled" : "pending"}`}>{u.status}</span></td>
                <td className="flex-row">
                  {u.status !== "disabled" ? (
                    <button className="btn btn-danger" onClick={() => updateStatus(u, "disabled")}>Vô hiệu hoá</button>
                  ) : (
                    <button className="btn" onClick={() => updateStatus(u, "active")}>Kích hoạt lại</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
