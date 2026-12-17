// Centro de notificaciones (desde notificaciones_log) con estados leído / no leído.
import { h, vaciar } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { vacio, botonNav, pullToRefresh } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { fechaCorta, relativa, horaCorta, hoyBogota } from '../core/format.js';
import { supabase } from '../supabase.js';
import { traducir } from '../services/api.js';
import { crearVista } from './_vista.js';

const ICONO = { resumen: 'destello', previo: 'campana', vence_hoy: 'calendario', atraso: 'alerta', por_finalizar: 'bandera', cierre: 'reloj', prueba: 'check' };
const COLOR = { resumen: 'var(--gold-600)', previo: 'var(--info)', vence_hoy: 'var(--warning-ink)', atraso: 'var(--danger)', por_finalizar: 'var(--brand)', cierre: 'var(--ink-2)', prueba: 'var(--success-ink)' };

export default async function notificaciones({ store, router }) {
  const marcarTodo = botonNav('dobleCheck', 'Marcar todo como leído', () => marcarLeidas());
  const v = crearVista({ titulo: 'Notificaciones', router, derecha: [marcarTodo] });
  pullToRefresh(v.el, () => store.recargar(['notificaciones']).catch(() => {}));

  async function marcarLeidas(ids = null) {
    const pendientes = store.datos().notificaciones.filter((n) => !n.leida && (!ids || ids.includes(n.id)));
    if (!pendientes.length) return;
    if (!navigator.onLine) { toast('Sin conexión', { tipo: 'aviso' }); return; }
    const { error } = await supabase.from('notificaciones_log').update({ leida: true }).in('id', pendientes.map((n) => n.id));
    if (error) { toast(traducir(error).message, { tipo: 'error' }); return; }
    for (const n of pendientes) n.leida = true;
    store.parchear('notificaciones', { ...pendientes[0], leida: true });
    if (!ids) toast('Todo marcado como leído');
  }

  function abrir(n) {
    if (!n.leida) marcarLeidas([n.id]);
    const destino = n.url && /#\/credito\/\d+/.test(n.url) ? n.url.replace(/^.*#/, '#') : n.credito_id ? `#/credito/${n.credito_id}` : '#/cobros';
    router.navegar(destino);
  }

  function pintar() {
    vaciar(v.inner);
    const lista = store.datos().notificaciones;
    marcarTodo.disabled = !lista.some((n) => !n.leida);
    if (!lista.length) {
      v.inner.append(vacio({ ilus: 'notificaciones', titulo: 'Sin notificaciones', texto: 'Aquí verás los resúmenes, recordatorios y avisos de atraso. Actívalos en Ajustes.', accion: { texto: 'Ir a Ajustes', icono: 'ajustes', fn: () => router.navegar('#/ajustes') } }));
      return;
    }
    const hoy = hoyBogota();
    const grupos = new Map();
    for (const n of lista) {
      const dia = hoyBogota(new Date(n.enviado_at));
      if (!grupos.has(dia)) grupos.set(dia, []);
      grupos.get(dia).push(n);
    }
    for (const [dia, arr] of grupos) {
      const rel = relativa(dia, hoy);
      const titulo = rel === 'hoy' ? 'Hoy' : rel === 'ayer' ? 'Ayer' : fechaCorta(dia);
      v.inner.append(h('div.list-header', titulo), h('div.list', arr.map((n) => h('button.list-item.notif-item', { type: 'button', class: n.leida ? '' : 'unread', onclick: () => abrir(n), 'aria-label': `${n.leida ? '' : 'No leída. '}${n.titulo}. ${n.cuerpo}` },
        h('span.lead-icon.soft', { style: { '--c': COLOR[n.tipo] ?? 'var(--brand)' } }, icon(ICONO[n.tipo] ?? 'campana')),
        h('div.grow', h('div.title.wrap', n.titulo), h('div.sub', { style: { whiteSpace: 'normal' } }, n.cuerpo)),
        h('div.trail', { style: { alignSelf: 'flex-start', paddingTop: '2px' } }, h('span.status', horaCorta(n.enviado_at)))))));
    }
    v.inner.append(h('div.section-foot', 'Se guardan las 300 notificaciones más recientes.'));
  }

  pintar();
  return { el: v.el, refrescar: pintar };
}
