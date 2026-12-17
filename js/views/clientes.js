// Clientes: búsqueda, índice alfabético y estado general (al día, con atraso, sin créditos activos).
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { avatar, vacio, botonNav, pullToRefresh, skeletonLista } from '../ui/components.js';
import { vibrar } from '../ui/haptics.js';
import { cop, coincide, sinTildes, telefonoBonito, plural } from '../core/format.js';
import { crearVista } from './_vista.js';

export default async function clientes({ store, router }) {
  const v = crearVista({
    titulo: 'Clientes',
    derecha: [botonNav('usuarioMas', 'Nuevo cliente', () => nuevo())],
  });
  let filtro = 'todos';
  const buscar = h('input', { type: 'search', placeholder: 'Buscar por nombre, teléfono o documento', 'aria-label': 'Buscar clientes', enterkeyhint: 'search', autocomplete: 'off' });
  const limpiar = h('button.clear', { type: 'button', 'aria-label': 'Borrar búsqueda', hidden: true, onclick: () => { buscar.value = ''; limpiar.hidden = true; pintar(); buscar.focus(); } }, icon('cerrar'));
  buscar.addEventListener('input', debounce(() => { limpiar.hidden = !buscar.value; pintar(); }, 100));
  const filtros = h('div.chips.scroll', { role: 'group', 'aria-label': 'Filtrar clientes' });
  const cuerpo = h('div');
  const indice = h('nav.alpha-index', { 'aria-label': 'Índice alfabético' });
  v.inner.append(h('div.toolbar', h('div.search', icon('buscar'), buscar, limpiar)), filtros, h('div.mt-12'), cuerpo);
  v.el.append(indice);
  pullToRefresh(v.el, () => store.recargarTodo().catch(() => {}));

  async function nuevo() {
    const { abrirFormCliente } = await import('./cliente-form.js');
    abrirFormCliente({ alGuardar: (c) => c && router.navegar(`#/clientes/${c.id}`) });
  }

  function letra(nombre) {
    const l = sinTildes(nombre).trim()[0]?.toUpperCase() ?? '#';
    return /[A-Z]/.test(l) ? l : '#';
  }

  function pintarFiltros(conteo) {
    vaciar(filtros);
    for (const [id, texto] of [['todos', 'Todos'], ['atraso', 'Con atraso'], ['al_dia', 'Al día'], ['sin_creditos', 'Sin créditos activos']]) {
      const b = h('button.chip.small', { type: 'button', 'aria-pressed': String(filtro === id) }, texto, conteo[id] !== undefined ? h('span.ct', String(conteo[id])) : null);
      b.addEventListener('click', () => { filtro = id; vibrar('seleccion'); pintar(); });
      filtros.append(b);
    }
  }

  function pintar() {
    vaciar(cuerpo); vaciar(indice);
    if (!store.info().cargado) { cuerpo.append(skeletonLista(6)); return; }
    const todos = store.datos().clientes;
    if (!todos.length) {
      filtros.hidden = true;
      cuerpo.append(vacio({ ilus: 'clientes', titulo: 'Aún no tienes clientes', texto: 'Agrega a tu primer cliente para crearle un crédito.', accion: { texto: 'Nuevo cliente', icono: 'usuarioMas', fn: nuevo } }));
      return;
    }
    filtros.hidden = false;
    const filas = todos.map((c) => ({ c, r: store.resumenCliente(c.id) }));
    const conteo = { todos: filas.length, atraso: 0, al_dia: 0, sin_creditos: 0 };
    for (const f of filas) conteo[f.r.estadoGeneral]++;
    pintarFiltros(conteo);
    const q = buscar.value.trim();
    const visibles = filas
      .filter((f) => filtro === 'todos' || f.r.estadoGeneral === filtro)
      .filter((f) => !q || coincide(`${f.c.nombre} ${f.c.documento} ${f.c.telefono} ${telefonoBonito(f.c.telefono)}`, q))
      .sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es'));
    if (!visibles.length) {
      cuerpo.append(vacio({ ilus: 'busqueda', titulo: 'Sin resultados', texto: q ? `No hay clientes que coincidan con "${q}".` : 'Ningún cliente en este filtro.' }));
      return;
    }
    const grupos = new Map();
    for (const f of visibles) {
      const l = letra(f.c.nombre);
      if (!grupos.has(l)) grupos.set(l, []);
      grupos.get(l).push(f);
    }
    for (const [l, arr] of grupos) {
      const ancla = `letra-${l === '#' ? 'num' : l}`;
      cuerpo.append(h('div.alpha-section', { id: ancla }, l),
        h('div.list', arr.map(({ c, r }) => {
          const e = r.exposicion;
          const sinCred = r.estadoGeneral === 'sin_creditos';
          const sub = sinCred ? telefonoBonito(c.telefono) : plural(e.activos, 'crédito activo', 'créditos activos');
          const [estado, tono] = { atraso: ['Con atraso', 'danger'], al_dia: ['Al día', 'success'], sin_creditos: ['Sin créditos', ''] }[r.estadoGeneral] ?? ['', ''];
          return h('button.list-item.has-avatar', { type: 'button', onclick: () => router.navegar(`#/clientes/${c.id}`) },
            avatar(c.nombre, c.id),
            h('div.grow', h('div.title', c.nombre), h('div.sub', sub)),
            h('div.trail', sinCred ? null : h('span.amount', cop(e.saldoPorCobrar)), h('span.status', { class: tono }, estado)),
            icon('chevron', 'chev'));
        })));
    }
    // Índice alfabético lateral (solo si la lista es larga)
    if (visibles.length > 12 && grupos.size > 3) {
      for (const l of grupos.keys()) {
        indice.append(h('button', { type: 'button', 'aria-label': `Ir a la letra ${l}`, onclick: () => saltar(l) }, l));
      }
      let ultima = null;
      indice.ontouchmove = (e) => {
        const t = e.touches[0];
        const el = document.elementFromPoint(t.clientX, t.clientY);
        if (el?.parentElement === indice && el.textContent !== ultima) { ultima = el.textContent; saltar(ultima); }
        e.preventDefault();
      };
    }
  }
  function saltar(l) {
    const destino = v.el.querySelector(`#letra-${l === '#' ? 'num' : l}`);
    if (!destino) return;
    vibrar('seleccion');
    v.el.scrollTo({ top: destino.offsetTop - 60, behavior: 'auto' });
  }

  pintar();
  return {
    el: v.el,
    refrescar: pintar,
    alMostrar: () => { indice.hidden = false; },
    destruir: () => indice.remove(),
  };
}
