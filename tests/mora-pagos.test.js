import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moraDevengada, moraPendiente, diasAtraso, estadoVisible } from '../js/core/mora.js';
import { distribuirPago, valorRapido, porcionCapital, conPorciones, calcularRenovacion, MSG_SOBREPAGO } from '../js/core/payments.js';

const credito = (over = {}) => ({
  id: 1, monto: 600000, valor_cuota: 150000, num_cuotas: 8,
  mora_activa: true, mora_dias_gracia: 1, mora_tipo: 'fijo', mora_valor: 5000, mora_tope: null, ...over,
});
const fechas = ['2026-12-15', '2027-01-14', '2027-02-13', '2027-03-15', '2027-04-14', '2027-05-14', '2027-06-13', '2027-07-13'];
const cuotas = (over = {}) => fechas.map((f, i) => ({
  id: i + 1, numero: i + 1, fecha_vencimiento: f, valor: 150000, pagado: 0, estado: 'pendiente', mora_cobrada: 0, mora_condonada: 0, ...(over[i + 1] ?? {}),
}));

// ---------- Mora ----------

test('Mora fija con 1 día de gracia y $5.000 diarios (ejemplo del usuario)', () => {
  const c = cuotas()[0], cr = credito();
  assert.equal(moraDevengada(c, cr, '2026-12-15'), 0);  // vence hoy
  assert.equal(moraDevengada(c, cr, '2026-12-16'), 0);  // día 1 de atraso: $0
  assert.equal(moraDevengada(c, cr, '2026-12-17'), 5000);  // día 2
  assert.equal(moraDevengada(c, cr, '2026-12-18'), 10000); // día 3
  assert.equal(moraDevengada(c, cr, '2026-12-19'), 15000); // día 4
  assert.equal(diasAtraso(c, '2026-12-19'), 4);
});

test('Mora con tope, sin gracia y desactivada', () => {
  const c = cuotas()[0];
  assert.equal(moraDevengada(c, credito({ mora_tope: 12000 }), '2026-12-25'), 12000);
  assert.equal(moraDevengada(c, credito({ mora_dias_gracia: 0 }), '2026-12-16'), 5000);
  assert.equal(moraDevengada(c, credito({ mora_activa: false }), '2027-01-30'), 0);
});

test('Mora porcentual sobre el saldo pendiente de la cuota', () => {
  const cr = credito({ mora_tipo: 'porcentaje', mora_valor: 1, mora_dias_gracia: 0 });
  assert.equal(moraDevengada(cuotas()[0], cr, '2026-12-18'), 4500);  // 3 días × 1 % × 150.000
  const parcial = { ...cuotas()[0], pagado: 50000, estado: 'parcial' };
  assert.equal(moraDevengada(parcial, cr, '2026-12-18'), 3000);      // 3 × 1 % × 100.000
  assert.equal(moraDevengada(parcial, credito({ mora_tipo: 'porcentaje', mora_valor: 0.5, mora_dias_gracia: 2 }), '2026-12-20'), 1500);
});

test('Mora pendiente descuenta lo cobrado y lo condonado, y se congela al pagar', () => {
  const cr = credito();
  const c = { ...cuotas()[0], mora_cobrada: 5000, mora_condonada: 5000 };
  assert.equal(moraPendiente(c, cr, '2026-12-19'), 5000); // 15.000 − 10.000
  assert.equal(moraPendiente({ ...c, mora_condonada: 20000 }, cr, '2026-12-19'), 0);
  const pagada = { ...cuotas()[0], pagado: 150000, estado: 'pagada' };
  assert.equal(moraPendiente(pagada, cr, '2027-05-01'), 0);
  assert.equal(estadoVisible(pagada, '2027-05-01'), 'pagada');
  assert.equal(estadoVisible(cuotas()[0], '2026-12-15'), 'hoy');
  assert.equal(estadoVisible(cuotas()[0], '2026-12-16'), 'vencida');
});

// ---------- Pagos parciales ----------

test('Pago parcial: la cuota queda parcial', () => {
  const r = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 100000, fecha: '2026-12-10' });
  assert.equal(r.error, null);
  assert.equal(r.aplicaciones.length, 1);
  assert.equal(r.aplicaciones[0].a_cuota, 100000);
  assert.equal(r.aplicaciones[0].saldo_despues, 50000);
  assert.equal(r.aplicaciones[0].parcial, true);
  assert.equal(r.cuotasCompletas, 0);
});

test('Pago parcial sobre una cuota ya parcial completa el saldo y pasa a la siguiente', () => {
  const cs = cuotas({ 1: { pagado: 100000, estado: 'parcial' } });
  const r = distribuirPago({ credito: credito(), cuotas: cs, valor: 80000, fecha: '2026-12-10' });
  assert.equal(r.aplicaciones[0].a_cuota, 50000);
  assert.equal(r.aplicaciones[0].completa, true);
  assert.equal(r.aplicaciones[1].numero, 2);
  assert.equal(r.aplicaciones[1].a_cuota, 30000);
  assert.equal(r.aplicaciones[1].parcial, true);
});

test('Pago parcial con mora: primero cubre la mora de la cuota', () => {
  const r = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 20000, fecha: '2026-12-18' });
  assert.equal(r.aplicaciones[0].a_mora, 10000);
  assert.equal(r.aplicaciones[0].a_cuota, 10000);
  assert.equal(r.aplicaciones[0].saldo_despues, 140000);
});

// ---------- Pagos múltiples ----------

test('Pago de varias cuotas a la vez', () => {
  const r = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 300000, fecha: '2026-12-10' });
  assert.equal(r.cuotasCompletas, 2);
  assert.deepEqual(r.aplicaciones.map((a) => a.numero), [1, 2]);
});

test('Pago múltiple con mora en dos cuotas vencidas', () => {
  // A 2027-01-20: cuota 1 tiene 36 días de atraso (35 cobrables = $175.000), cuota 2 tiene 6 (5 = $25.000)
  const r = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 500000, fecha: '2027-01-20' });
  assert.equal(r.moraTotal, 200000);
  assert.equal(r.aplicaciones[0].a_mora, 175000);
  assert.equal(r.aplicaciones[0].a_cuota, 150000);
  assert.equal(r.aplicaciones[1].a_mora, 25000);
  assert.equal(r.aplicaciones[1].a_cuota, 150000);
  assert.equal(r.cuotasCompletas, 2);
});

test('Botones rápidos: 1 cuota, 2 cuotas y todo lo vencido', () => {
  const p = { credito: credito(), cuotas: cuotas(), fecha: '2027-01-20' };
  assert.equal(valorRapido(p, 1), 325000);
  assert.equal(valorRapido(p, 2), 500000);
  assert.equal(valorRapido(p, 'vencido'), 500000);
  assert.equal(valorRapido({ ...p, moraCondonar: 200000 }, 'vencido'), 300000);
  assert.equal(valorRapido({ ...p, fecha: '2026-12-01' }, 'vencido'), 0);
});

// ---------- Sobrepago y condonación ----------

test('Rechazo de sobrepago: no se permiten abonos a capital', () => {
  const r = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 1200001, fecha: '2026-12-10' });
  assert.equal(r.error, MSG_SOBREPAGO);
  const ok = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 1200000, fecha: '2026-12-10' });
  assert.equal(ok.error, null);
  assert.equal(ok.cuotasCompletas, 8);
  // Con mora condonada el máximo baja
  const r2 = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 1200000 + 10000, fecha: '2026-12-18', moraCondonar: 10000 });
  assert.equal(r2.error, MSG_SOBREPAGO);
  const r3 = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 0, fecha: '2026-12-18' });
  assert.ok(r3.error);
});

test('Condonación total y parcial de la mora', () => {
  const total = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 150000, fecha: '2026-12-18', moraCondonar: 10000 });
  assert.equal(total.aplicaciones[0].mora_condonada, 10000);
  assert.equal(total.aplicaciones[0].a_mora, 0);
  assert.equal(total.aplicaciones[0].a_cuota, 150000);
  const parcial = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 155000, fecha: '2026-12-18', moraCondonar: 5000 });
  assert.equal(parcial.aplicaciones[0].mora_condonada, 5000);
  assert.equal(parcial.aplicaciones[0].a_mora, 5000);
  assert.equal(parcial.aplicaciones[0].completa, true);
  // No se puede condonar más de lo que hay
  const exceso = distribuirPago({ credito: credito(), cuotas: cuotas(), valor: 150000, fecha: '2026-12-18', moraCondonar: 999999 });
  assert.equal(exceso.moraCondonada, 10000);
});

// ---------- Porción de capital y ganancia ----------

test('Porción de capital: 50 % del valor en el ejemplo', () => {
  assert.equal(porcionCapital(600000, 1200000, 0, 150000), 75000);
  const aps = conPorciones(credito(), 0, [{ a_cuota: 150000 }, { a_cuota: 100000 }]);
  assert.deepEqual(aps.map((a) => [a.porcion_capital, a.porcion_ganancia]), [[75000, 75000], [50000, 50000]]);
});

test('Redondeos acumulados: al terminar, el capital suma exactamente el monto', () => {
  const cr = { monto: 1000000, valor_cuota: 433334, num_cuotas: 3 }; // total 1.300.002
  let acum = 0, cap = 0;
  for (const v of [433334, 1, 200000, 233333, 433334]) {
    const p = porcionCapital(cr.monto, cr.valor_cuota * cr.num_cuotas, acum, v);
    cap += p; acum += v;
  }
  assert.equal(acum, 1300002);
  assert.equal(cap, 1000000);
  // Montos grandes sin pérdida de precisión
  assert.equal(porcionCapital(987654321, 1975308642, 0, 1975308642), 987654321);
});

test('Porción de capital con pagos parciales de 1 peso', () => {
  let acum = 0, cap = 0;
  for (let i = 0; i < 7; i++) { cap += porcionCapital(10, 21, acum, 3); acum += 3; }
  assert.equal(cap, 10);
});

// ---------- Renovación ----------

test('Renovación sin mora: traslada solo el saldo de cuotas', () => {
  const cs = cuotas({ 1: { pagado: 150000, estado: 'pagada' }, 2: { pagado: 150000, estado: 'pagada' }, 3: { pagado: 50000, estado: 'parcial' } });
  const r = calcularRenovacion({ credito: credito(), cuotas: cs, fecha: '2027-02-10', efectivo: 400000 });
  assert.equal(r.saldoCuotas, 850000);
  assert.equal(r.saldoTrasladado, 850000);
  assert.equal(r.montoNuevo, 1250000);
  assert.equal(r.salidaCaja, 400000);
  assert.equal(r.cuotasSaldadas, 6);
});

test('Renovación con mora: la mora se traslada si el usuario lo elige', () => {
  const r = calcularRenovacion({ credito: credito(), cuotas: cuotas(), fecha: '2026-12-18', incluirMora: true, efectivo: 0 });
  assert.equal(r.moraTrasladada, 10000);
  assert.equal(r.saldoTrasladado, 1210000);
  assert.equal(r.montoNuevo, 1210000);
  assert.equal(r.salidaCaja, 0);
  const sin = calcularRenovacion({ credito: credito(), cuotas: cuotas(), fecha: '2026-12-18', incluirMora: false });
  assert.equal(sin.moraCondonada, 10000);
  assert.equal(sin.saldoTrasladado, 1200000);
});

test('Renovación: el pago interno salda exactamente las cuotas pendientes', () => {
  const cs = cuotas({ 1: { pagado: 150000, estado: 'pagada' } });
  const ren = calcularRenovacion({ credito: credito(), cuotas: cs, fecha: '2026-12-18', incluirMora: false, efectivo: 100000 });
  const pago = distribuirPago({ credito: credito(), cuotas: cs, valor: ren.saldoTrasladado, fecha: '2026-12-18', moraCondonar: ren.moraCondonada });
  assert.equal(pago.error, null);
  assert.equal(pago.cuotasCompletas, 7);
  assert.equal(pago.aplicaciones.reduce((s, a) => s + a.a_cuota, 0), 1050000);
  // Efectivo negativo no se acepta
  assert.equal(calcularRenovacion({ credito: credito(), cuotas: cs, fecha: '2026-12-18', efectivo: -5 }).efectivo, 0);
});
