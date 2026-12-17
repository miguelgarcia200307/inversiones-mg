import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  indicadores, cuotaDesdeTasa, tasaPlanaDesdeCuota, tirAnualidad, xirr, convertirTasa,
  mesesEquivalentes, redondearArriba, estadoCredito, resumenCapital, calificarCliente, indexar,
  estadosCreditos, agendaCobros, proyeccionEntradas, recaudoMensual,
} from '../js/core/calc.js';

const cerca = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} esperado ${b}, obtenido ${a}`);

test('Ejemplo del negocio: $600.000, 8 cuotas mensuales de $150.000', () => {
  const r = indicadores({ monto: 600000, valorCuota: 150000, numCuotas: 8, frecuencia: 'mensual', fechaInicio: '2026-11-15' });
  assert.equal(r.total, 1200000);
  assert.equal(r.ganancia, 600000);
  cerca(r.rentabilidad, 1, 1e-12, 'rentabilidad');
  cerca(r.tasaPlanaMensual, 0.125, 1e-12, 'tasa plana');
  cerca(r.tirPeriodo, 0.186237, 5e-7, 'TIR mensual');
  cerca(r.tirMensual, r.tirPeriodo, 1e-15, 'TIR mensual equivalente');
  cerca(r.ea, 6.988, 0.0006, 'EA');
  assert.equal(r.gananciaPorCuota, 75000);
  assert.equal(r.equilibrio.numero, 4);
  assert.equal(r.equilibrio.fecha, '2027-03-15');
  assert.equal(r.fechaFinal, '2027-07-13');
});

test('TIR con precisión 1e-10: el valor presente de las cuotas es igual al monto', () => {
  const r = tirAnualidad(600000, 150000, 8);
  let vp = 0;
  for (let k = 1; k <= 8; k++) vp += 150000 / Math.pow(1 + r, k);
  cerca(vp, 600000, 1e-4, 'VP');
  // Raíz con precisión 1e-10
  const f = (x) => { let s = 0; for (let k = 1; k <= 8; k++) s += 150000 / Math.pow(1 + x, k); return s - 600000; };
  assert.ok(f(r - 1e-10) * f(r + 1e-10) <= 0, 'la raíz está dentro de ±1e-10');
});

test('TIR: casos límite', () => {
  assert.equal(tirAnualidad(100000, 50000, 2), 0);           // sin ganancia
  assert.ok(Number.isNaN(tirAnualidad(0, 1000, 2)));           // monto inválido
  const r = tirAnualidad(1000000, 120000, 10);               // caso normal
  cerca(10 * 120000 / Math.pow(1 + r, 5.5), 1000000, 150000); // sanidad
  const diaria = tirAnualidad(500000, 22000, 30);            // diaria
  assert.ok(diaria > 0 && diaria < 0.05);
  const grande = tirAnualidad(100000, 100000, 3);            // tasa muy alta
  assert.ok(grande > 0.8);
});

test('Modo B: $600.000 al 12,5 % mensual en 8 cuotas mensuales → $150.000', () => {
  const r = cuotaDesdeTasa({ monto: 600000, tasaMensualPct: 12.5, numCuotas: 8, frecuencia: 'mensual', redondeo: 1000 });
  assert.equal(r.cuota, 150000);
  assert.equal(r.total, 1200000);
  cerca(r.tasaRealMensual, 0.125, 1e-12);
});

test('Modo B: redondeo siempre hacia arriba al múltiplo configurado', () => {
  // 500.000 al 10 % en 3 cuotas mensuales: (500.000 + 150.000) / 3 = 216.666,67 → 217.000
  const r = cuotaDesdeTasa({ monto: 500000, tasaMensualPct: 10, numCuotas: 3, frecuencia: 'mensual', redondeo: 1000 });
  assert.equal(r.cuota, 217000);
  assert.ok(r.tasaRealMensual > 0.10);
  // Redondeo a $5.000
  const r2 = cuotaDesdeTasa({ monto: 500000, tasaMensualPct: 10, numCuotas: 3, frecuencia: 'mensual', redondeo: 5000 });
  assert.equal(r2.cuota, 220000);
  // Quincenal: 6 quincenas = 3 meses equivalentes
  const r3 = cuotaDesdeTasa({ monto: 300000, tasaMensualPct: 10, numCuotas: 6, frecuencia: 'quincenal' });
  assert.equal(r3.cuota, 65000); // (300.000 + 90.000) / 6
  assert.equal(redondearArriba(150000.0000001, 1000), 150000);
});

test('Meses equivalentes por frecuencia', () => {
  assert.equal(mesesEquivalentes(8, 'mensual'), 8);
  assert.equal(mesesEquivalentes(4, 'quincenal'), 2);
  assert.equal(mesesEquivalentes(30, 'diaria'), 1);
  cerca(mesesEquivalentes(4, 'semanal'), 28 / 30, 1e-12);
  cerca(tasaPlanaDesdeCuota({ monto: 600000, valorCuota: 150000, numCuotas: 8, frecuencia: 'mensual' }), 0.125, 1e-12);
});

test('Conversión de tasas y TIR anual de flujos con fecha', () => {
  cerca(convertirTasa(0.01, 30, 365), Math.pow(1.01, 365 / 30) - 1, 1e-15);
  const ea = xirr([{ fecha: '2026-01-01', valor: -1000000 }, { fecha: '2027-01-01', valor: 1100000 }]);
  cerca(ea, 0.10, 1e-8);
  assert.ok(Number.isNaN(xirr([{ fecha: '2026-01-01', valor: 1000 }])));
});

test('Comparación contra la tasa de referencia', () => {
  const r = indicadores({ monto: 600000, valorCuota: 150000, numCuotas: 8, frecuencia: 'mensual', fechaInicio: '2026-11-15', tasaReferenciaEA: 10 });
  assert.ok(r.comparacion.veces > 69 && r.comparacion.veces < 70);
  // 240 días al 10 % EA
  cerca(r.comparacion.gananciaRef, Math.round(600000 * (Math.pow(1.1, 240 / 365) - 1)), 0);
});

test('Gráfica de recuperación: capital y ganancia por cuota', () => {
  const r = indicadores({ monto: 600000, valorCuota: 150000, numCuotas: 8, frecuencia: 'mensual' });
  assert.deepEqual(r.serie.map((s) => s.capital), [150000, 150000, 150000, 150000, 0, 0, 0, 0]);
  assert.deepEqual(r.serie.map((s) => s.capitalEnLaCalle), [450000, 300000, 150000, 0, 0, 0, 0, 0]);
  const r2 = indicadores({ monto: 500000, valorCuota: 200000, numCuotas: 4, frecuencia: 'mensual' });
  assert.equal(r2.equilibrio.numero, 3);
  assert.deepEqual(r2.serie.map((s) => s.capital), [200000, 200000, 100000, 0]);
});

// ---------- Estado real y capital ----------

function credito(over = {}) {
  return {
    id: 1, cliente_id: 1, consecutivo_cliente: 1, codigo: 'MG-0001', monto: 600000, valor_cuota: 150000, num_cuotas: 8,
    frecuencia: 'mensual', regla_fechas: 'dias_exactos', fecha_inicio: '2026-11-15', estado: 'activo',
    mora_activa: true, mora_dias_gracia: 1, mora_tipo: 'fijo', mora_valor: 5000, mora_tope: null, ...over,
  };
}
const fechas = ['2026-12-15', '2027-01-14', '2027-02-13', '2027-03-15', '2027-04-14', '2027-05-14', '2027-06-13', '2027-07-13'];
const cuotasBase = (pagadas = 0) => fechas.map((f, i) => ({
  id: i + 1, credito_id: 1, numero: i + 1, fecha_vencimiento: f, valor: 150000,
  pagado: i < pagadas ? 150000 : 0, estado: i < pagadas ? 'pagada' : 'pendiente', mora_cobrada: 0, mora_condonada: 0,
  fecha_pagada: i < pagadas ? f : null,
}));

test('Estado del crédito con 4 cuotas pagadas: capital recuperado proporcional', () => {
  const apps = [1, 2, 3, 4].map((n) => ({ credito_id: 1, cuota_id: n, pago_id: n, a_cuota: 150000, a_mora: 0, porcion_capital: 75000, porcion_ganancia: 75000 }));
  const e = estadoCredito(credito(), cuotasBase(4), apps, '2027-03-20');
  assert.equal(e.cuotasPagadas, 4);
  assert.equal(e.saldoPendiente, 600000);
  assert.equal(e.capitalRecuperado, 300000);
  assert.equal(e.capitalPendiente, 300000);
  assert.equal(e.gananciaRealizada, 300000);
  assert.equal(e.gananciaPendiente, 300000);
  assert.equal(e.avance, 0.5);
  assert.equal(e.proxima.numero, 5);
  assert.equal(e.vencidas, 0);
});

test('Resumen de capital: patrimonio = disponible + capital en la calle', () => {
  const datos = {
    clientes: [{ id: 1, nombre: 'Ana Pérez' }],
    creditos: [credito()],
    cuotas: cuotasBase(2),
    pagos: [{ id: 1, credito_id: 1, fecha_pago: '2026-12-15', valor_total: 150000, metodo: 'efectivo' }, { id: 2, credito_id: 1, fecha_pago: '2027-01-14', valor_total: 150000, metodo: 'efectivo' }],
    aplicaciones: [
      { credito_id: 1, cuota_id: 1, pago_id: 1, a_cuota: 150000, a_mora: 0, porcion_capital: 75000, porcion_ganancia: 75000 },
      { credito_id: 1, cuota_id: 2, pago_id: 2, a_cuota: 150000, a_mora: 0, porcion_capital: 75000, porcion_ganancia: 75000 },
    ],
    movimientos: [
      { tipo: 'aporte', valor: 5000000, fecha: '2026-11-01' },
      { tipo: 'desembolso', valor: -600000, fecha: '2026-11-15' },
      { tipo: 'recaudo', valor: 150000, fecha: '2026-12-15' },
      { tipo: 'recaudo', valor: 150000, fecha: '2027-01-14' },
    ],
  };
  const r = resumenCapital(datos, '2027-01-20');
  assert.equal(r.aportadoNeto, 5000000);
  assert.equal(r.disponible, 4700000);
  assert.equal(r.enLaCalle, 450000);
  assert.equal(r.gananciaRealizada, 150000);
  assert.equal(r.patrimonio, 5150000);
  assert.equal(r.patrimonio, r.disponible + r.enLaCalle);
  assert.equal(r.carteraPorCobrar, 900000);
  const sinReinvertir = resumenCapital(datos, '2027-01-20', { reinvertir: false });
  assert.equal(sinReinvertir.disponible, 4550000);
});

test('Calificación del cliente según atrasos', () => {
  const idx = indexar({ creditos: [credito()], cuotas: cuotasBase(3), clientes: [] });
  assert.equal(calificarCliente([credito()], idx, '2027-02-13').nivel, 'puntual');
  const atrasado = cuotasBase(3).map((c) => (c.numero <= 3 ? { ...c, fecha_pagada: '2027-03-30' } : c));
  const idx2 = indexar({ creditos: [credito()], cuotas: atrasado, clientes: [] });
  assert.equal(calificarCliente([credito()], idx2, '2027-02-20').nivel, 'riesgoso');
  const idx3 = indexar({ creditos: [credito()], cuotas: cuotasBase(0), clientes: [] });
  assert.equal(calificarCliente([credito()], idx3, '2026-11-20').nivel, 'nuevo');
  assert.equal(calificarCliente([credito()], idx3, '2026-12-17').nivel, 'regular');
});

test('Agenda de cobros, proyección y recaudo mensual', () => {
  const datos = { clientes: [{ id: 1, nombre: 'Ana' }], creditos: [credito()], cuotas: cuotasBase(0), pagos: [], aplicaciones: [], movimientos: [] };
  const ag = agendaCobros(datos, '2026-12-17');
  assert.equal(ag.length, 8);
  assert.equal(ag[0].estado, 'vencida');
  assert.equal(ag[0].atraso, 2);
  assert.equal(ag[0].mora, 5000); // 2 días de atraso − 1 de gracia = 1 día × $5.000
  const p = proyeccionEntradas(datos, '2026-12-17');
  assert.equal(p.vencido, 150000);
  assert.equal(p.horizontes.find((h) => h.dias === 30).total, 150000);
  assert.equal(p.horizontes.find((h) => h.dias === 90).total, 450000);
  const rm = recaudoMensual(datos, '2026-12-17', 6);
  assert.equal(rm.length, 6);
  assert.equal(rm[5].esperado, 150000);
  const est = estadosCreditos(datos, '2026-12-17');
  assert.equal(est.get(1).vencidas, 1);
});
