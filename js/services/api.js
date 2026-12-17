// Acceso a datos con manejo de errores en español. Toda escritura pasa por aquí.
import { supabase } from '../supabase.js';
import { toast, toastError } from '../ui/toast.js';
import { conCarga } from '../ui/dom.js';
import { vibrar } from '../ui/haptics.js';

export class ErrorApp extends Error {
  constructor(mensaje, { codigo, original, red = false } = {}) {
    super(mensaje);
    this.codigo = codigo;
    this.original = original;
    this.red = red;
  }
}

export function enLinea() { return navigator.onLine !== false; }

/** Traduce errores de Supabase/PostgREST/red a mensajes humanos. */
export function traducir(error) {
  if (error instanceof ErrorApp) return error;
  const msg = String(error?.message ?? error ?? '');
  const code = error?.code;
  if (!enLinea() || /Failed to fetch|NetworkError|Load failed|network|fetch/i.test(msg) && !code) {
    return new ErrorApp('Sin conexión. Revisa tu internet e inténtalo de nuevo.', { red: true, original: error });
  }
  if (code === '23505') {
    if (/documento/i.test(msg)) return new ErrorApp('Ya existe un cliente con ese documento.', { codigo: code, original: error });
    return new ErrorApp('Ese registro ya existe.', { codigo: code, original: error });
  }
  if (code === '23503') return new ErrorApp('No se puede eliminar porque tiene información asociada (por ejemplo, créditos).', { codigo: code, original: error });
  if (code === '23514') return new ErrorApp('Algún dato no es válido. Revisa los valores e inténtalo de nuevo.', { codigo: code, original: error });
  if (code === '42501' || /permission denied|row-level security/i.test(msg)) return new ErrorApp('No tienes permiso para esta acción.', { codigo: code, original: error });
  if (code === 'PGRST301' || /JWT|token/i.test(msg) && /expired|invalid/i.test(msg)) return new ErrorApp('Tu sesión se está renovando. Inténtalo de nuevo en un momento.', { codigo: code, original: error });
  if (code === 'PGRST202' || code === '42883') return new ErrorApp('La base de datos aún no tiene esta función. Falta aplicar la última actualización (migración) en Supabase.', { codigo: code, original: error });
  if (code === 'P0001' || code === 'P0002' || code === '28000') return new ErrorApp(msg, { codigo: code, original: error });
  if (/Invalid login credentials/i.test(msg)) return new ErrorApp('Usuario o contraseña incorrectos.', { codigo: code, original: error });
  if (/Email not confirmed/i.test(msg)) return new ErrorApp('El correo aún no está confirmado.', { codigo: code, original: error });
  if (/rate limit|too many/i.test(msg)) return new ErrorApp('Demasiados intentos. Espera un momento e inténtalo de nuevo.', { codigo: code, original: error });
  console.error(error);
  return new ErrorApp('Algo salió mal. Inténtalo de nuevo.', { codigo: code, original: error });
}

function exigirConexion() {
  if (!enLinea()) throw new ErrorApp('Estás sin conexión. Esta acción necesita internet; los datos se muestran en modo lectura.', { red: true });
}

export async function rpc(nombre, params = {}) {
  exigirConexion();
  const { data, error } = await supabase.rpc(nombre, params);
  if (error) throw traducir(error);
  return data;
}

export async function insertar(tabla, fila, { select = true } = {}) {
  exigirConexion();
  let q = supabase.from(tabla).insert(fila);
  if (select) q = q.select().single();
  const { data, error } = await q;
  if (error) throw traducir(error);
  return data;
}

export async function actualizar(tabla, filtro, cambios) {
  exigirConexion();
  let q = supabase.from(tabla).update(cambios);
  for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
  const { data, error } = await q.select();
  if (error) throw traducir(error);
  return data;
}

export async function eliminar(tabla, filtro) {
  exigirConexion();
  let q = supabase.from(tabla).delete();
  for (const [k, v] of Object.entries(filtro)) q = q.eq(k, v);
  const { error } = await q;
  if (error) throw traducir(error);
}

/**
 * Ejecuta una acción que escribe: deshabilita el botón, muestra el error con "Reintentar".
 * @returns resultado de fn o undefined si falló
 */
export async function ejecutar(boton, fn, { exito, silencioso = false } = {}) {
  try {
    const r = await conCarga(boton, fn);
    if (exito) { vibrar('exito'); toast(exito); }
    return r;
  } catch (e) {
    const err = traducir(e);
    vibrar('error');
    if (!silencioso) toastError(err.message, null, err.red || !err.codigo || !String(err.codigo).startsWith('P') ? { texto: 'Reintentar', fn: () => ejecutar(boton, fn, { exito }) } : undefined);
    throw err;
  }
}

/** Igual que ejecutar pero no relanza el error (para manejadores de clic). */
export async function intentar(boton, fn, op) {
  try { return await ejecutar(boton, fn, op); } catch { return undefined; }
}
