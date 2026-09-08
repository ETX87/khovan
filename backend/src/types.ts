export type Env = {
  DB: D1Database;
  TOKEN_CACHE: KVNamespace;

  // Service Binding tới Worker "suachua" (repo gui-bao-hanh-linh-kien, cùng tài khoản
  // Cloudflare) — dùng thay fetch() thường khi tra cứu ngược 1 hệ thống cùng account
  // (xem lib/lookup.ts, tránh lỗi 1042).
  GUI_BAO_HANH_SERVICE: Fetcher;
  // Service Binding tới Worker "linhkien" (repo linh-kien-app, cùng tài khoản Cloudflare)
  // — cùng lý do/cách dùng với GUI_BAO_HANH_SERVICE ở trên (xem lib/externalFetch.ts).
  LINH_KIEN_SERVICE: Fetcher;

  FRONTEND_URL: string;
  GOOGLE_CLIENT_ID: string;
  ALLOWED_EMAIL_DOMAINS: string;
  APP_VERSION: string;

  // secrets (wrangler secret put)
  GOOGLE_CLIENT_SECRET: string;
  JWT_SECRET: string;
  TOKEN_ENCRYPTION_KEY: string; // base64, 32 bytes
};

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
  roleId: string;
  roleName: string;
  permissions: string[];
};

export type Variables = {
  user: SessionUser;
};

export type AppEnv = {
  Bindings: Env;
  Variables: Variables;
};

export type RoleRow = {
  id: string;
  name: string;
  label: string;
  permissions: string; // JSON
};

export type UserRow = {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
  role_id: string;
  status: "pending" | "active" | "disabled";
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
};

export type DepartmentRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  webhook_url: string | null;
  webhook_secret: string | null;
  subscribed_events: string;
  api_key: string | null;
  active: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ExternalSystemRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  api_key: string;
  lookup_url: string | null;
  lookup_auth_header: string | null;
  lookup_api_key: string | null;
  // Secret riêng cho chiều "khovan gọi vào để THAY ĐỔI trạng thái" (routes/*, hành động
  // Kho) — tách khỏi lookup_api_key (chỉ quyền đọc) theo nguyên tắc least-privilege.
  action_api_key: string | null;
  active: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type GoodsType = "may" | "linh_kien" | "lan_lon" | "khong_xac_dinh";
export type ItemCondition = "cu" | "moi" | "xac" | "khong_xac_dinh";
export type DeliveryMethod = "xe" | "ship" | "ktv_truc_tiep" | "khac";
export type TicketResponseStatus = "pending" | "acknowledged" | "rejected" | "delivered";

export type ShipmentRow = {
  id: string;
  order_code: string;
  export_slip_code: string | null;
  source_type: "external_system" | "manual_receiving";
  external_system_id: string | null;
  sender_name: string | null;
  sender_info: string | null;
  receiver_name: string | null;
  receiver_address: string | null;
  receiver_phone: string | null;
  partner_id: string | null;
  brand_id: string | null;
  goods_type: GoodsType | null;
  item_condition: ItemCondition | null;
  tracking_code: string | null;
  po_eo_code: string | null;
  request_code: string | null;
  inquiry_code: string | null;
  shipping_cost: number | null;
  note: string | null;
  carrier_name: string | null;
  carrier_info: string | null;
  slip_created_at: string | null;
  info_received_at: string;
  goods_received_at: string | null;
  goods_received_by: string | null;
  box_status: "pending" | "received" | "handed_over" | "damaged" | "cancelled";
  raw_payload: string | null;
  created_at: string;
  updated_at: string;
};

export type PartnerRow = { id: string; name: string; active: number; created_at: string };
export type BrandRow = { id: string; name: string; active: number; created_at: string };

export type SenderRow = {
  id: string;
  name: string;
  source: "ktv_sync" | "manual";
  external_ref: string | null;
  active: number;
  created_at: string;
  updated_at: string;
};

export type ShipmentItemRow = {
  id: string;
  shipment_id: string;
  item_name: string;
  quantity: number;
  unit: string | null;
  note: string | null;
  created_at: string;
};

export type HandoverTicketRow = {
  id: string;
  shipment_id: string;
  department_id: string;
  delivery_method: DeliveryMethod;
  tracking_code: string | null;
  dispatched_at: string | null;
  expected_delivery_at: string | null;
  response_status: TicketResponseStatus;
  response_note: string | null;
  responded_at: string | null;
  responded_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
