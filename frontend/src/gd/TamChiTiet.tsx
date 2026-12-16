import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { CauHinhTren } from "./ThanhTren";

/**
 * TẤM CHI TIẾT BÊN PHẢI + KHỐI CHI TIẾT DÙNG CHUNG (16/12/2026 — chủ hệ thống: "Khi click vào mở 1 đơn trên web, mở giao diện bên cạnh phải thay vì
 * chuyển sang màn hình khác để xem nhanh thông tin"; "UI chi tiết chia thành các tab"; "UI chi tiết sẽ ưu tiên hiển thị như ảnh tôi gửi" — kiểu AppSheet:
 * ảnh + nút tròn bên trái, danh sách trường "nhãn trên – giá trị dưới" bên phải; đầu tấm ‹ › ⤢ ×).
 *
 *  - Máy tính (≥ 980px): danh sách bấm 1 dòng → `?xem=<id>` → <TamChiTiet> trượt bên phải, bảng vẫn thấy bên trái (vùng chính chừa chỗ), dòng đang xem tô
 *    màu, ‹ › chuyển phiếu theo thứ tự đang lọc / sắp, ⤢ mở toàn màn (route chi tiết cũ), × / Esc đóng. Điện thoại: mở toàn màn như cũ.
 *  - Trang chi tiết dùng NGUYÊN component cũ bên trong tấm: TrongTamCtx làm useThanhTren đẩy tiêu đề lên ĐẦU TẤM (không đè thanh trên của danh sách)
 *    và ThanhViec ghim ở CHÂN TẤM.
 */

interface TrongTam { dat: (c: CauHinhTren | null) => void }
export const TrongTamCtx = createContext<TrongTam | null>(null);
export const useTrongTam = () => useContext(TrongTamCtx);

const laMayTinh = () => typeof window !== "undefined" && window.matchMedia("(min-width: 980px)").matches;

/** Danh sách mở tấm xem nhanh. `duongDan(khoa)` = route chi tiết toàn màn (điện thoại / ⤢). Trả { xem, moXem, dong(tấm) }. */
export function useXemNhanh(duongDan: (khoa: string) => string) {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const xem = sp.get("xem");
  const [thuTu, setThuTu] = useState<string[]>([]);
  const moXem = useCallback((khoa: string, cacKhoa?: string[]) => {
    if (!laMayTinh()) { nav(duongDan(khoa)); return; }
    if (cacKhoa) setThuTu(cacKhoa);
    setSp((x) => { const n = new URLSearchParams(x); n.set("xem", khoa); return n; }, { replace: !!xem });
  }, [nav, duongDan, setSp, xem]);
  const dong = useCallback(() => setSp((x) => { const n = new URLSearchParams(x); n.delete("xem"); return n; }), [setSp]);
  const viTri = xem ? thuTu.indexOf(xem) : -1;
  const chuyen = (d: number) => { const k = thuTu[viTri + d]; if (k) moXem(k); };
  return {
    xem, moXem, dong,
    truoc: viTri > 0 ? () => chuyen(-1) : undefined,
    sau: viTri >= 0 && viTri < thuTu.length - 1 ? () => chuyen(1) : undefined,
    toanMan: xem ? () => nav(duongDan(xem)) : undefined,
  };
}

/** Tấm bên phải. children = component chi tiết (nhận khoá qua props). */
export function TamChiTiet({ mo, onDong, truoc, sau, toanMan, children }: {
  mo: boolean; onDong: () => void; truoc?: () => void; sau?: () => void; toanMan?: () => void; children: ReactNode;
}) {
  const [cfg, setCfg] = useState<CauHinhTren | null>(null);
  const ctx = useMemo(() => ({ dat: setCfg }), []);
  useEffect(() => {
    if (!mo) return;
    document.getElementById("gd-goc")?.classList.add("co-tam");
    const h = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null; // đang gõ ô nhập / mở tấm trượt khác → không bắt phím
      if (t?.closest("input,textarea,select,.rsheet,.sheet")) return;
      if (e.key === "Escape") onDong();
      else if (e.key === "ArrowUp" && truoc) { e.preventDefault(); truoc(); }
      else if (e.key === "ArrowDown" && sau) { e.preventDefault(); sau(); }
    };
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); document.getElementById("gd-goc")?.classList.remove("co-tam"); };
  }, [mo, onDong, truoc, sau]);
  if (!mo) return null;
  return createPortal(
    <aside className="tam-ct gd-p" role="dialog" aria-label={cfg?.tieuDe ?? "Chi tiết"}>
      <div className="tam-ct-hd">
        <div className="tt" title={cfg?.tieuDe}>{cfg?.tieuDe ?? "Chi tiết"}{cfg?.phu && <small>{cfg.phu}</small>}</div>
        {cfg?.truoc}
        <span style={{ flex: 1 }} />
        <button className="icb" onClick={truoc} disabled={!truoc} title="Phiếu trước (↑)" aria-label="Phiếu trước">‹</button>
        <button className="icb" onClick={sau} disabled={!sau} title="Phiếu sau (↓)" aria-label="Phiếu sau">›</button>
        {toanMan && <button className="icb" onClick={toanMan} title="Mở toàn màn" aria-label="Mở toàn màn">⤢</button>}
        <button className="icb" onClick={onDong} title="Đóng (Esc)" aria-label="Đóng">×</button>
      </div>
      <div className="tam-ct-bd"><TrongTamCtx.Provider value={ctx}>{children}</TrongTamCtx.Provider></div>
    </aside>,
    document.getElementById("gd-goc") ?? document.body,
  );
}

/** Thanh tab dưới luồng của trang chi tiết. */
export function TabChiTiet({ ds, tab, onTab }: { ds: { k: string; l: ReactNode; c?: number | string | null }[]; tab: string; onTab: (k: string) => void }) {
  return (
    <div className="tab-ct" role="tablist">
      {ds.map((t) => (
        <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => onTab(t.k)}>
          {t.l}{t.c != null && t.c !== "" && <span className="c">{t.c}</span>}
        </button>
      ))}
    </div>
  );
}

/** Danh sách trường kiểu AppSheet: nhãn nhỏ xám ở trên, giá trị ở dưới. Ô trống hiện "—". cls: "red" | "grn" | "cam". */
export function DanhSachTruong({ dong }: { dong: [ReactNode, ReactNode, string?][] }) {
  return (
    <div className="ds-truong card">
      {dong.map(([l, v, c], i) => (
        <div key={i} className="tr"><span className="l">{l}</span><div className={`v${c ? ` ${c}` : ""}`}>{v === "" || v == null ? "—" : v}</div></div>
      ))}
    </div>
  );
}

export interface NutTron { icon: ReactNode; l: string; onClick: () => void; nguyHiem?: boolean; tat?: boolean }
/** Khối trái kiểu AppSheet: ảnh lớn (hoặc ô trống) + hàng nút tròn có nhãn. */
export function KhoiAnhNut({ anh, nut }: { anh: ReactNode; nut: NutTron[] }) {
  return (
    <div className="khoi-anh card">
      <div className="anh">{anh}</div>
      {nut.length > 0 && <div className="nut-tron">
        {nut.map((n, i) => (
          <button key={i} className={n.nguyHiem ? "do" : ""} disabled={n.tat} onClick={n.onClick}><i>{n.icon}</i><span>{n.l}</span></button>
        ))}
      </div>}
    </div>
  );
}
