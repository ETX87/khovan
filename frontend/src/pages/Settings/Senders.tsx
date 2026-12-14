import { api, type Sender } from "../../api/client";
import { DanhMuc } from "./DanhMuc";

const NGUON = (s: Sender) => (s.source === "ktv_sync" ? "KTV (đồng bộ)" : "Tự thêm");

/** Người gửi (14/12/2026: khung 3T — danh mục dùng chung DanhMuc). KTV đồng bộ từ app Đặt LK chỉ bật / tắt, không xoá. */
export default function SendersSettings() {
  return (
    <DanhMuc<Sender> id="cd-nguoi-gui" tieuDe="Người gửi" danhTu="người gửi" qk="cd-nguoi-gui"
      moTa="Người gửi hàng hiện trong ô chọn khi nhận hàng — gồm KTV đồng bộ tự động từ app Đặt LK (chỉ bật / tắt, không xoá) và người tự thêm."
      tai={() => api.senders.list().then((r) => r.senders)} tao={(t) => api.senders.create(t)}
      capNhat={(id, bat) => api.senders.update(id, { active: bat })} xoa={(id) => api.senders.remove(id)}
      cotThem={[{ k: "source", l: "Nguồn", t: "set", m: "sub", v: NGUON }]}
      xoaDuoc={(s) => s.source === "manual"}
      ghiChuDong={(s) => <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>Nguồn: {NGUON(s)}{s.source === "ktv_sync" ? " — đồng bộ từ app Đặt LK, không xoá được tại đây." : ""}</div>} />
  );
}
