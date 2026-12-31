// Luật ghép phiếu SCVP ↔ lô "Sửa chữa tại kho" (31/12/2026) — hàm thuần, không đụng DB / mạng (kiểm được bằng node với dữ liệu thật).
// Ghép theo MÃ VẬN ĐƠN trước, không có thì MÃ CASE (SC… / JDG…, Kho hay gõ trong ô Ghi chú). Chỉ nhận lô: chưa huỷ + cùng miền + tạo lệch
// ngày Kho nhận không quá SCTK_LECH_NGAY. Đo trên dữ liệu thật 31/12: mọi cặp khớp đều cùng miền, lệch dưới 0,1 ngày.
export const SCTK_LECH_NGAY = 3;

export type LoSctk = {
  maLo: string; thoiDiemTao: string; trangThaiChuTrinh?: string | null; mien?: string | null; maVanChuyen?: string | null;
  ktvIdTruyXuat?: string | null; idTruyXuat?: string | null;
};
export type PhieuScvp = {
  id: string; order_code: string; mien: string | null; tracking_code: string | null; note: string | null; inquiry_code: string | null;
  created_at: string; goods_received_at: string | null;
};
export type KetQuaGhep = { theo: "van_don" | "ma_case"; ma: string[]; lo: string[] };

const gon = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Mã vận đơn dùng được: ≥ 8 ký tự và ≥ 6 chữ số — loại chữ gõ cho có ("KHONGCO"…). */
export function maVanDon(s: string | null | undefined): string[] {
  return [...new Set(String(s ?? "").split(/[,;\s/]+/).map(gon).filter((x) => x.length >= 8 && (x.match(/\d/g)?.length ?? 0) >= 6))];
}
export function maCase(...s: (string | null | undefined)[]): string[] {
  return [...new Set(s.flatMap((x) => String(x ?? "").toUpperCase().match(/\b(?:SC|JDG)\d{6,}/g) ?? []))];
}
const them = (m: Map<string, LoSctk[]>, k: string, l: LoSctk) => { const d = m.get(k); if (d) d.push(l); else m.set(k, [l]); };

export type ChiMuc = { vd: Map<string, LoSctk[]>; cs: Map<string, LoSctk[]> };
export const chiMucRong = (): ChiMuc => ({ vd: new Map(), cs: new Map() });
export function themChiMuc(cm: ChiMuc, ds: LoSctk[]) {
  for (const x of ds) {
    if (!x?.maLo || !x.thoiDiemTao || x.trangThaiChuTrinh === "huy") continue;
    // chỉ giữ ô cần dùng — 1 lô đầy đủ ~10 KB
    const l: LoSctk = { maLo: x.maLo, thoiDiemTao: x.thoiDiemTao, mien: x.mien };
    for (const k of maVanDon(x.maVanChuyen)) them(cm.vd, k, l);
    for (const k of maCase(x.ktvIdTruyXuat, x.idTruyXuat)) them(cm.cs, k, l);
  }
}

export function ghep1(p: PhieuScvp, cm: ChiMuc): KetQuaGhep | null {
  const moc = Date.parse(p.goods_received_at ?? p.created_at);
  const mien = p.mien === "MB" ? "bac" : p.mien === "MN" ? "nam" : null;
  const hop = (l: LoSctk) => (!mien || !l.mien || l.mien === mien) && Math.abs(Date.parse(l.thoiDiemTao) - moc) <= SCTK_LECH_NGAY * 86400_000;
  const tim = (ma: string[], m: Map<string, LoSctk[]>, theo: KetQuaGhep["theo"]): KetQuaGhep | null => {
    const trung = ma.filter((k) => m.get(k)?.some(hop));
    if (!trung.length) return null;
    return { theo, ma: trung, lo: [...new Set(trung.flatMap((k) => m.get(k)!.filter(hop).map((l) => l.maLo)))].sort() };
  };
  return tim(maVanDon(p.tracking_code), cm.vd, "van_don") ?? tim(maCase(p.inquiry_code, p.note), cm.cs, "ma_case");
}
