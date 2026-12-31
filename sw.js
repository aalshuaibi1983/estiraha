// خدمة التطبيق: تجعل البوابة قابلة للتثبيت وتفتح حتى بدون إنترنت (آخر نسخة محفوظة)
const CACHE = "estiraha-v22";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./style.css", "./app.js"];
self.addEventListener("install", e => {
  // تخزين كل ملف على حدة: فشل ملف واحد لا يُفشل تحديث الخدمة بالكامل
  e.waitUntil(Promise.allSettled(CORE.map(u => caches.open(CACHE).then(c => c.add(u)))));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // البيانات من السحابة لا تُخزَّن هنا
  if (e.request.mode === "navigate") {
    // التنقّل: الشبكة أولاً دائماً، وعند انقطاعها آخر نسخة محفوظة من الصفحة
    e.respondWith(fetch(e.request).then(r => {
      if (r && r.ok && !r.redirected) { const c = r.clone(); caches.open(CACHE).then(x => x.put("./index.html", c)); }
      return r;
    }).catch(() => caches.match("./index.html")));
    return;
  }
  // بقية الملفات: الشبكة أولاً، والنسخة المحفوظة احتياط عند انقطاع النت
  e.respondWith(fetch(e.request).then(r => {
    if (r && r.ok && !r.redirected) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
