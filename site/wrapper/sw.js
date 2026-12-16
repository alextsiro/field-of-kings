// The service worker (issue 117): keeps the page and its fonts so an installed game starts and plays solo without a
// connection. build.mjs writes it to dist/sw.js with the build's version and the files to keep.
// - The page is always asked of the network first, so a new build is never hidden behind an old one; the kept copy
//   answers only when the network does not.
// - Only the files listed in KEEP are touched. Everything else (the relay's /room/ sockets, /lobbies, /v, /stats, any
//   request that is not GET, other sites) goes to the network as if there were no service worker.
var V = '{{VERSION}}', CACHE = 'fok-' + V;
var KEEP = {{FILES}};
var SKIP = /^\/(room\/|lobbies$|v$|stats)/;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE)
    .then(function (c) { return c.addAll(KEEP.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('fok-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || SKIP.test(url.pathname)) return;
  var page = req.mode === 'navigate';
  if (page && url.pathname !== '/' && url.pathname !== '/index.html') return;
  var key = page ? '/' : url.pathname;
  if (KEEP.indexOf(key) < 0) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok && res.type === 'basic') {
      var copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(key, copy); }));
    }
    return res;
  }, function () {
    return caches.open(CACHE).then(function (c) { return c.match(key); })
      .then(function (hit) { return hit || caches.match(key); })
      .then(function (hit) { return hit || Response.error(); });
  }));
});
