# Hướng dẫn Deploy — khovan.dichvu3t.workers.dev

Hướng dẫn đầy đủ, làm theo thứ tự từ trên xuống cho lần deploy đầu tiên. Các
lần deploy sau chỉ cần mục **"Deploy các lần sau"** ở cuối.

Kết quả sau khi hoàn tất: toàn bộ hệ thống (giao diện web + API) chạy tại
**`https://khovan.dichvu3t.workers.dev`** — một domain duy nhất, không cần
Cloudflare Pages.

---

## 0. Điều kiện cần trước khi bắt đầu

- [ ] Đã cài Node.js + npm trên máy sẽ chạy lệnh deploy.
- [ ] Đã `git clone`/copy repo này về máy, đứng ở thư mục gốc repo khi chạy lệnh.
- [ ] Có quyền truy cập tài khoản Cloudflare sở hữu subdomain `dichvu3t.workers.dev`.
- [ ] Có quyền tạo project trên [Google Cloud Console](https://console.cloud.google.com/) (để tạo OAuth Client — bắt buộc cho tính năng đăng nhập).

Cài dependency cho cả 2 phần trước:

```bash
npm install --prefix backend
npm install --prefix frontend
```

---

## 1. Đăng nhập Cloudflare CLI

```bash
cd backend
npx wrangler login
```

Trình duyệt sẽ mở ra để bạn xác nhận đăng nhập. Kiểm tra lại đã đúng tài khoản (vẫn đứng trong `backend/`):

```bash
npx wrangler whoami
```

Phải thấy đúng tài khoản Cloudflare sở hữu `dichvu3t.workers.dev`. Các bước 2–5
bên dưới vẫn thực hiện trong thư mục `backend/` này — đừng `cd` ra ngoài giữa
chừng.

> Nếu wrangler báo subdomain `dichvu3t` chưa tồn tại khi deploy ở bước 5, vào
> [Cloudflare Dashboard → Workers & Pages → tên miền workers.dev](https://dash.cloudflare.com/?to=/:account/workers/onboarding)
> để đăng ký subdomain đó cho tài khoản trước.

---

## 2. Tạo Google OAuth Client (bắt buộc — chưa có sẽ không đăng nhập được)

1. Vào [Google Cloud Console](https://console.cloud.google.com/) → góc trên bên trái, tạo project mới (vd đặt tên "Kho Van He Thong") hoặc chọn project có sẵn.
2. Vào **APIs & Services → Library**, tìm và bật **Google Drive API** (cần cho tính năng upload ảnh).
3. Vào **APIs & Services → OAuth consent screen**:
   - **User Type**: chọn **External** (nếu dùng Gmail cá nhân/công ty không phải Google Workspace) hoặc **Internal** (nếu có Google Workspace và muốn giới hạn trong nội bộ công ty — khuyến khích nếu có, an toàn hơn).
   - Điền **App name** (vd "Kho & Điều vận"), **User support email**, **Developer contact email**.
   - Ở bước **Scopes**, bấm **Add or remove scopes**, thêm:
     - `.../auth/userinfo.email`
     - `.../auth/userinfo.profile`
     - `openid`
     - `https://www.googleapis.com/auth/drive.file`
   - Nếu chọn **External** và app ở trạng thái **Testing**: vào mục **Test users**, thêm email của tất cả nhân viên sẽ đăng nhập hệ thống (Google chỉ cho các email trong danh sách này đăng nhập khi app chưa publish). Muốn bỏ giới hạn này thì bấm **Publish App** (Google có thể yêu cầu xác minh nếu dùng scope nhạy cảm như Drive — với nội bộ ít người dùng, giữ ở Testing + thêm Test users là đủ và nhanh hơn).
4. Vào **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - **Application type**: Web application.
   - **Name**: vd "Kho Van Production".
   - **Authorized redirect URIs** — thêm **chính xác cả 2 dòng** sau (đúng domain `khovan.dichvu3t.workers.dev`, không phải domain khác):
     ```
     https://khovan.dichvu3t.workers.dev/api/auth/google/callback
     https://khovan.dichvu3t.workers.dev/api/settings/drive/callback
     ```
   - (Tuỳ chọn, để dev local sau này) thêm thêm 2 dòng nữa:
     ```
     http://localhost:8787/api/auth/google/callback
     http://localhost:8787/api/settings/drive/callback
     ```
5. Bấm **Create** → Google hiện popup **Client ID** và **Client secret**. Copy và lưu tạm cả 2 giá trị này (sẽ dùng ở bước 4).

---

## 3. Tạo tài nguyên Cloudflare (D1 + KV)

Vẫn đang trong thư mục `backend/` (nối tiếp bước 1):

```bash
npx wrangler d1 create warehouse_db
```

Lệnh trên in ra 1 khối `[[d1_databases]]` kèm `database_id` — **copy đúng
`database_id`** đó.

```bash
npx wrangler kv namespace create TOKEN_CACHE
```

Lệnh trên in ra 1 dòng kèm `id` — **copy đúng `id`** đó.

Mở [backend/wrangler.toml](backend/wrangler.toml), sửa 2 chỗ:

```toml
[[d1_databases]]
binding = "DB"
database_name = "warehouse_db"
database_id = "PASTE_DATABASE_ID_VAO_DAY"

[[kv_namespaces]]
binding = "TOKEN_CACHE"
id = "PASTE_KV_ID_VAO_DAY"
```

Và sửa `GOOGLE_CLIENT_ID` trong `[vars]` thành Client ID lấy ở bước 2:

```toml
[vars]
...
GOOGLE_CLIENT_ID = "PASTE_GOOGLE_CLIENT_ID_VAO_DAY"
```

(Không sửa `FRONTEND_URL`/`APP_VERSION` — `scripts/release.mjs` tự truyền giá trị đúng cho production mỗi lần deploy, giá trị trong file chỉ dùng khi chạy dev local.)

---

## 4. Set secrets (Client Secret, JWT, mã hoá)

Các giá trị nhạy cảm — **không ghi vào wrangler.toml/commit vào git** — set trực tiếp lên Cloudflare bằng lệnh (vẫn đứng trong `backend/`):

```bash
npx wrangler secret put GOOGLE_CLIENT_SECRET
# dán Client secret lấy ở bước 2 khi được hỏi, Enter

npx wrangler secret put JWT_SECRET
# dán 1 chuỗi ngẫu nhiên dài — có thể tự tạo bằng:
#   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

npx wrangler secret put TOKEN_ENCRYPTION_KEY
# dán 1 chuỗi base64 32 byte — tạo bằng đúng lệnh trên (chạy riêng, đừng dùng
# trùng giá trị với JWT_SECRET)
```

Mỗi lệnh sẽ hỏi nhập giá trị qua terminal (không hiện lại trên màn hình) rồi Enter.

---

## 5. Áp schema D1 lên production

Vẫn trong `backend/`:

```bash
npx wrangler d1 execute warehouse_db --remote --file=./src/db/schema.sql
```

Lệnh này tạo toàn bộ bảng + seed sẵn 5 vai trò mặc định (`admin`, `kho`, `dieu_van`, `viewer`, `pending`) trên D1 thật.

---

## 6. Deploy lần đầu

Quay về **thư mục gốc repo** (không phải trong `backend/`):

```bash
cd ..
git status               # đảm bảo không còn gì chưa commit
git add -A && git commit -m "chore: config production trước lần deploy đầu"
npm run release
```

`npm run release` sẽ tự: build frontend → copy vào `backend/public/` → deploy Worker `khovan` lên `dichvu3t.workers.dev` → tăng version lên `1.001` → gắn git tag.

Sau khi chạy xong, kiểm tra ngay:

```bash
curl https://khovan.dichvu3t.workers.dev/health
# kỳ vọng: {"ok":true,"version":"1.001"}
```

Mở `https://khovan.dichvu3t.workers.dev` trên trình duyệt — phải thấy màn hình đăng nhập Google.

---

## 7. Cấp quyền admin đầu tiên

1. Mở `https://khovan.dichvu3t.workers.dev`, bấm **Đăng nhập với Google**, đăng nhập bằng email sẽ làm admin. Đăng nhập xong sẽ thấy màn "Đang chờ duyệt" (bình thường — tài khoản vừa được tạo với vai trò `pending`).
2. Từ máy có quyền Cloudflare, chạy (thay đúng email vừa đăng nhập):

```bash
cd backend
npx wrangler d1 execute warehouse_db --remote --command \
  "UPDATE users SET role_id = 'role_admin', status = 'active' WHERE email = 'email-cua-ban@gmail.com';"
```

3. Quay lại trình duyệt, tải lại trang (F5) — giờ đã vào được với quyền admin, thấy menu **Cài đặt**.

Từ giờ, admin tự vào **Cài đặt → Người dùng** để duyệt/gán vai trò cho các tài khoản đăng nhập sau, không cần chạy lệnh D1 thủ công nữa.

---

## 8. Kết nối Google Drive (để upload ảnh hoạt động)

1. Đăng nhập bằng tài khoản admin, vào **Cài đặt → Google Drive → Kết nối tài khoản Google**.
2. Đăng nhập bằng tài khoản Google cá nhân **sẽ dùng để lưu ảnh thùng hàng** (có thể khác tài khoản admin đăng nhập hệ thống), đồng ý cấp quyền Drive.
3. Hệ thống tự tạo thư mục gốc "Kho hang - Anh thung hang" trong Drive của tài khoản đó.

Nếu bấm kết nối lại mà báo lỗi "không nhận được refresh token": vào https://myaccount.google.com/permissions, thu hồi quyền ứng dụng, rồi kết nối lại (Google chỉ trả refresh token ở lần cấp quyền đầu tiên với mỗi tài khoản).

---

## 9. Khai báo hệ thống ngoài & phòng ban

Xem chi tiết ở [README.md — mục "Khai báo hệ thống ngoài & phòng ban"](README.md#khai-báo-hệ-thống-ngoài--phòng-ban-settings). Tóm tắt việc cần làm ngay sau khi có hệ thống thật:

- **Settings → Hệ thống liên quan**: tạo cho mỗi hệ thống ngoài (App bảo hành...) sẽ gửi đơn vào — nhận về 1 API key để họ gọi `POST https://khovan.dichvu3t.workers.dev/api/v1/inbound/orders`.
- **Settings → Phòng ban / Bộ phận**: tạo cho mỗi phòng ban (Kế toán, KTV...) sẽ nhận ticket bàn giao — nhận về 1 API key + có thể khai báo Webhook URL nếu họ muốn được đẩy tự động.
- **Settings → Đối tác** / **Settings → Hãng**: thêm các giá trị hiển thị trong dropdown ở màn "Nhận hàng (bến xe)".

---

## Kiểm tra toàn diện sau khi deploy (checklist)

- [ ] `curl https://khovan.dichvu3t.workers.dev/health` trả `{"ok":true,"version":"..."}`
- [ ] Mở domain trên trình duyệt, đăng nhập Google thành công, vào được Tổng quan
- [ ] Tạo thử 1 đơn ở "Nhận hàng (bến xe)" — lưu được, thấy trong Đơn hàng
- [ ] Tải 1 ảnh lên 1 đơn bất kỳ — kiểm tra ảnh xuất hiện trong Google Drive
- [ ] Trên điện thoại, mở domain, thấy nút "Cài đặt ứng dụng" hoạt động (tạo được shortcut)
- [ ] Gọi thử `POST /api/v1/inbound/orders` bằng API key 1 hệ thống ngoài đã tạo — nhận phản hồi đúng
- [ ] `git log --oneline` thấy commit "chore: bump version to v1.001" và `git tag` thấy `v1.001`

---

## Deploy các lần sau

Từ thư mục gốc repo, sau khi đã `git commit` hết thay đổi:

```bash
git add -A && git commit -m "mô tả thay đổi"
npm run release
```

Chỉ vậy — script tự lo phần còn lại (build, copy assets, tăng version, deploy, gắn tag). Xem [CLAUDE.md](CLAUDE.md) mục 1 để biết đầy đủ quy tắc.

---

## Rollback khi deploy lỗi / cần quay lại bản cũ

Xem lịch sử các lần deploy trên Cloudflare (giữ 10 bản gần nhất):

```bash
cd backend
npx wrangler deployments list
```

Quay lại 1 bản cụ thể (dùng `version-id` lấy từ lệnh trên) — Cloudflare phục vụ ngay bản cũ, không cần build/deploy lại:

```bash
npx wrangler rollback <version-id> -m "Lý do rollback"
```

Lưu ý: `wrangler rollback` chỉ đổi bản Worker đang chạy trên Cloudflare, **không** tự sửa lại code/VERSION trong git — sau khi rollback, nhớ quay lại đúng commit tương ứng trong git (`git log`, tìm commit ứng với version đã rollback về) để lần release tiếp theo không bị đè nhầm code mới lên bản đang chạy.

---

## Xử lý sự cố thường gặp

**"The subdomain \"dichvu3t\" is not available"** khi deploy lần đầu
→ Subdomain chưa được đăng ký cho tài khoản đang đăng nhập. Kiểm tra lại `npx wrangler whoami` đúng tài khoản chưa; nếu đúng, vào Cloudflare Dashboard → Workers & Pages để đăng ký subdomain `dichvu3t` trước.

**Đăng nhập Google báo lỗi `redirect_uri_mismatch`**
→ Redirect URI ở Google Cloud Console (bước 2) không khớp chính xác domain đang chạy. Phải là `https://khovan.dichvu3t.workers.dev/api/auth/google/callback` — kiểm tra không thừa/thiếu dấu `/`, đúng `https`.

**Đăng nhập Google báo lỗi "app chưa xác minh" / không thấy email trong danh sách được phép**
→ App đang ở chế độ Testing (OAuth consent screen) mà email đó chưa có trong **Test users** — quay lại bước 2, thêm email vào Test users.

**`npm run release` báo "Còn thay đổi chưa commit"**
→ Đúng theo thiết kế (quy tắc 1 trong CLAUDE.md). Chạy `git status` xem còn gì, `git add -A && git commit -m "..."` rồi chạy lại `npm run release`.

**Gọi `/api/...` bị 404 sau khi deploy**
→ Kiểm tra lại `[assets] run_worker_first` trong `backend/wrangler.toml` có liệt kê đúng tiền tố path đang gọi không (mặc định đã có `/api/*` và `/health`) — nếu thêm 1 nhóm route public mới ở tiền tố khác (không phải `/api/...`), phải bổ sung vào danh sách này rồi deploy lại, nếu không request sẽ bị nuốt vào SPA fallback (trả về `index.html` thay vì chạy API).

**Upload ảnh báo lỗi "Google Drive chưa được kết nối"**
→ Chưa làm bước 8, hoặc token đã bị thu hồi — vào Cài đặt → Google Drive, kết nối lại.
