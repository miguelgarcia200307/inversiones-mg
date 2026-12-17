// Historial de movimientos de capital con filtros por tipo y fecha.
import { h, vaciar } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { chips, vacio, campo } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { cop, copSigno, fechaCorta, nombreMes, partes, plural } from '../core/format.js';
import { crearVista } from './_vista.js';
import { abrirMovimiento } from './capital.js';

const TIPOS = {
  aporte: { texto: 'Aporte', icono: 'mas', color: 'var(--brand)' },
  retiro: { texto: 'Retiro', icono: 'menos', color: 'var(--gold-600)' },
  desembolso: { texto: 'Desembolso', icono: 'flecha', color: 'var(--info)' },
  recaudo: { texto: 'Recaudo', icono: 'efectivo', color: 'var(--success-ink)' },
  renovacion_entrada: { texto: 'Renovación (entrada)', icono: 'renovar', color: 'var(--gold-600)' },
  renovacion_salida: { texto: 'Renovación (salida)', icono: 'renovar', color: 'var(--gold-600)' },
  ajuste: { texto: 'Ajuste', icono: 'editar', color: 'var(--ink-2)' },
};
const FILTROS = [
  { id: 'todos', texto: 'Todos', tipos: null },
  { id: 'aportes', texto: 'Aportes', tipos: ['aporte'] },
  { id: 'retiros', texto: 'Retiros', tipos: ['retiro'] },
  { id: 'desembolsos', texto: 'Desembolsos', tipos: ['desembolso'] },
  { id: 'recaudos', texto: 'Recaudos', tipos: ['recaudo'] },
  { id: 'renovaciones', texto: 'Renovaciones', tipos: ['renovacion_entrada', 'renovacion_salida'] },
];

export default async function movimientos({ store, router }) {
  const v = crearVista({ titulo: 'Movimientos', router, textoAtras: 'Capital' });
  let filtro = 'todos';
  const desde = h('input.input', { type: 'date', 'aria-label': 'Desde' });
  const hasta = h('input.input', { type: 'date', 'aria-label': 'Hasta' });
  const limpiarFechas = h('button.btn.small.ghost', { type: 'button', hidden: true, onclick: () => { desde.value = ''; hasta.value = ''; pintar(); } }, icon('cerrar'), 'Quitar fechas');
  desde.addEventListener('change', () => pintar());
  hasta.addEventListener('change', () => pintar());
  const cuerpo = h('div');
  const resumen = h('div.t-footnote.ink-2', { style: { padding: '12px 4px 0' }, 'aria-live': 'polite' });
  v.inner.append(
    chips(FILTROS.map((f) => ({ id: f.id, texto: f.texto })), filtro, (f) => { filtro = f; pintar(); }, { scroll: true, pequenos: true, etiqueta: 'Tipo de movimiento' }),
    h('div.grid-2.mt-12', campo('Desde', desde), campo('Hasta', hasta)),
    h('div.row', { style: { justifyContent: 'flex-end' } }, limpiarFechas),
    resumen, cuerpo);

  function pintar() {
    vaciar(cuerpo);
    limpiarFechas.hidden = !desde.value && !hasta.value;
    const f = FILTROS.find((x) => x.id === filtro);
    const { idx } = store.derivados();
    const items = store.datos().movimientos
      .filter((m) => !f.tipos || f.tipos.includes(m.tipo))
      .filter((m) => (!desde.value || m.fecha >= desde.value) && (!hasta.value || m.fecha <= hasta.value))
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    const entradas = items.filter((m) => m.valor > 0).reduce((s, m) => s + Number(m.valor), 0);
    const salidas = items.filter((m) => m.valor < 0).reduce((s, m) => s - Number(m.valor), 0);
    resumen.textContent = items.length ? `${plural(items.length, 'movimiento', 'movimientos')} · entradas ${cop(entradas)} · salidas ${cop(salidas)}` : '';
    if (!items.length) {
      const total = store.datos().movimientos.length;
      cuerpo.append(vacio({ ilus: 'movimientos', titulo: total ? 'Sin movimientos con estos filtros' : 'Aún no hay movimientos', texto: total ? 'Cambia el tipo o las fechas.' : 'Registra tu primer aporte de capital para empezar a prestar.', accion: total ? null : { texto: 'Registrar aporte', icono: 'mas', fn: () => navigator.onLine ? abrirMovimiento('aporte') : toast('Sin conexión', { tipo: 'aviso' }) } }));
      return;
    }
    const meses = new Map();
    for (const m of items) {
      const { y, m: mm } = partes(m.fecha);
      const k = `${y}-${mm}`;
      if (!meses.has(k)) meses.set(k, { y, m: mm, items: [] });
      meses.get(k).items.push(m);
    }
    for (const g of meses.values()) {
      const neto = g.items.reduce((s, m) => s + Number(m.valor), 0);
      cuerpo.append(h('div.list-header', { style: { display: 'flex', justifyContent: 'space-between' } }, h('span', `${nombreMes(g.m)} ${g.y}`), h('span.num', `Neto ${copSigno(neto)}`)),
        h('div.list', g.items.map((m) => {
          const t = TIPOS[m.tipo] ?? TIPOS.ajuste;
          const cr = m.credito_id ? idx.creditos.get(m.credito_id) : null;
          const cl = cr ? idx.clientes.get(cr.cliente_id) : null;
          const manual = ['aporte', 'retiro', 'ajuste'].includes(m.tipo);
          const sub = [fechaCorta(m.fecha), cl?.nombre, m.descripcion].filter(Boolean).join(' · ');
          const contenido = [
            h('span.lead-icon.soft', { style: { '--c': t.color } }, icon(t.icono)),
            h('div.grow', h('div.title', t.texto), h('div.sub', sub)),
            h('div.trail', h('span.amount', { class: m.valor > 0 ? 'c-success' : '' }, copSigno(m.valor))),
          ];
          if (manual) {
            return h('button.list-item', { type: 'button', title: 'Editar movimiento', onclick: () => (navigator.onLine ? abrirMovimiento(m.tipo, m) : toast('Sin conexión', { tipo: 'aviso' })) }, ...contenido, icon('chevron', 'chev'));
          }
          if (cr) return h('button.list-item', { type: 'button', onclick: () => router.navegar(`#/credito/${cr.id}`) }, ...contenido, icon('chevron', 'chev'));
          return h('div.list-item', ...contenido);
        })));
    }
    cuerpo.append(h('div.section-foot', 'Los aportes y retiros se pueden editar. Desembolsos y recaudos los crean los créditos y los pagos.'));
  }

  pintar();
  return { el: v.el, refrescar: pintar };
}
