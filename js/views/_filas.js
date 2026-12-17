// Filas reutilizables: cobros (con gestos), créditos y clientes.
import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { avatar, filaDeslizable, barra } from '../ui/components.js';
import { cop, relativa, fechaCorta, telefonoWa, plural } from '../core/format.js';
import { nombreCredito } from '../core/templates.js';
import { estadoVisible, diasAtraso, moraPendiente, saldoCuota } from '../core/mora.js';

/** Línea de estado de una cuota en la agenda: [texto, tono]. */
function estadoCobro(item, hoy) {
  if (item.estado === 'vencida') return [item.atraso === 1 ? '1 día de atraso' : `${item.atraso} días de atraso`, 'danger'];
  if (item.estado === 'hoy') return ['Vence hoy', 'warning'];
  const rel = relativa(item.cuota.fecha_vencimiento, hoy);
  if (item.cuota.pagado > 0) return [`Parcial · ${rel}`, 'info'];
  return [rel[0].toUpperCase() + rel.slice(1), ''];
}

/**
 * Fila de cobro con gestos: deslizar a la derecha = Registrar pago;
 * a la izquierda = WhatsApp y Llamar.
 */
export function filaCobro(item, { router, hoy, alPagar, alWhatsApp }) {
  const { cuota, credito, cliente } = item;
  const nombre = cliente?.nombre ?? 'Cliente';
  const [estado, tono] = estadoCobro(item, hoy);
  const sub = item.mora > 0
    ? `Cuota ${cuota.numero}/${credito.num_cuotas} · mora ${cop(item.mora)}`
    : `${nombreCredito(credito)} · Cuota ${cuota.numero}/${credito.num_cuotas}`;
  const contenido = h('button.list-item.has-avatar', { type: 'button', onclick: () => router.navegar(`#/credito/${credito.id}`) },
    avatar(nombre, cliente?.id),
    h('div.grow', h('div.title', nombre), h('div.sub', sub)),
    h('div.trail',
      h('span.amount', cop(item.totalHoy)),
      h('span.status', { class: tono }, estado)));
  return filaDeslizable(contenido, {
    izquierda: [{ texto: 'Pagar', icono: 'efectivo', clase: 'pay', fn: () => alPagar(item) }],
    derecha: [
      { texto: 'WhatsApp', icono: 'whatsapp', clase: 'wa', fn: () => alWhatsApp(item) },
      { texto: 'Llamar', icono: 'telefono', clase: 'call', fn: () => { location.href = `tel:+${telefonoWa(cliente?.telefono)}`; } },
    ],
  });
}

/** Fila de pago recibido (Cobros → Pagados). */
export function filaPago({ pago, credito, cliente }, { router }) {
  return h('button.list-item.has-avatar', { type: 'button', onclick: () => credito && router.navegar(`#/credito/${credito.id}`) },
    avatar(cliente?.nombre ?? '?', cliente?.id),
    h('div.grow', h('div.title', cliente?.nombre ?? 'Cliente'), h('div.sub', `${credito ? nombreCredito(credito) : ''} · ${metodoTexto(pago.metodo)}`)),
    h('div.trail', h('span.amount.c-success', `+${cop(pago.valor_total)}`), h('span.status', fechaCorta(pago.fecha_pago))));
}

export const METODOS = [
  { id: 'efectivo', texto: 'Efectivo' }, { id: 'transferencia', texto: 'Transferencia' }, { id: 'nequi', texto: 'Nequi' },
  { id: 'daviplata', texto: 'Daviplata' }, { id: 'otro', texto: 'Otro' },
];
export function metodoTexto(m) { return m === 'renovacion' ? 'Renovación' : (METODOS.find((x) => x.id === m)?.texto ?? m); }

/** Fila de crédito (ficha del cliente, listas). */
export function filaCredito(cr, est, { router, mostrarCliente, cliente } = {}) {
  const sub = cr.estado === 'activo'
    ? (est.vencidas > 0 ? `${est.vencidas} ${est.vencidas === 1 ? 'cuota vencida' : 'cuotas vencidas'}` : est.proxima ? `Próxima: ${fechaCorta(est.proxima.fecha_vencimiento)}` : '')
    : cr.estado === 'finalizado' ? 'Finalizado' : cr.estado === 'renovado' ? 'Renovado' : 'Castigado';
  const tono = { activo: 'var(--brand)', castigado: 'var(--danger)', renovado: 'var(--gold-600)', finalizado: 'var(--success-ink)' }[cr.estado] ?? 'var(--brand)';
  const vencido = cr.estado === 'activo' && est.vencidas > 0;
  return h('button.list-item.with-icon', { type: 'button', onclick: () => router.navegar(`#/credito/${cr.id}`) },
    h('span.lead-icon.soft', { style: { '--c': tono } }, icon(cr.estado === 'castigado' ? 'castigar' : cr.estado === 'renovado' ? 'renovar' : cr.estado === 'finalizado' ? 'check' : 'maleta')),
    h('div.grow',
      h('div.title', mostrarCliente ? (cliente?.nombre ?? 'Cliente') : nombreCredito(cr)),
      mostrarCliente ? h('div.sub', `${nombreCredito(cr)} · ${cr.codigo}`) : h('div.sub', cr.codigo),
      h('div.sub', { class: vencido ? 'c-danger' : '' }, `${est.cuotasPagadas}/${est.cuotasTotales} cuotas${sub ? ` · ${sub}` : ''}`),
      cr.estado === 'activo' ? h('div', { style: { marginTop: '7px' } }, barra(est.avance, { fina: true, etiqueta: 'Avance del crédito' })) : null),
    h('div.trail', h('span.amount', cop(cr.estado === 'activo' || cr.estado === 'castigado' ? est.saldoPendiente : est.total)),
      h('span.status', cr.estado === 'activo' || cr.estado === 'castigado' ? 'por cobrar' : 'total')),
    icon('chevron', 'chev'));
}

/**
 * Fila de una cuota del plan. Las pagadas van tachadas con check; las parciales con barra;
 * las vencidas con los días de atraso y la mora en curso.
 * @param {object} c cuota
 * @param {object} credito
 * @param {string} hoy
 * @param {{recienPagada?: boolean}} [op]  anima el tachado y el check
 */
export function filaCuota(c, credito, hoy, { recienPagada = false } = {}) {
  const vigente = credito.estado === 'activo' || credito.estado === 'castigado';
  const est = estadoVisible(c, hoy);
  const visible = est === 'pagada' ? 'pagada' : !vigente ? 'pendiente' : est;
  let meta;
  if (est === 'pagada') meta = c.fecha_pagada ? `Pagada el ${fechaCorta(c.fecha_pagada)}` : 'Pagada';
  else if (!vigente) meta = credito.estado === 'renovado' ? 'Trasladada a la renovación' : '';
  else if (est === 'vencida') {
    const a = diasAtraso(c, hoy), m = moraPendiente(c, credito, hoy);
    meta = `${plural(a, 'día', 'días')} de atraso${m > 0 ? ` · mora ${cop(m)}` : ''}`;
  } else if (est === 'hoy') meta = 'Vence hoy';
  else meta = relativa(c.fecha_vencimiento, hoy).replace(/^en /, 'En ');
  const parcial = est !== 'pagada' && Number(c.pagado) > 0;
  if (parcial) meta = `Abonado ${cop(c.pagado)} · faltan ${cop(saldoCuota(c))}${est === 'vencida' && meta ? ` · ${meta}` : ''}`;
  const n = h('span.n', est === 'pagada' ? icon('check') : String(c.numero));
  return h('div.cuota', { class: `${visible}${recienPagada ? ' just-paid' : ''}`, 'aria-label': `Cuota ${c.numero}, ${fechaCorta(c.fecha_vencimiento)}, ${cop(c.valor)}, ${est === 'pagada' ? 'pagada' : meta}` },
    n,
    h('div.grow',
      h('div.fecha', h('span.strike', `Cuota ${c.numero} · ${fechaCorta(c.fecha_vencimiento)}`)),
      meta ? h('div.meta', { class: est === 'vencida' && vigente ? 'c-danger' : '' }, meta) : null,
      parcial ? h('div.mini-progress', barra(Number(c.pagado) / Number(c.valor), { fina: true, etiqueta: `Avance de la cuota ${c.numero}` })) : null),
    h('div.valor', h('span.strike', cop(c.valor))));
}
