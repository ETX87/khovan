// Service worker tối giản — chỉ để trình duyệt coi app là "installable" (PWA/tạo
// shortcut màn hình chính). Cache app shell để mở lại nhanh hơn khi mất mạng tạm thời;
// mọi API call luôn đi thẳng ra mạng (không cache dữ liệu nghiệp vụ).
const CACHE_NAME = "warehouse-app-shell-v1";
const APP_SHELL = ["/", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Chỉ can thiệp GET cùng origin cho app shell; bỏ qua hoàn toàn API (/api/...)
  // và mọi request khác để không làm sai lệch dữ liệu nghiệp vụ.
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).catch(() => caches.match("/")))
  );
});
