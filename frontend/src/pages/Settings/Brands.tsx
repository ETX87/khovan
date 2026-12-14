import { api } from "../../api/client";
import { DanhMuc } from "./DanhMuc";

/** Nhãn hàng / hãng (14/12/2026: khung 3T — danh mục dùng chung DanhMuc). */
export default function BrandsSettings() {
  return (
    <DanhMuc id="cd-nhan-hang" tieuDe="Nhãn hàng" danhTu="nhãn hàng" qk="cd-nhan-hang"
      moTa="Hãng thiết bị / hàng hoá — hiện trong ô chọn khi nhân viên kho nhận hàng."
      tai={() => api.brands.list().then((r) => r.brands)} tao={(t) => api.brands.create(t)}
      capNhat={(id, bat) => api.brands.update(id, { active: bat })} xoa={(id) => api.brands.remove(id)} />
  );
}
