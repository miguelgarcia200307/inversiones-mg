// Portal del cliente (solo lectura). Usa únicamente la RPC pública portal_cliente con el token del hash.
// No inicia sesión, no guarda nada y nunca muestra tasas, ganancias ni rendimiento.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { h, vaciar } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { barra, pill } from './ui/components.js';
import { cop, fechaCorta, fechaLarga, relativa, primerNombre, plural, diffDias } from './core/format.js';
import { enlaceWhatsApp } from './core/templates.js';

const raiz = document.getElementById('portal');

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

function noDisponible() {
  document.title = 'Enlace no disponible';
  vaciar(raiz);
  raiz.append(h('div.empty', { style: { minHeight: '70dvh', justifyContent: 'center' } },
    h('img', { src: './assets/logo-mark.svg', alt: '', width: 72, height: 72, style: { marginBottom: '8px' } }),
    h('h1', 'Enlace no disponible'),
    h('p', 'Este enlace ya no está activo o no es correcto. Pide a quien te prestó un enlace nuevo para consultar tu plan de pagos.')));
}

function errorRed(reintentar) {
  vaciar(raiz);
  raiz.append(h('div.empty', { style: { minHeight: '70dvh', justifyContent: 'center' } },
    h('h1', 'No se pudo cargar tu plan'),
    h('p', 'Revisa tu conexión a internet e inténtalo de nuevo.'),
    h('button.btn', { type: 'button', onclick: reintentar }, icon('refrescar'), 'Reintentar')));
}

function estadoCuota(q, hoy) {
  if (q.estado === 'pagada') return 'pagada';
  const d = diffDias(hoy, q.fecha);
  if (d < 0) return 'vencida';
  if (d === 0) return 'hoy';
  return Number(q.pagado) > 0 ? 'parcial' : 'pendiente';
}

function tarjetaCredito(cr, hoy) {
  const activo = cr.estado === 'activo';
  const pagadas = cr.cuotas.filter((q) => q.estado === 'pagada').length;
  const pendientes = cr.cuotas.filter((q) => q.estado !== 'pagada');
  const proxima = activo ? pendientes[0] : null;
  const vencidas = activo ? pendientes.filter((q) => diffDias(hoy, q.fecha) < 0) : [];
  const partes = [];

  // Próxima cuota destacada
  if (proxima) {
    const est = estadoCuota(proxima, hoy);
    const saldo = Number(proxima.valor) - Number(proxima.pagado);
    const totalVencido = vencidas.reduce((s, q) => s + Number(q.valor) - Number(q.pagado) + Number(q.mora || 0), 0);
    partes.push(h('div.proxima', { class: est === 'vencida' ? 'vencida' : '' },
      h('div.k', est === 'vencida' ? 'Tienes cuotas vencidas' : est === 'hoy' ? 'Tu cuota vence hoy' : 'Próxima cuota'),
      h('div.v', cop(est === 'vencida' ? totalVencido : saldo)),
      h('div.s', est === 'vencida'
        ? `${plural(vencidas.length, 'cuota vencida', 'cuotas vencidas')}${Number(cr.mora_pendiente) > 0 ? `, incluye recargo por mora de ${cop(cr.mora_pendiente)}` : ''}`
        : `Cuota ${proxima.numero} de ${cr.num_cuotas} · ${fechaLarga(proxima.fecha)} (${relativa(proxima.fecha, hoy)})`)));
  }

  // Resumen según visibilidad
  const filas = [];
  if (cr.monto != null) filas.push(['Valor prestado', cop(cr.monto)]);
  if (cr.total != null) filas.push(['Total a pagar', cop(cr.total)]);
  filas.push(['Cuota', `${cop(cr.valor_cuota)} · ${cr.num_cuotas} cuotas`]);
  if (activo && cr.saldo_pendiente != null) filas.push(['Saldo pendiente', cop(cr.saldo_pendiente)]);
  if (activo && Number(cr.mora_pendiente) > 0) filas.push(['Mora pendiente', cop(cr.mora_pendiente)]);

  const plan = h('div.list', cr.cuotas.map((q) => {
    const est = estadoCuota(q, hoy);
    const vis = !activo && est !== 'pagada' ? 'pendiente' : est;
    let meta = '';
    if (est === 'pagada') meta = 'Pagada';
    else if (!activo) meta = cr.estado === 'renovado' ? 'Incluida en la renovación' : '';
    else if (est === 'vencida') meta = `Vencida ${relativa(q.fecha, hoy)}${Number(q.mora) > 0 ? ` · mora ${cop(q.mora)}` : ''}`;
    else if (est === 'hoy') meta = 'Vence hoy';
    else if (Number(q.pagado) > 0) meta = `Abonado ${cop(q.pagado)}`;
    return h('div.cuota', { class: vis },
      h('span.n', est === 'pagada' ? icon('check') : String(q.numero)),
      h('div.grow', h('div.fecha', h('span.strike', `Cuota ${q.numero} · ${fechaCorta(q.fecha)}`)), meta ? h('div.meta', { class: est === 'vencida' && activo ? 'c-danger' : '' }, meta) : null),
      h('div.valor', h('span.strike', cop(q.valor))));
  }));

  const cuerpo = h('div.stack',
    ...partes,
    h('div.card', { style: { padding: '16px' } },
      h('div.row', { style: { justifyContent: 'space-between' } }, h('span.t-callout', `${pagadas} de ${cr.num_cuotas} cuotas pagadas`), h('strong.c-brand.num', `${Math.round((pagadas / cr.num_cuotas) * 100)} %`)),
      h('div.mt-8', barra(pagadas / cr.num_cuotas, { etiqueta: 'Cuotas pagadas' }))),
    h('div.list', filas.map(([k, val]) => h('div.kv', h('span.k', k), h('span.v', val)))),
    h('div.list-header', { style: { marginTop: '8px' } }, 'Plan de pagos'),
    plan,
    cr.pagos.length ? h('details.mt-8', h('summary.t-subhead.c-brand', { style: { minHeight: '44px', display: 'flex', alignItems: 'center' } }, `Ver pagos registrados (${cr.pagos.length})`),
      h('div.list.mt-8', cr.pagos.map((p) => h('div.kv', h('span.k', fechaCorta(p.fecha)), h('span.v.c-success', cop(p.valor)))))) : null);

  const titulo = h('div.row', { style: { justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', padding: '0 4px 10px' } },
    h('h2.t-title3', `${cr.nombre} · Inicia el ${fechaLarga(cr.fecha_inicio)}`), pill(cr.estado));
  if (activo) return h('section.section', titulo, cuerpo);
  return h('section.section.fin', h('details', h('summary', titulo), cuerpo));
}

function pintar(d) {
  vaciar(raiz);
  const nombre = primerNombre(d.cliente?.nombre) || 'Hola';
  document.title = `Plan de pagos · ${d.negocio?.nombre ?? 'Inversiones MG'}`;
  const activos = d.creditos.filter((c) => c.estado === 'activo');
  raiz.append(
    h('header.portal-head', h('img', { src: './assets/logo-mark.svg', alt: '', width: 44, height: 44 }),
      h('div', h('div.t-headline', d.negocio?.nombre ?? 'Inversiones MG'), h('div.t-footnote.ink-2', 'Consulta de plan de pagos'))),
    h('h1', `Hola, ${nombre}`),
    h('p.t-callout.ink-2', activos.length ? `Tienes ${plural(activos.length, 'crédito activo', 'créditos activos')}. Aquí ves tus cuotas al día de hoy, ${fechaLarga(d.hoy)}.` : 'No tienes créditos activos en este momento. ¡Gracias por tu cumplimiento!'));
  if (!d.creditos.length) raiz.append(h('div.card.mt-16', h('p.t-callout', 'Aún no hay créditos para mostrar.')));
  for (const cr of d.creditos) raiz.append(tarjetaCredito(cr, d.hoy));
  raiz.append(h('p.t-caption.ink-3.center.mt-24', 'Esta página es solo de consulta. Si ves algo que no coincide, escríbenos.'));
  if (d.negocio?.telefono) {
    const msg = `Hola, soy ${d.cliente?.nombre ?? ''}. Tengo una consulta sobre mi plan de pagos.`;
    raiz.append(h('a.btn.whatsapp.block.wa-fab', { href: enlaceWhatsApp(d.negocio.telefono, msg), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp'), 'Escribir por WhatsApp'));
  }
}

async function iniciar() {
  const t = token();
  if (!t) { noDisponible(); return; }
  try {
    const d = await cargar(t);
    if (!d || !Array.isArray(d.creditos)) { noDisponible(); return; }
    pintar(d);
  } catch (e) {
    console.warn('Portal: no se pudo cargar', e.message);
    errorRed(iniciar);
  }
}

window.addEventListener('hashchange', iniciar);
iniciar();
