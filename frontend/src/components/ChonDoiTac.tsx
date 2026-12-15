import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import SearchableSelect from "./SearchableSelect";
import { useToast } from "../gd/ThanhTren";

/**
 * CHỌN ĐỐI TÁC + THÊM MỚI (15/12/2026 — chủ hệ thống: "Thiếu đối tác => cho phép người tạo bổ sung thêm đối tác thiếu", chốt "Cả hai").
 * Ô chọn danh mục đối tác; không thấy thì bấm "＋ Thêm đối tác mới" → gõ tên → Thêm: lưu vào danh mục chung và chọn luôn.
 * Backend chặn trùng tên không dấu (trùng thì trả đối tác sẵn có). Dùng ở Nhận hàng và Sửa phiếu.
 */
export function ChonDoiTac({ value, onChange }: { value: string; onChange: (id: string, ten: string) => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const partners = useQuery({ queryKey: ["partners"], queryFn: () => api.partners.list() });
  const opts = useMemo(() => (partners.data?.partners ?? []).filter((p) => p.active || p.id === value).map((p) => ({ value: p.id, label: p.name })), [partners.data, value]);
  const [moi, setMoi] = useState<string | null>(null);
  const [dang, setDang] = useState(false);

  async function them() {
    const ten = (moi ?? "").trim();
    if (ten.length < 2) { toast("Nhập tên đối tác (tối thiểu 2 ký tự)"); return; }
    setDang(true);
    try {
      const kq = await api.partners.create(ten) as { partner: { id: string; name: string }; da_co?: boolean };
      await qc.invalidateQueries({ queryKey: ["partners"] });
      onChange(kq.partner.id, kq.partner.name);
      toast(kq.da_co ? `Đã có sẵn "${kq.partner.name}" — đã chọn` : `Đã thêm đối tác "${kq.partner.name}"`);
      setMoi(null);
    } catch (e) { toast((e as Error).message); } finally { setDang(false); }
  }

  if (moi !== null) return (
    <div style={{ display: "flex", gap: 6 }}>
      <input className="inp" style={{ flex: 1, minWidth: 0 }} autoFocus value={moi} placeholder="Tên đối tác mới" onChange={(e) => setMoi(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); them(); } if (e.key === "Escape") setMoi(null); }} />
      <button type="button" className="btn pri" disabled={dang} onClick={them}>{dang ? "Đang lưu…" : "Thêm"}</button>
      <button type="button" className="btn" onClick={() => setMoi(null)}>Huỷ</button>
    </div>
  );
  return (
    <div>
      <SearchableSelect options={opts} value={value} onChange={(v) => onChange(v, opts.find((o) => o.value === v)?.label ?? "")} placeholder="Tìm đối tác" />
      <button type="button" className="lnk" style={{ fontSize: 12.5, marginTop: 4 }} onClick={() => setMoi("")}>＋ Thêm đối tác mới (không có trong danh sách)</button>
    </div>
  );
}
