// Tiền tố mã đơn ("BH-000001" -> "BH") — dùng để nhận diện luồng nguồn khi Kho thao
// tác trong khovan cần gọi API ngược đúng hệ gốc (xem lib/receiveCallback.ts,
// routes/shipments.ts). BH/TR đều thuộc gui-bao-hanh-linh-kien (2 luồng khác nhau
// trong cùng Worker "suachua"); PXK thuộc linh-kien-app.
export function orderPrefixOf(orderCode: string): string | null {
  const prefix = orderCode.split("-")[0]?.toUpperCase();
  return prefix || null;
}
