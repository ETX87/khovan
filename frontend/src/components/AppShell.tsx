import { NutQuetMa } from "./NutQuetMa";
import { NutQuetNoi } from "./NutQuetNoi";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient, useIsFetching } from "@tanstack/react-query";
import { useAuth, hasPermission } from "../context/AuthContext";
import { PageTitleContext } from "../context/PageTitleContext";
import { NAV, type NavItem, type NavCon } from "../lib/nav";
import { I } from "../lib/icons";
import { KhungCtx, TamTruot, type CauHinhTren } from "../gd/ThanhTren";
import { apiGiaoNhan } from "../api/giaoNhan";
import { apiGuiDi } from "../api/guiDi";
import { apiThieuHang } from "../api/thieuHang";
import InstallAppButton from "./InstallAppButton";
import { DsTimNhanh, TIM_TOI_THIEU } from "./TimNhanh";
import { GiaiTrinhToanCuc } from "./GiaiTrinh";
import { ThongBaoTaiKhoan, NhacBatThongBao } from "./ThongBaoDay";

// 14/12/2026: tài liệu hướng dẫn tĩnh /huong-dan/ (frontend/public/huong-dan) — mở đúng phần của vai trò đang đăng nhập
const HD_VAI: Record<string, string> = { kho: "kho", dieu_van: "kho", ke_toan: "ketoan", scvp: "scvp", admin: "admin", viewer: "baocao" };
const linkHuongDan = (vai?: string | null) => `/huong-dan/${vai && HD_VAI[vai] ? `#${HD_VAI[vai]}` : ""}`;

const so = (v: number) => (v > 999 ? "999+" : String(v));
const chuDau = (n: string) => n.split(" ").filter(Boolean).slice(-2).map((x) => x[0]).join("").toUpperCase();

/**
 * KHUNG 3 CỘT (07/12/2026) = đúng markup + CSS demo của skill khung-giao-dien-3t (mẫu mau-app/AppShell.tsx, rút gọn cho khovan):
 *  div.gd#gd-goc > div.app > .mbar (điện thoại) / nav.nav (cột 1) / aside.side (cột 2) / main.main > header.top + div.scroll
 *  Trang đẩy tiêu đề / tab / bộ lọc lên thanh trên qua useThanhTren; thanh việc đáy = components/ThanhViec.
 *  Trang cũ (chưa chuyển) vẫn dùng usePageTitle → tiêu đề thanh trên.
 */
export default function AppShell() {
  const { user, logout } = useAuth();
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  const [tren, setTren] = useState<CauHinhTren | null>(null);
  const [q, setQ] = useState("");
  const [soDock, setSoDock] = useState(0);
  const datDock = useCallback((d: number) => setSoDock((x) => x + d), []);
  const [toastTxt, setToastTxt] = useState<string | null>(null);
  const toastT = useRef<number>();
  const toast = useCallback((s: string) => { setToastTxt(s); clearTimeout(toastT.current); toastT.current = window.setTimeout(() => setToastTxt(null), 2400); }, []);
  const [tam, setTam] = useState<null | "taikhoan" | "luoi">(null);
  const [timMo, setTimMo] = useState(false);
  // 14/12/2026 tìm nhanh toàn hệ thống (components/TimNhanh): danh sách kết quả xổ dưới ô tìm
  const [tnMo, setTnMo] = useState(false);
  const [tnChi, setTnChi] = useState(0);
  const tnDs = useRef<{ mo: () => void }[]>([]);
  // 15/12/2026 (chủ hệ thống: "ở nút tìm kiếm, thêm nút quét nhanh để quét mã qc tìm nhanh đơn hàng cần kiểm tra"): quét xong điền ô tìm +
  // mở danh sách; có đúng 1 kết quả khớp mã vừa quét (mã phiếu / mã thùng / vận đơn…) thì mở luôn phiếu đó.
  const maQuet = useRef<string | null>(null);
  const datTnDs = useCallback((ds: { mo: () => void; chinh?: string; phu?: string }[]) => {
    tnDs.current = ds;
    const ma = maQuet.current;
    if (!ma || !ds.length) return;
    const khop = ds.filter((m) => `${m.chinh ?? ""} ${m.phu ?? ""}`.toUpperCase().includes(ma));
    const chon = ds.length === 1 ? ds[0] : khop.length === 1 ? khop[0] : null;
    maQuet.current = null;
    if (chon) { chon.mo(); setTnMo(false); }
  }, []);
  const [c2An, setC2An] = useState<boolean>(() => localStorage.getItem("c2-an") === "1");
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => { setTam(null); setQ(""); setTimMo(false); setTnMo(false); }, [loc.pathname, loc.search]);

  const coQuyen = (ds?: string[]) => !ds || hasPermission(user, ...ds);
  const canhBao = useQuery({
    queryKey: ["giao-nhan-canh-bao"], queryFn: apiGiaoNhan.canhBao, enabled: coQuyen(NAV[1].quyen),
    refetchInterval: 120_000, refetchIntervalInBackground: false,
  });
  // GĐ2: số đếm menu "Gửi đi" (cùng nguồn với danh sách /gui-di khi bấm vào).
  const demGui = useQuery({
    queryKey: ["gui-di-dem"], queryFn: apiGuiDi.dem, enabled: hasPermission(user, "shipments:handover"),
    refetchInterval: 120_000, refetchIntervalInBackground: false,
  });
  // Đợt 3: số đếm menu "Thiếu hàng" (cùng nguồn + phạm vi miền với danh sách /thieu-hang).
  const demThieu = useQuery({
    queryKey: ["thieu-hang-dem"], queryFn: apiThieuHang.dem, enabled: hasPermission(user, "thieu_hang:xem", "thieu_hang:xu_ly"),
    refetchInterval: 120_000, refetchIntervalInBackground: false,
  });
  const demCua = (k?: string): number | null => {
    if (!k || (!canhBao.data && !demGui.data && !demThieu.data)) return null;
    const v = ({ ...(canhBao.data ?? {}), ...(demGui.data ?? {}), ...(demThieu.data ?? {}) } as unknown as Record<string, unknown>)[k];
    return typeof v === "number" ? v : null;
  };

  const khopCon = (to: string) => {
    const [p, qs] = to.split("?");
    if (loc.pathname !== p) return false;
    const cur = new URLSearchParams(loc.search);
    const can = [...new URLSearchParams(qs ?? "")];
    return can.length ? can.every(([k, v]) => cur.get(k) === v) : !cur.get("loc");
  };
  const dsGoc = NAV.filter((n) => coQuyen(n.quyen));
  const gocActive = (n: NavItem) => (n.to === "/" ? loc.pathname === "/" : loc.pathname.startsWith(n.to));
  const goc = dsGoc.find(gocActive) ?? dsGoc[0];
  const conCua: NavCon[] = (goc?.children ?? []).filter((c) => coQuyen(c.quyen));
  const mucDang = conCua.find((c) => khopCon(c.to));
  const tieuDe = tren?.tieuDe ?? pageTitle ?? (mucDang ? mucDang.label : goc?.label ?? "Kho vận");
  const coC2 = conCua.length > 0;
  const c2Tat = c2An || !coC2;
  const doiC2 = () => setC2An((v) => { localStorage.setItem("c2-an", v ? "0" : "1"); return !v; });
  const tongViec = (demCua("loi") ?? 0) + (demCua("cho_day") ?? 0) + (demCua("thieu_ma") ?? 0);
  const viecGui = demCua("cho_gui") ?? 0;
  const viecThieu = hasPermission(user, "thieu_hang:xu_ly") ? (demCua("th_cho_kho") ?? 0) + (demCua("th_nth") ?? 0) : 0;
  const viecGt = demCua("gt_cho") ?? 0; // 16/12/2026: việc quá SLA chờ chính mình giải trình
  const uName = user?.name ?? user?.email ?? "—";

  const ctx = useMemo(() => ({ datTren: setTren, q, datQ: setQ, datDock, toast }), [q, datDock, toast]);

  const mucGoc = (n: NavItem) => {
    const Icon = I[n.icon];
    const v = n.to === "/giao-nhan" ? tongViec : n.to === "/gui-di" ? viecGui : n.to === "/thieu-hang" ? viecThieu : n.to === "/giai-trinh" ? viecGt : 0;
    return (
      <Link key={n.to} to={n.children?.length ? (n.children.find((c) => coQuyen(c.quyen))?.to ?? n.to) : n.to} className={n === goc ? "on" : ""} title={n.label}>
        <Icon />{n.label}{v > 0 && <span className="bd">{so(v)}</span>}
      </Link>
    );
  };

  return (
    <KhungCtx.Provider value={ctx}>
      <div className="gd" id="gd-goc">
        <div className={`app${c2Tat ? " c2off" : ""}`}>
          <div className="mbar">
            <img className="logo" src="/icons/icon-192.png" alt="Kho vận 3T" style={{ cursor: "pointer" }} onClick={() => nav("/")} />
            <b>{goc?.label ?? "Kho vận"}</b>
            <button className="ib" aria-label="Chuyển mục" onClick={() => setTam("luoi")}>
              <svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1.5" /><rect x="14" y="4" width="6" height="6" rx="1.5" /><rect x="4" y="14" width="6" height="6" rx="1.5" /><rect x="14" y="14" width="6" height="6" rx="1.5" /></svg>
              {tongViec + viecGui + viecThieu + viecGt > 0 && <span className="bd">{tongViec + viecGui + viecThieu + viecGt > 99 ? "99+" : tongViec + viecGui + viecThieu + viecGt}</span>}
            </button>
            <InstallAppButton kieu="nho" />
            <span className="av" role="button" onClick={() => setTam("taikhoan")}>{chuDau(uName)}</span>
          </div>

          <nav className="nav" aria-label="Menu chính">
            <img className="logo" src="/icons/icon-192.png" alt="Kho vận 3T" title="Kho vận 3T" style={{ cursor: "pointer" }} onClick={() => nav("/")} />
            {dsGoc.filter((n) => !n.day).map(mucGoc)}
            <div className="sp" />
            <a href={linkHuongDan(user?.roleName)} target="_blank" rel="noopener" title="Hướng dẫn sử dụng (mở tab mới)"><I.help />Hướng dẫn</a>
            <a role="button" title={uName} onClick={() => setTam("taikhoan")}><span className="av">{chuDau(uName)}</span>{uName.split(" ").slice(-1)[0]}</a>
          </nav>

          <aside className="side gd-p" aria-label={`Menu ${goc?.label ?? ""}`}>
            <div className="shd"><b>{goc?.label}</b><button className="icb c2t" onClick={doiC2} title="Thu gọn cột">«</button></div>
            {conCua.map((c, i) => {
              const CIcon = I[c.icon];
              const nhomMoi = c.nhom && c.nhom !== conCua[i - 1]?.nhom;
              const v = demCua(c.dem);
              return [
                nhomMoi ? <div key={`h${i}`} className="grp">{c.nhom}</div> : null,
                <Link key={c.to} to={c.to} className={`it${khopCon(c.to) ? " on" : ""}`}><CIcon /><span className="l">{c.label}</span>
                  {v != null && <span className={`n ${v ? c.mau ?? "" : ""}`}>{v}</span>}</Link>,
              ];
            })}
            {goc?.to === "/giao-nhan" && hasPermission(user, "giao_nhan:nhan") && <Link to="/giao-nhan/nhan-hang" className="btn pri sm new">+ Nhận hàng</Link>}
          </aside>

          <main className={`main${soDock > 0 ? "" : " nodock"}`}>
            <header className={`top gd-p${timMo ? " searching" : ""}`}>
              {c2Tat && coC2 && <button className="icb c2t" onClick={doiC2} title="Mở cột menu">»</button>}
              {tren?.back && <button className="icb" onClick={tren.back} aria-label="Quay lại"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M15 5l-7 7 7 7" /></svg></button>}
              <div className="ttl" title={tieuDe}>{tieuDe}{tren?.phu && <small>{tren.phu}</small>}</div>
              {tren?.truoc}
              {tren?.tabs && (
                <div className="tabs">
                  {tren.tabs.map((t) => (
                    <button key={t.k} className={tren.tab === t.k ? "on" : ""} onClick={() => (tren.onTab ? tren.onTab(t.k) : nav(t.k))}>
                      {t.l}{t.c !== "" && t.c != null && <span className={`c${t.red ? " red" : ""}`}>{t.c}</span>}
                    </button>
                  ))}
                </div>
              )}
              <div className="sp" />
              {tren?.sau}
              {!tren?.tabs && <div className="tb-tren" id="tb-tren" />}
              <NutTaiLai />
              <label className="srch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
                <input placeholder="Tìm mã phiếu / PXK / mã thùng / người gửi…" value={q} aria-autocomplete="list"
                  onChange={(e) => { maQuet.current = null; setQ(e.target.value); setTnMo(true); setTnChi(0); }} onFocus={() => setTnMo(true)} onBlur={() => setTnMo(false)}
                  onKeyDown={(e) => {
                    // ↑ ↓ chọn kết quả tìm nhanh, Enter mở kết quả đang chọn (không có kết quả → hành vi cũ của màn), Esc đóng danh sách
                    const n = tnDs.current.length;
                    if (e.key === "ArrowDown" && n) { e.preventDefault(); setTnMo(true); setTnChi((tnChi + 1) % n); }
                    else if (e.key === "ArrowUp" && n) { e.preventDefault(); setTnChi((tnChi - 1 + n) % n); }
                    else if (e.key === "Escape") setTnMo(false);
                    else if (e.key === "Enter" && q.trim()) {
                      const m = tnMo && q.trim().length >= TIM_TOI_THIEU ? tnDs.current[tnChi] : undefined;
                      if (m) { m.mo(); setTnMo(false); (e.target as HTMLInputElement).blur(); }
                      else if (tren?.timEnter) tren.timEnter(q.trim());
                    }
                  }} />
                <DsTimNhanh q={q} mo={tnMo} chiSo={tnChi} setChiSo={setTnChi} onXong={() => { setTnMo(false); (document.activeElement as HTMLElement | null)?.blur?.(); }}
                  onMuc={datTnDs} />
              </label>
              <span className="tn-quet"><NutQuetMa tieuDe="Quét mã tìm nhanh phiếu" onMa={(v) => {
                const ma = v.trim().toUpperCase(); if (!ma) return;
                maQuet.current = ma; setQ(ma); setTimMo(true); setTnMo(true); setTnChi(0);
              }} /></span>
              <button className="sbtn" aria-label="Tìm" onClick={() => setTimMo((v) => !v)}><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg></button>
              <button className="fbtn" aria-label="Bộ lọc" onClick={() => (tren?.boLoc ? tren.boLoc() : toast("Màn này lọc ngay trên tiêu đề cột của bảng"))}>≡<span>BỘ LỌC</span></button>
            </header>
            {tren?.tabs && <div className="tb-tren hang2 gd-p" id="tb-tren" />}
            {/* 15/12/2026: nút quét tròn nổi (chỉ hiện ở điện thoại — CSS .fab-quet) */}
            {soDock === 0 && <NutQuetNoi />}{/* màn có thanh việc đáy: nút quét nằm trong thanh đáy (ThanhViec) */}
            <div className="scroll">
              <PageTitleContext.Provider value={setPageTitle}><Outlet /></PageTitleContext.Provider>
            </div>
          </main>
        </div>

        {tam === "luoi" && <>
          <div className="scrim open" onClick={() => setTam(null)} />
          <div className="sheet gd-p open" role="dialog" aria-label="Chuyển mục"><div className="grab" /><h5>Chuyển mục</h5>
            <div className="mgrid">
              {dsGoc.flatMap((n) => (n.children?.length ? n.children.filter((c) => coQuyen(c.quyen)).map((c) => ({ to: c.to, label: c.label, icon: c.icon, dem: c.dem })) : [{ to: n.to, label: n.label, icon: n.icon, dem: undefined as string | undefined }]))
                .map((m) => { const Icon = I[m.icon]; const v = demCua(m.dem) ?? 0; return (
                  <Link key={m.to} to={m.to}><span className="ic"><Icon /></span>{m.label}{v > 0 && <span className="bd">{so(v)}</span>}</Link>); })}
            </div>
          </div>
        </>}
        {tam === "taikhoan" && (
          <TamTruot tieuDe="Tài khoản" onClose={() => setTam(null)} nutOk="Đăng xuất" okCls="warn" onOk={logout}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <span className="av" style={{ width: 46, height: 46, fontSize: 16 }}>{chuDau(uName)}</span>
              <div><b style={{ fontSize: 16 }}>{uName}</b><div className="muted">{user?.roleName}{user?.mien ? ` · Miền ${user.mien === "MB" ? "Bắc" : "Nam"}` : ""}</div>
                <div className="muted" style={{ fontSize: 12.5 }}>{user?.email}</div></div>
            </div>
            <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <a className="btn" href={linkHuongDan(user?.roleName)} target="_blank" rel="noopener"><I.help width={16} height={16} /> Hướng dẫn sử dụng</a>
              <InstallAppButton />
            </div>
            <ThongBaoTaiKhoan toast={toast} />
            <div className="muted" style={{ marginTop: 14, fontSize: 12.5 }}>Phiên bản v{__APP_VERSION__} — Kho vận 3T</div>
          </TamTruot>
        )}
        {/* 14/12/2026: nhắc bật thông báo đẩy 1 lần trên máy (vai trò có việc; Xem báo cáo không nhắc) */}
        {user?.roleName && user.roleName !== "viewer" && user.roleName !== "pending" && tam === null && <NhacBatThongBao toast={toast} />}
        <GiaiTrinhToanCuc />
        <div className={`toast${toastTxt ? " show" : ""}`}>{toastTxt}</div>
      </div>
    </KhungCtx.Provider>
  );
}

function NutTaiLai() {
  const qc = useQueryClient();
  const [dang, setDang] = useState(false);
  const dangTaiNen = useIsFetching();
  const moiNhat = Math.max(0, ...qc.getQueryCache().getAll().filter((x) => x.getObserversCount() > 0).map((x) => x.state.dataUpdatedAt));
  const gio = moiNhat ? new Date(moiNhat).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <button className="rl" disabled={dang} title="Tải lại dữ liệu"
      onClick={async () => { setDang(true); try { await qc.refetchQueries({ type: "active" }); } finally { setDang(false); } }}>
      ↻ {dang ? "Đang tải…" : dangTaiNen ? "Đang cập nhật…" : gio || "Tải lại"}
    </button>
  );
}
