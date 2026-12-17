// Motor financiero de Inversiones MG. Módulo PURO: sin DOM ni red.
// Todas las pantallas obtienen sus cifras de aquí.
import { diasPeriodo, generarFechas } from './schedule.js';
import { saldoCuota, cuotaPagada, moraPendiente, diasAtraso, estadoVisible } from './mora.js';
import { aDias, diffDias, sumarDias, partes, fechaISO, ultimoDiaMes } from './format.js';

export const EPS = 1e-10;

// ------------------------------------------------------------------
// Cálculo de la cuota
// ------------------------------------------------------------------

/** Meses equivalentes del crédito: num_cuotas × días_del_periodo / 30. */
export function mesesEquivalentes(numCuotas, frecuencia) {
  return (Number(numCuotas) * diasPeriodo(frecuencia)) / 30;
}

/** Redondea hacia arriba al múltiplo indicado (tolerante a errores de coma flotante). */
export function redondearArriba(valor, multiplo = 1000) {
  const m = Math.max(1, Math.round(multiplo));
  return Math.ceil(valor / m - 1e-9) * m;
}

/**
 * Modo B — "Defino la tasa". Interés plano sobre el monto inicial.
 * interés_total = monto × tasa_mensual × meses_equivalentes
 * cuota = ceil((monto + interés_total) / n / redondeo) × redondeo
 */
export function cuotaDesdeTasa({ monto, tasaMensualPct, numCuotas, frecuencia, redondeo = 1000 }) {
  const M = Number(monto), n = Number(numCuotas), t = Number(tasaMensualPct) / 100;
  if (!(M > 0) || !(n >= 1) || !(t >= 0)) return null;
  const meses = mesesEquivalentes(n, frecuencia);
  const interes = M * t * meses;
  const cuota = redondearArriba((M + interes) / n, redondeo);
  const total = cuota * n;
  return {
    cuota, interes: Math.round(interes), total,
    // Tasa plana real después del redondeo
    tasaRealMensual: (total - M) / M / meses,
  };
}

/** Modo A — "Defino la cuota": la tasa plana mensual equivalente. */
export function tasaPlanaDesdeCuota({ monto, valorCuota, numCuotas, frecuencia }) {
  const M = Number(monto), total = Number(valorCuota) * Number(numCuotas);
  if (!(M > 0) || !(total > 0)) return NaN;
  return (total - M) / M / mesesEquivalentes(numCuotas, frecuencia);
}

// ------------------------------------------------------------------
// TIR
// ------------------------------------------------------------------

/**
 * Tasa efectiva por periodo (TIR) de una anualidad:
 * monto = Σ_{k=1..n} cuota / (1+r)^k.
 * Newton-Raphson y bisección como respaldo. Precisión 1e-10.
 */
export function tirAnualidad(monto, cuota, n) {
  const M = Number(monto), C = Number(cuota), N = Number(n);
  if (!(M > 0) || !(C > 0) || !(N >= 1)) return NaN;
  const f = (r) => {
    if (Math.abs(r) < 1e-14) return C * N - M;
    return (C * (1 - Math.pow(1 + r, -N))) / r - M;
  };
  const df = (r) => {
    let s = 0;
    for (let k = 1; k <= N; k++) s -= (k * C) / Math.pow(1 + r, k + 1);
    return s;
  };
  if (Math.abs(C * N - M) < 1e-9) return 0;
  return resolver(f, df, C * N > M ? 0.1 : -0.01, -0.9999, 1000);
}

/** Resolvedor genérico: Newton-Raphson, y bisección si Newton falla. */
export function resolver(f, df, r0, lo, hi) {
  let r = r0;
  for (let i = 0; i < 100; i++) {
    const y = f(r), d = df(r);
    if (!Number.isFinite(y) || !Number.isFinite(d) || d === 0) break;
    const nr = r - y / d;
    if (!Number.isFinite(nr) || nr <= lo || nr >= hi) break;
    if (Math.abs(nr - r) < 1e-13) { r = nr; if (Math.abs(f(r)) < 1e-6) return r; break; }
    r = nr;
  }
  if (Number.isFinite(r) && Math.abs(f(r)) < 1e-6 && r > lo && r < hi) return r;
  // Bisección
  let a = lo, b = hi, fa = f(a), fb = f(b);
  if (!(fa * fb < 0)) {
    // Buscar un intervalo con cambio de signo
    const puntos = [-0.99, -0.5, -0.1, 0, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 50, 100, 500, 1000];
    let ok = false;
    for (let i = 0; i < puntos.length - 1 && !ok; i++) {
      const x = puntos[i], y = puntos[i + 1];
      if (x < lo || y > hi) continue;
      if (f(x) * f(y) < 0) { a = x; b = y; fa = f(a); ok = true; }
    }
    if (!ok) return NaN;
  }
  for (let i = 0; i < 300; i++) {
    const m = (a + b) / 2, fm = f(m);
    if (Math.abs(b - a) < EPS || fm === 0) return m;
    if (fa * fm < 0) { b = m; } else { a = m; fa = fm; }
  }
  return (a + b) / 2;
}

/**
 * TIR anual efectiva de flujos con fecha (XIRR, base 365).
 * @param {Array<{fecha:string, valor:number}>} flujos  negativos = salidas, positivos = entradas
 */
export function xirr(flujos) {
  const fl = flujos.filter((x) => Number(x.valor) !== 0);
  if (!fl.some((x) => x.valor < 0) || !fl.some((x) => x.valor > 0)) return NaN;
  const d0 = Math.min(...fl.map((x) => aDias(x.fecha)));
  const t = fl.map((x) => (aDias(x.fecha) - d0) / 365);
  const v = fl.map((x) => Number(x.valor));
  const f = (r) => v.reduce((s, c, i) => s + c / Math.pow(1 + r, t[i]), 0);
  const df = (r) => v.reduce((s, c, i) => s - (t[i] * c) / Math.pow(1 + r, t[i] + 1), 0);
  return resolver(f, df, 0.2, -0.9999, 1e6);
}

/** Convierte una tasa por periodo a otra base de días: (1+r)^(diasDestino/diasOrigen) − 1. */
export function convertirTasa(r, diasOrigen, diasDestino) {
  return Math.pow(1 + r, diasDestino / diasOrigen) - 1;
}

// ------------------------------------------------------------------
// Indicadores de un crédito (proyección)
// ------------------------------------------------------------------

/**
 * Indicadores proyectados a partir de las condiciones del crédito.
 * @param {object} p { monto, valorCuota, numCuotas, frecuencia, fechaInicio?, regla?, tasaReferenciaEA? (%) }
 */
export function indicadores({ monto, valorCuota, numCuotas, frecuencia, fechaInicio, regla = 'dias_exactos', tasaReferenciaEA }) {
  const M = Number(monto), C = Number(valorCuota), n = Number(numCuotas);
  if (!(M > 0) || !(C > 0) || !(n >= 1) || !frecuencia) return null;
  const dp = diasPeriodo(frecuencia);
  const total = C * n;
  const ganancia = total - M;
  const rentabilidad = ganancia / M;
  const meses = mesesEquivalentes(n, frecuencia);
  const tasaPlanaMensual = rentabilidad / meses;
  const tirPeriodo = tirAnualidad(M, C, n);
  const tirMensual = convertirTasa(tirPeriodo, dp, 30);
  const ea = convertirTasa(tirPeriodo, dp, 365);
  const gananciaPorCuota = C - M / n;
  const eqNumero = Math.min(n, Math.ceil(M / C - 1e-9));
  const recupera = C * n >= M;
  const fechas = fechaInicio ? generarFechas({ fechaInicio, numCuotas: n, frecuencia, regla }) : null;
  const fechaFinal = fechas ? fechas[n - 1] : null;
  const diasTotales = fechaInicio && fechaFinal ? diffDias(fechaInicio, fechaFinal) : n * dp;

  // Comparación contra la tasa de referencia (CDT u otra inversión), interés compuesto en el mismo plazo.
  let comparacion = null;
  const ref = Number(tasaReferenciaEA);
  if (Number.isFinite(ref) && ref > 0) {
    const refEA = ref / 100;
    const gananciaRef = Math.round(M * (Math.pow(1 + refEA, diasTotales / 365) - 1));
    comparacion = {
      refEA, gananciaRef,
      veces: refEA > 0 ? ea / refEA : NaN,
      vecesGanancia: gananciaRef > 0 ? ganancia / gananciaRef : NaN,
    };
  }

  // Recuperación en efectivo, cuota a cuota (para la gráfica y el punto de equilibrio)
  const serie = [];
  let acumulado = 0;
  for (let k = 1; k <= n; k++) {
    const capitalPendienteAntes = Math.max(0, M - acumulado);
    const capital = Math.min(C, capitalPendienteAntes);
    acumulado += C;
    serie.push({
      numero: k,
      fecha: fechas ? fechas[k - 1] : null,
      capital, ganancia: C - capital,
      capitalEnLaCalle: Math.max(0, M - acumulado),
      recibidoAcumulado: acumulado,
    });
  }

  return {
    monto: M, valorCuota: C, numCuotas: n, frecuencia, diasPeriodo: dp,
    total, ganancia, rentabilidad, meses, tasaPlanaMensual,
    tirPeriodo, tirMensual, ea, gananciaPorCuota,
    equilibrio: recupera ? { numero: eqNumero, fecha: fechas ? fechas[eqNumero - 1] : null } : null,
    fechaFinal, diasTotales, comparacion, serie, fechas,
  };
}

// ------------------------------------------------------------------
// Estado real de un crédito (con cuotas y pagos)
// ------------------------------------------------------------------

/**
 * @param {object} credito
 * @param {Array} cuotas  del crédito
 * @param {Array} aplicaciones  pago_aplicaciones del crédito
 * @param {string} hoy  YYYY-MM-DD
 */
export function estadoCredito(credito, cuotas, aplicaciones = [], hoy) {
  const total = Number(credito.valor_cuota) * Number(credito.num_cuotas);
  const ordenadas = [...cuotas].sort((a, b) => a.numero - b.numero);
  let pagadoCuotas = 0, moraCobrada = 0, moraCondonada = 0, capitalRecuperado = 0, gananciaCuotas = 0;
  for (const c of ordenadas) {
    pagadoCuotas += Number(c.pagado || 0);
    moraCobrada += Number(c.mora_cobrada || 0);
    moraCondonada += Number(c.mora_condonada || 0);
  }
  for (const a of aplicaciones) {
    capitalRecuperado += Number(a.porcion_capital || 0);
    gananciaCuotas += Number(a.porcion_ganancia || 0);
  }
  const pendientes = ordenadas.filter((c) => !cuotaPagada(c));
  const cuotasPagadas = ordenadas.length - pendientes.length;
  const activo = credito.estado === 'activo' || credito.estado === 'castigado';
  const conMora = activo ? pendientes.map((c) => ({ c, mora: moraPendiente(c, credito, hoy), atraso: diasAtraso(c, hoy) })) : [];
  const vencidas = conMora.filter((x) => x.atraso > 0);
  const moraPend = conMora.reduce((s, x) => s + x.mora, 0);
  const saldoPendiente = pendientes.reduce((s, c) => s + saldoCuota(c), 0);
  const proxima = pendientes[0] ?? null;
  const gananciaTotal = total - Number(credito.monto);
  const capitalPendiente = Math.max(0, Number(credito.monto) - capitalRecuperado);

  return {
    total, pagadoCuotas, cuotasPagadas, cuotasTotales: ordenadas.length,
    saldoPendiente, moraPendiente: moraPend, moraCobrada, moraCondonada,
    cobrado: pagadoCuotas + moraCobrada,
    capitalRecuperado, capitalPendiente,
    gananciaRealizada: gananciaCuotas + moraCobrada,
    gananciaCuotas,
    gananciaPendiente: Math.max(0, gananciaTotal - gananciaCuotas),
    perdida: credito.estado === 'castigado' ? capitalPendiente : 0,
    avance: total > 0 ? pagadoCuotas / total : 0,
    avanceCapital: Number(credito.monto) > 0 ? capitalRecuperado / Number(credito.monto) : 0,
    proxima,
    proximaVisible: proxima ? estadoVisible(proxima, hoy) : null,
    vencidas: vencidas.length,
    diasAtrasoMax: vencidas.reduce((m, x) => Math.max(m, x.atraso), 0),
    saldoVencido: vencidas.reduce((s, x) => s + saldoCuota(x.c), 0),
    totalHoy: vencidas.reduce((s, x) => s + saldoCuota(x.c) + x.mora, 0),
    fechaFinal: ordenadas.length ? ordenadas[ordenadas.length - 1].fecha_vencimiento : null,
  };
}

// ------------------------------------------------------------------
// Datos indexados del portafolio
// ------------------------------------------------------------------

export function indexar(datos) {
  const porCredito = (arr) => {
    const m = new Map();
    for (const x of arr ?? []) {
      const k = x.credito_id;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  };
  const cuotas = porCredito(datos.cuotas);
  for (const arr of cuotas.values()) arr.sort((a, b) => a.numero - b.numero);
  return {
    cuotas, aplicaciones: porCredito(datos.aplicaciones), pagos: porCredito(datos.pagos),
    clientes: new Map((datos.clientes ?? []).map((c) => [c.id, c])),
    creditos: new Map((datos.creditos ?? []).map((c) => [c.id, c])),
  };
}

/** Estado de todos los créditos: Map(id -> estadoCredito). */
export function estadosCreditos(datos, hoy, idx = indexar(datos)) {
  const m = new Map();
  for (const cr of datos.creditos ?? []) {
    m.set(cr.id, estadoCredito(cr, idx.cuotas.get(cr.id) ?? [], idx.aplicaciones.get(cr.id) ?? [], hoy));
  }
  return m;
}

// ------------------------------------------------------------------
// Cobros (agenda)
// ------------------------------------------------------------------

/**
 * Lista de cuotas por cobrar de créditos activos o castigados con su contexto.
 * @returns Array<{cuota, credito, cliente, estado, dias, mora, saldo, totalHoy}>
 */
export function agendaCobros(datos, hoy, idx = indexar(datos)) {
  const out = [];
  for (const cr of datos.creditos ?? []) {
    if (cr.estado !== 'activo') continue;
    const cliente = idx.clientes.get(cr.cliente_id);
    for (const c of idx.cuotas.get(cr.id) ?? []) {
      if (cuotaPagada(c)) continue;
      const mora = moraPendiente(c, cr, hoy);
      const saldo = saldoCuota(c);
      out.push({
        cuota: c, credito: cr, cliente,
        estado: estadoVisible(c, hoy),
        dias: diffDias(hoy, c.fecha_vencimiento), // negativo = vencida
        atraso: diasAtraso(c, hoy), mora, saldo, totalHoy: saldo + mora,
      });
    }
  }
  return out.sort((a, b) => a.dias - b.dias || a.cuota.numero - b.cuota.numero);
}

/** Pagos recientes con su cliente y crédito, del más reciente al más antiguo. */
export function pagosRecientes(datos, desde, idx = indexar(datos)) {
  return (datos.pagos ?? [])
    .filter((p) => p.metodo !== 'renovacion' && (!desde || p.fecha_pago >= desde))
    .map((p) => {
      const credito = idx.creditos.get(p.credito_id);
      return { pago: p, credito, cliente: credito ? idx.clientes.get(credito.cliente_id) : null };
    })
    .sort((a, b) => (b.pago.fecha_pago.localeCompare(a.pago.fecha_pago)) || (b.pago.id - a.pago.id));
}

// ------------------------------------------------------------------
// Clientes
// ------------------------------------------------------------------

/**
 * Calificación interna automática según el historial de atrasos.
 * @returns {{ nivel: 'puntual'|'regular'|'riesgoso'|'nuevo', etiqueta, promedioAtraso, maxAtraso, vencidasHoy }}
 */
export function calificarCliente(creditosCliente, idx, hoy) {
  const atrasos = [];
  let vencidasHoy = 0, maxActual = 0, castigado = false;
  for (const cr of creditosCliente) {
    if (cr.estado === 'castigado') castigado = true;
    for (const c of idx.cuotas.get(cr.id) ?? []) {
      if (cuotaPagada(c)) {
        const f = c.fecha_pagada ?? c.fecha_vencimiento;
        atrasos.push(Math.max(0, diffDias(c.fecha_vencimiento, f)));
      } else if (cr.estado === 'activo' || cr.estado === 'castigado') {
        const a = diasAtraso(c, hoy);
        if (a > 0) { atrasos.push(a); vencidasHoy++; maxActual = Math.max(maxActual, a); }
      }
    }
  }
  if (!atrasos.length) return { nivel: 'nuevo', etiqueta: 'Nuevo', promedioAtraso: 0, maxAtraso: 0, vencidasHoy: 0 };
  const promedio = atrasos.reduce((s, x) => s + x, 0) / atrasos.length;
  const max = Math.max(...atrasos);
  const tarde = atrasos.filter((x) => x > 0).length / atrasos.length;
  let nivel = 'puntual';
  if (castigado || maxActual > 15 || promedio > 7 || (atrasos.length >= 3 && tarde > 0.5)) nivel = 'riesgoso';
  else if (vencidasHoy > 0 || promedio > 1.5 || tarde > 0.2) nivel = 'regular';
  const etiqueta = { puntual: 'Puntual', regular: 'Regular', riesgoso: 'Riesgoso' }[nivel];
  return { nivel, etiqueta, promedioAtraso: promedio, maxAtraso: max, vencidasHoy, pctTarde: tarde };
}

/** Exposición total de un cliente sumando todos sus créditos activos. */
export function exposicionCliente(creditosCliente, estados) {
  let capitalPendiente = 0, saldoPorCobrar = 0, moraPend = 0, activos = 0, vencidas = 0;
  for (const cr of creditosCliente) {
    if (cr.estado !== 'activo') continue;
    const e = estados.get(cr.id);
    if (!e) continue;
    activos++;
    capitalPendiente += e.capitalPendiente;
    saldoPorCobrar += e.saldoPendiente;
    moraPend += e.moraPendiente;
    vencidas += e.vencidas;
  }
  return { capitalPendiente, saldoPorCobrar, moraPendiente: moraPend, activos, vencidas };
}

/** Estado general del cliente para la lista: 'al_dia' | 'atraso' | 'sin_creditos'. */
export function estadoGeneralCliente(creditosCliente, estados) {
  const activos = creditosCliente.filter((c) => c.estado === 'activo');
  if (!activos.length) return 'sin_creditos';
  return activos.some((c) => (estados.get(c.id)?.vencidas ?? 0) > 0) ? 'atraso' : 'al_dia';
}

// ------------------------------------------------------------------
// Capital y portafolio
// ------------------------------------------------------------------

const SIGNO_MOV = { aporte: 1, retiro: -1, desembolso: -1, recaudo: 1, renovacion_salida: -1, renovacion_entrada: 1 };

/** Valida el signo de un movimiento de capital según su tipo. */
export function signoValido(tipo, valor) {
  const s = SIGNO_MOV[tipo];
  if (s === undefined) return tipo === 'ajuste' && valor !== 0;
  return Math.sign(valor) === s;
}

/**
 * Resumen del capital del inversionista.
 * Caja (disponible) = Σ movimientos de capital = aportes − retiros − desembolsos + recaudos.
 */
export function resumenCapital(datos, hoy, { reinvertir = true } = {}, idx = indexar(datos), estados = estadosCreditos(datos, hoy, idx)) {
  let aportes = 0, retiros = 0, caja = 0, desembolsos = 0, recaudos = 0, ajustes = 0;
  for (const m of datos.movimientos ?? []) {
    const v = Number(m.valor);
    caja += v;
    if (m.tipo === 'aporte') aportes += v;
    else if (m.tipo === 'retiro') retiros += -v;
    else if (m.tipo === 'desembolso') desembolsos += -v;
    else if (m.tipo === 'recaudo') recaudos += v;
    else if (m.tipo === 'ajuste') ajustes += v;
  }
  // Ganancia que entró en efectivo (sin la que se trasladó en renovaciones)
  const pagosRenov = new Set((datos.pagos ?? []).filter((p) => p.metodo === 'renovacion').map((p) => p.id));
  let gananciaCaja = 0, gananciaRealizada = 0, moraCobrada = 0, capitalRecuperado = 0;
  for (const a of datos.aplicaciones ?? []) {
    const g = Number(a.porcion_ganancia || 0) + Number(a.a_mora || 0);
    gananciaRealizada += g;
    moraCobrada += Number(a.a_mora || 0);
    capitalRecuperado += Number(a.porcion_capital || 0);
    if (!pagosRenov.has(a.pago_id)) gananciaCaja += g;
  }

  let enLaCalle = 0, carteraPorCobrar = 0, carteraVencida = 0, moraPendTotal = 0, gananciaProyectada = 0, perdidas = 0;
  let activos = 0, finalizados = 0, castigados = 0;
  for (const cr of datos.creditos ?? []) {
    const e = estados.get(cr.id);
    if (!e) continue;
    if (cr.estado === 'activo') {
      activos++;
      enLaCalle += e.capitalPendiente;
      carteraPorCobrar += e.saldoPendiente;
      carteraVencida += e.saldoVencido;
      moraPendTotal += e.moraPendiente;
      gananciaProyectada += e.gananciaPendiente;
    } else if (cr.estado === 'castigado') {
      castigados++;
      perdidas += e.capitalPendiente;
    } else finalizados++;
  }

  const aportadoNeto = aportes - retiros;
  const disponible = reinvertir ? caja : caja - gananciaCaja;
  const patrimonio = aportadoNeto + ajustes + gananciaRealizada - perdidas;

  return {
    aportes, retiros, aportadoNeto, ajustes, caja, disponible, desembolsos, recaudos,
    enLaCalle, carteraPorCobrar, carteraVencida,
    pctVencida: carteraPorCobrar > 0 ? carteraVencida / carteraPorCobrar : 0,
    moraPendiente: moraPendTotal, moraCobrada,
    gananciaRealizada, gananciaCaja, gananciaProyectada, capitalRecuperado,
    perdidas, patrimonio, activos, finalizados, castigados,
  };
}

/** Ganancia realizada dentro de un rango de fechas de pago [desde, hasta]. */
export function gananciaEnRango(datos, desde, hasta) {
  const pagos = new Map((datos.pagos ?? []).map((p) => [p.id, p]));
  let g = 0, cobrado = 0;
  for (const a of datos.aplicaciones ?? []) {
    const p = pagos.get(a.pago_id);
    if (!p || p.fecha_pago < desde || p.fecha_pago > hasta) continue;
    g += Number(a.porcion_ganancia || 0) + Number(a.a_mora || 0);
    if (p.metodo !== 'renovacion') cobrado += Number(a.a_cuota || 0) + Number(a.a_mora || 0);
  }
  return { ganancia: g, cobrado };
}

/** Primer y último día del mes de una fecha. */
export function rangoMes(iso) {
  const { y, m } = partes(iso);
  return { desde: fechaISO(y, m, 1), hasta: fechaISO(y, m, ultimoDiaMes(y, m)), y, m };
}

function mesAnterior(y, m, k) {
  const t = (m - 1) - k;
  return { y: y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 + 1 };
}

/**
 * Recaudo por mes: cobrado vs. esperado, últimos `meses` meses (incluye el actual).
 * Esperado = valor de las cuotas que vencían en el mes (de créditos vigentes en esa fecha).
 */
export function recaudoMensual(datos, hoy, meses = 6, idx = indexar(datos)) {
  const { y, m } = partes(hoy);
  const out = [];
  for (let k = meses - 1; k >= 0; k--) {
    const mm = mesAnterior(y, m, k);
    const desde = fechaISO(mm.y, mm.m, 1), hasta = fechaISO(mm.y, mm.m, ultimoDiaMes(mm.y, mm.m));
    let esperado = 0;
    for (const cr of datos.creditos ?? []) {
      const cierre = cr.estado === 'renovado' && cr.finalizado_at ? String(cr.finalizado_at).slice(0, 10) : null;
      for (const c of idx.cuotas.get(cr.id) ?? []) {
        if (c.fecha_vencimiento < desde || c.fecha_vencimiento > hasta) continue;
        if (cierre && c.fecha_vencimiento > cierre) continue;
        esperado += Number(c.valor);
      }
    }
    const { cobrado, ganancia } = gananciaEnRango(datos, desde, hasta);
    out.push({ y: mm.y, m: mm.m, desde, hasta, esperado, cobrado, ganancia });
  }
  return out;
}

/** Entradas proyectadas (saldo de cuotas que vencen) en los próximos N días; las vencidas aparte. */
export function proyeccionEntradas(datos, hoy, horizontes = [7, 30, 60, 90], idx = indexar(datos)) {
  const agenda = agendaCobros(datos, hoy, idx);
  const vencido = agenda.filter((x) => x.dias < 0).reduce((s, x) => s + x.saldo, 0);
  const hoyTotal = agenda.filter((x) => x.dias === 0).reduce((s, x) => s + x.saldo, 0);
  const res = horizontes.map((h) => {
    const items = agenda.filter((x) => x.dias >= 0 && x.dias <= h);
    return { dias: h, total: items.reduce((s, x) => s + x.saldo, 0), cuotas: items.length };
  });
  return { vencido, hoy: hoyTotal, horizontes: res };
}

/**
 * Patrimonio a fin de cada mes: aportado neto + ajustes + ganancia realizada − pérdidas.
 */
export function seriePatrimonio(datos, hoy, meses = 12) {
  const { y, m } = partes(hoy);
  const pagos = new Map((datos.pagos ?? []).map((p) => [p.id, p]));
  const primera = [
    ...(datos.movimientos ?? []).map((x) => x.fecha),
  ].sort()[0];
  const out = [];
  for (let k = meses - 1; k >= 0; k--) {
    const mm = mesAnterior(y, m, k);
    const corte = k === 0 ? hoy : fechaISO(mm.y, mm.m, ultimoDiaMes(mm.y, mm.m));
    if (primera && corte < fechaISO(...Object.values(partes(primera)).slice(0, 2), 1)) continue;
    let base = 0;
    for (const mv of datos.movimientos ?? []) {
      if (mv.fecha <= corte && (mv.tipo === 'aporte' || mv.tipo === 'retiro' || mv.tipo === 'ajuste')) base += Number(mv.valor);
    }
    let gan = 0;
    for (const a of datos.aplicaciones ?? []) {
      const p = pagos.get(a.pago_id);
      if (p && p.fecha_pago <= corte) gan += Number(a.porcion_ganancia || 0) + Number(a.a_mora || 0);
    }
    let perd = 0;
    const capRec = new Map();
    for (const a of datos.aplicaciones ?? []) {
      const p = pagos.get(a.pago_id);
      if (p && p.fecha_pago <= corte) capRec.set(p.credito_id, (capRec.get(p.credito_id) ?? 0) + Number(a.porcion_capital || 0));
    }
    for (const cr of datos.creditos ?? []) {
      if (cr.estado === 'castigado' && cr.castigado_at && String(cr.castigado_at).slice(0, 10) <= corte) {
        perd += Math.max(0, Number(cr.monto) - (capRec.get(cr.id) ?? 0));
      }
    }
    out.push({ y: mm.y, m: mm.m, corte, valor: base + gan - perd });
  }
  return out;
}

/**
 * TIR del portafolio (EA): flujos reales (desembolsos en efectivo y recaudos) más
 * los saldos por cobrar de la cartera activa en sus fechas (las vencidas, hoy).
 * Es la rentabilidad del portafolio si todo se cobra según el plan.
 */
export function tirPortafolio(datos, hoy, idx = indexar(datos)) {
  const flujos = [];
  for (const mv of datos.movimientos ?? []) {
    if (mv.tipo === 'desembolso' || mv.tipo === 'recaudo') flujos.push({ fecha: mv.fecha, valor: Number(mv.valor) });
  }
  for (const cr of datos.creditos ?? []) {
    if (cr.estado !== 'activo') continue;
    for (const c of idx.cuotas.get(cr.id) ?? []) {
      const s = saldoCuota(c);
      if (s > 0) flujos.push({ fecha: c.fecha_vencimiento < hoy ? hoy : c.fecha_vencimiento, valor: s });
    }
  }
  const ea = xirr(flujos);
  return { ea, mensual: Number.isFinite(ea) ? convertirTasa(ea, 365, 30) : NaN, flujos: flujos.length };
}

/**
 * Rentabilidad global: ganancia realizada / capital promedio invertido.
 * Capital promedio = promedio diario del capital en la calle desde el primer desembolso.
 */
export function rentabilidadGlobal(datos, hoy, gananciaRealizada, idx = indexar(datos)) {
  const creditos = datos.creditos ?? [];
  if (!creditos.length) return { capitalPromedio: 0, rentabilidad: NaN, dias: 0 };
  const inicio = creditos.map((c) => c.fecha_inicio).sort()[0];
  const dias = Math.max(1, diffDias(inicio, hoy));
  // Capital en la calle por día: + monto el día del desembolso, − porción de capital el día de cada pago.
  const eventos = new Map();
  const add = (f, v) => eventos.set(f, (eventos.get(f) ?? 0) + v);
  const pagos = new Map((datos.pagos ?? []).map((p) => [p.id, p]));
  for (const c of creditos) add(c.fecha_inicio, Number(c.monto));
  for (const a of datos.aplicaciones ?? []) {
    const p = pagos.get(a.pago_id);
    if (p) add(p.fecha_pago, -Number(a.porcion_capital || 0));
  }
  for (const c of creditos) {
    if (c.estado === 'castigado' && c.castigado_at) {
      const e = idx && estadoCredito(c, idx.cuotas.get(c.id) ?? [], idx.aplicaciones.get(c.id) ?? [], hoy);
      add(String(c.castigado_at).slice(0, 10), -(e?.capitalPendiente ?? 0));
    }
  }
  const fechas = [...eventos.keys()].sort();
  let saldo = 0, area = 0, i = 0;
  for (let d = aDias(inicio); d < aDias(inicio) + dias; d++) {
    const f = sumarDias(inicio, d - aDias(inicio));
    while (i < fechas.length && fechas[i] <= f) { saldo += eventos.get(fechas[i]); i++; }
    area += Math.max(0, saldo);
  }
  const capitalPromedio = area / dias;
  return { capitalPromedio, rentabilidad: capitalPromedio > 0 ? gananciaRealizada / capitalPromedio : NaN, dias };
}
