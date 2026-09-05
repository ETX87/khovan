// Service worker tối giản — chỉ để trình duyệt coi app là "installable" (PWA/tạo
// shortcut màn hình chính). App-shell (HTML) dùng network-first để luôn lấy đúng
// bản mới nhất ngay sau mỗi lần deploy — cache chỉ là dự phòng khi mất mạng tạm
// thời (trước đây dùng cache-first khiến người dùng phải Ctrl+F5 mới thấy bản
// mới, vì CACHE_NAME không đổi giữa các lần deploy nên cache cũ không tự làm
// mới). Asset tĩnh có hash tên file (Vite build) vẫn dùng cache-first vì tên đổi
// mỗi khi nội dung đổi, an toàn cache dài hạn. API luôn đi thẳng mạng, không bao
// giờ cache dữ liệu nghiệp vụ.
const CACHE_NAME = "warehouse-app-shell-v1";
const APP_SHELL = ["/", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
            return res;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match("/")))
  );
});
