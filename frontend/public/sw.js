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

// ---- Thông báo đẩy (Web Push, 14/12/2026 — backend lib/webPush.ts, lib/thongBao.ts) ----
// Payload JSON { title, body, url, tag }. Cùng tag (mã phiếu) → thông báo mới thay thông báo cũ trên máy, không chồng.
self.addEventListener("push", (event) => {
  let p = { title: "Kho vận 3T", body: "", url: "/", tag: undefined };
  try { if (event.data) p = { ...p, ...event.data.json() }; } catch { /* không phải JSON — giữ mặc định */ }
  event.waitUntil(self.registration.showNotification(p.title, {
    body: p.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: p.tag,
    renotify: !!p.tag,
    data: { url: p.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const ds = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of ds) {
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        await c.focus();
        if ("navigate" in c) return c.navigate(url).catch(() => self.clients.openWindow(url));
        return;
      }
    }
    return self.clients.openWindow(url);
  })());
});
