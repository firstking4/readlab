// readlab 서비스 워커: 앱 파일을 저장해 두고 인터넷이 없어도 열리게 합니다.
// 새 버전을 올릴 때는 VERSION 을 바꾸면 예전 저장분을 지우고 새로 받습니다.
const VERSION = "readlab-v8";
const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/style.css",
  "js/core.js",
  "js/library.js",
  "js/modes/rsvp.js",
  "js/modes/pacer.js",
  "js/modes/bionic.js",
  "js/modes/speedtest.js",
  "js/train/schulte.js",
  "js/app.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 인터넷이 되면 새 파일을 받아 저장하고, 안 되면 저장해 둔 파일을 씁니다.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // GitHub Pages 는 파일을 브라우저에 10분간 저장하라고 알려 주므로,
    // 그 저장분을 건너뛰고 서버에 새 버전이 있는지 꼭 확인합니다.
    fetch(e.request, { cache: "no-cache" })
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html")))
  );
});
