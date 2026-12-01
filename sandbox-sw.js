// Service worker for the Sandbox Table (sandbox.html) only. It is registered
// with the scope ./sandbox.html, so it never touches any other page of the
// site. It keeps everything that page needs so it opens with no connection:
//
//   page           network first (3 s), then the saved copy
//   ?v= scripts    saved copy first; a new version tag fetches the new file
//   card art       saved copy first (the page's Save all card art fills
//                  rc-sandbox-art ahead of time); any other art is saved as
//                  it is first drawn
//   other files    saved copy, refreshed in the background
//   Google fonts   saved copy first
var CORE = 'rc-sandbox-core-v1', ART = 'rc-sandbox-art', FONTS = 'rc-sandbox-fonts-v1';
var PAGE = new URL('sandbox.html', self.registration.scope).href;
var EXTRA = ['sandbox.webmanifest', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/apple-touch-icon.png',
  'assets/card-bg/dream.jpg', 'assets/card-bg/resolve.jpg', 'assets/card-bg/dark.jpg', 'assets/card-bg/light.jpg', 'assets/card-bg/essence.jpg',
  'assets/art/illustrations/card-back-alpha.jpg'];

self.addEventListener('install', function (e) {
  e.waitUntil(precache().then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('rc-sandbox-') === 0 && [CORE, ART, FONTS].indexOf(k) < 0; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function settle(list) { return Promise.all(list.map(function (p) { return p.catch(function () {}); })); }
function precache() {
  return caches.open(CORE).then(function (cache) {
    return fetch(PAGE, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('page ' + res.status);
      return res.clone().text().then(function (html) {
        var urls = [], fonts = [], m, re = /(?:src|href)="([^"#]+)"/g;
        while ((m = re.exec(html))) {
          var u = m[1];
          if (/^https:\/\/fonts\.googleapis\.com\//.test(u)) fonts.push(u.replace(/&amp;/g, '&'));
          else if (!/^(https?:|mailto:|\/\/)/.test(u)) urls.push(new URL(u, PAGE).href);
        }
        EXTRA.forEach(function (u) { urls.push(new URL(u, PAGE).href); });
        return Promise.all([
          cache.put(PAGE, res),
          settle(urls.map(function (u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (r.ok) return cache.put(u, r); }); })),
          settle(fonts.map(saveFontCss))
        ]);
      });
    });
  });
}
function saveFontCss(u) {
  return caches.open(FONTS).then(function (cache) {
    return fetch(u).then(function (res) {
      if (!res.ok) return;
      return res.clone().text().then(function (css) {
        var files = [], m, re = /url\((https:[^)]+)\)/g;
        while ((m = re.exec(css))) files.push(m[1]);
        return Promise.all([cache.put(u, res), settle(files.map(function (f) { return fetch(f).then(function (r) { if (r.ok) return cache.put(f, r); }); }))]);
      });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') e.respondWith(pageFirst(req));
    else if (url.pathname.indexOf('/assets/card-art/') >= 0) e.respondWith(savedFirst(req, ART));
    else if (/[?&]v=/.test(url.search)) e.respondWith(savedFirst(req, CORE, true));
    else e.respondWith(savedThenRefresh(req));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(savedFirst(req, FONTS));
  }
});

function pageFirst(req) {
  return caches.open(CORE).then(function (cache) {
    var net = fetch(req).then(function (res) { if (res.ok) cache.put(PAGE, res.clone()); return res; });
    var late = new Promise(function (resolve) { setTimeout(resolve, 3000); }).then(function () { return cache.match(PAGE); });
    return Promise.race([net.catch(function () { return cache.match(PAGE); }), late.then(function (r) { return r || net; })])
      .then(function (r) { return r || net; });
  });
}
// Saved copy first. For a versioned file, a miss on this exact version
// fetches it and drops the older versions; with no connection, any saved
// version of the file will do.
function savedFirst(req, name, versioned) {
  return caches.open(name).then(function (cache) {
    return cache.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok || res.type === 'opaque') {
          cache.put(req, res.clone());
          if (versioned) {
            var path = new URL(req.url).pathname;
            cache.keys().then(function (keys) {
              keys.forEach(function (k) { if (new URL(k.url).pathname === path && k.url !== req.url) cache.delete(k); });
            });
          }
        }
        return res;
      }, function (err) {
        return cache.match(req, { ignoreSearch: true }).then(function (any) { if (any) return any; throw err; });
      });
    });
  });
}
function savedThenRefresh(req) {
  return caches.open(CORE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (res) { if (res.ok) cache.put(req, res.clone()); return res; });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  });
}
