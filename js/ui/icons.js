// Set de íconos propio: 24×24, trazo 1,75 px, extremos redondeados (coherente con SF Symbols).
import { svgDe } from './dom.js';

const P = {
  inicio: '<path d="M3.5 10.5 12 3.8l8.5 6.7"/><path d="M5.5 9v10.2c0 .7.5 1.3 1.2 1.3h3.3v-5.6c0-.6.4-1 1-1h2c.6 0 1 .4 1 1v5.6h3.3c.7 0 1.2-.6 1.2-1.3V9"/>',
  cobros: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="m9 14.8 2 2 4-4.3"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  clientes: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 19.5c.6-3.3 3.1-5.3 6.2-5.3s5.6 2 6.2 5.3"/><path d="M15.5 5.3a3.3 3.3 0 0 1 0 6.4M17.6 14.5c2 .6 3.3 2.4 3.6 5"/>',
  capital: '<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z"/><path d="M15 3.8A8.5 8.5 0 0 1 20.2 9H15z"/>',
  atras: '<path d="m15 4.5-7.5 7.5 7.5 7.5"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  abajo: '<path d="m6 9 6 6 6-6"/>',
  campana: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.6 2H4.4z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5"/>',
  buscar: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  whatsapp: '<path d="M4 20l1.2-4.2A8.3 8.3 0 1 1 8.4 19z"/><path d="M9.2 8.4c.2-.5.5-.6.9-.6h.5c.2 0 .4.1.5.4l.8 1.8c.1.3 0 .5-.1.7l-.6.7c-.1.1-.2.3 0 .5.6 1 1.4 1.8 2.5 2.4.2.1.4.1.5-.1l.7-.8c.2-.2.4-.2.7-.1l1.7.8c.3.1.4.3.4.5 0 .9-.6 1.8-1.6 2-1 .2-2.6-.1-4.4-1.6-1.6-1.4-2.6-3-2.8-4.1-.2-1 .1-1.8.4-2.3z" fill="currentColor" stroke="none"/>',
  telefono: '<path d="M6.2 3.5h2.6l1.5 4.2-2 1.3a11.3 11.3 0 0 0 6.7 6.7l1.3-2 4.2 1.5v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.2 5.7a2 2 0 0 1 2-2.2z"/>',
  editar: '<path d="M14.5 5.5 18.5 9.5"/><path d="M4 20h4L19.3 8.7a2.8 2.8 0 0 0-4-4L4 16z"/>',
  compartir: '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M8 11H6.5c-.8 0-1.5.7-1.5 1.5v6.5c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5v-6.5c0-.8-.7-1.5-1.5-1.5H16"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5C16 5.1 14.9 4 13.5 4h-7C5.1 4 4 5.1 4 6.5v7C4 14.9 5.1 16 6.5 16H8"/>',
  refrescar: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 20v-4h-4"/>',
  basura: '<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7"/><path d="m6.5 6.5.9 12.4c.1 1 .9 1.6 1.8 1.6h5.6c1 0 1.7-.7 1.8-1.6l.9-12.4"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
  efectivo: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
  alerta: '<path d="M12 4 2.8 19.5h18.4z" stroke-linejoin="round"/><path d="M12 10v4.2"/><circle cx="12" cy="16.9" r=".6" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><circle cx="12" cy="7.9" r=".6" fill="currentColor"/>',
  subida: '<path d="M4 17 9.5 11.5l3.5 3.5 7-7.5"/><path d="M15 7.5h5v5"/>',
  pdf: '<path d="M14 3.5H7.5c-1.1 0-2 .9-2 2v13c0 1.1.9 2 2 2h9c1.1 0 2-.9 2-2V8z"/><path d="M14 3.5V8h4.5"/><path d="M9 13h6M9 16.5h4"/>',
  enviar: '<path d="M20.5 3.5 10 14"/><path d="m20.5 3.5-6.6 17-3.9-6.5-6.5-3.9z"/>',
  usuario: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c.7-3.7 3.7-6 7.5-6s6.8 2.3 7.5 6"/>',
  usuarioMas: '<circle cx="10" cy="8.5" r="4"/><path d="M3 20c.7-3.7 3.5-6 7-6 1.6 0 3 .4 4.2 1.2"/><path d="M18.5 14v6M15.5 17h6"/>',
  renovar: '<path d="M4.5 9A7.5 7.5 0 0 1 18 6.2L20 8"/><path d="M20 4v4h-4"/><path d="M19.5 15A7.5 7.5 0 0 1 6 17.8L4 16"/><path d="M4 20v-4h4"/>',
  castigar: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  deshacer: '<path d="M8.5 5 4 9.5 8.5 14"/><path d="M4 9.5h10a5.5 5.5 0 0 1 0 11h-3"/>',
  enlace: '<path d="M10 14a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3.1 3.1a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  filtro: '<path d="M4 5.5h16l-6 7.2V19l-4-1.8v-4.5z"/>',
  orden: '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5"/><path d="M17 20V4M13.5 7.5 17 4l3.5 3.5"/>',
  descargar: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 16.5v1.5c0 1.4 1.1 2.5 2.5 2.5h10c1.4 0 2.5-1.1 2.5-2.5v-1.5"/>',
  cargar: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 16.5v1.5c0 1.4 1.1 2.5 2.5 2.5h10c1.4 0 2.5-1.1 2.5-2.5v-1.5"/>',
  candado: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  salir: '<path d="M14 4.5h3.5c1.1 0 2 .9 2 2v11c0 1.1-.9 2-2 2H14"/><path d="M10 8l-4 4 4 4M6 12h9.5"/>',
  destello: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.9L12 18.3l-1.8-5.6-5.7-1.9L10.2 9z"/><path d="M19 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  ojo: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  menos: '<path d="M5 12h14"/>',
  mas2: '<path d="M12 6v12M6 12h12"/>',
  billetera: '<path d="M4 7.5h14.5c1.1 0 2 .9 2 2v8.5c0 1.1-.9 2-2 2H5.5c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2H16"/><path d="M16 13.8h2"/>',
  banco: '<path d="M3.5 9.5 12 4l8.5 5.5z"/><path d="M5.5 9.5v8M10 9.5v8M14 9.5v8M18.5 9.5v8M3.5 20h17"/>',
  bandera: '<path d="M5.5 21V4M5.5 4.5h11.5l-2.5 4 2.5 4H5.5"/>',
  trofeo: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.2a2.8 2.8 0 0 0 3.3 4.4M16 6h2.8a2.8 2.8 0 0 1-3.3 4.4"/><path d="M12 13.5v3M8.5 20h7M9.5 20l.5-3.5h4l.5 3.5"/>',
  mas3: '<circle cx="5.5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="18.5" cy="12" r="1" fill="currentColor"/>',
  dobleCheck: '<path d="m1.5 12 4 4 8.5-9"/><path d="m9.5 15.5.5.5 8.5-9"/>',
  sinConexion: '<path d="M2 8.5a15 15 0 0 1 5-2.7M22 8.5a15 15 0 0 0-11.2-3.4M5 12a10 10 0 0 1 3.2-2M19 12a10 10 0 0 0-5.4-2.6M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r=".8" fill="currentColor"/><path d="m3 3 18 18"/>',
  documento: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  porcentaje: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  compartirIOS: '<path d="M12 14.5V3.5M8 7.5l4-4 4 4"/><path d="M8.5 10.5H7c-.8 0-1.5.7-1.5 1.5v7c0 .8.7 1.5 1.5 1.5h10c.8 0 1.5-.7 1.5-1.5v-7c0-.8-.7-1.5-1.5-1.5h-1.5"/>',
  agregarInicio: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  plantilla: '<rect x="3.5" y="4" width="17" height="13" rx="3"/><path d="M8 20.5h8M7.5 9h9M7.5 12.5h5"/>',
  maleta: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5C9 4.7 9.7 4 10.5 4h3c.8 0 1.5.7 1.5 1.5V7M3 12.5h18"/>',
};

/** Crea un ícono SVG. */
export function icon(nombre, clase = '') {
  const p = P[nombre] ?? P.info;
  return svgDe(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${clase ? ` class="${clase}"` : ''}>${p}</svg>`);
}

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
