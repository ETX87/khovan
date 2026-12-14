import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { ThanhViec, type ViecPhu } from "../../components/ThanhViec";
import { gioVN } from "../GiaoNhan/DanhSach";

export interface DongDm { id: string; name: string; active: number; created_at: string }

/**
 * DANH MỤC 1 CỘT TÊN dùng chung (14/12/2026 — Đối tác / Nhãn hàng / Người gửi chuyển sang khung 3T):
 * bảng Excel dùng chung (lọc / sắp / Cột / Excel ở thanh trên) · bấm 1 dòng = tấm trượt thao tác (Bật/Tắt, Xoá) ·
 * tick nhiều dòng = thanh việc đáy làm hàng loạt · "+ Thêm" ở thanh việc mở tấm trượt nhập tên.
 */
export function DanhMuc<R extends DongDm>({ id, tieuDe, moTa, danhTu, qk, tai, tao, capNhat, xoa, cotThem = [], xoaDuoc = () => true, ghiChuDong }: {
  id: string; tieuDe: string; moTa: ReactNode; danhTu: string; qk: string;
  tai: () => Promise<R[]>; tao: (ten: string) => Promise<unknown>;
  capNhat: (id: string, active: boolean) => Promise<unknown>; xoa: (id: string) => Promise<unknown>;
  cotThem?: CotBang<R>[]; xoaDuoc?: (r: R) => boolean; ghiChuDong?: (r: R) => ReactNode;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [qk], queryFn: tai });
  const [chon, setChon] = useState<Set<string | number>>(new Set());
  const [them, setThem] = useState(false);
  const [ten, setTen] = useState("");
  const [dong, setDong] = useState<R | null>(null);
  const [dangLam, setDangLam] = useState(false);
  useThanhTren({ tieuDe }, [tieuDe]);

  const ds = q.data ?? [];
  const daChon = ds.filter((r) => chon.has(r.id));
  const lamMoi = () => qc.invalidateQueries({ queryKey: [qk] });
  async function chay(viec: () => Promise<unknown>, ok: string) {
    setDangLam(true);
    try { await viec(); toast(ok); lamMoi(); return true; }
    catch (e) { toast((e as Error).message); return false; }
    finally { setDangLam(false); }
  }
  const doiTrangThai = (rs: R[], bat: boolean) => chay(() => Promise.all(rs.map((r) => capNhat(r.id, bat))), `Đã ${bat ? "bật" : "tắt"} ${rs.length} ${danhTu}`);
  const xoaNhieu = (rs: R[]) => {
    const duoc = rs.filter(xoaDuoc);
    if (!duoc.length) { toast(`Không có ${danhTu} nào xoá được`); return Promise.resolve(false); }
    if (!confirm(`Xoá ${duoc.length} ${danhTu}: ${duoc.slice(0, 5).map((r) => r.name).join(", ")}${duoc.length > 5 ? "…" : ""}?`)) return Promise.resolve(false);
    return chay(() => Promise.all(duoc.map((r) => xoa(r.id))), `Đã xoá ${duoc.length} ${danhTu}`);
  };

  async function luuMoi() {
    if (dangLam) return;
    if (!ten.trim()) { toast(`Nhập tên ${danhTu}`); return; }
    if (await chay(() => tao(ten.trim()), `Đã thêm ${ten.trim()}`)) setThem(false);
  }

  const cot: CotBang<R>[] = [
    { k: "name", l: "Tên", t: "text", m: "title" },
    ...cotThem,
    { k: "active", l: "Trạng thái", t: "set", m: "badge", v: (r) => (r.active ? "Hoạt động" : "Đã tắt"),
      r: (r) => <span className={`badge ${r.active ? "b-ok" : ""}`}>{r.active ? "Hoạt động" : "Đã tắt"}</span> },
    { k: "created_at", l: "Ngày tạo", t: "date", m: "meta", v: (r) => gioVN(r.created_at).slice(0, 10), r: (r) => gioVN(r.created_at) },
  ];

  const phu: ViecPhu[] = daChon.length ? [
    { label: `Bật (${daChon.length})`, onClick: () => doiTrangThai(daChon, true).then((ok) => ok && setChon(new Set())) },
    { label: `Xoá (${daChon.filter(xoaDuoc).length})`, onClick: () => xoaNhieu(daChon).then((ok) => ok && setChon(new Set())), nguyHiem: true },
    { label: "Bỏ chọn", onClick: () => setChon(new Set()) },
  ] : [];

  return (
    <div className="gd-p">
      <div className="note" style={{ marginBottom: 10 }}>{moTa}</div>
      {q.isLoading ? <div className="empty">Đang tải…</div> : q.isError ? <div className="note">{(q.error as Error).message}</div> : (
        <BangDemo id={id} cot={cot} dong={ds} tieuDe={tieuDe} khoa={(r) => r.id} chon={chon} onChon={setChon}
          bam={(r) => setDong(r)} tenFile={id} trong={`Chưa có ${danhTu} nào`} soDongTrang={[20, 50, 100]} />
      )}
      <ThanhViec buoc={daChon.length ? `Đã chọn ${daChon.length}` : tieuDe} vaiTro="Admin" buocXanh={daChon.length > 0}
        moTa={daChon.length ? "Bật / tắt / xoá các dòng đã tick" : `${ds.length} ${danhTu} · bấm 1 dòng để bật / tắt / xoá`}
        chinh={daChon.length ? { label: `Tắt (${daChon.length})`, onClick: () => doiTrangThai(daChon, false).then((ok) => ok && setChon(new Set())), tat: dangLam }
          : { label: `+ Thêm ${danhTu}`, onClick: () => { setTen(""); setThem(true); } }}
        phu={phu} />

      {them && (
        <TamTruot tieuDe={`Thêm ${danhTu}`} onClose={() => setThem(false)} nutOk={dangLam ? "Đang lưu…" : "Thêm"}
          onOk={luuMoi}>
          <span className="fl">Tên {danhTu} <span className="req">*</span></span>
          <input className="inp" autoFocus value={ten} onChange={(e) => setTen(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") luuMoi(); }} />
        </TamTruot>
      )}
      {dong && (
        <TamTruot tieuDe={dong.name} onClose={() => setDong(null)} ft={<>
          <button className="btn" onClick={() => setDong(null)}>Đóng</button><span style={{ flex: 1 }} />
          {xoaDuoc(dong) && <button className="btn warn-o" disabled={dangLam} onClick={() => xoaNhieu([dong]).then((ok) => ok && setDong(null))}>Xoá</button>}
          <button className="btn pri" disabled={dangLam} onClick={() => doiTrangThai([dong], !dong.active).then((ok) => ok && setDong(null))}>{dong.active ? "Tắt" : "Bật"}</button>
        </>}>
          <div className="muted" style={{ fontSize: 13 }}>Trạng thái: <span className={`badge ${dong.active ? "b-ok" : ""}`}>{dong.active ? "Hoạt động" : "Đã tắt"}</span> · tạo {gioVN(dong.created_at)}</div>
          {ghiChuDong?.(dong)}
        </TamTruot>
      )}
    </div>
  );
}
