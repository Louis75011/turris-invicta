/*
 * Service worker de Turris Invicta : Les Archers du Rempart.
 * Coquille locale mise en cache à l'installation, la page demandée au réseau d'abord (nouvelle version dès
 * qu'elle existe), le reste servi depuis le cache. Pour forcer une mise à jour, changer VERSION.
 */
const VERSION = 'v1.1';
const CACHE = `turris-invicta-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/socle.js',
  'js/tactile.js',
  'js/donnees.js',
  'js/sauvegarde.js',
  'js/audio.js',
  'js/niveaux.js',
  'js/entrees.js',
  'js/moteur.js',
  'js/rendu.js',
  'js/interface.js',
  'js/jeu.js',
  'manifest.webmanifest',
  'icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); return res; })
        .catch(() => caches.match('index.html'))
    );
    return;
  }
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
