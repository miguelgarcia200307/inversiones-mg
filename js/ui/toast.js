// Toasts estilo iOS (vidrio, entran desde arriba) y banners.
import { h, $ } from './dom.js';
import { icon } from './icons.js';

let contenedor;
function cont() {
  if (!contenedor || !contenedor.isConnected) {
    contenedor = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
    document.body.append(contenedor);
  }
  return contenedor;
}

const ICONO = { exito: 'check', error: 'alerta', info: 'info', aviso: 'alerta' };
const CLASE = { exito: '', error: 'error', info: 'info', aviso: 'warning' };

/**
 * @param {string} titulo
 * @param {{tipo?:'exito'|'error'|'info'|'aviso', detalle?:string, accion?:{texto:string, fn:Function}, ms?:number}} [op]
 */
export function toast(titulo, op = {}) {
  const tipo = op.tipo ?? 'exito';
  const el = h('div.toast', { class: CLASE[tipo], role: tipo === 'error' ? 'alert' : 'status' },
    h('div.t-icon', icon(ICONO[tipo])),
    h('div.t-text', h('strong', titulo), op.detalle ? h('span', op.detalle) : null),
  );
  let cerrado = false;
  const cerrar = () => {
    if (cerrado) return;
    cerrado = true;
    el.classList.add('hide');
    setTimeout(() => el.remove(), 320);
  };
  if (op.accion) {
    el.append(h('button.t-action', { type: 'button', onclick: () => { cerrar(); op.accion.fn(); } }, op.accion.texto));
  }
  // Deslizar hacia arriba para cerrar
  let y0 = null;
  el.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchmove', (e) => { if (y0 !== null && e.touches[0].clientY - y0 < -20) cerrar(); }, { passive: true });
  cont().append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
  setTimeout(cerrar, op.ms ?? (op.accion ? 6000 : tipo === 'error' ? 5000 : 2800));
  return cerrar;
}

export const toastError = (titulo, detalle, accion) => toast(titulo, { tipo: 'error', detalle, accion });

/** Banner persistente (p. ej. sin conexión o nueva versión). Devuelve una función para quitarlo. */
export function banner(id, contenido, accion) {
  const previo = $(`#banner-${id}`);
  if (previo) previo.remove();
  const el = h(`div.banner#banner-${id}`, { role: 'status' }, contenido);
  if (accion) el.append(h('button', { type: 'button', onclick: accion.fn }, accion.texto));
  document.body.append(el);
  return () => el.remove();
}

export function quitarBanner(id) { $(`#banner-${id}`)?.remove(); }
