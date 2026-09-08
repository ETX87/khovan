import { Fragment, useEffect, useState } from "react";
import { api, type ExternalSystem } from "../../api/client";

const EMPTY_FORM = { code: "", name: "", description: "", lookupUrl: "", lookupAuthHeader: "", lookupApiKey: "", actionApiKey: "" };

export default function ExternalSystemsSettings() {
  const [systems, setSystems] = useState<ExternalSystem[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ lookupUrl: "", lookupAuthHeader: "", lookupApiKey: "", actionApiKey: "" });

  function load() {
    api.externalSystems.list().then((r) => setSystems(r.externalSystems));
  }

  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { externalSystem } = await api.externalSystems.create({
        code: form.code,
        name: form.name,
        description: form.description || undefined,
        lookupUrl: form.lookupUrl || undefined,
        lookupAuthHeader: form.lookupAuthHeader || undefined,
        lookupApiKey: form.lookupApiKey || undefined,
        actionApiKey: form.actionApiKey || undefined,
      });
      setNewKey(externalSystem.apiKey);
      setForm(EMPTY_FORM);
      load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(s: ExternalSystem) {
    await api.externalSystems.update(s.id, { active: !s.active });
    load();
  }

  async function rotateKey(s: ExternalSystem) {
    const { apiKey } = await api.externalSystems.rotateKey(s.id);
    alert(`API key mới cho ${s.name}:\n${apiKey}`);
    load();
  }

  function startEdit(s: ExternalSystem) {
    setEditingId(s.id);
    setEditForm({ lookupUrl: s.lookup_url ?? "", lookupAuthHeader: s.lookup_auth_header ?? "", lookupApiKey: "", actionApiKey: "" });
  }

  async function saveEdit(id: string) {
    await api.externalSystems.update(id, {
      lookupUrl: editForm.lookupUrl,
      lookupAuthHeader: editForm.lookupAuthHeader || undefined,
      lookupApiKey: editForm.lookupApiKey || undefined,
      actionApiKey: editForm.actionApiKey || undefined,
    });
    setEditingId(null);
    load();
  }

  return (
    <div>
      <h2>Hệ thống liên quan</h2>
      <p className="muted">
        Khai báo các hệ thống ngoài (App bảo hành, App bán hàng...). Hai chiều kết nối độc lập:{" "}
        <b>họ gửi đơn vào ta</b> qua <code>POST /api/v1/inbound/orders</code> (dùng API key bên dưới), và{" "}
        <b>ta tra cứu ngược sang họ</b> khi nhân viên kho nhập mã đơn ở màn "Nhận hàng" (dùng URL tra cứu).
      </p>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Thêm hệ thống mới</h3>
        <form onSubmit={handleCreate}>
          <div className="field">
            <label>Mã hệ thống</label>
            <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="VD: WARRANTY_APP" />
          </div>
          <div className="field">
            <label>Tên hệ thống</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="VD: App Sửa chữa Bảo hành" />
          </div>
          <div className="field">
            <label>Mô tả</label>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>

          <p className="muted" style={{ marginBottom: 6 }}>Tra cứu ngược (tuỳ chọn) — để trống nếu hệ thống này chỉ gửi đơn vào, không cần ta tra cứu lại.</p>
          <div className="field">
            <label>URL tra cứu (dùng <code>{"{code}"}</code> thay cho mã đơn hàng)</label>
            <input value={form.lookupUrl} onChange={(e) => setForm({ ...form, lookupUrl: e.target.value })} placeholder="https://warranty-app.example.com/api/orders/{code}" />
          </div>
          <div className="flex-row" style={{ flexWrap: "wrap" }}>
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label>Header xác thực</label>
              <input value={form.lookupAuthHeader} onChange={(e) => setForm({ ...form, lookupAuthHeader: e.target.value })} placeholder="X-Api-Key" />
            </div>
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label>Giá trị (API key/token của họ)</label>
              <input value={form.lookupApiKey} onChange={(e) => setForm({ ...form, lookupApiKey: e.target.value })} />
            </div>
          </div>

          <p className="muted" style={{ marginBottom: 6 }}>
            Hành động Kho (tuỳ chọn) — bắt buộc nếu hệ này áp dụng nguyên tắc "Kho chỉ thao tác qua app kho vận"
            (khovan gọi ngược để đổi trạng thái, vd nhận hàng/gửi hàng). Dùng chung header xác thực ở trên.
          </p>
          <div className="field">
            <label>Giá trị (API key/token họ cấp cho quyền GHI)</label>
            <input value={form.actionApiKey} onChange={(e) => setForm({ ...form, actionApiKey: e.target.value })} />
          </div>

          {error && <p className="error-text">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>Tạo hệ thống</button>
        </form>

        {newKey && (
          <div className="card" style={{ marginTop: 16, background: "#fffbea" }}>
            <p><strong>Lưu lại ngay — API key chỉ hiển thị 1 lần (họ dùng để gửi đơn vào):</strong></p>
            <div className="kv-copy">{newKey}</div>
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Danh sách hệ thống</h3>
        <table>
          <thead>
            <tr><th>Mã</th><th>Tên</th><th>Tra cứu ngược</th><th>Trạng thái</th><th></th></tr>
          </thead>
          <tbody>
            {systems.map((s) => (
              <Fragment key={s.id}>
                <tr>
                  <td>{s.code}</td>
                  <td>{s.name}</td>
                  <td className="muted">{s.lookup_url ? "Đã cấu hình" : "Chưa cấu hình"}</td>
                  <td><span className={`badge badge-${s.active ? "active" : "disabled"}`}>{s.active ? "Hoạt động" : "Đã tắt"}</span></td>
                  <td className="flex-row">
                    <button className="btn" onClick={() => (editingId === s.id ? setEditingId(null) : startEdit(s))}>
                      {editingId === s.id ? "Đóng" : "Cấu hình tra cứu"}
                    </button>
                    <button className="btn" onClick={() => rotateKey(s)}>Cấp lại API key</button>
                    <button className="btn" onClick={() => toggleActive(s)}>{s.active ? "Tắt" : "Bật"}</button>
                  </td>
                </tr>
                {editingId === s.id && (
                  <tr>
                    <td colSpan={5}>
                      <div className="card" style={{ margin: 0, background: "var(--bg)" }}>
                        <div className="field">
                          <label>URL tra cứu</label>
                          <input value={editForm.lookupUrl} onChange={(e) => setEditForm({ ...editForm, lookupUrl: e.target.value })} placeholder="https://.../orders/{code}" />
                        </div>
                        <div className="flex-row" style={{ flexWrap: "wrap" }}>
                          <div className="field" style={{ flex: 1, minWidth: 160 }}>
                            <label>Header xác thực</label>
                            <input value={editForm.lookupAuthHeader} onChange={(e) => setEditForm({ ...editForm, lookupAuthHeader: e.target.value })} placeholder="X-Api-Key" />
                          </div>
                          <div className="field" style={{ flex: 1, minWidth: 160 }}>
                            <label>Giá trị mới ({s.lookup_api_key_set ? "đã có, để trống để giữ nguyên" : "chưa cấu hình"})</label>
                            <input value={editForm.lookupApiKey} onChange={(e) => setEditForm({ ...editForm, lookupApiKey: e.target.value })} />
                          </div>
                        </div>
                        <div className="field">
                          <label>Key hành động Kho ({s.action_api_key_set ? "đã có, để trống để giữ nguyên" : "chưa cấu hình"})</label>
                          <input value={editForm.actionApiKey} onChange={(e) => setEditForm({ ...editForm, actionApiKey: e.target.value })} />
                        </div>
                        <button className="btn btn-primary" onClick={() => saveEdit(s.id)}>Lưu</button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
