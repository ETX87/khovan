import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { request } from "../api/client";
import { TRANG_THAI_NHAN, type TrangThaiPhieu } from "../api/giaoNhan";
import { TRANG_THAI_GUI, type TrangThaiGui } from "../api/guiDi";
import { STATUS_LABEL, type BoxStatus } from "../lib/shipmentStatus";

/**
 * TÌM NHANH TOÀN HỆ THỐNG (14/12/2026, theo mẫu mau-app/TimNhanh.tsx của bộ khung 3T) — danh sách kết quả xổ dưới ô tìm thanh trên.
 * Trước đây ô tìm chỉ lọc bảng màn đang mở → đứng ở Giao nhận / Tổng quan gõ "PMH-004305" không ra (phiếu nằm ở Gửi đi).
 * Gõ ≥ 3 ký tự → GET /api/tim-nhanh (chờ 250ms) → nhóm Giao nhận · Gửi đi · Đơn hàng (chỉ nhóm tài khoản có quyền xem).
 * Bấm 1 dòng → mở chi tiết. Phím: ↑ ↓ chọn, Enter mở, Esc đóng. Ô tìm vẫn lọc bảng của màn hiện tại như cũ.
 */
export type LoaiTim = "giao_nhan" | "gui_di" | "don_hang";
export interface KetQuaTim {
  id: string; order_code: string; appsheet_id: string | null; export_slip_code: string | null; tracking_code: string | null;
  sender_name: string | null; receiver_name: string | null; box_status: string; mien: string | null; created_at: string;
  loai: LoaiTim; ma_lien_ket: string | null; trang_thai: string;
}
interface Muc { nhom: string; chinh: string; phu: string; tt: string; mau: string; mo: () => void }

const NHOM: Record<LoaiTim, [string, (id: string) => string]> = {
  giao_nhan: ["Giao nhận", (id) => `/giao-nhan/${id}`],
  gui_di: ["Gửi đi", (id) => `/gui-di/${id}`],
  don_hang: ["Đơn hàng", (id) => `/shipments/${id}`],
};
export const TIM_TOI_THIEU = 3;

function nhanTrangThai(r: KetQuaTim): [string, string] {
  if (r.loai === "gui_di") return TRANG_THAI_GUI[r.trang_thai as TrangThaiGui] ?? [r.trang_thai, ""];
  if (r.loai === "giao_nhan") { const x = TRANG_THAI_NHAN[r.trang_thai as TrangThaiPhieu]; return x ? [x[0], x[1]] : [r.trang_thai, ""]; }
  return [STATUS_LABEL[r.trang_thai as BoxStatus] ?? r.trang_thai, ""];
}
const ngay = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/");

export function useTimNhanhDs(q: string, mo: boolean) {
  const [tre, setTre] = useState(q.trim());
  useEffect(() => { const t = setTimeout(() => setTre(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  return useQuery({
    queryKey: ["tim-nhanh", tre],
    queryFn: () => request<{ ket_qua: KetQuaTim[] }>(`/api/tim-nhanh?q=${encodeURIComponent(tre)}`),
    enabled: mo && tre.length >= TIM_TOI_THIEU,
    staleTime: 30_000,
  });
}

export function DsTimNhanh({ q, mo, onXong, chiSo, setChiSo, onMuc }: {
  q: string; mo: boolean; onXong: () => void; chiSo: number; setChiSo: (n: number) => void; onMuc: (ds: { mo: () => void; chinh?: string; phu?: string }[]) => void;
}) {
  const kq = useTimNhanhDs(q, mo);
  const nav = useNavigate();
  const ds = useMemo<Muc[]>(() => {
    const rows = kq.data?.ket_qua ?? [];
    const thuTu: LoaiTim[] = ["gui_di", "giao_nhan", "don_hang"];
    return thuTu.flatMap((loai) => rows.filter((r) => r.loai === loai).map((r) => {
      const [tt, mau] = nhanTrangThai(r);
      const ma = r.appsheet_id ?? r.order_code;
      const phu = [r.ma_lien_ket && r.ma_lien_ket !== ma ? r.ma_lien_ket : "", r.export_slip_code, r.tracking_code ? `VĐ ${r.tracking_code}` : "",
        r.sender_name ?? r.receiver_name, r.mien, ngay(r.created_at)].filter(Boolean).join(" · ");
      return { nhom: NHOM[loai][0], chinh: ma, phu, tt, mau, mo: () => nav(NHOM[loai][1](r.id)) };
    }));
  }, [kq.data, nav]);
  useEffect(() => { onMuc(ds); }, [ds, onMuc]);
  if (!mo || q.trim().length < TIM_TOI_THIEU) return null;
  return (
    <div className="tn-ds" role="listbox" aria-label="Kết quả tìm nhanh" onMouseDown={(e) => e.preventDefault()}>
      {kq.isLoading || (kq.isFetching && !kq.data) ? <div className="tn-rong">Đang tìm…</div>
        : kq.isError ? <div className="tn-rong">Không tìm được — thử lại</div>
        : !ds.length ? <div className="tn-rong">Không có phiếu nào khớp “{q.trim()}”</div>
        : ds.map((m, i) => (
          <div key={i}>
            {(i === 0 || ds[i - 1].nhom !== m.nhom) && <div className="tn-nhom">{m.nhom}</div>}
            <button type="button" role="option" aria-selected={i === chiSo} className={`tn-muc${i === chiSo ? " on" : ""}`}
              onMouseEnter={() => setChiSo(i)} onClick={() => { m.mo(); onXong(); }}>
              <b>{m.chinh} <em className={`tn-tt ${m.mau}`}>{m.tt}</em></b><span>{m.phu}</span>
            </button>
          </div>
        ))}
      <div className="tn-chan">↑ ↓ chọn · Enter mở · Esc đóng · ô tìm vẫn lọc bảng của màn này{(kq.data?.ket_qua.length ?? 0) >= 20 ? " · hiện 20 kết quả đầu, gõ thêm để thu hẹp" : ""}</div>
    </div>
  );
}
