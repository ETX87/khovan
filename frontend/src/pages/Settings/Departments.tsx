import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Department } from "../../api/client";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { ThanhViec } from "../../components/ThanhViec";
import { MaCopy } from "../../components/MaCopy";

const FORM0 = { code: "", name: "", description: "", webhookUrl: "" };

/**
 * PHÒNG BAN / BỘ PHẬN LIÊN QUAN (14/12/2026 — khung 3T): bảng Excel dùng chung; "+ Thêm phòng ban" ở thanh việc → tấm trượt;
 * bấm 1 dòng → tấm thao tác (Cấp lại API key, Bật / Tắt). Khoá mới chỉ hiện 1 lần trong tấm trượt, có nút sao chép.
 */
export default function DepartmentsSettings() {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cd-phong-ban"], queryFn: () => api.departments.list().then((r) => r.departments) });
  const [form, setForm] = useState<typeof FORM0 | null>(null);
  const [khoa, setKhoa] = useState<{ ten: string; apiKey: string; webhookSecret?: string } | null>(null);
  const [dong, setDong] = useState<Department | null>(null);
  const [busy, setBusy] = useState(false);
  useThanhTren({ tieuDe: "Phòng ban" }, []);
  const lamMoi = () => qc.invalidateQueries({ queryKey: ["cd-phong-ban"] });

  async function tao() {
    if (!form || busy) return;
    if (!form.code.trim() || !form.name.trim()) { toast("Nhập mã và tên phòng ban"); return; }
    setBusy(true);
    try {
      const { department } = await api.departments.create({
        code: form.code.trim(), name: form.name.trim(), description: form.description || undefined, webhookUrl: form.webhookUrl || undefined,
        subscribedEvents: ["received", "ticket_created"],
      });
      setForm(null); setKhoa({ ten: department.name, apiKey: department.apiKey, webhookSecret: department.webhookSecret }); lamMoi();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }
  async function doiTrangThai(d: Department) {
    setBusy(true);
    try { await api.departments.update(d.id, { active: !d.active }); toast(`Đã ${d.active ? "tắt" : "bật"} ${d.name}`); setDong(null); lamMoi(); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }
  async function capLaiKhoa(d: Department) {
    if (!confirm(`Cấp lại API key cho ${d.name}? Khoá cũ ngừng dùng được ngay.`)) return;
    setBusy(true);
    try { const { apiKey } = await api.departments.rotateKey(d.id); setDong(null); setKhoa({ ten: d.name, apiKey }); lamMoi(); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }

  const cot: CotBang<Department>[] = [
    { k: "code", l: "Mã", t: "text", m: "title", r: (r) => <MaCopy ma={r.code} /> },
    { k: "name", l: "Tên", t: "text", m: "sub" },
    { k: "active", l: "Trạng thái", t: "set", m: "badge", v: (r) => (r.active ? "Hoạt động" : "Đã tắt"), r: (r) => <span className={`badge ${r.active ? "b-ok" : ""}`}>{r.active ? "Hoạt động" : "Đã tắt"}</span> },
    { k: "webhook_url", l: "Webhook", t: "text", m: "meta", v: (r) => r.webhook_url ?? "", r: (r) => <span className="o-gon muted" title={r.webhook_url ?? ""}>{r.webhook_url ?? "(chưa đăng ký)"}</span> },
    { k: "description", l: "Mô tả", t: "text", v: (r) => r.description ?? "", r: (r) => <span className="o-gon" title={r.description ?? ""}>{r.description ?? ""}</span> },
  ];
  const ds = q.data ?? [];

  return (
    <div className="gd-p">
      <div className="note" style={{ marginBottom: 10 }}>Phòng ban nhận thông tin mã hàng hoá, giao vận qua API tra cứu (Pull) và / hoặc webhook tự động (Push) mỗi khi kho nhận hàng / bàn giao.</div>
      {q.isLoading ? <div className="empty">Đang tải…</div> : q.isError ? <div className="note">{(q.error as Error).message}</div> : (
        <BangDemo id="cd-phong-ban" cot={cot} dong={ds} tieuDe="Phòng ban" khoa={(r) => r.id} bam={(r) => setDong(r)} tenFile="phong-ban" trong="Chưa có phòng ban nào" />
      )}
      <ThanhViec buoc="Phòng ban" vaiTro="Admin" moTa={`${ds.length} phòng ban · bấm 1 dòng để cấp lại khoá / bật / tắt`}
        chinh={{ label: "+ Thêm phòng ban", onClick: () => setForm({ ...FORM0 }) }} />

      {form && (
        <TamTruot tieuDe="Thêm phòng ban" onClose={() => setForm(null)} nutOk={busy ? "Đang tạo…" : "Tạo phòng ban"} onOk={tao}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10 }}>
            <div><span className="fl">Mã phòng ban <span className="req">*</span></span><input className="inp" autoFocus value={form.code} placeholder="VD: CSKH" onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <div><span className="fl">Tên phòng ban <span className="req">*</span></span><input className="inp" value={form.name} placeholder="VD: Chăm sóc khách hàng" onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          </div>
          <span className="fl" style={{ marginTop: 10 }}>Mô tả</span>
          <input className="inp" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <span className="fl" style={{ marginTop: 10 }}>Webhook URL (tuỳ chọn, để nhận đẩy tự động)</span>
          <input className="inp" value={form.webhookUrl} placeholder="https://…" onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })} />
        </TamTruot>
      )}
      {khoa && (
        <TamTruot tieuDe={`Khoá mới — ${khoa.ten}`} onClose={() => setKhoa(null)} huy="Đã lưu, đóng">
          <div className="note" style={{ marginBottom: 12 }}>Lưu lại ngay — khoá chỉ hiển thị 1 lần.</div>
          <span className="fl">API key (Pull API — header X-Api-Key)</span>
          <div className="kv-copy" style={{ wordBreak: "break-all", marginBottom: 10 }}><MaCopy ma={khoa.apiKey} dam={false} /></div>
          {khoa.webhookSecret && <><span className="fl">Webhook secret (ký HMAC header X-Signature)</span>
            <div className="kv-copy" style={{ wordBreak: "break-all" }}><MaCopy ma={khoa.webhookSecret} dam={false} /></div></>}
        </TamTruot>
      )}
      {dong && (
        <TamTruot tieuDe={<>{dong.code} · {dong.name}</>} onClose={() => setDong(null)} ft={<>
          <button className="btn" onClick={() => setDong(null)}>Đóng</button><span style={{ flex: 1 }} />
          <button className="btn" disabled={busy} onClick={() => capLaiKhoa(dong)}>Cấp lại API key</button>
          <button className={`btn ${dong.active ? "warn-o" : "pri"}`} disabled={busy} onClick={() => doiTrangThai(dong)}>{dong.active ? "Tắt" : "Bật"}</button>
        </>}>
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            Trạng thái: <span className={`badge ${dong.active ? "b-ok" : ""}`}>{dong.active ? "Hoạt động" : "Đã tắt"}</span><br />
            Webhook: {dong.webhook_url ?? "(chưa đăng ký)"}<br />
            {dong.description && <>Mô tả: {dong.description}</>}
          </div>
        </TamTruot>
      )}
    </div>
  );
}
