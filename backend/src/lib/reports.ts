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

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidMonth(month: string): boolean {
  return MONTH_RE.test(month);
}

// Trả về mốc ISO đầu tháng và đầu tháng kế tiếp (nửa khoảng [start, end)) — dùng
// để bound mọi query báo cáo theo đúng 1 tháng, không quét toàn bảng shipments.
export function getMonthRange(month: string): { start: string; end: string } {
  if (!isValidMonth(month)) throw new Error(`Tháng không hợp lệ: ${month}`);
  const [year, mon] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, mon - 1, 1));
  const end = new Date(Date.UTC(year, mon, 1));
  return { start: start.toISOString(), end: end.toISOString() };
}

export async function computeMonthlyReport(db: D1Database, month: string): Promise<MonthlyReport> {
  const { start, end } = getMonthRange(month);

  const [statusRows, avgRow, partnerRows, deptRows, senderRows, goodsRows] = await Promise.all([
    db.prepare(
      `SELECT box_status, COUNT(*) AS cnt FROM shipments
       WHERE info_received_at >= ? AND info_received_at < ?
       GROUP BY box_status`
    ).bind(start, end).all<{ box_status: string; cnt: number }>(),

    db.prepare(
      `SELECT AVG((julianday(updated_at) - julianday(goods_received_at)) * 24) AS avg_hours
       FROM shipments
       WHERE info_received_at >= ? AND info_received_at < ?
         AND box_status = 'handed_over' AND goods_received_at IS NOT NULL`
    ).bind(start, end).first<{ avg_hours: number | null }>(),

    db.prepare(
      `SELECT s.partner_id AS partner_id, COALESCE(p.name, 'Không xác định') AS partner_name, COUNT(*) AS cnt
       FROM shipments s LEFT JOIN partners p ON p.id = s.partner_id
       WHERE s.info_received_at >= ? AND s.info_received_at < ? AND s.partner_id IS NOT NULL
       GROUP BY s.partner_id ORDER BY cnt DESC`
    ).bind(start, end).all<{ partner_id: string; partner_name: string; cnt: number }>(),

    db.prepare(
      `SELECT t.department_id AS department_id, COALESCE(d.name, 'Không xác định') AS department_name,
              COUNT(*) AS ticket_count,
              AVG(CASE WHEN t.responded_at IS NOT NULL THEN (julianday(t.responded_at) - julianday(t.created_at)) * 24 END) AS avg_response_hours
       FROM handover_tickets t
       JOIN shipments s ON s.id = t.shipment_id
       LEFT JOIN departments d ON d.id = t.department_id
       WHERE s.info_received_at >= ? AND s.info_received_at < ?
       GROUP BY t.department_id ORDER BY ticket_count DESC`
    ).bind(start, end).all<{ department_id: string; department_name: string; ticket_count: number; avg_response_hours: number | null }>(),

    db.prepare(
      `SELECT COALESCE(sender_name, 'Không xác định') AS sender_name, COUNT(*) AS cnt
       FROM shipments
       WHERE info_received_at >= ? AND info_received_at < ?
       GROUP BY sender_name ORDER BY cnt DESC`
    ).bind(start, end).all<{ sender_name: string; cnt: number }>(),

    db.prepare(
      `SELECT COALESCE(goods_type, 'khong_xac_dinh') AS goods_type, COUNT(*) AS cnt
       FROM shipments
       WHERE info_received_at >= ? AND info_received_at < ?
       GROUP BY goods_type ORDER BY cnt DESC`
    ).bind(start, end).all<{ goods_type: string; cnt: number }>(),
  ]);

  const status_counts: Record<string, number> = {};
  let total_orders = 0;
  for (const row of statusRows.results) {
    status_counts[row.box_status] = row.cnt;
    total_orders += row.cnt;
  }

  return {
    month,
    total_orders,
    status_counts,
    avg_processing_hours: avgRow?.avg_hours ?? null,
    by_partner: partnerRows.results.map((r) => ({ partner_id: r.partner_id, partner_name: r.partner_name, count: r.cnt })),
    by_department: deptRows.results.map((r) => ({
      department_id: r.department_id,
      department_name: r.department_name,
      ticket_count: r.ticket_count,
      avg_response_hours: r.avg_response_hours,
    })),
    by_sender: senderRows.results.map((r) => ({ sender_name: r.sender_name, count: r.cnt })),
    by_goods_type: goodsRows.results.map((r) => ({ goods_type: r.goods_type, count: r.cnt })),
  };
}
