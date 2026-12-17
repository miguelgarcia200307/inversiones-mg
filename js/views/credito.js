// Detalle del crédito: encabezado con progreso, pestañas Plan · Pagos · Rendimiento y acciones.
import { h, vaciar } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja, hojaInfo } from '../ui/sheet.js';
import {
  pill, segmentado, anillo, barra, listaKV, vacio, botonNav, filaInterruptor, stepper, inputDinero, campo, contador, campoNombreCredito,
} from '../ui/components.js';
import { apiladasCuotas, linea } from '../ui/chart.js';
import { confirmar, alerta } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { cop, pct, decimal, fechaCorta, fechaLarga, fechaHora, plural, parseDecimal, diffDias } from '../core/format.js';
import { indicadores } from '../core/calc.js';
import { describirMora } from '../core/mora.js';
import { FRECUENCIAS } from '../core/schedule.js';
import { nombreCredito } from '../core/templates.js';
import { rpc, actualizar, ejecutar, intentar } from '../services/api.js';
import { abrirEnviarPlan, enviarRecordatorio, abrirEnviarMensaje } from '../services/mensajes.js';
import { crearVista, seccion } from './_vista.js';
import { filaCuota, metodoTexto } from './_filas.js';

const FREC = Object.fromEntries(FRECUENCIAS.map((f) => [f.id, f]));

export default async function credito({ store, router, params }) {
  const id = Number(params.id);
  const mas = botonNav('mas3', 'Más acciones', () => menuMas());
  const v = crearVista({ titulo: 'Crédito', router, grande: false, derecha: [mas], ancho: true });
  let pestana = 'plan';
  const cuerpoPestana = h('div');

  const sinRed = () => {
    if (navigator.onLine) return false;
    toast('Sin conexión', { tipo: 'aviso', detalle: 'Esta acción necesita internet; los datos se muestran en modo lectura.' });
    return true;
  };

  async function pagar() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    const { abrirRegistrarPago } = await import('./registrar-pago.js');
    abrirRegistrarPago(cr);
  }
  const enviarPlan = () => { const cr = store.credito(id); if (cr) abrirEnviarPlan(cr); };
  const recordatorio = () => { const cr = store.credito(id); if (cr) enviarRecordatorio({ credito: cr }); };
  async function renovar() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    (await import('./nuevo-credito.js')).abrirNuevoCredito({ renovar: cr });
  }

  // ---------- Menú "Más" ----------
  function menuMas() {
    const cr = store.credito(id);
    if (!cr) return;
    const op = (ic, titulo, sub, fn, color = 'var(--brand)', fondo = 'var(--brand-50)') => h('button.menu-btn', { type: 'button', onclick: () => { hoja.cerrar(); setTimeout(fn, 160); } },
      h('span.lead-icon', { style: { background: fondo, color } }, icon(ic)), h('div', h('div.title', titulo), sub ? h('div.sub', sub) : null));
    const items = [];
    if (cr.estado === 'activo') {
      items.push(op('efectivo', 'Registrar pago', 'Completo, parcial o de varias cuotas', pagar, 'var(--success-ink)', 'var(--success-50)'));
      items.push(op('renovar', 'Renovar', 'Traslada el saldo a un crédito nuevo', renovar, 'var(--gold-600)', 'var(--gold-50)'));
    }
    if (cr.estado === 'castigado') items.push(op('efectivo', 'Registrar recuperación', 'Pago sobre el crédito castigado', pagar, 'var(--success-ink)', 'var(--success-50)'));
    items.push(op('editar', cr.titulo ? 'Cambiar nombre' : 'Ponerle nombre', cr.titulo ? `Ahora: ${cr.titulo}` : 'Ej.: Financiación de zapatos y reloj', cambiarNombre));
    items.push(op('enviar', 'Enviar plan de pagos', 'Mensaje o PDF', enviarPlan));
    if (cr.estado === 'activo' || cr.estado === 'castigado') items.push(op('campana', 'Enviar recordatorio', 'Según el estado de la cuota', recordatorio, 'var(--info)', 'var(--info-50)'));
    if (cr.estado === 'activo') {
      const conPagos = store.pagosDe(id).length > 0;
      items.push(op('calendario', 'Corregir crédito', conPagos ? 'Tiene pagos: no se puede corregir' : 'Fecha de inicio, valor, cuotas o cliente', corregir));
    }
    items.push(op('editar', 'Editar mora o notas', 'Las cuotas no cambian', editar, 'var(--ink-2)', 'var(--surface-2)'));
    if (cr.estado === 'activo') items.push(op('castigar', 'Castigar crédito', 'Marcarlo como pérdida', castigar, 'var(--danger)', 'var(--danger-50)'));
    if (cr.estado === 'castigado') items.push(op('deshacer', 'Reactivar crédito', 'Vuelve a la cartera activa', reactivar));
    items.push(op('basura', 'Eliminar crédito', 'Borra el crédito y su plan', eliminarCredito, 'var(--danger)', 'var(--danger-50)'));
    const hoja = abrirHoja({ titulo: `${nombreCredito(cr)} · ${cr.codigo}`, contenido: h('div.menu-list', items) });
  }

  // ---------- Nombre del crédito (opcional, se puede cambiar siempre) ----------
  function cambiarNombre() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    const porDefecto = `Crédito ${cr.consecutivo_cliente}`;
    let valor = cr.titulo ?? '';
    const muestra = h('div.callout', icon('whatsapp'), h('div'));
    const pintarMuestra = () => {
      const nombre = valor.trim() || porDefecto;
      vaciar(muestra.lastChild);
      muestra.lastChild.append('En los mensajes dirá: ', h('em', `«… de tu `, h('strong', nombre), ` (${cr.codigo})»`));
    };
    const guardar = h('button.btn.block', { type: 'button' }, icon('check'), 'Guardar');
    guardar.addEventListener('click', async () => {
      const titulo = valor.trim() || null;
      if (titulo === (cr.titulo ?? null)) { hoja.cerrar(true); return; }
      try {
        const filas = await ejecutar(guardar, () => actualizar('creditos', { id }, { titulo }), { exito: titulo ? 'Nombre guardado' : 'Nombre quitado' });
        if (filas?.[0]) store.parchear('creditos', filas[0]);
        hoja.cerrar(true);
      } catch { /* mostrado */ }
    });
    const hoja = abrirHoja({
      titulo: 'Nombre del crédito', detente: 'completa', izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
      contenido: h('div.stack',
        campoNombreCredito(valor, (v) => { valor = v; pintarMuestra(); }, { porDefecto }),
        muestra),
      pie: guardar,
    });
    pintarMuestra();
  }

  // ---------- Editar mora o notas ----------
  function editar() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    const s = { mora_activa: cr.mora_activa, mora_dias_gracia: Number(cr.mora_dias_gracia), mora_tipo: cr.mora_tipo, mora_valor: Number(cr.mora_valor), mora_tope: Number(cr.mora_tope || 0), notas: cr.notas ?? '' };
    const zona = h('div');
    const pintar = () => {
      vaciar(zona);
      zona.append(h('div.list', filaInterruptor('Cobrar mora', 'Recargo por cada día de atraso', s.mora_activa, (val) => { s.mora_activa = val; pintar(); })));
      if (!s.mora_activa) return;
      const valor = s.mora_tipo === 'fijo'
        ? inputDinero({ valor: s.mora_valor, etiqueta: 'Pesos por día', onInput: (n) => { s.mora_valor = n; } })
        : Object.assign(h('input.input.num', { type: 'text', inputmode: 'decimal', 'aria-label': 'Porcentaje diario' }), { value: s.mora_valor ? decimal(s.mora_valor, 4).replace(/\./g, '') : '' });
      if (s.mora_tipo === 'porcentaje') valor.addEventListener('input', () => { const n = parseDecimal(valor.value); s.mora_valor = Number.isFinite(n) ? Math.min(n, 100) : 0; });
      zona.append(h('div.stack.mt-12',
        h('div.grid-2',
          h('div.field', h('span.field-label', 'Días de gracia'), stepper({ valor: s.mora_dias_gracia, min: 0, max: 365, etiqueta: 'Días de gracia', onChange: (n) => { s.mora_dias_gracia = n; } })),
          h('div.field', h('span.field-label', 'Tipo'), segmentado([{ id: 'fijo', texto: '$ / día' }, { id: 'porcentaje', texto: '% / día' }], s.mora_tipo, (t) => { s.mora_tipo = t; s.mora_valor = t === 'fijo' ? 5000 : 1; pintar(); }, { etiqueta: 'Tipo de mora' }))),
        s.mora_tipo === 'fijo' ? campo('Pesos por día de atraso', valor) : h('div.field', h('span.field-label', '% diario sobre el saldo de la cuota'), h('div.input-group', valor, h('span.suffix', '%'))),
        campo('Tope por cuota (opcional)', inputDinero({ valor: s.mora_tope, placeholder: 'Sin tope', etiqueta: 'Tope', onInput: (n) => { s.mora_tope = n; } }))));
    };
    const notas = h('textarea.textarea', { rows: 4, maxlength: 2000, placeholder: 'Notas privadas del crédito' });
    notas.value = s.notas;
    const guardar = h('button.btn.block', { type: 'button' }, icon('check'), 'Guardar');
    guardar.addEventListener('click', async () => {
      if (s.mora_activa && !(s.mora_valor > 0)) { vibrar('error'); toast('Escribe el valor de la mora o desactívala', { tipo: 'aviso' }); return; }
      try {
        const filas = await ejecutar(guardar, () => actualizar('creditos', { id }, {
          mora_activa: s.mora_activa, mora_dias_gracia: s.mora_dias_gracia, mora_tipo: s.mora_tipo,
          mora_valor: s.mora_activa ? Number(Number(s.mora_valor).toFixed(4)) : 0,
          mora_tope: s.mora_activa && s.mora_tope > 0 ? s.mora_tope : null, notas: notas.value.trim() || null,
        }), { exito: 'Cambios guardados' });
        if (filas?.[0]) store.parchear('creditos', filas[0]);
        hoja.cerrar(true);
      } catch { /* mostrado */ }
    });
    const hoja = abrirHoja({
      titulo: 'Mora y notas', detente: 'completa', izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
      contenido: h('div.stack',
        h('div.callout', icon('info'), h('div', 'Los cambios de mora aplican a las cuotas pendientes desde ahora. La mora ya cobrada o condonada no cambia. El valor y las fechas de las cuotas son fijos.')),
        zona, campo('Notas', notas)),
      pie: guardar,
    });
    pintar();
  }

  // ---------- Corregir condiciones (solo sin pagos) ----------
  async function corregir() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    const n = store.pagosDe(id).length;
    if (n > 0) {
      await alerta('Este crédito ya tiene pagos',
        `Tiene ${plural(n, 'pago registrado', 'pagos registrados')}. Para cambiar la fecha o las condiciones, deshaz los pagos en la pestaña Pagos, o elimina el crédito y créalo de nuevo.`);
      return;
    }
    (await import('./nuevo-credito.js')).abrirNuevoCredito({ editar: cr });
  }

  // ---------- Eliminar ----------
  async function eliminarCredito() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    const hijo = store.datos().creditos.find((x) => x.credito_origen_id === cr.id);
    if (hijo) {
      await alerta('Primero elimina la renovación', `Este crédito se renovó en ${nombreCredito(hijo)} · ${hijo.codigo}. Elimina ese crédito y este volverá a quedar activo.`);
      return;
    }
    const pagos = store.pagosDe(id).filter((p) => p.metodo !== 'renovacion');
    const ant = cr.credito_origen_id ? store.credito(cr.credito_origen_id) : null;
    const partes = ['Se borran el crédito, sus cuotas y su desembolso de la caja.'];
    if (pagos.length) partes.push(`También se borran ${plural(pagos.length, 'pago', 'pagos')} por ${cop(pagos.reduce((t, p) => t + Number(p.valor_total), 0))}.`);
    if (ant) partes.push(`${nombreCredito(ant)} · ${ant.codigo} vuelve a quedar activo con su saldo.`);
    partes.push('No se puede deshacer.');
    const ok = await confirmar({ titulo: `¿Eliminar ${nombreCredito(cr)} · ${cr.codigo}?`, mensaje: partes.join(' '), confirmar: 'Eliminar', destructivo: true });
    if (!ok) return;
    if (pagos.length) {
      const txt = await confirmar({ titulo: 'Confirma la eliminación', mensaje: 'Este crédito tiene pagos. Escribe ELIMINAR para borrarlo junto con sus pagos.', confirmar: 'Eliminar', destructivo: true,
        campo: { placeholder: 'ELIMINAR', requerido: true } });
      if (!txt) return;
      if (txt.toUpperCase() !== 'ELIMINAR') { vibrar('error'); toast('No se eliminó', { tipo: 'aviso', detalle: 'Escribe ELIMINAR para confirmar.' }); return; }
    }
    try {
      await rpc('eliminar_credito', { p_credito_id: id });
      vibrar('exito');
      toast('Crédito eliminado', { detalle: `${nombreCredito(cr)} · ${cr.codigo}` });
      router.atras();
      await store.recargar();
    } catch (err) { vibrar('error'); toast(err.message, { tipo: 'error' }); }
  }

  // ---------- Castigar (doble confirmación y nota) ----------
  async function castigar() {
    const cr = store.credito(id);
    if (!cr || sinRed()) return;
    const e = store.derivados().estados.get(id);
    const ok1 = await confirmar({ titulo: '¿Castigar este crédito?', destructivo: true, confirmar: 'Continuar',
      mensaje: `Se registra una pérdida de ${cop(e.capitalPendiente)} (capital no recuperado) y sale de la cartera activa. Si el cliente paga después, podrás registrar la recuperación.` });
    if (!ok1) return;
    const nota = await confirmar({ titulo: 'Confirma el castigo', mensaje: 'Escribe una nota que explique por qué.', confirmar: 'Castigar', destructivo: true,
      campo: { placeholder: 'Ej.: el cliente se fue de la ciudad', multilinea: true, requerido: true, minimo: 3 } });
    if (!nota) return;
    try {
      await rpc('castigar_credito', { p_credito_id: id, p_nota: nota });
      await store.recargar(['creditos']);
      vibrar('exito');
      toast('Crédito castigado', { detalle: `Pérdida de ${cop(e.capitalPendiente)}` });
    } catch (err) { vibrar('error'); toast(err.message, { tipo: 'error' }); }
  }

  async function reactivar() {
    if (sinRed()) return;
    const ok = await confirmar({ titulo: '¿Reactivar el crédito?', mensaje: 'Vuelve a la cartera activa y deja de contarse como pérdida.', confirmar: 'Reactivar' });
    if (!ok) return;
    try {
      await rpc('reactivar_credito', { p_credito_id: id });
      await store.recargar(['creditos']);
      vibrar('exito'); toast('Crédito reactivado');
    } catch (err) { vibrar('error'); toast(err.message, { tipo: 'error' }); }
  }

  // ------------------------------------------------------------------
  // Pintado
  // ------------------------------------------------------------------
  function pintar() {
    vaciar(v.inner);
    const cr = store.credito(id);
    if (!cr) {
      mas.hidden = true;
      v.inner.append(vacio({ ilus: 'creditos', titulo: 'Crédito no encontrado', texto: 'Puede que se haya eliminado o que tu sesión haya cambiado.', accion: { texto: 'Volver', fn: () => router.atras() } }));
      return;
    }
    mas.hidden = false;
    const cl = store.cliente(cr.cliente_id);
    const e = store.derivados().estados.get(id);
    v.enc.setTitulo(`${nombreCredito(cr)} · ${cr.codigo}`);

    // ---------- Encabezado ----------
    const accion = (ic, texto, fn, clase = '') => h('button.action', { type: 'button', class: clase, onclick: fn }, h('span.circle', icon(ic)), h('span.lbl', texto));
    const acciones = [];
    if (cr.estado === 'activo' || cr.estado === 'castigado') acciones.push(accion('efectivo', cr.estado === 'castigado' ? 'Recuperar' : 'Pagar', pagar));
    acciones.push(accion('enviar', 'Enviar plan', enviarPlan));
    if (cr.estado === 'activo') acciones.push(accion('whatsapp', 'Recordar', recordatorio, 'wa'), accion('renovar', 'Renovar', renovar));
    acciones.push(accion('mas3', 'Más', menuMas));

    v.inner.append(h('div.card', { style: { marginTop: '8px' } },
      h('div.row', { style: { alignItems: 'center' } },
        anillo(e.cuotasTotales ? e.cuotasPagadas / e.cuotasTotales : 0, `${e.cuotasPagadas}/${e.cuotasTotales}`, 'cuotas'),
        h('div.grow', { style: { minWidth: 0 } },
          h('div.row', { style: { gap: '6px', flexWrap: 'wrap' } }, pill(cr.estado), e.vencidas && cr.estado === 'activo' ? pill('vencida', plural(e.vencidas, 'vencida', 'vencidas')) : null),
          h('button.link-like.t-headline', { type: 'button', style: { background: 'none', border: 0, padding: '6px 0 0', cursor: 'pointer', textAlign: 'left', color: 'var(--ink)', minHeight: '32px', display: 'flex', alignItems: 'center', gap: '4px' }, onclick: () => cl && router.navegar(`#/clientes/${cl.id}`) }, cl?.nombre ?? 'Cliente', icon('chevron')),
          h('div.t-footnote.ink-2', `${cop(cr.valor_cuota)} ${FREC[cr.frecuencia]?.nombre.toLowerCase()} · ${cr.num_cuotas} cuotas`),
          h('button.btn.small.plain', { type: 'button', style: { padding: '0', minHeight: '32px', gap: '4px' }, onclick: cambiarNombre },
            icon('editar'), cr.titulo ? 'Cambiar nombre' : 'Ponerle nombre'))),
      h('div.divider'),
      h('div.grid-2',
        h('div', h('div.t-footnote.ink-2', cr.estado === 'activo' || cr.estado === 'castigado' ? 'Saldo por cobrar' : 'Total cobrado'), h('div.t-title3.num', cop(cr.estado === 'activo' || cr.estado === 'castigado' ? e.saldoPendiente : e.cobrado))),
        h('div', h('div.t-footnote.ink-2', 'Capital recuperado'), h('div.t-title3.num', cop(e.capitalRecuperado)), h('div.mt-8', barra(e.avanceCapital, { dorada: true, fina: true, etiqueta: 'Capital recuperado' })))),
      e.moraPendiente > 0 ? h('div.callout.danger.mt-12', icon('alerta'), h('div', `Mora pendiente: ${cop(e.moraPendiente)}. Total vencido hoy: ${cop(e.totalHoy)}.`)) : null,
    ));
    v.inner.append(h('div.actions-row.mt-16', acciones));

    // ---------- Avisos de estado ----------
    if (cr.estado === 'castigado') {
      v.inner.append(h('div.callout.danger.mt-16', icon('castigar'), h('div',
        h('strong', `Castigado el ${fechaCorta(String(cr.castigado_at).slice(0, 10))}. `), `Pérdida actual: ${cop(e.capitalPendiente)}. `, cr.nota_castigo ? `Nota: ${cr.nota_castigo}` : '')));
    }
    if (cr.estado === 'renovado') {
      const nuevo = store.datos().creditos.find((x) => x.credito_origen_id === cr.id);
      v.inner.append(h('button.callout.gold.mt-16', { type: 'button', style: { width: '100%', border: 0, textAlign: 'left', cursor: 'pointer' }, onclick: () => nuevo && router.navegar(`#/credito/${nuevo.id}`) },
        icon('renovar'), h('div', `Renovado el ${fechaCorta(String(cr.finalizado_at).slice(0, 10))}.${nuevo ? ` Continúa en ${nombreCredito(nuevo)} · ${nuevo.codigo}.` : ''}`), nuevo ? icon('chevron') : null));
    }
    if (cr.credito_origen_id) {
      const ant = store.credito(cr.credito_origen_id);
      v.inner.append(h('button.callout.mt-16', { type: 'button', style: { width: '100%', border: 0, textAlign: 'left', cursor: 'pointer' }, onclick: () => ant && router.navegar(`#/credito/${ant.id}`) },
        icon('renovar'), h('div', `Renovación${ant ? ` de ${nombreCredito(ant)}` : ''}: saldo trasladado ${cop(cr.saldo_trasladado)} + efectivo nuevo ${cop(cr.efectivo_entregado)}.`), ant ? icon('chevron') : null));
    }
    if (cr.estado === 'finalizado') {
      v.inner.append(h('div.callout.mt-16', icon('trofeo'), h('div', `Finalizado el ${fechaCorta(String(cr.finalizado_at).slice(0, 10))}. Cobraste ${cop(e.cobrado)} en total.`)));
    }

    // ---------- Pestañas ----------
    const seg = segmentado([{ id: 'plan', texto: 'Plan' }, { id: 'pagos', texto: 'Pagos', count: store.pagosDe(id).length }, { id: 'rendimiento', texto: 'Rendimiento' }], pestana, (p) => { pestana = p; pintarPestana(); }, { etiqueta: 'Secciones del crédito' });
    v.inner.append(h('div.mt-24', seg), cuerpoPestana);
    pintarPestana();
  }

  function pintarPestana() {
    vaciar(cuerpoPestana);
    const cr = store.credito(id);
    if (!cr) return;
    if (pestana === 'plan') cuerpoPestana.append(...pestanaPlan(cr));
    else if (pestana === 'pagos') cuerpoPestana.append(...pestanaPagos(cr));
    else cuerpoPestana.append(...pestanaRendimiento(cr));
  }

  // ---------- Plan ----------
  function pestanaPlan(cr) {
    const hoy = store.derivados().hoy;
    const cuotas = store.cuotasDe(id);
    return [
      seccion(null, h('div.list', cuotas.map((c) => filaCuota(c, cr, hoy)))),
      seccion('Condiciones', listaKV([
        ['Valor prestado', cop(cr.monto)],
        ['Cuota', `${cop(cr.valor_cuota)} · ${FREC[cr.frecuencia]?.nombre.toLowerCase()}`],
        ['Inicio', fechaCorta(cr.fecha_inicio)],
        ['Última cuota', fechaCorta(cuotas[cuotas.length - 1]?.fecha_vencimiento)],
        ['Fechas', cr.regla_fechas === 'mismo_dia_mes' ? 'Mismo día de cada mes' : 'Días exactos'],
        ['Mora', h('span', { style: { fontWeight: 500, fontSize: '14px' } }, describirMora(cr, cop))],
        ['Creado', fechaHora(cr.created_at)],
      ]), { pie: cr.notas ? `Notas: ${cr.notas}` : null }),
    ];
  }

  // ---------- Pagos ----------
  function pestanaPagos(cr) {
    const pagos = store.pagosDe(id);
    if (!pagos.length) return [h('div.mt-16', vacio({ ilus: 'cobros', titulo: 'Aún no hay pagos', texto: 'Los pagos que registres aparecen aquí con su distribución.', accion: cr.estado === 'activo' ? { texto: 'Registrar pago', icono: 'efectivo', fn: pagar } : null }))];
    const cuotas = new Map(store.cuotasDe(id).map((c) => [c.id, c]));
    const apps = store.aplicacionesDe(id);
    const ultimo = pagos[0];
    const tarjetas = pagos.map((p) => {
      const ap = apps.filter((a) => a.pago_id === p.id).sort((a, b) => (cuotas.get(a.cuota_id)?.numero ?? 0) - (cuotas.get(b.cuota_id)?.numero ?? 0));
      const puedeDeshacer = p.id === ultimo.id && p.metodo !== 'renovacion' && cr.estado !== 'renovado' && (Date.now() - new Date(p.created_at).getTime()) < 30 * 86400000;
      const btnDeshacer = puedeDeshacer ? h('button.btn.small.tinted-danger', { type: 'button' }, icon('deshacer'), 'Deshacer') : null;
      btnDeshacer?.addEventListener('click', async () => {
        if (!navigator.onLine) { toast('Sin conexión', { tipo: 'aviso' }); return; }
        const { deshacerUltimo } = await import('./registrar-pago.js');
        await deshacerUltimo(p.id);
      });
      const btnComprobante = p.metodo !== 'renovacion' ? h('button.btn.small.secondary', { type: 'button', onclick: () => abrirEnviarMensaje({ credito: cr, clave: 'pago_recibido', pago: p, titulo: 'Comprobante de pago' }) }, icon('whatsapp'), 'Comprobante') : null;
      return h('div.card', { style: { padding: '0', overflow: 'hidden' } },
        h('div.row', { style: { padding: '14px 16px 10px', alignItems: 'flex-start' } },
          h('div.grow', h('div.t-headline.num', cop(p.valor_total)), h('div.t-footnote.ink-2', `${fechaLarga(p.fecha_pago)} · ${metodoTexto(p.metodo)}`)),
          p.metodo === 'renovacion' ? h('span.pill.gold', 'Renovación') : h('span.pill.success', icon('check'), 'Recibido')),
        h('div.dist', ap.map((a) => {
          const c = cuotas.get(a.cuota_id);
          const partes = [a.a_cuota > 0 ? `cuota ${cop(a.a_cuota)}` : null, a.a_mora > 0 ? `mora ${cop(a.a_mora)}` : null, a.mora_condonada > 0 ? `condonada ${cop(a.mora_condonada)}` : null].filter(Boolean);
          return h('div.dist-row', h('span.n', String(c?.numero ?? '·')),
            h('div', h('div.d1', `Cuota ${c?.numero ?? ''}${c ? ` · ${fechaCorta(c.fecha_vencimiento)}` : ''}`), h('div.d2', partes.join(' · '))),
            h('span.amt', cop(a.a_cuota + a.a_mora)));
        })),
        p.nota ? h('div.t-footnote.ink-2', { style: { padding: '0 16px 10px' } }, `Nota: ${p.nota}`) : null,
        btnComprobante || btnDeshacer ? h('div.row', { style: { padding: '4px 16px 14px', gap: '8px', justifyContent: 'flex-end' } }, btnComprobante, btnDeshacer) : null);
    });
    return [h('div.stack.mt-16', tarjetas), h('div.section-foot', 'Solo se puede deshacer el último pago de un crédito, dentro de los 30 días siguientes a su registro.')];
  }

  // ---------- Rendimiento (sección 8) ----------
  function pestanaRendimiento(cr) {
    const aj = store.ajustes();
    const e = store.derivados().estados.get(id);
    const x = indicadores({ monto: cr.monto, valorCuota: cr.valor_cuota, numCuotas: cr.num_cuotas, frecuencia: cr.frecuencia, fechaInicio: cr.fecha_inicio, regla: cr.regla_fechas, tasaReferenciaEA: aj.tasa_referencia_ea });
    if (!x) return [];
    const info = (t, ...p) => h('button.info-btn', { type: 'button', 'aria-label': `Qué es ${t}`, onclick: () => hojaInfo(t, ...p) }, icon('info'));
    const cifra = (clase, k, valor, sub, i) => {
      const val = h('div.v');
      contador(val, valor.n, valor.f);
      return h('div.stat', { class: clase }, h('div.k', k, i), val, sub ? h('div.s', sub) : null);
    };
    const meses = x.meses;
    const mesesTxt = Number.isInteger(meses) ? plural(meses, 'mes', 'meses') : `${decimal(meses, 1)} meses`;

    const explicacion = h('p.explain');
    explicacion.append(
      'Prestaste ', h('b', cop(x.monto)), ' y vas a recibir ', h('b', cop(x.total)), '. Ganas ', h('b.gold', cop(x.ganancia)),
      ', es decir, el ', h('b', pct(x.rentabilidad, 1)), ` de lo que prestaste en ${mesesTxt}. `,
      'Dividido en partes iguales eso es ', h('b', `${pct(x.tasaPlanaMensual)} por mes`), ' (tasa plana). ',
      'Pero como cada cuota te devuelve una parte del capital, tu dinero prestado va bajando mientras la ganancia sigue igual: en realidad tu plata está rindiendo ',
      h('b', `${pct(x.tirMensual)} mensual`), '. Esa es la tasa efectiva, la que importa para comparar inversiones.');

    const eq = x.equilibrio;
    const bloques = [
      h('div.grid-3.mt-16',
        cifra('gold', 'Ganancia total', { n: x.ganancia, f: (n) => cop(Math.round(n)) }, pct(x.rentabilidad, 1),
          info('Ganancia total', 'Es todo lo que vas a recibir menos lo que prestaste. No incluye la mora: la mora cobrada es ganancia extra.')),
        cifra('', 'Tasa plana', { n: x.tasaPlanaMensual * 100, f: (n) => `${decimal(n, 2)} %` }, 'mensual',
          info('Tasa plana', 'La ganancia total dividida en partes iguales entre los meses del crédito. Es como se calcula el interés en el negocio (interés simple sobre el monto inicial).')),
        cifra('brand', 'Tasa efectiva real', { n: x.tirMensual * 100, f: (n) => `${decimal(n, 2)} %` }, `mensual · ${pct(x.ea, 1)} EA`,
          info('Tasa efectiva (TIR)', 'Es el rendimiento real de tu dinero considerando que cada cuota te devuelve capital. Se calcula resolviendo la tasa que iguala lo prestado con el valor presente de las cuotas.', 'EA (efectiva anual) es esa misma tasa llevada a un año, para compararla con un CDT o una cuenta de ahorros.'))),
      seccion(null, h('div.card', explicacion)),
      seccion('Tu capital, cuota a cuota', h('div.card',
        eq ? h('p.t-subhead', { style: { marginBottom: '10px' } }, `Desde la cuota ${eq.numero}${eq.fecha ? ` (${fechaCorta(eq.fecha)})` : ''} ya recuperaste tu dinero; lo que viene es ganancia pura.`) : null,
        apiladasCuotas({ serie: x.serie, equilibrio: eq, etiqueta: 'Capital y ganancia por cuota' })),
      { accion: { texto: '¿Qué muestra?', fn: () => hojaInfo('Capital y ganancia por cuota', 'Cada barra es una cuota. La parte verde es dinero tuyo que vuelve (capital) y la dorada es ganancia. Se cuenta "en efectivo": primero recuperas todo el capital y después todo es ganancia.', 'La línea punteada marca el punto de equilibrio. Toca una barra para ver el detalle de esa cuota.') } }),
      seccion('Capital en la calle', h('div.card',
        h('p.t-subhead', { style: { marginBottom: '10px' } }, `Así baja lo que sigue prestado de tus ${cop(x.monto)}, cuota a cuota${eq ? `, hasta llegar a $0 en la cuota ${eq.numero}` : ''}.`),
        linea({
          puntos: [{ x: '0', titulo: 'Al prestar', y: x.monto }, ...x.serie.map((s) => ({ x: String(s.numero), titulo: `Después de la cuota ${s.numero}`, y: s.capitalEnLaCalle }))],
          nombre: 'En la calle', columna: 'Momento', etiqueta: 'Capital que sigue prestado después de cada cuota',
          marca: eq ? { indice: eq.numero, texto: `Equilibrio · cuota ${eq.numero}` } : null,
        })),
      { accion: { texto: '¿Qué muestra?', fn: () => hojaInfo('Capital en la calle', 'Es cuánto de tu dinero sigue prestado después de cada cuota, contando "en efectivo": cada peso que entra primero te devuelve el capital.', 'Cuando la línea toca $0 ya recuperaste lo que prestaste; desde ahí, cada cuota es ganancia.') } }),
      h('div.grid-2-lg',
        seccion('Al finalizar', listaKV([
          ['Capital recuperado', cop(x.monto)],
          ['Ganancia', cop(x.ganancia), 'c-gold'],
          ['Fecha final', fechaCorta(x.fechaFinal)],
        ], { total: ['Total', cop(x.total)] })),
        seccion('Hasta hoy', h('div', listaKV([
          ['Cobrado', cop(e.cobrado)],
          ['Ganancia realizada', cop(e.gananciaRealizada), 'c-gold'],
          ['Mora cobrada', cop(e.moraCobrada)],
          e.moraCondonada ? ['Mora condonada', cop(e.moraCondonada)] : null,
          cr.estado === 'activo' || cr.estado === 'castigado' ? ['Pendiente por cobrar', cop(e.saldoPendiente)] : null,
          cr.estado === 'castigado' ? ['Pérdida (capital no recuperado)', cop(e.perdida), 'c-danger'] : null,
        ], { total: ['Avance', pct(e.avance, 0)] }), h('div.mt-8', barra(e.avance, { etiqueta: 'Avance del crédito' }))))),
    ];
    if (x.comparacion) {
      const c = x.comparacion;
      bloques.push(seccion('Comparación', h('div.callout.gold', icon('banco'), h('div',
        `Con un CDT al ${decimal(c.refEA * 100, 2)} % EA, tus ${cop(x.monto)} te habrían dado aprox. ${cop(c.gananciaRef)} en el mismo plazo (${plural(x.diasTotales, 'día', 'días')}). `,
        h('strong', Number.isFinite(c.vecesGanancia) ? `Este crédito te deja ${decimal(c.vecesGanancia, 1)} veces esa ganancia.` : ''))),
      { pie: 'Puedes cambiar la tasa de referencia en Ajustes.' }));
    }
    if (diffDias(cr.fecha_inicio, store.derivados().hoy) < 0) bloques.unshift(h('div.callout.mt-16', icon('calendario'), h('div', `Este crédito inicia el ${fechaLarga(cr.fecha_inicio)}.`)));
    return bloques;
  }

  pintar();
  return { el: v.el, refrescar: pintar };
}
