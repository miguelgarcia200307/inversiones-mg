// Envío de mensajes y planes de pago por WhatsApp (gratis, vía wa.me) y como PDF.
// Antes de abrir WhatsApp SIEMPRE se muestra la vista previa editable del mensaje final.
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja } from '../ui/sheet.js';
import { chips, segmentado, filaInterruptor } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { horaCorta, telefonoBonito } from '../core/format.js';
import { renderPlantilla, variablesMensaje, waHtml, enlaceWhatsApp, claveRecordatorio, nombreCredito } from '../core/templates.js';
import * as store from './store.js';
import { actualizar, traducir } from './api.js';

export function urlPortal(cliente) {
  const base = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`;
  return cliente?.portal_token && cliente.portal_activo ? `${base}portal.html#t=${cliente.portal_token}` : '';
}

/** Construye el texto final de una plantilla para un crédito. */
export function construirMensaje({ clave, cuerpo, credito, cliente, cuota, pago, visibilidad }) {
  const pl = cuerpo ?? store.plantilla(clave)?.cuerpo ?? '';
  const vars = variablesMensaje({
    credito, cliente, cuotas: store.cuotasDe(credito.id), ajustes: store.ajustes(), hoy: store.derivados().hoy,
    cuota, pago, portalUrl: urlPortal(cliente), visibilidad: visibilidad ?? store.visibilidadDe(credito),
  });
  return renderPlantilla(pl, vars);
}

/** Abre WhatsApp con el mensaje. Funciona en la PWA instalada en iOS. */
export function abrirWhatsApp(telefono, mensaje) {
  const url = enlaceWhatsApp(telefono, mensaje);
  const w = window.open(url, '_blank', 'noopener');
  if (!w) location.href = url;
}

/** Burbuja de WhatsApp con la apariencia real (fondo, burbuja verde, hora y doble check). */
export function burbujaWA(texto) {
  const cuerpo = h('div');
  cuerpo.innerHTML = waHtml(texto); // waHtml escapa todo el texto antes de aplicar el formato
  return h('div.wa-bubble', cuerpo, h('span.wa-meta', horaCorta(Date.now()), icon('dobleCheck')));
}

/**
 * Hoja de envío por WhatsApp.
 * @param {object} op { credito, cliente?, clave, cuota?, pago?, titulo?, claves? (plantillas a ofrecer) }
 */
export function abrirEnviarMensaje(op) {
  const credito = op.credito;
  const cliente = op.cliente ?? store.cliente(credito.cliente_id);
  let clave = op.clave;
  let texto = '';
  const preview = h('div.wa-preview', { 'aria-label': 'Vista previa del mensaje' });
  const editor = h('textarea.textarea', { rows: 8, 'aria-label': 'Editar mensaje solo para este envío', spellcheck: 'true' });
  const plantillas = store.datos().plantillas.slice().sort((a, b) => a.orden - b.orden);
  const ofrecidas = op.claves ? plantillas.filter((p) => op.claves.includes(p.clave)) : plantillas;

  const pintar = () => { vaciar(preview); preview.append(burbujaWA(texto)); };
  const regenerar = () => {
    texto = construirMensaje({ clave, credito, cliente, cuota: op.cuota, pago: op.pago, visibilidad: op.visibilidad });
    editor.value = texto;
    pintar();
  };
  editor.addEventListener('input', debounce(() => { texto = editor.value; pintar(); }, 120));

  const selector = chips(ofrecidas.map((p) => ({ id: p.clave, texto: `${p.emoji ?? ''} ${p.nombre}`.trim() })), clave, (c) => { clave = c; regenerar(); }, { scroll: true, pequenos: true, etiqueta: 'Plantilla' });
  const enviar = h('button.btn.whatsapp.block', { type: 'button' }, icon('whatsapp'), 'Enviar por WhatsApp');
  enviar.addEventListener('click', () => {
    if (!texto.trim()) { toast('El mensaje está vacío', { tipo: 'aviso' }); return; }
    vibrar('exito');
    abrirWhatsApp(cliente.telefono, texto);
    hoja.cerrar();
  });

  const hoja = abrirHoja({
    titulo: op.titulo ?? 'Enviar por WhatsApp',
    detente: 'completa',
    derecha: op.derechaTexto ? { texto: op.derechaTexto, fn: () => hoja.cerrar() } : undefined,
    contenido: h('div.stack',
      h('div.row', { style: { gap: '8px' } }, icon('whatsapp'), h('span.t-subhead.ink-2', `Para ${cliente.nombre} · ${telefonoBonito(cliente.telefono)}`)),
      ofrecidas.length > 1 ? selector : null,
      preview,
      h('details', h('summary.t-subhead.c-brand', { style: { cursor: 'pointer', minHeight: '44px', display: 'flex', alignItems: 'center' } }, 'Editar solo para este envío'),
        h('div.wa-edit', editor, h('div.row.mt-8', h('button.btn.small.ghost', { type: 'button', onclick: () => { regenerar(); } }, icon('deshacer'), 'Volver a la plantilla')))),
    ),
    pie: enviar,
  });
  regenerar();
  return hoja;
}

/** Recordatorio según el estado de la cuota (previo, vence hoy o vencida). */
export function enviarRecordatorio({ credito, cuota, cliente }) {
  const hoy = store.derivados().hoy;
  const c = cuota ?? store.derivados().estados.get(credito.id)?.proxima;
  if (!c) { toast('Este crédito no tiene cuotas pendientes', { tipo: 'info' }); return null; }
  return abrirEnviarMensaje({
    credito, cliente, cuota: c, clave: claveRecordatorio(c, hoy), titulo: 'Recordatorio',
    claves: ['recordatorio_previo', 'vence_hoy', 'cuota_vencida', ...store.datos().plantillas.filter((p) => !p.es_sistema).map((p) => p.clave)],
  });
}

// ------------------------------------------------------------------
// Enviar plan de pagos: mensaje o PDF, con opciones de visibilidad
// ------------------------------------------------------------------
const OPCIONES_VIS = [
  ['mostrar_monto', 'Mostrar valor prestado'],
  ['mostrar_total', 'Mostrar total a pagar'],
  ['mostrar_estado', 'Mostrar estado de pagos', 'Las cuotas pagadas aparecen tachadas'],
  ['mostrar_saldo', 'Mostrar saldo pendiente'],
  ['mostrar_cliente', 'Mostrar datos del cliente', 'Solo en el PDF'],
  ['incluir_enlace', 'Incluir enlace al portal'],
];

export function abrirEnviarPlan(credito, { titulo = 'Enviar plan de pagos', clave = 'plan_pagos' } = {}) {
  const cliente = store.cliente(credito.cliente_id);
  let vis = store.visibilidadDe(credito);
  let modo = 'mensaje';
  const preview = h('div.wa-preview');
  const pintarMensaje = () => {
    vaciar(preview);
    preview.append(burbujaWA(construirMensaje({ clave, credito, cliente, visibilidad: vis })));
  };
  const guardarVis = debounce(async () => {
    try {
      const filas = await actualizar('creditos', { id: credito.id }, { visibilidad: vis });
      if (filas?.[0]) store.parchear('creditos', filas[0]);
    } catch (e) { toast(traducir(e).message, { tipo: 'error' }); }
  }, 500);

  const interruptores = h('div.list', OPCIONES_VIS.map(([k, t, sub]) => filaInterruptor(t, sub, !!vis[k], (v) => {
    vis = { ...vis, [k]: v };
    pintarMensaje();
    if (navigator.onLine) guardarVis();
  })));

  const botonWA = h('button.btn.whatsapp.block', { type: 'button' }, icon('whatsapp'), 'Revisar y enviar por WhatsApp');
  botonWA.addEventListener('click', () => {
    hoja.cerrar();
    setTimeout(() => abrirEnviarMensaje({ credito, cliente, clave, visibilidad: vis, titulo: 'Plan de pagos', claves: [clave, 'plan_pagos', 'bienvenida_credito'].filter((v, i, a) => a.indexOf(v) === i) }), 200);
  });
  const botonPDF = h('button.btn.block', { type: 'button' }, icon('pdf'), 'Generar y compartir PDF');
  botonPDF.addEventListener('click', async () => {
    botonPDF.disabled = true; botonPDF.classList.add('loading');
    try {
      const { generarPDFPlan, compartirPDF } = await import('./pdf.js');
      const { blob, nombre } = await generarPDFPlan({ credito, cliente, cuotas: store.cuotasDe(credito.id), visibilidad: vis, ajustes: store.ajustes(), portalUrl: urlPortal(cliente), hoy: store.derivados().hoy });
      await compartirPDF(blob, nombre, `Plan de pagos — ${nombreCredito(credito)}`);
      vibrar('exito');
    } catch (e) {
      console.error(e);
      toast('No se pudo generar el PDF', { tipo: 'error', detalle: 'Revisa tu conexión e inténtalo de nuevo.' });
    } finally { botonPDF.disabled = false; botonPDF.classList.remove('loading'); }
  });

  const pie = h('div');
  const pintarPie = () => { vaciar(pie); pie.append(modo === 'mensaje' ? botonWA : botonPDF); };
  const cuerpoModo = h('div');
  const pintarModo = () => {
    vaciar(cuerpoModo);
    if (modo === 'mensaje') { cuerpoModo.append(preview); pintarMensaje(); }
    else cuerpoModo.append(h('div.callout', icon('pdf'), h('div', 'El PDF lleva tu marca, la tabla de cuotas y las opciones que elijas abajo. Nunca incluye tasas, ganancias ni rendimiento. Se abre el menú de compartir del iPhone para que elijas WhatsApp.')));
    pintarPie();
  };

  const hoja = abrirHoja({
    titulo, detente: 'completa',
    contenido: h('div.stack',
      segmentado([{ id: 'mensaje', texto: 'Mensaje' }, { id: 'pdf', texto: 'PDF' }], modo, (m) => { modo = m; pintarModo(); }, { etiqueta: 'Formato' }),
      cuerpoModo,
      h('div.list-header', { style: { marginTop: '8px' } }, 'Qué ver en el plan'),
      interruptores,
      h('div.list-footer', 'Estas opciones también aplican al portal del cliente.'),
    ),
    pie,
  });
  pintarModo();
  return hoja;
}
