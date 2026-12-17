// Ayudantes de DOM. Todo texto se inserta con textContent: nunca innerHTML con datos del usuario.

/**
 * h('div.card#id', { onclick, attrs… }, hijos…)
 * - Cadenas y números se insertan como texto (seguro).
 * - Props especiales: class, style (objeto o cadena), dataset, on* (eventos), html (SOLO para SVG/HTML de confianza).
 */
export function h(sel, props, ...hijos) {
  if (props instanceof Node || typeof props !== 'object' || props === null || Array.isArray(props)) {
    if (props !== undefined && props !== null) hijos.unshift(props);
    props = {};
  }
  const m = /^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i.exec(sel);
  const tag = (m && m[1]) || 'div';
  const svg = tag === 'svg' || props.svg;
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  if (m && m[2]) {
    for (const t of m[2].match(/[.#][\w-]+/g)) {
      if (t[0] === '.') el.classList.add(t.slice(1)); else el.id = t.slice(1);
    }
  }
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false || k === 'svg') continue;
    if (k === 'class' || k === 'className') { String(v).split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c)); }
    else if (k === 'style') {
      if (typeof v === 'string') el.style.cssText = v;
      // Las variables CSS (--x) solo se aplican con setProperty
      else for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val; }
    }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v; // solo contenido de confianza (íconos SVG propios)
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' && 'value' in el) el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden') { el[k] = !!v; if (v) el.setAttribute(k, ''); }
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  agregar(el, hijos);
  return el;
}

function agregar(el, hijos) {
  for (const c of hijos.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function vaciar(el) { while (el.firstChild) el.firstChild.remove(); return el; }

export function reemplazar(el, ...hijos) { vaciar(el); agregar(el, hijos); return el; }

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

/** Fragmento SVG de confianza (íconos e ilustraciones propias). */
export function svgDe(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

/** Deshabilita un botón mientras corre una promesa (evita dobles registros). */
export async function conCarga(boton, fn) {
  if (!boton || boton.dataset.busy === '1') return undefined;
  boton.dataset.busy = '1';
  boton.disabled = true;
  boton.classList.add('loading');
  boton.setAttribute('aria-busy', 'true');
  try { return await fn(); }
  finally {
    delete boton.dataset.busy;
    boton.disabled = false;
    boton.classList.remove('loading');
    boton.removeAttribute('aria-busy');
  }
}

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const reducirMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ejecuta fn cuando el elemento entra en pantalla (una vez). */
export function alVerse(el, fn, umbral = 0.2) {
  if (!('IntersectionObserver' in window)) { fn(); return; }
  const io = new IntersectionObserver((ents) => {
    if (ents.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
  }, { threshold: umbral });
  io.observe(el);
}
