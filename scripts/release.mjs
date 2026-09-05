#!/usr/bin/env node
// Quy trình release chuẩn cho dự án (xem CLAUDE.md mục 1).
//
// Kiến trúc: 1 Worker duy nhất (backend/) vừa serve giao diện web vừa xử lý
// API, cùng 1 domain (khovan.dichvu3t.workers.dev). Không còn deploy
// Cloudflare Pages riêng — frontend được build rồi copy thẳng vào
// backend/public/ trước khi deploy Worker.
//
// Các bước:
//   1. Chặn nếu cây git còn thay đổi chưa commit.
//   2. Tăng version +0.001 (vd 1.000 -> 1.001), ghi vào file VERSION.
//   3. Tự commit riêng "chore: bump version to vX.XXX".
//   4. Build frontend (mode production, API URL tương đối) -> copy vào
//      backend/public/ -> `wrangler deploy` (kèm APP_VERSION + FRONTEND_URL
//      qua --var).
//   5. Gắn git tag vX.XXX.
//
// Lưu ý đã biết: nếu bước deploy (4) thất bại SAU KHI đã commit bump version
// (bước 3), commit đó vẫn tồn tại dù chưa deploy thành công — đây là đánh đổi
// có chủ đích để giữ đúng thứ tự "commit trước khi deploy" mà người dùng yêu
// cầu, không tự ý đảo thứ tự. Nếu deploy lỗi, sửa lỗi rồi chạy lại bình
// thường (script vẫn hoạt động, chỉ là version đã tăng từ lần chạy trước).
//
// Dùng: node scripts/release.mjs
//   (hoặc `npm run release` từ gốc repo)

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERSION_FILE = path.join(ROOT, "VERSION");
const FRONTEND_DIST = path.join(ROOT, "frontend", "dist");
const BACKEND_PUBLIC = path.join(ROOT, "backend", "public");

// Domain thật sau khi deploy — dùng cho CORS/redirect OAuth. Nếu sau này đổi
// sang custom domain, sửa đúng 1 chỗ này (không cần sửa wrangler.toml).
const PRODUCTION_URL = "https://khovan.dichvu3t.workers.dev";

function run(cmd, opts = {}) {
  console.log(`\n$ ${cmd}`);
  return execSync(cmd, { stdio: "inherit", cwd: ROOT, ...opts });
}

function runCapture(cmd) {
  return execSync(cmd, { cwd: ROOT }).toString().trim();
}

// ---- 1. Chặn nếu git chưa sạch ----
let gitStatus;
try {
  gitStatus = runCapture("git status --porcelain");
} catch {
  console.error("Không tìm thấy git repo. Chạy `git init` trước (xem DEPLOY.md).");
  process.exit(1);
}
if (gitStatus) {
  console.error(
    "\n❌ Còn thay đổi chưa commit — theo quy tắc dự án, PHẢI commit trước khi deploy.\n" +
      "Xem lại `git status`, commit xong rồi chạy lại lệnh release này.\n"
  );
  process.exit(1);
}

// ---- 2. Tăng version +0.001 ----
const current = readFileSync(VERSION_FILE, "utf8").trim();
const currentThousandths = Math.round(parseFloat(current) * 1000);
const nextThousandths = currentThousandths + 1;
const next = (nextThousandths / 1000).toFixed(3);
writeFileSync(VERSION_FILE, next + "\n");
console.log(`\nPhiên bản: ${current} -> ${next}`);

// ---- 3. Commit riêng cho version bump ----
run(`git add VERSION`);
run(`git commit -m "chore: bump version to v${next}"`);

// ---- 4. Build frontend, copy vào backend/public, rồi deploy Worker ----
try {
  run(`npm run build --prefix frontend`);

  if (existsSync(BACKEND_PUBLIC)) rmSync(BACKEND_PUBLIC, { recursive: true, force: true });
  mkdirSync(BACKEND_PUBLIC, { recursive: true });
  cpSync(FRONTEND_DIST, BACKEND_PUBLIC, { recursive: true });
  // .gitkeep bị .gitignore loại trừ khỏi wildcard backend/public/* (xem gốc
  // .gitignore) để thư mục rỗng vẫn có mặt trong git — rmSync ở trên xoá luôn
  // file này nên phải ghi lại, nếu không cây git sẽ "bẩn" sau mỗi lần deploy.
  writeFileSync(path.join(BACKEND_PUBLIC, ".gitkeep"), "");
  console.log(`\nĐã copy frontend build vào ${path.relative(ROOT, BACKEND_PUBLIC)}/`);

  run(
    `npm run deploy --prefix backend -- --var APP_VERSION:${next} --var FRONTEND_URL:${PRODUCTION_URL}`
  );
} catch (err) {
  console.error(
    `\n⚠️  Deploy thất bại sau khi đã commit bump version lên v${next}. ` +
      `Sửa lỗi rồi thử deploy lại thủ công, hoặc chạy lại script này (sẽ bump tiếp lên v${(nextThousandths / 1000 + 0.001).toFixed(3)}).`
  );
  process.exit(1);
}

// ---- 5. Gắn tag ----
run(`git tag v${next}`);

console.log(`\n✅ Đã deploy phiên bản v${next} thành công tại ${PRODUCTION_URL}`);
