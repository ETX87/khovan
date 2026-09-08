import { createContext, useContext, useEffect } from "react";

// Cho phép 1 trang (vd Receive.tsx) đặt tiêu đề ngắn gọn hiện ở topbar dùng chung
// (xem components/Layout.tsx) thay vì tự vẽ <h2> riêng trong nội dung trang — dùng
// cho các màn hình mobile cần tối ưu không gian (bỏ tiêu đề/mô tả dài trong thân trang).
export const PageTitleContext = createContext<(title: string | null) => void>(() => {});

export function usePageTitle(title: string) {
  const setTitle = useContext(PageTitleContext);
  useEffect(() => {
    setTitle(title);
    return () => setTitle(null);
  }, [title, setTitle]);
}
