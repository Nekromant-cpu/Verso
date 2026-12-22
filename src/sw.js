'use strict';
// Die Versionsnummer wird beim Erstellen aus den Dateien der App berechnet.
const scope = self.registration.scope;
const prefix = 'motli-web:' + scope + ':';
const version = prefix + '@@VERSION@@';
const files = ['.', 'manifest.webmanifest', 'verso-180.png', 'verso-192.png', 'verso-512.png'];
const urls = files.map(file => new URL(file, scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(urls.map(url => new Request(url, {cache: 'reload'})))
  ));
});

// Never force a reload in another window that may contain an unfinished edit.
self.addEventListener('message', event => {
  if (event.data?.type !== 'motli-activate' || !event.source) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    if (windows.some(client => client.id !== event.source.id && client.url.startsWith(scope))) {
      event.source.postMessage({type:'motli-other-windows'});
      return;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key = url.href === new URL('index.html', scope).href ? scope : url.href;
  // Nur die App selbst aus dem Cache lesen. Sprachpakete verwaltet Motli separat.
  if (!urls.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const cached = await cache.match(key);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && !response.redirected) {
      try { await cache.put(key, response.clone()); } catch { /* Speicher voll */ }
    }
    return response;
  })());
});
