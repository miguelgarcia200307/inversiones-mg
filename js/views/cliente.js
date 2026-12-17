// Ficha del cliente: datos, acciones, calificación interna, exposición total, créditos y portal.
import { h, vaciar } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { avatar, pill, vacio, listaKV, filaInterruptor, botonNav } from '../ui/components.js';
import { hojaInfo } from '../ui/sheet.js';
import { confirmar } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { cop, telefonoBonito, telefonoWa, decimal, fechaCorta, plural } from '../core/format.js';
import { rpc, actualizar, intentar, traducir } from '../services/api.js';
import { urlPortal, abrirWhatsApp } from '../services/mensajes.js';
import { crearVista, seccion } from './_vista.js';
import { filaCredito } from './_filas.js';

export default async function cliente({ store, router, params }) {
  const id = Number(params.id);
  const editar = botonNav('editar', 'Editar cliente', () => abrirEditar());
  const v = crearVista({ titulo: 'Cliente', router, grande: false, derecha: [editar] });

  async function abrirEditar() {
    const c = store.cliente(id);
    if (!c) return;
    const { abrirFormCliente } = await import('./cliente-form.js');
    abrirFormCliente({ cliente: c, alEliminar: () => router.atras() });
  }

  function pintar() {
    vaciar(v.inner);
    const c = store.cliente(id);
    if (!c) {
      editar.hidden = true;
      v.inner.append(vacio({ ilus: 'clientes', titulo: 'Cliente no encontrado', texto: 'Puede que haya sido eliminado.', accion: { texto: 'Volver', fn: () => router.atras() } }));
      return;
    }
    editar.hidden = false;
    v.enc.setTitulo(c.nombre);
    const r = store.resumenCliente(id);
    const { estados } = store.derivados();
    const cal = r.calificacion;

    // ---------- Encabezado ----------
    const accion = (ic, texto, fn, clase = '') => h('button.action', { type: 'button', class: clase, onclick: fn }, h('span.circle', icon(ic)), h('span.lbl', texto));
    v.inner.append(
      h('div.stack', { style: { alignItems: 'center', textAlign: 'center', paddingTop: '8px' } },
        avatar(c.nombre, c.id, 'lg'),
        h('h1.t-title2', c.nombre),
        h('div.row', { style: { gap: '6px', justifyContent: 'center', flexWrap: 'wrap' } }, pill(r.estadoGeneral), pill(cal.nivel, cal.etiqueta)),
        h('div.actions-row.mt-8',
          accion('telefono', 'Llamar', () => { location.href = `tel:+${telefonoWa(c.telefono)}`; }),
          accion('whatsapp', 'WhatsApp', () => abrirWhatsApp(c.telefono, ''), 'wa'),
          accion('editar', 'Editar', abrirEditar),
          accion('maleta', 'Nuevo crédito', async () => {
            if (!navigator.onLine) { toast('Sin conexión', { tipo: 'aviso', detalle: 'Esta acción necesita internet.' }); return; }
            (await import('./nuevo-credito.js')).abrirNuevoCredito({ clienteId: c.id });
          }))));

    // ---------- Exposición ----------
    const e = r.exposicion;
    v.inner.append(seccion('Exposición total', h('div.grid-2',
      h('div.stat', h('div.k', 'Capital pendiente'), h('div.v.num', cop(e.capitalPendiente)), h('div.s', 'Tu dinero aún prestado')),
      h('div.stat', h('div.k', 'Saldo por cobrar'), h('div.v.num', cop(e.saldoPorCobrar)), h('div.s', plural(e.activos, 'crédito activo', 'créditos activos'))),
      h('div.stat', { class: e.vencidas ? 'danger' : '' }, h('div.k', 'Cuotas vencidas'), h('div.v.num', String(e.vencidas)), h('div.s', e.vencidas ? 'Requieren cobro' : 'Sin atrasos')),
      h('div.stat', { class: e.moraPendiente ? 'danger' : '' }, h('div.k', 'Mora pendiente'), h('div.v.num', cop(e.moraPendiente)), h('div.s', 'A la fecha de hoy')))));

    // ---------- Calificación ----------
    const infoCal = h('button.info-btn', { type: 'button', 'aria-label': 'Qué significa la calificación', onclick: () => hojaInfo('Calificación interna',
      'Se calcula sola con el historial de pagos del cliente. Solo tú la ves; nunca aparece en mensajes, PDF ni en el portal.',
      'Puntual: paga a tiempo o con atrasos mínimos. Regular: tiene cuotas vencidas hoy o atrasos frecuentes pero cortos. Riesgoso: atrasos largos (más de 15 días), un promedio alto de atraso, la mayoría de sus cuotas pagadas tarde o algún crédito castigado.',
      'Nuevo: todavía no tiene cuotas vencidas ni pagadas para evaluar.') }, icon('info'));
    v.inner.append(seccion(null, h('div.card',
      h('div.row', { style: { justifyContent: 'space-between' } }, h('div.card-title', { style: { margin: 0 } }, 'Calificación interna'), infoCal),
      h('div.row.mt-8', pill(cal.nivel, cal.etiqueta),
        h('span.t-subhead.ink-2', cal.nivel === 'nuevo' ? 'Sin historial suficiente' : `Atraso promedio ${decimal(cal.promedioAtraso, 1)} días · máximo ${plural(cal.maxAtraso, 'día', 'días')}`)))));

    // ---------- Datos ----------
    v.inner.append(seccion('Datos', h('div', listaKV([
      ['Teléfono', telefonoBonito(c.telefono)],
      ['Documento', c.documento],
      ['Dirección', c.direccion],
      ['Cliente desde', fechaCorta(String(c.created_at).slice(0, 10))],
    ]), c.notas ? h('div.card.mt-12', h('div.card-title', 'Notas'), h('p.t-callout', { style: { whiteSpace: 'pre-wrap' } }, c.notas)) : null)));

    // ---------- Créditos ----------
    const activos = r.creditos.filter((x) => x.estado === 'activo' || x.estado === 'castigado');
    const historial = r.creditos.filter((x) => x.estado === 'finalizado' || x.estado === 'renovado');
    v.inner.append(seccion('Créditos activos', activos.length
      ? h('div.list', activos.map((cr) => filaCredito(cr, estados.get(cr.id), { router })))
      : h('div.card.flat', { style: { background: 'transparent', padding: '4px' } }, h('p.t-subhead.ink-2', 'No tiene créditos activos.')),
    { accion: { texto: 'Nuevo crédito', fn: async () => (await import('./nuevo-credito.js')).abrirNuevoCredito({ clienteId: c.id }) } }));
    if (historial.length) v.inner.append(seccion('Historial', h('div.list', historial.map((cr) => filaCredito(cr, estados.get(cr.id), { router })))));

    // ---------- Portal ----------
    const url = urlPortal(c);
    const btnCopiar = h('button.btn.secondary', { type: 'button', disabled: !c.portal_activo }, icon('copiar'), 'Copiar');
    btnCopiar.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); vibrar('exito'); toast('Enlace copiado'); }
      catch { toast('No se pudo copiar', { tipo: 'error', detalle: url }); }
    });
    const btnCompartir = h('button.btn.secondary', { type: 'button', disabled: !c.portal_activo }, icon('compartir'), 'Compartir');
    btnCompartir.addEventListener('click', async () => {
      if (navigator.share) {
        try { await navigator.share({ title: 'Tu plan de pagos', text: `Hola ${c.nombre.split(' ')[0]}, aquí puedes consultar tu plan de pagos:`, url }); } catch { /* cancelado */ }
      } else abrirWhatsApp(c.telefono, `Aquí puedes consultar tu plan de pagos: ${url}`);
    });
    const btnRegenerar = h('button.btn.plain.block', { type: 'button' }, icon('refrescar'), 'Regenerar enlace');
    btnRegenerar.addEventListener('click', async () => {
      const ok = await confirmar({ titulo: '¿Regenerar el enlace?', mensaje: 'El enlace anterior dejará de funcionar. Tendrás que enviarle el nuevo al cliente.', confirmar: 'Regenerar', destructivo: true });
      if (!ok) return;
      await intentar(btnRegenerar, async () => {
        const token = await rpc('regenerar_token_portal', { p_cliente_id: c.id });
        store.parchear('clientes', { id: c.id, portal_token: token });
      }, { exito: 'Enlace regenerado' });
    });
    const sw = filaInterruptor('Portal activo', 'El cliente puede ver su plan con el enlace', c.portal_activo, async (val) => {
      try {
        const filas = await actualizar('clientes', { id: c.id }, { portal_activo: val });
        if (filas?.[0]) store.parchear('clientes', filas[0]);
        toast(val ? 'Portal activado' : 'Portal desactivado');
      } catch (err) { sw.input.checked = !val; toast(traducir(err).message, { tipo: 'error' }); }
    });
    v.inner.append(seccion('Portal del cliente', h('div.stack',
      h('div.list', sw, h('div.list-item', h('div.grow', h('div.sub', { style: { whiteSpace: 'normal', wordBreak: 'break-all', userSelect: 'text' } }, c.portal_activo ? url : 'El enlace está desactivado.')))),
      h('div.btn-row', btnCopiar, btnCompartir),
      btnRegenerar),
    { pie: 'Solo lectura: muestra el plan, las cuotas pagadas y la próxima cuota. Nunca muestra tasas ni ganancias.' }));
  }

  pintar();
  return { el: v.el, refrescar: pintar };
}
