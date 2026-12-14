import { api } from "../../api/client";
import { DanhMuc } from "./DanhMuc";

/** Đối tác (14/12/2026: khung 3T — danh mục dùng chung DanhMuc). */
export default function PartnersSettings() {
  return (
    <DanhMuc id="cd-doi-tac" tieuDe="Đối tác" danhTu="đối tác" qk="cd-doi-tac"
      moTa="Đối tác gửi hàng về kho qua bến xe / shipper — hiện trong ô chọn khi nhân viên kho nhận hàng."
      tai={() => api.partners.list().then((r) => r.partners)} tao={(t) => api.partners.create(t)}
      capNhat={(id, bat) => api.partners.update(id, { active: bat })} xoa={(id) => api.partners.remove(id)} />
  );
}
