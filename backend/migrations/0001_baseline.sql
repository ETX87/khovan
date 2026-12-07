-- 0001 baseline (2026-12-07): ban sao schema.sql tai v1.025 - DB production da co du cac bang nay,
-- moi lenh deu IF NOT EXISTS / INSERT OR IGNORE nen chay lai khong doi gi. Tu day moi thay doi schema = 1 file migration moi.
-- Warehouse / Dispatch system schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  permissions TEXT NOT NULL DEFAULT '[]', -- JSON array of permission strings
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  picture TEXT,
  role_id TEXT NOT NULL REFERENCES roles(id),
  status TEXT NOT NULL DEFAULT 'pending', -- pending | active | disabled
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Phòng ban / bộ phận liên quan (mở rộng được trong Settings)
CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  webhook_url TEXT,              -- URL để push khi có sự kiện mới
  webhook_secret TEXT,           -- dùng ký HMAC payload webhook
  subscribed_events TEXT NOT NULL DEFAULT '["received","ticket_created"]', -- JSON array
  api_key TEXT UNIQUE,           -- dùng cho Pull API (department tự gọi để tra cứu)
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Hệ thống ngoài được phép gửi đơn vào (App bảo hành, App bán hàng, ...)
CREATE TABLE IF NOT EXISTS external_systems (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  api_key TEXT UNIQUE NOT NULL,  -- key hệ thống ngoài dùng để gọi inbound API (chiều họ -> ta)

  -- Tra cứu ngược (chiều ta -> họ): khi nhân viên kho nhập/quét mã đơn hàng ở luồng
  -- nhận hàng tại bến xe, hệ thống tự gọi sang đây để lấy thông tin có sẵn (vd App
  -- sửa chữa bảo hành đã có mã đơn do KTV đóng hàng tạo trước đó).
  lookup_url TEXT,                -- URL mẫu, dùng {code} thay cho mã đơn hàng
  lookup_auth_header TEXT,        -- tên header xác thực khi gọi ra ngoài, vd "X-Api-Key"
  lookup_api_key TEXT,            -- giá trị secret hệ thống ngoài yêu cầu (ta là bên gọi, chỉ đọc)

  -- Hành động (chiều ta -> họ, quyền GHI - đổi trạng thái đơn): "Kho chỉ thao tác qua
  -- app kho vận" - dùng chung lookup_auth_header làm tên header, secret riêng ở đây vì
  -- đây là quyền ghi, tách khỏi lookup_api_key (chỉ đọc) theo nguyên tắc least-privilege.
  -- Base URL suy ra từ origin của lookup_url, không lưu riêng.
  action_api_key TEXT,

  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Đối tác (nguồn gửi hàng về kho qua bến xe/shipper) — danh sách mở, quản lý trong Settings
CREATE TABLE IF NOT EXISTS partners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Hãng (thương hiệu thiết bị/hàng hóa) — danh sách mở, quản lý trong Settings
CREATE TABLE IF NOT EXISTS brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Người gửi hàng: gồm KTV đồng bộ từ linh-kien-app (source='ktv_sync', external_ref
-- = mã KTV bên đó) và danh sách tự thêm thủ công (source='manual', external_ref
-- NULL). Không sửa/xoá được entry ktv_sync từ khovan vì thuộc sở hữu hệ thống kia.
CREATE TABLE IF NOT EXISTS senders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual', -- ktv_sync | manual
  external_ref TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- NULL được coi là khác biệt nhau trong UNIQUE index (SQLite) nên các entry manual
-- (external_ref NULL) không bị ràng buộc unique này.
CREATE UNIQUE INDEX IF NOT EXISTS idx_senders_external_ref ON senders(external_ref);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  order_code TEXT NOT NULL,          -- mã đơn hàng
  export_slip_code TEXT,             -- mã phiếu xuất kho

  -- Nguồn gốc bản ghi: 'external_system' = nhận qua API từ hệ thống ngoài (luồng 2);
  -- 'manual_receiving' = nhân viên kho tự nhập khi nhận hàng tại bến xe/shipper (luồng 1)
  source_type TEXT NOT NULL DEFAULT 'external_system',
  external_system_id TEXT REFERENCES external_systems(id),

  sender_name TEXT,                  -- người gửi hàng
  sender_info TEXT,                  -- JSON tự do (địa chỉ, sđt, ghi chú...)
  receiver_name TEXT,                -- người nhận hàng (luồng 2 - hàng gửi đi)
  receiver_address TEXT,
  receiver_phone TEXT,

  -- Các trường riêng của luồng 1 (nhận hàng tại bến xe/shipper)
  partner_id TEXT REFERENCES partners(id),      -- đối tác
  brand_id TEXT REFERENCES brands(id),          -- hãng
  goods_type TEXT,                              -- may | linh_kien | lan_lon | khong_xac_dinh
  item_condition TEXT,                          -- cu | moi | xac | khong_xac_dinh
  tracking_code TEXT,                           -- mã vận đơn
  po_eo_code TEXT,                              -- mã PO/EO
  request_code TEXT,                            -- mã yêu cầu
  inquiry_code TEXT,                            -- mã truy vấn
  shipping_cost REAL,                           -- chi phí vận chuyển
  note TEXT,

  carrier_name TEXT,                 -- đơn vị / thông tin giao vận (luồng 2)
  carrier_info TEXT,                 -- JSON tự do (sđt tài xế...)
  slip_created_at TEXT,              -- ngày giờ tạo phiếu bên hệ thống gửi (luồng 2)

  info_received_at TEXT NOT NULL,    -- ngày giờ hệ thống nhận được thông tin (API hoặc nhập tay)
  goods_received_at TEXT,            -- ngày giờ kho thực nhận hàng
  goods_received_by TEXT REFERENCES users(id),

  box_status TEXT NOT NULL DEFAULT 'pending', -- pending | received | handed_over | damaged | cancelled
  raw_payload TEXT,                  -- JSON gốc từ hệ thống gửi (audit, chỉ luồng 2)
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_shipments_order_code ON shipments(order_code);
-- Chống trùng đơn khi hệ thống ngoài gọi lại /api/v1/inbound/orders (retry do timeout
-- mạng...) với cùng order_code. SQLite coi NULL là khác biệt nhau trong UNIQUE index nên
-- các đơn nhập tay (external_system_id NULL) không bị ảnh hưởng bởi ràng buộc này.
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_ext_order_unique ON shipments(external_system_id, order_code);
CREATE INDEX IF NOT EXISTS idx_shipments_export_slip ON shipments(export_slip_code);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(box_status);
CREATE INDEX IF NOT EXISTS idx_shipments_updated_at ON shipments(updated_at);
-- Dùng cho trang Báo cáo: liệt kê các tháng có dữ liệu và tính báo cáo tháng hiện
-- tại theo khoảng ngày, tránh phải quét toàn bộ bảng shipments.
CREATE INDEX IF NOT EXISTS idx_shipments_info_received_at ON shipments(info_received_at);

-- Chi tiết hàng hóa bên trong 1 đơn (luồng 2 — hệ thống ngoài gửi kèm danh sách item)
CREATE TABLE IF NOT EXISTS shipment_items (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_shipment ON shipment_items(shipment_id);

-- Ticket bàn giao cho phòng ban liên quan (luồng 3). Một đơn có thể có nhiều ticket
-- theo thời gian (vd giao lại sau khi bị từ chối) — mỗi ticket theo dõi phản hồi riêng.
CREATE TABLE IF NOT EXISTS handover_tickets (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  department_id TEXT NOT NULL REFERENCES departments(id),
  delivery_method TEXT NOT NULL,     -- xe | ship | ktv_truc_tiep | khac
  tracking_code TEXT,                -- mã vận đơn giao đi
  dispatched_at TEXT,                -- thời gian gửi hàng
  expected_delivery_at TEXT,         -- thời gian dự kiến giao hàng
  response_status TEXT NOT NULL DEFAULT 'pending', -- pending | acknowledged | rejected | delivered
  response_note TEXT,
  responded_at TEXT,
  responded_by TEXT,                 -- tên người phản hồi phía phòng ban (có thể ngoài hệ thống)
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tickets_shipment ON handover_tickets(shipment_id);
CREATE INDEX IF NOT EXISTS idx_tickets_department ON handover_tickets(department_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON handover_tickets(response_status);

CREATE TABLE IF NOT EXISTS shipment_events (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  event_type TEXT NOT NULL,   -- created | received | ticket_created | ticket_response | note | photo_uploaded | status_changed
  actor_user_id TEXT REFERENCES users(id),
  actor_label TEXT,           -- vd "Hệ thống" nếu event tự động
  data TEXT,                  -- JSON chi tiết
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_shipment ON shipment_events(shipment_id);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  drive_file_id TEXT,
  drive_view_url TEXT,
  file_name TEXT,
  mime_type TEXT,
  size_bytes INTEGER,
  uploaded_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_attachments_shipment ON attachments(shipment_id);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  shipment_id TEXT NOT NULL REFERENCES shipments(id),
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | success | failed
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_webhook_status ON webhook_deliveries(status, next_attempt_at);

-- Báo cáo tháng đã "chốt" (cuốn chiếu) — mỗi tháng đã kết thúc được tính 1 lần
-- và lưu cố định ở đây, tránh việc mỗi lần xem báo cáo phải quét lại toàn bộ
-- lịch sử đơn hàng. Tháng hiện tại (chưa có row) được tính "live" theo khoảng
-- ngày của tháng đó (xem lib/reports.ts).
CREATE TABLE IF NOT EXISTS monthly_reports (
  month TEXT PRIMARY KEY,       -- định dạng 'YYYY-MM'
  data TEXT NOT NULL,           -- JSON kết quả tổng hợp
  computed_at TEXT NOT NULL
);

-- Kết nối Google Drive dùng chung (1 tài khoản cá nhân admin uỷ quyền)
CREATE TABLE IF NOT EXISTS google_drive_auth (
  id TEXT PRIMARY KEY DEFAULT 'default',
  account_email TEXT,
  refresh_token_enc TEXT,   -- refresh token đã mã hoá AES-GCM
  root_folder_id TEXT,      -- thư mục gốc trên Drive để lưu ảnh
  connected_by TEXT REFERENCES users(id),
  connected_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed roles mặc định
INSERT OR IGNORE INTO roles (id, name, label, permissions) VALUES
  ('role_admin', 'admin', 'Quản trị viên', '["*"]'),
  -- shipments:respond = ghi nhận phản hồi của phòng ban (đã nhận/từ chối) cho 1 ticket bàn
  -- giao đã tạo — tách riêng khỏi shipments:handover (tạo ticket) vì Điều vận được tạo
  -- ticket khi họ trực tiếp mang hàng đi giao (xe/shipper) nhưng không phụ trách ghi nhận
  -- phản hồi từ phòng ban, việc đó do Kho xử lý.
  ('role_kho', 'kho', 'Nhân viên Kho', '["shipments:read","shipments:write","shipments:receive","shipments:handover","shipments:respond","shipments:photo","reports:view"]'),
  ('role_dieu_van', 'dieu_van', 'Điều vận', '["shipments:read","shipments:receive","shipments:handover","reports:view"]'),
  ('role_viewer', 'viewer', 'Xem báo cáo', '["shipments:read","reports:view"]'),
  ('role_pending', 'pending', 'Chờ duyệt', '[]');
