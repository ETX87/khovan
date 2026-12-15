import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGiaoNhan } from "../api/giaoNhan";

/**
 * Ô LÝ DO TIÊU HUỶ + CHỌN NHANH LÝ DO GẦN ĐÂY (15/12/2026 — chủ hệ thống: "lý do tiêu hủy cho phép chọn trong danh sách gần đây thay vì mỗi lần lại
 * phải nhập lại"). 8 lý do mới nhất hiện thành nút bấm điền ngay; gõ thì trình duyệt gợi ý trong 30 lý do gần đây (datalist); vẫn gõ lý do mới được.
 * Nguồn: GET /api/giao-nhan/ly-do-tieu-huy (mọi tài khoản, 180 ngày). Dùng ở Nhận hàng và Sửa phiếu.
 */
export function LyDoTieuHuy({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const dsId = useId();
  const q = useQuery({ queryKey: ["ly-do-tieu-huy"], queryFn: apiGiaoNhan.lyDoTieuHuy, staleTime: 300_000 });
  const ds = q.data?.ly_do ?? [];
  const dangChon = value.trim().toLowerCase();
  return (
    <div>
      <input className="inp" value={value} onChange={(e) => onChange(e.target.value)} list={dsId} placeholder="Gõ lý do hoặc chọn lý do gần đây bên dưới" />
      <datalist id={dsId}>{ds.map((x) => <option key={x.ly_do} value={x.ly_do} />)}</datalist>
      {ds.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6, alignItems: "center" }}>
        <span className="muted" style={{ fontSize: 12 }}>Gần đây:</span>
        {ds.slice(0, 8).map((x) => {
          const on = x.ly_do.toLowerCase() === dangChon;
          return <button key={x.ly_do} type="button" className={`btn sm${on ? " pri" : ""}`} title={`Đã dùng ${x.n} lần`} aria-pressed={on}
            style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            onClick={() => onChange(x.ly_do)}>{x.ly_do}</button>;
        })}
      </div>}
    </div>
  );
}
