// Generación de fechas del plan de pagos. Módulo puro (fechas sin hora).
import { partes, sumarDias, ultimoDiaMes, fechaISO } from './format.js';

export const DIAS_PERIODO = Object.freeze({ diaria: 1, semanal: 7, quincenal: 15, mensual: 30 });

export const FRECUENCIAS = Object.freeze([
  { id: 'diaria', nombre: 'Diaria', plural: 'días', singular: 'día' },
  { id: 'semanal', nombre: 'Semanal', plural: 'semanas', singular: 'semana' },
  { id: 'quincenal', nombre: 'Quincenal', plural: 'quincenas', singular: 'quincena' },
  { id: 'mensual', nombre: 'Mensual', plural: 'meses', singular: 'mes' },
]);

export function diasPeriodo(frecuencia) {
  const d = DIAS_PERIODO[frecuencia];
  if (!d) throw new Error(`Frecuencia inválida: ${frecuencia}`);
  return d;
}

/** ¿La regla "mismo día del mes" aplica a esta frecuencia? */
export function admiteMismoDia(frecuencia) {
  return frecuencia === 'mensual' || frecuencia === 'quincenal';
}

function sumarMeses(y, m, k) {
  const t = (m - 1) + k;
  return { y: y + Math.floor(t / 12), m: (t % 12 + 12) % 12 + 1 };
}

/**
 * Fechas de vencimiento de las cuotas 1..n.
 * - dias_exactos: inicio + n × días del periodo (nunca se mueven por domingos ni festivos).
 * - mismo_dia_mes (mensual): mismo día de cada mes; si no existe, último día del mes.
 * - mismo_dia_mes (quincenal): dos fechas fijas por mes separadas 15 días
 *   (p. ej. 15 y 30, o 1 y 16); el día 30/31 se ajusta al último día del mes.
 */
export function generarFechas({ fechaInicio, numCuotas, frecuencia, regla = 'dias_exactos' }) {
  const n = Number(numCuotas);
  if (!Number.isInteger(n) || n < 1) throw new Error('El número de cuotas debe ser un entero ≥ 1');
  const dias = diasPeriodo(frecuencia);
  const out = [];

  if (regla !== 'mismo_dia_mes' || !admiteMismoDia(frecuencia)) {
    for (let k = 1; k <= n; k++) out.push(sumarDias(fechaInicio, k * dias));
    return out;
  }

  const { y, m, d } = partes(fechaInicio);
  if (frecuencia === 'mensual') {
    for (let k = 1; k <= n; k++) {
      const t = sumarMeses(y, m, k);
      out.push(fechaISO(t.y, t.m, Math.min(d, ultimoDiaMes(t.y, t.m))));
    }
    return out;
  }

  // Quincenal, mismo día: anclas a (1.ª quincena) y b = a + 15 (2.ª quincena).
  const a = d <= 15 ? d : d - 15;
  const b = a + 15;
  let mes = { y, m };
  let segunda = d > 15; // la fecha de inicio está en la 2.ª ancla
  for (let k = 1; k <= n; k++) {
    if (segunda) { mes = sumarMeses(mes.y, mes.m, 1); segunda = false; }
    else segunda = true;
    const ultimo = ultimoDiaMes(mes.y, mes.m);
    out.push(fechaISO(mes.y, mes.m, Math.min(segunda ? b : a, ultimo)));
  }
  return out;
}

/** Plan completo: [{ numero, fecha_vencimiento, valor }]. */
export function generarPlan({ fechaInicio, numCuotas, frecuencia, regla, valorCuota }) {
  return generarFechas({ fechaInicio, numCuotas, frecuencia, regla })
    .map((f, i) => ({ numero: i + 1, fecha_vencimiento: f, valor: valorCuota }));
}
