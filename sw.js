// WellTripped service worker: lets the app open with no signal.
// Bump VERSION whenever you upload a new index.html, so phones pick up the new version.
const VERSION = 'welltripped-v1';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache live services: the Worker, Firebase/Firestore traffic, Google Maps
  if (url.hostname.endsWith('workers.dev') || url.hostname.includes('googleapis.com') && !url.hostname.startsWith('fonts.')
      || url.hostname.includes('firebase') || url.hostname.includes('google.com') || url.hostname.includes('gstatic.com') && url.pathname.includes('/maps')) return;

  // The app page: try the network first (so updates arrive), fall back to the saved copy offline
  if (req.mode === 'navigate' || (url.origin === self.location.origin && (url.pathname === '/' || url.pathname.endsWith('.html')))) {
    e.respondWith((async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(req, { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) { const c = await caches.open(VERSION); c.put('/index.html', res.clone()); }
        return res;
      } catch (err) {
        const cached = await caches.match('/index.html');
        return cached || Response.error();
      }
    })());
    return;
  }

  // Firebase SDK files, fonts and our icons: saved copy first (these URLs are versioned or rarely change)
  if (url.hostname === 'www.gstatic.com' || url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com' || url.origin === self.location.origin) {
    e.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') { const c = await caches.open(VERSION); c.put(req, res.clone()); }
        return res;
      } catch (err) { return cached || Response.error(); }
    })());
  }
});
