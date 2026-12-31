/* Keeps this page on the phone, so that it opens without internet. Its own files and nothing else.
 * V is filled in by tools/publish_site.ps1 from what the files hold: a change there is a new version,
 * fetched while there is internet and used from the next time the page is opened. */
const V = '32b1db4afe47', NAME = 'kmb-flow-' + V;
const FILES = ['./', 'link.js', 'gate.js', 'words.js', 'assets.js', 'BlackHanSans.woff2', 'app.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(NAME);
  await c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('kmb-flow-') && k !== NAME) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(NAME);
    const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request, {ignoreSearch: true});
    return hit || fetch(e.request);
  })());
});
