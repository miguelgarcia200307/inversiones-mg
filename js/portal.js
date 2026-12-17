// Portal del cliente (solo lectura). Usa únicamente la RPC pública portal_cliente con el token del hash.
// No inicia sesión, no guarda nada y nunca muestra tasas, ganancias ni rendimiento.
// Diseño: encabezado esmeralda con luces y filetes, tarjeta del crédito tipo tarjeta bancaria,
// línea de tiempo de cuotas y animaciones que respetan "reducir movimiento".
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { h, vaciar, svgDe } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { confeti } from './ui/components.js';
import { cop, fechaCorta, fechaLarga, relativa, primerNombre, plural, diffDias, horaBogota } from './core/format.js';
import { FRECUENCIAS } from './core/schedule.js';
import { enlaceWhatsApp } from './core/templates.js';

const raiz = document.getElementById('portal');
const reducir = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FREC = Object.fromEntries(FRECUENCIAS.map((f) => [f.id, f]));
const LOGO = './assets/logo-mark.svg';

let datos = null;
let tabActiva = 0;
let cargadoAt = null;
let observador = null;
const limpiezas = [];

// ------------------------------------------------------------------
// Datos
// ------------------------------------------------------------------
function token() {
  const m = /(?:^|[#&])t=([A-Za-z0-9_-]{43,64})(?:&|$)/.exec(location.hash);
  return m ? m[1] : null;
}

async function cargar(t) {
  const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/portal_cliente`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ p_token: t }),
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

const num = (v) => Number(v || 0);
const saldoCuota = (q) => Math.max(0, num(q.valor) - num(q.pagado));

function estadoCuota(q, hoy) {
  if (q.estado === 'pagada') return 'pagada';
  const d = diffDias(hoy, q.fecha);
  if (d < 0) return 'vencida';
  if (d === 0) return 'hoy';
  return num(q.pagado) > 0 ? 'parcial' : 'pendiente';
}

/** Resumen de un crédito para pintar (sin cálculos financieros: solo lo que ya trae el portal). */
function analizar(cr, hoy) {
  const activo = cr.estado === 'activo';
  const cuotas = [...cr.cuotas].sort((a, b) => a.numero - b.numero);
  const pagadas = cuotas.filter((q) => q.estado === 'pagada').length;
  const pendientes = cuotas.filter((q) => q.estado !== 'pagada');
  const vencidas = activo ? pendientes.filter((q) => diffDias(hoy, q.fecha) < 0) : [];
  const proxima = activo ? pendientes.find((q) => diffDias(hoy, q.fecha) >= 0) ?? null : null;
  const totalVencido = vencidas.reduce((s, q) => s + saldoCuota(q) + num(q.mora), 0);
  const pagado = cuotas.reduce((s, q) => s + num(q.pagado), 0);
  const estado = !activo ? cr.estado : vencidas.length ? 'vencido' : proxima && diffDias(hoy, proxima.fecha) === 0 ? 'hoy' : 'al_dia';
  return { activo, cuotas, pagadas, pendientes, vencidas, proxima, totalVencido, pagado, estado, avance: cr.num_cuotas ? pagadas / cr.num_cuotas : 0 };
}

// ------------------------------------------------------------------
// Piezas visuales
// ------------------------------------------------------------------

/** Filetes tipo billete: ondas finas generadas (SVG propio, solo números). */
function guilloche(lineas = 14, alto = 240) {
  let paths = '';
  for (let k = 0; k < lineas; k++) {
    let d = '';
    for (let x = -20; x <= 420; x += 10) {
      const y = 20 + k * (alto / lineas) + Math.sin(x / 38 + k * 0.55) * 16 + Math.sin(x / 91 + k) * 9;
      d += `${x === -20 ? 'M' : 'L'}${x} ${y.toFixed(1)}`;
    }
    paths += `<path d="${d}"/>`;
  }
  return svgDe(`<svg class="p-guilloche" viewBox="0 0 400 ${alto + 40}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${paths}</svg>`);
}

let idGrad = 0;
/** Anillo de avance con degradado menta → dorado. */
function anillo(p, centro, sub) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const id = `pg${++idGrad}`;
  const svg = svgDe(`<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7FD8B4"/><stop offset="1" stop-color="#F1D9AE"/></linearGradient></defs>
    <circle class="track" cx="50" cy="50" r="${r}"/>
    <circle class="prog" cx="50" cy="50" r="${r}" stroke="url(#${id})" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${c.toFixed(2)}" style="--off:${(c * (1 - Math.min(1, Math.max(0, p)))).toFixed(2)}"/>
  </svg>`);
  return h('div.p-ring', svg, h('div.c', centro, h('span', sub)));
}

/**
 * Número que sube contando al aparecer. Lectores de pantalla leen solo el valor final.
 * @param {number} valor @param {'cop'|'pct'|'int'} tipo
 */
function contador(valor, tipo = 'cop', clase = 'span') {
  const fmt = (v) => (tipo === 'cop' ? cop(Math.round(v)) : tipo === 'pct' ? `${Math.round(v)} %` : String(Math.round(v)));
  const vis = h('span', { 'aria-hidden': 'true', dataset: { cuenta: String(valor), tipo } }, fmt(reducir() ? valor : 0));
  return h(clase, h('span.sr-only', fmt(valor)), vis);
}

function animarCuentas(el) {
  for (const n of el.querySelectorAll('[data-cuenta]')) {
    if (n.dataset.hecho) continue;
    n.dataset.hecho = '1';
    const fin = Number(n.dataset.cuenta);
    const tipo = n.dataset.tipo;
    const fmt = (v) => (tipo === 'cop' ? cop(Math.round(v)) : tipo === 'pct' ? `${Math.round(v)} %` : String(Math.round(v)));
    if (reducir() || !fin) { n.textContent = fmt(fin); continue; }
    const dur = 1300;
    const t0 = performance.now() + 150;
    const paso = (t) => {
      const x = Math.min(1, Math.max(0, (t - t0) / dur));
      const e = 1 - Math.pow(1 - x, 4);
      n.textContent = fmt(fin * e);
      if (x < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
}

/** Aparición al hacer scroll (.rv → .in) y conteo de números. */
function observar(contenedor) {
  observador?.disconnect();
  const activar = (el) => { el.classList.add('in'); animarCuentas(el); };
  if (!('IntersectionObserver' in window)) { contenedor.querySelectorAll('.rv').forEach(activar); return; }
  observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { activar(e.target); observador.unobserve(e.target); }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
  contenedor.querySelectorAll('.rv:not(.in)').forEach((el) => observador.observe(el));
}

/** Inclinación 3D de la tarjeta con el puntero (solo con mouse o trackpad). */
function inclinar(card) {
  if (reducir() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    card.classList.add('tilt');
    card.style.setProperty('--rx', `${((0.5 - y) * 7).toFixed(2)}deg`);
    card.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(2)}deg`);
    card.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    card.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  });
  card.addEventListener('pointerleave', () => {
    card.classList.remove('tilt');
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  });
}

/** Contenido plegable con altura animada. */
function plegable(boton, contenido, { alAbrir } = {}) {
  const fold = h('div.p-fold', h('div', contenido));
  boton.setAttribute('aria-expanded', 'false');
  boton.addEventListener('click', () => {
    const abrir = !fold.classList.contains('open');
    fold.classList.toggle('open', abrir);
    boton.setAttribute('aria-expanded', String(abrir));
    alAbrir?.(abrir);
    if (abrir) setTimeout(() => observar(raiz), 30);
  });
  return fold;
}

function saludo() {
  const hr = horaBogota();
  return hr < 12 ? 'Buenos días' : hr < 19 ? 'Buenas tardes' : 'Buenas noches';
}

const nombreFrec = (cr) => FREC[cr.frecuencia]?.nombre.toLowerCase() ?? '';

// ------------------------------------------------------------------
// Encabezado
// ------------------------------------------------------------------
function encabezado(d, infos) {
  const nombre = primerNombre(d.cliente?.nombre) || 'Hola';
  const negocio = d.negocio?.nombre ?? 'Inversiones MG';
  const activos = infos.filter((x) => x.a.activo);
  const conMora = activos.some((x) => x.a.vencidas.length);

  const refrescar = h('button.p-iconbtn', { type: 'button', 'aria-label': 'Actualizar', title: 'Actualizar', onclick: () => recargar(refrescar) }, icon('refrescar'));
  const marca = h('div.p-brand.rv', h('img', { src: LOGO, alt: '', width: 40, height: 40 }),
    h('div', h('div.n', negocio), h('div.s', icon('candado'), 'Portal del cliente · consulta segura')), refrescar);

  const sub = activos.length
    ? `${activos.length === 1 ? 'Este es tu crédito' : `Tienes ${plural(activos.length, 'crédito activo', 'créditos activos')}`} al ${fechaLarga(d.hoy)}.`
    : 'No tienes pagos pendientes con nosotros.';
  const saludoEl = h('div.p-saludo',
    h('div.k.rv', { style: { '--d': '60ms' } }, saludo()),
    h('h1.rv', { style: { '--d': '120ms' } }, nombre),
    h('p.rv', { style: { '--d': '180ms' } }, sub));

  let tarjeta;
  if (!activos.length) {
    const pagados = infos.filter((x) => x.cr.estado === 'finalizado').length;
    tarjeta = h('div.p-glass.rv', { style: { '--d': '260ms' } },
      h('div.p-trofeo', icon('trofeo')),
      h('div.grow',
        h('div.k', icon('destello'), '¡Estás al día!'),
        h('div', { style: { font: '600 18px/24px var(--font)', marginTop: '4px' } }, pagados ? `Pagaste ${plural(pagados, 'crédito', 'créditos')} por completo` : 'Sin créditos activos'),
        h('div.m', 'Gracias por tu cumplimiento. Aquí puedes ver tu historial.')));
  } else if (conMora) {
    const venc = activos.flatMap((x) => x.a.vencidas);
    const total = activos.reduce((s, x) => s + x.a.totalVencido, 0);
    const mora = activos.reduce((s, x) => s + num(x.cr.mora_pendiente), 0);
    const masVieja = venc.reduce((m, q) => (q.fecha < m ? q.fecha : m), venc[0].fecha);
    const dias = -diffDias(d.hoy, masVieja);
    tarjeta = h('div.p-glass.vencido.rv', { style: { '--d': '260ms' } },
      h('div.grow',
        h('div.k', h('span.p-dot'), 'Tienes pagos vencidos'),
        contador(total, 'cop', 'div.v'),
        h('div.m', `${plural(venc.length, 'cuota vencida', 'cuotas vencidas')}${mora > 0 ? ` · incluye ${cop(mora)} de mora` : ''}`)),
      h('div.p-cuenta', h('b', String(dias)), h('span', dias === 1 ? 'día tarde' : 'días tarde')));
  } else if (activos.some((x) => x.a.proxima)) {
    const prox = activos.filter((x) => x.a.proxima).sort((p, q) => (p.a.proxima.fecha < q.a.proxima.fecha ? -1 : 1))[0];
    const q = prox.a.proxima;
    const dias = diffDias(d.hoy, q.fecha);
    const varios = activos.length > 1;
    tarjeta = h(`div.p-glass.rv${dias === 0 ? '.hoy' : ''}`, { style: { '--d': '260ms' } },
      h('div.grow',
        h('div.k', h('span.p-dot'), dias === 0 ? 'Tu cuota vence hoy' : 'Tu próximo pago'),
        contador(saldoCuota(q), 'cop', 'div.v'),
        h('div.m', `${fechaLarga(q.fecha)} · cuota\u00a0${q.numero}\u00a0de\u00a0${prox.cr.num_cuotas}${varios ? ` · ${prox.cr.nombre}` : ''}`)),
      dias === 0
        ? h('div.p-cuenta', icon('reloj'), h('span', 'Hoy'))
        : h('div.p-cuenta', h('b', String(dias)), h('span', dias === 1 ? 'día' : 'días')));
  }

  const hero = h(`header.p-hero${conMora ? '.mora' : ''}`,
    h('span.p-orb.o1', { 'aria-hidden': 'true' }), h('span.p-orb.o2', { 'aria-hidden': 'true' }), h('span.p-orb.o3', { 'aria-hidden': 'true' }),
    guilloche(12, 300),
    h('div.p-hero-in', marca, saludoEl, tarjeta));

  // Barra compacta que aparece al bajar
  const refrescar2 = h('button.p-iconbtn', { type: 'button', 'aria-label': 'Actualizar', title: 'Actualizar', onclick: () => recargar(refrescar2) }, icon('refrescar'));
  const top = h('div.p-top', { role: 'region', 'aria-label': 'Barra superior', 'aria-hidden': 'true' },
    h('div.p-top-in', h('img', { src: LOGO, alt: '', width: 28, height: 28 }), h('div.t', `${nombre} · ${negocio}`), h('div', { style: { marginLeft: 'auto' } }, refrescar2)));
  refrescar2.tabIndex = -1;
  return { hero, top };
}

// ------------------------------------------------------------------
// Tarjeta y detalle de un crédito
// ------------------------------------------------------------------
function chipEstado(a) {
  const t = { vencido: 'Pago vencido', hoy: 'Vence hoy', al_dia: 'Al día', finalizado: 'Pagado', renovado: 'Renovado' }[a.estado] ?? 'Activo';
  return h(`span.p-chip.${a.activo ? a.estado : 'fin'}`, h('i'), t);
}

function tarjetaCredito(cr, a) {
  const pct = Math.round(a.avance * 100);
  const mostrarSaldo = a.activo && cr.saldo_pendiente != null;
  let principal;
  if (mostrarSaldo) {
    principal = h('div.grow',
      h('div.k', 'Saldo pendiente'),
      contador(num(cr.saldo_pendiente), 'cop', 'div.v'),
      h('div.m', cr.total != null ? `de ${cop(cr.total)} en total` : `${plural(a.pendientes.length, 'cuota por pagar', 'cuotas por pagar')}`),
      h('div.p-bar', { style: { '--p': String(a.avance) } }, h('i')));
  } else if (!a.activo) {
    const pagadoTotal = a.pagado;
    principal = h('div.grow',
      h('div.k', cr.estado === 'renovado' ? 'Crédito renovado' : 'Pagaste en total'),
      cr.estado === 'renovado' ? h('div.v', { style: { fontSize: '24px' } }, 'Continúa en uno nuevo') : contador(pagadoTotal, 'cop', 'div.v'),
      h('div.m', `${cr.num_cuotas} cuotas de ${cop(cr.valor_cuota)}`));
  } else {
    principal = h('div.grow',
      h('div.k', 'Cuotas pagadas'),
      h('div.v', `${a.pagadas} de ${cr.num_cuotas}`),
      h('div.m', `${plural(a.pendientes.length, 'cuota por pagar', 'cuotas por pagar')}`),
      h('div.p-bar', { style: { '--p': String(a.avance) } }, h('i')));
  }

  const card = h(`article.p-card.rv${a.activo ? '' : '.fin'}`, { 'aria-label': `${cr.nombre}, ${pct} % pagado` },
    guilloche(10, 220), h('span.p-glare'), h('span.p-shine'),
    h('div.p-card-top', h('span.p-chipcard', { 'aria-hidden': 'true' }),
      h('div.grow', h('h2.n', cr.nombre), h('div.s', `Desde el ${fechaLarga(cr.fecha_inicio)}`)), chipEstado(a)),
    h('div.p-card-mid',
      anillo(a.avance, contador(pct, 'pct', 'b'), `${a.pagadas} de ${cr.num_cuotas}`),
      principal),
    h('div.p-card-foot',
      h('span.p-codigo', String(cr.codigo ?? '').replace('-', ' · ')),
      h('span', `${cop(cr.valor_cuota)} ${nombreFrec(cr)}`)));
  inclinar(card);
  return card;
}

function datosClave(cr, a) {
  const tiles = [];
  const tile = (ic, tono, k, v, m) => tiles.push(h('div.p-tile', h(`div.i${tono ? `.${tono}` : ''}`, icon(ic)), h('div.k', k), v, m ? h('div.m', m) : null));
  if (cr.monto != null) tile('billetera', '', 'Valor prestado', contador(num(cr.monto), 'cop', 'div.v'));
  if (cr.total != null) tile('documento', 'g', 'Total a pagar', contador(num(cr.total), 'cop', 'div.v'), `${cr.num_cuotas} cuotas`);
  if (a.activo && cr.saldo_pendiente != null) tile('dobleCheck', 's', 'Ya pagaste', contador(a.pagado, 'cop', 'div.v'), plural(a.pagadas, 'cuota completa', 'cuotas completas'));
  if (a.proxima) tile('calendario', '', 'Próxima cuota', h('div.v', fechaCorta(a.proxima.fecha)), `${cop(saldoCuota(a.proxima))} · ${relativa(a.proxima.fecha, datos.hoy)}`);
  tile('reloj', 'g', 'Frecuencia', h('div.v', FREC[cr.frecuencia]?.nombre ?? ''), `${cop(cr.valor_cuota)} por cuota`);
  return h('div.p-tiles.rv', { style: { '--d': '80ms' } }, tiles);
}

function filaCuota(q, i, cr, a, hoy) {
  let est = estadoCuota(q, hoy);
  if (!a.activo && est !== 'pagada') est = 'cerrada';
  const esProx = a.proxima && q.numero === a.proxima.numero && est !== 'hoy';
  const saldo = saldoCuota(q);
  let meta;
  let nodo = String(q.numero);
  let tag = null;
  if (est === 'pagada') { meta = `Pagada · vencía el ${fechaCorta(q.fecha)}`; nodo = icon('check'); }
  else if (est === 'cerrada') meta = cr.estado === 'renovado' ? 'Incluida en la renovación' : fechaCorta(q.fecha);
  else if (est === 'vencida') { meta = `Venció ${relativa(q.fecha, hoy)}${num(q.mora) > 0 ? ` · mora ${cop(q.mora)}` : ''}`; nodo = '!'; tag = 'Vencida'; }
  else if (est === 'hoy') { meta = `Vence hoy, ${fechaCorta(q.fecha)}`; tag = 'Hoy'; }
  else meta = `${fechaLarga(q.fecha)} · ${relativa(q.fecha, hoy)}`;

  const parcial = est !== 'pagada' && num(q.pagado) > 0;
  const fr = parcial ? num(q.pagado) / num(q.valor) : 0;
  if (esProx) tag = 'Próxima';
  const clases = [est === 'cerrada' ? 'pendiente' : est, parcial && est === 'parcial' ? 'parcial' : '', esProx ? 'proxima' : ''].filter(Boolean).join('.');
  const nodoEl = h('span.p-node', { 'aria-hidden': 'true' }, parcial && est === 'parcial' ? h('span', String(q.numero)) : nodo,
    esProx || est === 'vencida' || est === 'hoy' ? h('i') : null);
  return h(`div.p-q.${clases}`, { role: 'listitem', style: { '--i': String(Math.min(i, 12)), '--f': fr.toFixed(3) } },
    nodoEl,
    h('div', { style: { minWidth: 0 } },
      h('div.t', `Cuota ${q.numero}`, tag ? h('span.p-tag', tag) : null),
      h('div.m', meta),
      parcial ? h('div', h('div.m', `Abonaste ${cop(q.pagado)} · faltan ${cop(saldo)}`), h('div.p-mini', h('i'))) : null),
    h('div.val', h('span', cop(est === 'pagada' ? q.valor : parcial ? saldo : q.valor)), parcial ? h('small', 'por pagar') : null));
}

function planDePagos(cr, a, hoy) {
  const filas = a.cuotas.map((q, i) => filaCuota(q, i, cr, a, hoy));
  // Planes largos: se muestran hasta unas cuotas después de la próxima; el resto se despliega
  const idx = a.proxima ? a.cuotas.indexOf(a.proxima) : a.vencidas.length ? a.cuotas.indexOf(a.vencidas[a.vencidas.length - 1]) : a.cuotas.length;
  const corte = Math.max(6, idx + 3);
  const lista = h('div.p-tl.rv', { role: 'list', 'aria-label': 'Cuotas del plan' }, filas.slice(0, corte));
  const partes = [lista];
  if (filas.length > corte) {
    const resto = filas.slice(corte);
    const btn = h('button.p-more', { type: 'button' }, `Ver ${plural(resto.length, 'cuota más', 'cuotas más')}`, icon('abajo'));
    const fold = plegable(btn, h('div.p-tl.rv', { role: 'list', style: { marginTop: '8px' } }, resto),
      { alAbrir: (ab) => { btn.firstChild.textContent = ab ? 'Ver menos ' : `Ver ${plural(resto.length, 'cuota más', 'cuotas más')}`; } });
    partes.push(fold, btn);
  }
  return h('section', { 'aria-label': 'Plan de pagos' },
    h('div.p-sec-t.rv', h('h2', 'Tu plan de pagos'), h('span.x', `${a.pagadas} de ${cr.num_cuotas} pagadas`)),
    partes);
}

function pagosRecibidos(cr) {
  if (!cr.pagos?.length) return null;
  const fila = (p) => h('div.p-pago', h('span.i', icon('check')),
    h('div.grow', h('div.t', 'Pago recibido'), h('div.m', fechaLarga(p.fecha))), h('span.v', `+${cop(p.valor)}`));
  const primeros = cr.pagos.slice(0, 3).map(fila);
  const caja = h('div.p-pagos.rv', primeros);
  if (cr.pagos.length > 3) {
    const btn = h('button.p-more', { type: 'button' }, `Ver todos (${cr.pagos.length})`, icon('abajo'));
    caja.append(plegable(btn, cr.pagos.slice(3).map(fila), { alAbrir: (ab) => { btn.firstChild.textContent = ab ? 'Ver menos ' : `Ver todos (${cr.pagos.length})`; } }), btn);
  }
  const total = cr.pagos.reduce((s, p) => s + num(p.valor), 0);
  return h('section', { 'aria-label': 'Pagos recibidos' },
    h('div.p-sec-t.rv', h('h2', 'Pagos recibidos'), h('span.x', `${cop(total)} en ${plural(cr.pagos.length, 'pago', 'pagos')}`)),
    caja);
}

function alertaMora(cr, a) {
  if (!a.vencidas.length) return null;
  return h('div.p-alerta.rv', { role: 'note' }, icon('alerta'),
    h('div', h('strong', `Tienes ${plural(a.vencidas.length, 'cuota vencida', 'cuotas vencidas')} por ${cop(a.totalVencido)}`),
      num(cr.mora_pendiente) > 0 ? `Incluye ${cop(cr.mora_pendiente)} de recargo por mora, que sigue sumando cada día de atraso.` : 'Ponte al día para evitar recargos.'));
}

function panelCredito(cr, hoy) {
  const a = analizar(cr, hoy);
  return h('div.p-panel', tarjetaCredito(cr, a), alertaMora(cr, a), datosClave(cr, a), planDePagos(cr, a, hoy), pagosRecibidos(cr));
}

// ------------------------------------------------------------------
// Varios créditos: pestañas con indicador deslizante
// ------------------------------------------------------------------
function pestanas(creditos, hoy) {
  const zona = h('div', { id: 'p-panel', role: 'tabpanel' });
  const ind = h('span.p-tab-ind', { 'aria-hidden': 'true' });
  const botones = creditos.map((cr, i) => h('button.p-tab', {
    type: 'button', role: 'tab', id: `p-tab-${i}`, 'aria-controls': 'p-panel', 'aria-selected': String(i === tabActiva), tabIndex: i === tabActiva ? 0 : -1,
    onclick: () => elegir(i),
    onkeydown: (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + creditos.length) % creditos.length;
      elegir(j); botones[j].focus();
    },
  }, cr.nombre, h('span.c', cr.codigo)));
  const barra = h('div.p-tabs.rv', { role: 'tablist', 'aria-label': 'Tus créditos' }, ind, botones);

  function mover() {
    const b = botones[tabActiva];
    if (!b) return;
    ind.style.width = `${b.offsetWidth}px`;
    ind.style.transform = `translateX(${b.offsetLeft}px)`;
    // Solo desplaza la barra de pestañas (nunca la página)
    const izq = b.offsetLeft - 24;
    if (izq < barra.scrollLeft || b.offsetLeft + b.offsetWidth > barra.scrollLeft + barra.clientWidth) barra.scrollTo({ left: Math.max(0, izq), behavior: reducir() ? 'auto' : 'smooth' });
  }
  function elegir(i, inicial = false) {
    tabActiva = i;
    botones.forEach((b, j) => { b.setAttribute('aria-selected', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    zona.setAttribute('aria-labelledby', `p-tab-${i}`);
    vaciar(zona).append(panelCredito(creditos[i], hoy));
    mover();
    if (!inicial) observar(raiz);
  }
  if (tabActiva >= creditos.length) tabActiva = 0;
  elegir(tabActiva, true);
  requestAnimationFrame(mover);
  const alRedimensionar = () => mover();
  addEventListener('resize', alRedimensionar);
  limpiezas.push(() => removeEventListener('resize', alRedimensionar));
  return [barra, zona];
}

// ------------------------------------------------------------------
// Créditos anteriores (pagados o renovados)
// ------------------------------------------------------------------
function anteriores(creditos, hoy) {
  if (!creditos.length) return null;
  const items = creditos.map((cr) => {
    const fin = cr.estado === 'finalizado';
    const btn = h('button.p-hecho-h', { type: 'button' },
      h('span.i', icon(fin ? 'trofeo' : 'renovar')),
      h('span.grow', h('span.t', { style: { display: 'block' } }, cr.nombre),
        h('span.m', { style: { display: 'block' } }, `${fin ? 'Pagado por completo' : 'Renovado'} · ${cr.num_cuotas} cuotas de ${cop(cr.valor_cuota)}`)),
      icon('abajo'));
    let pintado = false;
    const cuerpo = h('div');
    const fold = plegable(btn, cuerpo, { alAbrir: (ab) => { if (ab && !pintado) { pintado = true; cuerpo.append(panelCredito(cr, hoy)); } } });
    return h('div.p-hecho.rv', btn, fold);
  });
  return h('section', { 'aria-label': 'Créditos anteriores' },
    h('div.p-sec-t.rv', h('h2', 'Créditos anteriores'), h('span.x', plural(creditos.length, 'crédito', 'créditos'))),
    items);
}

// ------------------------------------------------------------------
// Pie y contacto
// ------------------------------------------------------------------
function pie(d) {
  const hora = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' }).format(cargadoAt ?? new Date());
  return h('footer.p-pie.rv',
    h('span.p-seguro', icon('candado'), 'Consulta segura · solo lectura'),
    h('div', `Actualizado hoy a las ${hora}`),
    h('div', 'Si ves algo que no coincide, escríbenos.'),
    h('img', { src: LOGO, alt: '', width: 28, height: 28 }),
    h('div', { style: { fontWeight: 600 } }, d.negocio?.nombre ?? 'Inversiones MG'));
}

function contacto(d) {
  const tel = d.negocio?.telefono;
  if (!tel) return null;
  const msg = `Hola, soy ${d.cliente?.nombre ?? ''}. Tengo una consulta sobre mi plan de pagos.`;
  return h('nav.p-dock', { 'aria-label': 'Contacto' },
    h('a.wa', { href: enlaceWhatsApp(tel, msg), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp'), 'Escríbenos por WhatsApp'),
    h('a.tel', { href: `tel:${String(tel).replace(/[^\d+]/g, '')}`, 'aria-label': 'Llamar', title: 'Llamar' }, icon('telefono')));
}

// ------------------------------------------------------------------
// Pintado
// ------------------------------------------------------------------
function pintar(d, { primera = true } = {}) {
  limpiezas.splice(0).forEach((f) => f());
  vaciar(raiz);
  raiz.removeAttribute('aria-busy');
  document.title = `Plan de pagos · ${d.negocio?.nombre ?? 'Inversiones MG'}`;

  const ordenados = [...d.creditos];
  const infos = ordenados.map((cr) => ({ cr, a: analizar(cr, d.hoy) }));
  const activos = ordenados.filter((c) => c.estado === 'activo');
  const viejos = ordenados.filter((c) => c.estado !== 'activo');
  const { hero, top } = encabezado(d, infos);

  const main = h(`main.p-main${activos.length ? '' : '.sin-activos'}`, { id: 'contenido' });
  if (!activos.length) hero.classList.add('solo');
  if (activos.length > 1) main.append(...pestanas(activos, d.hoy));
  else if (activos.length === 1) main.append(panelCredito(activos[0], d.hoy));
  else if (!viejos.length) main.append(h('div.p-tile.rv', { style: { textAlign: 'center', padding: '28px 20px' } }, h('div.v', 'Aún no hay créditos'), h('div.m', 'Cuando tengas uno, aquí verás su plan de pagos.')));
  main.append(...[anteriores(viejos, d.hoy), pie(d)].filter(Boolean));

  raiz.append(top, hero, main);
  const dock = contacto(d);
  if (dock) raiz.append(dock);

  // Abre el primer crédito anterior si no hay activos
  if (!activos.length && viejos.length) main.querySelector('.p-hecho-h')?.click();

  observar(raiz);
  efectosScroll(hero, top, dock);
  if (primera && !activos.length && viejos.some((c) => c.estado === 'finalizado')) setTimeout(confeti, 900);
}

/** Paralaje del encabezado, barra compacta y barra de contacto que se esconde al bajar rápido. */
function efectosScroll(hero, top, dock) {
  let ultimo = scrollY;
  let pendiente = false;
  const actualizar = () => {
    pendiente = false;
    const y = scrollY;
    if (!reducir()) hero.style.setProperty('--sy', String(Math.min(400, Math.max(0, y))));
    const ver = y > hero.offsetHeight - 70;
    top.classList.toggle('visible', ver);
    top.setAttribute('aria-hidden', String(!ver));
    if (dock) {
      const bajando = y > ultimo + 6 && y > 200;
      const subiendo = y < ultimo - 6;
      const alFinal = innerHeight + y >= document.documentElement.scrollHeight - 40;
      if (bajando && !alFinal) dock.classList.add('oculto');
      else if (subiendo || alFinal) dock.classList.remove('oculto');
    }
    ultimo = y;
  };
  const alScroll = () => { if (!pendiente) { pendiente = true; requestAnimationFrame(actualizar); } };
  addEventListener('scroll', alScroll, { passive: true });
  limpiezas.push(() => removeEventListener('scroll', alScroll));
  actualizar();
}

// ------------------------------------------------------------------
// Estados: enlace inválido y sin conexión
// ------------------------------------------------------------------
function pantallaEstado({ titulo, texto, logo = true, ic, boton }) {
  limpiezas.splice(0).forEach((f) => f());
  vaciar(raiz);
  raiz.removeAttribute('aria-busy');
  raiz.append(h('main.p-estado',
    h('span.p-orb.o1', { 'aria-hidden': 'true' }), h('span.p-orb.o2', { 'aria-hidden': 'true' }), guilloche(14, 600),
    h('div.p-estado-card',
      logo ? h('img', { src: LOGO, alt: '', width: 72, height: 72 }) : h('div.ic', icon(ic)),
      h('h1', titulo), h('p', texto), boton ?? null)));
}

function noDisponible() {
  document.title = 'Enlace no disponible';
  pantallaEstado({ titulo: 'Enlace no disponible', texto: 'Este enlace ya no está activo o no es correcto. Pide a quien te prestó un enlace nuevo para consultar tu plan de pagos.' });
}

function errorRed() {
  document.title = 'Sin conexión';
  const btn = h('button', { type: 'button', onclick: () => { btn.disabled = true; iniciar(); } }, icon('refrescar'), 'Reintentar');
  pantallaEstado({ titulo: 'No se pudo cargar tu plan', texto: 'Revisa tu conexión a internet e inténtalo de nuevo.', logo: false, ic: 'sinConexion', boton: btn });
}

// ------------------------------------------------------------------
// Ciclo de vida
// ------------------------------------------------------------------
async function recargar(boton) {
  const t = token();
  if (!t || boton?.classList.contains('girando')) return;
  boton?.classList.add('girando');
  try {
    const d = await cargar(t);
    if (!d || !Array.isArray(d.creditos)) { noDisponible(); return; }
    datos = d; cargadoAt = new Date();
    const y = scrollY;
    pintar(d, { primera: false });
    scrollTo(0, y);
  } catch (e) {
    console.warn('Portal: no se pudo actualizar', e.message);
    boton?.classList.remove('girando');
  }
}

async function iniciar() {
  const t = token();
  if (!t) { noDisponible(); return; }
  try {
    const d = await cargar(t);
    if (!d || !Array.isArray(d.creditos)) { noDisponible(); return; }
    datos = d; cargadoAt = new Date();
    pintar(d);
  } catch (e) {
    console.warn('Portal: no se pudo cargar', e.message);
    errorRed();
  }
}

// Al volver a la pestaña después de un rato, se actualiza sola
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && datos && cargadoAt && Date.now() - cargadoAt.getTime() > 60_000) recargar();
});
window.addEventListener('hashchange', () => { tabActiva = 0; iniciar(); });
iniciar();
