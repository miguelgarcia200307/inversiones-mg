// Gráficas SVG hechas a mano, animadas al entrar en pantalla. Sin librerías.
// Marcas: columnas ≤ 24 px con extremo redondeado de 4 px, líneas de 2 px, rejilla de 1 px,
// separación de 2 px entre segmentos, leyenda para ≥ 2 series, tooltip y tabla de datos.
import { h, vaciar, alVerse } from './dom.js';
import { copCorto, cop } from '../core/format.js';

const NS = { svg: true };
const C1 = 'var(--chart-1)', C2 = 'var(--chart-2)', REF = 'var(--chart-ref)';

function base(alto, render, { leyenda, tabla, etiqueta }) {
  const tip = h('div.chart-tip', { role: 'status' });
  const cont = h('div.chart', { role: 'figure', 'aria-label': etiqueta ?? 'Gráfica' });
  const lienzo = h('div', { style: { position: 'relative' } });
  cont.append(lienzo, tip);
  if (leyenda?.length) cont.append(h('div.legend', leyenda.map((l) => h('span', h('i', { class: l.ref ? 'ref' : '', style: l.ref ? {} : { background: l.color } }), l.nombre))));
  if (tabla) cont.append(tablaDatos(tabla));
  let ancho = 0;
  const dibujar = () => {
    const w = Math.round(lienzo.clientWidth || cont.clientWidth || 320);
    if (w === ancho || w < 40) return;
    ancho = w;
    vaciar(lienzo);
    const svg = h('svg', { viewBox: `0 0 ${w} ${alto}`, width: w, height: alto, 'aria-hidden': 'true' });
    render(svg, w, alto, mostrarTip, ocultarTip);
    lienzo.append(svg);
  };
  function mostrarTip(x, y, titulo, filas) {
    vaciar(tip);
    tip.append(h('div.tt', titulo), ...filas.map(([n, v, color]) => h('div.tr', h('span', color ? h('i.sw', { style: { background: color } }) : null, ' ', n), h('strong', v))));
    tip.classList.add('show');
    const tw = tip.offsetWidth || 140;
    const left = Math.max(0, Math.min(ancho - tw, x - tw / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
  }
  function ocultarTip() { tip.classList.remove('show'); }
  cont.addEventListener('pointerleave', ocultarTip);
  new ResizeObserver(dibujar).observe(cont);
  requestAnimationFrame(dibujar);
  alVerse(cont, () => cont.classList.add('visible'), 0.25);
  return cont;
}

function tablaDatos({ columnas, filas }) {
  return h('details.data-table', h('summary', 'Ver datos de la gráfica'),
    h('table', h('thead', h('tr', columnas.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', filas.map((f) => h('tr', f.map((v, i) => (i === 0 ? h('th', { scope: 'row' }, v) : h('td', v))))))));
}

function ticks(max, n = 4) {
  if (max <= 0) return [0];
  const paso0 = max / n;
  const mag = Math.pow(10, Math.floor(Math.log10(paso0)));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= paso0) ?? 10 * mag;
  const out = [];
  for (let v = 0; v <= max + paso * 0.001; v += paso) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + paso);
  return out;
}

/** Columna con extremo superior redondeado (4 px) y base cuadrada. */
function columna(x, y, w, alto, color, extra = {}) {
  const r = Math.min(4, w / 2, alto);
  const d = alto <= 0 ? '' : `M${x},${y + alto} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + alto} Z`;
  return h('path', { ...NS, d, fill: color, ...extra });
}

function rejilla(svg, w, top, bottom, izq, escala, valores, formato = copCorto) {
  const g = h('g', { ...NS, class: 'grid' });
  const ax = h('g', { ...NS, class: 'axis' });
  for (const v of valores) {
    const y = escala(v);
    g.append(h('line', { ...NS, x1: izq, x2: w, y1: y, y2: y }));
    ax.append(h('text', { ...NS, x: izq - 6, y: y + 4, 'text-anchor': 'end' }, formato(v)));
  }
  svg.append(g, ax);
}

// ------------------------------------------------------------------
// Dona: disponible vs. prestado
// ------------------------------------------------------------------
export function dona({ segmentos, centro, etiqueta, formato = cop, alto = 190 }) {
  const total = segmentos.reduce((s, x) => s + Math.max(0, x.valor), 0);
  return base(alto, (svg, w, H, tip, ocultar) => {
    const r = Math.min(H, w) / 2 - 14, cx = w / 2, cy = H / 2, grosor = 22;
    const circ = 2 * Math.PI * r;
    svg.append(h('circle', { ...NS, cx, cy, r, fill: 'none', stroke: 'var(--surface-2)', 'stroke-width': grosor }));
    let acum = 0;
    const g = h('g', { ...NS, transform: `rotate(-90 ${cx} ${cy})` });
    const gap = segmentos.filter((s) => s.valor > 0).length > 1 ? 3 : 0;
    const arcos = [];
    segmentos.forEach((s) => {
      if (s.valor <= 0 || total <= 0) return;
      const len = Math.max(0, (s.valor / total) * circ - gap);
      const arco = h('circle', {
        ...NS, cx, cy, r, fill: 'none', stroke: s.color, 'stroke-width': grosor, 'stroke-linecap': 'butt',
        style: `stroke-dasharray:0 ${circ};stroke-dashoffset:${-acum}`,
      });
      arcos.push([arco, len]);
      g.append(arco);
      const hit = h('circle', { ...NS, cx, cy, r, fill: 'none', stroke: 'transparent', 'stroke-width': grosor + 16, style: `stroke-dasharray:${len} ${circ};stroke-dashoffset:${-acum}`, class: 'hit' });
      hit.addEventListener('pointerenter', (e) => tip(e.offsetX, e.offsetY, s.nombre, [[`${Math.round((s.valor / total) * 100)} %`, formato(s.valor), s.color]]));
      hit.addEventListener('pointerdown', (e) => tip(e.offsetX, e.offsetY, s.nombre, [[`${Math.round((s.valor / total) * 100)} %`, formato(s.valor), s.color]]));
      hit.addEventListener('pointerleave', ocultar);
      g.append(hit);
      acum += len + gap;
    });
    svg.append(g);
    alVerse(svg, () => requestAnimationFrame(() => arcos.forEach(([a, len]) => {
      a.style.transition = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'stroke-dasharray 1100ms cubic-bezier(.22,1,.36,1)';
      a.style.strokeDasharray = `${len} ${circ}`;
    })), 0.1);
    if (centro) {
      svg.append(h('text', { ...NS, x: cx, y: cy + 2, 'text-anchor': 'middle', style: 'font:700 20px var(--font-rounded);fill:var(--ink);font-variant-numeric:tabular-nums' }, centro.valor));
      svg.append(h('text', { ...NS, x: cx, y: cy + 20, 'text-anchor': 'middle', style: 'font:500 11px var(--font);fill:var(--ink-2)' }, centro.etiqueta));
    }
  }, {
    etiqueta,
    leyenda: segmentos.map((s) => ({ nombre: `${s.nombre} · ${formato(s.valor)}`, color: s.color })),
    tabla: { columnas: ['Concepto', 'Valor', '%'], filas: segmentos.map((s) => [s.nombre, formato(s.valor), total ? `${Math.round((s.valor / total) * 100)} %` : '0 %']) },
  });
}

// ------------------------------------------------------------------
// Columnas por mes: cobrado (serie) vs. esperado (referencia neutra detrás)
// ------------------------------------------------------------------
export function columnasMes({ etiquetas, cobrado, esperado, etiqueta, alto = 200, compacto = false }) {
  const max = Math.max(1, ...cobrado, ...esperado);
  const tk = ticks(max, 3);
  const tope = tk[tk.length - 1];
  return base(alto, (svg, w, H, tip, ocultar) => {
    const izq = compacto ? 4 : 46, top = 10, bottom = 22;
    const ph = H - top - bottom;
    const escala = (v) => top + ph - (v / tope) * ph;
    if (!compacto) rejilla(svg, w, top, bottom, izq, escala, tk);
    const banda = (w - izq) / etiquetas.length;
    const bw = Math.min(24, banda * 0.5);
    etiquetas.forEach((et, i) => {
      const x = izq + banda * i + (banda - bw) / 2;
      const e = esperado[i], c = cobrado[i];
      if (e > 0) svg.append(columna(x - 3, escala(e), bw + 6, escala(0) - escala(e), REF, { class: 'bar', style: `--i:${i}`, 'fill-opacity': .55 }));
      if (c > 0) svg.append(columna(x, escala(c), bw, escala(0) - escala(c), C1, { class: 'bar', style: `--i:${i}` }));
      svg.append(h('text', { ...NS, x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis' }, et));
      const hit = h('rect', { ...NS, x: izq + banda * i, y: top, width: banda, height: ph, class: 'hit' });
      const mostrar = () => tip(x + bw / 2, escala(Math.max(c, e)), et, [['Cobrado', cop(c), 'var(--chart-1)'], ['Esperado', cop(e), 'var(--chart-ref)']]);
      hit.addEventListener('pointerenter', mostrar);
      hit.addEventListener('pointerdown', mostrar);
      hit.addEventListener('pointerleave', ocultar);
      svg.append(hit);
    });
  }, {
    etiqueta,
    leyenda: compacto ? null : [{ nombre: 'Cobrado', color: 'var(--chart-1)' }, { nombre: 'Esperado', color: 'var(--chart-ref)' }],
    tabla: compacto ? null : { columnas: ['Mes', 'Cobrado', 'Esperado'], filas: etiquetas.map((et, i) => [et, cop(cobrado[i]), cop(esperado[i])]) },
  });
}

// ------------------------------------------------------------------
// Línea: crecimiento del patrimonio
// ------------------------------------------------------------------
export function linea({ puntos, etiqueta, alto = 190, formato = cop, nombre = 'Patrimonio', columna = 'Mes', marca = null }) {
  const ys = puntos.map((p) => p.y);
  const max = Math.max(1, ...ys), min = Math.min(0, ...ys);
  const tk = ticks(max - min, 3).map((v) => v + min);
  const tope = tk[tk.length - 1];
  return base(alto, (svg, w, H, tip, ocultar) => {
    const izq = 50, der = 12, top = 12, bottom = 22;
    const ph = H - top - bottom, pw = w - izq - der;
    const escala = (v) => top + ph - ((v - min) / (tope - min || 1)) * ph;
    rejilla(svg, w, top, bottom, izq, escala, tk);
    const xs = puntos.map((_, i) => izq + (puntos.length === 1 ? pw / 2 : (pw * i) / (puntos.length - 1)));
    if (marca && xs[marca.indice] != null) {
      // Línea de referencia vertical (p. ej. punto de equilibrio), con la etiqueta del lado que quepa
      const xm = xs[marca.indice];
      svg.append(h('line', { ...NS, x1: xm, x2: xm, y1: top, y2: escala(min), class: 'ref-line fade' }));
      const izquierda = xm + 130 > w;
      svg.append(h('text', { ...NS, x: izquierda ? xm - 4 : xm + 4, y: top + 10, 'text-anchor': izquierda ? 'end' : 'start', class: 'lbl fade' }, marca.texto));
    }
    const d = puntos.map((p, i) => `${i ? 'L' : 'M'}${xs[i].toFixed(1)},${escala(p.y).toFixed(1)}`).join(' ');
    const area = `${d} L${xs[xs.length - 1]},${escala(min)} L${xs[0]},${escala(min)} Z`;
    svg.append(h('path', { ...NS, d: area, fill: 'var(--chart-1)', 'fill-opacity': .1, class: 'fade' }));
    const path = h('path', { ...NS, d, fill: 'none', stroke: C1, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'draw' });
    svg.append(path);
    requestAnimationFrame(() => { try { path.style.setProperty('--len', String(Math.ceil(path.getTotalLength()))); } catch { /* */ } });
    const paso = Math.max(1, Math.ceil(puntos.length / 6));
    puntos.forEach((p, i) => {
      if (i % paso === 0 || i === puntos.length - 1) svg.append(h('text', { ...NS, x: xs[i], y: H - 6, 'text-anchor': 'middle', class: 'axis' }, p.x));
    });
    const ult = puntos.length - 1;
    svg.append(h('circle', { ...NS, cx: xs[ult], cy: escala(puntos[ult].y), r: 5, fill: C1, stroke: 'var(--surface)', 'stroke-width': 2, class: 'fade' }));
    const marcador = h('circle', { ...NS, r: 5, fill: C1, stroke: 'var(--surface)', 'stroke-width': 2, opacity: 0 });
    svg.append(marcador);
    const hit = h('rect', { ...NS, x: izq, y: top, width: pw, height: ph, class: 'hit' });
    const mover = (e) => {
      const i = Math.max(0, Math.min(ult, Math.round(((e.offsetX - izq) / (pw || 1)) * ult)));
      marcador.setAttribute('cx', xs[i]); marcador.setAttribute('cy', escala(puntos[i].y)); marcador.setAttribute('opacity', 1);
      tip(xs[i], escala(puntos[i].y), puntos[i].titulo ?? puntos[i].x, [[nombre, formato(puntos[i].y), 'var(--chart-1)']]);
    };
    hit.addEventListener('pointermove', mover);
    hit.addEventListener('pointerdown', mover);
    hit.addEventListener('pointerleave', () => { marcador.setAttribute('opacity', 0); ocultar(); });
    svg.append(hit);
  }, { etiqueta, tabla: { columnas: [columna, nombre], filas: puntos.map((p) => [p.titulo ?? p.x, formato(p.y)]) } });
}

// ------------------------------------------------------------------
// Barras apiladas por cuota (capital vs. ganancia) con marca de punto de equilibrio
// (el capital en la calle va en el tooltip y en la tabla: otra escala, no se mezcla en el mismo eje)
// ------------------------------------------------------------------
export function apiladasCuotas({ serie, equilibrio, etiqueta, alto = 220 }) {
  const max = Math.max(...serie.map((s) => s.capital + s.ganancia), 1);
  const tk = ticks(max, 3);
  const tope = tk[tk.length - 1];
  return base(alto, (svg, w, H, tip, ocultar) => {
    const izq = 46, top = 26, bottom = 22;
    const ph = H - top - bottom;
    const escala = (v) => top + ph - (v / tope) * ph;
    rejilla(svg, w, top, bottom, izq, escala, tk);
    const banda = (w - izq) / serie.length;
    const bw = Math.min(24, Math.max(4, banda * 0.6));
    const paso = Math.max(1, Math.ceil(serie.length / 12));
    serie.forEach((s, i) => {
      const x = izq + banda * i + (banda - bw) / 2;
      const yCap = escala(s.capital), yTot = escala(s.capital + s.ganancia);
      // capital abajo (base cuadrada), ganancia arriba (extremo redondeado), con 2 px de separación
      if (s.capital > 0) {
        svg.append(s.ganancia > 0
          ? h('rect', { ...NS, x, y: yCap, width: bw, height: Math.max(0, escala(0) - yCap), fill: C1, class: 'bar', style: `--i:${i}` })
          : columna(x, yCap, bw, Math.max(0, escala(0) - yCap), C1, { class: 'bar', style: `--i:${i}` }));
      }
      if (s.ganancia > 0) {
        const altoG = Math.max(0, (s.capital > 0 ? yCap - 2 : escala(0)) - yTot);
        svg.append(columna(x, yTot, bw, altoG, C2, { class: 'bar', style: `--i:${i}` }));
      }
      if (i % paso === 0 || i === serie.length - 1) svg.append(h('text', { ...NS, x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis' }, String(s.numero)));
      const hit = h('rect', { ...NS, x: izq + banda * i, y: top, width: banda, height: ph, class: 'hit' });
      const mostrar = () => tip(x + bw / 2, yTot, `Cuota ${s.numero}`, [['Recupera capital', cop(s.capital), 'var(--chart-1)'], ['Ganancia', cop(s.ganancia), 'var(--chart-2)'], ['Capital en la calle', cop(s.capitalEnLaCalle)]]);
      hit.addEventListener('pointerenter', mostrar);
      hit.addEventListener('pointerdown', mostrar);
      hit.addEventListener('pointerleave', ocultar);
      svg.append(hit);
    });
    if (equilibrio) {
      const i = equilibrio.numero - 1;
      const xe = izq + banda * (i + 1) - (banda - bw) / 2 + 3;
      svg.append(h('line', { ...NS, x1: xe, x2: xe, y1: top - 14, y2: escala(0), class: 'ref-line fade' }));
      const alFinal = xe + 120 > w; // si no cabe a la derecha, la etiqueta va a la izquierda de la línea
      svg.append(h('text', { ...NS, x: alFinal ? xe - 4 : xe + 4, y: top - 6, 'text-anchor': alFinal ? 'end' : 'start', class: 'lbl fade' }, `Equilibrio · cuota ${equilibrio.numero}`));
    }
  }, {
    etiqueta,
    leyenda: [{ nombre: 'Recupera tu capital', color: 'var(--chart-1)' }, { nombre: 'Ganancia', color: 'var(--chart-2)' }],
    tabla: { columnas: ['Cuota', 'Capital', 'Ganancia', 'En la calle'], filas: serie.map((s) => [String(s.numero), cop(s.capital), cop(s.ganancia), cop(s.capitalEnLaCalle)]) },
  });
}

// ------------------------------------------------------------------
// Barras horizontales: proyección de entradas
// ------------------------------------------------------------------
export function horizontales({ items, etiqueta }) {
  const max = Math.max(1, ...items.map((i) => i.valor));
  const filaH = 34;
  return base(items.length * filaH + 4, (svg, w, H, tip, ocultar) => {
    const izq = 70, der = 96;
    items.forEach((it, i) => {
      const y = i * filaH + 7;
      const bw = Math.max(it.valor > 0 ? 4 : 0, ((w - izq - der) * it.valor) / max);
      svg.append(h('text', { ...NS, x: 0, y: y + 14, class: 'axis', style: 'font-size:12px' }, it.etiqueta));
      svg.append(h('rect', { ...NS, x: izq, y, width: w - izq - der, height: 20, rx: 4, fill: 'var(--surface-2)' }));
      if (bw > 0) svg.append(h('rect', { ...NS, x: izq, y, width: bw, height: 20, rx: 4, fill: C1, class: 'barh', style: `--i:${i}` }));
      svg.append(h('text', { ...NS, x: w, y: y + 14, 'text-anchor': 'end', class: 'lbl', style: 'font-size:12px' }, copCorto(it.valor)));
      const hit = h('rect', { ...NS, x: 0, y: y - 4, width: w, height: filaH - 2, class: 'hit' });
      const mostrar = () => tip(izq + bw, y, it.etiqueta, [['Por cobrar', cop(it.valor), 'var(--chart-1)'], ['Cuotas', String(it.cuotas ?? '')]]);
      hit.addEventListener('pointerenter', mostrar);
      hit.addEventListener('pointerdown', mostrar);
      hit.addEventListener('pointerleave', ocultar);
      svg.append(hit);
    });
  }, { etiqueta, tabla: { columnas: ['Periodo', 'Por cobrar', 'Cuotas'], filas: items.map((i) => [i.etiqueta, cop(i.valor), String(i.cuotas ?? '')]) } });
}
