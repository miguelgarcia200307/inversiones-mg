// Motor de plantillas para WhatsApp. Módulo puro.
// Nunca expone tasas, ganancias ni rendimiento: solo datos aptos para el cliente.
import { cop, fechaCorta, fechaLarga, primerNombre, diffDias } from './format.js';
import { saldoCuota, cuotaPagada, moraPendiente, diasAtraso } from './mora.js';

export const VARIABLES = Object.freeze([
  { clave: 'nombre', desc: 'Nombre completo' },
  { clave: 'primer_nombre', desc: 'Primer nombre' },
  { clave: 'credito', desc: '"Crédito 1"' },
  { clave: 'codigo', desc: 'Código MG-0001' },
  { clave: 'fecha_inicio', desc: 'Fecha de inicio' },
  { clave: 'monto', desc: 'Valor prestado' },
  { clave: 'valor_cuota', desc: 'Valor de la cuota' },
  { clave: 'num_cuota', desc: 'Número de la cuota' },
  { clave: 'total_cuotas', desc: 'Total de cuotas' },
  { clave: 'fecha_cuota', desc: 'Fecha de la cuota' },
  { clave: 'dias_para_vencer', desc: 'Días para vencer' },
  { clave: 'dias_mora', desc: 'Días de atraso' },
  { clave: 'valor_mora', desc: 'Recargo por mora' },
  { clave: 'total_a_pagar_hoy', desc: 'Total a pagar hoy' },
  { clave: 'valor_pagado', desc: 'Valor pagado' },
  { clave: 'fecha_pago', desc: 'Fecha del pago' },
  { clave: 'cuotas_pagadas', desc: 'Cuotas pagadas' },
  { clave: 'cuotas_restantes', desc: 'Cuotas restantes' },
  { clave: 'saldo_pendiente', desc: 'Saldo pendiente' },
  { clave: 'proxima_cuota_fecha', desc: 'Fecha próxima cuota' },
  { clave: 'proxima_cuota_valor', desc: 'Valor próxima cuota' },
  { clave: 'plan_pagos', desc: 'Plan de pagos' },
  { clave: 'enlace_portal', desc: 'Enlace al portal' },
  { clave: 'negocio', desc: 'Nombre del negocio' },
  { clave: 'telefono_negocio', desc: 'Teléfono del negocio' },
]);

export const VISIBILIDAD_DEFECTO = Object.freeze({
  mostrar_monto: false,
  mostrar_total: true,
  mostrar_estado: true,
  mostrar_saldo: true,
  mostrar_cliente: true,
  incluir_enlace: true,
});

const RE_VAR = /\{\{\s*([a-z_]+)\s*\}\}/g;

/**
 * Reemplaza {{variables}}. Una línea cuya variable quede vacía se elimina completa.
 * Las variables desconocidas se dejan tal cual (para que el usuario note el error).
 */
export function renderPlantilla(cuerpo, vars) {
  const lineas = String(cuerpo ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (const linea of lineas) {
    let vacia = false;
    const nueva = linea.replace(RE_VAR, (m, clave) => {
      if (!(clave in vars)) return m;
      const v = vars[clave];
      if (v === null || v === undefined || v === '') { vacia = true; return ''; }
      return String(v);
    });
    if (!vacia) out.push(nueva);
  }
  // Compacta saltos de línea triples que pudieran quedar al eliminar líneas
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Variables que usa una plantilla. */
export function variablesUsadas(cuerpo) {
  return [...new Set([...String(cuerpo ?? '').matchAll(RE_VAR)].map((m) => m[1]))];
}

/**
 * {{plan_pagos}} como lista para WhatsApp.
 * ✅ ~1. 15 dic 2026 — $150.000~   (pagada)
 * 🔸 3. 13 feb 2027 — $150.000  ← próxima
 * ▫️ 4. 15 mar 2027 — $150.000
 */
export function planWhatsApp(cuotas, { mostrarEstado = true } = {}) {
  const ord = [...cuotas].sort((a, b) => a.numero - b.numero);
  const proxima = ord.find((c) => !cuotaPagada(c));
  return ord.map((c) => {
    const base = `${c.numero}. ${fechaCorta(c.fecha_vencimiento)} — ${cop(c.valor)}`;
    if (!mostrarEstado) return `▫️ ${base}`;
    if (cuotaPagada(c)) return `✅ ~${base}~`;
    const parcial = Number(c.pagado || 0) > 0 ? ` (abonado ${cop(c.pagado)})` : '';
    if (c === proxima) return `🔸 ${base}${parcial}  ← próxima`;
    return `▫️ ${base}${parcial}`;
  }).join('\n');
}

export function nombreCredito(credito) { return `Crédito ${credito.consecutivo_cliente}`; }

/**
 * Construye todas las variables para un mensaje.
 * @param {object} ctx
 * @param {object} ctx.credito, ctx.cliente, ctx.cuotas, ctx.ajustes
 * @param {string} ctx.hoy
 * @param {object} [ctx.cuota]   cuota de referencia (recordatorios); por defecto la próxima pendiente
 * @param {object} [ctx.pago]    { valor_total, fecha_pago } para "Pago recibido"
 * @param {string} [ctx.portalUrl]
 * @param {object} [ctx.visibilidad]
 */
export function variablesMensaje(ctx) {
  const { credito, cliente, cuotas = [], ajustes = {}, hoy } = ctx;
  const vis = { ...VISIBILIDAD_DEFECTO, ...(ctx.visibilidad ?? credito?.visibilidad ?? {}) };
  const ord = [...cuotas].sort((a, b) => a.numero - b.numero);
  const pendientes = ord.filter((c) => !cuotaPagada(c));
  const proxima = pendientes[0] ?? null;
  const cuota = ctx.cuota ?? proxima;
  const pagadas = ord.length - pendientes.length;
  const saldo = pendientes.reduce((s, c) => s + saldoCuota(c), 0);
  const vencidas = pendientes.filter((c) => diffDias(c.fecha_vencimiento, hoy) > 0);
  const moraCuota = cuota ? moraPendiente(cuota, credito, hoy) : 0;
  const moraVencidas = vencidas.reduce((s, c) => s + moraPendiente(c, credito, hoy), 0);
  const totalHoy = vencidas.reduce((s, c) => s + saldoCuota(c), 0) + moraVencidas;
  const diasVencer = cuota ? diffDias(hoy, cuota.fecha_vencimiento) : null;

  return {
    nombre: cliente?.nombre ?? '',
    primer_nombre: primerNombre(cliente?.nombre),
    credito: credito ? nombreCredito(credito) : '',
    codigo: credito?.codigo ?? '',
    fecha_inicio: credito ? fechaLarga(credito.fecha_inicio) : '',
    monto: vis.mostrar_monto && credito ? cop(credito.monto) : '',
    valor_cuota: credito ? cop(credito.valor_cuota) : '',
    num_cuota: cuota ? String(cuota.numero) : '',
    total_cuotas: credito ? String(credito.num_cuotas) : '',
    fecha_cuota: cuota ? fechaLarga(cuota.fecha_vencimiento) : '',
    dias_para_vencer: diasVencer !== null && diasVencer > 0 ? String(diasVencer) : '',
    dias_mora: cuota && diasAtraso(cuota, hoy) > 0 ? String(diasAtraso(cuota, hoy)) : '',
    valor_mora: moraCuota > 0 ? cop(moraCuota) : '',
    total_a_pagar_hoy: totalHoy > 0 ? cop(totalHoy) : (cuota && diasVencer === 0 ? cop(saldoCuota(cuota)) : ''),
    valor_pagado: ctx.pago ? cop(ctx.pago.valor_total) : '',
    fecha_pago: ctx.pago ? fechaLarga(ctx.pago.fecha_pago) : '',
    cuotas_pagadas: String(pagadas),
    cuotas_restantes: String(pendientes.length),
    saldo_pendiente: vis.mostrar_saldo && saldo > 0 ? cop(saldo) : '',
    proxima_cuota_fecha: proxima ? fechaLarga(proxima.fecha_vencimiento) : '',
    proxima_cuota_valor: proxima ? cop(saldoCuota(proxima)) : '',
    plan_pagos: ord.length ? planWhatsApp(ord, { mostrarEstado: vis.mostrar_estado }) : '',
    enlace_portal: vis.incluir_enlace && ctx.portalUrl ? ctx.portalUrl : '',
    negocio: ajustes.nombre_negocio || 'Inversiones MG',
    telefono_negocio: ajustes.telefono_negocio || '',
  };
}

/** Plantilla sugerida según el estado de una cuota. */
export function claveRecordatorio(cuota, hoy) {
  const d = diffDias(hoy, cuota.fecha_vencimiento);
  if (d < 0) return 'cuota_vencida';
  if (d === 0) return 'vence_hoy';
  return 'recordatorio_previo';
}

/** Enlace wa.me con el mensaje codificado. */
export function enlaceWhatsApp(telefonoE164, mensaje) {
  const num = String(telefonoE164 ?? '').replace(/\D/g, '');
  return `https://wa.me/${num}?text=${encodeURIComponent(mensaje)}`;
}

// ---------- Vista previa con el formato de WhatsApp ----------

export function escaparHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Convierte texto con formato de WhatsApp a HTML seguro:
 * *negrita*, _cursiva_, ~tachado~, ```monoespaciado```.
 */
export function waHtml(texto) {
  let s = escaparHtml(texto);
  const mono = [];
  s = s.replace(/```([\s\S]+?)```/g, (_, t) => { mono.push(t); return `\u0000${mono.length - 1}\u0000`; });
  const borde = '(^|[\\s([{¡¿"\'.,;:!?—-])';
  const fin = '(?=$|[\\s)\\]}.,;:!?"\'—-])';
  const aplicar = (marca, tag) => {
    const m = marca.replace(/[*~]/g, '\\$&');
    const re = new RegExp(`${borde}${m}(?!\\s)([^\\n]*?[^\\s])${m}${fin}`, 'gm');
    s = s.replace(re, (_, a, t) => `${a}<${tag}>${t}</${tag}>`);
  };
  aplicar('*', 'strong');
  aplicar('_', 'em');
  aplicar('~', 's');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${mono[+i]}</code>`);
  return s.replace(/\n/g, '<br>');
}
