import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, request, type AdminUser } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useThanhTren, useToast } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";

type U = AdminUser & { mien?: string | null };

// NGƯỜI DÙNG & PHÂN QUYỀN (07/12/2026, khung 3T): bảng Excel dùng chung; thêm Miền (MB / MN / cả 2) — lọc hàng đợi Kho theo miền như app Bảo hành.
export default function UsersSettings() {
  const { user: me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  useThanhTren({ tieuDe: "Người dùng & phân quyền", phu: "Cài đặt" }, []);
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.users.list() });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.users.roles() });
  const dsRole = roles.data?.roles ?? [];

  async function capNhat(u: U, data: Record<string, unknown>) {
    if (u.id === me?.id && (data.roleId || data.status) &&
      !window.confirm("Bạn đang đổi vai trò / trạng thái của chính mình — có thể mất quyền vào Cài đặt. Tiếp tục?")) return;
    try { await request(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify(data) }); qc.invalidateQueries({ queryKey: ["users"] }); toast("Đã lưu"); }
    catch (e) { toast((e as Error).message); }
  }

  const cot: CotBang<U>[] = [
    { k: "email", l: "Email", t: "text", m: "title" },
    { k: "name", l: "Tên", t: "text", m: "sub", v: (u) => u.name ?? "" },
    { k: "role", l: "Vai trò", t: "set", v: (u) => dsRole.find((r) => r.id === u.role_id)?.label ?? u.role_id,
      r: (u) => <select className="inp" style={{ padding: "4px 8px" }} value={u.role_id} onClick={(e) => e.stopPropagation()}
        onChange={(e) => capNhat(u, { roleId: e.target.value, status: u.status === "pending" ? "active" : undefined })}>
        {dsRole.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select> },
    { k: "mien", l: "Miền", t: "set", v: (u) => (u.mien === "MB" ? "Miền Bắc" : u.mien === "MN" ? "Miền Nam" : "Cả 2 miền"),
      r: (u) => <select className="inp" style={{ padding: "4px 8px" }} value={u.mien ?? ""} onClick={(e) => e.stopPropagation()} onChange={(e) => capNhat(u, { mien: e.target.value })}>
        <option value="">Cả 2 miền</option><option value="MB">Miền Bắc</option><option value="MN">Miền Nam</option></select> },
    { k: "status", l: "Trạng thái", t: "set", m: "badge", v: (u) => ({ active: "Hoạt động", pending: "Chờ duyệt", disabled: "Vô hiệu" } as Record<string, string>)[u.status] ?? u.status,
      r: (u) => <span className={`badge ${u.status === "active" ? "b-ok" : u.status === "disabled" ? "b-err" : "b-warn"}`}>{({ active: "Hoạt động", pending: "Chờ duyệt", disabled: "Vô hiệu" } as Record<string, string>)[u.status] ?? u.status}</span> },
    { k: "tt", l: "", r: (u) => u.status !== "disabled"
      ? <button className="btn sm warn-o" onClick={(e) => { e.stopPropagation(); capNhat(u, { status: "disabled" }); }}>Vô hiệu hoá</button>
      : <button className="btn sm" onClick={(e) => { e.stopPropagation(); capNhat(u, { status: "active" }); }}>Kích hoạt lại</button> },
  ];

  return (
    <div className="gd-p">
      <div className="note blue" style={{ marginBottom: 12 }}>Người đăng nhập Google lần đầu ở trạng thái "Chờ duyệt" tới khi được gán vai trò. Kho cần có tài khoản Kho đang hoạt động
        ở app Bảo hành / app Đặt linh kiện cùng email để khovan báo được sang 2 app đó.</div>
      <BangDemo id="nguoi-dung" cot={cot} dong={(users.data?.users ?? []) as U[]} tieuDe="Người dùng" khoa={(u) => u.id} tenFile="nguoi-dung" />
    </div>
  );
}
