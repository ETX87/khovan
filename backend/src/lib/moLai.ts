// 14/12/2026 (E6): phiếu Gửi đi đã kết thúc rồi bị hệ gốc MỞ LẠI (về "pending": thùng về nháp rồi gửi lại, phiếu trả bị Kế toán trả về rồi duyệt lại)
// vẫn còn sự kiện bước cũ (ktv_da_nhan, kho_da_ket_thuc…) → trước đây gửi lại là bị xếp "Đã kết thúc" ngay, và bước mới cùng tên không ghi được.
// Quy ước: chỉ tính sự kiện external_action SAU lần đơn về "pending" gần nhất (sự kiện status_changed box_status = pending).
// `sid` = biểu thức SQL trỏ tới shipments.id của dòng đang xét (vd "s.id", "?2").
export const mocMoLai = (sid: string) =>
  `COALESCE((SELECT MAX(m.created_at) FROM shipment_events m WHERE m.shipment_id = ${sid} AND m.event_type = 'status_changed'
     AND json_extract(m.data, '$.box_status') = 'pending'), '')`;
