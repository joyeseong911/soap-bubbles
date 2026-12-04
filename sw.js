// Service worker: network first, so a new deploy is picked up on the next visit;
// the cache is only a fallback for offline use.
const CACHE = 'soap-bubbles-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
	const req = e.request;
	if (req.method !== 'GET') return;
	e.respondWith((async () => {
		try {
			const res = await fetch(req);
			if (res.ok && (new URL(req.url).origin === location.origin || req.url.includes('cdn.jsdelivr.net'))) {
				const c = await caches.open(CACHE);
				c.put(req, res.clone());
			}
			return res;
		} catch (err) {
			const hit = await caches.match(req);
			if (hit) return hit;
			throw err;
		}
	})());
});
