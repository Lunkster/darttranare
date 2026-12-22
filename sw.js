// Service worker: appen går att lägga på hemskärmen och fungerar offline. Hämtar alltid från nätet först
// (så att nya versioner syns direkt) och använder sparade filer bara när nätet saknas.
// cache: 'no-cache' – frågar alltid servern (GitHub Pages låter annars webbläsaren återanvända filer i 10 min,
// och då kunde iPaden få en gammal index.html med gamla versionsnummer, v0.13.1).
// Data från Supabase cachas inte – spel sparas lokalt i appen och skickas när nät finns.
const CACHE = 'dart-v21';
const FILER = ['./', 'index.html', 'style.css?v=0.14.0', 'app.js?v=0.14.0', 'lib.js?v=0.14.0', 'spel.js?v=0.14.0', 'spela.js?v=0.14.0',
  'historik.js?v=0.14.0', 'statistik.js?v=0.14.0', 'diagram.js?v=0.14.0', 'jag.js?v=0.14.0', 'nyheter.js?v=0.14.0', 'hem.js?v=0.14.0', 'turnering.js?v=0.14.0', 'klubb.js?v=0.14.0', 'sidor.js?v=0.14.0', 'rost.js?v=0.14.0', 'ikon.svg?v=0.14.0', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILER)).catch(() => {})); });
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;   // bara appens egna filer
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
    .then((svar) => (svar.redirected ? fetch(e.request) : svar))   // omdirigering: vanliga anropet (en sida får inte svaras med en omdirigerad hämtning)
    .then((svar) => {
      if (svar.ok && !svar.redirected) { const kopia = svar.clone(); caches.open(CACHE).then((c) => c.put(e.request, kopia)); }
      return svar;
    }).catch(() => caches.match(e.request).then((m) => m || caches.match('./'))));
});
