// Capital: aportes y retiros, métricas del portafolio, rendimiento global y gráficas SVG.
import { h, vaciar } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja, hojaInfo } from '../ui/sheet.js';
import { contador, segmentado, inputDinero, campo, barra, filaInterruptor, pullToRefresh, skeletonInicio, botonNav, monto } from '../ui/components.js';
import { dona, columnasMes, linea, horizontales } from '../ui/chart.js';
import { confirmar } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { cop, pct, decimal, nombreMes, fechaCorta, plural, agrupar } from '../core/format.js';
import { recaudoMensual, seriePatrimonio, proyeccionEntradas, tirPortafolio, rentabilidadGlobal, rangoMes, gananciaEnRango } from '../core/calc.js';
import * as store from '../services/store.js';
import { insertar, actualizar, eliminar, ejecutar, traducir } from '../services/api.js';
import { crearVista, seccion } from './_vista.js';

/**
 * Hoja para registrar (o editar) un aporte o retiro de capital.
 * @param {'aporte'|'retiro'} tipo
 * @param {object} [mov] movimiento existente para editar
 */
export function abrirMovimiento(tipo = 'aporte', mov = null) {
  const hoy = store.derivados().hoy;
  let t = mov?.tipo ?? tipo;
  const valor = inputDinero({ valor: mov ? Math.abs(Number(mov.valor)) : 0, grande: true, etiqueta: 'Valor', onInput: () => revisar() });
  const fecha = h('input.input', { type: 'date', value: mov?.fecha ?? hoy, max: hoy, 'aria-label': 'Fecha' });
  const desc = h('input.input', { type: 'text', maxlength: 300, placeholder: t === 'aporte' ? 'Ej.: Ahorros de diciembre' : 'Ej.: Gastos personales', autocomplete: 'off', enterkeyhint: 'done' });
  desc.value = mov?.descripcion ?? '';
  const aviso = h('div.callout.warning', { hidden: true });
  const fValor = campo(t === 'aporte' ? '¿Cuánto vas a invertir?' : '¿Cuánto vas a retirar?', valor);
  function revisar() {
    const r = store.derivados().resumen;
    const disponible = r.disponible + (mov && mov.tipo === 'retiro' ? Math.abs(Number(mov.valor)) : 0);
    const v = valor.getValor();
    const excede = t === 'retiro' && v > disponible;
    aviso.hidden = !excede;
    vaciar(aviso);
    if (excede) aviso.append(icon('alerta'), h('div', `El retiro supera tu disponible (${cop(disponible)}). Puedes registrarlo igual si el dinero salió de tu caja.`));
    fValor.querySelector('label').textContent = t === 'aporte' ? '¿Cuánto vas a invertir?' : '¿Cuánto vas a retirar?';
    desc.placeholder = t === 'aporte' ? 'Ej.: Ahorros de diciembre' : 'Ej.: Gastos personales';
  }
  const guardar = h('button.btn.block', { type: 'button' }, icon('check'), mov ? 'Guardar cambios' : 'Registrar');
  guardar.addEventListener('click', async () => {
    const v = valor.getValor();
    if (!(v > 0)) { fValor.setError('Escribe un valor mayor que cero.'); return; }
    if (!fecha.value || fecha.value > hoy) { toast('La fecha no puede ser futura', { tipo: 'aviso' }); return; }
    const fila = { tipo: t, valor: t === 'retiro' ? -v : v, fecha: fecha.value, descripcion: desc.value.trim() || null };
    try {
      const res = await ejecutar(guardar, async () => (mov ? (await actualizar('movimientos_capital', { id: mov.id }, fila))[0] : insertar('movimientos_capital', fila)),
        { exito: mov ? 'Movimiento actualizado' : t === 'aporte' ? 'Aporte registrado' : 'Retiro registrado' });
      if (res) store.parchear('movimientos', res);
      hoja.cerrar(true);
    } catch { /* mostrado */ }
  });
  const borrar = mov ? h('button.btn.tinted-danger.block.mt-8', { type: 'button' }, icon('basura'), 'Eliminar movimiento') : null;
  borrar?.addEventListener('click', async () => {
    const ok = await confirmar({ titulo: '¿Eliminar este movimiento?', mensaje: `${mov.tipo === 'aporte' ? 'Aporte' : 'Retiro'} de ${cop(Math.abs(mov.valor))} del ${fechaCorta(mov.fecha)}.`, confirmar: 'Eliminar', destructivo: true });
    if (!ok) return;
    try {
      await ejecutar(borrar, () => eliminar('movimientos_capital', { id: mov.id }), { exito: 'Movimiento eliminado' });
      store.quitar('movimientos', mov.id);
      hoja.cerrar(true);
    } catch { /* mostrado */ }
  });
  const hoja = abrirHoja({
    titulo: mov ? 'Editar movimiento' : 'Movimiento de capital', detente: 'completa',
    izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
    contenido: h('div.stack',
      mov ? null : segmentado([{ id: 'aporte', texto: 'Aporte' }, { id: 'retiro', texto: 'Retiro' }], t, (x) => { t = x; revisar(); }, { etiqueta: 'Tipo de movimiento' }),
      fValor, campo('Fecha', fecha), campo('Descripción', desc), aviso, borrar),
    pie: guardar,
  });
  revisar();
  if (!mov) setTimeout(() => valor.focus(), 400);
  return hoja;
}

export default async function capital({ router }) {
  const v = crearVista({ titulo: 'Capital', ancho: true, derecha: [botonNav('reloj', 'Movimientos', () => router.navegar('#/capital/movimientos'))] });
  pullToRefresh(v.el, () => store.recargarTodo().catch(() => {}));
  let animado = false;
  const info = (t, ...p) => h('button.info-btn', { type: 'button', 'aria-label': `Qué es ${t}`, onclick: () => hojaInfo(t, ...p) }, icon('info'));
  const sinRed = () => { if (navigator.onLine) return false; toast('Sin conexión', { tipo: 'aviso', detalle: 'Esta acción necesita internet.' }); return true; };

  function pintar() {
    vaciar(v.inner);
    if (!store.info().cargado) { v.inner.append(skeletonInicio()); return; }
    const datos = store.datos();
    const { hoy, resumen: r, idx } = store.derivados();
    const aj = store.ajustes();

    // ---------- Patrimonio ----------
    const patM = monto(r.patrimonio);
    const big = patM.num;
    const meta = Number(aj.capital_objetivo) > 0 ? r.patrimonio / Number(aj.capital_objetivo) : null;
    v.inner.append(h('div.hero',
      h('div.hero-top', h('div.label', 'Patrimonio total'), meta !== null ? h('span.hero-tag', icon('bandera'), `Meta ${pct(Math.min(meta, 9.99), 0)}`) : null),
      h('div.big', patM.el),
      h('div.hero-grid',
        h('div', h('div.v', cop(r.aportadoNeto)), h('div.k', 'Capital aportado neto')),
        h('div', h('div.v.gold', cop(r.gananciaRealizada)), h('div.k', 'Ganancia realizada')))));
    if (!animado) { contador(big, r.patrimonio, (n) => agrupar(Math.round(n))); animado = true; } else big.textContent = agrupar(Math.round(r.patrimonio));

    v.inner.append(h('div.btn-row.mt-16',
      h('button.btn', { type: 'button', onclick: () => !sinRed() && abrirMovimiento('aporte') }, icon('mas'), 'Aporte'),
      h('button.btn.secondary', { type: 'button', onclick: () => !sinRed() && abrirMovimiento('retiro') }, icon('menos'), 'Retiro')));

    // ---------- Objetivo ----------
    if (Number(aj.capital_objetivo) > 0) {
      const f = r.patrimonio / Number(aj.capital_objetivo);
      v.inner.append(seccion('Capital objetivo', h('div.card',
        h('div.row', { style: { justifyContent: 'space-between' } }, h('span.t-callout', `${cop(r.patrimonio)} de ${cop(aj.capital_objetivo)}`), h('strong.c-gold.num', pct(Math.min(f, 9.99), 0))),
        h('div.mt-8', barra(f, { dorada: true, etiqueta: 'Avance hacia el capital objetivo' })),
        h('p.t-footnote.ink-2.mt-8', f >= 1 ? '¡Alcanzaste tu objetivo!' : `Te faltan ${cop(Number(aj.capital_objetivo) - r.patrimonio)}.`))));
    }

    // ---------- Métricas ----------
    const stat = (k, val, s, clase = '', i = null) => h('div.stat', { class: clase }, h('div.k', k, i), h('div.v.num', val), s ? h('div.s', s) : null);
    v.inner.append(seccion('Tu dinero', h('div.grid-2',
      stat('En la calle', cop(r.enLaCalle), plural(r.activos, 'crédito activo', 'créditos activos'), 'brand', info('Capital en la calle', 'La parte de tu dinero que sigue prestada: lo que prestaste menos el capital que ya te devolvieron, en los créditos activos.')),
      stat('Disponible', cop(r.disponible), aj.reinvertir_ganancias ? 'Incluye ganancias' : 'Sin contar ganancias', '', info('Disponible para prestar', 'Aportes − retiros − desembolsos + todo lo cobrado. Si desactivas "Reinvertir ganancias", la ganancia cobrada no se cuenta como disponible.')),
      stat('Cartera por cobrar', cop(r.carteraPorCobrar), 'Saldo de cuotas pendientes'),
      stat('Cartera vencida', cop(r.carteraVencida), `${pct(r.pctVencida, 1)} de la cartera`, r.carteraVencida ? 'danger' : ''),
      stat('Ganancia proyectada', cop(r.gananciaProyectada), 'Pendiente en créditos activos', 'gold'),
      stat('Mora cobrada', cop(r.moraCobrada), r.moraPendiente ? `${cop(r.moraPendiente)} pendiente` : 'Es 100 % ganancia'),
      stat('Pérdidas', cop(r.perdidas), `${r.castigados} castigados`, r.perdidas ? 'danger' : ''),
      stat('Recuperado', cop(r.capitalRecuperado), 'Capital que ya volvió'),
    )));

    const sw = filaInterruptor('Reinvertir ganancias', 'Las ganancias cobradas cuentan como disponibles para prestar', !!aj.reinvertir_ganancias, async (val) => {
      try {
        const filas = await actualizar('ajustes', { user_id: store.usuario().id }, { reinvertir_ganancias: val });
        store.parchear('ajustes', filas?.[0] ?? { reinvertir_ganancias: val });
      } catch (e) { sw.input.checked = !val; toast(traducir(e).message, { tipo: 'error' }); }
    });
    v.inner.append(h('div.list.mt-16', sw));

    // ---------- Rendimiento global ----------
    const tir = tirPortafolio(datos, hoy, idx);
    const rg = rentabilidadGlobal(datos, hoy, r.gananciaRealizada, idx);
    const mes = rangoMes(hoy);
    const gMes = gananciaEnRango(datos, mes.desde, mes.hasta);
    v.inner.append(seccion('Rendimiento del portafolio', h('div.grid-2',
      stat('Rentabilidad global', Number.isFinite(rg.rentabilidad) ? pct(rg.rentabilidad, 1) : '—', rg.capitalPromedio ? `Sobre ${cop(Math.round(rg.capitalPromedio))} promedio` : 'Aún sin datos', 'brand',
        info('Rentabilidad global', 'Ganancia realizada dividida entre el capital promedio que has tenido prestado desde tu primer crédito. Responde: ¿cuánto me ha rendido, en promedio, el dinero que puse a trabajar?')),
      stat('TIR del portafolio', Number.isFinite(tir.ea) ? `${pct(tir.mensual)} mes` : '—', Number.isFinite(tir.ea) ? `${pct(tir.ea, 1)} EA` : 'Se calcula con tus flujos', 'gold',
        info('TIR del portafolio', 'Tasa efectiva calculada con todos los flujos reales: desembolsos (salidas) y recaudos (entradas), más lo que falta por cobrar de la cartera activa en sus fechas. Es lo que rinde tu portafolio si todo se cobra según el plan.')),
      stat(`Ganancia de ${nombreMes(mes.m)}`, cop(gMes.ganancia), `${cop(gMes.cobrado)} cobrados`),
      stat('Ganancia realizada', cop(r.gananciaRealizada), 'Cuotas cobradas + mora'),
    )));

    // ---------- Gráficas ----------
    v.inner.append(h('div.grid-2-lg',
      seccion('Disponible vs. prestado', h('div.card', dona({
        segmentos: [{ nombre: 'Prestado (en la calle)', valor: r.enLaCalle, color: 'var(--chart-1)' }, { nombre: 'Disponible', valor: Math.max(0, r.disponible), color: 'var(--chart-2)' }],
        centro: cop(r.enLaCalle + Math.max(0, r.disponible)), etiqueta: 'Capital total',
      }))),
      seccion('Entradas proyectadas', (() => {
        const p = proyeccionEntradas(datos, hoy, [7, 30, 60, 90], idx);
        return h('div.card', horizontales({ items: [{ etiqueta: 'Vencido', valor: p.vencido + p.hoy, cuotas: '' }, ...p.horizontes.map((x) => ({ etiqueta: `${x.dias} días`, valor: x.total, cuotas: x.cuotas }))], etiqueta: 'Entradas proyectadas en los próximos 7, 30, 60 y 90 días' }),
          h('p.t-footnote.ink-2.mt-8', 'Saldo de cuotas que vencen en cada plazo (acumulado). "Vencido" incluye lo de hoy.'));
      })())));
    const rec = recaudoMensual(datos, hoy, 6, idx);
    const pat = seriePatrimonio(datos, hoy, 12);
    v.inner.append(h('div.grid-2-lg',
      seccion('Recaudo por mes', h('div.card', columnasMes({ etiquetas: rec.map((x) => nombreMes(x.m, true)), cobrado: rec.map((x) => x.cobrado), esperado: rec.map((x) => x.esperado), etiqueta: 'Recaudo de los últimos 6 meses: cobrado frente a esperado' }))),
      seccion('Crecimiento del patrimonio', h('div.card', pat.length >= 2
        ? linea({ puntos: pat.map((x) => ({ x: nombreMes(x.m, true), y: x.valor, titulo: `${nombreMes(x.m)} ${x.y}` })), etiqueta: 'Patrimonio al cierre de cada mes' })
        : h('p.t-subhead.ink-2', 'La línea aparece cuando tengas al menos dos meses de historial.')))));

    v.inner.append(seccion('Movimientos', h('button.list-item', { type: 'button', style: { borderRadius: 'var(--r-row)', boxShadow: 'var(--shadow-1)' }, onclick: () => router.navegar('#/capital/movimientos') },
      h('span.lead-icon.soft', { style: { '--c': 'var(--gold-600)' } }, icon('billetera')),
      h('div.grow', h('div.title', 'Historial de movimientos'), h('div.sub', `${datos.movimientos.length} movimientos · aportes, retiros, desembolsos y recaudos`)),
      icon('chevron', 'chev'))));
    v.inner.append(h('p.t-caption.ink-3.center.mt-24', `Patrimonio = aportado neto ${cop(r.aportadoNeto)} + ganancia realizada ${cop(r.gananciaRealizada)}${r.ajustes ? ` + ajustes ${cop(r.ajustes)}` : ''} − pérdidas ${cop(r.perdidas)}. ${decimal(rg.dias, 0)} días de operación.`));
  }

  pintar();
  return { el: v.el, refrescar: pintar };
}
