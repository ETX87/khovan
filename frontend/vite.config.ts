import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Đọc file VERSION ở gốc repo (nguồn version dùng chung cho cả hệ thống — xem
// CLAUDE.md mục 1 và scripts/release.mjs) để nhúng vào bundle lúc build.
const appVersion = readFileSync(path.resolve(__dirname, "../VERSION"), "utf8").trim();

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
});
