# Hệ thống Quản lý hàng về Kho / Điều vận

Hệ thống độc lập chạy trên Cloudflare (1 Worker duy nhất + D1 + KV — vừa serve giao diện web vừa xử lý API, cùng 1 domain), mô phỏng đúng luồng làm việc của nhân viên kho:

1. **Nhận hàng tại bến xe / từ shipper** (`/shipments/receive`): quét QR hoặc nhập mã đơn, hệ thống tự tra cứu ngược sang các hệ thống ngoài đã khai báo (vd App sửa chữa bảo hành) để lấy sẵn thông tin, sau đó nhân viên bổ sung đối tác, hãng, loại hàng, tình trạng, mã PO/EO... rồi lưu — trạng thái "Đã nhận kho" được ghi nhận ngay.
2. **Cấp phát mã hàng hóa / thông tin giao vận cho các phòng ban liên quan** qua **Pull API** (phòng ban tự tra cứu) và **Push Webhook** (hệ thống tự đẩy khi có sự kiện). Phòng ban và hệ thống liên quan khai báo mở trong Settings, không giới hạn số lượng.
3. **Tiếp nhận đơn hàng cần gửi đi từ hệ thống ngoài** (App bảo hành, App bán hàng...) qua API — kèm chi tiết hàng hóa bên trong (items) — phản hồi ngay ngày giờ nhận thông tin / trạng thái thùng hàng.
4. **Tạo ticket bàn giao** cho các phòng ban (Kế toán, Admin bảo hành, KTV sửa chữa, Giao hàng...) với phương thức giao (xe/Ship/KTV trực tiếp/Khác), giờ dự kiến giao, và theo dõi trạng thái phản hồi từ phía nhận (xác nhận / từ chối / đã giao) — phòng ban tự phản hồi qua API hoặc nhân viên ghi nhận thủ công.
5. **Upload ảnh thùng hàng lên Google Drive** (dùng 1 tài khoản Google cá nhân admin uỷ quyền một lần).

Giao diện hoàn thiện cho cả desktop và mobile (menu dạng drawer trên màn hình hẹp), và có thể **cài như app trên điện thoại** (PWA — xem mục "Cài đặt trên mobile" bên dưới) vì nhân viên kho chủ yếu thao tác bằng điện thoại khi nhận hàng.

## Kiến trúc

```
backend/   Cloudflare Worker (Hono) + D1 (SQLite) + KV — API, VÀ serve luôn giao diện web
frontend/  React + Vite SPA — build ra rồi được release script copy vào backend/public/
```

Chỉ **1 Worker duy nhất** được deploy, tại **1 domain duy nhất**
(`khovan.dichvu3t.workers.dev`) — không dùng Cloudflare Pages. Request tới
`/api/*` và `/health` luôn chạy vào code Worker (Hono); mọi request khác được
Cloudflare tự phục vụ file tĩnh đã build, hoặc trả về `index.html` nếu không
khớp file nào (để React Router xử lý route phía client) — cấu hình ở
`[assets]` trong [backend/wrangler.toml](backend/wrangler.toml).

- **Auth đăng nhập web**: Google OAuth 2.0 (Authorization Code), session lưu ở cookie JWT httpOnly.
- **Auth cho hệ thống ngoài / phòng ban**: API key riêng từng bên (`X-Api-Key` header), quản lý trong Settings.
- **Google Drive**: OAuth "offline access" 1 lần với tài khoản cá nhân admin, refresh token mã hoá AES-GCM lưu trong D1, backend tự làm mới access token khi upload.

**Deploy lần đầu / hướng dẫn đầy đủ:** xem [DEPLOY.md](DEPLOY.md).

## Quy trình release (bắt buộc — xem thêm [CLAUDE.md](CLAUDE.md))

Toàn bộ quy tắc làm việc lâu dài cho dự án nằm ở [CLAUDE.md](CLAUDE.md). Riêng
quy trình deploy, **luôn dùng script ở gốc repo**, không gọi `wrangler deploy`
tay:

```bash
npm run release
```

Script (`scripts/release.mjs`) sẽ:
1. **Chặn nếu git chưa sạch** — phải `git commit` hết thay đổi trước.
2. Tăng version dùng chung cho cả hệ thống trong file `VERSION` thêm `+0.001`
   (vd `1.000` → `1.001`), tự tạo 1 commit riêng cho việc này.
3. Build frontend (API URL tương đối, cùng domain) → copy vào `backend/public/`
   → deploy Worker (kèm `APP_VERSION` + `FRONTEND_URL` mới qua `--var`).
4. Gắn git tag `vX.XXX`.

Không tự ý sửa `VERSION` bằng tay hay deploy bằng lệnh `wrangler` trực tiếp —
làm vậy sẽ phá vỡ quy tắc "mỗi deploy tăng version 1 lần".

---

## Khai báo hệ thống ngoài & phòng ban (Settings)

### Hệ thống ngoài (nguồn gửi đơn vào) — mục 3
Vào **Settings → Hệ thống liên quan → Thêm hệ thống mới**, đặt mã + tên (VD: `WARRANTY_APP` / "App Bảo hành"). Hệ thống sinh **API key** — lưu lại, dùng để hệ thống ngoài gọi API tiếp nhận đơn:

```bash
curl -X POST https://khovan.dichvu3t.workers.dev/api/v1/inbound/orders \
  -H "X-Api-Key: <api_key_he_thong>" \
  -H "Content-Type: application/json" \
  -d '{
    "order_code": "DH00123",
    "export_slip_code": "PXK-2026-0456",
    "sender_name": "App Bảo hành - Kho HN",
    "receiver_name": "Nguyễn Văn A",
    "receiver_address": "123 Lê Lợi, Q1, TPHCM",
    "receiver_phone": "0909123456",
    "carrier_name": "GHTK",
    "slip_created_at": "2026-09-05T02:00:00Z",
    "items": [
      { "item_name": "Bàn phím cơ", "quantity": 2, "unit": "cái" },
      { "item_name": "Chuột không dây", "quantity": 1, "unit": "cái", "note": "Kèm pin AA" }
    ]
  }'
```

Phản hồi ngay:
```json
{
  "success": true,
  "shipment_id": "...",
  "order_code": "DH00123",
  "info_received_at": "2026-09-05T04:38:51.922Z",
  "info_received_by": "Hệ thống Kho/Điều vận",
  "box_status": "pending"
}
```

Tra cứu trạng thái sau đó: `GET /api/v1/inbound/orders/DH00123/status` (cùng API key).

### Tra cứu ngược khi nhận hàng tại bến xe (luồng 1)
Nếu hệ thống ngoài (vd App sửa chữa bảo hành) cũng cho phép **tra cứu** đơn theo mã (không chỉ nhận đẩy vào), khai báo thêm trong cùng màn hình **Hệ thống liên quan**:
- **URL tra cứu**: URL có `{code}` làm chỗ thay thế mã đơn, vd `https://warranty-app.example.com/api/orders/{code}`.
- **Header xác thực** + **giá trị**: tuỳ hệ thống họ yêu cầu header gì (vd `X-Api-Key`, `Authorization`).

Khi nhân viên kho quét/nhập mã đơn ở màn **Nhận hàng (bến xe)**, hệ thống tự gọi song song tới mọi hệ thống đã cấu hình, cố nhận diện các trường phổ biến (người gửi/nhận, địa chỉ, SĐT, mã vận đơn, ghi chú — cả tên tiếng Anh lẫn tiếng Việt, camelCase lẫn snake_case) và cho phép **"Điền tự động"** vào form chỉ với 1 cú bấm.

### Phòng ban / bộ phận liên quan — mục 2 & 4
Vào **Settings → Phòng ban / Bộ phận → Thêm phòng ban mới**. Có thể khai báo:
- **API key** (tự sinh) để phòng ban tự **Pull**: `GET /api/v1/department/shipments?since=...&status=...`, hoặc riêng các ticket bàn giao gửi cho mình: `GET /api/v1/department/tickets?status=pending` (header `X-Api-Key`).
- **Webhook URL** (tuỳ chọn) để hệ thống tự **Push** mỗi khi có sự kiện `received` (kho nhận hàng) hoặc `ticket_created` (có ticket bàn giao mới gửi riêng cho phòng ban này). Payload ký HMAC-SHA256 bằng `webhook_secret` (cấp cùng lúc với API key), gửi kèm header `X-Signature`.
- Phòng ban **phản hồi ticket** (xác nhận/từ chối/đã giao — đúng yêu cầu "theo dõi trạng thái phản hồi") bằng cách tự gọi:

```bash
curl -X POST https://khovan.dichvu3t.workers.dev/api/v1/department/tickets/<ticket_id>/respond \
  -H "X-Api-Key: <api_key_phong_ban>" -H "Content-Type: application/json" \
  -d '{"response_status": "acknowledged", "response_note": "Đã nhận, sẽ cử KTV đến lấy", "responded_by": "Chị Lan"}'
```

Nếu phòng ban không có hệ thống để tự gọi API, nhân viên điều vận có thể ghi nhận phản hồi thay ngay trên trang chi tiết đơn hàng.

Webhook có cơ chế retry tự động (backoff, tối đa 6 lần) qua Cron trigger chạy mỗi 5 phút, không cần can thiệp thủ công.

---

## Cài đặt trên mobile (PWA)

Giao diện có thể "cài" thành app trên điện thoại để nhân viên kho tạo shortcut ngoài màn hình chính, mở nhanh như app thật (không cần mở trình duyệt gõ URL):

- **Android/Chrome**: khi truy cập web đủ điều kiện (đã deploy HTTPS), nút **"Cài đặt ứng dụng"** xuất hiện ở góc trên bên phải (cả trang đăng nhập lẫn sau khi đăng nhập) — bấm để tạo shortcut.
- **iPhone/Safari**: iOS không hỗ trợ tự động gợi ý cài — bấm nút **"Cài đặt ứng dụng"** sẽ hiện hướng dẫn dùng nút **Chia sẻ → Thêm vào Màn hình chính**.

Cấu hình PWA nằm ở [frontend/public/manifest.json](frontend/public/manifest.json), icon tại `frontend/public/icons/`, và service worker tối giản tại [frontend/public/sw.js](frontend/public/sw.js) (chỉ cache app shell tĩnh, không cache dữ liệu API — mọi request `/api/...` luôn đi thẳng ra mạng).

---

## Phát triển local

```bash
# Terminal 1 — backend
cd backend
npm install
npm run db:migrate:local
npx wrangler dev

# Terminal 2 — frontend
cd frontend
npm install
cp .env.example .env   # VITE_API_URL=http://localhost:8787
npm run dev
```

Lưu ý: đăng nhập Google ở local cần thêm `http://localhost:8787/api/auth/google/callback` vào Authorized redirect URIs, và set `.dev.vars` (không commit) trong `backend/` với `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY` để `wrangler dev` chạy được.

Khi dev local, backend và frontend vẫn chạy 2 process/2 port riêng (như trên) để tận dụng hot-reload của Vite — kiến trúc "gộp 1 Worker" ở mục Kiến trúc chỉ áp dụng cho bản **deploy production** (`npm run release` tự build frontend rồi copy vào `backend/public/` trước khi deploy). `backend/public/` chỉ chứa `.gitkeep` trong repo (thư mục rỗng) nên `wrangler dev` vẫn khởi động bình thường — bạn sẽ thấy `/` trả 404 khi chạy `wrangler dev` trực tiếp mà chưa build, đó là bình thường, cứ dùng `http://localhost:5173` (Vite) để xem giao diện lúc dev.

---

## Mở rộng về sau

- Thêm vai trò mới: insert vào bảng `roles` với `permissions` JSON tương ứng (`shipments:read`, `shipments:receive`, `shipments:handover`, `shipments:photo`, hoặc `["*"]` cho toàn quyền).
- Thêm trường dữ liệu cho đơn hàng: sửa `orderSchema` trong [backend/src/routes/inbound.ts](backend/src/routes/inbound.ts) (luồng 2) hoặc `manualReceiveSchema` trong [backend/src/routes/shipments.ts](backend/src/routes/shipments.ts) (luồng 1), và cột tương ứng trong [schema.sql](backend/src/db/schema.sql).
- Thêm giá trị cho danh sách "Đối tác"/"Hãng": vào Settings, không cần sửa code (bảng `partners`/`brands`). Danh sách "Loại hàng" và "Tình trạng" đang cố định theo đúng 4 nhãn ban đầu — muốn đổi thì sửa trực tiếp `GOODS_TYPES`/`CONDITIONS` trong [frontend/src/pages/Shipments/Receive.tsx](frontend/src/pages/Shipments/Receive.tsx) và enum tương ứng ở backend.
- Chuẩn hoá tra cứu ngược tốt hơn: bí danh trường hiện đang đoán theo tên phổ biến trong [backend/src/lib/lookup.ts](backend/src/lib/lookup.ts) — nếu 1 hệ thống cụ thể trả JSON quá khác biệt, thêm hẳn 1 nhánh mapping riêng theo `system_code` trong file đó.
