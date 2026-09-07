import { useEffect, useState } from "react";
import { api, type Sender } from "../../api/client";

export default function SendersSettings() {
  const [senders, setSenders] = useState<Sender[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load() {
    api.senders.list().then((r) => setSenders(r.senders));
  }
  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.senders.create(name);
      setName("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function toggleActive(s: Sender) {
    await api.senders.update(s.id, { active: !s.active });
    load();
  }

  async function remove(s: Sender) {
    if (!confirm(`Xoá người gửi "${s.name}"?`)) return;
    await api.senders.remove(s.id);
    load();
  }

  return (
    <div>
      <h2>Người gửi</h2>
      <p className="muted">
        Danh sách người gửi hàng hiển thị trong dropdown khi nhận hàng — gồm KTV đồng bộ tự động từ linh-kien-app
        (không sửa/xoá được tại đây) và danh sách tự thêm thủ công bên dưới.
      </p>

      <div className="card">
        <form onSubmit={handleCreate} className="flex-row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên người gửi" required style={{ maxWidth: 280 }} />
          <button className="btn btn-primary">Thêm</button>
        </form>
        {error && <p className="error-text">{error}</p>}
      </div>

      <div className="card">
        <table>
          <thead><tr><th>Tên</th><th>Nguồn</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {senders.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td className="muted">{s.source === "ktv_sync" ? "KTV (đồng bộ)" : "Tự thêm"}</td>
                <td><span className={`badge badge-${s.active ? "active" : "disabled"}`}>{s.active ? "Hoạt động" : "Đã tắt"}</span></td>
                <td className="flex-row">
                  <button className="btn" onClick={() => toggleActive(s)}>{s.active ? "Tắt" : "Bật"}</button>
                  {s.source === "manual" && (
                    <button className="btn btn-danger" onClick={() => remove(s)}>Xoá</button>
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
