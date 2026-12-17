// Mora configurable por crédito. Módulo puro.
// La fórmula es idéntica a public.mora_devengada() en supabase/migrations.
import { diffDias } from './format.js';

export function saldoCuota(c) { return Math.max(0, Number(c.valor) - Number(c.pagado || 0)); }

export function cuotaPagada(c) { return c.estado === 'pagada' || saldoCuota(c) === 0; }

/** Días de atraso a la fecha `hoy` (0 si no está vencida o ya está pagada). */
export function diasAtraso(cuota, hoy) {
  if (cuotaPagada(cuota)) return 0;
  return Math.max(0, diffDias(cuota.fecha_vencimiento, hoy));
}

/** Días sobre los que se cobra mora (después de los días de gracia). */
export function diasCobrables(cuota, credito, hoy) {
  return Math.max(0, diasAtraso(cuota, hoy) - Math.max(0, Number(credito.mora_dias_gracia || 0)));
}

/**
 * Mora total causada por la cuota hasta `hoy` (antes de restar lo cobrado o condonado).
 * - fijo: días_cobrables × pesos diarios.
 * - porcentaje: días_cobrables × % diario × saldo pendiente de la cuota.
 * Se limita al tope por cuota si existe. Se congela cuando la cuota queda pagada.
 */
export function moraDevengada(cuota, credito, hoy) {
  if (!credito.mora_activa || cuotaPagada(cuota)) return 0;
  const dias = diasCobrables(cuota, credito, hoy);
  if (dias === 0) return 0;
  const valor = Number(credito.mora_valor || 0);
  let mora = credito.mora_tipo === 'porcentaje'
    ? Math.round(dias * saldoCuota(cuota) * valor / 100)
    : Math.round(dias * valor);
  const tope = credito.mora_tope;
  if (tope !== null && tope !== undefined && tope !== '') mora = Math.min(mora, Number(tope));
  return Math.max(0, mora);
}

/** Mora que falta por cobrar: causada − cobrada − condonada (nunca negativa). */
export function moraPendiente(cuota, credito, hoy) {
  if (cuotaPagada(cuota)) return 0;
  const dev = moraDevengada(cuota, credito, hoy);
  return Math.max(0, dev - Number(cuota.mora_cobrada || 0) - Number(cuota.mora_condonada || 0));
}

/** Estado visible de una cuota: pagada | parcial | vencida | hoy | pendiente. */
export function estadoVisible(cuota, hoy) {
  if (cuotaPagada(cuota)) return 'pagada';
  const d = diffDias(hoy, cuota.fecha_vencimiento);
  if (d < 0) return 'vencida';
  if (d === 0) return 'hoy';
  return Number(cuota.pagado || 0) > 0 ? 'parcial' : 'pendiente';
}

/** Descripción de la regla de mora en lenguaje claro. */
export function describirMora(credito, fmtPesos = (n) => `$${n}`) {
  if (!credito.mora_activa) return 'Sin mora';
  const g = Number(credito.mora_dias_gracia || 0);
  const base = credito.mora_tipo === 'porcentaje'
    ? `${String(credito.mora_valor).replace('.', ',')} % diario sobre el saldo de la cuota`
    : `${fmtPesos(Number(credito.mora_valor))} por día de atraso`;
  const gracia = g > 0 ? ` después de ${g} ${g === 1 ? 'día' : 'días'} de gracia` : '';
  const tope = credito.mora_tope ? `, tope de ${fmtPesos(Number(credito.mora_tope))} por cuota` : '';
  return base + gracia + tope;
}
