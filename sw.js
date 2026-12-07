// 오프라인에서도 열리게: 앱 파일을 저장해 두고, 인터넷이 되면 새 버전으로 갱신
const CACHE = 'monply-v15';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/calc.js', 'js/ui.js', 'js/icons.js',
  'js/screens/home.js', 'js/screens/history.js', 'js/screens/budget.js', 'js/screens/balance.js',
  'js/screens/report.js', 'js/screens/settings.js', 'js/screens/onboarding.js', 'js/screens/wizard.js',
  'js/screens/entry.js', 'js/screens/sheets.js', 'js/screens/weekly.js',
  'icons/logo.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 인터넷 먼저, 안 되면 저장본
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
