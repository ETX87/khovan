import { useEffect, useState } from "react";
import { api, type Brand } from "../../api/client";

export default function BrandsSettings() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load() {
    api.brands.list().then((r) => setBrands(r.brands));
  }
  useEffect(load, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.brands.create(name);
      setName("");
      load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function toggleActive(b: Brand) {
    await api.brands.update(b.id, { active: !b.active });
    load();
  }

  async function remove(b: Brand) {
    if (!confirm(`Xoá hãng "${b.name}"?`)) return;
    await api.brands.remove(b.id);
    load();
  }

  return (
    <div>
      <h2>Hãng</h2>
      <p className="muted">Danh sách hãng thiết bị/hàng hóa — hiển thị trong dropdown khi nhân viên kho nhập liệu nhận hàng.</p>

      <div className="card">
        <form onSubmit={handleCreate} className="flex-row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên hãng" required style={{ maxWidth: 280 }} />
          <button className="btn btn-primary">Thêm</button>
        </form>
        {error && <p className="error-text">{error}</p>}
      </div>

      <div className="card">
        <table>
          <thead><tr><th>Tên</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {brands.map((b) => (
              <tr key={b.id}>
                <td>{b.name}</td>
                <td><span className={`badge badge-${b.active ? "active" : "disabled"}`}>{b.active ? "Hoạt động" : "Đã tắt"}</span></td>
                <td className="flex-row">
                  <button className="btn" onClick={() => toggleActive(b)}>{b.active ? "Tắt" : "Bật"}</button>
                  <button className="btn btn-danger" onClick={() => remove(b)}>Xoá</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
