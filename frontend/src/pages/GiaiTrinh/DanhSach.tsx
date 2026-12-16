import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiGiaiTrinh, TEN_AI, TEN_HE, TT_GT, type LichSuGt, type ViecGt } from "../../api/giaiTrinh";
import { useThanhTren, useToast } from "../../gd/ThanhTren";
import { BangDemo, type CotBang } from "../../gd/Bang";
import { ThanhViec } from "../../components/ThanhViec";
import { MaHeGoc } from "../../components/MaCopy";
import { TamGiaiTrinh, gioQua } from "../../components/GiaiTrinh";
import { gioVN } from "../GiaoNhan/DanhSach";
import { useAuth } from "../../context/AuthContext";
import { locMienMacDinh } from "../../lib/tenGon";

/** Thời điểm: khovan lưu ISO (UTC), hệ gốc gửi giờ VN "YYYY-MM-DD HH:MM:SS" — hiện chung dạng "YYYY-MM-DD HH:MM". */
export const tgGt = (s?: string | null) => (!s ? "" : /T.*Z$/.test(s) ? gioVN(s) : s.replace("T", " ").slice(0, 16));

export const LOC_GT: Record<string, { l: string; f: (v: ViecGt) => boolean }> = {
  cho_toi: { l: "Chờ tôi giải trình", f: (v) => v.trang_thai === "cho" && v.duoc_gt },
  cho: { l: "Chờ giải trình (tất cả)", f: (v) => v.trang_thai === "cho" },
  ton_ceo: { l: "Tồn CEO", f: (v) => v.trang_thai === "ton_ceo" },
  da: { l: "Đã giải trình — còn tồn", f: (v) => v.trang_thai === "da" },
};

/**
 * GIẢI TRÌNH TỒN / QUÁ SLA (16/12/2026) — gom việc quá SLA của app Đặt LK, app Bảo hành (bước chủ Kho) và khovan (Kế toán / SCVP > 24h).
 * Tick nhiều việc CÙNG HỆ → giải trình hàng loạt ở thanh việc; bấm 1 dòng → mở phiếu liên quan (nếu có trên khovan).
 * ?loc=lich_su → mọi giải trình đã nhập trên khovan (kể cả lần hệ gốc từ chối).
 */
export default function DanhSach() {
  const [sp, setSp] = useSearchParams();
  const loc = sp.get("loc") ?? "";
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const lichSu = loc === "lich_su";
  const q = useQuery({ queryKey: ["giai-trinh"], queryFn: () => apiGiaiTrinh.ds(), enabled: !lichSu, refetchInterval: 120_000 });
  const ls = useQuery({ queryKey: ["giai-trinh", "lich-su"], queryFn: apiGiaiTrinh.lichSu, enabled: lichSu });
  const [chon, setChon] = useState<Set<string | number>>(new Set());
  const [mo, setMo] = useState<ViecGt[] | null>(null);

  const tatCa = q.data?.viec ?? [];
  const dong = useMemo(() => (LOC_GT[loc] ? tatCa.filter(LOC_GT[loc].f) : tatCa), [tatCa, loc]);
  const daChon = dong.filter((v) => chon.has(v.key) && v.duoc_gt);
  const choToi = tatCa.filter(LOC_GT.cho_toi.f);
  const keo = q.data?.keo;
  const keoTxt = keo ? (["linhkien", "suachua"] as const).map((h) => keo[h] ? `${TEN_HE[h]} ${keo[h]!.loi ? "lỗi kéo" : tgGt(keo[h]!.luc).slice(11)}` : `${TEN_HE[h]} chưa kéo`).join(" · ") : "";

  useThanhTren({ tieuDe: lichSu ? "Lịch sử giải trình" : LOC_GT[loc]?.l ?? "Giải trình quá SLA", phu: loc ? "Giải trình" : undefined }, [loc]);

  const cot: CotBang<ViecGt>[] = [
    { k: "ma", l: "Mã", t: "text", m: "title", v: (v) => v.ma, r: (v) => <MaHeGoc ma={v.ma} dam /> },
    { k: "trang_thai", l: "Giải trình", t: "set", m: "badge", v: (v) => TT_GT[v.trang_thai][0], r: (v) => <span className={`badge ${TT_GT[v.trang_thai][1]}`}>{TT_GT[v.trang_thai][0]}</span> },
    { k: "buoc", l: "Bước", t: "set", m: "sub", v: (v) => `${v.so_buoc ? `${v.so_buoc} · ` : ""}${v.ten_buoc}` },
    { k: "he", l: "Hệ", t: "set", v: (v) => TEN_HE[v.he] },
    { k: "ai", l: "Ai giải trình", t: "set", v: (v) => TEN_AI[v.ai] },
    { k: "qua", l: "Quá SLA", t: "num", al: "r", v: (v) => v.qua_gio, r: (v) => (v.qua_gio != null && v.qua_gio > 0 ? <span className="badge b-err">{gioQua(v.qua_gio)}</span> : ""), x: (v) => v.qua_gio ?? "" },
    { k: "tu", l: "Vào bước", t: "date", m: "meta", v: (v) => tgGt(v.tu).slice(0, 10), r: (v) => tgGt(v.tu) },
    { k: "han", l: "Hạn SLA", t: "date", v: (v) => tgGt(v.han).slice(0, 10), r: (v) => tgGt(v.han) },
    { k: "han_gt", l: "Hạn giải trình", t: "date", v: (v) => tgGt(v.han_gt).slice(0, 10), r: (v) => tgGt(v.han_gt) },
    { k: "gt_ly_do", l: "Lý do", t: "text", v: (v) => v.gt_ly_do ?? "", r: (v) => <span className="o-gon" title={v.gt_ly_do ?? ""}>{v.gt_ly_do ?? ""}</span> },
    { k: "gt_nguoi", l: "Người giải trình", t: "text", v: (v) => v.gt_nguoi ?? "" },
    { k: "gt_luc", l: "Lúc giải trình", t: "date", v: (v) => tgGt(v.gt_luc).slice(0, 10), r: (v) => tgGt(v.gt_luc) },
    { k: "mien", l: "Khu vực", t: "set", v: (v) => v.mien ?? "" },
  ];
  const cotLs: CotBang<LichSuGt>[] = [
    { k: "ma", l: "Mã", t: "text", m: "title", v: (r) => r.ma, r: (r) => <MaHeGoc ma={r.ma} dam /> },
    { k: "ket_qua", l: "Kết quả", t: "set", m: "badge", v: (r) => (r.ket_qua === "ok" ? "Đã ghi" : "Hệ gốc từ chối"),
      r: (r) => <span className={`badge ${r.ket_qua === "ok" ? "b-ok" : "b-err"}`} title={r.ket_qua}>{r.ket_qua === "ok" ? "Đã ghi" : "Hệ gốc từ chối"}</span> },
    { k: "he", l: "Hệ", t: "set", v: (r) => TEN_HE[r.he] },
    { k: "buoc", l: "Bước", t: "set", m: "sub", v: (r) => r.buoc },
    { k: "ly_do", l: "Lý do", t: "text", v: (r) => r.ly_do },
    { k: "noi_dung", l: "Nội dung", t: "text", v: (r) => r.noi_dung ?? "", r: (r) => <span className="o-gon" title={r.noi_dung ?? ""}>{r.noi_dung}</span> },
    { k: "nguoi", l: "Người", t: "text", v: (r) => r.nguoi_ten ?? r.nguoi_email },
    { k: "luc", l: "Lúc", t: "date", m: "meta", v: (r) => gioVN(r.luc).slice(0, 10), r: (r) => gioVN(r.luc) },
  ];

  function giaiTrinhChon() {
    if (!daChon.length) return;
    if (new Set(daChon.map((v) => v.he)).size > 1) return toast("Chỉ giải trình hàng loạt các việc cùng 1 hệ — lọc cột Hệ trước");
    setMo(daChon);
  }
  const moPhieu = (v: ViecGt) => {
    if (!v.shipment_id && !v.ma.startsWith("TLK-") && !v.ma.startsWith("THB-")) return v.duoc_gt ? setMo([v]) : undefined;
    if (v.ma.startsWith("TLK-") || v.ma.startsWith("THB-")) return nav(`/thieu-hang/${v.ma.slice(0, 3)}/${v.ma}`);
    nav(/^(TR|PXK|PMH|PCN|PTL)-/.test(v.ma) ? `/gui-di/${v.shipment_id}` : `/giao-nhan/${v.shipment_id}`);
  };

  return (
    <div className="gd-p">
      {!lichSu && (q.isLoading ? <div className="empty">Đang tải…</div> : q.isError ? <div className="note">{(q.error as Error).message}</div> : (
        <BangDemo id="giai-trinh-ds" cot={cot} dong={dong} tieuDe="Việc giải trình" khoa={(v) => v.key} soDongTrang={[20, 50, 100, 200]}
          chon={chon} onChon={setChon} bam={moPhieu} tenFile="giai-trinh" anMacDinh={["han_gt", "gt_luc", "mien", "ai"]} locMacDinh={locMienMacDinh(user?.mien)}
          congCu={loc ? <span className="chip">Đang lọc: {LOC_GT[loc]?.l ?? loc}<button onClick={() => { sp.delete("loc"); setSp(sp); }} aria-label="Bỏ lọc">×</button></span> : undefined}
          trong={loc === "cho_toi" ? "Không còn việc nào chờ bạn giải trình" : "Không có việc quá SLA"} />
      ))}
      {lichSu && (ls.isLoading ? <div className="empty">Đang tải…</div> : (
        <BangDemo id="giai-trinh-ls" cot={cotLs} dong={ls.data?.items ?? []} tieuDe="Lịch sử giải trình" khoa={(r) => r.id} soDongTrang={[20, 50, 100]} tenFile="lich-su-giai-trinh" trong="Chưa có giải trình nào trong 90 ngày" />
      ))}
      {!lichSu && (
        <ThanhViec buoc={daChon.length ? `${daChon.length} việc đã chọn` : "Giải trình quá SLA"} buocXanh={daChon.length > 0}
          vaiTro={(q.data?.vai_tro ?? []).filter((a) => a !== "gs").map((a) => TEN_AI[a]).join(" · ") || "Xem"}
          moTa={daChon.length ? "Cùng lý do / nội dung cho các việc đã tick (cùng 1 hệ)" : `${choToi.length} việc chờ bạn giải trình${keoTxt ? ` · kéo SLA: ${keoTxt}` : ""}`}
          chinh={daChon.length ? { label: `Giải trình (${daChon.length})`, onClick: giaiTrinhChon }
            : choToi.length && loc !== "cho_toi" ? { label: "Xem việc chờ tôi", onClick: () => setSp({ loc: "cho_toi" }) } : null}
          phu={daChon.length ? [{ label: "Bỏ chọn", onClick: () => setChon(new Set()) }] : []} />
      )}
      {mo && <TamGiaiTrinh ds={mo} onClose={() => setMo(null)} onXong={() => { setMo(null); setChon(new Set()); }} />}
    </div>
  );
}
