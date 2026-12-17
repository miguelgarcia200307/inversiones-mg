// Envío de mensajes y planes de pago por WhatsApp (gratis, vía wa.me) y como PDF.
// Antes de abrir WhatsApp SIEMPRE se muestra la vista previa editable del mensaje final.
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja } from '../ui/sheet.js';
import { chips, segmentado, filaInterruptor } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { horaCorta, telefonoBonito } from '../core/format.js';
import { renderPlantilla, variablesMensaje, waHtml, enlaceWhatsApp, claveRecordatorio, nombreCredito, OPCIONES_VIS, opcionesDePlantilla } from '../core/templates.js';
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

/** Guarda las opciones de visibilidad en el crédito (se recuerdan para los próximos envíos). */
function guardadorVis(credito) {
  return debounce(async (vis) => {
    if (!navigator.onLine) return;
    try {
      const filas = await actualizar('creditos', { id: credito.id }, { visibilidad: vis });
      if (filas?.[0]) store.parchear('creditos', filas[0]);
    } catch (e) { toast(traducir(e).message, { tipo: 'error' }); }
  }, 500);
}

/** Interruptores de visibilidad. */
function listaOpciones(opciones, vis, alCambiar) {
  return h('div.list', opciones.map((o) => filaInterruptor(o.texto, o.sub, !!vis[o.clave], (v) => alCambiar(o.clave, v))));
}

/**
 * Compositor de mensaje: plantilla, vista previa, "Qué incluir" (solo las opciones que cambian algo
 * en la plantilla elegida) y edición manual para este envío.
 */
function compositor({ credito, cliente, clave, claves, cuota, pago, estado }) {
  let texto = '';
  let editado = false;
  const preview = h('div.wa-preview', { 'aria-label': 'Vista previa del mensaje' });
  const editor = h('textarea.textarea', { rows: 8, 'aria-label': 'Editar mensaje solo para este envío', spellcheck: 'true' });
  const zonaOpciones = h('div');
  const avisoEditado = h('div.list-footer', { hidden: true }, 'Editaste el texto a mano: al cambiar una opción se vuelve a armar el mensaje desde la plantilla.');
  const plantillas = store.datos().plantillas.slice().sort((a, b) => a.orden - b.orden);
  const ofrecidas = claves ? plantillas.filter((p) => claves.includes(p.clave)) : plantillas;
  const guardar = guardadorVis(credito);

  const pintar = () => { vaciar(preview); preview.append(burbujaWA(texto || ' ')); };
  const regenerar = () => {
    texto = construirMensaje({ clave, credito, cliente, cuota, pago, visibilidad: estado.vis });
    editor.value = texto;
    editado = false; avisoEditado.hidden = true;
    pintar();
  };
  const pintarOpciones = () => {
    vaciar(zonaOpciones);
    const ops = opcionesDePlantilla(store.plantilla(clave)?.cuerpo ?? '');
    if (!ops.length) return;
    zonaOpciones.append(
      h('div.list-header', { style: { marginTop: '4px' } }, 'Qué incluir en el mensaje'),
      listaOpciones(ops, estado.vis, (k, v) => {
        estado.vis = { ...estado.vis, [k]: v };
        vibrar('seleccion');
        regenerar();
        guardar(estado.vis);
      }),
      h('div.list-footer', 'Se recuerda para este crédito. Valor prestado, total y saldo también aplican al portal del cliente.'),
      avisoEditado);
  };
  editor.addEventListener('input', debounce(() => { texto = editor.value; editado = true; avisoEditado.hidden = false; pintar(); }, 120));

  const selector = chips(ofrecidas.map((p) => ({ id: p.clave, texto: `${p.emoji ?? ''} ${p.nombre}`.trim() })), clave,
    (c) => { clave = c; regenerar(); pintarOpciones(); }, { scroll: true, pequenos: true, etiqueta: 'Plantilla' });

  const el = h('div.stack',
    ofrecidas.length > 1 ? selector : null,
    preview,
    zonaOpciones,
    h('details', h('summary.t-subhead.c-brand', { style: { cursor: 'pointer', minHeight: '44px', display: 'flex', alignItems: 'center' } }, 'Editar solo para este envío'),
      h('div.wa-edit', editor, h('div.row.mt-8', h('button.btn.small.ghost', { type: 'button', onclick: () => regenerar() }, icon('deshacer'), 'Volver a la plantilla')))));
  regenerar();
  pintarOpciones();
  return { el, texto: () => texto, refrescar: () => { if (!editado) regenerar(); } };
}

function botonEnviarWA(cliente, comp, alEnviar) {
  const b = h('button.btn.whatsapp.block', { type: 'button' }, icon('whatsapp'), 'Enviar por WhatsApp');
  b.addEventListener('click', () => {
    const t = comp.texto();
    if (!t.trim()) { toast('El mensaje está vacío', { tipo: 'aviso' }); return; }
    vibrar('exito');
    abrirWhatsApp(cliente.telefono, t);
    alEnviar?.();
  });
  return b;
}

/**
 * Hoja de envío por WhatsApp.
 * @param {object} op { credito, cliente?, clave, cuota?, pago?, titulo?, claves? (plantillas a ofrecer), visibilidad? }
 */
export function abrirEnviarMensaje(op) {
  const credito = op.credito;
  const cliente = op.cliente ?? store.cliente(credito.cliente_id);
  const estado = { vis: { ...store.visibilidadDe(credito), ...(op.visibilidad ?? {}) } };
  const comp = compositor({ credito, cliente, clave: op.clave, claves: op.claves, cuota: op.cuota, pago: op.pago, estado });
  const hoja = abrirHoja({
    titulo: op.titulo ?? 'Enviar por WhatsApp',
    detente: 'completa',
    derecha: op.derechaTexto ? { texto: op.derechaTexto, fn: () => hoja.cerrar() } : undefined,
    contenido: h('div.stack',
      h('div.row', { style: { gap: '8px' } }, icon('whatsapp'), h('span.t-subhead.ink-2', `Para ${cliente.nombre} · ${telefonoBonito(cliente.telefono)}`)),
      comp.el),
    pie: botonEnviarWA(cliente, comp, () => hoja.cerrar()),
  });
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
// Enviar plan de pagos (o bienvenida): mensaje o PDF, con opciones de visibilidad
// ------------------------------------------------------------------
export function abrirEnviarPlan(credito, { titulo = 'Enviar plan de pagos', clave = 'plan_pagos' } = {}) {
  const cliente = store.cliente(credito.cliente_id);
  const estado = { vis: store.visibilidadDe(credito) };
  let modo = 'mensaje';
  const claves = [clave, 'plan_pagos', 'bienvenida_credito'].filter((v, i, a) => a.indexOf(v) === i);
  const comp = compositor({ credito, cliente, clave, claves, estado });
  const guardar = guardadorVis(credito);

  const botonWA = botonEnviarWA(cliente, comp, () => hoja.cerrar());
  const botonPDF = h('button.btn.block', { type: 'button' }, icon('pdf'), 'Generar y compartir PDF');
  botonPDF.addEventListener('click', async () => {
    botonPDF.disabled = true; botonPDF.classList.add('loading');
    try {
      const { generarPDFPlan, compartirPDF } = await import('./pdf.js');
      const { blob, nombre } = await generarPDFPlan({ credito, cliente, cuotas: store.cuotasDe(credito.id), visibilidad: estado.vis, ajustes: store.ajustes(), portalUrl: urlPortal(cliente), hoy: store.derivados().hoy });
      await compartirPDF(blob, nombre, `Plan de pagos — ${nombreCredito(credito)}`);
      vibrar('exito');
    } catch (e) {
      console.error(e);
      toast('No se pudo generar el PDF', { tipo: 'error', detalle: 'Revisa tu conexión e inténtalo de nuevo.' });
    } finally { botonPDF.disabled = false; botonPDF.classList.remove('loading'); }
  });

  const pie = h('div');
  const cuerpoModo = h('div');
  const pintarModo = () => {
    vaciar(cuerpoModo); vaciar(pie);
    if (modo === 'mensaje') {
      comp.refrescar(); // por si cambiaron opciones en el modo PDF
      cuerpoModo.append(comp.el);
      pie.append(botonWA);
      return;
    }
    cuerpoModo.append(h('div.stack',
      h('div.callout', icon('pdf'), h('div', 'El PDF lleva tu marca y la tabla de cuotas con las opciones que elijas abajo. Nunca incluye tasas, ganancias ni rendimiento. Se abre el menú de compartir del iPhone para que elijas WhatsApp.')),
      h('div.list-header', 'Qué incluir en el PDF'),
      listaOpciones(OPCIONES_VIS.filter((o) => o.pdf), estado.vis, (k, v) => { estado.vis = { ...estado.vis, [k]: v }; vibrar('seleccion'); guardar(estado.vis); }),
      h('div.list-footer', 'Se recuerda para este crédito. Valor prestado, total y saldo también aplican al portal del cliente.')));
    pie.append(botonPDF);
  };

  const hoja = abrirHoja({
    titulo, detente: 'completa',
    contenido: h('div.stack',
      h('div.row', { style: { gap: '8px' } }, icon('whatsapp'), h('span.t-subhead.ink-2', `Para ${cliente.nombre} · ${telefonoBonito(cliente.telefono)}`)),
      segmentado([{ id: 'mensaje', texto: 'Mensaje' }, { id: 'pdf', texto: 'PDF' }], modo, (m) => { modo = m; pintarModo(); }, { etiqueta: 'Formato' }),
      cuerpoModo),
    pie,
  });
  pintarModo();
  return hoja;
}
