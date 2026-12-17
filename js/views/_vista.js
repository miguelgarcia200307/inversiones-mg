// Andamio común de las pantallas: contenedor con scroll, barra de vidrio y título grande.
import { h } from '../ui/dom.js';
import { encabezado, botonAtras } from '../ui/components.js';

/**
 * @param {object} op
 * @param {string} op.titulo
 * @param {string} [op.eyebrow]
 * @param {Node[]} [op.derecha]
 * @param {Node[]} [op.izquierda]
 * @param {boolean} [op.grande=true]
 * @param {boolean} [op.ancho]   layout ancho en escritorio
 * @param {object} [op.router]   si se pasa y no es raíz, agrega "Atrás"
 * @param {string} [op.textoAtras]
 */
export function crearVista(op) {
  const izquierda = op.izquierda ?? (op.router && op.atras !== false ? [botonAtras(() => op.router.atras(), op.textoAtras ?? 'Atrás')] : []);
  const enc = encabezado({ titulo: op.titulo, eyebrow: op.eyebrow, izquierda, derecha: op.derecha ?? [], grande: op.grande !== false });
  const inner = h('div.view-inner');
  const el = h('section', { class: op.ancho ? 'wide' : '', 'aria-label': op.titulo }, enc.navbar, enc.titulo, inner);
  enc.enlazar(el);
  return { el, inner, enc };
}

export function seccion(titulo, contenido, { accion, pie, id } = {}) {
  return h('section.section', { id },
    titulo || accion ? h('div.section-head', titulo ? h('h2', titulo) : h('span'),
      accion ? h('button.link', { type: 'button', onclick: accion.fn }, accion.texto) : null) : null,
    contenido, pie ? h('div.section-foot', pie) : null);
}
