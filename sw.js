// 오프라인에서도 열리게: 앱 파일을 저장해 두고, 인터넷이 되면 새 버전으로 갱신
const CACHE = 'monply-v20';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/calc.js', 'js/ui.js', 'js/icons.js',
  'js/screens/home.js', 'js/screens/history.js', 'js/screens/budget.js', 'js/screens/balance.js',
  'js/screens/report.js', 'js/screens/settings.js', 'js/screens/onboarding.js', 'js/screens/wizard.js',
  'js/screens/entry.js', 'js/screens/sheets.js', 'js/screens/weekly.js', 'js/screens/extra.js',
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
  // 브라우저 캐시를 건너뛰고 항상 새로 확인 (GitHub Pages는 10분간 캐시해서 업데이트가 늦게 보임)
  const same = new URL(e.request.url).origin === self.location.origin;
  const req = same ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request);
  e.respondWith(
    req.then((r) => {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
