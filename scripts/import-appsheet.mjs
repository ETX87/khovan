#!/usr/bin/env node
// Chuyển phiếu AppSheet "Database hàng về kho" (QLKHO-…) sang khovan (07/12/2026, chốt Q3 "chuyển dữ liệu, ảnh giữ link").
//
// Dùng:  node scripts/import-appsheet.mjs <đường-dẫn-CSV-hoặc-URL-export-csv> [--remote]
//   - Đọc CSV (tải từ Google Sheet: File › Tải xuống › CSV, hoặc link export?format=csv) — KHÔNG lưu CSV vào repo (có email cá nhân).
//   - Sinh file SQL tạm (thư mục tạm của máy) rồi chạy `wrangler d1 execute warehouse_db --local|--remote --file`.
//   - Chạy lại được nhiều lần: INSERT OR IGNORE theo appsheet_id (phiếu đã có không bị ghi đè — lần cuối chạy vào ngày dừng AppSheet);
//     riêng trạng thái xác nhận: AppSheet đã xác nhận / từ chối mà khovan còn "pending" thì cập nhật theo AppSheet.
//   - Sheet công khai: .../pub?gid=0&single=true&output=csv (tab "Data").
//   - 14/12/2026: khu vực MB / MN theo người tạo phiếu: --map <file "email,MB|MN"> (file ngoài repo — có email), không có trong file
//     thì lấy miền tài khoản khovan cùng email. Dùng: node scripts/import-appsheet.mjs <CSV|URL> --remote --map <file>
//   - Ảnh không chép: lưu đường dẫn ảnh AppSheet cũ (anh_appsheet). Phiếu chuyển sang không đẩy sang hệ gốc, chỉ để tra cứu / báo cáo.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const nguon = process.argv[2];
const remote = process.argv.includes("--remote");
const mapIdx = process.argv.indexOf("--map");
const mienNguoi = new Map();
if (mapIdx > 0) for (const dong of readFileSync(process.argv[mapIdx + 1], "utf8").split(/\r?\n/)) {
  const [e, m] = dong.split(/[,\t;]/).map((x) => (x ?? "").trim());
  if (e?.includes("@") && /^(MB|MN)$/i.test(m ?? "")) mienNguoi.set(e.toLowerCase(), m.toUpperCase());
}
if (!nguon) { console.error("Thiếu đường dẫn / URL CSV"); process.exit(1); }

const text = nguon.startsWith("http") ? await (await fetch(nguon)).text() : readFileSync(nguon, "utf8");

// CSV RFC4180 (ngoặc kép, xuống dòng trong ô).
function parseCsv(s) {
  const rows = []; let row = []; let cell = ""; let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const [head, ...data] = parseCsv(text.replace(/^﻿/, ""));
const col = (name) => { const i = head.indexOf(name); if (i < 0) throw new Error(`CSV thiếu cột "${name}"`); return i; };
const C = Object.fromEntries([
  "ID", "Loại đối tượng", "Người gửi hàng", "Phân loại hàng hóa", "Tình trạng", "Nhãn hàng", "Số lượng thùng hàng", "Mã PO tương ứng",
  "Phương án xử lý", "Đánh giá kiểm soát đầu vào", "Mã truy vấn (nếu có)", "Ghi chú", "Theo dõi xác", "Trạng thái Admin BH", "Trạng thái kế toán",
  "Trạng thái SCVP", "Đơn vị vận chuyển", "Mã vận chuyển", "Quét mã (tùy chọn)", "Chi phí (nếu có)", "Người tạo", "Ngày tạo", "Người xác nhận",
  "Ngày xác nhận", "Mã liên kết xác nhận", "Ghi chú xác nhận",
].map((n) => [n, col(n)]));
const anhCot = head.map((h, i) => (/^Hình ảnh \d+$/.test(h) ? i : -1)).filter((i) => i >= 0);

const sq = (v) => (v === null || v === undefined || v === "" ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
// "30/01/2026 14:16:20" (giờ VN) → ISO UTC
function iso(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(s || "").trim());
  if (!m) return null;
  const [, d, mo, y, h = "0", mi = "0", se = "0"] = m;
  return new Date(Date.UTC(+y, +mo - 1, +d, +h - 7, +mi, +se)).toISOString();
}
const MAP_DT = { "KTV": "ktv", "Đối tác": "doi_tac", "Khách lẻ": "khach_le" };
const MAP_HANG = { "Linh kiện": "linh_kien", "Máy": "may" };
const MAP_TT = { "Cũ": "cu", "Mới": "moi", "Xác": "xac" };
const MAP_PA = { "Giao Admin BH": "admin_bh", "Giao KTV SCVP": "scvp", "Giao kế toán nhập kho": "ke_toan_nhap_kho", "Tiêu hủy": "tieu_huy" };
const DEPT = { admin_bh: ["dept_admin_bh", "Trạng thái Admin BH"], ke_toan_nhap_kho: ["dept_ke_toan", "Trạng thái kế toán"], scvp: ["dept_scvp", "Trạng thái SCVP"] };
const MAP_XN = { "Đã xác nhận": "acknowledged", "Đã từ chối": "rejected", "Đang chờ": "pending" };
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

const out = [];
const nhan = new Set();
let n = 0;
for (const r of data) {
  const id = (r[C["ID"]] || "").trim();
  if (!id) continue;
  const g = (k) => (r[C[k]] ?? "").trim();
  const tao = iso(g("Ngày tạo")) ?? new Date().toISOString();
  const pa = MAP_PA[g("Phương án xử lý")] ?? null;
  const nhanHang = g("Nhãn hàng");
  if (nhanHang && !nhan.has(nhanHang)) {
    nhan.add(nhanHang);
    out.push(`INSERT INTO brands (id, name) SELECT ${sq("br_as_" + slug(nhanHang))}, ${sq(nhanHang)} WHERE NOT EXISTS (SELECT 1 FROM brands WHERE lower(name) = lower(${sq(nhanHang)}));`);
  }
  const nguoiGui = g("Người gửi hàng");
  const maKtv = /^\(([^)]+)\)/.exec(nguoiGui)?.[1] ?? null;
  const anh = anhCot.map((i) => (r[i] || "").trim()).filter(Boolean);
  const chiPhi = Number(String(g("Chi phí (nếu có)")).replace(/[^\d.]/g, ""));
  const po = g("Mã PO tương ứng");
  const raw = { nguoi_tao: g("Người tạo"), nguoi_xac_nhan: g("Người xác nhận"), trang_thai_admin_bh: g("Trạng thái Admin BH"), trang_thai_ke_toan: g("Trạng thái kế toán"), trang_thai_scvp: g("Trạng thái SCVP") };
  const sid = "as_" + id;
  out.push(`INSERT OR IGNORE INTO shipments (id, order_code, source_type, appsheet_id, loai_doi_tuong, sender_name, sender_ma, goods_type, item_condition, brand_id,
    so_thung, po_eo_code, request_code, inquiry_code, phuong_an, note, theo_doi_xac, carrier_name, tracking_code, shipping_cost, ly_do_tieu_huy, anh_appsheet,
    raw_payload, info_received_at, goods_received_at, box_status, luu_tru, created_at, updated_at, mien) VALUES (
    ${sq(sid)}, ${sq(id)}, 'appsheet', ${sq(id)}, ${sq(MAP_DT[g("Loại đối tượng")] ?? null)}, ${sq(nguoiGui)}, ${sq(maKtv)}, ${sq(MAP_HANG[g("Phân loại hàng hóa")] ?? null)},
    ${sq(MAP_TT[g("Tình trạng")] ?? null)}, (SELECT id FROM brands WHERE lower(name) = lower(${sq(nhanHang)}) LIMIT 1),
    ${Number(g("Số lượng thùng hàng")) || "NULL"}, ${sq(po && po.toLowerCase() !== "ko" ? po : null)}, ${sq(g("Đánh giá kiểm soát đầu vào"))}, ${sq(g("Mã truy vấn (nếu có)"))},
    ${sq(pa)}, ${sq(g("Ghi chú"))}, ${g("Theo dõi xác") === "TRUE" ? 1 : 0}, ${sq(g("Đơn vị vận chuyển"))}, ${sq(g("Mã vận chuyển") || g("Quét mã (tùy chọn)"))},
    ${chiPhi > 0 ? chiPhi : "NULL"}, ${pa === "tieu_huy" ? sq(g("Ghi chú") || "Chuyển từ AppSheet") : "NULL"}, ${sq(anh.length ? JSON.stringify(anh) : null)},
    ${sq(JSON.stringify(raw))}, ${sq(tao)}, ${sq(tao)}, 'received', 0, ${sq(tao)}, ${sq(tao)},
    COALESCE(${sq(mienNguoi.get(g("Người tạo").toLowerCase()) ?? null)}, (SELECT mien FROM users WHERE lower(email) = lower(${sq(g("Người tạo"))}))));`);
  // phiếu đã chuyển trước đó mà còn trống khu vực → điền theo người tạo
  out.push(`UPDATE shipments SET mien = COALESCE(${sq(mienNguoi.get(g("Người tạo").toLowerCase()) ?? null)}, (SELECT mien FROM users WHERE lower(email) = lower(${sq(g("Người tạo"))})))
    WHERE id = ${sq(sid)} AND mien IS NULL;`);
  if (pa && DEPT[pa]) {
    const [dept, cotTT] = DEPT[pa];
    const tt = MAP_XN[g(cotTT)] ?? "pending";
    const daXn = tt !== "pending";
    out.push(`INSERT OR IGNORE INTO handover_tickets (id, shipment_id, department_id, delivery_method, response_status, response_note, responded_at, responded_by, ma_xac_nhan, created_at, updated_at)
      VALUES (${sq("ast_" + id)}, ${sq(sid)}, ${sq(dept)}, 'khac', ${sq(tt)}, ${sq(daXn ? g("Ghi chú xác nhận") : null)}, ${sq(daXn ? iso(g("Ngày xác nhận")) : null)},
      ${sq(daXn ? g("Người xác nhận") : null)}, ${sq(daXn ? g("Mã liên kết xác nhận") : null)}, ${sq(tao)}, ${sq(tao)});`);
    // Chạy lại: phiếu đã chuyển trước đó mà AppSheet nay đã xác nhận / từ chối → cập nhật, chỉ khi bên khovan vẫn "pending" (không đè thao tác trên khovan).
    if (daXn) out.push(`UPDATE handover_tickets SET response_status = ${sq(tt)}, response_note = ${sq(g("Ghi chú xác nhận"))}, responded_at = ${sq(iso(g("Ngày xác nhận")))},
      responded_by = ${sq(g("Người xác nhận"))}, ma_xac_nhan = ${sq(g("Mã liên kết xác nhận"))}, updated_at = ${sq(new Date().toISOString())}
      WHERE id = ${sq("ast_" + id)} AND response_status = 'pending';`);
  }
  n++;
}

const dir = mkdtempSync(path.join(tmpdir(), "khovan-appsheet-"));
const file = path.join(dir, "import.sql");
writeFileSync(file, out.join("\n") + "\n");
console.log(`Đã sinh ${n} phiếu (${out.length} lệnh) → ${file}`);
execSync(`npx wrangler d1 execute warehouse_db ${remote ? "--remote" : "--local"} --file "${file}"`, { stdio: "inherit", cwd: path.join(ROOT, "backend") });
console.log(`Xong (${remote ? "D1 THẬT" : "D1 local"}). File SQL tạm: ${file} — xoá khi không cần (có email cá nhân).`);
