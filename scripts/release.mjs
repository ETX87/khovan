#!/usr/bin/env node
// Quy trình release chuẩn cho dự án (xem CLAUDE.md mục 1):
//   1. Chặn nếu cây git còn thay đổi chưa commit.
//   2. Tăng version +0.001 (vd 1.000 -> 1.001), ghi vào file VERSION.
//   3. Tự commit riêng "chore: bump version to vX.XXX".
//   4. Deploy backend (truyền APP_VERSION mới qua --var) rồi frontend.
//   5. Gắn git tag vX.XXX.
//
// Lưu ý đã biết: nếu bước deploy (4) thất bại SAU KHI đã commit bump version
// (bước 3), commit đó vẫn tồn tại dù chưa deploy thành công — đây là đánh đổi
// có chủ đích để giữ đúng thứ tự "commit trước khi deploy" mà người dùng yêu
// cầu, không tự ý đảo thứ tự. Nếu deploy lỗi, sửa lỗi rồi chạy lại bình
// thường (script vẫn hoạt động, chỉ là version đã tăng từ lần chạy trước).
//
// Dùng: node scripts/release.mjs [--only=backend|frontend]

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERSION_FILE = path.join(ROOT, "VERSION");

const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? onlyArg.split("=")[1] : "both"; // "backend" | "frontend" | "both"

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
  console.error("Không tìm thấy git repo. Chạy `git init` trước (xem README).");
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

// ---- 4. Deploy ----
try {
  if (only === "backend" || only === "both") {
    run(`npm run deploy --prefix backend -- --var APP_VERSION:${next}`);
  }
  if (only === "frontend" || only === "both") {
    run(`npm run deploy --prefix frontend`);
  }
} catch (err) {
  console.error(
    `\n⚠️  Deploy thất bại sau khi đã commit bump version lên v${next}. ` +
      `Sửa lỗi rồi thử deploy lại thủ công, hoặc chạy lại script này (sẽ bump tiếp lên v${(nextThousandths / 1000 + 0.001).toFixed(3)}).`
  );
  process.exit(1);
}

// ---- 5. Gắn tag ----
run(`git tag v${next}`);

console.log(`\n✅ Đã deploy phiên bản v${next} thành công.`);
