// Offline support: keep the app's own files cached so SwingLab opens at the range with no signal.
// Bump VERSION whenever an app file changes, so phones pick up the new copy.
// The body-tracking engine is big (~25 MB) and rarely changes, so it lives in its own cache: bump ENGINE only when it changes.
const VERSION = 'swinglab-v15';
const ENGINE = 'swinglab-engine-v1';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './js/api.js', './js/pose.js', './js/swing-analysis.js', './js/checks.js', './js/faults.js', './js/figures.js', './js/geometry.js', './js/history.js', './js/live-swing.js', './js/backup.js',
  './js/practice.js', './js/handsfree.js', './js/month-report.js', './js/share.js', './js/pro-clip.js'];
const ENGINE_FILES = ['./vendor/mediapipe/vision_bundle.mjs', './vendor/mediapipe/wasm/vision_wasm_internal.js',
  './vendor/mediapipe/wasm/vision_wasm_internal.wasm', './models/pose_landmarker_full.task'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await (await caches.open(VERSION)).addAll(FILES.map(f => new Request(f, { cache: 'reload' }))); // skip the browser's own cache, or an old script can be saved as new
    // Fetch the engine in the background; a failure here must not block the app from installing.
    const ec = await caches.open(ENGINE);
    for (const f of ENGINE_FILES) if (!(await ec.match(f))) ec.add(f).catch(() => {});
    await self.skipWaiting();
  })());
});

// Clear out this app's older copies only: other apps on the same web address keep theirs in the same place.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('swinglab-') && k !== VERSION && k !== ENGINE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Page: try the network first so updates arrive, fall back to the cached copy offline.
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put('./index.html', copy));
      return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  const isEngine = /\/(vendor|models)\//.test(url.pathname);
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && isEngine) { const copy = res.clone(); caches.open(ENGINE).then(c => c.put(req, copy)); }
    return res;
  })));
});
