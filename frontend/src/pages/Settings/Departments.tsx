import { useEffect, useState } from "react";
import { api, type Department } from "../../api/client";

export default function DepartmentsSettings() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [form, setForm] = useState({ code: "", name: "", description: "", webhookUrl: "" });
  const [newKeys, setNewKeys] = useState<{ apiKey: string; webhookSecret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    api.departments.list().then((r) => setDepartments(r.departments));
  }

  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { department } = await api.departments.create({
        code: form.code,
        name: form.name,
        description: form.description || undefined,
        webhookUrl: form.webhookUrl || undefined,
        subscribedEvents: ["received", "ticket_created"],
      });
      setNewKeys({ apiKey: department.apiKey, webhookSecret: department.webhookSecret });
      setForm({ code: "", name: "", description: "", webhookUrl: "" });
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(d: Department) {
    await api.departments.update(d.id, { active: !d.active });
    load();
  }

  async function rotateKey(d: Department) {
    const { apiKey } = await api.departments.rotateKey(d.id);
    alert(`API key mới cho ${d.name}:\n${apiKey}`);
    load();
  }

  return (
    <div>
      <h2>Phòng ban / Bộ phận liên quan</h2>
      <p className="muted">
        Khai báo các phòng ban sẽ nhận thông tin mã hàng hóa, giao vận qua API tra cứu (Pull) và/hoặc
        webhook tự động (Push) mỗi khi kho nhận hàng / bàn giao.
      </p>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Thêm phòng ban mới</h3>
        <form onSubmit={handleCreate}>
          <div className="field">
            <label>Mã phòng ban</label>
            <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="VD: CSKH" />
          </div>
          <div className="field">
            <label>Tên phòng ban</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="VD: Chăm sóc khách hàng" />
          </div>
          <div className="field">
            <label>Mô tả</label>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="field">
            <label>Webhook URL (tuỳ chọn, để nhận đẩy tự động)</label>
            <input value={form.webhookUrl} onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })} placeholder="https://..." />
          </div>
          {error && <p className="error-text">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>Tạo phòng ban</button>
        </form>

        {newKeys && (
          <div className="card" style={{ marginTop: 16, background: "#fffbea" }}>
            <p><strong>Lưu lại ngay — API key chỉ hiển thị 1 lần:</strong></p>
            <div className="kv-copy">API key (Pull API - header X-Api-Key): {newKeys.apiKey}</div>
            <div className="kv-copy" style={{ marginTop: 6 }}>Webhook secret (ký HMAC header X-Signature): {newKeys.webhookSecret}</div>
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Danh sách phòng ban</h3>
        <table>
          <thead>
            <tr>
              <th>Mã</th><th>Tên</th><th>Webhook</th><th>Trạng thái</th><th></th>
            </tr>
          </thead>
          <tbody>
            {departments.map((d) => (
              <tr key={d.id}>
                <td>{d.code}</td>
                <td>{d.name}</td>
                <td className="muted">{d.webhook_url ?? "(chưa đăng ký)"}</td>
                <td><span className={`badge badge-${d.active ? "active" : "disabled"}`}>{d.active ? "Hoạt động" : "Đã tắt"}</span></td>
                <td className="flex-row">
                  <button className="btn" onClick={() => rotateKey(d)}>Cấp lại API key</button>
                  <button className="btn" onClick={() => toggleActive(d)}>{d.active ? "Tắt" : "Bật"}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
