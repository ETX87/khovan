import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGuiDi, gioCho, laTraBH, luongGui, MIEN, nhanTrangThaiGui, thongTinGui, type HanhDongGui } from "../../api/guiDi";
import { useAuth, hasPermission } from "../../context/AuthContext";
import { useThanhTren, useToast, TamTruot } from "../../gd/ThanhTren";
import { LuongMoc, TheHop, type MocLuong } from "../../gd/Khoi";
import { ThanhViec, type ViecPhu } from "../../components/ThanhViec";
import { gioVN } from "../GiaoNhan/DanhSach";
import { tenGon } from "../../lib/tenGon";
import { MaCopy, NutCopy } from "../../components/MaCopy";
import { DaiGiaiTrinh } from "../../components/GiaiTrinh";
import { useTrongTam, TabChiTiet, DanhSachTruong, KhoiAnhNut, type NutTron } from "../../gd/TamChiTiet";

const TEN_HD: Record<string, string> = {
  dong_goi: "Đóng gói (lưu ảnh)", gui: "Gửi hàng", dang_gui_ktv: "Gửi cho KTV", hang_tru_kho: "Hàng trừ kho", ket_thuc_khong_gui: "Kết thúc không gửi",
  kho_da_ket_thuc: "Kho xác nhận hộ kết thúc", danh_dau_da_gui: "Ghi nhận: đã gửi trên app gốc", danh_dau_ket_thuc: "Ghi nhận: đã kết thúc trên app gốc",
  ktv_da_nhan: "KTV đã nhận (app gốc báo)",
};
const SU_KIEN: Record<string, string> = { created: "Hệ gốc báo phiếu", status_changed: "Hệ gốc báo trạng thái", received: "Nhận hàng", photo_uploaded: "Tải ảnh", in_phieu: "In phiếu" };
const BOX: Record<string, string> = { handed_over: "đã bàn giao / đã gửi", received: "đã nhận", pending: "chờ xử lý", qc_rejected: "QC từ chối", cancelled: "đã huỷ" };

type Form = null | "gui" | "khong_gui" | "anh" | "xac_nhan_ho" | "danh_dau";

/**
 * CHI TIẾT GỬI ĐI (GĐ2, 10/12/2026) — luồng ngang Hệ gốc báo → Đóng gói → Gửi → Kết thúc + "▾ Xem chi tiết" (hàng, nhật ký, ảnh).
 * Nút ở thanh việc đáy; mọi thao tác gọi hệ gốc trước (POST /api/shipments/:id/external-action), hệ gốc OK mới ghi bên khovan.
 * Ảnh đóng gói không bắt buộc (chốt G3), mã vận đơn bắt buộc khi gửi.
 */
export default function ChiTiet({ id: idProp }: { id?: string } = {}) {
  const prm = useParams();
  const id = idProp ?? prm.id ?? ""; // 16/12/2026: dùng được trong tấm xem nhanh bên phải
  const trongTam = !!useTrongTam();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["gui-di", id], queryFn: () => apiGuiDi.chiTiet(id) });
  const [tab, setTab] = useState<"ttin" | "kho" | "hang" | "anh" | "nhat_ky">("ttin"); // 16/12/2026: chi tiết chia tab
  const [form, setForm] = useState<Form>(null);
  const [mvd, setMvd] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [ddKq, setDdKq] = useState<"da_gui" | "ket_thuc">("da_gui");
  const [dangLam, setDangLam] = useState(false);

  const d = q.data?.don;
  useThanhTren({ tieuDe: d?.order_code ?? "Gửi đi", phu: d ? luongGui(d) : undefined, back: trongTam ? undefined : () => nav(-1), truoc: d ? <NutCopy ma={d.order_code} /> : undefined }, [d?.order_code]);
  if (q.isLoading) return <div className="gd-p"><div className="empty">Đang tải…</div></div>;
  if (!q.data || !d) return <div className="gd-p"><div className="empty">{q.isError ? (q.error as Error).message : "Không tìm thấy phiếu."}</div></div>;
  const { items, events, attachments, sla_gio: sla } = q.data;
  const tr = laTraBH(d);
  const info = thongTinGui(d);
  const hd = new Set((d.hanh_dong ?? "").split(",").filter(Boolean));
  // 14/12/2026 (E6): chỉ tính bước SAU lần phiếu được hệ gốc mở lại gần nhất (về "pending") — cùng quy ước backend lib/moLai.ts.
  const moLaiLuc = events.filter((e) => { if (e.event_type !== "status_changed") return false; try { return JSON.parse(e.data ?? "{}").box_status === "pending"; } catch { return false; } })
    .reduce((m, e) => (e.created_at > m ? e.created_at : m), "");
  const evHd = (a: string) => events.filter((e) => e.event_type === "external_action" && e.created_at > moLaiLuc).find((e) => { try { return JSON.parse(e.data ?? "{}").action === a; } catch { return false; } });
  const evHeGoc = events.filter((e) => e.event_type === "status_changed").pop();
  const lamMoi = () => { ["gui-di", "gui-di-ds", "gui-di-dem"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); };
  const quyen = hasPermission(user, "shipments:handover");
  const quyenAnh = hasPermission(user, "shipments:photo");
  const [ttL, ttC0] = nhanTrangThaiGui(d);
  const ttC = ttC0 === "xanh" ? "" : ttC0;

  // ---- Luồng ngang ----
  const khongGui = hd.has("ket_thuc_khong_gui") || hd.has("hang_tru_kho");
  const evGui = evHd("gui") ?? evHd("dang_gui_ktv") ?? evHd("danh_dau_da_gui") ?? evHd("ket_thuc_khong_gui") ?? evHd("hang_tru_kho");
  const evKt = evHd("kho_da_ket_thuc") ?? evHd("danh_dau_ket_thuc") ?? evHd("ktv_da_nhan") ?? evHd("ket_thuc_khong_gui") ?? evHd("hang_tru_kho");
  const evDg = evHd("dong_goi");
  const tg = (iso?: string | null) => (iso ? gioVN(iso).slice(5) : undefined);
  const nguoi = (e?: { actor_name: string | null; actor_email: string | null; actor_label: string | null }) => (e ? e.actor_name ?? e.actor_email ?? tenGon(e.actor_label) : "");
  const daQuaGui = d.trang_thai !== "cho_gui";
  const moc: MocLuong[] = [
    { k: "1", l: `${tenGon(d.he_goc) || (tr ? "App Bảo hành" : "App Đặt LK")} báo`, tt: "done", ngay: tg(d.info_received_at), tip: `Phiếu chờ Kho gửi · ${gioVN(d.info_received_at)}` },
    { k: "2", l: evDg ? "Đóng gói" : daQuaGui ? "Đóng gói (bỏ qua)" : "Đóng gói", tt: evDg ? "done" : "", ngay: tg(evDg?.created_at),
      tip: evDg ? `${nguoi(evDg)} · ${gioVN(evDg.created_at)}` : "Không bắt buộc — lưu ảnh đóng gói khi gửi" },
    { k: "3", l: khongGui ? "Không gửi" : "Gửi", tt: daQuaGui ? "done" : "cur", ngay: tg(evGui?.created_at ?? (daQuaGui ? evHeGoc?.created_at : undefined)),
      // 16/12/2026: quá hạn → chấm vàng. TR- (app Bảo hành chưa có SLA): mốc ${sla}h; phiếu xuất app Đặt LK: vi phạm SLA kho_xuat (chỉ biết khi còn chờ)
      tre: !daQuaGui ? (tr ? gioCho(d) > sla : !!d.qua_han) : !!tr && !!evGui && (Date.parse(evGui.created_at) - Date.parse(d.info_received_at)) / 3600_000 > sla,
      tip: daQuaGui ? `${evGui ? `${TEN_HD[JSON.parse(evGui.data ?? "{}").action] ?? ""} · ${nguoi(evGui)}` : "Hệ gốc báo đã gửi"}${d.tracking_code ? ` · MVĐ ${d.tracking_code}` : ""}`
        : `Đang chờ Kho gửi — đã chờ ${Math.round(gioCho(d))} giờ (SLA ${sla}h)` },
    { k: "4", l: "Kết thúc", tt: d.trang_thai === "ket_thuc" ? "done" : d.trang_thai === "da_gui" ? "cur" : "", ngay: tg(evKt?.created_at),
      tip: d.trang_thai === "ket_thuc" ? `${evKt ? TEN_HD[JSON.parse(evKt.data ?? "{}").action] ?? "" : ""} ${nguoi(evKt)}` : "KTV / người nhận xác nhận trên app gốc; quá lâu không phản hồi thì Kho xác nhận hộ" },
  ];

  // ---- Thao tác ----
  async function goi(action: HanhDongGui, opt: { tracking_code?: string; photos?: string[]; note?: string } = {}) {
    await apiGuiDi.hanhDong(id, action, opt);
  }
  function baoLoi(e: unknown) {
    const m = (e as Error).message ?? String(e);
    toast(/WRONG_STATE|INVALID_STATE/.test(m) ? "App gốc báo phiếu đã ở bước sau (đã xử lý bên đó) — dùng \"Đã xử lý trên app gốc\" để ghi nhận" : m);
  }
  async function taiAnhLen(): Promise<string[]> {
    const urls: string[] = [];
    for (const f of files) { const r = await apiGuiDi.taiAnh(id, f); if (r.attachment?.driveViewUrl) urls.push(r.attachment.driveViewUrl); }
    return urls;
  }
  async function chay(fn: () => Promise<void>, ok: string) {
    if (dangLam) return;
    setDangLam(true);
    try { await fn(); toast(ok); setForm(null); setMvd(""); setGhiChu(""); setFiles([]); lamMoi(); }
    catch (e) { baoLoi(e); } finally { setDangLam(false); }
  }
  const guiHang = () => {
    if (!mvd.trim()) { toast("Nhập mã vận đơn"); return; }
    chay(async () => {
      if (files.length) { const urls = await taiAnhLen(); if (urls.length) await goi("dong_goi", { photos: urls }); }
      await goi(tr ? "gui" : "dang_gui_ktv", { tracking_code: mvd.trim() });
    }, `Đã gửi ${d.order_code} — đã báo ${tr ? "app Bảo hành" : "app Đặt LK"}`);
  };
  const luuAnh = () => { if (!files.length) { toast("Chọn ít nhất 1 ảnh"); return; } chay(async () => { const urls = await taiAnhLen(); await goi("dong_goi", { photos: urls }); }, "Đã lưu ảnh đóng gói"); };
  const khongGuiHang = () => chay(() => goi("ket_thuc_khong_gui", { note: ghiChu.trim() || undefined }), "Đã kết thúc, không gửi hàng");
  const xacNhanHo = () => chay(() => goi("kho_da_ket_thuc"), "Đã xác nhận hộ kết thúc");
  const danhDau = () => { if (!ghiChu.trim()) { toast("Nhập ghi chú"); return; } chay(() => apiGuiDi.danhDau(id, { ket_qua: ddKq, ghi_chu: ghiChu.trim(), tracking_code: mvd.trim() || undefined }).then(() => undefined), "Đã ghi nhận"); };

  let chinh: { label: string; onClick: () => void } | null = null;
  const phu: ViecPhu[] = [];
  if (quyen && d.trang_thai === "cho_gui") {
    chinh = { label: tr ? "Gửi hàng" : "Gửi cho KTV", onClick: () => setForm("gui") };
    // 15/12/2026: cờ Kho đã in phiếu — báo app gốc trước (đồng bộ 2 chiều)
    phu.push(d.kho_da_in
      ? { label: "↺ Chuyển về chờ in", onClick: () => chay(() => apiGuiDi.daIn([id], false).then((k) => { if (!k.ok) throw new Error(k.ket_qua[0]?.loi ?? "Lỗi"); }), "Đã chuyển về chờ in phiếu") }
      : { label: "🖨 Đã in phiếu", onClick: () => chay(() => apiGuiDi.daIn([id], true).then((k) => { if (!k.ok) throw new Error(k.ket_qua[0]?.loi ?? "Lỗi"); }), `Đã đánh dấu in — đã báo ${tr ? "app Bảo hành" : "app Đặt LK"}`) });
    if (quyenAnh) phu.push({ label: "Lưu ảnh đóng gói", onClick: () => setForm("anh") });
    phu.push({ label: tr ? "Kết thúc không gửi" : "Hàng trừ kho (không gửi)", onClick: () => setForm("khong_gui") });
    phu.push({ label: "Đã xử lý trên app gốc", onClick: () => { setDdKq("da_gui"); setForm("danh_dau"); } });
  } else if (quyen && d.trang_thai === "da_gui") {
    phu.push({ label: "Kho xác nhận hộ kết thúc", onClick: () => setForm("xac_nhan_ho"), nguyHiem: true });
    phu.push({ label: "Đã kết thúc trên app gốc", onClick: () => { setDdKq("ket_thuc"); setForm("danh_dau"); } });
  }
  if (info.work_url) phu.push({ label: "Mở trên app gốc ↗", onClick: () => window.open(info.work_url, "_blank", "noopener,noreferrer") });

  const chonAnh = quyenAnh && (
    <><span className="fl">Ảnh đóng gói{form === "anh" ? <span className="req"> *</span> : " (không bắt buộc)"}</span>
      <input type="file" accept="image/*" multiple capture="environment" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} style={{ marginBottom: 6 }} />
      {files.length > 0 && <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>{files.length} ảnh đã chọn — tải lên Google Drive khi bấm lưu</div>}</>
  );

  return (
    <div className="gd-p">
      <DaiGiaiTrinh ma={[d.order_code, d.export_slip_code].filter(Boolean).join(",")} />
      <div className="card luong-gon" style={{ marginBottom: 12 }}>
        <div className="fhead"><h3>Tiến trình</h3><span className={`badge ${ttC === "ok" ? "b-ok" : ttC === "cam" ? "b-warn" : ""}`}>{ttL}</span>
          {d.trang_thai === "cho_gui" && (tr ? gioCho(d) > sla : !!d.qua_han) && <span className="badge b-err" title={tr ? `Chờ gửi quá ${sla} giờ` : "App Đặt LK đã ghi quá hạn SLA bước Kho xuất hàng"}>Quá hạn</span>}
</div>
        <LuongMoc ds={moc} />
      </div>

      <TabChiTiet tab={tab} onTab={(k) => setTab(k as typeof tab)} ds={[
        { k: "ttin", l: "Thông tin" },
        { k: "kho", l: "Kho đã làm", c: hd.size || null },
        ...(items.length ? [{ k: "hang", l: "Hàng hoá", c: items.length }] : []),
        { k: "anh", l: "Ảnh", c: attachments.length },
        { k: "nhat_ky", l: "Nhật ký", c: events.length },
      ]} />

      {tab === "ttin" && (
        <div className="ct-ttin">
          <KhoiAnhNut
            anh={<button className="lnk" style={{ color: "#c7c7cc" }} onClick={() => setTab("anh")}>{attachments.length ? `${attachments.length} ảnh đóng gói — xem` : "Chưa có ảnh đóng gói"}</button>}
            nut={[
              ...(chinh ? [{ icon: "➤", l: chinh.label, onClick: chinh.onClick }] : []),
              ...phu.map((x): NutTron => ({ icon: /ảnh/i.test(String(x.label)) ? "📷" : /in/i.test(String(x.label)) ? "🖨" : /hộ|kết thúc/i.test(String(x.label)) ? "✓" : /app gốc|↗/i.test(String(x.label)) ? "↗" : "•", l: String(x.label).replace(/\s*↗$/, ""), onClick: x.onClick, nguyHiem: x.nguyHiem })),
            ]} />
          <DanhSachTruong dong={[
          ["Mã phiếu", <MaCopy ma={d.order_code} />, "big"],
          ["Luồng", `${luongGui(d)} · ${tenGon(d.he_goc) || (tr ? "App Bảo hành" : "App Đặt LK")}`],
          ["Người nhận / ghi chú hệ gốc", d.sender_name ?? "—"],
          ...(info.mien_xuat ? [["Kho xuất", MIEN[info.mien_xuat] ?? info.mien_xuat] as [string, string]] : []),
          ["Khu vực", d.mien ? MIEN[d.mien] ?? d.mien : "Chưa rõ"],
          ...(d.export_slip_code ? [["PXK", <MaCopy ma={d.export_slip_code} dam={false} />] as [string, ReactNode]] : []),
          ...(info.ma_su_co?.length ? [["Mã sự cố", info.ma_su_co.join(", ")] as [string, string]] : []),
          ["Hệ gốc báo lúc", gioVN(d.info_received_at)],
          ...(d.trang_thai === "cho_gui" ? [["In phiếu", d.kho_da_in ? `Đã in${d.kho_in_boi ? ` · ${d.kho_in_boi}` : ""}${d.kho_in_luc ? ` · ${gioVN(d.kho_in_luc)}` : ""}` : "Chưa in", d.kho_da_in ? "grn" : "cam"] as [string, string, string]] : []),
          ["Mã vận đơn", <MaCopy ma={d.tracking_code} dam={false} />],
          ...(d.note ? [["Ghi chú", d.note] as [string, string]] : []),
        ]} />
        </div>
      )}
      {tab === "kho" && <TheHop tieuDe="Kho đã làm" dong={[
          ...[...hd].map((a): [string, string, string?] => { const e = evHd(a); return [TEN_HD[a] ?? a, `${nguoi(e)} · ${e ? gioVN(e.created_at) : ""}`, "grn"]; }),
          ...(evHeGoc ? [["Hệ gốc báo", `${BOX[JSON.parse(evHeGoc.data ?? "{}").box_status] ?? ""} · ${gioVN(evHeGoc.created_at)}`] as [string, string]] : []),
          ...(!hd.size && !evHeGoc ? [["—", d.trang_thai === "cho_gui" ? `Chưa thao tác — đã chờ ${Math.round(gioCho(d))} giờ` : "—", d.trang_thai === "cho_gui" && gioCho(d) > sla ? "red" : "cam"] as [string, string, string]] : []),
          ["Ảnh", String(attachments.length)],
        ]} />}
      {tab === "hang" && (<div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Hàng hoá</h3><span className="badge">{items.length}</span></div>
          {items.map((it) => <div key={it.id} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
            <span style={{ flex: 1 }}>{it.item_name}{it.note ? <span className="muted"> — {it.note}</span> : null}</span><b className="tnum">{it.quantity} {it.unit ?? ""}</b></div>)}
        </div>)}
      {tab === "anh" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Ảnh</h3><span className="badge">{attachments.length}</span></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {attachments.map((a) => <a key={a.id} className="btn sm" href={a.drive_view_url ?? "#"} target="_blank" rel="noopener noreferrer">{a.file_name ?? "Ảnh"}</a>)}
            {!attachments.length && <span className="muted">Chưa có ảnh.</span>}
          </div>
        </div>
      )}
      {tab === "nhat_ky" && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="fhead"><h3>Nhật ký</h3></div>
          {events.map((e) => { let x: Record<string, unknown> = {}; try { x = e.data ? JSON.parse(e.data) : {}; } catch { x = {}; } return (
            <div key={e.id} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
              <span className="muted tnum" style={{ minWidth: 120 }}>{gioVN(e.created_at)}</span>
              <span style={{ flex: 1 }}><b>{e.event_type === "external_action" ? TEN_HD[String(x.action)] ?? String(x.action) : SU_KIEN[e.event_type] ?? e.event_type}</b>
                {x.box_status ? ` → ${BOX[String(x.box_status)] ?? x.box_status}` : ""}{x.tracking_code ? ` · MVĐ ${x.tracking_code}` : ""}{x.note ? ` — ${x.note}` : ""}</span>
              <span className="muted">{nguoi(e)}</span>
            </div>); })}
        </div>
      )}

      <ThanhViec buoc={ttL} vaiTro="Kho" moTa={d.trang_thai === "cho_gui" ? `${luongGui(d)} · đã chờ ${Math.round(gioCho(d))} giờ` : luongGui(d)} chinh={chinh} phu={phu} />

      {form === "gui" && (
        <TamTruot tieuDe={`${tr ? "Gửi hàng" : "Gửi cho KTV"} — ${d.order_code}`} onClose={() => setForm(null)} nutOk={dangLam ? "Đang gửi…" : "Gửi"} onOk={guiHang}>
          <span className="fl">Mã vận đơn <span className="req">*</span></span>
          <input className="inp" value={mvd} autoFocus placeholder="Mã vận đơn / số xe / ghi chú giao trực tiếp" onChange={(e) => setMvd(e.target.value)} style={{ marginBottom: 10 }} />
          {chonAnh}
          <div className="muted" style={{ fontSize: 12.5 }}>khovan báo {tr ? "app Bảo hành" : "app Đặt LK"} trước; app gốc nhận mới ghi "Đã gửi" bên khovan.</div>
        </TamTruot>
      )}
      {form === "anh" && (
        <TamTruot tieuDe={`Lưu ảnh đóng gói — ${d.order_code}`} onClose={() => setForm(null)} nutOk={dangLam ? "Đang lưu…" : "Lưu ảnh"} onOk={luuAnh}>{chonAnh}</TamTruot>
      )}
      {form === "khong_gui" && (
        <TamTruot tieuDe={tr ? "Kết thúc không gửi hàng" : "Hàng trừ kho — không gửi"} onClose={() => setForm(null)} nutOk="Xác nhận" okCls="warn" onOk={khongGuiHang}>
          <div className="note" style={{ marginBottom: 10 }}>{tr ? "Phiếu trả kết thúc mà không gửi hàng cho KTV (vd trừ công nợ)." : "Phiếu xuất chuyển \"Hàng trừ kho\" — không gửi hàng cho KTV."}</div>
          <span className="fl">Ghi chú</span><input className="inp" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} />
        </TamTruot>
      )}
      {form === "xac_nhan_ho" && (
        <TamTruot tieuDe="Kho xác nhận hộ kết thúc" onClose={() => setForm(null)} nutOk="Tôi chắc chắn, xác nhận hộ" okCls="warn" onOk={xacNhanHo}>
          <div className="note">Đây là xác nhận <b>THAY</b> cho người nhận (KTV / đối tác) — chỉ dùng khi họ không phản hồi đã nhận hàng.</div>
        </TamTruot>
      )}
      {form === "danh_dau" && (
        <TamTruot tieuDe={ddKq === "da_gui" ? "Đã gửi trên app gốc" : "Đã kết thúc trên app gốc"} onClose={() => setForm(null)} nutOk="Ghi nhận" onOk={danhDau}>
          <div className="note" style={{ marginBottom: 10 }}>Dùng khi đã bấm trên app gốc (nút dự phòng) mà khovan chưa cập nhật. khovan chỉ ghi nhận, không gọi app gốc.</div>
          {ddKq === "da_gui" && <><span className="fl">Mã vận đơn</span><input className="inp" value={mvd} onChange={(e) => setMvd(e.target.value)} style={{ marginBottom: 10 }} /></>}
          <span className="fl">Ghi chú <span className="req">*</span></span>
          <input className="inp" value={ghiChu} placeholder="vd: đã gửi trên app Bảo hành lúc 9h, chị A" onChange={(e) => setGhiChu(e.target.value)} />
        </TamTruot>
      )}
    </div>
  );
}
