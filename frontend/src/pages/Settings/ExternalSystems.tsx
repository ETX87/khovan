import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, request } from "../../api/client";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { ThanhViec } from "../../components/ThanhViec";
import { gioVN } from "../GiaoNhan/DanhSach";

type HeThong = {
  id: string; code: string; name: string; description: string | null; lookup_url: string | null; lookup_auth_header: string | null;
  lookup_api_key_set: number; action_api_key_set: number; lookup_api_key_cuoi: string | null; action_api_key_cuoi: string | null; api_key_cuoi: string | null;
  last_inbound_ok_at: string | null; last_outbound_ok_at: string | null; last_outbound_err: string | null; last_outbound_err_at: string | null;
  active: number; created_at: string;
};
type KetQuaRaSoat = {
  luc: string; nguon: string; xong_luc?: string; bh: { xet: number; doi: number }; tr: { xet: number; doi: number };
  them: number; khong_thay: number; loi: string[];
};
type KetQuaKiemTra = { chieu_ra: { ok: boolean; loi?: string; ma_loi?: string; status?: number }; chieu_vao_lan_cuoi: string | null };

/**
 * KẾT NỐI HỆ THỐNG (07/12/2026, GĐ0 — thay màn "Hệ thống liên quan"): mỗi hệ 1 thẻ — sức khoẻ 2 chiều, khoá (chỉ 4 ký tự cuối),
 * dán khoá mới do kho khoá etx87-khoa cấp, nút "Kiểm tra kết nối". Mục đích: đổi khoá ở hệ gốc mà khovan không cập nhật (sự cố 27/11) → thấy đỏ ngay.
 */
export default function ExternalSystemsSettings() {
  const toast = useToast();
  const qc = useQueryClient();
  const ds = useQuery({ queryKey: ["external-systems"], queryFn: () => request<{ externalSystems: HeThong[] }>("/api/external-systems") });
  const [sua, setSua] = useState<HeThong | null>(null);
  const [f, setF] = useState({ lookupUrl: "", lookupAuthHeader: "", lookupApiKey: "", actionApiKey: "", apiKey: "" });
  const [kq, setKq] = useState<Record<string, KetQuaKiemTra | "dang">>({});
  const [them, setThem] = useState(false);
  const raSoat = useQuery({ queryKey: ["ra-soat"], queryFn: () => request<{ ket_qua: KetQuaRaSoat | null }>("/api/external-systems/ra-soat") });
  const [dangRaSoat, setDangRaSoat] = useState(false);
  async function raSoatNgay() {
    setDangRaSoat(true);
    try {
      const r = await request<{ ket_qua: KetQuaRaSoat }>("/api/external-systems/ra-soat", { method: "POST" });
      qc.setQueryData(["ra-soat"], r); qc.invalidateQueries({ queryKey: ["external-systems"] });
      toast(r.ket_qua.loi.length ? "Rà soát xong nhưng có lỗi — xem trong thẻ" : `Rà soát xong: sửa ${r.ket_qua.bh.doi + r.ket_qua.tr.doi}, thêm ${r.ket_qua.them}`);
    } catch (e) { toast((e as Error).message); } finally { setDangRaSoat(false); }
  }
  const [moi, setMoi] = useState({ code: "", name: "", lookupUrl: "", lookupAuthHeader: "X-Khovan-Key" });
  useThanhTren({ tieuDe: "Kết nối hệ thống", phu: "Cài đặt" }, []);

  async function kiemTra(h: HeThong) {
    setKq((m) => ({ ...m, [h.id]: "dang" }));
    try {
      const r = await request<KetQuaKiemTra>(`/api/external-systems/${h.id}/kiem-tra`, { method: "POST" });
      setKq((m) => ({ ...m, [h.id]: r }));
      qc.invalidateQueries({ queryKey: ["external-systems"] });
    } catch (e) { toast((e as Error).message); setKq((m) => { const x = { ...m }; delete x[h.id]; return x; }); }
  }
  async function luu() {
    if (!sua) return;
    try {
      await api.externalSystems.update(sua.id, {
        lookupUrl: f.lookupUrl, lookupAuthHeader: f.lookupAuthHeader || undefined,
        lookupApiKey: f.lookupApiKey.trim() || undefined, actionApiKey: f.actionApiKey.trim() || undefined,
        ...(f.apiKey.trim() ? { apiKey: f.apiKey.trim() } : {}),
      } as Parameters<typeof api.externalSystems.update>[1]);
      toast("Đã lưu — bấm Kiểm tra kết nối để thử"); setSua(null); qc.invalidateQueries({ queryKey: ["external-systems"] });
    } catch (e) { toast((e as Error).message); }
  }
  async function taoMoi() {
    try {
      await api.externalSystems.create({ code: moi.code.trim(), name: moi.name.trim(), lookupUrl: moi.lookupUrl || undefined, lookupAuthHeader: moi.lookupAuthHeader || undefined });
      toast("Đã thêm — dán khoá ở nút Sửa"); setThem(false); qc.invalidateQueries({ queryKey: ["external-systems"] });
    } catch (e) { toast((e as Error).message); }
  }

  const ok = (h: HeThong) => !(h.last_outbound_err_at && (!h.last_outbound_ok_at || h.last_outbound_err_at > h.last_outbound_ok_at));

  return (
    <div className="gd-p">
      <div className="note blue" style={{ marginBottom: 14 }}>
        Khoá lấy từ kho khoá <b>etx87-khoa</b> (cùng giá trị đã nạp ở app Bảo hành / app Đặt linh kiện). Khovan chỉ hiện 4 ký tự cuối để đối chiếu.
        Sau mỗi lần đổi khoá ở hệ gốc phải dán khoá mới vào đây rồi bấm <b>Kiểm tra kết nối</b>.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 14 }}>
        {(ds.data?.externalSystems ?? []).map((h) => { const k = kq[h.id]; return (
          <div key={h.id} className="card">
            <div className="fhead"><h3>{h.name}</h3><div className="sp" />
              <span className={`badge ${!h.active ? "" : ok(h) ? "b-ok" : "b-err"}`}>{!h.active ? "Đã tắt" : ok(h) ? "Kết nối tốt" : "Đang lỗi"}</span></div>
            <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>Mã: {h.code} · {h.lookup_url ? new URL(h.lookup_url).origin : "chưa có URL"}</div>
            <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", gap: "4px 12px", fontSize: 13 }}>
              <span className="muted">khovan → {h.code}</span>
              <span>{h.last_outbound_ok_at ? `OK lần cuối ${gioVN(h.last_outbound_ok_at)}` : "chưa gọi thành công lần nào"}
                {!ok(h) && <div style={{ color: "var(--coral-600)" }}>Lỗi {gioVN(h.last_outbound_err_at)}: {h.last_outbound_err}</div>}</span>
              <span className="muted">{h.code} → khovan</span>
              <span>{h.last_inbound_ok_at ? `OK lần cuối ${gioVN(h.last_inbound_ok_at)}` : "chưa nhận lệnh nào từ khi theo dõi (07/12/2026)"}</span>
              <span className="muted">Khoá vào (họ gọi ta)</span><span className="mono">…{h.api_key_cuoi ?? "—"}</span>
              <span className="muted">Khoá đọc (ta gọi họ)</span><span className="mono">{h.lookup_api_key_set ? `…${h.lookup_api_key_cuoi}` : "chưa có"}</span>
              <span className="muted">Khoá hành động Kho</span><span className="mono">{h.action_api_key_set ? `…${h.action_api_key_cuoi}` : "chưa có"}</span>
            </div>
            {k && k !== "dang" && <div className={`note${k.chieu_ra.ok ? " blue" : ""}`} style={{ marginTop: 10 }}>
              {k.chieu_ra.ok ? "✓ khovan gọi sang được (khoá hành động đúng)." : `✗ Không gọi được: ${k.chieu_ra.loi}`}</div>}
            {h.code === "suachua" && <RaSoat kq={raSoat.data?.ket_qua ?? null} />}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              {h.code === "suachua" && <button className="btn sm" disabled={dangRaSoat} onClick={raSoatNgay}>{dangRaSoat ? "Đang rà soát…" : "Rà soát ngay"}</button>}
              <button className="btn sm pri" disabled={k === "dang"} onClick={() => kiemTra(h)}>{k === "dang" ? "Đang kiểm tra…" : "Kiểm tra kết nối"}</button>
              <button className="btn sm" onClick={() => { setSua(h); setF({ lookupUrl: h.lookup_url ?? "", lookupAuthHeader: h.lookup_auth_header ?? "", lookupApiKey: "", actionApiKey: "", apiKey: "" }); }}>Sửa / dán khoá</button>
              <button className="btn sm" onClick={async () => { await api.externalSystems.update(h.id, { active: !h.active }); qc.invalidateQueries({ queryKey: ["external-systems"] }); }}>{h.active ? "Tắt" : "Bật"}</button>
            </div>
          </div>); })}
      </div>

      <ThanhViec buoc="Kết nối" vaiTro="Admin" moTa="Dán khoá từ kho khoá etx87-khoa, rồi kiểm tra" chinh={{ label: "+ Thêm hệ thống", onClick: () => setThem(true) }} />

      {sua && (
        <TamTruot tieuDe={`Sửa kết nối — ${sua.name}`} onClose={() => setSua(null)} nutOk="Lưu" onOk={luu}>
          <span className="fl">URL tra cứu (origin dùng cho mọi lệnh)</span>
          <input className="inp" value={f.lookupUrl} onChange={(e) => setF({ ...f, lookupUrl: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">Header xác thực</span>
          <input className="inp" value={f.lookupAuthHeader} onChange={(e) => setF({ ...f, lookupAuthHeader: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">Khoá vào — hệ này gọi khovan (để trống = giữ …{sua.api_key_cuoi})</span>
          <input className="inp" type="password" autoComplete="off" value={f.apiKey} onChange={(e) => setF({ ...f, apiKey: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">Khoá đọc — khovan tra cứu (để trống = giữ)</span>
          <input className="inp" type="password" autoComplete="off" value={f.lookupApiKey} onChange={(e) => setF({ ...f, lookupApiKey: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">Khoá hành động Kho — khovan đổi trạng thái (để trống = giữ)</span>
          <input className="inp" type="password" autoComplete="off" value={f.actionApiKey} onChange={(e) => setF({ ...f, actionApiKey: e.target.value })} />
        </TamTruot>
      )}
      {them && (
        <TamTruot tieuDe="Thêm hệ thống" onClose={() => setThem(false)} nutOk="Thêm" onOk={taoMoi}>
          <span className="fl">Mã</span><input className="inp" value={moi.code} onChange={(e) => setMoi({ ...moi, code: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">Tên</span><input className="inp" value={moi.name} onChange={(e) => setMoi({ ...moi, name: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">URL tra cứu</span><input className="inp" value={moi.lookupUrl} onChange={(e) => setMoi({ ...moi, lookupUrl: e.target.value })} style={{ marginBottom: 10 }} />
          <span className="fl">Header xác thực</span><input className="inp" value={moi.lookupAuthHeader} onChange={(e) => setMoi({ ...moi, lookupAuthHeader: e.target.value })} />
        </TamTruot>
      )}
    </div>
  );
}

/** Kết quả rà soát khovan ↔ app Bảo hành gần nhất (tự chạy 00:00 giờ VN; admin bấm "Rà soát ngay"). */
function RaSoat({ kq }: { kq: KetQuaRaSoat | null }) {
  return (
    <div className={`note${kq?.loi.length ? "" : " blue"}`} style={{ marginTop: 10, fontSize: 12.5 }}>
      <b>Rà soát đơn tồn BH- / TR-</b> (tự chạy 00:00 hằng đêm){" "}
      {!kq ? <span>— chưa chạy lần nào.</span> : <>
        <div>Lần gần nhất {gioVN(kq.luc)} · {kq.nguon === "cron" ? "tự động" : kq.nguon}</div>
        <div>Thùng BH-: xét {kq.bh.xet}, sửa {kq.bh.doi} · Phiếu TR-: xét {kq.tr.xet}, sửa {kq.tr.doi} · Thêm bổ sung {kq.them}{kq.khong_thay ? ` · Không thấy bên app Bảo hành ${kq.khong_thay}` : ""}</div>
        {kq.loi.map((l, i) => <div key={i} style={{ color: "var(--coral-600)" }}>✗ {l}</div>)}
      </>}
    </div>
  );
}
