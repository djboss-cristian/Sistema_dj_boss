// Service worker do DJ Boss.
// Torna o app instalável, mostra uma tela offline sem conexão e guarda a tela de
// "Novo lançamento" e "Enviar cupom" para usar sem internet (a fila fica no aparelho e é enviada depois).
// Valores e listas de lançamentos nunca são guardados em cache aqui.
const VERSAO = 'djboss-v4';
const PAGINAS = 'djboss-paginas'; // apagado ao sair da conta
const ESTATICOS = ['/offline.html', '/icone.svg', '/icone-mascara.svg'];
const PAGINAS_OFFLINE = ['/financeiro/novo', '/cupom'];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ESTATICOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO && k !== PAGINAS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Notificação push: vencimentos (rotina /api/avisos/enviar) e cupom lido (abre /financeiro/cupons/<id> ao tocar).
self.addEventListener('push', (evento) => {
  let dados = {};
  try {
    dados = evento.data ? evento.data.json() : {};
  } catch (e) {
    dados = { corpo: evento.data ? evento.data.text() : '' };
  }
  evento.waitUntil(
    self.registration.showNotification(dados.titulo || 'DJ Boss: conta vencendo', {
      body: dados.corpo || '',
      tag: dados.tag,
      icon: '/icone.svg',
      data: { url: dados.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data && evento.notification.data.url) || '/', self.location.origin);
  if (destino.origin !== self.location.origin) return;
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if ('focus' in j) {
          j.navigate(destino.href);
          return j.focus();
        }
      }
      return self.clients.openWindow(destino.href);
    }),
  );
});

self.addEventListener('message', (evento) => {
  if (evento.data === 'limpar-paginas') evento.waitUntil(caches.delete(PAGINAS));
});

self.addEventListener('fetch', (evento) => {
  const req = evento.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') {
    if (url.origin === self.location.origin && PAGINAS_OFFLINE.includes(url.pathname)) {
      // Rede primeiro; sem conexão, a última versão guardada da tela.
      evento.respondWith(
        fetch(req)
          .then((resp) => {
            if (resp.ok && !resp.redirected) {
              const copia = resp.clone();
              caches.open(PAGINAS).then((c) => c.put(url.pathname, copia));
            }
            return resp;
          })
          .catch(() => caches.match(url.pathname, { cacheName: PAGINAS }).then((r) => r || caches.match('/offline.html'))),
      );
      return;
    }
    evento.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }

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
