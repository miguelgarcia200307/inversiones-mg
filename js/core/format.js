// Formato de moneda, fechas, porcentajes y teléfonos (es-CO). Módulo puro.

export const TZ = 'America/Bogota';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---------- Números ----------

/** Agrupa miles con punto: 1200000 -> "1.200.000". */
export function agrupar(n) {
  const s = String(Math.trunc(Math.abs(Number(n) || 0)));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** $1.200.000 — pesos enteros, sin decimales. */
export function cop(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '−$' : '$') + agrupar(v);
}

/** Igual que cop() pero con signo explícito: +$5.000 / −$5.000. */
export function copSigno(n) {
  const v = Math.round(Number(n) || 0);
  return (v > 0 ? '+' : v < 0 ? '−' : '') + '$' + agrupar(v);
}

/** Abreviado para gráficas: $1,2 M / $450 mil. */
export function copCorto(n) {
  const v = Math.round(Number(n) || 0);
  const a = Math.abs(v);
  const sig = v < 0 ? '−' : '';
  if (a >= 1e9) return `${sig}$${decimal(a / 1e9, 1)} mil M`;
  if (a >= 1e6) return `${sig}$${decimal(a / 1e6, a >= 1e8 ? 0 : 1)} M`;
  if (a >= 1e3) return `${sig}$${Math.round(a / 1e3)} mil`;
  return `${sig}$${a}`;
}

/** Número decimal con coma: 12.5 -> "12,5". Quita ceros sobrantes. */
export function decimal(n, dec = 2) {
  if (!Number.isFinite(n)) return '—';
  const fijo = Number(n).toFixed(dec);
  let [ent, frac = ''] = fijo.split('.');
  frac = frac.replace(/0+$/, '');
  const negativo = ent.startsWith('-');
  ent = agrupar(ent.replace('-', ''));
  return (negativo ? '−' : '') + ent + (frac ? ',' + frac : '');
}

/** Fracción a porcentaje: 0.186237 -> "18,62 %". */
export function pct(fraccion, dec = 2) {
  if (!Number.isFinite(fraccion)) return '—';
  return `${decimal(fraccion * 100, dec)} %`;
}

/** Convierte texto con formato ("$1.200.000", "1200000") en entero de pesos. */
export function parsePesos(texto) {
  const d = String(texto ?? '').replace(/[^\d]/g, '');
  if (!d) return 0;
  return Math.min(Number(d.slice(0, 15)), Number.MAX_SAFE_INTEGER);
}

/** Convierte "12,5" o "12.5" en número. NaN si no es válido. */
export function parseDecimal(texto) {
  const t = String(texto ?? '').trim().replace(/\s|%/g, '');
  if (!t) return NaN;
  // Si tiene coma, la coma es el decimal y los puntos son miles.
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return /^-?\d+(\.\d+)?$/.test(norm) ? Number(norm) : NaN;
}

// ---------- Fechas puras (YYYY-MM-DD) ----------

/** Fecha de hoy en Bogotá como 'YYYY-MM-DD'. */
export function hoyBogota(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}

/** Hora actual en Bogotá (0–23). */
export function horaBogota(ahora = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(ahora));
}

export function partes(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) throw new Error(`Fecha inválida: ${iso}`);
  return { y: +m[1], m: +m[2], d: +m[3] };
}

export function esFechaISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return false;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return aISO(t) === iso;
}

/** Días desde 1970-01-01 (UTC, sin hora). */
export function aDias(iso) {
  const { y, m, d } = partes(iso);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function aISO(ms) {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${String(y).padStart(4, '0')}-${m}-${d}`;
}

export function desdeDias(dias) { return aISO(dias * 86400000); }

export function sumarDias(iso, n) { return desdeDias(aDias(iso) + n); }

/** b − a en días. */
export function diffDias(a, b) { return aDias(b) - aDias(a); }

export function ultimoDiaMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

export function fechaISO(y, m, d) {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 15 nov 2026 */
export function fechaCorta(iso) {
  if (!iso) return '';
  const { y, m, d } = partes(String(iso).slice(0, 10));
  return `${d} ${MESES_CORTOS[m - 1]} ${y}`;
}

/** 15 nov (sin año) */
export function fechaDiaMes(iso) {
  const { m, d } = partes(String(iso).slice(0, 10));
  return `${d} ${MESES_CORTOS[m - 1]}`;
}

/** 15 de noviembre de 2026 */
export function fechaLarga(iso) {
  if (!iso) return '';
  const { y, m, d } = partes(String(iso).slice(0, 10));
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

export function nombreMes(m, corto = false) { return (corto ? MESES_CORTOS : MESES)[m - 1]; }

export function diaSemana(iso) {
  const n = (aDias(iso) + 4) % 7; // 1970-01-01 fue jueves
  return DIAS[(n + 7) % 7];
}

/** "hoy", "mañana", "ayer", "en 3 días", "hace 2 días". */
export function relativa(iso, hoy) {
  const d = diffDias(hoy, iso);
  if (d === 0) return 'hoy';
  if (d === 1) return 'mañana';
  if (d === -1) return 'ayer';
  return d > 0 ? `en ${d} días` : `hace ${-d} días`;
}

/** Fecha y hora de un timestamp en Bogotá: "15 nov 2026, 7:05 a. m." */
export function fechaHora(ts) {
  if (!ts) return '';
  const dt = new Date(ts);
  const f = hoyBogota(dt);
  const h = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(dt);
  return `${fechaCorta(f)}, ${h}`;
}

export function horaCorta(ts) {
  return new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(ts));
}

export function plural(n, uno, varios) { return `${n} ${n === 1 ? uno : varios}`; }

// ---------- Teléfonos (Colombia) ----------

/**
 * Normaliza a E.164. Acepta "300 123 4567", "+57 300…", "57300…", "6011234567".
 * Devuelve null si no es un número colombiano válido (celular 3xx o fijo 60x).
 */
export function normalizarTelefono(texto) {
  let d = String(texto ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) {
    if (!d.startsWith('+57')) return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
    d = d.slice(3);
  } else if (d.length === 12 && d.startsWith('57')) {
    d = d.slice(2);
  }
  d = d.replace(/\D/g, '');
  if (/^3\d{9}$/.test(d) || /^60\d{8}$/.test(d)) return `+57${d}`;
  return null;
}

/** +573001234567 -> "+57 300 123 4567" */
export function telefonoBonito(e164) {
  if (!e164) return '';
  const m = /^\+57(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+57 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** Formato en vivo para el campo: "3001234567" -> "300 123 4567". */
export function telefonoEnVivo(texto) {
  let d = String(texto ?? '').replace(/\D/g, '');
  if (d.startsWith('57') && d.length > 10) d = d.slice(2);
  d = d.slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)} ${d.slice(3)}`;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/** Número para wa.me: sin "+" ni espacios. */
export function telefonoWa(e164) { return String(e164 ?? '').replace(/\D/g, ''); }

// ---------- Texto ----------

export function primerNombre(nombre) {
  const p = String(nombre ?? '').trim().split(/\s+/)[0] ?? '';
  return p ? p[0].toLocaleUpperCase('es-CO') + p.slice(1) : '';
}

export function iniciales(nombre) {
  const p = String(nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  return ((p[0][0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toLocaleUpperCase('es-CO');
}

/** Quita tildes y caracteres especiales (para nombres de archivo y búsquedas). */
export function sinTildes(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function slugArchivo(s) {
  return sinTildes(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'archivo';
}

/** Comparación para búsquedas sin tildes ni mayúsculas. */
export function coincide(texto, consulta) {
  const n = (x) => sinTildes(x).toLowerCase();
  return n(texto).includes(n(consulta).trim());
}
