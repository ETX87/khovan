import { useState } from "react";
import { usePushNotifications, laIphone, daCaiApp } from "../hooks/usePushNotifications";
import { TamTruot } from "../gd/ThanhTren";

/**
 * THÔNG BÁO ĐẨY — giao diện (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md A7):
 *  - ThongBaoTaiKhoan: khối trong tấm Tài khoản — trạng thái máy này + Bật / Tắt + Gửi thử; hướng dẫn iPhone (phải thêm vào Màn hình chính).
 *  - NhacBatThongBao: tấm nhắc 1 lần sau đăng nhập khi máy này chưa bật (bấm "Để sau" thì không nhắc lại trên máy này).
 */
const KHOA_NHAC = "nhac-thong-bao-day";

function HuongDanIphone() {
  return <div className="note" style={{ fontSize: 12.5, marginTop: 8 }}>
    iPhone chỉ nhận thông báo khi app đã được cài ra màn hình chính: mở bằng Safari → nút Chia sẻ → <b>Thêm vào MH chính</b>, rồi mở app từ biểu tượng đó và bật lại ở đây (cần iOS 16.4 trở lên).
  </div>;
}

export function ThongBaoTaiKhoan({ toast }: { toast: (s: string) => void }) {
  const p = usePushNotifications();
  const canCai = laIphone() && !daCaiApp();
  const loi = (e: unknown) => toast((e as Error).message || "Không thực hiện được");
  return (
    <div style={{ marginTop: 14, padding: 12, borderRadius: 14, background: "#f5f5f7" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <b style={{ fontSize: 13.5 }}>Thông báo đẩy trên máy này</b><div className="sp" style={{ flex: 1 }} />
        <span className={`badge ${p.bat ? "b-ok" : ""}`}>{!p.daKiem ? "Đang kiểm…" : p.bat ? "Đang bật" : "Chưa bật"}</span>
      </div>
      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
        Báo ngay khi có việc của bạn: phiếu chờ gửi, hàng sắp về, phiếu chờ xác nhận, phiếu lỗi / bị từ chối (theo vai trò và miền của tài khoản).
      </div>
      {!p.hoTro ? (canCai ? <HuongDanIphone /> : <div className="note" style={{ fontSize: 12.5, marginTop: 8 }}>Trình duyệt này không hỗ trợ thông báo đẩy — dùng Chrome / Edge, hoặc cài app ra màn hình chính.</div>)
        : !p.coKhoa ? <div className="note" style={{ fontSize: 12.5, marginTop: 8 }}>Hệ thống chưa cấu hình khoá thông báo — báo Quản trị viên.</div>
        : p.biChan ? <div className="note" style={{ fontSize: 12.5, marginTop: 8 }}>Thông báo đang bị chặn cho trang này — mở cài đặt trang web (biểu tượng ổ khoá cạnh địa chỉ) → cho phép Thông báo, rồi bật lại.</div>
        : (
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {p.bat
              ? <>
                  <button className="btn sm" disabled={p.dang} onClick={() => p.guiThu().then((r) => toast(`Đã gửi thử tới ${r.so_thiet_bi} thiết bị — xem thông báo trên máy`), loi)}>Gửi thử</button>
                  <button className="btn sm" disabled={p.dang} onClick={() => p.tatThongBao().then(() => toast("Đã tắt thông báo trên máy này"), loi)}>Tắt trên máy này</button>
                </>
              : <button className="btn sm pri" disabled={p.dang || !p.daKiem} onClick={() => p.batThongBao().then(() => toast("Đã bật thông báo trên máy này"), loi)}>{p.dang ? "Đang bật…" : "Bật thông báo"}</button>}
          </div>
        )}
    </div>
  );
}

export function NhacBatThongBao({ toast }: { toast: (s: string) => void }) {
  const p = usePushNotifications();
  const [an, setAn] = useState(() => { try { return localStorage.getItem(KHOA_NHAC) === "1"; } catch { return true; } });
  const deSau = () => { try { localStorage.setItem(KHOA_NHAC, "1"); } catch { /* bỏ qua */ } setAn(true); };
  if (an || !p.daKiem || p.bat || !p.coKhoa || p.biChan || !p.hoTro) return null;
  return (
    <TamTruot tieuDe="Bật thông báo đẩy?" onClose={deSau} nutOk={p.dang ? "Đang bật…" : "Bật thông báo"}
      onOk={() => p.batThongBao().then(() => { toast("Đã bật thông báo trên máy này"); deSau(); }, (e) => toast((e as Error).message))}>
      <p style={{ marginTop: 0 }}>Nhận thông báo ngay trên máy này khi có việc của bạn: phiếu chờ gửi, hàng sắp về kho, phiếu chờ xác nhận, phiếu lỗi hoặc bị từ chối.</p>
      <p className="muted" style={{ fontSize: 12.5 }}>Mỗi máy / trình duyệt bật riêng. Bật / tắt lại bất cứ lúc nào trong tấm <b>Tài khoản</b> (bấm ảnh đại diện).</p>
    </TamTruot>
  );
}
