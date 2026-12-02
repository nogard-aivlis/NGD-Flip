// オフライン対応。キャッシュを先に返し、裏で最新を取りに行く（更新は次回起動時に反映）
const CACHE = 'ngd-flip-v39';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'logic.js', 'cards.js', 'version.js',
  'manifest.webmanifest', 'fonts/abril-fatface-400.woff2', 'img/btn.webp', 'img/confetti.webp', 'img/corner-gold.webp', 'img/corner-green.webp', 'img/rays.webp', 'img/spark-big.webp', 'img/spark-small.webp', 'img/crown.webp', 'img/bg.webp', 'img/cardback.webp', 'img/btn-pressed.webp', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const fetching = fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fetching;
    }),
  );
});
