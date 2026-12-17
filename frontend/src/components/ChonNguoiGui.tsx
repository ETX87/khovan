import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import SearchableSelect from "./SearchableSelect";
import { ChonDoiTac } from "./ChonDoiTac";

/**
 * CHỌN NGƯỜI GỬI KHI XÁC NHẬN (17/12/2026 — chủ hệ thống: "trong danh sách chọn KTV thêm lựa chọn 'Chưa xác định' … khi Admin BH hoặc nv sửa chữa,
 * kế toán xác nhận sẽ bắt phải chọn lại xem thùng hàng của ai gửi khi xử lý"; chốt "KTV / Đối tác / Khách lẻ").
 * Dùng ở tấm Xác nhận của phiếu người gửi "Chưa xác định" (Kế toán / SCVP). Gửi kèm POST /api/giao-nhan/:id/xac-nhan (nguoi_gui).
 */
export type NguoiGuiChon = { loai_doi_tuong: "ktv" | "doi_tac" | "khach_le"; sender_name: string; sender_ma?: string; partner_id?: string };
const SEG: [NguoiGuiChon["loai_doi_tuong"], string][] = [["ktv", "KTV"], ["doi_tac", "Đối tác"], ["khach_le", "Khách lẻ"]];

export function ChonNguoiGui({ value, onChange }: { value: NguoiGuiChon; onChange: (v: NguoiGuiChon) => void }) {
  const senders = useQuery({ queryKey: ["senders"], queryFn: () => api.senders.list() });
  const ktvOpts = useMemo(() => (senders.data?.senders ?? []).filter((s) => s.source === "ktv_sync" && s.active && s.external_ref)
    .map((s) => ({ value: s.external_ref!, label: `${s.name} (${s.external_ref})`, ten: s.name })), [senders.data]);
  return (
    <div>
      <div className="seg" style={{ marginBottom: 8 }}>{SEG.map(([k, l]) =>
        <button key={k} type="button" className={value.loai_doi_tuong === k ? "on" : ""} onClick={() => onChange({ loai_doi_tuong: k, sender_name: "" })}>{l}</button>)}</div>
      {value.loai_doi_tuong === "ktv" && (
        <SearchableSelect options={ktvOpts} value={value.sender_ma ?? ""} placeholder="Tìm tên / mã KTV"
          onChange={(ma) => onChange({ loai_doi_tuong: "ktv", sender_ma: ma, sender_name: ktvOpts.find((o) => o.value === ma)?.ten ?? ma })} />
      )}
      {value.loai_doi_tuong === "doi_tac" && (
        <div style={{ marginBottom: 8 }}><ChonDoiTac value={value.partner_id ?? ""} onChange={(id, ten) => onChange({ ...value, partner_id: id, sender_name: ten || value.sender_name })} /></div>
      )}
      {value.loai_doi_tuong !== "ktv" && (
        <input className="inp" value={value.sender_name} placeholder="Tên hãng / đối tác / khách" onChange={(e) => onChange({ ...value, sender_name: e.target.value })} />
      )}
    </div>
  );
}

/** Lỗi nhập (null = hợp lệ). */
export function loiNguoiGui(v: NguoiGuiChon): string | null {
  if (v.loai_doi_tuong === "ktv" && !v.sender_ma) return "Chọn KTV đã gửi thùng hàng này";
  if (!v.sender_name.trim()) return "Nhập tên người gửi";
  return null;
}
