// Mis créditos: todos los créditos con búsqueda y filtro por estado, del más reciente al más antiguo.
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { vacio, botonNav, pullToRefresh, skeletonLista } from '../ui/components.js';
import { vibrar } from '../ui/haptics.js';
import { cop, coincide, plural } from '../core/format.js';
import { nombreCredito } from '../core/templates.js';
import { crearVista } from './_vista.js';
import { filaCredito } from './_filas.js';

const FILTROS = [
  ['todos', 'Todos', () => true],
  ['activos', 'Activos', (cr) => cr.estado === 'activo'],
  ['cerrados', 'Finalizados', (cr) => cr.estado === 'finalizado' || cr.estado === 'renovado'],
  ['castigados', 'Castigados', (cr) => cr.estado === 'castigado'],
];

export default async function creditos({ store, router, accionRapida }) {
  const v = crearVista({
    titulo: 'Mis créditos', router,
    derecha: [botonNav('mas', 'Nuevo crédito', () => accionRapida('nuevo-credito'))],
  });
  let filtro = 'todos';
  const buscar = h('input', { type: 'search', placeholder: 'Buscar por cliente o código (MG-0001)', 'aria-label': 'Buscar créditos', enterkeyhint: 'search', autocomplete: 'off' });
  const limpiar = h('button.clear', { type: 'button', 'aria-label': 'Borrar búsqueda', hidden: true, onclick: () => { buscar.value = ''; limpiar.hidden = true; pintar(); buscar.focus(); } }, icon('cerrar'));
  buscar.addEventListener('input', debounce(() => { limpiar.hidden = !buscar.value; pintar(); }, 100));
  const filtros = h('div.chips.scroll', { role: 'group', 'aria-label': 'Filtrar créditos' });
  const cuerpo = h('div');
  v.inner.append(h('div.toolbar', h('div.search', icon('buscar'), buscar, limpiar)), filtros, h('div.mt-12'), cuerpo);
  pullToRefresh(v.el, () => store.recargarTodo().catch(() => {}));

  function pintarFiltros(todos) {
    vaciar(filtros);
    for (const [id, texto, fn] of FILTROS) {
      const n = todos.filter(fn).length;
      if (id === 'castigados' && !n) continue;
      const b = h('button.chip.small', { type: 'button', 'aria-pressed': String(filtro === id) }, `${texto} · ${n}`);
      b.addEventListener('click', () => { filtro = id; vibrar('seleccion'); pintar(); });
      filtros.append(b);
    }
  }

  function pintar() {
    vaciar(cuerpo);
    if (!store.info().cargado) { cuerpo.append(skeletonLista(6)); return; }
    const todos = store.datos().creditos;
    if (!todos.length) {
      filtros.hidden = true;
      cuerpo.append(vacio({ ilus: 'creditos', titulo: 'Aún no tienes créditos', texto: 'Crea el primero: verás el plan de pagos y tu ganancia en vivo.', accion: { texto: 'Nuevo crédito', icono: 'mas', fn: () => accionRapida('nuevo-credito') } }));
      return;
    }
    filtros.hidden = false;
    pintarFiltros(todos);
    const { estados } = store.derivados();
    const pasa = FILTROS.find((f) => f[0] === filtro)[2];
    const q = buscar.value.trim();
    const visibles = todos
      .filter(pasa)
      .map((cr) => ({ cr, cl: store.cliente(cr.cliente_id) }))
      .filter(({ cr, cl }) => !q || coincide(`${cl?.nombre ?? ''} ${cr.codigo} ${nombreCredito(cr)} Crédito ${cr.consecutivo_cliente} ${cl?.documento ?? ''}`, q))
      .sort((a, b) => String(b.cr.created_at).localeCompare(String(a.cr.created_at)) || b.cr.id - a.cr.id);
    if (!visibles.length) {
      cuerpo.append(vacio({ ilus: 'busqueda', titulo: 'Sin resultados', texto: q ? `No hay créditos que coincidan con "${q}".` : 'Ningún crédito en este filtro.' }));
      return;
    }
    const porCobrar = visibles.reduce((t, { cr }) => t + (cr.estado === 'activo' || cr.estado === 'castigado' ? estados.get(cr.id)?.saldoPendiente ?? 0 : 0), 0);
    cuerpo.append(
      h('div.list', visibles.map(({ cr, cl }) => filaCredito(cr, estados.get(cr.id), { router, mostrarCliente: true, cliente: cl }))),
      h('div.section-foot', `${plural(visibles.length, 'crédito', 'créditos')}${porCobrar ? ` · ${cop(porCobrar)} por cobrar` : ''}. Toca uno para verlo, corregirlo o eliminarlo desde "Más".`));
  }

  pintar();
  return { el: v.el, refrescar: pintar };
}
