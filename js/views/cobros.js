// Cobros: Vencidos · Hoy · Esta semana · Próximos · Pagados, con gestos, búsqueda y orden.
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { segmentado, vacio, pullToRefresh, skeletonLista, botonNav } from '../ui/components.js';
import { vibrar } from '../ui/haptics.js';
import { cop, coincide, plural, sumarDias } from '../core/format.js';
import { pagosRecientes } from '../core/calc.js';
import { claveRecordatorio } from '../core/templates.js';
import { abrirEnviarMensaje } from '../services/mensajes.js';
import { crearVista } from './_vista.js';
import { filaCobro, filaPago } from './_filas.js';

const SEGMENTOS = [
  { id: 'vencidos', texto: 'Vencidos' },
  { id: 'hoy', texto: 'Hoy' },
  { id: 'semana', texto: 'Semana' },
  { id: 'proximos', texto: 'Próximos' },
  { id: 'pagados', texto: 'Pagados' },
];

export default async function cobros({ store, router, query }) {
  let seg = SEGMENTOS.some((s) => s.id === query.seg) ? query.seg : null;
  let orden = 'fecha';
  const ordenBtn = botonNav('orden', 'Ordenar', () => cambiarOrden());
  const v = crearVista({ titulo: 'Cobros', derecha: [ordenBtn] });
  const buscar = h('input', { type: 'search', placeholder: 'Buscar cliente o código', 'aria-label': 'Buscar cobros', enterkeyhint: 'search', autocomplete: 'off' });
  const limpiar = h('button.clear', { type: 'button', 'aria-label': 'Borrar búsqueda', hidden: true, onclick: () => { buscar.value = ''; limpiar.hidden = true; pintarLista(); } }, icon('cerrar'));
  buscar.addEventListener('input', debounce(() => { limpiar.hidden = !buscar.value; pintarLista(); }, 100));
  const resumen = h('div.t-footnote.ink-2', { style: { padding: '10px 4px 8px' }, 'aria-live': 'polite' });
  const lista = h('div');
  pullToRefresh(v.el, () => store.recargarTodo().catch(() => {}));

  const pagar = async (item) => {
    if (!navigator.onLine) return;
    const { abrirRegistrarPago } = await import('./registrar-pago.js');
    abrirRegistrarPago(item.credito);
  };
  const whatsapp = (item) => abrirEnviarMensaje({
    credito: item.credito, cliente: item.cliente, cuota: item.cuota, clave: claveRecordatorio(item.cuota, store.derivados().hoy), titulo: 'Recordatorio',
    claves: ['recordatorio_previo', 'vence_hoy', 'cuota_vencida'],
  });

  function grupos() {
    const { agenda, hoy } = store.derivados();
    const desde = sumarDias(hoy, -30);
    return {
      vencidos: agenda.filter((x) => x.dias < 0),
      hoy: agenda.filter((x) => x.dias === 0),
      semana: agenda.filter((x) => x.dias > 0 && x.dias <= 7),
      proximos: agenda.filter((x) => x.dias > 7),
      pagados: pagosRecientes(store.datos(), desde),
    };
  }

  // Segmento por defecto: el primero con contenido entre vencidos y hoy
  if (!seg) { const g = grupos(); seg = g.vencidos.length ? 'vencidos' : g.hoy.length ? 'hoy' : g.semana.length || !g.proximos.length ? 'semana' : 'proximos'; }
  const segmentos = segmentado(SEGMENTOS.map((s) => ({ ...s, count: 0 })), seg, (id) => { seg = id; pintarLista(); v.el.scrollTo({ top: 0 }); }, { scroll: true, etiqueta: 'Filtrar cobros' });
  v.inner.append(segmentos, h('div.toolbar.mt-8', h('div.search', icon('buscar'), buscar, limpiar)), resumen, lista);

  function cambiarOrden() {
    orden = orden === 'fecha' ? 'monto' : 'fecha';
    vibrar('seleccion');
    ordenBtn.setAttribute('aria-label', `Ordenar por ${orden === 'fecha' ? 'monto' : 'fecha'}`);
    ordenBtn.title = orden === 'fecha' ? 'Ordenado por fecha' : 'Ordenado por monto';
    pintarLista();
  }

  function pintarLista() {
    vaciar(lista);
    if (!store.info().cargado) { lista.append(skeletonLista(6)); return; }
    const g = grupos();
    for (const s of SEGMENTOS) segmentos.setCount(s.id, g[s.id].length);
    const { hoy } = store.derivados();
    const q = buscar.value.trim();
    const textoDe = (x) => `${x.cliente?.nombre ?? ''} ${x.credito?.codigo ?? ''} ${x.cliente?.documento ?? ''}`;

    if (seg === 'pagados') {
      let items = g.pagados.filter((x) => !q || coincide(textoDe(x), q));
      if (orden === 'monto') items = items.slice().sort((a, b) => b.pago.valor_total - a.pago.valor_total);
      const total = items.reduce((s, x) => s + Number(x.pago.valor_total), 0);
      resumen.textContent = items.length ? `${cop(total)} recibidos en ${plural(items.length, 'pago', 'pagos')} · últimos 30 días · ${orden === 'fecha' ? 'por fecha' : 'por monto'}` : '';
      if (!items.length) { lista.append(vacio({ ilus: 'cobros', titulo: q ? 'Sin resultados' : 'Sin pagos recientes', texto: q ? 'Prueba con otro nombre.' : 'Los pagos de los últimos 30 días aparecen aquí.' })); return; }
      lista.append(h('div.list', items.map((x) => filaPago(x, { router }))));
      return;
    }

    let items = g[seg].filter((x) => !q || coincide(textoDe(x), q));
    if (orden === 'monto') items = items.slice().sort((a, b) => b.totalHoy - a.totalHoy);
    const total = items.reduce((s, x) => s + x.totalHoy, 0);
    resumen.textContent = items.length ? `${cop(total)} · ${plural(items.length, 'cuota', 'cuotas')} · ${orden === 'fecha' ? 'por fecha' : 'por monto'}` : '';
    if (!items.length) {
      const msg = {
        vencidos: ['Nada vencido', '¡Todos tus clientes están al día!'],
        hoy: ['Nada para cobrar hoy', 'Revisa los próximos días.'],
        semana: ['Nada esta semana', 'No hay cuotas en los próximos 7 días.'],
        proximos: ['Sin cuotas futuras', 'Cuando crees créditos, sus cuotas aparecerán aquí.'],
      }[seg];
      lista.append(vacio({ ilus: q ? 'busqueda' : 'cobros', titulo: q ? 'Sin resultados' : msg[0], texto: q ? 'Prueba con otro nombre o código.' : msg[1] }));
      return;
    }
    lista.append(h('div.list', items.map((it) => filaCobro(it, { router, hoy, alPagar: pagar, alWhatsApp: whatsapp }))),
      h('div.section-foot', 'Desliza a la derecha para registrar el pago; a la izquierda para WhatsApp o llamar.'));
  }

  pintarLista();
  return { el: v.el, refrescar: pintarLista };
}
