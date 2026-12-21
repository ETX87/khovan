// Ô số lượng (số thùng, SL thực nhận): giữ CHUỖI khi gõ để xoá trắng / sửa giữa chừng được,
// chỉ kiểm hợp lệ lúc lưu. Trả số nguyên ≥ 1, hoặc null nếu trống / sai.
export function soNguyenDuong(s: string): number | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
}
