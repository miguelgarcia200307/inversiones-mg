// Asistente "Nuevo crédito" (3 pasos en una hoja con indicador de progreso).
// También se usa para renovar: el paso 1 define el efectivo nuevo y si la mora se traslada.
// Y para corregir un crédito sin pagos (op.editar): mismos pasos, precargados; el plan se regenera.
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja, hojaInfo } from '../ui/sheet.js';
import {
  avatar, segmentado, chips, inputDinero, stepper, campo, filaInterruptor, listaKV, marcaExito, confeti, vacio, campoNombreCredito,
} from '../ui/components.js';
import { confirmar } from '../ui/dialog.js';
import { vibrar } from '../ui/haptics.js';
import { cop, pct, decimal, fechaCorta, fechaLarga, parseDecimal, coincide, plural, telefonoBonito } from '../core/format.js';
import { FRECUENCIAS, admiteMismoDia, generarPlan } from '../core/schedule.js';
import { cuotaDesdeTasa, tasaPlanaDesdeCuota, indicadores } from '../core/calc.js';
import { calcularRenovacion } from '../core/payments.js';
import { describirMora } from '../core/mora.js';
import { nombreCredito } from '../core/templates.js';
import * as store from '../services/store.js';
import { rpc, ejecutar } from '../services/api.js';
import { toast } from '../ui/toast.js';

const TEXTO_FREC = Object.fromEntries(FRECUENCIAS.map((f) => [f.id, f]));

/**
 * @param {{ clienteId?: number, renovar?: object, editar?: object }} op
 *   renovar = crédito activo que se renueva; editar = crédito activo sin pagos que se corrige
 */
export function abrirNuevoCredito(op = {}) {
  const aj = store.ajustes();
  const hoy = store.derivados().hoy;
  const orig = op.renovar ?? null;
  const ed = op.editar ?? null;
  // Una renovación corregida conserva su cliente y su saldo trasladado
  const edRenov = !!ed?.credito_origen_id;
  const base = orig ?? ed;
  const s = {
    cliente_id: base?.cliente_id ?? op.clienteId ?? null,
    modo: ed?.modo_calculo ?? 'cuota',
    monto: ed ? Number(ed.monto) : 0,
    valor_cuota: base ? Number(base.valor_cuota) : 0,
    tasa: ed?.tasa_mensual != null ? decimal(Number(ed.tasa_mensual), 4).replace(/\./g, '') : '',
    num_cuotas: base ? Number(base.num_cuotas) : 4,
    frecuencia: base?.frecuencia ?? 'mensual',
    fecha_inicio: ed?.fecha_inicio ?? hoy,
    regla: base?.regla_fechas ?? 'dias_exactos',
    mora_activa: base ? !!base.mora_activa : !!aj.mora_activa_def,
    mora_dias_gracia: base ? Number(base.mora_dias_gracia) : Number(aj.mora_dias_gracia_def),
    mora_tipo: base?.mora_tipo ?? aj.mora_tipo_def,
    mora_valor: base ? Number(base.mora_valor) : Number(aj.mora_valor_def),
    mora_tope: base ? Number(base.mora_tope || 0) : Number(aj.mora_tope_def || 0),
    notas: ed?.notas ?? '',
    // Nombre opcional; una renovación conserva el del crédito original
    titulo: (ed ?? orig)?.titulo ?? '',
    efectivo: 0,
    incluirMora: false,
  };
  // Al corregir se abre directo en Condiciones; el paso 1 (cliente) queda a un toque
  let paso = ed || (op.clienteId && !orig) ? 2 : 1;
  let creado = false;
  let tocado = false;

  const renov = () => calcularRenovacion({ credito: orig, cuotas: store.cuotasDe(orig.id), fecha: hoy, incluirMora: s.incluirMora, efectivo: s.efectivo });
  const montoActual = () => (orig ? renov().montoNuevo : s.monto);
  const cuotaActual = () => {
    if (s.modo === 'cuota') return s.valor_cuota;
    const r = cuotaDesdeTasa({ monto: montoActual(), tasaMensualPct: parseDecimal(s.tasa), numCuotas: s.num_cuotas, frecuencia: s.frecuencia, redondeo: aj.redondeo_cuota });
    return r?.cuota ?? 0;
  };
  const regla = () => (admiteMismoDia(s.frecuencia) ? s.regla : 'dias_exactos');
  /** Nombre que tendrá el crédito si no se le pone uno ("Crédito N"). */
  const nombrePorDefecto = () => {
    if (ed && (edRenov || s.cliente_id === ed.cliente_id)) return `Crédito ${ed.consecutivo_cliente}`;
    const n = store.datos().creditos.filter((c) => c.cliente_id === s.cliente_id && c.id !== ed?.id)
      .reduce((m, c) => Math.max(m, Number(c.consecutivo_cliente) || 0), 0);
    return `Crédito ${n + 1}`;
  };
  const ind = () => indicadores({
    monto: montoActual(), valorCuota: cuotaActual(), numCuotas: s.num_cuotas, frecuencia: s.frecuencia,
    fechaInicio: s.fecha_inicio, regla: regla(), tasaReferenciaEA: aj.tasa_referencia_ea,
  });
  /** Errores que impiden avanzar desde el paso 2. */
  function errores() {
    const e = [];
    const M = montoActual(), C = cuotaActual();
    if (!(M > 0)) e.push(orig ? 'El crédito nuevo debe tener un monto mayor que cero.' : 'Escribe el valor prestado.');
    if (s.modo === 'tasa' && !(parseDecimal(s.tasa) >= 0)) e.push('Escribe la tasa mensual.');
    else if (!(C > 0)) e.push('Escribe el valor de la cuota.');
    if (M > 0 && C > 0 && C * s.num_cuotas < M) e.push(`Con esa cuota recibes ${cop(C * s.num_cuotas)}, menos de lo que prestas. Sube la cuota o el número de cuotas.`);
    if (!s.fecha_inicio) e.push('Elige la fecha de inicio.');
    if (s.mora_activa && !(s.mora_valor > 0)) e.push('Escribe el valor de la mora o desactívala.');
    return e;
  }

  // ------------------------------------------------------------------
  // Estructura de la hoja
  // ------------------------------------------------------------------
  const barras = h('div.steps', { 'aria-hidden': 'true' }, h('span'), h('span'), h('span'));
  const etiquetaPaso = h('div.step-label', { 'aria-live': 'polite' });
  const contenido = h('div');
  const pie = h('div');
  const TITULOS = orig ? ['Renovación', 'Condiciones', 'Revisión'] : ['Cliente', 'Condiciones', 'Revisión'];

  const hoja = abrirHoja({
    titulo: orig ? `Renovar ${nombreCredito(orig)}` : ed ? `Corregir ${nombreCredito(ed)}` : 'Nuevo crédito', detente: 'completa',
    izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
    antesDeCerrar: async () => {
      if (creado || !tocado) return true;
      return confirmar({ titulo: orig ? '¿Descartar la renovación?' : ed ? '¿Descartar los cambios?' : '¿Descartar el crédito?', mensaje: 'Perderás lo que escribiste.', confirmar: 'Descartar', destructivo: true });
    },
    contenido: [contenido],
    pie,
  });
  hoja.el.insertBefore(h('div', barras, etiquetaPaso), hoja.body);

  function ir(n) {
    paso = n;
    [...barras.children].forEach((b, i) => b.classList.toggle('done', i < paso));
    etiquetaPaso.textContent = `Paso ${paso} de 3 · ${TITULOS[paso - 1]}`;
    if (ed) {
      // Corregir: en Condiciones se cancela; en Cliente y Revisión se vuelve a Condiciones
      hoja.setIzquierda(paso === 2 ? { texto: 'Cancelar', fn: () => hoja.cerrar() } : { texto: 'Atrás', fn: () => { vibrar('seleccion'); ir(2); } });
    } else {
      hoja.setIzquierda(paso === 1 || (paso === 2 && op.clienteId && !orig)
        ? { texto: 'Cancelar', fn: () => hoja.cerrar() }
        : { texto: 'Atrás', fn: () => { vibrar('seleccion'); ir(paso - 1); } });
    }
    vaciar(contenido); vaciar(pie);
    hoja.body.scrollTop = 0;
    if (paso === 1) (orig ? pasoRenovacion : pasoCliente)();
    else if (paso === 2) pasoCondiciones();
    else pasoRevision();
  }

  // ------------------------------------------------------------------
  // Paso 1 — Cliente
  // ------------------------------------------------------------------
  function pasoCliente() {
    const buscar = h('input', { type: 'search', placeholder: 'Buscar cliente', 'aria-label': 'Buscar cliente', enterkeyhint: 'search', autocomplete: 'off' });
    const lista = h('div');
    const pintar = () => {
      vaciar(lista);
      const todos = store.datos().clientes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      const filas = todos.filter((c) => coincide(`${c.nombre} ${c.documento} ${c.telefono}`, buscar.value));
      if (!todos.length) { lista.append(vacio({ ilus: 'clientes', titulo: 'Aún no tienes clientes', texto: 'Crea el cliente para continuar.' })); return; }
      if (!filas.length) { lista.append(vacio({ ilus: 'busqueda', titulo: 'Sin resultados', texto: 'Puedes crearlo con el botón de arriba.' })); return; }
      lista.append(h('div.list', filas.map((c) => {
        const r = store.resumenCliente(c.id);
        const sel = s.cliente_id === c.id;
        return h('button.list-item.has-avatar', { type: 'button', 'aria-pressed': String(sel), onclick: () => elegir(c.id) },
          avatar(c.nombre, c.id),
          h('div.grow', h('div.title', c.nombre), h('div.sub', r.exposicion.activos ? `${plural(r.exposicion.activos, 'crédito activo', 'créditos activos')} · debe ${cop(r.exposicion.saldoPorCobrar)}` : telefonoBonito(c.telefono))),
          sel ? h('span.c-brand', icon('check')) : icon('chevron', 'chev'));
      })));
    };
    const elegir = (id) => { s.cliente_id = id; tocado = true; vibrar('seleccion'); ir(2); };
    buscar.addEventListener('input', debounce(pintar, 100));
    const nuevo = h('button.btn.secondary.block', { type: 'button' }, icon('usuarioMas'), 'Crear cliente nuevo');
    nuevo.addEventListener('click', async () => {
      const { abrirFormCliente } = await import('./cliente-form.js');
      abrirFormCliente({ alGuardar: (c) => { if (c) { pintar(); elegir(c.id); } } });
    });
    contenido.append(h('div.stack', nuevo, h('div.search', icon('buscar'), buscar), lista));
    pintar();
    const sig = h('button.btn.block', { type: 'button', disabled: !s.cliente_id }, 'Continuar');
    sig.addEventListener('click', () => ir(2));
    pie.append(sig);
  }

  // ------------------------------------------------------------------
  // Paso 1 (renovación) — saldo trasladado y efectivo nuevo
  // ------------------------------------------------------------------
  function pasoRenovacion() {
    const cl = store.cliente(orig.cliente_id);
    const resumen = h('div');
    const pintar = () => {
      const r = renov();
      vaciar(resumen);
      resumen.append(listaKV([
        ['Saldo de cuotas pendientes', cop(r.saldoCuotas)],
        r.moraPendiente > 0 ? [s.incluirMora ? 'Mora trasladada' : 'Mora condonada', cop(r.moraPendiente), s.incluirMora ? '' : 'ink-3'] : null,
        ['Efectivo nuevo (sale de tu caja)', cop(r.efectivo)],
      ], { total: ['Monto del crédito nuevo', cop(r.montoNuevo)] }));
    };
    const ef = inputDinero({ valor: s.efectivo, etiqueta: 'Efectivo nuevo', onInput: (v) => { s.efectivo = v; tocado = true; pintar(); } });
    const r0 = renov();
    contenido.append(h('div.stack',
      h('div.row', avatar(cl?.nombre ?? '?', cl?.id), h('div', h('div.t-headline', cl?.nombre ?? ''), h('div.t-footnote.ink-2', `${nombreCredito(orig)} · ${orig.codigo} · ${plural(r0.cuotasSaldadas, 'cuota pendiente', 'cuotas pendientes')}`))),
      h('div.callout', icon('renovar'), h('div', 'Las cuotas pendientes se saldan con un pago interno de renovación y el saldo pasa al crédito nuevo. Solo el efectivo nuevo sale de tu caja.')),
      campo('Efectivo nuevo que entregas', ef, { ayuda: 'Puede ser $0 si solo refinancias el saldo.' }),
      r0.moraPendiente > 0 ? h('div.list', filaInterruptor('Trasladar la mora pendiente', `Mora de ${cop(r0.moraPendiente)}. Si no la trasladas, queda condonada.`, s.incluirMora, (v) => { s.incluirMora = v; tocado = true; pintar(); })) : null,
      resumen));
    pintar();
    const sig = h('button.btn.block', { type: 'button' }, 'Continuar');
    sig.addEventListener('click', () => ir(2));
    pie.append(sig);
  }

  // ------------------------------------------------------------------
  // Paso 2 — Condiciones con panel de rentabilidad en vivo
  // ------------------------------------------------------------------
  function pasoCondiciones() {
    const cl = store.cliente(s.cliente_id);
    const panel = h('div');
    const fechasPrev = h('div.field-hint');
    const avisoError = h('div.callout.danger', { role: 'alert', hidden: true });
    const sig = h('button.btn.block', { type: 'button' }, 'Revisar');
    const cambio = () => { tocado = true; refrescar(); };

    // Monto
    const montoInp = inputDinero({ valor: s.monto, grande: true, etiqueta: 'Valor prestado', onInput: (v) => { s.monto = v; cambio(); } });
    const montoCampo = orig || edRenov
      ? h('div.field', h('span.field-label', orig ? 'Valor del crédito nuevo' : 'Valor del crédito (saldo renovado)'), h('div.input.money', { style: { display: 'flex', alignItems: 'center' } }, cop(montoActual())))
      : campo('Valor prestado', montoInp);

    // Cuota o tasa
    const cuotaInp = inputDinero({ valor: s.valor_cuota, etiqueta: 'Valor de la cuota', onInput: (v) => { s.valor_cuota = v; cambio(); } });
    const tasaInp = h('input.input.num', { type: 'text', inputmode: 'decimal', placeholder: '12,5', autocomplete: 'off', enterkeyhint: 'next', 'aria-label': 'Tasa mensual en porcentaje', value: s.tasa });
    tasaInp.addEventListener('input', () => { s.tasa = tasaInp.value.replace(/[^\d.,]/g, ''); if (tasaInp.value !== s.tasa) tasaInp.value = s.tasa; cambio(); });
    const cuotaCalc = h('div.field-hint');
    const zonaModo = h('div');
    const pintarModo = () => {
      vaciar(zonaModo);
      if (s.modo === 'cuota') zonaModo.append(campo('Valor de cada cuota', cuotaInp));
      else zonaModo.append(h('div.field', h('label', { for: 'tasa-mensual' }, 'Tasa mensual (interés plano)'),
        h('div.input-group', Object.assign(tasaInp, { id: 'tasa-mensual' }), h('span.suffix', '%')), cuotaCalc));
    };
    const modo = segmentado([{ id: 'cuota', texto: 'Defino la cuota' }, { id: 'tasa', texto: 'Defino la tasa' }], s.modo, (m) => {
      // Al cambiar de modo se conserva la cuota calculada para no perder el trabajo
      if (m === 'cuota' && s.modo === 'tasa') { s.valor_cuota = cuotaActual(); cuotaInp.setValor(s.valor_cuota); }
      if (m === 'tasa' && s.modo === 'cuota' && !s.tasa) {
        const t = tasaPlanaDesdeCuota({ monto: montoActual(), valorCuota: s.valor_cuota, numCuotas: s.num_cuotas, frecuencia: s.frecuencia });
        if (Number.isFinite(t) && t > 0) { s.tasa = decimal(t * 100, 2).replace(/\./g, ''); tasaInp.value = s.tasa; }
      }
      s.modo = m; pintarModo(); cambio();
    }, { etiqueta: 'Modo de cálculo' });

    // Cuotas y frecuencia
    const numInp = stepper({ valor: s.num_cuotas, min: 1, max: 1000, etiqueta: 'Número de cuotas', onChange: (n) => { s.num_cuotas = n; cambio(); } });
    const frec = chips(FRECUENCIAS.map((f) => ({ id: f.id, texto: f.nombre })), s.frecuencia, (f) => { s.frecuencia = f; pintarRegla(); cambio(); }, { etiqueta: 'Frecuencia' });

    // Fechas
    const fechaInp = h('input.input', { type: 'date', value: s.fecha_inicio, 'aria-label': 'Fecha de inicio' });
    fechaInp.addEventListener('change', () => { s.fecha_inicio = fechaInp.value || hoy; fechaInp.value = s.fecha_inicio; cambio(); });
    const zonaRegla = h('div');
    const pintarRegla = () => {
      vaciar(zonaRegla);
      if (!admiteMismoDia(s.frecuencia)) return;
      zonaRegla.append(h('div.list', filaInterruptor('Mismo día de cada mes',
        s.frecuencia === 'quincenal' ? 'Dos fechas fijas al mes, separadas 15 días' : 'Si el día no existe, se usa el último del mes',
        s.regla === 'mismo_dia_mes', (v) => { s.regla = v ? 'mismo_dia_mes' : 'dias_exactos'; cambio(); })));
    };

    // Mora
    const zonaMora = h('div');
    const pintarMora = () => {
      vaciar(zonaMora);
      zonaMora.append(h('div.list', filaInterruptor('Cobrar mora', 'Recargo por cada día de atraso', s.mora_activa, (v) => { s.mora_activa = v; pintarMora(); cambio(); })));
      if (!s.mora_activa) return;
      const valorMora = s.mora_tipo === 'fijo'
        ? inputDinero({ valor: s.mora_valor, etiqueta: 'Valor por día', onInput: (v) => { s.mora_valor = v; cambio(); } })
        : Object.assign(h('input.input.num', { type: 'text', inputmode: 'decimal', placeholder: '1', autocomplete: 'off', 'aria-label': 'Porcentaje diario' }), { value: s.mora_valor ? decimal(s.mora_valor, 4).replace(/\./g, '') : '' });
      if (s.mora_tipo === 'porcentaje') valorMora.addEventListener('input', () => { const n = parseDecimal(valorMora.value); s.mora_valor = Number.isFinite(n) ? Math.min(n, 100) : 0; cambio(); });
      const tope = inputDinero({ valor: s.mora_tope, placeholder: 'Sin tope', etiqueta: 'Tope por cuota', onInput: (v) => { s.mora_tope = v; cambio(); } });
      zonaMora.append(h('div.stack.mt-12',
        h('div.grid-2',
          h('div.field', h('span.field-label', 'Días de gracia'), stepper({ valor: s.mora_dias_gracia, min: 0, max: 365, etiqueta: 'Días de gracia', onChange: (n) => { s.mora_dias_gracia = n; cambio(); } })),
          h('div.field', h('span.field-label', 'Tipo'), segmentado([{ id: 'fijo', texto: '$ / día' }, { id: 'porcentaje', texto: '% / día' }], s.mora_tipo, (t) => {
            s.mora_tipo = t; s.mora_valor = t === 'fijo' ? Number(aj.mora_tipo_def === 'fijo' ? aj.mora_valor_def : 5000) : 1; pintarMora(); cambio();
          }, { etiqueta: 'Tipo de mora' }))),
        s.mora_tipo === 'fijo' ? campo('Pesos por día de atraso', valorMora) : h('div.field', h('span.field-label', '% diario sobre el saldo de la cuota'), h('div.input-group', valorMora, h('span.suffix', '%'))),
        campo('Tope por cuota (opcional)', tope, { ayuda: 'Máximo de mora acumulada por cuota. Déjalo vacío para no limitarla.' })));
    };

    const filaCliente = !cl ? null
      : ed && !edRenov
        ? h('div.list', h('button.list-item.has-avatar', { type: 'button', onclick: () => { vibrar('seleccion'); ir(1); } },
          avatar(cl.nombre, cl.id, 'sm'), h('div.grow', h('div.sub', 'Cliente'), h('div.title', cl.nombre)), h('span.t-subhead.c-brand', 'Cambiar')))
        : h('div.row', avatar(cl.nombre, cl.id, 'sm'), h('span.t-subhead.ink-2', `Para ${cl.nombre}`));
    contenido.append(h('div.stack',
      ed ? h('div.callout', icon('info'), h('div', 'Corrige lo que necesites. Al guardar, el plan de cuotas se vuelve a generar con estas condiciones.')) : null,
      filaCliente,
      campoNombreCredito(s.titulo, (v) => { s.titulo = v; tocado = true; }, { porDefecto: nombrePorDefecto() }),
      modo, montoCampo, zonaModo,
      h('div.field', h('span.field-label', 'Número de cuotas'), numInp),
      h('div.field', h('span.field-label', 'Frecuencia'), frec),
      h('div.field', h('label', { for: 'fecha-inicio' }, 'Fecha de inicio'), Object.assign(fechaInp, { id: 'fecha-inicio' }), fechasPrev),
      zonaRegla,
      h('div.list-header', { style: { marginTop: '6px' } }, 'Mora'), zonaMora,
      h('div.list-header', { style: { marginTop: '6px' } }, 'Rentabilidad en vivo'), panel,
      avisoError));
    pintarModo(); pintarRegla(); pintarMora();

    function refrescar() {
      const C = cuotaActual();
      if (s.modo === 'tasa') {
        const r = cuotaDesdeTasa({ monto: montoActual(), tasaMensualPct: parseDecimal(s.tasa), numCuotas: s.num_cuotas, frecuencia: s.frecuencia, redondeo: aj.redondeo_cuota });
        cuotaCalc.textContent = r ? `Cuota de ${cop(r.cuota)} (redondeada hacia arriba a ${cop(aj.redondeo_cuota)}). Tasa real: ${pct(r.tasaRealMensual)} mensual.` : 'Escribe el monto y la tasa para calcular la cuota.';
      }
      const fechas = s.num_cuotas > 0 && s.fecha_inicio ? generarPlan({ fechaInicio: s.fecha_inicio, numCuotas: s.num_cuotas, frecuencia: s.frecuencia, regla: regla(), valorCuota: C || 1 }) : [];
      fechasPrev.textContent = fechas.length
        ? `Cuotas: ${fechas.slice(0, 3).map((f) => fechaCorta(f.fecha_vencimiento)).join(', ')}${fechas.length > 4 ? ', …' : ''}${fechas.length > 3 ? `, ${fechaCorta(fechas[fechas.length - 1].fecha_vencimiento)}` : ''}`
        : '';
      pintarPanel(panel, ind(), C);
      const errs = errores();
      sig.disabled = errs.length > 0;
      // Solo mostrar errores que no sean "falta llenar"
      const visibles = errs.filter((e) => !/^Escribe|^Elige/.test(e));
      avisoError.hidden = !visibles.length;
      vaciar(avisoError);
      if (visibles.length) avisoError.append(icon('alerta'), h('div', visibles[0]));
    }
    refrescar();
    sig.addEventListener('click', () => {
      const errs = errores();
      if (errs.length) { vibrar('error'); avisoError.hidden = false; vaciar(avisoError); avisoError.append(icon('alerta'), h('div', errs[0])); return; }
      ir(3);
    });
    pie.append(sig);
    if (!orig && !s.monto) setTimeout(() => montoInp.focus(), 420);
  }

  /** Panel de rentabilidad (lo ve solo el inversionista). */
  function pintarPanel(panel, x, C) {
    vaciar(panel);
    if (!x) {
      panel.append(h('div.card.flat', h('p.t-subhead.ink-2', 'Completa el valor prestado y la cuota (o la tasa) para ver la ganancia, la tasa efectiva y el punto de equilibrio.')));
      return;
    }
    const disp = store.derivados().resumen.disponible;
    // Al corregir, el desembolso anterior ya salió de la caja: solo cuenta la diferencia
    const salida = orig ? s.efectivo : ed ? x.monto - Number(ed.monto) : x.monto;
    const info = (t, ...p) => h('button.info-btn', { type: 'button', 'aria-label': `Qué es ${t}`, onclick: () => hojaInfo(t, ...p) }, icon('info'));
    panel.append(h('div.card', { style: { padding: '16px' } },
      h('div.grid-2',
        h('div', h('div.t-footnote.ink-2', 'Ganancia total'), h('div.t-title2.c-brand.num', cop(x.ganancia)), h('div.t-caption.ink-2', `${pct(x.rentabilidad, 1)} de lo prestado`)),
        h('div', h('div.t-footnote.ink-2', 'Total a recibir'), h('div.t-title2.num', cop(x.total)), h('div.t-caption.ink-2', `${s.num_cuotas} × ${cop(C)}`))),
      h('div.divider'),
      h('div.grid-2', { style: { rowGap: '14px' } },
        h('div', h('div.row', { style: { gap: '4px' } }, h('span.t-footnote.ink-2', 'Tasa plana'), info('Tasa plana', 'Es la ganancia total dividida en partes iguales entre los meses del crédito. Es fácil de calcular, pero no considera que te van devolviendo el capital poco a poco.')), h('div.t-headline.num', `${pct(x.tasaPlanaMensual)} mensual`)),
        h('div', h('div.row', { style: { gap: '4px' } }, h('span.t-footnote.ink-2', 'Tasa efectiva'), info('Tasa efectiva (TIR)', 'Es lo que de verdad rinde tu dinero, considerando que cada cuota te devuelve una parte del capital. Es la tasa que sirve para comparar con un CDT u otra inversión.')), h('div.t-headline.c-brand.num', `${pct(x.tirMensual)} mensual`), h('div.t-caption.ink-2', `${pct(x.ea, 1)} EA`)),
        h('div', h('div.t-footnote.ink-2', 'Ganancia por cuota'), h('div.t-headline.num', cop(Math.round(x.gananciaPorCuota)))),
        h('div', h('div.row', { style: { gap: '4px' } }, h('span.t-footnote.ink-2', 'Punto de equilibrio'), info('Punto de equilibrio', 'Es la cuota con la que ya recuperaste todo el dinero que prestaste. Lo que cobres después es ganancia pura.')),
          h('div.t-headline.num', x.equilibrio ? `Cuota ${x.equilibrio.numero}` : '—'), x.equilibrio?.fecha ? h('div.t-caption.ink-2', fechaCorta(x.equilibrio.fecha)) : null)),
      h('div.divider'),
      h('div.t-footnote.ink-2', x.fechaFinal ? `Termina el ${fechaLarga(x.fechaFinal)} (${decimal(x.meses, 1)} meses equivalentes).` : ''),
      x.comparacion ? h('div.t-footnote.ink-2.mt-8', `Con un CDT al ${decimal(x.comparacion.refEA * 100, 2)} % EA ganarías aprox. ${cop(x.comparacion.gananciaRef)} en el mismo plazo. Este crédito rinde ${decimal(x.comparacion.veces, 1)} veces más.`) : null,
    ));
    if (salida > disp) panel.append(h('div.callout.warning.mt-12', icon('alerta'), h('div', `Este crédito supera tu disponible en ${cop(salida - disp)}. Puedes continuar si quieres.`)));
  }

  // ------------------------------------------------------------------
  // Paso 3 — Revisión
  // ------------------------------------------------------------------
  function pasoRevision() {
    const cl = store.cliente(s.cliente_id);
    const x = ind();
    const C = cuotaActual();
    const plan = generarPlan({ fechaInicio: s.fecha_inicio, numCuotas: s.num_cuotas, frecuencia: s.frecuencia, regla: regla(), valorCuota: C });
    const notas = h('textarea.textarea', { rows: 2, maxlength: 2000, placeholder: 'Opcional (solo tú las ves)' });
    notas.value = s.notas;
    notas.addEventListener('input', () => { s.notas = notas.value; });
    const moraTxt = describirMora({ mora_activa: s.mora_activa, mora_tipo: s.mora_tipo, mora_valor: s.mora_valor, mora_dias_gracia: s.mora_dias_gracia, mora_tope: s.mora_tope || null }, cop);
    const r = orig ? renov() : null;

    contenido.append(h('div.stack',
      h('div.row', avatar(cl?.nombre ?? '?', cl?.id), h('div', h('div.t-headline', cl?.nombre ?? ''), h('div.t-footnote.ink-2', orig ? `Renovación de ${nombreCredito(orig)} · ${orig.codigo}` : ed ? `Corrección de ${nombreCredito(ed)} · ${ed.codigo}` : 'Crédito nuevo'))),
      listaKV([
        ['Nombre', s.titulo.trim() || nombrePorDefecto()],
        ['Valor prestado', cop(x.monto)],
        orig ? ['Saldo trasladado', cop(r.saldoTrasladado)] : null,
        orig ? ['Efectivo nuevo', cop(r.efectivo)] : null,
        ['Cuota', `${cop(C)} · ${TEXTO_FREC[s.frecuencia].nombre.toLowerCase()}`],
        ['Número de cuotas', String(s.num_cuotas)],
        ['Inicio', fechaCorta(s.fecha_inicio)],
        ['Última cuota', fechaCorta(x.fechaFinal)],
        ['Fechas', regla() === 'mismo_dia_mes' ? 'Mismo día de cada mes' : 'Días exactos'],
        ['Mora', moraTxt],
      ].map((p) => (p && p[0] === 'Mora' ? [p[0], h('span', { style: { fontWeight: 500, fontSize: '14px' } }, p[1])] : p))),
      h('div.list-header', 'Resumen financiero (solo tú lo ves)'),
      listaKV([
        ['Ganancia total', cop(x.ganancia), 'c-brand'],
        ['Rentabilidad total', pct(x.rentabilidad, 1)],
        ['Tasa plana', `${pct(x.tasaPlanaMensual)} mensual`],
        ['Tasa efectiva', `${pct(x.tirMensual)} mensual · ${pct(x.ea, 1)} EA`],
        ['Punto de equilibrio', x.equilibrio ? `Cuota ${x.equilibrio.numero} · ${fechaCorta(x.equilibrio.fecha)}` : '—'],
      ], { total: ['Total a recibir', cop(x.total)] }),
      h('div.list-header', 'Plan de pagos'),
      h('div.list', plan.map((p) => h('div.cuota', h('span.n', String(p.numero)), h('div.grow', h('div.fecha', fechaCorta(p.fecha_vencimiento))), h('div.valor', cop(p.valor))))),
      campo('Notas', notas),
    ));
    const crear = h('button.btn.block', { type: 'button' }, icon('check'), orig ? 'Renovar crédito' : ed ? 'Guardar cambios' : 'Crear crédito');
    crear.addEventListener('click', () => guardar(crear, x, C));
    pie.append(crear);
  }

  async function guardar(boton, x, C) {
    const p = {
      cliente_id: s.cliente_id, monto: x.monto, modo_calculo: s.modo,
      tasa_mensual: s.modo === 'tasa' ? Number(parseDecimal(s.tasa).toFixed(4)) : null,
      valor_cuota: C, num_cuotas: s.num_cuotas, frecuencia: s.frecuencia, regla_fechas: regla(), fecha_inicio: s.fecha_inicio,
      mora_activa: s.mora_activa, mora_dias_gracia: s.mora_dias_gracia, mora_tipo: s.mora_tipo,
      mora_valor: s.mora_activa ? Number(Number(s.mora_valor).toFixed(4)) : 0, mora_tope: s.mora_activa && s.mora_tope > 0 ? s.mora_tope : null,
      notas: s.notas.trim() || null,
      titulo: s.titulo.trim() || null,
    };
    try {
      const res = await ejecutar(boton, () => (orig
        ? rpc('renovar_credito', { p_credito_id: orig.id, p_efectivo: s.efectivo, p_incluir_mora: s.incluirMora, p })
        : ed ? rpc('editar_credito', { p_credito_id: ed.id, p })
          : rpc('crear_credito', { p })));
      creado = true;
      vibrar('exito');
      await store.recargar().catch(() => {});
      if (ed) { corregido(); return; }
      exito(res);
    } catch { /* error mostrado con "Reintentar" */ }
  }

  function corregido() {
    hoja.cerrar(true);
    toast('Crédito corregido', {
      detalle: 'El plan de cuotas se actualizó.',
      accion: { texto: 'Enviar plan', fn: async () => {
        const cr = store.credito(ed.id);
        if (!cr) return;
        const { abrirEnviarPlan } = await import('../services/mensajes.js');
        abrirEnviarPlan(cr, { clave: 'bienvenida_credito' });
      } },
    });
  }

  function exito(res) {
    const cr = store.credito(res.id);
    const cl = store.cliente(s.cliente_id);
    barras.remove(); etiquetaPaso.remove();
    hoja.setTitulo(orig ? 'Crédito renovado' : 'Crédito creado');
    hoja.setIzquierda({ texto: 'Listo', fn: () => hoja.cerrar(true) });
    vaciar(contenido); vaciar(pie);
    contenido.append(marcaExito(orig ? '¡Crédito renovado!' : '¡Crédito creado!', `${cr ? nombreCredito(cr) : `Crédito ${res.consecutivo_cliente}`} · ${res.codigo} · ${cl?.nombre ?? ''}`));
    confeti();
    const enviar = h('button.btn.whatsapp.block', { type: 'button' }, icon('enviar'), 'Enviar plan de pagos');
    const ver = h('button.btn.plain.block.mt-8', { type: 'button' }, 'Ver el crédito');
    const irCredito = () => { if (location.hash !== `#/credito/${res.id}`) location.hash = `#/credito/${res.id}`; };
    const abrirPlan = async () => {
      hoja.cerrar(true);
      irCredito();
      const { abrirEnviarPlan } = await import('../services/mensajes.js');
      setTimeout(() => cr && abrirEnviarPlan(store.credito(res.id) ?? cr, { clave: 'bienvenida_credito' }), 450);
    };
    enviar.addEventListener('click', abrirPlan);
    ver.addEventListener('click', () => { hoja.cerrar(true); irCredito(); });
    pie.append(h('div', enviar, ver));
    // Luego de la animación, pasa sola a "Enviar plan de pagos"
    setTimeout(() => { if (!hoja.cerrado) abrirPlan(); }, 1800);
  }

  ir(paso);
  return hoja;
}
