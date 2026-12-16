import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { RequireAuth, RequireAdmin } from "./components/RequireAuth";
import AppShell from "./components/AppShell";
import NhanHang from "./pages/GiaoNhan/NhanHang";
import GiaoNhanDanhSach from "./pages/GiaoNhan/DanhSach";
import GiaoNhanChiTiet from "./pages/GiaoNhan/ChiTiet";
import GuiDiDanhSach from "./pages/GuiDi/DanhSach";
import GuiDiChiTiet from "./pages/GuiDi/ChiTiet";
import ThieuHangDanhSach from "./pages/ThieuHang/DanhSach";
import ThieuHangChiTiet from "./pages/ThieuHang/ChiTiet";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Reports from "./pages/Reports";
import ShipmentList from "./pages/Shipments/List";
import ShipmentDetail from "./pages/Shipments/Detail";
import DepartmentsSettings from "./pages/Settings/Departments";
import ExternalSystemsSettings from "./pages/Settings/ExternalSystems";
import PartnersSettings from "./pages/Settings/Partners";
import SendersSettings from "./pages/Settings/Senders";
import BrandsSettings from "./pages/Settings/Brands";
import UsersSettings from "./pages/Settings/Users";
import GiaiTrinhDanhSach from "./pages/GiaiTrinh/DanhSach";
import DriveSettings from "./pages/Settings/DriveConnect";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route path="/" element={<Dashboard />} />
            <Route path="/giao-nhan" element={<GiaoNhanDanhSach />} />
            <Route path="/giao-nhan/nhan-hang" element={<NhanHang />} />
            <Route path="/giao-nhan/:id" element={<GiaoNhanChiTiet />} />
            <Route path="/gui-di" element={<GuiDiDanhSach />} />
            <Route path="/gui-di/:id" element={<GuiDiChiTiet />} />
            <Route path="/thieu-hang" element={<ThieuHangDanhSach />} />
            <Route path="/thieu-hang/:loai/:ma" element={<ThieuHangChiTiet />} />
            <Route path="/shipments" element={<ShipmentList />} />
            {/* 14/12/2026: form "Tiếp nhận thùng hàng" cũ đã thay bằng Giao nhận › Nhận hàng — giữ đường dẫn cũ (bookmark / ?scan=1) chuyển hướng */}
            <Route path="/shipments/receive" element={<Navigate to="/giao-nhan/nhan-hang" replace />} />
            <Route path="/shipments/:id" element={<ShipmentDetail />} />
            <Route path="/giai-trinh" element={<GiaiTrinhDanhSach />} />
            <Route path="/reports" element={<Reports />} />
            <Route
              path="/settings/departments"
              element={
                <RequireAdmin>
                  <DepartmentsSettings />
                </RequireAdmin>
              }
            />
            <Route
              path="/settings/external-systems"
              element={
                <RequireAdmin>
                  <ExternalSystemsSettings />
                </RequireAdmin>
              }
            />
            <Route
              path="/settings/partners"
              element={
                <RequireAdmin>
                  <PartnersSettings />
                </RequireAdmin>
              }
            />
            <Route
              path="/settings/senders"
              element={
                <RequireAdmin>
                  <SendersSettings />
                </RequireAdmin>
              }
            />
            <Route
              path="/settings/brands"
              element={
                <RequireAdmin>
                  <BrandsSettings />
                </RequireAdmin>
              }
            />
            <Route
              path="/settings/users"
              element={
                <RequireAdmin>
                  <UsersSettings />
                </RequireAdmin>
              }
            />
            <Route
              path="/settings/drive"
              element={
                <RequireAdmin>
                  <DriveSettings />
                </RequireAdmin>
              }
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
