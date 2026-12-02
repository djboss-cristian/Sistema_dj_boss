// Service worker do DJ Boss.
// Fase 1: torna o app instalável e mostra uma tela offline quando não há conexão.
// Dados (valores, clientes) nunca são guardados em cache aqui. A fila de lançamentos offline chega na Fase 2.
const VERSAO = 'djboss-v1';
const ESTATICOS = ['/offline.html', '/icone.svg', '/icone-mascara.svg'];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ESTATICOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const req = evento.request;
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    evento.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }

  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/_next/static/')) {
    evento.respondWith(
      caches.match(req).then(
        (cache) =>
          cache ||
          fetch(req).then((resp) => {
            const copia = resp.clone();
            caches.open(VERSAO).then((c) => c.put(req, copia));
            return resp;
          }),
      ),
    );
  }
});
