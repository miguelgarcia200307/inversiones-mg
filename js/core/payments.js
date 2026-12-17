// Distribución de pagos (sin abono a capital). Módulo puro.
// Es la misma lógica que aplica la función atómica app_private.aplicar_pago() en Postgres:
// la vista previa del cliente y el registro en el servidor coinciden peso a peso.
import { saldoCuota, cuotaPagada, moraPendiente } from './mora.js';
import { diffDias } from './format.js';

export const MSG_SOBREPAGO = 'El pago supera lo que debe. No se permiten abonos a capital';

/** Cuotas no pagadas, de la más antigua a la más reciente. */
export function cuotasPendientes(cuotas) {
  return cuotas.filter((c) => !cuotaPagada(c)).sort((a, b) => a.numero - b.numero);
}

/**
 * Estado de deuda a una fecha: por cuota, saldo y mora pendiente.
 * @returns {{ filas: Array, saldoTotal: number, moraTotal: number, deudaTotal: number }}
 */
export function deudaA(credito, cuotas, fecha) {
  const filas = cuotasPendientes(cuotas).map((c) => ({
    cuota: c,
    saldo: saldoCuota(c),
    mora: moraPendiente(c, credito, fecha),
    vencida: diffDias(c.fecha_vencimiento, fecha) > 0,
    exigible: diffDias(c.fecha_vencimiento, fecha) >= 0,
  }));
  const saldoTotal = filas.reduce((s, f) => s + f.saldo, 0);
  const moraTotal = filas.reduce((s, f) => s + f.mora, 0);
  return { filas, saldoTotal, moraTotal, deudaTotal: saldoTotal + moraTotal };
}

/** Reparte una condonación de mora, de la cuota más antigua a la más reciente. */
export function repartirCondonacion(filas, condonar) {
  let resto = Math.max(0, Math.round(condonar || 0));
  return filas.map((f) => {
    const c = Math.min(resto, f.mora);
    resto -= c;
    return c;
  });
}

/**
 * Distribuye un pago de `valor` pesos sobre las cuotas pendientes.
 * Para cada cuota: primero su mora (lo no condonado) y luego su saldo. Si sobra, pasa a la siguiente.
 * @param {object} p
 * @param {object} p.credito  fila de creditos (mora_*)
 * @param {Array}  p.cuotas   cuotas del crédito
 * @param {number} p.valor    pesos recibidos
 * @param {string} p.fecha    fecha del pago (YYYY-MM-DD), con la que se calcula la mora
 * @param {number} [p.moraCondonar=0] mora que se perdona en esta operación
 */
export function distribuirPago({ credito, cuotas, valor, fecha, moraCondonar = 0 }) {
  const v = Math.round(Number(valor) || 0);
  const deuda = deudaA(credito, cuotas, fecha);
  const condonarTotal = Math.min(Math.max(0, Math.round(moraCondonar || 0)), deuda.moraTotal);
  const condonaciones = repartirCondonacion(deuda.filas, condonarTotal);
  const maximo = deuda.saldoTotal + deuda.moraTotal - condonarTotal;

  const res = {
    valor: v, maximo, saldoTotal: deuda.saldoTotal, moraTotal: deuda.moraTotal,
    moraCondonada: condonarTotal, aplicaciones: [], error: null, cuotasCompletas: 0, sobrante: 0,
  };
  if (v <= 0) { res.error = 'Escribe el valor del pago'; return res; }
  if (deuda.filas.length === 0) { res.error = 'Este crédito no tiene cuotas pendientes'; return res; }
  if (v > maximo) { res.error = MSG_SOBREPAGO; return res; }

  let resto = v;
  deuda.filas.forEach((f, i) => {
    const condonada = condonaciones[i];
    const moraACobrar = f.mora - condonada;
    const aMora = Math.min(resto, moraACobrar);
    resto -= aMora;
    const aCuota = Math.min(resto, f.saldo);
    resto -= aCuota;
    if (aMora > 0 || aCuota > 0 || condonada > 0) {
      const saldoDespues = f.saldo - aCuota;
      res.aplicaciones.push({
        cuota_id: f.cuota.id, numero: f.cuota.numero, fecha_vencimiento: f.cuota.fecha_vencimiento,
        valor: Number(f.cuota.valor), saldo_antes: f.saldo, saldo_despues: saldoDespues,
        mora_pendiente: f.mora, a_mora: aMora, a_cuota: aCuota, mora_condonada: condonada,
        completa: saldoDespues === 0,
        parcial: aCuota > 0 && saldoDespues > 0,
      });
      if (saldoDespues === 0 && aCuota > 0) res.cuotasCompletas++;
    }
  });
  res.sobrante = resto; // siempre 0 por la validación de máximo
  return res;
}

/**
 * Valor para los botones rápidos.
 * - n cuotas: saldo + mora pendiente (no condonada) de las n cuotas más antiguas.
 * - vencido: todo lo de cuotas con fecha anterior a `fecha`.
 */
export function valorRapido({ credito, cuotas, fecha, moraCondonar = 0 }, tipo) {
  const deuda = deudaA(credito, cuotas, fecha);
  const cond = repartirCondonacion(deuda.filas, Math.min(moraCondonar, deuda.moraTotal));
  const total = (filas) => filas.reduce((s, f) => s + f.saldo + f.mora - cond[deuda.filas.indexOf(f)], 0);
  if (tipo === 'vencido') return total(deuda.filas.filter((f) => f.vencida));
  if (tipo === 'todo') return total(deuda.filas);
  const n = Number(tipo);
  return total(deuda.filas.slice(0, n));
}

/**
 * Porción de capital de un valor aplicado a cuotas, con redondeo acumulado:
 * capital acumulado = floor(pagado_acumulado × monto / total_a_recibir).
 * Así, cuando el crédito se paga completo, la suma del capital es exactamente el monto.
 * @param {number} monto  dinero prestado
 * @param {number} total  total a recibir (valor_cuota × num_cuotas)
 * @param {number} pagadoAntes  suma de lo aplicado a cuotas antes de este valor
 * @param {number} aplicado     valor aplicado ahora a cuotas (sin mora)
 */
export function porcionCapital(monto, total, pagadoAntes, aplicado) {
  if (total <= 0) return 0;
  const M = BigInt(Math.round(monto)), T = BigInt(Math.round(total));
  const a = BigInt(Math.round(pagadoAntes)), b = BigInt(Math.round(pagadoAntes + aplicado));
  return Number((b * M) / T - (a * M) / T);
}

/**
 * Renovación: el saldo pendiente del crédito original (con o sin su mora) pasa al nuevo
 * crédito como saldo_trasladado, más el efectivo nuevo que se entrega.
 * Solo el efectivo nuevo sale de la caja.
 */
export function calcularRenovacion({ credito, cuotas, fecha, incluirMora = false, efectivo = 0 }) {
  const deuda = deudaA(credito, cuotas, fecha);
  const ef = Math.max(0, Math.round(Number(efectivo) || 0));
  const moraTrasladada = incluirMora ? deuda.moraTotal : 0;
  const saldoTrasladado = deuda.saldoTotal + moraTrasladada;
  return {
    saldoCuotas: deuda.saldoTotal,
    moraPendiente: deuda.moraTotal,
    moraTrasladada,
    moraCondonada: deuda.moraTotal - moraTrasladada,
    saldoTrasladado,
    efectivo: ef,
    montoNuevo: saldoTrasladado + ef,
    salidaCaja: ef,
    cuotasSaldadas: deuda.filas.length,
  };
}

/** Añade porcion_capital y porcion_ganancia a una lista de aplicaciones, en orden. */
export function conPorciones(credito, pagadoAntes, aplicaciones) {
  const total = Number(credito.valor_cuota) * Number(credito.num_cuotas);
  let acumulado = pagadoAntes;
  return aplicaciones.map((ap) => {
    const cap = porcionCapital(Number(credito.monto), total, acumulado, ap.a_cuota);
    acumulado += ap.a_cuota;
    return { ...ap, porcion_capital: cap, porcion_ganancia: ap.a_cuota - cap };
  });
}
