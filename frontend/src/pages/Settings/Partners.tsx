import { useEffect, useState } from "react";
import { api, type Partner } from "../../api/client";

export default function PartnersSettings() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load() {
    api.partners.list().then((r) => setPartners(r.partners));
  }
  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.partners.create(name);
      setName("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function toggleActive(p: Partner) {
    await api.partners.update(p.id, { active: !p.active });
    load();
  }

  async function remove(p: Partner) {
    if (!confirm(`Xoá đối tác "${p.name}"?`)) return;
    await api.partners.remove(p.id);
    load();
  }

  return (
    <div>
      <h2>Đối tác</h2>
      <p className="muted">Danh sách đối tác gửi hàng về kho qua bến xe/shipper — hiển thị trong dropdown khi nhân viên kho nhập liệu nhận hàng.</p>

      <div className="card">
        <form onSubmit={handleCreate} className="flex-row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên đối tác" required style={{ maxWidth: 280 }} />
          <button className="btn btn-primary">Thêm</button>
        </form>
        {error && <p className="error-text">{error}</p>}
      </div>

      <div className="card">
        <table>
          <thead><tr><th>Tên</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {partners.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td><span className={`badge badge-${p.active ? "active" : "disabled"}`}>{p.active ? "Hoạt động" : "Đã tắt"}</span></td>
                <td className="flex-row">
                  <button className="btn" onClick={() => toggleActive(p)}>{p.active ? "Tắt" : "Bật"}</button>
                  <button className="btn btn-danger" onClick={() => remove(p)}>Xoá</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
