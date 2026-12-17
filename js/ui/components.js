// Componentes de interfaz reutilizables.
import { h, vaciar, reducirMovimiento, alVerse } from './dom.js';
import { icon, ilustracion } from './icons.js';
import { vibrar } from './haptics.js';
import { agrupar, iniciales, parsePesos, telefonoEnVivo } from '../core/format.js';

// ---------------- Avatar ----------------
const COLORES_AVATAR = ['#0B6E4F', '#1F6F8B', '#5B4FB5', '#A14A2F', '#7A5B26', '#2F6FDB', '#8C3B6E', '#3E6B2F', '#B0422F', '#4A5A6A'];
export function colorEstable(clave) {
  let x = 0;
  for (const ch of String(clave)) x = (x * 31 + ch.codePointAt(0)) >>> 0;
  return COLORES_AVATAR[x % COLORES_AVATAR.length];
}
export function avatar(nombre, clave, tam = '') {
  return h('div.avatar', { class: tam, style: { '--av': colorEstable(clave ?? nombre) }, 'aria-hidden': 'true' }, iniciales(nombre));
}

// ---------------- Píldora de estado ----------------
const TEXTO_ESTADO = {
  vencida: 'Vencida', hoy: 'Vence hoy', pendiente: 'Pendiente', parcial: 'Parcial', pagada: 'Pagada', proxima: 'Próxima',
  activo: 'Activo', finalizado: 'Finalizado', renovado: 'Renovado', castigado: 'Castigado',
  al_dia: 'Al día', atraso: 'Con atraso', sin_creditos: 'Sin créditos',
  puntual: 'Puntual', regular: 'Regular', riesgoso: 'Riesgoso', nuevo: 'Nuevo',
};
export function pill(estado, texto) {
  // El color y el punto indican el estado; el texto lo dice (sin depender solo del color)
  return h('span.pill', { class: estado }, texto ?? TEXTO_ESTADO[estado] ?? estado);
}

// ---------------- Cifras de dinero ----------------
/**
 * Monto con el signo $ reducido (estilo bancario). Devuelve { el, num } para poder animar num.
 * @param {number} valor
 */
export function monto(valor, clase = '') {
  const n = Math.round(Number(valor) || 0);
  const num = h('span.n', agrupar(Math.abs(n)));
  const el = h('span.money', { class: clase, 'aria-label': `${n < 0 ? 'menos ' : ''}${agrupar(Math.abs(n))} pesos` }, n < 0 ? '−' : null, h('span.cur', { 'aria-hidden': 'true' }, '$'), num);
  return { el, num };
}

// ---------------- Segmentos ----------------
/**
 * @param {Array<{id:string, texto:string, count?:number}>} opciones
 * @param {string} valor
 * @param {(id:string)=>void} onChange
 */
export function segmentado(opciones, valor, onChange, { scroll = false, etiqueta = 'Opciones' } = {}) {
  const thumb = h('span.thumb', { 'aria-hidden': 'true' });
  const cont = h('div.segmented', { role: 'group', 'aria-label': etiqueta, class: scroll ? 'scroll' : '' }, thumb);
  let actual = valor;
  const botones = opciones.map((o) => {
    const b = h('button.seg', { type: 'button', 'aria-pressed': String(o.id === actual), dataset: { id: o.id } },
      o.texto, o.count !== undefined ? h('span.count', String(o.count)) : null);
    b.addEventListener('click', () => {
      if (actual === o.id) return;
      actual = o.id;
      botones.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.id === actual)));
      mover();
      vibrar('seleccion');
      onChange(o.id);
    });
    return b;
  });
  cont.append(...botones);
  function mover() {
    const b = botones.find((x) => x.dataset.id === actual);
    if (!b || !b.offsetWidth) return;
    thumb.style.width = `${b.offsetWidth}px`;
    thumb.style.transform = `translateX(${b.offsetLeft - 2}px)`;
    if (scroll) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducirMovimiento() ? 'auto' : 'smooth' });
  }
  // En modo desplazable, desvanecer el borde por donde hay más opciones ocultas
  const bordes = () => {
    if (!scroll) return;
    cont.classList.toggle('mas-izq', cont.scrollLeft > 4);
    cont.classList.toggle('mas-der', cont.scrollLeft + cont.clientWidth < cont.scrollWidth - 4);
  };
  if (scroll) cont.addEventListener('scroll', bordes, { passive: true });
  new ResizeObserver(() => { mover(); bordes(); }).observe(cont);
  cont.setValor = (id) => { actual = id; botones.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.id === actual))); mover(); };
  cont.setCount = (id, n) => { const b = botones.find((x) => x.dataset.id === id); const c = b?.querySelector('.count'); if (c) c.textContent = String(n); };
  return cont;
}

// ---------------- Chips ----------------
export function chips(opciones, valor, onChange, { multi = false, scroll = false, pequenos = false, etiqueta } = {}) {
  let sel = multi ? new Set(valor ?? []) : valor;
  const cont = h('div.chips', { class: scroll ? 'scroll' : '', role: 'group', 'aria-label': etiqueta ?? 'Opciones' });
  const pintar = () => {
    for (const b of cont.children) {
      const on = multi ? sel.has(b.dataset.id) : sel === b.dataset.id;
      b.setAttribute('aria-pressed', String(on));
    }
  };
  for (const o of opciones) {
    const b = h('button.chip', { type: 'button', class: pequenos ? 'small' : '', dataset: { id: String(o.id) } }, o.texto);
    b.addEventListener('click', () => {
      if (multi) { sel.has(String(o.id)) ? sel.delete(String(o.id)) : sel.add(String(o.id)); onChange([...sel]); }
      else { sel = String(o.id); onChange(sel); }
      vibrar('seleccion');
      pintar();
    });
    cont.append(b);
  }
  pintar();
  cont.setValor = (v) => { sel = multi ? new Set(v) : String(v); pintar(); };
  return cont;
}

// ---------------- Interruptor ----------------
export function interruptor(marcado, onChange, etiqueta) {
  const input = h('input', { type: 'checkbox', role: 'switch', checked: marcado, 'aria-label': etiqueta });
  input.addEventListener('change', () => { vibrar('seleccion'); onChange(input.checked); });
  const lab = h('label.switch', input, h('span.track'), h('span.knob'));
  lab.input = input;
  return lab;
}

export function filaInterruptor(titulo, sub, marcado, onChange) {
  const sw = interruptor(marcado, onChange, titulo);
  const fila = h('div.switch-row', h('div.grow', h('div.title', titulo), sub ? h('div.sub', sub) : null), sw);
  fila.input = sw.input;
  return fila;
}

// ---------------- Campos ----------------
let idCampo = 0;
/**
 * Campo opcional "Nombre del crédito" con sugerencias rápidas.
 * Crédito = dinero en efectivo; Financiación = algo que el cliente pidió (zapatos, un reloj...).
 * @param {string} valor  nombre actual ('' si no tiene)
 * @param {(v:string)=>void} onInput
 * @param {{ porDefecto?: string }} op  nombre que queda si se deja vacío (p. ej. "Crédito 2")
 */
export function campoNombreCredito(valor, onInput, { porDefecto } = {}) {
  const inp = h('input.input', {
    type: 'text', maxlength: 80, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
    placeholder: 'Ej.: Financiación de zapatos y reloj',
  });
  inp.value = valor ?? '';
  const poner = (v) => { inp.value = v; onInput(v); };
  inp.addEventListener('input', () => onInput(inp.value));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  const sugerencia = (texto, v) => h('button.chip.small', {
    type: 'button',
    onclick: () => { vibrar('seleccion'); poner(v); inp.focus(); inp.setSelectionRange(v.length, v.length); },
  }, texto);
  const ayuda = `Así lo verá el cliente en los mensajes, el PDF y su portal. Si lo dejas vacío, se llama "${porDefecto ?? 'Crédito 1, Crédito 2…'}".`;
  return h('div',
    campo('Nombre del crédito (opcional)', inp, { ayuda }),
    h('div.chips.mt-8', { role: 'group', 'aria-label': 'Sugerencias de nombre' },
      sugerencia('Crédito en efectivo', 'Crédito en efectivo'),
      sugerencia('Financiación de…', 'Financiación de '),
      sugerencia('Crédito de…', 'Crédito de ')));
}

export function campo(etiqueta, control, { ayuda, error } = {}) {
  const id = control.id || `campo-${++idCampo}`;
  control.id = id;
  // La etiqueta visible da el nombre accesible: un aria-label propio lo taparía (WCAG 2.5.3)
  control.removeAttribute('aria-label');
  const err = h('div.field-error', { role: 'alert', hidden: !error }, error ?? '');
  const f = h('div.field', h('label', { for: id }, etiqueta), control, ayuda ? h('div.field-hint', ayuda) : null, err);
  f.setError = (msg) => {
    err.textContent = msg ?? '';
    err.hidden = !msg;
    control.classList.toggle('invalid', !!msg);
    control.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };
  return f;
}

/** Reformatea conservando la posición del cursor (cuenta dígitos antes del cursor). */
function reformatear(input, formatear) {
  const pos = input.selectionStart ?? input.value.length;
  const digitosAntes = input.value.slice(0, pos).replace(/\D/g, '').length;
  const nuevo = formatear(input.value);
  if (nuevo === input.value) return;
  input.value = nuevo;
  let i = 0, vistos = 0;
  while (i < nuevo.length && vistos < digitosAntes) { if (/\d/.test(nuevo[i])) vistos++; i++; }
  try { input.setSelectionRange(i, i); } catch { /* algunos tipos no admiten selección */ }
}

/** Campo de dinero con formato en vivo ($1.200.000) sin que el cursor salte. */
export function inputDinero({ valor = 0, placeholder = '$0', onInput, grande = false, etiqueta, max = 999_999_999_999 } = {}) {
  const inp = h('input.input', {
    type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'next',
    placeholder, 'aria-label': etiqueta, class: grande ? 'money' : 'num',
  });
  const fmt = (t) => { const n = Math.min(parsePesos(t), max); return n ? `$${agrupar(n)}` : ''; };
  inp.value = valor ? fmt(String(valor)) : '';
  inp.addEventListener('input', () => { reformatear(inp, fmt); onInput?.(parsePesos(inp.value)); });
  inp.addEventListener('focus', () => setTimeout(() => { try { const l = inp.value.length; inp.setSelectionRange(l, l); } catch { /* */ } }, 0));
  inp.getValor = () => parsePesos(inp.value);
  inp.setValor = (n) => { inp.value = n ? fmt(String(n)) : ''; };
  return inp;
}

export function inputTelefono({ valor = '', onInput } = {}) {
  const inp = h('input.input', { type: 'tel', inputmode: 'tel', autocomplete: 'tel', enterkeyhint: 'next', placeholder: '300 123 4567' });
  inp.value = telefonoEnVivo(String(valor).replace(/^\+57/, ''));
  inp.addEventListener('input', () => { reformatear(inp, telefonoEnVivo); onInput?.(inp.value); });
  return inp;
}

export function stepper({ valor = 1, min = 1, max = 1000, onChange, etiqueta = 'Cantidad' }) {
  const inp = h('input', { type: 'text', inputmode: 'numeric', value: String(valor), 'aria-label': etiqueta });
  const set = (v) => {
    const n = Math.max(min, Math.min(max, Math.round(Number(String(v).replace(/\D/g, '')) || min)));
    inp.value = String(n);
    onChange?.(n);
  };
  const menos = h('button', { type: 'button', 'aria-label': 'Disminuir' }, icon('menos'));
  const mas = h('button', { type: 'button', 'aria-label': 'Aumentar' }, icon('mas2'));
  menos.addEventListener('click', () => { vibrar('seleccion'); set(Number(inp.value) - 1); });
  mas.addEventListener('click', () => { vibrar('seleccion'); set(Number(inp.value) + 1); });
  inp.addEventListener('change', () => set(inp.value));
  inp.addEventListener('input', () => { const d = inp.value.replace(/\D/g, ''); inp.value = d; if (d) onChange?.(Math.max(min, Math.min(max, Number(d)))); });
  const el = h('div.stepper', menos, inp, mas);
  el.getValor = () => Math.max(min, Math.min(max, Number(inp.value) || min));
  el.setValor = (v) => { inp.value = String(v); };
  return el;
}

// ---------------- Estados vacíos y carga ----------------
export function vacio({ ilus = 'creditos', titulo, texto, accion } = {}) {
  return h('div.empty.anim-fade-up', ilustracion(ilus), h('h2', titulo), texto ? h('p', texto) : null,
    accion ? h('button.btn', { type: 'button', onclick: accion.fn }, accion.icono ? icon(accion.icono) : null, accion.texto) : null);
}

export function skeletonLista(n = 5) {
  return h('div.list', { 'aria-hidden': 'true' }, Array.from({ length: n }, () =>
    h('div.list-item.has-avatar', h('div.sk', { style: { width: '40px', height: '40px', borderRadius: '50%' } }),
      h('div.grow', h('div.sk.sk-line', { style: { width: '60%' } }), h('div.sk.sk-line', { style: { width: '40%', height: '11px' } })))));
}

export function skeletonInicio() {
  const circ = () => h('div', { style: { display: 'grid', justifyItems: 'center', gap: '8px' } }, h('div.sk', { style: { width: '54px', height: '54px', borderRadius: '50%' } }), h('div.sk', { style: { width: '42px', height: '10px' } }));
  return h('div.stack', { 'aria-hidden': 'true', style: { paddingTop: '4px', gap: '18px' } },
    h('div.sk.sk-card'),
    h('div.actions-row', circ(), circ(), circ(), circ()),
    h('div.sk', { style: { height: '92px', borderRadius: '22px' } }),
    skeletonLista(4));
}

// ---------------- Progreso ----------------
export function barra(fraccion, { dorada = false, fina = false, etiqueta } = {}) {
  const p = Math.max(0, Math.min(1, Number(fraccion) || 0));
  return h('div.progress', { class: `${dorada ? 'gold' : ''} ${fina ? 'thin' : ''}`, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(p * 100)), 'aria-label': etiqueta ?? 'Progreso' },
    h('span', { style: { width: `${p * 100}%` } }));
}

export function anillo(fraccion, etiqueta, sub, { tam = 88, color = 'var(--brand)', grosor = 8 } = {}) {
  const p = Math.max(0, Math.min(1, Number(fraccion) || 0));
  const r = (tam - grosor) / 2, c = 2 * Math.PI * r;
  const arco = h('circle', { svg: true, cx: tam / 2, cy: tam / 2, r, fill: 'none', stroke: color, 'stroke-width': grosor, 'stroke-linecap': 'round', 'stroke-dasharray': c, 'stroke-dashoffset': c });
  const svg = h('svg', { viewBox: `0 0 ${tam} ${tam}`, 'aria-hidden': 'true' },
    h('circle', { svg: true, cx: tam / 2, cy: tam / 2, r, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': grosor }), arco);
  const el = h('div.ring', { style: { width: `${tam}px`, height: `${tam}px` }, role: 'img', 'aria-label': `${etiqueta}${sub ? ' ' + sub : ''}` }, svg,
    h('div.ring-label', h('div', etiqueta, sub ? h('small', sub) : null)));
  alVerse(el, () => {
    arco.style.transition = reducirMovimiento() ? 'none' : 'stroke-dashoffset 1100ms cubic-bezier(.22,1,.36,1)';
    requestAnimationFrame(() => arco.setAttribute('stroke-dashoffset', String(c * (1 - p))));
  });
  return el;
}

/** Contador numérico animado. */
export function contador(el, valor, formato = (n) => String(Math.round(n)), ms = 900) {
  const fin = Number(valor) || 0;
  el.textContent = formato(fin);
  if (reducirMovimiento() || fin === 0) return;
  const t0 = performance.now();
  const paso = (t) => {
    const x = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - x, 4);
    el.textContent = formato(fin * e);
    if (x < 1) requestAnimationFrame(paso);
  };
  el.textContent = formato(0);
  requestAnimationFrame(paso);
}

// ---------------- Barra de navegación con título grande ----------------
/**
 * Crea la barra de navegación (vidrio) y el título grande que se contrae al hacer scroll.
 * @returns {{ navbar: HTMLElement, titulo: HTMLElement, enlazar: (vista:HTMLElement)=>void, setTitulo: Function }}
 */
export function encabezado({ titulo, eyebrow, izquierda = [], derecha = [], grande = true }) {
  const tituloNav = h('div.navbar-title', titulo);
  const navbar = h('header.navbar', { class: grande ? '' : 'always-title solid' },
    h('div.navbar-bar', h('div.navbar-left', izquierda), tituloNav, h('div.navbar-right', derecha)));
  const eyebrowEl = eyebrow ? h('div.eyebrow', eyebrow) : null;
  const h1 = h('h1', titulo);
  const large = grande ? h('div.large-title', eyebrowEl, h1) : null;
  return {
    navbar, titulo: large,
    setTitulo(t) { tituloNav.textContent = t; h1.textContent = t; },
    enlazar(vista) {
      const alScroll = () => {
        const y = vista.scrollTop;
        navbar.classList.toggle('scrolled', y > (grande ? 40 : 2));
        if (large && !reducirMovimiento()) {
          const s = y < 0 ? 1 + Math.min(0.08, -y / 600) : 1;
          large.style.transform = s !== 1 ? `scale(${s})` : '';
          large.style.opacity = y > 0 ? String(Math.max(0, 1 - y / 60)) : '';
        }
      };
      vista.addEventListener('scroll', alScroll, { passive: true });
      alScroll();
    },
  };
}

export function botonNav(nombreIcono, etiqueta, fn, { badge } = {}) {
  const b = h('button.nav-btn.ic', { type: 'button', 'aria-label': etiqueta, title: etiqueta }, h('span.icon-wrap', icon(nombreIcono), badge ? h('span.dot-badge', String(badge)) : null));
  b.addEventListener('click', fn);
  return b;
}

export function botonAtras(fn, texto = 'Atrás') {
  const b = h('button.nav-btn.back', { type: 'button', 'aria-label': texto }, icon('atras'), h('span', texto));
  b.addEventListener('click', fn);
  return b;
}

// ---------------- Filas deslizables ----------------
/**
 * @param {HTMLElement} contenido
 * @param {{izquierda?:Array<{texto, icono, clase, fn}>, derecha?:Array<{texto, icono, clase, fn}>}} acciones
 *   izquierda = acciones que se revelan al deslizar hacia la DERECHA (p. ej. Registrar pago)
 */
export function filaDeslizable(contenido, { izquierda = [], derecha = [] }) {
  const crear = (a) => {
    const b = h('button.row-action', { type: 'button', class: a.clase }, icon(a.icono), a.texto);
    b.addEventListener('click', (e) => { e.stopPropagation(); cerrar(); a.fn(); });
    return b;
  };
  const izq = h('div.swipe-left', izquierda.map(crear));
  const der = h('div.swipe-right', derecha.map(crear));
  const capa = h('div.swipe-content', contenido);
  const fila = h('div.swipe', h('div.swipe-actions', izq, der), capa);
  let x0 = 0, y0 = 0, dx = 0, base = 0, activo = false, decidido = false, horizontal = false;
  const anchoIzq = () => izq.offsetWidth, anchoDer = () => der.offsetWidth;
  const poner = (x, animar) => {
    capa.classList.toggle('animating', !!animar);
    capa.style.transform = x ? `translateX(${x}px)` : '';
    izq.style.visibility = x > 0 ? 'visible' : 'hidden';
    der.style.visibility = x < 0 ? 'visible' : 'hidden';
  };
  function cerrar() { base = 0; poner(0, true); }
  fila.cerrar = cerrar;
  poner(0);
  capa.addEventListener('touchstart', (e) => {
    document.querySelectorAll('.swipe').forEach((s) => s !== fila && s.cerrar?.());
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; activo = true; decidido = false; horizontal = false;
  }, { passive: true });
  capa.addEventListener('touchmove', (e) => {
    if (!activo) return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!decidido && (Math.abs(mx) > 8 || Math.abs(my) > 8)) { decidido = true; horizontal = Math.abs(mx) > Math.abs(my) * 1.2; }
    if (!horizontal) return;
    if (e.cancelable) e.preventDefault();
    dx = mx;
    let x = base + dx;
    if (x > 0 && !izquierda.length) x = 0;
    if (x < 0 && !derecha.length) x = 0;
    const lim = x > 0 ? anchoIzq() : anchoDer();
    if (Math.abs(x) > lim) x = Math.sign(x) * (lim + (Math.abs(x) - lim) / 3);
    poner(x);
  }, { passive: false });
  capa.addEventListener('touchend', () => {
    if (!activo || !horizontal) { activo = false; return; }
    activo = false;
    const x = base + dx;
    // Deslizamiento completo a la derecha = acción principal inmediata
    if (izquierda.length && x > Math.max(140, capa.offsetWidth * 0.5)) { vibrar('exito'); cerrar(); izquierda[0].fn(); return; }
    if (x > anchoIzq() / 2 && izquierda.length) { base = anchoIzq(); vibrar('seleccion'); }
    else if (x < -anchoDer() / 2 && derecha.length) { base = -anchoDer(); vibrar('seleccion'); }
    else base = 0;
    poner(base, true);
  });
  capa.addEventListener('click', (e) => { if (base !== 0) { e.preventDefault(); e.stopPropagation(); cerrar(); } }, true);
  return fila;
}

// ---------------- Pull to refresh ----------------
export function pullToRefresh(vista, alRefrescar) {
  const spin = h('div.ptr-spin', icon('refrescar'));
  const ind = h('div.ptr', { 'aria-hidden': 'true' }, spin);
  vista.prepend(ind);
  let y0 = null, d = 0, cargando = false;
  vista.addEventListener('touchstart', (e) => { if (vista.scrollTop <= 0 && !cargando) { y0 = e.touches[0].clientY; d = 0; } }, { passive: true });
  vista.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    d = Math.max(0, e.touches[0].clientY - y0);
    if (vista.scrollTop > 0) { y0 = null; return; }
    const p = Math.min(1, d / 90);
    spin.style.opacity = String(p);
    spin.style.transform = `translateY(${-50 + p * 60}px) scale(${0.6 + p * 0.4}) rotate(${d * 2}deg)`;
    if (d > 90 && !spin.dataset.listo) { spin.dataset.listo = '1'; vibrar('seleccion'); }
  }, { passive: true });
  const fin = async () => {
    if (y0 === null) return;
    y0 = null;
    delete spin.dataset.listo;
    if (d > 90) {
      cargando = true; ind.classList.add('loading');
      spin.style.transform = 'translateY(10px) scale(1)';
      try { await alRefrescar(); } finally {
        cargando = false; ind.classList.remove('loading');
        spin.style.transition = 'transform 300ms, opacity 300ms'; spin.style.opacity = '0'; spin.style.transform = 'translateY(-50px) scale(.6)';
        setTimeout(() => { spin.style.transition = ''; }, 320);
      }
    } else { spin.style.opacity = '0'; spin.style.transform = 'translateY(-50px) scale(.6)'; }
  };
  vista.addEventListener('touchend', fin);
  vista.addEventListener('touchcancel', fin);
}

// ---------------- Confeti sutil ----------------
export function confeti() {
  if (reducirMovimiento()) return;
  const c = h('canvas.confetti', { 'aria-hidden': 'true' });
  document.body.append(c);
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const colores = ['#0B6E4F', '#1E9E62', '#B8925A', '#E9CB98', '#CFE6DA'];
  const piezas = Array.from({ length: 90 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 11 - 4, r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3, w: 5 + Math.random() * 5, h: 8 + Math.random() * 6, c: colores[(Math.random() * colores.length) | 0],
  }));
  const t0 = performance.now();
  const paso = (t) => {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const vida = (t - t0) / 2200;
    for (const p of piezas) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - vida); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
    if (vida < 1) requestAnimationFrame(paso); else c.remove();
  };
  requestAnimationFrame(paso);
}

/** Marca de éxito que se dibuja trazo a trazo. */
export function marcaExito(titulo, texto) {
  const svg = h('svg', { viewBox: '0 0 84 84', class: 'success-mark', 'aria-hidden': 'true' },
    h('circle', { svg: true, cx: 42, cy: 42, r: 38 }), h('path', { svg: true, d: 'M26 43l11 11 21-23' }));
  return h('div.success-wrap', svg, h('h2', titulo), texto ? h('p', texto) : null);
}

/**
 * Fila de ajustes con la etiqueta a la izquierda y el control a la derecha (estilo Ajustes de iOS).
 * El control conserva su nombre accesible por la etiqueta visible.
 * @returns {HTMLElement & { setError: (msg?:string)=>void }}
 */
export function filaCampo(etiqueta, control, { sufijo, col = false } = {}) {
  const id = control.id || `campo-${++idCampo}`;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName)) { control.id = id; control.removeAttribute('aria-label'); }
  const err = h('div.fr-error', { role: 'alert', hidden: true });
  const lab = /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName) ? h('label', { for: id }, etiqueta) : h('span.fr-label', etiqueta);
  const f = h('div.field-row', { class: col ? 'col' : '' }, lab, h('div.fr-ctl', control, sufijo ? h('span.suffix-txt', sufijo) : null), err);
  f.setError = (msg) => {
    err.textContent = msg ?? '';
    err.hidden = !msg;
    f.classList.toggle('has-error', !!msg);
    control.setAttribute?.('aria-invalid', msg ? 'true' : 'false');
  };
  return f;
}

export function listaKV(pares, { total } = {}) {
  return h('div.list', pares.filter(Boolean).map(([k, v, cls]) => h('div.kv', { class: cls ?? '' }, h('span.k', k), h('span.v', v))),
    total ? h('div.kv.total', h('span.k', total[0]), h('span.v', total[1])) : null);
}

export { vaciar };
