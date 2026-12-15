import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGiaoNhan, type GsGiao } from "../api/giaoNhan";
import SearchableSelect from "./SearchableSelect";

/**
 * CHỌN GS KHU VỰC (15/12/2026 — phương án "GS khu vực xác nhận"; chủ hệ thống: "KTV sẽ đồng bộ kèm quản lý khu vực chính từ app linh kiện và hiện
 * mặc định, nếu không có sẽ hiện cho kho chọn"). Danh sách khu vực + GS chính lấy trực tiếp từ app Đặt LK (GET /api/giao-nhan/gs-khu-vuc).
 * KTV có khu vực và khu vực có GS → tự chọn sẵn (vẫn đổi được); không có → Kho chọn khu vực. Dùng ở Nhận hàng và Sửa phiếu.
 */
export function ChonGsKhuVuc({ khuVucKtv, value, onChange }: { khuVucKtv: string | null | undefined; value: GsGiao | null; onChange: (v: GsGiao | null) => void }) {
  const q = useQuery({ queryKey: ["gs-khu-vuc"], queryFn: apiGiaoNhan.gsKhuVuc, staleTime: 600_000 });
  const ds = q.data?.khu_vuc ?? [];
  const opts = useMemo(() => ds.map((k) => ({ value: k.ma, label: `${k.ten ?? k.ma} — ${k.gs_ten ?? k.gs_email ?? "chưa có GS"}` })), [ds]);
  const chon = (ma: string) => {
    const k = ds.find((x) => x.ma === ma);
    onChange(k ? { khu_vuc_ma: k.ma, khu_vuc_ten: k.ten, email_gs: k.gs_email, gs_ten: k.gs_ten } : null);
  };
  // Mặc định theo khu vực KTV (chỉ khi chưa chọn hoặc vừa đổi KTV).
  useEffect(() => {
    if (!khuVucKtv || !ds.length) return;
    if (value?.khu_vuc_ma === khuVucKtv) return;
    const k = ds.find((x) => x.ma === khuVucKtv);
    if (k && (!value || value.khu_vuc_ma == null)) chon(k.ma);
  }, [khuVucKtv, ds.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const kv = value?.khu_vuc_ma ? ds.find((x) => x.ma === value.khu_vuc_ma) : null;
  const theoKtv = !!khuVucKtv && value?.khu_vuc_ma === khuVucKtv;
  return (
    <div>
      <SearchableSelect options={opts} value={value?.khu_vuc_ma ?? ""} onChange={chon} placeholder={q.isLoading ? "Đang tải khu vực…" : "Chọn khu vực / GS"} searchThreshold={0} />
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {q.data?.loi ? <span style={{ color: "var(--coral-500)" }}>⚠ Không tải được danh sách GS từ app Đặt LK: {q.data.loi}</span>
          : value?.khu_vuc_ma ? <>GS xác nhận: <b>{value.gs_ten ?? value.email_gs ?? "—"}</b>{theoKtv ? " · theo khu vực KTV" : ""}{kv && !kv.gs_email ? " — khu vực chưa có GS chính, GS phụ khu vực sẽ xử lý" : ""} · hạn 8 giờ làm việc</>
          : khuVucKtv ? `KTV thuộc khu vực ${khuVucKtv} nhưng app Đặt LK không có khu vực này — chọn tay`
          : "Người gửi chưa có khu vực — chọn khu vực / GS"}
      </div>
    </div>
  );
}
