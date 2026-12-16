export const API_URL = import.meta.env.VITE_API_URL ?? "";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
  roleId: string;
  roleName: string;
  permissions: string[];
  mien: "MB" | "MN" | null;
};

export type GoodsType = "may" | "linh_kien" | "lan_lon" | "khong_xac_dinh";
export type ItemCondition = "cu" | "moi" | "xac" | "khong_xac_dinh";
export type DeliveryMethod = "xe" | "ship" | "ktv_truc_tiep" | "khac";
export type TicketResponseStatus = "pending" | "acknowledged" | "rejected" | "delivered";

export type Shipment = {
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
  slip_created_at: string | null;
  info_received_at: string;
  goods_received_at: string | null;
  box_status: "pending" | "received" | "damaged" | "handed_over" | "cancelled";
  created_at: string;
  updated_at: string;
};

export type ShipmentItem = {
  id: string;
  item_name: string;
  quantity: number;
  unit: string | null;
  note: string | null;
};

export type HandoverTicket = {
  id: string;
  department_id: string;
  department_name: string;
  delivery_method: DeliveryMethod;
  tracking_code: string | null;
  dispatched_at: string | null;
  expected_delivery_at: string | null;
  response_status: TicketResponseStatus;
  response_note: string | null;
  responded_at: string | null;
  responded_by: string | null;
  created_at: string;
};

export type Partner = { id: string; name: string; active: number; created_at: string };
export type Brand = { id: string; name: string; active: number; created_at: string };
export type Sender = {
  id: string;
  name: string;
  source: "ktv_sync" | "manual";
  external_ref: string | null;
  /** 15/12/2026: mã khu vực KTV đồng bộ từ app Đặt LK — để hiện sẵn GS khu vực (phương án "GS khu vực xác nhận") */
  khu_vuc?: string | null;
  active: number;
  created_at: string;
};

export type ShipmentEvent = {
  id: string;
  event_type: string;
  actor_user_id: string | null;
  actor_label: string | null;
  data: string | null;
  created_at: string;
};

export type Attachment = {
  id: string;
  drive_file_id: string | null;
  drive_view_url: string | null;
  file_name: string | null;
  created_at: string;
};

export type Department = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  webhook_url: string | null;
  subscribed_events: string;
  api_key: string | null;
  active: number;
  created_at: string;
};

export type ExternalSystem = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  api_key: string;
  lookup_url: string | null;
  lookup_auth_header: string | null;
  lookup_api_key_set: number;
  action_api_key_set: number;
  active: number;
  created_at: string;
};

export type LookupResult = {
  system_id: string;
  system_code: string;
  system_name: string;
  ok: boolean;
  normalized?: Record<string, string>;
  raw?: unknown;
  error?: string;
};

export type MonthlyReport = {
  month: string;
  total_orders: number;
  status_counts: Record<string, number>;
  avg_processing_hours: number | null;
  by_partner: { partner_id: string; partner_name: string; count: number }[];
  by_department: { department_id: string; department_name: string; ticket_count: number; avg_response_hours: number | null }[];
  by_sender: { sender_name: string; count: number }[];
  by_goods_type: { goods_type: string; count: number }[];
};

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
  status: "pending" | "active" | "disabled";
  role_id: string;
  role_name: string;
  role_label: string;
  created_at: string;
};

class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

// 16/12/2026 — giải trình quá SLA: backend trả 409 { ma_loi: "CAN_GIAI_TRINH", viec } khi thao tác trên việc quá SLA chưa giải trình.
// components/GiaiTrinh.tsx (GiaiTrinhToanCuc, gắn trong AppShell) đăng ký bộ xử lý: mở tấm giải trình, giải trình xong → request tự gửi lại 1 lần.
let xuLyGiaiTrinh: ((viec: unknown) => Promise<boolean>) | null = null;
export const datXuLyGiaiTrinh = (f: typeof xuLyGiaiTrinh) => { xuLyGiaiTrinh = f; };

export async function request<T>(path: string, options: RequestInit = {}, daThuLai = false): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
  });

  if (!res.ok) {
    let message = `Lỗi ${res.status}`;
    let data: Record<string, unknown> | undefined;
    try {
      data = await res.json();
      message = (data?.error as string) ?? message;
    } catch {
      // ignore
    }
    if (res.status === 409 && data?.ma_loi === "CAN_GIAI_TRINH" && xuLyGiaiTrinh && !daThuLai) {
      if (await xuLyGiaiTrinh(data.viec)) return request<T>(path, options, true);
    }
    throw new ApiError(message, res.status, data);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  auth: {
    me: () => request<{ user: SessionUser | null }>("/api/auth/me"),
    loginUrl: () => `${API_URL}/api/auth/google/login`,
    logout: () => request<{ success: boolean }>("/api/auth/logout", { method: "POST" }),
  },
  shipments: {
    list: (params: { status?: string; q?: string; mien?: string; limit?: string } = {}) => {
      // URLSearchParams(obj) stringify nguyên "undefined" cho key co gia tri undefined
      // (vd { status: undefined }) -> gui nham "status=undefined" len server, khien
      // WHERE box_status = 'undefined' khong khop dong nao ca (bug that, tai hien qua
      // wrangler tail 2026-09-08) - phai loc bo truoc khi dua vao URLSearchParams.
      const entries = Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined);
      const qs = new URLSearchParams(entries).toString();
      return request<{ shipments: Shipment[] }>(`/api/shipments${qs ? `?${qs}` : ""}`);
    },
    get: (id: string) =>
      request<{
        shipment: Shipment;
        events: ShipmentEvent[];
        attachments: Attachment[];
        items: ShipmentItem[];
        tickets: HandoverTicket[];
      }>(`/api/shipments/${id}`),
    byCode: (code: string) => request<{ shipment: Shipment | null }>(`/api/shipments/by-code/${encodeURIComponent(code)}`),
    lastBySender: (senderName: string) =>
      request<{ last: { partner_id: string | null; brand_id: string | null; goods_type: GoodsType | null } | null }>(
        `/api/shipments/last-by-sender?sender_name=${encodeURIComponent(senderName)}`
      ),
    // Luồng 1: nhân viên kho nhập liệu khi nhận hàng tại bến xe / từ shipper.
    createManual: (data: {
      order_code: string;
      sender_name?: string;
      partner_id?: string;
      brand_id?: string;
      goods_type?: GoodsType;
      item_condition?: ItemCondition;
      tracking_code?: string;
      po_eo_code?: string;
      request_code?: string;
      inquiry_code?: string;
      shipping_cost?: number;
      note?: string;
      external_system_id?: string;
      sender_info?: Record<string, unknown>;
    }) => request<{ success: boolean; shipment: Shipment }>("/api/shipments", { method: "POST", body: JSON.stringify(data) }),
    receive: (id: string, note?: string) =>
      request(`/api/shipments/${id}/receive`, { method: "POST", body: JSON.stringify({ note }) }),
    // Hành động Kho cho đơn "chờ xử lý" không đi qua "Nhận hàng" (trả bảo hành TR-,
    // xuất kho thường PXK-) — nguyên tắc "Kho chỉ thao tác qua app kho vận".
    externalAction: (
      id: string,
      data: {
        action: "dong_goi" | "gui" | "dang_gui_ktv" | "hang_tru_kho" | "kho_da_ket_thuc" | "ket_thuc_khong_gui";
        tracking_code?: string;
        photos?: string[];
        note?: string;
      }
    ) => request(`/api/shipments/${id}/external-action`, { method: "POST", body: JSON.stringify(data) }),
    // Luồng 3: tạo ticket bàn giao cho 1 phòng ban liên quan.
    createTicket: (
      id: string,
      data: { departmentId: string; deliveryMethod: DeliveryMethod; trackingCode?: string; dispatchedAt?: string; expectedDeliveryAt?: string }
    ) => request<{ success: boolean; ticket: HandoverTicket }>(`/api/shipments/${id}/tickets`, { method: "POST", body: JSON.stringify(data) }),
    respondTicket: (id: string, ticketId: string, data: { responseStatus: TicketResponseStatus; responseNote?: string }) =>
      request(`/api/shipments/${id}/tickets/${ticketId}/respond`, { method: "POST", body: JSON.stringify(data) }),
    uploadPhoto: (id: string, file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<{ success: boolean; attachment: { driveViewUrl: string } }>(
        `/api/shipments/${id}/photos`,
        { method: "POST", body: form }
      );
    },
  },
  departments: {
    list: () => request<{ departments: Department[] }>("/api/departments"),
    // Danh sách rút gọn (id/name, đang hoạt động) — mọi user đã đăng nhập gọi được,
    // dùng cho dropdown chọn phòng ban khi tạo ticket bàn giao (Shipments/Detail.tsx).
    // Khác GET "/" (admin-only, có api_key) — xem ghi chú trong backend/routes/departments.ts.
    options: () => request<{ departments: { id: string; name: string }[] }>("/api/departments/options"),
    create: (data: { code: string; name: string; description?: string; webhookUrl?: string; subscribedEvents: string[] }) =>
      request<{ department: Department & { apiKey: string; webhookSecret: string } }>("/api/departments", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id: string, data: Partial<{ name: string; description: string; webhookUrl: string; subscribedEvents: string[]; active: boolean }>) =>
      request(`/api/departments/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    rotateKey: (id: string) => request<{ apiKey: string }>(`/api/departments/${id}/rotate-key`, { method: "POST" }),
    remove: (id: string) => request(`/api/departments/${id}`, { method: "DELETE" }),
  },
  externalSystems: {
    list: () => request<{ externalSystems: ExternalSystem[] }>("/api/external-systems"),
    create: (data: { code: string; name: string; description?: string; lookupUrl?: string; lookupAuthHeader?: string; lookupApiKey?: string; actionApiKey?: string }) =>
      request<{ externalSystem: ExternalSystem & { apiKey: string } }>("/api/external-systems", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (
      id: string,
      data: Partial<{ name: string; description: string; active: boolean; lookupUrl: string; lookupAuthHeader: string; lookupApiKey: string; actionApiKey: string }>
    ) => request(`/api/external-systems/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    rotateKey: (id: string) => request<{ apiKey: string }>(`/api/external-systems/${id}/rotate-key`, { method: "POST" }),
    remove: (id: string) => request(`/api/external-systems/${id}`, { method: "DELETE" }),
  },
  lookup: {
    order: (code: string) => request<{ results: LookupResult[] }>(`/api/lookup/order/${encodeURIComponent(code)}`),
  },
  partners: {
    list: () => request<{ partners: Partner[] }>("/api/partners"),
    create: (name: string) => request<{ partner: Partner }>("/api/partners", { method: "POST", body: JSON.stringify({ name }) }),
    update: (id: string, data: Partial<{ name: string; active: boolean }>) =>
      request(`/api/partners/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: string) => request(`/api/partners/${id}`, { method: "DELETE" }),
  },
  brands: {
    list: () => request<{ brands: Brand[] }>("/api/brands"),
    create: (name: string) => request<{ brand: Brand }>("/api/brands", { method: "POST", body: JSON.stringify({ name }) }),
    update: (id: string, data: Partial<{ name: string; active: boolean }>) =>
      request(`/api/brands/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: string) => request(`/api/brands/${id}`, { method: "DELETE" }),
  },
  senders: {
    list: () => request<{ senders: Sender[] }>("/api/senders"),
    create: (name: string) => request<{ sender: Sender }>("/api/senders", { method: "POST", body: JSON.stringify({ name }) }),
    update: (id: string, data: Partial<{ name: string; active: boolean }>) =>
      request(`/api/senders/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: string) => request(`/api/senders/${id}`, { method: "DELETE" }),
  },
  users: {
    list: () => request<{ users: AdminUser[] }>("/api/users"),
    roles: () => request<{ roles: { id: string; name: string; label: string }[] }>("/api/users/roles"),
    update: (id: string, data: Partial<{ roleId: string; status: string }>) =>
      request(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  },
  reports: {
    months: () => request<{ months: string[] }>("/api/reports/months"),
    get: (month: string) => request<MonthlyReport>(`/api/reports/${month}`),
  },
  drive: {
    status: () =>
      request<{ connected: boolean; account_email: string | null; root_folder_id: string | null }>(
        "/api/settings/drive/status"
      ),
    connect: () => request<{ url: string }>("/api/settings/drive/connect"),
    disconnect: () => request("/api/settings/drive/disconnect", { method: "POST" }),
  },
};

export { ApiError };
