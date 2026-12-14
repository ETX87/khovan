import { Hono } from "hono";
import { z } from "zod";
import { nanoid } from "nanoid";
import type { AppEnv } from "../types";
import { requireAuth, requirePermission } from "../lib/auth-middleware";
import { randomApiKey } from "../lib/crypto";
import { pingHeGoc, type HeGoc } from "../lib/heGoc";
import { ketQuaRaSoatGanNhat, raSoatDem } from "../lib/raSoatDem";

// Settings > Hệ thống ngoài (mục 3 - nhận đơn vào; và tra cứu ngược khi nhận hàng
// tại bến xe), khai báo mở rộng.
const externalSystems = new Hono<AppEnv>();

externalSystems.use("*", requireAuth);

externalSystems.get("/", requirePermission("*"), async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, code, name, description, api_key, lookup_url, lookup_auth_header,
            (lookup_api_key IS NOT NULL AND lookup_api_key != '') as lookup_api_key_set,
            (action_api_key IS NOT NULL AND action_api_key != '') as action_api_key_set,
            substr(lookup_api_key, -4) AS lookup_api_key_cuoi, substr(action_api_key, -4) AS action_api_key_cuoi,
            last_inbound_ok_at, last_outbound_ok_at, last_outbound_err, last_outbound_err_at,
            active, created_at
     FROM external_systems ORDER BY created_at DESC`
  ).all<{ api_key: string } & Record<string, unknown>>();
  // 07/12/2026: không trả khoá đầy đủ ra giao diện nữa — chỉ 4 ký tự cuối để đối chiếu với kho khoá etx87-khoa.
  return c.json({ externalSystems: results.map(({ api_key, ...r }) => ({ ...r, api_key_cuoi: api_key ? api_key.slice(-4) : null })) });
});

const createSchema = z.object({
  code: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  lookupUrl: z.string().url().optional().or(z.literal("")),
  lookupAuthHeader: z.string().optional(),
  lookupApiKey: z.string().optional(),
  actionApiKey: z.string().optional(),
});

externalSystems.post("/", requirePermission("*"), async (c) => {
  const body = createSchema.parse(await c.req.json());
  const user = c.get("user");
  const id = nanoid();
  const now = new Date().toISOString();
  const apiKey = randomApiKey("ext");

  await c.env.DB.prepare(
    `INSERT INTO external_systems (id, code, name, description, api_key, lookup_url, lookup_auth_header, lookup_api_key, action_api_key, active, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  )
    .bind(
      id,
      body.code,
      body.name,
      body.description ?? null,
      apiKey,
      body.lookupUrl || null,
      body.lookupAuthHeader || null,
      body.lookupApiKey || null,
      body.actionApiKey || null,
      user.id,
      now,
      now
    )
    .run();

  return c.json({ externalSystem: { id, code: body.code, name: body.name, apiKey } });
});

const updateSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  active: z.boolean().optional(),
  lookupUrl: z.string().url().optional().or(z.literal("")),
  lookupAuthHeader: z.string().optional(),
  lookupApiKey: z.string().optional(), // bỏ trống = giữ nguyên key hiện tại
  actionApiKey: z.string().optional(), // bỏ trống = giữ nguyên key hiện tại
  // 07/12/2026: khoá chiều "hệ này gọi vào khovan" do kho khoá etx87-khoa cấp (hệ gốc giữ cùng giá trị) — admin dán vào; bỏ trống = giữ nguyên.
  apiKey: z.string().min(16).optional(),
});

externalSystems.patch("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const body = updateSchema.parse(await c.req.json());

  const sets: string[] = [];
  const values: unknown[] = [];
  if (body.name !== undefined) { sets.push("name = ?"); values.push(body.name); }
  if (body.description !== undefined) { sets.push("description = ?"); values.push(body.description); }
  if (body.active !== undefined) { sets.push("active = ?"); values.push(body.active ? 1 : 0); }
  if (body.lookupUrl !== undefined) { sets.push("lookup_url = ?"); values.push(body.lookupUrl || null); }
  if (body.lookupAuthHeader !== undefined) { sets.push("lookup_auth_header = ?"); values.push(body.lookupAuthHeader || null); }
  if (body.lookupApiKey) { sets.push("lookup_api_key = ?"); values.push(body.lookupApiKey); }
  if (body.actionApiKey) { sets.push("action_api_key = ?"); values.push(body.actionApiKey); }
  if (body.apiKey) { sets.push("api_key = ?"); values.push(body.apiKey.trim()); }
  if (sets.length === 0) return c.json({ error: "Không có gì để cập nhật" }, 400);

  sets.push("updated_at = ?");
  values.push(new Date().toISOString());
  values.push(id);

  await c.env.DB.prepare(`UPDATE external_systems SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...values)
    .run();

  return c.json({ success: true });
});

// POST /:id/kiem-tra (07/12/2026, màn Kết nối hệ thống) — gọi thử chiều khovan → hệ gốc bằng khoá hành động (GET /ping);
// chiều hệ gốc → khovan không tự thử được, hiện "lần cuối gọi vào thành công" (last_inbound_ok_at).
// Rà soát khovan ↔ app Bảo hành (14/12/2026): kết quả lần gần nhất + chạy ngay (admin). Tự chạy mỗi 00:00 giờ VN.
externalSystems.get("/ra-soat", requirePermission("*"), async (c) => c.json({ ket_qua: await ketQuaRaSoatGanNhat(c.env) }));
externalSystems.post("/ra-soat", requirePermission("*"), async (c) => {
  const user = c.get("user");
  return c.json({ ket_qua: await raSoatDem(c.env, `admin: ${user.email}`) });
});

externalSystems.post("/:id/kiem-tra", requirePermission("*"), async (c) => {
  const sys = await c.env.DB.prepare("SELECT code, last_inbound_ok_at FROM external_systems WHERE id = ?").bind(c.req.param("id")).first<{ code: string; last_inbound_ok_at: string | null }>();
  if (!sys) return c.json({ error: "Không tìm thấy" }, 404);
  const he: HeGoc | null = sys.code === "suachua" ? "suachua" : sys.code === "linh_kien_app" ? "linhkien" : null;
  if (!he) return c.json({ error: "Chỉ kiểm tra được 2 hệ suachua / linh_kien_app" }, 400);
  const kq = await pingHeGoc(c.env, he);
  return c.json({
    chieu_ra: kq.ok ? { ok: true } : { ok: false, loi: kq.thongBao, ma_loi: kq.maLoi, status: kq.status },
    chieu_vao_lan_cuoi: sys.last_inbound_ok_at,
  });
});

externalSystems.post("/:id/rotate-key", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  const apiKey = randomApiKey("ext");
  await c.env.DB.prepare("UPDATE external_systems SET api_key = ?, updated_at = ? WHERE id = ?")
    .bind(apiKey, new Date().toISOString(), id)
    .run();
  return c.json({ apiKey });
});

externalSystems.delete("/:id", requirePermission("*"), async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM external_systems WHERE id = ?").bind(id).run();
  return c.json({ success: true });
});

export default externalSystems;
