import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generarFechas, generarPlan, diasPeriodo } from '../js/core/schedule.js';

test('Días por periodo', () => {
  assert.equal(diasPeriodo('diaria'), 1);
  assert.equal(diasPeriodo('semanal'), 7);
  assert.equal(diasPeriodo('quincenal'), 15);
  assert.equal(diasPeriodo('mensual'), 30);
  assert.throws(() => diasPeriodo('anual'));
});

test('dias_exactos: inicio 15 nov 2026, mensual (caso obligatorio)', () => {
  assert.deepEqual(generarFechas({ fechaInicio: '2026-11-15', numCuotas: 8, frecuencia: 'mensual' }), [
    '2026-12-15', '2027-01-14', '2027-02-13', '2027-03-15', '2027-04-14', '2027-05-14', '2027-06-13', '2027-07-13',
  ]);
});

test('dias_exactos: 31 de enero + 30 días = 2 de marzo en año no bisiesto', () => {
  assert.deepEqual(generarFechas({ fechaInicio: '2027-01-31', numCuotas: 1, frecuencia: 'mensual' }), ['2027-03-02']);
  // En año bisiesto: 1 de marzo
  assert.deepEqual(generarFechas({ fechaInicio: '2028-01-31', numCuotas: 1, frecuencia: 'mensual' }), ['2028-03-01']);
});

test('dias_exactos nunca mueve fechas por domingos ni festivos', () => {
  // 2026-12-20 es domingo; 2026-12-25 es festivo
  const f = generarFechas({ fechaInicio: '2026-12-13', numCuotas: 2, frecuencia: 'semanal' });
  assert.deepEqual(f, ['2026-12-20', '2026-12-27']);
  const d = generarFechas({ fechaInicio: '2026-12-24', numCuotas: 3, frecuencia: 'diaria' });
  assert.deepEqual(d, ['2026-12-25', '2026-12-26', '2026-12-27']);
  const q = generarFechas({ fechaInicio: '2026-12-10', numCuotas: 2, frecuencia: 'quincenal' });
  assert.deepEqual(q, ['2026-12-25', '2027-01-09']);
});

test('mismo_dia_mes: inicio 31 ene 2027 (caso obligatorio)', () => {
  assert.deepEqual(generarFechas({ fechaInicio: '2027-01-31', numCuotas: 6, frecuencia: 'mensual', regla: 'mismo_dia_mes' }), [
    '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31',
  ]);
  // Bisiesto
  assert.deepEqual(generarFechas({ fechaInicio: '2028-01-30', numCuotas: 2, frecuencia: 'mensual', regla: 'mismo_dia_mes' }), ['2028-02-29', '2028-03-30']);
  // Cruce de año
  assert.deepEqual(generarFechas({ fechaInicio: '2026-11-15', numCuotas: 3, frecuencia: 'mensual', regla: 'mismo_dia_mes' }), ['2026-12-15', '2027-01-15', '2027-02-15']);
});

test('mismo_dia_mes quincenal: dos fechas fijas por mes', () => {
  assert.deepEqual(generarFechas({ fechaInicio: '2027-01-15', numCuotas: 4, frecuencia: 'quincenal', regla: 'mismo_dia_mes' }), [
    '2027-01-30', '2027-02-15', '2027-02-28', '2027-03-15',
  ]);
  assert.deepEqual(generarFechas({ fechaInicio: '2027-01-01', numCuotas: 3, frecuencia: 'quincenal', regla: 'mismo_dia_mes' }), [
    '2027-01-16', '2027-02-01', '2027-02-16',
  ]);
  assert.deepEqual(generarFechas({ fechaInicio: '2027-01-31', numCuotas: 3, frecuencia: 'quincenal', regla: 'mismo_dia_mes' }), [
    '2027-02-16', '2027-02-28', '2027-03-16',
  ]);
});

test('mismo_dia_mes se ignora en diaria y semanal', () => {
  assert.deepEqual(generarFechas({ fechaInicio: '2027-01-31', numCuotas: 1, frecuencia: 'semanal', regla: 'mismo_dia_mes' }), ['2027-02-07']);
});

test('generarPlan y validaciones', () => {
  const p = generarPlan({ fechaInicio: '2026-11-15', numCuotas: 2, frecuencia: 'mensual', valorCuota: 150000 });
  assert.deepEqual(p, [{ numero: 1, fecha_vencimiento: '2026-12-15', valor: 150000 }, { numero: 2, fecha_vencimiento: '2027-01-14', valor: 150000 }]);
  assert.throws(() => generarFechas({ fechaInicio: '2026-11-15', numCuotas: 0, frecuencia: 'mensual' }));
});
