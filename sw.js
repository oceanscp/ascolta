self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('ak-pages-ascolta-')) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
