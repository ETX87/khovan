// Tiền tố mã đơn ("BH-000001" -> "BH") — dùng để nhận diện luồng nguồn khi Kho thao
// tác trong khovan cần gọi API ngược đúng hệ gốc (xem lib/receiveCallback.ts,
// routes/shipments.ts). BH/TR đều thuộc gui-bao-hanh-linh-kien (2 luồng khác nhau
// trong cùng Worker "suachua"); PXK thuộc linh-kien-app.
export function orderPrefixOf(orderCode: string): string | null {
  const prefix = orderCode.split("-")[0]?.toUpperCase();
  return prefix || null;
}

// linh-kien-app đổi tiền tố PXK chung thành riêng theo loai_don (2026-09-09): PMH- (mua),
// PCN- (công nợ), PTL- (trả hàng) — trước đó cả 3 loại dùng chung "PXK-". Coi cả 4 tiền tố
// này là "họ PXK" để mọi chỗ nhận diện luồng nguồn (receiveCallback.ts, shipments.ts, và
// frontend Detail.tsx tự đối chiếu logic tương đương) không bị lệch với đơn tạo trước/sau
// thời điểm đổi.
const PXK_PREFIXES = new Set(["PXK", "PMH", "PCN", "PTL"]);
export function isPxkPrefix(prefix: string | null): boolean {
  return !!prefix && PXK_PREFIXES.has(prefix);
}
