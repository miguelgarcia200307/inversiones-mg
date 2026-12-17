// Router con hash (#/clientes/12) — funciona en GitHub Pages sin errores 404 al recargar.
// Pila de navegación estilo iOS: push / pop con View Transitions (si existen) o animaciones CSS,
// gesto desde el borde izquierdo para volver y módulos de vista cargados bajo demanda.
import { h, reducirMovimiento } from './ui/dom.js';
import { vibrar } from './ui/haptics.js';
import { vacio } from './ui/components.js';

export const RUTAS = [
  { re: /^\/inicio$/, vista: 'inicio', raiz: true, tab: 'inicio' },
  { re: /^\/cobros$/, vista: 'cobros', raiz: true, tab: 'cobros' },
  { re: /^\/clientes$/, vista: 'clientes', raiz: true, tab: 'clientes' },
  { re: /^\/capital$/, vista: 'capital', raiz: true, tab: 'capital' },
  { re: /^\/clientes\/(\d+)$/, vista: 'cliente', params: ['id'], tab: 'clientes' },
  { re: /^\/credito\/(\d+)$/, vista: 'credito', params: ['id'] },
  { re: /^\/creditos$/, vista: 'creditos' },
  { re: /^\/capital\/movimientos$/, vista: 'movimientos', tab: 'capital' },
  { re: /^\/plantillas$/, vista: 'plantillas' },
  { re: /^\/ajustes$/, vista: 'ajustes' },
  { re: /^\/notificaciones$/, vista: 'notificaciones' },
];

function parsear(hash) {
  let h0 = String(hash || '').replace(/^#/, '');
  if (!h0.startsWith('/') || /access_token=|error_description=|type=recovery/.test(h0)) h0 = '/inicio';
  const [ruta, qs = ''] = h0.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  for (const r of RUTAS) {
    const m = r.re.exec(ruta);
    if (m) {
      const params = {};
      (r.params ?? []).forEach((p, i) => { params[p] = m[i + 1]; });
      return { ruta: r, params, query, path: ruta, hash: `#${h0}` };
    }
  }
  return null;
}

export function crearRouter({ stage, alCambiarTab, contexto }) {
  const pila = []; // { hash, ruta, inst, el, sucio }
  let navegando = Promise.resolve();
  const vtDisponible = typeof document.startViewTransition === 'function';

  async function cargarVista(destino) {
    try {
      const mod = await import(`./views/${destino.ruta.vista}.js`);
      const inst = await mod.default({ ...contexto, params: destino.params, query: destino.query, router: api });
      inst.el.classList.add('view');
      if (!destino.ruta.raiz) inst.el.classList.add('is-detail');
      return inst;
    } catch (e) {
      console.error(e);
      const el = h('div', h('div.view-inner', { style: { paddingTop: 'calc(var(--safe-top) + 60px)' } },
        vacio({ ilus: 'error', titulo: 'No se pudo abrir esta pantalla', texto: 'Revisa tu conexión e inténtalo de nuevo.', accion: { texto: 'Reintentar', fn: () => location.reload() } })));
      return { el };
    }
  }

  function transicion(dir, cambiar) {
    if (dir === 'none' || reducirMovimiento() && dir !== 'fade') {
      if (reducirMovimiento() && dir !== 'none' && vtDisponible) {
        document.documentElement.dataset.nav = 'fade';
        return document.startViewTransition(cambiar).finished.catch(() => {});
      }
      cambiar();
      return Promise.resolve();
    }
    if (vtDisponible) {
      document.documentElement.dataset.nav = dir;
      const t = document.startViewTransition(cambiar);
      return t.finished.catch(() => {}).finally(() => { delete document.documentElement.dataset.nav; });
    }
    return null; // usar animación CSS manual
  }

  async function animarCSS(entra, sale, dir) {
    const [ce, cs] = dir === 'push' ? ['push-enter', 'push-leave'] : dir === 'pop' ? ['pop-enter', 'pop-leave'] : ['fade-enter', null];
    entra.hidden = false;
    entra.classList.add(ce);
    if (sale && cs) sale.classList.add(cs);
    await new Promise((r) => setTimeout(r, dir === 'fade' ? 230 : 430));
    entra.classList.remove(ce);
    if (sale && cs) sale.classList.remove(cs);
  }

  async function ir(hash) {
    const destino = parsear(hash);
    if (!destino) { location.replace('#/inicio'); return; }
    const tope = pila[pila.length - 1];
    if (tope && tope.hash === destino.hash) {
      if (destino.query.accion) contexto.accionRapida?.(destino.query.accion);
      return;
    }

    const anterior = pila[pila.length - 2];
    let dir;
    if (anterior && anterior.hash === destino.hash) dir = 'pop';
    else if (destino.ruta.raiz) dir = tope ? 'fade' : 'none';
    else dir = tope ? 'push' : 'none';

    alCambiarTab?.(destino.ruta.tab ?? tope?.ruta.tab ?? 'inicio', destino.ruta.raiz);

    if (dir === 'pop') {
      const saliente = pila.pop();
      const entrante = pila[pila.length - 1];
      const cambiar = () => { entrante.el.hidden = false; saliente.el.remove(); };
      const vt = transicion('pop', cambiar);
      if (vt) await vt; else { await animarCSS(entrante.el, saliente.el, 'pop'); cambiar(); }
      saliente.inst.destruir?.();
      if (entrante.sucio) { entrante.sucio = false; entrante.inst.refrescar?.(); }
      entrante.inst.alMostrar?.();
      return;
    }

    const inst = await cargarVista(destino);
    const nueva = { hash: destino.hash, ruta: destino.ruta, inst, el: inst.el, sucio: false };
    const viejos = dir === 'fade' || dir === 'none' ? pila.splice(0) : [];
    // Con View Transitions la vista nueva se inserta dentro del callback (la captura "antes" no debe incluirla)
    const usarVT = vtDisponible && dir !== 'none';
    if (!usarVT) { nueva.el.hidden = dir !== 'none'; stage.append(nueva.el); }
    const cambiar = () => {
      if (usarVT) stage.append(nueva.el);
      nueva.el.hidden = false;
      for (const v of viejos) v.el.remove();
      if (tope && dir === 'push') tope.el.hidden = true;
    };
    const vt = transicion(dir, cambiar);
    if (vt) await vt;
    else {
      await animarCSS(nueva.el, tope?.el, dir);
      cambiar();
    }
    for (const v of viejos) v.inst.destruir?.();
    pila.push(nueva);
    inst.alMostrar?.();
    if (destino.query.accion) contexto.accionRapida?.(destino.query.accion);
  }

  const api = {
    iniciar() {
      window.addEventListener('hashchange', () => { navegando = navegando.then(() => ir(location.hash)); });
      navegando = navegando.then(() => ir(location.hash || '#/inicio'));
      instalarGestoBorde();
    },
    /** Navega a una ruta (push). */
    navegar(hash) { if (location.hash !== hash) location.hash = hash; },
    /** Cambia de pestaña sin acumular historial. */
    tab(hash) { if (location.hash !== hash) location.replace(hash); },
    atras() {
      if (pila.length > 1) history.back();
      else {
        const tab = pila[0]?.ruta.tab ?? 'inicio';
        location.replace(`#/${tab}`);
      }
    },
    puedeVolver: () => pila.length > 1,
    actual: () => pila[pila.length - 1],
    /** Avisa a las vistas que los datos cambiaron. */
    refrescar() {
      pila.forEach((p, i) => {
        if (i === pila.length - 1) p.inst.refrescar?.();
        else p.sucio = true;
      });
    },
  };

  // ---------- Gesto de borde para volver ----------
  function instalarGestoBorde() {
    let x0 = null, y0 = 0, dx = 0, t0 = 0, activo = false, tope, previo;
    stage.addEventListener('touchstart', (e) => {
      if (pila.length < 2 || document.querySelector('.sheet.open, .dialog-backdrop')) return;
      const t = e.touches[0];
      if (t.clientX > 24) return;
      x0 = t.clientX; y0 = t.clientY; dx = 0; t0 = performance.now(); activo = false;
      tope = pila[pila.length - 1]; previo = pila[pila.length - 2];
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (x0 === null) return;
      const t = e.touches[0];
      dx = Math.max(0, t.clientX - x0);
      if (!activo) {
        if (Math.abs(t.clientY - y0) > 12 && dx < 12) { x0 = null; return; }
        if (dx < 8) return;
        activo = true;
        previo.el.hidden = false;
        previo.el.style.zIndex = '1';
        tope.el.style.zIndex = '3';
        tope.el.style.boxShadow = '-8px 0 24px rgba(0,0,0,.08)';
      }
      if (e.cancelable) e.preventDefault();
      const w = stage.clientWidth;
      tope.el.style.transform = `translateX(${dx}px)`;
      previo.el.style.transform = `translateX(${-0.3 * w + 0.3 * dx}px)`;
      previo.el.style.filter = `brightness(${0.92 + 0.08 * (dx / w)})`;
    }, { passive: false });
    const fin = () => {
      if (x0 === null) return;
      x0 = null;
      if (!activo) return;
      const w = stage.clientWidth;
      const vel = dx / Math.max(1, performance.now() - t0);
      const completar = dx > w * 0.35 || vel > 0.5;
      const dur = 260;
      tope.el.style.transition = previo.el.style.transition = `transform ${dur}ms cubic-bezier(0.32,0.72,0,1), filter ${dur}ms linear`;
      tope.el.style.transform = completar ? `translateX(${w}px)` : '';
      previo.el.style.transform = completar ? '' : `translateX(${-0.3 * w}px)`;
      previo.el.style.filter = '';
      setTimeout(() => {
        for (const v of [tope, previo]) { v.el.style.transition = v.el.style.transform = v.el.style.zIndex = v.el.style.boxShadow = v.el.style.filter = ''; }
        if (completar) {
          vibrar('seleccion');
          // Ya animado: quitar sin repetir la transición
          const saliente = pila.pop();
          saliente.el.remove();
          saliente.inst.destruir?.();
          if (previo.sucio) { previo.sucio = false; previo.inst.refrescar?.(); }
          previo.inst.alMostrar?.();
          alCambiarTab?.(previo.ruta.tab ?? 'inicio', previo.ruta.raiz);
          history.back(); // el router ignora el hash porque ya es la vista visible
        } else previo.el.hidden = true;
      }, dur + 20);
    };
    stage.addEventListener('touchend', fin);
    stage.addEventListener('touchcancel', fin);
  }

  return api;
}
