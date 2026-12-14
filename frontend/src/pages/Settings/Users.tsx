import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, request, type AdminUser } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { ThanhViec } from "../../components/ThanhViec";
import { BangDemo, type CotBang } from "../../gd/Bang";

type U = AdminUser & { mien?: string | null };

// NGƯỜI DÙNG & PHÂN QUYỀN (07/12/2026, khung 3T): bảng Excel dùng chung; thêm Miền (MB / MN / cả 2) — lọc hàng đợi Kho theo miền như app Bảo hành.
// 14/12/2026: bấm 1 dòng (cả điện thoại) → tấm trượt đổi Vai trò / Miền + Vô hiệu hoá / Kích hoạt lại (trước: thẻ điện thoại không đổi được vai trò);
// nút Vô hiệu hoá chuyển khỏi dòng bảng vào tấm trượt; thanh việc đáy đếm tài khoản chờ duyệt.
const TT: Record<string, string> = { active: "Hoạt động", pending: "Chờ duyệt", disabled: "Vô hiệu" };

export default function UsersSettings() {
  const { user: me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  useThanhTren({ tieuDe: "Người dùng & phân quyền", phu: "Cài đặt" }, []);
  const users = useQuery({ queryKey: ["users"], queryFn: () => api.users.list() });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.users.roles() });
  const dsRole = roles.data?.roles ?? [];
  const [dangSua, setDangSua] = useState<string | null>(null);
  const [chiCho, setChiCho] = useState(false);

  async function capNhat(u: U, data: Record<string, unknown>) {
    if (u.id === me?.id && (data.roleId || data.status) &&
      !window.confirm("Bạn đang đổi vai trò / trạng thái của chính mình — có thể mất quyền vào Cài đặt. Tiếp tục?")) return false;
    try { await request(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify(data) }); qc.invalidateQueries({ queryKey: ["users"] }); toast("Đã lưu"); return true; }
    catch (e) { toast((e as Error).message); return false; }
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
  ];

  const ds = (users.data?.users ?? []) as U[];
  const soCho = ds.filter((u) => u.status === "pending").length;
  const sua = ds.find((u) => u.id === dangSua) ?? null;

  return (
    <div className="gd-p">
      <div className="note blue" style={{ marginBottom: 12 }}>Người đăng nhập Google lần đầu ở trạng thái "Chờ duyệt" tới khi được gán vai trò. Kho cần có tài khoản Kho đang hoạt động
        ở app Bảo hành / app Đặt linh kiện cùng email để khovan báo được sang 2 app đó.</div>
      {chiCho && <div style={{ marginBottom: 10 }}><span className="chip">Đang lọc: Chờ duyệt<button onClick={() => setChiCho(false)} aria-label="Bỏ lọc">×</button></span></div>}
      <BangDemo id="nguoi-dung" cot={cot} dong={chiCho ? ds.filter((u) => u.status === "pending") : ds} tieuDe="Người dùng" khoa={(u) => u.id} tenFile="nguoi-dung"
        bam={(u) => setDangSua(u.id)} />
      <ThanhViec buoc="Người dùng" vaiTro="Admin" moTa={soCho ? `${soCho} tài khoản chờ gán vai trò — bấm 1 dòng để gán` : `${ds.length} tài khoản · bấm 1 dòng để đổi vai trò / miền`}
        chinh={soCho && !chiCho ? { label: `Xem ${soCho} chờ duyệt`, onClick: () => setChiCho(true) } : null} />
      {sua && (
        <TamTruot tieuDe={sua.name ?? sua.email} onClose={() => setDangSua(null)} ft={<>
          <button className="btn" onClick={() => setDangSua(null)}>Đóng</button><span style={{ flex: 1 }} />
          {sua.status !== "disabled"
            ? <button className="btn warn-o" onClick={() => capNhat(sua, { status: "disabled" })}>Vô hiệu hoá</button>
            : <button className="btn pri" onClick={() => capNhat(sua, { status: "active" })}>Kích hoạt lại</button>}
        </>}>
          <div className="muted" style={{ fontSize: 13, marginBottom: 12, overflowWrap: "anywhere" }}>{sua.email} · {TT[sua.status] ?? sua.status}</div>
          <span className="fl">Vai trò</span>
          <select className="inp" value={sua.role_id} style={{ marginBottom: 10 }} onChange={(e) => capNhat(sua, { roleId: e.target.value, status: sua.status === "pending" ? "active" : undefined })}>
            {dsRole.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
          <span className="fl">Miền</span>
          <select className="inp" value={sua.mien ?? ""} onChange={(e) => capNhat(sua, { mien: e.target.value })}>
            <option value="">Cả 2 miền</option><option value="MB">Miền Bắc</option><option value="MN">Miền Nam</option></select>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>Thay đổi lưu ngay khi chọn.</div>
        </TamTruot>
      )}
    </div>
  );
}
