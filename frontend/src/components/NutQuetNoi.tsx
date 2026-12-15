import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { request } from "../api/client";
import { NutQuetMa } from "./NutQuetMa";
import { useToast } from "../gd/ThanhTren";
import type { KetQuaTim } from "./TimNhanh";
import { useAuth, hasPermission } from "../context/AuthContext";

/**
 * NÚT QUÉT TRÒN NỔI (điện thoại) — 15/12/2026, chủ hệ thống: "thiết kế lại giao diện cho màn mobile, các nút thao tác cho to ra, nút tìm kiếm bằng scan
 * thành nút tròn ở góc để người dùng scan nhanh. nếu có thì hiện thông tin đã tiếp nhận, nếu chưa có thì mở giao diện nhận hàng".
 * Quét → GET /api/tim-nhanh → mã trùng KHỚP ĐÚNG (mã phiếu / AppSheet / mã thùng liên kết BH- TR- TRA- / vận đơn / PXK) với phiếu Giao nhận:
 *   1 phiếu → mở chi tiết phiếu đó (đã tiếp nhận); nhiều phiếu → mở phiếu mới nhất + báo số phiếu khớp; không có → Nhận hàng với mã điền sẵn (tự tra).
 * Chỉ hiện ở điện thoại (CSS .fab-quet), cho người có quyền Giao nhận; nằm trên thanh việc đáy.
 */
export function NutQuetNoi({ trongDock = false }: { trongDock?: boolean }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [dang, setDang] = useState(false);

  async function xuLy(raw: string) {
    const ma = raw.trim().toUpperCase();
    if (ma.length < 3) { nav(`/giao-nhan/nhan-hang?ma=${encodeURIComponent(ma)}`); return; }
    setDang(true);
    try {
      const kq = await request<{ ket_qua: KetQuaTim[] }>(`/api/tim-nhanh?q=${encodeURIComponent(ma)}`);
      const khop = (kq.ket_qua ?? []).filter((r) => r.loai === "giao_nhan" &&
        [r.order_code, r.appsheet_id, r.ma_lien_ket, r.tracking_code, r.export_slip_code].some((x) => (x ?? "").toUpperCase() === ma));
      if (khop.length === 1) { toast(`Đã tiếp nhận: ${khop[0].appsheet_id ?? khop[0].order_code}`); nav(`/giao-nhan/${khop[0].id}`); return; }
      if (khop.length > 1) {
        const moi = [...khop].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        toast(`${khop.length} phiếu đã nhận có mã ${ma} — đang mở phiếu mới nhất ${moi.appsheet_id ?? moi.order_code}`);
        nav(`/giao-nhan/${moi.id}`); return;
      }
      toast(`Chưa tiếp nhận ${ma} — mở Nhận hàng`);
      nav(`/giao-nhan/nhan-hang?ma=${encodeURIComponent(ma)}`);
    } catch (e) {
      toast(`Không tra được (${(e as Error).message}) — mở Nhận hàng`);
      nav(`/giao-nhan/nhan-hang?ma=${encodeURIComponent(ma)}`);
    } finally { setDang(false); }
  }

  if (!hasPermission(user, "giao_nhan:nhan", "giao_nhan:xem")) return null;
  // 15/12/2026 (QC C1 "nút quét tròn đè nội dung"): màn có thanh việc đáy → nút nằm TRONG thanh đáy (trước nút ⋯), không nổi đè nội dung;
  // màn không có thanh đáy → nút nổi góc dưới phải như cũ.
  return (
    <div className={`fab-quet${trongDock ? " trong-dock" : ""}${dang ? " dang" : ""}`}>
      <NutQuetMa tieuDe="Quét mã — xem phiếu đã nhận hoặc nhận hàng" nhan={dang ? "…" : "📷"} nutClass="fab-nut" onMa={xuLy} />
    </div>
  );
}
