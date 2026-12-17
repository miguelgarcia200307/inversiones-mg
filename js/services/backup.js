// Respaldo: exportar (CSV por tabla y JSON completo) e importar (JSON validado).
import { supabase } from '../supabase.js';
import { APP_VERSION } from '../../config.js';
import { ErrorApp, traducir, rpc } from './api.js';
import { hoyBogota } from '../core/format.js';

const TABLAS = ['clientes', 'creditos', 'cuotas', 'pagos', 'pago_aplicaciones', 'movimientos_capital', 'plantillas'];
const SIN_EXPORTAR = new Set(['user_id']);

async function traer(tabla) {
  const filas = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from(tabla).select('*').order('id').range(desde, desde + 999);
    if (error) throw traducir(error);
    filas.push(...data);
    if (data.length < 1000) break;
  }
  return filas;
}

async function traerTodo() {
  if (!navigator.onLine) throw new ErrorApp('El respaldo se genera con los datos del servidor. Conéctate a internet.');
  const tablas = {};
  const res = await Promise.all(TABLAS.map(traer));
  TABLAS.forEach((t, i) => { tablas[t] = res[i].map(limpiar); });
  const { data: aj, error } = await supabase.from('ajustes').select('*');
  if (error) throw traducir(error);
  tablas.ajustes = (aj ?? []).map(limpiar);
  return tablas;
}

function limpiar(fila) {
  const o = {};
  for (const [k, v] of Object.entries(fila)) if (!SIN_EXPORTAR.has(k)) o[k] = v;
  return o;
}

function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Comparte (menú de iOS) o descarga los archivos. */
async function entregar(archivos) {
  const files = archivos.map(({ blob, nombre, tipo }) => new File([blob], nombre, { type: tipo }));
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files, title: 'Respaldo de Inversiones MG' }); return 'compartido'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelado'; }
  }
  for (const f of archivos) descargar(f.blob, f.nombre);
  return 'descargado';
}

/** JSON completo, importable. */
export async function exportarJSON() {
  const tablas = await traerTodo();
  const contenido = { app: 'inversiones-mg', version: 1, app_version: APP_VERSION, exportado_at: new Date().toISOString(), tablas };
  const blob = new Blob([JSON.stringify(contenido, null, 2)], { type: 'application/json' });
  return entregar([{ blob, nombre: `inversiones-mg-respaldo-${hoyBogota()}.json`, tipo: 'application/json' }]);
}

function celda(v) {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // Evita inyección de fórmulas al abrir en Excel
  const seguro = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",;\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

export function aCSV(filas) {
  if (!filas.length) return '';
  const cols = [...new Set(filas.flatMap((f) => Object.keys(f)))];
  return [cols.join(','), ...filas.map((f) => cols.map((c) => celda(f[c])).join(','))].join('\r\n');
}

/** Un CSV por tabla (con BOM para que Excel lea bien las tildes). */
export async function exportarCSV() {
  const tablas = await traerTodo();
  const fecha = hoyBogota();
  const archivos = Object.entries(tablas).map(([t, filas]) => ({
    blob: new Blob(['\uFEFF' + aCSV(filas)], { type: 'text/csv;charset=utf-8' }),
    nombre: `inversiones-mg-${t}-${fecha}.csv`, tipo: 'text/csv',
  }));
  return entregar(archivos);
}

/**
 * Valida un respaldo JSON antes de importarlo.
 * @returns {{ ok: boolean, error?: string, conteo?: object, datos?: object }}
 */
export function validarRespaldo(texto) {
  let d;
  try { d = JSON.parse(texto); } catch { return { ok: false, error: 'El archivo no es un JSON válido.' }; }
  if (!d || d.app !== 'inversiones-mg' || d.version !== 1 || typeof d.tablas !== 'object') return { ok: false, error: 'El archivo no es un respaldo de Inversiones MG.' };
  for (const t of TABLAS) if (!Array.isArray(d.tablas[t])) return { ok: false, error: `Al respaldo le falta la tabla "${t}".` };
  const ids = (t) => new Set(d.tablas[t].map((x) => x.id));
  const clientes = ids('clientes'), creditos = ids('creditos'), cuotas = ids('cuotas'), pagos = ids('pagos');
  for (const t of TABLAS) if (d.tablas[t].some((x) => typeof x !== 'object' || x === null || !Number.isInteger(x.id))) return { ok: false, error: `Hay filas sin identificador en "${t}".` };
  if (d.tablas.creditos.some((c) => !clientes.has(c.cliente_id))) return { ok: false, error: 'Hay créditos de clientes que no están en el respaldo.' };
  if (d.tablas.cuotas.some((c) => !creditos.has(c.credito_id))) return { ok: false, error: 'Hay cuotas de créditos que no están en el respaldo.' };
  if (d.tablas.pagos.some((p) => !creditos.has(p.credito_id))) return { ok: false, error: 'Hay pagos de créditos que no están en el respaldo.' };
  if (d.tablas.pago_aplicaciones.some((a) => !pagos.has(a.pago_id) || !cuotas.has(a.cuota_id))) return { ok: false, error: 'Hay aplicaciones de pago incompletas.' };
  const conteo = Object.fromEntries(TABLAS.map((t) => [t, d.tablas[t].length]));
  return { ok: true, conteo, datos: d, exportado: d.exportado_at ?? null };
}

/** Reemplaza todos los datos del usuario por los del respaldo (una sola transacción en la base). */
export async function importar(datos) {
  return rpc('importar_respaldo', { p: datos });
}
