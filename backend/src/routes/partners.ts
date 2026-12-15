import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";

// Danh sách Đối tác (nguồn gửi hàng về kho) — khai báo mở trong Settings.
const partners = new Hono<AppEnv>();

partners.use("*", requireAuth);

partners.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, name, active, created_at FROM partners ORDER BY name ASC"
  ).all();
  return c.json({ partners: results });
});

// So tên không dấu / không hoa thường / gộp khoảng trắng — chống tạo trùng "Cty ABC" vs "cty  abc".
const chuanTen = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();

// 15/12/2026 (chủ hệ thống: "Thiếu đối tác => cho phép người tạo bổ sung thêm đối tác thiếu", chốt "Cả hai"): ngoài Admin, nhân viên Kho
// (giao_nhan:nhan) cũng thêm được đối tác mới ngay lúc Nhận hàng / Sửa phiếu. Trùng tên (không dấu) → trả đối tác sẵn có (đang ẩn thì bật lại),
// không tạo bản ghi mới. Sửa / ẩn / xoá vẫn chỉ Admin.
partners.post("/", requirePermission("*", "giao_nhan:nhan"), async (c) => {
  const parsed = z.object({ name: z.string().trim().min(2).max(200) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Tên đối tác tối thiểu 2 ký tự" }, 422);
  const name = parsed.data.name.replace(/\s+/g, " ");
  const { results } = await c.env.DB.prepare("SELECT id, name, active FROM partners").all<{ id: string; name: string; active: number }>();
  const trung = results.find((p) => chuanTen(p.name) === chuanTen(name));
  if (trung) {
    if (!trung.active) await c.env.DB.prepare("UPDATE partners SET active = 1 WHERE id = ?").bind(trung.id).run();
    return c.json({ partner: { id: trung.id, name: trung.name, active: 1 }, da_co: true });
  }
  const id = nanoid();
  await c.env.DB.prepare("INSERT INTO partners (id, name, active, created_at) VALUES (?, ?, 1, ?)")
    .bind(id, name, new Date().toISOString())
    .run();
  return c.json({ partner: { id, name, active: 1 }, da_co: false });
});

partners.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const body = z.object({ name: z.string().min(1).max(200).optional(), active: z.boolean().optional() }).parse(
    await c.req.json()
  );
  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.active !== undefined) { sets.push("active = ?"); values.push(body.active ? 1 : 0); }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);
  values.push(id);
  await c.env.DB.prepare(`UPDATE partners SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  return c.json({ success: true });
});

partners.delete("/:id", requirePermission("*"), async (c) => {
  await c.env.DB.prepare("DELETE FROM partners WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ success: true });
});

export default partners;
