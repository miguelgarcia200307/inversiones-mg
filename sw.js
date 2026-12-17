// Service Worker de Inversiones MG.
// - Precache del app shell con versión en el nombre de la caché.
// - Stale-while-revalidate para las librerías del CDN (jsDelivr, versiones fijas).
// - NUNCA guarda en caché respuestas de Supabase (datos privados): esas peticiones no se tocan.
// - Push: muestra el aviso, actualiza la insignia y abre la pantalla correcta al tocarlo.
// - La actualización se activa solo cuando el usuario toca "Actualizar" (mensaje SKIP_WAITING).

const VERSION = '1.0.0-8';
const CACHE_APP = `inversionesmg-app-${VERSION}`;
const CACHE_CDN = 'inversionesmg-cdn-v1';

const SHELL = [
  './',
  './index.html',
  './portal.html',
  './manifest.webmanifest',
  './config.js',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './css/animations.css',
  './css/portal.css',
  './js/app.js',
  './js/router.js',
  './js/supabase.js',
  './js/portal.js',
  './js/core/calc.js',
  './js/core/format.js',
  './js/core/mora.js',
  './js/core/payments.js',
  './js/core/schedule.js',
  './js/core/templates.js',
  './js/services/api.js',
  './js/services/backup.js',
  './js/services/db.js',
  './js/services/mensajes.js',
  './js/services/pdf.js',
  './js/services/push.js',
  './js/services/store.js',
  './js/ui/chart.js',
  './js/ui/components.js',
  './js/ui/dialog.js',
  './js/ui/dom.js',
  './js/ui/haptics.js',
  './js/ui/icons.js',
  './js/ui/sheet.js',
  './js/ui/toast.js',
  './js/views/_filas.js',
  './js/views/_vista.js',
  './js/views/ajustes.js',
  './js/views/capital.js',
  './js/views/cliente-form.js',
  './js/views/cliente.js',
  './js/views/clientes.js',
  './js/views/cobros.js',
  './js/views/credito.js',
  './js/views/creditos.js',
  './js/views/inicio.js',
  './js/views/login.js',
  './js/views/movimientos.js',
  './js/views/notificaciones.js',
  './js/views/nuevo-credito.js',
  './js/views/plantillas.js',
  './js/views/registrar-pago.js',
  './assets/logo-mark.svg',
  './assets/logo.svg',
  './assets/icons/apple-touch-icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  './assets/icons/favicon-32.png',
  './assets/icons/pdf-logo.png',
];

// Librerías del CDN que la app necesita sin conexión (se guardan al instalar si hay red)
const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_APP);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    const cdn = await caches.open(CACHE_CDN);
    await Promise.all(CDN.map(async (u) => {
      try { if (!(await cdn.match(u))) await cdn.add(u); } catch { /* se guardará en el primer uso */ }
    }));
  })());
  // Sin skipWaiting: la nueva versión espera a que el usuario toque "Actualizar".
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((k) => k.startsWith('inversionesmg-') && k !== CACHE_APP && k !== CACHE_CDN).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.disable(); } catch { /* */ } }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.tipo === 'SKIP_WAITING') self.skipWaiting();
});

function esSupabase(url) {
  return /\.supabase\.(co|in)$/.test(url.hostname);
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_CDN);
  const guardada = await cache.match(request);
  const red = fetch(request).then((resp) => {
    if (resp.ok && (resp.type === 'basic' || resp.type === 'cors')) cache.put(request, resp.clone());
    return resp;
  }).catch(() => null);
  if (guardada) { red.catch(() => {}); return guardada; }
  const resp = await red;
  return resp ?? new Response('', { status: 504, statusText: 'Sin conexión' });
}

async function desdeApp(request) {
  const cache = await caches.open(CACHE_APP);
  const guardada = await cache.match(request, { ignoreSearch: true });
  if (guardada) return guardada;
  try {
    return await fetch(request);
  } catch {
    if (request.mode === 'navigate') {
      const url = new URL(request.url);
      const pagina = /portal\.html$/.test(url.pathname) ? './portal.html' : './index.html';
      return (await cache.match(pagina)) ?? new Response('Sin conexión', { status: 503 });
    }
    return new Response('', { status: 504, statusText: 'Sin conexión' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (esSupabase(url)) return; // datos privados: siempre a la red, nunca a la caché
  if (url.origin !== self.location.origin && url.hostname !== 'cdn.jsdelivr.net') return;
  if (url.hostname === 'cdn.jsdelivr.net') { event.respondWith(staleWhileRevalidate(req)); return; }
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      // Toda navegación dentro del alcance abre el shell (rutas con hash).
      // Una ruta desconocida (p. ej. /repo/clientes/12) se redirige a index.html#/clientes/12:
      // servir el shell en esa URL rompería sus rutas relativas (./js/…, ./css/…).
      const base = new URL(self.registration.scope).pathname;
      const rel = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;
      if (rel !== '' && rel !== 'index.html' && rel !== 'portal.html') {
        const resto = rel.replace(/\/+$/, '').replace(/\.html$/, '');
        const hash = url.hash || (resto ? `#/${resto}` : '');
        event.respondWith(Response.redirect(new URL(`./index.html${hash}`, self.registration.scope).href, 302));
        return;
      }
      const pagina = rel === 'portal.html' ? './portal.html' : './index.html';
      event.respondWith(caches.open(CACHE_APP).then((c) => c.match(pagina)).then((r) => r ?? fetch(req)));
      return;
    }
    event.respondWith(desdeApp(req));
  }
});

// ------------------------------------------------------------------
// Push
// ------------------------------------------------------------------
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'Inversiones MG', body: event.data?.text() ?? '' }; }
  const titulo = d.title || 'Inversiones MG';
  const opciones = {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: './assets/icons/icon-192.png',
    badge: './assets/icons/favicon-32.png',
    data: { url: d.url || '#/inicio' },
    timestamp: Date.now(),
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(titulo, opciones);
    if (typeof d.badge === 'number' && self.navigator.setAppBadge) {
      try { d.badge > 0 ? await self.navigator.setAppBadge(d.badge) : await self.navigator.clearAppBadge(); } catch { /* */ }
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = String(event.notification.data?.url || '#/inicio').replace(/^.*#/, '#');
  const destino = new URL(`./index.html${hash}`, self.registration.scope).href;
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = ventanas.find((w) => new URL(w.url).pathname.endsWith('/index.html') || new URL(w.url).pathname === new URL(self.registration.scope).pathname);
    if (app) {
      await app.focus();
      app.postMessage({ tipo: 'NAVEGAR', url: hash });
      return;
    }
    await self.clients.openWindow(destino);
  })());
});
