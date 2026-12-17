// Hojas inferiores estilo iOS: tirador, arrastre con física de velocidad, detentes media / completa.
import { h, vaciar, reducirMovimiento } from './dom.js';
import { vibrar } from './haptics.js';

const pila = [];

/**
 * @param {object} op
 * @param {string} [op.titulo]
 * @param {{texto:string, fn:Function}} [op.izquierda]   por defecto "Cerrar"
 * @param {{texto:string, fn:Function, bold?:boolean}} [op.derecha]
 * @param {Node|Node[]} [op.contenido]
 * @param {Node} [op.pie]
 * @param {'auto'|'media'|'completa'} [op.detente='auto']
 * @param {boolean} [op.superficie]   fondo blanco
 * @param {Function} [op.alCerrar]
 * @param {Function} [op.antesDeCerrar]  devuelve false (o Promise<false>) para impedir el cierre
 */
export function abrirHoja(op = {}) {
  const prevFoco = document.activeElement;
  const z = 60 + pila.length * 4;
  const fondo = h('div.sheet-backdrop', { style: { zIndex: z } });
  const tituloEl = h('h2', { id: `sheet-t-${pila.length}` }, op.titulo ?? '');
  const izq = h('div');
  const der = h('div', { style: { justifySelf: 'end' } });
  const head = h('div.sheet-head', izq, tituloEl, der);
  const body = h('div.sheet-body');
  const pieEl = h('div.sheet-foot');
  const grabber = h('div.sheet-grabber', { 'aria-hidden': 'true' });
  const hoja = h('div.sheet', {
    role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': tituloEl.id,
    class: op.superficie ? 'surface' : '', style: { zIndex: z + 1 },
  }, grabber, head, body);

  const api = {
    el: hoja, body, cerrado: false,
    setTitulo(t) { tituloEl.textContent = t; },
    setContenido(...n) { vaciar(body); body.append(...n.flat().filter(Boolean)); },
    setPie(n) {
      vaciar(pieEl);
      if (n) { pieEl.append(n); if (!pieEl.isConnected) hoja.append(pieEl); }
      else pieEl.remove();
    },
    setIzquierda(b) { botonNav(izq, b ?? { texto: 'Cerrar', fn: () => api.cerrar() }); },
    setDerecha(b) { botonNav(der, b); },
    expandir() { hoja.classList.add('full'); hoja.style.height = ''; },
    async cerrar(forzar = false) {
      if (api.cerrado) return;
      if (!forzar && op.antesDeCerrar) {
        const r = await op.antesDeCerrar();
        if (r === false) { volver(); return; }
      }
      api.cerrado = true;
      hoja.classList.remove('open');
      fondo.classList.remove('open');
      hoja.style.transform = '';
      const i = pila.indexOf(api);
      if (i >= 0) pila.splice(i, 1);
      if (!pila.length) document.documentElement.style.overflow = '';
      setTimeout(() => { hoja.remove(); fondo.remove(); }, reducirMovimiento() ? 180 : 420);
      prevFoco?.focus?.({ preventScroll: true });
      op.alCerrar?.();
    },
  };

  function botonNav(cont, b) {
    vaciar(cont);
    if (!b) return;
    const btn = h('button.nav-btn', { type: 'button', class: b.bold ? 'bold' : '' }, b.texto);
    if (b.disabled) btn.disabled = true;
    btn.addEventListener('click', () => b.fn(btn));
    cont.append(btn);
    b.ref = btn;
  }

  api.setIzquierda(op.izquierda);
  api.setDerecha(op.derecha);
  if (op.contenido) api.setContenido(op.contenido);
  if (op.pie) api.setPie(op.pie);
  if (op.detente === 'completa') hoja.classList.add('full');
  if (op.detente === 'media') hoja.style.height = '58dvh';

  fondo.addEventListener('click', () => api.cerrar());
  document.body.append(fondo, hoja);
  document.documentElement.style.overflow = 'hidden';
  pila.push(api);
  requestAnimationFrame(() => requestAnimationFrame(() => { fondo.classList.add('open'); hoja.classList.add('open'); }));
  setTimeout(() => {
    const f = body.querySelector('[autofocus]');
    if (f) f.focus({ preventScroll: true }); else hoja.focus?.();
  }, 380);
  hoja.tabIndex = -1;

  // ---------- Arrastre ----------
  let y0 = 0, t0 = 0, dy = 0, arrastrando = false, desdeCuerpo = false, ultY = 0, ultT = 0, vel = 0;
  const inicio = (e, cuerpo) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (cuerpo && body.scrollTop > 0) return;
    if (e.target.closest('input, textarea, select, button, a, label, .no-drag')) return;
    y0 = ultY = e.clientY; t0 = ultT = performance.now(); dy = 0; vel = 0;
    arrastrando = true; desdeCuerpo = cuerpo;
  };
  const mover = (e) => {
    if (!arrastrando) return;
    const d = e.clientY - y0;
    if (desdeCuerpo && d < 0 && !hoja.classList.contains('full') && hoja.style.height) {
      // permitir expandir desde la media altura
    } else if (desdeCuerpo && d < 4) return;
    const ahora = performance.now();
    vel = (e.clientY - ultY) / Math.max(1, ahora - ultT);
    ultY = e.clientY; ultT = ahora;
    dy = d;
    hoja.classList.add('dragging');
    const t = dy > 0 ? dy : dy / 4; // resistencia hacia arriba
    hoja.style.transform = `translate(${innerWidth >= 700 ? '-50%' : '0'}, ${t}px)`;
    fondo.style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / (hoja.offsetHeight || 600)));
  };
  const fin = () => {
    if (!arrastrando) return;
    arrastrando = false;
    hoja.classList.remove('dragging');
    fondo.style.opacity = '';
    const alto = hoja.offsetHeight || 600;
    if (dy > alto * 0.33 || (vel > 0.6 && dy > 24)) { vibrar('seleccion'); api.cerrar(); return; }
    if ((dy < -60 || vel < -0.6) && hoja.style.height) { hoja.style.height = ''; hoja.classList.add('full'); vibrar('seleccion'); }
    volver();
  };
  function volver() { hoja.style.transform = ''; }
  for (const zona of [grabber, head]) {
    // Capturar el puntero solo si empezó un arrastre: si se captura al tocar un botón del encabezado
    // (Cancelar, Atrás…), el pointerup va a la zona y el botón nunca recibe el clic.
    zona.addEventListener('pointerdown', (e) => { inicio(e, false); if (arrastrando) zona.setPointerCapture?.(e.pointerId); });
    zona.addEventListener('pointermove', mover);
    zona.addEventListener('pointerup', fin);
    zona.addEventListener('pointercancel', fin);
  }
  body.addEventListener('touchstart', (e) => inicio({ clientY: e.touches[0].clientY, target: e.target, pointerType: 'touch' }, true), { passive: true });
  body.addEventListener('touchmove', (e) => {
    if (!arrastrando) return;
    const d = e.touches[0].clientY - y0;
    if (d > 4 && body.scrollTop <= 0) { mover({ clientY: e.touches[0].clientY }); if (e.cancelable) e.preventDefault(); }
    else if (d <= 4 && dy === 0) arrastrando = false;
  }, { passive: false });
  body.addEventListener('touchend', fin);
  body.addEventListener('touchcancel', fin);

  return api;
}

export function hojaSuperior() { return pila[pila.length - 1] ?? null; }

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pila.length && !document.querySelector('.dialog-backdrop')) pila[pila.length - 1].cerrar();
});

/** Hoja informativa (íconos "i"). */
export function hojaInfo(titulo, ...parrafos) {
  const s = abrirHoja({
    titulo, detente: 'auto', superficie: true,
    izquierda: { texto: 'Listo', fn: () => s.cerrar() },
    contenido: h('div.stack', { style: { paddingBottom: '12px' } }, parrafos.map((p) => (p instanceof Node ? p : h('p.t-callout', { style: { lineHeight: '1.5' } }, p)))),
  });
  return s;
}
