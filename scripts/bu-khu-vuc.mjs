#!/usr/bin/env node
// Bù khu vực MB / MN + PXK + mã sự cố cho đơn CŨ trên khovan (14/12/2026 — chủ hệ thống: "các data về có thêm khu vực MB, MN";
// "Các đơn trả thì ưu tiên lấy theo PXK và mã sự cố SCxxxx Tscxxxxx"). Đơn mới đã có sẵn khi hệ gốc đẩy sang; script này chạy 1 lần
// (chạy lại an toàn: chỉ điền ô còn trống).
//
// Dùng:  node scripts/bu-khu-vuc.mjs [--remote] [--map <file email,MB|MN>] [--thu]
//   --remote : D1 THẬT của khovan + đọc D1 thật 2 hệ gốc (mặc định local khovan, vẫn đọc 2 hệ gốc THẬT — chỉ đọc).
//   --map    : file CSV "email,MB|MN" người thao tác AppSheet (KHÔNG lưu trong repo — có email). Thêm vào miền tài khoản khovan sẵn có.
//   --thu    : chỉ in số lượng, không ghi.
// Quy tắc:
//   BH- / TR- (app Bảo hành): miền thùng / phiếu trả (trống → miền đơn bảo hành), PXK = mã MISA "PXK…" của phiếu trả, mã sự cố = case_id.
//   Phiếu xuất (app Đặt LK): miền kho xuất hiệu lực của phiếu (bac / nam). TRA-: miền kho xuất PXK → miền theo mã sự cố → khu vực KTV.
//   AppSheet: miền theo người tạo phiếu (--map, rồi miền tài khoản khovan). Phiếu Giao nhận: giữ miền lúc tạo; trống → miền người nhận.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GOC = path.dirname(ROOT);
const remote = process.argv.includes("--remote");
const thu = process.argv.includes("--thu");
const mapIdx = process.argv.indexOf("--map");
const mapFile = mapIdx > 0 ? process.argv[mapIdx + 1] : null;

// Gọi thẳng wrangler.js bằng node (không qua shell — tránh vỡ dấu nháy của câu SQL trên Windows).
import { existsSync } from "node:fs";
function wranglerJs(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    for (const c of [d, path.join(d, "backend")]) { const f = path.join(c, "node_modules", "wrangler", "bin", "wrangler.js"); if (existsSync(f)) return f; }
    if (path.dirname(d) === d) throw new Error(`Không thấy wrangler cho ${dir}`);
  }
}
const wr = (dir, args, opt = {}) => execFileSync(process.execPath, [wranglerJs(dir), ...args], { cwd: dir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...opt });
function q(repoDir, db, sql, laRemote = true) {
  const out = wr(repoDir, ["d1", "execute", db, laRemote ? "--remote" : "--local", "--json", "--command", sql], { stdio: ["ignore", "pipe", "ignore"] });
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}
const KV = path.join(ROOT, "backend");
const SC = path.join(GOC, "gui-bao-hanh-linh-kien");
const LK = path.join(GOC, "linh-kien-app");

const chuan = (v) => {
  const s = String(v ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s === "BAC") return "MB";
  if (s === "NAM") return "MN";
  const mb = s.includes("MB"), mn = s.includes("MN"); // mã khu vực có chứa MB / MN (THUNGAN-MN, PTDV_MN…) — như app Đặt LK
  return mb && !mn ? "MB" : mn && !mb ? "MN" : null;
};
const tach = (s) => [...new Set(String(s ?? "").split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))];

console.log("Đọc app Bảo hành…");
const caseMien = new Map(q(SC, "sua-chua-bao-hanh-db",
  "SELECT upper(case_id) c, max(mien) m FROM phieu_sua_chua_bh WHERE case_id IS NOT NULL AND mien IS NOT NULL GROUP BY upper(case_id)").map((r) => [r.c, r.m]));
const bh = new Map(q(SC, "sua-chua-bao-hanh-db",
  "SELECT g.id, g.mien, (SELECT group_concat(DISTINCT p.case_id) FROM phieu_sua_chua_bh p WHERE p.phieu_gui_id = g.id) sc FROM phieu_gui_bh g").map((r) => [r.id, { mien: chuan(r.mien), pxk: null, sc: tach(r.sc) }]));
for (const r of q(SC, "sua-chua-bao-hanh-db", `SELECT t.id, COALESCE(t.mien, (SELECT p.mien FROM phieu_sua_chua_bh_ct u JOIN phieu_sua_chua_bh p ON p.id = u.parent_id
    WHERE u.phieu_tra_id = t.id AND p.mien IS NOT NULL LIMIT 1)) mien, t.ma_misa,
    (SELECT group_concat(DISTINCT p.case_id) FROM phieu_sua_chua_bh_ct u JOIN phieu_sua_chua_bh p ON p.id = u.parent_id WHERE u.phieu_tra_id = t.id) sc FROM phieu_tra_bh t`)) {
  bh.set(r.id, { mien: chuan(r.mien), pxk: /\bPXK\w+/i.exec(r.ma_misa ?? "")?.[0]?.toUpperCase() ?? null, sc: tach(r.sc) });
}

console.log("Đọc app Đặt LK…");
const MIEN_PX = (a) => `COALESCE(${a}.mien_xuat, CASE WHEN instr(COALESCE(${a}.khu_vuc_chon, ${a}.khu_vuc_ma), 'MB') > 0 THEN 'bac' WHEN instr(COALESCE(${a}.khu_vuc_chon, ${a}.khu_vuc_ma), 'MN') > 0 THEN 'nam' END)`;
const lk = new Map(q(LK, "dat-mua-linh-kien-db", `SELECT p.id, ${MIEN_PX("p")} m, p.ma_misa FROM phieu_xuat_kho p`).map((r) => [r.id, { mien: chuan(r.m), pxk: r.ma_misa || null, sc: [] }]));
for (const r of q(LK, "dat-mua-linh-kien-db", `SELECT d.ma_thung_tra id, d.ma_xuat_kho pxk, d.ma_yeu_cau_su_co sc, COALESCE(d.khu_vuc_chon, d.khu_vuc_ma) kv,
    (SELECT ${MIEN_PX("px")} FROM phieu_xuat_kho px WHERE px.id = d.ma_xuat_kho) mp FROM dat_don_hang d WHERE d.loai_don = 'tra_hang' AND d.ma_thung_tra IS NOT NULL GROUP BY d.ma_thung_tra`)) {
  const sc = tach(r.sc);
  const mien = chuan(r.mp) ?? sc.map((x) => chuan(caseMien.get(x))).find(Boolean) ?? chuan(r.kv);
  lk.set(r.id, { mien, pxk: r.pxk || null, sc });
}

console.log(`Đọc khovan (${remote ? "THẬT" : "local"})…`);
const nguoi = new Map(q(KV, "warehouse_db", "SELECT lower(email) e, mien FROM users WHERE mien IS NOT NULL", remote).map((r) => [r.e, r.mien]));
if (mapFile) {
  for (const dong of readFileSync(mapFile, "utf8").split(/\r?\n/)) {
    const [e, m] = dong.split(/[,\t;]/).map((x) => (x ?? "").trim());
    if (e?.includes("@") && chuan(m)) nguoi.set(e.toLowerCase(), chuan(m));
  }
}
const ds = q(KV, "warehouse_db", `SELECT s.id, s.order_code, s.source_type, s.mien, s.export_slip_code, s.sender_info, es.code he,
    lower(json_extract(s.raw_payload, '$.nguoi_tao')) nguoi_tao, lower(u.email) nhan
    FROM shipments s LEFT JOIN external_systems es ON es.id = s.external_system_id LEFT JOIN users u ON u.id = s.goods_received_by`, remote);

const sql = [];
const dem = { mien: 0, pxk: 0, sc: 0, khong_ro: 0 };
const sq = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
for (const s of ds) {
  let src = null;
  if (s.he === "suachua") src = bh.get(s.order_code);
  else if (s.he === "linh_kien_app") {
    src = lk.get(s.order_code);
    if (!src) { try { const si = JSON.parse(s.sender_info || "{}"); src = { mien: chuan(si.mien_xuat), pxk: null, sc: [] }; } catch { /* bỏ qua */ } }
  } else if (s.source_type === "appsheet") src = { mien: nguoi.get(s.nguoi_tao) ?? null, pxk: null, sc: [] };
  else if (s.source_type === "giao_nhan") src = { mien: nguoi.get(s.nhan) ?? null, pxk: null, sc: [] };
  if (!src) { if (!s.mien) dem.khong_ro++; continue; }
  const set = [];
  if (!s.mien && src.mien) { set.push(`mien = ${sq(src.mien)}`); dem.mien++; }
  if (!s.mien && !src.mien) dem.khong_ro++;
  if (!s.export_slip_code && src.pxk) { set.push(`export_slip_code = ${sq(src.pxk)}`); dem.pxk++; }
  let co = [];
  try { co = JSON.parse(s.sender_info || "{}").ma_su_co ?? []; } catch { /* sender_info không phải JSON */ }
  if (src.sc.length && !co.length) {
    const j = sq(JSON.stringify(src.sc));
    set.push(`sender_info = CASE WHEN json_valid(sender_info) THEN json_set(sender_info, '$.ma_su_co', json(${j})) ELSE json_object('ma_su_co', json(${j})) END`);
    dem.sc++;
  }
  if (set.length) sql.push(`UPDATE shipments SET ${set.join(", ")} WHERE id = ${sq(s.id)};`);
}
console.log(`Tổng ${ds.length} đơn — điền khu vực ${dem.mien}, PXK ${dem.pxk}, mã sự cố ${dem.sc}; còn chưa rõ khu vực ${dem.khong_ro}. ${sql.length} lệnh.`);
if (thu || !sql.length) process.exit(0);
const dir = mkdtempSync(path.join(tmpdir(), "khovan-bu-kv-"));
const file = path.join(dir, "bu.sql");
writeFileSync(file, sql.join("\n") + "\n");
wr(KV, ["d1", "execute", "warehouse_db", remote ? "--remote" : "--local", "--file", file], { stdio: "inherit" });
rmSync(dir, { recursive: true, force: true });
console.log("Xong.");
