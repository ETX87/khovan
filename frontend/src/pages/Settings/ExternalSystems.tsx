import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, request } from "../../api/client";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { ThanhViec } from "../../components/ThanhViec";
import { gioVN } from "../GiaoNhan/DanhSach";
import { apiThieuHang } from "../../api/thieuHang";

type HeThong = {
  id: string; code: string; name: string; description: string | null; lookup_url: string | null; lookup_auth_header: string | null;
  lookup_api_key_set: number; action_api_key_set: number; lookup_api_key_cuoi: string | null; action_api_key_cuoi: string | null; api_key_cuoi: string | null;
  last_inbound_ok_at: string | null; last_outbound_ok_at: string | null; last_outbound_err: string | null; last_outbound_err_at: string | null;
  active: number; created_at: string;
};
type KetQuaRaSoat = {
  luc: string; nguon: string; xong_luc?: string; nhom: Record<string, { xet: number; doi: number }>;
  them: number; bo_sung: number; khong_thay: number; loi: string[];
};
type KetQuaKiemTra = { chieu_ra: { ok: boolean; loi?: string; ma_loi?: string; status?: number }; chieu_vao_lan_cuoi: string | null };

/**
 * KẾT NỐI HỆ THỐNG (07/12/2026, GĐ0 — thay màn "Hệ thống liên quan"): mỗi hệ 1 thẻ — sức khoẻ 2 chiều, khoá (chỉ 4 ký tự cuối),
 * dán khoá mới do kho khoá etx87-khoa cấp, nút "Kiểm tra kết nối". Mục đích: đổi khoá ở hệ gốc mà khovan không cập nhật (sự cố 27/11) → thấy đỏ ngay.
 * 14/12/2026 (luật khung 3T: nút tác động ở thanh việc đáy): bấm thẻ để chọn hệ thống (mặc định thẻ đang lỗi đầu tiên) → thanh việc thao tác
 * trên hệ đang chọn: chính "Kiểm tra kết nối"; phụ Sửa / dán khoá · Tắt (hỏi lại) / Bật · Rà soát ngay · + Thêm hệ thống. Thẻ không còn nút riêng.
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
      const sua = Object.values(r.ket_qua.nhom).reduce((t, n) => t + n.doi, 0);
      toast(r.ket_qua.loi.length ? "Rà soát xong nhưng có lỗi — xem trong thẻ" : `Rà soát xong: sửa ${sua}, thêm ${r.ket_qua.them}, bổ sung ${r.ket_qua.bo_sung}`);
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
      toast("Đã thêm — chọn thẻ rồi bấm \"Sửa / dán khoá\" ở thanh dưới"); setThem(false); setMoi({ code: "", name: "", lookupUrl: "", lookupAuthHeader: "X-Khovan-Key" }); qc.invalidateQueries({ queryKey: ["external-systems"] });
    } catch (e) { toast((e as Error).message); }
  }

  const ok = (h: HeThong) => !(h.last_outbound_err_at && (!h.last_outbound_ok_at || h.last_outbound_err_at > h.last_outbound_ok_at));
  const dsHe = ds.data?.externalSystems ?? [];
  const [chonId, setChonId] = useState<string | null>(null);
  const chon = dsHe.find((h) => h.id === chonId) ?? dsHe.find((h) => h.active && !ok(h)) ?? dsHe[0] ?? null;
  const kChon = chon ? kq[chon.id] : undefined;
  const moSua = (h: HeThong) => { setSua(h); setF({ lookupUrl: h.lookup_url ?? "", lookupAuthHeader: h.lookup_auth_header ?? "", lookupApiKey: "", actionApiKey: "", apiKey: "" }); };
  async function batTat(h: HeThong) {
    if (h.active && !confirm(`Tắt kết nối ${h.name}? khovan sẽ ngừng gọi sang và không nhận đơn mới từ hệ này cho tới khi bật lại.`)) return;
    try { await api.externalSystems.update(h.id, { active: !h.active }); qc.invalidateQueries({ queryKey: ["external-systems"] }); toast(h.active ? `Đã tắt ${h.name}` : `Đã bật ${h.name}`); }
    catch (e) { toast((e as Error).message); }
  }

  return (
    <div className="gd-p">
      <div className="note blue" style={{ marginBottom: 14 }}>
        Khoá lấy từ kho khoá <b>etx87-khoa</b> (cùng giá trị đã nạp ở app Bảo hành / app Đặt linh kiện). Khovan chỉ hiện 4 ký tự cuối để đối chiếu.
        Sau mỗi lần đổi khoá ở hệ gốc phải dán khoá mới vào đây rồi bấm <b>Kiểm tra kết nối</b>.
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <RaSoat kq={raSoat.data?.ket_qua ?? null} dang={dangRaSoat} />
        <KeoThieuHang />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", gap: 14 }}>
        {dsHe.map((h) => { const k = kq[h.id]; const dangChon = chon?.id === h.id; return (
          <div key={h.id} className="card" role="button" tabIndex={0} aria-pressed={dangChon} aria-label={`${h.name} — bấm để chọn, thao tác ở thanh việc dưới cùng`}
            onClick={() => setChonId(h.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setChonId(h.id); } }}
            style={{ cursor: "pointer", boxShadow: dangChon ? "0 0 0 2px var(--brand), 0 6px 18px rgba(0,0,0,.06)" : undefined }}>
            <div className="fhead"><h3>{h.name}</h3><div className="sp" />
              {dangChon && <span className="badge" style={{ background: "var(--brand-soft)", color: "var(--brand-dk)", marginRight: 6 }}>Đang chọn</span>}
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
            {k === "dang" && <div className="note blue" style={{ marginTop: 10 }}>Đang kiểm tra kết nối…</div>}
            {k && k !== "dang" && <div className={`note${k.chieu_ra.ok ? " blue" : ""}`} style={{ marginTop: 10 }}>
              {k.chieu_ra.ok ? "✓ khovan gọi sang được (khoá hành động đúng)." : `✗ Không gọi được: ${k.chieu_ra.loi}`}</div>}
          </div>); })}
      </div>

      <ThanhViec buoc={chon ? chon.name : "Kết nối"} vaiTro="Admin"
        moTa={chon ? (!chon.active ? "Đang tắt — bật lại để nhận / gửi đơn" : ok(chon) ? "Kết nối tốt — đổi khoá ở hệ gốc thì dán khoá mới rồi kiểm tra" : "Đang lỗi — dán khoá mới từ etx87-khoa rồi kiểm tra") : "Chưa có hệ thống nào — thêm hệ thống"}
        chinh={chon ? { label: kChon === "dang" ? "Đang kiểm tra…" : "Kiểm tra kết nối", onClick: () => kiemTra(chon), tat: kChon === "dang" } : { label: "+ Thêm hệ thống", onClick: () => setThem(true) }}
        phu={[
          ...(chon ? [
            { label: "Sửa / dán khoá", onClick: () => moSua(chon) },
            { label: chon.active ? "Tắt" : "Bật", onClick: () => batTat(chon), nguyHiem: !!chon.active, title: chon.active ? "Ngừng kết nối hệ này" : undefined },
          ] : []),
          { label: dangRaSoat ? "Đang rà soát…" : "Rà soát ngay", onClick: () => { if (!dangRaSoat) raSoatNgay(); }, title: "Hỏi 2 hệ gốc trạng thái các đơn tồn và sửa lệch ngay (bình thường tự chạy 00:00)" },
          ...(chon ? [{ label: "+ Thêm hệ thống", onClick: () => setThem(true) }] : []),
        ]} />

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

/** Kết quả rà soát khovan ↔ 2 hệ gốc gần nhất (tự chạy 00:00 giờ VN; admin bấm "Rà soát ngay"). */
function RaSoat({ kq, dang }: { kq: KetQuaRaSoat | null; dang?: boolean }) {
  return (
    <div className={`note${kq?.loi.length ? "" : " blue"}`} style={{ marginTop: 10, fontSize: 12.5 }}>
      <b>Rà soát đơn tồn với App Bảo hành + App Đặt LK</b> (tự chạy 00:00 hằng đêm; chạy ngay: nút "Rà soát ngay" ở thanh dưới){" "}
      {dang && <div><b>Đang rà soát…</b></div>}
      {!kq ? <span>— chưa chạy lần nào.</span> : <>
        <div>Lần gần nhất {gioVN(kq.luc)} · {kq.nguon === "cron" ? "tự động" : kq.nguon}</div>
        <div>{Object.entries(kq.nhom).map(([k, n]) => `${k}: xét ${n.xet}, sửa ${n.doi}`).join(" · ")}</div>
        <div>Thêm bổ sung {kq.them} · Bổ sung khu vực / PXK / mã sự cố {kq.bo_sung ?? 0}{kq.khong_thay ? ` · Không thấy bên hệ gốc ${kq.khong_thay}` : ""}</div>
        {kq.loi.map((l, i) => <div key={i} style={{ color: "var(--coral-600)" }}>✗ {l}</div>)}
      </>}
    </div>
  );
}

/** Đối chiếu thiếu hàng với app Đặt LK (Đợt 3, 14/12/2026): cron 30 phút + khi mở màn Thiếu hàng. "Đẩy bỏ sót" > 0 = kênh đẩy app Đặt LK có vấn đề. */
function KeoThieuHang() {
  const k = useQuery({ queryKey: ["thieu-hang-keo"], queryFn: apiThieuHang.keo });
  const kq = k.data?.keo;
  const loi = !!kq?.loi.length || (kq?.bo_sot ?? 0) > 0;
  return (
    <div className={`note${loi ? "" : " blue"}`} style={{ marginTop: 8, fontSize: 12.5 }}>
      <b>Đối chiếu thiếu hàng với App Đặt LK</b> (tự chạy mỗi 30 phút + khi mở màn Thiếu hàng; chạy ngay: nút ở thanh dưới màn Thiếu hàng){" "}
      {!kq ? <span>— chưa chạy lần nào.</span> : <>
        <div>Lần gần nhất {gioVN(kq.luc)} · {kq.nguon === "cron" ? "tự động" : kq.nguon === "mo_man" ? "khi mở màn" : kq.nguon}</div>
        <div>Xét {kq.xet} · sửa {kq.sua} · thêm {kq.them} · đóng {kq.dong}{kq.bo_sot ? <b style={{ color: "var(--coral-600)" }}> · kênh đẩy bỏ sót {kq.bo_sot}</b> : ""}</div>
        {kq.loi.map((l, i) => <div key={i} style={{ color: "var(--coral-600)" }}>✗ {l}</div>)}
      </>}
    </div>
  );
}

