import type { ReactNode } from "react";

/**
 * KHUNG MÀN ĐƠN (14/12/2026) — Đăng nhập / Đang chờ duyệt / đang tải theo phong cách Apple (skill giao-dien-apple):
 * nền #f5f5f7, thẻ trắng không viền + bóng mềm bo 22, logo thật của app (ô icon iOS), nút viên thuốc. CSS .kd-* trong gd/khovan.css.
 */
export function KhungDon({ tieuDe, phu, children, chan }: { tieuDe: ReactNode; phu?: ReactNode; children?: ReactNode; chan?: ReactNode }) {
  return (
    <div className="kd-man gd-p">
      <div className="kd-the" role="main">
        <img className="kd-logo" src="/icons/icon-192.png" alt="Kho vận 3T" />
        <div className="kd-app">Kho vận 3T</div>
        <h1 className="kd-td">{tieuDe}</h1>
        {phu && <p className="kd-phu">{phu}</p>}
        {children}
      </div>
      {chan && <div className="kd-chan">{chan}</div>}
      <div className="kd-ver">Phiên bản v{__APP_VERSION__}</div>
    </div>
  );
}
