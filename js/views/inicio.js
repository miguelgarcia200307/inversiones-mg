// Inicio: saludo, tarjeta principal con contadores, para cobrar hoy, vencidos, próximos 7 días,
// recaudo del mes y accesos rápidos.
import { h, vaciar } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { botonNav, contador, vacio, skeletonInicio, pullToRefresh, barra, monto } from '../ui/components.js';
import { columnasMes } from '../ui/chart.js';
import { cop, copCorto, fechaLarga, diaSemana, horaBogota, plural, nombreMes, pct, agrupar } from '../core/format.js';
import { gananciaEnRango, rangoMes, recaudoMensual } from '../core/calc.js';
import { abrirEnviarMensaje } from '../services/mensajes.js';
import { claveRecordatorio } from '../core/templates.js';
import { crearVista, seccion } from './_vista.js';
import { filaCobro } from './_filas.js';

function saludo() {
  const hora = horaBogota();
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export default async function inicio({ store, router, abrirMenuNuevo, accionRapida }) {
  const campana = botonNav('campana', 'Notificaciones', () => router.navegar('#/notificaciones'));
  const ajustesBtn = botonNav('ajustes', 'Ajustes', () => router.navegar('#/ajustes'));
  const v = crearVista({ titulo: saludo(), eyebrow: '', derecha: [campana, ajustesBtn] });
  pullToRefresh(v.el, () => store.recargarTodo().catch(() => {}));
  let animado = false;

  const pagar = async (item) => {
    if (!navigator.onLine) return;
    const { abrirRegistrarPago } = await import('./registrar-pago.js');
    abrirRegistrarPago(item.credito);
  };
  const whatsapp = (item) => abrirEnviarMensaje({
    credito: item.credito, cliente: item.cliente, cuota: item.cuota, clave: claveRecordatorio(item.cuota, store.derivados().hoy), titulo: 'Recordatorio',
    claves: ['recordatorio_previo', 'vence_hoy', 'cuota_vencida'],
  });

  function actualizarCampana() {
    const n = store.noLeidas();
    const wrap = campana.querySelector('.icon-wrap');
    wrap.querySelector('.dot-badge')?.remove();
    if (n > 0) wrap.append(h('span.dot-badge', n > 99 ? '99+' : String(n)));
    campana.setAttribute('aria-label', n ? `Notificaciones, ${n} sin leer` : 'Notificaciones');
  }

  function pintar() {
    v.enc.setTitulo(saludo());
    actualizarCampana();
    vaciar(v.inner);
    const { hoy, agenda, resumen } = store.derivados();
    const eyebrow = v.el.querySelector('.large-title .eyebrow');
    const fecha = `${diaSemana(hoy)}, ${fechaLarga(hoy)}`;
    if (eyebrow) eyebrow.textContent = fecha[0].toUpperCase() + fecha.slice(1);
    else v.el.querySelector('.large-title')?.prepend(h('div.eyebrow', fecha[0].toUpperCase() + fecha.slice(1)));

    if (!store.info().cargado) { v.inner.append(skeletonInicio()); return; }
    const datos = store.datos();
    const mes = rangoMes(hoy);
    const gMes = gananciaEnRango(datos, mes.desde, mes.hasta);

    // ---------- Tarjeta principal ----------
    const calle = monto(resumen.enLaCalle);
    const disp = h('div.v.num'), gan = h('div.v.num.gold');
    const base = Math.max(1, resumen.enLaCalle + Math.max(0, resumen.disponible));
    v.inner.append(h('div.hero', { role: 'group', 'aria-label': 'Resumen del capital' },
      h('div.hero-top', h('div.label', 'Dinero en la calle'),
        resumen.activos ? h('span.hero-tag', plural(resumen.activos, 'crédito activo', 'créditos activos')) : null),
      h('div.big', calle.el),
      h('div.hero-meter', { 'aria-hidden': 'true' },
        h('span.m1', { style: { width: `${(resumen.enLaCalle / base) * 100}%` } }),
        h('span.m2', { style: { width: `${(Math.max(0, resumen.disponible) / base) * 100}%`, animationDelay: '120ms' } })),
      h('div.hero-grid',
        h('div', disp, h('div.k', 'Disponible para prestar')),
        h('div', gan, h('div.k', `Ganancia de ${nombreMes(mes.m)}`)))));
    const fmt = (n) => cop(Math.round(n));
    const fmtN = (n) => agrupar(Math.round(n));
    if (!animado) { contador(calle.num, resumen.enLaCalle, fmtN); contador(disp, resumen.disponible, fmt); contador(gan, gMes.ganancia, fmt); animado = true; }
    else { calle.num.textContent = fmtN(resumen.enLaCalle); disp.textContent = fmt(resumen.disponible); gan.textContent = fmt(gMes.ganancia); }

    // ---------- Acciones rápidas (bajo el saldo, como en una app bancaria) ----------
    const acceso = (ic, texto, fn, clase = '') => h('button.action', { type: 'button', class: clase, onclick: fn }, h('span.circle', icon(ic)), h('span.lbl', texto));
    v.inner.append(h('div.actions-row.mt-16',
      acceso('mas', 'Crédito', () => accionRapida('nuevo-credito'), 'primary'),
      acceso('efectivo', 'Pago', () => accionRapida('registrar-pago')),
      acceso('usuarioMas', 'Cliente', () => accionRapida('nuevo-cliente')),
      acceso('mas3', 'Más', abrirMenuNuevo)));

    // ---------- Hoy y vencidos ----------
    const deHoy = agenda.filter((x) => x.dias === 0);
    const vencidos = agenda.filter((x) => x.dias < 0);
    const prox = agenda.filter((x) => x.dias > 0 && x.dias <= 7);
    const suma = (arr) => arr.reduce((s, x) => s + x.totalHoy, 0);
    const clientesVenc = new Set(vencidos.map((x) => x.cliente?.id)).size;
    v.inner.append(h('div.duo.mt-24',
      h('button', { type: 'button', onclick: () => router.tab('#/cobros?seg=hoy') },
        h('div.k', h('span.dot', { class: deHoy.length ? '' : 'ok' }), 'Para cobrar hoy', icon('chevron')),
        h('div.v', cop(suma(deHoy))), h('div.s', deHoy.length ? plural(deHoy.length, 'cuota', 'cuotas') : 'Nada pendiente hoy')),
      h('button', { type: 'button', onclick: () => router.tab('#/cobros?seg=vencidos') },
        h('div.k', h('span.dot', { class: vencidos.length ? 'danger' : 'ok' }), 'Vencido', icon('chevron')),
        h('div.v', { class: vencidos.length ? 'danger' : '' }, cop(suma(vencidos))),
        h('div.s', vencidos.length ? `${plural(clientesVenc, 'cliente', 'clientes')} · con mora` : 'Todo al día'))));

    // ---------- Sin créditos ----------
    if (!datos.creditos.length) {
      v.inner.append(h('div.card.mt-24', vacio({ ilus: 'creditos', titulo: 'Aún no tienes créditos', texto: 'Crea el primero: verás el plan de pagos y tu ganancia en vivo.', accion: { texto: 'Crear el primero', icono: 'mas', fn: () => accionRapida('nuevo-credito') } })));
    }

    const verTodo = (n, fn) => ({ texto: `Ver ${n}`, fn });
    const lista = (items, max, verTodos) => {
      const filas = items.slice(0, max).map((it) => filaCobro(it, { router, hoy, alPagar: pagar, alWhatsApp: whatsapp }));
      return { contenido: h('div.list', filas), accion: items.length > max ? verTodo(items.length, verTodos) : null };
    };
    if (vencidos.length) {
      const l = lista(vencidos, 4, () => router.tab('#/cobros?seg=vencidos'));
      v.inner.append(seccion('Vencidos', l.contenido, { accion: l.accion }));
    }
    if (deHoy.length) {
      const l = lista(deHoy, 5, () => router.tab('#/cobros?seg=hoy'));
      v.inner.append(seccion('Para cobrar hoy', l.contenido, { accion: l.accion, pie: 'Desliza a la derecha para registrar el pago; a la izquierda para WhatsApp o llamar.' }));
    }
    if (prox.length) {
      const l = lista(prox, 4, () => router.tab('#/cobros?seg=semana'));
      v.inner.append(seccion('Próximos 7 días', l.contenido, { accion: l.accion ?? { texto: 'Cobros', fn: () => router.tab('#/cobros?seg=semana') }, pie: `${cop(suma(prox))} en ${plural(prox.length, 'cuota', 'cuotas')}` }));
    } else if (datos.creditos.length) {
      v.inner.append(seccion('Próximos 7 días', h('div.callout', icon('calendario'), h('div', 'No hay cuotas en los próximos 7 días.'))));
    }

    // ---------- Recaudo del mes ----------
    if (datos.creditos.length) {
      const rec = recaudoMensual(datos, hoy, 6);
      const actual = rec[rec.length - 1];
      const avance = actual.esperado > 0 ? actual.cobrado / actual.esperado : 0;
      const cobrado = monto(actual.cobrado);
      v.inner.append(seccion(`Recaudo de ${nombreMes(mes.m)}`, h('div.card',
        h('div.row', { style: { justifyContent: 'space-between', alignItems: 'flex-end' } },
          h('div', h('div.t-title2', cobrado.el), h('div.t-footnote.ink-2', { style: { marginTop: '2px' } }, `de ${cop(actual.esperado)} esperado`)),
          h('span.pill.brand.plain', actual.esperado > 0 ? pct(avance, 0) : '—')),
        h('div.mt-12', barra(avance, { etiqueta: 'Recaudo del mes' })),
        h('div.mt-16', columnasMes({ etiquetas: rec.map((r) => nombreMes(r.m, true)), cobrado: rec.map((r) => r.cobrado), esperado: rec.map((r) => r.esperado), compacto: true, alto: 130, etiqueta: 'Recaudo de los últimos 6 meses: cobrado frente a esperado' }))),
      { accion: { texto: 'Capital', fn: () => router.tab('#/capital') } }));
    }

    // ---------- Herramientas ----------
    const enlace = (ic, color, titulo, sub, fn) => h('button.list-item.with-icon', { type: 'button', onclick: fn },
      h('span.lead-icon', { style: { background: color } }, icon(ic)),
      h('div.grow', h('div.title', titulo), sub ? h('div.sub', sub) : null), icon('chevron', 'chev'));
    v.inner.append(seccion('Atajos', h('div.list',
      datos.creditos.length ? enlace('maleta', 'var(--brand)', 'Mis créditos', `${plural(resumen.activos, 'activo', 'activos')} · ${plural(datos.creditos.length, 'crédito', 'créditos')} en total`, () => router.navegar('#/creditos')) : null,
      enlace('plantilla', '#15803D', 'Plantillas de WhatsApp', 'Recordatorios, planes y comprobantes', () => router.navegar('#/plantillas')),
      enlace('grafica', 'var(--gold-600)', 'Capital y rendimiento', 'Patrimonio, rentabilidad y proyecciones', () => router.tab('#/capital')))));
    v.inner.append(h('p.t-caption.ink-3.center.mt-24', `Por cobrar en total: ${copCorto(resumen.carteraPorCobrar)} · ${plural(resumen.activos, 'crédito activo', 'créditos activos')}`));
  }

  pintar();
  return { el: v.el, refrescar: pintar, alMostrar: actualizarCampana };
}
