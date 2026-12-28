/* Daily Grace service worker. dg-static-<version>: the app itself, replaced on every release.
   dg-runtime: pages, readings and Bible books opened or saved, kept across releases and refreshed when online.
   A day that was never opened as a page is drawn from its saved data through /offline/. The console is never cached. */
var V = 'dg-static-__VERSION__', RUN = 'dg-runtime', SHELL = __SHELL__;
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('dg-') === 0 && k !== V && k !== RUN; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
function keep(req, res) { if (res && res.ok && res.type === 'basic' && !res.redirected) { var c = res.clone(); caches.open(RUN).then(function (ca) { ca.put(req, c); }); } return res; }
self.addEventListener('fetch', function (e) {
  var req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || u.pathname.indexOf('/admin') === 0) return;
  if (u.pathname.indexOf('/assets/') === 0 || u.pathname.indexOf('/api/bible/') === 0) { e.respondWith(caches.match(req).then(function (h) { return h || fetch(req).then(function (r) { return keep(req, r); }).catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (x) { return x || Response.error(); }); }); })); return; }
  e.respondWith(fetch(req).then(function (r) { return keep(req, r); }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (h) { return h || (req.mode === 'navigate' ? caches.match('/offline/') : Response.error()); });
  }));
});
