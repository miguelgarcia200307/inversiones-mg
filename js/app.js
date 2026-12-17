// Inversiones MG — Arranque, sesión, carcasa y navegación.
import { supabase } from './supabase.js';
import { h, vaciar, $ } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { vibrar, esIOS } from './ui/haptics.js';
import { banner, quitarBanner, toast } from './ui/toast.js';
import { abrirHoja } from './ui/sheet.js';
import { crearRouter } from './router.js';
import * as store from './services/store.js';
import { horaCorta } from './core/format.js';

const app = document.getElementById('app');
let router = null;
let iniciado = false;

// ------------------------------------------------------------------
// Service Worker y actualizaciones (skipWaiting solo con aprobación del usuario)
// ------------------------------------------------------------------
async function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    const avisar = (w) => {
      banner('actualizar', [icon('destello'), h('span', 'Nueva versión disponible')], {
        texto: 'Actualizar',
        fn: () => { w.postMessage({ tipo: 'SKIP_WAITING' }); quitarBanner('actualizar'); },
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) avisar(w); });
    });
    // Recargar solo cuando una versión nueva reemplaza a otra. En la primera visita el SW toma
    // el control con clients.claim() y recargar ahí borraría lo que el usuario esté escribiendo.
    const habiaControlador = !!navigator.serviceWorker.controller;
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habiaControlador && !recargando) { recargando = true; location.reload(); } });
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.tipo === 'NAVEGAR' && e.data.url) location.hash = e.data.url.replace(/^.*#/, '#');
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  } catch (e) { console.warn('Service Worker no registrado', e); }
}

// ------------------------------------------------------------------
// Insignia del ícono (vencidos + hoy)
// ------------------------------------------------------------------
export function actualizarInsignia() {
  if (!('setAppBadge' in navigator)) return;
  const n = store.conteoInsignia();
  (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

// ------------------------------------------------------------------
// Conexión
// ------------------------------------------------------------------
function estadoConexion() {
  document.documentElement.classList.toggle('offline', !navigator.onLine);
  if (!navigator.onLine) {
    const i = store.info();
    const hora = i.cargadoAt ? horaCorta(i.cargadoAt) : '—';
    banner('offline', [icon('sinConexion'), h('span', `Sin conexión: mostrando datos de ${hora}`)]);
  } else {
    quitarBanner('offline');
    if (iniciado) store.recargarTodo().catch(() => {});
  }
}

// ------------------------------------------------------------------
// Carcasa: barra lateral (escritorio), escenario y pestañas (móvil)
// ------------------------------------------------------------------
const TABS = [
  { id: 'inicio', texto: 'Inicio', icono: 'inicio' },
  { id: 'cobros', texto: 'Cobros', icono: 'cobros' },
  { id: 'nuevo', texto: 'Nuevo', icono: 'mas' },
  { id: 'clientes', texto: 'Clientes', icono: 'clientes' },
  { id: 'capital', texto: 'Capital', icono: 'capital' },
];

function construirCarcasa() {
  const stage = h('main.stage', { id: 'stage' });
  // Ícono doble: contorno en reposo, relleno cuando la pestaña está activa (como en iOS)
  const iconoTab = (nombre) => [icon(nombre, 'i-off'), icon(`${nombre}F`, 'i-on')];
  const tabs = TABS.filter((t) => t.id !== 'nuevo');
  const tabbar = h('nav.tabbar', { 'aria-label': 'Secciones' },
    h('div.tab-capsule', tabs.map((t) => h('button.tab', { type: 'button', dataset: { tab: t.id }, onclick: () => irTab(t.id) }, iconoTab(t.icono), h('span', t.texto)))),
    h('button.tab-fab', { type: 'button', 'aria-label': 'Nuevo: crédito, pago, cliente o aporte', onclick: () => { vibrar('toque'); abrirMenuNuevo(); } }, icon('mas')));
  const link = (id, texto, ic, fn, rellenable = false) => h('button.side-link', { type: 'button', dataset: { tab: id }, onclick: fn },
    rellenable ? iconoTab(ic) : icon(ic), h('span', texto));
  const sidebar = h('aside.sidebar', { 'aria-label': 'Navegación' },
    h('div.brand-lockup', h('img', { src: './assets/logo-mark.svg', alt: '', width: 34, height: 34 }), h('span', 'Inversiones MG', h('small', 'Gestión de cartera'))),
    h('button.btn.small.side-new', { type: 'button', onclick: abrirMenuNuevo }, icon('mas'), 'Nuevo'),
    tabs.map((t) => link(t.id, t.texto, t.icono, () => irTab(t.id), true)),
    h('div.side-label', 'Herramientas'),
    link('creditos', 'Mis créditos', 'maleta', () => router.navegar('#/creditos')),
    link('plantillas', 'Plantillas', 'plantilla', () => router.navegar('#/plantillas')),
    h('div.spacer'),
    link('notificaciones', 'Notificaciones', 'campana', () => router.navegar('#/notificaciones')),
    link('ajustes', 'Ajustes', 'ajustes', () => router.navegar('#/ajustes')),
  );
  vaciar(app);
  app.append(h('div.shell', sidebar, stage), tabbar);
  return { stage, tabbar };
}

function irTab(id) {
  vibrar('seleccion');
  const actual = router.actual();
  if (actual?.ruta.raiz && actual.ruta.tab === id) {
    // Tocar la pestaña activa sube al inicio de la lista
    actual.el.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  router.tab(`#/${id}`);
}

function marcarTab(tab) {
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
}

// ------------------------------------------------------------------
// Menú "+ Nuevo"
// ------------------------------------------------------------------
export function abrirMenuNuevo() {
  // Sin conexión todo lo de este menú escribe en la base: se muestra deshabilitado y con la explicación
  const sinRed = !navigator.onLine;
  const opcion = (ic, color, fondo, titulo, sub, fn) => h('button.menu-btn', {
    type: 'button', 'aria-disabled': sinRed ? 'true' : null,
    onclick: () => { if (sinRed) { accion(''); return; } hoja.cerrar(); setTimeout(fn, 120); },
  }, h('span.lead-icon', { style: { background: fondo, color } }, icon(ic)), h('div', h('div.title', titulo), h('div.sub', sub)));
  const hoja = abrirHoja({
    titulo: 'Crear',
    contenido: h('div.stack',
      sinRed ? h('div.callout.warning', icon('sinConexion'), h('div', 'Sin conexión. Puedes consultar tus datos, pero para crear o registrar algo necesitas internet.')) : null,
      h('div.menu-list.stagger',
      opcion('maleta', '#fff', 'var(--brand)', 'Nuevo crédito', 'Plan de pagos y rentabilidad en vivo', () => accion('nuevo-credito')),
      opcion('efectivo', '#fff', 'var(--success)', 'Registrar pago', 'Completo, parcial o de varias cuotas', () => accion('registrar-pago')),
      opcion('usuarioMas', '#fff', 'var(--info)', 'Nuevo cliente', 'Nombre, teléfono, documento y dirección', () => accion('nuevo-cliente')),
      opcion('banco', '#fff', 'var(--gold-600)', 'Aporte de capital', 'Dinero que destinas a prestar', () => accion('aporte')))),
  });
}

async function accion(nombre) {
  if (!navigator.onLine) { toast('Sin conexión', { tipo: 'aviso', detalle: 'Esta acción necesita internet.' }); return; }
  if (nombre === 'nuevo-credito') (await import('./views/nuevo-credito.js')).abrirNuevoCredito({});
  else if (nombre === 'registrar-pago') (await import('./views/registrar-pago.js')).elegirCreditoYPagar();
  else if (nombre === 'nuevo-cliente') (await import('./views/cliente-form.js')).abrirFormCliente({});
  else if (nombre === 'aporte') (await import('./views/capital.js')).abrirMovimiento('aporte');
}

// ------------------------------------------------------------------
// Guía de instalación en iPhone (Safari sin instalar)
// ------------------------------------------------------------------
export const esStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function guiaInstalacion() {
  const hoja = abrirHoja({
    titulo: 'Instala la app', superficie: true,
    contenido: h('div.install-guide',
      h('div.phone', h('div.bar', h('span'), h('span.share', icon('compartirIOS')), h('span')), h('span.arrow', icon('abajo'))),
      h('p.t-callout', 'Para recibir notificaciones y usarla como una app, agrégala a tu pantalla de inicio:'),
      h('ol.install-steps',
        h('li', h('b', '1'), h('span', 'Toca ', icon('compartirIOS'), ' ', h('strong', 'Compartir'), ' en la barra de Safari.')),
        h('li', h('b', '2'), h('span', 'Elige ', icon('agregarInicio'), ' ', h('strong', 'Agregar a inicio'), '.')),
        h('li', h('b', '3'), h('span', 'Abre ', h('strong', 'Inversiones MG'), ' desde tu pantalla de inicio.'))),
      h('button.btn.block', { type: 'button', onclick: () => hoja.cerrar() }, 'Entendido'),
    ),
  });
}

// ------------------------------------------------------------------
// Sesión
// ------------------------------------------------------------------
async function mostrarLogin() {
  iniciado = false;
  router = null;
  const { default: login } = await import('./views/login.js');
  vaciar(app);
  app.append(login({ alEntrar: (user) => iniciarApp(user) }));
}

async function iniciarApp(user) {
  if (iniciado) return;
  iniciado = true;
  const { stage } = construirCarcasa();
  router = crearRouter({
    stage,
    alCambiarTab: (tab) => marcarTab(tab),
    contexto: { store, accionRapida: (a) => accion(a), abrirMenuNuevo },
  });
  window.__router = router;
  let primera = true;
  store.suscribir(() => {
    if (!primera) router.refrescar();
    actualizarInsignia();
    if (!navigator.onLine) estadoConexion();
  });
  // Pinta con la copia local si existe; luego datos frescos
  try {
    const p = store.iniciar(user);
    router.iniciar();
    await p;
  } catch (e) {
    console.error(e);
    toast('No se pudieron cargar tus datos', { tipo: 'error', detalle: e.message, accion: { texto: 'Reintentar', fn: () => store.recargarTodo().catch(() => {}) } });
  }
  primera = false;
  router.refrescar();
  actualizarInsignia();
  if (esIOS && !esStandalone() && sessionStorage.getItem('guia-instalacion') !== '1') {
    sessionStorage.setItem('guia-instalacion', '1');
    setTimeout(guiaInstalacion, 1200);
  }
}

async function recuperacionClave() {
  const { abrirCambioClave } = await import('./views/ajustes.js');
  abrirCambioClave({ recuperacion: true });
}

export function enrutador() { return router; }

async function arrancar() {
  registrarSW();
  window.addEventListener('online', estadoConexion);
  window.addEventListener('offline', estadoConexion);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && iniciado) {
      actualizarInsignia();
      if (navigator.onLine) store.recargarTodo().catch(() => {});
    }
  });

  supabase.auth.onAuthStateChange((evento, sesion) => {
    if (evento === 'PASSWORD_RECOVERY') setTimeout(recuperacionClave, 400);
    if (evento === 'SIGNED_OUT') { store.limpiar(); mostrarLogin(); }
    if (evento === 'USER_UPDATED' && sesion?.user && iniciado) store.actualizarUsuario(sesion.user);
  });

  let usuarioGuardado = null;
  try { usuarioGuardado = JSON.parse(localStorage.getItem('inversionesmg-auth') ?? 'null')?.user ?? null; } catch { /* */ }
  const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  if (session?.user) await iniciarApp(session.user);
  else if (!navigator.onLine && usuarioGuardado) {
    // Sin red: el token no se pudo renovar, pero la sesión sigue guardada. Modo lectura con la copia local.
    await iniciarApp(usuarioGuardado);
  } else await mostrarLogin();
  estadoConexion();
}

arrancar();
