// Set de íconos propio: 24×24, trazo 1,7 px, extremos redondeados (coherente con SF Symbols).
// Las pestañas tienen variante rellena (…F) para el estado activo, como en iOS.
import { svgDe } from './dom.js';

/** Engranaje de 8 dientes generado con geometría exacta (no un "sol"). */
function engranaje() {
  const c = 12, ro = 9.3, ri = 7.1, n = 8, at = 8.5, ab = 13.5;
  const pt = (r, g) => { const a = (g - 90) * Math.PI / 180; return `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`; };
  let d = '';
  for (let i = 0; i < n; i++) {
    const t = i * (360 / n);
    d += `${i ? 'L' : 'M'}${pt(ri, t - ab)}L${pt(ro, t - at)}L${pt(ro, t + at)}L${pt(ri, t + ab)}`;
    d += `A${ri} ${ri} 0 0 1 ${pt(ri, t + 360 / n - ab)}`;
  }
  return `<path d="${d}Z"/><circle cx="12" cy="12" r="3.1"/>`;
}

const KNOCK = 'style="stroke:var(--knock,#fff)"';

const P = {
  inicio: '<path d="M4 10.4 12 4l8 6.4V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.3a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5.3H5.5A1.5 1.5 0 0 1 4 19z"/>',
  inicioF: '<path d="M4 10.4 12 4l8 6.4V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.3a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5.3H5.5A1.5 1.5 0 0 1 4 19z" fill="currentColor"/>',
  cobros: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="m9.3 15.1 1.9 1.9 3.6-3.8"/>',
  cobrosF: `<rect x="3.5" y="5" width="17" height="15.5" rx="3.5" fill="currentColor"/><path d="M8 3v4M16 3v4"/><path d="m9.3 14.3 1.9 1.9 3.6-3.8" ${KNOCK} stroke-width="1.9"/>`,
  mas: '<path d="M12 5v14M5 12h14"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.8 19.5c.4-3.3 3-5.6 6.2-5.6s5.8 2.3 6.2 5.6"/><path d="M15.3 4.7a3.4 3.4 0 0 1 0 6.6M17.4 14.2c2.2.6 3.6 2.6 3.9 5.3"/>',
  clientesF: '<circle cx="9" cy="8" r="3.6" fill="currentColor"/><path d="M2.8 19.5c.4-3.3 3-5.6 6.2-5.6s5.8 2.3 6.2 5.6z" fill="currentColor"/><path d="M15.3 4.7a3.4 3.4 0 0 1 0 6.6M17.4 14.2c2.2.6 3.6 2.6 3.9 5.3"/>',
  capital: '<path d="M10.8 4.6a8 8 0 1 0 8.6 8.6h-8.6z"/><path d="M14 3.4a7.4 7.4 0 0 1 6.6 6.6H14z"/>',
  capitalF: '<path d="M10.8 4.6a8 8 0 1 0 8.6 8.6h-8.6z" fill="currentColor"/><path d="M14 3.4a7.4 7.4 0 0 1 6.6 6.6H14z" fill="currentColor"/>',
  atras: '<path d="m14.5 5-7 7 7 7"/>',
  chevron: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  abajo: '<path d="m6 9.5 6 6 6-6"/>',
  arriba: '<path d="m6 14.5 6-6 6 6"/>',
  campana: '<path d="M6.2 15.6V11a5.8 5.8 0 0 1 11.6 0v4.6l1.6 2.1H4.6z"/><path d="M10 20.4a2.3 2.3 0 0 0 4 0"/>',
  ajustes: engranaje(),
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  cerrar: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  whatsapp: '<path d="M4 20l1.2-4.2A8.3 8.3 0 1 1 8.4 19z"/><path d="M9.2 8.4c.2-.5.5-.6.9-.6h.5c.2 0 .4.1.5.4l.8 1.8c.1.3 0 .5-.1.7l-.6.7c-.1.1-.2.3 0 .5.6 1 1.4 1.8 2.5 2.4.2.1.4.1.5-.1l.7-.8c.2-.2.4-.2.7-.1l1.7.8c.3.1.4.3.4.5 0 .9-.6 1.8-1.6 2-1 .2-2.6-.1-4.4-1.6-1.6-1.4-2.6-3-2.8-4.1-.2-1 .1-1.8.4-2.3z" fill="currentColor" stroke="none"/>',
  telefono: '<path d="M6.4 3.8h2.4c.4 0 .8.3.9.7l1 3a1 1 0 0 1-.4 1.1l-1.6 1.1a11 11 0 0 0 5.6 5.6l1.1-1.6a1 1 0 0 1 1.1-.4l3 1c.4.1.7.5.7.9v2.4a2 2 0 0 1-2.2 2A16.3 16.3 0 0 1 4.4 6a2 2 0 0 1 2-2.2z"/>',
  editar: '<path d="M4 20h4.2L19.1 9.1a2.9 2.9 0 0 0-4.2-4.2L4 15.8z"/><path d="m13.5 6.5 4 4"/>',
  compartir: '<path d="M12 14.5V3.8M8 7.6l4-3.8 4 3.8"/><path d="M8.5 10.5H7a1.8 1.8 0 0 0-1.8 1.8v6.4c0 1 .8 1.8 1.8 1.8h10c1 0 1.8-.8 1.8-1.8v-6.4c0-1-.8-1.8-1.8-1.8h-1.5"/>',
  copiar: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.6"/><path d="M15.5 8.5V6.6A2.6 2.6 0 0 0 12.9 4H6.6A2.6 2.6 0 0 0 4 6.6v6.3a2.6 2.6 0 0 0 2.6 2.6h1.9"/>',
  refrescar: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3l2.2 2.1"/><path d="M19.5 4.5v4.3h-4.3"/>',
  basura: '<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7"/><path d="m6.5 6.5.9 12.4c.1 1 .9 1.6 1.8 1.6h5.6c1 0 1.7-.7 1.8-1.6l.9-12.4M10 10.5v6M14 10.5v6"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  efectivo: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
  alerta: '<path d="M10.3 4.7 3.1 17.2a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.7a2 2 0 0 0-3.4 0z"/><path d="M12 9.6v3.9"/><circle cx="12" cy="16.8" r=".95" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="8.75"/><path d="M12 11v5.2"/><circle cx="12" cy="7.9" r=".95" fill="currentColor" stroke="none"/>',
  subida: '<path d="M4 17 9.5 11.5l3.5 3.5 7-7.5"/><path d="M15 7.5h5v5"/>',
  flecha: '<path d="M7 17 17 7M8.5 7H17v8.5"/>',
  pdf: '<path d="M14 3.5H7.5c-1.1 0-2 .9-2 2v13c0 1.1.9 2 2 2h9c1.1 0 2-.9 2-2V8z"/><path d="M14 3.5V8h4.5"/><path d="M9 13h6M9 16.5h4"/>',
  enviar: '<path d="M20.5 3.5 10.2 13.8"/><path d="m20.5 3.5-6.4 16.6a.6.6 0 0 1-1.1 0l-2.8-6.3-6.3-2.8a.6.6 0 0 1 0-1.1z"/>',
  usuario: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c.7-3.7 3.7-6 7.5-6s6.8 2.3 7.5 6"/>',
  usuarioMas: '<circle cx="10" cy="8.5" r="4"/><path d="M3 20c.7-3.7 3.5-6 7-6 1.6 0 3 .4 4.2 1.2"/><path d="M18.5 14v6M15.5 17h6"/>',
  renovar: '<path d="M4.5 9.5A7.5 7.5 0 0 1 18 6.6l1.5 1.5"/><path d="M19.5 4v4.1h-4.1"/><path d="M19.5 14.5A7.5 7.5 0 0 1 6 17.4l-1.5-1.5"/><path d="M4.5 20v-4.1h4.1"/>',
  castigar: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  deshacer: '<path d="M8.5 5 4 9.5 8.5 14"/><path d="M4 9.5h10a5.5 5.5 0 0 1 0 11h-3"/>',
  enlace: '<path d="M10 14a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3.1 3.1a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  filtro: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  orden: '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5"/><path d="M17 20V4M13.5 7.5 17 4l3.5 3.5"/>',
  descargar: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 16.5v1.5c0 1.4 1.1 2.5 2.5 2.5h10c1.4 0 2.5-1.1 2.5-2.5v-1.5"/>',
  cargar: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 16.5v1.5c0 1.4 1.1 2.5 2.5 2.5h10c1.4 0 2.5-1.1 2.5-2.5v-1.5"/>',
  candado: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  salir: '<path d="M14 4.5h3.5c1.1 0 2 .9 2 2v11c0 1.1-.9 2-2 2H14"/><path d="M10 8l-4 4 4 4M6 12h9.5"/>',
  destello: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.9L12 18.3l-1.8-5.6-5.7-1.9L10.2 9z"/><path d="M19 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  ojo: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  ojoNo: '<path d="M9.9 5.8A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.6C3.9 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.9 0 3.5-.6 4.9-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3.5 3.5l17 17"/>',
  menos: '<path d="M5.5 12h13"/>',
  mas2: '<path d="M12 5.5v13M5.5 12h13"/>',
  billetera: '<path d="M18.5 8V6.2A2.2 2.2 0 0 0 16.3 4H6.2A2.7 2.7 0 0 0 3.5 6.7v10.6a2.7 2.7 0 0 0 2.7 2.7h12.1a2.2 2.2 0 0 0 2.2-2.2V10.2A2.2 2.2 0 0 0 18.3 8H5.8"/><circle cx="16.3" cy="14" r="1" fill="currentColor" stroke="none"/>',
  banco: '<path d="M3.5 9.5 12 4l8.5 5.5z"/><path d="M5.5 9.5v8M10 9.5v8M14 9.5v8M18.5 9.5v8M3.5 20h17"/>',
  bandera: '<path d="M5.5 21V4M5.5 4.5h11.5l-2.5 4 2.5 4H5.5"/>',
  trofeo: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.2a2.8 2.8 0 0 0 3.3 4.4M16 6h2.8a2.8 2.8 0 0 1-3.3 4.4"/><path d="M12 13.5v3M8.5 20h7M9.5 20l.5-3.5h4l.5 3.5"/>',
  mas3: '<circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  dobleCheck: '<path d="m1.5 12 4 4 8.5-9"/><path d="m9.5 15.5.5.5 8.5-9"/>',
  sinConexion: '<path d="M2 8.5a15 15 0 0 1 5-2.7M22 8.5a15 15 0 0 0-11.2-3.4M5 12a10 10 0 0 1 3.2-2M19 12a10 10 0 0 0-5.4-2.6M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r=".8" fill="currentColor"/><path d="m3 3 18 18"/>',
  documento: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  porcentaje: '<path d="M18.5 5.5l-13 13"/><circle cx="7.5" cy="7.5" r="2.3"/><circle cx="16.5" cy="16.5" r="2.3"/>',
  compartirIOS: '<path d="M12 14.5V3.5M8 7.5l4-4 4 4"/><path d="M8.5 10.5H7c-.8 0-1.5.7-1.5 1.5v7c0 .8.7 1.5 1.5 1.5h10c.8 0 1.5-.7 1.5-1.5v-7c0-.8-.7-1.5-1.5-1.5h-1.5"/>',
  agregarInicio: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  plantilla: '<path d="M20 15.2a2.3 2.3 0 0 1-2.3 2.3H8.6L4 20.8V6.3A2.3 2.3 0 0 1 6.3 4h11.4A2.3 2.3 0 0 1 20 6.3z"/><path d="M8 9h8M8 12.5h5"/>',
  maleta: '<rect x="3" y="7" width="18" height="13" rx="2.8"/><path d="M9 7V5.5C9 4.7 9.7 4 10.5 4h3c.8 0 1.5.7 1.5 1.5V7M3 12.5h18"/>',
  maletaF: `<rect x="3" y="7" width="18" height="13" rx="2.8" fill="currentColor"/><path d="M9 7V5.5C9 4.7 9.7 4 10.5 4h3c.8 0 1.5.7 1.5 1.5V7"/><path d="M3 12.5h18" ${KNOCK}/>`,
  grafica: '<path d="M4 20h16"/><path d="M7 16.5v-5M12 16.5V7M17 16.5v-8"/>',
  escudo: '<path d="M12 3.5 5 6.2v5.3c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6.2z"/><path d="m9 12 2.2 2.2L15.2 10"/>',
  tienda: '<path d="M4 9.5 5.4 4.5h13.2L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 11.8V20h13v-8.2M10 20v-4.5h4V20"/>',
};

/** Crea un ícono SVG. */
export function icon(nombre, clase = '') {
  const p = P[nombre] ?? P.info;
  return svgDe(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${clase ? ` class="${clase}"` : ''}>${p}</svg>`);
}

/** ¿Existe el ícono? (para variantes rellenas opcionales) */
export const hayIcono = (nombre) => Object.hasOwn(P, nombre);

// Ilustraciones para estados vacíos (SVG propio, colores de marca)
const ILUS = {
  creditos: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><rect x="14" y="18" width="88" height="62" rx="14" fill="#E6F2EC"/><rect x="30" y="30" width="88" height="62" rx="14" fill="#fff" stroke="#CFE6DA" stroke-width="2"/><path d="M46 70l12-12 9 9 17-19" stroke="#0B6E4F" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="84" cy="48" r="4" fill="#B8925A"/><rect x="46" y="40" width="22" height="5" rx="2.5" fill="#E6F2EC"/></svg>`,
  clientes: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><circle cx="50" cy="44" r="16" fill="#E6F2EC"/><circle cx="82" cy="40" r="20" fill="#fff" stroke="#CFE6DA" stroke-width="2"/><circle cx="82" cy="36" r="7" fill="#0B6E4F" opacity=".85"/><path d="M68 54c3-6 8-9 14-9s11 3 14 9" stroke="#0B6E4F" stroke-width="3" stroke-linecap="round"/><rect x="26" y="74" width="80" height="10" rx="5" fill="#EFECE5"/><circle cx="104" cy="22" r="5" fill="#B8925A"/></svg>`,
  cobros: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><rect x="24" y="16" width="84" height="72" rx="16" fill="#fff" stroke="#CFE6DA" stroke-width="2"/><path d="M24 36h84" stroke="#CFE6DA" stroke-width="2"/><circle cx="66" cy="62" r="16" fill="#E6F2EC"/><path d="m58 62 6 6 10-11" stroke="#0B6E4F" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="100" cy="20" r="6" fill="#B8925A"/></svg>`,
  notificaciones: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><circle cx="66" cy="52" r="34" fill="#E6F2EC"/><path d="M50 64V52a16 16 0 1 1 32 0v12l4 5H46z" fill="#fff" stroke="#0B6E4F" stroke-width="3" stroke-linejoin="round"/><path d="M61 74a5 5 0 0 0 10 0" stroke="#0B6E4F" stroke-width="3" stroke-linecap="round"/><circle cx="90" cy="28" r="6" fill="#B8925A"/></svg>`,
  movimientos: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><rect x="20" y="24" width="92" height="58" rx="14" fill="#fff" stroke="#CFE6DA" stroke-width="2"/><rect x="32" y="40" width="40" height="6" rx="3" fill="#E6F2EC"/><rect x="32" y="56" width="28" height="6" rx="3" fill="#EFECE5"/><rect x="84" y="38" width="16" height="10" rx="5" fill="#0B6E4F"/><rect x="84" y="54" width="16" height="10" rx="5" fill="#B8925A"/></svg>`,
  busqueda: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><circle cx="60" cy="48" r="24" fill="#E6F2EC" stroke="#0B6E4F" stroke-width="3"/><path d="m78 66 16 16" stroke="#0B6E4F" stroke-width="5" stroke-linecap="round"/><path d="M52 48h16" stroke="#0B6E4F" stroke-width="3" stroke-linecap="round"/></svg>`,
  error: `<svg class="ill" viewBox="0 0 132 104" fill="none" aria-hidden="true"><circle cx="66" cy="52" r="34" fill="#FBEAEA"/><path d="M66 36v20" stroke="#D14343" stroke-width="5" stroke-linecap="round"/><circle cx="66" cy="67" r="3.5" fill="#D14343"/></svg>`,
};

export function ilustracion(nombre) { return svgDe(ILUS[nombre] ?? ILUS.creditos); }
