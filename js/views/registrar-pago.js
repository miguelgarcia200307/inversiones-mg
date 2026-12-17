// Hoja "Registrar pago": botones rápidos, fecha, método, nota, control de mora y vista previa
// de la distribución (la misma lógica que aplica la base de datos, peso a peso).
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja } from '../ui/sheet.js';
import { chips, segmentado, inputDinero, campo, marcaExito, confeti, avatar, vacio } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { cop, fechaCorta, coincide, plural } from '../core/format.js';
import { distribuirPago, valorRapido, deudaA } from '../core/payments.js';
import { nombreCredito } from '../core/templates.js';
import * as store from '../services/store.js';
import { rpc, ejecutar, traducir } from '../services/api.js';
import { abrirEnviarMensaje } from '../services/mensajes.js';
import { METODOS, filaCuota } from './_filas.js';

/** Selector de crédito (desde el menú "+ Nuevo" → Registrar pago). */
export function elegirCreditoYPagar() {
  const { estados, idx } = store.derivados();
  const creditos = store.datos().creditos
    .filter((c) => c.estado === 'activo' || c.estado === 'castigado')
    .map((c) => ({ c, cl: idx.clientes.get(c.cliente_id), e: estados.get(c.id) }))
    .filter((x) => x.e && x.e.saldoPendiente > 0)
    .sort((a, b) => (b.e.vencidas - a.e.vencidas) || String(a.e.proxima?.fecha_vencimiento).localeCompare(String(b.e.proxima?.fecha_vencimiento)));
  const lista = h('div.list');
  const buscar = h('input', { type: 'search', placeholder: 'Buscar cliente o código', 'aria-label': 'Buscar crédito', enterkeyhint: 'search', autocomplete: 'off' });
  const pintar = () => {
    vaciar(lista);
    const q = buscar.value;
    const filas = creditos.filter((x) => coincide(`${x.cl?.nombre ?? ''} ${x.c.codigo} ${x.cl?.documento ?? ''}`, q));
    if (!filas.length) {
      lista.append(vacio({ ilus: creditos.length ? 'busqueda' : 'creditos', titulo: creditos.length ? 'Sin resultados' : 'No hay créditos por cobrar', texto: creditos.length ? 'Prueba con otro nombre o código.' : 'Cuando crees un crédito, aquí podrás registrar sus pagos.' }));
      return;
    }
    for (const { c, cl, e } of filas) {
      lista.append(h('button.list-item.has-avatar', { type: 'button', onclick: () => { hoja.cerrar(); setTimeout(() => abrirRegistrarPago(c), 160); } },
        avatar(cl?.nombre ?? '?', cl?.id),
        h('div.grow', h('div.title', cl?.nombre ?? 'Cliente'), h('div.sub', `${nombreCredito(c)} · ${c.codigo}${c.estado === 'castigado' ? ' · Castigado' : ''}`)),
        h('div.trail', h('span.amount', cop(e.vencidas ? e.totalHoy : e.proxima ? Number(e.proxima.valor) - Number(e.proxima.pagado) : e.saldoPendiente)),
          h('span.t-caption', { class: e.vencidas ? 'c-danger' : 'ink-2' }, e.vencidas ? `${plural(e.vencidas, 'vencida', 'vencidas')}` : e.proxima ? `Vence ${fechaCorta(e.proxima.fecha_vencimiento)}` : ''))));
    }
  };
  buscar.addEventListener('input', debounce(pintar, 120));
  const hoja = abrirHoja({
    titulo: 'Registrar pago', detente: 'completa',
    contenido: h('div.stack', h('div.search', icon('buscar'), buscar), lista),
  });
  pintar();
  return hoja;
}

/**
 * Hoja de registro de pago de un crédito.
 * @param {object} credito
 * @param {{ alTerminar?: Function }} [op]
 */
export function abrirRegistrarPago(credito, op = {}) {
  const cliente = store.cliente(credito.cliente_id);
  const hoy = store.derivados().hoy;
  const cuotas = () => store.cuotasDe(credito.id);
  const minFecha = credito.fecha_inicio > hoy ? hoy : credito.fecha_inicio;
  let fecha = hoy;
  let metodo = 'efectivo';
  let modoMora = 'cobrar';
  let condonar = 0;
  let condonarEditado = false;
  let rapido = null;
  let enviado = false;

  const deuda = () => deudaA(credito, cuotas(), fecha);
  const moraCondonar = () => (modoMora === 'condonar' ? Math.min(condonar, deuda().moraTotal) : 0);

  // ---------- Controles ----------
  const valorInp = inputDinero({ grande: true, etiqueta: 'Valor del pago', onInput: () => { rapido = 'personalizado'; botonesRapidos.setValor('personalizado'); actualizar(); } });
  valorInp.setAttribute('enterkeyhint', 'done');
  const fechaInp = h('input.input', { type: 'date', value: fecha, max: hoy, min: minFecha, 'aria-label': 'Fecha del pago' });
  fechaInp.addEventListener('change', () => {
    const v = fechaInp.value;
    fecha = v && v <= hoy && v >= minFecha ? v : hoy;
    fechaInp.value = fecha;
    if (!condonarEditado) condonar = deuda().moraTotal;
    if (rapido && rapido !== 'personalizado') aplicarRapido(rapido);
    pintarMora();
    actualizar();
  });
  const nota = h('textarea.textarea', { rows: 2, maxlength: 500, placeholder: 'Opcional', 'aria-label': 'Nota del pago' });
  const metodos = chips(METODOS, metodo, (m) => { metodo = m; }, { scroll: true, etiqueta: 'Método de pago' });

  const opcionesRapidas = () => {
    const d = deuda();
    const vencidas = d.filas.filter((f) => f.vencida).length;
    const ops = [{ id: '1', texto: '1 cuota' }];
    if (d.filas.length >= 2) ops.push({ id: '2', texto: '2 cuotas' });
    if (vencidas > 0) ops.push({ id: 'vencido', texto: 'Todo lo vencido' });
    ops.push({ id: 'personalizado', texto: 'Valor personalizado' });
    return ops;
  };
  function aplicarRapido(id) {
    rapido = id;
    if (id === 'personalizado') { valorInp.focus(); return; }
    valorInp.setValor(valorRapido({ credito, cuotas: cuotas(), fecha, moraCondonar: moraCondonar() }, id));
  }
  const botonesRapidos = chips(opcionesRapidas(), null, (id) => { aplicarRapido(id); actualizar(); }, { scroll: true, etiqueta: 'Valores rápidos' });

  // ---------- Mora ----------
  const cajaMora = h('div');
  const condonarInp = inputDinero({ etiqueta: 'Mora a condonar', onInput: (v) => { condonarEditado = true; condonar = v; recalcularRapido(); actualizar(); } });
  function recalcularRapido() { if (rapido && rapido !== 'personalizado') aplicarRapido(rapido); }
  function pintarMora() {
    vaciar(cajaMora);
    const d = deuda();
    if (d.moraTotal <= 0) return;
    if (!condonarEditado) condonar = d.moraTotal;
    condonarInp.setValor(Math.min(condonar, d.moraTotal));
    cajaMora.append(
      h('div.list-header', 'Mora'),
      h('div.card', { style: { padding: '14px' } },
        h('div.row', { style: { justifyContent: 'space-between' } },
          h('div', h('div.t-callout', 'Mora pendiente'), h('div.t-footnote.ink-2', `A la fecha del pago (${fechaCorta(fecha)})`)),
          h('div.t-headline.c-danger.num', cop(d.moraTotal))),
        h('div.mt-12', segmentado([{ id: 'cobrar', texto: 'Cobrar mora' }, { id: 'condonar', texto: 'Condonar' }], modoMora, (m) => {
          modoMora = m;
          pintarMora();
          recalcularRapido();
          actualizar();
        }, { etiqueta: 'Tratamiento de la mora' })),
        modoMora === 'condonar'
          ? h('div.mt-12', campo('Valor a condonar', condonarInp, { ayuda: `Total o parcial, hasta ${cop(d.moraTotal)}. Queda registrado.` }))
          : null));
  }

  // ---------- Vista previa ----------
  const preview = h('div');
  const errorEl = h('div.callout.danger', { role: 'alert', hidden: true });
  const confirmarBtn = h('button.btn.block', { type: 'button' }, icon('check'), 'Confirmar pago');

  function actualizar() {
    const valor = valorInp.getValor();
    const r = distribuirPago({ credito, cuotas: cuotas(), valor, fecha, moraCondonar: moraCondonar() });
    vaciar(preview);
    const sinRed = !navigator.onLine;
    if (valor > 0 && !r.error) {
      preview.append(h('div.list-header', 'Así se aplica el pago'),
        h('div.list.dist', r.aplicaciones.map((a) => h('div.dist-row', { class: a.completa ? 'completa' : a.parcial || a.a_cuota > 0 ? 'parcial' : '' },
          h('span.n', a.completa ? icon('check') : String(a.numero)),
          h('div',
            h('div.d1', `Cuota ${a.numero} · ${fechaCorta(a.fecha_vencimiento)}`),
            h('div.d2', [
              a.completa ? 'Queda pagada' : a.a_cuota > 0 ? `Abono · faltan ${cop(a.saldo_despues)}` : 'Solo mora',
              a.a_mora > 0 ? `mora ${cop(a.a_mora)}` : null,
              a.mora_condonada > 0 ? `condonada ${cop(a.mora_condonada)}` : null,
            ].filter(Boolean).join(' · '))),
          h('span.amt', cop(a.a_cuota + a.a_mora))))),
        h('div.list-footer', r.cuotasCompletas > 0 ? `${plural(r.cuotasCompletas, 'cuota queda pagada', 'cuotas quedan pagadas')}. Máximo que puede pagar hoy: ${cop(r.maximo)}.` : `Máximo que puede pagar: ${cop(r.maximo)}.`));
    } else if (!r.error || valor === 0) {
      preview.append(h('div.list-footer', `Debe ${cop(r.maximo)} en total${r.moraTotal > 0 ? `, incluida la mora` : ''}.`));
    }
    const mostrarError = valor > 0 && r.error;
    errorEl.hidden = !mostrarError;
    vaciar(errorEl);
    if (mostrarError) errorEl.append(icon('alerta'), h('div', r.error));
    confirmarBtn.disabled = !!r.error || valor <= 0 || sinRed;
    vaciar(confirmarBtn);
    confirmarBtn.append(icon('check'), sinRed ? 'Sin conexión' : valor > 0 && !r.error ? `Confirmar pago de ${cop(valor)}` : 'Confirmar pago');
    return r;
  }

  confirmarBtn.addEventListener('click', async () => {
    const r = actualizar();
    if (r.error) { vibrar('error'); return; }
    const antes = new Set(cuotas().filter((c) => c.estado === 'pagada').map((c) => c.id));
    try {
      const res = await ejecutar(confirmarBtn, () => rpc('registrar_pago', {
        p_credito_id: credito.id, p_valor: r.valor, p_fecha: fecha, p_metodo: metodo,
        p_nota: nota.value.trim() || null, p_mora_condonar: r.moraCondonada,
      }));
      enviado = true;
      vibrar('exito');
      await store.recargar().catch(() => {});
      mostrarExito(res, r.valor, antes);
    } catch { /* ejecutar ya mostró el error con "Reintentar" */ }
  });

  // ---------- Éxito: check, tachado en vivo y comprobante ----------
  function mostrarExito(res, valor, antes) {
    const cr = store.credito(credito.id) ?? credito;
    const finalizado = !!res?.finalizado;
    const ids = new Set((res?.aplicaciones ?? []).map((a) => a.cuota_id));
    const afectadas = store.cuotasDe(credito.id).filter((c) => ids.has(c.id));
    hoja.setTitulo('Pago registrado');
    hoja.setIzquierda({ texto: 'Listo', fn: () => hoja.cerrar() });
    hoja.setContenido(h('div.stack',
      marcaExito(finalizado ? '¡Crédito finalizado!' : 'Pago registrado', `${cop(valor)} de ${cliente?.nombre ?? 'cliente'} · ${nombreCredito(cr)}`),
      h('div.list', afectadas.map((c) => filaCuota(c, cr, store.derivados().hoy, { recienPagada: c.estado === 'pagada' && !antes.has(c.id) }))),
    ));
    hoja.setPie(null);
    if (finalizado) confeti();
    toast(finalizado ? 'Crédito finalizado' : 'Pago registrado', {
      detalle: `${cop(valor)} · ${cliente?.nombre ?? ''}`,
      // Si se deshace, el comprobante ya no aplica: se cierra la hoja y no se ofrece enviarlo
      accion: { texto: 'Deshacer', fn: async () => { if (await deshacerUltimo(res.pago_id)) { deshecho = true; if (!hoja.cerrado) hoja.cerrar(true); } } },
      ms: 7000,
    });
    let deshecho = false;
    op.alTerminar?.(res);
    setTimeout(() => {
      if (hoja.cerrado || deshecho) return;
      ofrecerComprobante(cr, { valor_total: valor, fecha_pago: fecha }, finalizado);
    }, 1500);
  }

  function ofrecerComprobante(cr, pago, finalizado) {
    if (!cliente) return;
    const claves = finalizado ? ['credito_finalizado', 'pago_recibido'] : ['pago_recibido'];
    hoja.setTitulo('¿Enviar comprobante?');
    hoja.setContenido(h('div.stack',
      h('p.t-callout', { style: { textAlign: 'center' } }, '¿Enviar comprobante por WhatsApp?'),
      h('p.t-footnote.ink-2', { style: { textAlign: 'center', marginTop: '-6px' } }, 'Podrás revisar y editar el mensaje antes de enviarlo.'),
    ));
    const si = h('button.btn.whatsapp.block', { type: 'button' }, icon('whatsapp'), 'Enviar por WhatsApp');
    const no = h('button.btn.plain.block.mt-8', { type: 'button' }, 'Ahora no');
    si.addEventListener('click', () => {
      hoja.cerrar(true);
      setTimeout(() => abrirEnviarMensaje({ credito: cr, cliente, clave: claves[0], claves, pago, titulo: 'Comprobante de pago' }), 200);
    });
    no.addEventListener('click', () => hoja.cerrar(true));
    hoja.setPie(h('div', si, no));
    // Vista previa inmediata de la plantilla "Pago recibido" con el plan actualizado
    import('../services/mensajes.js').then(({ construirMensaje, burbujaWA }) => {
      if (hoja.cerrado) return;
      const texto = construirMensaje({ clave: claves[0], credito: cr, cliente, pago });
      hoja.body.firstChild?.append(h('div.wa-preview', burbujaWA(texto)));
    });
  }

  // ---------- Hoja ----------
  const d0 = deuda();
  const hoja = abrirHoja({
    titulo: 'Registrar pago', detente: 'completa',
    antesDeCerrar: async () => {
      if (enviado || !valorInp.getValor()) return true;
      const { confirmar } = await import('../ui/dialog.js');
      return confirmar({ titulo: '¿Descartar el pago?', mensaje: 'El pago aún no se ha registrado.', confirmar: 'Descartar', destructivo: true });
    },
    contenido: h('div.stack',
      h('div.row',
        avatar(cliente?.nombre ?? '?', cliente?.id),
        h('div.grow', h('div.t-headline', cliente?.nombre ?? 'Cliente'), h('div.t-footnote.ink-2', `${nombreCredito(credito)} · ${credito.codigo} · ${plural(d0.filas.length, 'cuota pendiente', 'cuotas pendientes')}`))),
      credito.estado === 'castigado' ? h('div.callout.gold', icon('info'), h('div', 'Este crédito está castigado. El pago se registra como recuperación y reduce la pérdida.')) : null,
      credito.fecha_inicio > hoy ? h('div.callout.warning', icon('alerta'), h('div', `Este crédito inicia el ${fechaCorta(credito.fecha_inicio)}. Podrás registrar pagos desde esa fecha.`)) : null,
      campo('Valor recibido', valorInp),
      botonesRapidos,
      h('div.grid-2',
        campo('Fecha', fechaInp),
        h('div.field', h('span.field-label', 'Pendiente'), h('div.input.num', { style: { display: 'flex', alignItems: 'center', background: 'transparent' } }, cop(d0.saldoTotal)))),
      h('div.field', h('span.field-label', 'Método'), metodos),
      cajaMora,
      campo('Nota', nota),
      errorEl,
      preview,
    ),
    pie: confirmarBtn,
  });
  pintarMora();
  // Por defecto: la cuota más antigua (con su mora)
  if (credito.fecha_inicio <= hoy && d0.filas.length) { aplicarRapido('1'); botonesRapidos.setValor('1'); }
  actualizar();
  return hoja;
}

/** Deshace un pago (desde el toast o la pestaña Pagos). */
export async function deshacerUltimo(pagoId) {
  const { confirmar } = await import('../ui/dialog.js');
  const ok = await confirmar({
    titulo: '¿Deshacer este pago?', destructivo: true, confirmar: 'Deshacer',
    mensaje: 'Se revierten las cuotas, la mora, el estado del crédito y el movimiento de capital.',
  });
  if (!ok) return false;
  try {
    await rpc('deshacer_pago', { p_pago_id: pagoId });
    await store.recargar();
    vibrar('exito');
    toast('Pago deshecho');
    return true;
  } catch (e) {
    vibrar('error');
    toast(traducir(e).message, { tipo: 'error' });
    return false;
  }
}
