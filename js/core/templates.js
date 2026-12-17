// Motor de plantillas para WhatsApp. Módulo puro.
// Nunca expone tasas, ganancias ni rendimiento: solo datos aptos para el cliente.
import { cop, fechaCorta, fechaLarga, primerNombre, diffDias } from './format.js';
import { saldoCuota, cuotaPagada, moraPendiente, diasAtraso } from './mora.js';
import { FRECUENCIAS } from './schedule.js';

const NOMBRE_FREC = Object.fromEntries(FRECUENCIAS.map((f) => [f.id, f.nombre.toLowerCase()]));

export const VARIABLES = Object.freeze([
  { clave: 'nombre', desc: 'Nombre completo' },
  { clave: 'primer_nombre', desc: 'Primer nombre' },
  { clave: 'credito', desc: 'Nombre del crédito ("Financiación de zapatos" o "Crédito 1")' },
  { clave: 'codigo', desc: 'Código MG-0001' },
  { clave: 'fecha_inicio', desc: 'Fecha de inicio' },
  { clave: 'monto', desc: 'Valor prestado' },
  { clave: 'total_credito', desc: 'Total a pagar (todas las cuotas)' },
  { clave: 'valor_cuota', desc: 'Valor de la cuota' },
  { clave: 'frecuencia', desc: 'Frecuencia: mensual, quincenal…' },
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
  { clave: 'credito_pagado', desc: 'Solo si el crédito ya quedó pagado (para bloques)' },
  { clave: 'enlace_portal', desc: 'Enlace al portal' },
  { clave: 'negocio', desc: 'Nombre del negocio' },
  { clave: 'telefono_negocio', desc: 'Teléfono del negocio' },
]);

export const VISIBILIDAD_DEFECTO = Object.freeze({
  mostrar_plan: true,
  mostrar_estado: true,
  mostrar_monto: false,
  mostrar_total: true,
  mostrar_progreso: true,
  mostrar_saldo: true,
  mostrar_proxima: true,
  mostrar_cliente: true,
  incluir_enlace: true,
});

/**
 * Qué puede ver el cliente. `vars` = variables de plantilla que cada opción muestra u oculta
 * (la hoja de envío solo ofrece las opciones que afectan al mensaje elegido); `pdf` = aplica al PDF;
 * `portal` = aplica también al portal del cliente.
 */
export const OPCIONES_VIS = Object.freeze([
  { clave: 'mostrar_plan', texto: 'Plan de cuotas', sub: 'La lista de cuotas con sus fechas', vars: ['plan_pagos'] },
  { clave: 'mostrar_estado', texto: 'Marcar el estado de cada cuota', sub: 'Pagadas tachadas, vencidas y la próxima señalada', vars: ['plan_pagos'], pdf: true },
  { clave: 'mostrar_monto', texto: 'Valor prestado', vars: ['monto'], pdf: true, portal: true },
  { clave: 'mostrar_total', texto: 'Total a pagar', sub: 'La suma de todas las cuotas', vars: ['total_credito'], pdf: true, portal: true },
  { clave: 'mostrar_progreso', texto: 'Cuotas pagadas', sub: 'Por ejemplo: 3 de 8', vars: ['cuotas_pagadas', 'cuotas_restantes'], pdf: true },
  { clave: 'mostrar_saldo', texto: 'Saldo pendiente', vars: ['saldo_pendiente'], pdf: true, portal: true },
  { clave: 'mostrar_proxima', texto: 'Próxima cuota', sub: 'Fecha y valor', vars: ['proxima_cuota_fecha', 'proxima_cuota_valor'], pdf: true },
  { clave: 'mostrar_cliente', texto: 'Datos del cliente', sub: 'Nombre, documento, teléfono y dirección', vars: [], pdf: true },
  { clave: 'incluir_enlace', texto: 'Enlace al portal', vars: ['enlace_portal'], pdf: true },
]);

/** Opciones que cambian algo en esta plantilla. */
export function opcionesDePlantilla(cuerpo) {
  const usadas = new Set(variablesUsadas(cuerpo));
  return OPCIONES_VIS.filter((o) => o.vars.some((v) => usadas.has(v)));
}

const RE_VAR = /\{\{\s*([a-z_]+)\s*\}\}/g;
// Bloques: {{#var}}…{{/var}} se muestra si var tiene valor; {{^var}}…{{/var}} si está vacía.
// Si las marcas van solas en su línea, esa línea desaparece del mensaje.
const RE_BLOQUE = /\{\{\s*([#^])\s*([a-z_]+)\s*\}\}[ \t]*\n?([\s\S]*?)\{\{\s*\/\s*\2\s*\}\}[ \t]*(\n|$)?/g;
const RE_MARCA = /\{\{\s*[#^/]\s*([a-z_]+)\s*\}\}/g;

const vacia = (v) => v === null || v === undefined || v === '';

/**
 * Reemplaza {{variables}}. Una línea cuya variable quede vacía se elimina completa.
 * Los bloques {{#var}}…{{/var}} se quitan completos si la variable está vacía.
 * Las variables desconocidas se dejan tal cual (para que el usuario note el error).
 */
export function renderPlantilla(cuerpo, vars) {
  let texto = String(cuerpo ?? '').replace(/\r\n?/g, '\n');
  // Bloques anidados: se resuelven de adentro hacia afuera
  for (let i = 0; i < 5; i++) {
    const antes = texto;
    texto = texto.replace(RE_BLOQUE, (m, tipo, clave, interior, salto) => {
      if (!(clave in vars)) return m;
      const mostrar = tipo === '#' ? !vacia(vars[clave]) : vacia(vars[clave]);
      return mostrar ? interior + (salto && !interior.endsWith('\n') ? salto : '') : '';
    });
    if (texto === antes) break;
  }
  const lineas = texto.split('\n');
  const out = [];
  for (const linea of lineas) {
    let quitar = false;
    const nueva = linea.replace(RE_VAR, (m, clave) => {
      if (!(clave in vars)) return m;
      const v = vars[clave];
      if (vacia(v)) { quitar = true; return ''; }
      return String(v);
    });
    if (!quitar) out.push(nueva);
  }
  // Compacta saltos de línea triples que pudieran quedar al eliminar líneas
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Variables que usa una plantilla (también las de los bloques). */
export function variablesUsadas(cuerpo) {
  const t = String(cuerpo ?? '');
  return [...new Set([...t.matchAll(RE_VAR), ...t.matchAll(RE_MARCA)].map((m) => m[1]))];
}

/**
 * {{plan_pagos}} como lista para WhatsApp.
 * ✅ ~1. 15 dic 2026 — $150.000~   (pagada)
 * ⚠️ 2. 14 ene 2027 — $150.000  · vencida   (solo si se pasa hoy)
 * 🔸 3. 13 feb 2027 — $150.000  ← próxima
 * ▫️ 4. 15 mar 2027 — $150.000
 */
export function planWhatsApp(cuotas, { mostrarEstado = true, hoy = null } = {}) {
  const ord = [...cuotas].sort((a, b) => a.numero - b.numero);
  const vencida = (c) => hoy && diffDias(c.fecha_vencimiento, hoy) > 0;
  // La próxima es la primera sin pagar que aún no vence (las vencidas ya van señaladas)
  const proxima = ord.find((c) => !cuotaPagada(c) && !vencida(c));
  return ord.map((c) => {
    const base = `${c.numero}. ${fechaCorta(c.fecha_vencimiento)} — ${cop(c.valor)}`;
    if (!mostrarEstado) return `▫️ ${base}`;
    if (cuotaPagada(c)) return `✅ ~${base}~`;
    const parcial = Number(c.pagado || 0) > 0 ? ` (abonado ${cop(c.pagado)})` : '';
    if (vencida(c)) return `⚠️ ${base}${parcial}  · vencida`;
    if (c === proxima) return `🔸 ${base}${parcial}  ← próxima`;
    return `▫️ ${base}${parcial}`;
  }).join('\n');
}

/** Nombre del crédito: el que le puso el inversionista ("Financiación de zapatos") o "Crédito N". */
export function nombreCredito(credito) {
  const titulo = String(credito?.titulo ?? '').trim();
  return titulo || `Crédito ${credito?.consecutivo_cliente ?? ''}`.trim();
}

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
    total_credito: vis.mostrar_total && credito ? cop(Number(credito.valor_cuota) * Number(credito.num_cuotas)) : '',
    valor_cuota: credito ? cop(credito.valor_cuota) : '',
    frecuencia: credito ? (NOMBRE_FREC[credito.frecuencia] ?? '') : '',
    num_cuota: cuota ? String(cuota.numero) : '',
    total_cuotas: credito ? String(credito.num_cuotas) : '',
    fecha_cuota: cuota ? fechaLarga(cuota.fecha_vencimiento) : '',
    dias_para_vencer: diasVencer !== null && diasVencer > 0 ? String(diasVencer) : '',
    dias_mora: cuota && diasAtraso(cuota, hoy) > 0 ? String(diasAtraso(cuota, hoy)) : '',
    valor_mora: moraCuota > 0 ? cop(moraCuota) : '',
    total_a_pagar_hoy: totalHoy > 0 ? cop(totalHoy) : (cuota && diasVencer === 0 ? cop(saldoCuota(cuota)) : ''),
    valor_pagado: ctx.pago ? cop(ctx.pago.valor_total) : '',
    fecha_pago: ctx.pago ? fechaLarga(ctx.pago.fecha_pago) : '',
    cuotas_pagadas: vis.mostrar_progreso ? String(pagadas) : '',
    cuotas_restantes: vis.mostrar_progreso ? String(pendientes.length) : '',
    saldo_pendiente: vis.mostrar_saldo && saldo > 0 ? cop(saldo) : '',
    proxima_cuota_fecha: vis.mostrar_proxima && proxima ? fechaLarga(proxima.fecha_vencimiento) : '',
    proxima_cuota_valor: vis.mostrar_proxima && proxima ? cop(saldoCuota(proxima)) : '',
    plan_pagos: vis.mostrar_plan && ord.length ? planWhatsApp(ord, { mostrarEstado: vis.mostrar_estado, hoy }) : '',
    credito_pagado: ord.length && !pendientes.length ? 'sí' : '',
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
