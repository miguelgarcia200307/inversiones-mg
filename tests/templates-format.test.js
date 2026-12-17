import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPlantilla, planWhatsApp, variablesMensaje, nombreCredito, waHtml, enlaceWhatsApp, variablesUsadas, opcionesDePlantilla, OPCIONES_VIS } from '../js/core/templates.js';
import {
  cop, pct, parsePesos, parseDecimal, fechaCorta, fechaLarga, relativa, hoyBogota, normalizarTelefono,
  telefonoBonito, telefonoEnVivo, primerNombre, iniciales, slugArchivo, esFechaISO, copCorto, diaSemana,
} from '../js/core/format.js';

const fechas = ['2026-12-15', '2027-01-14', '2027-02-13', '2027-03-15'];
const cuotas = fechas.map((f, i) => ({ id: i + 1, numero: i + 1, fecha_vencimiento: f, valor: 150000, pagado: i < 2 ? 150000 : 0, estado: i < 2 ? 'pagada' : 'pendiente', mora_cobrada: 0, mora_condonada: 0 }));
const credito = { id: 1, consecutivo_cliente: 1, codigo: 'MG-0007', monto: 400000, valor_cuota: 150000, num_cuotas: 4, fecha_inicio: '2026-11-15', mora_activa: true, mora_dias_gracia: 1, mora_tipo: 'fijo', mora_valor: 5000 };
const cliente = { nombre: 'ana maría pérez', telefono: '+573001234567' };

test('Formato de moneda COP sin decimales', () => {
  assert.equal(cop(1200000), '$1.200.000');
  assert.equal(cop(0), '$0');
  assert.equal(cop(-5000), '−$5.000');
  assert.equal(cop(999), '$999');
  assert.equal(copCorto(1250000), '$1,3 M');
  assert.equal(copCorto(450000), '$450 mil');
});

test('Porcentajes y números en es-CO', () => {
  assert.equal(pct(0.186237), '18,62 %');
  assert.equal(pct(1), '100 %');
  assert.equal(pct(0.125, 1), '12,5 %');
  assert.equal(pct(6.98804, 1), '698,8 %');
  assert.equal(parsePesos('$1.200.000'), 1200000);
  assert.equal(parsePesos(''), 0);
  assert.equal(parseDecimal('12,5'), 12.5);
  assert.equal(parseDecimal('12.5'), 12.5);
  assert.ok(Number.isNaN(parseDecimal('abc')));
});

test('Fechas en formato corto, largo y relativo', () => {
  assert.equal(fechaCorta('2026-11-15'), '15 nov 2026');
  assert.equal(fechaLarga('2026-11-15'), '15 de noviembre de 2026');
  assert.equal(relativa('2026-12-19', '2026-12-17'), 'en 2 días');
  assert.equal(relativa('2026-12-14', '2026-12-17'), 'hace 3 días');
  assert.equal(relativa('2026-12-17', '2026-12-17'), 'hoy');
  assert.equal(relativa('2026-12-18', '2026-12-17'), 'mañana');
  assert.equal(diaSemana('2026-12-20'), 'domingo');
  assert.ok(esFechaISO('2028-02-29'));
  assert.ok(!esFechaISO('2027-02-29'));
});

test('Hoy en Bogotá (UTC−5)', () => {
  assert.equal(hoyBogota(new Date('2026-12-18T04:59:00Z')), '2026-12-17');
  assert.equal(hoyBogota(new Date('2026-12-18T05:00:00Z')), '2026-12-18');
});

test('Teléfonos de Colombia', () => {
  assert.equal(normalizarTelefono('300 123 4567'), '+573001234567');
  assert.equal(normalizarTelefono('+57 300-123-4567'), '+573001234567');
  assert.equal(normalizarTelefono('573001234567'), '+573001234567');
  assert.equal(normalizarTelefono('601 234 5678'), '+576012345678');
  assert.equal(normalizarTelefono('12345'), null);
  assert.equal(normalizarTelefono('200 123 4567'), null);
  assert.equal(telefonoBonito('+573001234567'), '+57 300 123 4567');
  assert.equal(telefonoEnVivo('3001234'), '300 123 4');
});

test('Texto: nombres, iniciales y archivos', () => {
  assert.equal(primerNombre('ana maría pérez'), 'Ana');
  assert.equal(iniciales('Ana María Pérez'), 'AP');
  assert.equal(slugArchivo('Crédito 1 — José Núñez'), 'Credito-1-Jose-Nunez');
});

test('{{plan_pagos}}: pagadas tachadas y próxima marcada', () => {
  const plan = planWhatsApp(cuotas);
  assert.equal(plan, [
    '✅ ~1. 15 dic 2026 — $150.000~',
    '✅ ~2. 14 ene 2027 — $150.000~',
    '🔸 3. 13 feb 2027 — $150.000  ← próxima',
    '▫️ 4. 15 mar 2027 — $150.000',
  ].join('\n'));
  assert.ok(!planWhatsApp(cuotas, { mostrarEstado: false }).includes('~'));
});

test('Render: elimina líneas cuya variable queda vacía', () => {
  const t = 'Hola {{primer_nombre}}\n📅 Próxima: {{proxima_cuota_fecha}}\nFin {{negocio}}';
  assert.equal(renderPlantilla(t, { primer_nombre: 'Ana', proxima_cuota_fecha: '', negocio: 'MG' }), 'Hola Ana\nFin MG');
  assert.equal(renderPlantilla('{{desconocida}}', {}), '{{desconocida}}');
  assert.deepEqual(variablesUsadas('{{a}} {{ b }} {{a}}'), ['a', 'b']);
});

test('Variables de mensaje: nunca tasas ni ganancias; respeta visibilidad', () => {
  const v = variablesMensaje({ credito, cliente, cuotas, hoy: '2026-12-17', ajustes: { nombre_negocio: 'Inversiones MG' }, portalUrl: 'https://x/portal.html#t=abc' });
  assert.equal(v.primer_nombre, 'Ana');
  assert.equal(v.credito, 'Crédito 1');
  assert.equal(v.monto, ''); // oculto por defecto
  assert.equal(v.cuotas_pagadas, '2');
  assert.equal(v.saldo_pendiente, '$300.000');
  assert.equal(v.proxima_cuota_fecha, '13 de febrero de 2027');
  assert.equal(v.dias_para_vencer, '58');
  const visible = variablesMensaje({ credito, cliente, cuotas, hoy: '2026-12-17', visibilidad: { mostrar_monto: true, incluir_enlace: false }, portalUrl: 'u' });
  assert.equal(visible.monto, '$400.000');
  assert.equal(visible.enlace_portal, '');
  const todo = Object.keys(v).join(' ');
  assert.ok(!/tasa|ganancia|rentab|tir/i.test(todo));
});

test('Variables de mensaje en mora', () => {
  const cs = cuotas.map((c) => ({ ...c, pagado: 0, estado: 'pendiente' }));
  const v = variablesMensaje({ credito, cliente, cuotas: cs, hoy: '2026-12-18', cuota: cs[0] });
  assert.equal(v.dias_mora, '3');
  assert.equal(v.valor_mora, '$10.000');
  assert.equal(v.total_a_pagar_hoy, '$160.000');
});

test('Vista previa de WhatsApp: formato y escape seguro', () => {
  assert.equal(waHtml('*Hola* _tú_ ~no~'), '<strong>Hola</strong> <em>tú</em> <s>no</s>');
  assert.equal(waHtml('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
  assert.equal(waHtml('```a*b*```'), '<code>a*b*</code>');
  assert.equal(waHtml('✅ ~1. 15 dic — $150.000~'), '✅ <s>1. 15 dic — $150.000</s>');
  assert.equal(waHtml('a\nb'), 'a<br>b');
});

test('Enlace wa.me con emojis, saltos y formato bien codificados', () => {
  const url = enlaceWhatsApp('+573001234567', '✅ *Hola*\n_Ana_ ~x~');
  assert.equal(url, 'https://wa.me/573001234567?text=%E2%9C%85%20*Hola*%0A_Ana_%20~x~');
  assert.equal(decodeURIComponent(url.split('text=')[1]), '✅ *Hola*\n_Ana_ ~x~');
});

test('Bloques {{#var}} y {{^var}}: se quitan completos con su título', () => {
  const t = 'Hola\n{{#plan}}\n📊 *Plan:*\n{{plan}}\n{{/plan}}\n{{^pagado}}\nGracias\n{{/pagado}}\n{{#pagado}}🎉 Pagado{{/pagado}}\nFin';
  assert.equal(renderPlantilla(t, { plan: '1\n2', pagado: '' }), 'Hola\n📊 *Plan:*\n1\n2\nGracias\nFin');
  assert.equal(renderPlantilla(t, { plan: '', pagado: 'sí' }), 'Hola\n🎉 Pagado\nFin');
  // Bloque de una variable desconocida: se deja tal cual para que el usuario note el error
  assert.ok(renderPlantilla('{{#nada}}x{{/nada}}', {}).includes('{{#nada}}'));
  assert.deepEqual(variablesUsadas('{{#plan_pagos}}{{plan_pagos}}{{/plan_pagos}} {{^credito_pagado}}{{/credito_pagado}}').sort(), ['credito_pagado', 'plan_pagos']);
});

test('Opciones de visibilidad: cada interruptor cambia su variable', () => {
  const ctx = { credito, cliente, cuotas, ajustes: {}, hoy: '2026-12-17' };
  const todo = variablesMensaje({ ...ctx, visibilidad: { mostrar_monto: true } });
  assert.equal(todo.total_credito, '$600.000');
  assert.equal(todo.cuotas_pagadas, '2');
  assert.equal(todo.saldo_pendiente, '$300.000');
  assert.equal(todo.monto, '$400.000');
  assert.equal(todo.frecuencia, '');
  assert.ok(todo.plan_pagos.includes('✅'));
  assert.equal(todo.credito_pagado, '');
  const nada = variablesMensaje({ ...ctx, visibilidad: { mostrar_plan: false, mostrar_total: false, mostrar_progreso: false, mostrar_saldo: false, mostrar_proxima: false, incluir_enlace: false } });
  for (const k of ['plan_pagos', 'total_credito', 'cuotas_pagadas', 'cuotas_restantes', 'saldo_pendiente', 'proxima_cuota_fecha', 'proxima_cuota_valor', 'monto']) assert.equal(nada[k], '', k);
  const pagado = variablesMensaje({ ...ctx, cuotas: cuotas.map((c) => ({ ...c, pagado: 150000, estado: 'pagada' })) });
  assert.equal(pagado.credito_pagado, 'sí');
  assert.equal(variablesMensaje({ ...ctx, credito: { ...credito, frecuencia: 'quincenal' } }).frecuencia, 'quincenal');
});

test('La hoja de envío solo ofrece las opciones que cambian la plantilla', () => {
  const ops = opcionesDePlantilla('Hola {{primer_nombre}}\n⏳ {{saldo_pendiente}}\n{{#plan_pagos}}\n{{plan_pagos}}\n{{/plan_pagos}}').map((o) => o.clave);
  assert.deepEqual(ops, ['mostrar_plan', 'mostrar_estado', 'mostrar_saldo']);
  assert.deepEqual(opcionesDePlantilla('Hola {{primer_nombre}}'), []);
  // Datos del cliente: solo PDF, nunca en mensajes
  assert.ok(!OPCIONES_VIS.find((o) => o.clave === 'mostrar_cliente').vars.length);
});

test('Plan de WhatsApp: cuotas vencidas señaladas', () => {
  const plan = planWhatsApp(cuotas.map((c) => ({ ...c, pagado: 0, estado: 'pendiente' })), { hoy: '2027-01-20' });
  assert.ok(plan.startsWith('⚠️ 1. 15 dic 2026'));
  assert.ok(plan.includes('🔸 3. 13 feb 2027'));
});

test('Nombre del crédito: título propio o "Crédito N"', () => {
  assert.equal(nombreCredito(credito), 'Crédito 1');
  assert.equal(nombreCredito({ ...credito, titulo: '  ' }), 'Crédito 1');
  assert.equal(nombreCredito({ ...credito, consecutivo_cliente: 3, titulo: null }), 'Crédito 3');
  const conNombre = { ...credito, titulo: ' Financiación de zapatos y reloj ' };
  assert.equal(nombreCredito(conNombre), 'Financiación de zapatos y reloj');
  const v = variablesMensaje({ credito: conNombre, cliente, cuotas, hoy: '2027-01-20' });
  assert.equal(v.credito, 'Financiación de zapatos y reloj');
  assert.equal(renderPlantilla('Hola. Este es el plan de tu *{{credito}}* ({{codigo}}).', v),
    'Hola. Este es el plan de tu *Financiación de zapatos y reloj* (MG-0007).');
});
